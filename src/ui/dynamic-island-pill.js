// Native Dynamic Island ActivityKit State Bridge + Toast Pulse Router
// Does NOT mount any fake floating web pill over the PWA viewport (prevents hardware double-island collision).
// Preserves full window.__tpIsland API for native ActivityKit updates via src/ios/dynamic-island.js.
import { triggerHaptic } from '../ios/capacitor-bridge.js';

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

function isZhIsland() {
  return typeof window.language === 'string'
    ? window.language === 'zh'
    : document.documentElement.lang.startsWith('zh');
}

function locField(obj, field) {
  if (!obj) return '';
  if (typeof window.L === 'function') return window.L(obj, field) || obj[field] || '';
  return obj[field] || '';
}

function deriveStateFromTrip(tr, preferredMode = 'itinerary') {
  const zh = isZhIsland();
  if (!tr || !Array.isArray(tr.days)) {
    const trips = window.db?.trips || [];
    const first = trips[0];
    return {
      mode: 'idle',
      tripId: first?.id || null,
      tripName: locField(first, 'name') || 'Trip Companion',
      dayIdx: 0,
      dayId: null,
      dayLabel: trips.length
        ? (zh ? `${trips.length} 個旅程準備就緒` : `${trips.length} trip${trips.length === 1 ? '' : 's'} ready`)
        : (zh ? '準備開始計劃' : 'Ready to plan'),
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
          name: locField(item, 'title') || locField(spot, 'name') || (zh ? '下一站' : 'Next stop'),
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
          name: locField(item, 'title') || locField(spot, 'name') || (zh ? '下一站' : 'Next stop'),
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
    if (yourNet > 0) balanceSummary = zh ? `應收 ${formatMoney(yourNet, tr.currency)}` : `Owed ${formatMoney(yourNet, tr.currency)}`;
    else if (yourNet < 0) balanceSummary = zh ? `應付 ${formatMoney(Math.abs(yourNet), tr.currency)}` : `Owe ${formatMoney(Math.abs(yourNet), tr.currency)}`;
    else balanceSummary = zh ? '群組已結清' : 'Group settled';
  }

  const mode = preferredMode === 'balance' ? 'balance' : 'itinerary';
  const activeDayTitle = locField(activeDay, 'title');
  const tripName = locField(tr, 'name') || (zh ? '旅程' : 'Trip');
  const dayLabel = activeDay
    ? (zh
      ? `第 ${activeDayIdx + 1} 天${activeDayTitle ? ` · ${activeDayTitle}` : ''}`
      : `Day ${activeDayIdx + 1}${activeDayTitle ? ` · ${activeDayTitle}` : ''}`)
    : tripName;

  return {
    mode,
    tripId: tr.id,
    tripName,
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

let preferredMode = 'itinerary';
let currentState = deriveStateFromTrip(null);
let initialized = false;
let isSyncingNative = false;

function notifyNative(state, fromNative = false) {
  if (fromNative || isSyncingNative) return;
  isSyncingNative = true;
  try {
    if (typeof window.__tpNativeIsland?.sync === 'function') {
      window.__tpNativeIsland.sync(state);
    } else if (typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('tp:island-native-sync', { detail: state }));
    }
  } catch {
    // Native ActivityKit bridge unavailable in Safari/PWA
  } finally {
    isSyncingNative = false;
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

export function expandIsland() {}
export function collapseIsland() {}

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
  notifyNative(currentState, fromNative);
}

export function pulseIsland(label, tone = 'info', durationMs = 2800, { fromNative = false } = {}) {
  if (!label) return;
  const text = String(label);
  triggerHaptic(tone === 'success' ? 'success' : tone === 'warn' ? 'warning' : 'light');
  window.toast?.(text);
  if (!fromNative && !isSyncingNative) {
    isSyncingNative = true;
    try {
      window.__tpNativeIsland?.pulse?.(text, tone, durationMs);
    } catch {
      // Ignore
    } finally {
      isSyncingNative = false;
    }
  }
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

  // Ensure any stale pill node or body class is absent
  document.getElementById('tp-dynamic-island')?.remove();
  document.body.classList.remove('tp-has-island');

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
      setTimeout(() => bindTripToIsland(getCurrentTrip()), 300);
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
  window.addEventListener('hashchange', () => setTimeout(syncFromApp, 40));

  setTimeout(syncFromApp, 60);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(initDynamicIsland, 0));
} else {
  setTimeout(initDynamicIsland, 0);
}
