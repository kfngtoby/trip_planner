'use strict';
/* Offline Curated Japan Chains Pack (0 ms, works offline, auto-deduplicated with OSM & trip spots via discSame).
   Wraps allCatalog() so discovery.js automatically includes these chains in Find Nearby across all categories.
   Also exposes window.JAPAN_CHAINS_API for future Firebase Cloud Function / Google Places Pro integration,
   and hooks into applySeedPatches() so loadDb() applies the Dec 24 Okayama, Dec 28–30 Tokyo & Tottori Snow Backup updates. */
(function () {
  const C = (id, name, jp, city, lat, lon, type, label, tags = '') => ({
    id: 'jc_' + id,
    name,
    jp,
    city,
    lat,
    lon,
    type,
    label,
    source: 'Japan Chains',
    tags: [type, label, jp, tags].filter(Boolean).join(' ')
  });

  const JAPAN_CHAINS = [
    /* Tokyo — Shibuya / Harajuku */
    C('uniqlo_shibuya', 'UNIQLO Shibuya Dogenzaka', 'ユニクロ 渋谷道玄坂店', 'Tokyo', 35.6591, 139.6982, 'clothes', 'Fashion', 'uniqlo fashion basics'),
    C('gu_shibuya', 'GU Shibuya', 'ジーユー 渋谷店', 'Tokyo', 35.6606, 139.6988, 'clothes', 'Fashion', 'gu fashion basics'),
    C('donki_shibuya', 'MEGA Don Quijote Shibuya', 'MEGAドン・キホーテ 渋谷本店', 'Tokyo', 35.6602, 139.6975, 'budget', 'Discount', 'donki discount 24h'),
    C('loft_shibuya', 'Shibuya Loft', '渋谷ロフト', 'Tokyo', 35.6609, 139.6997, 'budget', 'Variety & goods', 'loft variety stationery'),
    C('poke_shibuya', 'Pokémon Center Shibuya', 'ポケモンセンターシブヤ', 'Tokyo', 35.6620, 139.6987, 'tcg', 'Pokémon & cards', 'pokemon center tcg ポケカ'),
    C('gigo_shibuya', 'GiGO Shibuya', 'GiGO 渋谷', 'Tokyo', 35.6597, 139.6980, 'arcade', 'Arcade', 'arcade gigo game center'),
    C('2nd_shibuya', '2nd STREET Shibuya Jinnan', 'セカンドストリート 渋谷神南店', 'Tokyo', 35.6626, 139.7003, 'thrift', 'Thrift & vintage', '2nd street thrift secondhand'),
    C('matsukiyo_shibuya', 'Matsumoto Kiyoshi Shibuya', 'マツモトキヨシ 渋谷Part1店', 'Tokyo', 35.6600, 139.7004, 'beauty', 'Drugstore', 'drugstore cosmetics beauty'),
    C('daiso_harajuku', 'DAISO Harajuku', 'ダイソー 原宿店', 'Tokyo', 35.6713, 139.7042, 'budget', '100-yen', 'daiso 100yen budget'),
    C('cosme_harajuku', '@cosme TOKYO', '@cosme TOKYO 原宿', 'Tokyo', 35.6700, 139.7034, 'beauty', 'Beauty flagship', 'cosmetics beauty drugstore'),

    /* Tokyo — Shinjuku / Ikebukuro / Ginza / Ueno */
    C('uniqlo_shinjuku', 'UNIQLO Shinjuku Flagship', 'ユニクロ 新宿本店', 'Tokyo', 35.6915, 139.7020, 'clothes', 'Fashion', 'uniqlo fashion basics'),
    C('donki_shinjuku', 'Don Quijote Shinjuku Kabukicho', 'ドン・キホーテ 新宿歌舞伎町店', 'Tokyo', 35.6939, 139.7010, 'budget', 'Discount', 'donki discount 24h'),
    C('hands_shinjuku', 'HANDS Shinjuku', 'ハンズ 新宿店', 'Tokyo', 35.6876, 139.7024, 'budget', 'Variety & goods', 'tokyu hands variety'),
    C('poke_ikebukuro', 'Pokémon Center Mega Tokyo', 'ポケモンセンターメガトウキョー', 'Tokyo', 35.7289, 139.7190, 'tcg', 'Pokémon & cards', 'pokemon center tcg ポケカ'),
    C('animate_ikebukuro', 'Animate Ikebukuro Flagship', 'アニメイト 池袋本店', 'Tokyo', 35.7305, 139.7155, 'hobby', 'Anime & hobby', 'animate hobby anime'),
    C('round1_ikebukuro', 'ROUND1 Ikebukuro', 'ラウンドワン 池袋店', 'Tokyo', 35.7301, 139.7145, 'arcade', 'Arcade', 'round1 arcade game center'),
    C('bookoff_ikebukuro', 'BOOKOFF Ikebukuro Sunshine', 'ブックオフ 池袋サンシャイン60通り店', 'Tokyo', 35.7296, 139.7152, 'thrift', 'Book Off', 'bookoff thrift secondhand'),
    C('uniqlo_ginza', 'UNIQLO Ginza Flagship', 'ユニクロ 銀座店', 'Tokyo', 35.6703, 139.7636, 'clothes', 'Fashion', 'uniqlo fashion flagship'),
    C('daiso_ginza', 'DAISO Marronnier Gate Ginza', 'ダイソー マロニエゲート銀座店', 'Tokyo', 35.6736, 139.7654, 'budget', '100-yen', 'daiso 100yen standard products'),
    C('poke_dx', 'Pokémon Center Tokyo DX', 'ポケモンセンタートウキョーDX', 'Tokyo', 35.6812, 139.7736, 'tcg', 'Pokémon & cards', 'pokemon center nihombashi ポケカ'),
    C('yodobashi_ueno', 'Yodobashi Camera Ueno', 'ヨドバシカメラ マルチメディア上野', 'Tokyo', 35.7115, 139.7751, 'hobby', 'Electronics & toys', 'yodobashi hobby toys'),

    /* Tokyo — Akihabara / Nakano */
    C('hareruya2_akiba', 'Hareruya 2 Akihabara', '晴れる屋2 秋葉原', 'Tokyo', 35.6996, 139.7712, 'tcg', 'Pokémon cards', 'hareruya pokemon tcg ポケカ シングル'),
    C('radio_kaikan', 'Akihabara Radio Kaikan', '秋葉原ラジオ会館', 'Tokyo', 35.6980, 139.7720, 'tcg', 'Cards & hobby', 'card labo hobby tcg ポケカ'),
    C('yodobashi_akiba', 'Yodobashi-Akiba', 'ヨドバシAkiba', 'Tokyo', 35.6989, 139.7747, 'hobby', 'Electronics & toys', 'yodobashi toys hobby'),
    C('mandarake_akiba', 'Mandarake Complex Akihabara', 'まんだらけ コンプレックス', 'Tokyo', 35.7003, 139.7706, 'hobby', 'Vintage toys & anime', 'mandarake hobby collectibles'),
    C('gigo_akiba', 'GiGO Akihabara Building 3', 'GiGO 秋葉原3号館', 'Tokyo', 35.6991, 139.7710, 'arcade', 'Arcade', 'gigo arcade game center'),
    C('bookoff_akiba', 'BOOKOFF Akihabara Station', 'ブックオフ 秋葉原駅前店', 'Tokyo', 35.6986, 139.7738, 'thrift', 'Book Off', 'bookoff thrift secondhand'),
    C('mandarake_nakano', 'Mandarake Nakano Broadway', 'まんだらけ 中野ブロードウェイ', 'Tokyo', 35.7091, 139.6657, 'hobby', 'Collectibles & cards', 'mandarake nakano hobby tcg'),

    /* Osaka — Umeda / Namba / Shinsaibashi / Nipponbashi */
    C('poke_osaka', 'Pokémon Center Osaka (Daimaru Umeda)', 'ポケモンセンターオーサカ', 'Osaka', 34.7019, 135.4959, 'tcg', 'Pokémon & cards', 'pokemon center umeda ポケカ'),
    C('yodobashi_umeda', 'Yodobashi Camera Umeda', 'ヨドバシカメラ マルチメディア梅田', 'Osaka', 34.7043, 135.4962, 'hobby', 'Electronics & toys', 'yodobashi umeda toys'),
    C('cosme_osaka', '@cosme OSAKA (LUCUA 1100)', '@cosme OSAKA', 'Osaka', 34.7027, 135.4950, 'beauty', 'Beauty flagship', 'cosmetics beauty umeda'),
    C('poke_osaka_dx', 'Pokémon Center Osaka DX (Shinsaibashi)', 'ポケモンセンターオーサカDX', 'Osaka', 34.6731, 135.5008, 'tcg', 'Pokémon & cards', 'pokemon center shinsaibashi ポケカ'),
    C('donki_dotonbori', 'Don Quijote Dotonbori', 'ドン・キホーテ 道頓堀店', 'Osaka', 34.6691, 135.5028, 'budget', 'Discount', 'donki discount namba'),
    C('uniqlo_shinsaibashi', 'UNIQLO Shinsaibashi', 'ユニクロ 心斎橋店', 'Osaka', 34.6725, 135.5011, 'clothes', 'Fashion', 'uniqlo fashion shinsaibashi'),
    C('2nd_shinsaibashi', '2nd STREET Shinsaibashi', 'セカンドストリート 心斎橋店', 'Osaka', 34.6721, 135.4995, 'thrift', 'Thrift & vintage', '2nd street thrift secondhand'),
    C('matsukiyo_namba', 'Matsumoto Kiyoshi Shinsaibashi', 'マツモトキヨシ 心斎橋南店', 'Osaka', 34.6708, 135.5012, 'beauty', 'Drugstore', 'drugstore cosmetics beauty'),
    C('dragonstar_otaroad', 'Dragon Star Nipponbashi 2', 'ドラゴンスター 日本橋2号店', 'Osaka', 34.6615, 135.5051, 'tcg', 'Pokémon & cards', 'dragon star tcg ポケカ シングル'),
    C('cardlabo_otaroad', 'Card Labo Otaroad', 'カードラボ オタロード本店', 'Osaka', 34.6620, 135.5049, 'tcg', 'Pokémon & cards', 'card labo tcg ポケカ'),
    C('animate_nipponbashi', 'Animate Osaka Nipponbashi', 'アニメイト 大阪日本橋', 'Osaka', 34.6612, 135.5054, 'hobby', 'Anime & hobby', 'animate hobby anime'),
    C('round1_namba', 'ROUND1 Stadium Sennichimae', 'ラウンドワンスタジアム 千日前店', 'Osaka', 34.6666, 135.5026, 'arcade', 'Arcade', 'round1 arcade game center'),

    /* Kobe — Sannomiya / Harborland */
    C('donki_sannomiya', 'Don Quijote Sannomiya', 'ドン・キホーテ 三宮店', 'Kobe', 34.6933, 135.1910, 'budget', 'Discount', 'donki discount kobe'),
    C('2nd_sannomiya', '2nd STREET Kobe Sannomiya', 'セカンドストリート 神戸三宮店', 'Kobe', 34.6912, 135.1924, 'thrift', 'Thrift & vintage', '2nd street thrift kobe'),
    C('bookoff_sannomiya', 'BOOKOFF Sannomiya Center Gai', 'ブックオフ 三宮センター街店', 'Kobe', 34.6915, 135.1917, 'thrift', 'Book Off', 'bookoff thrift kobe'),
    C('loft_kobe', 'Kobe Loft (Kobe Hankyu)', '神戸ロフト', 'Kobe', 34.6924, 135.1965, 'budget', 'Variety & goods', 'loft variety kobe'),
    C('animate_sannomiya', 'Animate Sannomiya', 'アニメイト 三宮', 'Kobe', 34.6917, 135.1930, 'hobby', 'Anime & hobby', 'animate hobby kobe'),
    C('round1_sannomiya', 'ROUND1 Sannomiya Ekimae', 'ラウンドワン 三宮駅前店', 'Kobe', 34.6939, 135.1966, 'arcade', 'Arcade', 'round1 arcade kobe'),
    C('uniqlo_umie', 'UNIQLO Kobe Harborland umie', 'ユニクロ 神戸ハーバーランドumie店', 'Kobe', 34.6797, 135.1823, 'clothes', 'Fashion', 'uniqlo fashion harborland'),

    /* Himeji / Akashi / Kyoto / Tottori / Takamatsu */
    C('uniqlo_himeji', 'UNIQLO piole Himeji', 'ユニクロ ピオレ姫路店', 'Himeji', 34.8273, 134.6914, 'clothes', 'Fashion', 'uniqlo fashion himeji'),
    C('daiso_himeji', 'DAISO TerraSSO Himeji', 'ダイソー テラッソ姫路店', 'Himeji', 34.8286, 134.6948, 'budget', '100-yen', 'daiso 100yen himeji'),
    C('donki_himeji', 'MEGA Don Quijote Himeji Hirohata', 'MEGAドン・キホーテ 姫路広畑店', 'Himeji', 34.7990, 134.6336, 'budget', 'Discount', 'donki discount himeji'),
    C('bookoff_himeji', 'BOOKOFF Himeji Miyukidori', 'ブックオフ 姫路みゆき通り店', 'Himeji', 34.8315, 134.6910, 'thrift', 'Book Off', 'bookoff thrift himeji'),
    C('matsukiyo_himeji', 'Matsumoto Kiyoshi Himeji Station', 'マツモトキヨシ 姫路駅前店', 'Himeji', 34.8282, 134.6912, 'beauty', 'Drugstore', 'drugstore beauty himeji'),
    C('daiso_akashi', 'DAISO Piole Akashi', 'ダイソー ピオレ明石店', 'Akashi', 34.6491, 134.9927, 'budget', '100-yen', 'daiso 100yen akashi'),
    C('poke_kyoto', 'Pokémon Center Kyoto', 'ポケモンセンターキョウト', 'Kyoto', 35.0038, 135.7606, 'tcg', 'Pokémon & cards', 'pokemon center kyoto ポケカ'),
    C('donki_kyoto', 'Don Quijote Kyoto Kawaramachi', 'ドン・キホーテ 京都四条河原町店', 'Kyoto', 35.0056, 135.7691, 'budget', 'Discount', 'donki discount kyoto'),
    C('daiso_tottori', 'DAISO Shamine Tottori', 'ダイソー シャミネ鳥取店', 'Tottori', 35.4936, 134.2263, 'budget', '100-yen', 'daiso 100yen tottori'),
    C('uniqlo_takamatsu', 'UNIQLO YouMe Town Takamatsu', 'ユニクロ ゆめタウン高松店', 'Takamatsu', 34.3168, 134.0545, 'clothes', 'Fashion', 'uniqlo fashion takamatsu'),
    C('donki_takamatsu', 'Don Quijote Takamatsu', 'ドン・キホーテ 高松店', 'Takamatsu', 34.3371, 134.0493, 'budget', 'Discount', 'donki discount takamatsu')
  ];

  const prevAllCatalog = typeof window.allCatalog === 'function' ? window.allCatalog : () => [];
  window.allCatalog = function () {
    return [...prevAllCatalog(), ...JAPAN_CHAINS];
  };

  /* Pluggable hook for future Firebase Cloud Function / Google Places Pro paid tier */
  window.JAPAN_CHAINS_API = window.JAPAN_CHAINS_API || {
    endpoint: '',
    tier: 'free',
    freeMonthlyLimit: 15,
    guestVisitLimit: 5
  };

  /* Dec 28–30 Tokyo reorganization */
  const NEW_SPOTS = [
    {
      id: 'meiji_jingu',
      name: 'Meiji Jingu Shrine',
      jp: '明治神宮',
      city: 'Tokyo',
      cat: 'sights',
      lat: 35.6764,
      lon: 139.6993,
      note: '1-1 Yoyogikamizonocho, Shibuya · peaceful forested shrine walk & iconic torii photo spot.',
      hours: 'Sunrise–Sunset',
      link: 'https://www.meijijingu.or.jp/en/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Meiji%20Jingu%20Shrine%20Tokyo',
      days: ['d28']
    },
    {
      id: 'shimokitazawa',
      name: 'Shimokitazawa Vintage & Flipper\'s',
      jp: '下北沢（古著街・Flipper\'s）',
      city: 'Tokyo',
      cat: 'fashion',
      lat: 35.6617,
      lon: 139.6681,
      note: '4 min from Shibuya · vintage/thrift alleys (2nd Street, Flamingo, Bonus Track photo spot) + Flipper\'s soufflé pancakes.',
      hours: '11:00–20:00',
      link: '',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Shimokitazawa%20Station%20Tokyo',
      days: ['d28']
    },
    {
      id: 'shibuya_109',
      name: 'SHIBUYA109',
      jp: 'SHIBUYA109 渋谷',
      city: 'Tokyo',
      cat: 'fashion',
      lat: 35.6595,
      lon: 139.6987,
      note: '2-29-1 Dogenzaka, Shibuya · iconic Japanese youth fashion mall.',
      hours: '10:00–21:00',
      link: 'https://www.shibuya109.jp/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=SHIBUYA109%202-29-1%20Dogenzaka%20Shibuya%20Tokyo',
      days: ['d28']
    },
    {
      id: 'okadaya_shinjuku',
      name: 'Okadaya Shinjuku Main Store 8F (Slowpoke Patch)',
      jp: '新宿オカダヤ本店 8F',
      city: 'Tokyo',
      cat: 'slowpoke',
      lat: 35.6915,
      lon: 139.7016,
      note: 'Slowpoke Seal/Iron-on Patch POS020 (JAN 4949038876262, ¥495) · 3-23-17 Shinjuku TF Bldg 8F · Closed Dec 31–Jan 2.',
      hours: '10:30–20:30 (Closed Dec 31–Jan 2)',
      link: 'https://www.okadaya.co.jp/shop/g/g4949038876262/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Okadaya%20Shinjuku%20Main%20Store%203-23-17%20Shinjuku%20Tokyo',
      days: ['d28']
    },
    {
      id: 'lumine_est_shinjuku',
      name: 'LUMINE EST Shinjuku',
      jp: 'ルミネエスト新宿',
      city: 'Tokyo',
      cat: 'fashion',
      lat: 35.6907,
      lon: 139.7013,
      note: '3-38-1 Shinjuku · directly above JR Shinjuku East Exit, 2 min from Okadaya · trendy fashion & cafés.',
      hours: '11:00–21:00',
      link: 'https://www.lumine.ne.jp/est/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=LUMINE%20EST%20Shinjuku%203-38-1%20Shinjuku%20Tokyo',
      days: ['d28']
    },
    {
      id: 'sunshine_city',
      name: 'Sunshine City & Tenbou-Park 60F',
      jp: 'サンシャインシティ（展望パーク）',
      city: 'Tokyo',
      cat: 'sights',
      lat: 35.7295,
      lon: 139.7186,
      note: '3-1 Higashi-Ikebukuro, Toshima-ku · Sunshine 60 Observatory 60F skyline/Mt. Fuji photo spot + shopping hub.',
      hours: '10:00–21:00',
      link: 'https://sunshinecity.jp/en/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Sunshine%20City%203-1%20Higashi-Ikebukuro%20Toshima%20Tokyo',
      days: ['d29']
    },
    {
      id: 'gashapon_ichiban_ikebukuro',
      name: 'Gashapon Dept Store & Ichiban Kuji Official Shop',
      jp: 'ガシャポンのデパート・一番くじ公式ショップ 池袋総本店',
      city: 'Tokyo',
      cat: 'pokemon',
      lat: 35.7292,
      lon: 139.7192,
      note: 'Sunshine City World Import Mart 3F · world\'s largest gacha hall (3,000+ machines) & Ichiban Kuji Official Shop.',
      hours: '10:00–21:00',
      link: 'https://bandainamco-am.co.jp/others/capsule-toy-store/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Gashapon%20Department%20Store%20Ikebukuro%20Sunshine%20City',
      days: ['d29']
    },
    {
      id: 'ikebukuro_cards',
      name: 'Ikebukuro Card Stores & Animate Flagship',
      jp: '池袋カードショップ・アニメイト本店',
      city: 'Tokyo',
      cat: 'pokemon',
      lat: 35.7305,
      lon: 139.7155,
      note: 'Card Labo, Fullcomp, Dragon Star, Animate Ikebukuro Flagship & BOOKOFF Sunshine along Sunshine 60-dori.',
      hours: '11:00–21:00',
      link: '',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Animate%20Ikebukuro%20Main%20Store%20Tokyo',
      days: ['d29']
    },
    {
      id: 'kanda_myojin',
      name: 'Kanda Myojin Shrine & Imperial Palace',
      jp: '神田明神・皇居二重橋',
      city: 'Tokyo',
      cat: 'sights',
      lat: 35.7020,
      lon: 139.7679,
      note: 'Chiyoda daylight sightseeing & photo spot: Kanda Myojin vermilion gate (5 min from Akihabara) or Imperial Palace Outer Gardens / Nijubashi Bridge (East Gardens closed Dec 28–Jan 3).',
      hours: 'Open daytime',
      link: 'https://www.kandamyoujin.or.jp/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Kanda%20Myojin%20Shrine%20Chiyoda%20Tokyo',
      days: ['d30']
    }
  ];

  const NEW_DAYS = {
    d28: {
      title: 'Shinjuku, Shimokitazawa & Shibuya',
      place: 'Shinjuku / Shimokitazawa / Shibuya',
      items: [
        { id: 'i28-1', time: '09:30–11:00', title: 'Meiji Jingu Shrine', note: 'Daylight sightseeing & forested torii photo spot', spotId: 'meiji_jingu' },
        { id: 'i28-2', time: '11:15–13:30', title: 'Shimokitazawa vintage & Flipper\'s pancakes', note: '4 min from Shibuya · vintage alleys, Bonus Track photo spot & soufflé pancakes', spotId: 'shimokitazawa' },
        { id: 'i28-3', time: '13:45–16:45', title: 'SHIBUYA109 & Pokémon Center Shibuya', note: 'SHIBUYA109 fashion + PARCO 6F Pokémon Center + Miyashita Park photo spot', spotId: 'shibuya_109' },
        { id: 'i28-4', time: '17:15–18:15', title: 'Okadaya Shinjuku 8F · Slowpoke Patch', note: 'POS020 ヤドン シールワッペン (JAN 4949038876262 · ¥495) · Open until 20:30 (Closed Dec 31–Jan 2)', spotId: 'okadaya_shinjuku' },
        { id: 'i28-5', time: '18:15–19:30', title: 'LUMINE EST Shinjuku', note: '2 min walk from Okadaya · JR Shinjuku East Exit fashion & dinner', spotId: 'lumine_est_shinjuku' },
        { id: 'i28-6', time: '20:00–21:30', title: 'Roppongi Keyakizaka illuminations', note: 'Blue-and-white LED avenue framing Tokyo Tower — top winter night photo spot', spotId: 'roppongi_illum' }
      ]
    },
    d29: {
      title: 'Ikebukuro Sunshine City All-in-One',
      place: 'Ikebukuro Sunshine City',
      items: [
        { id: 'i29-1', time: '10:00–11:15', title: 'Sunshine 60 Observatory Tenbou-Park', note: '東京都豊島区東池袋3丁目1 · 60F daylight skyline & Mt. Fuji photo spot', spotId: 'sunshine_city' },
        { id: 'i29-2', time: '11:15–13:30', title: 'Pokémon Center Mega Tokyo', note: 'Sunshine City Alpa 2F · Pikachu Sweets & Pokémon Card Station', spotId: 'pokecen_mega' },
        { id: 'i29-3', time: '13:30–15:00', title: 'Gashapon Dept Store & Ichiban Kuji', note: 'World Import Mart 3F · 3,000+ gacha machines & Ichiban Kuji Official Shop', spotId: 'gashapon_ichiban_ikebukuro' },
        { id: 'i29-4', time: '15:00–17:30', title: 'Ikebukuro card stores, Animate & BOOKOFF', note: 'Card Labo, Fullcomp, Dragon Star, Animate Flagship & BOOKOFF Sunshine nearby', spotId: 'ikebukuro_cards' },
        { id: 'i29-5', time: '18:30–20:30', title: 'Tokyo Skytree Town illuminations', note: 'After-sunset winter lights & dinner near Sumida Airbnb', spotId: 'skytree_solamachi' }
      ]
    },
    d30: {
      title: 'Chiyoda, Akihabara & Ginza',
      place: 'Chiyoda / Akihabara / Ginza',
      items: [
        { id: 'i30-1', time: '09:30–11:00', title: 'Kanda Myojin Shrine & Imperial Palace', note: 'Chiyoda daylight sightseeing & photo spot (vermilion gate / Nijubashi Bridge)', spotId: 'kanda_myojin' },
        { id: 'i30-2', time: '11:00–14:30', title: 'Akihabara Slowpoke card hunt', note: 'Hareruya2 Akihabara · Card Rush · Radio Kaikan — Slowpoke, Slowbro & Slowking singles', spotId: 'hareruya_akiba' },
        { id: 'i30-3', time: '15:00–16:45', title: 'Workman Colors Ginza (Exitmelsa)', note: 'Exitmelsa 5F · affordable Japanese outdoor & winterwear', spotId: 'workman_tokyo' },
        { id: 'i30-4', time: '17:00–19:30', title: 'Marunouchi illuminations & Tokyo Station', note: 'Champagne-gold Naka-dori winter lights + Tokyo Station brick facade night photo spot', spotId: 'marunouchi_illum' }
      ]
    }
  };

  /* Dec 24 (d24) Okayama & Kurashiki */
  const OKAYAMA_SPOTS = [
    {
      id: 'okayama_korakuen',
      name: 'Okayama Korakuen Garden & Okayama Castle',
      jp: '岡山後楽園・岡山城（烏城）',
      city: 'Okayama',
      cat: 'sights',
      lat: 34.6673,
      lon: 133.9361,
      note: '1-5 Korakuen, Kita-ku, Okayama · Tram Higashiyama Line to Shiroshita (~¥120 ICOCA) + 10 min walk. One of Japan\'s Three Great Gardens & black-walled castle.',
      hours: '08:00–17:00 (Castle 09:00–17:30)',
      link: 'https://okayama-korakuen.jp/english/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Okayama%20Korakuen%20Garden%20Okayama',
      days: ['d24']
    },
    {
      id: 'beams_nigel_okayama',
      name: 'BEAMS Okayama & Nigel Cabourn THE ARMY GYM',
      jp: 'BEAMS岡山・Nigel Cabourn 表町',
      city: 'Okayama',
      cat: 'fashion',
      lat: 34.6642,
      lon: 133.9301,
      note: 'CRED Okayama 1F (10:00–19:30) & Omotecho 1-3-27 (11:00–19:30, closed Tue) · 2 min apart right by Shiroshita Tram Stop.',
      hours: '10:00–19:30 (Nigel Cabourn 11:00–19:30)',
      link: '',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=BEAMS%20Okayama%20CRED%20Okayama',
      days: ['d24']
    },
    {
      id: 'pizza_400c_okayama',
      name: '400°C PIZZA (Mori no Machi 2nd Store)',
      jp: '400℃ PIZZA モリノマチ2号店',
      city: 'Okayama',
      cat: 'food',
      lat: 34.6615,
      lon: 133.9143,
      note: 'Mori no Machi Plaza 1F, 2-10-1 Shimoishii, Kita-ku, Okayama · Japan\'s #1 wood-fired pizza (FNT blue cheese+honey & Margherita). Go early before sell-out!',
      hours: '11:00 until sold out (Closed Mon)',
      link: '',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=400C%20PIZZA%20Mori%20no%20Machi%20Okayama',
      days: ['d24']
    },
    {
      id: 'kurashiki_momoko',
      name: 'Kurashiki Momoko (Chuo / Main Store)',
      jp: 'くらしき桃子 倉敷中央店・総本店',
      city: 'Kurashiki',
      cat: 'food',
      lat: 34.5955,
      lon: 133.7717,
      note: '4-1 Honmachi, Kurashiki · famous Okayama seasonal fruit parfaits (winter strawberry/muscat). Visit before 17:00 closing!',
      hours: '10:00–17:00',
      link: 'https://kurashikimomoko.jp/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Kurashiki%20Momoko%204-1%20Honmachi%20Kurashiki',
      days: ['d24']
    },
    {
      id: 'kurashiki_bikan',
      name: 'Kurashiki Bikan Historical Quarter & Denim Street',
      jp: '倉敷美観地区・倉敷デニムストリート',
      city: 'Kurashiki',
      cat: 'sights',
      lat: 34.5960,
      lon: 133.7712,
      note: '10 min walk from JR Kurashiki South Exit (17 min JR Sanyo Line from Okayama, JR Pass free). Edo canal, IVY Square, Achi Shrine, Denim Street, Miffy Kitchen & SNOOPY Chocolat.',
      hours: 'Open daytime (shops ~10:00–17:30)',
      link: '',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Kurashiki%20Bikan%20Historical%20Quarter%20Okayama',
      days: ['d24']
    },
    {
      id: 'mitsui_outlet_kurashiki',
      name: 'Mitsui Outlet Park Kurashiki',
      jp: '三井アウトレットパーク 倉敷',
      city: 'Kurashiki',
      cat: 'fashion',
      lat: 34.6033,
      lon: 133.7652,
      note: '12-3 Kotobukicho, Kurashiki · literally 3 min walk from JR Kurashiki Station North Exit! Tax-free outlet shopping.',
      hours: '10:00–20:00',
      link: 'https://mitsui-shopping-park.com/mop/kurashiki/english/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Mitsui%20Outlet%20Park%20Kurashiki',
      days: ['d24']
    },
    {
      id: 'okayama_station_shop',
      name: 'FORTY FIVE, Bic Camera 3F & AEON Mall Okayama',
      jp: 'FORTY FIVE・ビックカメラ岡山駅前店・イオンモール岡山',
      city: 'Okayama',
      cat: 'fashion',
      lat: 34.6662,
      lon: 133.9181,
      note: 'FORTY FIVE select shop (Saiwaicho 6-22, 12:00–20:00), Bic Camera 3F (Pokémon/PTCG), AEON Mall Okayama (MUJI, UNIQLO, HANDS, DAISO) & Donki Ekimae.',
      hours: '10:00–21:00 (FORTY FIVE 12:00–20:00)',
      link: '',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=FORTY%20FIVE%206-22%20Saiwaicho%20Okayama',
      days: ['d24']
    },
    {
      id: 'shuku_oyobe',
      name: 'Shuku Oyobe (Udon Izakaya)',
      jp: '酒喰およべ 岡山',
      city: 'Okayama',
      cat: 'food',
      lat: 34.6667,
      lon: 133.9225,
      note: '5 min walk from Okayama Station · popular udon izakaya (potato salad, tamagoyaki, hamburg steak). Book ahead or arrive before 19:00 on Christmas Eve!',
      hours: '17:00–23:00',
      link: '',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Shuku%20Oyobe%20Okayama',
      days: ['d24']
    }
  ];

  const OKAYAMA_D24 = {
    title: 'Okayama, Kurashiki Outlet & Christmas Eve',
    place: 'Okayama / Kurashiki',
    items: [
      { id: 'i24-1', time: '08:30–08:50', title: 'Himeji → Okayama (Shinkansen)', note: 'Sanyo Shinkansen (~20 min, FREE with JR Kansai WIDE Pass — reserved or non-reserved)', spotId: 'himeji_station' },
      { id: 'i24-2', time: '09:05–10:45', title: 'Okayama Korakuen Garden & Okayama Castle', note: 'Tram Higashiyama Line to Shiroshita (~¥120 ICOCA) + 10 min walk · daylight photos', spotId: 'okayama_korakuen' },
      { id: 'i24-3', time: '10:45–11:20', title: 'BEAMS Okayama & Nigel Cabourn', note: 'CRED Okayama 1F & Omotecho 1-3-27 — 2 min apart right by Shiroshita Tram Stop', spotId: 'beams_nigel_okayama' },
      { id: 'i24-4', time: '11:30–12:20', title: '400°C PIZZA (Mori no Machi 2nd Store)', note: 'Japan\'s #1 wood-fired pizza (FNT blue cheese+honey / Margherita) · go early before sell-out', spotId: 'pizza_400c_okayama' },
      { id: 'i24-5', time: '12:45–15:45', title: 'Kurashiki Momoko & Bikan Denim Street', note: 'JR Sanyo Line Okayama → Kurashiki (17 min, JR Pass FREE — do NOT take Shinkansen to Shin-Kurashiki) · fruit parfait before 17:00 + canal & Denim Street', spotId: 'kurashiki_momoko' },
      { id: 'i24-6', time: '15:45–17:45', title: 'Mitsui Outlet Park Kurashiki', note: '3 min walk from JR Kurashiki North Exit · tax-free outlet shopping (open until 20:00)', spotId: 'mitsui_outlet_kurashiki' },
      { id: 'i24-7', time: '18:10–19:15', title: 'FORTY FIVE, Bic Camera 3F & AEON Mall', note: 'JR Sanyo Line back to Okayama (17 min, JR Pass FREE) · FORTY FIVE select shop, Pokémon/PTCG & AEON Mall', spotId: 'okayama_station_shop' },
      { id: 'i24-8', time: '19:15–20:30', title: 'Christmas Eve Dinner (Shuku Oyobe) & return', note: 'Udon izakaya 5 min from Okayama Station (book ahead for Dec 24) → 20 min Shinkansen back to Himeji (JR Pass FREE)', spotId: 'shuku_oyobe' }
    ]
  };

  /* Backup Day: Tottori (If Snows on Dec 24) */
  const TOTTORI_BACKUP_SPOTS = [
    {
      id: 'yakiniku_gyuoh',
      name: 'Yakiniku Gyuoh (Tottori Wagyu)',
      jp: '鳥取和牛 焼肉 牛王',
      city: 'Tottori',
      cat: 'food',
      lat: 35.4938,
      lon: 134.2268,
      note: '111-1 Higashihonjicho, Tottori (steps from Tottori Station) · local Tottori Wagyu yakiniku & curry sets (¥1,000–6,000).',
      hours: '11:00–22:00',
      link: 'https://yakiniku-gyuoh.com/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Yakiniku%20Gyuoh%20Tottori',
      days: ['d24_tottori_backup']
    },
    {
      id: 'takahama_cafe',
      name: 'Takahama Café (Tottori Sand Dunes)',
      jp: 'タカハマカフェ 鳥取砂丘',
      city: 'Tottori',
      cat: 'food',
      lat: 35.5434,
      lon: 134.2373,
      note: '2164 Fukubecho Yuyama, Tottori · wooden Kengo Kuma café overlooking the Sand Dunes.',
      hours: '10:00–17:00',
      link: 'https://takahama-cafe.com/',
      gmaps: 'https://www.google.com/maps/search/?api=1&query=Takahama%20Cafe%20Tottori%20Sand%20Dunes',
      days: ['d24_tottori_backup']
    }
  ];

  const TOTTORI_BACKUP_DAY = {
    id: 'd24_tottori_backup',
    date: '',
    title: 'Backup: Tottori (If Snows)',
    place: 'Tottori (Snow Backup)',
    items: [
      { id: 'ibk-1', time: '08:00–09:30', title: 'Himeji → Tottori (Super Hakuto)', note: 'Super Hakuto limited express (FREE with JR Kansai WIDE Pass) — swap in if Dec 24 forecast shows snow!', spotId: 'sand_dunes' },
      { id: 'ibk-2', time: '09:45–12:45', title: 'Tottori 3h Sightseeing Taxi · Route 2 (¥6,000)', note: 'Walk-in at Tottori Station Tourist Center (9:00–17:00) · Hakuto Shrine → Sand Dunes + Chairlift & Sand Museum → Tottori Castle Ruins (+¥500 cash parking)', spotId: 'sand_dunes' },
      { id: 'ibk-3', time: '13:00–14:15', title: 'Yakiniku Gyuoh (Tottori Wagyu) / Takahama Café', note: 'Local Tottori Wagyu beef sets near Tottori Station (or Takahama Café at the dunes) · seafood-allergy-friendly', spotId: 'yakiniku_gyuoh' },
      { id: 'ibk-4', time: '14:30–16:00', title: 'Sandshrew manhole & Card Kingdom', note: 'Hamasaka Sandshrew manhole + Card Kingdom Tottori Ekimae', spotId: 'cardkingdom' },
      { id: 'ibk-5', time: 'Evening', title: 'Super Hakuto back to Himeji', note: 'Return to Himeji (JR Pass FREE) · Otemae Park Christmas Market & castle lights', spotId: 'himeji_castle' }
    ]
  };

  function applyTokyoReorg(tr) {
    if (!tr || !Array.isArray(tr.days) || !Array.isArray(tr.spots)) return false;
    if (tr._tokyoReorg114) return false;
    const isTarget = tr.id === 'trip-setouchi' || tr.days.some(d => d.date === '2026-12-28');
    if (!isTarget) return false;
    NEW_SPOTS.forEach(sp => {
      if (!tr.spots.some(s => s.id === sp.id)) tr.spots.push({ ...sp });
    });
    ['d28', 'd29', 'd30'].forEach((did, idx) => {
      const iso = ['2026-12-28', '2026-12-29', '2026-12-30'][idx];
      const day = tr.days.find(d => d.id === did || d.date === iso);
      if (day && NEW_DAYS[did]) {
        day.title = NEW_DAYS[did].title;
        day.place = NEW_DAYS[did].place;
        day.items = NEW_DAYS[did].items.map(x => ({ ...x }));
      }
    });
    tr._tokyoReorg114 = true;
    return true;
  }

  function applyOkayamaDec24(tr) {
    if (!tr || !Array.isArray(tr.days) || !Array.isArray(tr.spots)) return false;
    if (tr._okayamaDec24_115) return false;
    const isTarget = tr.id === 'trip-setouchi' || tr.days.some(d => d.date === '2026-12-24');
    if (!isTarget) return false;
    OKAYAMA_SPOTS.forEach(sp => {
      if (!tr.spots.some(s => s.id === sp.id)) tr.spots.push({ ...sp });
    });
    const d24 = tr.days.find(d => d.id === 'd24' || d.date === '2026-12-24');
    if (d24) {
      d24.title = OKAYAMA_D24.title;
      d24.place = OKAYAMA_D24.place;
      d24.items = OKAYAMA_D24.items.map(x => ({ ...x }));
    }
    tr._okayamaDec24_115 = true;
    return true;
  }

  function applyTottoriBackup(tr) {
    if (!tr || !Array.isArray(tr.days) || !Array.isArray(tr.spots)) return false;
    if (tr._tottoriBackup117) return false;
    const isTarget = tr.id === 'trip-setouchi' || tr.days.some(d => d.date === '2026-12-24');
    if (!isTarget) return false;
    TOTTORI_BACKUP_SPOTS.forEach(sp => {
      if (!tr.spots.some(s => s.id === sp.id)) tr.spots.push({ ...sp });
    });
    if (!tr.days.some(d => d.id === TOTTORI_BACKUP_DAY.id)) {
      tr.days.push({ ...TOTTORI_BACKUP_DAY, items: TOTTORI_BACKUP_DAY.items.map(x => ({ ...x })) });
    }
    tr._tottoriBackup117 = true;
    return true;
  }

  /* Patch SEED_TRIP immediately */
  try {
    if (typeof SEED_TRIP !== 'undefined') {
      applyTokyoReorg(SEED_TRIP);
      applyOkayamaDec24(SEED_TRIP);
      applyTottoriBackup(SEED_TRIP);
    }
  } catch {}

  /* Hook into applySeedPatches() so loadDb() updates saved localStorage trips on startup */
  const prevApplySeedPatches = typeof window.applySeedPatches === 'function' ? window.applySeedPatches : null;
  window.applySeedPatches = function (tr) {
    let changed = false;
    if (prevApplySeedPatches) {
      try { if (prevApplySeedPatches(tr)) changed = true; } catch {}
    }
    try {
      if (applyTokyoReorg(tr)) changed = true;
      if (applyOkayamaDec24(tr)) changed = true;
      if (applyTottoriBackup(tr)) changed = true;
    } catch {}
    return changed;
  };
})();
