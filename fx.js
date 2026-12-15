'use strict';
/* Currency conversion. This is the ONE place conversion lives.
   - Every expense stores `amount` in the TRIP currency (integer cents), so balances, split and settle-up never mix currencies.
   - An expense paid in another currency also stores `orig = {amount, cur, rate, date, manual}` (what the bill actually said).
   - Live rates: frankfurter.dev (ECB) with open.er-api.com fallback for TWD, MOP, VND, AED & more (zero key).
   - Last good rate is cached so it still works offline; the rate box is always editable. */

const FX_KEY = 'trip-companion-fx';
const FX_API = 'https://api.frankfurter.dev/v1/latest';
const FX_OPEN_API = 'https://open.er-api.com/v6/latest/';
const FX_ECB_UNSUPPORTED = new Set(['TWD', 'VND', 'MOP', 'AED']);
// [code, nameEn, decimals, hasLiveRate, nameZh]
const FX_LIST = [
  ['HKD', 'Hong Kong dollar', 2, 1, '港元'], ['JPY', 'Japanese yen', 0, 1, '日圓'], ['CNY', 'Chinese yuan', 2, 1, '人民幣'], ['TWD', 'New Taiwan dollar', 0, 1, '新台幣'],
  ['KRW', 'South Korean won', 0, 1, '韓圜'], ['USD', 'US dollar', 2, 1, '美元'], ['EUR', 'Euro', 2, 1, '歐元'], ['GBP', 'British pound', 2, 1, '英鎊'],
  ['SGD', 'Singapore dollar', 2, 1, '新加坡元'], ['THB', 'Thai baht', 2, 1, '泰銖'], ['MYR', 'Malaysian ringgit', 2, 1, '馬來西亞令吉'], ['IDR', 'Indonesian rupiah', 0, 1, '印尼盾'],
  ['VND', 'Vietnamese dong', 0, 1, '越南盾'], ['PHP', 'Philippine peso', 2, 1, '菲律賓披索'], ['INR', 'Indian rupee', 2, 1, '印度盧比'], ['AUD', 'Australian dollar', 2, 1, '澳元'],
  ['NZD', 'New Zealand dollar', 2, 1, '紐元'], ['CAD', 'Canadian dollar', 2, 1, '加元'], ['CHF', 'Swiss franc', 2, 1, '瑞士法郎'], ['SEK', 'Swedish krona', 2, 1, '瑞典克朗'],
  ['NOK', 'Norwegian krone', 2, 1, '挪威克朗'], ['DKK', 'Danish krone', 2, 1, '丹麥克朗'], ['CZK', 'Czech koruna', 2, 1, '捷克克朗'], ['PLN', 'Polish zloty', 2, 1, '波蘭茲羅提'],
  ['TRY', 'Turkish lira', 2, 1, '土耳其里拉'], ['MXN', 'Mexican peso', 2, 1, '墨西哥披索'], ['BRL', 'Brazilian real', 2, 1, '巴西雷亞爾'], ['ZAR', 'South African rand', 2, 1, '南非蘭特'],
  ['MOP', 'Macanese pataca', 2, 1, '澳門元'], ['AED', 'UAE dirham', 2, 1, '阿聯酋迪拉姆']
];
const fxInfo = code => FX_LIST.find(c => c[0] === code);
const fxDecimals = code => fxInfo(code)?.[2] ?? 2;
const fxUnitScale = (from, to) => {
  if (from === to) return 1;
  if (['KRW', 'VND', 'IDR'].includes(from) && !['KRW', 'VND', 'IDR'].includes(to)) return 1000;
  if (['JPY', 'TWD', 'THB', 'PHP'].includes(from) && !['JPY', 'KRW', 'VND', 'IDR'].includes(to)) return 100;
  return 1;
};
const fxOptions = (selected, tripCur) => {
  const zh = typeof language !== 'undefined' && language === 'zh';
  const list = FX_LIST.slice();
  if (tripCur && !fxInfo(tripCur)) list.unshift([tripCur, tripCur, 2, 0, tripCur]);
  if (selected && !list.some(c => c[0] === selected)) list.unshift([selected, selected, 2, 0, selected]);
  return list.map(c => `<option value="${c[0]}" ${c[0] === selected ? 'selected' : ''}>${c[0]} · ${zh ? (c[4] || c[1]) : c[1]}</option>`).join('');
};

