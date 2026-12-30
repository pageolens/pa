const VERSION = 'a7e6e2b30a';
const FILES = [
  ['./', 'sha256-SDx6GibB84rDllsCwhI/uFCa2LlX0txQdGHpKsnK2EY='],
  ['./LICENSES.txt', 'sha256-C7T8J6853e1hHPUEnNcWQ3BSY1RcjAy3gxl7NfkOEXU='],
  ['./app.css', 'sha256-0WvPAGFQQikC0/E6yI6N+2mfARpgXXnLX0urH+KfUTs='],
  ['./fonts/noto-serif-latin-wght-normal.woff2', 'sha256-tdoVQUs3w1ffbooyzgW3jX2ocR19ceZsUmRrIN3UVzI='],
  ['./fonts/roboto-condensed-latin-ext-wght-normal.woff2', 'sha256-53umr6nVH6n1gxCqYetjEplD9wpIBPNCA9fpYsezqXg='],
  ['./fonts/roboto-condensed-latin-wght-normal.woff2', 'sha256-/DoO0T4WvhrnORl3KGc0SRirVyE1QdZSjDTr1ZjXmy4='],
  ['./fonts/roboto-latin-ext-wght-normal.woff2', 'sha256-izcgNJnbj1DFPrKB2Fo2uSNYdM67rfrWTv4FvvuliHE='],
  ['./fonts/roboto-latin-wght-normal.woff2', 'sha256-8+rBpB21f95vfDY7mYq5Al1gqlt7iauDKHw8q36wWpo='],
  ['./fonts/roboto-mono-latin-ext-wght-normal.woff2', 'sha256-QSaYM0jOQhByqhpj7Ir3/Dec3gtKLecreyp1xION4OM='],
  ['./fonts/roboto-mono-latin-wght-normal.woff2', 'sha256-2GmahurA5A/Z4RSSu06DEy1UXXRNUNYm0AQECrKvxko='],
  ['./icons/icon-180.png', 'sha256-2pXM/cQaefHVBClz3xsZy60I9MyrH7xJd2WUHkEo+uc='],
  ['./icons/icon-192.png', 'sha256-6yNwixmk7hjbkr35t8eFQXdUG01lsnHdo6AxnwA7eSo='],
  ['./icons/icon-512.png', 'sha256-DL8SVOuAvWN4f6c1zIJLWjP5DphlF9CcuW1XnQHudMU='],
  ['./img/logo.svg', 'sha256-VBvRZ019bCKsU2d47wkA2Kwy9q5b6gzVAR8FsAfIEh8='],
  ['./img/scene.jpg', 'sha256-8Wk3OVgKVbkI2c6nYg2eiPPR9MP8FublwY8IJanRFQE='],
  ['./js/app.js', 'sha256-oYnSMdBOS0Q9QXhy2EdUlv8+I/awkRAgEd3pj0JNp70='],
  ['./js/core.js', 'sha256-PRanNvuRIo1R35GAblgYvy5tVRXB3Osb/OF5wmnr9XY='],
  ['./js/map.js', 'sha256-whzYx3pMR/iVPf9h8iCPKxq1EvNRi0gjHUtUPI2qP5U='],
  ['./js/north.js', 'sha256-aD4y78ta1pbNnchS8gm7TqgJq+Bt7LyF09CEyc+nen0='],
  ['./js/photo.js', 'sha256-xls4qPYTLZRFOdD+cw53PgbAYBBRBGus1XWuT+0W2Yo='],
  ['./js/sensors.js', 'sha256-4bKx6UJoDtuULJx8TpnvAvOeGn7o2u8wXZlmNoBt9BM='],
  ['./js/stamp.js', 'sha256-3jcc2AcPRUqg3PRXCiKoZDjmyO2b14ulQhiIfivu3U8='],
  ['./js/store.js', 'sha256-xZHW/q1ebxfCd4ZepAu4I1z0RjPU9Sq8rJRdI4WPVNw='],
  ['./js/ui.js', 'sha256-fQ4cqJRGgKv4ULvXiwS+D11nvBqVXi8DcGgvr40VLpU='],
  ['./manifest.webmanifest', 'sha256-/1FrRDtsrtuofS+N6WIDIfWT7aOyTH4qiC6LeVG24Z4='],
];
// ---
const CACHE = 'pageolens-' + VERSION;

// Everything is stored on the first visit, so the app opens without a signal. A file that does not match
// its fingerprint stops the whole install, and the page tries again.
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map(([f, integrity]) => new Request(f, { cache: 'reload', integrity })));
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
