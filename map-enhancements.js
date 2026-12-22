'use strict';
/* Low-CPU WebGL MapLibre GL JS + OpenFreeMap vector Overview engine,
   GPU Retina category-icon sprites, bottom-edge up/down header pull-tab,
   directional << / >> tool collapse, single-row 4-action Days toolbar,
   split [Time Slot] | [Event Card] blocks where holding the Event Card drags ONLY
   the event while Time Slots stay fixed (reorderKeepingTimes),
   single-tap expands details, full-text display app-wide, Day scroll bar,
   dirty-flagged persistent tab panels, unified MapLibre GL engine,
   one-handed GPU zoom, and touch speedups. */

const GL_STYLES = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark'
};

const OSM_RASTER_STYLE = {
  version: 8,
  sources: {
    'osm-raster': {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors'
    }
  },
  layers: [
    {
      id: 'osm-raster-layer',
      type: 'raster',
      source: 'osm-raster',
      minzoom: 0,
      maxzoom: 19
    }
  ]
};

const CHEV_UP_SVG = '<svg viewBox="0 0 16 10" width="14" height="9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 8l6-6 6 6"/></svg>';
const CHEV_DN_SVG = '<svg viewBox="0 0 16 10" width="14" height="9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 2l6 6 6-6"/></svg>';

/* 1. Strict itinerary-only mode: spots are shown on Overview & Find Nearby only when linked in day.items[].spotId. */
function getUnusedPlannedSpots(tr) {
  const used = getUsedSpotIds(tr);
  return (tr?.spots || []).filter(s => s && (s.backup || !used.has(s.id)));
}

/* 2. Unified Overview group-by preference (Category / Day / Location — 類別 / 日子 / 地區). */
let overviewGroupBy = 'cat';
try {
  const savedGb = localStorage.getItem('trips.groupby');
  if (['cat', 'day', 'loc'].includes(savedGb)) overviewGroupBy = savedGb;
} catch {}

function renderOverviewGroupByBar() {
  const bar = $('#overview-groupby');
  if (!bar) return;
  const zh = typeof language !== 'undefined' && language === 'zh';
  const opts = [
    ['cat', zh ? '類別' : 'Category'],
    ['day', zh ? '日子' : 'Day'],
    ['loc', zh ? '地區' : 'Location']
  ];
  const html = `<span class="gb-lbl">${zh ? '分組' : 'Group by'}</span>` +
    opts.map(([k, lbl]) => `<button type="button" class="gb-pill" data-groupby="${k}" aria-pressed="${overviewGroupBy === k}">${lbl}</button>`).join('');
  if (bar.innerHTML !== html) bar.innerHTML = html;
}

/* 3. Unified MapLibre GL engine (zero Leaflet CDN requests). */

/* 4. Header up/down collapse + split Event-Card hold-to-drag (keeping Time Slots fixed) + single-open day accordion + touch speedups. */
const openStops = new Set();
let daysFilter = 'all';
let multiOpenMode = false;
let headerCollapsed = false;
let mapToolsCollapsed = false;
let daysToolsCollapsed = false;
let suppressStopClickUntil = 0;

function syncHeaderPullTab() {}

function setHeaderCollapsed() {
  headerCollapsed = false;
  document.body.classList.remove('hdr-collapsed');
}

(function installTouchSpeedups() {
  document.addEventListener('touchstart', e => {
    const tab = e.target.closest?.('.tabbar a');
    if (!tab) return;
    const bar = tab.closest('.tabbar');
    bar?.querySelectorAll('a[aria-selected="true"]').forEach(a => a.setAttribute('aria-selected', 'false'));
    tab.setAttribute('aria-selected', 'true');
  }, { passive: true });

  document.addEventListener('click', e => {
    const btn = e.target.closest?.('[data-toggle-day]');
    if (!btn || typeof openSet !== 'function' || typeof trip !== 'function') return;
    const id = btn.dataset.toggleDay;
    const sec = document.getElementById('day-' + id);
    const body = document.getElementById('body-' + id);
    if (!sec || !body) return;
    e.stopImmediatePropagation();
    const open = openSet();
    const willOpen = !open.has(id);
    if (willOpen && daysFilter === 'all' && !multiOpenMode) {
      open.forEach(oid => {
        if (oid === id) return;
        const oSec = document.getElementById('day-' + oid);
        const oBody = document.getElementById('body-' + oid);
        const oBtn = oSec?.querySelector('[data-toggle-day]');
        if (oSec) oSec.classList.remove('open');
        if (oBody) oBody.hidden = true;
        if (oBtn) oBtn.setAttribute('aria-expanded', 'false');
      });
      open.clear();
    }
    if (willOpen) open.add(id); else open.delete(id);
    if (!open.size) multiOpenMode = false;
    sec.classList.toggle('open', willOpen);
    btn.setAttribute('aria-expanded', String(willOpen));
    body.hidden = !willOpen;
  }, true);

  /* Hold Event Card (~320ms) -> drags ONLY the Event Card while Time Slots stay fixed (calls reorderKeepingTimes).
     Single tap on Event Card -> expands/collapses details. */
  let holdTimer = 0, dragCard = null, dragOl = null, dragDayId = null, dragging = false;
  let origIdx = -1, curIdx = -1, startX = 0, startY = 0;

  const cancelHold = () => {
    if (holdTimer) { clearTimeout(holdTimer); holdTimer = 0; }
  };

  const finishDrag = () => {
    cancelHold();
    if (!dragging || !dragCard || !dragOl) {
      dragCard = dragOl = dragDayId = null; dragging = false; origIdx = curIdx = -1;
      return;
    }
    dragCard.classList.remove('event-dragging');
    suppressStopClickUntil = Date.now() + 450;
    const tr = typeof trip === 'function' ? trip() : null;
    const d = tr?.days?.find(x => x.id === dragDayId);
    if (d && origIdx >= 0 && curIdx >= 0 && origIdx !== curIdx && (typeof guardTripUnlocked !== 'function' || guardTripUnlocked(tr))) {
      if (typeof reorderKeepingTimes === 'function') {
        reorderKeepingTimes(d.items, origIdx, curIdx);
      } else {
        const times = d.items.map(x => x.time);
        const [it] = d.items.splice(origIdx, 1);
        d.items.splice(curIdx, 0, it);
        d.items.forEach((x, k) => { x.time = times[k]; });
      }
      saveDb();
      if (typeof renderDaysTab === 'function') renderDaysTab();
    }
    dragCard = dragOl = dragDayId = null;
    dragging = false;
    origIdx = curIdx = -1;
  };

  const moveDrag = clientY => {
    if (!dragging || !dragCard || !dragOl) return;
    const rows = [...dragOl.querySelectorAll('.compact-stop')];
    if (rows.length < 2) return;
    let targetIdx = curIdx;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i].getBoundingClientRect();
      if (clientY >= r.top && clientY <= r.bottom) { targetIdx = i; break; }
      if (i === 0 && clientY < r.top) { targetIdx = 0; break; }
      if (i === rows.length - 1 && clientY > r.bottom) { targetIdx = rows.length - 1; break; }
    }
    if (targetIdx === curIdx || targetIdx < 0) return;
    // Shift ONLY the .stop-event-card nodes across rows; .stop-time-box stays pinned in every row!
    const cards = rows.map(li => li.querySelector('.stop-event-card'));
    if (cards.some(c => !c)) return;
    const [moved] = cards.splice(curIdx, 1);
    cards.splice(targetIdx, 0, moved);
    rows.forEach((li, i) => {
      const slot = li.querySelector('.stop-in.split-stop');
      if (slot && cards[i] && slot.lastElementChild !== cards[i]) slot.appendChild(cards[i]);
    });
    curIdx = targetIdx;
  };

  const beginHold = (card, x, y) => {
    const li = card?.closest?.('.compact-stop');
    const ol = li?.closest?.('.compact-stops');
    const dayId = li?.dataset?.dayId || '';
    if (!card || !li || !ol || !dayId || ol.children.length < 2) return;
    const rows = [...ol.querySelectorAll('.compact-stop')];
    const idx = rows.indexOf(li);
    if (idx < 0) return;
    cancelHold();
    dragCard = card; dragOl = ol; dragDayId = dayId;
    origIdx = curIdx = idx; startX = x; startY = y; dragging = false;
    holdTimer = setTimeout(() => {
      holdTimer = 0;
      if (!dragCard) return;
      const curTr = typeof trip === 'function' ? trip() : null;
      if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(curTr)) {
        dragCard = dragOl = dragDayId = null;
        return;
      }
      dragging = true;
      suppressStopClickUntil = Date.now() + 600;
      dragCard.classList.add('event-dragging');
      try { navigator.vibrate?.(15); } catch {}
    }, 320);
  };

  document.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) { cancelHold(); return; }
    const row = e.target.closest?.('.stop-row-btn');
    if (!row) return;
    beginHold(row.closest('.stop-event-card'), e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });

  document.addEventListener('touchmove', e => {
    if (!dragCard) return;
    const t = e.touches[0];
    if (!t) return;
    if (!dragging) {
      if (Math.hypot(t.clientX - startX, t.clientY - startY) > 10) {
        cancelHold(); dragCard = dragOl = dragDayId = null; origIdx = curIdx = -1;
      }
      return;
    }
    e.preventDefault();
    moveDrag(t.clientY);
  }, { passive: false });

  document.addEventListener('touchend', () => finishDrag(), { passive: true });
  document.addEventListener('touchcancel', () => finishDrag(), { passive: true });

  document.addEventListener('mousedown', e => {
    if (e.button !== 0) return;
    const row = e.target.closest?.('.stop-row-btn');
    if (!row) return;
    beginHold(row.closest('.stop-event-card'), e.clientX, e.clientY);
  });
  document.addEventListener('mousemove', e => {
    if (!dragCard) return;
    if (!dragging) {
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
        cancelHold(); dragCard = dragOl = dragDayId = null; origIdx = curIdx = -1;
      }
      return;
    }
    e.preventDefault();
    moveDrag(e.clientY);
  });
  document.addEventListener('mouseup', () => finishDrag());
})();

