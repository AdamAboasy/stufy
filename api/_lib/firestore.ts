/**
 * قراءة وثائق Firestore عبر REST بحساب الخدمة — نفس أسلوب `send-reminders.ts`
 * (token OAuth2 JWT-bearer ثم `GET /v1/...` مع `key=`). كل المفاتيح على السيرفر.
 */
import { createSign } from 'node:crypto';

/** فشل مُدار: الحالة + الكود اللي بيرجع للعميل. */
export class FirestoreRestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string
  ) {
    super(code);
  }
}

interface ServiceAccount {
  project_id?: string;
  client_email?: string;
  private_key?: string;
}

const b64url = (input: string): string => Buffer.from(input).toString('base64url');

const loadServiceAccount = (): ServiceAccount => {
  try {
    const account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '') as ServiceAccount;
    if (account?.client_email && account?.private_key) return account;
  } catch {
    /* وقع تحت للفحص تحت */
  }
  throw new FirestoreRestError(503, 'service-account-missing');
};

const projectId = (): string => {
  const envId = process.env.FIREBASE_PROJECT_ID;
  if (envId) return envId;
  const account = loadServiceAccount();
  if (!account.project_id) throw new FirestoreRestError(503, 'project-missing');
  return account.project_id;
};

let cachedToken: { value: string; exp: number } | null = null;

const accessToken = async (account: ServiceAccount): Promise<string> => {
  if (cachedToken && cachedToken.exp > Date.now() + 60_000) return cachedToken.value;
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(
    JSON.stringify({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600
    })
  );
  const signer = createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const signature = signer.sign(account.private_key!, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claim}.${signature}`
    })
  });
  if (!r.ok) throw new FirestoreRestError(503, 'auth-failed');
  const data = (await r.json()) as { access_token?: string };
  const value = String(data.access_token || '');
  if (!value) throw new FirestoreRestError(503, 'auth-failed');
  cachedToken = { value, exp: now + 3600 };
  return value;
};

const apiKey = (): string =>
  process.env.VITE_FIREBASE_API_KEY ||
  process.env.FIREBASE_API_KEY ||
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
  '';

export interface FirestoreField {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: string;
  booleanValue?: boolean;
  nullValue?: null;
}

export interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreField>;
  /** وقت آخر تعديل — بيتستخدم كشرط «المقارنة والتبادل» (compare-and-swap) */
  updateTime?: string;
  createTime?: string;
}

/**
 * وثيقة واحدة (`GET /v1/projects/.../documents/{collection}/{id}`).
 * 404 → null، وأي فشل تاني → `FirestoreRestError` بيرجع للعميل.
 */
export const getFirestoreDocument = async (
  collection: string,
  id: string
): Promise<FirestoreDocument | null> => {
  const key = apiKey();
  if (!key) throw new FirestoreRestError(500, 'misconfigured');
  const project = projectId();
  const token = await accessToken(loadServiceAccount());
  const url =
    `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/` +
    `${collection}/${encodeURIComponent(id)}?key=${key}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404) return null;
  if (!res.ok) throw new FirestoreRestError(502, 'firestore-error');
  return (await res.json()) as FirestoreDocument;
};

/** قيمة نصية من وثيقة (مفقودة → سلسلة فاضية). */
export const fsString = (doc: FirestoreDocument | null, field: string): string =>
  doc?.fields?.[field]?.stringValue ?? '';

/** قيمة عددية من وثيقة (مفقودة → null). */
export const fsNumber = (doc: FirestoreDocument | null, field: string): number | null => {
  const f = doc?.fields?.[field];
  if (!f) return null;
  if (f.integerValue !== undefined) return Number(f.integerValue);
  if (f.doubleValue !== undefined) return Number(f.doubleValue);
  return null;
};

/**
 * استعلام مجموعة واحدة (`:runQuery`) — بيستخدم لقراءة مجموعة صغيرة (مثلًا
 * `parents`) أو لجلب طالب واحد بـ`studentId` مع تحديد الحقول عشان المستند
 * مايتحمّلش كله. الرد مصفوفة قراءات؛ اللي ماعندوش `document` بيتتجاهَل.
 */
export const runQueryFirestore = async (
  collectionId: string,
  opts: {
    /** EQUAL على حقل واحد (كفایة للاستعلامات اللي بنستخدمها) */
    where?: { field: string; value: string };
    /** تحديد الحقول المطلوبة فقط (تقليل الحجم جدًا) */
    select?: string[];
    pageSize?: number;
  } = {}
): Promise<FirestoreDocument[]> => {
  const key = apiKey();
  if (!key) throw new FirestoreRestError(500, 'misconfigured');
  const project = projectId();
  const token = await accessToken(loadServiceAccount());
  const structuredQuery: Record<string, unknown> = { from: [{ collectionId }] };
  if (opts.where) {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: opts.where.field },
        op: 'EQUAL',
        value: { stringValue: opts.where.value }
      }
    };
  }
  if (opts.select?.length) {
    structuredQuery.select = { fields: opts.select.map(f => ({ fieldPath: f })) };
  }
  if (opts.pageSize) structuredQuery.limit = opts.pageSize;
  const url = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents:runQuery?key=${key}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ structuredQuery })
  });
  if (!res.ok) throw new FirestoreRestError(502, 'firestore-error');
  const rows = (await res.json()) as Array<{ document?: FirestoreDocument }>;
  return rows.filter(row => row.document).map(row => row.document!);
};

