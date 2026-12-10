// Map UX v2: Context-preserving 2-stage pin camera, card-aware padding,
// one-handed spot-card swipe, and dynamic trip-city jump chips.

const STYLE_ID = 'tp-map-ux-v2-css';
const BAR_ID = 'tp-city-jump-bar';
const CARD_PAD = { top: 52, right: 32, bottom: 168, left: 32 };

let lastTappedSpotId = null;
let activeCityKey = 'ALL';
let lastCitySignature = '';
let rafPending = false;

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
  if (typeof window.glMap !== 'undefined' && window.glMap) return window.glMap;
  const el = document.querySelector('.maplibregl-map');
  return el && el._map ? el._map : null;
}

function deriveCities(spots) {
  const order = [];
  const map = new Map();
  spots.forEach((s) => {
    const city = String(s.city || '').trim();
    if (!city) return;
    if (!map.has(city)) {
      map.set(city, []);
      order.push(city);
    }
    map.get(city).push(s);
  });
  return order.map((city) => ({ city, spots: map.get(city) }));
}

function fitSpotGroup(map, spots) {
  if (!map || !spots.length) return;
  if (spots.length === 1) {
    map.easeTo({
      center: [Number(spots[0].lon), Number(spots[0].lat)],
      zoom: 13.2,
      padding: CARD_PAD,
      duration: 240
    });
    return;
  }
  const b = new window.maplibregl.LngLatBounds();
  spots.forEach((s) => b.extend([Number(s.lon), Number(s.lat)]));
  map.fitBounds(b, { padding: CARD_PAD, maxZoom: 13.5, duration: 260 });
}

function renderCityJumpBar() {
  const shell = document.querySelector('.map-shell');
  if (!shell) return;
  injectStyles();
  const spots = getVisibleSpots();
  const cities = deriveCities(spots);
  let bar = document.getElementById(BAR_ID);
  if (cities.length < 2) {
    lastCitySignature = '';
    if (bar) bar.remove();
    return;
  }
  const items = [{ key: 'ALL', label: `All (${spots.length})`, spots }]
    .concat(cities.map((c) => ({ key: c.city, label: `${c.city} (${c.spots.length})`, spots: c.spots })));
  const sig = `${activeCityKey}::${items.map((i) => i.label).join('|')}`;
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
      if (isSecondTap) {
        map.easeTo({
          center: [Number(s.lon), Number(s.lat)],
          zoom: Math.max(z, 15.5),
          padding: CARD_PAD,
          duration: 260
        });
      } else {
        map.easeTo({
          center: [Number(s.lon), Number(s.lat)],
          zoom: z,
          padding: CARD_PAD,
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
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootMapUxV2, 120), { once: true });
  } else {
    setTimeout(bootMapUxV2, 120);
  }
}
