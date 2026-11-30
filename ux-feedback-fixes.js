'use strict';
/* Community UX feedback polish + display audit fixes (99-display-audit-fixes):
   1. Invert Light/Normal map button label to show the target style you switch TO.
   2. Center Overview map cleanly when clicking any day on the slider (asymmetric padding + resize).
   3. Overview tab Group by switcher (Category / Day / Location — 類別 / 日子 / 地區).
   4. Days tab (#panel-days and .view-days): move Expand all & Collapse all below D1 D2... pills;
      insert "+ Day after" (+ 後插一天) in every day; robust inline click-to-edit on stop time slots.
   5. Re-entrancy-guarded MutationObserver on #app + hashchange so every control renders on first paint
      and across cached persistent tab switches. */
(function () {
  const isZh = () => typeof language !== 'undefined' && language === 'zh';
  let applying = false;

  /* 1. Invert Light / Normal Map button label so it says what clicking switches TO */
  function syncInvertedMapStyleBtn() {
    const btn = document.getElementById('map-style');
    if (!btn) return;
    let cur = 'light';
    try {
      const k = localStorage.getItem('trips.map');
      if (k === 'streets' || k === 'normal') cur = 'normal';
    } catch {}
    if (typeof glStyleKey !== 'undefined' && (glStyleKey === 'normal' || glStyleKey === 'light')) cur = glStyleKey;
    const nextLabel = cur === 'light'
      ? (isZh() ? '一般地圖' : 'Normal Map')
      : (isZh() ? '淺色地圖' : 'Light Map');
    if (btn.textContent !== nextLabel) {
      btn.textContent = nextLabel;
      btn.setAttribute('aria-label', isZh() ? `切換至${nextLabel}` : `Switch to ${nextLabel}`);
    }
  }

  document.addEventListener('click', e => {
    if (e.target.closest?.('#map-style')) setTimeout(syncInvertedMapStyleBtn, 30);
  });

  /* 2. Center Overview map cleanly when clicking any day on the slider */
  if (typeof window.fitMap === 'function') {
    const origFitMap = window.fitMap;
    window.fitMap = function () {
      const tr = typeof trip === 'function' ? trip() : null;
      const spots = tr && typeof filteredSpots === 'function' ? filteredSpots(tr).filter(hasCoords) : [];
      if (typeof glMap !== 'undefined' && glMap && spots.length) {
        try {
          glMap.resize();
          if (spots.length === 1) {
            glMap.easeTo({ center: [spots[0].lon, spots[0].lat], zoom: 15, duration: 320 });
            return;
          }
          const lons = spots.map(s => s.lon), lats = spots.map(s => s.lat);
          const sw = [Math.min(...lons), Math.min(...lats)];
          const ne = [Math.max(...lons), Math.max(...lats)];
          glMap.fitBounds([sw, ne], {
            padding: { top: 88, bottom: 56, left: 40, right: 40 },
            maxZoom: 15,
            duration: 320
          });
          return;
        } catch {}
      }
      if (typeof lmap !== 'undefined' && lmap && spots.length) {
        try {
          lmap.invalidateSize();
          if (spots.length === 1) {
            lmap.setView([spots[0].lat, spots[0].lon], 15, { animate: true });
            return;
          }
          lmap.fitBounds(spots.map(s => [s.lat, s.lon]), {
            paddingTopLeft: [40, 88],
            paddingBottomRight: [40, 56],
            maxZoom: 15
          });
          return;
        } catch {}
      }
      return origFitMap.apply(this, arguments);
    };
  }

  /* 3. Overview tab Group by switcher (Category / Day / Location — 類別 / 日子 / 地區) */
  let overviewGroupBy = 'cat';
  try {
    const saved = localStorage.getItem('trips.groupby');
    if (['cat', 'day', 'loc'].includes(saved)) overviewGroupBy = saved;
  } catch {}

  function renderGroupByBar() {
    const list = document.getElementById('place-list');
    if (!list || !list.parentNode) return;
    let bar = document.getElementById('overview-groupby');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'overview-groupby';
      bar.className = 'groupby-bar';
      bar.setAttribute('role', 'group');
      list.parentNode.insertBefore(bar, list);
      bar.addEventListener('click', e => {
        const b = e.target.closest('[data-groupby]');
        if (!b) return;
        overviewGroupBy = b.dataset.groupby;
        try { localStorage.setItem('trips.groupby', overviewGroupBy); } catch {}
        delete list.dataset.gbRendered;
        if (typeof refreshPlaces === 'function') refreshPlaces(false);
        else runAllEnhancements();
      });
    }
    const zh = isZh();
    const opts = [
      ['cat', zh ? '類別' : 'Category'],
      ['day', zh ? '日子' : 'Day'],
      ['loc', zh ? '地區' : 'Location']
    ];
    const html = `<span class="gb-lbl">${zh ? '分組' : 'Group by'}</span>` +
      opts.map(([k, lbl]) => `<button type="button" class="gb-pill" data-groupby="${k}" aria-pressed="${overviewGroupBy === k}">${lbl}</button>`).join('');
    if (bar.innerHTML !== html) bar.innerHTML = html;
  }

  function renderGroupedPlaceList() {
    renderGroupByBar();
    const list = document.getElementById('place-list');
    if (!list) return;
    if (overviewGroupBy === 'cat') {
      list.dataset.gbRendered = 'cat';
      return;
    }
    const tr = typeof trip === 'function' ? trip() : null;
    if (!tr || typeof filteredSpots !== 'function') return;
    const spots = filteredSpots(tr);
    if (!spots.length) return;
    const sig = `${overviewGroupBy}:${isZh() ? 'zh' : 'en'}:${spots.map(s => s.id).join(',')}`;
    if (list.dataset.gbRendered === sig) return;
    list.dataset.gbRendered = sig;

    const detail = typeof activeCats !== 'undefined' && activeCats.size > 0;
    const zh = isZh();
    const groups = [];

    if (overviewGroupBy === 'day') {
      tr.days.forEach((d, idx) => {
        const arr = spots.filter(s => (s.days || []).includes(d.id));
        if (arr.length) {
          const title = (typeof L === 'function' && (L(d, 'place') || L(d, 'title'))) || '';
          const head = (zh ? `第 ${idx + 1} 天` : `Day ${idx + 1}`) + (title ? ` · ${title}` : '');
          groups.push({ head, color: DAY_COLORS[idx % DAY_COLORS.length], arr });
        }
      });
      const unsched = spots.filter(s => !(s.days || []).some(did => tr.days.some(d => d.id === did)));
      if (unsched.length) groups.push({ head: zh ? '未排日子' : 'Unscheduled', color: '#64748b', arr: unsched });
    } else if (overviewGroupBy === 'loc') {
      const map = new Map();
      spots.forEach(s => {
        const key = (s.city || '').trim() || (zh ? '其他地區' : 'Other location');
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(s);
      });
      [...map.entries()].sort((a, b) => b[1].length - a[1].length).forEach(([head, arr]) => {
        groups.push({ head, color: '#0e7490', arr });
      });
    }

    list.innerHTML = groups.map(g => `
      <section class="cat-group ${detail ? 'detailed' : ''}" style="--c:${g.color}">
        <h3 class="cat-group-head"><b class="gb-dot" style="background:${g.color}"></b><span class="user-text">${esc(g.head)}</span><small>${g.arr.length}</small></h3>
        <ul>${g.arr.map(s => detail ? placeDetail(tr, s) : placeRow(tr, s)).join('')}</ul>
      </section>`).join('');
  }

  if (typeof window.refreshPlaces === 'function') {
    const origRefresh = window.refreshPlaces;
    window.refreshPlaces = function () {
      const list = document.getElementById('place-list');
      if (list) delete list.dataset.gbRendered;
      const res = origRefresh.apply(this, arguments);
      runAllEnhancements();
      return res;
    };
  }

  /* 4. Days tab: move Expand/Collapse below D1 D2..., insert "+ Day after" in each day, robust inline edit time */
  function insertDayAfter(dayId) {
    const tr = typeof trip === 'function' ? trip() : null;
    if (!tr) return;
    const idx = tr.days.findIndex(d => d.id === dayId);
    if (idx < 0) return;
    const snap = typeof snapshot === 'function' ? snapshot(tr) : null;
    const baseDate = tr.days[idx].date;
    const newD = { id: uid('d'), date: addDays(baseDate, 1), title: '', place: '', items: [] };
    for (let i = idx + 1; i < tr.days.length; i++) {
      tr.days[i].date = addDays(tr.days[i].date, 1);
    }
    tr.days.splice(idx + 1, 0, newD);
    if (typeof openSet === 'function') openSet().add(newD.id);
    saveDb();
    if (typeof renderDaysTab === 'function') renderDaysTab();
    document.getElementById('day-' + newD.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (snap && typeof undoToast === 'function') {
      undoToast(isZh() ? `已於第 ${idx + 1} 天後插入新一天` : `Inserted Day ${idx + 2}`, snap);
    }
  }

  function enhanceDaysTab() {
    const daysRoots = document.querySelectorAll('#panel-days, #view.view-days, .view-days');
    if (!daysRoots.length) return;

    const zh = isZh();
    const label = zh ? '+ 後插一天' : '+ Day after';

    daysRoots.forEach(daysRoot => {
      // Move Expand all & Collapse all right below the D1 D2... bar
      const expBtn = daysRoot.querySelector('#expand-all');
      const colBtn = daysRoot.querySelector('#collapse-all');
      const dayBar = daysRoot.querySelector('.days-bar, .days-ticks, .day-slider, .days-scroll');
      if (expBtn && colBtn && dayBar && !daysRoot.querySelector('.exp-col-below')) {
        const row = document.createElement('div');
        row.className = 'exp-col-below';
        row.appendChild(expBtn);
        row.appendChild(colBtn);
        const anchor = dayBar.closest('.days-bar, .day-slider, .days-scroll') || dayBar;
        anchor.insertAdjacentElement('afterend', row);
      }

      // Add "+ Day after" (+ 後插一天) button to each day's action bar
      daysRoot.querySelectorAll('section.day[id^="day-"]').forEach(sec => {
        const dayId = sec.id.slice(4);
        const act = sec.querySelector('.day-actions, .compact-day-actions');
        if (!act) return;
        let btn = act.querySelector('[data-insert-day-after]');
        if (!btn) {
          btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'insert-day-btn';
          btn.dataset.insertDayAfter = dayId;
          act.appendChild(btn);
        }
        if (btn.textContent !== label) btn.textContent = label;
      });
    });
  }

  if (typeof window.renderDaysTab === 'function') {
    const origRenderDays = window.renderDaysTab;
    window.renderDaysTab = function () {
      const res = origRenderDays.apply(this, arguments);
      runAllEnhancements();
      return res;
    };
  }

  function resolveStopFromTimeEl(tr, timeEl) {
    const li = timeEl.closest('.compact-stop, .stop, [data-edit-item], [data-stop]');
    if (!li) return null;
    if (li.dataset.dayId && li.dataset.itemId) return [li.dataset.dayId, li.dataset.itemId];
    const holder = li.matches('[data-stop],[data-edit-item],[data-del-item]')
      ? li
      : li.querySelector('[data-stop],[data-edit-item],[data-del-item]');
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

  function runAllEnhancements() {
    if (applying) return;
    applying = true;
    try {
      syncInvertedMapStyleBtn();
      renderGroupedPlaceList();
      enhanceDaysTab();
    } finally {
      applying = false;
    }
  }

  /* 5. Re-entrancy-guarded MutationObserver on #app so every view gets enhanced on first paint */
  let rafId = 0;
  function scheduleEnhance() {
    if (applying || rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      runAllEnhancements();
    });
  }

  function startObserver() {
    const app = document.getElementById('app');
    if (app && !app.dataset.uxObserved) {
      app.dataset.uxObserved = '1';
      new MutationObserver(() => scheduleEnhance()).observe(app, { childList: true, subtree: true });
    }
    runAllEnhancements();
  }

  // Click handler for "+ Day after" and inline click-to-edit on stop time slots
  document.addEventListener('click', e => {
    const ins = e.target.closest?.('[data-insert-day-after]');
    if (ins) {
      e.preventDefault();
      e.stopPropagation();
      insertDayAfter(ins.dataset.insertDayAfter);
      return;
    }

    const timeEl = e.target.closest?.('.stop-time, .stop-time-box');
    if (!timeEl || timeEl.querySelector('input')) return;
    const tr = typeof trip === 'function' ? trip() : null;
    const pair = tr ? resolveStopFromTimeEl(tr, timeEl) : null;
    if (!pair) return;
    const [dayId, itemId] = pair;
    const d = tr.days?.find(x => x.id === dayId);
    const it = d?.items?.find(x => x.id === itemId);
    if (!it) return;

    e.preventDefault();
    e.stopImmediatePropagation();

    const origText = it.time || '';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'inline-time-input';
    input.value = origText;
    input.placeholder = '09:00';
    input.maxLength = 20;
    timeEl.textContent = '';
    timeEl.appendChild(input);
    input.focus();
    input.select();

    let done = false;
    const finish = save => {
      if (done) return;
      done = true;
      const val = input.value.trim();
      if (save && val !== origText) {
        it.time = val;
        saveDb();
        if (typeof renderDaysTab === 'function') renderDaysTab();
      } else {
        timeEl.textContent = origText || '—';
      }
    };
    input.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
      if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
    });
    input.addEventListener('blur', () => finish(true));
  }, true);

  window.addEventListener('hashchange', () => setTimeout(runAllEnhancements, 40));
  window.addEventListener('langchange', () => setTimeout(runAllEnhancements, 20));
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', startObserver);
  } else {
    startObserver();
  }
})();
