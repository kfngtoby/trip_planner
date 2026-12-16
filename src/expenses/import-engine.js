/**
 * Pure, unit-tested Expense Import & 3-Tier Diff Reconciliation Engine.
 * Supports:
 *  - New Google-Sheets-first layout (Row 1 headers, Row 2 frozen totals, per-person split columns, right-side FX box, hidden _id)
 *  - Legacy 10-column templates (EN & ZH)
 *  - External CSV / TSV / pasted Google Sheets & Notes lines
 *  - Full EN + Traditional/Simplified Chinese bilingual normalization
 *  - Duplicate-ID guard (copy-pasted rows in Sheets become New, never clobber)
 *  - Safe fuzzy suggestion (NEVER auto-overwrites money rows)
 *  - Conflict guard (flags rows edited more recently in-app than workbook exportedAt)
 */

const ZERO_DEC_CURS = new Set(['JPY', 'KRW', 'TWD', 'VND', 'IDR']);
const KNOWN_CURS = new Set([
  'HKD', 'JPY', 'USD', 'EUR', 'GBP', 'TWD', 'KRW', 'CNY', 'THB', 'SGD',
  'AUD', 'CAD', 'CHF', 'NZD', 'MYR', 'PHP', 'VND', 'IDR', 'MOP', 'AED',
  'INR', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'TRY', 'MXN', 'BRL'
]);

const CUR_SYMBOL_MAP = [
  ['HK$', 'HKD'], ['HKD', 'HKD'], ['港幣', 'HKD'], ['港元', 'HKD'],
  ['US$', 'USD'], ['USD', 'USD'], ['美金', 'USD'], ['美元', 'USD'],
  ['NT$', 'TWD'], ['TWD', 'TWD'], ['台幣', 'TWD'], ['新台幣', 'TWD'],
  ['S$', 'SGD'], ['SGD', 'SGD'],
  ['A$', 'AUD'], ['AUD', 'AUD'],
  ['C$', 'CAD'], ['CAD', 'CAD'],
  ['NZ$', 'NZD'], ['NZD', 'NZD'],
  ['MOP$', 'MOP'], ['MOP', 'MOP'],
  ['CN¥', 'CNY'], ['RMB', 'CNY'], ['CNY', 'CNY'], ['人民幣', 'CNY'], ['人民币', 'CNY'],
  ['JP¥', 'JPY'], ['JPY', 'JPY'], ['日圓', 'JPY'], ['日元', 'JPY'], ['円', 'JPY'], ['¥', 'JPY'], ['￥', 'JPY'],
  ['KRW', 'KRW'], ['₩', 'KRW'], ['韓元', 'KRW'], ['韩元', 'KRW'],
  ['EUR', 'EUR'], ['€', 'EUR'], ['歐元', 'EUR'], ['欧元', 'EUR'],
  ['GBP', 'GBP'], ['£', 'GBP'], ['英鎊', 'GBP'], ['英镑', 'GBP'],
  ['THB', 'THB'], ['฿', 'THB'], ['泰銖', 'THB'], ['泰铢', 'THB'],
  ['VND', 'VND'], ['₫', 'VND'],
  ['PHP', 'PHP'], ['₱', 'PHP'],
  ['INR', 'INR'], ['₹', 'INR'],
  ['CHF', 'CHF'], ['MYR', 'MYR'], ['IDR', 'IDR'], ['AED', 'AED']
];

const CAT_ALIASES = {
  food: 'Food', dining: 'Food', meal: 'Food', eat: 'Food', restaurant: 'Food', cafe: 'Food',
  '餐飲': 'Food', '餐饮': 'Food', '飲食': 'Food', '饮食': 'Food', '食': 'Food', '吃': 'Food', '美食': 'Food', '膳食': 'Food',
  flights: 'Flights', flight: 'Flights', airfare: 'Flights', airline: 'Flights',
  '機票': 'Flights', '机票': 'Flights', '航班': 'Flights',
  transport: 'Transport', transit: 'Transport', travel: 'Transport', train: 'Transport', taxi: 'Transport',
  '交通': 'Transport', '車費': 'Transport', '车费': 'Transport', '鐵路': 'Transport',
  accommodation: 'Accommodation', stay: 'Accommodation', hotel: 'Accommodation', lodging: 'Accommodation', airbnb: 'Accommodation',
  '住宿': 'Accommodation', '酒店': 'Accommodation', '飯店': 'Accommodation', '饭店': 'Accommodation', '民宿': 'Accommodation',
  shopping: 'Shopping', shop: 'Shopping', retail: 'Shopping', souvenir: 'Shopping',
  '購物': 'Shopping', '购物': 'Shopping', '買嘢': 'Shopping', '手信': 'Shopping', '伴手禮': 'Shopping',
  attractions: 'Attractions', attraction: 'Attractions', activity: 'Attractions', activities: 'Attractions', ticket: 'Attractions', tickets: 'Attractions', sightseeing: 'Attractions', fun: 'Attractions',
  '景點活動': 'Attractions', '景点活动': 'Attractions', '活動': 'Attractions', '活动': 'Attractions', '門票': 'Attractions', '门票': 'Attractions', '景點': 'Attractions', '景点': 'Attractions', '玩樂': 'Attractions', '娛樂': 'Attractions',
  other: 'Other', misc: 'Other', general: 'Other',
  '其他': 'Other', '雜項': 'Other', '杂项': 'Other'
};

const MODE_ALIASES = {
  equal: 'equal', evenly: 'equal', split: 'equal',
  '平均': 'equal', '平分': 'equal', '均分': 'equal', '平攤': 'equal', '平摊': 'equal',
  exact: 'exact', amount: 'exact', custom: 'exact',
  '指定金額': 'exact', '指定金额': 'exact', '精確': 'exact', '精确': 'exact', '自訂': 'exact', '自订': 'exact',
  percent: 'percent', percentage: 'percent', '%': 'percent',
  '百分比': 'percent', '比例': 'percent',
  shares: 'shares', share: 'shares', weight: 'shares', weights: 'shares',
  '份數': 'shares', '份数': 'shares', '權重': 'shares', '权重': 'shares'
};

