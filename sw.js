// Cache-first app shell so PageMark launches fully offline. Bump VERSION when files change.
const VERSION = 'pagemark-v1';
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './css/app.css', './css/reader.css', './css/notebook.css',
  './js/main.js', './js/db.js', './js/store.js', './js/mock.js', './js/ui.js', './js/icons.js',
  './js/library.js', './js/sheets.js', './js/importer.js', './js/reader.js', './js/engines.js',
  './js/notebook.js', './js/backup.js',
  './vendor/pdf.min.mjs', './vendor/pdf.worker.min.mjs', './vendor/jszip.min.js', './vendor/epub.min.js',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // Stale-while-revalidate: instant offline launch, quietly refreshed when online.
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    return hit || (await net) || cache.match('./index.html');
  }));
});
