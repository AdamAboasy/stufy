/* Smart Study Planner — service worker
 * - الملفات الثابتة (نفس الدومين): cache-first.
 * - صفحات التنقل: network-first مع رجوع لآخر نسخة لما الشبكة تقع.
 * - Firebase/Firestore/Auth وأي طلب خارجي: مبنلمسوش أبداً (البيانات دايماً من السيرفر).
 */
const VERSION = 'ssp-__BUILD__';
const SHELL = ['/', '/manifest.webmanifest', '/brand/mobile-icon.png', '/brand/app-icon.png', '/brand/favicon.svg'];

self.addEventListener('install', event => {
  // مش بنعمل skipWaiting هنا: لو النسخة الجديدة خدت مكان القديمة والصفحة لسه مفتوحة،
  // الصفحة القديمة بتطلب ملفات باسم قديم مش موجودة على السيرفر، والصفحة بتقع.
  // التبديل بيحصل بس لما التطبيق يقول للطالب «فيه نسخة جديدة» ويوافق.
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(SHELL)));
});

// النسخة الجديدة بتاخد مكان القديمة فوراً لما التطبيق يقول للطالب «فيه نسخة جديدة»
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase وغيره: مفيش كاش

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          const copy = res.clone();
          caches.open(VERSION).then(c => c.put('/', copy));
          return res;
        })
        .catch(() => caches.match('/'))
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

self.addEventListener('push', event => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }
  const note = payload.notification || payload;
  const extra = payload.data || {};
  const title = note.title || 'وقت المذاكرة';
  const body = note.body || '';
  const url = extra.url || DEFAULT_URL;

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
  const url = (event.notification.data && event.notification.data.url) || DEFAULT_URL;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if (client.url.startsWith(self.location.origin)) {
          await client.focus();
          if ('navigate' in client) await client.navigate(url);
          return;
        }
      }
      await self.clients.openWindow(url);
    })()
  );
});
