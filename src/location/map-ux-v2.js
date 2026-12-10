// Map UX v2: Context-preserving 2-stage pin camera, responsive card-aware padding,
// one-handed spot-card swipe, and dynamic trip-city jump chips.

const STYLE_ID = 'tp-map-ux-v2-css';
const BAR_ID = 'tp-city-jump-bar';

let capturedOverviewMap = null;
let lastTappedSpotId = null;
let activeTripId = '';
let activeCityKey = 'ALL';
let lastCitySignature = '';
let rafPending = false;

function maybeCaptureOverviewMap(instance) {
  if (!instance || typeof instance.fitBounds !== 'function') return;
  try {
    const container = typeof instance.getContainer === 'function' ? instance.getContainer() : null;
    if (container && container.closest?.('.map-shell')) {
      capturedOverviewMap = instance;
    }
  } catch {}
}

function installMapCapture() {
  const ml = window.maplibregl;
  if (!ml || !ml.Map || ml.Map.prototype.__tpOverviewCapture) return;
  ['on', 'resize', 'fitBounds', 'easeTo', 'jumpTo'].forEach((method) => {
    const orig = ml.Map.prototype[method];
    if (typeof orig !== 'function') return;
    ml.Map.prototype[method] = function capturedMethod(...args) {
      maybeCaptureOverviewMap(this);
      return orig.apply(this, args);
    };
  });
  ml.Map.prototype.__tpOverviewCapture = true;
}

