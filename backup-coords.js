'use strict';
/* Confirmed coordinates (Google Maps Places, checked Nov–Dec 2026).
   FIX: fills missing lat/lon on existing spots (never overwrites a pin the user set); safe to run on every load.
   BATCHES: adds extra card & fashion shops as backup spots, once per trip per batch flag.
   kobeAkashiSumaV1: adds Akashi, Suma & Harborland Mosaic spots and updates Dec 25 (d25) Kobe itinerary.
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
    ['tokyo_airbnb', 35.7326864, 139.8186012],
    ['workman_osaka', 34.6619533, 135.5027583]
  ];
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
  const TOKYO_FASHION = [
    ['ua_harajuku', 'United Arrows Harajuku (TABAYA)', 'TABAYA United Arrows', 35.6720407, 139.7095079, 'Jingumae 3-28-1, Shibuya. Japanese select shop; mid-range smart casual. Google hours 12:00–20:00'],
    ['ships_shibuya', 'SHIPS Shibuya', 'SHIPS 渋谷店', 35.6627808, 139.7002388, 'Jinnan 1-18-1, 1F–4F. Japanese elegance, shirts & clean casual. Google hours 11:00–20:00'],
    ['js_omotesando', 'JOURNAL STANDARD Omotesando', 'JOURNAL STANDARD 表参道', 35.6654366, 139.7044904, 'Jingumae 5-25-4, BARCA Bldg 1F/2F. Mature casual & workwear. Google hours 11:00–20:00'],
    ['freaks_shibuya', "FREAK'S STORE Shibuya", "FREAK'S STORE 渋谷店", 35.6629562, 139.7004055, 'Jinnan 1-13-1, M Bldg. American vintage & military workwear. Google hours 12:00–20:00 (weekends to 20:30)'],
    ['workman_solamachi', 'Workman Colors Tokyo Solamachi', 'Workman Colors 東京ソラマチ店', 35.7102953, 139.8091441, 'Tokyo Solamachi 1F, Oshiage (near Sumida Airbnb). Budget functional wear & Workman Girl line. Google hours 10:00–21:00'],
    ['rageblue_shibuya', 'RAGEBLUE Shibuya', 'RAGEBLUE 渋谷', 35.6628682, 139.7005707, 'Jinnan 1-12-14, 3F/4F. Easy-to-style affordable casual wear. Google hours 12:00–21:00'],
    ['nikoand_tokyo', 'niko and... TOKYO', 'niko and... TOKYO', 35.6665838, 139.7044202, 'Jingumae 6-12-20, 1F/2F. Flagship apparel & lifestyle goods. Google hours 11:00–21:00'],
    ['beams_harajuku', 'BEAMS Harajuku', 'ビームス 原宿', 35.6711722, 139.7076413, 'Jingumae 3-24-7 (BEAMS WOMEN & BEAMS BOY right next door at 3-25-15). Google hours 12:00–20:00 (weekends from 11:00)'],
    ['wego_harajuku', 'WEGO 1.3.5... Harajuku', 'WEGO 1.3.5... 原宿店', 35.6703504, 139.7060769, 'SoLaDo Harajuku B1F, Takeshita St (WEGO Main Store across the street). Budget street tees & trendy basics. Google hours 10:30–20:00'],
    ['gu_shibuya', 'GU Shibuya', 'ジーユー 渋谷店', 35.6609861, 139.697567, 'Udagawacho 32-13, B1F–3F. Ultra-budget trendy basics. Google hours 11:00–22:00'],
    ['uniqlo_ginza', 'UNIQLO Ginza Flagship (UNIQLO U)', 'ユニクロ 銀座店', 35.6702448, 139.7634686, 'Ginza 6-9-5, 1F–12F. Largest selection including UNIQLO U designer line. Google hours 11:00–21:00'],
    ['urbanresearch_shinjuku', 'URBAN RESEARCH Lumine Shinjuku', 'URBAN RESEARCH ルミネ新宿店', 35.6896249, 139.7008365, 'Lumine 2 3F, Shinjuku 3-38-2. Clean silhouettes & versatile colors. Google hours 11:00–21:00']
  ];
  const OSAKA_FASHION = [
    ['ua_shinsaibashi', 'United Arrows Shinsaibashi PARCO', 'ユナイテッドアローズ 心斎橋店', 34.673886, 135.500889, 'Shinsaibashi PARCO 3F. Japanese select shop; mid-range smart casual. Google hours 10:00–20:00'],
    ['ships_namba', 'SHIPS Namba Parks', 'SHIPS なんばパークス店', 34.6624621, 135.501915, 'Namba Parks 2F. Japanese elegance, shirts & clean casual. Google hours 11:00–21:00'],
    ['js_namba', 'JOURNAL STANDARD Namba', 'JOURNAL STANDARD 難波店', 34.6641007, 135.5011456, 'Namba CITY B1F. Mature casual & workwear. Google hours 11:00–21:00'],
    ['freaks_namba', "FREAK'S STORE Namba Parks", "FREAK'S STORE なんばパークス店", 34.6618583, 135.5020049, 'Namba Parks 4F. American vintage & military workwear. Google hours 11:00–21:00'],
    ['rageblue_hepfive', 'RAGEBLUE HEP FIVE Umeda', 'RAGEBLUE ヘップファイブ', 34.7040556, 135.500674, 'HEP FIVE 5F, Umeda. Easy-to-style affordable casual wear. Google hours 11:00–21:00'],
    ['nikoand_hepfive', 'niko and... Umeda HEP FIVE', 'ニコアンド 梅田ヘップファイブ', 34.7043338, 135.5006188, 'HEP FIVE 1F, Umeda (Namba Parks branch permanently closed). Apparel, lifestyle goods & coffee. Google hours 11:00–21:00'],
    ['beams_umeda', 'BEAMS STREET UMEDA', 'ビームス ストリート 梅田', 34.7040913, 135.5004194, 'HEP FIVE 1F, Umeda (BEAMS UMEDA also nearby in LUCUA 3F). Duty-free available. Google hours 11:00–21:00'],
    ['wego_shinsaibashi', 'WEGO Shinsaibashi', 'WEGO 心斎橋店', 34.6696023, 135.5011469, 'Shinsaibashi GATE 4F–5F. Budget street tees & trendy basics. Google hours 11:00–21:00'],
    ['gu_shinsaibashi', 'GU Shinsaibashi', 'ジーユー 心斎橋店', 34.6712548, 135.501611, 'Shinsaibashisuji 2-1-17 (3F–4F above UNIQLO). Ultra-budget trendy basics. Google hours 11:00–21:00'],
    ['uniqlo_shinsaibashi', 'UNIQLO Shinsaibashisuji', 'ユニクロ 心斎橋筋店', 34.6712541, 135.5015885, 'Shinsaibashisuji 2-1-17 (1F–2F below GU; larger flagship also at 1-2-17). Google hours 11:00–21:00'],
    ['urbanresearch_namba', 'URBAN RESEARCH Namba CITY', 'URBAN RESEARCH なんばCITY店', 34.6637216, 135.5013906, 'Namba CITY Main Bldg B1F. Clean silhouettes & versatile colors. Google hours 11:00–21:00']
  ];
  const KOBE_AKASHI_SUMA_SPOTS = [
    {
      id: 'akashi_uonotana', name: 'Akashi Uonotana Shopping Street', jp: '魚の棚商店街（明石）', city: 'Akashi', cat: 'sights',
      lat: 34.6471039, lon: 134.9923455, days: ['d25'],
      hours: '10:00–17:00',
      note: '1-1-16 Honmachi, Akashi (~3 min from JR Akashi Station). Historic covered market street (note: skip octopus/dashi Akashiyaki for seafood allergy; check Dec 25 hours).',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Uonotana%20Shopping%20Street%20Akashi'
    },
    {
      id: 'akashi_park', name: 'Akashi Park & Akashi Castle Ruins', jp: '明石公園・明石城跡', city: 'Akashi', cat: 'sights',
      lat: 34.6541753, lon: 134.9921911, days: ['d25'],
      hours: 'Open 24h',
      note: '1-27 Akashikoen, Akashi (~5 min north of JR Akashi Station). Twin castle turrets, moat & peaceful park.',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Akashi%20Park%20Akashi%20Hyogo'
    },
    {
      id: 'suma_beach', name: 'Suma Beach & Waterfront', jp: '須磨海岸', city: 'Kobe', cat: 'sights',
      lat: 34.6425461, lon: 135.1219031, days: ['d25'],
      hours: 'Open 24h',
      note: '2-4 Sumauradori, Suma Ward, Kobe (right outside JR Suma Station). Sandy waterfront promenade toward Suma Sea World.',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Suma%20Beach%20Kobe'
    },
    {
      id: 'suma_seaworld', name: 'Kobe Suma Sea World', jp: '神戸須磨シーワールド', city: 'Kobe', cat: 'sights',
      lat: 34.6441384, lon: 135.1282411, days: ['d25'],
      hours: '10:00–18:00 (check Dec 25)',
      note: '1-3-5 Wakamiyacho, Suma Ward, Kobe (~5 min from JR Suma-Kaihinkoen). Orca & dolphin stadium right on Suma waterfront.',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Kobe%20Suma%20Sea%20World'
    },
    {
      id: 'sumaura_park', name: 'Sumaura Sanjo Amusement Park & Ropeway', jp: '須磨浦山上遊園', city: 'Kobe', cat: 'sights',
      lat: 34.6427896, lon: 135.0933962, days: [], backup: true,
      hours: '10:00–17:00 (Closed Tue)',
      note: '5-3-2 Ichinotanicho, Suma Ward, Kobe (at Sanyo Sumaura-koen Station). Retro ropeway & 360° revolving observatory over Akashi-Kaikyo Bridge.',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Sumaura%20Sanjo%20Amusement%20Park%20Kobe'
    },
    {
      id: 'harborland_mosaic', name: 'Kobe Harborland umie Mosaic', jp: '神戸ハーバーランド umie モザイク', city: 'Kobe', cat: 'food',
      lat: 34.6799788, lon: 135.1846182, days: ['d25'],
      hours: 'Shops 10:00–20:00 · Dining to ~22:00',
      note: '1-7-2 Higashikawasakicho, Chuo Ward, Kobe (right beside Meriken Park). Harbor-view Christmas dinner (yoshoku, grill, ramen — plenty of seafood-free options).',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Kobe%20Harborland%20umie%20Mosaic'
    }
  ];
  const BATCHES = [
    { flag: 'coordsV1', city: 'Tokyo', cat: 'pokemon', list: AKIBA },
    { flag: 'coordsV2', city: 'Osaka', cat: 'pokemon', list: OSAKA },
    { flag: 'coordsV3', city: 'Tokyo', cat: 'fashion', list: TOKYO_FASHION },
    { flag: 'coordsV4', city: 'Osaka', cat: 'fashion', list: OSAKA_FASHION }
  ];
  const prev = window.applySeedPatches;
  window.applySeedPatches = function (tr) {
    let changed = typeof prev === 'function' ? prev(tr) : false;
    if (!tr || tr.id !== 'trip-setouchi' || !Array.isArray(tr.spots)) return changed;
    FIX.forEach(([id, lat, lon]) => {
      const s = tr.spots.find(x => x.id === id);
      if (s && !Number.isFinite(s.lat)) { s.lat = lat; s.lon = lon; changed = true; }
    });
    if (tr.spots.some(x => x.id === 'workman_osaka')) {
      const idx = tr.spots.findIndex(x => x.id === 'workman_namba' && (!x.days || !x.days.length));
      if (idx >= 0) { tr.spots.splice(idx, 1); changed = true; }
    }
    BATCHES.forEach(b => {
      if (tr[b.flag]) return;
      b.list.forEach(([id, name, jp, lat, lon, note]) => {
        if (tr.spots.some(x => x.id === id)) return;
        tr.spots.push({ id, name, jp, city: b.city, cat: b.cat || 'pokemon', lat, lon, days: [], backup: true,
          note: note + '. Location from Google Maps; hours and stock not confirmed for the trip dates.' });
      });
      tr[b.flag] = true;
      changed = true;
    });
    if (!tr.kobeAkashiSumaV1) {
      KOBE_AKASHI_SUMA_SPOTS.forEach(sp => {
        if (!tr.spots.some(x => x.id === sp.id)) tr.spots.push({ ...sp, days: [...sp.days] });
      });
      const d25 = Array.isArray(tr.days) ? tr.days.find(d => d.id === 'd25') : null;
      if (d25) {
        d25.title = 'Akashi, Suma, Kobe Beef & Kitano Ijinkan';
        d25.place = 'Akashi → Suma → Kobe';
        d25.items = [
          { id: 'i25-1', time: '08:30–10:15', title: 'Akashi: Akashi Park & Uonotana (明石)', note: 'JR Special Rapid Himeji → Akashi (~25 min) · Akashi Castle Park & Uonotana covered street (skip octopus/dashi Akashiyaki for seafood allergy)', spotId: 'akashi_uonotana' },
          { id: 'i25-2', time: '10:30–12:15', title: 'Suma: Suma Beach / Suma Sea World (須磨)', note: 'JR Kobe Line Akashi → Suma (~12 min) · Suma Beach promenade, Kobe Suma Sea World, or Sumaura Sanjo Park ropeway', spotId: 'suma_beach' },
          { id: 'i25-3', time: '12:30–14:15', title: 'Christmas Kobe Beef Lunch (神戶牛 · Ishida / Mouriya)', note: 'JR Suma → Sannomiya (~12 min) · Kobe Beef Ishida Honten or Mouriya Sannomiya (lunch sets ¥8,000–15,000)', spotId: 'ishida' },
          { id: 'i25-4', time: '14:15–16:15', title: 'Kitano Ijinkan-gai (北野異人館街)', note: 'Walk uphill from Sannomiya through historic Western residences · optional Nunobiki Herb Garden ropeway if time permits', spotId: 'kitano' },
          { id: 'i25-5', time: '16:15–17:15', title: 'Sannomiya shopping & Pokémon cards', note: 'Sannomiya Center-gai · Hareruya2 Sannomiya', spotId: 'hareruya' },
          { id: 'i25-6', time: '17:30–19:00', title: 'Meriken Park Christmas Market & 18:00 drone show', note: 'Christmas Market & 18:00 drone show against Port Tower · quick TOTTEI waterfront walk', spotId: 'meriken' },
          { id: 'i25-7', time: '19:15–20:45', title: 'Christmas Dinner at Harborland umie Mosaic & return', note: 'Waterfront dinner (yoshoku / grill / ramen, seafood-free options) right beside Meriken Park · JR Special Rapid from JR Kobe/Sannomiya back to Himeji', spotId: 'harborland_mosaic' }
        ];
      }
      tr.kobeAkashiSumaV1 = true;
      changed = true;
    }
    return changed;
  };
})();