/* 5. Track data mutations so tab switches skip redundant DOM rebuilds (0% CPU spike). */
const tabDirty = { map: true, days: true, expenses: true };
if (typeof saveDb === 'function') {
  const origSaveDb = saveDb;
  window.saveDb = function(...args) {
    tabDirty.map = tabDirty.days = tabDirty.expenses = true;
    return origSaveDb.apply(this, args);
  };
}

/* 6. Low-CPU WebGL MapLibre GL JS Overview Map Engine + GPU Retina Category Icon Sprites. */
let glMap = null, glReady = false, glStyleReady = false, glPendingFit = false;
let glStyleKey = 'light', glUserPos = null, glUsingRasterFallback = false;
let glStyleTimer = 0, glResizeObserver = null, glStyleEpoch = 0, glStyleHandledEpoch = -1;
const glSpriteCache = new Map();
const origRenderMapTab = typeof renderMapTab === 'function' ? renderMapTab : null;
const origRefreshPlaces = typeof refreshPlaces === 'function' ? refreshPlaces : null;
const origDestroyMap = typeof destroyMap === 'function' ? destroyMap : null;
const origFitMap = typeof fitMap === 'function' ? fitMap : null;
const origUpdatePins = typeof updatePins === 'function' ? updatePins : null;
const origFocusSpot = typeof focusSpot === 'function' ? focusSpot : null;
const origOpenSpot = typeof openSpot === 'function' ? openSpot : null;
const origShowSpotCard = typeof showSpotCard === 'function' ? showSpotCard : null;
const origHideSpotCard = typeof hideSpotCard === 'function' ? hideSpotCard : null;

function glClearStyleWatchdog() {
  if (glStyleTimer) {
    clearTimeout(glStyleTimer);
    glStyleTimer = 0;
  }
}

function glCollapseAttrib() {
  document.querySelectorAll('.maplibregl-ctrl-attrib.maplibregl-compact-show')
    .forEach((el) => el.classList.remove('maplibregl-compact-show'));
}

function glMarkMapLoaded() {
  const shell = $('.map-shell');
  if (shell) shell.classList.remove('is-loading');
  const status = $('#map-status');
  if (status && !pickCallback) status.textContent = '';
  glCollapseAttrib();
}

function glActivateRasterFallback() {
  if (!glMap || glUsingRasterFallback) return;
  glClearStyleWatchdog();
  glUsingRasterFallback = true;
  glStyleReady = false;
  glReady = false;
  glPendingFit = true;
  glStyleEpoch++;
  $('.map-shell')?.classList.toggle('is-raster-dark', glStyleKey === 'dark');
  const status = $('#map-status');
  if (status && !pickCallback) status.textContent = t('Switching to standard map tiles…');
  try {
    glMap.setStyle(OSM_RASTER_STYLE);
  } catch {}
  setTimeout(() => {
    if (!glMap || !glUsingRasterFallback) return;
    glStyleReady = true;
    glEnsureLayers();
    glSyncSources(false);
    glMarkMapLoaded();
  }, 3500);
}

function glArmStyleWatchdog(timeoutMs = 6500) {
  glClearStyleWatchdog();
  glStyleTimer = setTimeout(() => {
    glStyleTimer = 0;
    if (glMap && !glStyleReady && !glUsingRasterFallback) {
      glActivateRasterFallback();
    } else if (glMap && glStyleReady) {
      glMarkMapLoaded();
    }
  }, timeoutMs);
}

function glGetStyleKey() {
  try {
    return window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function glApplyStyle(nextKey) {
  const key = nextKey === 'dark' ? 'dark' : 'light';
  glStyleKey = key;
  if (!glMap) return;
  const epoch = ++glStyleEpoch;
  glUsingRasterFallback = false;
  glStyleReady = false;
  glReady = false;
  glPendingFit = false;
  const shell = $('.map-shell');
  if (shell) {
    shell.classList.remove('is-raster-dark');
    shell.classList.add('is-loading');
  }
  glArmStyleWatchdog(6500);
  try {
    glMap.setStyle(GL_STYLES[key]);
    requestAnimationFrame(() => {
      if (glMap && glStyleEpoch === epoch && !glStyleReady && glMap.isStyleLoaded?.()) {
        glClearStyleWatchdog();
        glStyleReady = true;
        glStyleHandledEpoch = epoch;
        glEnsureLayers();
        glSyncSources(false);
        glMarkMapLoaded();
      }
    });
  } catch {
    glActivateRasterFallback();
  }
}
if (typeof window !== 'undefined') {
  window.__tpApplyMapStyle = glApplyStyle;
  try {
    window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change', (ev) => {
      const nextKey = ev.matches ? 'dark' : 'light';
      if (glMap && glStyleKey !== nextKey) glApplyStyle(nextKey);
    });
  } catch {}
}

function glDrawCircleBase(ctx, color, selected) {
  ctx.clearRect(0, 0, 64, 64);
  ctx.save();
  if (selected) {
    ctx.beginPath();
    ctx.arc(32, 32, 30, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 122, 92, 0.25)';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(32, 32, selected ? 23 : 21, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = selected ? 5 : 4;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.restore();
}

function glEnsureRouteSprite(num) {
  const id = 'rt-' + num;
  if (!glMap || glMap.hasImage(id)) return id;
  let imgData = glSpriteCache.get(id);
  if (!imgData) {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const ctx = c.getContext('2d');
    glDrawCircleBase(ctx, '#0a7a5c', false);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 26px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(num), 32, 33);
    imgData = ctx.getImageData(0, 0, 64, 64);
    glSpriteCache.set(id, imgData);
  }
  try { glMap.addImage(id, imgData, { pixelRatio: 2 }); } catch {}
  return id;
}

function glEnsurePinSprite(cat, color, selected) {
  const id = `pin-${cat}-${color}-${selected ? 1 : 0}`;
  if (!glMap) return id;
  if (glMap.hasImage(id)) return id;
  const cached = glSpriteCache.get(id);
  if (cached) {
    try { glMap.addImage(id, cached, { pixelRatio: 2 }); } catch {}
    return id;
  }
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  glDrawCircleBase(ctx, color, selected);
  const baseData = ctx.getImageData(0, 0, 64, 64);
  try { glMap.addImage(id, baseData, { pixelRatio: 2 }); } catch {}

  if (typeof catIcon === 'function') {
    const rawSvg = catIcon(cat, 24);
    if (rawSvg && rawSvg.includes('<svg')) {
      const svg = rawSvg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" style="color:#fff"');
      const img = new Image();
      img.onload = () => {
        glDrawCircleBase(ctx, color, selected);
        ctx.drawImage(img, 18, 18, 28, 28);
        const finalData = ctx.getImageData(0, 0, 64, 64);
        glSpriteCache.set(id, finalData);
        if (glMap && glMap.hasImage(id)) {
          try { glMap.updateImage(id, finalData); } catch {}
        }
      };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }
  }
  return id;
}

function glSpotsGeoJSON(tr) {
  const list = filteredSpots(tr).filter(hasCoords);
  return {
    type: 'FeatureCollection',
    features: list.map(s => {
      const rIdx = routeMode ? routeSeq.indexOf(s.id) : -1;
      const color = spotColor(tr, s, overviewGroupBy === 'day' ? 'day' : 'category') || '#16a34a';
      const selected = s.id === activeSpotId;
      const icon = rIdx >= 0 ? glEnsureRouteSprite(rIdx + 1) : glEnsurePinSprite(s.cat || 'other', color, selected);
      return {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
        properties: {
          id: s.id,
          icon,
          sortKey: selected ? 3 : rIdx >= 0 ? 2 : 1
        }
      };
    })
  };
}

function glRouteGeoJSON(tr) {
  const pts = routeMode ? routeSeq.map(id => tr.spots.find(s => s.id === id)).filter(s => s && hasCoords(s)).map(s => [s.lon, s.lat]) : [];
  return {
    type: 'FeatureCollection',
    features: pts.length >= 2 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: pts }, properties: {} }] : []
  };
}

function glUserGeoJSON() {
  return {
    type: 'FeatureCollection',
    features: glUserPos ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [glUserPos.lon, glUserPos.lat] }, properties: {} }] : []
  };
}

function glEnsureLayers() {
  if (!glMap || !glStyleReady) return false;
  const tr = trip();
  if (!tr) return false;
  try {
    if (!glMap.getSource('trip-route')) {
      glMap.addSource('trip-route', { type: 'geojson', data: glRouteGeoJSON(tr) });
    }
    if (!glMap.getLayer('trip-route-line')) {
      glMap.addLayer({
        id: 'trip-route-line', type: 'line', source: 'trip-route',
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#0a7a5c', 'line-width': 3.5, 'line-dasharray': [2, 1.5], 'line-opacity': 0.9 }
      });
    }
    if (!glMap.getSource('trip-user')) {
      glMap.addSource('trip-user', { type: 'geojson', data: glUserGeoJSON() });
    }
    if (!glMap.getLayer('trip-user-halo')) {
      glMap.addLayer({
        id: 'trip-user-halo', type: 'circle', source: 'trip-user',
        paint: { 'circle-radius': 15, 'circle-color': '#2563eb', 'circle-opacity': 0.2 }
      });
    }
    if (!glMap.getLayer('trip-user-dot')) {
      glMap.addLayer({
        id: 'trip-user-dot', type: 'circle', source: 'trip-user',
        paint: { 'circle-radius': 6, 'circle-color': '#2563eb', 'circle-stroke-width': 2.5, 'circle-stroke-color': '#ffffff' }
      });
    }
    if (!glMap.getSource('trip-spots')) {
      glMap.addSource('trip-spots', { type: 'geojson', data: glSpotsGeoJSON(tr) });
    }
    if (!glMap.getLayer('trip-spots-icons')) {
      glMap.addLayer({
        id: 'trip-spots-icons', type: 'symbol', source: 'trip-spots',
        layout: {
          'icon-image': ['get', 'icon'],
          'icon-allow-overlap': true,
          'icon-ignore-placement': true,
          'symbol-sort-key': ['get', 'sortKey']
        }
      });
    }
    glReady = true;
    return true;
  } catch {
    return false;
  }
}

