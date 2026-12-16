'use strict';
/* Excel files for the Days tab: Export Excel, the blank template and the sample are ONE workbook layout built by xlsxBuild(),
   so a template looks exactly like an export, and any of them can be edited and imported again.
   Itinerary sheet columns (the same as the CSV, see csv.js, with Tag 1-3 after Notes):
     Day, Date, Time, Type, Stop, Location, Location link, Coordinates, Notes, Tag 1, Tag 2, Tag 3, Day title, Area, Hours, Website
   - Day            number, 1 = first day. Empty = same day as the row above. Dropdown.
   - Date           a formula: Trip Info start date + Day - 1 (or a lookup of the trip's own dates when they are not consecutive).
   - Time           a real Excel time for 09:00-style entries; anything else ("Late lunch") stays text. Dropdown.
   - Type           dropdown fed by the Lists sheet = the app's types (CATS in store.js). Empty = guessed from the Stop name on import.
   - Stop / Location  what you do / where (the map pin). Location is a dropdown of saved places, or type a new one.
   - Location link  the place's Google Maps link; Coordinates "lat, lon" linked to OpenStreetMap (a pasted "35.68, 139.69" works too).
   - Tags           up to three predefined tags per stop, written back into the note as [Tag] on import.
   Header colours: green = fill these (Day, Time, Type, Stop), light green = fills itself (Date), dark = optional.
   Other sheets: Trip Info (name, dates, travelers, confirmations), How to fill, Lists (dropdown sources). */

const XLSX_LIB = 'exceljs.min.js';
const XL = { dark: 'FF06291B', green: 'FF099250', auto: 'FF5E9B7A', band: 'FFF5F8F4', line: 'FFDEE6E0', ink: 'FF06291B', mute: 'FF6B7A70', lime: 'FFD7F36B', link: 'FF1155CC' };
const XLSX_TAG_COLS = ['Tag 1', 'Tag 2', 'Tag 3'];
const XLSX_COLS = ['Day', 'Date', 'Time', 'Type', 'Stop', 'Location', 'Location link', 'Coordinates', 'Notes', ...XLSX_TAG_COLS, 'Day title', 'Area', 'Hours', 'Website'];
const XLSX_COLS_ZH = ['日數', '日期', '時間', '類別', '行程', '地點', '地圖連結', '座標', '備註', '標籤 1', '標籤 2', '標籤 3', '當日標題', '地區', '營業時間', '網站'];
const EXP_XLSX_COLS_ZH = ['日期', '項目', '類別', '金額', '付款人', '分攤方式', '換算金額', '幣別', '匯率', '分攤詳情'];
const xlsxIsZh = () => typeof language !== 'undefined' && language === 'zh';
const xlsxHeadLabels = (enCols, zhCols) => xlsxIsZh() ? zhCols : enCols;
const XLSX_ZH_DAY_ALIASES = {
  '日期': 'Date', '時間': 'Time', '时间': 'Time', '類別': 'Category', '类别': 'Category', '類型': 'Category', '类型': 'Category',
  '日數': 'Day', '日数': 'Day', '天數': 'Day', '天数': 'Day', '第幾天': 'Day', '第几天': 'Day',
  '行程': 'Title', '景點': 'Title', '景点': 'Title', '項目': 'Title', '项目': 'Title', '活動': 'Title', '活动': 'Title', '名稱': 'Title', '名称': 'Title',
  '地點': 'Map place', '地点': 'Map place', '位置': 'Map place', '地圖地點': 'Map place', '地图地点': 'Map place',
  '地圖連結': 'Gmaps', '地图链接': 'Gmaps', '地點連結': 'Gmaps', '坐标': 'Coords', '座標': 'Coords', '經緯度': 'Coords', '经纬度': 'Coords',
  '備註': 'Notes', '备注': 'Notes', '筆記': 'Notes', '笔记': 'Notes', '緯度': 'Lat', '纬度': 'Lat', '經度': 'Lon', '经度': 'Lon',
  '當日標題': 'Day title', '当日标题': 'Day title', '行程標題': 'Day title', '地區': 'Area', '地区': 'Area', '區域': 'Area', '区域': 'Area',
  '營業時間': 'Hours', '营业时间': 'Hours', '網站': 'Link', '网站': 'Link', '網址': 'Link', '网址': 'Link', '連結': 'Link', '链接': 'Link',
  '標籤1': 'Tag1', '標籤 1': 'Tag1', '标签1': 'Tag1', '標籤2': 'Tag2', '標籤 2': 'Tag2', '标签2': 'Tag2', '標籤3': 'Tag3', '標籤 3': 'Tag3', '标签3': 'Tag3'
};
const XLSX_ZH_EXP_ALIASES = {
  '日期': 'Date', '項目': 'Item', '项目': 'Item', '名稱': 'Item', '名称': 'Item', '類別': 'Category', '类别': 'Category',
  '金額': 'Amount', '金额': 'Amount', '付款人': 'Who paid', '分攤方式': 'How to split', '分摊方式': 'How to split',
  '換算金額': 'Converted', '换算金额': 'Converted', '幣別': 'Currency', '币别': 'Currency', '貨幣': 'Currency', '货币': 'Currency',
  '匯率': 'FX Rate', '汇率': 'FX Rate', '分攤詳情': 'Split details', '分摊详情': 'Split details'
};
const xlsxDayHeadOf = v => { const k = String(v ?? '').trim(); return XLSX_ZH_DAY_ALIASES[k] || (typeof csvHeadOf === 'function' ? csvHeadOf(k) : ''); };
const xlsxExpHeadOf = v => { const k = String(v ?? '').trim(); return XLSX_ZH_EXP_ALIASES[k] || (typeof expHeadOf === 'function' ? expHeadOf(k) : ''); };
const XLSX_FILL = ['Day', 'Time', 'Type', 'Stop'];                                   // green headers: the ones worth typing
const XLSX_W = { Day: 6, Date: 13, Time: 9, Type: 20, Stop: 30, Location: 26, 'Location link': 20, Coordinates: 20, Notes: 38, 'Tag 1': 13, 'Tag 2': 13, 'Tag 3': 13, 'Day title': 20, Area: 16, Hours: 16, Website: 26 };
const XLSX_HEAD_ROW = 5, XLSX_SPARE = 20;                                             // header on row 5; spare formatted rows to keep typing

const xlsxOsmUrl = c => `https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lon}#map=17/${c.lat}/${c.lon}`;
const xlsxIso = iso => { const [y, m, d] = iso.split('-').map(Number); return { y, m, d }; };
const xlsxDate = iso => { const { y, m, d } = xlsxIso(iso); return new Date(Date.UTC(y, m - 1, d)); };
const xlsxSerial = iso => { const { y, m, d } = xlsxIso(iso); return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5; };
const xlsxTime = raw => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(raw || '').trim()); return m && +m[1] < 24 && +m[2] < 60 ? (+m[1] * 60 + +m[2]) / 1440 : null; };
// [Tag] in a note -> Tag 1-3 columns (only the app's predefined tags, at most three); everything else stays in the note.
function xlsxSplitTags(note) {
  const tags = []; let rest = String(note || '');
  CSV_NOTE_TAGS.forEach(tg => { const re = new RegExp(`\\s*\\[${tg}\\]`, 'g'); if (tags.length < XLSX_TAG_COLS.length && re.test(rest)) { tags.push(tg); rest = rest.replace(re, ''); } });
  return { tags, note: rest.trim() };
}

/* ExcelJS styling helpers */
const xlBorder = () => { const s = { style: 'thin', color: { argb: XL.line } }; return { top: s, left: s, bottom: s, right: s }; };
const xlFill = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const xlFont = (o = {}) => ({ name: 'Arial', size: 10, color: { argb: XL.ink }, ...o });

function xlsxTitleBar(ws, cols, title, right) {
  ws.getRow(1).height = 26;
  for (let c = 1; c <= cols; c++) { const cell = ws.getCell(1, c); cell.fill = xlFill(XL.dark); cell.alignment = { vertical: 'middle' }; }
  const a = ws.getCell(1, 1); a.value = title; a.font = xlFont({ size: 11, bold: true, color: { argb: 'FFFFFFFF' } }); a.alignment = { horizontal: 'left', vertical: 'middle' };
  const z = ws.getCell(1, cols); z.value = right; z.font = xlFont({ size: 9, color: { argb: XL.lime } }); z.alignment = { horizontal: 'right', vertical: 'middle' };
}
function xlsxHeadRow(ws, row, labels, firstCol = 1, fillOf = () => XL.green) {
  ws.getRow(row).height = 20;
  labels.forEach((l, i) => {
    if (l == null) return;
    const c = ws.getCell(row, firstCol + i); c.value = l; c.font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } });
    c.fill = xlFill(fillOf(l, i)); c.alignment = { horizontal: 'center', vertical: 'middle' }; c.border = xlBorder();
  });
}

const VISIBLE_INPUT_COLS = new Set(['Day', 'Time', 'Stop', 'Location', 'Notes']);
const REQUIRED_INPUT_COLS = new Set(['Day', 'Stop']);

const ITIN_CAT_ZH_MAP = { sights: '景點', eat: '餐飲', shop: '購物', stay: '住宿', transit: '交通', relax: '放鬆' };
const ITIN_CAT_EN_MAP = { sights: 'Sights', eat: 'Eat', shop: 'Shop', stay: 'Stay', transit: 'Transit', relax: 'Relax' };

