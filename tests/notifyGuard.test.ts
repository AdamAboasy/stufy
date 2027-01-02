/**
 * حارس إشعارات التسجيل — الحد الموزّع على كل نسخ السيرفر.
 *
 * الاختبار ده بيعمل «محاكي Firestore» صغير في الذاكرة ( creations حصريّة +
 * مقارنة وتبادل بـupdateTime ) عشان يتأكد إن:
 *  - كل حساب بياخد إشعار **مرة واحدة** بس مهما تكرّر الطلب،
 *  - السقف العام بالساعة بيقف الزحمة على صندوق الإدارة ورصيد Resend،
 *  - لو Firestore مش متاح إحنا مش بنمنع التسجيل (الإشعار ملحق).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({
  project_id: 'demo-study',
  client_email: 'svc@demo-study.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
});
process.env.FIREBASE_API_KEY = 'test-key';
process.env.FIREBASE_PROJECT_ID = 'demo-study';

interface Doc {
  fields: Record<string, unknown>;
  updateTime: string;
}

/** مخزن بسيط: إنشاء حصري + تعديل بشرط updateTime */
const store = new Map<string, Doc>();
let clock = 0;
let created = 0;
const bump = (): string => {
  clock += 1;
  return `t${clock}`;
};

const json = (body: unknown, status = 200): Response =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body)
  }) as unknown as Response;

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = String(input);
  const method = (init?.method || 'GET').toUpperCase();
  if (url.includes('oauth2.googleapis.com')) {
    return json({ access_token: 'token', expires_in: 3600 });
  }
  const [rawPath = '', rawQuery = ''] = (url.split('/documents/')[1] || '').split('?');
  const createId = new URLSearchParams(rawQuery).get('documentId');
  const key = createId ? `${decodeURIComponent(rawPath)}/${createId}` : decodeURIComponent(rawPath);
  const current = store.get(key);
  if (method === 'POST' && createId) {
    // createDocument(?documentId=): الحصرية من 409 — الوثيقة موجودة ⇒ مرفوض
    // (Firestore بيرجّع 409 ALREADY_EXISTS ومايكتبش — فمفيش سباق بين نسختين.)
    if (current) return json({ error: 'exists' }, 409);
    store.set(key, { fields: JSON.parse(String(init?.body || '{}')).fields || {}, updateTime: bump() });
    return json({ name: key });
  }
  if (method === 'GET') {
    if (!current) return json({ error: 'not found' }, 404);
    return json({ name: key, fields: current.fields, updateTime: current.updateTime });
  }
  if (method === 'PATCH') {
    const precondition = new URL(url).searchParams.get('currentDocument.updateTime');
    if (!current || current.updateTime !== precondition) return json({ error: 'conflict' }, 412);
    const body = JSON.parse(String(init?.body || '{}')).fields || {};
    current.fields = { ...current.fields, ...body };
    current.updateTime = bump();
    return json({ name: key, fields: current.fields, updateTime: current.updateTime });
  }
  if (method === 'DELETE') {
    store.delete(key);
    return json({});
  }
  return json({ error: 'unexpected' }, 500);
}) as typeof fetch;

const { reserveNotifySlot, currentHour, NOTIFY_HOURLY_CAP } = await import('../api/_lib/notifyGuard.ts');

test('currentHour بيفصل الساعات', () => {
  assert.equal(currentHour(0), 0);
  assert.equal(currentHour(3_599_999), 0);
  assert.equal(currentHour(3_600_000), 1);
});

test('كل حساب بياخد إشعار واحد بس مهما تكرّر الطلب', async () => {
  store.clear();
  const first = await reserveNotifySlot('uid-a');
  assert.equal(first.allowed, true);
  const second = await reserveNotifySlot('uid-a');
  assert.equal(second.allowed, false);
  assert.equal(second.reason, 'duplicate');
  // حساب تاني: عادي
  const other = await reserveNotifySlot('uid-b');
  assert.equal(other.allowed, true);
});

test('السقف العام بالساعة بيقف الزحمة', async () => {
  store.clear();
  const cap = 3;
  const results = [];
  for (let i = 0; i < 5; i++) results.push(await reserveNotifySlot(`uid-${i}`, { cap }));
  const allowed = results.filter((r) => r.allowed).length;
  const denied = results.filter((r) => !r.allowed);
  assert.equal(allowed, cap, `المسموح لازم ${cap} بس`);
  assert.equal(denied.length, 2);
  assert.ok(denied.every((d) => d.reason === 'budget'), 'الممنوعين كلهم بسبب السقف');
});

test('السقف بيتصفّر مع ساعة جديدة', async () => {
  store.clear();
  const now = Date.now();
  const first = await reserveNotifySlot('uid-x', { cap: 1, now });
  assert.equal(first.allowed, true);
  const second = await reserveNotifySlot('uid-y', { cap: 1, now });
  assert.equal(second.allowed, false, 'الساعة نفسها: مرفوض');
  const nextHour = await reserveNotifySlot('uid-z', { cap: 1, now: now + 3_600_000 });
  assert.equal(nextHour.allowed, true, 'ساعة جديدة: مسموح');
});

test('لو Firestore واقع: التسجيل ما بيتمنعش (الإشعار ملحق)', async () => {
  store.clear();
  const original = globalThis.fetch;
  globalThis.fetch = (async (): Promise<Response> => json({ error: 'down' }, 500)) as typeof fetch;
  try {
    const result = await reserveNotifySlot('uid-offline');
    assert.equal(result.allowed, true);
    assert.equal(result.reason, 'unavailable');
  } finally {
    globalThis.fetch = original;
  }
});

test('السقف الافتراضي معقول', () => {
  assert.ok(NOTIFY_HOURLY_CAP > 0 && NOTIFY_HOURLY_CAP <= 500);
});
