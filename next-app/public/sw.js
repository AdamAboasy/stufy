const CACHE_PREFIX = 'ssp-next-static-';
const CACHE = `${CACHE_PREFIX}1`;
const OFFLINE_PAGE = '/offline.html';
const STUDENT_ROUTE = '/student_dashboard';
const MOBILE_ICON = '/brand/mobile-icon.png';
const SHELL = [OFFLINE_PAGE, '/manifest.webmanifest', MOBILE_ICON, '/brand/icon-192.png', '/brand/icon-512.png', '/brand/icon-512-maskable.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)));
});

self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' && !url.pathname.startsWith('/api/')) {
    // Never cache a route that can include a student's profile or support data.
    event.respondWith(fetch(request).catch(async () =>
      (await caches.match(OFFLINE_PAGE, { cacheName: CACHE })) || Response.error()
    ));
    return;
  }

  if (!url.pathname.startsWith('/_next/static/') && !SHELL.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
    return response;
  })());
});

function reminderUrl(value) {
  if (typeof value !== 'string' || value === '/?tab=home') return STUDENT_ROUTE;
  try {
    const url = new URL(value, self.location.origin);
    return url.origin === self.location.origin ? url.pathname + url.search : STUDENT_ROUTE;
  } catch {
    return STUDENT_ROUTE;
  }
}

self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data?.json() || {}; } catch { payload = { body: event.data?.text() || '' }; }
  const note = payload.notification || payload;
  event.waitUntil(self.registration.showNotification(note.title || 'وقت المذاكرة', {
    body: note.body || '',
    icon: MOBILE_ICON,
    badge: MOBILE_ICON,
    lang: 'ar',
    dir: 'rtl',
    tag: 'daily-reminder',
    renotify: false,
    data: { url: reminderUrl(payload.data?.url) }
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = reminderUrl(event.notification.data?.url);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin !== self.location.origin) continue;
      await client.focus();
      await client.navigate(url);
      return;
    }
    await self.clients.openWindow(url);
  })());
});
