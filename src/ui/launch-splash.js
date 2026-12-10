/* Launch Splash with Slowpoke loading icon & OpenFreeMap vector tile/style preloading
   into tiles-style-v2 + tiles-gl-v2 (matches prefers-color-scheme: dark and EN/中文). */

import slowpokeUrl from './assets/slowpoke.png';

function isZhLocale() {
  try {
    if (typeof window !== 'undefined' && typeof window.language === 'string') {
      return window.language === 'zh';
    }
    return document.documentElement?.lang?.startsWith('zh') || localStorage.getItem('trip-lang') === 'zh';
  } catch {
    return false;
  }
}

function lonLatToTile(lon, lat, z) {
  const n = 1 << z;
  const x = Math.floor(((lon + 180) / 360) * n);
  const rad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return [x, y];
}

function pickPreloadTrip() {
  try {
    if (typeof window.trip === 'function') {
      const cur = window.trip();
      if (cur && Array.isArray(cur.spots) && cur.spots.length) return cur;
    }
    const dbObj = window.db;
    if (dbObj && Array.isArray(dbObj.trips) && dbObj.trips.length) {
      return dbObj.trips.find((t) => (t.spots || []).some((s) => !s.backup && typeof s.lat === 'number' && typeof s.lon === 'number')) || dbObj.trips[0];
    }
  } catch {}
  return null;
}

async function realPreloadMapAssets(onProgress) {
  const cache = typeof caches !== 'undefined' ? await caches.open('tiles-gl-v2').catch(() => null) : null;
  const styleCache = typeof caches !== 'undefined' ? await caches.open('tiles-style-v2').catch(() => null) : null;

  const fetchAndCache = async (url, targetCache = cache) => {
    try {
      if (targetCache) {
        const hit = await targetCache.match(url);
        if (hit) return hit;
      }
      const res = await fetch(url);
      if (res.ok && targetCache) await targetCache.put(url, res.clone());
      return res;
    } catch {
      return null;
    }
  };

  const isDark = Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
  const styleUrl = isDark
    ? 'https://tiles.openfreemap.org/styles/dark'
    : 'https://tiles.openfreemap.org/styles/positron';

  onProgress(18);
  const [styleRes, planetRes] = await Promise.all([
    fetchAndCache(styleUrl, styleCache || cache),
    fetchAndCache('https://tiles.openfreemap.org/planet', styleCache || cache)
  ]);
  onProgress(32);

  const spriteUrls = [];
  if (styleRes) {
    try {
      const st = await styleRes.clone().json();
      const rawSprites = typeof st?.sprite === 'string'
        ? [st.sprite]
        : Array.isArray(st?.sprite) ? st.sprite.map((x) => x?.url).filter(Boolean) : [];
      rawSprites.forEach((base) => {
        spriteUrls.push(`${base}@2x.json`, `${base}@2x.png`, `${base}.json`, `${base}.png`);
      });
    } catch {}
  }

  const tr = pickPreloadTrip();
  const spots = (tr?.spots || []).filter((s) => !s.backup && typeof s.lat === 'number' && typeof s.lon === 'number');

  let tmpl = null;
  if (planetRes) {
    try {
      const tj = await planetRes.clone().json();
      tmpl = tj?.tiles?.[0] || null;
    } catch {}
  }

  const keys = new Set();
  if (spots.length && tmpl) {
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const s of spots) {
      if (s.lon < minLon) minLon = s.lon;
      if (s.lon > maxLon) maxLon = s.lon;
      if (s.lat < minLat) minLat = s.lat;
      if (s.lat > maxLat) maxLat = s.lat;
    }
    const midLon = (minLon + maxLon) / 2;
    const midLat = (minLat + maxLat) / 2;
    for (const z of [7, 8, 9, 10]) {
      const [cx, cy] = lonLatToTile(midLon, midLat, z);
      keys.add(`${z}/${cx}/${cy}`);
      if (z >= 8) {
        for (const dx of [-1, 0, 1]) {
          for (const dy of [-1, 0, 1]) {
            const nx = cx + dx;
            const ny = cy + dy;
            const maxT = (1 << z) - 1;
            if (nx >= 0 && ny >= 0 && nx <= maxT && ny <= maxT) keys.add(`${z}/${nx}/${ny}`);
          }
        }
      }
    }
    for (const s of spots) {
      for (const z of [11, 12, 13, 14]) {
        const [x, y] = lonLatToTile(s.lon, s.lat, z);
        keys.add(`${z}/${x}/${y}`);
      }
    }
  }

  const tileUrls = tmpl
    ? [...keys].slice(0, 64).map((k) => {
        const [z, x, y] = k.split('/');
        return tmpl.replace('{z}', z).replace('{x}', x).replace('{y}', y);
      })
    : [];

  const allUrls = [...spriteUrls, ...tileUrls];
  if (!allUrls.length) {
    onProgress(92);
    return;
  }

  let done = 0;
  let idx = 0;
  const total = allUrls.length;
  const worker = async () => {
    while (idx < total) {
      const u = allUrls[idx++];
      await fetchAndCache(u);
      done++;
      onProgress(32 + Math.round((done / total) * 62));
    }
  };
  await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);

  const mapInst = window.glMap;
  if (mapInst && typeof mapInst.loaded === 'function' && !mapInst.loaded()) {
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 900);
      try {
        mapInst.once('load', () => { clearTimeout(timer); resolve(); });
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
  }
  onProgress(96);
}

