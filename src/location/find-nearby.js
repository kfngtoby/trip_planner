/* Streamlined Itinerary-Only Find Nearby Engine (ES Module — lazy-loaded via window.discover)
   - Zero live external API search, zero backups, zero numbered 1/2/3/4 trial-and-error pins
   - Native MapLibre GL GPU category icon pins + Apple/Google Maps style floating name labels
     (automatic collision avoidance: icons stay visible, overlapping labels hide on zoom-out)
   - Streamlined 2-row top chrome: [GPS + Search/pick stop + Radius] + [6-bucket category pills]
   - 2-way synced horizontal swipeable card deck right under the map + quick Cards / List toggle
   - Inline target-day selector right on the card action row (cross-day linking without duplicating). */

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

const FALLBACK_BUCKETS = [
  { id: 'food', label: 'Food', zh: '美食', color: '#ea580c', cats: ['food'] },
  { id: 'sights', label: 'Sights & Activity', zh: '景點・活動', color: '#16a34a', cats: ['sights', 'activity'] },
  { id: 'shopping', label: 'Shopping', zh: '購物', color: '#db2777', cats: ['shopping', 'fashion', 'pokemon', 'slowpoke', 'hobby'] },
  { id: 'transport', label: 'Transport', zh: '交通', color: '#2563eb', cats: ['flight', 'train', 'transfer'] },
  { id: 'stay', label: 'Stays', zh: '住宿', color: '#6d28d9', cats: ['base'] },
  { id: 'other', label: 'Other', zh: '其他', color: '#64748b', cats: ['free', 'other'] }
];

const fnSpriteCache = new Map();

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

function getBuckets() {
  return Array.isArray(window.OVERVIEW_BUCKETS) && window.OVERVIEW_BUCKETS.length
    ? window.OVERVIEW_BUCKETS
    : FALLBACK_BUCKETS;
}

function bucketOf(cat) {
  if (typeof window.catBucketOf === 'function') return window.catBucketOf(cat);
  const c = String(cat || '').trim().toLowerCase();
  return FALLBACK_BUCKETS.find((b) => b.cats.includes(c))?.id || 'other';
}

function bucketColor(cat) {
  if (typeof window.catBucketColor === 'function') return window.catBucketColor(cat);
  const id = bucketOf(cat);
  return FALLBACK_BUCKETS.find((b) => b.id === id)?.color || '#64748b';
}

