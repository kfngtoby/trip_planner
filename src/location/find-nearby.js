/* Rebuilt Find Nearby Engine (ES Module — lazy-loaded via window.discover)
   - Single-mount sheet & single persistent MapLibre GL instance (#disc-map) with zero WebGL thrashing
   - Synced Dark / Light OpenFreeMap styles + OSM raster fallback + collapsed attribution + double-tap drag zoom
   - 3-tier search: Native iOS MapKit ($0) -> Cloudflare Edge /api/geo/nearby -> fast Photon + compact Overpass
   - Global dynamic area biasing from trip spots (zero hardcoded countrycodes=jp lock)
   - 100% one-handed cards (+ Add, Maps, Dismiss) with zero window.prompt() or nested accordions */

const DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark';
const LIGHT_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const RASTER_FALLBACK = {
  version: 8,
  sources: {
    'osm-raster': {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors'
    }
  },
  layers: [{ id: 'osm-raster-layer', type: 'raster', source: 'osm-raster', minzoom: 0, maxzoom: 19 }]
};

const CHIPS = [
  { id: 'all', cat: 'any', en: 'All', zh: '全部', mapCat: 'sights' },
  { id: 'food', cat: 'food', en: 'Food & Café', zh: '美食咖啡', mapCat: 'food' },
  { id: 'ramen', cat: 'ramen', en: 'Ramen', zh: '拉麵', mapCat: 'food' },
  { id: 'sushi', cat: 'sushi', en: 'Sushi', zh: '壽司', mapCat: 'food' },
  { id: 'dessert', cat: 'dessert', en: 'Café & Dessert', zh: '甜品咖啡', mapCat: 'food' },
  { id: 'yakiniku', cat: 'yakiniku', en: 'Yakiniku', zh: '燒肉', mapCat: 'food' },
  { id: 'sights', cat: 'sights', en: 'Sights', zh: '景點', mapCat: 'sights' },
  { id: 'shopping', cat: 'shopping', en: 'Shopping', zh: '購物', mapCat: 'shopping' },
  { id: 'pharmacy', cat: 'pharmacy', en: 'Drugstore', zh: '藥妝便利', mapCat: 'shopping' },
  { id: 'thrift', cat: 'thrift', en: 'Vintage', zh: '古著', mapCat: 'fashion' },
  { id: 'tcg', cat: 'tcg', en: 'TCG & Hobby', zh: '模型選物', mapCat: 'fashion' }
];

const JP_HUBS = [
  { name: 'Shinjuku', zhName: '新宿', city: 'Tokyo', zhCity: '東京', lat: 35.6909, lon: 139.7003 },
  { name: 'Shibuya', zhName: '澀谷', city: 'Tokyo', zhCity: '東京', lat: 35.6580, lon: 139.7016 },
  { name: 'Ginza', zhName: '銀座', city: 'Tokyo', zhCity: '東京', lat: 35.6712, lon: 139.7650 },
  { name: 'Harajuku', zhName: '原宿', city: 'Tokyo', zhCity: '東京', lat: 35.6702, lon: 139.7027 },
  { name: 'Asakusa', zhName: '淺草', city: 'Tokyo', zhCity: '東京', lat: 35.7118, lon: 139.7983 },
  { name: 'Kyoto Station', zhName: '京都站', city: 'Kyoto', zhCity: '京都', lat: 34.9858, lon: 135.7588 },
  { name: 'Gion · Kawaramachi', zhName: '祇園・河原町', city: 'Kyoto', zhCity: '京都', lat: 35.0037, lon: 135.7751 },
  { name: 'Namba · Shinsaibashi', zhName: '難波・心齋橋', city: 'Osaka', zhCity: '大阪', lat: 34.6669, lon: 135.5013 },
  { name: 'Umeda · Osaka', zhName: '梅田・大阪', city: 'Osaka', zhCity: '大阪', lat: 34.7025, lon: 135.4959 }
];

const HK_HUBS = [
  { name: 'Central', zhName: '中環', city: 'Hong Kong', zhCity: '香港', lat: 22.2819, lon: 114.1588 },
  { name: 'Tsim Sha Tsui', zhName: '尖沙咀', city: 'Hong Kong', zhCity: '香港', lat: 22.2988, lon: 114.1722 },
  { name: 'Causeway Bay', zhName: '銅鑼灣', city: 'Hong Kong', zhCity: '香港', lat: 22.2801, lon: 114.1850 },
  { name: 'Mong Kok', zhName: '旺角', city: 'Hong Kong', zhCity: '香港', lat: 22.3193, lon: 114.1694 },
  { name: 'Wan Chai', zhName: '灣仔', city: 'Hong Kong', zhCity: '香港', lat: 22.2770, lon: 114.1723 },
  { name: 'West Kowloon', zhName: '西九龍', city: 'Hong Kong', zhCity: '香港', lat: 22.3036, lon: 114.1613 }
];

const CHIP_CAT_MATCH = {
  all: () => true,
  food: (c) => c === 'food',
  ramen: (c) => c === 'food',
  sushi: (c) => c === 'food',
  dessert: (c) => c === 'food',
  yakiniku: (c) => c === 'food',
  sights: (c) => c === 'sights' || c === 'activity',
  shopping: (c) => c === 'shopping' || c === 'fashion',
  pharmacy: (c) => c === 'shopping',
  thrift: (c) => c === 'fashion' || c === 'shopping',
  tcg: (c) => c === 'fashion' || c === 'pokemon' || c === 'slowpoke' || c === 'hobby'
};

function isZh() {
  return typeof window !== 'undefined' && window.language === 'zh';
}