function getSafePadding(map) {
  const h = map?.getCanvas?.()?.clientHeight || 360;
  const w = map?.getCanvas?.()?.clientWidth || 360;
  const card = document.getElementById('spot-card');
  const cardOpen = Boolean(card && !card.hidden);
  const top = Math.min(48, Math.floor(h * 0.14));
  const bottom = cardOpen ? Math.min(130, Math.floor(h * 0.28)) : Math.min(32, Math.floor(h * 0.1));
  const side = Math.min(28, Math.floor(w * 0.08));
  return { top, right: side, bottom, left: side };
}

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
    #${BAR_ID} {
      position: absolute; top: 10px; left: 10px; right: 56px; z-index: 6;
      display: flex; gap: 6px; overflow-x: auto; padding: 2px 2px 4px;
      scrollbar-width: none; -webkit-overflow-scrolling: touch; pointer-events: auto;
    }
    #${BAR_ID}::-webkit-scrollbar { display: none; }
    #${BAR_ID} .tp-city-chip {
      flex: 0 0 auto; border: 1px solid rgba(15,23,42,.12);
      background: rgba(255,255,255,.92); color: #0f172a;
      backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
      border-radius: 999px; padding: 5px 11px; font-size: 12px; font-weight: 600;
      line-height: 1.2; box-shadow: 0 2px 8px rgba(15,23,42,.1); cursor: pointer;
      transition: background .15s ease, color .15s ease, transform .12s ease;
    }
    #${BAR_ID} .tp-city-chip:active { transform: scale(.96); }
    #${BAR_ID} .tp-city-chip.is-active {
      background: #0a7a5c; color: #fff; border-color: #0a7a5c;
    }
    @media (prefers-color-scheme: dark) {
      #${BAR_ID} .tp-city-chip {
        background: rgba(15,23,42,.88); color: #f8fafc; border-color: rgba(255,255,255,.16);
      }
      #${BAR_ID} .tp-city-chip.is-active {
        background: #10b981; color: #042f2e; border-color: #10b981;
      }
    }
  `;
  document.head.appendChild(st);
}

function getVisibleSpots() {
  const tr = typeof window.trip === 'function' ? window.trip() : null;
  if (!tr) return [];
  const list = typeof window.filteredSpots === 'function' ? window.filteredSpots(tr) : (tr.spots || []);
  return list.filter((s) => Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lon)));
}

function getMapInstance() {
  if (capturedOverviewMap && typeof capturedOverviewMap.fitBounds === 'function') {
    return capturedOverviewMap;
  }
  return null;
}

function localizedCityLabel(spot) {
  if (typeof window.L === 'function') {
    const v = window.L(spot, 'city');
    if (v) return String(v).trim();
  }
  return String(spot.city || '').trim();
}

function deriveCities(spots) {
  const order = [];
  const map = new Map();
  spots.forEach((s) => {
    const raw = String(s.city || '').trim();
    if (!raw) return;
    const key = raw.toLowerCase();
    if (!map.has(key)) {
      map.set(key, { key, label: localizedCityLabel(s) || raw, spots: [] });
      order.push(key);
    }
    map.get(key).spots.push(s);
  });
  return order.map((key) => map.get(key));
}

function fitSpotGroup(map, spots) {
  if (!map || !spots.length) return;
  const padding = getSafePadding(map);
  if (spots.length === 1) {
    map.easeTo({
      center: [Number(spots[0].lon), Number(spots[0].lat)],
      zoom: 13.2,
      padding,
      duration: 240
    });
    return;
  }
  const b = new window.maplibregl.LngLatBounds();
  spots.forEach((s) => b.extend([Number(s.lon), Number(s.lat)]));
  map.fitBounds(b, { padding, maxZoom: 13.5, duration: 260 });
}

function renderCityJumpBar() {
  const shell = document.querySelector('.map-shell');
  if (!shell) return;
  injectStyles();

  const tr = typeof window.trip === 'function' ? window.trip() : null;
  const tid = tr?.id || '';
  if (tid !== activeTripId) {
    activeTripId = tid;
    activeCityKey = 'ALL';
    lastCitySignature = '';
  }

  const spots = getVisibleSpots();
  const cities = deriveCities(spots);
  let bar = document.getElementById(BAR_ID);
  if (cities.length < 2) {
    lastCitySignature = '';
    if (bar) bar.remove();
    return;
  }

  const allLabel = typeof window.language !== 'undefined' && window.language === 'zh'
    ? `全部 (${spots.length})`
    : `All (${spots.length})`;
  const items = [{ key: 'ALL', label: allLabel, spots }]
    .concat(cities.map((c) => ({ key: c.key, label: `${c.label} (${c.spots.length})`, spots: c.spots })));

  const sig = `${tid}::${activeCityKey}::${items.map((i) => i.label).join('|')}`;
  if (bar && bar.parentElement === shell && sig === lastCitySignature) return;
  lastCitySignature = sig;

  if (!bar) {
    bar = document.createElement('div');
    bar.id = BAR_ID;
    bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', 'Jump to city');
    shell.appendChild(bar);
  }
  bar.innerHTML = '';
  items.forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tp-city-chip' + (activeCityKey === item.key ? ' is-active' : '');
    btn.textContent = item.label;
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      activeCityKey = item.key;
      lastCitySignature = '';
      bar.querySelectorAll('.tp-city-chip').forEach((el) => el.classList.remove('is-active'));
      btn.classList.add('is-active');
      const map = getMapInstance();
      if (map) fitSpotGroup(map, item.spots);
    });
    bar.appendChild(btn);
  });
}

function scheduleSync() {
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    installMapCapture();
    installContextPreservingFocus();
    renderCityJumpBar();
  });
}

function installContextPreservingFocus() {
  const origFocus = typeof window.focusSpot === 'function' ? window.focusSpot : null;
  if (!origFocus || origFocus.__tpUxV2Wrapped) return;

  const wrapped = function focusSpotUxV2(id, move = true) {
    const tr = typeof window.trip === 'function' ? window.trip() : null;
    const s = tr?.spots?.find((x) => x.id === id);
    const map = getMapInstance();
    if (!s || !map || !Number.isFinite(Number(s.lat)) || !Number.isFinite(Number(s.lon))) {
      return origFocus(id, move);
    }

    const isSecondTap = lastTappedSpotId === id;
    lastTappedSpotId = id;

    if (typeof window.showSpotCard === 'function') window.showSpotCard(id);

    if (move) {
      const z = map.getZoom();
      const padding = getSafePadding(map);
      if (isSecondTap) {
        map.easeTo({
          center: [Number(s.lon), Number(s.lat)],
          zoom: Math.max(z, 15.5),
          padding,
          duration: 260
        });
      } else {
        map.easeTo({
          center: [Number(s.lon), Number(s.lat)],
          zoom: z,
          padding,
          duration: 200
        });
      }
    }
  };
  wrapped.__tpUxV2Wrapped = true;
  window.focusSpot = wrapped;
}

function installSpotCardSwipe() {
  let startX = 0;
  let startY = 0;
  document.addEventListener('touchstart', (e) => {
    const card = e.target.closest?.('#spot-card');
    if (!card || e.touches.length !== 1) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    const card = e.target.closest?.('#spot-card');
    if (!card || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    const spots = getVisibleSpots();
    if (spots.length < 2) return;
    const curIdx = spots.findIndex((s) => s.id === lastTappedSpotId);
    if (curIdx < 0) return;
    const nextIdx = (curIdx + (dx < 0 ? 1 : -1) + spots.length) % spots.length;
    lastTappedSpotId = null;
    if (typeof window.focusSpot === 'function') window.focusSpot(spots[nextIdx].id, true);
  }, { passive: true });
}

function bootMapUxV2() {
  installMapCapture();
  installContextPreservingFocus();
  installSpotCardSwipe();
  renderCityJumpBar();

  const root = document.getElementById('app') || document.body;
  const mo = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.target && (m.target.id === BAR_ID || m.target.closest?.(`#${BAR_ID}`))) continue;
      scheduleSync();
      return;
    }
  });
  mo.observe(root, { childList: true, subtree: true });
}

if (typeof window !== 'undefined') {
  installMapCapture();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootMapUxV2, 120), { once: true });
  } else {
    setTimeout(bootMapUxV2, 120);
  }
}
