'use strict';
/* Find Nearby fixes: improved categories, Enter key runs the search, localized Expand/Collapse toggle,
   and one-handed double-tap-and-drag zoom (+1 / -1, drag down = zoom in, drag up = zoom out) on #disc-map. */
(function () {
  const isZh = () => typeof language !== 'undefined' && language === 'zh';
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

  /* Capture each Leaflet map instance on its container element */
  function hookLeaflet() {
    if (window.L && window.L.Map && !window.L._discMapHooked) {
      window.L._discMapHooked = true;
      window.L.Map.addInitHook(function () {
        if (this._container) {
          this._container._discMap = this;
          if (this._container.id === 'disc-map') {
            this.options.zoomSnap = 0.1;
            try { this.doubleClickZoom?.disable(); } catch {}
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

  /* One-handed double-tap-and-drag zoom: tap once, then tap-hold & drag down (+1 zoom in) or up (-1 zoom out) */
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

    function finishZoom() {
      if (!active) return;
      const dm = mapEl._discMap;
      if (dm) {
        if (!dragged) {
          const next = Math.min(dm.getMaxZoom(), Math.round(dm.getZoom()) + 1);
          dm.setZoom(next, { animate: true });
        }
        try { dm.dragging?.enable(); } catch {}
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
        startZoom = dm.getZoom();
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
      if (Math.abs(dy) > 8) dragged = true;
      if (dragged) {
        const minZ = dm.getMinZoom();
        const maxZ = dm.getMaxZoom();
        const nextZ = Math.max(minZ, Math.min(maxZ, startZoom + dy / 70));
        dm.setZoom(nextZ, { animate: false });
      }
    }, { passive: false });

    mapEl.addEventListener('touchend', e => {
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

  const body = () => document.getElementById('sheet-body');
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target || e.target.id !== 'disc-area') return;
    e.preventDefault();
    document.querySelector('#sheet-body [data-disc="find"]')?.click();
  }, true);

  function addControls() {
    hookLeaflet();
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
          map._discMap?.invalidateSize();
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
