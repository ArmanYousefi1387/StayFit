/* ═══════════════════════════════════════════════════════
   FitPulse PWA — sw.js (Service Worker)
   کش‌گذاری فایل‌ها برای کارکرد آفلاین
═══════════════════════════════════════════════════════ */

const CACHE_NAME    = 'fitpulse-v1';
const CACHE_OFFLINE = 'fitpulse-offline-v1';

/** فایل‌هایی که باید کش شوند */
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  // فونت‌های گوگل (در صورت باز بودن اینترنت هنگام نصب)
  'https://fonts.googleapis.com/css2?family=Vazirmatn:wght@300;400;500;600;700;900&family=Lalezar&display=swap',
];

/* ── Install: کش کردن فایل‌های اصلی ── */
self.addEventListener('install', (event) => {
  console.log('[SW] Installing...');
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log('[SW] Caching app shell');
      // برخی منابع ممکن است fail شوند (مثلاً فونت‌ها در آفلاین)، پس جداگانه handle می‌کنیم
      return Promise.allSettled(
        ASSETS_TO_CACHE.map(url =>
          cache.add(url).catch(err =>
            console.warn('[SW] Could not cache:', url, err.message)
          )
        )
      );
    }).then(() => self.skipWaiting())
  );
});

/* ── Activate: حذف کش‌های قدیمی ── */
self.addEventListener('activate', (event) => {
  console.log('[SW] Activating...');
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k !== CACHE_NAME && k !== CACHE_OFFLINE)
          .map(k => {
            console.log('[SW] Deleting old cache:', k);
            return caches.delete(k);
          })
      )
    ).then(() => self.clients.claim())
  );
});

/* ── Fetch: استراتژی Cache First با Fallback به Network ── */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // فقط درخواست‌های GET را مدیریت می‌کنیم
  if (request.method !== 'GET') return;

  // درخواست‌های کروم (chrome-extension) را رد می‌کنیم
  if (url.protocol === 'chrome-extension:') return;

  event.respondWith(
    caches.match(request).then(cachedResponse => {
      if (cachedResponse) {
        // اگر در کش موجود است، از کش برمی‌گردانیم
        return cachedResponse;
      }

      // در غیر این صورت، از شبکه دریافت می‌کنیم
      return fetch(request).then(networkResponse => {
        // فایل‌های مهم را در کش ذخیره می‌کنیم
        if (
          networkResponse.ok &&
          (url.origin === self.location.origin ||
           url.hostname === 'fonts.googleapis.com' ||
           url.hostname === 'fonts.gstatic.com')
        ) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(request, responseToCache);
          });
        }
        return networkResponse;
      }).catch(() => {
        // اگر هم کش نداشتیم و هم شبکه قطع بود
        if (request.destination === 'document') {
          return caches.match('./index.html');
        }
      });
    })
  );
});

/* ── پیام از صفحه اصلی ── */
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