export function initLaunchSplash() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  try {
    if (sessionStorage.getItem('trips_splash_done')) return;
    sessionStorage.setItem('trips_splash_done', '1');
  } catch {
    return;
  }

  const startedAt = Date.now();
  const MIN_MS = 900;
  const MAX_MS = 4000;
  const zh = isZhLocale();

  const splash = document.createElement('div');
  splash.id = 'app-launch-splash';
  splash.setAttribute('aria-hidden', 'true');

  const card = document.createElement('div');
  card.className = 'launch-card';

  const iconWrap = document.createElement('div');
  iconWrap.className = 'launch-icon-wrap is-slowpoke';
  const img = document.createElement('img');
  img.className = 'launch-icon';
  img.src = slowpokeUrl;
  img.alt = 'Slowpoke';
  img.width = 108;
  img.height = 43;
  iconWrap.appendChild(img);

  const title = document.createElement('strong');
  title.textContent = zh ? '旅程夥伴' : 'Trip Companion';

  const sub = document.createElement('span');
  sub.className = 'launch-sub';
  sub.textContent = zh ? '正在預載離線地圖…' : 'Preparing offline map…';

  const track = document.createElement('span');
  track.className = 'launch-track';
  const fill = document.createElement('span');
  fill.className = 'launch-fill';
  track.appendChild(fill);

  card.append(iconWrap, title, sub, track);
  splash.appendChild(card);
  document.body.appendChild(splash);

  const setPct = (pct) => {
    if (!fill.classList.contains('done')) {
      fill.style.width = `${Math.max(12, Math.min(98, pct))}%`;
    }
  };

  let finished = false;
  const finishSplash = () => {
    if (finished) return;
    finished = true;
    const wait = Math.max(0, MIN_MS - (Date.now() - startedAt));
    setTimeout(() => {
      fill.style.width = '100%';
      fill.classList.add('done');
      setTimeout(() => {
        splash.classList.add('leaving');
        setTimeout(() => splash.remove(), 320);
      }, 200);
    }, wait);
  };

  const startPreload = () => {
    realPreloadMapAssets(setPct).then(finishSplash).catch(finishSplash);
  };

  if (document.readyState === 'complete') startPreload();
  else window.addEventListener('load', startPreload, { once: true });
  setTimeout(finishSplash, MAX_MS);
}

initLaunchSplash();
