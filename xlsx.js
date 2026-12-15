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

/* mode: 'export' (the trip's own stops), 'blank' (ready-made empty rows for each trip day) or 'sample' (a made-up trip using every type).
   Merged 3-tab layout (Overview / Input / Lists) with 100% backward compatibility with older Itinerary sheets. */
function xlsxBuild(ExcelJS, tr, now = new Date(), mode = 'export') {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Trips';
  wb.created = now;

  const ov = wb.addWorksheet('Overview', {
    properties: { tabColor: { argb: XL.dark } },
    views: [{ state: 'frozen', ySplit: 1 }]
  });
  const inp = wb.addWorksheet('Input', {
    properties: { tabColor: { argb: XL.green } },
    views: [{ state: 'frozen', ySplit: XLSX_HEAD_ROW }]
  });
  const ls = wb.addWorksheet('Lists', {
    properties: { tabColor: { argb: XL.lime } },
    views: [{ state: 'frozen', ySplit: 3 }]
  });

  inp.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  const stamp = now.toISOString().slice(0, 10);
  const n = XLSX_COLS.length;
  const col = name => XLSX_COLS.indexOf(name) + 1;
  const sample = mode === 'sample', blank = mode === 'blank';
  const days = tr.days.length ? tr.days : [{ date: todayIso(), items: [] }];
  const start = days[0].date, end = days[days.length - 1].date;
  const consecutive = sample || days.every((d, i) => d.date === addDays(start, i));

  let recs;
  if (sample) recs = csvSampleRecords();
  else if (blank) recs = days.flatMap((d, i) => Array.from({ length: 5 }, () => ({ day: i + 1, blank: true })));
  else recs = csvRecords(tr);
  const serialOf = r => consecutive ? xlsxSerial(start) + r.day - 1 : xlsxSerial(r.date || days[r.day - 1]?.date || start);
  const label = mode === 'export'
    ? `Exported from Trips · ${stamp}`
    : blank ? 'Blank template · fill Input tab, then Import in Trips' : 'Sample · edit Input tab and Import in Trips';

  /* ================= 1. LISTS TAB ================= */
  const times = [];
  for (let h = 6; h <= 23; h++) for (const m of ['00', '30']) times.push(`${String(h).padStart(2, '0')}:${m}`);
  const quick = CSV_TIME_TAGS.map(([, v]) => v);
  const timeList = [...quick, ...times.filter(x => !quick.includes(x))];
  const typeList = Object.keys(CATS).map(k => CATS[k].label);
  const tagList = CSV_NOTE_TAGS.slice();
  const places = [...new Set((sample ? [] : tr.spots).map(s => s.name).filter(Boolean))];
  const dayNums = Array.from({ length: Math.min(90, Math.max(days.length + 7, 14)) }, (_, i) => i + 1);
  const dates = days.map(d => d.date);

  const colLists = [
    ['Categories', typeList, 22, false],
    ['Saved places', places, 30, false],
    ['Tags', tagList, 18, false],
    ['Time', timeList, 10, true],
    ['Day', dayNums, 8, true],
    ['Trip dates', dates, 14, true]
  ];
  xlsxTitleBar(ls, 3, 'Reference Lists (Dropdown Options)', 'Edit these to update Input dropdowns');
  ls.getCell('A2').value = 'Add or rename items below to customize the dropdowns on the Input tab. Technical lists (Time, Day, Dates) are hidden to keep this clean.';
  ls.getCell('A2').font = xlFont({ size: 9, color: { argb: XL.mute } });
  xlsxHeadRow(ls, 3, colLists.map(c => c[0]), 1, () => XL.green);
  ls.columns = colLists.map(c => ({ width: c[2], hidden: c[3] }));
  colLists.forEach(([name, vals], ci) => vals.forEach((v, i) => {
    const cell = ls.getCell(i + 4, ci + 1);
    if (name === 'Trip dates') { cell.value = xlsxDate(v); cell.numFmt = 'yyyy-mm-dd'; }
    else { cell.value = v; if (name !== 'Day') cell.numFmt = '@'; }
    cell.font = xlFont();
    cell.border = xlBorder();
  }));
  const listRef = (ci, len) => `Lists!$${String.fromCharCode(65 + ci)}$4:$${String.fromCharCode(65 + ci)}$${3 + Math.max(1, len)}`;

  /* ================= 2. INPUT TAB ================= */
  inp.columns = XLSX_COLS.map(c => ({ width: XLSX_W[c], hidden: !VISIBLE_INPUT_COLS.has(c) }));
  xlsxTitleBar(inp, n, `${tr.name || 'Trip'} · Input${sample ? ' (sample)' : ''}`, label);
  inp.getCell('A3').value = 'Itinerary Input (Minimal Mode)';
  inp.getCell('A3').font = xlFont({ size: 14, bold: true });
  inp.getCell('A4').value = 'Just fill the green columns: Day & Stop. Time, Location, and Notes are optional. Date, Type, and Google Maps links auto-fill in hidden columns.';
  inp.getCell('A4').font = xlFont({ color: { argb: XL.mute } });
  const inpHeaders = xlsxHeadLabels(XLSX_COLS, XLSX_COLS_ZH);
  xlsxHeadRow(inp, XLSX_HEAD_ROW, inpHeaders, 1, (_, i) => { const k = XLSX_COLS[i]; return REQUIRED_INPUT_COLS.has(k) ? XL.green : k === 'Date' ? XL.auto : XL.dark; });

  const total = recs.length + (blank || sample ? XLSX_SPARE : 5);
  const last = XLSX_HEAD_ROW + total;
  let bandDay = 0;
  for (let r = XLSX_HEAD_ROW + 1; r <= last; r++) {
    const rec = recs[r - XLSX_HEAD_ROW - 1];
    if (rec && rec.day) bandDay = rec.day;
    const band = bandDay % 2 === 0 && bandDay > 0;
    for (let c = 1; c <= n; c++) {
      const cell = inp.getCell(r, c);
      cell.font = xlFont();
      cell.border = xlBorder();
      if (band) cell.fill = xlFill(XL.band);
      cell.alignment = {
        vertical: 'top',
        wrapText: [col('Stop'), col('Location'), col('Notes')].includes(c),
        horizontal: c === 1 ? 'center' : 'left'
      };
    }
    inp.getCell(r, 1).numFmt = '0';
    inp.getCell(r, col('Time')).numFmt = 'hh:mm';
    inp.getCell(r, col('Date')).numFmt = 'ddd, mmm d';
    const formula = consecutive
      ? `IF($A${r}="","",Overview!$B$6+$A${r}-1)`
      : `IF($A${r}="","",IFERROR(INDEX(${listRef(5, dates.length)},$A${r}),""))`;
    inp.getCell(r, col('Date')).value = { formula, result: rec && rec.day ? serialOf(rec) : '' };
    if (!rec) continue;
    if (rec.day) inp.getCell(r, 1).value = rec.day;
    if (rec.blank || (rec.empty && !rec.title)) {
      if (rec.dayTitle) inp.getCell(r, col('Day title')).value = rec.dayTitle;
      if (rec.area) inp.getCell(r, col('Area')).value = rec.area;
      if (rec.blank) continue;
    }
    const tm = xlsxTime(rec.time);
    if (rec.time) inp.getCell(r, col('Time')).value = tm == null ? rec.time : tm;
    if (rec.cat) inp.getCell(r, col('Type')).value = CATS[rec.cat].label;
    if (rec.title) inp.getCell(r, col('Stop')).value = rec.title;
    if (rec.place) inp.getCell(r, col('Location')).value = rec.place;
    const coords = rec.coords;
    if (rec.place && (rec.gUrl || coords)) {
      const g = rec.gUrl || `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lon}`;
      const cell = inp.getCell(r, col('Location link'));
      cell.value = { text: 'Open in Google Maps', hyperlink: g };
      cell.font = xlFont({ color: { argb: XL.link }, underline: true });
    }
    if (coords) {
      const cell = inp.getCell(r, col('Coordinates'));
      cell.value = { text: `${coords.lat.toFixed(5)}, ${coords.lon.toFixed(5)}`, hyperlink: xlsxOsmUrl(coords) };
      cell.font = xlFont({ color: { argb: XL.link }, underline: true });
    }
    const sp = rec.tags ? { tags: rec.tags, note: rec.note } : xlsxSplitTags(rec.note);
    if (sp.note) inp.getCell(r, col('Notes')).value = sp.note;
    sp.tags.forEach((tg, i) => { inp.getCell(r, col(XLSX_TAG_COLS[i])).value = tg; });
    if (rec.dayTitle) inp.getCell(r, col('Day title')).value = rec.dayTitle;
    if (rec.area) inp.getCell(r, col('Area')).value = rec.area;
    if (rec.hours) inp.getCell(r, col('Hours')).value = rec.hours;
    if (rec.link) inp.getCell(r, col('Website')).value = rec.link;
  }

  const rng = name => `${String.fromCharCode(64 + col(name))}${XLSX_HEAD_ROW + 1}:${String.fromCharCode(64 + col(name))}${last}`;
  const pick = (name, ci, len, prompt) => inp.dataValidations.add(rng(name), {
    type: 'list', allowBlank: true, formulae: [listRef(ci, len)],
    showErrorMessage: false, showInputMessage: true, promptTitle: name, prompt
  });
  pick('Day', 4, dayNums.length, 'Day number (1 = first day). Leave blank to stay on the same day as the row above.');
  pick('Time', 3, timeList.length, 'Pick a time or type your own (e.g. 09:00, 2:30pm, Late lunch).');
  pick('Type', 0, typeList.length, 'Optional — leave empty and Trips will auto-guess from the Stop name.');
  if (places.length) pick('Location', 1, places.length, 'Pick a saved place or type a new name.');
  XLSX_TAG_COLS.forEach(tc => pick(tc, 2, tagList.length, 'Optional tag.'));
  inp.autoFilter = { from: { row: XLSX_HEAD_ROW, column: 1 }, to: { row: last, column: n } };

  /* ================= 3. OVERVIEW TAB ================= */
  ov.columns = [{ width: 18 }, { width: 24 }, { width: 4 }, { width: 16 }, { width: 52 }];
  xlsxTitleBar(ov, 5, `${tr.name || 'Trip'} · Overview & Tutorial`, label.replace(/ · fill.*$/, ''));
  ov.getCell('A3').value = 'Trip Summary';
  ov.getCell('A3').font = xlFont({ size: 13, bold: true });
  ov.getCell('D3').value = 'How to Edit This Workbook (4 Easy Steps)';
  ov.getCell('D3').font = xlFont({ size: 13, bold: true });

  const endIso = sample ? addDays(start, 2) : end;
  const span = xlsxSerial(endIso) - xlsxSerial(start);
  const info = [
    ['Destination', tr.name || '', null],
    ['Start date', xlsxDate(start), 'yyyy-mm-dd'],
    ['End date', { formula: `IF(MAX(Input!A6:A${last})>0,B6+MAX(Input!A6:A${last})-1,B6)`, result: xlsxDate(endIso) }, 'yyyy-mm-dd'],
    ['Nights', { formula: 'B7-B6', result: span }, '0'],
    ['Days', { formula: 'B7-B6+1', result: span + 1 }, '0'],
    ['Travelers', Math.max(1, (tr.members || []).length), '0'],
    ['Total stops', { formula: `COUNTA(Input!E6:E${last})`, result: recs.filter(r => r && r.title).length }, '0']
  ];
  info.forEach(([lab, value, fmt], i) => {
    const r = 5 + i, a = ov.getCell(r, 1), b = ov.getCell(r, 2);
    a.value = lab; a.font = xlFont({ bold: true });
    b.value = value; b.font = xlFont({ bold: true });
    b.border = xlBorder(); b.alignment = { horizontal: 'left' };
    if (fmt) b.numFmt = fmt;
    if (i >= 2) b.fill = xlFill(XL.band);
  });

  const steps = [
    ['Step 1', 'Open the green Input tab at the bottom. Only 5 simple columns are shown.'],
    ['Step 2', 'Fill in Day and Stop (green headers). Leave Day blank to stay on the same day as the row above.'],
    ['Step 3', 'Time, Location, and Notes are optional. Date, Category/Type, and Map links auto-fill on import.'],
    ['Step 4', 'Save as .xlsx (Google Sheets: File → Download → .xlsx), then tap Days → Import in Trips.']
  ];
  steps.forEach(([num, desc], i) => {
    const r = 5 + i, d = ov.getCell(r, 4), e = ov.getCell(r, 5);
    d.value = num; d.font = xlFont({ bold: true, color: { argb: 'FFFFFFFF' } }); d.fill = xlFill(XL.green); d.alignment = { horizontal: 'center', vertical: 'middle' }; d.border = xlBorder();
    e.value = desc; e.font = xlFont(); e.alignment = { wrapText: true, vertical: 'middle' }; e.border = xlBorder();
    if (i % 2) e.fill = xlFill(XL.band);
    ov.getRow(r).height = 28;
  });

  ov.getCell('D10').value = 'Input Column Cheat Sheet';
  ov.getCell('D10').font = xlFont({ size: 11, bold: true });
  xlsxHeadRow(ov, 11, ['Column', 'What to enter (everything else is auto-filled)'], 4, () => XL.dark);
  const cheat = [
    ['Day (required)', 'Day number (1, 2, 3…). Leave blank to continue the same day.'],
    ['Stop (required)', 'Activity or place name (e.g. "Senso-ji Temple", "Ramen lunch").'],
    ['Time (optional)', 'Pick from dropdown or type 09:00, 2:30pm, or "Evening".'],
    ['Location (optional)', 'Map pin name. Pick from Saved places or type a new spot.'],
    ['Notes (optional)', 'Booking refs, tips, or reminders.'],
    ['Hidden columns', 'Date, Type, Map link, Coordinates, Tags & Hours are hidden to keep Input clean. Unhide anytime if needed.']
  ];
  cheat.forEach(([cName, cDesc], i) => {
    const r = 12 + i, d = ov.getCell(r, 4), e = ov.getCell(r, 5);
    d.value = cName; d.font = xlFont({ bold: true }); d.border = xlBorder(); d.alignment = { vertical: 'top' };
    e.value = cDesc; e.font = xlFont(); e.border = xlBorder(); e.alignment = { wrapText: true, vertical: 'top' };
    if (i % 2) { d.fill = xlFill(XL.band); e.fill = xlFill(XL.band); }
  });

  /* ================= 4. EXPENSES TAB (COMBINED WORKBOOK) ================= */
  const ex = wb.addWorksheet('Expenses', {
    properties: { tabColor: { argb: XL.green } },
    views: [{ state: 'frozen', ySplit: EXP_XLSX_HEAD_ROW }]
  });
  const exRecs = sample ? expXlsxSampleRecords(tr) : blank ? [] : expXlsxRecords(tr);
  const exHeaders = xlsxHeadLabels(EXP_XLSX_COLS, EXP_XLSX_COLS_ZH);
  const exCol = name => EXP_XLSX_COLS.indexOf(name) + 1;
  const exCur = tr.currency || 'HKD';
  ex.columns = EXP_XLSX_COLS.map(c => ({ width: EXP_XLSX_W[c] || 14 }));
  xlsxTitleBar(ex, EXP_XLSX_COLS.length, `${tr.name || 'Trip'} · Expenses${sample ? ' (sample)' : ''}`, label);
  ex.getCell('A3').value = xlsxIsZh() ? '開支紀錄' : 'Expenses';
  ex.getCell('A3').font = xlFont({ size: 14, bold: true });
  xlsxHeadRow(ex, EXP_XLSX_HEAD_ROW, exHeaders, 1, (_, i) => EXP_XLSX_FILL.includes(EXP_XLSX_COLS[i]) ? XL.green : EXP_XLSX_COLS[i] === 'Converted' ? XL.auto : XL.dark);
  const exTotal = Math.max(exRecs.length + (blank || sample ? EXP_XLSX_SPARE : 10), EXP_XLSX_SPARE);
  for (let r = EXP_XLSX_HEAD_ROW + 1; r <= EXP_XLSX_HEAD_ROW + exTotal; r++) {
    const idx = r - EXP_XLSX_HEAD_ROW - 1, rec = exRecs[idx], band = idx % 2 === 1;
    for (let c = 1; c <= EXP_XLSX_COLS.length; c++) {
      const cell = ex.getCell(r, c); cell.font = xlFont(); cell.border = xlBorder();
      if (band) cell.fill = xlFill(XL.band);
    }
    ex.getCell(r, exCol('Date')).numFmt = 'yyyy-mm-dd';
    ex.getCell(r, exCol('Amount')).numFmt = '#,##0.00';
    ex.getCell(r, exCol('Converted')).numFmt = '#,##0.00';
    ex.getCell(r, exCol('FX Rate')).numFmt = '0.####';
    const convRes = rec ? +(rec.converted != null ? rec.converted : +(rec.amount * (rec.rate || 1)).toFixed(2)) : '';
    ex.getCell(r, exCol('Converted')).value = { formula: `IF(D${r}="","",ROUND(D${r}*IF(I${r}="",1,I${r}),2))`, result: convRes };
    if (!rec) continue;
    if (rec.date) ex.getCell(r, exCol('Date')).value = xlsxDate(rec.date);
    if (rec.item) ex.getCell(r, exCol('Item')).value = rec.item;
    if (rec.category) ex.getCell(r, exCol('Category')).value = rec.category;
    if (rec.amount != null) ex.getCell(r, exCol('Amount')).value = Number(rec.amount);
    if (rec.whoPaid) ex.getCell(r, exCol('Who paid')).value = rec.whoPaid;
    ex.getCell(r, exCol('How to split')).value = rec.split || 'Equal';
    ex.getCell(r, exCol('Currency')).value = rec.currency || exCur;
    ex.getCell(r, exCol('FX Rate')).value = rec.rate || 1;
    if (rec.details) ex.getCell(r, exCol('Split details')).value = rec.details;
  }

  return wb;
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
/* .xlsx -> a grid of header labels + rows (prefers Input sheet, backward-compatible with older Itinerary sheets). */
async function xlsxReadGrid(ExcelJS, buf) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);
  let pick = null;
  const priority = ws => ws.name === 'Input' ? 2 : ws.name === 'Itinerary' ? 1 : 0;
  for (const ws of [...wb.worksheets].sort((a, b) => priority(b) - priority(a))) {
    for (let r = 1; r <= Math.min(15, ws.rowCount) && !pick; r++) {
      const heads = [];
      ws.getRow(r).eachCell({ includeEmpty: false }, (c, ci) => {
        const h = xlsxDayHeadOf(xlsxCellText(c.value));
        if (h) heads[ci] = xlsxCellText(c.value).trim();
      });
      if (heads.filter(Boolean).length >= 3) pick = { ws, r, heads };
    }
    if (pick) break;
  }
  if (!pick) throw Error('Header row not recognised. Use the template columns.');
  const { ws, r: hr, heads } = pick;
  const cols = heads.map((h, ci) => h ? ci : 0).filter(Boolean);
  const grid = [cols.map(ci => heads[ci])];
  for (let r = hr + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const vals = cols.map(ci => {
      const h = xlsxDayHeadOf(heads[ci]), v = row.getCell(ci).value;
      if (h === 'Gmaps' && v && typeof v === 'object' && v.hyperlink) return String(v.hyperlink);
      return xlsxCellText(v, h === 'Time' ? 'Time' : h === 'Date' ? 'Date' : '').trim();
    });
    if (vals.some(x => x)) grid.push(vals);
  }
  if (grid.length < 2) throw Error('The file has no rows.');
  return grid;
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

/* Google-Sheets-first 1-Main-Tab Expense Workbook:
   Row 1: Bilingual Headers | Row 2: Frozen Live Totals | Rows 3..N: Data
   Right side: Live FX Rate Box (editable, drives Converted col) + Live Settlement Box + Live Category Summary */
function expXlsxBuild(ExcelJS, tr, now = new Date(), mode = 'export') {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Trips';
  wb.created = now;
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
window.tripXlsxImportSheet = tripXlsxImportSheet;