function renderCatSvg(cat, size = 18) {
  if (typeof window.catIcon === 'function') return window.catIcon(cat, size);
  const path = window.CATS?.[cat]?.icon || window.CATS?.sights?.icon || '<circle cx="12" cy="12" r="4"/>';
  return `<svg class="cat-ico" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

function shortPinLabel(name) {
  const s = String(name || '').trim();
  if (s.length <= 18) return s;
  return s.slice(0, 17).trimEnd() + '…';
}

function dayTintColor(tr, dayId) {
  if (typeof window.dayColor === 'function') return window.dayColor(tr, dayId);
  return '#64748b';
}

function getItinerarySpotDayMap(tr) {
  const map = new Map();
  if (!tr || !Array.isArray(tr.days)) return map;
  tr.days.forEach((d, idx) => {
    if (!d || !Array.isArray(d.items)) return;
    d.items.forEach((it) => {
      if (!it?.spotId) return;
      if (!map.has(it.spotId)) map.set(it.spotId, []);
      const list = map.get(it.spotId);
      if (!list.some((x) => x.id === d.id)) list.push({ id: d.id, num: idx + 1 });
    });
  });
  return map;
}

function getItinerarySpots(tr) {
  const dayMap = getItinerarySpotDayMap(tr);
  return (tr?.spots || [])
    .filter((s) => s && !s.backup && dayMap.has(s.id) && Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lon)))
    .map((s) => ({
      spot: s,
      lat: Number(s.lat),
      lon: Number(s.lon),
      days: dayMap.get(s.id) || []
    }));
}

function haversineKmFallback(a, b) {
  const R = 6371;
  const dLat = (b.lat - a.lat) * Math.PI / 180;
  const dLon = (b.lon - a.lon) * Math.PI / 180;
  const s = Math.sin(dLat / 2) ** 2
    + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function computeInitialAnchor(tr, dayId, geoEngine) {
  const ctx = geoEngine?.computeAnchorContext ? geoEngine.computeAnchorContext(tr, dayId) : {};
  const userPos = geoEngine?.getLastUserLocation ? geoEngine.getLastUserLocation() : null;
  if (ctx.prevStop && Number.isFinite(Number(ctx.prevStop.lat)) && Number.isFinite(Number(ctx.prevStop.lon))) {
    return {
      lat: Number(ctx.prevStop.lat),
      lon: Number(ctx.prevStop.lon),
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
  if (userPos && Number.isFinite(userPos.lat) && Number.isFinite(userPos.lon)) {
    return { lat: userPos.lat, lon: userPos.lon, name: z('My location', '目前位置'), kind: 'gps' };
  }
  return null;
}

function buildItinerarySuggestions(tr, query = '') {
  const q = String(query || '').trim().toLowerCase();
  const seen = new Set();
  const out = [];
  for (const entry of getItinerarySpots(tr)) {
    const s = entry.spot;
    if (seen.has(s.id)) continue;
    seen.add(s.id);
    const name = (typeof window.L === 'function' ? window.L(s, 'name') : s.name) || s.name || '';
    const city = (typeof window.L === 'function' ? window.L(s, 'city') : s.city) || '';
    const note = (typeof window.L === 'function' ? window.L(s, 'note') : s.note) || '';
    const hay = `${name} ${s.name || ''} ${s.jp || ''} ${city} ${note}`.toLowerCase();
    if (q && !hay.includes(q)) continue;
    const dayTag = entry.days.map((d) => (isZh() ? `第${d.num}天` : `D${d.num}`)).join(', ');
    out.push({ id: s.id, name, city, dayTag, lat: entry.lat, lon: entry.lon });
    if (out.length >= 12) break;
  }
  return out;
}

function getLocalItineraryCandidates(tr, anchor, bucketId, query, radiusM, geoEngine) {
  const distFn = geoEngine?.haversineKm || haversineKmFallback;
  const q = String(query || '').trim().toLowerCase();
  const maxKm = radiusM > 0 ? radiusM / 1000 : Infinity;

  return getItinerarySpots(tr)
    .filter(({ spot }) => {
      if (bucketId !== 'all' && bucketOf(spot.cat) !== bucketId) return false;
      if (q) {
        const name = (typeof window.L === 'function' ? window.L(spot, 'name') : spot.name) || spot.name || '';
        const city = (typeof window.L === 'function' ? window.L(spot, 'city') : spot.city) || '';
        const note = (typeof window.L === 'function' ? window.L(spot, 'note') : spot.note) || '';
        const hay = `${name} ${spot.name || ''} ${spot.jp || ''} ${city} ${note}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map(({ spot, lat, lon, days }) => {
      const distanceKm = anchor ? distFn(anchor, { lat, lon }) : NaN;
      return {
        id: spot.id,
        spotId: spot.id,
        name: (typeof window.L === 'function' ? window.L(spot, 'name') : spot.name) || spot.name || '',
        jp: spot.jp || '',
        city: (typeof window.L === 'function' ? window.L(spot, 'city') : spot.city) || '',
        cat: spot.cat || 'other',
        bucket: bucketOf(spot.cat),
        lat,
        lon,
        days,
        gmaps: spot.gmaps || '',
        distanceKm
      };
    })
    .filter((it) => !anchor || !Number.isFinite(maxKm) || !Number.isFinite(it.distanceKm) || it.distanceKm <= maxKm)
    .sort((a, b) => {
      const da = Number.isFinite(a.distanceKm) ? a.distanceKm : 1e9;
      const db = Number.isFinite(b.distanceKm) ? b.distanceKm : 1e9;
      return da - db || a.name.localeCompare(b.name);
    });
}

