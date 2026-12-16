/**
 * Pure, unit-tested Bilingual Itinerary Import, Smart Pin Extractor & 3-Tier Diff Engine.
 * Supports:
 *  - New Google-Sheets-first 1-tab Itinerary layout (Row 1 headers, Row 2 totals, Map Link, auto Map Preview, hidden _id)
 *  - Legacy 16-column Row-5 Input / CSV templates (EN & ZH)
 *  - Pasted Google Sheets TSV, CSV, and free-form Notes lines
 *  - Exact pin coordinate extraction (!3d!4d > Apple ?ll= > ?q=lat,lon > raw coords > @lat,lon fallback)
 *  - Short-link detection (maps.app.goo.gl, goo.gl/maps, maps.apple/p) for async resolution
 *  - 3-Tier Diff Reconciliation (_id exact match + duplicate-ID guard + safe fuzzy suggestion + appNewer conflict guard)
 */

export const ITIN_CAT_ZH = {
  flight: '航班',
  train: '鐵路 / 新幹線',
  transfer: '交通接駁',
  base: '住宿',
  food: '餐飲',
  sights: '景點',
  activity: '活動 / 門票',
  shopping: '購物',
  fashion: '服飾 / 美妝',
  pokemon: '動漫 / 卡牌',
  slowpoke: '主題巡禮',
  free: '自由 / 放鬆',
  other: '其他'
};

export const ITIN_CAT_EN = {
  flight: 'Flight',
  train: 'Train',
  transfer: 'Transfer',
  base: 'Hotel & stay',
  food: 'Food & drink',
  sights: 'Sights & culture',
  activity: 'Activity & tour',
  shopping: 'Shopping',
  fashion: 'Fashion & cosmetics',
  pokemon: 'Hobby & collectibles',
  slowpoke: 'Special interest',
  free: 'Free time',
  other: 'Other'
};

const CAT_ALIASES = {
  flight: 'flight', flights: 'flight', plane: 'flight', air: 'flight', airport: 'flight',
  '航班': 'flight', '飛機': 'flight', '飞机': 'flight', '機票': 'flight', '機場': 'flight', '机场': 'flight',
  train: 'train', rail: 'train', railway: 'train', shinkansen: 'train', jr: 'train',
  '鐵路': 'train', '鐵路 / 新幹線': 'train', '新幹線': 'train', '火車': 'train', '電車': 'train', '車站': 'train',
  transfer: 'transfer', transit: 'transfer', transport: 'transfer', travel: 'transfer', bus: 'transfer', taxi: 'transfer', metro: 'transfer', ferry: 'transfer',
  '交通': 'transfer', '交通接駁': 'transfer', '接駁': 'transfer', '巴士': 'transfer', '搭車': 'transfer', '移動': 'transfer',
  base: 'base', stay: 'base', hotel: 'base', 'hotel & stay': 'base', lodging: 'base', accommodation: 'base', airbnb: 'base', ryokan: 'base', checkin: 'base', 'check-in': 'base',
  '住宿': 'base', '酒店': 'base', '飯店': 'base', '饭店': 'base', '民宿': 'base', '溫泉旅館': 'base',
  food: 'food', 'food & drink': 'food', eat: 'food', dining: 'food', restaurant: 'food', meal: 'food', lunch: 'food', dinner: 'food', breakfast: 'food', cafe: 'food', coffee: 'food', ramen: 'food', sushi: 'food',
  '餐飲': 'food', '餐饮': 'food', '美食': 'food', '食': 'food', '吃': 'food', '餐廳': 'food', '餐厅': 'food', '飲食': 'food', '拉麵': 'food', '燒肉': 'food', '咖啡': 'food',
  sights: 'sights', 'sights & culture': 'sights', sight: 'sights', sightseeing: 'sights', attraction: 'sights', attractions: 'sights', temple: 'sights', shrine: 'sights', museum: 'sights', park: 'sights',
  '景點': 'sights', '景点': 'sights', '觀光': 'sights', '观光': 'sights', '寺廟': 'sights', '神社': 'sights',
  activity: 'activity', 'activity & tour': 'activity', activities: 'activity', tour: 'activity', tours: 'activity', ticket: 'activity', tickets: 'activity', event: 'activity', show: 'activity', onsen: 'activity', spa: 'activity',
  '活動': 'activity', '活動 / 門票': 'activity', '門票': 'activity', '體驗': 'activity', '玩樂': 'activity', '溫泉': 'activity',
  shopping: 'shopping', shop: 'shopping', store: 'shopping', mall: 'shopping', market: 'shopping', souvenir: 'shopping',
  '購物': 'shopping', '购物': 'shopping', '商店': 'shopping', '逛街': 'shopping', '買嘢': 'shopping', '手信': 'shopping', '藥妝': 'shopping',
  fashion: 'fashion', 'fashion & cosmetics': 'fashion', cosmetics: 'fashion', beauty: 'fashion',
  '服飾 / 美妝': 'fashion', '時裝': 'fashion', '美妝': 'fashion',
  pokemon: 'pokemon', 'hobby & collectibles': 'pokemon', hobby: 'pokemon', collectibles: 'pokemon', cards: 'pokemon', anime: 'pokemon',
  '動漫 / 卡牌': 'pokemon', '寶可夢': 'pokemon', '動漫': 'pokemon', '卡牌': 'pokemon',
  slowpoke: 'slowpoke', 'special interest': 'slowpoke', theme: 'slowpoke',
  '主題巡禮': 'slowpoke', '呆呆獸': 'slowpoke',
  free: 'free', 'free time': 'free', relax: 'free', rest: 'free', walk: 'free',
  '自由 / 放鬆': 'free', '放鬆': 'free', '放松': 'free', '自由': 'free', '休息': 'free', '散步': 'free',
  other: 'other', misc: 'other',
  '其他': 'other'
};

