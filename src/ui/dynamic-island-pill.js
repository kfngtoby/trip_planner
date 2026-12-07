// Interactive iPhone 15+ Dynamic Island Live Pill & Live Activity Card
// Zero innerHTML (100% DOM APIs + SVG createElementNS), https-only URL validation,
// and bidirectional sync with src/ios/dynamic-island.js native ActivityKit bridge.

const SVG_NS = 'http://www.w3.org/2000/svg';

function makeSvg(paths, size = 16) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const def of paths) {
    const el = document.createElementNS(SVG_NS, def.tag || 'path');
    for (const [k, v] of Object.entries(def.attrs)) {
      el.setAttribute(k, String(v));
    }
    svg.appendChild(el);
  }
  return svg;
}

const ICONS = {
  pin: () => makeSvg([
    { attrs: { d: 'M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z' } },
    { tag: 'circle', attrs: { cx: 12, cy: 11, r: 2.2 } }
  ], 15),
  scan: () => makeSvg([
    { attrs: { d: 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M4 16v2a2 2 0 0 0 2 2h2M16 20h2a2 2 0 0 0 2-2v-2' } },
    { attrs: { d: 'M7 12h10' } }
  ], 15),
  wallet: () => makeSvg([
    { attrs: { d: 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z' } },
    { attrs: { d: 'M16 12h5' } }
  ], 15),
  compass: () => makeSvg([
    { tag: 'circle', attrs: { cx: 12, cy: 12, r: 9 } },
    { attrs: { d: 'M15.5 8.5 13.8 13.8 8.5 15.5 10.2 10.2 15.5 8.5z' } }
  ], 15),
  check: () => makeSvg([
    { attrs: { d: 'M5 13l4 4L19 7' } }
  ], 15),
  calendar: () => makeSvg([
    { attrs: { d: 'M4 7h16v13H4zM8 3v4M16 3v4M4 11h16' } }
  ], 15),
  spark: () => makeSvg([
    { attrs: { d: 'M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3z' } }
  ], 15),
  chevDown: () => makeSvg([
    { attrs: { d: 'M6 9l6 6 6-6' } }
  ], 14)
};

function safeHttpsUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
}

function haversineM(a, b) {
  if (!a || !b) return null;
  if (!Number.isFinite(a.lat) || !Number.isFinite(a.lon) || !Number.isFinite(b.lat) || !Number.isFinite(b.lon)) {
    return null;
  }
  const rad = (deg) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * sinLon * sinLon;
  return Math.round(12742000 * Math.asin(Math.min(1, Math.sqrt(h))));
}

function formatDistance(meters) {
  if (!Number.isFinite(meters) || meters < 0) return '';
  if (meters < 1000) return `${Math.round(meters / 10) * 10} m`;
  return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`;
}

function formatMoney(cents, currency) {
  const num = (Number(cents || 0) / 100).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
  return `${currency || 'USD'} ${num}`;
}

function isStopVisited(tr, dayId, item) {
  if (!item) return false;
  if (item.visited) return true;
  if (item.spotId && Array.isArray(tr?.spots)) {
    const spot = tr.spots.find((s) => s.id === item.spotId);
    if (spot?.visited) return true;
  }
  return false;
}

function deriveStateFromTrip(tr, preferredMode = 'itinerary') {
  if (!tr || !Array.isArray(tr.days)) {
    const trips = window.db?.trips || [];
    const first = trips[0];
    return {
      mode: 'idle',
      tripId: first?.id || null,
      tripName: first?.name || 'Trip Companion',
      dayIdx: 0,
      dayId: null,
      dayLabel: trips.length ? `${trips.length} trip${trips.length === 1 ? '' : 's'} ready` : 'Ready to plan',
      nextStop: null,
      progress: { visited: 0, total: 0 },
      balance: null,
      updatedAt: Date.now()
    };
  }

  const today = typeof window.todayIso === 'function' ? window.todayIso() : '';
  let totalStops = 0;
  let visitedStops = 0;
  let nextCandidate = null;
  let activeDayIdx = 0;
  let activeDay = tr.days[0] || null;

  const todayIndex = tr.days.findIndex((d) => d.date === today);
  if (todayIndex >= 0) {
    activeDayIdx = todayIndex;
    activeDay = tr.days[todayIndex];
  }

  const userPos = typeof window.__tpGeoEngine?.getLastUserLocation === 'function'
    ? window.__tpGeoEngine.getLastUserLocation()
    : null;

  tr.days.forEach((day, dIdx) => {
    const items = Array.isArray(day.items) ? day.items : [];
    items.forEach((item) => {
      totalStops += 1;
      const done = isStopVisited(tr, day.id, item);
      if (done) visitedStops += 1;
      if (!done && !nextCandidate && (todayIndex < 0 || dIdx >= todayIndex)) {
        const spot = item.spotId ? (tr.spots || []).find((s) => s.id === item.spotId) : null;
        const lat = Number.isFinite(spot?.lat) ? spot.lat : null;
        const lon = Number.isFinite(spot?.lon) ? spot.lon : null;
        const distM = userPos && lat !== null && lon !== null
          ? haversineM(userPos, { lat, lon })
          : null;
        const gmapsRaw = spot && typeof window.gmapsDirectionsUrl === 'function'
          ? window.gmapsDirectionsUrl(spot)
          : (lat !== null && lon !== null
            ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lon}`)}&travelmode=transit`
            : '');
        nextCandidate = {
          id: item.id,
          dayId: day.id,
          spotId: spot?.id || null,
          name: item.title || spot?.name || 'Next stop',
          time: item.time || '',
          lat,
          lon,
          distanceM: distM,
          visited: false,
          gmapsUrl: safeHttpsUrl(gmapsRaw)
        };
        activeDayIdx = dIdx;
        activeDay = day;
      }
    });
  });

  // Fallback if all stops after today are visited: pick first unvisited overall
  if (!nextCandidate) {
    for (let dIdx = 0; dIdx < tr.days.length; dIdx += 1) {
      const day = tr.days[dIdx];
      const item = (day.items || []).find((it) => !isStopVisited(tr, day.id, it));
      if (item) {
        const spot = item.spotId ? (tr.spots || []).find((s) => s.id === item.spotId) : null;
        const lat = Number.isFinite(spot?.lat) ? spot.lat : null;
        const lon = Number.isFinite(spot?.lon) ? spot.lon : null;
        const gmapsRaw = spot && typeof window.gmapsDirectionsUrl === 'function'
          ? window.gmapsDirectionsUrl(spot)
          : '';
        nextCandidate = {
          id: item.id,
          dayId: day.id,
          spotId: spot?.id || null,
          name: item.title || spot?.name || 'Next stop',
          time: item.time || '',
          lat,
          lon,
          distanceM: userPos && lat !== null && lon !== null ? haversineM(userPos, { lat, lon }) : null,
          visited: false,
          gmapsUrl: safeHttpsUrl(gmapsRaw)
        };
        activeDayIdx = dIdx;
        activeDay = day;
        break;
      }
    }
  }

  const totalCents = typeof window.tripTotal === 'function'
    ? window.tripTotal(tr)
    : (tr.expenses || []).reduce((acc, e) => acc + (Number(e.amount) || 0), 0);
  let balanceSummary = formatMoney(totalCents, tr.currency);
  if (typeof window.balances === 'function' && Array.isArray(tr.members) && tr.members.length > 1) {
    const net = window.balances(tr);
    const you = tr.members[0];
    const yourNet = you ? Number(net[you.id] || 0) : 0;
    if (yourNet > 0) balanceSummary = `Owed ${formatMoney(yourNet, tr.currency)}`;
    else if (yourNet < 0) balanceSummary = `Owe ${formatMoney(Math.abs(yourNet), tr.currency)}`;
    else balanceSummary = 'Group settled';
  }

  const mode = preferredMode === 'balance' ? 'balance' : 'itinerary';
  const dayLabel = activeDay
    ? `Day ${activeDayIdx + 1}${activeDay.title ? ` · ${activeDay.title}` : ''}`
    : tr.name;

  return {
    mode,
    tripId: tr.id,
    tripName: tr.name || 'Trip',
    dayIdx: activeDayIdx,
    dayId: activeDay?.id || null,
    dayLabel,
    nextStop: nextCandidate,
    progress: { visited: visitedStops, total: totalStops },
    balance: {
      summary: balanceSummary,
      totalCents,
      currency: tr.currency || 'USD'
    },
    updatedAt: Date.now()
  };
}

let hostEl = null;
let scrimEl = null;
let expanded = false;
let preferredMode = 'itinerary';
let currentState = deriveStateFromTrip(null);
let pulseData = null;
let pulseTimer = 0;
let initialized = false;

let isSyncingNative = false;

function notifyNative(state, fromNative = false) {
  if (fromNative || isSyncingNative) return;
  isSyncingNative = true;
  try {
    if (typeof window.__tpNativeIsland?.sync === 'function') {
      window.__tpNativeIsland.sync(state);
    } else {
      window.dispatchEvent(new CustomEvent('tp:island-native-sync', { detail: state }));
    }
  } catch {
    // Native ActivityKit bridge unavailable in Safari/PWA
  } finally {
    isSyncingNative = false;
  }
}

function vibrateLight() {
  try {
    navigator.vibrate?.(10);
  } catch {
    // Ignore
  }
}

function getCurrentTrip() {
  if (typeof window.__tpApp?.getTrip === 'function') return window.__tpApp.getTrip();
  if (typeof window.trip === 'function') {
    try {
      return window.trip();
    } catch {
      return null;
    }
  }
  return null;
}

function triggerQuickAction(action) {
  vibrateLight();
  collapseIsland();
  const tr = getCurrentTrip();
  const stop = currentState.nextStop;

  if (action === 'directions') {
    const url = safeHttpsUrl(stop?.gmapsUrl || '');
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else if (typeof window.__tpApp?.switchTab === 'function') {
      window.__tpApp.switchTab('map');
    } else if (tr) {
      location.hash = `#/trip/${tr.id}/map`;
    }
    return;
  }

  if (action === 'scan') {
    if (typeof window.__tpApp?.openQuickScan === 'function') {
      window.__tpApp.openQuickScan();
      return;
    }
    if (typeof window.expenseForm === 'function') {
      window.expenseForm();
      setTimeout(() => document.getElementById('rc-file')?.click(), 80);
    }
    return;
  }

  if (action === 'visited') {
    if (!stop) return;
    const dayId = stop.dayId || currentState.dayId;
    if (typeof window.__tpApp?.markStopVisited === 'function' && dayId && stop.id) {
      window.__tpApp.markStopVisited(dayId, stop.id);
      pulseIsland(`Visited: ${stop.name}`, 'success');
      setTimeout(() => bindTripToIsland(getCurrentTrip()), 120);
      return;
    }
    if (tr && dayId && stop.id) {
      const day = (tr.days || []).find((d) => d.id === dayId);
      const item = day?.items?.find((it) => it.id === stop.id);
      if (item) {
        item.visited = true;
        if (item.spotId) {
          const sp = (tr.spots || []).find((s) => s.id === item.spotId);
          if (sp) sp.visited = true;
        }
        window.saveDb?.();
        window.renderDaysTab?.();
        pulseIsland(`Visited: ${stop.name}`, 'success');
        bindTripToIsland(tr);
      }
    }
    return;
  }

  if (action === 'days') {
    if (typeof window.__tpApp?.switchTab === 'function') {
      window.__tpApp.switchTab('days');
    } else if (tr) {
      location.hash = `#/trip/${tr.id}/days`;
    } else if (currentState.tripId) {
      location.hash = `#/trip/${currentState.tripId}/days`;
    }
    return;
  }

  if (action === 'open-trip') {
    if (currentState.tripId) {
      location.hash = `#/trip/${currentState.tripId}/map`;
    } else if (typeof window.tripForm === 'function') {
      window.tripForm();
    }
    return;
  }

  if (action === 'pro') {
    if (typeof window.__tpEntitlements?.openPaywall === 'function') {
      window.__tpEntitlements.openPaywall('dynamic_island');
    } else if (typeof window.__tpOpenPaywall === 'function') {
      window.__tpOpenPaywall('dynamic_island');
    } else {
      window.dispatchEvent(new CustomEvent('tp:open-paywall', { detail: { feature: 'dynamic_island' } }));
    }
  }
}