function xlsxItinRecords(tr, sample = false, blank = false) {
  const zh = xlsxIsZh();
  const catLbl = k => (zh ? (ITIN_CAT_ZH_MAP[k] || '景點') : (ITIN_CAT_EN_MAP[k] || 'Sights'));
  if (sample) {
    return [
      { id: '', day: 1, time: '09:30', title: zh ? '淺草寺與仲見世通' : 'Senso-ji Temple', place: zh ? '淺草寺 東京' : 'Senso-ji Temple, Tokyo', gUrl: 'https://www.google.com/maps/place/Senso-ji/@35.714765,139.796655,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d35.714765!4d139.796655', cat: catLbl('sights'), note: zh ? '早點去避開人潮' : 'Go early to beat crowds' },
      { id: '', day: 1, time: '12:30', title: zh ? '一蘭拉麵 淺草店' : 'Ichiran Ramen Asakusa', place: zh ? '一蘭拉麵 淺草' : 'Ichiran Asakusa', gUrl: '', cat: catLbl('eat'), note: zh ? '無需貼連結也可自動定位' : 'Auto-locates even without a link' },
      { id: '', day: 1, time: '17:00', title: zh ? 'Shibuya Sky 展望台' : 'Shibuya Sky', place: 'Shibuya Sky', gUrl: 'https://maps.apple.com/?ll=35.658462,139.702247&q=Shibuya+Sky', cat: catLbl('sights'), note: zh ? '已預約日落時段' : 'Sunset slot booked' },
      { id: '', day: 2, time: '10:00', title: zh ? '明治神宮' : 'Meiji Jingu Shrine', place: zh ? '明治神宮' : 'Meiji Jingu, Tokyo', gUrl: '', cat: catLbl('sights'), note: '' },
      { id: '', day: 2, time: '14:00', title: zh ? '表參道逛街 & 咖啡' : 'Omotesando shopping & cafe', place: zh ? '表參道' : 'Omotesando', gUrl: '', cat: catLbl('shop'), note: '' }
    ];
  }
  if (blank) {
    const days = tr.days.length ? tr.days : [{ date: todayIso() }];
    return days.flatMap((d, i) => Array.from({ length: 4 }, () => ({ id: '', day: i + 1, blank: true })));
  }
  const spotMap = new Map((tr.spots || []).map(s => [s.id, s]));
  const out = [];
  (tr.days || []).forEach((d, di) => {
    (d.items || []).forEach(it => {
      const sp = it.spotId ? spotMap.get(it.spotId) : null;
      const hasLL = sp && Number.isFinite(sp.lat) && Number.isFinite(sp.lon);
      const gUrl = sp?.gmaps || (hasLL ? `https://www.google.com/maps/search/?api=1&query=${sp.lat},${sp.lon}` : '');
      out.push({
        id: it.id || '',
        day: di + 1,
        time: it.time || '',
        title: it.title || '',
        place: sp?.name || '',
        gUrl,
        cat: catLbl(it.cat || sp?.cat || 'sights'),
        note: it.note || ''
      });
    });
  });
  return out;
}

/* Google-Sheets-first 2-Tab Bilingual Workbook:
   Tab 1: 行程 / Itinerary (Row 1 headers, Row 2 frozen totals, visible Map Link, auto Map Preview HYPERLINK, hidden _id, right-side Trip Setup/By Day/Categories)
   Tab 2: 開支 / Expenses (same Google-Sheets-first layout via expXlsxPopulateSheet) */
function xlsxBuild(ExcelJS, tr, now = new Date(), mode = 'export') {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Trips';
  wb.created = now;
  wb.subject = `tp_exported_at:${now.getTime()}`;

  const zh = xlsxIsZh();
  const sample = mode === 'sample', blank = mode === 'blank';
  const days = tr.days.length ? tr.days : [{ date: todayIso(), items: [] }];
  const start = days[0].date || todayIso();
  const recs = xlsxItinRecords(tr, sample, blank);

  const ws = wb.addWorksheet(zh ? '行程' : 'Itinerary', {
    properties: { tabColor: { argb: XL.green } },
    views: [{ state: 'frozen', ySplit: 2 }]
  });
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

  const C_DAY = 1, C_DATE = 2, C_TIME = 3, C_STOP = 4, C_LOC = 5, C_LINK = 6, C_CAT = 7, C_NOTE = 8, C_PREV = 9, C_ID = 10;
  const C_HELP = 12; // 1 spacer col (11) before right-side helper panel
  const hL0 = expXlsxColLetter(C_HELP), hL1 = expXlsxColLetter(C_HELP + 1);

  const dataStart = 3;
  const totalRows = Math.max(recs.length + (blank || sample ? 30 : 20), 40);
  const last = dataStart + totalRows - 1;

  [8, 13, 9, 26, 22, 26, 11, 28, 12, 10, 3, 15, 18].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.getColumn(C_ID).hidden = true;

  // Row 1: Clean Bilingual Headers
  const headers = [
    zh ? '日數' : 'Day',
    zh ? '日期' : 'Date',
    zh ? '時間' : 'Time',
    zh ? '行程' : 'Stop',
    zh ? '地點' : 'Location',
    zh ? '地圖連結 (選填)' : 'Map link (opt.)',
    zh ? '類別' : 'Type',
    zh ? '備註' : 'Notes',
    zh ? '地圖預覽' : 'Map preview',
    '_id'
  ];
  ws.getRow(1).height = 24;
  headers.forEach((lbl, i) => {
    const ci = i + 1, cell = ws.getCell(1, ci);
    const fill = [C_DAY, C_TIME, C_STOP, C_LOC, C_LINK].includes(ci) ? XL.green : (ci === C_DATE || ci === C_PREV) ? XL.auto : XL.dark;
    cell.value = lbl;
    cell.fill = xlFill(fill);
    cell.font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } });
    cell.alignment = { vertical: 'middle', horizontal: [C_DAY, C_TIME, C_PREV].includes(ci) ? 'center' : 'left' };
    cell.border = xlBorder();
  });

  // Row 2: Frozen Top Summary Row
  ws.getRow(2).height = 22;
  for (let ci = 1; ci <= C_PREV; ci++) {
    const cell = ws.getCell(2, ci);
    cell.fill = xlFill('FFEAF3EC');
    cell.font = xlFont({ bold: true, color: { argb: XL.dark } });
    cell.border = xlBorder();
  }
  ws.getCell(2, C_DAY).value = zh ? '合計' : 'Total';
  ws.getCell(2, C_DAY).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell(2, C_DATE).value = { formula: `IF(MAX(A${dataStart}:A${last})>0,MAX(A${dataStart}:A${last})&"${zh ? ' 天' : ' days'}","")`, result: `${days.length}${zh ? ' 天' : ' days'}` };
  ws.getCell(2, C_STOP).value = { formula: `COUNTA(D${dataStart}:D${last})&"${zh ? ' 個景點' : ' stops'}"`, result: `${recs.filter(r => r.title).length}${zh ? ' 個景點' : ' stops'}` };
  ws.getCell(2, C_LINK).value = { formula: `COUNTIF(F${dataStart}:F${last},"http*")&"${zh ? ' 個連結' : ' links'}"`, result: '' };

  // === Right-Side Helper Box 1: Trip Info (Start Date drives all auto-dates!) ===
  ws.getCell(1, C_HELP).value = zh ? '行程設定' : 'Trip Setup';
  ws.getCell(1, C_HELP).fill = xlFill(XL.dark); ws.getCell(1, C_HELP).font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } });
  ws.getCell(1, C_HELP + 1).value = zh ? '數值 (可修改)' : 'Value (Editable)';
  ws.getCell(1, C_HELP + 1).fill = xlFill(XL.dark); ws.getCell(1, C_HELP + 1).font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } });

  const infoRows = [
    [zh ? '出發日期' : 'Start date', xlsxDate(start), 'yyyy-mm-dd'],
    [zh ? '行程名稱' : 'Trip name', tr.name || '', null],
    [zh ? '總天數' : 'Total days', { formula: `MAX(A${dataStart}:A${last})`, result: days.length }, '0'],
    [zh ? '總景點' : 'Total stops', { formula: `COUNTA(D${dataStart}:D${last})`, result: recs.filter(r => r.title).length }, '0']
  ];
  infoRows.forEach(([lbl, val, fmt], i) => {
    const rr = 2 + i;
    const c0 = ws.getCell(rr, C_HELP), c1 = ws.getCell(rr, C_HELP + 1);
    c0.value = lbl; c0.font = xlFont({ bold: true }); c0.border = xlBorder();
    c1.value = val; c1.font = xlFont({ bold: i === 0 }); c1.border = xlBorder();
    if (fmt) c1.numFmt = fmt;
    if (i % 2) { c0.fill = xlFill(XL.band); c1.fill = xlFill(XL.band); }
  });
  const startDateRef = `$${hL1}$2`;

  // === Right-Side Helper Box 2: Day Stop Counts ===
  const dayHeadRow = 7;
  ws.getCell(dayHeadRow, C_HELP).value = zh ? '每日統計' : 'By Day';
  ws.getCell(dayHeadRow, C_HELP).fill = xlFill(XL.green); ws.getCell(dayHeadRow, C_HELP).font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } });
  ws.getCell(dayHeadRow, C_HELP + 1).value = zh ? '景點數' : 'Stops';
  ws.getCell(dayHeadRow, C_HELP + 1).fill = xlFill(XL.green); ws.getCell(dayHeadRow, C_HELP + 1).font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } });
  const dayShow = Math.min(Math.max(days.length, 4), 10);
  for (let i = 0; i < dayShow; i++) {
    const rr = dayHeadRow + 1 + i, dNum = i + 1;
    const c0 = ws.getCell(rr, C_HELP), c1 = ws.getCell(rr, C_HELP + 1);
    c0.value = zh ? `第 ${dNum} 天` : `Day ${dNum}`; c0.font = xlFont(); c0.border = xlBorder();
    c1.value = { formula: `COUNTIF($A$${dataStart}:$A$${last},${dNum})`, result: 0 }; c1.numFmt = '0'; c1.font = xlFont({ bold: true }); c1.border = xlBorder();
    if (i % 2) { c0.fill = xlFill(XL.band); c1.fill = xlFill(XL.band); }
  }

  // === Right-Side Helper Box 3: Localized Category List (feeds Type dropdown) ===
  const catHeadRow = dayHeadRow + dayShow + 2;
  const catRow0 = catHeadRow + 1;
  const catValues = Object.keys(ITIN_CAT_ZH_MAP).map(k => (zh ? ITIN_CAT_ZH_MAP[k] : ITIN_CAT_EN_MAP[k]));
  ws.getCell(catHeadRow, C_HELP).value = zh ? '類別清單' : 'Categories';
  ws.getCell(catHeadRow, C_HELP).fill = xlFill(XL.dark); ws.getCell(catHeadRow, C_HELP).font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } });
  catValues.forEach((lbl, i) => {
    const cell = ws.getCell(catRow0 + i, C_HELP);
    cell.value = lbl; cell.font = xlFont(); cell.border = xlBorder();
    if (i % 2) cell.fill = xlFill(XL.band);
  });
  const catLast = catRow0 + catValues.length - 1;

  // Quick 3-line guide
  const tipRow = catLast + 2;
  const tips = zh ? [
    '💡 填寫貼士：',
    '• 貼上 Google Maps / Apple Maps 連結會自動擷取座標；留空亦可在匯入時一鍵自動搜尋定位。',
    '• 修改「出發日期」會自動更新所有日期；點「地圖預覽」可直接開啟 Google Maps 核對。'
  ] : [
    '💡 Quick tips:',
    '• Paste Google/Apple Maps links for instant pins — or leave blank and tap Auto-locate on import.',
    '• Edit Start date to shift all dates; click Map preview to check any stop on Google Maps.'
  ];
  tips.forEach((txt, i) => {
    const cell = ws.getCell(tipRow + i, C_HELP);
    cell.value = txt;
    cell.font = xlFont({ size: 9, bold: i === 0, color: { argb: i === 0 ? XL.dark : XL.mute } });
  });

  // === Populate Main Data Rows (3..last) ===
  for (let r = dataStart; r <= last; r++) {
    const idx = r - dataStart, rec = recs[idx], band = idx % 2 === 1;
    for (let ci = 1; ci <= C_PREV; ci++) {
      const cell = ws.getCell(r, ci);
      cell.font = xlFont();
      cell.border = xlBorder();
      if (band) cell.fill = xlFill(XL.band);
      cell.alignment = {
        vertical: 'middle',
        wrapText: [C_STOP, C_LOC, C_NOTE].includes(ci),
        horizontal: [C_DAY, C_TIME, C_PREV].includes(ci) ? 'center' : 'left'
      };
    }
    ws.getCell(r, C_DAY).numFmt = '0';
    ws.getCell(r, C_DATE).numFmt = 'yyyy-mm-dd';
    ws.getCell(r, C_TIME).numFmt = 'hh:mm';
    ws.getCell(r, C_DATE).value = { formula: `IF(A${r}="","",${startDateRef}+A${r}-1)`, result: rec?.day ? xlsxDate(addDays(start, rec.day - 1)) : '' };

    const mapPrevFormula = `IF(F${r}<>"",HYPERLINK(F${r},"${zh ? '🗺 開啟' : '🗺 Open'}"),IF(E${r}<>"",HYPERLINK("https://www.google.com/maps/search/?api=1&query="&ENCODEURL(E${r}),"${zh ? '🗺 搜尋' : '🗺 Map'}"),IF(D${r}<>"",HYPERLINK("https://www.google.com/maps/search/?api=1&query="&ENCODEURL(D${r}),"${zh ? '🗺 搜尋' : '🗺 Map'}"), "")))`;
    ws.getCell(r, C_PREV).value = { formula: mapPrevFormula, result: rec?.title ? (zh ? '🗺 搜尋' : '🗺 Map') : '' };
    ws.getCell(r, C_PREV).font = xlFont({ color: { argb: XL.link }, underline: true });

    if (!rec) continue;
    if (rec.day) ws.getCell(r, C_DAY).value = rec.day;
    if (rec.blank) continue;
    if (rec.time) {
      const tm = xlsxTime(rec.time);
      ws.getCell(r, C_TIME).value = tm == null ? rec.time : tm;
    }
    if (rec.title) ws.getCell(r, C_STOP).value = rec.title;
    if (rec.place) ws.getCell(r, C_LOC).value = rec.place;
    if (rec.gUrl) {
      ws.getCell(r, C_LINK).value = rec.gUrl;
      ws.getCell(r, C_LINK).font = xlFont({ color: { argb: XL.link }, underline: true });
    }
    if (rec.cat) ws.getCell(r, C_CAT).value = rec.cat;
    if (rec.note) ws.getCell(r, C_NOTE).value = rec.note;
    if (rec.id) ws.getCell(r, C_ID).value = rec.id;
  }

  // Same-sheet Category dropdown
  ws.dataValidations.add(`G${dataStart}:G${last}`, {
    type: 'list', allowBlank: true, formulae: [`$${hL0}$${catRow0}:$${hL0}$${catLast}`], showErrorMessage: false
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: last, column: C_PREV } };

  /* ================= TAB 2: EXPENSES (NEW GOOGLE-SHEETS-FIRST LAYOUT) ================= */
  expXlsxPopulateSheet(wb, tr, now, mode);

  /* ================= TAB 3: SHOPPING LIST (JAPAN-READY BILINGUAL LAYOUT) ================= */
  shopXlsxPopulateSheet(wb, tr, now, mode);

  return wb;
}