const HEADER_ALIASES = {
  '_id': 'Id', '_tp_id': 'Id', 'id': 'Id', '編號': 'Id',
  'day': 'Day', 'day #': 'Day', '日數': 'Day', '日数': 'Day', '天數': 'Day', '天数': 'Day', '第幾天': 'Day', '第几天': 'Day',
  'date': 'Date', '日期': 'Date',
  'time': 'Time', '時間': 'Time', '时间': 'Time',
  'stop': 'Title', 'title': 'Title', 'activity': 'Title', 'name': 'Title', 'place': 'Title', 'item': 'Title',
  '行程': 'Title', '景點': 'Title', '景点': 'Title', '活動': 'Title', '活动': 'Title', '名稱': 'Title', '名称': 'Title',
  'location': 'Location', 'map place': 'Location', 'address': 'Location', 'venue': 'Location',
  '地點': 'Location', '地点': 'Location', '位置': 'Location', '地址': 'Location', '地圖地點': 'Location',
  'map link': 'MapLink', 'location link': 'MapLink', 'gmaps': 'MapLink', 'google maps': 'MapLink', 'map url': 'MapLink', 'maps': 'MapLink',
  '地圖連結': 'MapLink', '地图链接': 'MapLink', '地點連結': 'MapLink', '地圖': 'MapLink',
  'type': 'Category', 'category': 'Category', 'cat': 'Category', '類別': 'Category', '类别': 'Category', '分類': 'Category', '類型': 'Category',
  'notes': 'Notes', 'note': 'Notes', 'memo': 'Notes', 'remark': 'Notes', '備註': 'Notes', '备注': 'Notes', '筆記': 'Notes',
  'coordinates': 'Coords', 'coords': 'Coords', '座標': 'Coords', '坐标': 'Coords', '經緯度': 'Coords',
  'lat': 'Lat', 'latitude': 'Lat', '緯度': 'Lat',
  'lon': 'Lon', 'lng': 'Lon', 'longitude': 'Lon', '經度': 'Lon',
  'hours': 'Hours', '營業時間': 'Hours',
  'website': 'Link', 'link': 'Link', 'url': 'Link', '網站': 'Link', '網址': 'Link',
  'day title': 'DayTitle', '當日標題': 'DayTitle', '行程標題': 'DayTitle',
  'area': 'Area', '地區': 'Area', '區域': 'Area',
  'tag 1': 'Tag1', 'tag1': 'Tag1', '標籤 1': 'Tag1', '標籤1': 'Tag1',
  'tag 2': 'Tag2', 'tag2': 'Tag2', '標籤 2': 'Tag2', '標籤2': 'Tag2',
  'tag 3': 'Tag3', 'tag3': 'Tag3', '標籤 3': 'Tag3', '標籤3': 'Tag3',
  'map preview': 'Preview', '地圖預覽': 'Preview', '地图预览': 'Preview'
};

