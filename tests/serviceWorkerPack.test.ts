/**
 * حزمة الأوفلاين وملكيتها — اختبار تنفيذي للـservice worker.
 * ==========================================================
 * خطر حقيقي كان موجود: النسخة المخزّنة من حزمة الأوفلاين ** فيها إجابات**،
 * والكاش (Cache Storage) مشترك بين كل الحسابات على نفس المتصفح. من غير
 * ربط النسخة بمالكها، أي حد يدخل على الجهاز بعد صاحب الحزمة بياخد
 * إجاباته — من غير تحقق من الهوية ولا من الاستحقاق ولا من حدود الباقة.
 *
 * الاختبار ده بيشغّل `public/sw.js` نفسه (مش نسخة منه) في بيئة Node
 * بـcaches وfetch وهميين، وبيتأكد إن الـworker:
 *   ١) مش بيرجّع أي نسخة فيها إجابات لحد تاني،
 *   ٢) بيرجّعها لصاحبها بس،
 *   ٣) النسخة الساكنة العامة (من غير إجابات) بتفضل متاحة للكل،
 *   ٤) مسارات /api/ ما بتتخزّنش خالص.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SW_PATH = path.join(ROOT, '..', 'public', 'sw.js');
const PACK_CACHE = 'ssp-question-packs-v1';
const OWNER_HEADER = 'x-ssp-pack-owner';
const OWNER_KEY = '/__ssp_pack_owner__';

interface FakeEntry {
  body: string;
  headers: Record<string, string>;
}

interface FakeWorld {
  /** اسم الكاش ← (رابط ← محتوى) */
  caches: Map<string, Map<string, FakeEntry>>;
  fetched: string[];
  handlers: Map<string, (event: unknown) => void>;
  respondWith: (value: Promise<unknown>) => void;
  source: string;
}

/** بينزّل `public/sw.js` جوه بيئة وهمية وبيجيب معالجاته */
const loadServiceWorker = async (): Promise<FakeWorld> => {
  const source = await readFile(SW_PATH, 'utf8');
  const caches = new Map<string, Map<string, FakeEntry>>();
  const fetched: string[] = [];
  const handlers = new Map<string, (event: unknown) => void>();

  const openCache = async (name: string): Promise<Map<string, FakeEntry>> => {
    if (!caches.has(name)) caches.set(name, new Map<string, FakeEntry>());
    return caches.get(name) as Map<string, FakeEntry>;
  };

  const cacheStorage = {
    open: async (name: string) => {
      const store = await openCache(name);
      return {
        put: async (request: unknown, response: unknown) => {
          const url = typeof request === 'string' ? request : String((request as { url: string }).url);
          const res = response as { text: () => Promise<string>; headers: { get: (n: string) => string | null } };
          const headers: Record<string, string> = {};
          const owner = res.headers.get(OWNER_HEADER);
          if (owner) headers[OWNER_HEADER] = owner;
          store.set(url, { body: await res.text(), headers });
        },
        delete: async (request: unknown) => {
          const url = typeof request === 'string' ? request : String((request as { url: string }).url);
          return store.delete(url);
        },
        match: async (request: unknown) => {
          const url = typeof request === 'string' ? request : String((request as { url: string }).url);
          const entry = store.get(url);
          if (!entry) return undefined;
          return {
            headers: { get: (name: string) => entry.headers[name.toLowerCase()] ?? null },
            text: async () => entry.body
          };
        },
        keys: async () =>
          [...store.keys()].map(url => ({ url: new URL(url, 'https://ssp.test').toString() }))
      };
    },
    keys: async () => [...caches.keys()],
    match: async (request: unknown) => {
      const url = typeof request === 'string' ? request : String((request as { url: string }).url);
      for (const store of caches.values()) {
        const entry = store.get(url);
        if (entry) {
          return {
            headers: { get: (name: string) => entry.headers[name.toLowerCase()] ?? null },
            text: async () => entry.body
          };
        }
      }
      return undefined;
    },
    delete: async (name: string) => caches.delete(name)
  };

  const self = {
    location: { origin: 'https://ssp.test' },
    clients: {
      matchAll: async () => [],
      openWindow: async () => undefined,
      claim: async () => undefined
    },
    registration: { showNotification: async () => undefined },
    skipWaiting: () => undefined,
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      handlers.set(type, handler);
    }
  };

  const fakeFetch = async (input: RequestInfo | URL): Promise<Response> => {
    // الطلب في الـworker بيتبعت كـRequest object، فنصوّل الـURL صح
    const raw = input as unknown as { url?: string };
    const url = typeof raw?.url === 'string' ? raw.url : String(input);
    fetched.push(url);
    return new Response(JSON.stringify({ from: 'network' }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    });
  };

  // ننفّذ الملف كما هو: `self` و`caches` و`fetch` متغيرات حرة.
  const run = new Function('self', 'caches', 'fetch', source);
  run(self, cacheStorage, fakeFetch);

  const world: FakeWorld = {
    caches,
    fetched,
    handlers,
    respondWith: () => undefined,
    source
  };
  return world;
};

interface FetchEvent {
  request: { url: string; method: string; mode: string; headers: { get: (n: string) => string | null } };
  respondWith: (value: Promise<unknown>) => void;
}