function shopXlsxPopulateSheet(wb, tr, now = new Date(), mode = 'export') {
  const zh = xlsxIsZh();
  const sample = mode === 'sample', blank = mode === 'blank';
  const m0 = tr.members?.[0]?.name || (zh ? '你' : 'You');
  const m1 = tr.members?.[1]?.name || (zh ? '旅伴' : 'Partner');

  const ws = wb.addWorksheet(zh ? '購物清單' : 'Shopping', {
    properties: { tabColor: { argb: XL.green } },
    views: [{ state: 'frozen', ySplit: 2 }]
  });
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

  const C_STAT = 1, C_STORE = 2, C_NAME = 3, C_JP = 4, C_QTY = 5, C_PRICE = 6, C_CUR = 7, C_SUB = 8, C_FOR = 9, C_NOTE = 10, C_IMG = 11, C_ID = 12;
  const C_HELP = 14;
  const hL0 = expXlsxColLetter(C_HELP), hL1 = expXlsxColLetter(C_HELP + 1), hL2 = expXlsxColLetter(C_HELP + 2);

  let recs = [];
  if (sample) {
    recs = [
      { id: '', bought: false, store: '松本清 Matsumoto Kiyoshi', name: zh ? 'Loxonin S Premium 止痛藥' : 'Loxonin S Premium Pain Relief', jpName: 'ロキソニンSプレミアム', qty: 2, estPrice: 1200, estCur: 'JPY', forWho: m0, note: zh ? '藍色盒 24錠裝' : 'Blue box, 24 tablets', imgUrl: '' },
      { id: '', bought: false, store: '松本清 Matsumoto Kiyoshi', name: zh ? '資生堂 Fino 高效滲透護髮膜' : 'Shiseido Fino Hair Mask', jpName: 'フィーノ プレミアムタッチ 浸透美容液ヘアマスク', qty: 2, estPrice: 980, estCur: 'JPY', forWho: m1, note: zh ? '230g 罐裝' : '230g jar', imgUrl: '' },
      { id: '', bought: false, store: 'Donki 唐吉訶德', name: zh ? '蒸氣眼罩 (無香/薰衣草)' : 'MegRhythm Steam Eye Mask', jpName: 'めぐりズム 蒸気でホットアイマスク', qty: 3, estPrice: 1080, estCur: 'JPY', forWho: zh ? '手信 / 親友' : 'Souvenir', note: zh ? '12片裝 · 滿 ¥5,500 免稅' : '12-pack · Tax-free > ¥5,500', imgUrl: '' },
      { id: '', bought: true, store: '機場免稅店 Airport Duty Free', name: zh ? '白色戀人 18枚入' : 'Shiroi Koibito (18 pcs)', jpName: '白い恋人 18枚入', qty: 2, estPrice: 1550, estCur: 'JPY', forWho: zh ? '手信 / 親友' : 'Souvenir', note: zh ? '離境禁區買最方便' : 'Buy airside before boarding', imgUrl: '' }
    ];
  } else if (!blank) {
    const memberMap = new Map((tr.members || []).map(m => [m.id, m.name]));
    recs = (tr.shopping || []).map(x => ({
      id: x.id || '',
      bought: Boolean(x.bought),
      store: x.store || '',
      name: x.name || '',
      jpName: x.jpName || '',
      qty: x.qty || 1,
      estPrice: x.estPrice || 0,
      estCur: x.estCur || 'JPY',
      forWho: memberMap.get(x.forWho) || x.forWho || '',
      note: x.note || '',
      imgUrl: /^https?:\/\//i.test(x.imgUrl || '') ? x.imgUrl : ''
    }));
  }

  const dataStart = 3;
  const totalRows = Math.max(recs.length + 30, 40);
  const last = dataStart + totalRows - 1;

  [11, 22, 24, 28, 7, 12, 8, 13, 13, 24, 24, 10, 3, 20, 9, 13].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  ws.getColumn(C_ID).hidden = true;

  const headers = [
    zh ? '狀態' : 'Status',
    zh ? '店舖 / 地點' : 'Store / Location',
    zh ? '商品名稱' : 'Item',
    zh ? '日文原名 (問店員用)' : 'Japanese name (for staff)',
    zh ? '數量' : 'Qty',
    zh ? '預估單價' : 'Est. price',
    zh ? '幣別' : 'Cur',
    zh ? '小計' : 'Subtotal',
    zh ? '幫邊個買' : 'For',
    zh ? '備註 / 規格' : 'Notes / Variant',
    zh ? '圖片連結' : 'Image URL',
    '_id'
  ];
  ws.getRow(1).height = 24;
  headers.forEach((lbl, i) => {
    const ci = i + 1, cell = ws.getCell(1, ci);
    const fill = [C_STORE, C_NAME, C_JP, C_QTY, C_PRICE].includes(ci) ? XL.green : ci === C_SUB ? XL.auto : XL.dark;
    cell.value = lbl;
    cell.fill = xlFill(fill);
    cell.font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } });
    cell.alignment = { vertical: 'middle', horizontal: [C_QTY, C_PRICE, C_SUB].includes(ci) ? 'right' : [C_STAT, C_CUR].includes(ci) ? 'center' : 'left' };
    cell.border = xlBorder();
  });

  // Row 2: Frozen Top Totals
  ws.getRow(2).height = 22;
  for (let ci = 1; ci <= C_IMG; ci++) {
    const cell = ws.getCell(2, ci);
    cell.fill = xlFill('FFEAF3EC');
    cell.font = xlFont({ bold: true, color: { argb: XL.dark } });
    cell.border = xlBorder();
  }
  const doneTok = zh ? '✅ 已買' : '✅ Bought';
  const todoTok = zh ? '⬜ 待買' : '⬜ To buy';
  ws.getCell(2, C_STAT).value = { formula: `COUNTIF(A${dataStart}:A${last},"✅*")&"/"&COUNTA(C${dataStart}:C${last})`, result: '' };
  ws.getCell(2, C_STAT).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell(2, C_NAME).value = { formula: `COUNTA(C${dataStart}:C${last})&"${zh ? ' 件商品' : ' items'}"`, result: `${recs.length}${zh ? ' 件商品' : ' items'}` };
  ws.getCell(2, C_QTY).value = { formula: `SUM(E${dataStart}:E${last})`, result: 0 };
  ws.getCell(2, C_QTY).numFmt = '0';
  ws.getCell(2, C_SUB).value = { formula: `SUM(H${dataStart}:H${last})`, result: 0 };
  ws.getCell(2, C_SUB).numFmt = '#,##0';

  // Right-side Helper Box 1: Status options (drives dropdown)
  ws.getCell(1, C_HELP).value = zh ? '狀態選項' : 'Status';
  ws.getCell(1, C_HELP).fill = xlFill(XL.dark); ws.getCell(1, C_HELP).font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } });
  [todoTok, doneTok].forEach((st, i) => {
    const cell = ws.getCell(2 + i, C_HELP);
    cell.value = st; cell.font = xlFont(); cell.border = xlBorder();
  });

  // Right-side Helper Box 2: By Store Summary
  const stHead = 5;
  const stores = [...new Set([...recs.map(r => r.store).filter(Boolean), '松本清 Matsumoto Kiyoshi', 'Donki 唐吉訶德', 'Bic Camera', '機場免稅店 Airport Duty Free'])].slice(0, 8);
  (zh ? ['店舖統計', '件數', '預估小計'] : ['By Store', 'Items', 'Est. Total']).forEach((lbl, i) => {
    const cell = ws.getCell(stHead, C_HELP + i);
    cell.value = lbl; cell.fill = xlFill(XL.green); cell.font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } }); cell.border = xlBorder();
  });
  stores.forEach((st, i) => {
    const rr = stHead + 1 + i;
    const c0 = ws.getCell(rr, C_HELP), c1 = ws.getCell(rr, C_HELP + 1), c2 = ws.getCell(rr, C_HELP + 2);
    c0.value = st; c0.font = xlFont(); c0.border = xlBorder();
    c1.value = { formula: `COUNTIF($B$${dataStart}:$B$${last},${hL0}${rr})`, result: 0 }; c1.numFmt = '0'; c1.font = xlFont({ bold: true }); c1.border = xlBorder();
    c2.value = { formula: `SUMIF($B$${dataStart}:$B$${last},${hL0}${rr},$H$${dataStart}:$H$${last})`, result: 0 }; c2.numFmt = '#,##0'; c2.font = xlFont(); c2.border = xlBorder();
    if (i % 2) [c0, c1, c2].forEach(c => { c.fill = xlFill(XL.band); });
  });

  for (let r = dataStart; r <= last; r++) {
    const idx = r - dataStart, rec = recs[idx], band = idx % 2 === 1;
    for (let ci = 1; ci <= C_IMG; ci++) {
      const cell = ws.getCell(r, ci);
      cell.font = xlFont(); cell.border = xlBorder();
      if (band) cell.fill = xlFill(XL.band);
      cell.alignment = {
        vertical: 'middle',
        wrapText: [C_NAME, C_JP, C_NOTE].includes(ci),
        horizontal: [C_QTY, C_PRICE, C_SUB].includes(ci) ? 'right' : [C_STAT, C_CUR].includes(ci) ? 'center' : 'left'
      };
    }
    ws.getCell(r, C_QTY).numFmt = '0';
    ws.getCell(r, C_PRICE).numFmt = '#,##0.##';
    ws.getCell(r, C_SUB).numFmt = '#,##0.##';
    ws.getCell(r, C_SUB).value = { formula: `IF(F${r}="","",ROUND(IF(E${r}="",1,E${r})*F${r},2))`, result: rec && rec.estPrice ? rec.estPrice * (rec.qty || 1) : '' };

    if (!rec) continue;
    ws.getCell(r, C_STAT).value = rec.bought ? doneTok : todoTok;
    if (rec.store) ws.getCell(r, C_STORE).value = rec.store;
    if (rec.name) ws.getCell(r, C_NAME).value = rec.name;
    if (rec.jpName) ws.getCell(r, C_JP).value = rec.jpName;
    ws.getCell(r, C_QTY).value = rec.qty || 1;
    if (rec.estPrice > 0) ws.getCell(r, C_PRICE).value = rec.estPrice;
    ws.getCell(r, C_CUR).value = rec.estCur || 'JPY';
    if (rec.forWho) ws.getCell(r, C_FOR).value = rec.forWho;
    if (rec.note) ws.getCell(r, C_NOTE).value = rec.note;
    if (rec.imgUrl) {
      ws.getCell(r, C_IMG).value = rec.imgUrl;
      ws.getCell(r, C_IMG).font = xlFont({ color: { argb: XL.link }, underline: true });
    }
    if (rec.id) ws.getCell(r, C_ID).value = rec.id;
  }

  ws.dataValidations.add(`A${dataStart}:A${last}`, {
    type: 'list', allowBlank: true, formulae: [`$${hL0}$2:$${hL0}$3`], showErrorMessage: false
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: last, column: C_IMG } };
}

