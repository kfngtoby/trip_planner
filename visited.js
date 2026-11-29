'use strict';
/* Already-visited toggle for Days checklist, Overview place list, and Overview map pins.
   Marks stops/spots as visited -> crosses them out in lists and greys out their pin on the Overview map. */
(function () {
  const GREY = '#9aa3ad';
  const zh = () => typeof language !== 'undefined' && language === 'zh';
  const lbl = (en, tw) => zh() ? tw : en;

  // 1. Grey out visited spots on both MapLibre GL and Leaflet Overview maps + badges
  if (typeof window.spotColor === 'function') {
    const origSpotColor = window.spotColor;
    window.spotColor = function (tr, s) {
      if (s && s.visited) return GREY;
      return origSpotColor(tr, s);
    };
  }

  function findItem(tr, dayId, itemId) {
    const d = tr?.days?.find(x => x.id === dayId);
    const it = d?.items?.find(x => x.id === itemId);
    return { d, it };
  }

  function isItemVisited(tr, it) {
    if (!it) return false;
    if (it.visited) return true;
    if (it.spotId) {
      const s = tr?.spots?.find(x => x.id === it.spotId);
      if (s && s.visited) return true;
    }
    return false;
  }

  function setVisitedForSpot(tr, spotId, val) {
    const s = tr?.spots?.find(x => x.id === spotId);
    if (s) s.visited = !!val;
    (tr?.days || []).forEach(d => (d.items || []).forEach(it => {
      if (it.spotId === spotId) it.visited = !!val;
    }));
  }

  function toggleItem(dayId, itemId) {
    const tr = typeof trip === 'function' ? trip() : null;
    if (!tr) return;
    const { it } = findItem(tr, dayId, itemId);
    if (!it) return;
    const next = !isItemVisited(tr, it);
    it.visited = next;
    if (it.spotId) setVisitedForSpot(tr, it.spotId, next);
    if (typeof saveDb === 'function') saveDb();
    decorate();
  }

  function toggleSpot(spotId) {
    const tr = typeof trip === 'function' ? trip() : null;
    if (!tr) return;
    const s = tr.spots?.find(x => x.id === spotId);
    if (!s) return;
    setVisitedForSpot(tr, spotId, !s.visited);
    if (typeof saveDb === 'function') saveDb();
    if (typeof refreshPlaces === 'function' && current?.tab === 'map') refreshPlaces(false);
    else if (typeof updatePins === 'function') updatePins();
    decorate();
  }

  // 2. Delegated click handler (capture phase so it doesn't open edit sheet or trigger drag)
  document.addEventListener('click', e => {
    const itemBtn = e.target.closest?.('[data-visit-item]');
    if (itemBtn) {
      e.preventDefault();
      e.stopPropagation();
      const [dayId, itemId] = itemBtn.dataset.visitItem.split('|');
      toggleItem(dayId, itemId);
      return;
    }
    const spotBtn = e.target.closest?.('[data-visit-spot]');
    if (spotBtn) {
      e.preventDefault();
      e.stopPropagation();
      toggleSpot(spotBtn.dataset.visitSpot);
    }
  }, true);

  // Stop touchstart/mousedown propagation on the checkbox so hold-to-drag never grabs it
  ['touchstart', 'mousedown'].forEach(ev => {
    document.addEventListener(ev, e => {
      if (e.target.closest?.('[data-visit-item],[data-visit-spot]')) e.stopPropagation();
    }, true);
  });

  // 3. Decorate Days stops, Overview place rows, and Overview spot card
  let decorating = false;
  function decorate() {
    if (decorating) return;
    const tr = typeof trip === 'function' ? trip() : null;
    if (!tr) return;
    decorating = true;
    try {
      // Days tab: compact-stop (map-enhancements.js) and standard stop (app.js)
      document.querySelectorAll('#view .compact-stop, #view .stop').forEach(li => {
        const stopHolder = li.querySelector('[data-stop]') || li.querySelector('[data-edit-item]');
        const pair = (li.dataset.dayId && li.dataset.itemId)
          ? `${li.dataset.dayId}|${li.dataset.itemId}`
          : (stopHolder?.dataset.stop || stopHolder?.dataset.editItem || '');
        if (!pair || !pair.includes('|')) return;
        const [dayId, itemId] = pair.split('|');
        const { it } = findItem(tr, dayId, itemId);
        if (!it) return;
        const visited = isItemVisited(tr, it);
        li.classList.toggle('is-visited', visited);
        const host = li.querySelector('.stop-event-card') || li.querySelector('.stop-in');
        if (!host) return;
        let btn = host.querySelector('.visit-chk');
        if (!btn) {
          btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'visit-chk';
          btn.dataset.visitItem = pair;
          host.insertBefore(btn, host.firstChild);
        }
        btn.setAttribute('aria-pressed', String(visited));
        btn.setAttribute('aria-label', visited ? lbl('Already visited (undo)', '已去過（取消）') : lbl('Mark as visited', '標記為已去過'));
        btn.title = btn.getAttribute('aria-label');
        btn.textContent = visited ? '✓' : '';
      });

      // Overview place list: compact rows & detailed cards
      document.querySelectorAll('#place-list [data-open-place]').forEach(el => {
        const id = el.dataset.openPlace;
        const s = tr.spots?.find(x => x.id === id);
        if (!s) return;
        const li = el.closest('li');
        if (!li) return;
        const visited = !!s.visited;
        li.classList.toggle('is-visited', visited);
        if (el.classList.contains('place-row')) {
          let btn = li.querySelector('.visit-chk-row');
          if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'visit-chk visit-chk-row';
            btn.dataset.visitSpot = id;
            li.classList.add('has-visit-chk');
            li.insertBefore(btn, li.firstChild);
          }
          btn.setAttribute('aria-pressed', String(visited));
          btn.setAttribute('aria-label', visited ? lbl('Already visited (undo)', '已去過（取消）') : lbl('Mark as visited', '標記為已去過'));
          btn.textContent = visited ? '✓' : '';
        } else {
          const actions = li.querySelector('.pi-actions');
          if (actions) {
            let btn = actions.querySelector('.visit-pill');
            if (!btn) {
              btn = document.createElement('button');
              btn.type = 'button';
              btn.className = 'visit-pill';
              btn.dataset.visitSpot = id;
              actions.appendChild(btn);
            }
            btn.setAttribute('aria-pressed', String(visited));
            btn.textContent = visited ? lbl('✓ Visited', '✓ 已去過') : lbl('Mark visited', '標記已去過');
          }
        }
      });

      // Overview map popup spot card
      const card = document.getElementById('spot-card');
      if (card && !card.hidden && typeof activeSpotId !== 'undefined' && activeSpotId) {
        const s = tr.spots?.find(x => x.id === activeSpotId);
        const actions = card.querySelector('.spot-actions');
        if (s && actions) {
          const visited = !!s.visited;
          card.classList.toggle('is-visited', visited);
          let btn = actions.querySelector('.visit-pill');
          if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'visit-pill';
            actions.appendChild(btn);
          }
          btn.dataset.visitSpot = s.id;
          btn.setAttribute('aria-pressed', String(visited));
          btn.textContent = visited ? lbl('✓ Visited', '✓ 已去過') : lbl('Mark visited', '標記已去過');
        }
      }
    } finally {
      decorating = false;
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    const app = document.getElementById('app');
    if (app) new MutationObserver(decorate).observe(app, { childList: true, subtree: true });
    setTimeout(decorate, 50);
  });
})();