function drawCircleBase(ctx, color, selected) {
  ctx.clearRect(0, 0, 64, 64);
  ctx.save();
  if (selected) {
    ctx.beginPath();
    ctx.arc(32, 32, 30, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.25;
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  ctx.beginPath();
  ctx.arc(32, 32, selected ? 23 : 20, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = selected ? 5 : 4;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.restore();
}

function ensurePinSprite(map, cat, color, selected) {
  const id = `fnpin-${cat}-${color}-${selected ? 1 : 0}`;
  if (!map) return id;
  if (map.hasImage(id)) return id;
  const cached = fnSpriteCache.get(id);
  if (cached) {
    try { map.addImage(id, cached, { pixelRatio: 2 }); } catch {}
    return id;
  }
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  drawCircleBase(ctx, color, selected);
  const baseData = ctx.getImageData(0, 0, 64, 64);
  try { map.addImage(id, baseData, { pixelRatio: 2 }); } catch {}

  const rawSvg = renderCatSvg(cat, 24);
  if (rawSvg && rawSvg.includes('<svg')) {
    const svg = rawSvg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" style="color:#fff"');
    const img = new Image();
    img.onload = () => {
      drawCircleBase(ctx, color, selected);
      ctx.drawImage(img, 18, 18, 28, 28);
      const finalData = ctx.getImageData(0, 0, 64, 64);
      fnSpriteCache.set(id, finalData);
      if (map && map.hasImage(id)) {
        try { map.updateImage(id, finalData); } catch {}
      }
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  return id;
}

function detectStyleFont(map) {
  try {
    const style = map?.getStyle?.();
    if (!style?.glyphs || !Array.isArray(style.layers)) return null;
    for (const lyr of style.layers) {
      const f = lyr?.layout?.['text-font'];
      if (Array.isArray(f) && f.length && typeof f[0] === 'string') return f;
    }
    return ['Noto Sans Regular'];
  } catch {
    return null;
  }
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
    if (e.touches.length !== 1) { dragging = false; return; }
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

export function openFindNearby(tr, dayId, initialMode = 'all') {
  if (!tr || typeof window.openSheet !== 'function') return;
  const geo = window.__tpGeoEngine;
  const days = Array.isArray(tr.days) ? tr.days : [];
  let activeDayId = days.some((d) => d.id === dayId) ? dayId : (days[0]?.id || '');
  let activeBucket = initialMode === 'food' ? 'food' : 'all';
  let anchor = computeInitialAnchor(tr, activeDayId, geo);
  let radiusM = 0; // Default: All trip
  let query = '';
  let viewMode = 'cards'; // 'cards' | 'list'
  let selectedId = null;
  let currentItems = [];
  let dmap = null;
  let styleReady = false;
  let pendingFit = true;
  let anchorMarker = null;
  let bigMap = false;
  let cleanupZoom = null;
  let styleFallbackTimer = 0;
  let deckScrollTimer = 0;
  let darkMql = null;
  let onSchemeChange = null;
  let closed = false;
  let programmaticMove = false;
  let programmaticDeckScroll = false;

  const activeDayIdx = () => Math.max(0, days.findIndex((d) => d.id === activeDayId));
  const buckets = getBuckets();
  const chips = [
    { id: 'all', en: 'All', zh: '全部', color: '' },
    ...buckets.map((b) => ({ id: b.id, en: b.label, zh: b.zh, color: b.color }))
  ];

  const formatWalkTime = (km) => {
    if (!Number.isFinite(km)) return '';
    const mins = Math.max(1, Math.round((km * 1.25 / 4.5) * 60));
    if (mins <= 25) return isZh() ? `步行約 ${mins} 分鐘` : `~${mins} min walk`;
    return geo?.formatDistance ? geo.formatDistance(km) : `${km.toFixed(1)} km`;
  };

  const chipsHtml = chips.map((c) =>
    `<button type="button" data-fn-chip="${escHtml(c.id)}" aria-pressed="${c.id === activeBucket}"${c.color ? ` style="--c:${escHtml(c.color)}"` : ''}>${c.color ? '<span class="fn-chip-dot" aria-hidden="true"></span>' : ''}${escHtml(isZh() ? c.zh : c.en)}</button>`
  ).join('');

  window.openSheet({
    title: z('Find Nearby', '搜尋附近'),
    submit: null,
    body: `
      <div class="discover">
        <div class="fn-search-bar">
          <button type="button" id="fn-gps" class="fn-gps-btn" aria-pressed="${anchor?.kind === 'gps'}" title="${escHtml(z('Near me (GPS)', '目前位置 (GPS)'))}" aria-label="${escHtml(z('Near me (GPS)', '目前位置 (GPS)'))}">📍</button>
          <div class="fn-input-wrap">
            <input type="search" id="fn-search" autocomplete="off" spellcheck="false" placeholder="${escHtml(z('Search or pick a stop…', '搜尋或選擇行程地點…'))}" aria-label="${escHtml(z('Search or pick an itinerary stop', '搜尋或選擇行程地點'))}">
            <ul id="fn-suggest" class="cur-dropdown" hidden></ul>
          </div>
          <select id="fn-radius" class="fn-radius-sel" aria-label="${escHtml(z('Search radius', '搜尋半徑'))}">
            <option value="0" selected>${escHtml(z('All trip', '全行程'))}</option>
            <option value="600">600m</option>
            <option value="1500">1.5km</option>
            <option value="3000">3km</option>
          </select>
        </div>
        <div class="disc-chips" id="fn-chips" role="group" aria-label="${escHtml(trHelper('Categories'))}">${chipsHtml}</div>
        <div class="disc-map" id="disc-map-wrap">
          <div id="disc-map" style="width:100%;height:100%"></div>
          <button type="button" class="fn-search-area-btn" id="fn-search-area" hidden>${escHtml(z('Search this area', '搜尋此區域'))}</button>
          <button type="button" class="disc-map-toggle" id="fn-map-toggle">${escHtml(trHelper('Expand'))}</button>
        </div>
        <div class="fn-subbar">
          <p id="fn-status" class="fn-status" role="status" aria-live="polite"></p>
          <div class="fn-view-seg" id="fn-view-seg" role="group" aria-label="${escHtml(z('View mode', '顯示方式'))}">
            <button type="button" data-fn-view="cards" aria-pressed="true">${escHtml(z('Cards', '卡片'))}</button>
            <button type="button" data-fn-view="list" aria-pressed="false">${escHtml(z('List', '列表'))}</button>
          </div>
        </div>
        <div id="fn-results"></div>
      </div>`,
    onOpen: (root) => {
      const sheetEl = document.getElementById('sheet');
      const gpsBtn = root.querySelector('#fn-gps');
      const searchInput = root.querySelector('#fn-search');
      const suggestList = root.querySelector('#fn-suggest');
      const radiusSel = root.querySelector('#fn-radius');
      const searchAreaBtn = root.querySelector('#fn-search-area');
      const chipsRow = root.querySelector('#fn-chips');
      const mapWrap = root.querySelector('#disc-map-wrap');
      const mapEl = root.querySelector('#disc-map');
      const mapToggle = root.querySelector('#fn-map-toggle');
      const statusEl = root.querySelector('#fn-status');
      const viewSeg = root.querySelector('#fn-view-seg');
      const resultsEl = root.querySelector('#fn-results');

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (styleFallbackTimer) { clearTimeout(styleFallbackTimer); styleFallbackTimer = 0; }
        if (deckScrollTimer) { clearTimeout(deckScrollTimer); deckScrollTimer = 0; }
        if (darkMql && onSchemeChange) {
          try { darkMql.removeEventListener('change', onSchemeChange); } catch {}
          darkMql = null;
          onSchemeChange = null;
        }
        if (cleanupZoom) { try { cleanupZoom(); } catch {} cleanupZoom = null; }
        if (anchorMarker) { try { anchorMarker.remove(); } catch {} anchorMarker = null; }
        if (dmap) { try { dmap.remove(); } catch {} dmap = null; }
        styleReady = false;
        sheetEl?.removeEventListener('close', cleanup);
      };
      sheetEl?.addEventListener('close', cleanup, { once: true });

      const buildGeoJSON = () => ({
        type: 'FeatureCollection',
        features: currentItems.map((item) => {
          const selected = item.id === selectedId;
          const color = bucketColor(item.cat);
          const icon = ensurePinSprite(dmap, item.cat || 'other', color, selected);
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [item.lon, item.lat] },
            properties: {
              id: item.id,
              icon,
              shortLabel: shortPinLabel(item.name),
              sortKey: selected ? 3 : 1
            }
          };
        })
      });

      const ensureMapLayers = () => {
        if (!dmap || !styleReady) return false;
        try {
          if (!dmap.getSource('fn-spots')) {
            dmap.addSource('fn-spots', { type: 'geojson', data: buildGeoJSON() });
          }
          if (!dmap.getLayer('fn-spots-icons')) {
            dmap.addLayer({
              id: 'fn-spots-icons',
              type: 'symbol',
              source: 'fn-spots',
              layout: {
                'icon-image': ['get', 'icon'],
                'icon-allow-overlap': true,
                'icon-ignore-placement': true,
                'symbol-sort-key': ['get', 'sortKey']
              }
            });
          }
          const fontStack = detectStyleFont(dmap);
          if (fontStack && !dmap.getLayer('fn-spots-labels')) {
            const isDark = Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
            dmap.addLayer({
              id: 'fn-spots-labels',
              type: 'symbol',
              source: 'fn-spots',
              layout: {
                'text-field': ['get', 'shortLabel'],
                'text-font': fontStack,
                'text-size': 11.5,
                'text-offset': [0, 1.55],
                'text-anchor': 'top',
                'text-max-width': 11,
                'text-allow-overlap': false,
                'text-optional': true,
                'symbol-sort-key': ['get', 'sortKey']
              },
              paint: {
                'text-color': isDark ? '#f1f5f9' : '#0f172a',
                'text-halo-color': isDark ? 'rgba(15, 23, 42, 0.92)' : 'rgba(255, 255, 255, 0.94)',
                'text-halo-width': 1.6
              }
            });
          }
          return true;
        } catch {
          return false;
        }
      };

      const syncMapSources = (refit = false) => {
        if (!dmap) return;
        if (anchorMarker) { try { anchorMarker.remove(); } catch {} anchorMarker = null; }
        if (anchor) {
          const aEl = document.createElement('div');
          aEl.className = 'disc-gl-anchor';
          aEl.title = anchor.name || z('Search center', '搜尋中心');
          anchorMarker = new window.maplibregl.Marker({ element: aEl })
            .setLngLat([anchor.lon, anchor.lat])
            .addTo(dmap);
        }
        if (!styleReady) {
          pendingFit = pendingFit || refit;
          return;
        }
        if (!ensureMapLayers()) return;
        const data = buildGeoJSON();
        dmap.getSource('fn-spots')?.setData(data);

        if (refit) {
          const bounds = new window.maplibregl.LngLatBounds();
          let hasPt = false;
          if (anchor) { bounds.extend([anchor.lon, anchor.lat]); hasPt = true; }
          currentItems.slice(0, 24).forEach((it) => { bounds.extend([it.lon, it.lat]); hasPt = true; });
          if (hasPt) {
            programmaticMove = true;
            if (searchAreaBtn) searchAreaBtn.hidden = true;
            try {
              if (currentItems.length > 1 || (currentItems.length === 1 && anchor)) {
                dmap.fitBounds(bounds, { padding: 48, maxZoom: 15.2, duration: 280 });
              } else if (currentItems.length === 1) {
                dmap.easeTo({ center: [currentItems[0].lon, currentItems[0].lat], zoom: 14.8, duration: 260 });
              } else if (anchor) {
                dmap.easeTo({ center: [anchor.lon, anchor.lat], zoom: 14, duration: 260 });
              }
            } catch {}
            setTimeout(() => { programmaticMove = false; }, 380);
          }
        }
      };

      const initMapOnce = () => {
        if (dmap || !mapEl || typeof window.maplibregl === 'undefined') return;
        const initCenter = anchor ? [anchor.lon, anchor.lat] : [139.7022, 35.6584];
        const isDark = Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
        try {
          dmap = new window.maplibregl.Map({
            container: mapEl,
            style: isDark ? DARK_STYLE : LIGHT_STYLE,
            center: initCenter,
            zoom: 13.8,
            pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
            dragRotate: false,
            touchPitch: false,
            pitchWithRotate: false,
            attributionControl: { compact: true }
          });
          dmap.touchZoomRotate.disableRotation();
          cleanupZoom = attachOneHandedZoom(dmap);

          let usingFallback = false;
          const collapseAttr = () => {
            mapEl.querySelectorAll('.maplibregl-ctrl-attrib.maplibregl-compact-show')
              .forEach((el) => el.classList.remove('maplibregl-compact-show'));
          };
          const onStyleReady = () => {
            if (!dmap || closed) return;
            styleReady = true;
            if (styleFallbackTimer) { clearTimeout(styleFallbackTimer); styleFallbackTimer = 0; }
            collapseAttr();
            const fitNow = pendingFit;
            pendingFit = false;
            syncMapSources(fitNow);
          };

          dmap.on('style.load', onStyleReady);
          dmap.once('load', () => { if (!styleReady) onStyleReady(); });
          dmap.on('styleimagemissing', (ev) => {
            const id = ev?.id;
            const m = /^fnpin-([a-z0-9_]+)-(.+)-([01])$/.exec(id || '');
            if (m) ensurePinSprite(dmap, m[1], m[2], m[3] === '1');
          });

          dmap.on('click', (e) => {
            if (!styleReady || !dmap.getLayer('fn-spots-icons')) return;
            const pad = 24;
            const hitLayers = ['fn-spots-icons', ...(dmap.getLayer('fn-spots-labels') ? ['fn-spots-labels'] : [])];
            const hits = dmap.queryRenderedFeatures(
              [[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]],
              { layers: hitLayers }
            );
            if (!hits.length) return;
            let best = hits[0];
            let bestD = Infinity;
            for (const h of hits) {
              const p = dmap.project(h.geometry.coordinates);
              const d = Math.hypot(p.x - e.point.x, p.y - e.point.y);
              if (d < bestD) { bestD = d; best = h; }
            }
            const id = best.properties?.id;
            if (id) selectItem(id, { snapDeck: true, panMap: true });
          });

          dmap.on('dragend', () => {
            if (closed || programmaticMove || !searchAreaBtn || !anchor) return;
            const c = dmap.getCenter();
            const distKm = (geo?.haversineKm || haversineKmFallback)(anchor, { lat: c.lat, lon: c.lng });
            searchAreaBtn.hidden = !(Number.isFinite(distKm) && distKm > 0.25);
          });

          darkMql = window.matchMedia?.('(prefers-color-scheme: dark)') || null;
          if (darkMql && typeof darkMql.addEventListener === 'function') {
            onSchemeChange = (ev) => {
              if (!dmap || closed) return;
              styleReady = false;
              try { dmap.setStyle(ev.matches ? DARK_STYLE : LIGHT_STYLE); } catch {}
            };
            darkMql.addEventListener('change', onSchemeChange);
          }

          styleFallbackTimer = setTimeout(() => {
            if (!styleReady && !usingFallback && dmap) {
              usingFallback = true;
              try { dmap.setStyle(RASTER_FALLBACK); } catch {}
            }
          }, 3500);
        } catch {
          dmap = null;
        }
      };

      const isOnActiveDay = (spotId) => {
        const d = days.find((x) => x.id === activeDayId);
        return Boolean(d?.items?.some((it) => it.spotId === spotId));
      };

      const dayPillsHtml = (it) => it.days.map((d) =>
        `<span class="place-day-pill" style="--dc:${escHtml(dayTintColor(tr, d.id))}">D${d.num}</span>`
      ).join('');

      const daySelectHtml = () => {
        if (!days.length) return '';
        return `<select class="fn-day-sel" data-fn-target-day aria-label="${escHtml(z('Target day', '加入日子'))}">${days.map((d, i) =>
          `<option value="${escHtml(d.id)}"${d.id === activeDayId ? ' selected' : ''}>D${i + 1}</option>`
        ).join('')}</select>`;
      };

      const snapDeckToId = (id, behavior = 'smooth') => {
        const deck = resultsEl.querySelector('.fn-deck');
        if (!deck) return;
        const card = [...deck.querySelectorAll('.fn-deck-card')].find((el) => el.dataset.fnId === id);
        if (!card) return;
        const left = card.offsetLeft - (deck.clientWidth - card.offsetWidth) / 2;
        programmaticDeckScroll = true;
        deck.scrollTo({ left: Math.max(0, left), behavior });
        setTimeout(() => { programmaticDeckScroll = false; }, behavior === 'smooth' ? 360 : 40);
      };

      const selectItem = (id, { snapDeck = false, panMap = true } = {}) => {
        if (!id || !currentItems.some((x) => x.id === id)) return;
        selectedId = id;
        resultsEl.querySelectorAll('[data-fn-id]').forEach((el) => {
          el.classList.toggle('is-active', el.dataset.fnId === id);
        });
        if (snapDeck && viewMode === 'cards') snapDeckToId(id, 'smooth');
        syncMapSources(false);
        const item = currentItems.find((x) => x.id === id);
        if (panMap && item && dmap) {
          programmaticMove = true;
          try {
            dmap.easeTo({ center: [item.lon, item.lat], zoom: Math.max(dmap.getZoom(), 14.5), duration: 240 });
          } catch {}
          setTimeout(() => { programmaticMove = false; }, 320);
        }
      };

      const wireDeckScrollSync = () => {
        const deck = resultsEl.querySelector('.fn-deck');
        if (!deck) return;
        deck.addEventListener('scroll', () => {
          if (programmaticDeckScroll) return;
          clearTimeout(deckScrollTimer);
          deckScrollTimer = setTimeout(() => {
            const centerX = deck.scrollLeft + deck.clientWidth / 2;
            let bestCard = null;
            let bestDist = Infinity;
            deck.querySelectorAll('.fn-deck-card').forEach((card) => {
              const cardCenter = card.offsetLeft + card.offsetWidth / 2;
              const d = Math.abs(cardCenter - centerX);
              if (d < bestDist) { bestDist = d; bestCard = card; }
            });
            const id = bestCard?.dataset?.fnId;
            if (id && id !== selectedId) selectItem(id, { snapDeck: false, panMap: true });
          }, 120);
        }, { passive: true });
      };

      const renderResults = (refitMap = true) => {
        if (!currentItems.length) {
          selectedId = null;
          const emptyMsg = getItinerarySpots(tr).length
            ? z('No itinerary stops match this area or filter. Try “All trip” radius or another category.', '此範圍暫無相符的行程地點，可切換「全行程」半徑或其他分類。')
            : z('No itinerary stops with map coordinates yet. Add stops in Days or import your spreadsheet.', '行程暫未有附座標的地點，請先在「日子」新增或匯入行程表。');
          resultsEl.innerHTML = `<p class="hint fn-empty">${escHtml(emptyMsg)}</p>`;
          syncMapSources(false);
          return;
        }
        if (!selectedId || !currentItems.some((x) => x.id === selectedId)) {
          selectedId = currentItems[0].id;
        }

        const dayNum = activeDayIdx() + 1;
        if (viewMode === 'list') {
          resultsEl.innerHTML = `<div class="fn-list">${currentItems.map((it) => {
            const walkStr = formatWalkTime(it.distanceKm);
            const catLabel = window.CATS?.[it.cat]?.label ? trHelper(window.CATS[it.cat].label) : '';
            const sub = [it.city, catLabel].filter(Boolean).map(escHtml).join(' · ');
            return `<button type="button" class="fn-list-row${it.id === selectedId ? ' is-active' : ''}" data-fn-id="${escHtml(it.id)}" data-fn-pick="${escHtml(it.id)}">
              <span class="cat-badge" style="--c:${escHtml(bucketColor(it.cat))}">${renderCatSvg(it.cat, 17)}</span>
              <span class="fn-list-main">
                <strong class="user-text">${escHtml(it.name)}</strong>
                <small>${sub}</small>
              </span>
              <span class="fn-list-right">
                ${dayPillsHtml(it)}
                ${walkStr ? `<span class="fn-dist-pill">${escHtml(walkStr)}</span>` : ''}
              </span>
            </button>`;
          }).join('')}</div>`;
        } else {
          resultsEl.innerHTML = `<div class="fn-deck">${currentItems.map((it) => {
            const walkStr = formatWalkTime(it.distanceKm);
            const onThisDay = isOnActiveDay(it.spotId);
            const catLabel = window.CATS?.[it.cat]?.label ? trHelper(window.CATS[it.cat].label) : '';
            const mapsUrl = safeHref(it.gmaps || (typeof window.gmapsPlaceUrl === 'function' ? window.gmapsPlaceUrl(it) : `https://www.google.com/maps/search/?api=1&query=${it.lat},${it.lon}`));
            return `<article class="fn-deck-card${it.id === selectedId ? ' is-active' : ''}" data-fn-id="${escHtml(it.id)}">
              <div class="fn-card-head">
                <span class="cat-badge" style="--c:${escHtml(bucketColor(it.cat))}">${renderCatSvg(it.cat, 18)}</span>
                <div class="fn-card-title">
                  <div class="fn-card-title-row">
                    <strong class="user-text">${escHtml(it.name)}</strong>
                    ${walkStr ? `<span class="fn-dist-pill">${escHtml(walkStr)}</span>` : ''}
                  </div>
                  <div class="fn-card-meta">
                    ${dayPillsHtml(it)}
                    <span>${[it.city, catLabel].filter(Boolean).map(escHtml).join(' · ')}</span>
                  </div>
                </div>
              </div>
              <div class="fn-card-actions">
                <div class="fn-add-group">
                  ${daySelectHtml()}
                  <button type="button" class="${onThisDay ? '' : 'primary'}" data-fn-add="${escHtml(it.id)}" ${onThisDay ? 'disabled' : ''}>${onThisDay ? escHtml(z(`On D${dayNum} ✓`, `已在 D${dayNum} ✓`)) : escHtml(z('+ Add', '+ 加入'))}</button>
                </div>
                <button type="button" data-fn-details="${escHtml(it.spotId)}">${escHtml(z('Details', '詳情'))}</button>
                ${mapsUrl ? `<a class="btn" target="_blank" rel="noopener noreferrer" href="${escHtml(mapsUrl)}">${escHtml(z('Maps', '地圖'))}</a>` : ''}
              </div>
            </article>`;
          }).join('')}</div>`;
          wireDeckScrollSync();
          if (selectedId && currentItems[0]?.id !== selectedId) {
            requestAnimationFrame(() => snapDeckToId(selectedId, 'auto'));
          }
        }
        syncMapSources(refitMap);
      };

      const runLocalNearby = (refitMap = true) => {
        currentItems = getLocalItineraryCandidates(tr, anchor, activeBucket, query, radiusM, geo);
        const count = currentItems.length;
        const centerName = anchor?.name || z('whole itinerary', '全部行程');
        statusEl.textContent = count
          ? z(`${count} stop${count === 1 ? '' : 's'} · near ${centerName}`, `${count} 個地點 · ${centerName} 附近`)
          : z(`0 stops · ${centerName}`, `未有符合地點 · ${centerName}`);
        gpsBtn?.setAttribute('aria-pressed', String(anchor?.kind === 'gps'));
        renderResults(refitMap);
      };

      resultsEl.addEventListener('change', (ev) => {
        const sel = ev.target.closest('[data-fn-target-day]');
        if (!sel) return;
        activeDayId = sel.value;
        renderResults(false);
      });

      resultsEl.addEventListener('click', (ev) => {
        const addBtn = ev.target.closest('[data-fn-add]');
        if (addBtn) {
          ev.stopPropagation();
          if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
          const item = currentItems.find((x) => x.id === addBtn.dataset.fnAdd);
          const spot = item ? (tr.spots || []).find((s) => s.id === item.spotId) : null;
          const day = days.find((d) => d.id === activeDayId);
          if (!spot || !day) return;
          if (!day.items.some((it) => it.spotId === spot.id)) {
            day.items.push({
              id: typeof window.uid === 'function' ? window.uid('i') : `i_${Date.now()}`,
              time: '',
              cat: spot.cat || 'sights',
              title: spot.name,
              spotId: spot.id,
              note: ''
            });
          }
          if (window.__tpPinSync?.reconcileTripPins) window.__tpPinSync.reconcileTripPins(tr);
          window.saveDb?.();
          window.refreshPlaces?.(false);
          if (window.tabDirty) window.tabDirty.days = true;
          runLocalNearby(false);
          window.toast?.(z(`Linked “${spot.name}” to D${activeDayIdx() + 1}`, `已連結「${spot.name}」至 D${activeDayIdx() + 1}`));
          return;
        }
        const detBtn = ev.target.closest('[data-fn-details]');
        if (detBtn) {
          ev.stopPropagation();
          const spotId = detBtn.dataset.fnDetails;
          if (spotId && typeof window.placeSheet === 'function') window.placeSheet(spotId);
          return;
        }
        const pickRow = ev.target.closest('[data-fn-pick]');
        if (pickRow) {
          const id = pickRow.dataset.fnPick;
          viewMode = 'cards';
          viewSeg?.querySelectorAll('[data-fn-view]').forEach((b) => {
            b.setAttribute('aria-pressed', String(b.dataset.fnView === 'cards'));
          });
          selectedId = id;
          renderResults(false);
          const sheetBody = root.closest('.sheet-body');
          if (sheetBody) sheetBody.scrollTop = 0;
          snapDeckToId(id, 'auto');
          selectItem(id, { snapDeck: false, panMap: true });
          return;
        }
        const card = ev.target.closest('.fn-deck-card');
        if (card && !ev.target.closest('select, button, a')) {
          selectItem(card.dataset.fnId, { snapDeck: true, panMap: true });
        }
      });

      viewSeg?.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-fn-view]');
        if (!b || b.dataset.fnView === viewMode) return;
        viewMode = b.dataset.fnView;
        viewSeg.querySelectorAll('[data-fn-view]').forEach((btn) => {
          btn.setAttribute('aria-pressed', String(btn.dataset.fnView === viewMode));
        });
        renderResults(false);
      });

      const showSuggest = (items) => {
        if (!items.length) { suggestList.hidden = true; suggestList.innerHTML = ''; return; }
        suggestList.innerHTML = items.map((p, i) =>
          `<li><button type="button" class="cur-opt fn-sug-item" data-sug-idx="${i}">
            <strong class="user-text">${escHtml(p.name)}</strong>
            <small>${escHtml([p.dayTag, p.city].filter(Boolean).join(' · '))}</small>
          </button></li>`
        ).join('');
        suggestList._items = items;
        suggestList.hidden = false;
      };

      searchInput.addEventListener('focus', () => {
        showSuggest(buildItinerarySuggestions(tr, searchInput.value));
      });
      searchInput.addEventListener('input', () => {
        query = searchInput.value.trim();
        showSuggest(buildItinerarySuggestions(tr, query));
        runLocalNearby(true);
      });
      searchInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') { suggestList.hidden = true; }
        else if (ev.key === 'Enter') {
          ev.preventDefault();
          const hit = buildItinerarySuggestions(tr, searchInput.value.trim())[0];
          suggestList.hidden = true;
          if (hit) {
            anchor = { lat: hit.lat, lon: hit.lon, name: hit.name, kind: 'stop' };
            query = '';
            searchInput.value = '';
            selectedId = hit.id;
            runLocalNearby(false);
            selectItem(hit.id, { snapDeck: true, panMap: true });
          }
        }
      });
      searchInput.addEventListener('blur', () => {
        setTimeout(() => { suggestList.hidden = true; }, 140);
      });

      suggestList.addEventListener('pointerdown', (ev) => {
        const b = ev.target.closest('[data-sug-idx]');
        if (!b) return;
        ev.preventDefault();
        const pick = suggestList._items?.[+b.dataset.sugIdx];
        if (!pick) return;
        anchor = { lat: pick.lat, lon: pick.lon, name: pick.name, kind: 'stop' };
        query = '';
        searchInput.value = '';
        suggestList.hidden = true;
        selectedId = pick.id;
        runLocalNearby(false);
        selectItem(pick.id, { snapDeck: true, panMap: true });
      });

      radiusSel?.addEventListener('change', () => {
        radiusM = Number(radiusSel.value);
        runLocalNearby(true);
      });

      searchAreaBtn?.addEventListener('click', () => {
        if (!dmap) return;
        const c = dmap.getCenter();
        anchor = { lat: c.lat, lon: c.lng, name: z('Map area', '地圖範圍'), kind: 'map' };
        searchAreaBtn.hidden = true;
        runLocalNearby(true);
      });

      gpsBtn.addEventListener('click', async () => {
        if (!geo?.requestUserLocation) {
          statusEl.textContent = z('GPS unavailable on this device.', '此裝置暫時未能取得 GPS。');
          return;
        }
        gpsBtn.disabled = true;
        statusEl.textContent = z('Getting GPS location…', '正在取得 GPS 定位…');
        try {
          const pos = await geo.requestUserLocation();
          if (closed) return;
          anchor = { lat: pos.lat, lon: pos.lon, name: z('My location', '目前位置'), kind: 'gps' };
          if (typeof window.__tpSetMapUserPos === 'function') window.__tpSetMapUserPos(pos);
          runLocalNearby(true);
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
        activeBucket = btn.dataset.fnChip;
        chipsRow.querySelectorAll('[data-fn-chip]').forEach((b) => {
          b.setAttribute('aria-pressed', String(b.dataset.fnChip === activeBucket));
        });
        runLocalNearby(true);
      });

      mapToggle.addEventListener('click', () => {
        bigMap = !bigMap;
        mapWrap.classList.toggle('disc-map-big', bigMap);
        mapToggle.textContent = bigMap ? trHelper('Collapse') : trHelper('Expand');
        setTimeout(() => dmap?.resize(), 220);
      });

      initMapOnce();
      runLocalNearby(true);
    }
  });
}