function unguard(x) {
  const s = String(x ?? '').trim();
  return /^'[=+\-@]/.test(s) ? s.slice(1) : s;
}

export function normalizeItinHeader(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const low = s.toLowerCase().replace(/\s+/g, ' ');
  if (HEADER_ALIASES[low]) return HEADER_ALIASES[low];
  const stripped = low.replace(/\s*[([（【][^)\]）】]*[)\]）】]\s*/g, '').trim();
  if (HEADER_ALIASES[stripped]) return HEADER_ALIASES[stripped];
  for (const part of stripped.split(/\s+/)) {
    if (HEADER_ALIASES[part]) return HEADER_ALIASES[part];
  }
  if (/^地圖預覽|^map\s*preview/.test(stripped)) return 'Preview';
  return '';
}

export function guessItinCategory(rawCat, title = '', location = '', note = '') {
  const s = String(rawCat || '').trim();
  if (s) {
    const hit = CAT_ALIASES[s.toLowerCase()];
    if (hit) return hit;
  }
  const blob = `${title} ${location} ${note}`.toLowerCase();
  if (/(?:flight|boarding|airline|airport|narita|haneda|kansai|航班|機場|登機)/i.test(blob)) return 'flight';
  if (/(?:shinkansen|train|railway|\bjr\b|haruka|新幹線|鐵路|電車|火車|車站)/i.test(blob)) return 'train';
  if (/(?:bus|metro|subway|taxi|transfer|ferry|巴士|搭車|接駁|地鐵)/i.test(blob)) return 'transfer';
  if (/(?:hotel|ryokan|airbnb|check.?in|check.?out|inn|hostel|酒店|飯店|民宿|旅館|入住|退房)/i.test(blob)) return 'base';
  if (/(?:ramen|sushi|izakaya|yakiniku|cafe|coffee|bakery|restaurant|lunch|dinner|breakfast|brunch|bar|拉麵|壽司|燒肉|居酒屋|餐廳|咖啡|美食|早餐|午餐|晚餐|甜品|市場)/i.test(blob)) return 'food';
  if (/(?:shop|mall|donki|uniqlo|beams|parco|outlet|market|store|drugstore|購物|逛街|百貨|藥妝|手信|唐吉訶德)/i.test(blob)) return 'shopping';
  if (/(?:onsen|spa|tour|ticket|show|theme park|aquarium|溫泉|門票|體驗|遊園地)/i.test(blob)) return 'activity';
  if (/(?:free time|relax|rest|自由|休息|散步)/i.test(blob)) return 'free';
  return 'sights';
}

export function isShortMapUrl(url) {
  const u = String(url || '').trim();
  return /^https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.page|maps\.apple\/p)\//i.test(u);
}

/**
 * Extract coordinates from a Google Maps / Apple Maps / OSM URL or raw "lat, lon" string.
 * Priority:
 *  1. Exact Google pin `!3d<lat>!4d<lon>` (NOT camera center `@lat,lon`)
 *  2. Apple Maps `?ll=<lat>,<lon>` or `&ll=`
 *  3. Query param `?q=<lat>,<lon>` or `?query=<lat>,<lon>` or `destination=<lat>,<lon>`
 *  4. OSM `mlat=...&mlon=...` or `#map=Z/lat/lon`
 *  5. Raw "lat, lon" text
 *  6. Fallback: Google camera viewport `@<lat>,<lon>` (marked `approx: true`)
 */
