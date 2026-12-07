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
      input.value = labelFor(sel.value);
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
        list.hidden = false;
      }

      function pick(val) {
        sel.value = val;
        input.value = labelFor(val);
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
          input.value = labelFor(sel.value);
          list.hidden = true;
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (list.hidden) renderList(input.value === labelFor(sel.value) ? '' : input.value);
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
          if (chosen && input.value.trim() !== labelFor(sel.value)) {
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
          input.value = labelFor(sel.value);
        }, 120);
      });
      sel.addEventListener('change', () => {
        input.value = labelFor(sel.value);
      });

      sel.classList.add('cur-native-hidden');
      sel.parentNode.insertBefore(wrap, sel);
      wrap.appendChild(sel);
      wrap.appendChild(input);
      wrap.appendChild(list);
    });
  }

  function watchSheetForCurrency() {
    const body = document.getElementById('sheet-body');
    if (!body || body.dataset.curWatched) return;
    body.dataset.curWatched = '1';
    const mo = new MutationObserver(() => upgradeCurrencySelects(body));
    mo.observe(body, { childList: true, subtree: true });
    upgradeCurrencySelects(body);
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

  function updateRouteModesUI() {
    const box = document.querySelector('#route-panel .rp-modes');
    if (!box) return;
    if (typeof routeTravel !== 'undefined' && routeTravel === 'bicycling') routeTravel = 'driving';
    const zh = typeof language !== 'undefined' && language === 'zh';
    const modes = [
      ['driving', '🚗', zh ? '駕車' : 'By car'],
      ['transit', '🚆', zh ? '公共交通' : 'By public transport'],
      ['walking', '🚶', zh ? '步行' : 'By walk']
    ];
    box.innerHTML = modes.map(([k, ico, label]) =>
      `<button type="button" class="rp-mode-pill user-text" data-rp-mode="${k}" aria-pressed="${typeof routeTravel !== 'undefined' && routeTravel === k}" aria-label="${label}">${ico} ${label}</button>`
    ).join('');
  }

  if (typeof window.renderRoutePanel === 'function') {
    const origRenderRoutePanel = window.renderRoutePanel;
    window.renderRoutePanel = function () {
      if (typeof routeTravel !== 'undefined' && routeTravel === 'bicycling') routeTravel = 'driving';
      const res = origRenderRoutePanel.apply(this, arguments);
      updateRouteModesUI();
      return res;
    };
  }

  /* Pin-anchored minimalistic Overview callout (MapLibre GL unified) */
  let pinMoveHandler = null;
  let pinAnchoredSpot = null;
  let spotCardObserver = null;

  function resolveSpot(arg) {
    if (arg && typeof arg === 'object' && typeof arg.lat === 'number' && typeof arg.lon === 'number') return arg;
    const id = typeof arg === 'string' ? arg : (typeof activeSpotId !== 'undefined' ? activeSpotId : null);
    const tr = typeof trip === 'function' ? trip() : null;
    if (!id || !tr || !Array.isArray(tr.spots)) return null;
    return tr.spots.find(x => x.id === id) || null;
  }

  function clearPinAnchor() {
    if (pinMoveHandler && typeof glMap !== 'undefined' && glMap?.off) {
      try { glMap.off('move', pinMoveHandler); } catch {}
    }
    pinMoveHandler = null;
    pinAnchoredSpot = null;
  }

  function positionPinCard() {
    const s = pinAnchoredSpot;
    const card = document.getElementById('spot-card');
    const shell = document.querySelector('.map-shell');
    if (!s || !card || card.hidden || !shell) return;
    if (typeof s.lon !== 'number' || typeof s.lat !== 'number') return;
    const mapInst = typeof glMap !== 'undefined' ? glMap : window.glMap;
    if (!mapInst || typeof mapInst.project !== 'function') return;
    const pt = mapInst.project([s.lon, s.lat]);
    if (!pt) return;
    const sw = shell.clientWidth || 360;
    const sh = shell.clientHeight || 300;
    const cw = card.offsetWidth || 210;
    const ch = card.offsetHeight || 86;
    const pad = 8;
    const left = Math.max(pad, Math.min(sw - cw - pad, Math.round(pt.x - cw / 2)));
    let top = Math.round(pt.y - ch - 20);
    const below = top < 74 && (pt.y + 20 + ch < sh - 6);
    if (below) top = Math.round(pt.y + 20);
    else top = Math.max(70, top);
    card.classList.toggle('below', below);
    const ax = Math.max(14, Math.min(cw - 14, Math.round(pt.x - left)));
    card.style.setProperty('--ax', ax + 'px');
    card.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  }

  function attachPinMiniCard(arg) {
    const card = document.getElementById('spot-card');
    const spot = resolveSpot(arg);
    if (!card || card.hidden || !spot) {
      clearPinAnchor();
      return;
    }
    clearPinAnchor();
    card.classList.remove('gl-dock-card');
    card.classList.add('pin-mini-card');
    const sub = card.querySelector('.spot-head small');
    if (sub) {
      const tr = typeof trip === 'function' ? trip() : null;
      const dayNums = [];
      if (tr && Array.isArray(tr.days)) {
        tr.days.forEach((d, idx) => {
          const inDay = (d.items || []).some(it => it.spotId === spot.id);
          if (inDay) dayNums.push(idx + 1);
        });
      }
      const zh = typeof language !== 'undefined' && language === 'zh';
      if (dayNums.length) {
        sub.textContent = zh ? `第 ${dayNums.join('・')} 天` : `Day ${dayNums.join(' · ')}`;
        sub.style.display = '';
      } else {
        sub.textContent = '';
        sub.style.display = 'none';
      }
    }
    pinAnchoredSpot = spot;
    requestAnimationFrame(() => {
      positionPinCard();
      setTimeout(positionPinCard, 40);
    });
    const mapInst = typeof glMap !== 'undefined' ? glMap : window.glMap;
    if (mapInst?.on) {
      pinMoveHandler = () => positionPinCard();
      mapInst.on('move', pinMoveHandler);
    }
  }

  function watchSpotCard() {
    const card = document.getElementById('spot-card');
    if (!card) return;
    if (spotCardObserver) spotCardObserver.disconnect();
    spotCardObserver = new MutationObserver(() => {
      if (card.hidden) clearPinAnchor();
      else attachPinMiniCard();
    });
    spotCardObserver.observe(card, { attributes: true, attributeFilter: ['hidden'], childList: true });
  }

  if (typeof window.showSpotCard === 'function') {
    const origShowSpotCard = window.showSpotCard;
    window.showSpotCard = function (arg) {
      const res = origShowSpotCard.apply(this, arguments);
      setTimeout(() => attachPinMiniCard(arg), 0);
      return res;
    };
  }
  if (typeof window.hideSpotCard === 'function') {
    const origHideSpotCard = window.hideSpotCard;
    window.hideSpotCard = function () {
      clearPinAnchor();
      return origHideSpotCard.apply(this, arguments);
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

    const bar = document.querySelector('.bar.trip-bar');
    if (bar) {
      const menuBtn = bar.querySelector('[data-trip-menu]');
      const tid = menuBtn?.dataset.tripMenu;
      const tr = tid && typeof getTrip === 'function' ? getTrip(tid) : null;
      let sub = bar.querySelector('.trip-bar-sub');
      if (!sub) {
        sub = document.createElement('div');
        sub.className = 'trip-bar-sub';
        bar.appendChild(sub);
      }
      if (canSync && tid) {
        let sb = sub.querySelector('.share-aqua-bar');
        if (!sb) {
          sb = document.createElement('button');
          sb.type = 'button';
          sb.className = 'share-aqua-btn share-aqua-bar user-text';
          sb.addEventListener('click', e => {
            e.preventDefault();
            e.stopPropagation();
            if (typeof shareTripSheet === 'function') shareTripSheet(tid);
          });
          sub.insertBefore(sb, sub.firstChild);
        }
        sb.textContent = tr?.shareId ? (zh ? `分享 · ${tr.shareId}` : `Share · ${tr.shareId}`) : (zh ? '分享行程' : 'Share trip');
      } else {
        let spacer = sub.querySelector('.trip-bar-spacer');
        if (!spacer && !sub.querySelector('.share-aqua-bar')) {
          spacer = document.createElement('span');
          spacer.className = 'trip-bar-spacer';
          sub.insertBefore(spacer, sub.firstChild);
        }
      }
      const lang = bar.querySelector('.lang-toggle, .lang-pill, [data-lang-toggle], #lang-toggle, .language');
      if (lang && lang.parentNode !== sub) sub.appendChild(lang);
    }

    dockPullTab();
    watchSpotCard();
    watchSheetForCurrency();
    updateRouteModesUI();
  }

  document.addEventListener('click', e => {
    if (e.target.closest?.('.hdr-pull-tab')) setTimeout(dockPullTab, 20);
  });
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
        clearPinAnchor();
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
          <label>${t('Trip name')}<input name="name" required maxlength="80" value="${esc(tr?.name || '')}" placeholder="e.g. Kyoto Autumn Trip"></label>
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
