// Unified One-Handed iOS 17+/18 Gesture Layer & Thumb-Zone Quick Action Dial
// - Swipe-left Delete (w/ Undo) & swipe-right Quick Edit on Trip cards & Day stop cards
// - Horizontal tab-bar / screen-edge swipe to glide between Overview, Days, and Expenses
// - Pull-down drag handle on <dialog id="sheet"> bottom sheets for one-thumb dismissal
// - Floating thumb-zone Quick Action Dial (FAB) with left/right thumb ergonomics
// 100% XSS-safe DOM construction (zero innerHTML).

const SVG_NS = 'http://www.w3.org/2000/svg';
const THUMB_SIDE_KEY = 'tp_fab_side_v1';
const TAB_ORDER = ['map', 'days', 'expenses'];

function makeSvg(paths, size = 18) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.1');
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

const FAB_ICONS = {
  plus: () => makeSvg([{ attrs: { d: 'M12 5v14M5 12h14' } }], 24),
  stop: () => makeSvg([
    { attrs: { d: 'M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10z' } },
    { attrs: { d: 'M12 8v6M9 11h6' } }
  ], 17),
  scan: () => makeSvg([
    { attrs: { d: 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M4 16v2a2 2 0 0 0 2 2h2M16 20h2a2 2 0 0 0 2-2v-2' } },
    { attrs: { d: 'M7 12h10' } }
  ], 17),
  nearby: () => makeSvg([
    { tag: 'circle', attrs: { cx: 12, cy: 12, r: 9 } },
    { attrs: { d: 'M15.6 8.4 13.8 13.8 8.4 15.6 10.2 10.2 15.6 8.4z' } }
  ], 17),
  pro: () => makeSvg([
    { attrs: { d: 'M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3z' } }
  ], 17),
  importIcon: () => makeSvg([
    { attrs: { d: 'M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2' } }
  ], 17)
};

function haptic(ms = 10) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Ignore on browsers without Vibration API
  }
}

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
  haptic(8);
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
   Shared XSS-safe Undo Toast Bar
   ========================================================================== */
let undoTimer = 0;