export function extractPinCoords(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  const valid = (lat, lon, approx = false) => {
    const la = Number(lat), lo = Number(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) return null;
    if (Math.abs(la) > 90 || Math.abs(lo) > 180 || (la === 0 && lo === 0)) return null;
    return { lat: +la.toFixed(6), lon: +lo.toFixed(6), approx };
  };

  // 1. Exact Google Maps place pin (!3dLAT!4dLON — take last occurrence when multiple pins appear in directions)
  const d3 = [...s.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g)];
  if (d3.length) {
    const last = d3[d3.length - 1];
    const ok = valid(last[1], last[2], false);
    if (ok) return ok;
  }

  // 2. Apple Maps ll=lat,lon
  let m = /[?&](?:ll|sll|coordinate)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/i.exec(s);
  if (m) { const ok = valid(m[1], m[2], false); if (ok) return ok; }

  // 3. ?q=lat,lon or ?query=lat,lon or destination=lat,lon
  m = /[?&](?:q|query|destination|daddr)=(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)/i.exec(s);
  if (m) { const ok = valid(m[1], m[2], false); if (ok) return ok; }

  // 4. OSM mlat/mlon or #map=Z/lat/lon
  m = /mlat=(-?\d+(?:\.\d+)?)&mlon=(-?\d+(?:\.\d+)?)/i.exec(s);
  if (m) { const ok = valid(m[1], m[2], false); if (ok) return ok; }
  m = /#map=\d+\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/i.exec(s);
  if (m) { const ok = valid(m[1], m[2], false); if (ok) return ok; }

  // 5. Raw "lat, lon"
  m = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec(s);
  if (m) { const ok = valid(m[1], m[2], false); if (ok) return ok; }

  // 6. Fallback: Google Maps viewport @lat,lon
  m = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(s);
  if (m) { const ok = valid(m[1], m[2], true); if (ok) return ok; }

  return null;
}

export function normalizeItinTime(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  let m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(s);
  if (m && +m[1] < 24 && +m[2] < 60) return `${m[1].padStart(2, '0')}:${m[2]}`;
  m = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i.exec(s);
  if (m) {
    let h = +m[1];
    const min = +(m[2] || 0);
    if (h >= 1 && h <= 12 && min < 60) {
      if (m[3].toLowerCase() === 'pm' && h !== 12) h += 12;
      if (m[3].toLowerCase() === 'am' && h === 12) h = 0;
      return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    }
  }
  return s.slice(0, 24);
}

