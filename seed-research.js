'use strict';
/* Optional curated backup spots for Tokyo & Kyoto Find Nearby discovery.
   Applied once per demo trip as backup:true spots (hidden from Overview/Days until added). */

const SEED_PATCHES = [
  {
    id: 'showcase-backups-v1',
    trip: 'trip-tokyo-kyoto-demo',
    addSpots: [
      {
        id: 'bk_shimokitazawa',
        name: 'Shimokitazawa Vintage Quarter',
        jp: '下北沢 古着街',
        city: 'Tokyo',
        cat: 'fashion',
        lat: 35.6615,
        lon: 139.6682,
        hours: '12:00–20:00',
        link: '',
        gmaps: 'https://www.google.com/maps/search/?api=1&query=Shimokitazawa+Station+Tokyo',
        note: 'Curated vintage denim, indie cafés, and vinyl record shops.',
        zh: {
          name: '下北澤古著街區',
          _name: 'Shimokitazawa Vintage Quarter',
          city: '東京',
          _city: 'Tokyo',
          hours: '12:00–20:00',
          _hours: '12:00–20:00',
          note: '精選古著牛仔服飾、獨立咖啡店與黑膠唱片小店。',
          _note: 'Curated vintage denim, indie cafés, and vinyl record shops.'
        },
        days: [],
        backup: true
      },
      {
        id: 'bk_koffee_mameya',
        name: 'KOFFEE MAMEYA Omotesando',
        jp: 'コーヒーマメヤ 表参道',
        city: 'Tokyo',
        cat: 'food',
        lat: 35.6656,
        lon: 139.7107,
        hours: '10:00–18:00',
        link: 'https://koffee-mameya.com/',
        gmaps: 'https://www.google.com/maps/search/?api=1&query=KOFFEE+MAMEYA+Omotesando+Tokyo',
        note: 'Guided tasting bar featuring top international specialty coffee roasters.',
        zh: {
          name: 'KOFFEE MAMEYA 表參道',
          _name: 'KOFFEE MAMEYA Omotesando',
          city: '東京',
          _city: 'Tokyo',
          hours: '10:00–18:00',
          _hours: '10:00–18:00',
          note: '由咖啡師一對一推介世界各地頂級精品烘焙咖啡豆的品飲吧。',
          _note: 'Guided tasting bar featuring top international specialty coffee roasters.'
        },
        days: [],
        backup: true
      },
      {
        id: 'bk_blue_bottle_kyoto',
        name: 'Blue Bottle Coffee Kyoto (Nanzenji)',
        jp: 'ブルーボトルコーヒー 京都カフェ',
        city: 'Kyoto',
        cat: 'food',
        lat: 35.0114,
        lon: 135.7888,
        hours: '09:00–18:00',
        link: '',
        gmaps: 'https://www.google.com/maps/search/?api=1&query=Blue+Bottle+Coffee+Kyoto',
        note: 'Restored 100-year-old machiya townhouse near Nanzen-ji Temple.',
        zh: {
          name: 'Blue Bottle Coffee 京都南禪寺店',
          _name: 'Blue Bottle Coffee Kyoto (Nanzenji)',
          city: '京都',
          _city: 'Kyoto',
          hours: '09:00–18:00',
          _hours: '09:00–18:00',
          note: '鄰近南禪寺，由百年京町家翻新而成的招牌咖啡店。',
          _note: 'Restored 100-year-old machiya townhouse near Nanzen-ji Temple.'
        },
        days: [],
        backup: true
      },
      {
        id: 'bk_philosophers_path',
        name: "Philosopher's Path (Tetsugaku no Michi)",
        jp: '哲学の道',
        city: 'Kyoto',
        cat: 'sights',
        lat: 35.0226,
        lon: 135.7955,
        hours: 'Open 24h',
        link: '',
        gmaps: 'https://www.google.com/maps/search/?api=1&query=Philosophers+Path+Kyoto',
        note: 'Canal-side stone footpath lined with cherry trees and quiet artisan studios.',
        zh: {
          name: '哲學之道',
          _name: "Philosopher's Path (Tetsugaku no Michi)",
          city: '京都',
          _city: 'Kyoto',
          hours: '全日開放',
          _hours: 'Open 24h',
          note: '沿疏水道而建的石板散步道，兩旁種滿櫻花樹與寧靜工藝小店。',
          _note: 'Canal-side stone footpath lined with cherry trees and quiet artisan studios.'
        },
        days: [],
        backup: true
      },
      {
        id: 'bk_nakameguro',
        name: 'Nakameguro Canal & Reserve Roastery',
        jp: '中目黒 目黒川',
        city: 'Tokyo',
        cat: 'sights',
        lat: 35.6494,
        lon: 139.6926,
        hours: '07:00–22:00',
        link: '',
        gmaps: 'https://www.google.com/maps/search/?api=1&query=Nakameguro+Canal+Tokyo',
        note: 'Riverside design boutiques, bakeries, and Kengo Kuma roastery architecture.',
        zh: {
          name: '中目黑・目黑川及星巴克臻選烘焙工坊',
          _name: 'Nakameguro Canal & Reserve Roastery',
          city: '東京',
          _city: 'Tokyo',
          hours: '07:00–22:00',
          _hours: '07:00–22:00',
          note: '目黑川河畔設計選物店、烘焙店與隈研吾設計的旗艦咖啡工坊。',
          _note: 'Riverside design boutiques, bakeries, and Kengo Kuma roastery architecture.'
        },
        days: [],
        backup: true
      }
    ]
  }
];

const LANDMARK_COORDS = {
  meiji_jingu: [35.6764, 139.6993],
  shibuya_sky: [35.6584, 139.7022],
  sensoji: [35.7148, 139.7967],
  tsukiji_market: [35.6655, 139.7707],
  ginza_itoya: [35.6736, 139.7671],
  teamlab_azabudai: [35.6606, 139.7405],
  tokyo_station: [35.6812, 139.7671],
  kyoto_station: [34.9858, 135.7588],
  kiyomizu_dera: [34.9949, 135.7850],
  gion_hanamikoji: [35.0037, 135.7751],
  fushimi_inari: [34.9671, 135.7727],
  arashiyama_bamboo: [35.0168, 135.6713],
  nishiki_market: [35.0050, 135.7649]
};

function applySeedPatches(tr) {
  if (!tr || !Array.isArray(tr.spots)) return false;
  let changed = false;
  for (const s of tr.spots) {
    if (s && !Number.isFinite(s.lat) && LANDMARK_COORDS[s.id]) {
      const [lat, lon] = LANDMARK_COORDS[s.id];
      s.lat = lat;
      s.lon = lon;
      changed = true;
    }
  }
  tr.patches = Array.isArray(tr.patches) ? tr.patches : [];
  for (const patch of SEED_PATCHES) {
    if (patch.trip && tr.id !== patch.trip) continue;
    if (tr.patches.includes(patch.id)) continue;
    for (const sp of patch.addSpots || []) {
      if (!tr.spots.some((s) => s.id === sp.id)) {
        tr.spots.push({ ...sp, days: [], backup: true });
        changed = true;
      }
    }
    tr.patches.push(patch.id);
    changed = true;
  }
  return changed;
}
