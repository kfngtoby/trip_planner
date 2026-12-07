/* Overview <-> Days Pin Consistency Engine.
   Single Source of Truth: day.items[].spotId drives spot.days[] deterministically.
   Zero DOM dependencies so this module can run identically in browser and Node tests. */

const genId = (prefix) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/**
 * Computes an ordered map of spotId -> array of dayIds strictly from day.items[].spotId.
 * Preserves the trip's chronological day order.
 */
export function computeSpotDayMap(tr) {
  const map = new Map();
  if (!tr || !Array.isArray(tr.days)) return map;
  const spotIds = new Set(Array.isArray(tr.spots) ? tr.spots.map((s) => s?.id).filter(Boolean) : []);

  for (const day of tr.days) {
    if (!day || !day.id || !Array.isArray(day.items)) continue;
    for (const item of day.items) {
      const sid = item?.spotId;
      if (!sid || !spotIds.has(sid)) continue;
      let list = map.get(sid);
      if (!list) {
        list = [];
        map.set(sid, list);
      }
      if (!list.includes(day.id)) list.push(day.id);
    }
  }
  return map;
}

/**
 * Reconciles a trip so spot.days[] is strictly derived from day.items[].spotId.
 * - Clears dangling item.spotId links whose spot no longer exists.
 * - Sets spot.days to the exact ordered list of day IDs referencing that spot.
 * - Unmarks spot.backup when a spot is actively scheduled in any day.
 * Returns { changed, stats }.
 */
export function reconcileTripPins(tr) {
  const stats = {
    spotsUpdated: 0,
    danglingItemLinksCleared: 0,
    totalLinkedSpots: 0
  };
  if (!tr || typeof tr !== 'object') return { changed: false, stats };

  if (!Array.isArray(tr.days)) tr.days = [];
  if (!Array.isArray(tr.spots)) tr.spots = [];

  let changed = false;
  const validSpotIds = new Set();
  for (const s of tr.spots) {
    if (s && typeof s.id === 'string' && s.id) validSpotIds.add(s.id);
  }

  // 1. Clean dangling item.spotId references
  for (const day of tr.days) {
    if (!day || !Array.isArray(day.items)) continue;
    for (const item of day.items) {
      if (item && item.spotId && !validSpotIds.has(item.spotId)) {
        item.spotId = '';
        stats.danglingItemLinksCleared++;
        changed = true;
      }
    }
  }

  // 2. Compute authoritative spotId -> dayIds[] map from day.items[]
  const spotDayMap = computeSpotDayMap(tr);

  // 3. Synchronize every spot.days[]
  for (const spot of tr.spots) {
    if (!spot || !spot.id) continue;
    const expected = spotDayMap.get(spot.id) || [];
    const current = Array.isArray(spot.days) ? spot.days : [];
    const same = current.length === expected.length && current.every((id, idx) => id === expected[idx]);
    if (!same) {
      spot.days = [...expected];
      stats.spotsUpdated++;
      changed = true;
    }
    if (expected.length > 0) {
      stats.totalLinkedSpots++;
      if (spot.backup) {
        spot.backup = false;
        changed = true;
      }
    }
  }

  return { changed, stats };
}

/**
 * Synchronizes an Overview pin's edited day assignments back into day.items[],
 * then reconciles the trip so Overview and Days stay 100% consistent.
 * - Newly checked days get a linked stop referencing spotId.
 * - Unchecked days have stops linked to spotId removed (or unlinked if unlinkOnly=true).
 */
export function syncOverviewSpotDaysEdit(tr, spotId, nextDayIds, opts = {}) {
  if (!tr || !spotId || !Array.isArray(tr.days) || !Array.isArray(tr.spots)) {
    return { added: 0, removed: 0, unlinked: 0, reconciled: { changed: false } };
  }
  const spot = tr.spots.find((s) => s.id === spotId);
  if (!spot) return { added: 0, removed: 0, unlinked: 0, reconciled: { changed: false } };

  const validDayIds = new Set(tr.days.map((d) => d.id));
  const wanted = new Set((Array.isArray(nextDayIds) ? nextDayIds : []).filter((id) => validDayIds.has(id)));
  const unlinkOnly = Boolean(opts.unlinkOnly);

  let added = 0;
  let removed = 0;
  let unlinked = 0;

  for (const day of tr.days) {
    if (!Array.isArray(day.items)) day.items = [];
    const hasLink = day.items.some((it) => it && it.spotId === spotId);
    const shouldHave = wanted.has(day.id);

    if (shouldHave && !hasLink) {
      day.items.push({
        id: opts.idFactory ? opts.idFactory('i') : genId('i'),
        time: '',
        title: spot.name || 'Stop',
        note: spot.note || '',
        spotId: spot.id
      });
      added++;
    } else if (!shouldHave && hasLink) {
      if (unlinkOnly) {
        for (const it of day.items) {
          if (it && it.spotId === spotId) {
            it.spotId = '';
            unlinked++;
          }
        }
      } else {
        const before = day.items.length;
        day.items = day.items.filter((it) => !it || it.spotId !== spotId);
        removed += before - day.items.length;
      }
    }
  }

  const reconciled = reconcileTripPins(tr);
  return { added, removed, unlinked, reconciled };
}

