'use strict';
/* Offline Curated Japan Chains Pack (0 ms, works offline, auto-deduplicated with OSM & trip spots via discSame).
   Wraps allCatalog() so discovery.js automatically includes these chains in Find Nearby across all categories.
   Also exposes window.JAPAN_CHAINS_API for future Firebase Cloud Function / Google Places Pro integration. */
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
})();