function glSyncSources(fit = false) {
  const tr = trip();
  if (!glMap || !tr) return;
  if (!glStyleReady) {
    glPendingFit = glPendingFit || fit;
    return;
  }
  if (!glEnsureLayers()) return;
  const data = glSpotsGeoJSON(tr);
  glMap.getSource('trip-spots')?.setData(data);
  glMap.getSource('trip-route')?.setData(glRouteGeoJSON(tr));
  glMap.getSource('trip-user')?.setData(glUserGeoJSON());
  if (fit && data.features.length) {
    if (data.features.length === 1) {
      glMap.easeTo({ center: data.features[0].geometry.coordinates, zoom: 14.5, duration: 200 });
    } else {
      const b = new maplibregl.LngLatBounds();
      data.features.forEach(f => b.extend(f.geometry.coordinates));
      glMap.fitBounds(b, { padding: 44, maxZoom: 15, duration: 200 });
    }
  }
}

/* One-handed double-tap + hold + drag zoom directly on MapLibre GPU canvas. */
function attachGLDoubleTapZoom(map) {
  const canvas = map.getCanvas();
  if (!canvas || canvas.dataset.glDtWired) return;
  canvas.dataset.glDtWired = '1';
  map.doubleClickZoom.disable();

  let firstTapStart = 0, firstTapEnd = 0, firstTapX = 0, firstTapY = 0, firstTapMoved = false;
  let holdZoom = false, holdDragged = false, holdStartY = 0, holdStartZoom = 0, holdAnchor = null;
  let pendingZoom = null, rafId = 0, twoFingerStart = 0, twoFingerMoved = false;

  const applyFrame = () => {
    rafId = 0;
    if (!holdZoom || pendingZoom === null || !holdAnchor) return;
    map.jumpTo({ zoom: pendingZoom, around: holdAnchor });
  };

  const onHoldMove = e => {
    if (!holdZoom || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - holdStartY;
    if (Math.abs(dy) > 8) {
      holdDragged = true;
      e.preventDefault();
      pendingZoom = Math.max(2, Math.min(19, holdStartZoom + dy / 80));
      if (!rafId) rafId = requestAnimationFrame(applyFrame);
    }
  };

  const endHold = doQuick => {
    if (!holdZoom) return;
    canvas.removeEventListener('touchmove', onHoldMove);
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    const anchor = holdAnchor, dragged = holdDragged;
    holdZoom = false; holdDragged = false; pendingZoom = null; holdAnchor = null;
    map.dragPan.enable();
    if (doQuick && !dragged && anchor) {
      map.zoomTo(Math.min(19, map.getZoom() + 1), { around: anchor, duration: 180 });
    }
  };

  canvas.addEventListener('touchstart', e => {
    const now = Date.now();
    if (e.touches.length === 2) {
      if (holdZoom) endHold(false);
      twoFingerStart = now; twoFingerMoved = false; firstTapEnd = 0;
      return;
    }
    if (e.touches.length !== 1) return;
    twoFingerStart = 0;
    const t = e.touches[0], dt = now - firstTapEnd;
    const dist = Math.hypot(t.clientX - firstTapX, t.clientY - firstTapY);
    if (firstTapEnd && dt > 20 && dt < 340 && dist < 44) {
      firstTapEnd = 0; holdZoom = true; holdDragged = false;
      holdStartY = t.clientY; holdStartZoom = map.getZoom();
      const rect = canvas.getBoundingClientRect();
      holdAnchor = map.unproject([t.clientX - rect.left, t.clientY - rect.top]);
      map.dragPan.disable();
      canvas.addEventListener('touchmove', onHoldMove, { passive: false });
    } else {
      firstTapStart = now; firstTapX = t.clientX; firstTapY = t.clientY; firstTapMoved = false;
    }
  }, { passive: true });

  canvas.addEventListener('touchmove', e => {
    if (e.touches.length >= 2) { twoFingerMoved = true; return; }
    if (!holdZoom && e.touches.length === 1 && firstTapStart) {
      const t = e.touches[0];
      if (Math.hypot(t.clientX - firstTapX, t.clientY - firstTapY) > 14) firstTapMoved = true;
    }
  }, { passive: true });

  canvas.addEventListener('touchend', e => {
    const now = Date.now();
    if (holdZoom && e.touches.length === 0) { endHold(true); return; }
    if (twoFingerStart && !twoFingerMoved && e.touches.length === 0 && (now - twoFingerStart) < 300) {
      twoFingerStart = 0;
      map.zoomTo(Math.max(2, map.getZoom() - 1), { duration: 180 });
      return;
    }
    if (e.changedTouches.length === 1 && e.touches.length === 0 && firstTapStart) {
      if (!firstTapMoved && (now - firstTapStart) < 280) firstTapEnd = now;
      else firstTapEnd = 0;
      firstTapStart = 0;
    }
  }, { passive: true });

  canvas.addEventListener('touchcancel', () => {
    endHold(false); firstTapStart = 0; firstTapEnd = 0; twoFingerStart = 0;
  }, { passive: true });
}

function glShowSpotCard(id) {
  const tr = trip(), s = tr?.spots.find(x => x.id === id), card = $('#spot-card');
  if (!s || !card || !hasCoords(s)) return;
  activeSpotId = id;
  glSyncSources(false);
  const zh = typeof language !== 'undefined' && language === 'zh';
  const tags = (s.days || []).map(did => {
    const i = tr.days.findIndex(d => d.id === did);
    return i < 0 ? '' : `<span class="tag" style="--c:${dayColor(tr, did)}">${zh ? `第 ${i + 1} 天` : `Day ${i + 1}`}</span>`;
  }).join('');
  card.className = 'spot-card gl-sheet-card';
  card.style.transform = '';
  card.innerHTML = `
    <button type="button" class="spot-x" aria-label="${t('Close place')}">✕</button>
    <div class="spot-head"><span class="cat-badge" style="--c:${spotColor(tr, s, overviewGroupBy === 'day' ? 'day' : 'category')}">${catIcon(s.cat, 18)}</span>
      <div><strong class="user-text">${esc(L(s, 'name'))}</strong></div></div>
    ${s.note ? `<p class="spot-note user-text">${esc(L(s, 'note'))}</p>` : ''}
    ${tags ? `<div class="tags">${tags}</div>` : ''}
    <div class="spot-actions"><a class="btn" target="_blank" rel="noopener" href="${esc(gmapsDirectionsUrl(s))}">${t('Directions')}</a><button type="button" data-spot-more>${t('Details')}</button></div>`;
  card.hidden = false;
}

function glHideSpotCard() {
  activeSpotId = null;
  const card = $('#spot-card');
  if (card) card.hidden = true;
  if (glMap && glReady) glSyncSources(false);
}

window.showSpotCard = function(id) {
  if (glMap) return glShowSpotCard(id);
  if (origShowSpotCard) origShowSpotCard(id);
};

window.hideSpotCard = function() {
  if (glMap) return glHideSpotCard();
  if (origHideSpotCard) origHideSpotCard();
};

window.focusSpot = function(id, move = true) {
  if (glMap) {
    const s = trip()?.spots.find(x => x.id === id);
    if (!s || !hasCoords(s)) return;
    if (move) {
      const shell = $('.map-shell');
      if (shell) {
        const rect = shell.getBoundingClientRect();
        if (rect.top < 0 || rect.bottom < 120) {
          shell.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
      const z = glMap.getZoom();
      glMap.easeTo({ center: [s.lon, s.lat], zoom: z < 13.5 ? 14.5 : z, duration: 220 });
    }
    glShowSpotCard(id);
    return;
  }
  if (origFocusSpot) origFocusSpot(id, move);
};

window.openSpot = function(id) {
  if (glMap) {
    const s = trip()?.spots.find(x => x.id === id);
    if (s && hasCoords(s)) window.focusSpot(id, true);
    else placeSheet(id);
    return;
  }
  if (origOpenSpot) origOpenSpot(id);
};

window.fitMap = function() {
  if (glMap) return glSyncSources(true);
  if (origFitMap) origFitMap();
};

window.updatePins = function() {
  if (glMap) return glSyncSources(false);
  if (origUpdatePins) origUpdatePins();
};

window.refreshPlaces = function(refit = false) {
  if (!glMap) { if (origRefreshPlaces) origRefreshPlaces(refit); return; }
  const tr = trip(), spots = filteredSpots(tr), zh = typeof language !== 'undefined' && language === 'zh';
  renderLegend();
  renderOverviewGroupByBar();
  const listEl = $('#place-list');
  if (listEl) {
    let groups = [];
    if (overviewGroupBy === 'day') {
      (tr?.days || []).forEach((d, idx) => {
        const arr = spots.filter(s => (s.days || []).includes(d.id));
        if (!arr.length) return;
        const title = (typeof L === 'function' && (L(d, 'place') || L(d, 'title'))) || '';
        const head = (zh ? `第 ${idx + 1} 天` : `Day ${idx + 1}`) + (title ? ` · ${title}` : '');
        groups.push({ head, color: DAY_COLORS[idx % DAY_COLORS.length], iconHtml: `<b class="gb-dot" style="background:${DAY_COLORS[idx % DAY_COLORS.length]}"></b>`, arr });
      });
    } else if (overviewGroupBy === 'loc') {
      const byCity = new Map();
      spots.forEach(s => {
        const cityVal = (typeof L === 'function' ? L(s, 'city') : s.city) || '';
        const key = cityVal.trim() || (zh ? '其他地區' : 'Other location');
        if (!byCity.has(key)) byCity.set(key, []);
        byCity.get(key).push(s);
      });
      [...byCity.entries()].sort((a, b) => b[1].length - a[1].length).forEach(([head, arr]) => {
        groups.push({ head, color: '#475569', iconHtml: '<b class="gb-dot" style="background:#475569"></b>', arr });
      });
    } else {
      groups = OVERVIEW_BUCKETS.map(b => {
        const arr = spots.filter(s => catBucketOf(s.cat) === b.id);
        return arr.length ? { head: zh ? b.zh : b.label, color: b.color, iconHtml: `<b class="cat-badge">${catIcon(b.iconCat, 18)}</b>`, arr } : null;
      }).filter(Boolean);
    }
    const colorMode = overviewGroupBy === 'day' ? 'day' : 'category';
    const hasAnySpots = (tr?.spots || []).length > 0;
    const emptyHtml = hasAnySpots
      ? `<p class="empty">${t('No places match. Clear search or filters.')}</p>`
      : `<div class="tp-empty-card"><p>${zh ? '旅程暫未有地點，加入第一個行程點即可在地圖顯示。' : 'No stops pinned yet. Add your first stop to see it on the map.'}</p><button type="button" class="primary" data-empty-add-stop="1">${zh ? '+ 新增第一個行程點' : '+ Add first stop'}</button></div>`;
    listEl.innerHTML = groups.length ? groups.map(g => `
      <section class="cat-group" style="--c:${g.color}">
        <h3 class="cat-group-head">${g.iconHtml}<span class="user-text">${esc(g.head)}</span><small>${g.arr.length}</small></h3>
        <ul>${g.arr.map(s => placeRow(tr, s, colorMode)).join('')}</ul></section>`).join('')
      : emptyHtml;
  }
  glSyncSources(refit);
  renderRoutePanel();
  const ids = new Set(spots.map(s => s.id));
  if (activeSpotId && !ids.has(activeSpotId)) glHideSpotCard();
  else if (activeSpotId) glShowSpotCard(activeSpotId);
  tabDirty.map = false;
  if (typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('tp:places-rendered'));
  }
};

window.renderMapTab = function() {
  const tr = trip();
  if (!tr || typeof maplibregl === 'undefined') {
    if (origRenderMapTab) origRenderMapTab();
    return;
  }
  if (mapDay !== 'all' && mapDay !== 'none' && !tr.days.some(d => d.id === mapDay) && !(/^w\d+$/.test(mapDay) && +mapDay.slice(1) < weekCount(tr))) mapDay = 'all';
  glClearStyleWatchdog();
  if (glResizeObserver) { try { glResizeObserver.disconnect(); } catch {} glResizeObserver = null; }
  if (glMap) { try { glMap.remove(); } catch {} glMap = null; window.glMap = null; glReady = false; glStyleReady = false; }
  glUsingRasterFallback = false;
  glPendingFit = true;

  const locIco = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>';
  $('#view').innerHTML = `
    <div class="map-shell is-loading">
      <div id="map" aria-label="${t('Interactive trip map')}"></div>
      <div class="map-ctrls" id="map-ctrls">
        <button id="fit-map" class="map-btn">${t('Fit all')}</button>
        <button id="route-toggle" class="map-btn route-toggle" type="button" role="switch" aria-checked="false" aria-pressed="false" aria-label="${t('Numbered route')}"><span class="rt-ico" aria-hidden="true">1·2·3</span></button>
        <button id="locate" class="map-btn" aria-label="${t('Show my location')}">${locIco}</button>
      </div>
      <div id="route-panel" class="route-panel" hidden></div>
      <p id="map-status" class="map-status" role="status">${t('Map tiles loading…')}</p>
    </div>
    <div class="overview-sheet">
      <span class="overview-grab" aria-hidden="true"></span>
      <div id="spot-card" class="spot-card gl-sheet-card" role="region" aria-label="${t('Place description')}" hidden></div>
      <div class="week-bar" id="week-bar" role="group" aria-label="${t('Filter by day')}"></div>
      <div class="cat-toggle" id="cat-legend" role="group" aria-label="${t('Categories')}"></div>
      <label class="search"><span class="sr-only">${t('Search')}</span><input id="place-search" type="search" placeholder="${t('Search')}" value="${esc(placeQuery)}" aria-label="${t('Search spots')}"></label>
      <div id="overview-groupby" class="groupby-bar" role="group"></div>
      <div id="place-list" class="place-list"></div>
    </div>`;

  let sTimer = 0;
  $('#place-search').oninput = e => {
    placeQuery = e.target.value;
    clearTimeout(sTimer);
    sTimer = setTimeout(() => refreshPlaces(false), 120);
  };
  $('#overview-groupby').onclick = e => {
    const b = e.target.closest('[data-groupby]'); if (!b) return;
    overviewGroupBy = b.dataset.groupby;
    try { localStorage.setItem('trips.groupby', overviewGroupBy); } catch {}
    refreshPlaces(false);
  };
  renderWeekBar();
  $('#week-bar').onclick = e => {
    const b = e.target.closest('[data-week],[data-pos]'); if (!b) return;
    if (b.dataset.week) { if (mapDay === b.dataset.week) return; mapDay = b.dataset.week; renderWeekBar(); refreshPlaces(true); return; }
    mapDay = sliderDayAt(tr, +b.dataset.pos); updateSliderMarks(); refreshPlaces(true);
  };
  $('#week-bar').oninput = e => {
    if (e.target.id !== 'day-range') return;
    const pos = snapPos(tr, +e.target.value); mapDay = sliderDayAt(tr, pos);
    updateSliderMarks();
    glSyncSources(false);
  };
  $('#week-bar').onchange = e => {
    if (e.target.id === 'day-range') refreshPlaces(true);
  };
  $('#cat-legend').onclick = e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.cat) { activeCats.has(b.dataset.cat) ? activeCats.delete(b.dataset.cat) : activeCats.add(b.dataset.cat); }
    else if (b.dataset.find) { const d = overviewDay(tr); if (!d) { toast(t('Add a day first')); return; } window.discover?.(tr, d.id, b.dataset.find); return; }
    else if (b.hasAttribute('data-add-place')) { if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return; simpleAdd(); return; }
    else if (b.hasAttribute('data-clean-unused')) { cleanUnusedSheet(); return; }
    else if (b.hasAttribute('data-cat-none')) { activeCats.clear(); }
    else return;
    refreshPlaces(true);
  };
  $('#place-list').onclick = e => {
    if (e.target.closest('[data-empty-add-stop]')) {
      if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
      if (typeof itemForm === 'function' && tr.days?.[0]) itemForm(tr.days[0].id);
      return;
    }
    const more = e.target.closest('[data-place-more]'); if (more) return placeSheet(more.dataset.placeMore);
    const b = e.target.closest('[data-open-place]');
    if (b) {
      if (routeMode) return routeTap(b.dataset.openPlace);
      openSpot(b.dataset.openPlace);
    }
  };
  $('#fit-map').onclick = () => fitMap();
  window.__tpSetMapUserPos = (pos) => {
    if (!pos || !Number.isFinite(pos.lat) || !Number.isFinite(pos.lon)) return;
    glUserPos = { lat: pos.lat, lon: pos.lon };
    glSyncSources(false);
    glMap?.easeTo({ center: [glUserPos.lon, glUserPos.lat], zoom: Math.max(glMap.getZoom(), 14.5), duration: 280 });
  };
  $('#locate').onclick = () => {
    if (window.__tpGeoEngine?.requestUserLocation) {
      window.__tpGeoEngine.requestUserLocation()
        .then(pos => window.__tpSetMapUserPos(pos))
        .catch(() => toast(t('Location permission denied')));
      return;
    }
    if (!navigator.geolocation) { toast(t('Location unavailable')); return; }
    navigator.geolocation.getCurrentPosition(pos => {
      window.__tpSetMapUserPos({ lat: pos.coords.latitude, lon: pos.coords.longitude });
    }, () => toast(t('Location permission denied')), { enableHighAccuracy: true, timeout: 10000 });
  };
  $('#route-toggle').onclick = () => { routeMode = !routeMode; if (routeMode) glHideSpotCard(); else routeSeq = []; updatePins(); renderRoutePanel(); };
  $('#route-panel').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-rp-clear')) routeSeq = [];
    else if (b.dataset.rpRm) routeSeq = routeSeq.filter(id => id !== b.dataset.rpRm);
    else if (b.dataset.rpMode) routeTravel = b.dataset.rpMode;
    else return;
    updatePins(); renderRoutePanel();
  };
  $('#spot-card').onclick = e => {
    if (e.target.closest('.spot-x')) glHideSpotCard();
    else if (e.target.closest('[data-spot-more]')) placeSheet(activeSpotId);
  };

  glStyleKey = glGetStyleKey();
  glStyleEpoch++;
  glStyleHandledEpoch = -1;

  const initSpots = filteredSpots(tr).filter(hasCoords);
  const trCenter = Array.isArray(tr.center) && tr.center.length === 2 && Number.isFinite(tr.center[0]) && Number.isFinite(tr.center[1])
    ? [tr.center[1], tr.center[0]]
    : null;
  const initCenter = initSpots.length ? [initSpots[0].lon, initSpots[0].lat] : (trCenter || [139.7022, 35.6584]);

  glMap = new maplibregl.Map({
    container: 'map',
    style: GL_STYLES[glStyleKey],
    center: initCenter,
    zoom: 11,
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
    antialias: false,
    fadeDuration: 0,
    maxTileCacheSize: 40,
    dragRotate: false,
    touchPitch: false,
    pitchWithRotate: false,
    attributionControl: { compact: true }
  });
  window.glMap = glMap;
  glMap.touchZoomRotate.disableRotation();
  glMap.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  glCollapseAttrib();

  const glOnStyleReady = (fromIdleOrData = false) => {
    if (!glMap) return;
    if (fromIdleOrData && glStyleHandledEpoch === glStyleEpoch) return;
    glClearStyleWatchdog();
    glStyleHandledEpoch = glStyleEpoch;
    glStyleReady = true;
    const fitNow = glPendingFit;
    glPendingFit = false;
    glEnsureLayers();
    glSyncSources(fitNow);
    requestAnimationFrame(() => glMap?.resize());
    glMarkMapLoaded();
    setTimeout(() => { if (glStyleReady) glMarkMapLoaded(); }, 250);
  };

  glArmStyleWatchdog(6500);

  glMap.on('style.load', () => glOnStyleReady(false));
  glMap.on('styledata', () => {
    if (!glStyleReady && glMap?.isStyleLoaded?.()) glOnStyleReady(true);
  });
  glMap.on('load', () => {
    glOnStyleReady(true);
    glEnsureLayers();
    glMarkMapLoaded();
  });

  glMap.on('idle', () => {
    if (!glStyleReady && glMap?.isStyleLoaded?.()) {
      glOnStyleReady(true);
    } else if (glStyleReady) {
      glEnsureLayers();
      glMarkMapLoaded();
    }
  });

  glMap.on('styleimagemissing', (ev) => {
    const id = ev?.id;
    if (!id || !glMap) return;
    if (id.startsWith('rt-')) {
      const num = parseInt(id.slice(3), 10);
      if (Number.isFinite(num)) glEnsureRouteSprite(num);
      return;
    }
    const m = /^pin-([a-z0-9_]+)-(.+)-([01])$/.exec(id);
    if (m) glEnsurePinSprite(m[1], m[2], m[3] === '1');
  });

  glMap.on('error', (ev) => {
    const status = ev?.error?.status;
    const msg = String(ev?.error?.message || '');
    if (ev?.error?.name === 'AbortError' || /\babort/i.test(msg)) return;
    const isStyleOrTileFailure = !glStyleReady || status === 0 || status >= 400 || /style|tile|fetch|network|pbf|sprite/i.test(msg);
    if (isStyleOrTileFailure && !glUsingRasterFallback && !glStyleReady) {
      glActivateRasterFallback();
    }
  });

  const shellEl = $('.map-shell');
  if (shellEl && typeof ResizeObserver === 'function') {
    glResizeObserver = new ResizeObserver(() => {
      if (glMap && shellEl.offsetWidth > 0 && shellEl.offsetHeight > 0) {
        try { glMap.resize(); } catch {}
      }
    });
    glResizeObserver.observe(shellEl);
  }

  attachGLDoubleTapZoom(glMap);

  glMap.on('click', e => {
    if (pickCallback) {
      const cb = pickCallback; pickCallback = null;
      $('#map-status').textContent = '';
      cb({ lat: e.lngLat.lat, lng: e.lngLat.lng });
      return;
    }
    if (!glReady || !glMap.getLayer('trip-spots-icons')) return;
    const pad = 22;
    const hits = glMap.queryRenderedFeatures([[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]], { layers: ['trip-spots-icons'] });
    if (!hits.length) { glHideSpotCard(); return; }
    let best = hits[0], bestD = Infinity;
    for (const h of hits) {
      const p = glMap.project(h.geometry.coordinates);
      const d = Math.hypot(p.x - e.point.x, p.y - e.point.y);
      if (d < bestD) { bestD = d; best = h; }
    }
    const id = best.properties?.id;
    if (!id) return;
    if (routeMode) routeTap(id);
    else window.focusSpot(id, true);
  });

  refreshPlaces(false);
  if (pendingFocus) {
    const id = pendingFocus;
    pendingFocus = null;
    setTimeout(() => {
      const curTr = trip();
      if (curTr && !filteredSpots(curTr).some(s => s.id === id)) {
        mapDay = 'all'; placeQuery = ''; activeCats.clear(); activeSubs.clear();
        renderWeekBar(); refreshPlaces(false);
      }
      openSpot(id);
    }, 220);
  }
};

