/* Smart Study Planner — service worker
 * - الملفات الثابتة (نفس الدومين): cache-first.
 * - صفحات التنقل: network-first مع رجوع لآخر نسخة لما الشبكة تقع.
 * - Firebase/Firestore/Auth وأي طلب خارجي: مبنلمسوش أبداً (البيانات دايماً من السيرفر).
 */
const VERSION = 'ssp-__BUILD__';
// كاش حزمة أسئلة الأسبوع للأوفلاين: الطالب بينزّلها بنفسه، فما بتتمسحش
// مع تحديث التطبيق. الاسم والهيدر لازم يطابقوا src/lib/offlinePacks.ts
const PACK_CACHE = 'ssp-question-packs-v1';
const PACK_DOWNLOAD_HEADER = 'x-ssp-pack-download';
// هيدر ملكية النسخة المخزّنة: فيه uid صاحب الحزمة. من غير هيدر معناها
// النسخة الساكنة العامة (من غير إجابات) — دي مش محتاجة مالك.
const PACK_OWNER_HEADER = 'x-ssp-pack-owner';
// المفتاح اللي بنحفظ فيه مالك النسخة جوه كاش الحزمة (عشان الـworker لما
// يرجع من جديد (اتقفل من المتصفح) يعرف مين صاحب النسخة المخزّنة).
const PACK_OWNER_KEY = '/__ssp_pack_owner__';
const SHELL = ['/', '/manifest.webmanifest', '/brand/mobile-icon.png', '/brand/app-icon.png', '/brand/favicon.svg'];
// ملفات البناء نفسها (JS/CSS/الخط) — postbuild بيحقنها هنا من index.html،
// عشان أول زيارة وبعدها قطع نت ما يسيبش الطالب قدام شاشة بداية واقفة.
const ASSETS = [/*__SHELL_ASSETS__*/];

self.addEventListener('install', event => {
  // مش بنعمل skipWaiting هنا: لو النسخة الجديدة خدت مكان القديمة والصفحة لسه مفتوحة،
  // الصفحة القديمة بتطلب ملفات باسم قديم مش موجودة على السيرفر، والصفحة بتقع.
  // التبديل بيحصل بس لما التطبيق يقول للطالب «فيه نسخة جديدة» ويوافق.
  event.waitUntil(
    caches.open(VERSION).then(async cache => {
      await cache.addAll(SHELL);
      // الأصول بأفضل جهد: ملف واحد بايظ ما يوقعش تثبيت الـworker كله
      await Promise.allSettled(ASSETS.map(asset => cache.add(asset)));
    })
  );
});

// النسخة الجديدة بتاخد مكان القديمة فوراً لما التطبيق يقول للطالب «فيه نسخة جديدة»
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
  // مالك النسخة الحالي (uid صاحب الجلسة). من غير رسايل دي الـworker
  // بيرجّعش أي نسخة فيها إجابات — قفل افتراضي (fail-closed).
  if (event.data && event.data.type === 'SET_PACK_OWNER') {
    const owner = typeof event.data.owner === 'string' ? event.data.owner : '';
    setCurrentOwner(owner);
  }
});

/* ------------------------------------------------------------------ */
/*  ملكية حزمة الأوفلاين (الإجابات المخزّنة على الجهاز)                 */
/* ------------------------------------------------------------------ */

let currentOwner = '';

/** UID بتاع Firebase: حروف وأرقام وشرطات بس */
const normalizeOwner = value => {
  const text = typeof value === 'string' ? value.trim() : '';
  return /^[A-Za-z0-9_-]{1,128}$/.test(text) ? text : '';
};

/** يحفظ المالك في الذاكرة وفي كاش الحزمة (عشان يفضل بعد إعادة تشغيل الـworker) */
const setCurrentOwner = owner => {
  currentOwner = normalizeOwner(owner);
  caches
    .open(PACK_CACHE)
    .then(cache => cache.put(PACK_OWNER_KEY, new Response(currentOwner, { headers: { 'content-type': 'text/plain' } })))
    .catch(() => undefined);
  // النسخة اللي ملكها حد تاني ما تفضلش على الجهاز
  purgeForeignPacks();
};

/** يقرأ المالك المحفوظ (لما الـworker يرجع من جديد) */
const restoreOwner = async () => {
  if (currentOwner) return currentOwner;
  try {
    const cache = await caches.open(PACK_CACHE);
    const res = await cache.match(PACK_OWNER_KEY);
    if (res) currentOwner = normalizeOwner(await res.text());
  } catch {
    /* كاش مش متاح — نفضل بمالك فاضي (قفل افتراضي) */
  }
  return currentOwner;
};

/**
 * النسخة المخزّنة دي ملكها الجلسة الحالية؟
 * - من غير هيدر ⇒ النسخة الساكنة العامة (من غير إجابات) ⇒ أي حد ياخدها.
 * - مع هيدر ⇒ لازم يطابق المالك الحالي بالظبط.
 */