const HEADER_ALIASES = {
  // ID
  '_id': 'Id', '_tp_id': 'Id', 'id': 'Id', 'row id': 'Id', '編號': 'Id',
  // Date
  'date': 'Date', 'day': 'Date', 'when': 'Date', '日期': 'Date', '日數': 'Date', '日数': 'Date', '第幾天': 'Date',
  // Item
  'item': 'Item', 'name': 'Item', 'title': 'Item', 'description': 'Item', 'desc': 'Item', 'merchant': 'Item', 'expense': 'Item', 'store': 'Item',
  '項目': 'Item', '项目': 'Item', '名稱': 'Item', '名称': 'Item', '消費項目': 'Item', '消费项目': 'Item', '開支': 'Item', '开支': 'Item', '內容': 'Item', '内容': 'Item',
  // Category
  'category': 'Category', 'cat': 'Category', 'type': 'Category', '類別': 'Category', '类别': 'Category', '分類': 'Category', '分类': 'Category', '類型': 'Category',
  // Amount
  'amount': 'Amount', 'cost': 'Amount', 'price': 'Amount', 'total': 'Amount', 'bill': 'Amount', '金額': 'Amount', '金额': 'Amount', '原幣金額': 'Amount', '費用': 'Amount', '费用': 'Amount',
  // Currency
  'currency': 'Currency', 'cur': 'Currency', 'ccy': 'Currency', '幣別': 'Currency', '币别': 'Currency', '貨幣': 'Currency', '货币': 'Currency', '幣種': 'Currency',
  // Who paid
  'who paid': 'WhoPaid', 'paid by': 'WhoPaid', 'payer': 'WhoPaid', 'paid': 'WhoPaid', 'by': 'WhoPaid', '付款人': 'WhoPaid', '誰付': 'WhoPaid', '谁付': 'WhoPaid', '墊付': 'WhoPaid', '垫付': 'WhoPaid',
  // Split mode
  'how to split': 'Split', 'split': 'Split', 'split mode': 'Split', 'mode': 'Split', '分攤方式': 'Split', '分摊方式': 'Split', '分帳方式': 'Split',
  // Converted
  'converted': 'Converted', 'converted amount': 'Converted', 'home amount': 'Converted', '換算': 'Converted', '換算金額': 'Converted', '换算金额': 'Converted',
  // FX Rate
  'fx rate': 'Rate', 'rate': 'Rate', 'exchange rate': 'Rate', 'fx': 'Rate', '匯率': 'Rate', '汇率': 'Rate',
  // Split details (legacy)
  'split details': 'Details', 'details': 'Details', 'participants': 'Details', 'members': 'Details', 'split between': 'Details',
  '分攤詳情': 'Details', '分摊详情': 'Details', '參與者': 'Details', '参与者': 'Details',
  // Helper check column (ignored on import)
  'check': 'Check', 'status': 'Check', '核對': 'Check', '核对': 'Check', '狀態': 'Check', '状态': 'Check'
};

export const EXP_CAT_ZH = {
  Accommodation: '住宿',
  Flights: '機票',
  Transport: '交通',
  Food: '餐飲',
  Shopping: '購物',
  Attractions: '景點活動',
  Other: '其他',
  Stay: '住宿',
  Activity: '景點活動'
};

export const EXP_MODE_ZH = {
  equal: '平均',
  exact: '指定金額',
  percent: '百分比',
  shares: '份數'
};

export function currencyStep(cur) {
  return ZERO_DEC_CURS.has(String(cur || '').toUpperCase()) ? 100 : 1;
}

export function roundToCents(amount, cur) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return 0;
  return ZERO_DEC_CURS.has(String(cur || '').toUpperCase())
    ? Math.round(n) * 100
    : Math.round(n * 100);
}

/**
 * BigInt quantum largest-remainder allocation.
 * Guarantees sum(values) === total and every share is a multiple of `step` (100 for 0-dec, 1 for 2-dec).
 */
export function allocateQuantum(total, ids, weights, step = 1) {
  const out = {};
  if (!ids.length) return out;
  const s = step >= 100 ? 100 : 1;
  const sB = BigInt(s);
  const units = BigInt(Math.round(total / s));
  const SCALE = 1000000n;
  const wArr = ids.map(id => {
    const w = Number(weights[id]);
    return Number.isFinite(w) && w > 0 ? BigInt(Math.round(w * 1000000)) : 0n;
  });
  const wSum = wArr.reduce((acc, w) => acc + w, 0n);
  if (wSum <= 0n) {
    const base = units / BigInt(ids.length);
    let rem = Number(units - base * BigInt(ids.length));
    ids.forEach(id => {
      const add = rem > 0 ? 1n : rem < 0 ? -1n : 0n;
      if (rem > 0) rem--;
      else if (rem < 0) rem++;
      out[id] = Number((base + add) * sB);
    });
    return out;
  }
  const rows = ids.map((id, i) => {
    const num = units * wArr[i];
    const q = num / wSum;
    const r = num - q * wSum;
    return { id, q, r, i };
  });
  let rem = Number(units - rows.reduce((acc, x) => acc + x.q, 0n));
  rows.slice().sort((a, b) => (b.r > a.r ? 1 : b.r < a.r ? -1 : a.i - b.i)).forEach(x => {
    if (rem > 0) { x.q += 1n; rem--; }
    else if (rem < 0) { x.q -= 1n; rem++; }
  });
  rows.forEach(x => { out[x.id] = Number(x.q * sB); });
  return out;
}

export function equalQuantum(total, ids, step = 1) {
  const w = {};
  ids.forEach(id => { w[id] = 1; });
  return allocateQuantum(total, ids, w, step);
}

