/* Shopping tab: keep the selected day pill in view and the page steady after every re-render.
   Watches only the direct children of the shop panel (one callback per render), never its subtree. */

const PRESSED = '[aria-pressed="true"], [aria-selected="true"], .on, .active, .is-active, .sel, .selected';
let tap = { at: 0, y: 0, text: '', wasPressed: false, inStrip: false, reported: false };
let obs = null;
let hostEl = null;

function stripsIn(host) {
  const out = [];
  host.querySelectorAll('div, nav, ul').forEach((el) => {
    if (el.closest('.shop-item')) return;
    if (el.scrollWidth <= el.clientWidth + 8) return;
    const ox = getComputedStyle(el).overflowX;
    if (ox === 'auto' || ox === 'scroll') out.push(el);
  });
  return out;
}

function activeIn(strip) {
  return [...strip.querySelectorAll('button, a')].find((b) => b.matches(PRESSED)) || null;
}

function centre(strip, el) {
  const s = strip.getBoundingClientRect();
  const a = el.getBoundingClientRect();
  strip.scrollLeft += (a.left + a.width / 2) - (s.left + s.width / 2);
}

function afterRender(host) {
  if (!host.isConnected) return;
  let activeText = '';
  stripsIn(host).forEach((strip) => {
    const act = activeIn(strip);
    if (!act) return;
    centre(strip, act);
    if (!activeText) activeText = act.textContent.trim();
  });
  if (!tap.at || Date.now() - tap.at > 1200) return;
  if (Math.abs(window.scrollY - tap.y) > 4) window.scrollTo(0, tap.y);
  if (!tap.reported && tap.inStrip && !tap.wasPressed && tap.text && activeText && tap.text !== activeText) {
    tap.reported = true;
    window.toast?.(`Day filter changed: tapped "${tap.text}", now "${activeText}"`);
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
  const b = e.target.closest('button, a');
  const parent = b ? b.parentElement : null;
  const inStrip = Boolean(parent && parent.scrollWidth > parent.clientWidth + 8);
  tap = {
    at: Date.now(),
    y: window.scrollY,
    text: b ? b.textContent.trim() : '',
    wasPressed: Boolean(b && b.matches(PRESSED)),
    inStrip,
    reported: false
  };
}

function boot() {
  if (typeof window === 'undefined' || window.__tpShopDayMemory) return;
  window.__tpShopDayMemory = true;
  document.addEventListener('pointerdown', onPointer, true);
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
