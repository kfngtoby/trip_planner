'use strict';
/* Find Nearby fixes: Enter key runs the search; map gets an Expand/Collapse toggle. */
(function () {
  const body = () => document.getElementById('sheet-body');
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target || e.target.id !== 'disc-area') return;
    e.preventDefault();
    document.querySelector('#sheet-body [data-disc="find"]')?.click();
  }, true);
  function addToggle() {
    const map = document.getElementById('disc-map');
    if (!map || map.hidden || map.querySelector('.disc-map-toggle')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'disc-map-toggle';
    b.textContent = 'Expand';
    b.addEventListener('click', ev => {
      ev.stopPropagation();
      const big = map.classList.toggle('disc-map-big');
      b.textContent = big ? 'Collapse' : 'Expand';
      setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
    });
    map.appendChild(b);
  }
  window.addEventListener('DOMContentLoaded', () => {
    const el = body();
    if (el) new MutationObserver(addToggle).observe(el, { childList: true, subtree: true });
  });
})();
