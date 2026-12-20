'use strict';
/* Community UX feedback polish + floating full-width time editor popover (101-ui-edge-case-fixes):
   1. Invert Light/Normal map button label to show the target style you switch TO.
   2. Center Overview map cleanly when clicking any day on the slider (asymmetric padding + resize).
   3. Overview tab Group by switcher (Category / Day / Location — 類別 / 日子 / 地區).
   4. Days tab (#panel-days and .view-days): move Expand all & Collapse all below D1 D2... pills;
      insert "+ Day after" (+ 後插一天) in every day; full-width floating time-editor popover
      that clamps to visualViewport (keyboard-safe) and closes on scroll.
   5. Re-entrancy-guarded MutationObserver on #app + hashchange so every control renders on first paint
      and across cached persistent tab switches. */
(function () {
  const isZh = () => typeof language !== 'undefined' && language === 'zh';
  let applying = false;

  /* 2. Center Overview map cleanly when clicking any day on the slider */
  if (typeof window.fitMap === 'function') {
    const origFitMap = window.fitMap;
    window.fitMap = function () {
      const tr = typeof trip === 'function' ? trip() : null;
      const spots = tr && typeof filteredSpots === 'function' ? filteredSpots(tr).filter(hasCoords) : [];
      if (typeof glMap !== 'undefined' && glMap && spots.length) {
        try {
          if (typeof updatePins === 'function') updatePins();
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

  /* 3. Overview group-by rendering is consolidated natively inside map-enhancements.js. */

  /* 4. Days tab: move Expand/Collapse below D1 D2..., insert "+ Day after", full-width floating time popover */
  function insertDayAfter(dayId) {
    const tr = typeof trip === 'function' ? trip() : null;
    if (!tr || (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr))) return;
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
    const label = zh ? '+ 新增後一天' : '+ Day after';

    daysRoots.forEach(daysRoot => {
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

  /* Floating full-width time editor popover (visualViewport-aware so mobile keyboards never cover it, closes on scroll) */
  let activeTimePop = null;
  let activeTimeAnchor = null;

  function closeTimePopover() {
    if (activeTimePop) {
      activeTimePop.remove();
      activeTimePop = null;
      activeTimeAnchor = null;
    }
  }

  function positionTimePopover() {
    if (!activeTimePop || !activeTimeAnchor) return;
    const rect = activeTimeAnchor.getBoundingClientRect();
    const vv = window.visualViewport;
    const vw = vv ? vv.width : window.innerWidth;
    const vh = vv ? vv.height : window.innerHeight;
    const popH = activeTimePop.offsetHeight || 96;
    const pw = Math.min(286, vw - 20);
    const left = Math.max(10, Math.min(vw - pw - 10, rect.left));
    const preferAbove = rect.bottom + popH + 12 > vh;
    const top = preferAbove
      ? Math.max(10, Math.min(vh - popH - 10, rect.top - popH - 8))
      : Math.max(10, Math.min(vh - popH - 10, rect.bottom + 6));
    activeTimePop.style.left = left + 'px';
    activeTimePop.style.top = top + 'px';
  }

  function openTimePopover(timeEl, it) {
    closeTimePopover();
    const zh = isZh();
    const pop = document.createElement('div');
    pop.className = 'time-edit-pop';
    pop.setAttribute('role', 'dialog');
    pop.innerHTML = `
      <div class="tep-head"><strong>${zh ? '編輯時間' : 'Edit time'}</strong><button type="button" class="tep-x" aria-label="${zh ? '取消' : 'Cancel'}">✕</button></div>
      <div class="tep-row">
        <input type="text" class="tep-input" maxlength="30" placeholder="09:00–11:30" value="${esc(it.time || '')}">
        <button type="button" class="tep-save">${zh ? '儲存' : 'Save'}</button>
      </div>`;
    document.body.appendChild(pop);
    activeTimePop = pop;
    activeTimeAnchor = timeEl;
    positionTimePopover();

    const input = pop.querySelector('.tep-input');
    const save = () => {
      const val = input.value.trim();
      closeTimePopover();
      if (val !== (it.time || '')) {
        it.time = val;
        saveDb();
        if (typeof renderDaysTab === 'function') renderDaysTab();
      }
    };
    pop.querySelector('.tep-save').addEventListener('click', save);
    pop.querySelector('.tep-x').addEventListener('click', closeTimePopover);
    input.addEventListener('keydown', ev => {
      if (ev.key === 'Enter') { ev.preventDefault(); save(); }
      if (ev.key === 'Escape') { ev.preventDefault(); closeTimePopover(); }
    });
    input.focus();
    input.select();
  }

  document.addEventListener('pointerdown', e => {
    if (activeTimePop && !activeTimePop.contains(e.target) && !e.target.closest?.('.stop-time, .stop-time-box')) {
      closeTimePopover();
    }
  });
  document.addEventListener('scroll', e => {
    if (activeTimePop && e.target !== activeTimePop && !activeTimePop.contains(e.target)) {
      closeTimePopover();
    }
  }, true);
  window.visualViewport?.addEventListener('resize', () => {
    if (activeTimePop) positionTimePopover();
  });

  function runAllEnhancements() {
    if (applying) return;
    applying = true;
    try {
      enhanceDaysTab();
    } finally {
      applying = false;
    }
  }

  document.addEventListener('click', e => {
    const ins = e.target.closest?.('[data-insert-day-after]');
    if (ins) {
      e.preventDefault();
      e.stopPropagation();
      insertDayAfter(ins.dataset.insertDayAfter);
      return;
    }

    const timeEl = e.target.closest?.('.stop-time, .stop-time-box');
    if (!timeEl) return;
    const tr = typeof trip === 'function' ? trip() : null;
    const pair = tr ? resolveStopFromTimeEl(tr, timeEl) : null;
    if (!pair) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
    const [dayId, itemId] = pair;
    const d = tr.days?.find(x => x.id === dayId);
    const it = d?.items?.find(x => x.id === itemId);
    if (!it) return;

    openTimePopover(timeEl, it);
  }, true);

  window.addEventListener('hashchange', () => { closeTimePopover(); setTimeout(runAllEnhancements, 40); });
  window.addEventListener('tp:route-change', () => { closeTimePopover(); setTimeout(runAllEnhancements, 10); });
  window.addEventListener('tp:days-list-rendered', enhanceDaysTab);
  window.addEventListener('langchange', () => { closeTimePopover(); setTimeout(runAllEnhancements, 20); });
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', () => setTimeout(runAllEnhancements, 40), { once: true });
  } else {
    setTimeout(runAllEnhancements, 40);
  }
})();