function z(en, zh) {
  return isZh() ? zh : en;
}

function trHelper(s) {
  return typeof window.t === 'function' ? window.t(s) : s;
}

function escHtml(s) {
  if (typeof window.esc === 'function') return window.esc(s);
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function safeHref(url) {
  if (typeof window.safeUrl === 'function') return window.safeUrl(url);
  return /^https?:\/\//i.test(String(url || '').trim()) ? String(url).trim() : '';
}

function isJapanBounds(pt) {
  return pt && Number.isFinite(pt.lat) && Number.isFinite(pt.lon)
    && pt.lat >= 24 && pt.lat <= 46 && pt.lon >= 122 && pt.lon <= 146;
}

function isHongKongBounds(pt) {
  return pt && Number.isFinite(pt.lat) && Number.isFinite(pt.lon)
    && pt.lat >= 22.1 && pt.lat <= 22.6 && pt.lon >= 113.8 && pt.lon <= 114.5;
}

function computeInitialAnchor(tr, dayId, geoEngine) {
  const ctx = geoEngine?.computeAnchorContext ? geoEngine.computeAnchorContext(tr, dayId) : {};
  const userPos = geoEngine?.getLastUserLocation ? geoEngine.getLastUserLocation() : null;
  if (ctx.prevStop && Number.isFinite(ctx.prevStop.lat)) {
    return {
      lat: ctx.prevStop.lat,
      lon: ctx.prevStop.lon,
      name: (typeof window.L === 'function' ? window.L(ctx.prevStop, 'name') : ctx.prevStop.name) || z('Previous stop', '上一站'),
      kind: 'stop'
    };
  }
  if (ctx.dayCentroid) {
    const d = (tr?.days || []).find((x) => x.id === dayId);
    const label = (d && typeof window.L === 'function' ? (window.L(d, 'place') || window.L(d, 'title')) : d?.place || d?.title) || z('Selected day', '所選日子');
    return { ...ctx.dayCentroid, name: label, kind: 'day' };
  }
  if (ctx.tripCentroid) {
    return { ...ctx.tripCentroid, name: (tr && typeof window.L === 'function' ? window.L(tr, 'name') : tr?.name) || z('Trip area', '旅程範圍'), kind: 'trip' };
  }
  if (userPos) {
    return { lat: userPos.lat, lon: userPos.lon, name: z('Your location', '你的位置'), kind: 'gps' };
  }
  return { lat: 22.2819, lon: 114.1588, name: z('Central, Hong Kong', '香港中環'), kind: 'default' };
}

function buildQuickPicks(tr, geoEngine, anchor) {
  const out = [];
  const seen = new Set();
  const addPick = (item) => {
    const k = `${Number(item.lat).toFixed(2)},${Number(item.lon).toFixed(2)}:${item.name.toLowerCase()}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(item);
  };

  for (const s of (tr?.spots || [])) {
    if (!Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
    const label = (typeof window.L === 'function' ? window.L(s, 'name') : s.name) || s.name;
    const city = (typeof window.L === 'function' ? window.L(s, 'city') : s.city) || '';
    addPick({
      name: label,
      city,
      lat: s.lat,
      lon: s.lon,
      source: s.backup ? z('Saved backup', '備用地點') : z('Trip spot', '行程地點')
    });
    if (out.length >= 6) break;
  }

  const tripCenter = geoEngine?.computeAnchorContext?.(tr, tr?.days?.[0]?.id)?.tripCentroid || anchor;
  const hubs = isHongKongBounds(tripCenter)
    ? HK_HUBS
    : isJapanBounds(tripCenter)
      ? JP_HUBS
      : [...HK_HUBS.slice(0, 3), ...JP_HUBS.slice(0, 3)];
  for (const h of hubs) {
    addPick({
      name: isZh() ? h.zhName : h.name,
      city: isZh() ? (h.zhCity || h.city) : h.city,
      lat: h.lat,
      lon: h.lon,
      source: z('Popular hub', '熱門樞紐')
    });
  }
  return out.slice(0, 10);
}

function getLocalTripCandidates(tr, anchor, chipId, geoEngine, radiusKm = 4.5) {
  if (!tr || !Array.isArray(tr.spots)) return [];
  const matchFn = CHIP_CAT_MATCH[chipId] || CHIP_CAT_MATCH.all;
  const distFn = geoEngine?.haversineKm || ((a, b) => Math.hypot(a.lat - b.lat, a.lon - b.lon) * 111);
  return tr.spots
    .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon) && (s.backup || !s.days?.length) && matchFn(s.cat))
    .map((s) => {
      const km = distFn(anchor, s);
      return { s, km };
    })
    .filter(({ km }) => !Number.isFinite(km) || km <= radiusKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, 10)
    .map(({ s }) => ({
      id: `local:${s.id}`,
      spotId: s.id,
      name: (typeof window.L === 'function' ? window.L(s, 'name') : s.name) || s.name,
      jp: s.jp || '',
      city: (typeof window.L === 'function' ? window.L(s, 'city') : s.city) || '',
      address: (typeof window.L === 'function' ? window.L(s, 'note') : s.note) || (typeof window.L === 'function' ? window.L(s, 'city') : s.city) || '',
      lat: s.lat,
      lon: s.lon,
      hours: (typeof window.L === 'function' ? window.L(s, 'hours') : s.hours) || '',
      cat: s.cat || 'sights',
      link: s.link || '',
      gmaps: s.gmaps || '',
      source: s.backup ? z('Saved backup', '備用地點') : z('Unscheduled', '未排入日子')
    }));
}

function attachOneHandedZoom(map) {
  const container = map.getContainer();
  if (!container) return () => {};
  let lastTapAt = 0;
  let lastTapPt = null;
  let dragging = false;
  let startY = 0;
  let startZoom = 12;

  const onTouchStart = (e) => {
    if (e.touches.length !== 1) {
      dragging = false;
      return;
    }
    const now = Date.now();
    const touch = e.touches[0];
    if (now - lastTapAt < 320 && lastTapPt && Math.hypot(touch.clientX - lastTapPt.x, touch.clientY - lastTapPt.y) < 36) {
      dragging = true;
      startY = touch.clientY;
      startZoom = map.getZoom();
      map.dragPan.disable();
      e.preventDefault();
    } else {
      lastTapAt = now;
      lastTapPt = { x: touch.clientX, y: touch.clientY };
    }
  };
  const onTouchMove = (e) => {
    if (!dragging || e.touches.length !== 1) return;
    e.preventDefault();
    const dy = e.touches[0].clientY - startY;
    map.setZoom(Math.max(2, Math.min(19, startZoom + dy / 90)));
  };
  const onTouchEnd = () => {
    if (!dragging) return;
    dragging = false;
    map.dragPan.enable();
  };

  container.addEventListener('touchstart', onTouchStart, { passive: false });
  container.addEventListener('touchmove', onTouchMove, { passive: false });
  container.addEventListener('touchend', onTouchEnd);
  container.addEventListener('touchcancel', onTouchEnd);

  return () => {
    container.removeEventListener('touchstart', onTouchStart);
    container.removeEventListener('touchmove', onTouchMove);
    container.removeEventListener('touchend', onTouchEnd);
    container.removeEventListener('touchcancel', onTouchEnd);
  };
}

export function openFindNearby(tr, dayId, initialMode = 'shop') {
  if (!tr || typeof window.openSheet !== 'function') return;
  const geo = window.__tpGeoEngine;
  const days = Array.isArray(tr.days) ? tr.days : [];
  let activeDayId = days.some((d) => d.id === dayId) ? dayId : (days[0]?.id || '');
  let activeChip = initialMode === 'food' ? 'food' : 'all';
  let anchor = computeInitialAnchor(tr, activeDayId, geo);
  let radiusM = 1500;
  let openNowOnly = false;
  let cravingQuery = '';
  let selectedId = null;
  let currentItems = [];
  let liveController = null;
  let areaController = null;
  let dmap = null;
  let markers = [];
  let dayStopMarkers = [];
  let anchorMarker = null;
  let bigMap = false;
  let cleanupZoom = null;
  let styleFallbackTimer = 0;
  let suggestTimer = 0;
  let kwTimer = 0;
  let darkMql = null;
  let onSchemeChange = null;
  let closed = false;
  let programmaticMove = false;
  const dismissed = new Set();

  const chipMeta = () => CHIPS.find((c) => c.id === activeChip) || CHIPS[0];
  const activeDayIdx = () => Math.max(0, days.findIndex((d) => d.id === activeDayId));

  const formatWalkTime = (km) => {
    if (!Number.isFinite(km)) return '';
    const mins = Math.max(1, Math.round((km * 1.25 / 4.5) * 60));
    if (mins <= 25) return isZh() ? `步行約 ${mins} 分鐘` : `~${mins} min walk`;
    return geo?.formatDistance ? geo.formatDistance(km) : `${km.toFixed(1)} km`;
  };
  const formatPriceTier = (lvl) => {
    if (!Number.isFinite(lvl) || lvl <= 0) return '';
    const sym = isJapanBounds(anchor) ? '¥' : '$';
    return sym.repeat(Math.min(4, Math.max(1, Math.round(lvl))));
  };

  const daysStripHtml = days.length
    ? `<div class="fn-day-strip" role="group" aria-label="${escHtml(z('Target day', '加入日子'))}">${days.map((d, i) =>
        `<button type="button" class="fn-day-pill" data-fn-day="${escHtml(d.id)}" aria-pressed="${d.id === activeDayId}">D${i + 1}</button>`
      ).join('')}</div>`
    : '';

  const chipsHtml = CHIPS.map((c) =>
    `<button type="button" data-fn-chip="${c.id}" aria-pressed="${c.id === activeChip}">${escHtml(isZh() ? c.zh : c.en)}</button>`
  ).join('');

  window.openSheet({
    title: z('Find Nearby', '搜尋附近'),
    submit: null,
    body: `
      <div class="discover">
        ${daysStripHtml}
        <div class="fn-search-bar">
          <button type="button" id="fn-gps" class="fn-gps-btn" title="${escHtml(z('Use my GPS location', '使用目前 GPS 位置'))}" aria-label="${escHtml(z('Use my GPS location', '使用目前 GPS 位置'))}">📍</button>
          <div class="fn-input-wrap">
            <input type="search" id="fn-area" autocomplete="off" spellcheck="false" value="${escHtml(anchor.name || '')}" placeholder="${escHtml(z('Area, station or hotel…', '地區、車站或酒店…'))}" aria-label="${escHtml(z('Search area', '搜尋地區'))}">
            <ul id="fn-suggest" class="cur-dropdown" hidden></ul>
          </div>
          <button type="button" id="fn-go" class="primary fn-go-btn">${escHtml(z('Go', '定位'))}</button>
        </div>
        <div class="fn-craving-row">
          <input type="search" id="fn-kw" class="fn-kw-input" autocomplete="off" placeholder="${escHtml(z('Craving? e.g. ramen, matcha, izakaya…', '想搵咩？如拉麵、抹茶、居酒屋…'))}" aria-label="${escHtml(z('Filter by keyword', '關鍵字搜尋'))}">
          <select id="fn-radius" class="fn-radius-sel" aria-label="${escHtml(z('Search radius', '搜尋半徑'))}">
            <option value="600">600m</option>
            <option value="1500" selected>1.5km</option>
            <option value="3000">3km</option>
          </select>
          <button type="button" id="fn-open-now" class="fn-open-pill" aria-pressed="false">${escHtml(z('Open now', '營業中'))}</button>
        </div>
        <div class="disc-chips" id="fn-chips" role="group" aria-label="${escHtml(trHelper('Categories'))}">${chipsHtml}</div>
        <div class="disc-map" id="disc-map-wrap">
          <div id="disc-map" style="width:100%;height:100%"></div>
          <button type="button" class="fn-search-area-btn" id="fn-search-area" hidden>${escHtml(z('Search this area', '搜尋此區域'))}</button>
          <button type="button" class="disc-map-toggle" id="fn-map-toggle">${escHtml(trHelper('Expand'))}</button>
        </div>
        <p id="fn-status" class="hint fn-status" role="status" aria-live="polite"></p>
        <div id="fn-results" class="fn-results"></div>
      </div>`,
    onOpen: (root) => {
      const sheetEl = document.getElementById('sheet');
      const gpsBtn = root.querySelector('#fn-gps');
      const areaInput = root.querySelector('#fn-area');
      const suggestList = root.querySelector('#fn-suggest');
      const goBtn = root.querySelector('#fn-go');
      const kwInput = root.querySelector('#fn-kw');
      const radiusSel = root.querySelector('#fn-radius');
      const openNowBtn = root.querySelector('#fn-open-now');
      const searchAreaBtn = root.querySelector('#fn-search-area');
      const chipsRow = root.querySelector('#fn-chips');
      const dayStrip = root.querySelector('.fn-day-strip');
      const mapWrap = root.querySelector('#disc-map-wrap');
      const mapEl = root.querySelector('#disc-map');
      const mapToggle = root.querySelector('#fn-map-toggle');
      const statusEl = root.querySelector('#fn-status');
      const resultsEl = root.querySelector('#fn-results');

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (suggestTimer) { clearTimeout(suggestTimer); suggestTimer = 0; }
        if (kwTimer) { clearTimeout(kwTimer); kwTimer = 0; }
        if (liveController) { try { liveController.abort(); } catch {} liveController = null; }
        if (areaController) { try { areaController.abort(); } catch {} areaController = null; }
        if (styleFallbackTimer) { clearTimeout(styleFallbackTimer); styleFallbackTimer = 0; }
        if (darkMql && onSchemeChange) {
          try { darkMql.removeEventListener('change', onSchemeChange); } catch {}
          darkMql = null;
          onSchemeChange = null;
        }
        if (cleanupZoom) { try { cleanupZoom(); } catch {} cleanupZoom = null; }
        markers.forEach((m) => { try { m.remove(); } catch {} });
        markers = [];
        dayStopMarkers.forEach((m) => { try { m.remove(); } catch {} });
        dayStopMarkers = [];
        if (anchorMarker) { try { anchorMarker.remove(); } catch {} anchorMarker = null; }
        if (dmap) { try { dmap.remove(); } catch {} dmap = null; }
        sheetEl?.removeEventListener('close', cleanup);
      };
      sheetEl?.addEventListener('close', cleanup, { once: true });

      const initMapOnce = () => {
        if (dmap || !mapEl || typeof window.maplibregl === 'undefined') return;
        const isDark = Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
        try {
          dmap = new window.maplibregl.Map({
            container: mapEl,
            style: isDark ? DARK_STYLE : LIGHT_STYLE,
            center: [anchor.lon, anchor.lat],
            zoom: 14.2,
            pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
            dragRotate: false,
            touchPitch: false,
            pitchWithRotate: false,
            attributionControl: { compact: true }
          });
          dmap.touchZoomRotate.disableRotation();
          cleanupZoom = attachOneHandedZoom(dmap);

          let styleLoaded = false;
          let usingFallback = false;
          const collapseAttr = () => {
            mapEl.querySelectorAll('.maplibregl-ctrl-attrib.maplibregl-compact-show')
              .forEach((el) => el.classList.remove('maplibregl-compact-show'));
          };
          dmap.once('style.load', () => {
            styleLoaded = true;
            if (styleFallbackTimer) { clearTimeout(styleFallbackTimer); styleFallbackTimer = 0; }
          });
          dmap.on('style.load', collapseAttr);
          dmap.once('load', collapseAttr);

          // Show "Search this area" pill when user pans map > 250m from current anchor
          dmap.on('moveend', () => {
            if (closed || programmaticMove || !searchAreaBtn) return;
            const c = dmap.getCenter();
            const distKm = geo?.haversineKm ? geo.haversineKm(anchor, { lat: c.lat, lon: c.lng }) : 0;
            searchAreaBtn.hidden = !(Number.isFinite(distKm) && distKm > 0.25);
          });

          darkMql = window.matchMedia?.('(prefers-color-scheme: dark)') || null;
          if (darkMql && typeof darkMql.addEventListener === 'function') {
            onSchemeChange = (ev) => {
              if (!dmap || closed) return;
              try { dmap.setStyle(ev.matches ? DARK_STYLE : LIGHT_STYLE); } catch {}
            };
            darkMql.addEventListener('change', onSchemeChange);
          }

          styleFallbackTimer = setTimeout(() => {
            if (!styleLoaded && !usingFallback && dmap) {
              usingFallback = true;
              try { dmap.setStyle(RASTER_FALLBACK); } catch {}
            }
          }, 3500);
        } catch {
          dmap = null;
        }
      };

      const visibleItems = () => currentItems.filter((it) => !dismissed.has(it.id) && (!openNowOnly || it.openNow !== false));

      const syncMapMarkers = (refit = false) => {
        if (!dmap || typeof window.maplibregl === 'undefined') return;
        markers.forEach((m) => { try { m.remove(); } catch {} });
        markers = [];
        dayStopMarkers.forEach((m) => { try { m.remove(); } catch {} });
        dayStopMarkers = [];
        if (anchorMarker) { try { anchorMarker.remove(); } catch {} anchorMarker = null; }

        // Draw existing itinerary stops for the active day so user sees route context
        const activeDay = days.find((d) => d.id === activeDayId);
        if (activeDay && Array.isArray(activeDay.items)) {
          activeDay.items.forEach((it) => {
            const sp = (tr.spots || []).find((s) => s.id === it.spotId);
            if (!sp || !Number.isFinite(sp.lat) || !Number.isFinite(sp.lon)) return;
            const el = document.createElement('div');
            el.className = 'disc-gl-stop';
            el.title = (typeof window.L === 'function' ? window.L(sp, 'name') : sp.name) || sp.name;
            dayStopMarkers.push(new window.maplibregl.Marker({ element: el }).setLngLat([sp.lon, sp.lat]).addTo(dmap));
          });
        }

        const aEl = document.createElement('div');
        aEl.className = 'disc-gl-anchor';
        aEl.title = anchor.name || z('Search center', '搜尋中心');
        anchorMarker = new window.maplibregl.Marker({ element: aEl })
          .setLngLat([anchor.lon, anchor.lat])
          .addTo(dmap);

        const items = visibleItems();
        const bounds = new window.maplibregl.LngLatBounds([anchor.lon, anchor.lat], [anchor.lon, anchor.lat]);
        items.forEach((item, idx) => {
          if (!Number.isFinite(item.lat) || !Number.isFinite(item.lon)) return;
          const pin = document.createElement('button');
          pin.type = 'button';
          pin.className = 'disc-gl-pin';
          pin.dataset.fnId = item.id;
          pin.textContent = String(idx + 1);
          pin.title = item.name;
          pin.setAttribute('aria-label', `${idx + 1}. ${item.name}`);
          if (item.id === selectedId) pin.classList.add('active');
          pin.addEventListener('click', (ev) => {
            ev.stopPropagation();
            selectedId = item.id;
            highlightSelected(item.id, true);
          });
          markers.push(new window.maplibregl.Marker({ element: pin }).setLngLat([item.lon, item.lat]).addTo(dmap));
          if (idx < 10) bounds.extend([item.lon, item.lat]);
        });

        if (refit) {
          programmaticMove = true;
          if (searchAreaBtn) searchAreaBtn.hidden = true;
          try {
            if (items.length) {
              dmap.fitBounds(bounds, { padding: 44, maxZoom: 15.2, duration: 320 });
            } else {
              dmap.easeTo({ center: [anchor.lon, anchor.lat], zoom: 14.2, duration: 280 });
            }
          } catch {}
          setTimeout(() => { programmaticMove = false; }, 420);
        }
      };

      const highlightSelected = (id, scrollIntoView = false) => {
        resultsEl.querySelectorAll('article.fn-card').forEach((art) => {
          const on = art.dataset.fnId === id;
          art.classList.toggle('disc-on', on);
          if (on && scrollIntoView) art.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        });
        mapEl.querySelectorAll('.disc-gl-pin').forEach((pin) => {
          pin.classList.toggle('active', pin.dataset.fnId === id);
        });
        const item = currentItems.find((x) => x.id === id);
        if (item && dmap && Number.isFinite(item.lat) && Number.isFinite(item.lon)) {
          programmaticMove = true;
          try { dmap.easeTo({ center: [item.lon, item.lat], zoom: Math.max(dmap.getZoom(), 15), duration: 260 }); } catch {}
          setTimeout(() => { programmaticMove = false; }, 340);
        }
      };

      const isAlreadyAdded = (item) => {
        if (item.spotId) {
          const d = days.find((x) => x.id === activeDayId);
          return Boolean(d?.items?.some((it) => it.spotId === item.spotId));
        }
        return (tr.spots || []).some((s) =>
          !s.backup && (
            (s.name || '').toLowerCase() === item.name.toLowerCase()
            || (Number.isFinite(s.lat) && geo?.haversineKm && geo.haversineKm(s, item) < 0.03)
          )
        );
      };
      const isAlreadyBackup = (item) => (tr.spots || []).some((s) =>
        s.backup && ((s.name || '').toLowerCase() === item.name.toLowerCase()
          || (Number.isFinite(s.lat) && geo?.haversineKm && geo.haversineKm(s, item) < 0.03))
      );

      const renderCards = () => {
        const visible = visibleItems();
        if (!visible.length) {
          resultsEl.innerHTML = `<p class="hint fn-empty">${escHtml(z('No nearby spots matched yet. Try another category, wider radius, or area.', '附近暫無相符結果，試試其他分類、擴大半徑或搜尋地區。'))}</p>`;
          syncMapMarkers(false);
          return;
        }
        const dayNum = activeDayIdx() + 1;
        resultsEl.innerHTML = visible.map((it, idx) => {
          const walkStr = formatWalkTime(it.distanceKm);
          const added = isAlreadyAdded(it);
          const backedUp = isAlreadyBackup(it);
          const priceStr = formatPriceTier(it.priceLevel);
          const ratingHtml = Number.isFinite(it.rating)
            ? `<span class="fn-rating">★ ${it.rating.toFixed(1)}${it.reviewCount ? ` <em>(${it.reviewCount.toLocaleString()})</em>` : ''}</span>`
            : '';
          const openHtml = it.openNow === true
            ? `<span class="fn-open-tag is-open">${escHtml(z('Open', '營業中'))}</span>`
            : it.openNow === false
              ? `<span class="fn-open-tag is-closed">${escHtml(z('Closed', '休息中'))}</span>`
              : '';
          const mapsUrl = safeHref(it.gmaps || (typeof window.gmapsPlaceUrl === 'function' ? window.gmapsPlaceUrl(it) : `https://www.google.com/maps/search/?api=1&query=${it.lat},${it.lon}`));
          const subBits = [it.categoryLabel, priceStr, walkStr, it.address ? it.address.split(',')[0] : ''].filter(Boolean);
          return `<article class="fn-card${it.id === selectedId ? ' disc-on' : ''}" data-fn-id="${escHtml(it.id)}">
            <div class="fn-card-head">
              <span class="fn-num">${idx + 1}</span>
              <div class="fn-card-title">
                <strong class="user-text">${escHtml(it.name)}</strong>
                ${ratingHtml || openHtml ? `<div class="fn-badges">${ratingHtml}${openHtml}</div>` : ''}
                <small>${subBits.map(escHtml).join(' · ')}</small>
              </div>
              <button type="button" class="fn-dismiss" data-fn-dismiss="${escHtml(it.id)}" aria-label="${escHtml(z('Dismiss', '略過'))}">✕</button>
            </div>
            <div class="fn-card-actions">
              <button type="button" class="${added ? '' : 'primary'}" data-fn-add="${escHtml(it.id)}" ${added ? 'disabled' : ''}>${added ? escHtml(z('Added ✓', '已加入 ✓')) : escHtml(z(`+ Add to D${dayNum}`, `+ 加入 D${dayNum}`))}</button>
              <button type="button" data-fn-backup="${escHtml(it.id)}" ${backedUp ? 'disabled' : ''}>${backedUp ? escHtml(z('Saved', '已收藏')) : escHtml(z('Backup', '備用'))}</button>
              ${mapsUrl ? `<a class="btn" target="_blank" rel="noopener noreferrer" href="${escHtml(mapsUrl)}">${escHtml(z('Maps', '地圖'))}</a>` : ''}
            </div>
          </article>`;
        }).join('');
        syncMapMarkers(true);
      };

      const mergeAndRank = (rawList) => {
        const seen = new Set();
        const deduped = [];
        for (const item of rawList) {
          if (!item?.name || !Number.isFinite(item.lat) || !Number.isFinite(item.lon)) continue;
          const k = `${item.name.toLowerCase().replace(/\s+/g, '')}@${item.lat.toFixed(3)},${item.lon.toFixed(3)}`;
          if (seen.has(k)) continue;
          seen.add(k);
          deduped.push(item);
        }
        const anchorCtx = geo?.computeAnchorContext ? geo.computeAnchorContext(tr, activeDayId) : {};
        if (geo?.rankCandidates) {
          return geo.rankCandidates(deduped, {
            query: cravingQuery,
            userPos: anchor.kind === 'gps' ? anchor : geo.getLastUserLocation?.(),
            prevStop: anchorCtx.prevStop || anchor,
            dayCentroid: anchorCtx.dayCentroid || anchor,
            tripCentroid: anchorCtx.tripCentroid || anchor,
            preferredCat: chipMeta().mapCat,
            lang: isZh() ? 'zh' : 'en'
          });
        }
        return deduped;
      };

      const runNearby = async () => {
        if (liveController) { try { liveController.abort(); } catch {} }
        const ctl = new AbortController();
        liveController = ctl;
        const meta = chipMeta();
        const local = getLocalTripCandidates(tr, anchor, meta.id, geo, Math.max(2, radiusM / 1000));
        currentItems = mergeAndRank(local);
        renderCards();

        statusEl.textContent = z(`Searching near ${anchor.name || 'center'}…`, `正在搜尋「${anchor.name || '所選位置'}」附近…`);
        try {
          const live = geo?.findNearby
            ? await geo.findNearby(anchor.lat, anchor.lon, {
                category: meta.cat,
                query: cravingQuery,
                openNow: openNowOnly,
                radiusM,
                limit: 18,
                signal: ctl.signal,
                trip: tr,
                dayId: activeDayId,
                userPos: anchor.kind === 'gps' ? anchor : undefined,
                lang: isZh() ? 'zh' : 'en'
              })
            : [];
          if (closed || liveController !== ctl) return;
          currentItems = mergeAndRank([...local, ...live]);
          const count = visibleItems().length;
          const hasGoogle = live.some((r) => r.source === 'google-places');
          statusEl.textContent = count
            ? z(`${count} nearby places · ${anchor.name || ''}${hasGoogle ? ' · Google Places' : ''}`, `找到 ${count} 個附近地點 · ${anchor.name || ''}${hasGoogle ? ' · Google Places' : ''}`)
            : z('No live results for this spot — try searching a district or widening radius.', '此範圍暫無結果，可切換分類、擴大半徑或搜尋其他區域。');
          renderCards();
        } catch (err) {
          if (err?.name === 'AbortError' || closed) return;
          statusEl.textContent = currentItems.length
            ? z(`Showing ${currentItems.length} saved trip spots (offline)`, `顯示 ${currentItems.length} 個行程備選地點（離線）`)
            : z('Could not load live places right now. Check connection or search again.', '暫時未能取得即時地點，請稍後再試。');
        }
      };

      const showSuggest = (items) => {
        if (!items.length) { suggestList.hidden = true; suggestList.innerHTML = ''; return; }
        suggestList.innerHTML = items.map((p, i) =>
          `<li><button type="button" class="cur-opt fn-sug-item" data-sug-idx="${i}">
            <strong class="user-text">${escHtml(p.name)}</strong>
            <small>${escHtml([p.city, p.source].filter(Boolean).join(' · '))}</small>
          </button></li>`
        ).join('');
        suggestList._items = items;
        suggestList.hidden = false;
      };

      areaInput.addEventListener('focus', () => {
        if (!areaInput.value.trim() || areaInput.value.trim() === anchor.name) {
          showSuggest(buildQuickPicks(tr, geo, anchor));
        }
      });
      areaInput.addEventListener('input', () => {
        clearTimeout(suggestTimer);
        const q = areaInput.value.trim();
        if (!q) { showSuggest(buildQuickPicks(tr, geo, anchor)); return; }
        suggestTimer = setTimeout(async () => {
          if (closed) return;
          if (areaController) { try { areaController.abort(); } catch {} }
          const ctl = new AbortController();
          areaController = ctl;
          try {
            const hits = geo?.searchPlaces
              ? await geo.searchPlaces(q, { trip: tr, dayId: activeDayId, lang: isZh() ? 'zh' : 'en', limit: 6, signal: ctl.signal })
              : [];
            if (!closed && areaController === ctl) showSuggest(hits);
          } catch {}
        }, 280);
      });

      suggestList.addEventListener('pointerdown', (ev) => {
        const b = ev.target.closest('[data-sug-idx]');
        if (!b) return;
        ev.preventDefault();
        const pick = suggestList._items?.[+b.dataset.sugIdx];
        if (!pick || !Number.isFinite(pick.lat) || !Number.isFinite(pick.lon)) return;
        anchor = { lat: pick.lat, lon: pick.lon, name: pick.name, kind: 'search' };
        areaInput.value = pick.name;
        suggestList.hidden = true;
        runNearby();
      });

      areaInput.addEventListener('blur', () => {
        setTimeout(() => { suggestList.hidden = true; }, 140);
      });

      const matchBuiltInHub = (qRaw) => {
        const qn = String(qRaw || '').trim().toLowerCase();
        if (!qn) return null;
        for (const h of [...HK_HUBS, ...JP_HUBS]) {
          if (h.name.toLowerCase() === qn || h.zhName.toLowerCase() === qn) {
            return {
              name: isZh() ? h.zhName : h.name,
              city: isZh() ? (h.zhCity || h.city) : h.city,
              lat: h.lat,
              lon: h.lon,
              source: z('Popular hub', '熱門樞紐')
            };
          }
        }
        return null;
      };

      const submitAreaSearch = async () => {
        clearTimeout(suggestTimer);
        suggestTimer = 0;
        const q = areaInput.value.trim();
        suggestList.hidden = true;
        if (!q) { runNearby(); return; }
        const builtIn = matchBuiltInHub(q);
        if (builtIn) {
          anchor = { lat: builtIn.lat, lon: builtIn.lon, name: builtIn.name, kind: 'search' };
          areaInput.value = builtIn.name;
          runNearby();
          return;
        }
        if (areaController) { try { areaController.abort(); } catch {} }
        const ctl = new AbortController();
        areaController = ctl;
        statusEl.textContent = z(`Looking up “${q}”…`, `正在定位「${q}」…`);
        try {
          const hits = geo?.searchPlaces
            ? await geo.searchPlaces(q, { trip: tr, dayId: activeDayId, lang: isZh() ? 'zh' : 'en', limit: 4, signal: ctl.signal })
            : [];
          if (closed || areaController !== ctl) return;
          if (hits?.[0] && Number.isFinite(hits[0].lat) && Number.isFinite(hits[0].lon)) {
            anchor = { lat: hits[0].lat, lon: hits[0].lon, name: hits[0].name, kind: 'search' };
            areaInput.value = hits[0].name;
            runNearby();
          } else {
            statusEl.textContent = z(`Area “${q}” not found. Try a broader city or station name.`, `找不到「${q}」，請嘗試較大的地區或車站名稱。`);
          }
        } catch (err) {
          if (closed || err?.name === 'AbortError') return;
          statusEl.textContent = z('Area lookup timed out.', '地區搜尋逾時。');
        }
      };

      areaInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); submitAreaSearch(); }
        else if (ev.key === 'Escape') { suggestList.hidden = true; }
      });
      goBtn.addEventListener('click', submitAreaSearch);

      kwInput?.addEventListener('input', () => {
        clearTimeout(kwTimer);
        kwTimer = setTimeout(() => {
          cravingQuery = kwInput.value.trim();
          runNearby();
        }, 420);
      });
      kwInput?.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          clearTimeout(kwTimer);
          cravingQuery = kwInput.value.trim();
          runNearby();
        }
      });

      radiusSel?.addEventListener('change', () => {
        radiusM = Number(radiusSel.value) || 1500;
        runNearby();
      });

      openNowBtn?.addEventListener('click', () => {
        openNowOnly = !openNowOnly;
        openNowBtn.setAttribute('aria-pressed', String(openNowOnly));
        runNearby();
      });

      searchAreaBtn?.addEventListener('click', () => {
        if (!dmap) return;
        const c = dmap.getCenter();
        anchor = { lat: c.lat, lon: c.lng, name: z('Map area', '地圖範圍'), kind: 'map' };
        areaInput.value = anchor.name;
        searchAreaBtn.hidden = true;
        runNearby();
      });

      gpsBtn.addEventListener('click', async () => {
        gpsBtn.disabled = true;
        statusEl.textContent = z('Getting GPS location…', '正在取得 GPS 定位…');
        try {
          const pos = await geo.requestUserLocation();
          if (closed) return;
          anchor = { lat: pos.lat, lon: pos.lon, name: z('My location', '目前位置'), kind: 'gps' };
          areaInput.value = anchor.name;
          if (typeof window.__tpSetMapUserPos === 'function') window.__tpSetMapUserPos(pos);
          runNearby();
        } catch (err) {
          if (closed) return;
          statusEl.textContent = trHelper(err?.message || 'Location permission was denied.');
        } finally {
          if (!closed) gpsBtn.disabled = false;
        }
      });

      chipsRow.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-fn-chip]');
        if (!btn) return;
        activeChip = btn.dataset.fnChip;
        chipsRow.querySelectorAll('[data-fn-chip]').forEach((b) => {
          b.setAttribute('aria-pressed', String(b.dataset.fnChip === activeChip));
        });
        runNearby();
      });

      // Re-anchor cleanly to the selected day's stops when user switches D1/D2/D3
      dayStrip?.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-fn-day]');
        if (!btn) return;
        activeDayId = btn.dataset.fnDay;
        dayStrip.querySelectorAll('[data-fn-day]').forEach((b) => {
          b.setAttribute('aria-pressed', String(b.dataset.fnDay === activeDayId));
        });
        const nextAnchor = computeInitialAnchor(tr, activeDayId, geo);
        if (nextAnchor && (nextAnchor.kind === 'stop' || nextAnchor.kind === 'day')) {
          anchor = nextAnchor;
          areaInput.value = anchor.name;
          runNearby();
        } else {
          renderCards();
        }
      });

      mapToggle.addEventListener('click', () => {
        bigMap = !bigMap;
        mapWrap.classList.toggle('disc-map-big', bigMap);
        mapToggle.textContent = bigMap ? trHelper('Collapse') : trHelper('Expand');
        setTimeout(() => dmap?.resize(), 220);
      });

      const ensureSpot = (item, asBackup) => {
        let spot = item.spotId ? tr.spots.find((s) => s.id === item.spotId) : null;
        if (!spot) {
          const cat = (item.cat && window.CATS?.[item.cat]) ? item.cat : (chipMeta().mapCat || 'sights');
          spot = {
            id: typeof window.uid === 'function' ? window.uid('p') : `p_${Date.now()}`,
            name: item.name,
            jp: item.jp || '',
            city: item.city || '',
            cat,
            lat: item.lat,
            lon: item.lon,
            note: item.address || item.reason || '',
            hours: item.hours || '',
            link: safeHref(item.link || ''),
            gmaps: safeHref(item.gmaps || (typeof window.gmapsPlaceUrl === 'function' ? window.gmapsPlaceUrl(item) : '')),
            days: asBackup ? [] : (activeDayId ? [activeDayId] : []),
            backup: Boolean(asBackup)
          };
          tr.spots.push(spot);
        } else if (!asBackup) {
          spot.backup = false;
        }
        return spot;
      };

      resultsEl.addEventListener('click', (ev) => {
        const dis = ev.target.closest('[data-fn-dismiss]');
        if (dis) {
          ev.stopPropagation();
          dismissed.add(dis.dataset.fnDismiss);
          renderCards();
          return;
        }
        const bkBtn = ev.target.closest('[data-fn-backup]');
        if (bkBtn) {
          ev.stopPropagation();
          if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
          const item = currentItems.find((x) => x.id === bkBtn.dataset.fnBackup);
          if (!item) return;
          const spot = ensureSpot(item, true);
          window.saveDb?.();
          window.refreshPlaces?.(false);
          bkBtn.disabled = true;
          bkBtn.textContent = z('Saved', '已收藏');
          window.toast?.(z(`Saved “${spot.name}” to Backup`, `已收藏「${spot.name}」到備用地點`));
          return;
        }
        const addBtn = ev.target.closest('[data-fn-add]');
        if (addBtn) {
          ev.stopPropagation();
          if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
          const item = currentItems.find((x) => x.id === addBtn.dataset.fnAdd);
          if (!item) return;

          const day = days.find((d) => d.id === activeDayId);
          const spot = ensureSpot(item, false);
          if (day && !day.items.some((it) => it.spotId === spot.id)) {
            day.items.push({
              id: typeof window.uid === 'function' ? window.uid('i') : `i_${Date.now()}`,
              time: '',
              cat: spot.cat || 'sights',
              title: spot.name,
              spotId: spot.id,
              note: ''
            });
          }
          if (window.__tpPinSync?.reconcileTripPins) {
            window.__tpPinSync.reconcileTripPins(tr);
          }
          window.saveDb?.();
          window.refreshPlaces?.(false);
          if (window.tabDirty) window.tabDirty.days = true;
          addBtn.disabled = true;
          addBtn.classList.remove('primary');
          addBtn.textContent = z('Added ✓', '已加入 ✓');
          window.toast?.(z(`Added “${spot.name}”`, `已加入「${spot.name}」`));
          return;
        }
        const art = ev.target.closest('article.fn-card');
        if (art) {
          selectedId = art.dataset.fnId;
          highlightSelected(selectedId, false);
        }
      });

      initMapOnce();
      runNearby();
    }
  });
}