/* 8. Split Stop Row Days Tab: [Fixed Time Slot] | [Hold-to-Drag & Tap-to-Expand Event Card] */
function compactDayCard(tr, d, i, isOpen) {
  const color = DAY_COLORS[i % DAY_COLORS.length], spots = daySpots(tr, d), route = gmapsRouteUrl(spots);
  const isToday = d.date === todayIso(), zh = typeof language !== 'undefined' && language === 'zh';
  const dayShop = (tr.shopping || []).filter(x => x.dayId === d.id);
  const leftShop = dayShop.filter(x => !x.bought);
  const stopItems = d.items.length ? `<ol class="stops compact-stops">${d.items.map((it, ix) => {
    const s = it.spotId && tr.spots.find(x => x.id === it.spotId), k = stopCat(tr, it);
    const key = `${d.id}|${it.id}`;
    const expanded = openStops.has(key);
    const prevSpot = ix ? itemSpot(tr, d.items[ix - 1]) : null;
    const curSpot = itemSpot(tr, it);
    const legDist = prevSpot && curSpot ? `↓ ${fmtKm(kmBetween(prevSpot, curSpot))}` : '';
    const hasDetails = !!(it.note || s);
    return `<li class="stop compact-stop" data-day-id="${esc(d.id)}" data-stop-li="${esc(key)}">
      <span class="stop-del" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>${t('Remove')}</span>
      <div class="stop-in split-stop" data-stop="${esc(key)}">
        <div class="stop-time-box user-text">${esc(it.time || '—')}</div>
        <div class="stop-event-card ${expanded ? 'stop-open' : ''}" data-item-id="${esc(it.id)}">
          <button type="button" class="stop-row-btn" data-toggle-stop="${esc(key)}" aria-expanded="${expanded}">
            <span class="stop-title-col">
              <span class="stop-name user-text">${esc(L(it, 'title') || '—')}</span>
              <span class="stop-sub-meta">
                <span class="cat-badge sm" style="--c:${CATS[k].color}" title="${esc(t(CATS[k].label))}">${catIcon(k, 12)}</span>
                ${legDist ? `<span class="leg-pill" aria-hidden="true">${esc(legDist)}</span>` : ''}
              </span>
            </span>
            <span class="stop-chev ${hasDetails ? '' : 'subtle'}" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg></span>
          </button>
          <div class="stop-details" id="sd-${esc(it.id)}" ${expanded ? '' : 'hidden'}>
            ${it.note ? `<p class="stop-note-txt user-text">${esc(L(it, 'note')).replace(/\n/g, '<br>')}</p>` : ''}
            <div class="chips-row stop-detail-acts">
              ${s ? `<a class="chip" href="#/trip/${esc(tr.id)}/map" data-focus-spot="${esc(s.id)}"><em class="cat-mini" style="--c:${CATS[s.cat]?.color || color}">${catIcon(s.cat, 14)}</em><span class="user-text">${esc(L(s, 'name'))}</span></a>
                <a class="chip chip-dir" target="_blank" rel="noopener" href="${esc(gmapsDirectionsUrl(s))}">${t('Directions')}</a>` : ''}
              <button type="button" class="chip chip-act" data-edit-item="${esc(key)}">${PEN}<span>${t('Edit')}</span></button>
              <button type="button" class="chip chip-act danger" data-del-item="${esc(key)}">${TRASH}<span>${t('Remove')}</span></button>
            </div>
          </div>
        </div>
      </div>
    </li>`;
  }).join('')}</ol>` : `<p class="muted">${t('No stops yet')}</p>`;

  const shopBadge = dayShop.length
    ? ` <span class="day-shop-pill ${leftShop.length ? '' : 'is-done'}">🛍️ ${leftShop.length ? (zh ? `${leftShop.length} 必買` : `${leftShop.length} to buy`) : (zh ? '已買齊 ✓' : 'Bought ✓')}</span>`
    : '';

  return `<section class="day compact-day ${isOpen ? 'open' : ''}" id="day-${esc(d.id)}" style="--c:${color}">
    <div class="day-bar"><button class="day-head" data-toggle-day="${esc(d.id)}" aria-expanded="${isOpen}" aria-controls="body-${esc(d.id)}">
      <span class="day-num"><span>${zh ? `第 ${i + 1} 天` : `Day ${i + 1}`}</span><small>${esc(fmtDate(d.date))}</small></span>
      <span class="day-sum"><strong class="user-text">${esc(L(d, 'title') || L(d, 'place') || '—')}</strong>
        <small>${d.place && d.title ? `<span class="user-text">${esc(L(d, 'place'))}</span> · ` : ''}${d.items.length}\u00A0<span>${t('stops')}</span>${dayStats(tr, d)}${shopBadge}${isToday ? ' · <b class="today">●</b>' : ''}</small></span>
      <span class="chev" aria-hidden="true"></span>
    </button>
    <span class="day-icons"><button type="button" class="icon-btn" data-edit-day="${esc(d.id)}" aria-label="${t('Edit day')}" title="${t('Edit day')}">${PEN}</button></span></div>
    <div class="day-body" id="body-${esc(d.id)}" ${isOpen ? '' : 'hidden'}>
      ${stopItems}
      <form class="day-quick-add" data-quick-add-day="${esc(d.id)}" autocomplete="off">
        <input type="text" name="q" maxlength="260" enterkeyhint="done" placeholder="${esc(zh ? '快速新增：「09:30 拉麵」或貼上地圖連結…' : 'Quick add: “09:30 Ramen” or paste Maps link…')}" aria-label="${esc(zh ? '快速新增行程點' : 'Quick add stop')}">
        <button type="submit" aria-label="${esc(t('Add stop'))}">+</button>
      </form>
      <div class="day-actions compact-day-actions">
        <button data-add-item="${esc(d.id)}" class="primary">+ ${t('Stop')}</button>
        <button type="button" data-add-day-shop="${esc(d.id)}">+ 🛍️ ${zh ? '必買' : 'Buy'}</button>
        ${route ? `<a class="btn" target="_blank" rel="noopener" href="${esc(route)}">${t('Route')}</a>` : ''}
        ${d.items.length > 1 ? `<button data-sort="${esc(d.id)}">${t('Sort')}</button>` : ''}
      </div>
    </div></section>`;
}

