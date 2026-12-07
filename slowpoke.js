'use strict';
/* A small Slowpoke that ambles around the top bar on its own.
   Drag it anywhere; it carries on wandering from where you drop it. Tap it for a hop. */
(function () {
  const W = 72, H = 28;                       // sprite size in px
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(Math.max(v, a), Math.max(a, b));

  const root = document.createElement('div');
  root.id = 'slowpoke';
  root.setAttribute('role', 'img');
  root.setAttribute('aria-label', 'Slowpoke');
  root.innerHTML = '<div class="sp-flip"><img class="sp-img" src="slowpoke.png" alt="" draggable="false"></div>';
  document.body.appendChild(root);
  const flip = root.querySelector('.sp-flip');
  // If the mascot image can't load (missing upload, stale cache), hide it instead of showing a broken-image box.
  root.querySelector('.sp-img').addEventListener('error', () => root.remove());

  let x = 0, y = 0, homeY = 0, dragging = false, timer = 0, facingRight = false;

  const isHomeView = () => Boolean(document.querySelector('main.home') && document.querySelector('.bar:not(.trip-bar)'));
  function leftLimit() {
    const h1 = document.querySelector('.bar:not(.trip-bar) h1');
    return h1 ? Math.ceil(h1.getBoundingClientRect().right) + 10 : 140;
  }
  function rightLimit() {
    const l = document.querySelector('.bar:not(.trip-bar) .language');
    return l ? Math.floor(l.getBoundingClientRect().left) - W - 10 : innerWidth - W - 10;
  }
  function barBottom() { const b = document.querySelector('.bar:not(.trip-bar)'); return b ? b.getBoundingClientRect().bottom : 56; }
  const place = () => { root.style.transform = `translate3d(${x}px,${y}px,0)`; };
  const face = right => { if (right !== facingRight) { facingRight = right; flip.style.transform = right ? 'scaleX(-1)' : ''; } };

  function syncBounds(snapHomeY = true) {
    const lo = leftLimit(), hi = rightLimit();
    const show = isHomeView() && hi > lo + 4;
    root.hidden = !show;
    if (!show) {
      clearTimeout(timer);
      root.classList.remove('walking');
      return false;
    }
    homeY = Math.max(0, barBottom() - H + 6);
    x = clamp(x || lo, lo, hi);
    y = snapHomeY ? clamp(y || homeY, Math.max(0, homeY - 6), homeY) : clamp(y, 0, innerHeight - H);
    root.style.transition = 'none';
    place();
    return true;
  }

  function wander() {
    clearTimeout(timer);
    if (!syncBounds() || dragging || reduce || document.hidden) { timer = setTimeout(wander, 2500); return; }
    const lo = leftLimit(), hi = rightLimit();
    const tx = clamp(x + rnd(-120, 120), lo, hi);
    const ty = clamp(homeY - rnd(0, 6), 0, innerHeight - H);
    const dist = Math.hypot(tx - x, ty - y);
    if (dist < 8) { timer = setTimeout(wander, 900); return; }
    const secs = dist / rnd(20, 36);          // slowpoke is not in a hurry
    face(tx > x);
    root.classList.add('walking');
    root.style.transition = `transform ${secs}s linear`;
    x = tx; y = ty; place();
    timer = setTimeout(() => {
      root.classList.remove('walking');
      timer = setTimeout(wander, rnd(1500, 5500));   // yawn, stare into space…
    }, secs * 1000);
  }

  // ---- dragging ----
  let dx = 0, dy = 0, moved = false, lastX = 0;
  root.addEventListener('pointerdown', e => {
    clearTimeout(timer);
    const r = root.getBoundingClientRect();    // current spot, even mid-walk
    x = r.left; y = r.top;
    root.style.transition = 'none'; place();
    dragging = true; moved = false; lastX = e.clientX;
    dx = e.clientX - x; dy = e.clientY - y;
    root.classList.remove('walking'); root.classList.add('held');
    root.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  root.addEventListener('pointermove', e => {
    if (!dragging) return;
    if (Math.abs(e.clientX - lastX) > 1) { face(e.clientX > lastX); lastX = e.clientX; }
    x = clamp(e.clientX - dx, leftLimit(), rightLimit());
    y = clamp(e.clientY - dy, 0, innerHeight - H);
    moved = true; place();
  });
  const drop = () => {
    if (!dragging) return;
    dragging = false; root.classList.remove('held');
    if (moved) homeY = clamp(y, 0, Math.max(0, barBottom() - H + 6));
    else { root.classList.remove('hop'); void root.offsetWidth; root.classList.add('hop'); }
    timer = setTimeout(wander, moved ? 2500 : 1200);
  };
  root.addEventListener('pointerup', drop);
  root.addEventListener('pointercancel', drop);

  const kick = () => {
    if (syncBounds() && !dragging) { clearTimeout(timer); timer = setTimeout(wander, 700); }
  };
  addEventListener('resize', () => syncBounds(true));
  addEventListener('hashchange', kick);
  addEventListener('langchange', () => setTimeout(kick, 40));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !dragging) { clearTimeout(timer); timer = setTimeout(wander, 800); } });

  const appRoot = document.getElementById('app');
  if (appRoot && typeof MutationObserver === 'function') {
    new MutationObserver(() => syncBounds(true)).observe(appRoot, { childList: true });
  }

  // start centered in the open gap of the Home header (or hidden when not on Home)
  syncBounds(true);
  if (!root.hidden) {
    x = clamp((leftLimit() + rightLimit()) / 2, leftLimit(), rightLimit());
    place();
  }
  timer = setTimeout(wander, 1200);
})();
