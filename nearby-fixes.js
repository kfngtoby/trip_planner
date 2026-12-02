'use strict';
/* Find Nearby fixes: improved categories, Enter key runs the search, localized Expand/Collapse toggle,
   integer-step one-handed double-tap-and-drag zoom (fixes tile blanking on zoom),
   and bilingual (EN / ZH) searchable preference pins dropdown on #disc-area. */
(function () {
  const isZh = () => typeof language !== 'undefined' && language === 'zh';

  /* Predefined preference area pins: [queryForGeocode, enLabel, zhLabel, extraKeywords] */
  const PREF_PINS = [
    ['Himeji Station', 'Himeji Station', '姬路・姬路站', 'himeji 姫路 姬路'],
    ['Sannomiya Kobe', 'Kobe Sannomiya', '神戶・三宮', 'kobe sannomiya 神戸 三宮 神戶'],
    ['Kitano Ijinkan Kobe', 'Kobe Kitano Ijinkan', '神戶・北野異人館', 'kitano ijinkan 北野 異人館'],
    ['Meriken Park Kobe', 'Kobe Meriken Park / Harborland', '神戶・美利堅公園／Harborland', 'meriken harborland mosaic メリケン ハーバーランド'],
    ['Akashi Station Hyogo', 'Akashi (Park & Uonotana)', '明石（明石公園・魚の棚）', 'akashi uonotana 明石 魚の棚'],
    ['Suma Station Kobe', 'Suma (Beach & Sea World)', '須磨（須磨海岸・シーワールド）', 'suma seaworld 須磨'],
    ['Umeda Osaka', 'Osaka Umeda', '大阪・梅田', 'osaka umeda 大阪 梅田'],
    ['Namba Osaka', 'Osaka Namba / Shinsaibashi', '大阪・難波／心齋橋', 'osaka namba shinsaibashi 難波 心齋橋 心斎橋'],
    ['Nipponbashi Osaka', 'Osaka Nipponbashi (Card Shops)', '大阪・日本橋（卡牌街）', 'nipponbashi otaroad pokemon 日本橋 卡牌'],
    ['Tottori Station', 'Tottori Station', '鳥取・鳥取站', 'tottori 鳥取'],
    ['Takamatsu Station', 'Takamatsu (Station / Kawaramachi)', '高松（高松站・瓦町）', 'takamatsu kagawa 高松 瓦町'],
    ['Akihabara Tokyo', 'Tokyo Akihabara', '東京・秋葉原', 'tokyo akihabara akiba 秋葉原'],
    ['Shibuya Tokyo', 'Tokyo Shibuya', '東京・涉谷', 'tokyo shibuya 渋谷 涉谷'],
    ['Harajuku Tokyo', 'Tokyo Harajuku / Omotesando', '東京・原宿／表參道', 'tokyo harajuku omotesando 原宿 表參道 表参道'],
    ['Shinjuku Tokyo', 'Tokyo Shinjuku', '東京・新宿', 'tokyo shinjuku 新宿'],
    ['Ikebukuro Tokyo', 'Tokyo Ikebukuro', '東京・池袋', 'tokyo ikebukuro 池袋'],
    ['Nakano Broadway Tokyo', 'Tokyo Nakano Broadway', '東京・中野百老匯', 'tokyo nakano broadway 中野'],
    ['Ginza Tokyo', 'Tokyo Ginza', '東京・銀座', 'tokyo ginza 銀座'],
    ['Asakusa Tokyo', 'Tokyo Asakusa / Skytree (Sumida)', '東京・淺草／晴空塔（墨田）', 'tokyo asakusa skytree sumida 淺草 浅草 晴空塔 墨田'],
    ['Ueno Tokyo', 'Tokyo Ueno', '東京・上野', 'tokyo ueno 上野']
  ];

  try {
    if (typeof discoveryTypes !== 'undefined' && typeof discTerms !== 'undefined' && typeof discOsmSpec !== 'undefined') {
      const thrift = 'book.?off|hard.?off|hobby.?off|off.?house|2nd.?street|second.?street|ブックオフ|ハードオフ|ホビーオフ|オフハウス|セカンドストリート|thrift|古着|中古|second.?hand';
      discTerms.thrift = thrift;
      discOsmSpec.thrift = { re: thrift, tags: ['[shop=second_hand]'] };
      discJP.thrift = 'ブックオフ 中古';
      // Discount no longer overlaps with second-hand/thrift
      discTerms.budget = '100円|100.yen|daiso|ダイソー|セリア|cando|discount|budget store|ディスカウント|ドン・キホーテ|donki|平價';
      discOsmSpec.budget = { re: '100円|100.yen|daiso|ダイソー|セリア|cando|キャンドゥ|discount|ディスカウント|ドン・キホーテ|donki', tags: ['[shop~"^(variety_store|discount|department_store)$"]'] };
      const rows = [
        ['any', 'All', '全部'],
        ['tcg', 'Pokémon & cards', '寶可夢・卡牌'],
        ['clothes', 'Fashion & vintage', '時裝・古著'],
        ['thrift', 'Thrift & Book Off', '二手・Book Off'],
        ['budget', '100-yen & discount', '百円・折扣'],
        ['hobby', 'Hobby & toys', '玩具・模型'],
        ['beauty', 'Beauty & drugstores', '美妝藥妝'],
        ['arcade', 'Arcade', '遊樂場'],
        ['food', 'Food & café', '美食・咖啡']
      ];
      discoveryTypes.shop.splice(0, discoveryTypes.shop.length, ...rows);
    }
  } catch (e) { /* keep default categories if anything is missing */ }

  /* Capture each Leaflet map instance and keep raster tiles visible across zooms */
  function hookLeaflet() {
    if (window.L && window.L.TileLayer && !window.L._discTileHooked) {
      window.L._discTileHooked = true;
      window.L.TileLayer.addInitHook(function () {
        this.options.keepBuffer = Math.max(4, this.options.keepBuffer || 2);
        this.options.updateWhenZooming = false;
        this.options.updateWhenIdle = true;
        if (!this.options.maxNativeZoom) this.options.maxNativeZoom = 19;
      });
    }
    if (window.L && window.L.Map && !window.L._discMapHooked) {
      window.L._discMapHooked = true;
      window.L.Map.addInitHook(function () {
        if (this._container) {
          this._container._discMap = this;
          if (this._container.id === 'disc-map') {
            this.options.zoomSnap = 1;
            this.options.zoomDelta = 1;
            try { this.doubleClickZoom?.disable(); } catch {}
            const fixTiles = () => {
              try { this.invalidateSize({ animate: false, pan: false }); } catch {}
            };
            this.on('zoomend', () => setTimeout(fixTiles, 60));
            this.on('moveend', () => setTimeout(fixTiles, 60));
          }
        }
      });
    }
  }
  if (typeof window.discover === 'function') {
    const prevDiscover = window.discover;
    window.discover = function (tr, dayId, mode) {
      if (typeof ensureLeaflet === 'function') {
        ensureLeaflet().then(() => { hookLeaflet(); prevDiscover(tr, dayId, mode); });
      } else {
        hookLeaflet();
        prevDiscover(tr, dayId, mode);
      }
    };
  }

  /* One-handed double-tap-and-drag zoom using integer zoom steps (+1 / -1) so OSM tiles never blank out */
  function attachDoubleTapDragZoom(mapEl) {
    if (!mapEl || mapEl.dataset.dtdZoomBound) return;
    mapEl.dataset.dtdZoomBound = '1';

    let lastTapTime = 0;
    let lastTapX = 0;
    let lastTapY = 0;
    let tap1StartX = 0;
    let tap1StartY = 0;
    let tap1StartTime = 0;
    let tap1Moved = false;

    let active = false;
    let dragged = false;
    let startY = 0;
    let startZoom = 0;
    let lastStepZoom = 0;

    function finishZoom() {
      if (!active) return;
      const dm = mapEl._discMap;
      if (dm) {
        if (!dragged) {
          const next = Math.min(dm.getMaxZoom(), Math.round(dm.getZoom()) + 1);
          dm.setZoom(next, { animate: true });
        }
        try { dm.dragging?.enable(); } catch {}
        setTimeout(() => { try { dm.invalidateSize({ animate: false, pan: false }); } catch {} }, 120);
      }
      active = false;
      dragged = false;
      lastTapTime = 0;
    }

    mapEl.addEventListener('touchstart', e => {
      if (e.target.closest?.('button, a, .disc-map-toggle, .leaflet-popup')) return;
      if (e.touches.length !== 1) {
        if (active) {
          try { mapEl._discMap?.dragging?.enable(); } catch {}
          active = false;
          dragged = false;
        }
        lastTapTime = 0;
        return;
      }
      const dm = mapEl._discMap;
      if (!dm) return;
      const t = e.touches[0];
      const now = Date.now();
      const dt = now - lastTapTime;
      const dist = Math.hypot(t.clientX - lastTapX, t.clientY - lastTapY);

      if (dt > 0 && dt < 360 && dist < 44) {
        active = true;
        dragged = false;
        startY = t.clientY;
        startZoom = Math.round(dm.getZoom());
        lastStepZoom = startZoom;
        try { dm.dragging?.disable(); } catch {}
        e.preventDefault();
      } else {
        tap1StartX = t.clientX;
        tap1StartY = t.clientY;
        tap1StartTime = now;
        tap1Moved = false;
      }
    }, { passive: false });

    mapEl.addEventListener('touchmove', e => {
      if (e.touches.length !== 1) {
        if (active) {
          try { mapEl._discMap?.dragging?.enable(); } catch {}
          active = false;
          dragged = false;
        }
        return;
      }
      const t = e.touches[0];
      if (!active) {
        if (Math.hypot(t.clientX - tap1StartX, t.clientY - tap1StartY) > 16) tap1Moved = true;
        return;
      }
      const dm = mapEl._discMap;
      if (!dm) return;
      e.preventDefault();
      const dy = t.clientY - startY;
      if (Math.abs(dy) > 10) dragged = true;
      if (dragged) {
        const minZ = Math.max(2, dm.getMinZoom() || 2);
        const maxZ = Math.min(19, dm.getMaxZoom() || 19);
        const stepZ = Math.max(minZ, Math.min(maxZ, Math.round(startZoom + dy / 55)));
        if (stepZ !== lastStepZoom) {
          lastStepZoom = stepZ;
          dm.setZoom(stepZ, { animate: true });
        }
      }
    }, { passive: false });

    mapEl.addEventListener('touchend', () => {
      if (active) {
        finishZoom();
        return;
      }
      if (!tap1Moved && Date.now() - tap1StartTime < 300) {
        lastTapTime = Date.now();
        lastTapX = tap1StartX;
        lastTapY = tap1StartY;
      } else {
        lastTapTime = 0;
      }
    }, { passive: true });

    mapEl.addEventListener('touchcancel', () => {
      if (active) {
        try { mapEl._discMap?.dragging?.enable(); } catch {}
        active = false;
        dragged = false;
      }
      lastTapTime = 0;
    }, { passive: true });
  }

  /* Build bilingual preference list: predefined hubs + current trip's pinned spots */
  function getPrefItems() {
    const zh = isZh();
    const items = PREF_PINS.map(([q, en, zhL, kw]) => ({
      query: q,
      label: zh ? zhL : en,
      hay: (q + ' ' + en + ' ' + zhL + ' ' + kw).toLowerCase(),
      isTrip: false
    }));
    const seen = new Set(items.map(x => x.label.toLowerCase()));
    try {
      const tr = typeof trip === 'function' ? trip() : null;
      if (tr && Array.isArray(tr.spots)) {
        tr.spots.forEach(s => {
          if (!s || !s.name || !Number.isFinite(s.lat) || !Number.isFinite(s.lon)) return;
          if (s.backup) return;
          const label = zh ? (s.jp || s.name) : s.name;
          if (seen.has(label.toLowerCase())) return;
          seen.add(label.toLowerCase());
          items.push({
            query: s.jp || s.name,
            label: (zh ? '📍 ' : '📍 ') + label,
            hay: [s.name, s.jp, s.city].filter(Boolean).join(' ').toLowerCase(),
            isTrip: true
          });
        });
      }
    } catch {}
    return items;
  }

  /* Upgrade #disc-area into a searchable bilingual preference dropdown */
  function enhanceAreaInput() {
    const input = document.getElementById('disc-area');
    if (!input || input.dataset.prefEnhanced) return;
    input.dataset.prefEnhanced = '1';
    input.setAttribute('autocomplete', 'off');
    input.placeholder = isZh() ? '搜尋或選擇偏好地點（如 神戶・三宮、秋葉原）' : 'Search or pick a preference pin (e.g. Kobe, Akihabara)';

    const wrap = document.createElement('div');
    wrap.className = 'disc-pref-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    const list = document.createElement('ul');
    list.className = 'cur-dropdown disc-pref-dropdown';
    list.hidden = true;
    wrap.appendChild(list);

    let activeIdx = -1;
    let currentMatches = [];

    function highlight(idx) {
      const btns = [...list.querySelectorAll('.cur-opt')];
      if (!btns.length) { activeIdx = -1; return; }
      activeIdx = Math.max(0, Math.min(btns.length - 1, idx));
      btns.forEach((b, i) => b.classList.toggle('hi', i === activeIdx));
      btns[activeIdx]?.scrollIntoView({ block: 'nearest' });
    }

    function renderList(filterText) {
      const zh = isZh();
      const q = (filterText || '').trim().toLowerCase();
      const all = getPrefItems();
      currentMatches = q ? all.filter(it => it.hay.includes(q)) : all;
      if (!currentMatches.length) {
        list.innerHTML = `<li class="cur-empty">${zh ? '按「搜尋」以查詢此自訂地點' : 'Press Search to look up this custom place'}</li>`;
        activeIdx = -1;
      } else {
        list.innerHTML = currentMatches.map((it, i) =>
          `<li><button type="button" class="cur-opt" data-pref-i="${i}">${esc(it.label)}</button></li>`
        ).join('');
        activeIdx = q ? 0 : -1;
        if (activeIdx >= 0) highlight(activeIdx);
      }
      list.hidden = false;
    }

    function pickItem(item) {
      if (!item) return;
      input.value = item.query;
      list.hidden = true;
      document.querySelector('#sheet-body [data-disc="find"]')?.click();
    }

    input.addEventListener('focus', () => renderList(''));
    input.addEventListener('click', () => { if (list.hidden) renderList(input.value); });
    input.addEventListener('input', () => renderList(input.value));
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        list.hidden = true;
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (list.hidden) renderList(input.value);
        else highlight(activeIdx + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (!list.hidden) highlight(activeIdx - 1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (!list.hidden && activeIdx >= 0 && currentMatches[activeIdx]) {
          pickItem(currentMatches[activeIdx]);
        } else {
          list.hidden = true;
          document.querySelector('#sheet-body [data-disc="find"]')?.click();
        }
      }
    });
    list.addEventListener('pointerdown', e => {
      const btn = e.target.closest('.cur-opt');
      if (!btn) return;
      e.preventDefault();
      pickItem(currentMatches[Number(btn.dataset.prefI)]);
    });
    input.addEventListener('blur', () => {
      setTimeout(() => { list.hidden = true; }, 140);
    });
  }

  const body = () => document.getElementById('sheet-body');
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target || e.target.id !== 'disc-area') return;
    if (e.target.dataset.prefEnhanced) return;
    e.preventDefault();
    document.querySelector('#sheet-body [data-disc="find"]')?.click();
  }, true);

  function addControls() {
    hookLeaflet();
    enhanceAreaInput();
    const map = document.getElementById('disc-map');
    if (!map || map.hidden) return;
    attachDoubleTapDragZoom(map);

    if (!map.querySelector('.disc-map-toggle')) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'disc-map-toggle';
      const syncLabel = () => {
        const zh = isZh();
        const big = map.classList.contains('disc-map-big');
        b.textContent = big ? (zh ? '收起' : 'Collapse') : (zh ? '展開' : 'Expand');
      };
      syncLabel();
      b.addEventListener('click', ev => {
        ev.stopPropagation();
        map.classList.toggle('disc-map-big');
        syncLabel();
        setTimeout(() => {
          map._discMap?.invalidateSize({ animate: false, pan: false });
          window.dispatchEvent(new Event('resize'));
        }, 60);
      });
      map.appendChild(b);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    const el = body();
    if (el) new MutationObserver(addControls).observe(el, { childList: true, subtree: true });
  });
})();