// Cell value -> plain text, whatever ExcelJS hands back (rich text, hyperlinks, formula results, dates, numbers).
function xlsxCellText(v, kind) {
  if (v == null) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') { const p = n => String(n).padStart(2, '0'); return kind === 'Time' ? `${p(v.getUTCHours())}:${p(v.getUTCMinutes())}` : `${v.getUTCFullYear()}-${p(v.getUTCMonth() + 1)}-${p(v.getUTCDate())}`; }
  if (typeof v === 'number') {
    if (kind === 'Time' && v >= 0 && v < 1) { const m = Math.round(v * 1440); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
    if (kind === 'Date' && v > 20000) return xlsxCellText(new Date(Math.round((v - 25569) * 864e5)), 'Date');
    return String(v);
  }
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map(x => x.text).join('');
    if ('result' in v) return xlsxCellText(v.result, kind);
    if (v.text != null) return xlsxCellText(v.text, kind);
    if (v.error) return '';
    return '';
  }
  return String(v).trim();
}
/* .xlsx -> { grid, exportedAt } (prefers 行程/Itinerary/Input sheet, 100% backward-compatible with older templates). */
async function xlsxReadGrid(ExcelJS, buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  let exportedAt = 0;
  const sm = /tp_exported_at:(\d+)/.exec(String(wb.subject || ''));
  if (sm) exportedAt = Number(sm[1]) || 0;

  let pick = null;
  const priority = ws => {
    const n = String(ws.name || '').trim();
    if (/^(?:行程|itinerary)$/i.test(n)) return 3;
    if (n === 'Input') return 2;
    if (/^(?:expenses|開支|开支)$/i.test(n)) return -1;
    return 0;
  };
  for (const ws of [...wb.worksheets].sort((a, b) => priority(b) - priority(a))) {
    if (priority(ws) < 0) continue;
    for (let r = 1; r <= Math.min(15, ws.rowCount) && !pick; r++) {
      const rawRow = [];
      let known = 0;
      ws.getRow(r).eachCell({ includeEmpty: false }, (c, ci) => {
        const txt = xlsxCellText(c.value).trim();
        if (!txt) return;
        rawRow[ci] = txt;
        if (xlsxDayHeadOf(txt) || /^(?:_id|_tp_id|地圖連結|map\s*link|地圖預覽|map\s*preview)/i.test(txt)) known++;
      });
      if (known >= 3) pick = { ws, r, rawRow };
    }
    if (pick) break;
  }
  if (!pick) throw Error('Header row not recognised. Use the template columns.');

  const { ws, r: hr, rawRow } = pick;
  const cols = [];
  const maxC = Math.max(ws.columnCount || 0, rawRow.length);
  for (let ci = 1; ci <= maxC; ci++) {
    const h = rawRow[ci];
    if (h && /^(?:行程設定|trip\s*setup)/i.test(h)) break;
    if (h) cols.push(ci);
  }

  const grid = [cols.map(ci => rawRow[ci])];
  for (let r = hr + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const vals = cols.map(ci => {
      const h = xlsxDayHeadOf(rawRow[ci]);
      const v = row.getCell(ci).value;
      if ((h === 'Gmaps' || /^(?:地圖連結|map\s*link)/i.test(rawRow[ci])) && v && typeof v === 'object' && v.hyperlink) return String(v.hyperlink);
      return xlsxCellText(v, h === 'Time' ? 'Time' : h === 'Date' ? 'Date' : '').trim();
    });
    if (vals.some(x => x)) grid.push(vals);
  }
  if (grid.length < 2) throw Error('The file has no rows.');
  return { grid, exportedAt };
}

