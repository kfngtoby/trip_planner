/**
 * Pure, unit-tested Bilingual Shopping List Diff & Reconciliation Engine.
 * Supports the 3rd tab (購物清單 / Shopping) of the Master Excel workbook.
 * - Tier 1: Exact hidden _id match with Duplicate-ID Guard (copy-pasted rows become New, never clobber)
 * - Tier 2A: All-fields exact match -> Same (unchanged)
 * - Tier 2B: Same name + store -> Fuzzy suggestion (defaults safely to 'add')
 * - Field-level deltas: Status (bought), Store, Japanese name, Qty, Est. price, Notes
 */

function unguard(x) {
  const s = String(x ?? '').trim();
  return /^'[=+\-@]/.test(s) ? s.slice(1) : s;
}

export function planShoppingImport(tr, grid, opts = {}) {
  const { zh = false } = opts;
  if (!Array.isArray(grid) || grid.length < 2) {
    return { rows: [], summary: { total: 0, newCount: 0, updateCount: 0, fuzzyCount: 0, sameCount: 0 } };
  }

  const head = grid[0].map(h => unguard(h).toLowerCase());
  const findCol = re => head.findIndex(h => re.test(h));
  const cStat = findCol(/^(?:狀態|status)/i);
  const cStore = findCol(/^(?:店舖|store)/i);
  const cName = findCol(/^(?:商品名稱|item|name)/i);
  const cJp = findCol(/^(?:日文原名|japanese)/i);
  const cQty = findCol(/^(?:數量|qty)/i);
  const cPrice = findCol(/^(?:預估單價|est|price)/i);
  const cCur = findCol(/^(?:幣別|cur)/i);
  const cFor = findCol(/^(?:幫邊個買|for)/i);
  const cDay = findCol(/^(?:日數|日数|day)/i);
  const cNote = findCol(/^(?:備註|notes?)/i);
  const cImg = findCol(/^(?:圖片連結|image)/i);
  const cId = findCol(/^_id$/i);

  if (cName < 0 && cJp < 0) {
    throw new Error(zh ? '購物清單缺少「商品名稱」或「日文原名」欄位。' : 'Shopping sheet requires Item or Japanese name column.');
  }

  const existing = (tr.shopping || []).slice();
  const existingById = new Map(existing.map(x => [x.id, x]));
  const memberByName = new Map((tr.members || []).map(m => [m.name.trim().toLowerCase(), m.id]));
  const tripDays = tr.days || [];
  const dayLabelOf = id => {
    if (!id) return '—';
    const ix = tripDays.findIndex(d => d.id === id);
    return ix >= 0 ? (zh ? `第 ${ix + 1} 天` : `Day ${ix + 1}`) : '—';
  };
  const seenIds = new Set();
  const matchedIds = new Set();
  const rows = [];

  for (let r = 1; r < grid.length; r++) {
    const row = grid[r];
    if (!Array.isArray(row) || row.every(c => !unguard(c))) continue;
    const name = cName >= 0 ? unguard(row[cName]).slice(0, 160) : '';
    const jpName = cJp >= 0 ? unguard(row[cJp]).slice(0, 160) : '';
    if (!name && !jpName) continue;
    // Skip Row-2 frozen totals row ("4 件商品" / "4 items")
    if (/^\d+\s*(?:件商品|items?)$/i.test(name)) continue;

    const rawId = cId >= 0 ? unguard(row[cId]) : '';
    const rawFor = cFor >= 0 ? unguard(row[cFor]) : '';
    const forWho = memberByName.get(rawFor.toLowerCase()) || rawFor;
    const rawDay = cDay >= 0 ? unguard(row[cDay]) : '';
    let dayId = '';
    if (rawDay) {
      const dm = /(\d+)/.exec(rawDay);
      if (dm) {
        const dIdx = parseInt(dm[1], 10) - 1;
        if (dIdx >= 0 && dIdx < tripDays.length) dayId = tripDays[dIdx].id;
      }
    }
    const bought = cStat >= 0 ? /^✅|bought|已買|true|yes/i.test(unguard(row[cStat])) : false;
    const qty = Math.max(1, Math.min(999, Math.round(Number(cQty >= 0 ? unguard(row[cQty]) : 1) || 1)));
    const estPrice = Math.max(0, Number(String(cPrice >= 0 ? unguard(row[cPrice]) : 0).replace(/[^\d.]/g, '')) || 0);
    const estCur = (cCur >= 0 ? unguard(row[cCur]).toUpperCase() : 'JPY') || 'JPY';
    const store = cStore >= 0 ? unguard(row[cStore]).slice(0, 100) : '';
    const note = cNote >= 0 ? unguard(row[cNote]).slice(0, 400) : '';
    const imgUrl = cImg >= 0 ? unguard(row[cImg]) : '';

    const record = {
      name: name || jpName,
      jpName,
      store,
      dayId,
      qty,
      estPrice,
      estCur,
      forWho,
      note,
      imgUrl,
      bought,
      updatedAt: Date.now() + r
    };

    const computeDiff = ex => {
      const diffs = [];
      if (Boolean(ex.bought) !== record.bought) {
        diffs.push({
          field: 'bought',
          label: zh ? '狀態' : 'Status',
          before: ex.bought ? (zh ? '已買' : 'Bought') : (zh ? '待買' : 'To buy'),
          after: record.bought ? (zh ? '已買' : 'Bought') : (zh ? '待買' : 'To buy')
        });
      }
      if ((ex.name || '') !== record.name) diffs.push({ field: 'name', label: zh ? '商品' : 'Item', before: ex.name, after: record.name });
      if ((ex.jpName || '') !== record.jpName) diffs.push({ field: 'jpName', label: zh ? '日文原名' : 'Japanese', before: ex.jpName || '—', after: record.jpName || '—' });
      if ((ex.store || '') !== record.store) diffs.push({ field: 'store', label: zh ? '店舖' : 'Store', before: ex.store || '—', after: record.store || '—' });
      if ((ex.dayId || '') !== record.dayId) diffs.push({ field: 'dayId', label: zh ? '日數' : 'Day', before: dayLabelOf(ex.dayId), after: dayLabelOf(record.dayId) });
      if ((ex.forWho || '') !== record.forWho) diffs.push({ field: 'forWho', label: zh ? '幫邊個買' : 'For', before: ex.forWho || '—', after: record.forWho || '—' });
      if ((ex.qty || 1) !== record.qty) diffs.push({ field: 'qty', label: zh ? '數量' : 'Qty', before: `×${ex.qty || 1}`, after: `×${record.qty}` });
      if ((ex.estPrice || 0) !== record.estPrice || (ex.estCur || 'JPY') !== record.estCur) {
        diffs.push({ field: 'estPrice', label: zh ? '預估價' : 'Price', before: `${ex.estCur || 'JPY'} ${ex.estPrice || 0}`, after: `${record.estCur} ${record.estPrice}` });
      }
      if ((ex.note || '') !== record.note) diffs.push({ field: 'note', label: zh ? '備註' : 'Notes', before: ex.note || '—', after: record.note || '—' });
      if (record.imgUrl && (ex.imgUrl || '') !== record.imgUrl) {
        diffs.push({ field: 'imgUrl', label: zh ? '圖片' : 'Photo', before: ex.imgUrl ? (zh ? '舊圖' : 'Old') : '—', after: zh ? '已更新連結' : 'Updated URL' });
      }
      return diffs;
    };

    // Tier 1: Exact _id match with Duplicate-ID guard
    if (rawId && existingById.has(rawId)) {
      if (seenIds.has(rawId)) {
        rows.push({ line: r + 1, status: 'new', action: 'add', record, matchedId: '', changes: [], notes: [zh ? '重複列 ID → 視為新增' : 'Duplicated row ID → treated as new'] });
        continue;
      }
      seenIds.add(rawId);
      matchedIds.add(rawId);
      const ex = existingById.get(rawId);
      const changes = computeDiff(ex);
      if (!changes.length) {
        rows.push({ line: r + 1, status: 'same', action: 'skip', record, matchedId: ex.id, changes: [], notes: [] });
      } else {
        rows.push({ line: r + 1, status: 'update', action: 'update', record, matchedId: ex.id, changes, notes: [] });
      }
      continue;
    }

    // Tier 2A: Exact match on all key fields -> Unchanged
    const exactHit = existing.find(ex =>
      !matchedIds.has(ex.id) &&
      (ex.name || '').toLowerCase() === record.name.toLowerCase() &&
      (ex.store || '').toLowerCase() === record.store.toLowerCase() &&
      (ex.dayId || '') === record.dayId &&
      (ex.forWho || '') === record.forWho &&
      (ex.qty || 1) === record.qty &&
      (ex.estPrice || 0) === record.estPrice &&
      (ex.estCur || 'JPY') === record.estCur &&
      Boolean(ex.bought) === record.bought &&
      (!record.imgUrl || (ex.imgUrl || '') === record.imgUrl)
    );
    if (exactHit) {
      matchedIds.add(exactHit.id);
      rows.push({ line: r + 1, status: 'same', action: 'skip', record, matchedId: exactHit.id, changes: [], notes: [] });
      continue;
    }

    // Tier 2B: Same name + store -> Fuzzy suggestion (defaults safely to 'add')
    const fuzzyHit = existing.find(ex =>
      !matchedIds.has(ex.id) &&
      (ex.name || '').toLowerCase() === record.name.toLowerCase() &&
      (ex.store || '').toLowerCase() === record.store.toLowerCase()
    );
    if (fuzzyHit) {
      matchedIds.add(fuzzyHit.id);
      rows.push({ line: r + 1, status: 'fuzzy', action: 'add', record, matchedId: fuzzyHit.id, changes: computeDiff(fuzzyHit), notes: [] });
      continue;
    }

    rows.push({ line: r + 1, status: 'new', action: 'add', record, matchedId: '', changes: [], notes: [] });
  }

  return {
    rows,
    summary: {
      total: rows.length,
      newCount: rows.filter(x => x.status === 'new').length,
      updateCount: rows.filter(x => x.status === 'update').length,
      fuzzyCount: rows.filter(x => x.status === 'fuzzy').length,
      sameCount: rows.filter(x => x.status === 'same').length
    }
  };
}

export function applyShoppingImportPlan(tr, plan, uidFn = p => `${p}_${Math.random().toString(36).slice(2, 9)}`) {
  if (!Array.isArray(tr.shopping)) tr.shopping = [];
  let added = 0, updated = 0, skipped = 0;
  (plan.rows || []).forEach((r, idx) => {
    if (r.action === 'skip' || !r.record) { skipped++; return; }
    if (r.action === 'update' && r.matchedId) {
      const target = tr.shopping.find(x => x.id === r.matchedId);
      if (target) {
        Object.assign(target, r.record, {
          id: target.id,
          imgUrl: r.record.imgUrl || target.imgUrl || '',
          created: target.created || Date.now(),
          updatedAt: Date.now() + idx
        });
        updated++;
        return;
      }
    }
    tr.shopping.push({ id: uidFn('sh'), created: Date.now() + idx, ...r.record });
    added++;
  });
  return { added, updated, skipped };
}
