'use strict';
/* Minimal-input 3-tab Excel workbook (Overview / Input / Lists) with built-in Quick-Start Tutorial
   and hidden auto-calculated columns (96-excel-3tab-minimal-tutorial).
   Overrides xlsxBuild and xlsxReadGrid from xlsx.js while keeping 100% backward compatibility with older exports. */
(function () {
  const VISIBLE_INPUT_COLS = new Set(['Day', 'Time', 'Stop', 'Location', 'Notes']);
  const REQUIRED_INPUT_COLS = new Set(['Day', 'Stop']);

  if (typeof window.xlsxBuild === 'function') {
    window.xlsxBuild = function (ExcelJS, tr, now = new Date(), mode = 'export') {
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

      /* ================= 1. LISTS TAB (human-friendly visible lists + hidden mechanical lists) ================= */
      const times = [];
      for (let h = 6; h <= 23; h++) for (const m of ['00', '30']) times.push(`${String(h).padStart(2, '0')}:${m}`);
      const quick = CSV_TIME_TAGS.map(([, v]) => v);
      const timeList = [...quick, ...times.filter(x => !quick.includes(x))];
      const typeList = Object.keys(CATS).map(k => CATS[k].label);
      const tagList = CSV_NOTE_TAGS.slice();
      const places = [...new Set((sample ? [] : tr.spots).map(s => s.name).filter(Boolean))];
      const dayNums = Array.from({ length: Math.min(90, Math.max(days.length + 7, 14)) }, (_, i) => i + 1);
      const dates = days.map(d => d.date);

      // Visible human lists: Cols A-C (Categories, Saved Places, Tags). Hidden mechanical lists: Cols D-F (Time, Day, Trip dates)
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

      /* ================= 2. INPUT TAB (minimal visible columns + hidden auto columns) ================= */
      inp.columns = XLSX_COLS.map(c => ({ width: XLSX_W[c], hidden: !VISIBLE_INPUT_COLS.has(c) }));
      xlsxTitleBar(inp, n, `${tr.name || 'Trip'} · Input${sample ? ' (sample)' : ''}`, label);
      inp.getCell('A3').value = 'Itinerary Input (Minimal Mode)';
      inp.getCell('A3').font = xlFont({ size: 14, bold: true });
      inp.getCell('A4').value = 'Just fill the green columns: Day & Stop. Time, Location, and Notes are optional. Date, Type, and Google Maps links auto-fill in hidden columns.';
      inp.getCell('A4').font = xlFont({ color: { argb: XL.mute } });
      xlsxHeadRow(inp, XLSX_HEAD_ROW, XLSX_COLS, 1, l => REQUIRED_INPUT_COLS.has(l) ? XL.green : l === 'Date' ? XL.auto : XL.dark);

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

      /* ================= 3. OVERVIEW TAB (Trip Summary + 4-Step Tutorial + Column Cheat Sheet) ================= */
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

      return wb;
    };
  }

  /* Update xlsxReadGrid to prefer the new 'Input' sheet while staying 100% compatible with older 'Itinerary' sheets */
  if (typeof window.xlsxReadGrid === 'function') {
    window.xlsxReadGrid = async function (ExcelJS, buf) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf);
      let pick = null;
      const priority = ws => ws.name === 'Input' ? 2 : ws.name === 'Itinerary' ? 1 : 0;
      for (const ws of [...wb.worksheets].sort((a, b) => priority(b) - priority(a))) {
        for (let r = 1; r <= Math.min(15, ws.rowCount) && !pick; r++) {
          const heads = [];
          ws.getRow(r).eachCell({ includeEmpty: false }, (c, ci) => {
            const h = csvHeadOf(xlsxCellText(c.value));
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
          const h = csvHeadOf(heads[ci]), v = row.getCell(ci).value;
          if (h === 'Gmaps' && v && typeof v === 'object' && v.hyperlink) return String(v.hyperlink);
          return xlsxCellText(v, h === 'Time' ? 'Time' : h === 'Date' ? 'Date' : '').trim();
        });
        if (vals.some(x => x)) grid.push(vals);
      }
      if (grid.length < 2) throw Error('The file has no rows.');
      return grid;
    };
  }
})();