export function normalizeHeader(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  const low = s.toLowerCase().replace(/\s+/g, ' ');
  if (HEADER_ALIASES[low]) return HEADER_ALIASES[low];
  // Strip parenthetical currency suffixes like "Converted (HKD)" or "換算 (HK$)" or "日期 Date"
  const stripped = low.replace(/\s*[([（【][^)\]）】]*[)\]）】]\s*/g, '').trim();
  if (HEADER_ALIASES[stripped]) return HEADER_ALIASES[stripped];
  // Check bilingual space-separated headers like "日期 Date", "金額 Amount"
  for (const part of stripped.split(/\s+/)) {
    if (HEADER_ALIASES[part]) return HEADER_ALIASES[part];
  }
  if (/^換算|^converted/.test(stripped)) return 'Converted';
  if (/^核對|^核对|^check/.test(stripped)) return 'Check';
  return '';
}

export function normalizeCategory(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { cat: 'Other', unknown: false };
  const hit = CAT_ALIASES[s.toLowerCase()];
  return hit ? { cat: hit, unknown: false } : { cat: 'Other', unknown: true };
}

export function normalizeSplitMode(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return { mode: 'equal', unknown: false };
  const hit = MODE_ALIASES[s.toLowerCase()];
  return hit ? { mode: hit, unknown: false } : { mode: 'equal', unknown: true };
}

/**
 * Parse human money text like "¥3,500", "HK$120.50", "-450.00", "1,200" into { amount, inferredCur }.
 */
export function parseAmountAndCurrency(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return { amount: NaN, inferredCur: '' };
  let inferredCur = '';
  for (const [tok, code] of CUR_SYMBOL_MAP) {
    if (s.toUpperCase().includes(tok.toUpperCase())) {
      inferredCur = code;
      s = s.replace(new RegExp(tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), '');
      break;
    }
  }
  s = s.replace(/[$€£¥₩฿₫₱₹,\s]/g, '');
  // Bank/card CSVs often export expenses as negative numbers (-450.00) or accounting parens (450.00)
  if (/^\([0-9.]+\)$/.test(s)) s = s.slice(1, -1);
  if (/^-[0-9.]+$/.test(s)) s = s.slice(1);
  const amount = parseFloat(s);
  return { amount: Number.isFinite(amount) ? amount : NaN, inferredCur };
}

/**
 * Parse flexible human dates: YYYY-MM-DD, YYYY/M/D, DD/MM/YYYY, MM/DD/YYYY, "Dec 15", "12月15日", "Day 2", "第2天".
 */
