/* Dynamic Island & ActivityKit Live Activity Bridge.
   - Pushes live itinerary, receipt scan, and group balance context to:
     1) Native iOS 16.2+ ActivityKit (TripLiveActivityPlugin.swift) when running in Capacitor iOS shell.
     2) In-app Dynamic Island Live Pill (window.__tpIsland owned by src/ui/dynamic-island-pill.js) in Safari/PWA. */

import { getNativePlugin, isNativeIOS } from './capacitor-bridge.js';
import { getLastUserLocation, haversineKm, isValidCoord, safeHttpUrl } from '../location/geo-engine.js';

let activeActivityId = null;
let lastState = null;
let syncingToWeb = false;

function isDynamicIslandNativeAvailable() {
  return isNativeIOS() && Boolean(getNativePlugin('TripLiveActivity'));
}

function buildSafeDirectionsUrl(spot) {
  if (!spot) return '';
  if (isValidCoord(spot.lat, spot.lon)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${spot.lat},${spot.lon}`)}&travelmode=transit`;
  }
  const q = [spot.jp || spot.name, spot.city].filter(Boolean).join(' ');
  return q ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}&travelmode=transit` : '';
}

function isZhNativeIsland() {
  if (typeof window !== 'undefined') {
    if (typeof window.language === 'string') return window.language === 'zh';
    if (typeof document !== 'undefined') return document.documentElement.lang.startsWith('zh');
  }
  return false;
}

function locIslandField(obj, field) {
  if (!obj) return '';
  if (typeof window !== 'undefined' && typeof window.L === 'function') {
    return window.L(obj, field) || obj[field] || '';
  }
  return obj[field] || '';
}

/**
 * Pure computation of Dynamic Island state from a Trip object + optional userPos (Node-testable).
 */
export function computeTripIslandState(tr, userPos = null) {
  const zh = isZhNativeIsland();
  if (!tr || typeof tr !== 'object') {
    return {
      mode: 'idle',
      tripId: '',
      tripName: 'Trip Companion',
      dayIdx: 0,
      dayLabel: '',
      nextStop: null,
      progress: { visited: 0, total: 0 },
      balance: null,
      updatedAt: Date.now()
    };
  }

  const days = Array.isArray(tr.days) ? tr.days : [];
  const spots = Array.isArray(tr.spots) ? tr.spots : [];
  const spotById = new Map(spots.map((s) => [s.id, s]));

  let total = 0;
  let visited = 0;
  let chosenDayIdx = 0;
  let chosenDay = days[0] || null;
  let nextStop = null;

  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    const items = Array.isArray(d?.items) ? d.items : [];
    for (const it of items) {
      total++;
      const sp = it?.spotId ? spotById.get(it.spotId) : null;
      const done = Boolean(it?.visited || sp?.visited);
      if (done) {
        visited++;
      } else if (!nextStop) {
        chosenDayIdx = i;
        chosenDay = d;
        const hasLL = sp && isValidCoord(sp.lat, sp.lon);
        const distKm = hasLL && userPos && isValidCoord(userPos.lat, userPos.lon)
          ? haversineKm(userPos, sp)
          : null;
        nextStop = {
          id: it.id,
          dayId: d.id,
          spotId: sp?.id || '',
          name: String(locIslandField(it, 'title') || locIslandField(sp, 'name') || (zh ? '下一站' : 'Next stop')),
          time: String(it.time || ''),
          city: String(locIslandField(sp, 'city') || locIslandField(d, 'place') || ''),
          lat: hasLL ? Number(sp.lat) : null,
          lon: hasLL ? Number(sp.lon) : null,
          distanceM: Number.isFinite(distKm) ? Math.round(distKm * 1000) : null,
          visited: false,
          gmapsUrl: safeHttpUrl(buildSafeDirectionsUrl(sp))
        };
      }
    }
  }

  const totalCents = Array.isArray(tr.expenses)
    ? tr.expenses.reduce((sum, e) => sum + (Number(e?.amount) || 0), 0)
    : 0;
  const currency = String(tr.currency || 'JPY');
  const formattedTotal = (totalCents / 100).toLocaleString('en-US', {
    minimumFractionDigits: currency === 'JPY' ? 0 : 2,
    maximumFractionDigits: currency === 'JPY' ? 0 : 2
  });

  const chosenDayTitle = locIslandField(chosenDay, 'title');
  const dayLabel = chosenDay
    ? (zh
      ? `第 ${chosenDayIdx + 1} 天${chosenDayTitle ? ` · ${chosenDayTitle}` : ''}`
      : `Day ${chosenDayIdx + 1}${chosenDayTitle ? ` · ${chosenDayTitle}` : ''}`)
    : '';

  return {
    mode: nextStop ? 'itinerary' : totalCents > 0 ? 'balance' : 'idle',
    tripId: String(tr.id || ''),
    tripName: String(locIslandField(tr, 'name') || (zh ? '旅程' : 'Trip')),
    dayIdx: chosenDayIdx,
    dayLabel,
    nextStop,
    progress: { visited, total },
    balance: {
      summary: `${currency} ${formattedTotal}`,
      totalCents,
      currency
    },
    updatedAt: Date.now()
  };
}

function notifyInAppIsland(state) {
  if (typeof window === 'undefined' || syncingToWeb) return;
  syncingToWeb = true;
  try {
    if (typeof window.__tpIsland?.update === 'function') {
      window.__tpIsland.update(state, { fromNative: true });
    } else if (typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('tp:island-update', { detail: state }));
    }
  } catch {} finally {
    syncingToWeb = false;
  }
}

async function pushToNativeActivity(state) {
  lastState = state;
  const plugin = getNativePlugin('TripLiveActivity');
  if (!isDynamicIslandNativeAvailable() || !plugin) {
    return { ok: true, native: false, state };
  }
  const doneLabel = isZhNativeIsland() ? '所有行程已完成' : 'All stops complete';
  try {
    if (!activeActivityId && typeof plugin.startActivity === 'function') {
      const res = await plugin.startActivity({
        tripId: state.tripId || '',
        tripName: state.tripName || 'Trip Companion',
        dayLabel: state.dayLabel || '',
        nextStopName: state.scan?.label || state.nextStop?.name || doneLabel,
        nextStopTime: state.nextStop?.time || '',
        distanceMeters: state.nextStop?.distanceM ?? -1,
        visitedCount: state.progress?.visited || 0,
        totalCount: state.progress?.total || 0,
        balanceSummary: state.balance?.summary || '',
        mode: state.mode || 'itinerary'
      });
      activeActivityId = res?.activityId || activeActivityId;
      return { ok: true, native: true, activityId: activeActivityId, state };
    }
    if (typeof plugin.updateActivity === 'function') {
      await plugin.updateActivity({
        activityId: activeActivityId || '',
        tripName: state.tripName || 'Trip Companion',
        dayLabel: state.dayLabel || '',
        nextStopName: state.scan?.label || state.nextStop?.name || doneLabel,
        nextStopTime: state.nextStop?.time || '',
        distanceMeters: state.nextStop?.distanceM ?? -1,
        visitedCount: state.progress?.visited || 0,
        totalCount: state.progress?.total || 0,
        balanceSummary: state.balance?.summary || '',
        mode: state.mode || 'itinerary'
      });
    }
    return { ok: true, native: true, activityId: activeActivityId, state };
  } catch (err) {
    return { ok: false, native: true, error: err?.message || 'ActivityKit update failed', state };
  }
}

export async function startTripActivity(state) {
  notifyInAppIsland(state);
  return pushToNativeActivity(state);
}

export async function updateTripActivity(state) {
  notifyInAppIsland(state);
  return pushToNativeActivity(state);
}

export function pulseActivity(label, tone = 'info') {
  if (typeof window !== 'undefined' && typeof window.__tpIsland?.pulse === 'function') {
    try {
      window.__tpIsland.pulse(String(label || ''), tone, { fromNative: true });
    } catch {}
  }
  if (lastState && isDynamicIslandNativeAvailable()) {
    pushToNativeActivity({
      ...lastState,
      scan: { status: tone, label: String(label || '') },
      updatedAt: Date.now()
    }).catch(() => {});
  }
}

export async function endTripActivity() {
  const plugin = getNativePlugin('TripLiveActivity');
  if (isDynamicIslandNativeAvailable() && plugin?.endActivity) {
    try {
      await plugin.endActivity({ activityId: activeActivityId || '' });
    } catch {}
  }
  activeActivityId = null;
  return { ok: true };
}

export function syncTripToIsland(tr) {
  const computed = computeTripIslandState(tr, getLastUserLocation());
  if (typeof window !== 'undefined' && typeof window.__tpIsland?.bindTrip === 'function' && tr) {
    try {
      const boundState = window.__tpIsland.bindTrip(tr);
      // Let the web pill own tab-aware mode (e.g. Expenses balance summary); push derived state to native ActivityKit only
      return pushToNativeActivity(boundState && typeof boundState === 'object' ? { ...computed, ...boundState } : computed);
    } catch {}
  }
  return updateTripActivity(computed);
}

function wireAutoSync() {
  if (typeof window === 'undefined' || window.__tpIslandBridgeWired) return;
  window.__tpIslandBridgeWired = true;

  const refreshFromActiveTrip = () => {
    const tr = typeof window.trip === 'function' ? window.trip() : null;
    if (tr) syncTripToIsland(tr);
  };

  window.addEventListener('tp:trip-updated', refreshFromActiveTrip);
  window.addEventListener('tp:route-change', refreshFromActiveTrip);
  window.addEventListener('tp:island-native-sync', (ev) => {
    if (ev?.detail) pushToNativeActivity(ev.detail);
  });

  const onScanEvent = (ev) => {
    const d = ev?.detail || {};
    if (d.label) pulseActivity(d.label, d.tone || 'info');
    if (d.status === 'done' || d.status === 'error') {
      setTimeout(refreshFromActiveTrip, 1800);
    }
  };
  window.addEventListener('tp:scan-progress', onScanEvent);
  window.addEventListener('tp:receipt-scan', onScanEvent);
}

if (typeof window !== 'undefined') {
  const api = {
    startTripActivity,
    updateTripActivity,
    pushToNativeActivity,
    pulseActivity,
    endTripActivity,
    syncTripToIsland,
    computeTripIslandState,
    isDynamicIslandNativeAvailable
  };
  window.__tpDynamicIslandBridge = api;
  window.__tpNativeIsland = {
    sync: pushToNativeActivity,
    start: pushToNativeActivity,
    end: endTripActivity,
    pulse: (label, tone) => {
      if (lastState && isDynamicIslandNativeAvailable()) {
        pushToNativeActivity({ ...lastState, scan: { status: tone || 'info', label: String(label || '') }, updatedAt: Date.now() }).catch(() => {});
      }
    }
  };
  wireAutoSync();
}
