/* Collapsible 購物清單 (Shopping List) sections in Days tab & Day groups in Shopping tab */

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
    .tp-shop-coll-chev {
      display: inline-flex; align-items: center; justify-content: center;
      margin-left: 6px; font-size: 12px; opacity: 0.7;
      transition: transform 0.18s ease;
    }
    .tp-shop-is-collapsed > .tp-shop-coll-head .tp-shop-coll-chev { transform: rotate(-90deg); }
    .tp-shop-is-collapsed > :not(.tp-shop-coll-head) { display: none !important; }
  `;
  document.head.appendChild(style);
}

function wireCollapsibleBox(box, key) {
  if (!box || box.dataset.tpShopCollWired === key) return;
  const head = box.firstElementChild;
  if (!head || box.children.length < 2) return;

  box.dataset.tpShopCollWired = key;
  head.classList.add('tp-shop-coll-head');
  head.setAttribute('role', 'button');
  head.setAttribute('tabindex', '0');

  let chev = head.querySelector('.tp-shop-coll-chev');
  if (!chev) {
    chev = document.createElement('span');
    chev.className = 'tp-shop-coll-chev';
    chev.setAttribute('aria-hidden', 'true');
    chev.textContent = '▾';
    const titleTarget = head.querySelector('strong, h3, h4, span') || head;
    titleTarget.appendChild(chev);
  }

  const collapsed = loadCollapsed();
  const applyState = (isCollapsed) => {
    box.classList.toggle('tp-shop-is-collapsed', isCollapsed);
    head.setAttribute('aria-expanded', String(!isCollapsed));
  };
  applyState(collapsed.has(key));

  const toggle = (ev) => {
    if (ev.target.closest('button, a, input, select, textarea, label')) return;
    const set = loadCollapsed();
    const next = !set.has(key);
    if (next) set.add(key);
    else set.delete(key);
    saveCollapsed(set);
    applyState(next);
  };

  head.addEventListener('click', toggle);
  head.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      toggle(ev);
    }
  });
}

function enhanceShoppingCollapsibles() {
  ensureCollapseStyles();

  // 1) Days tab: collapse each day's 購物清單 / Shopping list block
  const daysPanel = document.querySelector('main[data-panel="days"]');
  if (daysPanel) {
    const candidates = new Set([
      ...daysPanel.querySelectorAll('.day-shop, .day-shopping, [class*="day-shop"], [data-day-shop]')
    ]);
    daysPanel.querySelectorAll('section, div').forEach((el) => {
      if (el.children.length < 2) return;
      const headTxt = (el.firstElementChild?.textContent || '').trim();
      if (/^(🛍️?\s*)?(購物清單|Shopping\s*list|To\s*buy)/i.test(headTxt)) {
        candidates.add(el);
      }
    });
    let idx = 0;
    candidates.forEach((box) => {
      const dayEl = box.closest('[id^="day-"], [data-day-id]');
      const dayKey = dayEl?.dataset?.dayId || dayEl?.id || `day-${idx++}`;
      wireCollapsibleBox(box, `days:${dayKey}`);
    });
  }

  // 2) Shopping tab: collapse each Day / Store group
  const shopPanel = document.querySelector('main[data-panel="shop"]');
  if (shopPanel) {
    shopPanel.querySelectorAll('.shop-group, section.shop-sec').forEach((grp, i) => {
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
