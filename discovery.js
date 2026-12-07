'use strict';
/* Shared, local-first food and shopping discovery powered by MapLibre GL + Cloudflare Edge Geo Engine.
   - Zero Leaflet dependency (unified MapLibre GL engine).
   - Stored XSS-hardened via safeUrl() (`http:`/`https:` only).
   - Pin Confirmation Harness + Overview<->Days single-source-of-truth pin-sync on Add to Day. */
const discoveryLabel = (en, zh) => language === 'zh' ? zh : en;
const discoveryTypes = {
  food: [['any', 'Any', '不限'], ['ramen', 'Ramen', '拉麵'], ['sushi', 'Sushi', '壽司'], ['dessert', 'Café', '咖啡甜品'], ['udon', 'Udon', '烏冬'], ['yakiniku', 'Yakiniku', '燒肉']],
  shop: [['any', 'All', '全部'], ['tcg', 'Pokémon & cards', '寶可夢・卡牌'], ['clothes', 'Fashion & vintage', '時裝・古著'], ['thrift', 'Thrift & Book Off', '二手・Book Off'], ['budget', '100-yen & discount', '百円・折扣'], ['hobby', 'Hobby & toys', '玩具・模型'], ['beauty', 'Beauty & drugstores', '美妝藥妝'], ['arcade', 'Arcade', '遊樂場'], ['food', 'Food & café', '美食・咖啡']]
};
const discTerms = {
  ramen: 'ramen|ラーメン|らーめん|拉麵|拉面|中華そば|つけ麺',
  sushi: 'sushi|寿司|鮨|壽司|回転寿司',
  dessert: 'dessert|cafe|café|coffee|bakery|pastry|ice.?cream|sweets|parfait|pancake|スイーツ|喫茶|カフェ|甜品|パンケーキ|パフェ',
  local: 'おでん|郷土料理',
  italian: 'italian|pizza|pasta|イタリアン|ピザ|パスタ|意大利',
  udon: 'udon|うどん|饂飩|烏冬',
  arcade: 'arcade|game.?cent|amusement_arcade|gigo|round1|taito|namco|sega|ゲームセンター|ゲーセン|アミューズメント|遊樂|電玩|ラウンドワン',
  yakiniku: 'yakiniku|焼肉|焼き肉|燒肉|wagyu|和牛|steak|ステーキ',
  izakaya: 'izakaya|居酒屋|pub|yakitori|焼き鳥',
  okonomi: 'okonomiyaki|お好み焼|大阪燒|もんじゃ|takoyaki|たこ焼き',
  clothes: 'clothes|fashion|boutique|vintage|furugi|uniqlo|ユニクロ|\\bgu\\b|ジーユー|beams|outlet|アウトレット|mall|department_store|select|shoes|bags|hats|jewelry|denim|streetwear|古着|服飾|衣料|ファッション|セレクト',
  thrift: 'book.?off|hard.?off|hobby.?off|off.?house|2nd.?street|second.?street|ブックオフ|ハードオフ|ホビーオフ|オフハウス|セカンドストリート|thrift|古着|中古|second.?hand',
  tcg: 'trading.?cards|card.?shop|トレカ|カードショップ|ポケカ|卡牌|pokemon|pokémon|ポケモン|カードラボ|card.?labo|晴れる屋|hareruya|ドラゴンスター|dragon.?star|カードキングダム|card.?kingdom|card.?rush|カードラッシュ|ポケモンセンター|pokemon.?center|animate|アニメイト|mandarake|まんだらけ|yodobashi|ヨドバシ|gashapon|ガシャポン|radio.?kaikan|ラジオ会館|hobby|toys|anime|collector|ホビー',
  budget: '100円|100.?yen|daiso|ダイソー|seria|セリア|cando|discount|budget.?store|ディスカウント|ドン・キホーテ|donki|平價|loft|ロフト|hands|ハンズ',
  beauty: 'cosmetics|chemist|drugstore|pharmacy|beauty|perfumery|skincare|makeup|matsumoto|マツモトキヨシ|cosme|薬局|ドラッグ|美妝|コスメ',
  hobby: 'hobby|collectibles|toys|anime|model|ホビー|中古玩具|アニメイト|まんだらけ',
  food: 'restaurant|fast_food|cafe|café|coffee|bakery|pastry|ice.?cream|pub|izakaya|ramen|udon|sushi|yakiniku|pizza|pasta|pancake|parfait|dessert|sweets|curry|tonkatsu|tempura|soba|食堂|レストラン|居酒屋|美食|カフェ|喫茶|スイーツ|ラーメン|うどん|寿司|焼肉|ピザ|和牛'
};
const discRef = {
  tcg: [['ポケカ シングル', 'Pokémon singles'], ['ポケカ', 'Pokémon'], ['ワンピースカード', 'One Piece'], ['遊戯王', 'Yu-Gi-Oh!'], ['MTG', 'MTG']],
  clothes: [['古着', 'Vintage / second-hand'], ['ストリート', 'Streetwear'], ['ベーシック', 'Basics']],
  budget: [['100円', '100-yen'], ['discount', 'Discount']]
};
const discJP = {
  any: '', ramen: 'ラーメン', sushi: '寿司', dessert: 'カフェ スイーツ', local: '郷土料理', italian: 'イタリアン',
  udon: 'うどん', arcade: 'ゲームセンター', yakiniku: '焼肉', izakaya: '居酒屋', okonomi: 'お好み焼き',
  clothes: '古着 ファッション', thrift: 'ブックオフ 中古', tcg: 'トレカ カードショップ', budget: '100円ショップ',
  beauty: 'ドラッグストア', hobby: 'ホビーショップ', food: 'グルメ レストラン'
};
const discFixAll = () => { try { return JSON.parse(localStorage.getItem('trip-disc-fix-v1')) || {}; } catch { return {}; } };
function discFixPut(p, patch) {
  const c = discFixAll(), k = discId(p);
  c[k] = { ...c[k], ...patch };
  try { localStorage.setItem('trip-disc-fix-v1', JSON.stringify(c)); } catch {}
}
const discNorm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const discId = p => p.osmId || p.id || discNorm(p.name) + '@' + (hasCoords(p) ? `${p.lat.toFixed(4)},${p.lon.toFixed(4)}` : discNorm(p.city));
const discSame = (a, b) => {
  if (discId(a) === discId(b)) return true;
  const names = p => [p.name, p.jp].map(discNorm).filter(Boolean);
  return names(a).some(n => names(b).includes(n)) && (hasCoords(a) && hasCoords(b) ? kmBetween(a, b) < 0.12 : discArea(a.city) === discArea(b.city));
};
const discMatch = (p, type, ref = '') => {
  const text = [p.name, p.jp, p.tags, p.label, p.note, ...(p.subs || [])].join(' ');
  const pType = p.type === 'hobby' ? 'tcg' : p.type;
  if (type !== 'any' && pType !== type && !new RegExp(discTerms[type] || '(?!)', 'i').test(text)) return false;
  const aliases = { 'ポケカ シングル': '(?=.*(?:ポケカ|ポケモン|pok[eé]mon|寶可夢))(?=.*(?:シングル|singles))', 'ポケカ': 'ポケカ|ポケモン|pok[eé]mon|寶可夢', 'ワンピースカード': 'one piece|ワンピース', '遊戯王': '遊戯王|yu.gi.oh', '古着': '古着|vintage|thrift|furugi|secondhand', 'discount': 'discount|ディスカウント', '100円': '100円|100.yen|daiso|ダイソー|セリア', 'ストリート': 'streetwear|ストリート', 'ベーシック': 'basics|ベーシック' };
  return !ref || new RegExp(aliases[ref] || ref, 'i').test(text);
};
function discoveryButtons(d) { return `<div class="discover-buttons"><button type="button" data-discovery="shop" data-day="${esc(d.id)}">${discoveryLabel('Find Nearby', '搜尋附近')}</button></div>`; }
const discBtn = (act, text) => `<button type="button" data-disc="${esc(act)}">${esc(text)}</button>`;
const discArea = s => discNorm(s).replaceAll('京都', 'kyoto').replaceAll('東京', 'tokyo').replaceAll('姫路', 'himeji');
const discDistrict = {
  shibuya: 'tokyo', 渋谷: 'tokyo', harajuku: 'tokyo', 原宿: 'tokyo', shinjuku: 'tokyo', 新宿: 'tokyo',
  akihabara: 'tokyo', 秋葉原: 'tokyo', asakusa: 'tokyo', 浅草: 'tokyo', ginza: 'tokyo', 銀座: 'tokyo',
  ikebukuro: 'tokyo', 池袋: 'tokyo', nakano: 'tokyo', 中野: 'tokyo', 東京: 'tokyo',
  gion: 'kyoto', 祇園: 'kyoto', arashiyama: 'kyoto', 嵐山: 'kyoto', kawaramachi: 'kyoto', 河原町: 'kyoto', 京都: 'kyoto',
  sannomiya: 'kobe', 三宮: 'kobe', 神戸: 'kobe', 大阪: 'osaka', 難波: 'osaka', 梅田: 'osaka', 姫路: 'himeji'
};
const discUnpinned = (p, area) => {
  const ar = discArea(area); if (!ar) return false;
  const cc = discArea(p.city), hay = discArea([p.city, p.name, p.jp, p.note].join(' '));
  if (cc && (ar.includes(cc) || cc.includes(ar))) return true;
  if (hay.includes(ar)) return true;
  return Object.entries(discDistrict).some(([k, v]) => ar.includes(discNorm(k)) && (cc === v || hay.includes(v)));
};
const discImports = () => { try { return JSON.parse(localStorage.getItem('trip-discovery-v1')) || []; } catch { return []; } };
const discLink = (url, text) => {
  const clean = typeof safeUrl === 'function' ? safeUrl(url) : (/^https?:\/\//i.test(String(url || '').trim()) ? String(url).trim() : '');
  return clean ? `<a class="btn" href="${esc(clean)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : '';
};

const OVERPASS_URLS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const discOsmSpec = {
  ramen: { re: 'ramen|ラーメン|らーめん|拉麵|拉面|中華そば|つけ麺', tags: ['[amenity~"^(restaurant|fast_food)$"][cuisine~"ramen|noodle",i]'] },
  sushi: { re: 'sushi|寿司|鮨|すし|壽司', tags: ['[cuisine~"sushi|sashimi",i]'] },
  dessert: { re: 'dessert|cafe|café|coffee|スイーツ|喫茶|カフェ|甜品', tags: ['[amenity~"^(cafe|ice_cream)$"]', '[shop~"^(pastry|confectionery|bakery|chocolate)$"]'] },
  italian: { re: 'italian|pizza|pasta|イタリアン|ピザ|パスタ|意大利', tags: ['[cuisine~"italian|pizza|pasta",i]'] },
  arcade: { re: 'arcade|game.cent|ゲームセンター|ゲーセン|アミューズメント', tags: ['[leisure=amusement_arcade]', '[amenity=amusement_arcade]'] },
  udon: { re: 'udon|うどん|饂飩|烏冬', tags: ['[cuisine~"udon",i]'] },
  yakiniku: { re: 'yakiniku|焼肉|焼き肉|燒肉', tags: ['[cuisine~"yakiniku|barbecue|korean_bbq",i]'] },
  izakaya: { re: 'izakaya|居酒屋', tags: ['[amenity=pub]', '[cuisine~"izakaya",i]'] },
  okonomi: { re: 'okonomiyaki|お好み焼|大阪燒|もんじゃ', tags: ['[cuisine~"okonomiyaki|monjayaki",i]'] },
  food: { re: 'restaurant|cafe|café|食堂|レストラン|カフェ|居酒屋', tags: ['[amenity~"^(restaurant|cafe|fast_food|ice_cream|pub)$"]'] },
  clothes: { re: 'clothes|fashion|boutique|古着|服飾|衣料|streetwear', tags: ['[shop~"^(clothes|fashion|boutique|fashion_accessories)$"]'] },
  thrift: { re: discTerms.thrift, tags: ['[shop=second_hand]'] },
  tcg: { re: 'trading.cards|card.shop|トレカ|カードショップ|ポケカ|卡牌|pokemon|ポケモン|遊戯王|TCG|カードラボ|晴れる屋|ドラゴンスター|カードキングダム|ポケモンセンター|ホビー', tags: ['[shop~"^(trading_cards|collector|games|toys|hobby|anime)$"]'] },
  budget: { re: '100円|100.yen|daiso|ダイソー|セリア|cando|キャンドゥ|discount|ディスカウント|ドン・キホーテ|donki', tags: ['[shop~"^(variety_store|discount|department_store)$"]'] },
  beauty: { re: 'cosmetics|chemist|drugstore|pharmacy|薬局|ドラッグ|美妝', tags: ['[shop~"^(chemist|cosmetics|beauty|perfumery)$"]'] },
  hobby: { re: 'hobby|collectibles|toys|ホビー|中古玩具', tags: ['[shop~"^(hobby|toys|collector|games|anime|model)$"]'] }
};
const DISC_WD = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], DISC_WDN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function discDayHours(oh, date) {
  const wd = new Date(date + 'T12:00:00').getDay(); if (!oh || isNaN(wd)) return {};
  const D = '(?:Mo|Tu|We|Th|Fr|Sa|Su)', T = '\\d{1,2}:\\d{2}\\s*-\\s*\\d{1,2}:\\d{2}', re = new RegExp('^((?:' + D + '(?:-' + D + ')?)(?:\\s*,\\s*' + D + '(?:-' + D + ')?)*\\s+)?(off|closed|24/7|' + T + '(?:\\s*,\\s*' + T + ')*)$', 'i');
  let val = null, spec = false;
  for (const raw of String(oh).split(';')) {
    const rule = raw.trim(); if (!rule || /^PH\b/.test(rule)) continue; const m = rule.match(re); if (!m) return {};
    let hit = !m[1];
    if (m[1]) { spec = true; for (const part of m[1].trim().split(/\s*,\s*/)) { const [a, b] = part.split('-').map(x => DISC_WD.indexOf(x)); if (b === undefined || b < 0) { if (a === wd) hit = true; } else for (let i = a; ; i = (i + 1) % 7) { if (i === wd) hit = true; if (i === b) break; } } }
    if (hit) val = /^(off|closed)$/i.test(m[2]) ? 'off' : m[2].replace(/\s+/g, '');
  }
  if (val === null) return spec ? { dayHours: 'Closed ' + DISC_WDN[wd], openDay: false } : {};
  return val === 'off' ? { dayHours: 'Closed ' + DISC_WDN[wd], openDay: false } : { dayHours: DISC_WDN[wd] + ' ' + (val === '24/7' ? '24h' : val), openDay: true };
}
const discGames = [['', 'All', '全部'], ['ポケカ', 'Pokémon', '寶可夢'], ['ワンピースカード', 'One Piece', '海賊王'], ['遊戯王', 'Yu-Gi-Oh!', '遊戯王'], ['MTG', 'MTG', 'MTG']];
const discGameRe = { 'ポケカ': 'ポケカ|ポケモン|pok[eé]mon|寶可夢', 'ワンピースカード': 'one piece|ワンピース', '遊戯王': '遊戯王|yu.?gi.?oh', 'MTG': 'mtg|magic' };

function discOverpassQuery(food, type, km, p) {
  const isFood = food || type === 'food';
  const base = isFood ? '[amenity~"^(restaurant|cafe|fast_food|ice_cream)$"]' : '[shop]', around = `(around:${km * 1000},${p.lat},${p.lon})`, spec = discOsmSpec[type];
  const sel = spec ? [...spec.tags, ...['name', 'name:ja', 'name:en', 'brand', 'brand:ja'].map(k => `${base}["${k}"~"${spec.re}",i]`)]
    : [isFood ? base : '[shop~"^(clothes|fashion|boutique|second_hand|variety_store|discount|chemist|cosmetics|games|toys|hobby|trading_cards|collector|department_store)$"]'];
  return `[out:json][timeout:10];(${sel.map(x => `nwr${x}${around};`).join('')});out center 400;`;
}
async function discOverpassFetch(q, signal) {
  let last;
  for (const u of OVERPASS_URLS) {
    try {
      const r = await fetch(u, { method: 'POST', body: new URLSearchParams({ data: q }), signal }); if (!r.ok) throw Error('overpass ' + r.status);
      const j = await r.json(); if (j.remark && !(j.elements || []).length) throw Error('overpass remark'); return j;
    } catch (e) { if (signal.aborted) throw e; last = e; }
  }
  throw last;
}
function discInferOsmType(t) {
  if (t.leisure === 'amusement_arcade' || t.amenity === 'amusement_arcade') return 'arcade';
  if (/^(restaurant|cafe|fast_food|ice_cream|pub|bar|food_court)$/.test(t.amenity || '') || /^(bakery|pastry|confectionery|chocolate)$/.test(t.shop || '')) return 'food';
  if (/^(chemist|cosmetics|beauty|perfumery)$/.test(t.shop || '') || t.amenity === 'pharmacy') return 'beauty';
  if (/^(trading_cards|collector|games|toys|hobby|anime|model)$/.test(t.shop || '')) return 'tcg';
  if (t.shop === 'second_hand') return 'thrift';
  if (/^(variety_store|discount)$/.test(t.shop || '')) return 'budget';
  if (/^(clothes|fashion|boutique|fashion_accessories|shoes|bag|jewelry|department_store)$/.test(t.shop || '')) return 'clothes';
  return '';
}
const discOsmRows = j => (j.elements || []).flatMap(e => {
  const t = e.tags || {}, name = t['name:en'] || t.name || t['name:ja'], lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
  if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
  const rawSite = t.website || t['contact:website'] || '';
  const cleanLink = typeof safeUrl === 'function' ? safeUrl(rawSite) : (/^https?:\/\//i.test(rawSite) ? rawSite : '');
  return [{ osmId: `osm:${e.type}:${e.id}`, name, jp: t['name:ja'] || t.name, lat, lon, type: discInferOsmType(t), link: cleanLink, hours: String(t.opening_hours || '').slice(0, 120), floor: String(t['addr:floor'] || '').slice(0, 8), bldg: String(t['addr:housename'] || t['building:name'] || '').slice(0, 60), label: [t.shop || t.amenity || t.leisure, t.second_hand && t.second_hand !== 'no' ? 'second hand' : '', String(t.cuisine || '').split(';')[0]].filter(Boolean).join(' · ').replaceAll('_', ' '), source: 'OpenStreetMap', tags: [t.shop, t.shop === 'variety_store' ? 'budget store' : '', t.amenity, t.leisure, t.cuisine, t.description, t['name:ja'], t.second_hand].join(' ').replaceAll('_', ' ') }];
});
const DISC_CACHE = 'trip-osm-v2', DISC_TTL = 864e5, DISC_MAX = 10;
const discCacheKey = (mode, type, km, p) => [mode, type, km, p.lat.toFixed(3), p.lon.toFixed(3)].join('|');
const discCacheAll = () => { try { return JSON.parse(localStorage.getItem(DISC_CACHE)) || {}; } catch { return {}; } };
const discCacheGet = k => discCacheAll()[k] || null;
function discCachePut(k, rows) {
  const c = discCacheAll(); c[k] = { t: Date.now(), rows };
  Object.keys(c).sort((a, b) => c[b].t - c[a].t).slice(DISC_MAX).forEach(x => delete c[x]);
  try { localStorage.setItem(DISC_CACHE, JSON.stringify(c)); } catch { try { localStorage.setItem(DISC_CACHE, JSON.stringify({ [k]: c[k] })); } catch {} }
}
const tbUrl = (area, kw) => 'https://tabelog.com/rstLst/?' + new URLSearchParams({ vs: '1', sa: area || '', sk: kw || '', sw: '', SrtT: 'rt' });
async function discJaArea(area, signal) {
  if (/[\u3040-\u30ff]/.test(area)) return area;
  try {
    const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=jp&accept-language=ja&q=' + encodeURIComponent(area), { signal });
    if (r.ok) { const [h] = await r.json(); const n = h && (h.name || '').replace(/[市区町村]$/, ''); if (n) return n; }
  } catch (e) { if (signal?.aborted) throw e; }
  return area;
}
async function discJaReverse(lat, lon, signal) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=ja&lat=${lat}&lon=${lon}`, { signal });
    if (r.ok) { const a = (await r.json()).address || {}; return (a.suburb || a.city_district || a.neighbourhood || a.city || a.town || a.village || '').replace(/[市区町村]$/, ''); }
  } catch (e) { if (signal?.aborted) throw e; }
  return '';
}

