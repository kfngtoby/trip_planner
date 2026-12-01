'use strict';
/* Find Nearby fixes: improved categories, Enter key runs the search, Expand/Collapse toggle,
   and Overview-style +1 / -1 one-handed zoom buttons on #disc-map. */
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

  /* Capture each Leaflet map instance on its container element so +1/-1 zoom & Expand invalidateSize work reliably */
  function hookLeaflet() {
    if (window.L && window.L.Map && !window.L._discMapHooked) {
      window.L._discMapHooked = true;
      window.L.Map.addInitHook(function () {
        if (this._container) this._container._discMap = this;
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
    const zh = isZh();

    if (!map.querySelector('.disc-map-toggle')) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'disc-map-toggle';
      const syncLabel = () => {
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

    if (!map.querySelector('.disc-zoom-ctrl')) {
      const box = document.createElement('div');
      box.className = 'disc-zoom-ctrl';
      box.setAttribute('role', 'group');
      box.setAttribute('aria-label', zh ? '縮放地圖' : 'Zoom map');
      box.innerHTML = `<button type="button" class="disc-zoom-btn" data-dz="in" aria-label="${zh ? '放大 (+1)' : 'Zoom in (+1)'}">+</button><button type="button" class="disc-zoom-btn" data-dz="out" aria-label="${zh ? '縮小 (-1)' : 'Zoom out (-1)'}">−</button>`;
      if (window.L?.DomEvent) {
        window.L.DomEvent.disableClickPropagation(box);
        window.L.DomEvent.disableScrollPropagation(box);
      }
      box.addEventListener('click', ev => {
        const btn = ev.target.closest?.('[data-dz]');
        if (!btn) return;
        ev.preventDefault();
        ev.stopPropagation();
        const dm = map._discMap;
        if (!dm) return;
        if (btn.dataset.dz === 'in') dm.zoomIn(1);
        else dm.zoomOut(1);
      });
      map.appendChild(box);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    const el = body();
    if (el) new MutationObserver(addControls).observe(el, { childList: true, subtree: true });
  });
})();