/* 9. Dirty-flagged persistent tab panels + bottom-edge header pull-tab + compact Days tab wiring. */
let mountedTripId = null, mountedTabs = { map: false, days: false, expenses: false };
window.__tpFocusDay = (trId, dayId) => {
  if (!dayId) return;
  daysFilter = dayId;
  if (typeof openSet === 'function') openSet().add(dayId);
  if (typeof go === 'function') go(`#/trip/${trId}/days`);
  else if (typeof renderDaysTab === 'function') renderDaysTab();
};
window.destroyMap = function(force = false) {
  if (!force && mountedTripId && $('#trip-panels')) {
    const [, view, id] = location.hash.split('/');
    if (view === 'trip' && id === mountedTripId) return;
  }
  setHeaderCollapsed(false);
  glClearStyleWatchdog();
  if (glResizeObserver) { try { glResizeObserver.disconnect(); } catch {} glResizeObserver = null; }
  mountedTripId = null;
  mountedTabs = { map: false, days: false, expenses: false };
  tabDirty.map = tabDirty.days = tabDirty.expenses = true;
  if (glMap) { try { glMap.remove(); } catch {} glMap = null; window.glMap = null; }
  glReady = false;
  glStyleReady = false;
  glUsingRasterFallback = false;
  if (origDestroyMap) origDestroyMap();
};