function discover(tr, dayId, mode = 'shop') {
  if (!tr) tr = typeof trip === 'function' ? trip() : null;
  if (!tr) return;
  const d = (tr.days || []).find(x => x.id === dayId) || (tr.days || [])[0] || { id: '', date: (typeof todayIso === 'function' ? todayIso() : ''), place: tr.name || '', items: [] };
  const z = discoveryLabel, food = mode === 'food', title = food ? z('Find food', '找美食') : z('Find Nearby', '搜尋附近');
  const anchorSpots = d.id && typeof daySpots === 'function' ? daySpots(tr, d).filter(hasCoords) : [];
  const destPlace = ((d.place || '').match(/(?:→|➜)\s*(.+)$/)?.[1]) || d.place || '';
  const destKey = discArea(destPlace);
  const nonTransit = anchorSpots.filter(s => s.cat !== 'train' && s.cat !== 'flight');
  const first = (destKey && nonTransit.find(s => s.city && destKey.includes(discArea(s.city)))) || nonTransit[0] || anchorSpots[0] || null;
  let area = first?.city || destPlace || '', point = first || null, anchor = first?.name || area, type = 'any', ref = '', radius = 2, sort = 'match', rating = 'prefer', budget = '', pool = [], batch = [], seen = [], seq = 0, status = '', controller = null, dmap = null, dMarkers = [], game = '', tb = { buf: [], page: 0, end: false, ja: '' };
  if (food) status = z('Enter a location and press Search.', '請輸入地點並按「搜尋」。');
  const sheet = $('#sheet'), body = $('#sheet-body');

  const catType = p => {
    if (p.cat === 'pokemon' || p.cat === 'slowpoke') return 'tcg';
    if (p.cat === 'fashion') return 'clothes';
    if (p.cat === 'food') return 'food';
    if (p.cat === 'shopping') return 'budget';
    if (p.type === 'thrift') return 'thrift';
    if (p.type === 'hobby') return 'tcg';
    return (p.type && p.type !== 'any' ? p.type : '');
  };
  const planned = () => new Set((tr.days || []).flatMap(x => (x.items || []).map(it => it.spotId).filter(Boolean)));
  const local = () => {
    const used = planned();
    const catList = typeof allCatalog === 'function' ? allCatalog() : [];
    return [
      ...discImports().filter(p => p.mode === mode && !p.bookmark),
      ...(tr.spots || []).filter(p => !used.has(p.id) && (food ? p.cat === 'food' : ['fashion', 'pokemon', 'slowpoke', 'shopping', 'food'].includes(p.cat))).map(p => ({ ...p, source: z('Trip', '行程'), type: catType(p) })),
      ...(!food ? catList.filter(p => !used.has(p.id)).map(p => ({ ...p, source: p.source || z('Catalog', '目錄'), type: p.cat ? catType(p) : (catType(p) || 'clothes') })) : [])
    ];
  };

  function ranked() {
    const source = [...pool], fix = discFixAll(), unique = [];
    for (const q0 of source) {
      const f = fix[discId(q0)] || {}; if (f.hide) continue;
      const p = { ...q0, ...(f.score ? { score: f.score } : {}), ...(f.budget ? { budget: f.budget } : {}) };
      if (!discMatch(p, type || 'any', ref)) continue;
      const km = point && hasCoords(p) ? kmBetween(point, p) : null;
      if (km !== null && km > radius) continue;
      if (km === null && !discUnpinned(p, area)) continue;
      if (food && rating !== 'prefer' && rating !== '' && !(Number(p.score) >= Number(rating))) continue;
      if (food && budget && p.budget !== budget) continue;
      const row = { ...p, km, ...discDayHours(p.hours, d.date) };
      if (!unique.some(q => discSame(row, q))) unique.push(row);
    }
    if (window.__tpGeoEngine?.rankCandidates) {
      const userPos = window.__tpGeoEngine.getLastUserLocation?.() || null;
      const anchorCtx = window.__tpGeoEngine.computeAnchorContext?.(tr, d.id) || {};
      const geoRanked = window.__tpGeoEngine.rankCandidates(unique, {
        query: area,
        userPos,
        prevStop: anchorCtx.prevStop || point,
        dayCentroid: anchorCtx.dayCentroid,
        tripCentroid: anchorCtx.tripCentroid
      });
      return geoRanked.sort((a, b) => {
        const closedDiff = (a.openDay === false ? 1 : 0) - (b.openDay === false ? 1 : 0);
        if (closedDiff) return closedDiff;
        const gameDiff = game ? ((new RegExp(discGameRe[game], 'i').test([b.name, b.jp, b.tags, b.note].join(' ')) ? 1 : 0) - (new RegExp(discGameRe[game], 'i').test([a.name, a.jp, a.tags, a.note].join(' ')) ? 1 : 0)) : 0;
        if (gameDiff) return gameDiff;
        return sort === 'match' ? (b.score - a.score) : ((a.km ?? Infinity) - (b.km ?? Infinity));
      });
    }
    const bonus = p => (food && rating === 'prefer' && p.score >= 3.5 ? 2 : 0) + (p.type === type ? 1 : 0) + (p.link || p.hours ? 0.5 : 0) - (p.openDay === false ? 3 : 0);
    return unique.sort((a, b) => (sort === 'match' ? bonus(b) - bonus(a) : 0) || (a.km ?? Infinity) - (b.km ?? Infinity));
  }

  function next(reset = false) {
    if (reset) seen = [];
    batch = ranked().filter(p => !seen.some(q => discSame(p, q))).slice(0, 12);
    seen.push(...batch);
  }
  const web = q => 'https://www.google.com/search?q=' + encodeURIComponent(q);

  function render() {
    const query = `${area || anchor} ${discJP[type] || ''}`.trim(), saved = discImports().filter(p => p.mode === mode && p.bookmark);
    body.innerHTML = `<div class="discover"><label>${z('Search area or query', '地區或搜尋詞')}<input id="disc-area" value="${esc(area)}" placeholder="Kyoto / 渋谷 / Shinjuku"></label>
      <div class="disc-row">${discBtn('gps', z('Near me', '我的位置'))}${discBtn('find', z('Search', '搜尋'))}</div>
      <small>${esc(anchor || area || z('Enter any area', '輸入地區'))} · ${radius} km</small>
      <div class="disc-chips">${discoveryTypes[mode].map(([id, en, zh]) => `<button type="button" data-disc="type:${id}" aria-pressed="${id === type}">${esc(z(en, zh))}</button>`).join('')}</div>
      ${type === 'tcg' ? `<div class="disc-chips">${discGames.map(([id, en, zh]) => `<button type="button" data-disc="game:${esc(id)}" aria-pressed="${id === game}">${esc(z(en, zh))}</button>`).join('')}</div>` : ''}
      <p role="status">${esc(status)}</p><div id="disc-map" class="disc-map" hidden></div>
      ${batch.map((p, i) => `<article id="disc-c${i}"><strong>${i + 1}. ${esc(p.name)}</strong>${p.jp && p.jp !== p.name ? `<small>${esc(p.jp)}</small>` : ''}${p.dayHours || p.hours ? `<small>${p.openDay === false ? '⛔' : '🕒'} ${esc(p.dayHours || p.hours)}</small>` : ''}${p.bldg || p.floor ? `<small>🏢 ${esc([p.bldg, p.floor ? (/^-?\d+$/.test(p.floor) ? p.floor + 'F' : p.floor) : ''].filter(Boolean).join(' · '))}</small>` : ''}<small>${esc([p.label, p.source].filter(Boolean).join(' · '))}${p.km != null ? ' · ' + p.km.toFixed(1) + ' km' : ''}${p.reason ? ' · ' + esc(p.reason) : ''}</small>${!hasCoords(p) ? `<small>📍 ${z('Not pinned yet · use Maps', '尚未標記位置，請用地圖')}</small>` : ''}<div class="disc-row">${discBtn('pick:' + i, z('Add to day', '加入行程'))} ${discLink(p.address ? 'https://www.google.com/maps/dir/?api=1&travelmode=transit&destination=' + encodeURIComponent(p.address + ' ' + p.name) : gmapsDirectionsUrl(p), z('Maps', '地圖'))} ${p.link ? discLink(p.link, z('Official page', '官方頁面')) : discLink(food ? web('site:tabelog.com ' + (p.jp || p.name) + ' ' + area) : web((p.jp || p.name) + ' ' + area + ' 公式'), food ? 'Tabelog' : z('Search', '搜尋'))} <button type="button" data-disc="hide:${i}" aria-label="${z('Hide', '隱藏')}">✕</button></div></article>`).join('')}
      ${(!food || batch.length) ? discBtn('more', z('Not interested · Another batch', '不感興趣・下一批')) : ''}
      <details><summary>${z('More', '更多')}</summary><div class="disc-row">${food ? discLink(tbUrl(tb.ja || area, tbKeyword()), z('Open on Tabelog', '在食べログ開啟')) : discLink(web(query), z('Search web', '網頁搜尋'))} ${discBtn('xhs', z('Search 小紅書', '搜尋小紅書'))} ${discBtn('copy', z('Copy search', '複製搜尋詞'))} ${discBtn('import', z('Import a place', '匯入地點'))}</div>${saved.length ? `<details><summary>${z('Saved source links', '已儲存來源連結')}</summary>${saved.map(p => discLink(p.link, p.link)).join('')}</details>` : ''}</details></div>`;
    drawMap();
  }

  /* Unified MapLibre GL map inside Find Nearby (replaces Leaflet completely) */
  function drawMap() {
    dMarkers.forEach(m => { try { m.remove(); } catch {} });
    dMarkers = [];
    if (dmap) { try { dmap.remove(); } catch {} dmap = null; }
    const el = body.querySelector('#disc-map');
    const hasPoint = !!(point && hasCoords(point));
    if (!el || typeof maplibregl === 'undefined' || (!batch.some(hasCoords) && !hasPoint)) return;

    el.hidden = false;
    const center = hasPoint
      ? [point.lon, point.lat]
      : (() => { const firstLL = batch.find(hasCoords); return [firstLL.lon, firstLL.lat]; })();

    dmap = new maplibregl.Map({
      container: el,
      style: 'https://tiles.openfreemap.org/styles/positron',
      center,
      zoom: 14,
      pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      dragRotate: false,
      touchPitch: false,
      pitchWithRotate: false,
      attributionControl: { compact: true }
    });
    el._discMap = dmap;
    dmap.touchZoomRotate.disableRotation();

    const bounds = new maplibregl.LngLatBounds();
    let count = 0;

    if (hasPoint) {
      const anchorEl = document.createElement('div');
      anchorEl.className = 'disc-gl-anchor';
      anchorEl.setAttribute('aria-label', 'Search anchor');
      const am = new maplibregl.Marker({ element: anchorEl }).setLngLat([point.lon, point.lat]).addTo(dmap);
      dMarkers.push(am);
      bounds.extend([point.lon, point.lat]);
      count++;
    }

    batch.forEach((p, i) => {
      if (!hasCoords(p)) return;
      const pinEl = document.createElement('button');
      pinEl.type = 'button';
      pinEl.className = 'disc-gl-pin' + (p.openDay === false ? ' closed' : '');
      pinEl.textContent = String(i + 1);
      pinEl.setAttribute('aria-label', `${i + 1}. ${p.name}`);
      pinEl.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const c = body.querySelector('#disc-c' + i);
        body.querySelectorAll('article').forEach(a => a.classList.toggle('disc-on', a === c));
        c?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
      const mk = new maplibregl.Marker({ element: pinEl }).setLngLat([p.lon, p.lat]).addTo(dmap);
      dMarkers.push(mk);
      bounds.extend([p.lon, p.lat]);
      count++;
    });

    if (count > 1) {
      dmap.fitBounds(bounds, { padding: 32, maxZoom: 15.5, duration: 0 });
    }
    setTimeout(() => { try { dmap?.resize(); } catch {} }, 140);
  }

  const tbKeyword = () => discJP[type] || '';
  const tbReset = () => { tb = { buf: [], page: 0, end: false, ja: '' }; batch = []; seen = []; };

  async function search(resolve = false) {
    if (!type) { status = z('Choose a type to begin.', '請先選擇類型。'); render(); return; }
    controller?.abort(); controller = new AbortController(); const signal = controller.signal, n = ++seq;
    pool = local(); next(true); status = z('Looking for nearby places…', '搜尋附近地點…'); render();
    const valid = () => n === seq && sheet.open && sheetHandlers === handlers;
    const activeController = controller; const timer = setTimeout(() => activeController.abort(), 22000);
    try {
      // Clean coordinate handoff from nearby-fixes.js preference pin (no window.fetch monkey-patch)
      if (window.__tpPendingDiscoveryPin && Date.now() < window.__tpPendingDiscoveryPin.expires) {
        const hit = window.__tpPendingDiscoveryPin;
        window.__tpPendingDiscoveryPin = null;
        point = { lat: hit.lat, lon: hit.lon };
        anchor = hit.name || area;
        resolve = false;
      }

      if (resolve || !point) {
        if (!area) throw Error('missing');
        let resolvedHit = null;
        if (window.__tpGeoEngine?.searchPlaces) {
          const hits = await window.__tpGeoEngine.searchPlaces(area, { trip: tr, dayId: d.id, signal, limit: 3 });
          resolvedHit = hits[0] || null;
        }
        if (!resolvedHit) {
          const r = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=jp&q=' + encodeURIComponent(area), { signal });
          if (!r.ok) throw Error('lookup');
          const [h] = await r.json();
          if (h) resolvedHit = { lat: Number(h.lat), lon: Number(h.lon), name: h.name || area };
        }
        if (!resolvedHit) {
          if (valid()) { status = z('Area not found. Try a station or district name.', '找不到地區，請試用車站或地區名稱。'); render(); }
          return;
        }
        if (!valid()) return;
        point = { lat: Number(resolvedHit.lat), lon: Number(resolvedHit.lon) };
        anchor = resolvedHit.name || area;
      }

      const key = discCacheKey(mode, type, radius, point), hit = discCacheGet(key);
      let rows = [], stale = false;
      if (hit && Date.now() - hit.t < DISC_TTL) {
        rows = hit.rows;
      } else {
        try {
          if (window.__tpGeoEngine?.findNearby) {
            rows = await window.__tpGeoEngine.findNearby(point.lat, point.lon, { radiusM: radius * 1000, category: type || 'any', limit: 25, signal, trip: tr, dayId: d.id });
          }
          if (!rows.length) {
            const j = await discOverpassFetch(discOverpassQuery(food, type, radius, point), signal);
            if (!valid()) return;
            rows = discOsmRows(j);
          }
          if (rows.length || !hit) discCachePut(key, rows);
        } catch (err) {
          if (!hit || !valid()) throw err;
          rows = hit.rows; stale = true;
        }
      }
      rows = rows.map(r => ({ ...r, city: r.city || area }));
      pool = [...local(), ...rows];
      next(true);
      if (batch.length < 3 && radius === 2) { radius = 5; return search(false); }
      if (batch.length < 3 && radius === 5) { radius = 8; return search(false); }
      status = batch.length
        ? (stale ? z('Offline or busy: showing cached + saved places', '離線或忙碌：顯示快取＋已儲存地點') : z('Ranked by proximity & route', '依距離與行程順路排序'))
        : z('No matches. Try a wider area or import a place.', '沒有結果，可擴大範圍或匯入地點。');
      render();
    } catch (e) {
      if (!valid()) return;
      status = !area && !point ? z('Enter an area or use Near me.', '請輸入地區或使用我的位置。') : z('Live search unavailable. Showing local matches only.', '即時搜尋暫不可用，只顯示本機結果。');
      render();
    } finally { clearTimeout(timer); }
  }

  function tbBuilder() {
    const types = [['', 'Any', '不限'], ['ramen', 'Ramen', '拉麵'], ['sushi', 'Sushi', '壽司'], ['udon', 'Udon', '烏冬'], ['yakiniku', 'Yakiniku', '燒肉'], ['izakaya', 'Izakaya', '居酒屋'], ['okonomi', 'Okonomiyaki', '大阪燒'], ['italian', 'Italian', '意大利菜'], ['dessert', 'Café & sweets', '咖啡甜品']],
      mins = [['', 'Any', '不限'], ['3.0', '3.0+', '3.0+'], ['3.5', '3.5+', '3.5+'], ['4.0', '4.0+', '4.0+']];
    let ftype = '', minR = '', key = '', ja = /[\u3040-\u30ff]/.test(area) ? area : '', n = 0;
    const chips = (attr, rows, cur) => rows.map(([id, en, zh]) => `<button type="button" data-${attr}="${esc(id)}" aria-pressed="${id === cur}">${esc(z(en, zh))}</button>`).join('');
    body.innerHTML = `<div class="discover tb-form">
      <label>${z('Area', '地區')}<input id="tb-area" value="${esc(area)}" placeholder="Shibuya / 京都駅" autocomplete="off" autocapitalize="off" enterkeyhint="done"></label>
      <small id="tb-as"></small>
      <label>${z('Search key (optional)', '搜尋詞（選填）')}<input id="tb-key" placeholder="${z('e.g. tsukemen, private room', '例如 沾麵、個室')}" autocomplete="off" enterkeyhint="done"></label>
      <div role="group" aria-labelledby="tb-type-l"><b id="tb-type-l">${z('Food type', '料理類型')}</b><div class="disc-chips">${chips('tbtype', types, ftype)}</div></div>
      <div role="group" aria-labelledby="tb-min-l"><b id="tb-min-l">${z('Minimum rating', '最低評分')}</b><div class="disc-chips">${chips('tbmin', mins, minR)}</div></div>
      <a id="tb-open" class="btn" target="_blank" rel="noopener noreferrer">${z('Open on Tabelog', '在食べログ開啟')}</a>
      <small id="tb-note"></small></div>`;
    const open = body.querySelector('#tb-open'), as = body.querySelector('#tb-as'), note = body.querySelector('#tb-note');
    const sync = () => {
      const kw = [discJP[ftype] || '', key].filter(Boolean).join(' ');
      if (area) { open.href = tbUrl(ja || area, kw); open.removeAttribute('aria-disabled'); } else { open.removeAttribute('href'); open.setAttribute('aria-disabled', 'true'); }
      as.textContent = ja && ja !== area ? z('Searching Tabelog as: ', '以此搜尋食べログ：') + ja : '';
      note.textContent = !area ? z('Enter an area or station to continue.', '請輸入地區或車站。') : minR ? z(`Opens sorted by rating, highest first. Stop reading where scores drop below ${minR}.`, `依評分由高到低排序。看到評分低於 ${minR} 就可以停。`) : z('Opens sorted by rating, highest first.', '依評分由高到低排序。');
      body.querySelectorAll('[data-tbtype]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tbtype === ftype)));
      body.querySelectorAll('[data-tbmin]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tbmin === minR)));
    };
    const lookup = () => { const m = ++n; discJaArea(area).then(r => { if (m === n && sheet.open && sheetHandlers === handlers) { ja = r; sync(); } }); };
    body.oninput = e => {
      if (e.target.id === 'tb-area') { area = e.target.value.trim(); ja = /[\u3040-\u30ff]/.test(area) ? area : ''; n++; }
      else if (e.target.id === 'tb-key') key = e.target.value.trim(); else return;
      sync();
    };
    body.onchange = e => { if (e.target.id === 'tb-area' && area && !ja) lookup(); };
    body.onclick = e => {
      const b = e.target.closest('[data-tbtype],[data-tbmin]'); if (!b) return;
      if (b.dataset.tbtype !== undefined) ftype = b.dataset.tbtype; else minR = b.dataset.tbmin;
      sync();
    };
    open.addEventListener('click', e => { if (!area) e.preventDefault(); });
    sync();
    if (area && !ja) lookup();
  }

  const handlers = {
    title, body: '', submit: null,
    onOpen: () => {
      if (food) { tbBuilder(); return; }
      render();
      if (!food) setTimeout(() => search(), 0);
      body.onchange = e => {
        const v = e.target.value;
        switch (e.target.id) {
          case 'disc-type': type = v; ref = ''; radius = 2; if (!pool.length) { search(); return; } break;
          case 'disc-ref': ref = v; break;
          case 'disc-sort': sort = v; break;
          case 'disc-rating': rating = v; break;
          case 'disc-budget': budget = v; break;
          default: return;
        }
        next(true); status = batch.length ? '' : z('No matches for these filters.', '沒有符合篩選條件的地點。'); render();
      };
      body.onclick = async e => {
        const b = e.target.closest('[data-disc]'); if (!b) return;
        const action = b.dataset.disc;
        if (action === 'find') {
          const q = body.querySelector('#disc-area').value.trim();
          const found = discoveryTypes[mode].slice(1).find(([id]) => new RegExp(discTerms[id], 'i').test(q));
          const clean = found ? q.replace(new RegExp(discTerms[found[0]], 'ig'), '').trim() : q.replace(/\b(food|shopping)\b/ig, '').trim();
          if (found) type = found[0];
          const needResolve = clean !== anchor || !point;
          area = clean;
          if (needResolve) { point = null; anchor = area; }
          radius = 2;
          search(needResolve);
        }
        if (action.startsWith('type:')) { type = action.slice(5); ref = ''; radius = 2; if (food) { tbReset(); status = z('Press Search.', '請按「搜尋」。'); render(); } else search(); }
        if (action.startsWith('game:')) { game = action.slice(5); next(true); render(); }
        if (action === 'widen' && !food) { radius = Math.min(12, radius + 2); search(); }
        if (action === 'more') { next(); status = batch.length ? '' : z('No unseen matches. Widen the area or import a place.', '沒有新結果，可擴大範圍或匯入地點。'); render(); }
        if (action === 'gps') {
          const n = ++seq; radius = 2; controller?.abort(); status = z('Getting your location…', '正在定位…'); render();
          try {
            const loc = window.__tpGeoEngine?.requestUserLocation
              ? await window.__tpGeoEngine.requestUserLocation()
              : await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lon: p.coords.longitude }), rej, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }));
            if (n !== seq || !sheet.open || sheetHandlers !== handlers) return;
            point = { lat: loc.lat, lon: loc.lon };
            anchor = z('Near me', '我的位置');
            area = typeof cityOfPoint === 'function' ? (cityOfPoint(point.lat, point.lon) || '') : '';
            search(false);
          } catch (err) {
            if (n !== seq || !sheet.open || sheetHandlers !== handlers) return;
            status = err?.message || z('Location unavailable. Enter a station instead.', '無法定位，請輸入車站。');
            render();
          }
        }
        if (action === 'xhs') {
          const q = `${area || anchor} ${food ? (discJP[type] || '美食 推薦') : (discJP[type] || '購物 推薦')}`.trim();
          window.open('https://www.xiaohongshu.com/search_result?keyword=' + encodeURIComponent(q), '_blank', 'noopener,noreferrer');
        }
        if (action === 'copy') { navigator.clipboard?.writeText(`${area || anchor} ${discJP[type] || ''}`.trim()); toast(z('Copied', '已複製')); }
        if (action === 'import') {
          const name = prompt(z('Place name', '地點名稱')); if (!name) return;
          const rawLink = prompt(z('Link (optional, https://...)', '連結（選填）')) || '';
          const link = typeof safeUrl === 'function' ? safeUrl(rawLink) : (/^https?:\/\//i.test(rawLink.trim()) ? rawLink.trim() : '');
          const rows = discImports();
          rows.push({ id: 'imp_' + Date.now(), mode, name: name.slice(0, 120), city: area, link, type: type === 'any' ? 'clothes' : type, source: z('Imported', '已匯入') });
          try { localStorage.setItem('trip-discovery-v1', JSON.stringify(rows)); } catch {}
          pool = local(); next(true); render();
        }
        if (action.startsWith('hide:')) { const p = batch[Number(action.slice(5))]; if (p) { discFixPut(p, { hide: true }); next(true); render(); } }
        if (action.startsWith('pick:')) {
          if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
          const p = batch[Number(action.slice(5))]; if (!p) return;
          const mappedCat = p.type === 'tcg' ? 'pokemon' : p.type === 'food' ? 'food' : p.type === 'budget' ? 'shopping' : 'fashion';
          let confirmed = {
            ...p,
            cat: p.cat || mappedCat,
            city: p.city || area,
            link: typeof safeUrl === 'function' ? safeUrl(p.link) : ''
          };
          if (hasCoords(confirmed) && window.__tpGeoEngine?.openPinConfirmHarness) {
            const res = await window.__tpGeoEngine.openPinConfirmHarness(confirmed, { defaultCat: confirmed.cat, confirmLabel: z('Add to day', '加入行程') });
            if (!res) return;
            confirmed = { ...confirmed, ...res };
          }
          if (window.__tpPinSync?.addSpotToDayAndSync) {
            window.__tpPinSync.addSpotToDayAndSync(tr, d.id, confirmed);
          } else {
            const spId = confirmed.id && tr.spots.some(s => s.id === confirmed.id) ? confirmed.id : 'sp_' + Date.now().toString(36);
            if (!tr.spots.some(s => s.id === spId)) {
              tr.spots.push({ id: spId, name: confirmed.name, jp: confirmed.jp || confirmed.name, city: confirmed.city || area, cat: confirmed.cat, lat: hasCoords(confirmed) ? confirmed.lat : NaN, lon: hasCoords(confirmed) ? confirmed.lon : NaN, hours: confirmed.hours || '', link: confirmed.link || '', note: confirmed.note || confirmed.label || '', days: [d.id] });
            }
            d.items.push({ id: 'it_' + Date.now().toString(36), time: '', title: confirmed.name, note: confirmed.jp && confirmed.jp !== confirmed.name ? confirmed.jp : (confirmed.label || ''), spotId: spId });
          }
          saveDb();
          closeSheet();
          if (typeof refreshPlaces === 'function' && current?.tab === 'map') refreshPlaces(false);
          else if (typeof renderDaysTab === 'function' && current?.tab === 'days') renderDaysTab();
          toast(z('Added to day', '已加入行程'));
        }
      };
    }
  };
  openSheet(handlers);
}