// Format a rate using its natural unit scale without crushing small rates (e.g. 1000 VND = US$0.0394)
const fxFormatRate = (rate, from, to, sym = '') => {
  if (!(rate > 0)) return '';
  const sc = fxUnitScale(from, to);
  const scaled = rate * sc;
  const numStr = scaled >= 100 ? scaled.toFixed(2) : String(+scaled.toPrecision(4));
  return `${sc} ${from} = ${sym}${numStr}`;
};

// THE conversion: bill amount (major units, e.g. 1200 yen) × rate (trip units per 1 bill unit) → trip-currency cents.
// Zero-decimal trip currencies (JPY/KRW/TWD/VND/IDR) snap to whole major units (100-cent multiples) so displayed totals never drift.
const fxToCents = (amount, rate, targetCur) => {
  if (!(amount > 0) || !(rate > 0)) return NaN;
  const dec = targetCur ? fxDecimals(targetCur) : 2;
  return dec === 0 ? Math.round(amount * rate) * 100 : Math.round(amount * rate * 100);
};

const fxCache = () => { try { return JSON.parse(localStorage.getItem(FX_KEY) || '{}'); } catch { return {}; } };
const fxSave = (from, to, rate, date, manual) => {
  try { const c = fxCache(); c[from + '>' + to] = { rate, date, manual: !!manual }; localStorage.setItem(FX_KEY, JSON.stringify(c)); } catch {}
};
const fxLast = (from, to) => {
  if (from === to) return { rate: 1, date: '', manual: false };
  const c = fxCache();
  if (c[from + '>' + to]?.rate > 0) return c[from + '>' + to];
  const inv = c[to + '>' + from];
  if (inv?.rate > 0) return { rate: 1 / inv.rate, date: inv.date || '', manual: false };
  return null;
};

// Fetch today's rate. Resolves {rate, date, live:true} or null. Never throws.
async function fxLive(from, to) {
  if (from === to) return { rate: 1, date: '', live: true };
  if (!fxInfo(from)?.[3] || !fxInfo(to)?.[3]) return null;

  if (!FX_ECB_UNSUPPORTED.has(from) && !FX_ECB_UNSUPPORTED.has(to)) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 4500);
    try {
      const res = await fetch(`${FX_API}?base=${encodeURIComponent(from)}&symbols=${encodeURIComponent(to)}`, { signal: ctl.signal });
      if (res.ok) {
        const j = await res.json(), rate = j?.rates?.[to];
        if (rate > 0) {
          fxSave(from, to, rate, j.date || '', false);
          return { rate, date: j.date || '', live: true };
        }
      }
    } catch {} finally { clearTimeout(timer); }
  }

  const ctl2 = new AbortController(), timer2 = setTimeout(() => ctl2.abort(), 5000);
  try {
    const res = await fetch(`${FX_OPEN_API}${encodeURIComponent(from)}`, { signal: ctl2.signal });
    if (!res.ok) return null;
    const j = await res.json(), rate = j?.rates?.[to];
    if (!(rate > 0)) return null;
    const dObj = j.time_last_update_unix ? new Date(j.time_last_update_unix * 1000) : new Date();
    const date = isNaN(dObj) ? '' : dObj.toISOString().slice(0, 10);
    fxSave(from, to, rate, date, false);
    return { rate, date, live: true };
  } catch { return null; } finally { clearTimeout(timer2); }
}
