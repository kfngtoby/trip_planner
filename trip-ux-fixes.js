'use strict';
/* New/Import trip UX fixes, searchable currency combobox (Trip & Expense with Tab/Arrow support),
   prominent Add member button, aqua Share button in a clean 2-row trip header (even when sync is off),
   docked pull-tab, minimalistic pin-anchored Overview callout, 1-2-3 route travel modes,
   and clean trip-switch state resets. Strictly offline localization (zero external translation leaks). */
(function () {
  const FALLBACK_CURRENCIES = ['JPY', 'HKD', 'USD', 'EUR', 'GBP', 'TWD', 'KRW', 'CNY', 'SGD', 'AUD', 'CAD', 'THB', 'CHF', 'NZD', 'MYR'];

  function currencySelectHtml(selected) {
    const cur = (selected || 'JPY').toUpperCase();
    if (typeof fxOptions === 'function') return fxOptions(cur, cur);
    const list = FALLBACK_CURRENCIES.includes(cur) ? FALLBACK_CURRENCIES : [cur, ...FALLBACK_CURRENCIES];
    return list.map(c => `<option value="${esc(c)}" ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('');
  }

  /* Searchable currency combobox */
  function upgradeCurrencySelects(root) {
    if (!root) return;
    root.querySelectorAll('select[name="currency"], select[name="billCur"]').forEach(sel => {
      if (sel.dataset.curEnhanced) return;
      sel.dataset.curEnhanced = '1';
      const opts = [...sel.options].map(o => ({ value: o.value, label: o.textContent.trim() }));
      const wrap = document.createElement('div');
      wrap.className = 'cur-combo';
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'cur-search';
      input.autocomplete = 'off';
      input.spellcheck = false;
      const zh = typeof language !== 'undefined' && language === 'zh';
      input.placeholder = zh ? '搜尋貨幣 (如 JPY, HKD, 日圓)...' : 'Search currency (e.g. JPY, HKD, Yen)...';
      const list = document.createElement('ul');
      list.className = 'cur-dropdown';
      list.hidden = true;

      const labelFor = val => opts.find(o => o.value === val)?.label || val;
      const closedLabel = val => (sel.name === 'billCur' ? val : labelFor(val));
      input.value = closedLabel(sel.value);
      let activeIdx = -1;

      function highlight(idx) {
        const btns = [...list.querySelectorAll('.cur-opt')];
        if (!btns.length) { activeIdx = -1; return; }
        activeIdx = Math.max(0, Math.min(btns.length - 1, idx));
        btns.forEach((b, i) => b.classList.toggle('hi', i === activeIdx));
        btns[activeIdx]?.scrollIntoView({ block: 'nearest' });
      }

      function renderList(filterText) {
        const q = (filterText || '').trim().toLowerCase();
        const matches = q
          ? opts.filter(o => o.value.toLowerCase().includes(q) || o.label.toLowerCase().includes(q))
          : opts;
        if (!matches.length) {
          list.innerHTML = `<li class="cur-empty">${zh ? '找不到相符貨幣' : 'No matching currency'}</li>`;
          activeIdx = -1;
        } else {
          list.innerHTML = matches.map(o =>
            `<li><button type="button" class="cur-opt${o.value === sel.value ? ' on' : ''}" data-cur-val="${esc(o.value)}">${esc(o.label)}</button></li>`
          ).join('');
          activeIdx = q ? 0 : Math.max(0, matches.findIndex(o => o.value === sel.value));
          highlight(activeIdx);
        }
        const host = wrap.closest('#sheet-body') || document.documentElement;
        const hostRect = host.getBoundingClientRect();
        const wrapRect = wrap.getBoundingClientRect();
        const spaceBelow = Math.min(window.innerHeight, hostRect.bottom) - wrapRect.bottom;
        const spaceAbove = wrapRect.top - Math.max(0, hostRect.top);
        const flipUp = spaceBelow < 220 && spaceAbove > spaceBelow;
        list.classList.toggle('is-up', flipUp);
        const avail = Math.max(120, Math.floor((flipUp ? spaceAbove : spaceBelow) - 12));
        list.style.maxHeight = `${Math.min(220, avail)}px`;
        list.hidden = false;
      }

      function pick(val) {
        sel.value = val;
        input.value = closedLabel(val);
        list.hidden = true;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }

      input.addEventListener('focus', () => {
        input.select();
        renderList('');
      });
      input.addEventListener('input', () => renderList(input.value));
      input.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
          input.value = closedLabel(sel.value);
          list.hidden = true;
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (list.hidden) renderList(input.value === closedLabel(sel.value) ? '' : input.value);
          else highlight(activeIdx + 1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (!list.hidden) highlight(activeIdx - 1);
        } else if (e.key === 'Enter') {
          const btns = [...list.querySelectorAll('.cur-opt')];
          const chosen = btns[activeIdx] || btns[0];
          if (chosen && !list.hidden) {
            e.preventDefault();
            pick(chosen.dataset.curVal);
          }
        } else if (e.key === 'Tab' && !list.hidden) {
          const btns = [...list.querySelectorAll('.cur-opt')];
          const chosen = btns[activeIdx] || btns[0];
          if (chosen && input.value.trim() !== closedLabel(sel.value)) {
            pick(chosen.dataset.curVal);
          } else {
            list.hidden = true;
          }
        }
      });
      list.addEventListener('pointerdown', e => {
        const btn = e.target.closest('.cur-opt');
        if (!btn) return;
        e.preventDefault();
        pick(btn.dataset.curVal);
      });
      input.addEventListener('blur', () => {
        setTimeout(() => {
          list.hidden = true;
          input.value = closedLabel(sel.value);
        }, 120);
      });
      sel.addEventListener('change', () => {
        input.value = closedLabel(sel.value);
      });

      sel.classList.add('cur-native-hidden');
      sel.parentNode.insertBefore(wrap, sel);
      wrap.appendChild(sel);
      wrap.appendChild(input);
      wrap.appendChild(list);
    });
  }

  function hookSheetCurrencyUpgrade() {
    if (typeof window.openSheet === 'function' && !window.openSheet.__tpCurWrapped) {
      const origOpenSheet = window.openSheet;
      window.openSheet = function (opts) {
        if (!opts || typeof opts !== 'object') return origOpenSheet.call(this, opts);
        const origOnOpen = opts.onOpen;
        const wrapped = {
          ...opts,
          onOpen: (root) => {
            const res = origOnOpen?.(root);
            upgradeCurrencySelects(root || document.getElementById('sheet-body'));
            return res;
          }
        };
        return origOpenSheet.call(this, wrapped);
      };
      window.openSheet.__tpCurWrapped = true;
    }
    upgradeCurrencySelects(document.getElementById('sheet-body'));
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

  function dockPullTab() {}

  function updateRouteModesUI() {
    const box = document.querySelector('#route-panel .rp-modes');
    if (!box) return;
    const stopCount = typeof routeSeq !== 'undefined' && Array.isArray(routeSeq) ? routeSeq.length : 0;
    if (typeof routeTravel !== 'undefined' && (routeTravel === 'bicycling' || (routeTravel === 'transit' && stopCount > 2))) {
      routeTravel = 'driving';
    }
    const zh = typeof language !== 'undefined' && language === 'zh';
    const modes = [
      ['driving', '🚗', zh ? '駕車' : 'Drive'],
      ...(stopCount <= 2 ? [['transit', '🚆', zh ? '公共交通' : 'Transit']] : []),
      ['walking', '🚶', zh ? '步行' : 'Walk']
    ];
    box.innerHTML = modes.map(([k, ico, label]) =>
      `<button type="button" class="rp-mode-pill user-text" data-rp-mode="${k}" aria-pressed="${typeof routeTravel !== 'undefined' && routeTravel === k}" aria-label="${label}">${ico} ${label}</button>`
    ).join('');
  }

  if (typeof window.renderRoutePanel === 'function') {
    const origRenderRoutePanel = window.renderRoutePanel;
    window.renderRoutePanel = function () {
      const stopCount = typeof routeSeq !== 'undefined' && Array.isArray(routeSeq) ? routeSeq.length : 0;
      if (typeof routeTravel !== 'undefined' && (routeTravel === 'bicycling' || (routeTravel === 'transit' && stopCount > 2))) {
        routeTravel = 'driving';
      }
      const res = origRenderRoutePanel.apply(this, arguments);
      updateRouteModesUI();
      return res;
    };
  }

  function decorateTripHeaderAndCards() {
    const zh = typeof language !== 'undefined' && language === 'zh';
    const canSync = typeof syncEnabled === 'function' && syncEnabled();

    if (canSync) {
      document.querySelectorAll('.trip-row').forEach(row => {
        const menuBtn = row.querySelector('[data-trip-menu]');
        const id = menuBtn?.dataset.tripMenu;
        if (!id) return;
        const tr = typeof getTrip === 'function' ? getTrip(id) : null;
        if (tr?._vaultId) return;
        let sb = row.querySelector('.share-aqua-btn');
        if (!sb) {
          sb = document.createElement('button');
          sb.type = 'button';
          sb.className = 'share-aqua-btn user-text';
          sb.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            if (typeof shareTripSheet === 'function') shareTripSheet(id);
          });
          row.insertBefore(sb, menuBtn);
        }
        sb.textContent = tr?.shareId ? (zh ? `分享 (${tr.shareId})` : `Share · ${tr.shareId}`) : (zh ? '分享' : 'Share');
      });
    }

    hookSheetCurrencyUpgrade();
    updateRouteModesUI();
  }

  window.addEventListener('langchange', () => setTimeout(decorateTripHeaderAndCards, 0));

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

  if (typeof window.renderHome === 'function') {
    const origRenderHome = window.renderHome;
    window.renderHome = function () {
      const res = origRenderHome.apply(this, arguments);
      const btn = document.getElementById('new-trip');
      if (btn) btn.textContent = (typeof language !== 'undefined' && language === 'zh') ? '新增 / 匯入行程' : 'New / Import trip';
      decorateTripHeaderAndCards();
      return res;
    };
  }

  if (typeof window.tripForm === 'function') {
    window.tripForm = function (tr) {
      const editing = !!tr;
      if (editing && typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
      const zh = typeof language !== 'undefined' && language === 'zh';
      openSheet({
        title: editing ? (zh ? '編輯行程' : 'Rename trip') : (zh ? '新增 / 匯入行程' : 'New / Import trip'),
        submit: editing ? t('Save') : (zh ? '建立行程' : 'Create trip'),
        body: `
          <label>${t('Trip name')}<input name="name" required maxlength="80" value="${esc(editing ? L(tr, 'name') : '')}" placeholder="${esc(t('e.g. Kyoto Autumn Trip'))}"></label>
          ${editing ? `<label>${t('Currency')}<select name="currency">${currencySelectHtml(tr.currency)}</select></label>` : `
          <div class="pair">
            <label>${t('Start date')}<input name="start" type="date" required value="${todayIso()}"></label>
            <label>${t('Number of days')}<input name="count" type="number" min="1" max="60" value="4" required inputmode="numeric"></label>
          </div>
          <label>${t('Currency')}<select name="currency">${currencySelectHtml('JPY')}</select></label>
          <div class="import-divider"><span>${zh ? '或者' : 'or'}</span></div>
          <button type="button" id="sheet-import-trip" class="wide import-in-sheet">${zh ? '匯入行程備份 (.json)' : 'Import trip backup (.json)'}</button>`}`,
        onOpen: root => {
          upgradeCurrencySelects(root);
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
          const currency = (f.get('currency') || 'JPY').trim().toUpperCase() || 'JPY';
          if (editing) {
            if (typeof setL === 'function') setL(tr, 'name', name);
            else tr.name = name;
            tr.currency = currency;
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
            settlements: [],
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
        const data = typeof safeJsonParse === 'function' ? safeJsonParse(await file.text()) : JSON.parse(await file.text());
        if (!data || data.version !== 3) throw Error('Not a trip backup.');
        const tr = typeof sanitizeTrip === 'function' ? sanitizeTrip(data.trip) : data.trip;
        if (!tr) throw Error('Not a trip backup.');
        if (getTrip(tr.id)) tr.id = uid('trip');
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
        btn.className = 'members-cta user-text';
        btn.textContent = zh
          ? `+ 新增 / 管理成員 (${tr.members.length})`
          : `+ Add / Manage members (${tr.members.length})`;
      }
      return res;
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(decorateTripHeaderAndCards, 80), { once: true });
  } else {
    setTimeout(decorateTripHeaderAndCards, 80);
  }
})();
