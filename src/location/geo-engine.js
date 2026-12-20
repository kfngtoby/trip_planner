/* GPS-Aware, Intent-Anticipating Location & Find Nearby Engine.
   - Pure ranking & geo math (Node-testable) combining live GPS + active day previous stop + day centroid + fuzzy match.
   - Strictly privacy-safe: navigator.geolocation ONLY fires on explicit user gesture, never persisted to localStorage,
     and coordinates sent to the Cloudflare Edge Geo Proxy are rounded to 3 decimals (~110m) for privacy & edge caching.
   - Interactive one-handed Pin Confirmation Harness (100% XSS-safe DOM creation, draggable MapLibre GL preview pin). */

const RAD = Math.PI / 180;
const EARTH_KM = 6371;

// Volatile in-RAM user position (never written to localStorage or third-party trackers)
let lastUserLocation = null;

function getWorkerBaseUrl() {
  try {
    const envUrl = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_WORKER_URL : '';
    const raw = String(envUrl || '').trim().replace(/\/+$/, '');
    if (raw && /^https?:\/\//i.test(raw)) return raw;
  } catch {}
  return '';
}

export function safeHttpUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch {
    return '';
  }
}

export function isValidCoord(lat, lon) {
  return Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))
    && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lon)) <= 180;
}