/* ---------- UI ---------- */
// ExcelJS is ~0.9 MB, so it loads on the first export and stays cached for offline use.
// Tries the copy shipped with the app first, then two CDNs (a host that skipped the vendor/ folder, a stale cache or a
// blocked file no longer breaks the export). Each try checks that ExcelJS really arrived.
const XLSX_SOURCES = [XLSX_LIB, 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js'];
let xlsxLoading = null;
function xlsxLoad() {
  if (window.ExcelJS?.Workbook) return Promise.resolve();
  return xlsxLoading ||= (async () => {
    for (const src of XLSX_SOURCES) {
      const ok = await new Promise(res => {
        const s = document.createElement('script'); s.src = src; s.async = true;
        const timer = setTimeout(() => { s.remove(); res(false); }, 20000);
        s.onload = () => { clearTimeout(timer); res(!!window.ExcelJS?.Workbook); };
        s.onerror = () => { clearTimeout(timer); s.remove(); res(false); };
        document.head.appendChild(s);
      });
      if (ok) return;
    }
    xlsxLoading = null;
    throw Error(navigator.onLine ? 'Could not load the Excel library. Try again in a moment.' : 'Could not load the Excel library. Connect once, then try again.');
  })();
}
async function xlsxExport(tr) {
  if (!tr.days.length && !(tr.expenses || []).length) return toast('Nothing to export yet.');
  toast('Building Excel…');
  try {
    await xlsxLoad();
    const wb = xlsxBuild(window.ExcelJS, tr), buf = await wb.xlsx.writeBuffer(), n = tr.days.reduce((a, d) => a + d.items.length, 0);
    await saveFile(`${slug(tr.name)}-trip.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    toast(`${t('Exported')} ${n} ${t('stops')} · ${(tr.expenses || []).length} ${t('expenses')}`);
  } catch (e) { toast(e.message || 'Export failed.'); }
}

async function xlsxTemplateDownload(tr, sample = false) {
  toast('Building Excel…');
  try {
    await xlsxLoad();
    const buf = await xlsxBuild(window.ExcelJS, tr, new Date(), sample ? 'sample' : 'blank').xlsx.writeBuffer();
    await saveFile(`${slug(tr.name)}-itinerary-${sample ? 'sample' : 'template'}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  } catch (e) { toast(e.message || 'Export failed.'); }
}
async function xlsxReadFile(f) {
  if (f.size > 8e6) throw Error('File is too large.');
  await xlsxLoad();
  return xlsxReadGrid(window.ExcelJS, await f.arrayBuffer());
}

/* ==========================================================================
   Expenses Excel (Export Excel, Blank Template, Sample & Import)
   Shares the exact XL palette, Arial typography, title bar, header row and
   sheet pattern as the Days tab workbook above so both templates look like
   one coherent system and round-trip cleanly.
   ========================================================================== */

const EXP_XLSX_COLS = ['Date', 'Item', 'Category', 'Amount', 'Who paid', 'How to split', 'Converted', 'Currency', 'FX Rate', 'Split details'];
const EXP_XLSX_FILL = ['Date', 'Item', 'Category', 'Amount', 'Who paid', 'How to split'];
const EXP_XLSX_W = { Date: 13, Item: 28, Category: 16, Amount: 13, 'Who paid': 20, 'How to split': 14, Converted: 14, Currency: 11, 'FX Rate': 11, 'Split details': 32 };
const EXP_XLSX_MODES = ['Equal', 'Exact', 'Percent', 'Shares'];
const EXP_XLSX_CURS = ['HKD', 'JPY', 'USD', 'EUR', 'GBP', 'TWD', 'CNY', 'KRW', 'SGD', 'THB', 'AUD'];
const EXP_XLSX_HEAD_ROW = 5, EXP_XLSX_SPARE = 25, EXP_MEMBER_ROW0 = 6, EXP_MEMBER_MAX = 30;

const expModeLabel = m => ({ equal: 'Equal', exact: 'Exact', percent: 'Percent', shares: 'Shares' }[String(m || 'equal').toLowerCase()] || 'Equal');

function expFormatPayers(tr, e) {
  const entries = Object.entries(e.paid || {}).filter(([, v]) => v > 0);
  if (entries.length === 1) return memberName(tr, entries[0][0]);
  return entries.map(([id, v]) => `${memberName(tr, id)}: ${(v / 100).toFixed(2)}`).join(', ');
}

function expFormatSplitDetails(tr, e) {
  const mode = (e.mode || 'equal').toLowerCase();
  const owedIds = Object.keys(e.owed || {});
  if (mode === 'equal') {
    if (owedIds.length === tr.members.length && tr.members.every(m => owedIds.includes(m.id))) return '';
    return owedIds.map(id => memberName(tr, id)).join(', ');
  }
  if (mode === 'exact') return owedIds.map(id => `${memberName(tr, id)}: ${((e.owed[id] || 0) / 100).toFixed(2)}`).join(', ');
  if (mode === 'percent') return owedIds.map(id => `${memberName(tr, id)}: ${e.weights?.[id] ?? 0}%`).join(', ');
  if (mode === 'shares') return owedIds.map(id => `${memberName(tr, id)}: ${e.weights?.[id] ?? 1}`).join(', ');
  return '';
}

const EXP_CAT_ZH_MAP = { Food: '餐飲', Transport: '交通', Stay: '住宿', Shopping: '購物', Activity: '活動', Other: '其他' };
const EXP_FX_DEFAULTS_TO_HKD = { HKD: 1, JPY: 0.052, USD: 7.78, TWD: 0.24, KRW: 0.0056, EUR: 8.45, GBP: 9.85, THB: 0.225, SGD: 5.82, CNY: 1.07 };

function expXlsxColLetter(n) {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

function expXlsxSeedRate(from, to) {
  if (from === to) return 1;
  if (typeof fxLast === 'function') {
    const cached = fxLast(from, to);
    if (cached && cached.rate > 0) return +Number(cached.rate).toPrecision(5);
  }
  const fHkd = EXP_FX_DEFAULTS_TO_HKD[from], tHkd = EXP_FX_DEFAULTS_TO_HKD[to];
  if (fHkd && tHkd) return +(fHkd / tHkd).toPrecision(5);
  return 1;
}

function expXlsxRecords(tr) {
  const dayDate = id => tr.days.find(d => d.id === id)?.date || '';
  const zh = xlsxIsZh();
  const catLabel = c => (zh ? (EXP_CAT_ZH_MAP[c] || c || '其他') : (c || 'Other'));
  const mIds = (tr.members || []).map(m => m.id);
  const tripCur = tr.currency || 'HKD';
  const zeroDec = c => ['JPY', 'KRW', 'TWD', 'VND', 'IDR'].includes(String(c || '').toUpperCase());

  return [...(tr.expenses || [])]
    .sort((a, b) => (dayDate(a.dayId) || '9').localeCompare(dayDate(b.dayId) || '9') || (a.created || 0) - (b.created || 0))
    .map(e => {
      const billCur = e.orig ? e.orig.cur : tripCur;
      const billAmt = e.orig ? e.orig.amount : +(e.amount / 100).toFixed(zeroDec(tripCur) ? 0 : 2);
      const rate = e.orig ? e.orig.rate : 1;
      const mode = (e.mode || 'equal').toLowerCase();
      const owedIds = Object.keys(e.owed || {}).filter(id => (e.owed[id] || 0) > 0);
      const personVals = {};

      if (mode === 'equal') {
        // Leave blank if equal across ALL members; put ✓ in included columns if subset
        if (owedIds.length > 0 && owedIds.length < mIds.length) {
          owedIds.forEach(id => { personVals[id] = '✓'; });
        }
      } else if (mode === 'percent' && e.weights) {
        owedIds.forEach(id => { personVals[id] = `${e.weights[id] ?? 0}%`; });
      } else {
        // Exact or Shares -> write exact amounts in bill currency so user can edit directly in Sheets
        const totalTrip = e.amount || 1;
        owedIds.forEach(id => {
          const shareBill = e.orig ? (e.owed[id] / totalTrip) * billAmt : e.owed[id] / 100;
          personVals[id] = +shareBill.toFixed(zeroDec(billCur) ? 0 : 2);
        });
      }

      return {
        id: e.id || '',
        date: dayDate(e.dayId),
        item: e.name || '',
        category: catLabel(e.category || 'Other'),
        amount: billAmt,
        whoPaid: expFormatPayers(tr, e),
        split: expModeLabel(e.mode),
        converted: +(e.amount / 100).toFixed(zeroDec(tripCur) ? 0 : 2),
        currency: billCur,
        rate,
        details: expFormatSplitDetails(tr, e),
        personVals
      };
    });
}

function expXlsxSampleRecords(tr) {
  const zh = xlsxIsZh();
  const days = tr.days.length ? tr.days : [{ date: todayIso() }];
  const d0 = days[0].date, d1 = days[Math.min(1, days.length - 1)].date, d2 = days[Math.min(2, days.length - 1)].date;
  const members = tr.members.length >= 2 ? tr.members : [{ id: 'm1', name: zh ? '你' : 'You' }, { id: 'm2', name: zh ? '旅伴' : 'Partner' }];
  const m1 = members[0], m2 = members[1];
  const cur = tr.currency || 'HKD';
  const fxCur = cur === 'JPY' ? 'HKD' : 'JPY';
  const fxRate = expXlsxSeedRate(fxCur, cur);
  const cat = c => (zh ? (EXP_CAT_ZH_MAP[c] || c) : c);

  return [
    { id: '', date: d0, item: zh ? '機場快線 / 交通' : 'Airport Express', category: cat('Transport'), amount: cur === 'JPY' ? 3200 : 200, whoPaid: m1.name, currency: cur, rate: 1, personVals: {} },
    { id: '', date: d0, item: zh ? '酒店住宿 (2晚)' : 'Hotel stay (2 nights)', category: cat('Stay'), amount: cur === 'JPY' ? 28000 : 1800, whoPaid: m1.name, currency: cur, rate: 1, personVals: {} },
    { id: '', date: d1, item: zh ? '一蘭拉麵晚餐' : 'Ichiran Ramen dinner', category: cat('Food'), amount: fxCur === 'JPY' ? 4200 : 220, whoPaid: m2.name, currency: fxCur, rate: fxRate, personVals: { [m1.id]: '✓', [m2.id]: '✓' } },
    { id: '', date: d1, item: zh ? '手信與藥妝' : 'Souvenirs & drugstore', category: cat('Shopping'), amount: fxCur === 'JPY' ? 10000 : 500, whoPaid: m1.name, currency: fxCur, rate: fxRate, personVals: { [m1.id]: fxCur === 'JPY' ? 6000 : 300, [m2.id]: fxCur === 'JPY' ? 4000 : 200 } },
    { id: '', date: d2, item: zh ? '景點門票' : 'Attraction tickets', category: cat('Activity'), amount: fxCur === 'JPY' ? 5400 : 280, whoPaid: m2.name, currency: fxCur, rate: fxRate, personVals: { [m1.id]: '60%', [m2.id]: '40%' } }
  ];
}

/* Google-Sheets-first 1-Main-Tab Expense Sheet Builder (shared by standalone & combined workbooks):
   Row 1: Bilingual Headers | Row 2: Frozen Live Totals | Rows 3..N: Data
   Right side: Live FX Rate Box (editable, drives Converted col) + Live Settlement Box + Live Category Summary */
function expXlsxBuild(ExcelJS, tr, now = new Date(), mode = 'export') {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Trips';
  wb.created = now;
  expXlsxPopulateSheet(wb, tr, now, mode);
  return wb;
}

function expXlsxPopulateSheet(wb, tr, now = new Date(), mode = 'export') {
  wb.subject = `tp_exported_at:${now.getTime()}`;

  const zh = xlsxIsZh();
  const sample = mode === 'sample', blank = mode === 'blank';
  const cur = (tr.currency || 'HKD').toUpperCase();
  const zeroDec = ['JPY', 'KRW', 'TWD', 'VND', 'IDR'].includes(cur);
  const curFmt = zeroDec ? '#,##0' : '#,##0.00';

  const baseMembers = tr.members.length
    ? tr.members.map(m => ({ id: m.id, name: m.name }))
    : [{ id: 'm1', name: zh ? '你' : 'You' }, { id: 'm2', name: zh ? '旅伴' : 'Partner' }];
  const members = sample && baseMembers.length < 2
    ? [...baseMembers, { id: 'm2', name: zh ? '旅伴' : 'Partner' }]
    : baseMembers;
  const M = members.length;

  const sheetName = zh ? '開支' : 'Expenses';
  const ex = wb.addWorksheet(sheetName, {
    properties: { tabColor: { argb: XL.green } },
    views: [{ state: 'frozen', ySplit: 2 }]
  });
  ex.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

  // Main table column indices (1-based)
  const C_DATE = 1, C_ITEM = 2, C_AMT = 3, C_CUR = 4, C_PAID = 5, C_CAT = 6, C_CONV = 7;
  const C_P0 = 8;
  const C_P1 = C_P0 + M - 1;
  const C_CHECK = C_P1 + 1;
  const C_ID = C_CHECK + 1; // hidden column for Tier-1 diff tracking
  const C_HELP = C_ID + 2;  // right-side helper boxes start after 1 spacer column

  const p0L = expXlsxColLetter(C_P0), p1L = expXlsxColLetter(C_P1);
  const ckL = expXlsxColLetter(C_CHECK);
  const fxCurCol = expXlsxColLetter(C_HELP), fxRateCol = expXlsxColLetter(C_HELP + 1);
  const balCol0 = C_HELP, balL0 = expXlsxColLetter(balCol0), balL1 = expXlsxColLetter(balCol0 + 1), balL2 = expXlsxColLetter(balCol0 + 2), balL3 = expXlsxColLetter(balCol0 + 3);

  const recs = sample ? expXlsxSampleRecords(tr) : blank ? [] : expXlsxRecords(tr);
  const dataStart = 3;
  const totalDataRows = Math.max(recs.length + (blank || sample ? 35 : 25), 40);
  const last = dataStart + totalDataRows - 1;

  // Set column widths
  const colWidths = [
    13, // Date
    28, // Item
    13, // Amount
    9,  // Currency
    14, // Paid by
    12, // Category
    15, // Converted
    ...members.map(() => 11),
    18, // Check
    10, // _id (hidden)
    3,  // spacer
    14, // Helper col 1
    14, // Helper col 2
    14, // Helper col 3
    14  // Helper col 4
  ];
  colWidths.forEach((w, i) => { ex.getColumn(i + 1).width = w; });
  ex.getColumn(C_ID).hidden = true;

  // Row 1: Clean Bilingual Headers
  const headers = [
    zh ? '日期' : 'Date',
    zh ? '項目' : 'Item',
    zh ? '金額' : 'Amount',
    zh ? '幣別' : 'Currency',
    zh ? '付款人' : 'Paid by',
    zh ? '類別' : 'Category',
    zh ? `換算 (${cur})` : `Converted (${cur})`,
    ...members.map(m => m.name),
    zh ? '核對' : 'Check',
    '_id'
  ];
  ex.getRow(1).height = 24;
  headers.forEach((label, i) => {
    const ci = i + 1;
    const cell = ex.getCell(1, ci);
    const fillArgb = ci <= C_CAT ? XL.green : (ci === C_CONV || ci === C_CHECK) ? XL.auto : XL.dark;
    cell.value = label;
    cell.fill = xlFill(fillArgb);
    cell.font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } });
    cell.alignment = { vertical: 'middle', horizontal: [C_AMT, C_CONV].includes(ci) || (ci >= C_P0 && ci <= C_P1) ? 'right' : 'left' };
    cell.border = xlBorder();
  });

  // Row 2: Frozen Top Totals Row (always visible, never overwritten when adding rows)
  ex.getRow(2).height = 22;
  for (let ci = 1; ci <= C_CHECK; ci++) {
    const cell = ex.getCell(2, ci);
    cell.fill = xlFill('FFEAF3EC');
    cell.font = xlFont({ bold: true, color: { argb: XL.dark } });
    cell.border = xlBorder();
  }
  ex.getCell(2, C_DATE).value = zh ? '合計' : 'Total';
  ex.getCell(2, C_ITEM).value = { formula: `COUNTA(B${dataStart}:B${last})&"${zh ? ' 筆開支' : ' bills'}"`, result: `${recs.length}${zh ? ' 筆開支' : ' bills'}` };
  ex.getCell(2, C_CONV).value = { formula: `SUM(G${dataStart}:G${last})`, result: recs.reduce((s, r) => s + (r.converted || 0), 0) };
  ex.getCell(2, C_CONV).numFmt = curFmt;
  ex.getCell(2, C_CONV).alignment = { horizontal: 'right', vertical: 'middle' };
  members.forEach((m, i) => {
    const ci = C_P0 + i, colL = expXlsxColLetter(ci);
    const cell = ex.getCell(2, ci);
    cell.value = { formula: `SUM(${colL}${dataStart}:${colL}${last})`, result: 0 };
    cell.numFmt = '#,##0.##';
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  ex.getCell(2, C_CHECK).value = { formula: `IF(COUNTIF(${ckL}${dataStart}:${ckL}${last},"⚠*")=0,"${zh ? '✓ 全部正常' : '✓ All OK'}","⚠ "&COUNTIF(${ckL}${dataStart}:${ckL}${last},"⚠*")&"${zh ? ' 項異常' : ' issues'}")`, result: zh ? '✓ 全部正常' : '✓ All OK' };

  // === Right-Side Helper Box 1: Live FX Rate Table ===
  const usedCurs = [...new Set([cur, ...recs.map(r => (r.currency || cur).toUpperCase()), ...EXP_XLSX_CURS])].slice(0, 10);
  const fxRow0 = 2, fxLast = fxRow0 + usedCurs.length - 1;
  ex.getCell(1, C_HELP).value = zh ? '匯率表 (可修改)' : 'FX Rates (Editable)';
  ex.getCell(1, C_HELP).fill = xlFill(XL.dark); ex.getCell(1, C_HELP).font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } });
  ex.getCell(1, C_HELP + 1).value = zh ? `1 外幣 → ${cur}` : `1 Unit → ${cur}`;
  ex.getCell(1, C_HELP + 1).fill = xlFill(XL.dark); ex.getCell(1, C_HELP + 1).font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } });
  usedCurs.forEach((code, idx) => {
    const rr = fxRow0 + idx;
    const cCell = ex.getCell(rr, C_HELP), rCell = ex.getCell(rr, C_HELP + 1);
    const recRate = recs.find(x => (x.currency || '').toUpperCase() === code && x.rate > 0)?.rate;
    cCell.value = code; cCell.font = xlFont({ bold: code === cur }); cCell.border = xlBorder();
    rCell.value = code === cur ? 1 : (recRate || expXlsxSeedRate(code, cur));
    rCell.numFmt = '0.####'; rCell.font = xlFont(); rCell.border = xlBorder();
    if (idx % 2) { cCell.fill = xlFill(XL.band); rCell.fill = xlFill(XL.band); }
  });

  // === Right-Side Helper Box 2: Live Settlement Summary (Paid / Est. Share / Net) ===
  const balHeadRow = fxLast + 2;
  const balRow0 = balHeadRow + 1;
  const balHeaders = zh ? ['成員', '已付', '平均+指定', '參考結餘'] : ['Member', 'Paid', 'Share (est.)', 'Est. Net'];
  balHeaders.forEach((lbl, i) => {
    const cell = ex.getCell(balHeadRow, balCol0 + i);
    cell.value = lbl; cell.fill = xlFill(XL.green); cell.font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } }); cell.border = xlBorder();
    cell.alignment = { horizontal: i === 0 ? 'left' : 'right', vertical: 'middle' };
  });
  members.forEach((m, idx) => {
    const rr = balRow0 + idx;
    const pColL = expXlsxColLetter(C_P0 + idx);
    const cName = ex.getCell(rr, balCol0);
    const cPaid = ex.getCell(rr, balCol0 + 1);
    const cShare = ex.getCell(rr, balCol0 + 2);
    const cNet = ex.getCell(rr, balCol0 + 3);
    cName.value = m.name; cName.font = xlFont({ bold: true }); cName.border = xlBorder();
    cPaid.value = { formula: `SUMIF($E$${dataStart}:$E$${last},${balL0}${rr},$G$${dataStart}:$G$${last})`, result: 0 };
    cPaid.numFmt = curFmt; cPaid.font = xlFont(); cPaid.border = xlBorder();
    // Bulletproof non-array formula: equal-row share + exact column sum (approximate if mixed FX exact, exact when home currency)
    cShare.value = { formula: `ROUND(SUMIF($${ckL}$${dataStart}:$${ckL}$${last},"${zh ? '✓ 平均' : '✓ Equal'}",$G$${dataStart}:$G$${last})/${M}+SUM(${pColL}${dataStart}:${pColL}${last}),${zeroDec ? 0 : 2})`, result: 0 };
    cShare.numFmt = curFmt; cShare.font = xlFont(); cShare.border = xlBorder();
    cNet.value = { formula: `${balL1}${rr}-${balL2}${rr}`, result: 0 };
    cNet.numFmt = `+${curFmt};-${curFmt};0`; cNet.font = xlFont({ bold: true }); cNet.border = xlBorder();
    if (idx % 2) [cName, cPaid, cShare, cNet].forEach(c => { c.fill = xlFill(XL.band); });
  });
  const balLast = balRow0 + M - 1;

  // === Right-Side Helper Box 3: Live Category Summary ===
  const catHeadRow = balLast + 2;
  const catRow0 = catHeadRow + 1;
  const catList = EXPENSE_CATS.map(c => (zh ? (EXP_CAT_ZH_MAP[c] || c) : c));
  const catHeaders = zh ? ['類別', `金額 (${cur})`, '佔比'] : ['Category', `Total (${cur})`, 'Share'];
  catHeaders.forEach((lbl, i) => {
    const cell = ex.getCell(catHeadRow, balCol0 + i);
    cell.value = lbl; cell.fill = xlFill(XL.dark); cell.font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } }); cell.border = xlBorder();
    cell.alignment = { horizontal: i === 0 ? 'left' : 'right', vertical: 'middle' };
  });
  catList.forEach((lbl, idx) => {
    const rr = catRow0 + idx;
    const cCat = ex.getCell(rr, balCol0), cTot = ex.getCell(rr, balCol0 + 1), cPct = ex.getCell(rr, balCol0 + 2);
    cCat.value = lbl; cCat.font = xlFont(); cCat.border = xlBorder();
    cTot.value = { formula: `SUMIF($F$${dataStart}:$F$${last},${balL0}${rr},$G$${dataStart}:$G$${last})`, result: 0 };
    cTot.numFmt = curFmt; cTot.font = xlFont(); cTot.border = xlBorder();
    cPct.value = { formula: `IF($G$2>0,${balL1}${rr}/$G$2,0)`, result: 0 };
    cPct.numFmt = '0%'; cPct.font = xlFont(); cPct.border = xlBorder();
    if (idx % 2) [cCat, cTot, cPct].forEach(c => { c.fill = xlFill(XL.band); });
  });
  const catLast = catRow0 + catList.length - 1;

  // Quick 3-line guide tucked neatly below Category Summary (no extra tab needed!)
  const tipRow = catLast + 2;
  const tips = zh ? [
    '💡 填寫貼士 (無需手動輸入公式)：',
    '• 個人欄位留空 = 全員平均；輸入 ✓ = 指定人平分；輸入金額/百分比 = 自訂分攤。',
    '• 修改右上「匯率表」會自動重算所有同幣別開支，匯入時亦會自動偵測修改項目。'
  ] : [
    '💡 Quick tips (no formulas to type):',
    '• Person columns: blank = equal split, ✓ = split among checked, numbers/pct = exact/percent.',
    '• Edit FX Rates on the right to recalculate all rows; re-importing shows a clean diff preview.'
  ];
  tips.forEach((txt, i) => {
    const cell = ex.getCell(tipRow + i, balCol0);
    cell.value = txt;
    cell.font = xlFont({ size: 9, bold: i === 0, color: { argb: i === 0 ? XL.dark : XL.mute } });
  });

  // === Populate Main Data Rows (3..last) ===
  const fxCurRef = `$${fxCurCol}$${fxRow0}:$${fxCurCol}$${fxLast}`;
  const fxRateRef = `$${fxRateCol}$${fxRow0}:$${fxRateCol}$${fxLast}`;

  for (let r = dataStart; r <= last; r++) {
    const idx = r - dataStart, rec = recs[idx], band = idx % 2 === 1;
    for (let ci = 1; ci <= C_CHECK; ci++) {
      const cell = ex.getCell(r, ci);
      cell.font = xlFont();
      cell.border = xlBorder();
      if (band) cell.fill = xlFill(XL.band);
      cell.alignment = {
        vertical: 'middle',
        horizontal: [C_AMT, C_CONV].includes(ci) || (ci >= C_P0 && ci <= C_P1) ? 'right' : [C_DATE, C_CUR].includes(ci) ? 'center' : 'left'
      };
    }
    ex.getCell(r, C_DATE).numFmt = 'yyyy-mm-dd';
    ex.getCell(r, C_AMT).numFmt = '#,##0.##';
    ex.getCell(r, C_CONV).numFmt = curFmt;

    const convFormula = `IF(C${r}="","",ROUND(C${r}*IF(D${r}="",1,IFERROR(INDEX(${fxRateRef},MATCH(D${r},${fxCurRef},0)),1)),${zeroDec ? 0 : 2}))`;
    const convResult = rec ? +(rec.converted != null ? rec.converted : +(rec.amount * (rec.rate || 1)).toFixed(zeroDec ? 0 : 2)) : '';
    ex.getCell(r, C_CONV).value = { formula: convFormula, result: convResult };

    const pRange = `${p0L}${r}:${p1L}${r}`;
    const checkFormula = `IF(AND(B${r}="",C${r}=""),"",IF(E${r}="","${zh ? '⚠ 缺付款人' : '⚠ Missing payer'}",IF(COUNTA(${pRange})=0,"${zh ? '✓ 平均' : '✓ Equal'}",IF(COUNT(${pRange})=0,"✓ "&COUNTA(${pRange})&"${zh ? '人平分' : ' split'}",IF(ABS(SUM(${pRange})-C${r})<=0.02,"${zh ? '✓ 吻合' : '✓ OK'}","⚠ ${zh ? '差 ' : 'Off '}"&ROUND(C${r}-SUM(${pRange}),2))))))`;
    ex.getCell(r, C_CHECK).value = { formula: checkFormula, result: rec ? (zh ? '✓ 平均' : '✓ Equal') : '' };

    if (!rec) continue;
    if (rec.date) ex.getCell(r, C_DATE).value = xlsxDate(rec.date);
    if (rec.item) ex.getCell(r, C_ITEM).value = rec.item;
    if (rec.amount != null) ex.getCell(r, C_AMT).value = Number(rec.amount);
    ex.getCell(r, C_CUR).value = rec.currency || cur;
    if (rec.whoPaid) ex.getCell(r, C_PAID).value = rec.whoPaid;
    if (rec.category) ex.getCell(r, C_CAT).value = rec.category;
    if (rec.personVals) {
      members.forEach((m, mi) => {
        const pv = rec.personVals[m.id];
        if (pv !== undefined && pv !== '') ex.getCell(r, C_P0 + mi).value = pv;
      });
    }
    if (rec.id) ex.getCell(r, C_ID).value = rec.id;
  }

  // Same-sheet Google-Sheets-native dropdowns (zero external Lists tab!)
  const addPick = (ci, formulaRef) => {
    const colL = expXlsxColLetter(ci);
    ex.dataValidations.add(`${colL}${dataStart}:${colL}${last}`, {
      type: 'list', allowBlank: true, formulae: [formulaRef], showErrorMessage: false
    });
  };
  addPick(C_CUR, fxCurRef);
  addPick(C_PAID, `$${balL0}$${balRow0}:$${balL0}$${balLast}`);
  addPick(C_CAT, `$${balL0}$${catRow0}:$${balL0}$${catLast}`);
  ex.autoFilter = { from: { row: 1, column: 1 }, to: { row: last, column: C_CHECK } };

  return wb;
}

