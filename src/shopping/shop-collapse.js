/* Collapsible 購物清單 (Shopping List) + Days scroll preservation:
   1. Days tab (#panel-days / #view): single top-level crisp SVG collapse arrow on each day's 購物清單 header
   2. Shopping tab (main[data-panel="shop"]): Days-tab-standard .toolbar + .text-btn "收起全部 / 展開全部" + per-group collapse
   3. Preserves Days tab scroll position across tab switches (guards against route()'s scrollTo(0,0) and horizontal day-pill scrolls) */

import './day-store-chips.js';
import './shop-day-memory.js';

const STORAGE_KEY = 'tp_shop_collapsed_v1';
const DAYS_SCROLL_KEY = 'tp_days_scroll_v1';

function isZhLang() {
  return (typeof window !== 'undefined' && window.language === 'zh') ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('tp_lang') === 'zh');
}

function loadCollapsed() {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

function saveCollapsed(set) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
  } catch {}
}

function ensureCollapseStyles() {
  if (document.getElementById('tp-shop-collapse-css')) return;
  const style = document.createElement('style');
  style.id = 'tp-shop-collapse-css';
  style.textContent = `
    .tp-shop-coll-head { cursor: pointer; user-select: none; -webkit-tap-highlight-color: transparent; }
    .tp-shop-coll-btn {
      display: inline-flex; align-items: center; justify-content: center;
      width: 32px; height: 28px; margin-left: 6px; padding: 0;
      border: none; border-radius: 8px;
      background: rgba(128, 128, 128, 0.14); color: inherit;
      cursor: pointer; vertical-align: middle; flex-shrink: 0;
      transition: background 0.15s ease;
    }
    .tp-shop-coll-btn:active { background: rgba(128, 128, 128, 0.24); }
    .tp-shop-coll-btn svg {
      width: 14px; height: 14px; display: block;
      transition: transform 0.18s ease;
    }
    .tp-shop-is-collapsed > .tp-shop-coll-head .tp-shop-coll-btn svg { transform: rotate(-90deg); }
    .tp-shop-is-collapsed > :not(.tp-shop-coll-head) { display: none !important; }
    .tp-shop-toolbar {
      display: flex; align-items: center; justify-content: space-between;
      gap: 8px; margin: 6px 0 8px; padding: 0 2px;
    }
  `;
  document.head.appendChild(style);
}

function makeChevronSvg() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2.2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const poly = document.createElementNS(ns, 'polyline');
  poly.setAttribute('points', '3.5 6 8 10.5 12.5 6');
  svg.appendChild(poly);
  return svg;
}

function wireCollapsibleBox(box, key, onChange) {
  if (!box || box.dataset.tpShopCollWired === key) return;
  const head = box.firstElementChild;
  if (!head || box.children.length < 2) return;

  box.dataset.tpShopCollWired = key;
  head.classList.add('tp-shop-coll-head');

  let btn = head.querySelector(':scope > .tp-shop-coll-btn, .tp-shop-coll-btn');
  if (!btn) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tp-shop-coll-btn';
    btn.setAttribute('aria-label', 'Toggle shopping list');
    btn.appendChild(makeChevronSvg());
    const titleTarget = head.querySelector('strong, h3, h4, span') || head;
    titleTarget.appendChild(btn);
  }

  const applyState = (isCollapsed) => {
    box.classList.toggle('tp-shop-is-collapsed', isCollapsed);
    btn.setAttribute('aria-expanded', String(!isCollapsed));
  };
  applyState(loadCollapsed().has(key));

  const toggle = () => {
    const set = loadCollapsed();
    const next = !set.has(key);
    if (next) set.add(key);
    else set.delete(key);
    saveCollapsed(set);
    applyState(next);
    onChange?.();
  };

  btn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    toggle();
  });
  head.addEventListener('click', (ev) => {
    if (ev.target.closest('button, a, input, select, textarea, label')) return;
    toggle();
  });
}

function keepOutermostOnly(elements) {
  const arr = [...elements];
  return arr.filter((el) => !arr.some((other) => other !== el && other.contains(el)));
}

function enhanceDaysShoppingBlocks() {
  const daysRoots = document.querySelectorAll('#panel-days, #view.view-days, .view-days, #view');
  if (!daysRoots.length) return;

  daysRoots.forEach((root) => {
    if (root.closest('main[data-panel="shop"]')) return;
    const candidates = new Set([
      ...root.querySelectorAll('.day-shop, .day-shopping, [data-day-shop]')
    ]);
    root.querySelectorAll('section, div').forEach((el) => {
      if (el.children.length < 2) return;
      if (el.closest('li') || el.closest('.shop-shell')) return;
      const headTxt = (el.firstElementChild?.textContent || '').trim();
      if (/^(🛍️?\s*)?(購物清單|必買|Shopping\s*list|To\s*buy)/i.test(headTxt)) {
        candidates.add(el);
      }
    });
    const topLevelBoxes = keepOutermostOnly(candidates);
    let idx = 0;
    topLevelBoxes.forEach((box) => {
      const dayEl = box.closest('[id^="day-"], [data-day-id], .day');
      const dayKey = dayEl?.dataset?.dayId || dayEl?.id || `day-${idx++}`;
      wireCollapsibleBox(box, `days:${dayKey}`);
    });
  });
}

