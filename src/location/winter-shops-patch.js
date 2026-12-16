// Curated winter-trip shop & food additions (strictly gated to winter-trip day IDs;
// never modifies trip-tokyo-kyoto-demo or unrelated trips).

const WINTER_DAY_IDS = new Set(['d23', 'd25', 'd28', 'd29', 'd30', 'd31']);

const WINTER_SHOP_SPOTS = [
  {
    id: 'ws-cosme-osaka',
    name: '@cosme OSAKA (LUCUA 1100 3F)',
    city: 'Osaka',
    cat: 'shopping',
    lat: 34.7031,
    lon: 135.4958,
    days: ['d23'],
    note: 'Kansai flagship cosmetics & makeup (10:30-20:30). Pair with EST Umeda / HEP FIVE for aimerfeel, PEACH JOHN & Tutuanna lingerie.'
  },
  {
    id: 'ws-hepfive-gacha',
    name: 'GASHAPON Dept Store & Ichiban Kuji HEP FIVE (8F-9F)',
    city: 'Osaka',
    cat: 'hobby',
    lat: 34.7024,
    lon: 135.5003,
    days: ['d23'],
    note: 'Bandai Namco Cross Store Osaka Umeda: 530+ Gashapon machines (9F) + Ichiban Kuji Official Shop (8F), 11:00-22:30.'
  },
  {
    id: 'ws-parco-kuji',
    name: 'Ichiban Kuji Official Shop Shinsaibashi PARCO',
    city: 'Osaka',
    cat: 'hobby',
    lat: 34.6743,
    lon: 135.5011,
    days: ['d23'],
    note: 'Official Ichiban Kuji lottery shop right next to Pokemon Center Osaka DX.'
  },
  {
    id: 'ws-kitte-ramen',
    name: 'KITTE Osaka 4F Ramen (Tabelog Hyakumeiten)',
    city: 'Osaka',
    cat: 'food',
    lat: 34.7015,
    lon: 135.4945,
    days: ['d23'],
    note: 'Directly connected to JR Osaka West Exit — Osaka Chicken Paitan Ramen (Tabelog Ramen OSAKA 100).'
  },
  {
    id: 'ws-cosme-kobe',
    name: '@cosme STORE Kobe Marui',
    city: 'Kobe',
    cat: 'shopping',
    lat: 34.6922,
    lon: 135.1932,
    days: ['d25'],
    note: 'Sannomiya cosmetics & skincare stop.'
  },
  {
    id: 'ws-cosme-ueno',
    name: '@cosme STORE Ueno Marui',
    city: 'Tokyo',
    cat: 'shopping',
    lat: 35.7126,
    lon: 139.7764,
    days: ['d28'],
    note: 'Right by JR Ueno Station; pairs with BOOKOFF PLUS Ueno.'
  },
  {
    id: 'ws-ms-akiba',
    name: "Pop Life Department M's Akihabara",
    city: 'Tokyo',
    cat: 'shopping',
    lat: 35.6987,
    lon: 139.7717,
    days: ['d29'],
    note: '1-15-13 Sotokanda B1F-6F (10:00-23:00) — 7-floor flagship for adult novelty toys, lingerie & cosplay.'
  },
  {
    id: 'ws-gigo-akiba',
    name: 'GiGO Akihabara & Gachapon Kaikan',
    city: 'Tokyo',
    cat: 'hobby',
    lat: 35.6996,
    lon: 139.7711,
    days: ['d29'],
    note: 'Multi-floor crane games / UFO catchers + Akihabara Gachapon Kaikan capsule toys.'
  },
  {
    id: 'ws-sunshine-gacha',
    name: 'GASHAPON Dept Store & Ichiban Kuji Sunshine City (3F)',
    city: 'Tokyo',
    cat: 'hobby',
    lat: 35.7295,
    lon: 139.7186,
    days: ['d30'],
    note: "World's largest Gashapon store (3,000+ machines) + Ichiban Kuji Main Store inside Bandai Namco Cross Store Tokyo (10:00-21:00)."
  },
  {
    id: 'ws-ramen-yamaguchi',
    name: 'Ramen Yamaguchi (Tabelog Hyakumeiten 2026)',
    city: 'Tokyo',
    cat: 'food',
    lat: 35.7134,
    lon: 139.7145,
    days: ['d30'],
    note: 'Selected for Tabelog Ramen TOKYO Hyakumeiten 2026 near Omokagebashi (short ride from Ikebukuro).'
  },
  {
    id: 'ws-cosme-tokyo',
    name: '@cosme TOKYO Flagship (Harajuku)',
    city: 'Tokyo',
    cat: 'shopping',
    lat: 35.6702,
    lon: 139.7031,
    days: ['d31'],
    note: '1-14-27 Jingumae (11:00-21:00) — Japan flagship cosmetics store.'
  },
  {
    id: 'ws-kiraku-hatou',
    name: 'Kiraku Ramen & Chatei Hatou (Shibuya Hyakumeiten)',
    city: 'Tokyo',
    cat: 'food',
    lat: 35.6596,
    lon: 139.6968,
    days: ['d31'],
    note: 'Tabelog Top 100 Shibuya Ramen (Kiraku) + Top 100 coffee & chiffon cake dessert (Chatei Hatou).'
  }
];

function isWinterTrip(tr) {
  if (!tr || !Array.isArray(tr.days)) return false;
  return tr.days.some((d) => WINTER_DAY_IDS.has(d.id));
}

function applyWinterShopsPatch() {
  const tr = typeof window.trip === 'function' ? window.trip() : null;
  if (!tr || !Array.isArray(tr.spots) || !isWinterTrip(tr)) return;
  const isClearedTrip = tr.spots.length === 0 && tr.days.every((d) => !(d.items && d.items.length));
  if (tr._clearedEntries || isClearedTrip) return;
  const existing = new Set(tr.spots.map((s) => s.id));
  let added = 0;
  WINTER_SHOP_SPOTS.forEach((spot) => {
    if (!existing.has(spot.id)) {
      tr.spots.push({ ...spot });
      added++;
    }
  });
  if (added > 0 && typeof window.saveDb === 'function') {
    window.saveDb();
  }
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(applyWinterShopsPatch, 250), { once: true });
  } else {
    setTimeout(applyWinterShopsPatch, 250);
  }
}