export function roundCoord(val, decimals = 3) {
  const n = Number(val);
  if (!Number.isFinite(n)) return NaN;
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

export function haversineKm(a, b) {
  if (!a || !b || !isValidCoord(a.lat, a.lon) || !isValidCoord(b.lat, b.lon)) return Infinity;
  const dLat = (Number(b.lat) - Number(a.lat)) * RAD;
  const dLon = (Number(b.lon) - Number(a.lon)) * RAD;
  const lat1 = Number(a.lat) * RAD;
  const lat2 = Number(b.lat) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(km) {
  if (!Number.isFinite(km)) return '';
  if (km < 1) return `${Math.max(10, Math.round(km * 1000))} m`;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

export function getLastUserLocation() {
  return lastUserLocation ? { ...lastUserLocation } : null;
}

/**
 * Strictly opt-in GPS request — must only be invoked from an explicit user tap/gesture.
 */
export function requestUserLocation(opts = {}) {
  return new Promise((resolve, reject) => {
    const zh = isZhLang(opts.lang);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error(zh ? '此裝置不支援定位功能。' : 'Location is unavailable on this device.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
          ts: Date.now()
        };
        lastUserLocation = loc;
        resolve({ ...loc });
      },
      (err) => {
        const msg = err?.code === 1
          ? (zh ? '定位權限被拒絕，請在設定中允許取用位置。' : 'Location permission was denied.')
          : err?.code === 3
            ? (zh ? '定位逾時，請稍後再試。' : 'Location request timed out.')
            : (zh ? '無法取得目前位置。' : 'Could not determine location.');
        reject(new Error(msg));
      },
      {
        enableHighAccuracy: true,
        timeout: opts.timeout || 10000,
        maximumAge: opts.maximumAge ?? 45000
      }
    );
  });
}

function normText(s) {
  return String(s || '').normalize('NFKC').toLowerCase().trim();
}

export function fuzzyMatchScore(query, candidate) {
  const q = normText(query);
  if (!q) return 0.5;
  const fields = [candidate?.name, candidate?.jp, candidate?.city, candidate?.address, candidate?.label]
    .map(normText)
    .filter(Boolean);
  if (!fields.length) return 0;

  let best = 0;
  for (const f of fields) {
    if (f === q) return 1.0;
    if (f.startsWith(q)) best = Math.max(best, 0.92);
    else if (f.includes(q)) best = Math.max(best, 0.78);
  }
  const tokens = q.split(/[\s,·・/\\-]+/).filter((w) => w.length >= 2);
  if (tokens.length) {
    const joined = fields.join(' ');
    const matched = tokens.filter((tok) => joined.includes(tok)).length;
    best = Math.max(best, (matched / tokens.length) * 0.72);
  }
  return best;
}

/**
 * Computes active day's previous stop and spatial centroid for anticipatory ranking.
 */
export function computeAnchorContext(tr, dayId) {
  if (!tr || !Array.isArray(tr.spots)) return { prevStop: null, dayCentroid: null, tripCentroid: null };
  const spotById = new Map(tr.spots.map((s) => [s.id, s]));
  const day = Array.isArray(tr.days) ? (tr.days.find((d) => d.id === dayId) || tr.days[0]) : null;

  const dayCoords = [];
  if (day && Array.isArray(day.items)) {
    for (const it of day.items) {
      const s = it?.spotId ? spotById.get(it.spotId) : null;
      if (s && isValidCoord(s.lat, s.lon)) dayCoords.push(s);
    }
  }
  const prevStop = dayCoords.length ? dayCoords[dayCoords.length - 1] : null;
  const centroidOf = (arr) => {
    if (!arr.length) return null;
    const sum = arr.reduce((acc, p) => ({ lat: acc.lat + Number(p.lat), lon: acc.lon + Number(p.lon) }), { lat: 0, lon: 0 });
    return { lat: sum.lat / arr.length, lon: sum.lon / arr.length };
  };
  const usedIds = new Set();
  if (Array.isArray(tr.days)) {
    for (const d of tr.days) {
      if (!d || !Array.isArray(d.items)) continue;
      for (const it of d.items) {
        if (it?.spotId) usedIds.add(it.spotId);
      }
    }
  }
  const allValid = tr.spots.filter((s) => usedIds.has(s.id) && !s.backup && isValidCoord(s.lat, s.lon));
  return {
    prevStop,
    dayCentroid: centroidOf(dayCoords),
    tripCentroid: centroidOf(allValid)
  };
}

function isZhLang(lang) {
  if (lang === 'zh') return true;
  if (lang === 'en') return false;
  try {
    return document.documentElement?.lang?.startsWith('zh') || localStorage.getItem('trip-lang') === 'zh';
  } catch {
    return false;
  }
}

/**
 * Ranks candidate places using live GPS + active day's previous stop + day/trip centroid + fuzzy query match.
 * Attaches { score (0..100), confidence ('high'|'medium'|'low'), distanceFromUserKm, distanceFromPrevKm, distanceKm, reason }.
 */
export function rankCandidates(candidates, context = {}) {
  const {
    query = '',
    userPos = null,
    prevStop = null,
    dayCentroid = null,
    tripCentroid = null,
    preferredCat = '',
    lang
  } = context;

  const zh = isZhLang(lang);
  const hasUser = Boolean(userPos && isValidCoord(userPos.lat, userPos.lon));
  const hasPrev = Boolean(prevStop && isValidCoord(prevStop.lat, prevStop.lon));
  const anchor = dayCentroid || tripCentroid || prevStop || userPos || null;
  const hasAnchor = Boolean(anchor && isValidCoord(anchor.lat, anchor.lon));

  return (Array.isArray(candidates) ? candidates : [])
    .filter((c) => c && c.name)
    .map((c) => {
      const hasLL = isValidCoord(c.lat, c.lon);
      const distUser = hasUser && hasLL ? haversineKm(userPos, c) : Infinity;
      const distPrev = hasPrev && hasLL ? haversineKm(prevStop, c) : Infinity;
      const distAnchor = hasAnchor && hasLL ? haversineKm(anchor, c) : Infinity;

      const textScore = fuzzyMatchScore(query, c); // 0..1
      // Exponential proximity decay curves (0..1)
      const userProx = Number.isFinite(distUser) ? Math.exp(-distUser / 4.0) : 0;
      const prevProx = Number.isFinite(distPrev) ? Math.exp(-distPrev / 5.5) : 0;
      const anchorProx = Number.isFinite(distAnchor) ? Math.exp(-distAnchor / 18.0) : 0;
      const ratingBonus = Number.isFinite(c.rating) && c.rating >= 3.8
        ? Math.min(0.14, ((c.rating - 3.5) / 1.5) * 0.1 + (c.reviewCount >= 50 ? 0.04 : 0))
        : 0;
      const metaBonus = (c.address ? 0.05 : 0) + (c.hours ? 0.03 : 0) + (preferredCat && c.cat === preferredCat ? 0.07 : 0) + ratingBonus;

      let rawScore;
      if (query.trim()) {
        rawScore = textScore * 0.50 + userProx * 0.22 + prevProx * 0.18 + anchorProx * 0.10 + metaBonus;
      } else {
        rawScore = userProx * 0.44 + prevProx * 0.36 + anchorProx * 0.15 + metaBonus;
      }
      if (!hasLL) rawScore *= 0.65;

      const score = Math.max(1, Math.min(99, Math.round(rawScore * 100)));
      const confidence = score >= 70 ? 'high' : score >= 42 ? 'medium' : 'low';

      const reasons = [];
      if (Number.isFinite(distUser) && distUser <= 25) {
        reasons.push(zh ? `距離你 ${formatDistance(distUser)}` : `${formatDistance(distUser)} from you`);
      }
      if (Number.isFinite(distPrev) && distPrev <= 30) {
        const prevLabel = prevStop?.name ? prevStop.name.slice(0, 22) : (zh ? '上一站' : 'previous stop');
        reasons.push(zh ? `距 ${prevLabel} ${formatDistance(distPrev)}` : `${formatDistance(distPrev)} from ${prevLabel}`);
      } else if (Number.isFinite(distAnchor) && distAnchor <= 50 && !reasons.length) {
        reasons.push(zh ? `距路線 ${formatDistance(distAnchor)}` : `${formatDistance(distAnchor)} from day route`);
      }
      if (textScore >= 0.9 && query.trim()) reasons.push(zh ? '完全相符' : 'Exact name match');

      const distanceKm = Number.isFinite(distUser)
        ? distUser
        : Number.isFinite(distPrev)
          ? distPrev
          : Number.isFinite(distAnchor)
            ? distAnchor
            : null;

      return {
        ...c,
        lat: hasLL ? Number(c.lat) : NaN,
        lon: hasLL ? Number(c.lon) : NaN,
        score,
        confidence,
        distanceFromUserKm: Number.isFinite(distUser) ? distUser : null,
        distanceFromPrevKm: Number.isFinite(distPrev) ? distPrev : null,
        distanceKm,
        reason: reasons.slice(0, 2).join(' · ') || c.categoryLabel || c.city || (zh ? '地圖搜尋結果' : 'Map result')
      };
    })
    .sort((a, b) => b.score - a.score || (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
}

function normalizePhotonFeatures(data) {
  const seen = new Set();
  return (data?.features || []).flatMap((f) => {
    const p = f?.properties || {};
    const coords = f?.geometry?.coordinates;
    const lon = Array.isArray(coords) ? Number(coords[0]) : NaN;
    const lat = Array.isArray(coords) ? Number(coords[1]) : NaN;
    const name = String(p.name || p.street || p.city || p.locality || '').trim();
    if (!name || !isValidCoord(lat, lon)) return [];
    const city = String(p.city || p.locality || p.county || p.state || '').trim();
    const addrParts = [p.street, p.housenumber, p.district, p.city, p.state, p.country].filter(Boolean);
    const address = addrParts.join(', ');
    const key = `${normText(name)}@${lat.toFixed(3)},${lon.toFixed(3)}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{
      name,
      jp: '',
      city,
      address: address || city,
      label: [name, city, p.state && p.state !== city ? p.state : ''].filter(Boolean).join(', '),
      lat,
      lon,
      osmValue: String(p.osm_value || ''),
      source: 'Photon'
    }];
  });
}

const CAT_KEYWORDS = {
  any: 'restaurant cafe shop',
  food: 'restaurant cafe',
  sights: 'museum temple park attraction',
  shopping: 'shopping mall store',
  pharmacy: 'pharmacy drugstore',
  hobby: 'vintage thrift bookstore hobby'
};

const DIRECT_OVERPASS_SELECTORS = {
  any: ['[amenity~"^(restaurant|cafe|fast_food)$"]', '[shop~"^(clothes|second_hand|variety_store|chemist|books|hobby)$"]'],
  food: ['[amenity~"^(restaurant|cafe|fast_food)$"]'],
  sights: ['[tourism~"^(attraction|museum|viewpoint)$"]', '[historic~"^(castle|shrine|temple)$"]'],
  shopping: ['[shop~"^(mall|department_store|variety_store|clothes|gift)$"]'],
  pharmacy: ['[amenity="pharmacy"]', '[shop="chemist"]'],
  hobby: ['[shop~"^(second_hand|trading_cards|games|toys|hobby|books|music)$"]']
};

const ARCGIS_GEOCODE_URL = 'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates';
const OVERPASS_CLIENT_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
];

const ARCGIS_CATEGORY_MAP = {
  any: 'Food,Shopping Center,Department Store,Clothing Store,Cosmetics Store,Bookstore,Hobby Shop,Toy Store,Museum,Tourist Attraction,Historic Site,Park',
  food: 'Restaurant,Japanese Food,Chinese Food,Asian Food,Cafe,Coffee Shop,Bakery,Noodle House,Sushi Restaurant,BBQ,Fast Food,Dessert',
  ramen: 'Japanese Food,Noodle House,Restaurant',
  sushi: 'Sushi Restaurant,Japanese Food,Restaurant',
  dessert: 'Coffee Shop,Bakery,Ice Cream Shop,Pastry Shop',
  udon: 'Japanese Food,Noodle House,Restaurant',
  yakiniku: 'Steak House,Japanese Food,BBQ',
  sights: 'Tourist Attraction,Historic Site,Museum,Park,Zoo,Aquarium,Monument,Landmark,Theater',
  shopping: 'Shopping Center,Department Store,Clothing Store,Cosmetics Store,Gift Shop,Bookstore,Hobby Shop,Toy Store,Shoe Store',
  clothes: 'Clothing Store,Department Store,Shopping Center,Shoe Store',
  thrift: 'Clothing Store,Antique Shop,Department Store',
  tcg: 'Toy Store,Bookstore,Hobby Shop,Department Store',
  budget: 'Department Store,Discount Store,Convenience Store,Supermarket',
  beauty: 'Cosmetics Store,Pharmacy,Department Store',
  pharmacy: 'Pharmacy,Cosmetics Store,Convenience Store,Supermarket',
  arcade: 'Amusement Park,Tourist Attraction,Shopping Center',
  hobby: 'Bookstore,Hobby Shop,Toy Store,Clothing Store,Department Store,Shopping Center'
};

const HK_TO_JP_KANJI = {
  '淺': '浅', '澀': '渋', '廣': '広', '橫': '横', '關': '関', '齋': '斎', '澤': '沢',
  '濱': '浜', '櫻': '桜', '學': '学', '國': '国', '灣': '湾', '廳': '庁', '邊': '辺',
  '萬': '万', '圓': '円', '繪': '絵', '寶': '宝', '龍': '竜', '豐': '豊', '樂': '楽',
  '條': '条', '區': '区', '鐵': '鉄', '驛': '駅', '點': '点', '臺': '台', '雙': '双',
  '實': '実', '舊': '旧', '當': '当', '會': '会', '畫': '画'
};

const SIMP_TO_TRAD_HK = {
  '浅': '淺', '渋': '澀', '広': '廣', '関': '關', '斎': '齋', '沢': '澤', '浜': '濱',
  '桜': '櫻', '学': '學', '国': '國', '湾': '灣', '庁': '廳', '辺': '邊', '万': '萬',
  '円': '圓', '絵': '繪', '宝': '寶', '竜': '龍', '豊': '豐', '楽': '樂', '条': '條',
  '区': '區', '鉄': '鐵', '駅': '站', '点': '點', '双': '雙', '実': '實', '旧': '舊',
  '当': '當', '会': '會', '画': '畫', '场': '場', '馆': '館', '餐': '餐', '厅': '廳',
  '店': '店', '书': '書', '百': '百', '货': '貨', '药': '藥', '妆': '妝', '环': '環',
  '门': '門', '桥': '橋', '楼': '樓', '东': '東', '车': '車', '园': '園', '号': '號',
  '麺': '麵', '面': '麵', '饭': '飯', '鸡': '雞', '猪': '豬', '寿': '壽', '龟': '龜',
  '银': '銀', '铜': '銅', '锣': '鑼', '庙': '廟', '兰': '蘭', '华': '華', '记': '記'
};

const HK_CHAIN_RULES = [
  [/^(?:mcdonald'?s|マクドナルド|麦当劳)/i, '麥當勞'],
  [/^(?:starbucks|スターバックス|星巴克)/i, '星巴克 Starbucks'],
  [/^(?:kfc|kentucky fried chicken|ケンタッキー|肯德基)/i, '肯德基 KFC'],
  [/^(?:7-eleven|7-11|seven[- ]?eleven|セブン[-−・]?イレブン)/i, '7-Eleven 便利店'],
  [/^(?:circle\s*k|ok便利店)/i, 'OK 便利店'],
  [/^(?:family\s*mart|ファミリーマート|全家)/i, 'FamilyMart 全家便利店'],
  [/^(?:lawson|ローソン)/i, 'Lawson 羅森便利店'],
  [/^(?:(?:mega\s*)?(?:don\s*quijote|don\s*don\s*donki)|(?:MEGA\s*)?ドン[・･]?キホーテ)/i, 'DON DON DONKI (唐吉訶德)'],
  [/^(?:uniqlo|ユニクロ|优衣库)/i, 'UNIQLO 優衣庫'],
  [/^(?:gu\b|ジーユー)/i, 'GU'],
  [/^(?:muji\b|無印良品|无印良品)/i, '無印良品 MUJI'],
  [/^(?:daiso|ダイソー|大创)/i, 'DAISO 大創'],
  [/^(?:matsumoto\s*kiyoshi|マツモトキヨシ)/i, '松本清藥妝'],
  [/^(?:sundrug|サンドラッグ)/i, 'Sundrug 藥妝'],
  [/^(?:welcia|ウエルシア)/i, 'Welcia 藥妝'],
  [/^(?:cocokara\s*fine|ココカラファイン)/i, 'Cocokara Fine 藥妝'],
  [/^(?:tsuruha|ツルハドラッグ)/i, 'Tsuruha 鶴羽藥妝'],
  [/^(?:watsons|屈臣氏)/i, '屈臣氏 Watsons'],
  [/^(?:mannings|万宁|萬寧)/i, '萬寧 Mannings'],
  [/^(?:sa\s*sa|sasa|莎莎)/i, '莎莎 Sa Sa'],
  [/^(?:fortress|丰泽|豐澤)/i, '豐澤 Fortress'],
  [/^(?:broadway|百老汇|百老匯)/i, '百老匯電器'],
  [/^(?:bic\s*camera|ビックカメラ)/i, 'BicCamera 電器'],
  [/^(?:yodobashi\s*(?:camera|akiba)?|ヨドバシ(?:カメラ|Akiba)?)/i, 'Yodobashi Camera (友都八喜)'],
  [/^(?:pok[eé]mon\s*center|ポケモンセンター)/i, 'Pokémon Center 寶可夢中心'],
  [/^(?:animate|アニメイト)/i, 'Animate 安利美特'],
  [/^(?:book\s*off|ブックオフ)/i, 'BOOKOFF 二手書店'],
  [/^(?:2nd\s*street|セカンドストリート)/i, '2nd STREET 二手選物'],
  [/^(?:mandarake|まんだらけ)/i, 'まんだらけ Mandarake'],
  [/^(?:ichiran|一蘭|一兰)/i, '一蘭拉麵'],
  [/^(?:sushiro|スシロー|寿司郎|壽司郎)/i, '壽司郎 Sushiro'],
  [/^(?:kura\s*sushi|くら寿司|蔵寿司|藏壽司)/i, '藏壽司 Kura Sushi'],
  [/^(?:genki\s*sushi|元氣壽司|元气寿司)/i, '元氣壽司'],
  [/^(?:yoshinoya|吉野家)/i, '吉野家'],
  [/^(?:sukiya|すき家)/i, 'すき家 (Sukiya)'],
  [/^(?:matsuya|松屋)/i, '松屋'],
  [/^(?:saizeriya|サイゼリヤ|萨莉亚)/i, '薩莉亞 Saizeriya'],
  [/^(?:torikizoku|鳥貴族)/i, '鳥貴族'],
  [/^(?:ootoya|大戸屋|大戶屋)/i, '大戶屋'],
  [/^(?:komeda(?:'s)?\s*coffee|コメダ珈琲)/i, '客美多咖啡 Komeda'],
  [/^(?:blue\s*bottle|ブルーボトルコーヒー)/i, 'Blue Bottle Coffee 藍瓶咖啡'],
  [/^(?:tully'?s\s*coffee|タリーズコーヒー)/i, "Tully's Coffee"],
  [/^(?:doutor|ドトール)/i, 'Doutor 咖啡'],
  [/^(?:baskin[- ]?robbins|サーティワン)/i, 'Baskin-Robbins 31雪糕'],
  [/^(?:subway|サブウェイ)/i, 'Subway 賽百味'],
  [/^(?:caf[eé]\s*de\s*coral|大家樂|大家乐)/i, '大家樂 Café de Coral'],
  [/^(?:fairwood|大快活)/i, '大快活 Fairwood'],
  [/^(?:maxim'?s\s*mx|美心mx)/i, '美心 MX'],
  [/^(?:tam\s*jai\s*sam\s*gor|sam\s*gor|譚仔三哥|谭仔三哥)/i, '譚仔三哥米線'],
  [/^(?:tam\s*jai|譚仔|谭仔)/i, '譚仔雲南米線'],
  [/^(?:tsui\s*wah|翠華|翠华)/i, '翠華餐廳'],
  [/^(?:pacific\s*coffee|太平洋咖啡)/i, 'Pacific Coffee 太平洋咖啡'],
  [/^(?:pret\s*a\s*manger)/i, 'Pret A Manger'],
  [/^(?:din\s*tai\s*fung|鼎泰豐|鼎泰丰)/i, '鼎泰豐'],
  [/^(?:tim\s*ho\s*wan|添好運|添好运)/i, '添好運點心專門店'],
  [/^(?:australia\s*dairy|澳洲牛奶公司)/i, '澳洲牛奶公司'],
  [/^(?:lan\s*fong\s*yuen|蘭芳園|兰芳园)/i, '蘭芳園'],
  [/^(?:kam'?s\s*roast\s*goose|甘牌燒鵝|甘牌烧鹅)/i, '甘牌燒鵝'],
  [/^(?:yat\s*lok|一樂燒鵝|一乐烧鹅)/i, '一樂燒鵝'],
  [/^(?:heytea|喜茶)/i, '喜茶 HEYTEA'],
  [/^(?:chagee|霸王茶姬)/i, '霸王茶姬'],
  [/^(?:ikea|宜家)/i, '宜家家居 IKEA'],
  [/^(?:wellcome|惠康)/i, '惠康超級市場'],
  [/^(?:parknshop|百佳)/i, '百佳超級市場'],
  [/^(?:marks\s*&\s*spencer|馬莎|马莎)/i, '馬莎 Marks & Spencer'],
  [/^(?:aeon|イオン|永旺)/i, 'AEON 永旺百貨'],
  [/^(?:sogo|そごう|崇光)/i, '崇光百貨 SOGO'],
  [/^(?:lumine|ルミネ)/i, 'LUMINE 百貨'],
  [/^(?:loft|ロフト)/i, 'LOFT 生活雜貨'],
  [/^(?:tokyu\s*hands|東急ハンズ|ハンズ)/i, 'HANDS 生活百貨'],
  [/^(?:parco|パルコ)/i, 'PARCO 百貨'],
  [/^(?:isetan|伊勢丹)/i, '伊勢丹百貨'],
  [/^(?:takashimaya|高島屋|髙島屋)/i, '高島屋百貨'],
  [/^(?:daimaru|大丸)/i, '大丸百貨'],
  [/^(?:keio\s*department|京王百貨|^京王$)/i, '京王百貨'],
  [/^(?:zara|ＺＡＲＡ)/i, 'ZARA'],
  [/^(?:adidas|アディダス)/i, 'Adidas'],
  [/^(?:nike|ナイキ)/i, 'Nike'],
  [/^(?:times\s*square|時代廣場|时代广场)/i, '時代廣場 Times Square'],
  [/^(?:hysan\s*place|希慎廣場|希慎广场)/i, '希慎廣場 Hysan Place'],
  [/^(?:harbour\s*city|海港城)/i, '海港城 Harbour City'],
  [/^(?:langham\s*place|朗豪坊)/i, '朗豪坊 Langham Place'],
  [/^(?:pacific\s*place|太古廣場|太古广场)/i, '太古廣場 Pacific Place'],
  [/^(?:ifc\s*mall|國際金融中心商場|国际金融中心商场)/i, '國際金融中心商場 (ifc mall)'],
  [/^(?:the\s*landmark|置地廣[塲場]|置地广[场塲])/i, '置地廣塲 Landmark'],
  [/^(?:elements|圓方|圆方)/i, '圓方 ELEMENTS'],
  [/^(?:new\s*town\s*plaza|新城市廣場|新城市广场)/i, '新城市廣場'],
  [/^(?:mandarin\s*oriental\s*hotel|香港文華東方酒店)/i, '香港文華東方酒店'],
  [/^(?:wendy'?s(?:\s*first\s*kitchen)?|ウェンディーズ(?:・ファーストキッチン)?)/i, "Wendy's 漢堡"],
  [/^(?:shinjuku\s*mylord|新宿ミロード)/i, '新宿 MYLORD'],
  [/^(?:shibuya\s*109|109\s*shibuya|渋谷109)/i, 'SHIBUYA 109'],
  [/^(?:apple\s*(?:store|marunouchi|shibuya|shinjuku|ginza|causeway|ifc)?|アップルストア)/i, 'Apple Store'],
  [/^(?:h&m|エイチアンドエム)/i, 'H&M'],
  [/^(?:shake\s*shack|シェイクシャック)/i, 'Shake Shack']
];

const IRRELEVANT_TYPE_RE = /^(?:bank|atm|credit union|financial|insurance|real estate|attorney|lawyer|legal|accountant|tax|consulting|business|office|government|embassy|police|fire station|courthouse|prison|hospital|medical|clinic|dentist|doctor|veterinary|gas station|petrol|fuel|auto |car |tire|parking|car wash|repair|laundry|dry clean|storage|moving|utility|telecom|construction|contractor|factory|warehouse|funeral|cemetery|school|university|college|kindergarten|hotel|motel|hostel|inn|lodging|resort)/i;
const IRRELEVANT_NAME_RE = /(?:銀行|銀行|銀行|櫃員機|\batm\b|\bhsbc\b|hang\s*seng|恆生銀行|恒生銀行|中國銀行|東亞銀行|渣打銀行|citibank|\bdbs\b|\bocbc\b|mufg|mizuho|smbc|三井住友銀行|みずほ銀行|三菱ufj銀行|ゆうちょ|パチンコ|スロット|マルハン|賽馬會|jockey\s*club|\bbetting\b|\bcasino\b|保險|insurance|地產|real\s*estate|realty|物業|律師樓|會計師|診所|牙醫|牙科|醫務所|醫院|clinic|dental|停車場|car\s*park|parking|加油站|油站|洗衣店|funeral|殯儀)/i;

function isIrrelevantTravelPoi(rawType = '', name = '') {
  const rt = String(rawType || '').trim();
  const nm = String(name || '').trim();
  if (rt && IRRELEVANT_TYPE_RE.test(rt)) return true;
  if (nm && IRRELEVANT_NAME_RE.test(nm)) return true;
  if (/other arts and entertainment/i.test(rt) && /パチンコ|スロット|マルハン|麻雀|mahjong/i.test(nm)) return true;
  return false;
}

function normalizeWidthAndZh(raw, convertZh = false) {
  let s = String(raw || '').trim();
  if (!s) return '';
  // Convert full-width ASCII letters/numbers/punctuation cleanly (e.g. ＦＬＡＧＳ -> FLAGS)
  s = s.replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0)).replace(/\u3000/g, ' ');
  if (!convertZh) return s.replace(/\s+/g, ' ').trim();
  let out = '';
  for (const ch of s) out += SIMP_TO_TRAD_HK[ch] || ch;
  return out.replace(/\s+/g, ' ').trim();
}

function localizePoiName(rawName, lang = 'en') {
  const cleaned = normalizeWidthAndZh(rawName, false);
  if (!isZhLang(lang)) return cleaned;
  for (const [rx, hkName] of HK_CHAIN_RULES) {
    if (cleaned === hkName || cleaned.startsWith(hkName + ' ')) return normalizeWidthAndZh(cleaned, true);
    if (rx.test(cleaned)) {
      const rest = cleaned.replace(rx, '').replace(/^[\s·・\-–—()（）]+/, '').trim();
      const restZh = rest ? normalizeWidthAndZh(rest, true) : '';
      if (!restZh || hkName.toLowerCase().includes(restZh.toLowerCase())) return hkName;
      return restZh.length <= 24 ? `${hkName} ${restZh}` : hkName;
    }
  }
  return normalizeWidthAndZh(cleaned, true);
}

function localizePoiType(rawType = '', cat = 'sights', lang = 'en') {
  const zh = isZhLang(lang);
  const t = String(rawType || '').toLowerCase();
  if (!zh) {
    return rawType || (cat === 'food' ? 'Dining' : cat === 'fashion' ? 'Fashion & Hobby' : cat === 'shopping' ? 'Shopping' : 'Highlight');
  }
  if (/coffee|cafe|tea|bakery|ice cream|pastry|dessert/.test(t)) return '咖啡甜品';
  if (/ramen|noodle/.test(t)) return '拉麵粉麵';
  if (/sushi/.test(t)) return '壽司刺身';
  if (/japanese food/.test(t)) return '日本料理';
  if (/chinese food|dim sum/.test(t)) return '中菜美食';
  if (/food|restaurant|fast food|steak|bbq|bistro|izakaya/.test(t)) return '美食餐廳';
  if (/pharmacy|cosmetics|beauty/.test(t)) return '藥妝護理';
  if (/convenience/.test(t)) return '便利店';
  if (/department store|shopping center|mall/.test(t)) return '商場百貨';
  if (/clothing|fashion|shoe|jewelry|specialty store/.test(t)) return '潮流服飾';
  if (/book|hobby|toy|antique/.test(t)) return '選物嗜好';
  if (/museum|gallery/.test(t)) return '博物館・展覽';
  if (/park|garden|zoo|aquarium/.test(t)) return '公園庭園';
  if (/temple|shrine|historic|monument/.test(t)) return '文化古蹟';
  if (/tourist|attraction|landmark|amusement|theater|performing/.test(t)) return '必去景點';
  if (cat === 'food') return '美食餐廳';
  if (cat === 'fashion') return '潮物選物';
  if (cat === 'shopping') return '購物好去處';
  return '精選地點';
}

function toJpKanjiQuery(q) {
  let out = String(q || '');
  out = out
    .replace(/晴空塔/g, '東京スカイツリー')
    .replace(/機場/g, '空港')
    .replace(/([\u4e00-\u9fff])站$/g, '$1駅');
  let mapped = '';
  for (const ch of out) mapped += HK_TO_JP_KANJI[ch] || ch;
  return mapped;
}

function makeBoundedSignal(userSignal, timeoutMs = 5500) {
  const ctl = new AbortController();
  const timer = setTimeout(() => {
    try { ctl.abort(new DOMException('Timeout', 'TimeoutError')); } catch { ctl.abort(); }
  }, timeoutMs);
  const onUserAbort = () => {
    clearTimeout(timer);
    try { ctl.abort(userSignal.reason); } catch { ctl.abort(); }
  };
  if (userSignal) {
    if (userSignal.aborted) {
      clearTimeout(timer);
      ctl.abort(userSignal.reason);
    } else {
      userSignal.addEventListener('abort', onUserAbort, { once: true });
    }
  }
  return {
    signal: ctl.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (userSignal) userSignal.removeEventListener('abort', onUserAbort);
    }
  };
}

function mapArcgisTypeToCat(typeStr = '', fallbackCat = 'sights') {
  const t = String(typeStr || '').toLowerCase();
  if (/food|restaurant|cafe|coffee|bakery|bar|pub|sushi|pizza|ramen|noodle|ice cream|tea|dessert|fast food|diner|steak|bistro|izakaya/.test(t)) return 'food';
  if (/hotel|motel|resort|hostel|inn|lodging/.test(t)) return 'base';
  if (/airport/.test(t)) return 'flight';
  if (/train|rail|metro|subway|station/.test(t)) return 'train';
  if (/clothing|fashion|apparel|boutique|cosmetic|beauty/.test(t)) return 'fashion';
  if (/shop|store|mall|market|pharmacy|supermarket|convenience|department|jewelry|book|toy|hobby|gift/.test(t)) return 'shopping';
  if (/museum|temple|shrine|park|landmark|tourist|historic|attraction|castle|monument|gallery|zoo|aquarium|garden|theater/.test(t)) return 'sights';
  return fallbackCat;
}

function normalizeArcgisCandidates(data, fallbackCat = 'sights', lang = 'en', filterIrrelevant = false) {
  const zh = isZhLang(lang);
  const seen = new Set();
  const out = [];
  for (const c of data?.candidates || []) {
    const attr = c?.attributes || {};
    const lat = Number(c?.location?.y);
    const lon = Number(c?.location?.x);
    if (!isValidCoord(lat, lon)) continue;
    const rawPlaceName = String(attr.PlaceName || '').trim();
    const rawAddr = String(attr.Place_addr || c.address || '').trim();
    const rawName = rawPlaceName || rawAddr.split(',')[0].trim();
    if (!rawName) continue;
    const rawType = String(attr.Type || '').trim();
    if (filterIrrelevant && isIrrelevantTravelPoi(rawType, rawName)) continue;

    const name = localizePoiName(rawName, lang);
    const addr = normalizeWidthAndZh(rawAddr, zh);
    const city = normalizeWidthAndZh(attr.City || attr.Subregion || attr.Region || '', zh);
    const cat = mapArcgisTypeToCat(rawType, fallbackCat);
    const categoryLabel = localizePoiType(rawType, cat, lang);
    const key = `${normText(name)}@${lat.toFixed(3)},${lon.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name,
      jp: /[\u3040-\u30ff]/.test(rawPlaceName) ? rawPlaceName : '',
      city,
      address: addr || city,
      label: addr && addr !== name ? `${name} · ${addr}` : (city ? `${name}, ${city}` : name),
      categoryLabel,
      lat: Number(lat.toFixed(6)),
      lon: Number(lon.toFixed(6)),
      cat,
      link: safeHttpUrl(attr.URL || ''),
      source: 'ArcGIS'
    });
  }
  return out;
}

async function queryArcgisSearch(q, { bias = null, lang = 'en', limit = 8, signal = null } = {}) {
  const runOnce = async (queryText, withBias) => {
    const qs = new URLSearchParams({
      SingleLine: queryText,
      f: 'pjson',
      maxLocations: String(Math.max(1, Math.min(12, limit))),
      langCode: isZhLang(lang) ? 'zh-HK' : 'en',
      outFields: 'PlaceName,Place_addr,Type,City,Subregion,Region,URL'
    });
    if (withBias && bias && isValidCoord(bias.lat, bias.lon)) {
      qs.set('location', `${roundCoord(bias.lon, 3)},${roundCoord(bias.lat, 3)}`);
    }
    const { signal: bSig, cleanup } = makeBoundedSignal(signal, 5000);
    try {
      const res = await fetch(`${ARCGIS_GEOCODE_URL}?${qs.toString()}`, { signal: bSig });
      if (!res.ok) return [];
      return normalizeArcgisCandidates(await res.json(), 'sights', lang, false);
    } catch (err) {
      if (signal?.aborted) throw err;
      return [];
    } finally {
      cleanup();
    }
  };

  let rows = await runOnce(q, Boolean(bias));
  if (!rows.length && bias) rows = await runOnce(q, false);
  if (!rows.length && /[\u4e00-\u9fff]/.test(q)) {
    const jpQ = toJpKanjiQuery(q);
    if (jpQ && jpQ !== q) {
      rows = await runOnce(jpQ, Boolean(bias));
      if (!rows.length && bias) rows = await runOnce(jpQ, false);
    }
  }
  return rows;
}

async function queryArcgisNearby(lat, lon, { radiusM = 2000, category = 'any', limit = 18, lang = 'en', signal = null } = {}) {
  const catStr = ARCGIS_CATEGORY_MAP[category] || ARCGIS_CATEGORY_MAP.any;
  const dLat = Math.max(0.008, Math.min(0.15, radiusM / 111000));
  const dLon = Math.max(0.008, Math.min(0.15, radiusM / (111000 * Math.max(0.25, Math.cos(lat * RAD)))));
  const extent = `${(lon - dLon).toFixed(4)},${(lat - dLat).toFixed(4)},${(lon + dLon).toFixed(4)},${(lat + dLat).toFixed(4)}`;
  const qs = new URLSearchParams({
    category: catStr,
    location: `${roundCoord(lon, 4)},${roundCoord(lat, 4)}`,
    searchExtent: extent,
    f: 'pjson',
    maxLocations: String(Math.max(10, Math.min(35, limit + 10))),
    langCode: isZhLang(lang) ? 'zh-HK' : 'en',
    outFields: 'PlaceName,Place_addr,Type,City,Subregion,URL'
  });
  const { signal: bSig, cleanup } = makeBoundedSignal(signal, 5500);
  try {
    const res = await fetch(`${ARCGIS_GEOCODE_URL}?${qs.toString()}`, { signal: bSig });
    if (!res.ok) return [];
    const fallbackCat = category === 'food' ? 'food' : category === 'shopping' || category === 'pharmacy' ? 'shopping' : category === 'hobby' ? 'fashion' : 'sights';
    return normalizeArcgisCandidates(await res.json(), fallbackCat, lang, true)
      .filter((p) => haversineKm({ lat, lon }, p) <= Math.max(3, (radiusM / 1000) * 1.8))
      .slice(0, limit);
  } catch (err) {
    if (signal?.aborted) throw err;
    return [];
  } finally {
    cleanup();
  }
}

async function queryOpenMeteoSearch(q, { lang = 'en', limit = 6, signal = null } = {}) {
  const qs = new URLSearchParams({
    name: q,
    count: String(Math.max(1, Math.min(10, limit))),
    language: isZhLang(lang) ? 'zh' : 'en',
    format: 'json'
  });
  const { signal: bSig, cleanup } = makeBoundedSignal(signal, 4000);
  try {
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${qs.toString()}`, { signal: bSig });
    if (!res.ok) return [];
    const j = await res.json();
    return (j?.results || []).flatMap((r) => {
      const lat = Number(r.latitude);
      const lon = Number(r.longitude);
      const name = String(r.name || '').trim();
      if (!name || !isValidCoord(lat, lon)) return [];
      const addr = [r.admin1, r.country].filter(Boolean).join(', ');
      return [{
        name,
        jp: '',
        city: String(r.admin1 || r.name || ''),
        address: addr,
        label: addr ? `${name} · ${addr}` : name,
        lat,
        lon,
        source: 'Open-Meteo'
      }];
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    return [];
  } finally {
    cleanup();
  }
}

function normalizeOverpassClient(data, limit = 18, lang) {
  const zh = isZhLang(lang);
  const seen = new Set();
  const out = [];
  for (const e of data?.elements || []) {
    const g = e?.tags || {};
    const lat = Number(e.lat ?? e.center?.lat);
    const lon = Number(e.lon ?? e.center?.lon);
    const rawName = zh
      ? String(g['name:zh-HK'] || g['name:zh-Hant'] || g['name:zh'] || g.name || g['name:ja'] || g['name:en'] || '').trim()
      : String(g['name:en'] || g.name || g['name:ja'] || g['name:zh-HK'] || g['name:zh'] || '').trim();
    if (!rawName || !isValidCoord(lat, lon)) continue;
    const rawType = String(g.amenity || g.shop || g.tourism || g.historic || '').trim();
    if (isIrrelevantTravelPoi(rawType, rawName)) continue;
    const name = g['name:zh-HK'] && zh ? normalizeWidthAndZh(g['name:zh-HK'], true) : localizePoiName(rawName, lang);
    const key = `${normText(name)}@${lat.toFixed(3)},${lon.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const cat = mapArcgisTypeToCat(rawType, g.amenity === 'restaurant' || g.amenity === 'cafe' ? 'food' : g.shop ? 'shopping' : 'sights');
    out.push({
      name,
      jp: String(g['name:ja'] || g.name || '').trim(),
      city: normalizeWidthAndZh(g['addr:city'] || g['addr:suburb'] || g['addr:quarter'] || '', zh),
      address: normalizeWidthAndZh([g['addr:street'], g['addr:housenumber'], g['addr:suburb'], g['addr:city']].filter(Boolean).join(', '), zh),
      categoryLabel: localizePoiType(rawType, cat, lang),
      cat,
      hours: String(g.opening_hours || ''),
      lat,
      lon,
      source: 'OpenStreetMap'
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Parses Google Maps, Apple Maps, and raw "lat, lon" coordinates offline.
 */
export function extractCoordsFromMapUrl(rawInput) {
  const raw = String(rawInput || '').trim();
  const out = { url: raw, lat: NaN, lon: NaN, name: '', address: '', provider: 'unknown', isShort: false };
  if (!raw) return out;

  const rawCoords = raw.match(/^\s*(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})\s*$/);
  if (rawCoords) {
    const lat = Number(rawCoords[1]);
    const lon = Number(rawCoords[2]);
    if (isValidCoord(lat, lon)) {
      out.lat = Number(lat.toFixed(6));
      out.lon = Number(lon.toFixed(6));
      out.provider = 'coords';
      return out;
    }
  }

  let u = null;
  try { u = new URL(raw); } catch {}
  const host = u ? u.hostname.toLowerCase() : '';
  if (host === 'maps.apple.com') out.provider = 'apple';
  else if (host.includes('google') || host === 'goo.gl' || host === 'g.co' || host === 'maps.app.goo.gl') out.provider = 'google';

  const llParam = u ? (u.searchParams.get('ll') || u.searchParams.get('sll') || '') : '';
  const m = raw.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)
    || raw.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
    || llParam.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/)
    || raw.match(/[?&](?:q|query|ll|destination|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i);

  if (m) {
    const lat = Number(m[1]);
    const lon = Number(m[2]);
    if (isValidCoord(lat, lon)) {
      out.lat = Number(lat.toFixed(6));
      out.lon = Number(lon.toFixed(6));
    }
  }

  const p = raw.match(/\/place\/([^/@?]+)/);
  if (p) {
    try { out.name = decodeURIComponent(p[1].replace(/\+/g, ' ')).trim(); } catch {}
  }
  if (!out.name && u) {
    const q = u.searchParams.get('q') || u.searchParams.get('name') || u.searchParams.get('query') || '';
    if (q && !/^\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*$/.test(q)) {
      out.name = q.trim().slice(0, 120);
    }
  }
  if (u) {
    const addr = u.searchParams.get('address') || '';
    if (addr) out.address = addr.trim().slice(0, 200);
  }
  out.isShort = !isValidCoord(out.lat, out.lon)
    && /(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/(?:kgs|maps)|xhslink\.com)/i.test(raw);
  return out;
}

/**
 * Resolves Google/Apple Maps share links & mobile short links into coordinates + place metadata.
 * Tier 1: offline URL parse -> Tier 2: native iOS TripShareIntake -> Tier 3: Cloudflare Edge /api/geo/resolve-link.
 */
export async function resolveMapLink(rawUrl, opts = {}) {
  const parsed = extractCoordsFromMapUrl(rawUrl);
  if (isValidCoord(parsed.lat, parsed.lon)) {
    return { ok: true, ...parsed, finalUrl: parsed.url, via: 'offline' };
  }
  if (!/^https?:\/\//i.test(parsed.url)) {
    return { ok: false, ...parsed, via: 'invalid' };
  }

  // Native iOS ShareExtensionPlugin can follow short links without CORS limits
  if (typeof window !== 'undefined' && window.__tpShareIntake?.resolveShortUrl) {
    try {
      const nativeRes = await window.__tpShareIntake.resolveShortUrl(parsed.url);
      if (nativeRes?.finalUrl) {
        const after = extractCoordsFromMapUrl(nativeRes.finalUrl);
        return {
          ok: isValidCoord(after.lat, after.lon) || Boolean(after.name),
          ...after,
          name: after.name || parsed.name,
          address: after.address || parsed.address,
          finalUrl: nativeRes.finalUrl,
          via: 'ios-native'
        };
      }
    } catch {}
  }

  const workerBase = getWorkerBaseUrl();
  if (workerBase) {
    try {
      const qs = new URLSearchParams({ url: parsed.url });
      const res = await fetch(`${workerBase}/api/geo/resolve-link?${qs.toString()}`, { signal: opts.signal });
      if (res.ok) {
        const j = await res.json();
        return {
          ok: isValidCoord(j.lat, j.lon) || Boolean(j.name),
          url: parsed.url,
          finalUrl: j.finalUrl || parsed.url,
          lat: Number.isFinite(Number(j.lat)) ? Number(j.lat) : NaN,
          lon: Number.isFinite(Number(j.lon)) ? Number(j.lon) : NaN,
          name: j.name || parsed.name || '',
          address: j.address || parsed.address || '',
          provider: j.provider || parsed.provider,
          isShort: parsed.isShort,
          via: 'worker'
        };
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
    }
  }

  return { ok: false, ...parsed, via: 'unavailable' };
}

/**
 * GPS + context-aware place search with hard per-provider timeouts:
 * 1) Native iOS MapKit ($0) -> 2) Cloudflare Edge (/api/geo/search)
 * -> 3) ArcGIS World GeocodeServer (zh-HK/en + JP kanji fallback)
 * -> 4) Open-Meteo -> 5) Photon (4s) -> 6) Nominatim (4s).
 */
export async function searchPlaces(query, context = {}) {
  const q = String(query || '').trim().slice(0, 120);
  if (!q) return [];
  const { signal, lang = isZhLang() ? 'zh' : 'en', limit = 10, trip: tr, dayId } = context;
  const anchorCtx = tr ? computeAnchorContext(tr, dayId) : {};
  const userPos = context.userPos || getLastUserLocation();
  const prevStop = context.prevStop || anchorCtx.prevStop || null;
  const dayCentroid = context.dayCentroid || anchorCtx.dayCentroid || null;
  const tripCentroid = context.tripCentroid || anchorCtx.tripCentroid || null;
  const bias = userPos || prevStop || dayCentroid || tripCentroid || null;

  let raw = [];
  if (typeof window !== 'undefined' && window.__tpMapKitSearch?.isAvailable?.()) {
    try {
      raw = await window.__tpMapKitSearch.searchPlaces({
        query: q,
        lat: bias?.lat,
        lon: bias?.lon,
        limit
      });
    } catch {}
  }

  const workerBase = getWorkerBaseUrl();
  if (!raw.length && workerBase) {
    const { signal: bSig, cleanup } = makeBoundedSignal(signal, 5500);
    try {
      const qs = new URLSearchParams({ q, limit: String(Math.min(20, Math.max(1, limit))) });
      if (lang === 'zh' || lang === 'ja' || lang === 'en') qs.set('lang', lang);
      if (bias && isValidCoord(bias.lat, bias.lon)) {
        qs.set('lat', String(roundCoord(bias.lat, 3)));
        qs.set('lon', String(roundCoord(bias.lon, 3)));
      }
      const res = await fetch(`${workerBase}/api/geo/search?${qs.toString()}`, { signal: bSig });
      if (res.ok) {
        const j = await res.json();
        if (Array.isArray(j.results)) raw = j.results;
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    } finally {
      cleanup();
    }
  }

  if (!raw.length) {
    raw = await queryArcgisSearch(q, { bias, lang, limit, signal });
  }

  if (!raw.length) {
    raw = await queryOpenMeteoSearch(q, { lang, limit, signal });
  }

  if (!raw.length) {
    const { signal: bSig, cleanup } = makeBoundedSignal(signal, 4000);
    try {
      const qs = new URLSearchParams({ q, limit: String(Math.min(12, Math.max(1, limit))) });
      if (lang === 'en') qs.set('lang', 'en');
      if (bias && isValidCoord(bias.lat, bias.lon)) {
        qs.set('lat', String(roundCoord(bias.lat, 3)));
        qs.set('lon', String(roundCoord(bias.lon, 3)));
      }
      const res = await fetch(`https://photon.komoot.io/api?${qs.toString()}`, { signal: bSig });
      if (res.ok) raw = normalizePhotonFeatures(await res.json());
    } catch (err) {
      if (signal?.aborted) throw err;
    } finally {
      cleanup();
    }
  }

  if (!raw.length) {
    const { signal: bSig, cleanup } = makeBoundedSignal(signal, 4000);
    try {
      const accept = isZhLang(lang) ? 'zh-HK,zh-TW,ja,en' : 'en,ja';
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=${encodeURIComponent(accept)}&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, { signal: bSig, headers: { Accept: 'application/json' } });
      if (res.ok) {
        const arr = await res.json();
        raw = (arr || []).flatMap((h) => {
          const lat = Number(h.lat);
          const lon = Number(h.lon);
          if (!isValidCoord(lat, lon)) return [];
          const name = String(h.name || String(h.display_name || '').split(',')[0] || '').trim();
          return name ? [{ name, jp: '', city: '', address: String(h.display_name || ''), label: String(h.display_name || name), lat, lon, source: 'Nominatim' }] : [];
        });
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    } finally {
      cleanup();
    }
  }

  return rankCandidates(raw, { query: q, userPos, prevStop, dayCentroid, tripCentroid, lang });
}

async function queryDirectOverpass(lat, lon, radiusM, category, limit, signal, lang) {
  const selectors = DIRECT_OVERPASS_SELECTORS[category] || DIRECT_OVERPASS_SELECTORS.any;
  const ql = `[out:json][timeout:6];(${selectors.map((s) => `nwr${s}(around:${radiusM},${lat.toFixed(4)},${lon.toFixed(4)});`).join('')});out center ${Math.min(48, limit * 2)};`;
  for (const endpoint of OVERPASS_CLIENT_ENDPOINTS) {
    const { signal: bSig, cleanup } = makeBoundedSignal(signal, 6000);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ data: ql }),
        signal: bSig
      });
      if (!res.ok) continue;
      const rows = normalizeOverpassClient(await res.json(), limit, lang);
      if (rows.length) return rows;
    } catch (err) {
      if (signal?.aborted) throw err;
    } finally {
      cleanup();
    }
  }
  return [];
}

/**
 * Nearby POI search with strict timeouts (never hangs on dead upstreams):
 * 1) Native iOS MapKit ($0) -> 2) Cloudflare Edge (/api/geo/nearby)
 * -> 3) ArcGIS World GeocodeServer Nearby POI (zh-HK/en, <300ms worldwide)
 * -> 4) Overpass mirror fallback if ArcGIS returns empty.
 */
export async function findNearby(lat, lon, opts = {}) {
  if (!isValidCoord(lat, lon)) return [];
  const {
    radiusM = 2000,
    category = 'any',
    limit = 20,
    signal,
    trip: tr,
    dayId,
    lang = isZhLang() ? 'zh' : 'en'
  } = opts;
  const rLat = roundCoord(lat, 3);
  const rLon = roundCoord(lon, 3);
  const clampedR = Math.max(200, Math.min(12000, Math.round(Number(radiusM) || 2000)));
  const workerBase = getWorkerBaseUrl();
  let rows = [];

  if (typeof window !== 'undefined' && window.__tpMapKitSearch?.isAvailable?.()) {
    try {
      rows = await window.__tpMapKitSearch.findNearby({
        lat,
        lon,
        radiusM: clampedR,
        category,
        query: opts.query || '',
        limit
      });
    } catch {}
  }

  if (!rows.length && workerBase) {
    const { signal: bSig, cleanup } = makeBoundedSignal(signal, 6000);
    try {
      const qs = new URLSearchParams({
        lat: String(rLat),
        lon: String(rLon),
        radius: String(clampedR),
        category: String(category || 'any'),
        lang: isZhLang(lang) ? 'zh' : 'en',
        limit: String(Math.max(1, Math.min(20, limit)))
      });
      if (opts.query && String(opts.query).trim()) qs.set('q', String(opts.query).trim().slice(0, 80));
      if (opts.openNow) qs.set('openNow', '1');
      if (opts.rank === 'distance' || opts.rank === 'popularity') qs.set('rank', opts.rank);
      const res = await fetch(`${workerBase}/api/geo/nearby?${qs.toString()}`, { signal: bSig });
      if (res.ok) {
        const j = await res.json();
        if (Array.isArray(j.results)) rows = j.results;
      }
    } catch (err) {
      if (signal?.aborted) throw err;
    } finally {
      cleanup();
    }
  }

  if (!rows.length) {
    rows = await queryArcgisNearby(lat, lon, { radiusM: clampedR, category, limit, lang, signal });
    if (!rows.length && clampedR < 3500) {
      rows = await queryArcgisNearby(lat, lon, { radiusM: 4000, category, limit, lang, signal });
    }
  }

  if (!rows.length) {
    rows = await queryDirectOverpass(rLat, rLon, clampedR, category, limit, signal, lang)
      .catch((err) => { if (signal?.aborted) throw err; return []; });
  }

  rows = (rows || [])
    .filter((r) => r && r.name && !isIrrelevantTravelPoi(r.rawType || r.type || '', r.name))
    .map((r) => ({
      ...r,
      name: localizePoiName(r.name, lang),
      city: normalizeWidthAndZh(r.city || '', isZhLang(lang)),
      address: normalizeWidthAndZh(r.address || '', isZhLang(lang)),
      categoryLabel: r.categoryLabel || localizePoiType(r.rawType || r.type || '', r.cat || (category === 'food' ? 'food' : category === 'shopping' || category === 'pharmacy' ? 'shopping' : 'sights'), lang)
    }));

  const anchorCtx = tr ? computeAnchorContext(tr, dayId) : {};
  return rankCandidates(rows, {
    userPos: opts.userPos || getLastUserLocation() || { lat, lon },
    prevStop: opts.prevStop || anchorCtx.prevStop,
    dayCentroid: opts.dayCentroid || anchorCtx.dayCentroid,
    tripCentroid: opts.tripCentroid || anchorCtx.tripCentroid,
    lang
  });
}

/**
 * Interactive one-handed Pin Confirmation Harness.
 * Shows distance, address, confidence badge, editable name/category, and draggable MapLibre GL preview pin.
 * 100% XSS-safe DOM creation (zero innerHTML).
 */
export function openPinConfirmHarness(candidate, opts = {}) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(candidate || null);
      return;
    }

    const existing = document.getElementById('tp-pin-confirm-overlay');
    if (existing) existing.remove();

    const state = {
      name: String(candidate?.name || '').trim(),
      jp: String(candidate?.jp || '').trim(),
      city: String(candidate?.city || '').trim(),
      address: String(candidate?.address || candidate?.label || '').trim(),
      cat: String(candidate?.cat || opts.defaultCat || 'sights'),
      lat: Number(candidate?.lat),
      lon: Number(candidate?.lon),
      confidence: candidate?.confidence || 'medium',
      score: Number(candidate?.score) || 70,
      reason: String(candidate?.reason || ''),
      hours: String(candidate?.hours || ''),
      link: safeHttpUrl(candidate?.link || '')
    };

    const overlay = document.createElement('div');
    overlay.id = 'tp-pin-confirm-overlay';
    overlay.className = 'tp-pin-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Confirm map pin');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2200;background:var(--backdrop-scrim,rgba(15,23,42,.52));display:flex;align-items:flex-end;justify-content:center;padding:0;';

    const card = document.createElement('div');
    card.className = 'tp-pin-sheet';
    card.style.cssText = 'width:100%;max-width:460px;background:var(--surface,#fff);color:var(--ink,#111827);border-radius:26px 26px 0 0;padding:12px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:var(--shadow-sheet,0 -12px 40px rgba(0,0,0,.22));max-height:88dvh;overflow-y:auto;';

    const grab = document.createElement('div');
    grab.style.cssText = 'width:38px;height:4px;border-radius:999px;background:var(--line-strong,rgba(100,116,139,.35));margin:0 auto 10px;';

    const isZh = document.documentElement.lang.startsWith('zh') || (() => { try { return localStorage.getItem('trip-lang') === 'zh'; } catch { return false; } })();
    const header = document.createElement('div');
    header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;';
    const title = document.createElement('h3');
    title.textContent = isZh ? '確認地點位置' : 'Confirm Pin Location';
    title.style.cssText = 'margin:0;font-size:17px;font-weight:700;letter-spacing:-.01em;';

    const badge = document.createElement('span');
    const confColors = {
      high: 'background:var(--pos-tint,#dcfce7);color:var(--pos,#166534);',
      medium: 'background:var(--warn-tint,#fef9c3);color:var(--warn,#854d0e);',
      low: 'background:var(--neg-tint,#fee2e2);color:var(--neg,#991b1b);'
    };
    badge.style.cssText = `font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;font-variant-numeric:tabular-nums;${confColors[state.confidence] || confColors.medium}`;
    badge.textContent = state.confidence === 'high'
      ? `${isZh ? '高準確度' : 'High match'} · ${state.score}%`
      : state.confidence === 'medium'
        ? `${isZh ? '請確認圖釘' : 'Verify pin'} · ${state.score}%`
        : `${isZh ? '低信心度' : 'Low confidence'} · ${state.score}%`;
    header.append(title, badge);

    // Interactive mini MapLibre preview
    const mapBox = document.createElement('div');
    mapBox.style.cssText = 'width:100%;height:176px;border-radius:14px;overflow:hidden;background:var(--surface-2,#e2e8f0);position:relative;margin-bottom:10px;border:1px solid var(--line,rgba(15,23,42,.08));';

    const coordPill = document.createElement('div');
    coordPill.style.cssText = 'position:absolute;left:8px;bottom:8px;z-index:2;background:rgba(15,23,42,.82);color:#fff;font-size:12px;padding:4px 8px;border-radius:8px;font-variant-numeric:tabular-nums;pointer-events:none;';
    const updateCoordPill = () => {
      coordPill.textContent = isValidCoord(state.lat, state.lon)
        ? `${state.lat.toFixed(5)}, ${state.lon.toFixed(5)} · ${isZh ? '拖曳圖釘微調位置' : 'Drag pin to fine-tune'}`
        : (isZh ? '未有位置' : 'No coordinates set');
    };
    updateCoordPill();
    mapBox.append(coordPill);

    const metaWrap = document.createElement('div');
    metaWrap.style.cssText = 'display:grid;gap:8px;margin-bottom:14px;';

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.value = state.name;
    nameInput.maxLength = 160;
    nameInput.setAttribute('aria-label', isZh ? '地點名稱' : 'Place name');
    nameInput.placeholder = isZh ? '地點名稱' : 'Place name';
    nameInput.style.cssText = 'width:100%;min-height:44px;padding:10px 12px;border-radius:12px;border:1px solid var(--line-strong,rgba(15,23,42,.16));background:var(--surface,#fff);color:var(--ink,#111827);font-size:16px;font-weight:600;box-sizing:border-box;';

    const addrLine = document.createElement('p');
    addrLine.style.cssText = 'margin:0;font-size:13px;color:var(--muted,#52606d);line-height:1.4;';
    addrLine.textContent = state.address || state.city || (isZh ? '已驗證地圖座標' : 'Verified map coordinate');

    const distLine = document.createElement('p');
    distLine.style.cssText = 'margin:0;font-size:13px;font-weight:600;color:var(--accent-vivid,#0e7490);font-variant-numeric:tabular-nums;';
    distLine.textContent = state.reason || (candidate?.distanceKm != null ? `${formatDistance(candidate.distanceKm)} ${isZh ? '距離' : 'away'}` : (isZh ? '準備標記' : 'Ready to pin'));

    metaWrap.append(nameInput, addrLine, distLine);

    const foot = document.createElement('div');
    foot.style.cssText = 'display:grid;grid-template-columns:1fr 1.6fr;gap:10px;';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = isZh ? '取消' : 'Cancel';
    cancelBtn.style.cssText = 'min-height:48px;border-radius:14px;border:1px solid var(--line-strong,rgba(15,23,42,.15));background:var(--surface-2,transparent);color:var(--ink,inherit);font-size:15px;font-weight:600;';

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.textContent = opts.confirmLabel || (isZh ? '確認圖釘' : 'Confirm Pin');
    confirmBtn.style.cssText = 'min-height:48px;border-radius:14px;border:0;background:var(--accent,#183a63);color:var(--accent-ink,#fff);font-size:15px;font-weight:700;';

    foot.append(cancelBtn, confirmBtn);
    card.append(grab, header, mapBox, metaWrap, foot);
    overlay.append(card);
    document.body.append(overlay);

    let miniMap = null;
    const cleanup = (val) => {
      try { miniMap?.remove(); } catch {}
      miniMap = null;
      overlay.remove();
      resolve(val);
    };

    cancelBtn.addEventListener('click', () => cleanup(null));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) cleanup(null); });
    confirmBtn.addEventListener('click', () => {
      const trimmed = nameInput.value.trim();
      if (!trimmed) { nameInput.focus(); return; }
      cleanup({ ...state, name: trimmed });
    });

    // Mount lightweight MapLibre GL mini-map with draggable confirmation marker
    if (typeof window !== 'undefined' && window.maplibregl && isValidCoord(state.lat, state.lon)) {
      const isDark = Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
      try {
        miniMap = new window.maplibregl.Map({
          container: mapBox,
          style: isDark ? 'https://tiles.openfreemap.org/styles/dark' : 'https://tiles.openfreemap.org/styles/positron',
          center: [state.lon, state.lat],
          zoom: 15.2,
          attributionControl: false,
          dragRotate: false,
          touchPitch: false
        });
        const marker = new window.maplibregl.Marker({ color: '#0a7a5c', draggable: true })
          .setLngLat([state.lon, state.lat])
          .addTo(miniMap);
        marker.on('dragend', () => {
          const ll = marker.getLngLat();
          state.lat = Number(ll.lat.toFixed(6));
          state.lon = Number(ll.lng.toFixed(6));
          state.confidence = 'high';
          state.score = 99;
          badge.textContent = isZh ? '手動標記 · 99%' : 'Pinned manually · 99%';
          badge.style.cssText = 'font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;background:#dcfce7;color:#166534;';
          updateCoordPill();
        });
      } catch {
        // Headless/offline fallback keeps clean coordinate pill
      }
    }
  });
}

if (typeof window !== 'undefined') {
  window.__tpGeoEngine = {
    searchPlaces,
    findNearby,
    rankCandidates,
    computeAnchorContext,
    openPinConfirmHarness,
    requestUserLocation,
    getLastUserLocation,
    extractCoordsFromMapUrl,
    resolveMapLink,
    haversineKm,
    formatDistance,
    roundCoord
  };
}