function buildCompactPill() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tp-island-pill';
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-label', 'Expand live trip pill');

  const glyph = document.createElement('span');
  glyph.className = 'tp-island-glyph';

  const main = document.createElement('span');
  main.className = 'tp-island-main';

  const labelEl = document.createElement('span');
  labelEl.className = 'tp-island-label';

  const etaEl = document.createElement('span');
  etaEl.className = 'tp-island-eta';

  const caret = document.createElement('span');
  caret.className = 'tp-island-caret';
  caret.appendChild(ICONS.chevDown());

  const st = currentState;
  let tone = 'info';

  if (pulseData) {
    tone = pulseData.tone || 'info';
    glyph.appendChild(tone === 'success' ? ICONS.check() : ICONS.spark());
    labelEl.textContent = pulseData.label;
    etaEl.textContent = '';
  } else if (st.mode === 'scan' && st.scan) {
    tone = 'pro';
    glyph.appendChild(ICONS.scan());
    labelEl.textContent = st.scan.label || 'Scanning receipt';
    etaEl.textContent = Number.isFinite(st.scan.percent) ? `${Math.round(st.scan.percent)}%` : '';
  } else if (st.mode === 'balance' && st.balance) {
    tone = 'info';
    glyph.appendChild(ICONS.wallet());
    labelEl.textContent = st.balance.summary || 'Group balance';
    etaEl.textContent = formatMoney(st.balance.totalCents, st.balance.currency);
  } else if (st.mode === 'itinerary' && st.nextStop) {
    glyph.appendChild(ICONS.pin());
    labelEl.textContent = st.nextStop.name;
    const dist = formatDistance(st.nextStop.distanceM);
    etaEl.textContent = dist || st.nextStop.time || `Day ${(st.dayIdx || 0) + 1}`;
  } else {
    const proOn = Boolean(window.__tpEntitlements?.isPro?.());
    tone = proOn ? 'pro' : 'info';
    glyph.appendChild(proOn ? ICONS.spark() : ICONS.compass());
    labelEl.textContent = st.tripName || 'Trip Companion';
    etaEl.textContent = proOn ? 'Pro' : (st.dayLabel || 'Ready');
  }

  btn.dataset.tone = tone;
  main.append(labelEl);
  if (etaEl.textContent) main.append(etaEl);
  btn.append(glyph, main, caret);

  // Horizontal swipe on compact pill cycles itinerary <-> balance when inside a trip
  let sx = 0;
  let sy = 0;
  let swiped = false;
  btn.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
    swiped = false;
  }, { passive: true });
  btn.addEventListener('touchend', (e) => {
    if (!e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4 && currentState.mode !== 'idle') {
      swiped = true;
      preferredMode = preferredMode === 'balance' ? 'itinerary' : 'balance';
      vibrateLight();
      bindTripToIsland(getCurrentTrip());
    }
  }, { passive: true });

  btn.addEventListener('click', () => {
    if (swiped) {
      swiped = false;
      return;
    }
    expandIsland();
  });

  return btn;
}