window.addEventListener('resize', () => { if (!headerCollapsed) syncHeaderPullTab(); }, { passive: true });

(function installTripPanelsAndCompactDays() {
  /* Direct DOM stop expand/collapse + Day Shopping quick-add action */
  document.addEventListener('click', e => {
    const addShopBtn = e.target.closest?.('[data-add-day-shop]');
    if (addShopBtn) {
      e.stopImmediatePropagation();
      const tr = trip();
      if (tr && typeof window.__tpOpenShopFormForDay === 'function') {
        window.__tpOpenShopFormForDay(tr, addShopBtn.dataset.addDayShop);
      }
      return;
    }

    const btn = e.target.closest?.('[data-toggle-stop]');
    if (!btn) return;
    e.stopImmediatePropagation();
    if (Date.now() < suppressStopClickUntil) return;
    const key = btn.dataset.toggleStop;
    const card = btn.closest('.stop-event-card');
    const det = card?.querySelector('.stop-details');
    if (!card || !det) return;
    const willOpen = det.hidden;
    det.hidden = !willOpen;
    card.classList.toggle('stop-open', willOpen);
    btn.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) openStops.add(key); else openStops.delete(key);
  }, true);

  /* Inline Quick-Add stop submission inside any open Day card */
  document.addEventListener('submit', async e => {
    const form = e.target.closest?.('[data-quick-add-day]');
    if (!form) return;
    e.preventDefault();
    const tr = trip();
    if (!tr || (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr))) return;
    const dayId = form.dataset.quickAddDay;
    const d = tr.days.find(x => x.id === dayId);
    const input = form.querySelector('input[name="q"]');
    const raw = String(input?.value || '').trim();
    if (!d || !raw) return;

    const zh = typeof language !== 'undefined' && language === 'zh';
    let time = '';
    let title = raw;
    let spotId = '';

    const isMapLike = /^https?:\/\/|^\s*-?\d{1,2}\.\d{3,}\s*,\s*-?\d{1,3}\.\d{3,}\s*$/i.test(raw);
    if (isMapLike && typeof parseGmapsLink === 'function') {
      if (input) input.disabled = true;
      let parsed = parseGmapsLink(raw);
      if (!Number.isFinite(parsed.lat) && (parsed.isShort || parsed.provider === 'apple') && window.__tpGeoEngine?.resolveMapLink) {
        try {
          const res = await window.__tpGeoEngine.resolveMapLink(raw);
          if (res && Number.isFinite(res.lat) && Number.isFinite(res.lon)) parsed = { ...parsed, ...res, url: res.url || raw };
        } catch {}
      }
      if (input) input.disabled = false;
      title = (parsed.name || (zh ? '地圖地點' : 'Pinned place')).slice(0, 160);
      if (Number.isFinite(parsed.lat) && Number.isFinite(parsed.lon)) {
        const sp = {
          id: uid('p'), name: title, jp: '', city: tr.destination || '',
          cat: typeof guessStopCat === 'function' ? guessStopCat(title, null, '') : 'sights',
          lat: parsed.lat, lon: parsed.lon, note: '', hours: '', link: '',
          gmaps: safeUrl(parsed.url || raw), days: [d.id], updatedAt: Date.now()
        };
        tr.spots.push(sp);
        spotId = sp.id;
      }
    } else {
      const m = raw.match(/^(\d{1,2}:\d{2})\s+(.+)$/);
      if (m) {
        time = m[1].padStart(5, '0');
        title = m[2].trim();
      }
    }

    const it = {
      id: uid('i'),
      time,
      title: title.slice(0, 160),
      note: '',
      spotId,
      updatedAt: Date.now()
    };
    d.items.push(it);
    d.updatedAt = Date.now();
    if (window.__tpPinSync?.reconcileTripPins) window.__tpPinSync.reconcileTripPins(tr);
    openSet().add(d.id);
    if (window.tabDirty) window.tabDirty.map = true;
    saveDb();
    renderDaysTab();
    toast(zh ? `已新增「${title}」` : `Added “${title}”`);
    setTimeout(() => {
      document.querySelector(`[data-quick-add-day="${CSS.escape(d.id)}"] input[name="q"]`)?.focus();
    }, 30);
  }, true);

  if (typeof renderDaysTab === 'function') {
    window.renderDaysTab = function() {
      const tr = trip(), open = openSet(), zh = typeof language !== 'undefined' && language === 'zh';
      if (daysFilter !== 'all' && !tr.days.some(d => d.id === daysFilter)) daysFilter = 'all';
      const selIdx = daysFilter === 'all' ? 0 : (tr.days.findIndex(d => d.id === daysFilter) + 1);
      const selDay = selIdx > 0 ? tr.days[selIdx - 1] : null;
      const selColor = selIdx > 0 ? DAY_COLORS[(selIdx - 1) % DAY_COLORS.length] : 'var(--accent)';
      const sliderTitle = selDay
        ? `${zh ? `第 ${selIdx} 天` : `Day ${selIdx}`} · ${fmtDate(selDay.date)}`
        : `${t('All')} (${tr.days.length} ${zh ? '天' : 'days'})`;
      const sliderSub = selDay ? (L(selDay, 'title') || L(selDay, 'place') || '') : '';
      const essCount = Array.isArray(tr.essentials) ? tr.essentials.length : 0;
      const totalStops = (tr.days || []).reduce((sum, d) => sum + (d.items?.length || 0), 0);
      if (totalStops === 0 && tr.days.length && open.size === 0) {
        open.add(tr.days[0].id);
      }

      const renderDayBodyList = () => {
        const vis = daysFilter === 'all'
          ? tr.days.map((d, i) => [d, i])
          : tr.days.map((d, i) => [d, i]).filter(([d]) => d.id === daysFilter);
        const host = $('#days-list-host');
        if (host) {
          host.innerHTML = vis.length
            ? vis.map(([d, i]) => compactDayCard(tr, d, i, daysFilter !== 'all' || open.has(d.id))).join('')
            : `<p class="empty">${t('No stops yet')}</p>`;
          window.dispatchEvent(new CustomEvent('tp:days-list-rendered'));
        }
      };

      const quickStartHtml = totalStops === 0 ? `
        <section class="days-quickstart" id="days-quickstart">
          <div class="dqs-head">
            <strong>${zh ? '開始規劃你的旅程' : 'Start building your trip'}</strong>
            <small>${tr.destination ? esc(tr.destination) : (zh ? '可手動輸入、貼上 Google 地圖連結，或匯入 Excel' : 'Type a stop, paste a Maps link, or import Excel')}</small>
          </div>
          <div class="dqs-actions">
            <button type="button" class="primary" data-qs-add="1">${zh ? '+ 新增第一個行程點' : '+ Add first stop'}</button>
            <button type="button" data-qs-xlsx="1">📊 ${zh ? '匯入 Excel / 範本' : 'Import Excel'}</button>
            <button type="button" data-qs-ess="1">✈️ ${zh ? '航班 / 酒店' : 'Flight / Hotel'}</button>
          </div>
        </section>` : '';

      $('#view').innerHTML = `
        <div class="days-head-stack">
          ${tr.days.length ? `<div class="days-slider-wrap" style="--c:${selColor}">
            <div class="days-slider-top">
              <div class="days-slider-title-col">
                <span id="days-slider-label">${esc(sliderTitle)}</span>
                <small id="days-slider-sub" class="user-text">${esc(sliderSub)}</small>
              </div>
              <button type="button" id="days-essentials-btn" class="ess-pill-btn">✈️ ${zh ? '航班・酒店' : 'Essentials'}${essCount ? ` (${essCount})` : ''}</button>
            </div>
            <input id="days-range" class="days-range sr-only" type="range" min="0" max="${tr.days.length}" step="1" value="${selIdx}" aria-label="${t('Filter by day')}">
            <div class="days-ticks" id="days-ticks">
              <button type="button" class="days-tick ${selIdx === 0 ? 'on' : ''}" data-day-idx="0">${t('All')}</button>
              ${tr.days.map((d, i) => `<button type="button" class="days-tick ${selIdx === i + 1 ? 'on' : ''}" style="--c:${DAY_COLORS[i % DAY_COLORS.length]}" data-day-idx="${i + 1}">${zh ? `第${i + 1}天` : `D${i + 1}`}</button>`).join('')}
            </div>
            <div class="days-inline-actions">
              ${todayDay(tr) ? `<button id="jump-today" class="text-btn">${t('Today')}</button>` : ''}
              <button id="exp-all" class="text-btn">${t('Expand all')}</button>
              <button id="col-all" class="text-btn">${t('Collapse all')}</button>
            </div>
          </div>` : `<div class="days-inline-actions" hidden><button id="exp-all" class="text-btn">${t('Expand all')}</button><button id="col-all" class="text-btn">${t('Collapse all')}</button></div>`}
          ${quickStartHtml}
        </div>
        <div id="days-list-host"></div>
        <div class="add-day-row"><button id="add-day" class="text-btn">+ ${t('Add day')}</button></div>`;

      renderDayBodyList();

      $('#days-essentials-btn')?.addEventListener('click', () => window.openTripEssentialsSheet?.(tr));
      $('#days-quickstart')?.addEventListener('click', ev => {
        if (ev.target.closest('[data-qs-add]')) { if (tr.days[0] && typeof itemForm === 'function') itemForm(tr.days[0].id); }
        else if (ev.target.closest('[data-qs-xlsx]')) { window.tripXlsxImportSheet?.(tr); }
        else if (ev.target.closest('[data-qs-ess]')) { window.openTripEssentialsSheet?.(tr, { openAdd: true, defaultType: 'flight' }); }
      });

      $('#jump-today')?.addEventListener('click', () => {
        const td = todayDay(tr);
        if (!td) return;
        const idx = tr.days.findIndex(x => x.id === td.id);
        if (idx >= 0) applyIdx(idx + 1);
      });
      $('#exp-all').onclick = () => {
        if (daysFilter === 'all') { multiOpenMode = true; tr.days.forEach(d => open.add(d.id)); }
        else { const d = tr.days.find(x => x.id === daysFilter); d?.items.forEach(it => openStops.add(`${d.id}|${it.id}`)); }
        renderDayBodyList();
      };
      $('#col-all').onclick = () => {
        if (daysFilter === 'all') { multiOpenMode = false; open.clear(); }
        else { const d = tr.days.find(x => x.id === daysFilter); d?.items.forEach(it => openStops.delete(`${d.id}|${it.id}`)); }
        renderDayBodyList();
      };

      const applyIdx = idx => {
        const zhNow = typeof language !== 'undefined' && language === 'zh';
        const clamped = Math.max(0, Math.min(tr.days.length, idx));
        daysFilter = clamped === 0 ? 'all' : tr.days[clamped - 1].id;
        if (clamped > 0) open.add(daysFilter);
        const d = clamped > 0 ? tr.days[clamped - 1] : null;
        const c = clamped > 0 ? DAY_COLORS[(clamped - 1) % DAY_COLORS.length] : 'var(--accent)';
        const wrap = $('.days-slider-wrap');
        if (wrap) wrap.style.setProperty('--c', c);
        const lbl = $('#days-slider-label'), sub = $('#days-slider-sub'), rng = $('#days-range');
        if (lbl) lbl.textContent = d ? `${zhNow ? `第 ${clamped} 天` : `Day ${clamped}`} · ${fmtDate(d.date)}` : `${t('All')} (${tr.days.length} ${zhNow ? '天' : 'days'})`;
        if (sub) sub.textContent = d ? (L(d, 'title') || L(d, 'place') || '') : '';
        if (rng && +rng.value !== clamped) rng.value = String(clamped);
        $$('#days-ticks .days-tick').forEach(b => b.classList.toggle('on', +b.dataset.dayIdx === clamped));
        renderDayBodyList();
      };

      $('#days-range')?.addEventListener('input', e => applyIdx(+e.target.value));
      $('#days-ticks')?.addEventListener('click', e => {
        const b = e.target.closest('[data-day-idx]'); if (!b) return;
        applyIdx(+b.dataset.dayIdx);
      });
      $('#add-day').onclick = () => {
        if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
        const last = tr.days[tr.days.length - 1];
        const d = { id: uid('d'), date: last ? addDays(last.date, 1) : todayIso(), title: '', place: '', items: [] };
        tr.days.push(d); open.add(d.id); daysFilter = d.id; saveDb(); renderDaysTab();
      };
    };

    if (!window.__tpEssBadgeWired) {
      window.__tpEssBadgeWired = true;
      window.addEventListener('tp:essentials-updated', (ev) => {
        const btn = document.getElementById('days-essentials-btn');
        if (!btn) return;
        const zhNow = typeof language !== 'undefined' && language === 'zh';
        const c = Number(ev.detail?.count || 0);
        btn.textContent = `✈️ ${zhNow ? '航班・酒店' : 'Essentials'}${c ? ` (${c})` : ''}`;
      });
    }
  }

  if (typeof renderTrip !== 'function') return;

  let activeTabKey = '';
  let tabScrollY = { map: 0, days: 0, shop: 0, expenses: 0 };
  let savePillTimer = 0;

  const updateSavePill = (state) => {
    const pill = document.getElementById('trip-save-pill');
    if (!pill) return;
    const zh = typeof language !== 'undefined' && language === 'zh';
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      pill.textContent = zh ? '離線' : 'Offline';
      pill.dataset.state = 'offline';
      pill.hidden = false;
      clearTimeout(savePillTimer);
      return;
    }
    if (state === 'saving') {
      pill.textContent = zh ? '儲存中…' : 'Saving…';
      pill.dataset.state = 'saving';
      pill.hidden = false;
      clearTimeout(savePillTimer);
    } else if (state === 'saved') {
      pill.textContent = zh ? '已儲存' : 'Saved';
      pill.dataset.state = 'saved';
      pill.hidden = false;
      clearTimeout(savePillTimer);
      savePillTimer = setTimeout(() => {
        if (pill.dataset.state === 'saved') pill.hidden = true;
      }, 1800);
    } else {
      pill.hidden = true;
    }
  };

  if (!window.__tpSavePillWired) {
    window.__tpSavePillWired = true;
    window.addEventListener('tp:save-state', ev => updateSavePill(ev.detail?.state));
    window.addEventListener('offline', () => updateSavePill('offline'));
    window.addEventListener('online', () => updateSavePill('saved'));
  }

  const activatePanel = tab => {
    const wrap = $('#trip-panels');
    if (!wrap) return null;
    if (activeTabKey && activeTabKey !== tab) {
      tabScrollY[activeTabKey] = window.scrollY || 0;
    }
    const prevTab = activeTabKey;
    activeTabKey = tab;
    let active = null;
    wrap.querySelectorAll('[data-panel]').forEach(p => {
      const on = p.dataset.panel === tab;
      p.hidden = !on;
      if (on) { p.id = 'view'; active = p; }
      else if (p.id === 'view') p.removeAttribute('id');
    });
    $$('.tabbar a').forEach(a => {
      const k = a.getAttribute('href')?.split('/').pop();
      a.setAttribute('aria-selected', String(k === tab));
    });
    if (prevTab && prevTab !== tab) {
      const targetY = tabScrollY[tab] || 0;
      requestAnimationFrame(() => window.scrollTo(0, targetY));
    }
    return active;
  };

  window.renderTrip = function() {
    const tr = trip();
    if (!tr) return;
    document.title = L(tr, 'name');
    const canShare = typeof syncEnabled === 'function' && syncEnabled() && !tr._vaultId;
    const needShell = mountedTripId !== tr.id || !$('#trip-panels');
    if (needShell) {
      window.destroyMap(true);
      mountedTripId = tr.id;
      activeTabKey = '';
      tabScrollY = { map: 0, days: 0, shop: 0, expenses: 0 };
      mountedTabs = { map: false, days: false, shop: false, expenses: false };
      tabDirty.map = tabDirty.days = tabDirty.shop = tabDirty.expenses = true;
      daysFilter = 'all';
      const unread = typeof unreadActivityCount === 'function' ? unreadActivityCount(tr) : 0;
      const bellIco = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
      const shopIco = typeof ICO_TAB_SHOP !== 'undefined' ? ICO_TAB_SHOP : '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l-1 12H7L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>';
      const zhTab = typeof language !== 'undefined' && language === 'zh';
      $('#app').innerHTML = `
        <header class="bar trip-bar">
          <a class="icon-btn back" href="#/" aria-label="${t('All trips')}">${ICO_BACK}</a>
          <div class="title-wrap" id="title-wrap"><button class="bar-title trip-title user-text" id="trip-title" aria-label="${t('Rename trip')}">${esc(L(tr, 'name'))}</button></div>
          <span class="save-pill" id="trip-save-pill" role="status" aria-live="polite" hidden></span>
          ${canShare ? `<button class="icon-btn act-bell-btn" id="trip-activity-btn" aria-label="${t('Activity & changes')}">${bellIco}<span class="act-badge" ${unread > 0 ? '' : 'hidden'}>${unread > 9 ? '9+' : unread}</span></button>` : ''}
          ${canShare ? `<button class="icon-btn" id="trip-share-btn" data-trip-share="${esc(tr.id)}" aria-label="${t('Share trip')}">${ICO_SHARE}</button>` : ''}
          <button class="icon-btn" data-trip-menu="${esc(tr.id)}" aria-label="${t('Trip options')}">${ICO_MORE}</button>
        </header>
        <div id="trip-panels">
          <main data-panel="map" class="view view-map" hidden></main>
          <main data-panel="days" class="view view-days" hidden></main>
          <main data-panel="shop" class="view view-shop" hidden></main>
          <main data-panel="expenses" class="view view-expenses" hidden></main>
        </div>
        <nav class="tabbar" role="tablist" aria-label="${t('Trip views')}">
          ${[['map', t('Overview'), ICO_TAB_MAP], ['days', t('Days'), ICO_TAB_DAYS], ['shop', t('Shop'), shopIco], ['expenses', t('Expenses'), ICO_TAB_EXP]].map(([k, label, ico]) =>
            `<a role="tab" href="#/trip/${esc(tr.id)}/${k}" aria-selected="${current.tab === k}"><span aria-hidden="true" class="tab-ico">${ico}</span><span>${label}</span></a>`).join('')}
        </nav>`;
      $('#trip-title').onclick = inlineRename;
      $('#trip-activity-btn')?.addEventListener('click', () => { if (typeof openActivitySheet === 'function') openActivitySheet(tr.id); });
      $('#trip-share-btn')?.addEventListener('click', () => { if (typeof shareTripSheet === 'function') shareTripSheet(tr.id); });
      updateSavePill('');
    }

    activatePanel(current.tab);

    if (current.tab === 'map') {
      const mapEl = $('#map');
      const mapIntact = !!(mountedTabs.map && glMap && mapEl && glMap.getContainer?.() === mapEl && document.contains(mapEl));
      if (mapIntact) {
        requestAnimationFrame(() => {
          glMap?.resize();
          if (tabDirty.map) refreshPlaces(false);
          else { glEnsureLayers(); glSyncSources(false); }
          if (pendingFocus) {
            const id = pendingFocus;
            pendingFocus = null;
            const curTr = trip();
            if (curTr && !filteredSpots(curTr).some(s => s.id === id)) {
              mapDay = 'all'; placeQuery = ''; activeCats.clear(); activeSubs.clear();
              renderWeekBar(); refreshPlaces(false);
            }
            openSpot(id);
          }
        });
      } else {
        renderMapTab();
        mountedTabs.map = true;
        tabDirty.map = false;
      }
    } else if (current.tab === 'days') {
      if (!mountedTabs.days || tabDirty.days) {
        renderDaysTab();
        mountedTabs.days = true;
        tabDirty.days = false;
      }
    } else if (current.tab === 'shop') {
      if (!mountedTabs.shop || tabDirty.shop) {
        window.renderShoppingTab?.();
        mountedTabs.shop = true;
        tabDirty.shop = false;
      }
    } else if (current.tab === 'expenses') {
      if (!mountedTabs.expenses || tabDirty.expenses) {
        window.renderExpensesTab?.();
        mountedTabs.expenses = true;
        tabDirty.expenses = false;
      }
    }
  };

  window.__tpRefreshTripLanguage = function() {
    const tr = trip();
    if (!tr || !$('#trip-panels')) return;
    document.title = L(tr, 'name');
    tabDirty.map = tabDirty.days = tabDirty.shop = tabDirty.expenses = true;
    const backBtn = $('.bar.trip-bar .back');
    if (backBtn) backBtn.setAttribute('aria-label', t('All trips'));
    const titleBtn = $('#trip-title');
    if (titleBtn) {
      titleBtn.textContent = L(tr, 'name');
      titleBtn.setAttribute('aria-label', t('Rename trip'));
    }
    const shareBtn = $('#trip-share-btn');
    if (shareBtn) shareBtn.setAttribute('aria-label', t('Share trip'));
    const menuBtn = $('.bar.trip-bar [data-trip-menu]');
    if (menuBtn) menuBtn.setAttribute('aria-label', t('Trip options'));
    const tabNav = $('.tabbar');
    if (tabNav) tabNav.setAttribute('aria-label', t('Trip views'));
    const tabNames = { map: 'Overview', days: 'Days', shop: 'Shop', expenses: 'Expenses' };
    $$('.tabbar a').forEach(a => {
      const k = a.getAttribute('href')?.split('/').pop();
      const sp = a.querySelector('span:last-child');
      if (k && tabNames[k] && sp) sp.textContent = t(tabNames[k]);
    });
    if (current.tab === 'map') {
      const fit = $('#fit-map'); if (fit) fit.textContent = t('Fit all');
      const rt = $('#route-toggle'); if (rt) rt.setAttribute('aria-label', t('Numbered route'));
      const loc = $('#locate'); if (loc) loc.setAttribute('aria-label', t('Show my location'));
      const ps = $('#place-search');
      if (ps) { ps.placeholder = t('Search'); ps.setAttribute('aria-label', t('Search spots')); }
      const wb = $('#week-bar'); if (wb) wb.setAttribute('aria-label', t('Filter by day'));
      const cl = $('#cat-legend'); if (cl) cl.setAttribute('aria-label', t('Categories'));
      renderWeekBar();
      refreshPlaces(false);
      if (activeSpotId && typeof glShowSpotCard === 'function' && !$('#spot-card')?.hidden) glShowSpotCard(activeSpotId);
      mountedTabs.map = true;
      tabDirty.map = false;
    } else if (current.tab === 'days') {
      renderDaysTab();
      mountedTabs.days = true;
      tabDirty.days = false;
    } else if (current.tab === 'shop') {
      window.renderShoppingTab?.();
      mountedTabs.shop = true;
      tabDirty.shop = false;
    } else if (current.tab === 'expenses') {
      window.renderExpensesTab?.();
      mountedTabs.expenses = true;
      tabDirty.expenses = false;
    }
  };
})();

