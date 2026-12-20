/* Strict Itinerary-Only Find Nearby Engine (ES Module — lazy-loaded via window.discover)
   - Zero live external API search (no Overpass, Photon, Google Places, or MapKit queries)
   - Zero backup or unscheduled spot injection (reads strictly from day.items[].spotId)
   - Filters & ranks scheduled itinerary stops near any itinerary stop, GPS position, or panned map area
   - Cross-day behavior: stops on the selected day show muted "On D# ✓"; stops on other days show "+ Add to D#"
     and link the existing spot.id into day.items[] without duplicating the spot. */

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
    out.push({
      id: s.id,
      name,
      city,
      dayTag,
      lat: entry.lat,
      lon: entry.lon
    });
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
        address: (typeof window.L === 'function' ? window.L(spot, 'note') : spot.note) || '',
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
  let radiusM = 1500;
  let query = '';
  let selectedId = null;
  let currentItems = [];
  let dmap = null;
  let markers = [];
  let dayStopMarkers = [];
  let anchorMarker = null;
  let bigMap = false;
  let cleanupZoom = null;
  let styleFallbackTimer = 0;
  let darkMql = null;
  let onSchemeChange = null;
  let closed = false;
  let programmaticMove = false;
  const dismissed = new Set();

  const activeDayIdx = () => Math.max(0, days.findIndex((d) => d.id === activeDayId));
  const buckets = getBuckets();
  const chips = [
    { id: 'all', en: 'All', zh: '全部' },
    ...buckets.map((b) => ({ id: b.id, en: b.label, zh: b.zh }))
  ];

  const formatWalkTime = (km) => {
    if (!Number.isFinite(km)) return '';
    const mins = Math.max(1, Math.round((km * 1.25 / 4.5) * 60));
    if (mins <= 25) return isZh() ? `步行約 ${mins} 分鐘` : `~${mins} min walk`;
    return geo?.formatDistance ? geo.formatDistance(km) : `${km.toFixed(1)} km`;
  };

  const daysStripHtml = days.length
    ? `<div class="fn-day-strip" role="group" aria-label="${escHtml(z('Target day', '加入日子'))}">${days.map((d, i) =>
        `<button type="button" class="fn-day-pill" data-fn-day="${escHtml(d.id)}" aria-pressed="${d.id === activeDayId}">D${i + 1}</button>`
      ).join('')}</div>`
    : '';

  const chipsHtml = chips.map((c) =>
    `<button type="button" data-fn-chip="${escHtml(c.id)}" aria-pressed="${c.id === activeBucket}">${escHtml(isZh() ? c.zh : c.en)}</button>`
  ).join('');

  window.openSheet({
    title: z('Find Nearby (Itinerary)', '搜尋附近（只限行程）'),
    submit: null,
    body: `
      <div class="discover">
        ${daysStripHtml}
        <div class="fn-search-bar">
          <button type="button" id="fn-gps" class="fn-gps-btn" title="${escHtml(z('Use my GPS location', '使用目前 GPS 位置'))}" aria-label="${escHtml(z('Use my GPS location', '使用目前 GPS 位置'))}">📍</button>
          <div class="fn-input-wrap">
            <input type="search" id="fn-area" autocomplete="off" spellcheck="false" value="${escHtml(anchor?.name || '')}" placeholder="${escHtml(z('Pick a stop from your itinerary…', '選擇行程中的地點作起點…'))}" aria-label="${escHtml(z('Center on itinerary stop', '以行程地點為中心'))}">
            <ul id="fn-suggest" class="cur-dropdown" hidden></ul>
          </div>
          <button type="button" id="fn-go" class="primary fn-go-btn">${escHtml(z('Center', '定位'))}</button>
        </div>
        <div class="fn-craving-row">
          <input type="search" id="fn-kw" class="fn-kw-input" autocomplete="off" placeholder="${escHtml(z('Filter your stops…', '篩選行程地點…'))}" aria-label="${escHtml(z('Filter stops by keyword', '關鍵字篩選行程地點'))}">
          <select id="fn-radius" class="fn-radius-sel" aria-label="${escHtml(z('Search radius', '搜尋半徑'))}">
            <option value="600">600m</option>
            <option value="1500" selected>1.5km</option>
            <option value="3000">3km</option>
            <option value="0">${escHtml(z('All trip', '全行程'))}</option>
          </select>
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

      const visibleItems = () => currentItems.filter((it) => !dismissed.has(it.id));

      const syncMapMarkers = (refit = false) => {
        if (!dmap || typeof window.maplibregl === 'undefined') return;
        markers.forEach((m) => { try { m.remove(); } catch {} });
        markers = [];
        dayStopMarkers.forEach((m) => { try { m.remove(); } catch {} });
        dayStopMarkers = [];
        if (anchorMarker) { try { anchorMarker.remove(); } catch {} anchorMarker = null; }

        const activeDay = days.find((d) => d.id === activeDayId);
        if (activeDay && Array.isArray(activeDay.items)) {
          activeDay.items.forEach((it) => {
            const sp = (tr.spots || []).find((s) => s.id === it.spotId && !s.backup);
            if (!sp || !Number.isFinite(Number(sp.lat)) || !Number.isFinite(Number(sp.lon))) return;
            const el = document.createElement('div');
            el.className = 'disc-gl-stop';
            el.title = (typeof window.L === 'function' ? window.L(sp, 'name') : sp.name) || sp.name;
            dayStopMarkers.push(new window.maplibregl.Marker({ element: el }).setLngLat([Number(sp.lon), Number(sp.lat)]).addTo(dmap));
          });
        }

        const bounds = new window.maplibregl.LngLatBounds();
        let hasBoundsPt = false;
        if (anchor) {
          const aEl = document.createElement('div');
          aEl.className = 'disc-gl-anchor';
          aEl.title = anchor.name || z('Search center', '搜尋中心');
          anchorMarker = new window.maplibregl.Marker({ element: aEl })
            .setLngLat([anchor.lon, anchor.lat])
            .addTo(dmap);
          bounds.extend([anchor.lon, anchor.lat]);
          hasBoundsPt = true;
        }

        const items = visibleItems();
        items.forEach((item, idx) => {
          const pin = document.createElement('button');
          pin.type = 'button';
          pin.className = 'disc-gl-pin';
          pin.style.setProperty('--c', bucketColor(item.cat));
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
          if (idx < 16) {
            bounds.extend([item.lon, item.lat]);
            hasBoundsPt = true;
          }
        });

        if (refit && hasBoundsPt) {
          programmaticMove = true;
          if (searchAreaBtn) searchAreaBtn.hidden = true;
          try {
            if (items.length || !anchor) {
              dmap.fitBounds(bounds, { padding: 44, maxZoom: 15.2, duration: 280 });
            } else {
              dmap.easeTo({ center: [anchor.lon, anchor.lat], zoom: 14, duration: 260 });
            }
          } catch {}
          setTimeout(() => { programmaticMove = false; }, 380);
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
        if (item && dmap) {
          programmaticMove = true;
          try { dmap.easeTo({ center: [item.lon, item.lat], zoom: Math.max(dmap.getZoom(), 15), duration: 240 }); } catch {}
          setTimeout(() => { programmaticMove = false; }, 320);
        }
      };

      const isOnActiveDay = (spotId) => {
        const d = days.find((x) => x.id === activeDayId);
        return Boolean(d?.items?.some((it) => it.spotId === spotId));
      };

      const renderCards = () => {
        const visible = visibleItems();
        if (!visible.length) {
          const emptyMsg = getItinerarySpots(tr).length
            ? z('No itinerary stops match this area or filter. Try “All trip” radius or another category.', '此範圍暫無相符的行程地點，可切換「全行程」半徑或其他分類。')
            : z('No itinerary stops with map coordinates yet. Add stops in Days or import your spreadsheet.', '行程暫未有附座標的地點，請先在「日子」新增或匯入行程表。');
          resultsEl.innerHTML = `<p class="hint fn-empty">${escHtml(emptyMsg)}</p>`;
          syncMapMarkers(false);
          return;
        }
        const dayNum = activeDayIdx() + 1;
        resultsEl.innerHTML = visible.map((it, idx) => {
          const walkStr = formatWalkTime(it.distanceKm);
          const onThisDay = isOnActiveDay(it.spotId);
          const dayLabels = it.days.map((d) => (isZh() ? `第 ${d.num} 天` : `Day ${d.num}`)).join(', ');
          const mapsUrl = safeHref(it.gmaps || (typeof window.gmapsPlaceUrl === 'function' ? window.gmapsPlaceUrl(it) : `https://www.google.com/maps/search/?api=1&query=${it.lat},${it.lon}`));
          const catLabel = window.CATS?.[it.cat]?.label ? trHelper(window.CATS[it.cat].label) : '';
          const subBits = [dayLabels, catLabel, walkStr, it.city].filter(Boolean);
          return `<article class="fn-card${it.id === selectedId ? ' disc-on' : ''}${onThisDay ? ' is-on-day' : ''}" data-fn-id="${escHtml(it.id)}">
            <div class="fn-card-head">
              <span class="fn-num" style="--c:${escHtml(bucketColor(it.cat))}">${idx + 1}</span>
              <div class="fn-card-title">
                <strong class="user-text">${escHtml(it.name)}</strong>
                <small>${subBits.map(escHtml).join(' · ')}</small>
              </div>
              <button type="button" class="fn-dismiss" data-fn-dismiss="${escHtml(it.id)}" aria-label="${escHtml(z('Dismiss', '略過'))}">✕</button>
            </div>
            <div class="fn-card-actions">
              <button type="button" class="${onThisDay ? '' : 'primary'}" data-fn-add="${escHtml(it.id)}" ${onThisDay ? 'disabled' : ''}>${onThisDay ? escHtml(z(`On D${dayNum} ✓`, `已在 D${dayNum} ✓`)) : escHtml(z(`+ Add to D${dayNum}`, `+ 加入 D${dayNum}`))}</button>
              ${mapsUrl ? `<a class="btn" target="_blank" rel="noopener noreferrer" href="${escHtml(mapsUrl)}">${escHtml(z('Maps', '地圖'))}</a>` : ''}
            </div>
          </article>`;
        }).join('');
        syncMapMarkers(true);
      };

      const runLocalNearby = () => {
        currentItems = getLocalItineraryCandidates(tr, anchor, activeBucket, query, radiusM, geo);
        const count = visibleItems().length;
        const centerName = anchor?.name || z('whole itinerary', '全部行程');
        statusEl.textContent = count
          ? z(`${count} itinerary stop${count === 1 ? '' : 's'} · ${centerName}`, `${count} 個行程地點 · ${centerName}`)
          : z(`0 itinerary stops nearby · ${centerName}`, `附近未有符合的行程地點 · ${centerName}`);
        renderCards();
      };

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

      areaInput.addEventListener('focus', () => {
        showSuggest(buildItinerarySuggestions(tr, areaInput.value === anchor?.name ? '' : areaInput.value));
      });
      areaInput.addEventListener('input', () => {
        showSuggest(buildItinerarySuggestions(tr, areaInput.value));
      });

      suggestList.addEventListener('pointerdown', (ev) => {
        const b = ev.target.closest('[data-sug-idx]');
        if (!b) return;
        ev.preventDefault();
        const pick = suggestList._items?.[+b.dataset.sugIdx];
        if (!pick) return;
        anchor = { lat: pick.lat, lon: pick.lon, name: pick.name, kind: 'stop' };
        areaInput.value = pick.name;
        suggestList.hidden = true;
        runLocalNearby();
      });

      areaInput.addEventListener('blur', () => {
        setTimeout(() => { suggestList.hidden = true; }, 140);
      });

      const submitAreaPick = () => {
        const q = areaInput.value.trim();
        suggestList.hidden = true;
        if (!q) {
          anchor = computeInitialAnchor(tr, activeDayId, geo);
          runLocalNearby();
          return;
        }
        const hit = buildItinerarySuggestions(tr, q)[0];
        if (hit) {
          anchor = { lat: hit.lat, lon: hit.lon, name: hit.name, kind: 'stop' };
          areaInput.value = hit.name;
          runLocalNearby();
        } else {
          statusEl.textContent = z(`No itinerary stop matches “${q}”.`, `行程中找不到「${q}」。`);
        }
      };

      areaInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); submitAreaPick(); }
        else if (ev.key === 'Escape') { suggestList.hidden = true; }
      });
      goBtn.addEventListener('click', submitAreaPick);

      kwInput?.addEventListener('input', () => {
        query = kwInput.value.trim();
        runLocalNearby();
      });

      radiusSel?.addEventListener('change', () => {
        radiusM = Number(radiusSel.value);
        runLocalNearby();
      });

      searchAreaBtn?.addEventListener('click', () => {
        if (!dmap) return;
        const c = dmap.getCenter();
        anchor = { lat: c.lat, lon: c.lng, name: z('Map area', '地圖範圍'), kind: 'map' };
        areaInput.value = anchor.name;
        searchAreaBtn.hidden = true;
        runLocalNearby();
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
          areaInput.value = anchor.name;
          if (typeof window.__tpSetMapUserPos === 'function') window.__tpSetMapUserPos(pos);
          runLocalNearby();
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
        runLocalNearby();
      });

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
        }
        runLocalNearby();
      });

      mapToggle.addEventListener('click', () => {
        bigMap = !bigMap;
        mapWrap.classList.toggle('disc-map-big', bigMap);
        mapToggle.textContent = bigMap ? trHelper('Collapse') : trHelper('Expand');
        setTimeout(() => dmap?.resize(), 220);
      });

      resultsEl.addEventListener('click', (ev) => {
        const dis = ev.target.closest('[data-fn-dismiss]');
        if (dis) {
          ev.stopPropagation();
          dismissed.add(dis.dataset.fnDismiss);
          renderCards();
          return;
        }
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
          if (window.__tpPinSync?.reconcileTripPins) {
            window.__tpPinSync.reconcileTripPins(tr);
          }
          window.saveDb?.();
          window.refreshPlaces?.(false);
          if (window.tabDirty) window.tabDirty.days = true;
          runLocalNearby();
          window.toast?.(z(`Linked “${spot.name}” to D${activeDayIdx() + 1}`, `已連結「${spot.name}」至 D${activeDayIdx() + 1}`));
          return;
        }
        const art = ev.target.closest('article.fn-card');
        if (art) {
          selectedId = art.dataset.fnId;
          highlightSelected(selectedId, false);
        }
      });

      initMapOnce();
      runLocalNearby();
    }
  });
}