function makeActionBtn(label, iconFn, onClick, isPrimary = false) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `tp-island-act${isPrimary ? ' is-primary' : ''}`;
  b.appendChild(iconFn());
  const txt = document.createElement('span');
  txt.textContent = label;
  b.appendChild(txt);
  b.addEventListener('click', onClick);
  return b;
}

function buildExpandedCard() {
  const card = document.createElement('section');
  card.className = 'tp-island-card';
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', 'Live trip activity');

  const st = currentState;

  const head = document.createElement('div');
  head.className = 'tp-island-card-head';

  const meta = document.createElement('div');
  meta.className = 'tp-island-card-meta';

  const sub = document.createElement('span');
  sub.className = 'tp-island-sub';

  const title = document.createElement('strong');
  title.className = 'tp-island-title';

  if (st.mode === 'scan' && st.scan) {
    sub.textContent = 'Receipt cognition';
    title.textContent = st.scan.label || 'Analyzing receipt';
  } else if (st.mode === 'balance' && st.balance) {
    sub.textContent = `${st.tripName || 'Trip'} · Group balance`;
    title.textContent = `${st.balance.summary} (${formatMoney(st.balance.totalCents, st.balance.currency)})`;
  } else if (st.mode === 'itinerary' && st.nextStop) {
    const dist = formatDistance(st.nextStop.distanceM);
    const metaParts = [st.dayLabel, st.nextStop.time, dist].filter(Boolean);
    sub.textContent = metaParts.join(' · ') || 'Next stop';
    title.textContent = st.nextStop.name;
  } else {
    sub.textContent = st.dayLabel || 'Trip Companion';
    title.textContent = st.tripName || 'Ready for your next journey';
  }

  meta.append(sub, title);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'tp-island-close';
  closeBtn.setAttribute('aria-label', 'Collapse live activity');
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', collapseIsland);

  head.append(meta, closeBtn);
  card.appendChild(head);

  // Progress bar (scan % or visited/total itinerary progress)
  const total = st.mode === 'scan' ? 100 : (st.progress?.total || 0);
  const done = st.mode === 'scan' ? Math.max(0, Math.min(100, Number(st.scan?.percent || 20))) : (st.progress?.visited || 0);
  if (total > 0) {
    const progWrap = document.createElement('div');
    progWrap.className = 'tp-island-progress-wrap';

    const progRow = document.createElement('div');
    progRow.className = 'tp-island-progress-row';

    const progLabel = document.createElement('span');
    progLabel.textContent = st.mode === 'scan' ? 'Edge vision progress' : 'Trip progress';

    const progText = document.createElement('span');
    progText.className = 'tp-island-progress-text';
    progText.textContent = st.mode === 'scan' ? `${Math.round(done)}%` : `${done} / ${total} stops`;

    progRow.append(progLabel, progText);

    const track = document.createElement('div');
    track.className = 'tp-island-progress-track';
    const fill = document.createElement('div');
    fill.className = 'tp-island-progress-fill';
    fill.style.width = `${Math.round((done / total) * 100)}%`;
    track.appendChild(fill);

    progWrap.append(progRow, track);
    card.appendChild(progWrap);
  }

  // Quick actions grid
  const actions = document.createElement('div');
  actions.className = 'tp-island-actions';

  if (st.mode === 'idle') {
    actions.append(
      makeActionBtn(st.tripId ? 'Open trip' : 'New trip', ICONS.compass, () => triggerQuickAction('open-trip'), true),
      makeActionBtn('Trip Pro', ICONS.spark, () => triggerQuickAction('pro'))
    );
  } else {
    actions.append(
      makeActionBtn('Directions', ICONS.compass, () => triggerQuickAction('directions'), true),
      makeActionBtn('Scan receipt', ICONS.scan, () => triggerQuickAction('scan')),
      makeActionBtn(
        st.nextStop ? 'Mark visited' : 'All visited',
        ICONS.check,
        () => triggerQuickAction('visited')
      ),
      makeActionBtn('Jump to day', ICONS.calendar, () => triggerQuickAction('days'))
    );
  }

  card.appendChild(actions);

  const grab = document.createElement('div');
  grab.className = 'tp-island-grab';
  grab.setAttribute('aria-hidden', 'true');
  card.appendChild(grab);

  // Swipe up to dismiss
  let sy = 0;
  let dy = 0;
  card.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    sy = e.touches[0].clientY;
    dy = 0;
  }, { passive: true });
  card.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 1) return;
    dy = e.touches[0].clientY - sy;
    if (dy < 0) {
      card.style.transform = `translate3d(0, ${Math.max(-90, dy)}px, 0)`;
    }
  }, { passive: true });
  card.addEventListener('touchend', () => {
    if (dy < -42) {
      collapseIsland();
    } else {
      card.style.transform = '';
    }
  }, { passive: true });

  return card;
}

