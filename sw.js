/* ===== Service Worker — العمل بدون إنترنت ===== */
const CACHE_NAME = 'hifz-pwa-v2';

const PRECACHE = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

const OFFLINE_URL = new URL('./index.html', self.location).href;

/* 1) التثبيت — تخزين الملفات الأساسية */
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(PRECACHE.map(async url => {
      try {
        await cache.add(new Request(url, { cache: 'reload' }));
      } catch (e) {
        console.warn('[SW] precache failed:', url, e);
      }
    }));
    await self.skipWaiting();
  })());
});

/* 2) التنشيط — حذف الكاش القديم */
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

/* stale-while-revalidate */
async function staleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  const networkPromise = fetch(request).then(res => {
    if (res && res.ok) {
      try { cache.put(request, res.clone()); } catch (e) {}
    }
    return res;
  }).catch(() => null);
  return cached || (await networkPromise) || Response.error();
}

/* 3) الجلب */
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  /* Supabase (API + Storage): شبكة فقط بدون كاش */
  if (url.hostname.endsWith('.supabase.co')) return;

  /* فتح الصفحة: شبكة أولاً، ثم الكاش */
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req);
        const cache = await caches.open(CACHE_NAME);
        cache.put(req, fresh.clone()).catch(() => {});
        cache.put(OFFLINE_URL, fresh.clone()).catch(() => {});
        return fresh;
      } catch (e) {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match(req))
          || (await cache.match(OFFLINE_URL))
          || (await cache.match('./'))
          || new Response('غير متاح بدون إنترنت', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
      }
    })());
    return;
  }

  /* نفس الأصل + CDN: stale-while-revalidate */
  if (
    url.origin === self.location.origin ||
    /cdn\.jsdelivr\.net$/i.test(url.hostname) ||
    /unpkg\.com$/i.test(url.hostname)
  ) {
    event.respondWith(staleWhileRevalidate(req));
    return;
  }
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});