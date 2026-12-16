/* ==========================================================================
   折页 (FOLD) · PWA 离线缓存 Service Worker (Network-First 策略，确保更新即时生效)
   ========================================================================== */

const CACHE_NAME = 'fold-zine-v49';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './css/styles.css',
  './js/data.js',
  './js/exif.js',
  './js/campus-map.js',
  './js/fox-roam.js',
  './js/storage.js',
  './js/qrcode.js',
  './js/renderer.js',
  './js/app.js',
  './assets/share-cover.jpg',
  './assets/campus-map.webp',
  './assets/campus-map-kawaii.webp',
  './assets/campus-map-anime.webp',
  './assets/campus-map-minimal.webp',
  './assets/sprite-cat.webp',
  './assets/sprite-animegirl.webp',
  './assets/fox-idle.webp',
  './assets/fox-walk-0.webp',
  './assets/fox-walk-1.webp',
  './assets/fox-walk-2.webp',
  './assets/fox-walk-3.webp',
  './assets/fox-walk-4.webp',
  './assets/fox-walk-5.webp'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-First: 在线时优先拉取最新版本并更新缓存，断网时无缝回退缓存
  event.respondWith(
    fetch(req)
      .then((networkRes) => {
        if (networkRes && networkRes.status === 200) {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return networkRes;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