/**
 * Moves a stop from one day to another and immediately updates spot.days[] via reconcileTripPins.
 */
export function moveStopToDay(tr, fromDayId, itemId, toDayId) {
  if (!tr || !Array.isArray(tr.days)) return false;
  const fromDay = tr.days.find((d) => d.id === fromDayId);
  const toDay = tr.days.find((d) => d.id === toDayId);
  if (!fromDay || !toDay || !Array.isArray(fromDay.items)) return false;

  const idx = fromDay.items.findIndex((it) => it.id === itemId);
  if (idx < 0) return false;
  if (fromDay.id !== toDay.id) {
    const [item] = fromDay.items.splice(idx, 1);
    if (!Array.isArray(toDay.items)) toDay.items = [];
    toDay.items.push(item);
  }
  reconcileTripPins(tr);
  return true;
}

/**
 * Deletes a stop from a day and immediately prunes spot.days[] via reconcileTripPins.
 */
export function deleteStopAndSync(tr, dayId, itemId) {
  if (!tr || !Array.isArray(tr.days)) return null;
  const day = tr.days.find((d) => d.id === dayId);
  if (!day || !Array.isArray(day.items)) return null;
  const idx = day.items.findIndex((it) => it.id === itemId);
  if (idx < 0) return null;
  const [removed] = day.items.splice(idx, 1);
  reconcileTripPins(tr);
  return removed;
}

/**
 * Deletes a spot from Overview, clears referencing item.spotId fields, and reconciles.
 */
export function deleteSpotAndSync(tr, spotId) {
  if (!tr || !Array.isArray(tr.spots)) return null;
  const idx = tr.spots.findIndex((s) => s.id === spotId);
  if (idx < 0) return null;
  const [removed] = tr.spots.splice(idx, 1);
  reconcileTripPins(tr);
  return removed;
}

/**
 * Adds (or reuses) a spot and links it to a new stop on dayId, reconciling spot.days[] atomically.
 */
export function addSpotToDayAndSync(tr, dayId, spotData, itemOpts = {}) {
  if (!tr || !Array.isArray(tr.days) || !Array.isArray(tr.spots)) return null;
  const day = tr.days.find((d) => d.id === dayId) || tr.days[0];
  if (!day) return null;

  let spot = spotData?.id ? tr.spots.find((s) => s.id === spotData.id) : null;
  if (!spot) {
    spot = {
      id: spotData?.id || genId('p'),
      name: String(spotData?.name || 'Place').slice(0, 160),
      jp: String(spotData?.jp || '').slice(0, 160),
      city: String(spotData?.city || '').slice(0, 100),
      cat: spotData?.cat || 'sights',
      lat: Number.isFinite(Number(spotData?.lat)) ? Number(spotData.lat) : NaN,
      lon: Number.isFinite(Number(spotData?.lon)) ? Number(spotData.lon) : NaN,
      note: String(spotData?.note || '').slice(0, 1500),
      hours: String(spotData?.hours || '').slice(0, 160),
      link: String(spotData?.link || '').slice(0, 500),
      gmaps: String(spotData?.gmaps || '').slice(0, 500),
      days: [],
      backup: false
    };
    tr.spots.push(spot);
  } else {
    spot.backup = false;
  }

  const item = {
    id: itemOpts.id || genId('i'),
    time: String(itemOpts.time || '').slice(0, 40),
    title: String(itemOpts.title || spot.name).slice(0, 160),
    note: String(itemOpts.note ?? (spot.jp && spot.jp !== spot.name ? spot.jp : spot.note || '')).slice(0, 1500),
    spotId: spot.id
  };
  if (!Array.isArray(day.items)) day.items = [];
  day.items.push(item);

  reconcileTripPins(tr);
  return { spot, item, day };
}

export function reconcileDatabase(dbObj) {
  if (!dbObj || !Array.isArray(dbObj.trips)) return false;
  let anyChanged = false;
  for (const tr of dbObj.trips) {
    const res = reconcileTripPins(tr);
    if (res.changed) anyChanged = true;
  }
  return anyChanged;
}

if (typeof window !== 'undefined') {
  window.__tpPinSync = {
    computeSpotDayMap,
    reconcileTripPins,
    reconcileDatabase,
    syncOverviewSpotDaysEdit,
    moveStopToDay,
    deleteStopAndSync,
    deleteSpotAndSync,
    addSpotToDayAndSync
  };
}
