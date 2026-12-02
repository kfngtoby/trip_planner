'use strict';
/* Find Nearby fixes: improved categories, Enter key runs the search, localized Expand/Collapse toggle,
   integer-step one-handed double-tap-and-drag zoom (fixes tile blanking on zoom),
   and 2-tier bilingual (EN / ZH) whole-Japan searchable preference pins dropdown with latency readout. */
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

  /* Whole-Japan live autocomplete cache (localStorage, 7-day TTL, max 80 queries) */
  const JP_CACHE_KEY = 'trips_jp_geo_v1';
  const JP_CACHE_TTL = 7 * 864e5;
  const JP_BBOX = '122.9,24.0,153.9,45.6';

  function jpCacheRead() {
    try { return JSON.parse(localStorage.getItem(JP_CACHE_KEY) || '{}'); } catch { return {}; }
  }
  function jpCacheGet(key) {
    const entry = jpCacheRead()[key];
    return entry && (Date.now() - entry.t < JP_CACHE_TTL) ? entry.rows : null;
  }
  function jpCachePut(key, rows) {
    try {
      const c = jpCacheRead();
      c[key] = { t: Date.now(), rows };
      Object.keys(c).sort((a, b) => c[b].t - c[a].t).slice(80).forEach(k => delete c[k]);
      localStorage.setItem(JP_CACHE_KEY, JSON.stringify(c));
    } catch {}
  }

  async function fetchPhotonJP(q, lang, signal) {
    const url = `https://photon.komoot.io/api?q=${encodeURIComponent(q)}&bbox=${JP_BBOX}&limit=6${lang === 'en' ? '&lang=en' : ''}`;
    const r = await fetch(url, { signal });
    if (!r.ok) throw Error('photon ' + r.status);
    const j = await r.json();
    const seen = new Set();
    return (j.features || []).flatMap(f => {
      const p = f.properties || {};
      const name = p.name || p.city || p.locality;
      if (!name) return [];
      const parts = [name, p.city && p.city !== name ? p.city : '', p.state && p.state !== p.city && p.state !== name ? p.state : ''].filter(Boolean);
      const label = parts.join(', ');
      const k = label.toLowerCase();
      if (seen.has(k)) return [];
      seen.add(k);
      return [{ query: parts.slice(0, 2).join(' '), label: '🗾 ' + label, hay: k, isLive: true }];
    });
  }

  async function fetchNominatimJP(q, zh, signal) {
    const accept = zh ? 'zh-HK,zh-TW,ja' : 'en,ja';
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=jp&accept-language=${encodeURIComponent(accept)}&limit=6&q=${encodeURIComponent(q)}`;
    const r = await fetch(url, { signal });
    if (!r.ok) throw Error('nominatim ' + r.status);
    const arr = await r.json();
    const seen = new Set();
    return (arr || []).flatMap(h => {
      const raw = String(h.display_name || h.name || '').split(',').map(s => s.trim()).filter(Boolean);
      const trimmed = raw.filter(s => !/^(日本|Japan|\d{3}-?\d{4})$/i.test(s)).slice(0, 3);
      const label = trimmed.join(zh ? '・' : ', ');
      if (!label) return [];
      const k = label.toLowerCase();
      if (seen.has(k)) return [];
      seen.add(k);
      return [{ query: trimmed.slice(0, 2).join(' '), label: '🗾 ' + label, hay: k, isLive: true }];
    });
  }

  async function searchAllJapan(q, zh, signal) {
    const t0 = performance.now();
    const key = (zh ? 'zh|' : 'en|') + q.trim().toLowerCase();
    const cached = jpCacheGet(key);
    if (cached) return { rows: cached, source: 'Cached', ms: Math.max(1, Math.round(performance.now() - t0)) };

    let rows = [];
    let source = '';
    if (zh) {
      try {
        rows = await fetchNominatimJP(q, true, signal);
        source = 'Nominatim';
      } catch (e) {
        if (signal?.aborted) throw e;
      }
      if (!rows.length) {
        try {
          rows = await fetchPhotonJP(q, 'default', signal);
          source = 'Photon';
        } catch (e) {
          if (signal?.aborted) throw e;
        }
      }
    } else {
      try {
        rows = await fetchPhotonJP(q, 'en', signal);
        source = 'Photon';
      } catch (e) {
        if (signal?.aborted) throw e;
      }
      if (!rows.length) {
        try {
          rows = await fetchNominatimJP(q, false, signal);
          source = 'Nominatim';
        } catch (e) {
          if (signal?.aborted) throw e;
        }
      }
    }
    const ms = Math.round(performance.now() - t0);
    if (rows.length) jpCachePut(key, rows);
    return { rows, source: source || 'Offline', ms };
  }

  /* DevTools latency benchmark helper: run testJapanSearchLatency() in browser console */
  window.testJapanSearchLatency = async function (enQ = 'Kyoto', zhQ = '京都') {
    const run = async (label, fn) => {
      const t0 = performance.now();
      try {
        const res = await fn();
        return { api: label, ok: true, count: res.length, ms: Math.round(performance.now() - t0) };
      } catch (e) {
        return { api: label, ok: false, error: String(e.message || e), ms: Math.round(performance.now() - t0) };
      }
    };
    const results = [
      await run(`Photon EN (${enQ})`, () => fetchPhotonJP(enQ, 'en')),
      await run(`Nominatim ZH (${zhQ})`, () => fetchNominatimJP(zhQ, true)),
      await run(`Nominatim EN (${enQ})`, () => fetchNominatimJP(enQ, false))
    ];
    console.table(results);
    return results;
  };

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
            label: '📍 ' + label,
            hay: [s.name, s.jp, s.city].filter(Boolean).join(' ').toLowerCase(),
            isTrip: true
          });
        });
      }
    } catch {}
    return items;
  }

  /* Upgrade #disc-area into a 2-tier searchable bilingual preference + whole-Japan live dropdown */
  function enhanceAreaInput() {
    const input = document.getElementById('disc-area');
    if (!input || input.dataset.prefEnhanced) return;
    input.dataset.prefEnhanced = '1';
    input.setAttribute('autocomplete', 'off');
    input.placeholder = isZh() ? '搜尋全日本或選擇偏好地點（如 京都、神戶）' : 'Search all Japan or pick a pin (e.g. Kyoto, Kobe)';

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
    let debounceTimer = null;
    let liveController = null;
    let liveSeq = 0;

    function highlight(idx) {
      const btns = [...list.querySelectorAll('.cur-opt')];
      if (!btns.length) { activeIdx = -1; return; }
      activeIdx = Math.max(0, Math.min(btns.length - 1, idx));
      btns.forEach((b, i) => b.classList.toggle('hi', i === activeIdx));
      btns[activeIdx]?.scrollIntoView({ block: 'nearest' });
    }

    function drawDropdown(matches, metaText) {
      const zh = isZh();
      currentMatches = matches;
      const rowsHtml = matches.length
        ? matches.map((it, i) => `<li><button type="button" class="cur-opt" data-pref-i="${i}">${esc(it.label)}</button></li>`).join('')
        : `<li class="cur-empty">${zh ? '按「搜尋」以查詢此自訂地點' : 'Press Search to look up this custom place'}</li>`;
      const metaHtml = metaText ? `<li class="disc-pref-meta">${esc(metaText)}</li>` : '';
      list.innerHTML = rowsHtml + metaHtml;
      activeIdx = matches.length && input.value.trim() ? 0 : -1;
      if (activeIdx >= 0) highlight(activeIdx);
      list.hidden = false;
    }

    function renderList(filterText, allowLive = true) {
      const zh = isZh();
      const q = (filterText || '').trim();
      const ql = q.toLowerCase();
      const all = getPrefItems();
      const localMatches = ql ? all.filter(it => it.hay.includes(ql)) : all;

      clearTimeout(debounceTimer);
      liveController?.abort();

      if (!allowLive || q.length < 2) {
        drawDropdown(localMatches, '');
        return;
      }

      drawDropdown(localMatches, zh ? '正在搜尋全日本…' : 'Searching all Japan…');
      const seq = ++liveSeq;
      debounceTimer = setTimeout(async () => {
        liveController = new AbortController();
        try {
          const res = await searchAllJapan(q, zh, liveController.signal);
          if (seq !== liveSeq || list.hidden || input.value.trim() !== q) return;
          const seen = new Set(localMatches.map(x => x.query.toLowerCase()));
          const merged = [...localMatches, ...res.rows.filter(r => !seen.has(r.query.toLowerCase()))];
          const meta = res.rows.length
            ? (zh ? `全日本 · ${res.source} · ${res.ms} ms` : `All Japan · ${res.source} · ${res.ms} ms`)
            : (zh ? `本機結果 · ${res.ms} ms` : `Local matches · ${res.ms} ms`);
          drawDropdown(merged, meta);
        } catch (e) {
          if (e?.name === 'AbortError' || seq !== liveSeq) return;
          drawDropdown(localMatches, zh ? '離線：只顯示本機地點' : 'Offline: local pins only');
        }
      }, 380);
    }

    function pickItem(item) {
      if (!item) return;
      clearTimeout(debounceTimer);
      liveController?.abort();
      input.value = item.query;
      list.hidden = true;
      document.querySelector('#sheet-body [data-disc="find"]')?.click();
    }

    input.addEventListener('focus', () => renderList('', false));
    input.addEventListener('click', () => { if (list.hidden) renderList(input.value, input.value.trim().length >= 2); });
    input.addEventListener('input', () => renderList(input.value, true));
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        list.hidden = true;
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (list.hidden) renderList(input.value, false);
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
      setTimeout(() => { list.hidden = true; }, 150);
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
