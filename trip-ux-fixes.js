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

  const DEST_PRESETS = [
    { name: 'Tokyo', zh: '東京', cur: 'JPY', center: [35.6762, 139.6503] },
    { name: 'Osaka / Kyoto', zh: '大阪 / 京都', cur: 'JPY', center: [34.6937, 135.5023] },
    { name: 'Taipei', zh: '台北', cur: 'TWD', center: [25.0330, 121.5654] },
    { name: 'Seoul', zh: '首爾', cur: 'KRW', center: [37.5665, 126.9780] },
    { name: 'Bangkok', zh: '曼谷', cur: 'THB', center: [13.7563, 100.5018] },
    { name: 'Singapore', zh: '新加坡', cur: 'SGD', center: [1.3521, 103.8198] },
    { name: 'London', zh: '倫敦', cur: 'GBP', center: [51.5074, -0.1278] },
    { name: 'Paris', zh: '巴黎', cur: 'EUR', center: [48.8566, 2.3522] }
  ];

  function diffDaysIso(a, b) {
    if (!a || !b) return 0;
    const da = new Date(a + 'T00:00:00Z');
    const dbDate = new Date(b + 'T00:00:00Z');
    if (isNaN(da) || isNaN(dbDate)) return 0;
    return Math.round((dbDate - da) / 86400000);
  }

  if (typeof window.tripForm === 'function') {
    window.tripForm = function (tr) {
      const editing = !!tr;
      if (editing && typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
      const zh = typeof language !== 'undefined' && language === 'zh';
      const defaultStart = editing ? (tr.days?.[0]?.date || todayIso()) : todayIso();
      const defaultCount = editing ? Math.max(1, tr.days?.length || 1) : 4;
      const defaultEnd = addDays(defaultStart, defaultCount - 1);
      const signedInName = (typeof SYNC !== 'undefined' && SYNC.user?.displayName) ? SYNC.user.displayName.split(/\s+/)[0] : '';

      openSheet({
        title: editing ? (zh ? '編輯旅程設定' : 'Trip settings') : (zh ? '新增 / 匯入旅程' : 'New / Import trip'),
        submit: editing ? t('Save') : (zh ? '建立旅程' : 'Create trip'),
        body: `
          <label>${t('Trip name')}<input name="name" required maxlength="80" value="${esc(editing ? L(tr, 'name') : '')}" placeholder="${esc(zh ? '例如：大阪京都五日遊' : 'e.g. Kyoto Autumn Trip')}"></label>
          <label>${zh ? '目的地 / 城市' : 'Destination / City'}
            <input name="destination" maxlength="100" value="${esc(editing ? (tr.destination || '') : '')}" placeholder="${esc(zh ? '例如：東京、大阪、台北…' : 'e.g. Tokyo, Osaka, Taipei…')}">
          </label>
          <input type="hidden" name="center" value="${esc(editing && Array.isArray(tr.center) ? tr.center.join(',') : '')}">
          ${editing ? `
          <div class="pair">
            <label>${zh ? '開始日期（自動順移全部日子）' : 'Start date (shifts all days)'}<input name="start" type="date" value="${esc(defaultStart)}"></label>
            <label>${t('Currency')}<select name="currency">${currencySelectHtml(tr.currency)}</select></label>
          </div>` : `
          <div class="dest-chips" id="dest-chips" role="group" aria-label="${esc(zh ? '熱門目的地' : 'Popular destinations')}">
            ${DEST_PRESETS.map((p, i) => `<button type="button" class="dest-chip" data-dest-idx="${i}">${esc(zh ? p.zh : p.name)}</button>`).join('')}
          </div>
          <div class="pair">
            <label>${t('Start date')}<input name="start" type="date" required value="${esc(defaultStart)}"></label>
            <label>${zh ? '結束日期' : 'End date'}<input name="end" type="date" required value="${esc(defaultEnd)}"></label>
          </div>
          <div class="pair">
            <label>${t('Number of days')}<input name="count" type="number" min="1" max="60" value="${defaultCount}" required inputmode="numeric"></label>
            <label>${t('Currency')}<select name="currency">${currencySelectHtml('JPY')}</select></label>
          </div>
          <label>${zh ? '同行成員（選填，逗號分隔）' : 'Companions (optional, comma-separated)'}
            <input name="companions" maxlength="240" value="${esc(signedInName)}" placeholder="${esc(zh ? '例如：Toby, Yume' : 'e.g. Toby, Yume')}">
          </label>
          <div class="import-divider"><span>${zh ? '或者直接匯入' : 'or start by importing'}</span></div>
          <div class="new-trip-imports">
            <button type="button" id="sheet-import-xlsx" class="import-in-sheet">📊 ${zh ? '匯入 Excel / 下載範本' : 'Import Excel / Template'}</button>
            <button type="button" id="sheet-import-trip" class="import-in-sheet">📦 ${zh ? '匯入備份 (.json)' : 'Import backup (.json)'}</button>
          </div>`}
        `,
        onOpen: root => {
          upgradeCurrencySelects(root);
          const nameIn = root.querySelector('[name=name]');
          const destIn = root.querySelector('[name=destination]');
          const centerIn = root.querySelector('[name=center]');
          const startIn = root.querySelector('[name=start]');
          const endIn = root.querySelector('[name=end]');
          const countIn = root.querySelector('[name=count]');
          const curSel = root.querySelector('select[name=currency]');

          nameIn?.focus();

          if (!editing) {
            // Sync Start Date <-> End Date <-> Days Count
            startIn?.addEventListener('change', () => {
              const cnt = Math.min(60, Math.max(1, parseInt(countIn?.value, 10) || 1));
              if (startIn.value && endIn) endIn.value = addDays(startIn.value, cnt - 1);
            });
            endIn?.addEventListener('change', () => {
              if (startIn?.value && endIn.value && countIn) {
                const d = diffDaysIso(startIn.value, endIn.value) + 1;
                const clamped = Math.min(60, Math.max(1, d));
                countIn.value = String(clamped);
                if (d < 1) endIn.value = startIn.value;
              }
            });
            countIn?.addEventListener('input', () => {
              const cnt = Math.min(60, Math.max(1, parseInt(countIn.value, 10) || 1));
              if (startIn?.value && endIn) endIn.value = addDays(startIn.value, cnt - 1);
            });

            // Destination quick chips
            root.querySelector('#dest-chips')?.addEventListener('click', e => {
              const btn = e.target.closest('[data-dest-idx]');
              if (!btn) return;
              const preset = DEST_PRESETS[Number(btn.dataset.destIdx)];
              if (!preset) return;
              root.querySelectorAll('.dest-chip').forEach(b => b.classList.toggle('on', b === btn));
              if (destIn) destIn.value = zh ? preset.zh : preset.name;
              if (centerIn) centerIn.value = preset.center.join(',');
              if (curSel) {
                curSel.value = preset.cur;
                curSel.dispatchEvent(new Event('change', { bubbles: true }));
              }
              if (nameIn && !nameIn.value.trim()) {
                nameIn.value = zh ? `${preset.zh}之旅` : `${preset.name} Trip`;
              }
            });

            // Direct Import Excel / Template shortcut
            root.querySelector('#sheet-import-xlsx')?.addEventListener('click', () => {
              const nm = (nameIn?.value || '').trim() || (zh ? '新旅程' : 'New Trip');
              const cur = (curSel?.value || 'JPY').trim().toUpperCase() || 'JPY';
              const st = startIn?.value || todayIso();
              const cnt = Math.min(60, Math.max(1, parseInt(countIn?.value, 10) || 4));
              const rawComp = String(root.querySelector('[name=companions]')?.value || '').split(/[,，、]+/).map(s => s.trim()).filter(Boolean);
              const members = (rawComp.length ? rawComp : [t('You')]).slice(0, 20).map((mName, idx) => ({ id: uid('m'), name: mName.slice(0, 40), role: idx === 0 ? 'owner' : 'guest' }));
              const nt = {
                id: uid('trip'), name: nm, currency: cur,
                destination: (destIn?.value || '').trim(),
                members, spots: [], expenses: [], settlements: [], shopping: [], essentials: [],
                days: Array.from({ length: cnt }, (_, i) => ({ id: uid('d' + (i + 1)), date: addDays(st, i), title: '', place: '', items: [] }))
              };
              const cParts = String(centerIn?.value || '').split(',').map(Number);
              if (cParts.length === 2 && Number.isFinite(cParts[0]) && Number.isFinite(cParts[1])) nt.center = cParts;
              db.trips.push(nt);
              saveDb();
              resetTripViewState();
              closeSheet();
              go(`#/trip/${nt.id}/days`);
              setTimeout(() => window.tripXlsxImportSheet?.(nt), 120);
            });

            root.querySelector('#sheet-import-trip')?.addEventListener('click', () => {
              const inp = document.getElementById('import-file');
              if (inp) {
                closeSheet();
                inp.click();
              }
            });
          }
        },
        onSubmit: async f => {
          const name = f.get('name').trim();
          if (!name) return sheetError('A name is required.');
          const currency = (f.get('currency') || 'JPY').trim().toUpperCase() || 'JPY';
          const destination = String(f.get('destination') || '').trim().slice(0, 100);
          const cParts = String(f.get('center') || '').split(',').map(Number);
          const parsedCenter = (cParts.length === 2 && Number.isFinite(cParts[0]) && Number.isFinite(cParts[1])) ? cParts : null;

          if (editing) {
            const snap = typeof snapshot === 'function' ? snapshot(tr) : null;
            if (typeof setL === 'function') setL(tr, 'name', name);
            else tr.name = name;
            tr.destination = destination;
            if (parsedCenter) tr.center = parsedCenter;

            // Shift all day dates proportionally when Start Date changes
            const newStart = String(f.get('start') || '').trim();
            const oldStart = tr.days?.[0]?.date || '';
            let shiftedDays = 0;
            if (newStart && oldStart && newStart !== oldStart) {
              const delta = diffDaysIso(oldStart, newStart);
              if (delta !== 0) {
                tr.days.forEach(d => { if (d.date) d.date = addDays(d.date, delta); });
                shiftedDays = delta;
              }
            }

            // Preserve FX conversion when editing currency on a trip with expenses/budget
            const oldCur = String(tr.currency || 'JPY').toUpperCase();
            const hasMoney = (tr.expenses || []).length > 0 || (tr.settlements || []).length > 0 || (tr.budget || 0) > 0;
            if (currency !== oldCur && hasMoney && typeof convertTripCurrency === 'function') {
              const live = typeof fxLive === 'function' ? await fxLive(oldCur, currency) : null;
              const rate = live?.rate || (typeof fxLast === 'function' ? fxLast(oldCur, currency)?.rate : 0) || 0;
              if (!(rate > 0)) {
                return sheetError(zh
                  ? `未能取得 ${oldCur} → ${currency} 匯率，請先連線再變更旅程幣別。`
                  : `Could not fetch ${oldCur} → ${currency} rate. Connect online to convert existing expenses.`);
              }
              convertTripCurrency(tr, currency, rate);
              toast(zh
                ? `已按匯率將所有開支由 ${oldCur} 換算為 ${currency}`
                : `Converted all trip expenses from ${oldCur} to ${currency}`);
            } else {
              tr.currency = currency;
            }
            tr.updatedAt = Date.now();
            saveDb();
            closeSheet();
            if (window.tabDirty) window.tabDirty.map = window.tabDirty.days = window.tabDirty.expenses = window.tabDirty.shop = true;
            route();
            if (shiftedDays && snap && typeof undoToast === 'function') {
              undoToast(zh ? `已將全部日子順移 ${shiftedDays > 0 ? '+' : ''}${shiftedDays} 天` : `Shifted all trip dates by ${shiftedDays > 0 ? '+' : ''}${shiftedDays}d`, snap);
            }
            return;
          }

          const count = Math.min(60, Math.max(1, parseInt(f.get('count'), 10) || 1));
          const start = f.get('start') || todayIso();
          const rawComp = String(f.get('companions') || '').split(/[,，、]+/).map(s => s.trim()).filter(Boolean);
          const members = (rawComp.length ? rawComp : [t('You')]).slice(0, 20).map((mName, idx) => ({
            id: uid('m'),
            name: mName.slice(0, 40),
            role: idx === 0 ? 'owner' : 'guest'
          }));
          const nt = {
            id: uid('trip'),
            name,
            currency,
            destination,
            ...(parsedCenter ? { center: parsedCenter } : {}),
            members,
            spots: [],
            expenses: [],
            settlements: [],
            shopping: [],
            essentials: [],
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(decorateTripHeaderAndCards, 80), { once: true });
  } else {
    setTimeout(decorateTripHeaderAndCards, 80);
  }
})();