function renderIsland() {
  if (!hostEl) return;
  document.body.classList.add('tp-has-island');
  if (expanded) {
    if (!scrimEl) {
      scrimEl = document.createElement('div');
      scrimEl.className = 'tp-island-scrim';
      scrimEl.addEventListener('click', collapseIsland);
      document.body.appendChild(scrimEl);
    }
    hostEl.replaceChildren(buildExpandedCard());
  } else {
    if (scrimEl) {
      scrimEl.remove();
      scrimEl = null;
    }
    hostEl.replaceChildren(buildCompactPill());
  }
}

export function expandIsland() {
  if (expanded) return;
  vibrateLight();
  expanded = true;
  renderIsland();
}

export function collapseIsland() {
  if (!expanded) return;
  expanded = false;
  renderIsland();
}

export function updateIsland(nextState, { fromNative = false } = {}) {
  if (!nextState || typeof nextState !== 'object') return;
  const sanitizedNextStop = nextState.nextStop
    ? {
        ...nextState.nextStop,
        gmapsUrl: safeHttpsUrl(nextState.nextStop.gmapsUrl || '')
      }
    : nextState.nextStop === null
      ? null
      : currentState.nextStop;

  currentState = {
    ...currentState,
    ...nextState,
    nextStop: sanitizedNextStop,
    updatedAt: Date.now()
  };
  renderIsland();
  notifyNative(currentState, fromNative);
}

