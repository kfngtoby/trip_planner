// Unified One-Handed iOS 18 Gesture Layer (Zero Android FAB Overlay)
// - Swipe-left Delete (w/ Undo) & swipe-right Quick Edit on Trip cards & Day stop cards
// - Horizontal swipe on Bottom Tab Bar to switch between Overview, Days, and Expenses (never hijacks iOS edge back gesture)
// - Pull-down drag handle on <dialog id="sheet"> bottom sheets for one-thumb dismissal
// - Single shared XSS-safe Undo Toast bar (used across Trips, Stops, and Expenses)
// - Native Capacitor Haptics integration (via triggerHaptic)
import { triggerHaptic } from '../ios/capacitor-bridge.js';

const TAB_ORDER = ['map', 'days', 'expenses'];

function getRouteContext() {
  if (typeof window.__tpApp?.getCurrent === 'function') {
    const c = window.__tpApp.getCurrent();
    if (c) return c;
  }
  const [, view, id, tab] = (location.hash || '').split('/');
  if (view === 'trip' && id) {
    return { tripId: id, tab: TAB_ORDER.includes(tab) ? tab : 'map' };
  }
  return { tripId: null, tab: 'map' };
}

function getActiveTrip() {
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

function switchTab(nextTab) {
  if (!TAB_ORDER.includes(nextTab)) return;
  triggerHaptic('light');
  if (typeof window.__tpApp?.switchTab === 'function') {
    window.__tpApp.switchTab(nextTab);
    return;
  }
  const ctx = getRouteContext();
  if (!ctx.tripId) return;
  const target = `#/trip/${ctx.tripId}/${nextTab}`;
  if (typeof window.go === 'function') window.go(target);
  else location.hash = target;
}

/* ==========================================================================
   Shared XSS-safe Undo Toast Bar (Unified across Home, Days, and Expenses)
   ========================================================================== */
let undoTimer = 0;

export function showUndoBar(message, onUndo, onCommit, durationMs = 4500) {
  clearTimeout(undoTimer);
  let bar = document.getElementById('tp-gesture-undo');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'tp-gesture-undo';
    bar.className = 'tp-undo-bar';
    bar.setAttribute('role', 'status');
    bar.setAttribute('aria-live', 'polite');
    document.body.appendChild(bar);
  }
  const label = document.createElement('span');
  label.textContent = message;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = ((typeof language !== 'undefined' && language === 'zh') || document.documentElement.lang.startsWith('zh')) ? '復原' : 'Undo';
  btn.addEventListener('click', () => {
    clearTimeout(undoTimer);
    bar.remove();
    onUndo?.();
  });

  bar.replaceChildren(label, btn);
  undoTimer = setTimeout(() => {
    bar.remove();
    onCommit?.();
  }, durationMs);
}

/* ==========================================================================
   A. Unified Swipe Actions (Swipe-Left Delete w/ Undo, Swipe-Right Quick Edit)
      Works on Home .trip-row AND Days .compact-stop / .stop
   ========================================================================== */
let suppressClickUntil = 0;
let swipePillEl = null;

function ensureSwipePill() {
  if (!swipePillEl) {
    swipePillEl = document.createElement('div');
    swipePillEl.className = 'tp-swipe-pill';
    swipePillEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(swipePillEl);
  }
  return swipePillEl;
}

function hideSwipePill() {
  if (swipePillEl) swipePillEl.classList.remove('is-visible');
}