function enhanceShoppingTabGroups() {
  const shopPanel = document.querySelector('main[data-panel="shop"]');
  if (!shopPanel) return;

  const groups = keepOutermostOnly(shopPanel.querySelectorAll('.shop-group, section.shop-sec'));
  if (!groups.length) return;

  const keys = groups.map((grp, i) => grp.dataset.shopGroup || grp.firstElementChild?.textContent?.trim() || `grp-${i}`);

  const syncToggleAllLabel = () => {
    const btn = shopPanel.querySelector('#tp-shop-toggle-all');
    if (!btn) return;
    const set = loadCollapsed();
    const allCollapsed = keys.every((k) => set.has(`shop:${k}`));
    const zh = isZhLang();
    const label = allCollapsed
      ? (zh ? '展開全部' : 'Expand all')
      : (zh ? '收起全部' : 'Collapse all');
    if (btn.textContent !== label) btn.textContent = label;
  };

  groups.forEach((grp, i) => {
    wireCollapsibleBox(grp, `shop:${keys[i]}`, syncToggleAllLabel);
  });

  const viewSeg = shopPanel.querySelector('.shop-view-seg');
  if (viewSeg && !shopPanel.querySelector('#tp-shop-toggle-all')) {
    const toolbar = document.createElement('div');
    toolbar.className = 'toolbar tp-shop-toolbar';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'tp-shop-toggle-all';
    btn.className = 'text-btn';
    btn.addEventListener('click', () => {
      const set = loadCollapsed();
      const allCollapsed = keys.every((k) => set.has(`shop:${k}`));
      const next = !allCollapsed;
      keys.forEach((k, i) => {
        const fullKey = `shop:${k}`;
        if (next) set.add(fullKey);
        else set.delete(fullKey);
        groups[i].classList.toggle('tp-shop-is-collapsed', next);
        const chevBtn = groups[i].querySelector('.tp-shop-coll-btn');
        if (chevBtn) chevBtn.setAttribute('aria-expanded', String(!next));
      });
      saveCollapsed(set);
      syncToggleAllLabel();
    });
    toolbar.appendChild(btn);
    viewSeg.insertAdjacentElement('afterend', toolbar);
  }
  syncToggleAllLabel();
}

/* Preserve Days tab scroll position across tab switches (never clobbered by route()'s scrollTo(0, 0) or horizontal pill scrolls) */
function installDaysScrollMemory() {
  if (window.__tpDaysScrollWired) return;
  window.__tpDaysScrollWired = true;

  let lastTripId = '';
  let lastTab = '';
  let ignoreScrollUntil = 0;

  const saveDaysScroll = (tripId) => {
    if (!tripId) return;
    const panel = document.getElementById('panel-days') || document.getElementById('view');
    const panelTop = panel ? panel.scrollTop : 0;
    const winTop = window.scrollY || 0;
    try {
      sessionStorage.setItem(`${DAYS_SCROLL_KEY}:${tripId}`, JSON.stringify({ panelTop, winTop }));
    } catch {}
  };

  const restoreDaysScroll = (tripId) => {
    if (!tripId) return;
    let saved = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(`${DAYS_SCROLL_KEY}:${tripId}`) || 'null');
    } catch {}
    if (!saved) return;
    ignoreScrollUntil = Date.now() + 300;
    const apply = () => {
      const panel = document.getElementById('panel-days') || document.getElementById('view');
      if (panel && saved.panelTop > 0) panel.scrollTop = saved.panelTop;
      if (saved.winTop > 0) window.scrollTo(0, saved.winTop);
    };
    requestAnimationFrame(() => {
      apply();
      setTimeout(apply, 60);
    });
  };

  const trackScroll = (ev) => {
    if (Date.now() < ignoreScrollUntil) return;
    const t = ev.target;
    const isMainScroll = t === document || t === window || t === document.documentElement || t === document.body || t?.id === 'panel-days' || t?.id === 'view';
    if (!isMainScroll) return;
    const [, view, id, tab] = (location.hash || '').split('/');
    if (view === 'trip' && id && tab === 'days') saveDaysScroll(id);
  };
  window.addEventListener('scroll', trackScroll, { passive: true, capture: true });

  window.addEventListener('tp:route-change', (ev) => {
    const detail = ev.detail || {};
    const { tripId, tab } = detail;
    if (tab === 'days' && tripId && lastTab !== 'days') {
      restoreDaysScroll(tripId);
    }
    lastTripId = tripId || '';
    lastTab = tab || '';
  });
}

function enhanceShoppingCollapsibles() {
  ensureCollapseStyles();
  enhanceDaysShoppingBlocks();
  enhanceShoppingTabGroups();
}

let rafId = 0;
function boot() {
  installDaysScrollMemory();
  const app = document.getElementById('app') || document.body;
  if (!app) return;

  const obs = new MutationObserver(() => {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      obs.disconnect();
      try {
        enhanceShoppingCollapsibles();
      } finally {
        obs.observe(app, { childList: true, subtree: true });
      }
    });
  });

  obs.disconnect();
  try {
    enhanceShoppingCollapsibles();
  } finally {
    obs.observe(app, { childList: true, subtree: true });
  }
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}