async function expXlsxReadGrid(ExcelJS, buf) {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
  const members = [];
  const fxRates = {};
  let exportedAt = 0;

  const subj = String(wb.subject || '');
  const sm = /tp_exported_at:(\d+)/.exec(subj);
  if (sm) exportedAt = Number(sm[1]) || 0;

  const mi = wb.getWorksheet('Members & Info');
  if (mi) {
    for (let r = EXP_MEMBER_ROW0; r < EXP_MEMBER_ROW0 + EXP_MEMBER_MAX; r++) {
      const name = xlsxCellText(mi.getCell(r, 1).value).trim();
      if (name && !members.some(m => m.toLowerCase() === name.toLowerCase())) members.push(name);
    }
  }

  const isExpTab = name => /^(?:expenses|開支|开支|支出)/i.test(String(name || '').trim());
  let pick = null;
  for (const ws of [...wb.worksheets].sort((a, b) => Number(isExpTab(b.name)) - Number(isExpTab(a.name)))) {
    for (let r = 1; r <= Math.min(15, ws.rowCount) && !pick; r++) {
      const rawRow = [];
      let knownCount = 0;
      ws.getRow(r).eachCell({ includeEmpty: false }, (c, ci) => {
        const txt = xlsxCellText(c.value).trim();
        if (!txt) return;
        rawRow[ci] = txt;
        if (xlsxExpHeadOf(txt) || /^(?:_id|_tp_id|核對|核对|check|換算|converted)/i.test(txt)) knownCount++;
      });
      if (knownCount >= 3) pick = { ws, r, rawRow };
    }
    if (pick) break;
  }
  if (!pick) throw Error('Header row not recognised. Use the Expenses template columns.');

  const { ws, r: hr, rawRow } = pick;
  // Determine main table columns (stop before right-side FX / Helper box separated by an empty column)
  const cols = [];
  let seenMain = false;
  let fxBoxCol = -1;
  const maxC = Math.max(ws.columnCount || 0, rawRow.length);
  for (let ci = 1; ci <= maxC; ci++) {
    const h = rawRow[ci];
    if (h && /^(?:fx\s*rates|匯率表|汇率表)/i.test(h)) { fxBoxCol = ci; break; }
    if (h) { cols.push(ci); seenMain = true; }
    else if (seenMain && !rawRow[ci + 1] && rawRow[ci + 2]) {
      // Blank spacer column before right-side helper panel
      continue;
    } else if (seenMain && !h) {
      // Check if next non-empty cell is the FX helper box
      const nextH = rawRow[ci + 1] || '';
      if (/^(?:fx\s*rates|匯率表|汇率表)/i.test(nextH)) { fxBoxCol = ci + 1; break; }
    }
  }

  // Read right-side FX Rates box if present
  if (fxBoxCol > 0) {
    for (let r = hr + 1; r <= Math.min(hr + 20, ws.rowCount); r++) {
      const code = xlsxCellText(ws.getRow(r).getCell(fxBoxCol).value).trim().toUpperCase();
      const rateVal = parseFloat(xlsxCellText(ws.getRow(r).getCell(fxBoxCol + 1).value).replace(/,/g, ''));
      if (/^[A-Z]{3}$/.test(code) && Number.isFinite(rateVal) && rateVal > 0) fxRates[code] = rateVal;
      else if (!code) break;
    }
  }

  const grid = [cols.map(ci => rawRow[ci])];
  for (let r = hr + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const vals = cols.map(ci => {
      const h = xlsxExpHeadOf(rawRow[ci]);
      return xlsxCellText(row.getCell(ci).value, h === 'Date' ? 'Date' : '').trim();
    });
    if (vals.some(x => x)) grid.push(vals);
  }
  if (grid.length < 2) throw Error('The file has no expense rows.');
  return { grid, members, fxRates, exportedAt };
}

