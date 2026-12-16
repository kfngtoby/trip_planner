/* Collapsible 購物清單 (Shopping List) — top-level container only per Day / Group */

const STORAGE_KEY = 'tp_shop_collapsed_v1';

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

function wireCollapsibleBox(box, key) {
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

  const collapsed = loadCollapsed();
  const applyState = (isCollapsed) => {
    box.classList.toggle('tp-shop-is-collapsed', isCollapsed);
    btn.setAttribute('aria-expanded', String(!isCollapsed));
  };
  applyState(collapsed.has(key));

  const toggle = () => {
    const set = loadCollapsed();
    const next = !set.has(key);
    if (next) set.add(key);
    else set.delete(key);
    saveCollapsed(set);
    applyState(next);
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

function enhanceShoppingCollapsibles() {
  ensureCollapseStyles();

  // 1) Days tab (#view): only the outermost 購物清單 container per day (never individual items)
  const root = document.getElementById('view') || document.getElementById('app') || document.body;
  if (root) {
    const candidates = new Set([
      ...root.querySelectorAll('.day-shop, .day-shopping, [data-day-shop]')
    ]);
    root.querySelectorAll('section, div').forEach((el) => {
      if (el.children.length < 2) return;
      if (el.closest('li')) return;
      const headTxt = (el.firstElementChild?.textContent || '').trim();
      if (/^(🛍️?\s*)?(購物清單|必買|Shopping\s*list|To\s*buy)/i.test(headTxt)) {
        candidates.add(el);
      }
    });
    const topLevelBoxes = keepOutermostOnly(candidates);
    let idx = 0;
    topLevelBoxes.forEach((box) => {
      if (box.closest('.shop-shell')) return;
      const dayEl = box.closest('[id^="day-"], [data-day-id], .day');
      const dayKey = dayEl?.dataset?.dayId || dayEl?.id || `day-${idx++}`;
      wireCollapsibleBox(box, `days:${dayKey}`);
    });
  }

  // 2) Shopping tab: only top-level Day / Store group headers
  const shopPanel = document.querySelector('main[data-panel="shop"]');
  if (shopPanel) {
    const groups = keepOutermostOnly(shopPanel.querySelectorAll('.shop-group, section.shop-sec'));
    groups.forEach((grp, i) => {
      const key = grp.dataset.shopGroup || grp.firstElementChild?.textContent?.trim() || `grp-${i}`;
      wireCollapsibleBox(grp, `shop:${key}`);
    });
  }
}

let rafId = 0;
function scheduleEnhance() {
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = 0;
    enhanceShoppingCollapsibles();
  });
}

function boot() {
  const app = document.getElementById('app') || document.body;
  if (!app) return;
  const obs = new MutationObserver(scheduleEnhance);
  obs.observe(app, { childList: true, subtree: true });
  scheduleEnhance();
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}