export function pulseIsland(label, tone = 'info', durationMs = 2800, { fromNative = false } = {}) {
  if (!label) return;
  clearTimeout(pulseTimer);
  pulseData = { label: String(label), tone };
  renderIsland();
  if (!fromNative && !isSyncingNative) {
    isSyncingNative = true;
    try {
      window.__tpNativeIsland?.pulse?.(String(label), tone);
    } catch {
      // Ignore
    } finally {
      isSyncingNative = false;
    }
  }
  pulseTimer = setTimeout(() => {
    pulseData = null;
    renderIsland();
  }, durationMs);
}

export function bindTripToIsland(tr) {
  const tripObj = tr || getCurrentTrip();
  const derived = deriveStateFromTrip(tripObj, preferredMode);
  updateIsland(derived, { fromNative: false });
  return derived;
}

export function initDynamicIsland() {
  if (initialized) return;
  initialized = true;

  hostEl = document.getElementById('tp-dynamic-island');
  if (!hostEl) {
    hostEl = document.createElement('aside');
    hostEl.id = 'tp-dynamic-island';
    hostEl.className = 'tp-island-host';
    hostEl.setAttribute('aria-label', 'Live trip status');
    document.body.appendChild(hostEl);
  }

  window.__tpIsland = {
    update: (st, opts = { fromNative: true }) => updateIsland(st, opts),
    pulse: (label, tone, durationMs = 2800, opts = { fromNative: true }) => pulseIsland(label, tone, durationMs, opts),
    bindTrip: (tr) => bindTripToIsland(tr),
    expand: expandIsland,
    collapse: collapseIsland,
    getState: () => ({ ...currentState })
  };

  window.addEventListener('tp:island-update', (ev) => {
    if (ev?.detail) updateIsland(ev.detail, { fromNative: true });
  });

  const handleScanEvent = (ev) => {
    const d = ev?.detail || {};
    if (d.status === 'done' || d.status === 'error' || d.status === 'idle') {
      if (d.label) pulseIsland(d.label, d.status === 'error' ? 'warn' : 'success');
      setTimeout(() => bindTripToIsland(getCurrentTrip()), 400);
      return;
    }
    updateIsland({
      mode: 'scan',
      scan: {
        status: d.status || 'scanning',
        percent: Number.isFinite(d.percent) ? d.percent : 45,
        label: d.label || 'Scanning receipt'
      }
    });
  };
  window.addEventListener('tp:receipt-scan', handleScanEvent);
  window.addEventListener('tp:scan-progress', handleScanEvent);

  const syncFromApp = () => {
    const hash = location.hash || '';
    if (hash.includes('/expenses')) preferredMode = 'balance';
    else if (hash.includes('/days') || hash.includes('/map')) preferredMode = 'itinerary';
    bindTripToIsland(getCurrentTrip());
  };

  window.addEventListener('tp:trip-updated', syncFromApp);
  window.addEventListener('tp:route-change', syncFromApp);
  window.addEventListener('tp:entitlement-change', () => renderIsland());
  window.addEventListener('hashchange', () => setTimeout(syncFromApp, 40));
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && expanded) collapseIsland();
  });

  // Initial render once app DOM settles
  setTimeout(syncFromApp, 60);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(initDynamicIsland, 0));
} else {
  setTimeout(initDynamicIsland, 0);
}
