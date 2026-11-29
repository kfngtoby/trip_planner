'use strict';
/* Find Nearby fixes: improved categories, Enter key runs the search, map gets an Expand/Collapse toggle. */
(function () {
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
  const body = () => document.getElementById('sheet-body');
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || !e.target || e.target.id !== 'disc-area') return;
    e.preventDefault();
    document.querySelector('#sheet-body [data-disc="find"]')?.click();
  }, true);
  function addToggle() {
    const map = document.getElementById('disc-map');
    if (!map || map.hidden || map.querySelector('.disc-map-toggle')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'disc-map-toggle';
    b.textContent = 'Expand';
    b.addEventListener('click', ev => {
      ev.stopPropagation();
      const big = map.classList.toggle('disc-map-big');
      b.textContent = big ? 'Collapse' : 'Expand';
      setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
    });
    map.appendChild(b);
  }
  window.addEventListener('DOMContentLoaded', () => {
    const el = body();
    if (el) new MutationObserver(addToggle).observe(el, { childList: true, subtree: true });
  });
})();
