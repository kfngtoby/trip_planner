'use strict';
/* Confirmed coordinates (Google Maps Places, checked with the user Nov 2026).
   FIX: fills missing lat/lon on existing spots (never overwrites a pin the user set); safe to run on every load.
   BATCHES: adds extra card shops as backup spots, once per trip per batch flag.
   Hours and stock are NOT confirmed for the trip dates: check before going. */
(function () {
  const FIX = [
    ['bookoff_sannomiya', 34.6909316, 135.1915282],
    ['bookoff_komagabayashi', 34.6510902, 135.1516484],
    ['bookoff_himeji_miyake', 34.8098823, 134.6819423],
    ['hobbyoff_tottori_cainz', 35.4953405, 134.2033746],
    ['aeon_himeji_ohtsu', 34.8065322, 134.6066826],
    ['aeon_tottori_kita', 35.5237357, 134.2010384],
    ['aeon_takamatsu', 34.3520907, 134.004409],
    ['daimaru_kobe', 34.688689, 135.1900346],
    ['kobe_marui', 34.6925315, 135.1941319],
    ['jewelry_shobi', 34.6918909, 135.1906473],
    ['maxine_hats', 34.6921967, 135.1895663],
    ['bookoff_akiba', 35.6977342, 139.7734748],
    ['cardrush_akiba', 35.6987603, 139.7722767],
    ['mandarake_akiba', 35.7003733, 139.7705031],
    ['bookoff_machida', 35.5421243, 139.4484443],
    ['bookoff_kinshicho', 35.6974614, 139.8154258],
    ['bookoff_ikebukuro', 35.7296795, 139.7157691],
    ['bookoff_kawasaki', 35.5336338, 139.717824],
    ['kitajima', 34.346702, 134.046869],
    ['tosa_okyaku', 34.3428625, 134.0523665],
    ['tokyo_airbnb', 35.7326864, 139.8186012]
  ];
  // [id, name, jp, lat, lon, note]
  const AKIBA = [
    ['cardrush_akiba_1', 'Card Rush Akihabara 1 / 1.5', 'カードラッシュ 秋葉原 1号店・1.5号店', 35.6979495, 139.7721594, 'Hoshino Bldg 2F/3F, Sotokanda 1-15-8'],
    ['cardrush_akiba_2', 'Card Rush Akihabara 2', 'カードラッシュ 秋葉原 2号店', 35.6984735, 139.7697901, 'Omori Bldg 1F/2F, Sotokanda 1-3-13'],
    ['hareruya2_akiba', 'Hareruya 2 Akihabara Tower', '晴れる屋2 秋葉原タワー店', 35.6980483, 139.7707423, 'Ishimaru Bldg 3, Sotokanda 1-2-13. Reported 10:00–22:00'],
    ['furuichi_akiba', 'Furuichi Torekapark AKIBA Radio Kaikan', 'ふるいちトレカパークAKIBAラジ館店', 35.6979149, 139.7719571, 'Radio Kaikan 7F, Sotokanda 1-15-16. Reported 10:00–20:00'],
    ['cardkingdom_akiba', 'Card Kingdom Akihabara Ekimae', 'カードキングダム 秋葉原駅前店', 35.6983495, 139.7718269, 'Nomura Bldg 1F/3F/4F/5F, Sotokanda 1-14-7'],
    ['torecaru_akiba', 'Torecaru Akihabara Ekimae', 'トレカル秋葉原駅前店', 35.698859, 139.7715223, 'Akiba1131 Bldg 9F, Sotokanda 1-13-1'],
    ['torecarises_akiba', 'Toreca Rises (Hololive)', 'トレカライザス', 35.7021645, 139.7695409, '6F, Sotokanda 3-6-1'],
    ['cardlabo_akiba_kaitori', 'Card Labo Akihabara Radio Kaikan (buy-back)', 'カードラボ 秋葉原ラジオ会館買取センター', 35.6979149, 139.7719571, 'Radio Kaikan 1F, Sotokanda 1-15-16'],
    ['dragonstar_akiba', 'Dragon Star Akihabara Ekimae', 'ドラゴンスター秋葉原駅前店', 35.6987603, 139.7722767, '6F, Sotokanda 1-18-18 (same building as Card Rush 0)'],
    ['cardwings_akiba', 'Card Wings Akihabara Ekimae', 'CARD WINGS秋葉原駅前店', 35.697825, 139.7721578, 'Sotokanda 1-15-15'],
    ['tradia_honten_akiba', 'Tradia Akihabara Main Store', 'トレーディア 秋葉原本店', 35.7017611, 139.7712183, 'MN Bldg 4F, Sotokanda 3-15-5'],
    ['hanjou_akiba', 'Hanjou Card Shop', 'はんじょう カードショップ', 35.6983558, 139.7715294, 'Takarada Chuo-dori Bldg B1F, Sotokanda 1-14-1'],
    ['cardshop193_akiba', 'Trading Card Shop 193 Akihabara', 'トレーディングカードショップ193 秋葉原店', 35.7004849, 139.7697363, 'Imai Bldg 2F, Sotokanda 3-2-14'],
    ['tradia_ekichika_akiba', 'Tradia Akiba Ekichika', 'トレーディア 秋葉駅チカ店', 35.698829, 139.7716221, '3F, Sotokanda 1-13-1'],
    ['cardmax_akiba', 'Card Max Akihabara', 'カードマックス秋葉原店', 35.7017801, 139.7713299, '3F, Sotokanda 3-15-6. Closed Mondays (Google)'],
    ['hobbystation_akiba_honten', 'Hobby Station Akihabara Main Store', 'ホビーステーション 秋葉原本店', 35.6987709, 139.7708323, '2F, Sotokanda 1-10-11'],
    ['hobbystation_akiba_radio', 'Hobby Station Akihabara Radio Kaikan', 'ホビーステーション秋葉原ラジオ会館店', 35.6979622, 139.7718933, 'Radio Kaikan 1F, Sotokanda 1-15-16'],
    ['melcard_akiba2', 'Akiba Card Shop Melcard 2', 'アキバカードショップ メルカード秋葉原2号店', 35.7004835, 139.7698205, 'Imai Bldg 5F, Sotokanda 3-2-14'],
    ['shark_tcg_akiba', 'Shark TCG Shop', 'Shark TCG Shop', 35.7023014, 139.7719994, 'Liberty Bldg 8 6F, Sotokanda 4-7-1. Few reviews, check first']
  ];
  const OSAKA = [
    ['hareruya2_namba', 'Hareruya 2 Namba', '晴れる屋2 なんば店', 34.6632883, 135.5044056, 'COCONAMBA 5F, Namba Sennichimae 7-10. Per a visitor post: sorted by character/type, cheap raw-card lucky bags, small range. Google hours 12:00–21:00 (weekends from 10:00)'],
    ['bee_honpo_osaka', 'Bee Honpo Osaka Main Store', 'Bee本舗 大阪本店', 34.6630314, 135.5045963, 'Koike Bldg, Namba-naka 2-1-18. Per a visitor post: few cards, graded cards, sealed boxes (pricier than Hong Kong), lucky bags. Google hours 12:00–20:00 (weekends from 11:00)'],
    ['magi_otaroad', 'Magi Osaka Otaroad', 'magi大阪オタロード店', 34.661696, 135.5050524, 'Yasuda Bldg 3F #301, Nipponbashi 3-8-16. Per a visitor post: lots of raw and graded cards, raw prices moderate, graded a bit pricey. Google hours 13:00–19:30. The other branch, magi Nipponbashi (3-6-2, 34.6627548, 135.5057589), was not added'],
    ['ninnin_nipponbashi', 'Ninnin Osaka Nipponbashi', 'ニンニン大阪日本橋店', 34.6621845, 135.5053944, 'Inahara Bldg 1F, Nipponbashi 3-8-26. Per a visitor post: mostly old cards, aggressive pricing on new cards. Google hours 13:00–20:00 (weekends from 11:00)'],
    ['ninnin_nipponbashi_2', 'Ninnin Osaka Nipponbashi 2', 'ポケカ専門店ニンニン大阪日本橋2号店', 34.6609154, 135.5037795, 'St Namba Bldg 2F, Nipponbashi-nishi 1-2-25. The post did not say which Ninnin branch, so both were added. Google hours 13:00–20:00'],
    ['preyz_otaroad', 'Preyz Nipponbashi Otaroad', 'プレイズ 日本橋オタロード店', 34.6624105, 135.504817, 'Namba-naka 2-4-4. Per a visitor post: many recent cards, some old ones, condition and playability labelled, lucky bags, cheap soda machine. Google hours 12:00–20:00 (weekends from 10:00)'],
    ['preyz_honten', 'Preyz Osaka Nipponbashi Main Store', 'プレイズ 大阪日本橋本店', 34.6616744, 135.5056577, 'Nipponbashi Musen Bldg 1F/2F, Nipponbashi 3-7-6. Per a visitor post: large store, many new cards, sorted by character/type, slightly pricey but tax-free. Google hours 12:00–22:00 (weekends from 10:00)'],
    ['dragonstar_nipponbashi', 'Dragon Star Nipponbashi Main Store', 'ドラゴンスター日本橋本店', 34.6612825, 135.5048091, 'Namba-naka 2-5-12. Per a visitor post: old and new cards, mostly raw, accepts buy-backs from foreign visitors. Google hours 12:00–20:00 (weekends from 10:30). Other branches exist (2, 3, Otaroad Chuo)'],
    ['kanteiya_kirin', 'Kanteiya Kirin', '鑑定屋きりん', 34.6611969, 135.5049832, 'Nipponbashi 4-15-20. Per a visitor post: small but complete, new/old, raw/graded, sealed boxes, lucky bags, moderate prices. Google hours 12:00–20:00 (weekends from 10:00). Name match is a Google result, check the sign']
  ];
  const BATCHES = [
    { flag: 'coordsV1', city: 'Tokyo', list: AKIBA },
    { flag: 'coordsV2', city: 'Osaka', list: OSAKA }
  ];
  const prev = window.applySeedPatches;
  window.applySeedPatches = function (tr) {
    let changed = typeof prev === 'function' ? prev(tr) : false;
    if (!tr || tr.id !== 'trip-setouchi' || !Array.isArray(tr.spots)) return changed;
    FIX.forEach(([id, lat, lon]) => {
      const s = tr.spots.find(x => x.id === id);
      if (s && !Number.isFinite(s.lat)) { s.lat = lat; s.lon = lon; changed = true; }
    });
    BATCHES.forEach(b => {
      if (tr[b.flag]) return;
      b.list.forEach(([id, name, jp, lat, lon, note]) => {
        if (tr.spots.some(x => x.id === id)) return;
        tr.spots.push({ id, name, jp, city: b.city, cat: 'pokemon', lat, lon, days: [], backup: true,
          note: note + '. Location from Google Maps; hours and stock not confirmed for the trip dates.' });
      });
      tr[b.flag] = true;
      changed = true;
    });
    return changed;
  };
})();