/**
 * إنشاء وثيقة **بس لو مش موجودة** — عبر `createDocument` بالمعرّف اللي بنختاره
 * (`?documentId=`). ذرّي: Firestore بيرجّع `ALREADY_EXISTS` (409) لو الوثيقة
 * موجودة، فمفيش سباق بين نسختين ومفيش كتابة بتدوس على اللي قبلها.
 *
 * ملاحظة: الشرط `currentDocument.exists=false` مبيتحملش على `createDocument`
 * (ده شرط `patch` بس)، فالحصرية بتيجي من 409 نفسه.
 * `null` = مقدرناش نوصل Firestore (الحد مش متاح).
 */
export const createFirestoreDocument = async (
  collection: string,
  id: string,
  fields: Record<string, FirestoreField>
): Promise<boolean | null> => {
  const key = apiKey();
  if (!key) return null;
  const project = projectId();
  const token = await accessToken(loadServiceAccount());
  const url =
    `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/` +
    `${collection}?documentId=${encodeURIComponent(id)}&key=${key}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ fields })
  });
  if (res.status === 409) return false;
  if (!res.ok) return null;
  return true;
};

/**
 * تعديل وثيقة بشرط إن مغيّرتش من حد تاني (`currentDocument.updateTime`).
 * لو حد عدّلها في نفس اللحظة، السيرفر بيرجّع 412 — ده هو «المقارنة
 * والتبادل» اللي بيخلّي العدّاد المشترك مظبوط من غير قفل.
 */
export const patchFirestoreDocumentIfUnchanged = async (
  collection: string,
  id: string,
  fields: Record<string, FirestoreField>,
  updateTime: string
): Promise<boolean | null> => {
  const key = apiKey();
  if (!key) return null;
  const project = projectId();
  const token = await accessToken(loadServiceAccount());
  const mask = Object.keys(fields)
    .map((fieldPath) => `updateMask.fieldPaths=${encodeURIComponent(fieldPath)}`)
    .join('&');
  const url =
    `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/` +
    `${collection}/${encodeURIComponent(id)}?key=${key}&${mask}` +
    `&currentDocument.updateTime=${encodeURIComponent(updateTime)}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ fields })
  });
  if (res.status === 412) return false;
  if (!res.ok) return null;
  return true;
};

/** مسح وثيقة (مستعملة لو الإرسال فشل، عشان namesake يقدر يجرّب تاني) */
export const deleteFirestoreDocument = async (
  collection: string,
  id: string
): Promise<boolean | null> => {
  const key = apiKey();
  if (!key) return null;
  const project = projectId();
  const token = await accessToken(loadServiceAccount());
  const url =
    `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/` +
    `${collection}/${encodeURIComponent(id)}?key=${key}`;
  const res = await fetch(url, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404) return true;
  if (!res.ok) return null;
  return true;
};

/**
 * تحديث حقول في وثيقة (`PATCH` مع `updateMask`) — الحقول المحددة بس
 * بتتكتب، والباقي بيفضل زي ما هو.
 */
export const patchFirestoreDocument = async (
  collection: string,
  id: string,
  fields: Record<string, FirestoreField>
): Promise<void> => {
  const key = apiKey();
  if (!key) throw new FirestoreRestError(500, 'misconfigured');
  const project = projectId();
  const token = await accessToken(loadServiceAccount());
  const mask = Object.keys(fields)
    .map(fieldPath => `updateMask.fieldPaths=${encodeURIComponent(fieldPath)}`)
    .join('&');
  const url =
    `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/` +
    `${collection}/${encodeURIComponent(id)}?key=${key}&${mask}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ fields })
  });
  if (!res.ok && res.status !== 200) throw new FirestoreRestError(502, 'firestore-error');
};

/** حقول قيمة REST بتاع Firestore — للمصفوفات والخرائط */
interface FsValueExtras {
  mapValue?: { fields?: Record<string, FirestoreField> };
  arrayValue?: { values?: FirestoreField[] };
  /** طوابع الوقت — Firestore بيرجّعها كسلسلة ISO */
  timestampValue?: string;
}

/**
 * فك قيمة REST إلى قيمة عادية (string/number/boolean/null/array/object) —
 * عشان نقرأ `generatedPlan` و`quizResults` من مستند الطالب ونبني التقرير.
 */
export const decodeFsValue = (field: (FirestoreField & FsValueExtras) | undefined): unknown => {
  if (!field) return null;
  if (field.stringValue !== undefined) return field.stringValue;
  if (field.integerValue !== undefined) return Number(field.integerValue);
  if (field.doubleValue !== undefined) return Number(field.doubleValue);
  if (field.booleanValue !== undefined) return field.booleanValue;
  if (field.nullValue !== undefined) return null;
  // طوابع الوقت: بتحوّل لسنة ISO. من غيرها كل طوابع الوقت (مثل `trialStartedAt`)
  // كانت بتطلع `null` — فحساب نهاية التجربة على السيرفر كان بعتمد على التاريخ اللي كتبه العميل.
  if (field.timestampValue !== undefined) return field.timestampValue;
  if (field.mapValue) {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(field.mapValue.fields || {})) out[key] = decodeFsValue(value);
    return out;
  }
  if (field.arrayValue) return (field.arrayValue.values || []).map(value => decodeFsValue(value));
  return null;
};

/** فك وثيقة كاملة إلى كائن عادي */
export const decodeFirestoreDocument = (doc: FirestoreDocument): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(doc.fields || {})) out[key] = decodeFsValue(value);
  return out;
};