function extractTripId(row) {
  const menuBtn = row.querySelector('[data-trip-menu]');
  if (menuBtn?.dataset?.tripMenu) return menuBtn.dataset.tripMenu;
  const link = row.querySelector('a.trip-link');
  const href = link?.getAttribute('href') || '';
  const m = href.match(/^#\/trip\/([^/]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

function extractStopIds(row) {
  const holder = row.matches('[data-stop]')
    ? row
    : row.querySelector('[data-stop]') || row.closest('[data-stop-li]');
  const raw = holder?.dataset?.stop || holder?.dataset?.stopLi || '';
  if (!raw.includes('|')) return null;
  const [dayId, itemId] = raw.split('|');
  return dayId && itemId ? { dayId, itemId } : null;
}

function isLockedTrip(tr) {
  return Boolean(tr && tr.locked);
}

function warnTripLocked() {
  const zh = (typeof language !== 'undefined' && language === 'zh') || document.documentElement.lang.startsWith('zh');
  window.toast?.(zh ? '行程已鎖定（只讀模式），請先解鎖編輯。' : 'Trip is locked (read-only). Unlock editing first.');
}

function editTripById(tripId) {
  if (!tripId) return;
  const tr = window.getTrip?.(tripId);
  if (isLockedTrip(tr)) { warnTripLocked(); return; }
  if (typeof window.__tpApp?.editTrip === 'function') {
    window.__tpApp.editTrip(tripId);
    return;
  }
  if (tr && typeof window.tripForm === 'function') window.tripForm(tr);
}

function deleteTripWithUndo(tripId) {
  if (!tripId) return;
  const tr = window.getTrip?.(tripId);
  if (isLockedTrip(tr)) { warnTripLocked(); return; }
  if (typeof window.__tpApp?.deleteTripWithUndo === 'function') {
    window.__tpApp.deleteTripWithUndo(tripId);
    return;
  }
  const trips = window.db?.trips;
  if (!Array.isArray(trips)) return;
  const idx = trips.findIndex((t) => t.id === tripId);
  if (idx < 0) return;
  const [removed] = trips.splice(idx, 1);
  window.saveDb?.();
  window.renderHome?.();
  const zh = (typeof language !== 'undefined' && language === 'zh') || document.documentElement.lang.startsWith('zh');
  const name = (typeof window.L === 'function' ? window.L(removed, 'name') : removed.name) || removed.name;
  showUndoBar(zh ? `已刪除「${name}」` : `Removed "${name}"`, () => {
    trips.splice(idx, 0, removed);
    window.saveDb?.();
    window.renderHome?.();
  });
}

function editStopByIds(dayId, itemId) {
  if (!dayId || !itemId) return;
  if (isLockedTrip(getActiveTrip())) { warnTripLocked(); return; }
  if (typeof window.__tpApp?.editStop === 'function') {
    window.__tpApp.editStop(dayId, itemId);
    return;
  }
  if (typeof window.itemForm === 'function') window.itemForm(dayId, itemId);
}

function deleteStopWithUndo(dayId, itemId) {
  if (!dayId || !itemId) return;
  if (isLockedTrip(getActiveTrip())) { warnTripLocked(); return; }
  if (typeof window.__tpApp?.deleteStopWithUndo === 'function') {
    window.__tpApp.deleteStopWithUndo(dayId, itemId);
    return;
  }
  const tr = getActiveTrip();
  const day = tr?.days?.find((d) => d.id === dayId);
  if (!day) return;
  const idx = day.items.findIndex((it) => it.id === itemId);
  if (idx < 0) return;
  const [removed] = day.items.splice(idx, 1);
  window.saveDb?.();
  window.renderDaysTab?.();
  const zh = (typeof language !== 'undefined' && language === 'zh') || document.documentElement.lang.startsWith('zh');
  const title = (typeof window.L === 'function' ? window.L(removed, 'title') : removed.title) || (zh ? '停留點' : 'stop');
  showUndoBar(zh ? `已刪除「${title}」` : `Removed "${title}"`, () => {
    day.items.splice(idx, 0, removed);
    window.saveDb?.();
    window.renderDaysTab?.();
  });
}

function wireUnifiedRowSwipes() {
  let state = null;

  document.addEventListener('click', (e) => {
    if (Date.now() < suppressClickUntil) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);

  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    if (e.target.closest('input,select,textarea,.drag-handle,.exp-row,#map,dialog')) return;
    if (document.querySelector('.event-dragging,.dragging')) return;

    const tripRow = e.target.closest('.trip-row');
    const stopCard = !tripRow ? e.target.closest('.stop-event-card, .stop-in:not(.split-stop)') : null;
    const target = tripRow || stopCard;
    if (!target) return;

    const kind = tripRow ? 'trip' : 'stop';
    const meta = kind === 'trip'
      ? { tripId: extractTripId(tripRow) }
      : extractStopIds(stopCard.closest('.compact-stop, .stop') || stopCard);
    if (kind === 'trip' && !meta.tripId) return;
    if (kind === 'stop' && !meta) return;

    state = {
      kind,
      target,
      meta,
      startX: e.touches[0].clientX,
      startY: e.touches[0].clientY,
      dx: 0,
      locked: false,
      crossed: false
    };
    target.classList.add('tp-swipe-target');
    target.style.transition = 'none';
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!state || e.touches.length !== 1) return;
    if (state.target.classList.contains('event-dragging')) {
      state = null;
      hideSwipePill();
      return;
    }
    const curX = e.touches[0].clientX - state.startX;
    const curY = e.touches[0].clientY - state.startY;
    if (!state.locked) {
      if (Math.abs(curY) > Math.abs(curX) && Math.abs(curY) > 10) {
        state.target.style.transform = '';
        state = null;
        return;
      }
      if (Math.abs(curX) > 14 && Math.abs(curX) > Math.abs(curY) * 1.25) {
        state.locked = true;
      } else {
        return;
      }
    }

    const dx = Math.max(-112, Math.min(112, curX));
    state.dx = dx;
    state.target.style.transform = `translate3d(${dx}px, 0, 0)`;

    const isDel = dx <= -52;
    const isEdit = dx >= 52;
    state.target.classList.toggle('tp-swipe-active-del', isDel);
    state.target.classList.toggle('tp-swipe-active-edit', isEdit);

    if ((isDel || isEdit) && !state.crossed) {
      state.crossed = true;
      triggerHaptic('light');
    } else if (!isDel && !isEdit) {
      state.crossed = false;
    }

    if (isDel || isEdit) {
      const pill = ensureSwipePill();
      const rect = state.target.getBoundingClientRect();
      const zh = (typeof language !== 'undefined' && language === 'zh') || document.documentElement.lang.startsWith('zh');
      pill.dataset.intent = isDel ? 'delete' : 'edit';
      pill.textContent = isDel ? (zh ? '刪除' : 'Delete') : (zh ? '快速編輯' : 'Quick edit');
      pill.style.top = `${Math.max(56, rect.top + rect.height / 2 - 17)}px`;
      if (isDel) {
        pill.style.right = '18px';
        pill.style.left = 'auto';
      } else {
        pill.style.left = '18px';
        pill.style.right = 'auto';
      }
      pill.classList.add('is-visible');
    } else {
      hideSwipePill();
    }
  }, { passive: true });

  const finishSwipe = () => {
    if (!state) return;
    const { kind, target, meta, dx, locked } = state;
    state = null;
    hideSwipePill();
    target.classList.remove('tp-swipe-active-del', 'tp-swipe-active-edit');
    target.style.transition = 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)';
    target.style.transform = 'translate3d(0, 0, 0)';
    if (!locked) return;
    suppressClickUntil = Date.now() + 340;

    if (dx <= -74) {
      triggerHaptic('medium');
      if (kind === 'trip') deleteTripWithUndo(meta.tripId);
      else deleteStopWithUndo(meta.dayId, meta.itemId);
    } else if (dx >= 74) {
      triggerHaptic('light');
      if (kind === 'trip') editTripById(meta.tripId);
      else editStopByIds(meta.dayId, meta.itemId);
    }
  };

  document.addEventListener('touchend', finishSwipe, { passive: true });
  document.addEventListener('touchcancel', finishSwipe, { passive: true });
}

