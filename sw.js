// Legacy standalone service worker stub.
// Production builds use vite-plugin-pwa (Workbox) which generates dist/sw.js automatically.
const VERSION = 'trip-companion-v2-clean';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('trips-v')).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