const belongsToCurrentOwner = res => {
  if (!res) return false;
  const owner = normalizeOwner(res.headers.get(PACK_OWNER_HEADER));
  if (!owner) return true;
  return !!currentOwner && owner === currentOwner;
};

/** يمسح النسخ المخزّنة اللي ملكها حد تاني (تلميح: الباقة اللي بتتنزّل تنتمي لصاحبها) */
const purgeForeignPacks = async () => {
  try {
    const cache = await caches.open(PACK_CACHE);
    const requests = await cache.keys();
    for (const request of requests) {
      if (request.url.endsWith(PACK_OWNER_KEY)) continue;
      const res = await cache.match(request);
      if (!res) continue;
      const owner = normalizeOwner(res.headers.get(PACK_OWNER_HEADER));
      if (owner && owner !== currentOwner) {
        await cache.delete(request);
      }
    }
  } catch {
    /* تنظيف best-effort */
  }
};

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== PACK_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase وغيره: مفيش كاش
  // ردود الخادم الحية عمرها ما تتكاش: /api وملف رقم البناء دايماً من الشبكة
  if (url.pathname.startsWith('/api/') || url.pathname === '/build.json') return;
  // تنزيل حزمة الأوفلاين أو تحديثها: الطلب يروح للشبكة على طول والصفحة
  // بتخزّن الرد في كاش الحزمة بنفسها. من غير كده قاعدة cache-first اللي
  // تحت كانت هترجّع النسخة القديمة والتحديث يبقى شكلي.
  if (req.headers.get(PACK_DOWNLOAD_HEADER) === '1') return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          // صفحة خطأ (404/500) ما تتخزنش مكان الشل، وإلا الأوفلاين يفتح على الخطأ
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then(c => c.put('/', copy));
          }
          return res;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // بنك الأسئلة: لو النسخة المخزّنة فيها إجابات (حزمة الأوفلاين) لازم
  // تكون ملك الجلسة الحالية — غير كده بنجيبها من الشبكة بدل ما نرجّع
  // إجابات حد تاني من على نفس الجهاز.
  if (url.pathname.startsWith('/data/questions/')) {
    event.respondWith(
      restoreOwner()
        .then(() => caches.match(req))
        .then(hit => {
          if (hit && belongsToCurrentOwner(hit)) return hit;
          return fetch(req).then(res => {
            if (res.ok && res.type === 'basic') {
              const copy = res.clone();
              caches.open(VERSION).then(c => c.put(req, copy));
            }
            return res;
          });
        })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(
      hit =>
        hit ||
        fetch(req).then(res => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(VERSION).then(c => c.put(req, copy));
          }
          return res;
        })
    )
  );
});


/* ------------------------------------------------------------------ */
/*  التذكير اليومي (web push)                                          */
/*  تذكير واحد في اليوم: نفس الـ tag بيستبدل أي إشعار قديم بدل ما يكوّم  */
/* ------------------------------------------------------------------ */

const REMINDER_TAG = 'daily-reminder';
const DEFAULT_URL = '/?tab=home';

// رابط الإشعار يفضل على نفس الدومين دايماً: رابط خارجي أو javascript:
// في payload بايظ/مخترق ما يفتحش حاجة بره التطبيق
const safeNotificationUrl = raw => {
  if (typeof raw !== 'string' || !raw) return DEFAULT_URL;
  try {
    const url = new URL(raw, self.location.origin);
    return url.origin === self.location.origin ? url.pathname + url.search + url.hash : DEFAULT_URL;
  } catch {
    return DEFAULT_URL;
  }
};

self.addEventListener('push', event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }
  // payload ممكن يبقى null أو نص أو رقم لو الإرسال بايظ: ما نوقعش المعالج
  if (!payload || typeof payload !== 'object') payload = {};
  const note = payload.notification && typeof payload.notification === 'object'
    ? payload.notification
    : payload;
  const extra = payload.data && typeof payload.data === 'object' ? payload.data : {};
  const title = typeof note.title === 'string' && note.title ? note.title : 'وقت المذاكرة';
  const body = typeof note.body === 'string' ? note.body : '';
  const url = safeNotificationUrl(extra.url);

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/brand/mobile-icon.png',
      badge: '/brand/mobile-icon.png',
      lang: 'ar',
      dir: 'rtl',
      tag: REMINDER_TAG,
      renotify: false,
      data: { url }
    })
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = safeNotificationUrl(event.notification.data && event.notification.data.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        // مقارنة origin دقيقة: startsWith كانت بتعدّي example.com.evil.com
        let sameOrigin = false;
        try {
          sameOrigin = new URL(client.url).origin === self.location.origin;
        } catch {
          sameOrigin = false;
        }
        if (sameOrigin) {
          await client.focus();
          if ('navigate' in client) await client.navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    })()
  );
});
