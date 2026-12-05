// Caches the app so it opens without signal (e.g. on a train in Japan).
// Deploy: bump V here AND the ?v= ids in index.html (same value), e.g. with: sed -i 's/121-add-jan1-kisarazu-fukubukuro/NEW/g' sw.js index.html
const V = '121-add-jan1-kisarazu-fukubukuro';
const VERSION = 'trips-v' + V;
const q = f => f + '?v=' + V;
const SHELL = ['./', 'index.html', 'manifest.webmanifest', q('style.css'), q('ios.css'), q('nearby-fixes.css'), q('disc-map-fix.css'),
  ...['locale', 'seed', 'seed-research', 'store', 'fashion-catalog', 'places', 'japan-chains', 'reco', 'fx', 'receipt', 'receipt-ocr-fixes', 'locate', 'splitter',
    'firebase-config', 'sync', 'ai', 'discovery', 'csv', 'xlsx', 'xlsx-v2', 'map-enhancements', 'backup-coords', 'app', 'slowpoke', 'nearby-fixes', 'visited', 'trip-ux-fixes', 'ux-feedback-fixes', 'pwa-onboarding'].map(n => q(n + '.js'))];
const OPTIONAL = ['icons/slowpoke.png', 'slowpoke.png', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js',
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(async c => { await Promise.all(SHELL.map(u => c.add(new Request(u, { cache: 'reload' })))); await Promise.allSettled(OPTIONAL.map(x => c.add(x))); }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('trips-v') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Map tiles (OpenFreeMap WebGL vector tiles + OSM fallback): cache viewed areas offline.
  if (url.hostname === 'tiles.openfreemap.org' || url.hostname === 'tile.openstreetmap.org') {
    const cacheName = url.hostname === 'tiles.openfreemap.org' ? 'tiles-gl-v1' : 'tiles-v2';
    e.respondWith(caches.open(cacheName).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      try {
        const res = await fetch(e.request);
        if (res.ok) { c.put(e.request, res.clone()); c.keys().then(ks => ks.length > 600 && Promise.all(ks.slice(0, ks.length - 500).map(k => c.delete(k)))); }
        return res;
      } catch { return Response.error(); }
    }));
    return;
  }
  // Pages (index.html): network first so a new deploy shows on the very next load; cache only when offline.
  if (url.origin === location.origin && (e.request.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html'))) {
    e.respondWith(caches.open(VERSION).then(async c => {
      try { const res = await fetch(e.request, { cache: 'no-cache' }); if (res.ok) c.put(e.request, res.clone()); return res; }
      catch { return (await c.match(e.request, { ignoreSearch: true })) || (await c.match('index.html')) || (await c.match('./')) || Response.error(); }
    }));
    return;
  }
  // App files & map SDKs: serve from cache, refresh in the background.
  if (url.origin === location.origin || url.hostname === 'cdnjs.cloudflare.com' || url.hostname === 'unpkg.com') {
    e.respondWith(caches.open(VERSION).then(async c => {
      const hit = await c.match(e.request);
      const net = fetch(e.request).then(res => { if (res.ok) c.put(e.request, res.clone()); return res; });
      if (hit) { net.catch(() => {}); return hit; }
      return net.catch(() => Response.error());
    }));
  }
});