async function expXlsxExport(tr) {
  if (!tr.expenses.length) return toast('Nothing to export yet.');
  toast('Building Excel…');
  try {
    await xlsxLoad();
    const wb = expXlsxBuild(window.ExcelJS, tr), buf = await wb.xlsx.writeBuffer();
    await saveFile(`${slug(tr.name)}-expenses.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    toast(`${t('Exported')} ${tr.expenses.length} ${t('expenses')}`);
  } catch (e) { toast(e.message || 'Export failed.'); }
}

async function expXlsxTemplateDownload(tr, sample = false) {
  toast('Building Excel…');
  try {
    await xlsxLoad();
    const buf = await expXlsxBuild(window.ExcelJS, tr, new Date(), sample ? 'sample' : 'blank').xlsx.writeBuffer();
    await saveFile(`${slug(tr.name)}-expenses-${sample ? 'sample' : 'template'}.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  } catch (e) { toast(e.message || 'Export failed.'); }
}

async function expXlsxReadFile(f) {
  if (f.size > 8e6) throw Error('File is too large.');
  await xlsxLoad();
  return expXlsxReadGrid(window.ExcelJS, await f.arrayBuffer());
}

/* ---------- Combined Excel Import (Days + Expenses in one .xlsx) ---------- */
function tripXlsxImportSheet(tr) {
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  if (typeof window.__tpOpenMasterWorkbookImport === 'function') return window.__tpOpenMasterWorkbookImport(tr);
  if (typeof window.__tpOpenSmartItineraryImport === 'function') return window.__tpOpenSmartItineraryImport(tr);
  openSheet({
    title: `${t('Import / template')} (Excel)`, submit: null,
    body: `<div class="menu">
      <button type="button" class="primary" data-tx="pick">${t('Choose Excel file (.xlsx)')}</button>
      <button type="button" data-tx="blank">${t('Download blank template (.xlsx)')}</button>
      <button type="button" data-tx="sample">${t('Download sample (.xlsx)')}</button>
      <p class="field-hint">${t('Supports combined Days + Expenses workbooks as well as older Days-only or Expenses-only Excel files (English or Chinese headers).')}</p>
      <p id="tx-msg" class="field-hint"></p></div>`,
    onOpen: root => {
      root.onclick = async e => {
        const act = e.target.closest('[data-tx]')?.dataset.tx; if (!act) return;
        const msg = s => { const el = root.querySelector('#tx-msg'); if (el) el.textContent = s; };
        if (act === 'blank') { xlsxTemplateDownload(tr, false); return; }
        if (act === 'sample') { xlsxTemplateDownload(tr, true); return; }
        if (act === 'pick') {
          const inp = document.createElement('input');
          inp.type = 'file'; inp.accept = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
          inp.onchange = async () => {
            const f = inp.files?.[0]; if (!f) return;
            msg(t('Reading Excel…'));
            try {
              if (f.size > 8e6) throw Error('File is too large.');
              await xlsxLoad();
              const buf = await f.arrayBuffer();
              let daysGrid = null, expRes = null;
              try { daysGrid = await xlsxReadGrid(window.ExcelJS, buf); } catch {}
              try { expRes = await expXlsxReadGrid(window.ExcelJS, buf); } catch {}
              if (!daysGrid && !expRes) throw Error('Header row not recognised. Use the template columns.');
              const snap = snapshot(tr);
              let addedStops = 0, addedExp = 0;
              if (daysGrid && typeof csvImportRows === 'function') {
                const normHead = daysGrid[0].map(h => xlsxDayHeadOf(h) || h);
                const r = csvImportRows(tr, [normHead, ...daysGrid.slice(1)]);
                addedStops = r.added || 0;
              }
              if (expRes && expRes.grid?.length > 1) {
                const normExpHead = expRes.grid[0].map(h => xlsxExpHeadOf(h) || h);
                if (typeof expImportRows === 'function') {
                  const r = expImportRows(tr, [normExpHead, ...expRes.grid.slice(1)], expRes.members || []);
                  addedExp = r?.added || 0;
                }
              }
              if (!addedStops && !addedExp) {
                Object.assign(tr, structuredClone(snap));
                throw Error('Nothing new found in the file.');
              }
              if (tr._vaultId && window.__tpVault?.persist) window.__tpVault.persist(tr);
              saveDb(); closeSheet(); route();
              undoToast(`${t('Imported')} ${addedStops} ${t('stops')} · ${addedExp} ${t('expenses')}`, snap);
            } catch (err) { msg(err.message || 'Import failed.'); }
          };
          inp.click();
        }
      };
    }
  });
}
async function shopXlsxReadGrid(ExcelJS, buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  const isShopTab = name => /^(?:shopping|購物清單|购物清单|購物|购物)/i.test(String(name || '').trim());
  let pick = null;
  for (const ws of [...wb.worksheets].sort((a, b) => Number(isShopTab(b.name)) - Number(isShopTab(a.name)))) {
    for (let r = 1; r <= Math.min(10, ws.rowCount) && !pick; r++) {
      const rawRow = [];
      let hits = 0;
      ws.getRow(r).eachCell({ includeEmpty: false }, (c, ci) => {
        const txt = xlsxCellText(c.value).trim();
        if (!txt) return;
        rawRow[ci] = txt;
        if (/^(?:狀態|status|店舖|store|商品名稱|item|日文原名|japanese|數量|qty|預估單價|est\.?\s*price|_id)/i.test(txt)) hits++;
      });
      if (hits >= 3) pick = { ws, r, rawRow };
    }
    if (pick) break;
  }
  if (!pick) throw Error('No Shopping sheet found in this Excel file.');
  const { ws, r: hr, rawRow } = pick;
  const cols = [];
  const maxC = Math.max(ws.columnCount || 0, rawRow.length);
  for (let ci = 1; ci <= maxC; ci++) {
    const h = rawRow[ci];
    if (h && /^(?:狀態選項|status\s*options|店舖統計|by\s*store)/i.test(h)) break;
    if (h) cols.push(ci);
  }
  const grid = [cols.map(ci => rawRow[ci])];
  for (let r = hr + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const vals = cols.map(ci => {
      const v = row.getCell(ci).value;
      if (/^(?:圖片連結|image)/i.test(rawRow[ci]) && v && typeof v === 'object' && v.hyperlink) return String(v.hyperlink);
      return xlsxCellText(v, '').trim();
    });
    if (vals.some(x => x)) grid.push(vals);
  }
  return grid;
}

async function shopXlsxReadFile(f) {
  if (f.size > 8e6) throw Error('File is too large.');
  await xlsxLoad();
  return shopXlsxReadGrid(window.ExcelJS, await f.arrayBuffer());
}
window.shopXlsxReadFile = shopXlsxReadFile;

async function masterXlsxReadFile(f) {
  if (f.size > 8e6) throw Error('File is too large.');
  await xlsxLoad();
  const buf = await f.arrayBuffer();
  let itin = null, exp = null, shop = null;
  try { itin = await xlsxReadGrid(window.ExcelJS, buf); } catch {}
  try { exp = await expXlsxReadGrid(window.ExcelJS, buf); } catch {}
  try { shop = await shopXlsxReadGrid(window.ExcelJS, buf); } catch {}
  if (!itin && !exp && !shop) throw Error('No recognisable Itinerary, Expenses, or Shopping tabs found in this Excel file.');
  const exportedAt = itin?.exportedAt || exp?.exportedAt || 0;
  return { itin, exp, shop, exportedAt };
}
window.masterXlsxReadFile = masterXlsxReadFile;
window.tripXlsxImportSheet = tripXlsxImportSheet;