/** يحاكي طلب شبكة من الـworker ويرجّع الرد اللي راح يخدمه */
const fireFetch = async (
  world: FakeWorld,
  path: string,
  options: { mode?: string } = {}
): Promise<{ served: 'cache' | 'network' | 'passthrough'; body: string }> => {
  const handler = world.handlers.get('fetch');
  assert.ok(handler, 'الـworker لازم يسجّل معالج fetch');
  const url = `https://ssp.test${path}`;
  let settled: Promise<unknown> | null = null;
  const event = {
    request: {
      url,
      method: 'GET',
      mode: options.mode ?? 'no-cors',
      headers: { get: () => null }
    },
    respondWith: (value: Promise<unknown>) => {
      settled = value;
    }
  } as FetchEvent;
  handler(event);
  // مسارات /api/ بيتخطّاها الـworker خالص (المتصفح هو اللي بيطلبها)
  if (!settled) return { served: 'passthrough', body: '' };
  const response = (await (settled as unknown as Promise<Response>)) as Response;
  const body = await response.text();
  return { served: world.fetched.includes(url) ? 'network' : 'cache', body };
};

/** يحط النسخة المخزّنة في كاش الحزمة (زي ما الحزمة بتنزّله) */
const putPackEntry = (world: FakeWorld, path: string, owner: string | null, body: string): void => {
  const store = world.caches.get(PACK_CACHE) ?? new Map<string, FakeEntry>();
  if (!world.caches.has(PACK_CACHE)) world.caches.set(PACK_CACHE, store);
  store.set(`https://ssp.test${path}`, {
    body,
    headers: owner ? { [OWNER_HEADER]: owner } : {}
  });
};

/** يبعت رسالة «مالك النسخة» للـworker زي ما الصفحة بتعمل */
const setOwner = (world: FakeWorld, owner: string): void => {
  const handler = world.handlers.get('message');
  assert.ok(handler, 'الـworker لازم يسجّل معالج message');
  handler({ data: { type: 'SET_PACK_OWNER', owner } });
};

test('the service worker knows about pack ownership', async () => {
  const world = await loadServiceWorker();
  assert.ok(world.source.includes('SET_PACK_OWNER'), 'الـworker لازم يسمع تغيير مالك النسخة');
  assert.ok(world.source.includes(OWNER_HEADER), 'الـworker لازم يقرأ هيدر الملكية');
});

test('a pack owned by another account is never served', async () => {
  const world = await loadServiceWorker();
  putPackEntry(world, '/data/questions/g_sec-1_arabic_ar.json', 'uid-a', '{"answers":"secret"}');

  // الحساب الحالي (uid-b) ما يشوفش نسخة uid-a
  setOwner(world, 'uid-b');
  const result = await fireFetch(world, '/data/questions/g_sec-1_arabic_ar.json');
  assert.equal(result.served, 'network', 'النسخة بتتنزل من الشبكة، مش من كاش حد تاني');
  assert.ok(!result.body.includes('secret'), 'إجابات حد تاني ما تتردش');
});

test('the owner does get their own pack served offline', async () => {
  const world = await loadServiceWorker();
  putPackEntry(world, '/data/questions/g_sec-1_arabic_ar.json', 'uid-a', '{"answers":"mine"}');

  setOwner(world, 'uid-a');
  const result = await fireFetch(world, '/data/questions/g_sec-1_arabic_ar.json');
  assert.equal(result.served, 'cache', 'صاحب النسخة بياخدها من الكاش (أوفلاين)');
  assert.ok(result.body.includes('mine'), 'صاحب النسخة بياخد إجاباته');
});

test('with no known owner no owned pack is served', async () => {
  const world = await loadServiceWorker();
  putPackEntry(world, '/data/questions/g_sec-1_arabic_ar.json', 'uid-a', '{"answers":"secret"}');

  // مفيش رسالة من الصفحة ⇒ قفل افتراضي
  const result = await fireFetch(world, '/data/questions/g_sec-1_arabic_ar.json');
  assert.equal(result.served, 'network', 'من غير مالك معروف مفيش نسخة إجابات بتتخدم');
  assert.ok(!result.body.includes('secret'));
});

test('the public static bank stays shared', async () => {
  const world = await loadServiceWorker();
  putPackEntry(world, '/data/questions/g_sec-1_arabic_ar.json', null, '{"public":"bank"}');

  setOwner(world, 'uid-b');
  const result = await fireFetch(world, '/data/questions/g_sec-1_arabic_ar.json');
  assert.equal(result.served, 'cache', 'النسخة الساكنة العامة متاحة للجميع');
  assert.ok(result.body.includes('public'));
});

test('api responses are never cached', async () => {
  const world = await loadServiceWorker();
  const result = await fireFetch(world, '/api/question-answers?bank=x');
  assert.equal(result.served, 'passthrough', 'الـworker ما يتدخلش في /api/ خالص');
  for (const store of world.caches.values()) {
    assert.equal(
      [...store.keys()].some(url => url.includes('/api/')),
      false,
      'ردود /api ما بتتخزّنش في أي كاش'
    );
  }
});
