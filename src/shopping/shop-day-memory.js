/* Shopping tab: keep the selected day chip in view after every re-render, keep the page steady,
   and hide the old per-day shopping box once the store chips are present.
   Watches only the direct children of the shop panel (one callback per render), never its subtree. */

const STYLE_ID = 'tp-shop-day-memory-css';
let tap = { at: 0, y: 0, day: '', dayText: '', wasPressed: false, reported: false };
let obs = null;
let hostEl = null;

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = STYLE_ID;
  st.textContent = `
    .day-body:has(.tp-dshop) .day-shop-box { display: none !important; }
    .shop-filters { scroll-behavior: auto !important; scroll-snap-type: none !important; }
  `;
  document.head.appendChild(st);
}

function scrollParentOf(el, host) {
  let p = el.parentElement;
  while (p && p !== host) {
    if (p.scrollWidth > p.clientWidth + 4 && getComputedStyle(p).overflowX !== 'visible') return p;
    p = p.parentElement;
  }
  return null;
}

function centre(sp, el) {
  const s = sp.getBoundingClientRect();
  const a = el.getBoundingClientRect();
  sp.scrollLeft += (a.left + a.width / 2) - (s.left + s.width / 2);
}

function afterRender(host) {
  if (!host.isConnected) return;
  host.querySelectorAll('.shop-chip[aria-pressed="true"]').forEach((chip) => {
    const sp = scrollParentOf(chip, host);
    if (sp) centre(sp, chip);
  });
  if (!tap.at || Date.now() - tap.at > 1500) return;
  if (Math.abs(window.scrollY - tap.y) > 4) window.scrollTo(0, tap.y);
  const pressed = host.querySelector('[data-shop-day][aria-pressed="true"]');
  const now = pressed ? pressed.dataset.shopDay : '';
  if (!tap.reported && tap.day && !tap.wasPressed && tap.day !== now) {
    tap.reported = true;
    window.toast?.(`Day filter changed: tapped "${tap.dayText}", now "${pressed ? pressed.textContent.trim() : 'none'}"`);
  }
}

function attach() {
  const host = document.querySelector('main[data-panel="shop"]');
  if (!host || host === hostEl) return;
  if (obs) obs.disconnect();
  hostEl = host;
  obs = new MutationObserver(() => afterRender(host));
  obs.observe(host, { childList: true });
  afterRender(host);
}

function onPointer(e) {
  const host = document.querySelector('main[data-panel="shop"]');
  if (!host || !host.contains(e.target)) return;
  attach();
  const chip = e.target.closest ? e.target.closest('[data-shop-day]') : null;
  tap = {
    at: Date.now(),
    y: window.scrollY,
    day: chip ? chip.dataset.shopDay : '',
    dayText: chip ? chip.textContent.trim() : '',
    wasPressed: chip ? chip.getAttribute('aria-pressed') === 'true' : false,
    reported: false
  };
}

function onClick(e) {
  const host = document.querySelector('main[data-panel="shop"]');
  if (!host || !host.contains(e.target)) return;
  setTimeout(() => afterRender(host), 0);
  setTimeout(() => afterRender(host), 150);
}

function boot() {
  if (typeof window === 'undefined' || window.__tpShopDayMemory2) return;
  window.__tpShopDayMemory2 = true;
  ensureStyles();
  document.addEventListener('pointerdown', onPointer, true);
  document.addEventListener('click', onClick, true);
  window.addEventListener('tp:route-change', () => setTimeout(attach, 0));
  window.addEventListener('hashchange', () => setTimeout(attach, 50));
  setTimeout(attach, 200);
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}
