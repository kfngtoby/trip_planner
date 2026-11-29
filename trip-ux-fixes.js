'use strict';
/* New/Import trip UX fixes, currency dropdown, prominent Add member button,
   aqua Share button in a clean 2-row trip header, docked pull-tab, Overview day color dots, and clean trip-switch state resets. */
(function () {
  const FALLBACK_CURRENCIES = ['HKD', 'JPY', 'USD', 'EUR', 'GBP', 'TWD', 'KRW', 'CNY', 'SGD', 'AUD', 'CAD', 'THB', 'CHF', 'NZD', 'MYR'];

  function currencySelectHtml(selected) {
    const cur = (selected || 'HKD').toUpperCase();
    if (typeof fxOptions === 'function') return fxOptions(cur, cur);
    const list = FALLBACK_CURRENCIES.includes(cur) ? FALLBACK_CURRENCIES : [cur, ...FALLBACK_CURRENCIES];
    return list.map(c => `<option value="${esc(c)}" ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('');
  }

  function resetTripViewState() {
    try {
      if (typeof mapDay !== 'undefined') mapDay = 'all';
      if (typeof sliderScope !== 'undefined') sliderScope = 'all';
      if (typeof placeQuery !== 'undefined') placeQuery = '';
      if (typeof activeCats !== 'undefined' && activeCats?.clear) activeCats.clear();
      if (typeof activeSubs !== 'undefined' && activeSubs?.clear) activeSubs.clear();
      if (typeof daysFilter !== 'undefined') daysFilter = 'all';
      if (typeof routeMode !== 'undefined') routeMode = false;
      if (typeof routeSeq !== 'undefined' && Array.isArray(routeSeq)) routeSeq.length = 0;
    } catch {}
  }

  /* Glue .hdr-pull-tab inside .bar.trip-bar when expanded so it scrolls WITH the header;
     move it to document.body only when collapsed so it stays reachable at the top edge. */
  function dockPullTab() {
    const tab = document.querySelector('.hdr-pull-tab');
    const bar = document.querySelector('.bar.trip-bar');
    if (!tab) return;
    const collapsed = document.body.classList.contains('hdr-collapsed');
    if (collapsed || !bar) {
      if (tab.parentNode !== document.body) document.body.appendChild(tab);
    } else if (tab.parentNode !== bar) {
      bar.appendChild(tab);
    }
  }

  /* Ensure every day button in Overview #week-bar shows its colored day dot, even on brand-new trips. */
  function addOverviewDayDots() {
    document.querySelectorAll('#week-bar .ticks button[data-pos]').forEach(btn => {
      if (btn.dataset.pos === '0') return;
      if (!btn.querySelector('.day-color-dot')) {
        const dot = document.createElement('i');
        dot.className = 'day-color-dot';
        dot.setAttribute('aria-hidden', 'true');
        btn.appendChild(dot);
      }
    });
  }

  function decorateTripHeaderAndCards() {
    const zh = typeof language !== 'undefined' && language === 'zh';
    if (typeof syncEnabled === 'function' && syncEnabled()) {
      document.querySelectorAll('.trip-row').forEach(row => {
        const menuBtn = row.querySelector('[data-trip-menu]');
        const id = menuBtn?.dataset.tripMenu;
        if (!id) return;
        const tr = typeof getTrip === 'function' ? getTrip(id) : null;
        let sb = row.querySelector('.share-aqua-btn');
        if (!sb) {
          sb = document.createElement('button');
          sb.type = 'button';
          sb.className = 'share-aqua-btn';
          sb.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            if (typeof shareTripSheet === 'function') shareTripSheet(id);
          });
          row.insertBefore(sb, menuBtn);
        }
        sb.textContent = tr?.shareId ? (zh ? `分享 (${tr.shareId})` : `Share · ${tr.shareId}`) : (zh ? '分享' : 'Share');
      });
      const bar = document.querySelector('.bar.trip-bar');
      const menuBtn = bar?.querySelector('[data-trip-menu]');
      const tid = menuBtn?.dataset.tripMenu;
      if (bar && menuBtn && tid) {
        const tr = typeof getTrip === 'function' ? getTrip(tid) : null;
        let sub = bar.querySelector('.trip-bar-sub');
        if (!sub) {
          sub = document.createElement('div');
          sub.className = 'trip-bar-sub';
          const sb = document.createElement('button');
          sb.type = 'button';
          sb.className = 'share-aqua-btn share-aqua-bar';
          sb.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            if (typeof shareTripSheet === 'function') shareTripSheet(tid);
          });
          sub.appendChild(sb);
          const lang = bar.querySelector('.lang-toggle, .lang-pill, [data-lang-toggle], #lang-toggle, .language');
          if (lang) sub.appendChild(lang);
          bar.appendChild(sub);
        }
        const sb = sub.querySelector('.share-aqua-bar');
        if (sb) sb.textContent = tr?.shareId ? (zh ? `分享 · ${tr.shareId}` : `Share · ${tr.shareId}`) : (zh ? '分享行程' : 'Share trip');
      }
    }
    dockPullTab();
    addOverviewDayDots();
  }

  document.addEventListener('click', e => {
    if (e.target.closest?.('.hdr-pull-tab')) setTimeout(dockPullTab, 20);
  });

  let lastTripId = null;
  if (typeof window.route === 'function') {
    const origRoute = window.route;
    window.route = function () {
      const [, view, id] = location.hash.split('/');
      if (view === 'trip' && id && id !== lastTripId) {
        resetTripViewState();
        lastTripId = id;
      } else if (view !== 'trip') {
        lastTripId = null;
      }
      const res = origRoute.apply(this, arguments);
      setTimeout(decorateTripHeaderAndCards, 0);
      return res;
    };
  }

  if (typeof window.renderWeekBar === 'function') {
    const origRenderWeekBar = window.renderWeekBar;
    window.renderWeekBar = function () {
      const res = origRenderWeekBar.apply(this, arguments);
      addOverviewDayDots();
      return res;
    };
  }

  if (typeof window.renderHome === 'function') {
    const origRenderHome = window.renderHome;
    window.renderHome = function () {
      const res = origRenderHome.apply(this, arguments);
      const btn = document.getElementById('new-trip');
      if (btn) btn.textContent = (typeof language !== 'undefined' && language === 'zh') ? '新增 / 匯入行程' : 'New / Import trip';
      const tools = document.querySelector('.home-tools');
      if (tools) tools.style.display = 'none';
      decorateTripHeaderAndCards();
      return res;
    };
  }

  if (typeof window.tripForm === 'function') {
    window.tripForm = function (tr) {
      const editing = !!tr;
      const zh = typeof language !== 'undefined' && language === 'zh';
      openSheet({
        title: editing ? (zh ? '編輯行程' : 'Rename trip') : (zh ? '新增 / 匯入行程' : 'New / Import trip'),
        submit: editing ? t('Save') : (zh ? '建立行程' : 'Create trip'),
        body: `
          <label>${t('Trip name')}<input name="name" required maxlength="80" value="${esc(tr?.name || '')}" placeholder="e.g. Summer trip"></label>
          ${editing ? `<label>${t('Currency')}<select name="currency">${currencySelectHtml(tr.currency)}</select></label>` : `
          <div class="pair">
            <label>${t('Start date')}<input name="start" type="date" required value="${todayIso()}"></label>
            <label>${t('Number of days')}<input name="count" type="number" min="1" max="60" value="3" required inputmode="numeric"></label>
          </div>
          <label>${t('Currency')}<select name="currency">${currencySelectHtml('HKD')}</select></label>
          <div class="import-divider"><span>${zh ? '或者' : 'or'}</span></div>
          <button type="button" id="sheet-import-trip" class="wide import-in-sheet">${zh ? '匯入行程備份 (.json)' : 'Import trip backup (.json)'}</button>`}`,
        onOpen: root => {
          root.querySelector('[name=name]')?.focus();
          root.querySelector('#sheet-import-trip')?.addEventListener('click', () => {
            const inp = document.getElementById('import-file');
            if (inp) {
              closeSheet();
              inp.click();
            }
          });
        },
        onSubmit: f => {
          const name = f.get('name').trim();
          if (!name) return sheetError('A name is required.');
          const currency = (f.get('currency') || 'HKD').trim().toUpperCase() || 'HKD';
          if (editing) {
            Object.assign(tr, { name, currency });
            saveDb();
            closeSheet();
            route();
            return;
          }
          const count = Math.min(60, Math.max(1, parseInt(f.get('count'), 10) || 1));
          const start = f.get('start') || todayIso();
          const nt = {
            id: uid('trip'),
            name,
            currency,
            members: [{ id: uid('m'), name: 'You' }],
            spots: [],
            expenses: [],
            days: Array.from({ length: count }, (_, i) => ({
              id: uid('d' + (i + 1)),
              date: addDays(start, i),
              title: '',
              place: '',
              items: []
            }))
          };
          db.trips.push(nt);
          saveDb();
          resetTripViewState();
          closeSheet();
          go(`#/trip/${nt.id}/days`);
        }
      });
    };
  }

  if (typeof window.importTrip === 'function') {
    window.importTrip = async function (e) {
      const file = e.target.files[0];
      if (!file) return;
      try {
        if (file.size > 3e6) throw Error('Backup file is too large.');
        const data = JSON.parse(await file.text());
        const tr = data.trip;
        if (data.version !== 3 || !tr || !Array.isArray(tr.days) || !Array.isArray(tr.spots) || !Array.isArray(tr.expenses) || !Array.isArray(tr.members)) {
          throw Error('Not a trip backup.');
        }
        if (getTrip(tr.id)) tr.id = uid('trip');
        if (!tr.members.length) tr.members = [{ id: uid('m'), name: 'You' }];
        delete tr.shareId;
        tr.updatedAt = Date.now();
        db.trips.push(tr);
        saveDb();
        resetTripViewState();
        toast('Imported');
        go(`#/trip/${tr.id}/days`);
      } catch (err) {
        toast(err.message || 'Import failed');
      } finally {
        e.target.value = '';
      }
    };
  }

  if (typeof window.renderExpensesTab === 'function') {
    const origRenderExpenses = window.renderExpensesTab;
    window.renderExpensesTab = function () {
      const res = origRenderExpenses.apply(this, arguments);
      const btn = document.getElementById('members');
      const tr = typeof trip === 'function' ? trip() : null;
      if (btn && tr) {
        const zh = typeof language !== 'undefined' && language === 'zh';
        btn.className = 'members-cta';
        btn.textContent = zh
          ? `+ 新增 / 管理成員 (${tr.members.length})`
          : `+ Add / Manage members (${tr.members.length})`;
      }
      return res;
    };
  }

  window.addEventListener('DOMContentLoaded', () => setTimeout(decorateTripHeaderAndCards, 80));
})();
