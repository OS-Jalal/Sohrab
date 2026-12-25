// Keeps the panel's own files, so the installed app opens at once and can say that it is offline.
// Nothing from /api/ is ever stored: found messages stay on the server.
const CACHE = 'sohrab-2';
const FILES = ['./', 'app.js', 'index.css', 'match.js', 'icon.svg', 'vazirmatn-arabic.woff2', 'vazirmatn-latin.woff2'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  // the newest first, so an upgrade shows at once; the copy is only for when the server cannot be reached
  event.respondWith(fetch(event.request)
    .then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
      }
      return response;
    })
    .catch(() => caches.match(event.request).then((found) => found || Response.error())));
});