function showUndoBar(message, onUndo) {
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
  btn.textContent = 'Undo';
  btn.addEventListener('click', () => {
    clearTimeout(undoTimer);
    bar.remove();
    onUndo?.();
  });

  bar.replaceChildren(label, btn);
  undoTimer = setTimeout(() => {
    bar.remove();
  }, 5000);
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
  window.toast?.('Trip is locked (read-only). Unlock editing first.');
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
  window.__tpIsland?.pulse?.(`Removed ${removed.name}`, 'warn');
  showUndoBar(`Removed "${removed.name}"`, () => {
    trips.splice(idx, 0, removed);
    window.saveDb?.();
    window.renderHome?.();
    window.__tpIsland?.pulse?.('Trip restored', 'success');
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
  if (typeof window.removeItem === 'function') {
    window.removeItem(dayId, itemId);
    window.__tpIsland?.pulse?.('Stop removed', 'warn');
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
  showUndoBar(`Removed "${removed.title || 'stop'}"`, () => {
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
      haptic(10);
    } else if (!isDel && !isEdit) {
      state.crossed = false;
    }

    if (isDel || isEdit) {
      const pill = ensureSwipePill();
      const rect = state.target.getBoundingClientRect();
      pill.dataset.intent = isDel ? 'delete' : 'edit';
      pill.textContent = isDel ? 'Delete' : 'Quick edit';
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
      haptic(14);
      if (kind === 'trip') deleteTripWithUndo(meta.tripId);
      else deleteStopWithUndo(meta.dayId, meta.itemId);
    } else if (dx >= 74) {
      haptic(12);
      if (kind === 'trip') editTripById(meta.tripId);
      else editStopByIds(meta.dayId, meta.itemId);
    }
  };

  document.addEventListener('touchend', finishSwipe, { passive: true });
  document.addEventListener('touchcancel', finishSwipe, { passive: true });
}

/* ==========================================================================
   B. Horizontal Tab Glide (Swipe on Bottom Tab Bar or Screen Edges)
   ========================================================================== */
function wireHorizontalTabGlide() {
  let track = null;

  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const ctx = getRouteContext();
    if (!ctx.tripId) return;
    if (document.querySelector('dialog[open]')) return;

    const t = e.touches[0];
    const onTabbar = Boolean(e.target.closest('.tabbar'));
    const nearEdge = (t.clientX <= 26 || t.clientX >= window.innerWidth - 26)
      && !e.target.closest('#map,.day-chips,.days-ticks,.map-ctrls,.week-tabs,input,select,textarea');
    if (!onTabbar && !nearEdge) return;

    track = {
      x0: t.clientX,
      y0: t.clientY,
      tab: ctx.tab,
      onTabbar
    };
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    if (!track || !e.changedTouches.length) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - track.x0;
    const dy = t.clientY - track.y0;
    const minDist = track.onTabbar ? 46 : 64;
    const curIdx = TAB_ORDER.indexOf(track.tab);
    track = null;

    if (curIdx < 0 || Math.abs(dx) < minDist || Math.abs(dx) < Math.abs(dy) * 1.45) return;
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
    const bodyEl = dialogEl.querySelector(bodySelector);
    const atBodyTop = bodyEl && e.target.closest(bodySelector) && bodyEl.scrollTop <= 1;
    if (!inHead && !atBodyTop) return;
    if (e.target.closest('button,input,select,textarea,a')) return;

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
      haptic(8);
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

/* ==========================================================================
   D. Floating Thumb-Zone Quick Action Dial (FAB)
   ========================================================================== */
let fabDock = null;
let fabScrim = null;
let fabOpen = false;

function getThumbSide() {
  try {
    return localStorage.getItem(THUMB_SIDE_KEY) === 'left' ? 'left' : 'right';
  } catch {
    return 'right';
  }
}

function setThumbSide(side) {
  try {
    localStorage.setItem(THUMB_SIDE_KEY, side === 'left' ? 'left' : 'right');
  } catch {
    // Ignore storage error
  }
  renderFab();
}

function closeFab() {
  if (!fabOpen) return;
  fabOpen = false;
  renderFab();
}

function toggleFab() {
  haptic(10);
  fabOpen = !fabOpen;
  renderFab();
}

function makeFabAction(label, iconFn, onClick, isPro = false) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `tp-fab-item${isPro ? ' is-pro' : ''}`;
  btn.appendChild(iconFn());
  const span = document.createElement('span');
  span.textContent = label;
  btn.appendChild(span);
  btn.addEventListener('click', () => {
    haptic(10);
    closeFab();
    onClick();
  });
  return btn;
}

function openPaywallSafe(source) {
  if (typeof window.__tpEntitlements?.openPaywall === 'function') {
    window.__tpEntitlements.openPaywall(source);
  } else if (typeof window.__tpOpenPaywall === 'function') {
    window.__tpOpenPaywall(source);
  } else {
    window.dispatchEvent(new CustomEvent('tp:open-paywall', { detail: { feature: source } }));
  }
}

function renderFab() {
  if (!fabDock) return;

  const ctx = getRouteContext();
  const isTrip = Boolean(ctx.tripId);
  const side = getThumbSide();
  const anyDialogOpen = Boolean(document.querySelector('dialog[open]'));

  fabDock.hidden = anyDialogOpen;
  fabDock.classList.toggle('is-open', fabOpen);
  fabDock.classList.toggle('is-left', side === 'left');
  fabDock.classList.toggle('tp-fab-home', !isTrip);
  fabDock.classList.toggle('tp-fab-map', isTrip && ctx.tab === 'map');
  fabDock.classList.toggle('tp-fab-raised', isTrip && ctx.tab === 'expenses');

  if (fabOpen && !anyDialogOpen) {
    if (!fabScrim) {
      fabScrim = document.createElement('div');
      fabScrim.className = 'tp-fab-scrim';
      fabScrim.addEventListener('click', closeFab);
      document.body.appendChild(fabScrim);
    }
  } else if (fabScrim) {
    fabScrim.remove();
    fabScrim = null;
  }

  const children = [];

  if (fabOpen) {
    const menu = document.createElement('div');
    menu.className = 'tp-fab-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'One-handed quick actions');

    const proActive = Boolean(window.__tpEntitlements?.isPro?.());
    const proLabel = proActive ? 'Pro active' : 'Trip Pro';

    if (isTrip) {
      menu.append(
        makeFabAction('Add stop', FAB_ICONS.stop, () => {
          if (typeof window.__tpApp?.openAddStop === 'function') {
            window.__tpApp.openAddStop();
            return;
          }
          const tr = getActiveTrip();
          const dayId = tr?.days?.[0]?.id;
          if (dayId && typeof window.itemForm === 'function') window.itemForm(dayId);
        }),
        makeFabAction('Scan receipt', FAB_ICONS.scan, () => {
          if (typeof window.__tpApp?.openQuickScan === 'function') {
            window.__tpApp.openQuickScan();
            return;
          }
          if (typeof window.expenseForm === 'function') {
            window.expenseForm();
            setTimeout(() => document.getElementById('rc-file')?.click(), 80);
          }
        }),
        makeFabAction('Find nearby', FAB_ICONS.nearby, () => {
          if (typeof window.__tpApp?.openFindNearby === 'function') {
            window.__tpApp.openFindNearby();
            return;
          }
          const tr = getActiveTrip();
          if (tr && typeof window.discover === 'function') {
            window.discover(tr, tr.days?.[0]?.id || '', 'food');
          }
        }),
        makeFabAction(proLabel, FAB_ICONS.pro, () => openPaywallSafe('fab'), !proActive)
      );
    } else {
      menu.append(
        makeFabAction('New trip', FAB_ICONS.stop, () => {
          if (typeof window.tripForm === 'function') window.tripForm();
        }),
        makeFabAction('Import backup', FAB_ICONS.importIcon, () => {
          document.getElementById('import-file')?.click();
        }),
        makeFabAction(proLabel, FAB_ICONS.pro, () => openPaywallSafe('home_fab'), !proActive)
      );
    }

    const handBtn = document.createElement('button');
    handBtn.type = 'button';
    handBtn.className = 'tp-fab-hand';
    handBtn.textContent = side === 'right' ? 'Move to left thumb' : 'Move to right thumb';
    handBtn.addEventListener('click', () => {
      haptic(8);
      setThumbSide(side === 'right' ? 'left' : 'right');
    });
    menu.appendChild(handBtn);
    children.push(menu);
  }

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.id = 'tp-fab-trigger';
  trigger.className = 'tp-fab-trigger';
  trigger.setAttribute('aria-expanded', String(fabOpen));
  trigger.setAttribute('aria-label', fabOpen ? 'Close quick actions' : 'Open one-handed quick actions');
  trigger.appendChild(FAB_ICONS.plus());
  trigger.addEventListener('click', toggleFab);
  children.push(trigger);

  fabDock.replaceChildren(...children);
}

let initialized = false;

export function initOneHandedGestures() {
  if (initialized) return;
  initialized = true;

  wireUnifiedRowSwipes();
  wireHorizontalTabGlide();

  const sheet = document.getElementById('sheet');
  if (sheet) {
    attachSheetPullDismiss(sheet, '.sheet-head', '#sheet-body', () => {
      if (typeof window.closeSheet === 'function') window.closeSheet();
      else if (sheet.open) sheet.close();
    });
    const observer = new MutationObserver(() => {
      if (sheet.open && fabOpen) closeFab();
      renderFab();
    });
    observer.observe(sheet, { attributes: true, attributeFilter: ['open'] });
  }

  fabDock = document.getElementById('tp-fab-dock');
  if (!fabDock) {
    fabDock = document.createElement('div');
    fabDock.id = 'tp-fab-dock';
    fabDock.className = 'tp-fab-dock';
    document.body.appendChild(fabDock);
  }

  const syncFab = () => {
    fabOpen = false;
    renderFab();
  };

  window.addEventListener('hashchange', () => setTimeout(syncFab, 30));
  window.addEventListener('tp:route-change', syncFab);
  window.addEventListener('tp:entitlement-change', renderFab);
  window.addEventListener('tp:paywall-toggle', renderFab);
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && fabOpen) closeFab();
  });

  window.__tpGestures = {
    attachSheetPullDismiss,
    openFab: () => { fabOpen = true; renderFab(); },
    closeFab,
    setThumbSide
  };

  setTimeout(renderFab, 50);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(initOneHandedGestures, 0));
} else {
  setTimeout(initOneHandedGestures, 0);
}