export function parseFlexibleDate(raw, tripDays = []) {
  const s = String(raw ?? '').trim();
  if (!s) return { iso: '', dayId: '', valid: true };

  // Day N / 第 N 天
  const dm = /^(?:day\s*|第\s*)(\d+)(?:\s*天)?$/i.exec(s);
  if (dm) {
    const idx = parseInt(dm[1], 10) - 1;
    if (tripDays[idx]) return { iso: tripDays[idx].date || '', dayId: tripDays[idx].id || '', valid: true };
    return { iso: '', dayId: '', valid: false };
  }

  const refYear = tripDays[0]?.date ? parseInt(tripDays[0].date.slice(0, 4), 10) : new Date().getFullYear();
  const makeIso = (y, m, d) => {
    const yy = y < 100 ? 2000 + y : y;
    if (m < 1 || m > 12 || d < 1 || d > 31) return '';
    const iso = `${String(yy).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const dt = new Date(iso + 'T00:00:00Z');
    if (isNaN(dt) || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) return '';
    return iso;
  };

  let iso = '';
  // YYYY-MM-DD or YYYY/M/D or YYYY.M.D
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\b|T|\s)/.exec(s + ' ');
  if (m) iso = makeIso(+m[1], +m[2], +m[3]);

  // YYYY年M月D日 or M月D日
  if (!iso) {
    m = /^(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*[日號号]?$/.exec(s);
    if (m) iso = makeIso(m[1] ? +m[1] : refYear, +m[2], +m[3]);
  }

  // M/D/YYYY or D/M/YYYY (prefer trip's date range if ambiguous, else D/M for HK locale)
  if (!iso) {
    m = /^(\d{1,2})[-/.](\d{1,2})(?:[-/.](\d{2,4}))?$/.exec(s);
    if (m) {
      const a = +m[1], b = +m[2], y = m[3] ? +m[3] : refYear;
      if (a > 12) iso = makeIso(y, b, a);
      else if (b > 12) iso = makeIso(y, a, b);
      else {
        const md = makeIso(y, a, b), dmIso = makeIso(y, b, a);
        const matchMd = tripDays.some(d => d.date === md);
        const matchDm = tripDays.some(d => d.date === dmIso);
        iso = matchDm && !matchMd ? dmIso : md;
      }
    }
  }

  // "Dec 15" / "15 Dec" / "15 Dec 2026"
  if (!iso) {
    const months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    m = /^([a-z]{3})[a-z]*\s+(\d{1,2})(?:[,\s]+(\d{4}))?$/i.exec(s);
    if (m && months[m[1].toLowerCase()]) iso = makeIso(m[3] ? +m[3] : refYear, months[m[1].toLowerCase()], +m[2]);
    else {
      m = /^(\d{1,2})\s+([a-z]{3})[a-z]*(?:[,\s]+(\d{4}))?$/i.exec(s);
      if (m && months[m[2].toLowerCase()]) iso = makeIso(m[3] ? +m[3] : refYear, months[m[2].toLowerCase()], +m[1]);
    }
  }

  if (!iso) return { iso: '', dayId: '', valid: false };
  const day = tripDays.find(d => d.date === iso);
  return { iso, dayId: day ? day.id : '', valid: true };
}

function parsePairs(raw) {
  return String(raw || '').split(/[,;、\n]+/).map(s => s.trim()).filter(Boolean).map(part => {
    const m = /^(.+?)\s*[:=]\s*([0-9]+(?:\.[0-9]+)?)\s*%?$/.exec(part);
    return m ? { name: m[1].trim(), val: parseFloat(m[2]), hasVal: true } : { name: part, val: NaN, hasVal: false };
  });
}

function sameMoneyMap(a, b) {
  const ka = Object.keys(a || {}).filter(k => (a[k] || 0) > 0).sort();
  const kb = Object.keys(b || {}).filter(k => (b[k] || 0) > 0).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
}

function tokenSimilarity(a, b) {
  const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').trim();
  const sa = norm(a), sb = norm(b);
  if (!sa || !sb) return 0;
  if (sa === sb) return 1;
  if (sa.includes(sb) || sb.includes(sa)) return 0.82;
  const ta = new Set(sa.split(/\s+/)), tb = new Set(sb.split(/\s+/));
  let inter = 0;
  ta.forEach(w => { if (tb.has(w)) inter++; });
  return inter / Math.max(ta.size, tb.size);
}

function isCheckMark(raw) {
  return /^[✓✔☑xXyY]$|^(?:yes|true|是|有)$/i.test(String(raw ?? '').trim());
}

function unguard(x) {
  const s = String(x ?? '').trim();
  return /^'[=+\-@]/.test(s) ? s.slice(1) : s;
}

/**
 * Detect whether Row 1 (index 1) is the frozen Top Totals summary row (e.g. "Total" / "合計" / "2 筆" + no date & no payer).
 */
export function isSummaryTotalsRow(row, colIndex) {
  const item = unguard(row[colIndex('Item')] ?? '');
  const date = unguard(row[colIndex('Date')] ?? '');
  const paid = colIndex('WhoPaid') >= 0 ? unguard(row[colIndex('WhoPaid')] ?? '') : '';
  const id = colIndex('Id') >= 0 ? unguard(row[colIndex('Id')] ?? '') : '';
  if (id) return false;
  if (/^(?:total|totals|summary|合計|總計|總開支|总计)$/i.test(date) && !paid) return true;
  if (/^(?:total|totals|summary|合計|總計|總開支|总计|\d+\s*(?:筆開支|笔开支|筆|笔|bills?|items?))$/i.test(item) && !paid) return true;
  if (!item && !date && !paid) return true;
  return false;
}

/**
 * Parse pasted clipboard text (Google Sheets TSV, CSV, or Notes/WhatsApp lines) into a 2D grid.
 */
export function parsePastedExpenseText(rawText, defaultCur = 'HKD') {
  const text = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) return [];
  const lines = text.split('\n').map(l => l.trimEnd()).filter(l => l.trim());
  if (!lines.length) return [];

  // 1. Tab-separated (pasted straight from Google Sheets / Excel)
  if (lines[0].includes('\t')) {
    const grid = lines.map(l => l.split('\t').map(c => c.trim()));
    const hasHeader = grid[0].some(h => normalizeHeader(h) === 'Item' || normalizeHeader(h) === 'Amount');
    if (hasHeader) return grid;
    // Headerless TSV: guess [Item, Amount, WhoPaid?] or [Date, Item, Amount, WhoPaid?]
    const looksDate = parseFlexibleDate(grid[0][0]).valid && grid[0][0] !== '' && !Number.isFinite(parseAmountAndCurrency(grid[0][0]).amount);
    const cols = looksDate
      ? ['Date', 'Item', 'Amount', 'Who paid', 'Category'].slice(0, Math.max(3, grid[0].length))
      : ['Item', 'Amount', 'Who paid', 'Category', 'Date'].slice(0, Math.max(2, grid[0].length));
    return [cols, ...grid];
  }

  // 2. Comma-separated with recognizable header
  if (lines[0].includes(',')) {
    const splitCsvLine = line => {
      const out = []; let cur = '', q = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
        else if (ch === ',' && !q) { out.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
      out.push(cur.trim());
      return out;
    };
    const first = splitCsvLine(lines[0]);
    if (first.some(h => normalizeHeader(h) === 'Item' || normalizeHeader(h) === 'Amount')) {
      return lines.map(splitCsvLine);
    }
  }

  // 3. Free-form Notes / WhatsApp lines: e.g. "12/15 一蘭拉麵 ¥1,500 Toby" or "Ramen 1200 JPY"
  const grid = [['Date', 'Item', 'Amount', 'Currency', 'Who paid']];
  for (const rawLine of lines) {
    const line = rawLine.replace(/^[-*•·\d.)\]]+\s*/, '').trim();
    if (!line) continue;
    const tokens = line.split(/\s+/);
    let date = '', cur = '', amt = NaN, amtIdx = -1;
    if (tokens.length >= 2 && /^(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}|\d{1,2}月\d{1,2}[日號]?)$/.test(tokens[0])) {
      date = tokens.shift();
    }
    for (let i = 0; i < tokens.length; i++) {
      const p = parseAmountAndCurrency(tokens[i]);
      if (Number.isFinite(p.amount) && p.amount > 0 && /\d/.test(tokens[i])) {
        amt = p.amount;
        if (p.inferredCur) cur = p.inferredCur;
        amtIdx = i;
        // Check if next token is a 3-letter currency code
        if (!cur && tokens[i + 1] && KNOWN_CURS.has(tokens[i + 1].toUpperCase())) {
          cur = tokens[i + 1].toUpperCase();
        }
        break;
      }
    }
    if (amtIdx < 0) continue;
    const item = tokens.slice(0, amtIdx).join(' ').trim() || tokens.slice(amtIdx + 1).join(' ').trim();
    const afterStart = amtIdx + 1 + (cur && tokens[amtIdx + 1]?.toUpperCase() === cur ? 1 : 0);
    const payer = tokens.slice(afterStart).join(' ').trim();
    grid.push([date, item || 'Expense', String(amt), cur || defaultCur, payer]);
  }
  return grid.length > 1 ? grid : [];
}

/**
 * Build a non-mutating Import & Diff Plan.
 * Returns { rows, summary, newMembers, fxUsed, warnings }.
 * Each row has:
 *  - line, status: 'new' | 'update' | 'fuzzy' | 'same' | 'error'
 *  - action: 'add' | 'update' | 'skip'
 *  - record (normalized expense object ready to apply)
 *  - matchedId (existing expense id for 'update' | 'fuzzy' | 'same')
 *  - changes: [{ field, before, after }]
 *  - appNewer: boolean
 *  - notes: string[]
 *  - error: string
 */
export async function planExpenseImport(tr, grid, opts = {}) {
  const {
    sheetMembers = [],
    fxRates = {},
    exportedAt = 0,
    resolveFx = null,
    zh = false,
    fmtAmount = (c, cur) => `${cur} ${(c / 100).toFixed(ZERO_DEC_CURS.has(cur) ? 0 : 2)}`,
    requireApproval = false,
    actor = ''
  } = opts;

  if (!Array.isArray(grid) || grid.length < 2) {
    throw new Error(zh ? '檔案內找不到任何開支紀錄。' : 'No expense rows found in the file.');
  }

  const tripCur = (tr.currency || 'HKD').toUpperCase();
  const step = currencyStep(tripCur);
  const rawHead = grid[0].map(h => unguard(h));
  const normHead = rawHead.map(normalizeHeader);
  const at = key => normHead.indexOf(key);

  if (at('Item') < 0 || at('Amount') < 0) {
    throw new Error(
      zh
        ? '未能識別表頭：至少需要「項目 / Item」及「金額 / Amount」欄位。'
        : 'Header row not recognised: need at least Item and Amount columns.'
    );
  }

  // Detect per-person split columns: unrecognized headers matching existing members OR sitting in person-column zone
  const existingMembers = (tr.members || []).map(m => ({ ...m }));
  const capLimit = Math.min(20, Math.max(tr.maxMembers || 20, existingMembers.length));
  const newMembers = [];
  const memberByName = new Map(existingMembers.map(m => [m.name.trim().toLowerCase(), m]));

  const ensureMember = rawName => {
    const name = String(rawName || '').trim().slice(0, 40);
    if (!name) return null;
    const key = name.toLowerCase();
    if (memberByName.has(key)) return memberByName.get(key);
    if (existingMembers.length + newMembers.length >= capLimit) return null;
    const m = { id: `m_imp_${newMembers.length + 1}_${key.replace(/[^a-z0-9]/g, '').slice(0, 6)}`, name, email: '', uid: '', role: 'guest', _isNew: true };
    memberByName.set(key, m);
    newMembers.push(m);
    return m;
  };
  (sheetMembers || []).forEach(n => ensureMember(n));

  const personCols = [];
  rawHead.forEach((h, idx) => {
    if (normHead[idx] || !h || /^_h_/i.test(h)) return;
    // Ignore blank/decorative right-side helper headers (e.g. "FX Rate", "Live FX", "匯率表", "結算", "Category Summary")
    if (/^(?:fx|live|settlement|balance|category|summary|匯率表|結算|分類|總覽|誰付|已付|應付|結餘|佔比)/i.test(h)) return;
    if (memberByName.has(h.toLowerCase())) {
      personCols.push({ idx, name: h, member: memberByName.get(h.toLowerCase()) });
    } else if (at('Check') >= 0 && idx < at('Check') && idx > at('Amount')) {
      const m = ensureMember(h);
      if (m) personCols.push({ idx, name: h, member: m });
    }
  });

  const allMembers = () => [...existingMembers, ...newMembers];
  const memberNameOf = id => allMembers().find(m => m.id === id)?.name || id;
  const dayDateOf = id => (tr.days || []).find(d => d.id === id)?.date || '';

  // Pre-collect needed foreign currencies for live FX lookup
  const fxCache = {};
  Object.entries(fxRates || {}).forEach(([c, r]) => {
    const code = String(c || '').trim().toUpperCase();
    const num = Number(r);
    if (code && Number.isFinite(num) && num > 0) fxCache[code] = num;
  });
  fxCache[tripCur] = 1;

  const existingById = new Map((tr.expenses || []).map(e => [e.id, e]));
  const matchedExistingIds = new Set();
  const seenFileIds = new Set();
  const fxUsed = {};
  const rows = [];

  for (let k = 0; k < grid.length - 1; k++) {
    const r = grid[k + 1];
    const line = k + 2;
    if (!Array.isArray(r) || r.every(c => !unguard(c))) continue;
    if (k === 0 && isSummaryTotalsRow(r, at)) continue;

    const v = key => (at(key) < 0 ? '' : unguard(r[at(key)]));
    const rawId = v('Id');
    const item = v('Item').slice(0, 160);
    const rawAmt = v('Amount');
    const rawDate = v('Date');
    if (!item && !rawAmt) continue;

    const fail = msg => rows.push({
      line, status: 'error', action: 'skip',
      item: item || rawAmt || `Row ${line}`, date: rawDate,
      error: msg, notes: [], changes: [], record: null, matchedId: ''
    });

    if (!item) { fail(zh ? '缺少項目名稱' : 'Item name is required'); continue; }

    const parsedAmt = parseAmountAndCurrency(rawAmt);
    const billAmt = parsedAmt.amount;
    if (!Number.isFinite(billAmt) || billAmt <= 0) {
      fail(zh ? `金額「${rawAmt}」必須為正數` : `Amount "${rawAmt}" must be a positive number`);
      continue;
    }

    const dateRes = parseFlexibleDate(rawDate, tr.days || []);
    if (rawDate && !dateRes.valid) {
      fail(zh ? `日期「${rawDate}」格式無法識別` : `Date "${rawDate}" could not be parsed`);
      continue;
    }

    const notes = [];
    const rawCat = v('Category');
    const catRes = normalizeCategory(rawCat);
    if (catRes.unknown && rawCat) {
      notes.push(zh ? `類別「${rawCat}」→ 其他` : `Category "${rawCat}" → Other`);
    }

    // Currency & FX resolution (order: explicit Currency col -> symbol in Amount -> tripCur)
    let cur = (v('Currency') || parsedAmt.inferredCur || tripCur).toUpperCase();
    if (!KNOWN_CURS.has(cur)) cur = parsedAmt.inferredCur || tripCur;
    const isForeign = cur !== tripCur;

    const rawRate = parseAmountAndCurrency(v('Rate')).amount;
    const rawConv = parseAmountAndCurrency(v('Converted')).amount;
    let rate = 1;
    let T = roundToCents(billAmt, tripCur);

    if (isForeign) {
      if (Number.isFinite(rawRate) && rawRate > 0) {
        rate = rawRate;
        T = roundToCents(billAmt * rate, tripCur);
      } else if (fxCache[cur] > 0) {
        rate = fxCache[cur];
        T = roundToCents(billAmt * rate, tripCur);
        fxUsed[cur] = rate;
      } else if (Number.isFinite(rawConv) && rawConv > 0 && Math.abs(rawConv - billAmt) > 1e-6) {
        T = roundToCents(rawConv, tripCur);
        rate = +(rawConv / billAmt).toPrecision(6);
      } else if (typeof resolveFx === 'function') {
        const fetched = await resolveFx(cur, tripCur);
        if (fetched && fetched > 0) {
          rate = fetched;
          fxCache[cur] = rate;
          fxUsed[cur] = rate;
          T = roundToCents(billAmt * rate, tripCur);
          notes.push(zh ? `自動匯率 1 ${cur} = ${Number(rate.toPrecision(4))} ${tripCur}` : `Auto FX 1 ${cur} = ${Number(rate.toPrecision(4))} ${tripCur}`);
        } else {
          fail(zh ? `無法取得 ${cur} → ${tripCur} 匯率` : `Could not fetch FX rate for ${cur} → ${tripCur}`);
          continue;
        }
      } else {
        fail(zh ? `缺少 ${cur} 匯率` : `FX Rate required for ${cur}`);
        continue;
      }
    }

    if (!Number.isFinite(T) || T <= 0) {
      fail(zh ? '換算金額必須大於 0' : 'Converted amount must be positive');
      continue;
    }

    // Who paid
    const rawPaid = v('WhoPaid');
    const paid = {};
    let paidErr = '';
    if (!rawPaid) {
      const def = allMembers()[0];
      if (!def) { fail(zh ? '行程尚未設定成員' : 'No trip members available'); continue; }
      paid[def.id] = T;
    } else {
      const pairs = parsePairs(rawPaid);
      if (pairs.length === 1 && !pairs[0].hasVal) {
        const m = ensureMember(pairs[0].name);
        if (!m) { fail(zh ? `成員人數已達上限 (${capLimit})` : `Member cap (${capLimit}) reached`); continue; }
        paid[m.id] = T;
      } else if (pairs.every(p => p.hasVal)) {
        const wMap = {}, pIds = [];
        const sumRaw = pairs.reduce((s, p) => s + p.val, 0);
        const matchBill = isForeign && Math.abs(sumRaw - billAmt) <= Math.max(0.05, billAmt * 0.002);
        const matchHome = Math.abs(sumRaw - T / 100) <= Math.max(0.05, (T / 100) * 0.002);
        if (!matchBill && !matchHome) {
          paidErr = zh
            ? `付款總和 ${sumRaw} 與金額不符`
            : `Who paid totals ${sumRaw}, does not match amount`;
        } else {
          for (const p of pairs) {
            const m = ensureMember(p.name);
            if (!m) { paidErr = zh ? `成員人數已達上限 (${capLimit})` : `Member cap (${capLimit}) reached`; break; }
            if (!pIds.includes(m.id)) pIds.push(m.id);
            wMap[m.id] = (wMap[m.id] || 0) + p.val;
          }
          if (!paidErr) Object.assign(paid, allocateQuantum(T, pIds, wMap, step));
        }
      } else {
        paidErr = zh ? `付款人格式「${rawPaid}」無法識別` : `Who paid "${rawPaid}" format not recognised`;
      }
    }
    if (paidErr) { fail(paidErr); continue; }

    // How to split: Priority 1 = per-person columns if any have values; Priority 2 = legacy Split + Details columns
    let mode = 'equal';
    let owed = {};
    let weights;
    let splitErr = '';

    const personEntries = personCols.map(pc => ({ member: pc.member, raw: unguard(r[pc.idx]) })).filter(x => x.raw !== '');
    if (personEntries.length > 0) {
      const checkCount = personEntries.filter(x => isCheckMark(x.raw)).length;
      if (checkCount === personEntries.length) {
        mode = 'equal';
        owed = equalQuantum(T, personEntries.map(x => x.member.id), step);
      } else if (checkCount > 0) {
        splitErr = zh ? '個人欄不可混用 ✓ 與數字' : 'Do not mix ✓ and numbers in person columns';
      } else if (personEntries.every(x => /%$/.test(x.raw))) {
        mode = 'percent';
        const wMap = {}, ids = [];
        let wSum = 0;
        for (const x of personEntries) {
          const val = parseFloat(x.raw.replace(/%/g, ''));
          if (!Number.isFinite(val) || val < 0) { splitErr = zh ? `百分比「${x.raw}」無效` : `Invalid percent "${x.raw}"`; break; }
          if (val > 0) { ids.push(x.member.id); wMap[x.member.id] = val; wSum += val; }
        }
        if (!splitErr && Math.abs(wSum - 100) > 0.1) splitErr = zh ? `百分比總和為 ${wSum.toFixed(1)}%，應為 100%` : `Percentages sum to ${wSum.toFixed(1)}%, expected 100%`;
        if (!splitErr) { owed = allocateQuantum(T, ids, wMap, step); weights = wMap; }
      } else {
        // Numeric per-person entries -> Decimal percent (e.g. 0.5 + 0.5 = 1) OR Exact split (in bill or home currency)
        const wMap = {}, ids = [];
        let numSum = 0;
        for (const x of personEntries) {
          const val = parseAmountAndCurrency(x.raw).amount;
          if (!Number.isFinite(val) || val < 0) { splitErr = zh ? `${x.member.name} 的金額「${x.raw}」無效` : `Invalid amount "${x.raw}" for ${x.member.name}`; break; }
          if (val > 0) { ids.push(x.member.id); wMap[x.member.id] = val; numSum += val; }
        }
        if (!splitErr) {
          const matchDecPct = Math.abs(numSum - 1) <= 0.001 && billAmt > 1.5;
          const matchBill = Math.abs(numSum - billAmt) <= Math.max(0.05, billAmt * 0.002);
          const matchHome = isForeign && Math.abs(numSum - T / 100) <= Math.max(0.05, (T / 100) * 0.002);
          if (!ids.length) {
            owed = equalQuantum(T, allMembers().map(m => m.id), step);
            mode = 'equal';
          } else if (matchDecPct) {
            mode = 'percent';
            const pctMap = {};
            ids.forEach(id => { pctMap[id] = +(wMap[id] * 100).toFixed(4); });
            owed = allocateQuantum(T, ids, pctMap, step);
            weights = pctMap;
          } else if (!matchBill && !matchHome) {
            splitErr = zh
              ? `個人分攤總和 (${numSum}) 與帳單金額 (${billAmt}) 不符`
              : `Person splits total ${numSum}, expected ${billAmt}`;
          } else {
            mode = 'exact';
            owed = allocateQuantum(T, ids, wMap, step);
          }
        }
      }
    } else {
      // Legacy Split + Details columns (or all person columns blank -> Equal across all members)
      const rawSplit = v('Split');
      const modeRes = normalizeSplitMode(rawSplit);
      mode = modeRes.mode;
      if (modeRes.unknown && rawSplit) notes.push(zh ? `分攤方式「${rawSplit}」→ 平均` : `Split "${rawSplit}" → Equal`);
      const rawDet = v('Details');
      if (mode === 'equal') {
        const ids = rawDet ? [...new Set(parsePairs(rawDet).map(p => ensureMember(p.name)?.id).filter(Boolean))] : allMembers().map(m => m.id);
        if (!ids.length) splitErr = zh ? '找不到有效分攤成員' : 'No valid members in split';
        else owed = equalQuantum(T, ids, step);
      } else if (mode === 'exact') {
        const pairs = parsePairs(rawDet);
        if (!pairs.length || !pairs.every(p => p.hasVal)) splitErr = zh ? '指定金額需要「姓名: 金額」' : 'Exact split requires "Name: amount"';
        else {
          const wMap = {}, ids = [];
          const sumRaw = pairs.reduce((s, p) => s + p.val, 0);
          const matchBill = Math.abs(sumRaw - billAmt) <= Math.max(0.05, billAmt * 0.002);
          const matchHome = isForeign && Math.abs(sumRaw - T / 100) <= Math.max(0.05, (T / 100) * 0.002);
          if (!matchBill && !matchHome) splitErr = zh ? `指定金額總和 ${sumRaw} 與金額不符` : `Exact split totals ${sumRaw}, expected ${billAmt}`;
          else {
            for (const p of pairs) {
              const m = ensureMember(p.name);
              if (!m) { splitErr = zh ? `成員人數已達上限 (${capLimit})` : `Member cap (${capLimit}) reached`; break; }
              if (!ids.includes(m.id)) ids.push(m.id);
              wMap[m.id] = (wMap[m.id] || 0) + p.val;
            }
            if (!splitErr) owed = allocateQuantum(T, ids, wMap, step);
          }
        }
      } else {
        const pairs = parsePairs(rawDet);
        if (!pairs.length || !pairs.every(p => p.hasVal)) splitErr = zh ? '百分比/份數需要「姓名: 數值」' : 'Percent/Shares requires "Name: value"';
        else {
          const wMap = {}, ids = [];
          for (const p of pairs) {
            const m = ensureMember(p.name);
            if (!m) { splitErr = zh ? `成員人數已達上限 (${capLimit})` : `Member cap (${capLimit}) reached`; break; }
            if (!ids.includes(m.id)) ids.push(m.id);
            wMap[m.id] = p.val;
          }
          const wSum = ids.reduce((s, id) => s + (wMap[id] || 0), 0);
          if (!splitErr && mode === 'percent' && Math.abs(wSum - 100) > 0.1) splitErr = zh ? `百分比總和 ${wSum.toFixed(1)}%，應為 100%` : `Percentages sum to ${wSum.toFixed(1)}%, expected 100%`;
          if (!splitErr && wSum <= 0) splitErr = zh ? '分攤權重必須為正數' : 'Split weights must be positive';
          if (!splitErr) { owed = allocateQuantum(T, ids, wMap, step); weights = wMap; }
        }
      }
    }

    if (splitErr) { fail(splitErr); continue; }

    const record = {
      name: item,
      amount: T,
      category: catRes.cat,
      dayId: dateRes.dayId,
      paid,
      owed,
      mode,
      status: requireApproval ? 'pending' : 'approved',
      ...(actor ? { submittedBy: actor } : {}),
      updatedAt: Date.now() + k
    };
    if (isForeign) record.orig = { amount: billAmt, cur, rate, date: dateRes.iso || '', manual: Boolean(rawRate > 0) };
    if (weights) record.weights = weights;

    // Helper: compute human-readable field deltas between an existing expense and incoming record
    const computeDiff = ex => {
      const diffs = [];
      if (ex.name !== record.name) diffs.push({ field: 'name', label: zh ? '項目' : 'Item', before: ex.name, after: record.name });
      if (ex.amount !== record.amount) diffs.push({ field: 'amount', label: zh ? '金額' : 'Amount', before: fmtAmount(ex.amount, tripCur), after: fmtAmount(record.amount, tripCur) });
      if ((ex.category || 'Other') !== record.category) diffs.push({ field: 'category', label: zh ? '類別' : 'Category', before: zh ? (EXP_CAT_ZH[ex.category] || ex.category) : ex.category, after: zh ? (EXP_CAT_ZH[record.category] || record.category) : record.category });
      if ((ex.dayId || '') !== (record.dayId || '')) diffs.push({ field: 'dayId', label: zh ? '日期' : 'Date', before: dayDateOf(ex.dayId) || '—', after: dayDateOf(record.dayId) || '—' });
      if (!sameMoneyMap(ex.paid, record.paid)) {
        const fmtP = m => Object.keys(m || {}).filter(id => m[id] > 0).map(memberNameOf).join(' + ');
        diffs.push({ field: 'paid', label: zh ? '付款人' : 'Paid by', before: fmtP(ex.paid), after: fmtP(record.paid) });
      }
      if (!sameMoneyMap(ex.owed, record.owed)) {
        const fmtO = m => Object.keys(m || {}).filter(id => m[id] > 0).map(id => `${memberNameOf(id)} ${fmtAmount(m[id], tripCur)}`).join(', ');
        diffs.push({ field: 'owed', label: zh ? '分攤' : 'Split', before: fmtO(ex.owed), after: fmtO(record.owed) });
      }
      return diffs;
    };

    // === 3-TIER RECONCILIATION ===
    // Tier 1: Exact hidden _id match (with Duplicate-ID guard!)
    if (rawId && existingById.has(rawId)) {
      if (seenFileIds.has(rawId)) {
        // User duplicated a row in Google Sheets -> treat as NEW, never overwrite the first row!
        notes.push(zh ? '偵測到重複列 ID → 視為新增' : 'Duplicated row ID → treated as new');
        rows.push({ line, status: 'new', action: 'add', item, date: dateRes.iso, record, matchedId: '', changes: [], appNewer: false, notes, error: '' });
        continue;
      }
      seenFileIds.add(rawId);
      matchedExistingIds.add(rawId);
      const ex = existingById.get(rawId);
      const changes = computeDiff(ex);
      const appNewer = Boolean(exportedAt > 0 && (ex.updatedAt || 0) > exportedAt + 2000);
      if (!changes.length) {
        rows.push({ line, status: 'same', action: 'skip', item, date: dateRes.iso, record, matchedId: ex.id, changes: [], appNewer: false, notes, error: '' });
      } else {
        rows.push({ line, status: 'update', action: appNewer ? 'skip' : 'update', item, date: dateRes.iso, record, matchedId: ex.id, changes, appNewer, notes, error: '' });
      }
      continue;
    }

    // Tier 2A: All-fields exact match against an unmatched existing expense -> Unchanged
    const exactHit = (tr.expenses || []).find(ex =>
      !matchedExistingIds.has(ex.id) &&
      (ex.dayId || '') === record.dayId &&
      ex.name === record.name &&
      ex.amount === record.amount &&
      (ex.category || 'Other') === record.category &&
      sameMoneyMap(ex.paid, record.paid) &&
      sameMoneyMap(ex.owed, record.owed)
    );
    if (exactHit) {
      matchedExistingIds.add(exactHit.id);
      rows.push({ line, status: 'same', action: 'skip', item, date: dateRes.iso, record, matchedId: exactHit.id, changes: [], appNewer: false, notes, error: '' });
      continue;
    }

    // Tier 2B: Fuzzy suggestion (same dayId + identical name OR same amount + high name similarity) -> NEVER auto-overwrite!
    const fuzzyHit = (tr.expenses || []).find(ex => {
      if (matchedExistingIds.has(ex.id)) return false;
      if ((ex.dayId || '') !== record.dayId) return false;
      const sim = tokenSimilarity(ex.name, record.name);
      return sim >= 0.85 || (ex.amount === record.amount && sim >= 0.55);
    });
    if (fuzzyHit) {
      matchedExistingIds.add(fuzzyHit.id);
      const changes = computeDiff(fuzzyHit);
      rows.push({
        line, status: 'fuzzy', action: 'add', // Safe default: never silently overwrite two similar meals!
        item, date: dateRes.iso, record, matchedId: fuzzyHit.id, changes, appNewer: false, notes, error: ''
      });
      continue;
    }

    // Tier 3: Brand-new expense
    rows.push({ line, status: 'new', action: 'add', item, date: dateRes.iso, record, matchedId: '', changes: [], appNewer: false, notes, error: '' });
  }

  const summary = {
    total: rows.length,
    newCount: rows.filter(x => x.status === 'new').length,
    updateCount: rows.filter(x => x.status === 'update').length,
    fuzzyCount: rows.filter(x => x.status === 'fuzzy').length,
    sameCount: rows.filter(x => x.status === 'same').length,
    errorCount: rows.filter(x => x.status === 'error').length
  };

  return { rows, summary, newMembers, fxUsed };
}

/**
 * Apply a reviewed Import Plan to `tr` (mutates `tr` in place; caller should snapshot for Undo).
 */
export function applyExpenseImportPlan(tr, plan, uidFn = p => `${p}_${Math.random().toString(36).slice(2, 9)}`) {
  const idRemap = new Map();
  const addedMembers = [];
  const activeRows = (plan.rows || []).filter(r => r.action === 'add' || r.action === 'update');

  // Only materialize new members actually referenced by active rows
  const usedIds = new Set();
  activeRows.forEach(r => {
    Object.keys(r.record?.paid || {}).forEach(id => usedIds.add(id));
    Object.keys(r.record?.owed || {}).forEach(id => usedIds.add(id));
  });

  (plan.newMembers || []).forEach(nm => {
    if (!usedIds.has(nm.id)) return;
    const realId = uidFn('m');
    idRemap.set(nm.id, realId);
    tr.members.push({ id: realId, name: nm.name, email: '', uid: '', role: 'guest' });
    addedMembers.push(nm.name);
  });

  const remapMap = obj => {
    const out = {};
    Object.entries(obj || {}).forEach(([k, v]) => {
      const rk = idRemap.get(k) || k;
      out[rk] = (out[rk] || 0) + v;
    });
    return out;
  };

  let added = 0, updated = 0, skipped = 0;
  (plan.rows || []).forEach((r, idx) => {
    if (r.action === 'skip' || !r.record) { skipped++; return; }
    const rec = {
      ...r.record,
      paid: remapMap(r.record.paid),
      owed: remapMap(r.record.owed),
      ...(r.record.weights ? { weights: remapMap(r.record.weights) } : {}),
      updatedAt: Date.now() + idx
    };
    if (r.action === 'update' && r.matchedId) {
      const target = tr.expenses.find(e => e.id === r.matchedId);
      if (target) {
        Object.assign(target, rec, { id: target.id, created: target.created || Date.now() });
        if (!rec.orig) delete target.orig;
        if (!rec.weights) delete target.weights;
        updated++;
        return;
      }
    }
    tr.expenses.push({ id: uidFn('e'), created: Date.now() + idx, ...rec });
    added++;
  });

  return { added, updated, skipped, newMembers: addedMembers };
}
