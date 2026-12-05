'use strict';
/* New/Import trip UX fixes, searchable currency combobox (Trip & Expense with Tab/Arrow support),
   live Hong Kong Traditional Chinese translation for all user-entered itinerary & pin text,
   prominent Add member button, aqua Share button in a clean 2-row trip header (even when sync is off),
   docked pull-tab, minimalistic pin-anchored Overview callout, 1-2-3 route travel modes,
   and clean trip-switch state resets. */
(function () {
  const FALLBACK_CURRENCIES = ['HKD', 'JPY', 'USD', 'EUR', 'GBP', 'TWD', 'KRW', 'CNY', 'SGD', 'AUD', 'CAD', 'THB', 'CHF', 'NZD', 'MYR'];

  function currencySelectHtml(selected) {
    const cur = (selected || 'HKD').toUpperCase();
    if (typeof fxOptions === 'function') return fxOptions(cur, cur);
    const list = FALLBACK_CURRENCIES.includes(cur) ? FALLBACK_CURRENCIES : [cur, ...FALLBACK_CURRENCIES];
    return list.map(c => `<option value="${esc(c)}" ${c === cur ? 'selected' : ''}>${esc(c)}</option>`).join('');
  }

  /* Live Hong Kong Traditional Chinese translation for user-entered itinerary items & map pins */
  const HK_CACHE_KEY = 'trips_zh_hk_cache_v1';
  const HK_GLOSSARY = [
    [/飯店/g, '酒店'], [/計程車/g, '的士'], [/公車/g, '巴士'], [/捷運/g, '地鐵'],
    [/冰淇淋/g, '雪糕'], [/起司/g, '芝士'], [/購物中心/g, '商場'], [/便利商店/g, '便利店'],
    [/伴手禮/g, '手信'], [/逛街/g, '行街'], [/宵夜/g, '消夜'], [/早午餐/g, 'Brunch'],
    [/拉麵店/g, '拉麵店'], [/美術館/g, '美術館'], [/車站/g, '車站']
  ];
  const TRANSLATE_SEL = [
    '.user-text', '.stop-title', '.stop-name', '.stop-note',
    '.day-head h3', '.day-head small', '.day-title', '.day-place',
    '.place-text strong', '.place-text small', '.pi-name',
    '.spot-head strong', '.cat-group li strong', '.cat-group li small',
    '.trip-row strong'
  ].join(', ');
  let hkCache = (() => {
    try { return JSON.parse(localStorage.getItem(HK_CACHE_KEY) || '{}'); } catch { return {}; }
  })();
  const hkInFlight = new Map();

  function saveHkCache() {
    try {
      const keys = Object.keys(hkCache);
      if (keys.length > 500) keys.slice(0, keys.length - 420).forEach(k => delete hkCache[k]);
      localStorage.setItem(HK_CACHE_KEY, JSON.stringify(hkCache));
    } catch {}
  }

  function polishHk(text) {
    let out = String(text || '').trim();
    for (const [re, rep] of HK_GLOSSARY) out = out.replace(re, rep);
    return out;
  }

  function needsZhTranslation(text) {
    const s = (text || '').trim();
    if (!s || s.length < 2 || s.length > 320) return false;
    if (!/[A-Za-z]{2,}/.test(s)) return false;
    if (/^(HKD|JPY|USD|EUR|GBP|TWD|KRW|CNY|SGD|AUD|CAD|THB|CHF|NZD|MYR|Day\s*\d+|D\d+|W\d+|JR|OK|EN|KM)$/i.test(s)) return false;
    if (/^https?:\/\//i.test(s)) return false;
    return true;
  }

  async function translateToHk(text) {
    if (hkCache[text]) return hkCache[text];
    if (hkInFlight.has(text)) return hkInFlight.get(text);
    const p = (async () => {
      let translated = '';
      try {
        const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-TW&dt=t&q=${encodeURIComponent(text)}`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.[0])) {
            translated = data[0].map(seg => seg?.[0] || '').join('');
          }
        }
      } catch {}
      if (!translated) {
        try {
          const res = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|zh-HK`);
          if (res.ok) {
            const data = await res.json();
            translated = data?.responseData?.translatedText || '';
          }
        } catch {}
      }
      translated = polishHk(translated);
      if (translated && translated.toLowerCase() !== text.toLowerCase()) {
        hkCache[text] = translated;
        saveHkCache();
        return translated;
      }
      return text;
    })();
    hkInFlight.set(text, p);
    try { return await p; } finally { hkInFlight.delete(text); }
  }

  let transTimer = null;
  function scheduleTranslation() {
    clearTimeout(transTimer);
    transTimer = setTimeout(applyLiveUserTextTranslation, 120);
  }

  function applyLiveUserTextTranslation() {
    const isZh = typeof language !== 'undefined' && language === 'zh';
    const nodes = document.querySelectorAll(TRANSLATE_SEL);
    const pending = [];
    nodes.forEach(el => {
      if (el.closest('input, textarea, select, [contenteditable="true"], .share-aqua-btn, .members-cta, .rp-mode-pill, .disc-pref-dropdown, .cur-dropdown')) return;
      if (el.children.length > 0) return;
      if (!isZh) {
        if (el.dataset.origText !== undefined) {
          el.textContent = el.dataset.origText;
          delete el.dataset.origText;
        }
        return;
      }
      const orig = el.dataset.origText !== undefined ? el.dataset.origText : el.textContent.trim();
      if (!needsZhTranslation(orig)) return;
      el.dataset.origText = orig;
      if (hkCache[orig]) {
        if (el.textContent !== hkCache[orig]) el.textContent = hkCache[orig];
      } else {
        pending.push({ el, orig });
      }
    });
    if (!isZh || !pending.length) return;
    const unique = [...new Set(pending.map(x => x.orig))].slice(0, 80);
    unique.forEach(text => {
      translateToHk(text).then(zhText => {
        if (typeof language === 'undefined' || language !== 'zh') return;
        pending.forEach(item => {
          if (item.orig === text && item.el.isConnected && item.el.dataset.origText === text) {
            item.el.textContent = zhText;
          }
        });
      });
    });
  }

  function watchAppForTranslation() {
    const appEl = document.getElementById('app');
    if (!appEl || appEl.dataset.zhWatched) return;
    appEl.dataset.zhWatched = '1';
    new MutationObserver(() => {
      if (typeof language !== 'undefined' && language === 'zh') scheduleTranslation();
    }).observe(appEl, { childList: true, subtree: true });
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

  /* Pin-anchored minimalistic Overview callout */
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
    let pt = null;
    if (typeof glMap !== 'undefined' && glMap?.project) {
      pt = glMap.project([s.lon, s.lat]);
    } else if (typeof lmap !== 'undefined' && lmap?.latLngToContainerPoint) {
      pt = lmap.latLngToContainerPoint([s.lat, s.lon]);
    }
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
          const inDay = (spot.days || []).includes(d.id) || (d.items || []).some(it => it.spotId === spot.id);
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
    if (typeof glMap !== 'undefined' && glMap?.on) {
      pinMoveHandler = () => positionPinCard();
      glMap.on('move', pinMoveHandler);
    }
    applyLiveUserTextTranslation();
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

    /* Always build 2-row .trip-bar-sub so header height matches .view-days CSS even when sync is off */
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
    watchAppForTranslation();
    updateRouteModesUI();
    applyLiveUserTextTranslation();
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
        btn.className = 'members-cta user-text';
        btn.textContent = zh
          ? `+ 新增 / 管理成員 (${tr.members.length})`
          : `+ Add / Manage members (${tr.members.length})`;
      }
      setTimeout(applyLiveUserTextTranslation, 0);
      return res;
    };
  }

  /* Patch Jan 1 (d01) with Mitsui Outlet Park Kisarazu CASIO Fukubukuro battle plan */
  function patchJan1Kisarazu() {
    const KEY = 'trip_patch_kisarazu_d01_v1';
    try {
      if (localStorage.getItem(KEY) || typeof db === 'undefined' || !Array.isArray(db.trips)) return;
      const tr = db.trips.find(t => t.id === 'trip-setouchi') || db.trips[0];
      if (!tr || !Array.isArray(tr.days) || !Array.isArray(tr.spots)) return;
      if (!tr.spots.some(s => s.id === 'casio_kisarazu')) {
        tr.spots.push({
          id: 'casio_kisarazu',
          name: 'CASIO WATCH OUTLET · 三井 Outlet Park 木更津',
          jp: 'CASIO WATCH OUTLET 三井アウトレットパーク 木更津',
          city: 'Kisarazu',
          cat: 'shopping',
          lat: 35.4357,
          lon: 139.9347,
          hours: '元旦 07:00/07:30 先行開門 · 09:00–20:00',
          link: 'https://mitsui-shopping-park.com/mop/kisarazu/shop/1145323.html',
          gmaps: 'https://www.google.com/maps/search/?api=1&query=CASIO%20WATCH%20OUTLET%20Mitsui%20Outlet%20Park%20Kisarazu',
          note: 'North Zone 8100 · 15萬(含稅16.5萬)/30萬(含稅33萬)官方福袋 · 支援Tax-Free（機場退稅制，帶實體護照＋信用卡）',
          days: ['d01']
        });
      }
      const d01 = tr.days.find(d => d.id === 'd01' || d.date === '2027-01-01');
      if (d01) {
        d01.title = '元旦木更津 CASIO 福袋 & 精品';
        d01.place = 'Akihabara → Kisarazu → Tokyo';
        d01.items = [
          { id: 'i01-k1', time: '03:00–05:30', title: '秋葉原通宵車 → 千葉 → 袖ケ浦駅', note: 'JR中央・總武線終夜運転(秋葉原→千葉約50分) → 首班內房線(千葉→袖ケ浦約35分) · 到站先去洗手間', spotId: 'casio_kisarazu' },
          { id: 'i01-k2', time: '05:30–06:10', title: '袖ケ浦駅北口步行 → 木更津 Outlet', note: '平路 3.4 km（約35–40分）零的士最快到場 · 直奔 North 1 或 North 4「先行ゲート」排隊', spotId: 'casio_kisarazu' },
          { id: 'i01-k3', time: '07:00–08:45', title: '開門分頭衝：CASIO 整理券 ＋ 女生福袋', note: '你：直衝 North Zone 8100 領 15萬/30萬整理券（領券後勿離隊）\n女生：直衝 gelato pique / COACH / kate spade', spotId: 'casio_kisarazu' },
          { id: 'i01-k4', time: '09:00–12:30', title: '開店結帳辦免稅 ＋ 逛精品區', note: '刷信用卡結帳＋出示實體護照辦 Tax-Free（機場退稅） · 順逛 LOEWE / CELINE / Lindt · 結束搭直達高速巴士(45分)回東京站', spotId: 'casio_kisarazu' },
          { id: 'i01-k5', time: '17:00–20:00', title: '回墨田補眠 ＋ 晚間點燈晚餐', note: '晴空塔 Solamachi 或丸之內冬季點燈與晚餐', spotId: 'skytree_solamachi' }
        ];
        if (typeof saveDb === 'function') saveDb();
        localStorage.setItem(KEY, '1');
        if (typeof route === 'function') setTimeout(() => route(), 0);
      }
    } catch {}
  }

  window.addEventListener('DOMContentLoaded', () => {
    setTimeout(patchJan1Kisarazu, 40);
    setTimeout(decorateTripHeaderAndCards, 80);
  });
})();
