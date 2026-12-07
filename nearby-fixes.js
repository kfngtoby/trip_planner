'use strict';
/* Find Nearby UX enhancements:
   - Zero global window.fetch monkey-patching (clean direct coordinate handoff via window.__tpPendingDiscoveryPin).
   - Zero Leaflet dependency (MapLibre GL unified resize + one-handed zoom + Expand/Collapse toggle).
   - 2-tier bilingual (EN / ZH) Tokyo, Kyoto & whole-Japan preference pins dropdown powered by Geo Engine.
   - Auto-pins clicked map dot's card right below #disc-map. */
(function () {
  const isZh = () => typeof language !== 'undefined' && language === 'zh';

  /* Curated Japan station & district hubs: [query, enLabel, zhLabel, extraKeywords, lat, lon] */
  const PREF_PINS = [
    ['渋谷駅', 'Tokyo Shibuya', '東京・涉谷', 'tokyo shibuya 渋谷 涉谷', 35.6580, 139.7016],
    ['原宿駅', 'Tokyo Harajuku / Omotesando', '東京・原宿／表參道', 'tokyo harajuku omotesando 原宿 表參道 表参道', 35.6702, 139.7027],
    ['新宿駅', 'Tokyo Shinjuku', '東京・新宿', 'tokyo shinjuku 新宿', 35.6896, 139.7006],
    ['浅草寺', 'Tokyo Asakusa / Senso-ji', '東京・淺草／淺草寺', 'tokyo asakusa sensoji 淺草 浅草', 35.7148, 139.7967],
    ['銀座駅', 'Tokyo Ginza / Tsukiji', '東京・銀座／築地', 'tokyo ginza tsukiji 銀座 築地', 35.6717, 139.7649],
    ['東京駅', 'Tokyo Station / Marunouchi', '東京・東京站／丸之內', 'tokyo station marunouchi 東京駅', 35.6812, 139.7671],
    ['秋葉原駅', 'Tokyo Akihabara', '東京・秋葉原', 'tokyo akihabara akiba 秋葉原', 35.6984, 139.7731],
    ['池袋駅', 'Tokyo Ikebukuro', '東京・池袋', 'tokyo ikebukuro 池袋', 35.7295, 139.7109],
    ['中野ブロードウェイ', 'Tokyo Nakano Broadway', '東京・中野百老匯', 'tokyo nakano broadway 中野', 35.7091, 139.6657],
    ['上野駅', 'Tokyo Ueno', '東京・上野', 'tokyo ueno 上野', 35.7141, 139.7774],
    ['京都駅', 'Kyoto Station', '京都・京都站', 'kyoto station 京都 京都駅', 34.9858, 135.7588],
    ['祇園', 'Kyoto Gion / Higashiyama', '京都・祇園／東山', 'kyoto gion higashiyama kiyomizu 祇園 東山 清水寺', 35.0037, 135.7751],
    ['河原町駅', 'Kyoto Kawaramachi / Nishiki', '京都・河原町／錦市場', 'kyoto kawaramachi nishiki 河原町 錦市場', 35.0038, 135.7689],
    ['嵐山', 'Kyoto Arashiyama', '京都・嵐山', 'kyoto arashiyama bamboo 嵐山 竹林', 35.0138, 135.6760],
    ['梅田駅', 'Osaka Umeda', '大阪・梅田', 'osaka umeda 大阪 梅田', 34.7025, 135.4959],
    ['難波駅', 'Osaka Namba / Shinsaibashi', '大阪・難波／心齋橋', 'osaka namba shinsaibashi 難波 心齋橋 心斎橋', 34.6660, 135.5013],
    ['三宮駅', 'Kobe Sannomiya', '神戶・三宮', 'kobe sannomiya 神戸 三宮 神戶', 34.6942, 135.1950]
  ];

  /* Whole-Japan live autocomplete cache (localStorage, 7-day TTL, max 80 queries) */
  const JP_CACHE_KEY = 'trips_jp_geo_v2';
  const JP_CACHE_TTL = 7 * 864e5;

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

  async function searchAllJapan(q, zh, signal) {
    const t0 = performance.now();
    const key = (zh ? 'zh|' : 'en|') + q.trim().toLowerCase();
    const cached = jpCacheGet(key);
    if (cached) return { rows: cached, source: 'Cached', ms: Math.max(1, Math.round(performance.now() - t0)) };

    let rows = [];
    let source = 'Edge Geo';
    if (window.__tpGeoEngine?.searchPlaces) {
      const hits = await window.__tpGeoEngine.searchPlaces(q, {
        trip: typeof trip === 'function' ? trip() : null,
        lang: zh ? 'zh' : 'en',
        limit: 6,
        signal
      });
      rows = hits.map(h => ({
        query: h.name,
        label: '🗾 ' + (h.label || h.name),
        hay: (h.name + ' ' + (h.city || '') + ' ' + (h.address || '')).toLowerCase(),
        lat: h.lat,
        lon: h.lon,
        isLive: true
      }));
      source = hits[0]?.source || 'Geo Engine';
    }
    const ms = Math.round(performance.now() - t0);
    if (rows.length) jpCachePut(key, rows);
    return { rows, source: rows.length ? source : 'Offline', ms };
  }

  /* Move the clicked Find Nearby map pin's card (article.disc-on) directly below #disc-map */
  function pinActiveCardBelowMap() {
    const map = document.getElementById('disc-map');
    const active = document.querySelector('#sheet-body .discover article.disc-on');
    if (!map || !active) return;
    if (map.nextElementSibling !== active) {
      map.insertAdjacentElement('afterend', active);
      active.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  /* One-handed double-tap-and-drag zoom on MapLibre GL #disc-map */
  function attachDoubleTapDragZoom(mapEl) {
    if (!mapEl || mapEl.dataset.dtdZoomBound) return;
    mapEl.dataset.dtdZoomBound = '1';

    let lastTapTime = 0, lastTapX = 0, lastTapY = 0;
    let tap1StartX = 0, tap1StartY = 0, tap1StartTime = 0, tap1Moved = false;
    let active = false, dragged = false, startY = 0, startZoom = 0;

    function finishZoom() {
      if (!active) return;
      const dm = mapEl._discMap;
      if (dm) {
        if (!dragged && typeof dm.zoomTo === 'function') {
          dm.zoomTo(Math.min(18, dm.getZoom() + 1), { duration: 180 });
        }
        try { dm.dragPan?.enable(); } catch {}
      }
      active = false; dragged = false; lastTapTime = 0;
    }

    mapEl.addEventListener('touchstart', e => {
      if (e.target.closest?.('button, a, .disc-map-toggle, .disc-gl-pin')) return;
      if (e.touches.length !== 1) {
        if (active) { try { mapEl._discMap?.dragPan?.enable(); } catch {} active = false; dragged = false; }
        lastTapTime = 0; return;
      }
      const dm = mapEl._discMap;
      if (!dm) return;
      const t = e.touches[0], now = Date.now(), dt = now - lastTapTime;
      const dist = Math.hypot(t.clientX - lastTapX, t.clientY - lastTapY);
      if (dt > 0 && dt < 360 && dist < 44) {
        active = true; dragged = false; startY = t.clientY; startZoom = dm.getZoom();
        try { dm.dragPan?.disable(); } catch {}
        e.preventDefault();
      } else {
        tap1StartX = t.clientX; tap1StartY = t.clientY; tap1StartTime = now; tap1Moved = false;
      }
    }, { passive: false });

    mapEl.addEventListener('touchmove', e => {
      if (e.touches.length !== 1) {
        if (active) { try { mapEl._discMap?.dragPan?.enable(); } catch {} active = false; dragged = false; }
        return;
      }
      const t = e.touches[0];
      if (!active) { if (Math.hypot(t.clientX - tap1StartX, t.clientY - tap1StartY) > 16) tap1Moved = true; return; }
      const dm = mapEl._discMap;
      if (!dm) return;
      e.preventDefault();
      const dy = t.clientY - startY;
      if (Math.abs(dy) > 10) dragged = true;
      if (dragged && typeof dm.jumpTo === 'function') {
        const nextZ = Math.max(2, Math.min(18, startZoom + dy / 75));
        dm.jumpTo({ zoom: nextZ });
      }
    }, { passive: false });

    mapEl.addEventListener('touchend', () => {
      if (active) { finishZoom(); return; }
      if (!tap1Moved && Date.now() - tap1StartTime < 300) {
        lastTapTime = Date.now(); lastTapX = tap1StartX; lastTapY = tap1StartY;
      } else { lastTapTime = 0; }
    }, { passive: true });

    mapEl.addEventListener('touchcancel', () => {
      if (active) { try { mapEl._discMap?.dragPan?.enable(); } catch {} active = false; dragged = false; }
      lastTapTime = 0;
    }, { passive: true });
  }

  function getPrefItems() {
    const zh = isZh();
    const items = PREF_PINS.map(([q, en, zhL, kw, lat, lon]) => ({
      query: q,
      label: zh ? zhL : en,
      hay: (q + ' ' + en + ' ' + zhL + ' ' + kw).toLowerCase(),
      lat, lon, isTrip: false
    }));
    const seen = new Set(items.map(x => x.label.toLowerCase()));
    try {
      const tr = typeof trip === 'function' ? trip() : null;
      if (tr && Array.isArray(tr.spots)) {
        tr.spots.forEach(s => {
          if (!s || !s.name || !Number.isFinite(s.lat) || !Number.isFinite(s.lon) || s.backup) return;
          const label = zh ? (s.jp || s.name) : s.name;
          if (seen.has(label.toLowerCase())) return;
          seen.add(label.toLowerCase());
          items.push({
            query: s.jp || s.name,
            label: '📍 ' + label,
            hay: [s.name, s.jp, s.city].filter(Boolean).join(' ').toLowerCase(),
            lat: s.lat, lon: s.lon, isTrip: true
          });
        });
      }
    } catch {}
    return items;
  }

  function enhanceAreaInput() {
    const input = document.getElementById('disc-area');
    if (!input || input.dataset.prefEnhanced) return;
    input.dataset.prefEnhanced = '1';
    input.setAttribute('autocomplete', 'off');
    input.placeholder = isZh() ? '搜尋全日本或選擇地點（如 東京、京都）' : 'Search all Japan or pick a pin (e.g. Tokyo, Kyoto)';

    const wrap = document.createElement('div');
    wrap.className = 'disc-pref-wrap';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    const list = document.createElement('ul');
    list.className = 'cur-dropdown disc-pref-dropdown';
    list.hidden = true;
    wrap.appendChild(list);

    let activeIdx = -1, currentMatches = [], debounceTimer = null, liveController = null, liveSeq = 0;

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
      const zh = isZh(), q = (filterText || '').trim(), ql = q.toLowerCase();
      const all = getPrefItems();
      const localMatches = ql ? all.filter(it => it.hay.includes(ql)) : all;

      clearTimeout(debounceTimer);
      liveController?.abort();

      if (!allowLive || q.length < 2) { drawDropdown(localMatches, ''); return; }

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
      }, 360);
    }

    function pickItem(item) {
      if (!item) return;
      clearTimeout(debounceTimer);
      liveController?.abort();
      const cleanName = item.label.replace(/^[📍🗾]\s*/, '');
      // Direct coordinate handoff into discovery.js (zero global window.fetch patching)
      if (Number.isFinite(item.lat) && Number.isFinite(item.lon)) {
        window.__tpPendingDiscoveryPin = { lat: item.lat, lon: item.lon, name: cleanName, expires: Date.now() + 8000 };
      } else {
        window.__tpPendingDiscoveryPin = null;
      }
      input.value = cleanName;
      list.hidden = true;
      document.querySelector('#sheet-body [data-disc="find"]')?.click();
    }

    input.addEventListener('focus', () => renderList('', false));
    input.addEventListener('click', () => { if (list.hidden) renderList(input.value, input.value.trim().length >= 2); });
    input.addEventListener('input', () => renderList(input.value, true));
    input.addEventListener('keydown', e => {
      if (e.key === 'Escape') { list.hidden = true; }
      else if (e.key === 'ArrowDown') { e.preventDefault(); if (list.hidden) renderList(input.value, false); else highlight(activeIdx + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (!list.hidden) highlight(activeIdx - 1); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        if (!list.hidden && activeIdx >= 0 && currentMatches[activeIdx]) pickItem(currentMatches[activeIdx]);
        else { list.hidden = true; document.querySelector('#sheet-body [data-disc="find"]')?.click(); }
      }
    });
    list.addEventListener('pointerdown', e => {
      const btn = e.target.closest('.cur-opt');
      if (!btn) return;
      e.preventDefault();
      pickItem(currentMatches[Number(btn.dataset.prefI)]);
    });
    input.addEventListener('blur', () => { setTimeout(() => { list.hidden = true; }, 150); });
  }

  const body = () => document.getElementById('sheet-body');
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target || e.target.id !== 'disc-area') return;
    if (e.target.dataset.prefEnhanced) return;
    e.preventDefault();
    document.querySelector('#sheet-body [data-disc="find"]')?.click();
  }, true);

  function addControls() {
    enhanceAreaInput();
    pinActiveCardBelowMap();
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
          try { map._discMap?.resize?.(); } catch {}
          window.dispatchEvent(new Event('resize'));
        }, 60);
      });
      map.appendChild(b);
    }
  }

  function startNearbyFixes() {
    const el = body();
    if (el) {
      new MutationObserver(addControls).observe(el, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class']
      });
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startNearbyFixes, { once: true });
  } else {
    queueMicrotask(startNearbyFixes);
  }
})();
