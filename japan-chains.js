'use strict';
/* Offline Curated Japan Chains Pack (0 ms, works offline, auto-deduplicated with OSM & trip spots via discSame).
   Wraps allCatalog() so discovery.js automatically includes these chains in Find Nearby across all categories.
   Also exposes window.JAPAN_CHAINS_API for future Firebase Cloud Function / Google Places Pro integration,
   and applies the Dec 28–30 Tokyo itinerary reorganization (Shinjuku/Shimokitazawa/Shibuya, Sunshine City, Chiyoda). */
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

  /* Dec 28–30 Tokyo reorganization:
     - d28 (Dec 28): Shinjuku + Shimokitazawa + Shibuya (Okadaya 8F Slowpoke Patch, LUMINE EST, SHIBUYA109)
     - d29 (Dec 29): Ikebukuro Sunshine City All-in-One (Observatory, Pokémon Center, Gashapon, Ichiban Kuji, Card Stores)
     - d30 (Dec 30): Chiyoda Day (Kanda Myojin / Imperial Palace, Akihabara Slowpoke hunt, Workman Ginza, Marunouchi lights) */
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
      note: 'Chiyoda daylight sightseeing & photo spot: Kanda Myojin vermilion gate (5 min from Akihabara) or Imperial Palace Nijubashi Bridge.',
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

  function applyTokyoReorg(tr) {
    if (!tr || !Array.isArray(tr.days) || !Array.isArray(tr.spots)) return false;
    if (tr._tokyoReorg114) return false;
    NEW_SPOTS.forEach(sp => {
      if (!tr.spots.some(s => s.id === sp.id)) tr.spots.push({ ...sp });
    });
    ['d28', 'd29', 'd30'].forEach(did => {
      const day = tr.days.find(d => d.id === did);
      if (day && NEW_DAYS[did]) {
        day.title = NEW_DAYS[did].title;
        day.place = NEW_DAYS[did].place;
        day.items = NEW_DAYS[did].items.map(x => ({ ...x }));
      }
    });
    tr._tokyoReorg114 = true;
    return true;
  }

  try {
    if (typeof SEED_TRIP !== 'undefined') applyTokyoReorg(SEED_TRIP);
    if (typeof db !== 'undefined' && Array.isArray(db.trips)) {
      const tr = db.trips.find(t => t.id === 'trip-setouchi');
      if (tr && applyTokyoReorg(tr) && typeof saveDb === 'function') saveDb();
    }
  } catch {}
})();