/* 10. Clean unused (unlinked / legacy backup) places sheet — iOS-safe in-sheet confirmation, no native confirm(). */
function cleanUnusedSheet() {
  const tr = trip();
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  const zh = typeof language !== 'undefined' && language === 'zh';
  const unused = getUnusedPlannedSpots(tr);
  openSheet({
    title: zh ? '清理未排入行程的地點' : 'Clean unused places',
    submit: null,
    body: `${unused.length
      ? `<p class="field-hint">${zh ? `找到 ${unused.length} 個未連結到任何行程日的地點（包括舊有備用地點）。這些地點已自動在總覽及搜尋附近隱藏，你可永久刪除。` : `${unused.length} place(s) are not linked to any day in your itinerary (including any legacy backup spots). They are already hidden from Overview and Find Nearby.`}</p>
         <ul class="csv-queue">${unused.map(s => `<li class="csv-row"><span class="q-m"><b class="user-text">${esc(L(s, 'name'))}</b><small class="user-text">${esc([L(s, 'city') || '', s.backup ? (zh ? '舊備用' : 'Legacy backup') : (zh ? '未排入行程' : 'Unscheduled')].filter(Boolean).join(' · '))}</small></span></li>`).join('')}</ul>
         <div class="csv-top" id="cu-actions">
           <button type="button" class="danger wide" id="cu-delete">${zh ? `永久刪除這 ${unused.length} 個地點` : `Delete ${unused.length} unused place(s)`}</button>
         </div>
         <div class="csv-top" id="cu-confirm-wrap" hidden>
           <button type="button" class="danger" id="cu-confirm-yes">${zh ? '確認永久刪除' : 'Confirm delete'}</button>
           <button type="button" id="cu-confirm-no">${zh ? '取消' : 'Cancel'}</button>
         </div>`
      : `<p class="field-hint">${zh ? '所有儲存地點均已連結到你的行程日。' : 'Every saved place is linked to your planned itinerary.'}</p>`}`,
    onOpen: root => {
      const actions = root.querySelector('#cu-actions');
      const confirmWrap = root.querySelector('#cu-confirm-wrap');
      const runDelete = () => {
        const snap = snapshot(tr);
        const ids = new Set(unused.map(s => s.id));
        if (!tr.deletedIds || typeof tr.deletedIds !== 'object') tr.deletedIds = {};
        const delAt = Date.now();
        ids.forEach(id => { tr.deletedIds[id] = delAt; });
        tr.spots = (tr.spots || []).filter(s => !ids.has(s.id));
        tr.updatedAt = delAt;
        saveDb(); closeSheet(); refreshPlaces(true);
        const el = $('#toast');
        const msg = zh
          ? `已刪除：${ids.size} 個地點 `
          : `Deleted: ${ids.size} place(s) `;
        el.replaceChildren(document.createTextNode(msg));
        const b = document.createElement('button'); b.type = 'button'; b.className = 'text-btn'; b.style.cssText = 'color:#fff;text-decoration:underline;padding:0 4px';
        b.textContent = t('Undo'); b.onclick = () => { Object.assign(tr, structuredClone(snap)); saveDb(); el.hidden = true; refreshPlaces(true); };
        el.append(b); el.hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => el.hidden = true, 7000);
      };
      root.querySelector('#cu-delete')?.addEventListener('click', () => {
        if (actions) actions.hidden = true;
        if (confirmWrap) confirmWrap.hidden = false;
      });
      root.querySelector('#cu-confirm-no')?.addEventListener('click', () => {
        if (confirmWrap) confirmWrap.hidden = true;
        if (actions) actions.hidden = false;
      });
      root.querySelector('#cu-confirm-yes')?.addEventListener('click', runDelete);
    }
  });
}
window.cleanUnusedSheet = cleanUnusedSheet;
