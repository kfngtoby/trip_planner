'use strict';
/* Unified Slowpoke launch splash with REAL map style, sprites, overview z=7..10 + spot z=11..14 vector-tile preloading
   into tiles-gl-v1 + Poketan-inspired Add to Home Screen onboarding (live EN/中文 sync on langchange). */
(function () {
  const isStandalone = () =>
    window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const zh = () => typeof language !== 'undefined' && language === 'zh';

  function lonLatToTile(lon, lat, z) {
    const n = 1 << z;
    const x = Math.floor(((lon + 180) / 360) * n);
    const rad = (lat * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
    return [x, y];
  }

  function pickPreloadTrip() {
    try {
      if (typeof trip === 'function') {
        const cur = trip();
        if (cur && Array.isArray(cur.spots) && cur.spots.length) return cur;
      }
      if (typeof db !== 'undefined' && Array.isArray(db?.trips) && db.trips.length) {
        return db.trips.find(t => (t.spots || []).some(s => !s.backup && typeof s.lat === 'number' && typeof s.lon === 'number')) || db.trips[0];
      }
    } catch {}
    return null;
  }

  async function realPreloadMapAssets(onProgress) {
    const cache = 'caches' in window ? await caches.open('tiles-gl-v2').catch(() => null) : null;
    const styleCache = 'caches' in window ? await caches.open('tiles-style-v2').catch(() => null) : null;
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

    onProgress(16);
    const [styleRes, planetRes] = await Promise.all([
      fetchAndCache(styleUrl, styleCache || cache),
      fetchAndCache('https://tiles.openfreemap.org/planet', styleCache || cache)
    ]);
    onProgress(30);

    const spriteUrls = [];
    if (styleRes) {
      try {
        const st = await styleRes.clone().json();
        const rawSprites = typeof st?.sprite === 'string'
          ? [st.sprite]
          : Array.isArray(st?.sprite) ? st.sprite.map(x => x?.url).filter(Boolean) : [];
        rawSprites.forEach(base => {
          spriteUrls.push(`${base}@2x.json`, `${base}@2x.png`, `${base}.json`, `${base}.png`);
        });
      } catch {}
    }

    const tr = pickPreloadTrip();
    const spots = (tr?.spots || []).filter(s => !s.backup && typeof s.lat === 'number' && typeof s.lon === 'number');

    let tmpl = null;
    if (planetRes) {
      try {
        const tj = await planetRes.clone().json();
        tmpl = tj?.tiles?.[0] || null;
      } catch {}
    }

    const keys = new Set();
    if (spots.length && tmpl) {
      let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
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
              const nx = cx + dx, ny = cy + dy, maxT = (1 << z) - 1;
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
      ? [...keys].slice(0, 64).map(k => {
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
        onProgress(30 + Math.round((done / total) * 64));
      }
    };
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);

    if (typeof glMap !== 'undefined' && glMap && typeof glMap.loaded === 'function' && !glMap.loaded()) {
      await new Promise(resolve => {
        const timer = setTimeout(resolve, 900);
        try {
          glMap.once('load', () => { clearTimeout(timer); resolve(); });
        } catch {
          clearTimeout(timer);
          resolve();
        }
      });
    }
    onProgress(96);
  }

  /* 1. Unified launch splash */
  if (!sessionStorage.getItem('trips_splash_done')) {
    sessionStorage.setItem('trips_splash_done', '1');
    const startedAt = Date.now();
    const MIN_MS = 1100;
    const MAX_MS = 4500;
    const splash = document.createElement('div');
    splash.id = 'app-launch-splash';
    splash.setAttribute('aria-hidden', 'true');
    splash.innerHTML = `
      <div class="launch-card">
        <img src="slowpoke.png" alt="" width="108" height="94">
        <strong>Trips</strong>
        <span class="launch-track"><span class="launch-fill"></span></span>
      </div>`;
    document.body.appendChild(splash);
    const fill = splash.querySelector('.launch-fill');
    const setPct = pct => {
      if (fill && !fill.classList.contains('done')) {
        fill.style.width = Math.max(12, Math.min(98, pct)) + '%';
      }
    };

    let finished = false;
    const finishSplash = () => {
      if (finished) return;
      finished = true;
      const wait = Math.max(0, MIN_MS - (Date.now() - startedAt));
      setTimeout(() => {
        if (fill) {
          fill.style.width = '100%';
          fill.classList.add('done');
        }
        setTimeout(() => {
          splash.classList.add('leaving');
          setTimeout(() => splash.remove(), 340);
        }, 220);
      }, wait);
    };

    const startPreload = () => {
      realPreloadMapAssets(setPct).then(finishSplash).catch(finishSplash);
    };

    if (document.readyState === 'complete') startPreload();
    else window.addEventListener('load', startPreload, { once: true });
    setTimeout(finishSplash, MAX_MS);
  }

  /* 2. Add to Home Screen banner (re-translates live on langchange) */
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    renderA2hsBanner(true);
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    localStorage.setItem('a2hs_dismissed', '1');
    document.getElementById('a2hs-banner')?.remove();
  });

  function openIosInstallGuide() {
    if (typeof openSheet !== 'function') return;
    const isZh = zh();
    openSheet({
      title: isZh ? '加到主畫面（1 秒開啟）' : 'Add to Home Screen',
      submit: null,
      body: `
        <div class="a2hs-steps">
          <p class="muted">${isZh ? '免下載 App Store，加到主畫面後即可一鍵全螢幕開啟並離線使用。' : 'No App Store needed — open full-screen in 1 tap and use offline.'}</p>
          <div class="a2hs-step"><span class="a2hs-num">1</span><div><strong>${isZh ? '點選 Safari 底部的「分享」圖示 (⎋)' : 'Tap the Share button (⎋) in Safari'}</strong><small>${isZh ? '底部工具列中間的方框加向上箭頭' : 'The square with an upward arrow at the bottom bar'}</small></div></div>
          <div class="a2hs-step"><span class="a2hs-num">2</span><div><strong>${isZh ? '往下滑並點選「加入主畫面」' : 'Scroll down and tap “Add to Home Screen”'}</strong><small>${isZh ? '然後點右上角「新增」即完成！' : 'Then tap “Add” in the top-right corner.'}</small></div></div>
        </div>`
    });
  }

  function renderA2hsBanner(force = false) {
    const existing = document.getElementById('a2hs-banner');
    const onHome = !location.hash || location.hash === '#' || location.hash === '#/';
    const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
    if (!onHome || isNative || isStandalone() || localStorage.getItem('a2hs_dismissed') === '1') {
      existing?.remove();
      return;
    }
    if (!isIOS() && !deferredPrompt) {
      existing?.remove();
      return;
    }
    if (existing && !force) return;
    existing?.remove();
    const home = document.querySelector('main.home');
    if (!home) return;
    const isZh = zh();
    const banner = document.createElement('div');
    banner.id = 'a2hs-banner';
    banner.className = 'a2hs-banner';
    banner.innerHTML = `
      <img src="icon-192.png" alt="" width="40" height="40">
      <div class="a2hs-copy">
        <strong>${isZh ? '加到主畫面，一鍵開啟' : 'Add to Home Screen'}</strong>
        <small>${isZh ? '像原生 App 一樣全螢幕使用，支援離線' : 'Open in 1 tap like an app & use offline'}</small>
      </div>
      <button type="button" class="a2hs-cta" id="a2hs-action">${deferredPrompt ? (isZh ? '安裝' : 'Install') : (isZh ? '教學' : 'How')}</button>
      <button type="button" class="a2hs-close" id="a2hs-close" aria-label="Dismiss"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></button>`;
    banner.querySelector('#a2hs-close').onclick = () => {
      localStorage.setItem('a2hs_dismissed', '1');
      banner.remove();
    };
    banner.querySelector('#a2hs-action').onclick = async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice?.outcome === 'accepted') localStorage.setItem('a2hs_dismissed', '1');
        deferredPrompt = null;
        banner.remove();
      } else {
        openIosInstallGuide();
      }
    };
    home.appendChild(banner);
  }

  window.addEventListener('hashchange', () => setTimeout(() => renderA2hsBanner(false), 60));
  window.addEventListener('langchange', () => setTimeout(() => renderA2hsBanner(true), 20));
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', () => setTimeout(() => renderA2hsBanner(false), 160));
  } else {
    setTimeout(() => renderA2hsBanner(false), 160);
  }
})();
