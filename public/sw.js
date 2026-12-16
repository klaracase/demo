const SHELL_CACHE = 'kc-beleg-ocr-shell-v7';
const APP_SHELL_URLS = [
  '/',
  '/en',
  '/ocr',
  '/en/ocr',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/theme-init.js',
  '/samples/eingangsrechnung.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL_URLS).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept or cache model weights (/models/*) or healthchecks: weights live in OPFS.
  if (
    url.pathname.startsWith('/models/') ||
    url.pathname === '/healthcheck' ||
    url.pathname === '/config.json'
  ) {
    return;
  }

  // Navigation requests: network-first with cached app shell fallback for offline launch.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          return (await caches.match('/ocr')) || (await caches.match('/'));
        }),
    );
    return;
  }

  // Static app shell assets (JS, CSS, fonts, WASM, icons, demo PNG): cache-first, populate on miss.
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    }),
  );
});
