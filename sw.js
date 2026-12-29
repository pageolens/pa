const VERSION = '28cde46ec8';
const FILES = [
  './',
  './LICENSES.txt',
  './app.css',
  './fonts/noto-serif-latin-wght-normal.woff2',
  './fonts/roboto-condensed-latin-ext-wght-normal.woff2',
  './fonts/roboto-condensed-latin-wght-normal.woff2',
  './fonts/roboto-latin-ext-wght-normal.woff2',
  './fonts/roboto-latin-wght-normal.woff2',
  './fonts/roboto-mono-latin-ext-wght-normal.woff2',
  './fonts/roboto-mono-latin-wght-normal.woff2',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './img/logo.svg',
  './img/scene.jpg',
  './js/app.js',
  './js/core.js',
  './js/north.js',
  './js/photo.js',
  './js/sensors.js',
  './js/stamp.js',
  './js/store.js',
  './js/ui.js',
  './manifest.webmanifest',
];
// ---
const CACHE = 'pageolens-' + VERSION;

// Everything is stored on the first visit, so the app opens without a signal.
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('pageolens-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

self.addEventListener('message', e => { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // The start page is kept as './' only, because some hosts redirect index.html.
    const start = e.request.mode === 'navigate' && !e.request.url.includes('.txt');
    const hit = await cache.match(start ? './' : e.request, { ignoreSearch: true });
    return hit || fetch(e.request);
  })());
});
