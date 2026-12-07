'use strict';
/* Offline Curated Japan Retail & Hobby Chains Directory (0 ms, works offline, auto-deduplicated with OSM & trip spots).
   Wraps allCatalog() so Find Nearby includes major public flagship branches across Tokyo, Kyoto, Osaka & Kobe. */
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
    C('bookoff_akiba', 'BOOKOFF Akihabara Station', 'ブックオフ 秋葉原駅前店', 'Tokyo', 35.6986, 139.7738, 'thrift', 'Book Off', 'bookoff thrift secondhand'),
    C('mandarake_nakano', 'Mandarake Nakano Broadway', 'まんだらけ 中野ブロードウェイ', 'Tokyo', 35.7091, 139.6657, 'hobby', 'Collectibles & cards', 'mandarake nakano hobby tcg'),

    /* Kyoto — Kawaramachi / Karasuma / Kyoto Station */
    C('poke_kyoto', 'Pokémon Center Kyoto', 'ポケモンセンターキョウト', 'Kyoto', 35.0038, 135.7606, 'tcg', 'Pokémon & cards', 'pokemon center kyoto ポケカ'),
    C('loft_kyoto', 'Kyoto Loft (Mina Kyoto)', '京都ロフト', 'Kyoto', 35.0074, 135.7689, 'budget', 'Variety & stationery', 'loft kyoto stationery'),
    C('uniqlo_kyoto', 'UNIQLO Kyoto Kawaramachi', 'ユニクロ 京都河原町店', 'Kyoto', 35.0074, 135.7689, 'clothes', 'Fashion', 'uniqlo kyoto fashion'),
    C('donki_kyoto', 'Don Quijote Kyoto Kawaramachi', 'ドン・キホーテ 京都四条河原町店', 'Kyoto', 35.0056, 135.7691, 'budget', 'Discount', 'donki discount kyoto'),
    C('2nd_kyoto', '2nd STREET Shijo Kawaramachi', 'セカンドストリート 四条河原町店', 'Kyoto', 35.0049, 135.7681, 'thrift', 'Thrift & vintage', '2nd street thrift kyoto'),
    C('yodobashi_kyoto', 'Yodobashi Camera Kyoto', 'ヨドバシカメラ マルチメディア京都', 'Kyoto', 34.9879, 135.7595, 'hobby', 'Electronics & toys', 'yodobashi kyoto camera'),

    /* Osaka & Kobe */
    C('poke_osaka', 'Pokémon Center Osaka (Daimaru Umeda)', 'ポケモンセンターオーサカ', 'Osaka', 34.7019, 135.4959, 'tcg', 'Pokémon & cards', 'pokemon center umeda ポケカ'),
    C('donki_dotonbori', 'Don Quijote Dotonbori', 'ドン・キホーテ 道頓堀店', 'Osaka', 34.6691, 135.5028, 'budget', 'Discount', 'donki discount namba'),
    C('uniqlo_shinsaibashi', 'UNIQLO Shinsaibashi', 'ユニクロ 心斎橋店', 'Osaka', 34.6725, 135.5011, 'clothes', 'Fashion', 'uniqlo fashion shinsaibashi'),
    C('loft_kobe', 'Kobe Loft (Kobe Hankyu)', '神戸ロフト', 'Kobe', 34.6924, 135.1965, 'budget', 'Variety & goods', 'loft variety kobe')
  ];

  const prevAllCatalog = typeof window.allCatalog === 'function' ? window.allCatalog : () => [];
  window.allCatalog = function () {
    return [...prevAllCatalog(), ...JAPAN_CHAINS];
  };
})();