/* ==========================================================================
   B. Horizontal Tab Glide (Strictly on Bottom .tabbar — preserves OS edge back swipe)
   ========================================================================== */
function wireHorizontalTabGlide() {
  let track = null;

  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const ctx = getRouteContext();
    if (!ctx.tripId) return;
    if (document.querySelector('dialog[open]')) return;
    if (!e.target.closest('.tabbar')) return;

    const t = e.touches[0];
    track = {
      x0: t.clientX,
      y0: t.clientY,
      tab: ctx.tab
    };
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    if (!track || !e.changedTouches.length) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - track.x0;
    const dy = t.clientY - track.y0;
    const curIdx = TAB_ORDER.indexOf(track.tab);
    track = null;

    if (curIdx < 0 || Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(dy) * 1.45) return;
    const nextIdx = dx < 0 ? curIdx + 1 : curIdx - 1;
    if (nextIdx >= 0 && nextIdx < TAB_ORDER.length) {
      switchTab(TAB_ORDER[nextIdx]);
    }
  }, { passive: true });
}

/* ==========================================================================
   C. Pull-Down Sheet Dismiss on <dialog id="sheet"> & Pro Paywall
   ========================================================================== */
function attachSheetPullDismiss(dialogEl, headSelector, bodySelector, closeFn) {
  if (!dialogEl || dialogEl.dataset.tpPullWired) return;
  dialogEl.dataset.tpPullWired = '1';

  let drag = null;

  dialogEl.addEventListener('touchstart', (e) => {
    if (!dialogEl.open || e.touches.length !== 1) return;
    const inHead = Boolean(e.target.closest(headSelector));
    const isMapSheet = Boolean(dialogEl.querySelector('.discover, .disc-map, .maplibregl-map'));
    const bodyEl = dialogEl.querySelector(bodySelector);
    const atBodyTop = !isMapSheet && bodyEl && e.target.closest(bodySelector) && bodyEl.scrollTop <= 1;
    if (!inHead && !atBodyTop) return;
    if (e.target.closest('button,input,select,textarea,a,canvas,.disc-map,.maplibregl-map,.fn-deck,.disc-chips,.dest-chips,[data-no-sheet-dismiss]')) return;

    drag = {
      y0: e.touches[0].clientY,
      x0: e.touches[0].clientX,
      t0: Date.now(),
      dy: 0,
      active: false,
      inHead
    };
  }, { passive: true });

  dialogEl.addEventListener('touchmove', (e) => {
    if (!drag || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - drag.y0;
    const dx = e.touches[0].clientX - drag.x0;
    if (!drag.active) {
      if (dy < 8 || (!drag.inHead && Math.abs(dx) > dy)) {
        if (dy < -8) drag = null;
        return;
      }
      drag.active = true;
      dialogEl.classList.add('tp-sheet-dragging');
    }
    if (dy > 0) {
      e.preventDefault();
      drag.dy = dy;
      dialogEl.style.transform = `translate3d(0, ${Math.min(dy, 420)}px, 0)`;
    }
  }, { passive: false });

  const endDrag = () => {
    if (!drag) return;
    const { dy, t0, active } = drag;
    drag = null;
    dialogEl.classList.remove('tp-sheet-dragging');
    if (!active) return;

    const dt = Math.max(16, Date.now() - t0);
    const velocity = dy / dt;
    dialogEl.classList.add('tp-sheet-settling');

    if (dy > 96 || velocity > 0.55) {
      triggerHaptic('light');
      dialogEl.style.transform = 'translate3d(0, 100%, 0)';
      setTimeout(() => {
        dialogEl.classList.remove('tp-sheet-settling');
        dialogEl.style.transform = '';
        closeFn();
      }, 170);
    } else {
      dialogEl.style.transform = 'translate3d(0, 0, 0)';
      setTimeout(() => {
        dialogEl.classList.remove('tp-sheet-settling');
        dialogEl.style.transform = '';
      }, 200);
    }
  };

  dialogEl.addEventListener('touchend', endDrag, { passive: true });
  dialogEl.addEventListener('touchcancel', endDrag, { passive: true });
}

let initialized = false;

export function initOneHandedGestures() {
  if (initialized) return;
  initialized = true;

  // Ensure no legacy Android FAB overlay remains
  document.getElementById('tp-fab-dock')?.remove();

  wireUnifiedRowSwipes();
  wireHorizontalTabGlide();

  const sheet = document.getElementById('sheet');
  if (sheet) {
    attachSheetPullDismiss(sheet, '.sheet-head', '#sheet-body', () => {
      if (typeof window.closeSheet === 'function') window.closeSheet();
      else if (sheet.open) sheet.close();
    });
  }

  window.__tpGestures = {
    attachSheetPullDismiss,
    showUndoBar,
    openFab: () => {},
    closeFab: () => {},
    setThumbSide: () => {}
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(initOneHandedGestures, 0));
} else {
  setTimeout(initOneHandedGestures, 0);
}