function parseIsoDate(raw, refYear) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const make = (y, m, d) => {
    const yy = y < 100 ? 2000 + y : y;
    if (m < 1 || m > 12 || d < 1 || d > 31) return '';
    const iso = `${String(yy).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dt = new Date(iso + 'T00:00:00Z');
    return isNaN(dt) || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d ? '' : iso;
  };
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return make(+m[1], +m[2], +m[3]);
  m = /^(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*[日號号]?$/.exec(s);
  if (m) return make(m[1] ? +m[1] : refYear, +m[2], +m[3]);
  return '';
}

function addDaysIso(iso, n) {
  const dt = new Date(iso + 'T00:00:00Z');
  if (isNaN(dt)) return iso;
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}

function tokenSimilarity(a, b) {
  const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  const sa = norm(a), sb = norm(b);
  if (!sa || !sb) return 0;
  if (sa === sb) return 1;
  if (sa.includes(sb) || sb.includes(sa)) return 0.85;
  const ta = new Set(sa.split(/\s+/)), tb = new Set(sb.split(/\s+/));
  let inter = 0;
  ta.forEach(w => { if (tb.has(w)) inter++; });
  return inter / Math.max(ta.size, tb.size);
}

export function isItinSummaryRow(row, at) {
  const day = at('Day') >= 0 ? unguard(row[at('Day')]) : '';
  const title = at('Title') >= 0 ? unguard(row[at('Title')]) : '';
  const id = at('Id') >= 0 ? unguard(row[at('Id')]) : '';
  if (id) return false;
  if (/^(?:total|totals|summary|合計|總計|總覽|总计)$/i.test(day)) return true;
  if (/^\d+\s*(?:個景點|个景点|stops?|places?)$/i.test(title)) return true;
  return false;
}

/**
 * Parse pasted Google Sheets TSV, CSV, or free-form Notes lines into a 2D itinerary grid.
 */
export function parsePastedItineraryText(rawText) {
  const text = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) return [];
  const lines = text.split('\n').map(l => l.trimEnd()).filter(l => l.trim());
  if (!lines.length) return [];

  if (lines[0].includes('\t')) {
    const grid = lines.map(l => l.split('\t').map(c => c.trim()));
    const hasHead = grid[0].some(h => ['Day', 'Date', 'Title', 'Location'].includes(normalizeItinHeader(h)));
    if (hasHead) return grid;
    const cols = ['Day', 'Time', 'Stop', 'Location', 'Map link', 'Notes'].slice(0, Math.max(2, grid[0].length));
    return [cols, ...grid];
  }

  if (lines[0].includes(',')) {
    const first = lines[0].split(',').map(c => c.trim().replace(/^"|"$/g, ''));
    if (first.some(h => ['Day', 'Date', 'Title', 'Location'].includes(normalizeItinHeader(h)))) {
      return lines.map(l => l.split(',').map(c => c.trim().replace(/^"|"$/g, '')));
    }
  }

  // Free-form Notes lines: e.g. "Day 1 10:00 淺草寺 https://maps.app.goo.gl/xxx" or "D2 14:30 Shibuya Sky"
  const grid = [['Day', 'Time', 'Stop', 'Location', 'Map link', 'Notes']];
  let curDay = '1';
  for (const rawLine of lines) {
    let line = rawLine.replace(/^[-*•·]+\s*/, '').trim();
    if (!line) continue;
    // Standalone Day header line: "Day 2 - Shibuya" or "第2天 澀谷"
    const dayHead = /^(?:day\s*|d|第\s*)(\d+)(?:\s*天)?\s*[:：\-—]?\s*$/i.exec(line);
    if (dayHead) { curDay = dayHead[1]; continue; }

    let day = curDay, time = '', link = '';
    const dm = /^(?:day\s*|d|第\s*)(\d+)(?:\s*天)?\s+/i.exec(line);
    if (dm) { day = dm[1]; curDay = day; line = line.slice(dm[0].length).trim(); }
    const tm = /^(\d{1,2}:\d{2}(?:\s*[ap]m)?)\s+/i.exec(line);
    if (tm) { time = tm[1]; line = line.slice(tm[0].length).trim(); }
    const um = /(https?:\/\/\S+)/i.exec(line);
    if (um) { link = um[1]; line = line.replace(um[1], '').trim(); }
    if (!line && !link) continue;
    grid.push([day, time, line || 'Map stop', line, link, '']);
  }
  return grid.length > 1 ? grid : [];
}

/**
 * Build a non-mutating Itinerary Import & 3-Tier Diff Plan.
 * Supports async short-link resolution via `resolveShortLink(url) => { lat, lon, name?, url? }`.
 */
export async function planItineraryImport(tr, grid, opts = {}) {
  const {
    exportedAt = 0,
    startDate = '',
    resolveShortLink = null,
    zh = false
  } = opts;

  if (!Array.isArray(grid) || grid.length < 2) {
    throw new Error(zh ? '檔案內找不到任何行程列。' : 'No itinerary rows found in the file.');
  }

  const rawHead = grid[0].map(h => unguard(h));
  const normHead = rawHead.map(normalizeItinHeader);
  const at = key => normHead.indexOf(key);

  if (at('Title') < 0 && at('Location') < 0) {
    throw new Error(
      zh
        ? '未能識別表頭：至少需要「行程 / Stop」或「地點 / Location」欄位。'
        : 'Header row not recognised: need at least Stop or Location column.'
    );
  }

  const tripDays = (tr.days || []).slice();
  const baseDate = (/^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : '') || tripDays[0]?.date || new Date().toISOString().slice(0, 10);
  const refYear = parseInt(baseDate.slice(0, 4), 10) || new Date().getFullYear();

  // Map existing stops by item.id for Tier-1 diff
  const existingStops = [];
  const existingById = new Map();
  const spotById = new Map((tr.spots || []).map(s => [s.id, s]));
  const spotByName = new Map((tr.spots || []).map(s => [String(s.name || '').trim().toLowerCase(), s]));

  tripDays.forEach((d, di) => {
    (d.items || []).forEach(it => {
      const sp = it.spotId ? spotById.get(it.spotId) : null;
      const entry = { item: it, day: d, dayNum: di + 1, spot: sp };
      existingStops.push(entry);
      if (it.id) existingById.set(it.id, entry);
    });
  });

  const matchedIds = new Set();
  const seenFileIds = new Set();
  const rows = [];
  let lastDayNum = 1;

  for (let k = 0; k < grid.length - 1; k++) {
    const r = grid[k + 1];
    const line = k + 2;
    if (!Array.isArray(r) || r.every(c => !unguard(c))) continue;
    if (k === 0 && isItinSummaryRow(r, at)) continue;

    const v = key => (at(key) < 0 ? '' : unguard(r[at(key)]));
    const rawId = v('Id');
    const title = (v('Title') || v('Location')).slice(0, 160);
    const location = (v('Location') || v('Title')).slice(0, 160);
    if (!title && !location) continue;

    const rawDay = v('Day'), rawDate = v('Date');
    let dayNum = lastDayNum;
    let isoDate = '';
    if (rawDate) {
      const parsed = parseIsoDate(rawDate, refYear);
      if (parsed) {
        isoDate = parsed;
        const foundIdx = tripDays.findIndex(d => d.date === parsed);
        if (foundIdx >= 0) dayNum = foundIdx + 1;
      }
    }
    if (rawDay) {
      const dm = /(\d+)/.exec(rawDay);
      if (dm) {
        const n = parseInt(dm[1], 10);
        if (n >= 1 && n <= 90) dayNum = n;
      }
    }
    lastDayNum = dayNum;
    if (!isoDate) {
      isoDate = tripDays[dayNum - 1]?.date || addDaysIso(baseDate, dayNum - 1);
    }

    const time = normalizeItinTime(v('Time'));
    const rawLink = v('MapLink');
    const link = /^https?:\/\//i.test(rawLink) ? rawLink.slice(0, 800) : '';
    const tags = [v('Tag1'), v('Tag2'), v('Tag3')].filter(Boolean);
    const baseNote = v('Notes').slice(0, 1400);
    const note = [baseNote, ...tags.map(tg => `[${tg}]`)].filter(Boolean).join(' ').trim();
    const cat = guessItinCategory(v('Category'), title, location, note);
    const hours = v('Hours').slice(0, 120);
    const website = /^https?:\/\//i.test(v('Link')) ? v('Link').slice(0, 500) : '';

    // 3-Stage Pin Coordinate Resolution
    const notes = [];
    let coords = null;
    let pinStatus = 'unpinned';

    // Stage A: Explicit Lat/Lon or Coordinates column
    const rawLat = v('Lat'), rawLon = v('Lon'), rawCoords = v('Coords');
    if (rawLat && rawLon) coords = extractPinCoords(`${rawLat}, ${rawLon}`);
    else if (rawCoords) coords = extractPinCoords(rawCoords);

    // Stage B: Extract directly from pasted Map Link (!3d!4d > Apple ?ll= > ?q= > @viewport)
    if (!coords && link) {
      coords = extractPinCoords(link);
      if (coords) {
        pinStatus = 'exact';
        if (coords.approx) notes.push(zh ? '使用地圖連結中心座標' : 'Using map URL center coords');
      } else if (isShortMapUrl(link) && typeof resolveShortLink === 'function') {
        try {
          const resolved = await resolveShortLink(link);
          if (resolved && Number.isFinite(resolved.lat) && Number.isFinite(resolved.lon)) {
            coords = { lat: +Number(resolved.lat).toFixed(6), lon: +Number(resolved.lon).toFixed(6), approx: false };
            pinStatus = 'resolved';
            notes.push(zh ? '已自動展開短連結座標' : 'Expanded short map link');
          }
        } catch {
          notes.push(zh ? '短連結暫時無法展開（仍可匯入）' : 'Short link could not be expanded (still importable)');
        }
      }
    } else if (coords) {
      pinStatus = 'exact';
    }

    // Stage C: Inherit coords if matching an already-pinned spot in the trip by name
    if (!coords && location) {
      const knownSpot = spotByName.get(location.toLowerCase());
      if (knownSpot && Number.isFinite(knownSpot.lat) && Number.isFinite(knownSpot.lon)) {
        coords = { lat: knownSpot.lat, lon: knownSpot.lon, approx: false };
        pinStatus = 'linked';
      }
    }

    const record = {
      dayNum,
      isoDate,
      time,
      title,
      location,
      cat,
      note,
      gmaps: link,
      hours,
      website,
      coords
    };

    const catLabel = c => (zh ? (ITIN_CAT_ZH[c] || c) : (ITIN_CAT_EN[c] || c));
    const computeDiff = ex => {
      const diffs = [];
      if (ex.dayNum !== record.dayNum) diffs.push({ field: 'day', label: zh ? '日數' : 'Day', before: `Day ${ex.dayNum}`, after: `Day ${record.dayNum}` });
      if ((ex.item.time || '') !== record.time) diffs.push({ field: 'time', label: zh ? '時間' : 'Time', before: ex.item.time || '—', after: record.time || '—' });
      if ((ex.item.title || '') !== record.title) diffs.push({ field: 'title', label: zh ? '行程' : 'Stop', before: ex.item.title, after: record.title });
      if ((ex.spot?.name || '') !== record.location && record.location) diffs.push({ field: 'location', label: zh ? '地點' : 'Location', before: ex.spot?.name || '—', after: record.location });
      if ((ex.item.cat || 'sights') !== record.cat) diffs.push({ field: 'cat', label: zh ? '類別' : 'Type', before: catLabel(ex.item.cat || 'sights'), after: catLabel(record.cat) });
      if ((ex.item.note || '') !== record.note) diffs.push({ field: 'note', label: zh ? '備註' : 'Notes', before: (ex.item.note || '—').slice(0, 40), after: (record.note || '—').slice(0, 40) });
      if (record.gmaps && (ex.spot?.gmaps || '') !== record.gmaps) diffs.push({ field: 'gmaps', label: zh ? '地圖連結' : 'Map link', before: ex.spot?.gmaps ? 'Old link' : '—', after: zh ? '已更新連結' : 'Updated link' });
      return diffs;
    };

    // === 3-TIER RECONCILIATION ===
    // Tier 1: Exact hidden _id match with Duplicate-ID Guard
    if (rawId && existingById.has(rawId)) {
      if (seenFileIds.has(rawId)) {
        notes.push(zh ? '偵測到重複列 ID → 視為新增' : 'Duplicated row ID → treated as new');
        rows.push({ line, status: 'new', action: 'add', record, matchedId: '', changes: [], pinStatus, appNewer: false, notes, error: '' });
        continue;
      }
      seenFileIds.add(rawId);
      matchedIds.add(rawId);
      const ex = existingById.get(rawId);
      const changes = computeDiff(ex);
      const appNewer = Boolean(exportedAt > 0 && (ex.item.updatedAt || 0) > exportedAt + 2000);
      if (!changes.length) {
        rows.push({ line, status: 'same', action: 'skip', record, matchedId: ex.item.id, changes: [], pinStatus, appNewer: false, notes, error: '' });
      } else {
        rows.push({ line, status: 'update', action: appNewer ? 'skip' : 'update', record, matchedId: ex.item.id, changes, pinStatus, appNewer, notes, error: '' });
      }
      continue;
    }

    // Tier 2A: All-fields exact match -> Unchanged
    const exactHit = existingStops.find(ex =>
      !matchedIds.has(ex.item.id) &&
      ex.dayNum === record.dayNum &&
      (ex.item.time || '') === record.time &&
      (ex.item.title || '') === record.title &&
      (ex.item.note || '') === record.note
    );
    if (exactHit) {
      matchedIds.add(exactHit.item.id);
      rows.push({ line, status: 'same', action: 'skip', record, matchedId: exactHit.item.id, changes: [], pinStatus, appNewer: false, notes, error: '' });
      continue;
    }

    // Tier 2B: Fuzzy match on same day -> NEVER auto-overwrite, default to 'add'
    const fuzzyHit = existingStops.find(ex =>
      !matchedIds.has(ex.item.id) &&
      ex.dayNum === record.dayNum &&
      tokenSimilarity(ex.item.title, record.title) >= 0.78
    );
    if (fuzzyHit) {
      matchedIds.add(fuzzyHit.item.id);
      const changes = computeDiff(fuzzyHit);
      rows.push({ line, status: 'fuzzy', action: 'add', record, matchedId: fuzzyHit.item.id, changes, pinStatus, appNewer: false, notes, error: '' });
      continue;
    }

    // Tier 3: Brand-new stop
    rows.push({ line, status: 'new', action: 'add', record, matchedId: '', changes: [], pinStatus, appNewer: false, notes, error: '' });
  }

  const summary = {
    total: rows.length,
    newCount: rows.filter(x => x.status === 'new').length,
    updateCount: rows.filter(x => x.status === 'update').length,
    fuzzyCount: rows.filter(x => x.status === 'fuzzy').length,
    sameCount: rows.filter(x => x.status === 'same').length,
    unpinnedCount: rows.filter(x => x.action !== 'skip' && x.pinStatus === 'unpinned').length
  };

  return { rows, summary };
}

/**
 * Apply a reviewed Itinerary Import Plan to `tr` (mutates `tr` in place; caller snapshots for Undo).
 */
export function applyItineraryImportPlan(tr, plan, uidFn = p => `${p}_${Math.random().toString(36).slice(2, 9)}`) {
  let added = 0, updated = 0, skipped = 0, newDays = 0, pinned = 0;
  const baseDate = tr.days[0]?.date || new Date().toISOString().slice(0, 10);

  const ensureDay = (dayNum, isoDate) => {
    if (isoDate) {
      const byIso = tr.days.find(d => d.date === isoDate);
      if (byIso) return byIso;
    }
    while (tr.days.length < dayNum) {
      const last = tr.days[tr.days.length - 1];
      const nextIso = last?.date ? addDaysIso(last.date, 1) : addDaysIso(baseDate, tr.days.length);
      tr.days.push({ id: uidFn('d'), date: nextIso, title: '', place: '', items: [] });
      newDays++;
    }
    return tr.days[dayNum - 1];
  };

  const ensureSpot = (rec, dayId) => {
    const name = (rec.location || rec.title || '').trim();
    if (!name) return '';
    let sp = tr.spots.find(s => String(s.name || '').trim().toLowerCase() === name.toLowerCase());
    if (!sp) {
      sp = { id: uidFn('p'), name, jp: '', city: '', cat: rec.cat || 'sights', note: '', hours: '', link: '', gmaps: '', days: [] };
      tr.spots.push(sp);
    }
    if (rec.coords && Number.isFinite(rec.coords.lat) && Number.isFinite(rec.coords.lon)) {
      sp.lat = rec.coords.lat;
      sp.lon = rec.coords.lon;
      pinned++;
    }
    if (rec.gmaps) sp.gmaps = rec.gmaps;
    if (rec.hours && !sp.hours) sp.hours = rec.hours;
    if (rec.website && !sp.link) sp.link = rec.website;
    if (!Array.isArray(sp.days)) sp.days = [];
    if (!sp.days.includes(dayId)) sp.days.push(dayId);
    return sp.id;
  };

  (plan.rows || []).forEach((r, idx) => {
    if (r.action === 'skip' || !r.record) { skipped++; return; }
    const rec = r.record;
    const targetDay = ensureDay(rec.dayNum, rec.isoDate);
    const spotId = ensureSpot(rec, targetDay.id);

    if (r.action === 'update' && r.matchedId) {
      let oldDay = null, oldIdx = -1;
      for (const d of tr.days) {
        const i = (d.items || []).findIndex(it => it.id === r.matchedId);
        if (i >= 0) { oldDay = d; oldIdx = i; break; }
      }
      if (oldDay && oldIdx >= 0) {
        const item = oldDay.items[oldIdx];
        item.time = rec.time;
        item.title = rec.title;
        item.note = rec.note;
        item.cat = rec.cat;
        item.spotId = spotId || item.spotId || '';
        item.updatedAt = Date.now() + idx;
        if (oldDay.id !== targetDay.id) {
          oldDay.items.splice(oldIdx, 1);
          targetDay.items.push(item);
        }
        updated++;
        return;
      }
    }

    targetDay.items.push({
      id: uidFn('i'),
      time: rec.time,
      title: rec.title,
      note: rec.note,
      spotId,
      cat: rec.cat,
      updatedAt: Date.now() + idx
    });
    added++;
  });

  tr.days.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  return { added, updated, skipped, newDays, pinned };
}
