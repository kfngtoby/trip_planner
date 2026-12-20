'use strict';
/* Already-visited toggle for Days checklist, Overview place list, and Overview map pins.
   Marks stops/spots as visited -> crosses them out in lists and greys out their pin on the Overview map.
   Disconnects MutationObserver during DOM updates and uses rAF batching to prevent infinite mutation loops. */
(function () {
  const GREY = '#9aa3ad';
  const zh = () => typeof language !== 'undefined' && language === 'zh';
  const lbl = (en, tw) => zh() ? tw : en;

  if (typeof window.spotColor === 'function') {
    const origSpotColor = window.spotColor;
    window.spotColor = function (tr, s, mode) {
      if (s && s.visited) return GREY;
      return origSpotColor(tr, s, mode);
    };
  }

  function findItem(tr, dayId, itemId) {
    const d = tr?.days?.find(x => x.id === dayId);
    const it = d?.items?.find(x => x.id === itemId);
    return { d, it };
  }

  function resolveStopPair(tr, li) {
    if (li.dataset.dayId && li.dataset.itemId) return [li.dataset.dayId, li.dataset.itemId];
    const holder = li.querySelector('[data-stop],[data-edit-item],[data-del-item]');
    const raw = holder?.dataset.stop || holder?.dataset.editItem || holder?.dataset.delItem || '';
    if (raw.includes('|')) return raw.split('|');
    const dayId = li.dataset.dayId || li.closest('[id^="day-"]')?.id?.replace(/^day-/, '') || '';
    if (dayId) {
      const d = tr?.days?.find(x => x.id === dayId);
      const list = li.parentElement ? [...li.parentElement.querySelectorAll(':scope > .compact-stop, :scope > .stop')] : [];
      const idx = list.indexOf(li);
      if (d && idx >= 0 && d.items?.[idx]) return [dayId, d.items[idx].id];
    }
    return null;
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
    if (!tr || (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr))) return;
    const { it } = findItem(tr, dayId, itemId);
    if (!it) return;
    const next = !isItemVisited(tr, it);
    it.visited = next;
    if (it.spotId) setVisitedForSpot(tr, it.spotId, next);
    if (typeof saveDb === 'function') saveDb();
    if (typeof updatePins === 'function') updatePins();
    scheduleDecorate();
  }

  function toggleSpot(spotId) {
    const tr = typeof trip === 'function' ? trip() : null;
    if (!tr || (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr))) return;
    const s = tr.spots?.find(x => x.id === spotId);
    if (!s) return;
    setVisitedForSpot(tr, spotId, !s.visited);
    if (typeof saveDb === 'function') saveDb();
    if (typeof refreshPlaces === 'function') refreshPlaces(false);
    else if (typeof updatePins === 'function') updatePins();
    scheduleDecorate();
  }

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

  ['touchstart', 'mousedown'].forEach(ev => {
    document.addEventListener(ev, e => {
      if (e.target.closest?.('[data-visit-item],[data-visit-spot]')) e.stopPropagation();
    }, true);
  });

  function syncBtn(btn, visited, text, aria) {
    const p = String(visited);
    if (btn.getAttribute('aria-pressed') !== p) btn.setAttribute('aria-pressed', p);
    if (aria && btn.getAttribute('aria-label') !== aria) {
      btn.setAttribute('aria-label', aria);
      btn.title = aria;
    }
    if (btn.textContent !== text) btn.textContent = text;
  }

  let obs = null, rafId = 0;
  function scheduleDecorate() {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      decorate();
    });
  }

  function decorate() {
    const app = document.getElementById('app');
    const tr = typeof trip === 'function' ? trip() : null;
    if (!app || !tr) return;
    if (obs) obs.disconnect();
    try {
      app.querySelectorAll('.compact-stop, .stop').forEach(li => {
        const resolved = resolveStopPair(tr, li);
        if (!resolved) return;
        const [dayId, itemId] = resolved;
        const pair = `${dayId}|${itemId}`;
        const { it } = findItem(tr, dayId, itemId);
        if (!it) return;
        const visited = isItemVisited(tr, it);
        if (li.classList.contains('is-visited') !== visited) li.classList.toggle('is-visited', visited);
        const host = li.querySelector('.stop-event-card') || li.querySelector('.stop-in');
        if (!host) return;
        let btn = host.querySelector('.visit-chk');
        if (!btn) {
          btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'visit-chk';
          host.insertBefore(btn, host.firstChild);
        }
        if (btn.dataset.visitItem !== pair) btn.dataset.visitItem = pair;
        syncBtn(btn, visited, visited ? '✓' : '', visited ? lbl('Already visited (undo)', '已去過（取消）') : lbl('Mark as visited', '標記為已去過'));
      });

      app.querySelectorAll('#place-list [data-open-place]').forEach(el => {
        const id = el.dataset.openPlace;
        const s = tr.spots?.find(x => x.id === id);
        if (!s) return;
        const li = el.closest('li');
        if (!li) return;
        const visited = !!s.visited;
        if (li.classList.contains('is-visited') !== visited) li.classList.toggle('is-visited', visited);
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
          syncBtn(btn, visited, visited ? '✓' : '', visited ? lbl('Already visited (undo)', '已去過（取消）') : lbl('Mark as visited', '標記為已去過'));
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
            syncBtn(btn, visited, visited ? lbl('✓ Visited', '✓ 已去過') : lbl('Mark visited', '標記已去過'));
          }
        }
      });

      const card = document.getElementById('spot-card');
      if (card && !card.hidden && typeof activeSpotId !== 'undefined' && activeSpotId) {
        const s = tr.spots?.find(x => x.id === activeSpotId);
        const actions = card.querySelector('.spot-actions');
        if (s && actions) {
          const visited = !!s.visited;
          if (card.classList.contains('is-visited') !== visited) card.classList.toggle('is-visited', visited);
          let btn = actions.querySelector('.visit-pill');
          if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'visit-pill';
            actions.appendChild(btn);
          }
          if (btn.dataset.visitSpot !== s.id) btn.dataset.visitSpot = s.id;
          syncBtn(btn, visited, visited ? lbl('✓ Visited', '✓ 已去過') : lbl('Mark visited', '標記已去過'));
        }
      }
    } finally {
      if (obs) obs.observe(app, { childList: true, subtree: true });
    }
  }

  const startVisitedObserver = () => {
    const app = document.getElementById('app');
    if (app && !obs) {
      obs = new MutationObserver(scheduleDecorate);
      obs.observe(app, { childList: true, subtree: true });
    }
    scheduleDecorate();
  };
  window.addEventListener('langchange', scheduleDecorate);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startVisitedObserver, { once: true });
  } else {
    queueMicrotask(startVisitedObserver);
  }
})();
