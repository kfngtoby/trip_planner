'use strict';
/* Interactive Group & Per-Person Expense Engine:
   - Integer-cent accounting with largest-remainder allocation (zero rounding drift)
   - Explicit "This is me" viewer identity + safe Gmail binding + Owner Member Cap (2–20) + PayMe/FPS
   - Maker–Checker Owner Approval workflow (pending, pending_edit rich diff, pending_delete, rejected w/ Fix & Resubmit)
   - Responsive Cockpit (Mobile + Desktop 2-col, Light & Dark, Solo & Group) with 3-Mode Analytics (People, Category Ring, Daily + Pre-trip)
   - Bank-statement 2-column Ledger, Inline Pairwise & Settlement History, Native-Currency Splits, Existing Receipt Preview & Synchronous iOS Quick Scan */

function allocate(total, ids, weights, step = 1) {
  const out = {};
  if (!ids.length || !Number.isFinite(total)) return out;
  const q = step > 1 ? Math.round(step) : 1;
  const units = Math.round(total / q);
  if (units <= 0) { ids.forEach(id => { out[id] = 0; }); return out; }
  const w = ids.map(id => {
    const raw = Number(weights?.[id] ?? 1);
    return Number.isFinite(raw) && raw > 0 ? BigInt(Math.max(1, Math.round(raw * 100))) : 0n;
  });
  const W = w.reduce((a, b) => a + b, 0n);
  if (W === 0n) { ids.forEach(id => { out[id] = NaN; }); return out; }
  const bigU = BigInt(units);
  const parts = ids.map((id, i) => {
    const num = bigU * w[i];
    return { id, i, base: Number(num / W), rem: num % W };
  });
  let left = units - parts.reduce((n, p) => n + p.base, 0);
  [...parts]
    .sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : a.i - b.i))
    .forEach(p => { if (left > 0 && p.rem > 0n) { p.base++; left--; } });
  parts.forEach(p => { out[p.id] = p.base * q; });
  return out;
}
const equalShares = (total, ids, step = 1) => allocate(total, ids, undefined, step);
const MODES = ['equal', 'exact', 'percent', 'shares'];

const CAT_PALETTE = {
  Accommodation: '#2563eb',
  Flights: '#7c3aed',
  Transport: '#0891b2',
  Food: '#d97706',
  Shopping: '#db2777',
  Attractions: '#059669',
  Other: '#64748b'
};

const EXP_CAT_ICONS = {
  Accommodation: '<path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/>',
  Flights: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  Transport: '<rect width="16" height="16" x="4" y="3" rx="2"/><path d="M4 11h16"/><path d="M12 3v8"/><path d="m8 19-2 3"/><path d="m18 22-2-3"/>',
  Food: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  Shopping: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  Attractions: '<polygon points="12 2 15 9 22 9.5 16.8 14.2 18.4 21.5 12 17.6 5.6 21.5 7.2 14.2 2 9.5 9 9"/>',
  Other: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>'
};
const normCat = c => typeof normExpenseCat === 'function' ? normExpenseCat(c) : (EXPENSE_CATS.includes(c) ? c : 'Other');
const expCatIcon = (cat, size = 17) => {
  const nc = normCat(cat);
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${EXP_CAT_ICONS[nc] || EXP_CAT_ICONS.Other}</svg>`;
};

const expApproved = e => typeof isApprovedExpense === 'function'
  ? isApprovedExpense(e)
  : (!e || !e.status || e.status === 'approved' || e.status === 'pending_edit' || e.status === 'pending_delete');
const setApproved = s => typeof isApprovedSettlement === 'function'
  ? isApprovedSettlement(s)
  : (!s || !s.status || s.status === 'approved');
const fmtCur = (cents, cur) => typeof fmtMoney === 'function' ? fmtMoney(cents, cur) : `${cur} ${money(Math.abs(cents))}`;
const signedCur = (cents, cur) => `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${fmtCur(Math.abs(cents), cur)}`;
const fmtCompactCur = (cents, cur) => {
  const major = Math.abs(Number(cents) || 0) / 100;
  const sym = typeof curSymbol === 'function' ? curSymbol(cur) : `${cur} `;
  if (major >= 1e6) return `${sym}${(major / 1e6).toFixed(1)}M`;
  if (major >= 1e4) return `${sym}${(major / 1e3).toFixed(major >= 1e5 ? 0 : 1)}k`;
  return `${sym}${Math.round(major).toLocaleString('en-HK')}`;
};
const isZh = () => (typeof window !== 'undefined' && typeof window.language === 'string')
  ? window.language === 'zh'
  : (typeof language !== 'undefined' && language === 'zh');

function simplifyDebts(net) {
  const debtors = [], creditors = [];
  for (const [id, c] of Object.entries(net)) {
    if (c < 0) debtors.push({ id, c: -c });
    else if (c > 0) creditors.push({ id, c });
  }
  const tx = [];
  for (const d of debtors) {
    const k = creditors.findIndex(c => c.c === d.c && c.c > 0);
    if (k >= 0 && d.c > 0) { tx.push({ from: d.id, to: creditors[k].id, amount: d.c }); d.c = 0; creditors[k].c = 0; }
  }
  debtors.splice(0, debtors.length, ...debtors.filter(d => d.c > 0));
  creditors.splice(0, creditors.length, ...creditors.filter(c => c.c > 0));
  debtors.sort((a, b) => b.c - a.c);
  creditors.sort((a, b) => b.c - a.c);
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amt = Math.min(debtors[i].c, creditors[j].c);
    tx.push({ from: debtors[i].id, to: creditors[j].id, amount: amt });
    debtors[i].c -= amt;
    creditors[j].c -= amt;
    if (!debtors[i].c) i++;
    if (!creditors[j].c) j++;
  }
  return tx;
}

function memberSummary(tr) {
  const net = balances(tr);
  return tr.members.map(m => {
    const byCat = Object.fromEntries(EXPENSE_CATS.map(c => [c, 0]));
    let paid = 0, share = 0;
    for (const e of tr.expenses) {
      if (!expApproved(e)) continue;
      paid += (e.paid?.[m.id] || 0);
      const ow = (e.owed?.[m.id] || 0);
      share += ow;
      const cat = normCat(e.category);
      byCat[cat] = (byCat[cat] || 0) + ow;
    }
    return {
      id: m.id,
      name: m.name,
      email: m.email || '',
      uid: m.uid || '',
      payme: m.payme || '',
      fps: m.fps || '',
      role: m.role || 'guest',
      initial: (m.name.trim()[0] || '?').toUpperCase(),
      net: net[m.id] || 0,
      paid,
      share,
      byCat
    };
  });
}

function orderedSummaries(list, viewerId) {
  if (!viewerId || !Array.isArray(list) || list.length <= 1) return list;
  const idx = list.findIndex(m => m.id === viewerId);
  if (idx <= 0) return list;
  return [list[idx], ...list.slice(0, idx), ...list.slice(idx + 1)];
}

/* ---------- Interactive Expense Cockpit State ---------- */
const EXP_UI = {
  tripId: '',
  subView: 'ledger',      // 'ledger' | 'insights' (mobile tab; desktop shows both side-by-side)
  searchOpen: false,
  personLens: 'all',
  chartTab: 'person',     // 'person' | 'category' | 'day'
  personMetric: 'share',  // 'share' | 'paid'
  catFilter: '',
  dayFilter: '',
  statusFilter: 'all',    // 'all' | 'pending' | 'mine' | 'receipt'
  searchQuery: '',
  sortBy: 'day-desc',     // 'day-desc' | 'day-asc' | 'amt-desc'
  expandedId: '',
  editingMemberId: '',
  settleScope: 'all'
};

function ensureExpUiTrip(tr) {
  if (EXP_UI.tripId !== tr.id) {
    EXP_UI.tripId = tr.id;
    EXP_UI.subView = 'ledger';
    EXP_UI.searchOpen = false;
    EXP_UI.personLens = 'all';
    EXP_UI.catFilter = '';
    EXP_UI.dayFilter = '';
    EXP_UI.statusFilter = 'all';
    EXP_UI.searchQuery = '';
    EXP_UI.sortBy = 'day-desc';
    EXP_UI.expandedId = '';
    EXP_UI.editingMemberId = '';
    EXP_UI.settleScope = 'all';
  }
  if (tr.members.length <= 1) {
    EXP_UI.personLens = 'all';
    if (EXP_UI.chartTab === 'person') EXP_UI.chartTab = 'category';
  }
  if (EXP_UI.personLens !== 'all' && !tr.members.some(m => m.id === EXP_UI.personLens)) {
    EXP_UI.personLens = 'all';
  }
}

function actorTag() {
  if (typeof SYNC !== 'undefined' && SYNC.user) {
    return String(SYNC.user.email || SYNC.user.displayName || '').trim().slice(0, 80);
  }
  return '';
}

function fmtInputNum(cents, dec) {
  if (!Number.isFinite(cents)) return '';
  return dec === 0 ? String(Math.round(cents / 100)) : (cents / 100).toFixed(dec);
}

function copyTextWithToast(text, msg) {
  if (!text) return;
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(() => toast(msg)).catch(() => toast(msg));
  } else {
    toast(msg);
  }
}

/* ---------- Maker-Checker Approval Actions ---------- */
function approveExpenseItem(tr, expId) {
  if (typeof isTripOwner === 'function' && !isTripOwner(tr)) return toast('Only the trip owner can approve expenses.');
  const e = tr.expenses.find(x => x.id === expId);
  if (!e) return;
  const zh = isZh();
  const title = L(e, 'name');
  if (e.status === 'pending_delete') {
    tr.deletedIds = tr.deletedIds || {};
    tr.deletedIds[e.id] = Date.now();
    tr.expenses = tr.expenses.filter(x => x.id !== expId);
    if (typeof recordTripActivity === 'function') recordTripActivity(tr, 'exp-del-ok', `Owner approved deleting "${title}"`, `建立者已批核刪除「${title}」`);
  } else {
    if (e.status === 'pending_edit' && e.pendingPatch) {
      const { name, ...restPatch } = e.pendingPatch;
      Object.assign(e, restPatch);
      if (name) setL(e, 'name', name);
      delete e.pendingPatch;
    }
    e.status = 'approved';
    delete e.rejectNote;
    e.approvedByUid = (typeof SYNC !== 'undefined' && SYNC.user?.uid) || 'owner';
    e.updatedAt = Date.now();
    if (typeof recordTripActivity === 'function') recordTripActivity(tr, 'exp-approve', `Owner approved "${L(e, 'name')}" (${fmtCur(e.amount, tr.currency)})`, `建立者已批核「${L(e, 'name')}」(${fmtCur(e.amount, tr.currency)})`);
  }
  saveDb();
  renderExpensesTab();
  toast(zh ? '已批核並更新正式結餘' : 'Approved & updated balances');
}

function approveAllPending(tr) {
  if (typeof isTripOwner === 'function' && !isTripOwner(tr)) return;
  const zh = isZh();
  let count = 0;
  const approverUid = (typeof SYNC !== 'undefined' && SYNC.user?.uid) || 'owner';
  for (const e of [...tr.expenses]) {
    if (e.status === 'pending' || e.status === 'pending_edit' || e.status === 'pending_delete') {
      if (e.status === 'pending_delete') {
        tr.deletedIds = tr.deletedIds || {};
        tr.deletedIds[e.id] = Date.now();
        tr.expenses = tr.expenses.filter(x => x.id !== e.id);
      } else {
        if (e.status === 'pending_edit' && e.pendingPatch) {
          const { name, ...rest } = e.pendingPatch;
          Object.assign(e, rest);
          if (name) setL(e, 'name', name);
          delete e.pendingPatch;
        }
        e.status = 'approved';
        delete e.rejectNote;
        e.approvedByUid = approverUid;
        e.updatedAt = Date.now();
      }
      count++;
    }
  }
  for (const s of tr.settlements || []) {
    if (s.status === 'pending') {
      s.status = 'approved';
      s.approvedByUid = approverUid;
      s.updatedAt = Date.now();
      count++;
    }
  }
  if (!count) return;
  if (typeof recordTripActivity === 'function') recordTripActivity(tr, 'exp-approve-all', `Owner approved ${count} pending item(s)`, `建立者已一次過批核 ${count} 個待處理項目`);
  saveDb();
  renderExpensesTab();
  toast(zh ? `已批核全部 ${count} 項` : `Approved all ${count} items`);
}

function rejectExpenseSheet(tr, expId) {
  if (typeof isTripOwner === 'function' && !isTripOwner(tr)) return;
  const e = tr.expenses.find(x => x.id === expId);
  if (!e) return;
  const zh = isZh();
  const presets = zh
    ? ['貨幣或匯率有誤', '分擔成員有誤', '請補上清晰收據相片', '與另一筆開支重複']
    : ['Wrong currency or FX rate', 'Check split participants', 'Please attach receipt photo', 'Duplicate expense'];

  openSheet({
    title: zh ? `退回修改：${L(e, 'name')}` : `Return with note: ${L(e, 'name')}`,
    submit: zh ? '退回予成員修改' : 'Return with note',
    body: `<div class="place-detail">
      <p class="hint">${zh ? '退回後原收據相片會保留，成員修正後即可重新提交，無須重掃：' : 'The attached receipt stays intact so the member can fix and resubmit without re-scanning:'}</p>
      <div class="tags">${presets.map(p => `<button type="button" class="tag" data-rej-chip="${esc(p)}">${esc(p)}</button>`).join('')}</div>
      <label>${zh ? '建立者備註' : 'Owner note'}<input name="note" required maxlength="140" placeholder="${esc(presets[0])}" value="${esc(e.rejectNote || '')}"></label>
    </div>`,
    onOpen: root => {
      const inp = root.querySelector('[name=note]');
      inp.focus();
      root.onclick = ev => {
        const chip = ev.target.closest('[data-rej-chip]');
        if (chip) { inp.value = chip.dataset.rejChip; inp.focus(); }
      };
    },
    onSubmit: f => {
      const note = f.get('note').trim() || presets[0];
      if (e.status === 'pending_edit' || e.status === 'pending_delete') {
        delete e.pendingPatch;
        e.status = 'approved';
        e.rejectNote = note;
      } else {
        e.status = 'rejected';
        e.rejectNote = note;
      }
      e.updatedAt = Date.now();
      if (typeof recordTripActivity === 'function') recordTripActivity(tr, 'exp-reject', `Returned "${L(e, 'name')}": ${note}`, `已退回「${L(e, 'name')}」：${note}`);
      saveDb();
      closeSheet();
      renderExpensesTab();
      toast(zh ? '已退回並附上備註' : 'Returned with note');
    }
  });
}

window.__tpDeleteOrRequestExpense = function deleteOrRequestExpense(expId, helpers = {}) {
  const tr = trip();
  if (!tr || (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr))) return;
  const idx = tr.expenses.findIndex(x => x.id === expId);
  if (idx < 0) return;
  const exp = tr.expenses[idx];
  const zh = isZh();
  const requireApproval = typeof needsExpenseApproval === 'function' && needsExpenseApproval(tr);

  if (requireApproval && expApproved(exp)) {
    exp.status = 'pending_delete';
    exp.submittedBy = actorTag();
    exp.updatedAt = Date.now();
    if (typeof recordTripActivity === 'function') {
      recordTripActivity(tr, 'exp-del-req', `Requested deleting "${L(exp, 'name')}"`, `申請刪除開支「${L(exp, 'name')}」`);
    }
    saveDb();
    renderExpensesTab();
    toast(zh ? '已提交刪除申請，待建立者批核' : 'Deletion submitted for Owner approval');
    return;
  }

  const [removed] = tr.expenses.splice(idx, 1);
  tr.deletedIds = tr.deletedIds || {};
  tr.deletedIds[removed.id] = Date.now();
  saveDb();
  renderExpensesTab();
  const nm = L(removed, 'name');
  const delBlob = helpers.deleteReceiptBlob || window.__tpExpenseBridge?.deleteReceiptBlob;
  if (typeof helpers.showUndoToast === 'function') {
    helpers.showUndoToast(
      zh ? `已刪除「${nm}」` : `Deleted "${nm}"`,
      () => {
        delete tr.deletedIds[removed.id];
        tr.expenses.splice(idx, 0, removed);
        saveDb();
        renderExpensesTab();
      },
      () => {
        if (removed.receiptId && typeof delBlob === 'function') delBlob(removed.receiptId).catch(() => {});
      }
    );
  } else {
    toast('Deleted');
    if (removed.receiptId && typeof delBlob === 'function') delBlob(removed.receiptId).catch(() => {});
  }
};

/* ---------- Budget Target Sheet ---------- */
function budgetSheet(tr) {
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  const zh = isZh();
  const dec = curDecimals(tr.currency);
  const curVal = tr.budget > 0 ? fmtInputNum(tr.budget, dec) : '';
  openSheet({
    title: zh ? '旅程預算目標' : 'Trip budget',
    submit: t('Save'),
    body: `
      <label class="full">
        <span>${zh ? `總預算目標 (${tr.currency})` : `Target budget (${tr.currency})`}</span>
        <input name="budget" class="exp-num-right" type="number" min="0" step="${dec === 0 ? '1' : '.01'}" inputmode="decimal" placeholder="${dec === 0 ? '0' : '0.00'}" value="${esc(curVal)}">
      </label>
      <p class="field-hint">${zh ? '設定全團目標開支後，頂部摘要卡會自動顯示進度與剩餘額度；留空或輸入 0 可清除。' : 'Set an optional group target to track burn rate and remaining allowance in the summary card. Leave blank or 0 to clear.'}</p>
      ${tr.budget > 0 ? `<button type="button" class="danger wide" id="budget-clear">${zh ? '清除預算目標' : 'Clear budget'}</button>` : ''}`,
    onOpen: root => {
      root.querySelector('[name=budget]')?.focus();
      root.querySelector('#budget-clear')?.addEventListener('click', () => {
        tr.budget = 0;
        tr.updatedAt = Date.now();
        saveDb();
        closeSheet();
        renderExpensesTab();
        toast('Saved');
      });
    },
    onSubmit: f => {
      const raw = String(f.get('budget') || '').trim();
      if (!raw || Number(raw) === 0) {
        tr.budget = 0;
      } else {
        const c = toCents(raw);
        if (!Number.isFinite(c) || c < 0) return sheetError('Enter a positive amount.');
        tr.budget = c;
      }
      tr.updatedAt = Date.now();
      saveDb();
      closeSheet();
      renderExpensesTab();
      toast('Saved');
    }
  });
}

/* ---------- 3-Mode Clean Single-Layer Visual Graph Builders ---------- */
function buildPerPersonGraphHtml(tr, summaries, viewerId, zh) {
  const maxVal = Math.max(1, ...summaries.map(m => EXP_UI.personMetric === 'share' ? m.share : Math.max(m.share, m.paid)));
  const activeCats = EXPENSE_CATS.filter(c => summaries.some(m => (m.byCat[c] || 0) > 0));

  return `
    <div class="exp-chart-body">
      <div class="exp-chart-subbar">
        <span class="exp-chart-hint">${zh ? '點按成員檢視個人明細' : 'Tap a member to inspect bills'}</span>
        <div class="exp-mini-seg" role="group">
          <button type="button" data-pmetric="share" aria-pressed="${EXP_UI.personMetric === 'share'}">${zh ? '個人消費' : 'Consumed'}</button>
          <button type="button" data-pmetric="paid" aria-pressed="${EXP_UI.personMetric === 'paid'}">${zh ? '代墊對比' : 'Paid vs Share'}</button>
        </div>
      </div>
      <div class="exp-person-list">
        ${summaries.map(m => {
          const selected = EXP_UI.personLens === m.id;
          const dimmed = EXP_UI.personLens !== 'all' && !selected;
          const isMe = m.id === viewerId;
          const netCls = m.net > 0 ? 'positive' : m.net < 0 ? 'negative' : 'muted';
          const netText = m.net > 0
            ? `${zh ? '應收 ' : '+'}${fmtCur(m.net, tr.currency)}`
            : m.net < 0
              ? `${zh ? '應付 ' : '−'}${fmtCur(m.net, tr.currency)}`
              : (zh ? '已平帳' : 'Settled');

          if (EXP_UI.personMetric === 'share') {
            const wPct = m.share > 0 ? Math.max(8, Math.round((m.share / maxVal) * 100)) : 0;
            return `
              <button type="button" class="exp-pbar-row ${selected ? 'is-selected' : ''} ${dimmed ? 'is-dimmed' : ''}" data-person-lens="${esc(m.id)}">
                <div class="exp-pbar-line1">
                  <span class="exp-pbar-who">
                    <b class="exp-ava sm">${esc(m.initial)}</b>
                    <span class="user-text">${esc(m.name)}${isMe ? (zh ? ' (你)' : ' (You)') : ''}</span>
                  </span>
                  <strong class="exp-pbar-spend">${fmtCur(m.share, tr.currency)}</strong>
                </div>
                <div class="exp-pbar-line2">
                  <div class="exp-pbar-track">
                    <div class="exp-pbar-fill" style="width:${wPct}%">
                      ${EXPENSE_CATS.map(c => {
                        const seg = m.share > 0 ? (m.byCat[c] / m.share) * 100 : 0;
                        return seg > 0 ? `<i style="width:${seg.toFixed(2)}%;background:${CAT_PALETTE[c]}" title="${esc(t(c))}"></i>` : '';
                      }).join('')}
                    </div>
                  </div>
                  <small class="exp-pbar-net ${netCls}">${esc(netText)}</small>
                </div>
              </button>`;
          }
          const paidPct = Math.round((m.paid / maxVal) * 100);
          const sharePct = Math.round((m.share / maxVal) * 100);
          return `
            <button type="button" class="exp-pbar-row ${selected ? 'is-selected' : ''} ${dimmed ? 'is-dimmed' : ''}" data-person-lens="${esc(m.id)}">
              <div class="exp-pbar-line1">
                <span class="exp-pbar-who">
                  <b class="exp-ava sm">${esc(m.initial)}</b>
                  <span class="user-text">${esc(m.name)}${isMe ? (zh ? ' (你)' : ' (You)') : ''}</span>
                </span>
                <small class="exp-pbar-net ${netCls}">${esc(netText)}</small>
              </div>
              <div class="exp-dual-lines">
                <div class="exp-dual-row"><span>${zh ? '實付' : 'Paid'}</span><div class="exp-pbar-track"><i style="width:${paidPct}%;background:var(--pos)"></i></div><b>${fmtCur(m.paid, tr.currency)}</b></div>
                <div class="exp-dual-row"><span>${zh ? '消費' : 'Share'}</span><div class="exp-pbar-track"><i style="width:${sharePct}%;background:var(--accent-vivid)"></i></div><b>${fmtCur(m.share, tr.currency)}</b></div>
              </div>
            </button>`;
        }).join('')}
      </div>
      ${EXP_UI.personMetric === 'share' && activeCats.length ? `
        <div class="exp-cat-key">
          ${activeCats.map(c => `<button type="button" class="exp-key-dot ${EXP_UI.catFilter === c ? 'is-on' : ''}" data-cat-filter="${esc(c)}"><i style="background:${CAT_PALETTE[c]}"></i><span>${esc(t(c))}</span></button>`).join('')}
        </div>` : ''}
    </div>`;
}

function buildCategoryDonutHtml(tr, summaries, zh) {
  const activePerson = EXP_UI.personLens !== 'all' ? summaries.find(m => m.id === EXP_UI.personLens) : null;
  const totals = Object.fromEntries(EXPENSE_CATS.map(c => [c, 0]));
  let grand = 0;

  if (activePerson) {
    for (const c of EXPENSE_CATS) {
      const v = activePerson.byCat[c] || 0;
      totals[c] = v;
      grand += v;
    }
  } else {
    for (const e of tr.expenses) {
      if (!expApproved(e)) continue;
      const c = normCat(e.category);
      totals[c] = (totals[c] || 0) + e.amount;
      grand += e.amount;
    }
  }

  const R = 48, C = 2 * Math.PI * R;
  let offset = 0;
  const arcs = EXPENSE_CATS.filter(c => totals[c] > 0).map(c => {
    const len = grand > 0 ? (totals[c] / grand) * C : 0;
    const seg = { cat: c, val: totals[c], len, offset };
    offset += len;
    return seg;
  });

  const fmtRingAmt = cents => {
    const dec = curDecimals(tr.currency);
    if (dec > 0 && Math.abs(cents) >= 10000) {
      return `${curSymbol(tr.currency)}${Math.round(cents / 100).toLocaleString('en-US')}`;
    }
    return fmtCur(cents, tr.currency);
  };

  const selCat = EXP_UI.catFilter && totals[EXP_UI.catFilter] !== undefined ? EXP_UI.catFilter : '';
  const centerLabel = selCat ? t(selCat) : (activePerson ? activePerson.name : (zh ? '已批核總額' : 'Total'));
  const centerAmt = selCat ? totals[selCat] : grand;
  const centerPct = selCat && grand > 0
    ? `${Math.round((totals[selCat] / grand) * 100)}%`
    : (activePerson ? (zh ? '個人消費' : 'Personal') : (tr.members.length > 1 ? `${fmtRingAmt(Math.round(grand / Math.max(1, tr.members.length)))}${zh ? '/人' : '/p'}` : `${tr.expenses.filter(expApproved).length} ${zh ? '筆' : 'bills'}`));

  const visibleCats = EXPENSE_CATS.filter(c => totals[c] > 0 || EXP_UI.catFilter === c);

  return `
    <div class="exp-donut-layout">
      <div class="exp-donut-wrap">
        <svg viewBox="0 0 120 120" class="exp-donut-svg" aria-label="${esc(t('Category'))}">
          <circle cx="60" cy="60" r="${R}" fill="none" stroke="var(--line)" stroke-width="11"></circle>
          ${arcs.map(a => `
            <circle cx="60" cy="60" r="${R}" fill="none"
              data-cat-filter="${esc(a.cat)}"
              class="exp-donut-arc"
              stroke="${CAT_PALETTE[a.cat]}"
              stroke-width="${selCat === a.cat ? 13.5 : 11}"
              stroke-dasharray="${Math.max(0, a.len - 1.5)} ${C}"
              stroke-dashoffset="${-a.offset}"
              opacity="${!selCat || selCat === a.cat ? '1' : '0.25'}"></circle>`).join('')}
        </svg>
        <div class="exp-donut-center">
          <small class="user-text">${esc(centerLabel)}</small>
          <strong>${fmtRingAmt(centerAmt)}</strong>
          <span>${esc(centerPct)}</span>
        </div>
      </div>
      <div class="exp-cat-legend">
        ${(visibleCats.length ? visibleCats : EXPENSE_CATS.slice(0, 4)).map(c => {
          const val = totals[c] || 0;
          const pct = grand > 0 ? Math.round((val / grand) * 100) : 0;
          return `
            <button type="button" class="exp-cat-row" data-cat-filter="${esc(c)}" aria-pressed="${EXP_UI.catFilter === c}">
              <span class="exp-cat-lbl"><i style="background:${CAT_PALETTE[c]}"></i><span>${esc(t(c))}</span></span>
              <span class="exp-cat-val"><b>${fmtCur(val, tr.currency)}</b><small>${pct}%</small></span>
            </button>`;
        }).join('')}
      </div>
    </div>`;
}

function buildDailyBarGraphHtml(tr, zh) {
  const activePid = EXP_UI.personLens !== 'all' ? EXP_UI.personLens : '';
  const dayIdSet = new Set(tr.days.map(d => d.id));

  let preApproved = 0, prePending = 0;
  for (const e of tr.expenses) {
    if (e.status === 'rejected' || (e.dayId && dayIdSet.has(e.dayId))) continue;
    const val = activePid ? (e.owed?.[activePid] || 0) : e.amount;
    if (e.status === 'pending') prePending += val;
    else preApproved += val;
  }

  const cols = [];
  if (preApproved + prePending > 0) {
    cols.push({ id: '__unsched__', label: zh ? '行前' : 'Pre', total: preApproved + prePending, approvedAmt: preApproved, pendingAmt: prePending });
  }

  tr.days.forEach((d, idx) => {
    let approvedAmt = 0, pendingAmt = 0;
    for (const e of tr.expenses) {
      if (e.dayId !== d.id || e.status === 'rejected') continue;
      const val = activePid ? (e.owed?.[activePid] || 0) : e.amount;
      if (e.status === 'pending') pendingAmt += val;
      else approvedAmt += val;
    }
    cols.push({ id: d.id, label: `D${idx + 1}`, date: d.date, total: approvedAmt + pendingAmt, approvedAmt, pendingAmt });
  });

  const maxDay = Math.max(1, ...cols.map(c => c.total));
  const activeCols = cols.filter(c => c.id !== '__unsched__' && c.total > 0);
  const avg = activeCols.length ? Math.round(activeCols.reduce((s, c) => s + c.total, 0) / activeCols.length) : 0;

  return `
    <div class="exp-chart-body">
      <div class="exp-chart-subbar">
        <span class="exp-chart-hint">${zh ? '點按柱狀條篩選當日開支' : 'Tap any bar to filter bills'}</span>
        <span class="exp-chart-hint">${zh ? '旅程日均' : 'Active-day avg'} <b>${fmtCur(avg, tr.currency)}</b></span>
      </div>
      <div class="exp-day-bars">
        ${cols.map(c => {
          const hPct = c.total > 0 ? Math.max(10, Math.round((c.total / maxDay) * 100)) : 4;
          const active = EXP_UI.dayFilter === c.id;
          const dimmed = EXP_UI.dayFilter && !active;
          const pendPct = c.total > 0 ? Math.round((c.pendingAmt / c.total) * 100) : 0;
          return `
            <button type="button" class="exp-dbar-col ${active ? 'is-selected' : ''} ${dimmed ? 'is-dimmed' : ''}" data-day-filter="${esc(c.id)}" title="${esc(c.label)} · ${fmtCur(c.total, tr.currency)}">
              <small class="exp-dbar-val">${c.total > 0 ? fmtCompactCur(c.total, tr.currency) : '—'}</small>
              <div class="exp-dbar-well">
                <div class="exp-dbar-stack" style="height:${hPct}%">
                  ${pendPct > 0 ? `<i style="height:${pendPct}%;background:var(--warn)"></i>` : ''}
                  <i style="height:${100 - pendPct}%;background:var(--accent-vivid)"></i>
                </div>
              </div>
              <b class="exp-dbar-lbl">${esc(c.label)}</b>
            </button>`;
        }).join('')}
      </div>
    </div>`;
}

/* ---------- Inline Expandable Per-Person Breakdown & Rich Diff ---------- */
function buildPendingEditDiffHtml(tr, e, zh) {
  if (e.status !== 'pending_edit' || !e.pendingPatch) return '';
  const p = e.pendingPatch;
  const changes = [];
  const oldName = L(e, 'name'), newName = p.name || oldName;
  if (oldName !== newName) changes.push(`${zh ? '項目' : 'Title'}: ${oldName} → ${newName}`);
  if (p.amount !== undefined && p.amount !== e.amount) changes.push(`${zh ? '金額' : 'Amount'}: ${fmtCur(e.amount, tr.currency)} → ${fmtCur(p.amount, tr.currency)}`);
  if (p.category && normCat(p.category) !== normCat(e.category)) changes.push(`${zh ? '分類' : 'Category'}: ${t(normCat(e.category))} → ${t(normCat(p.category))}`);
  const oldPayers = Object.keys(e.paid || {}).filter(k => e.paid[k] > 0).map(id => memberName(tr, id)).join(' + ');
  const newPayers = Object.keys(p.paid || e.paid || {}).filter(k => (p.paid || e.paid)[k] > 0).map(id => memberName(tr, id)).join(' + ');
  if (oldPayers !== newPayers) changes.push(`${zh ? '付款人' : 'Paid by'}: ${oldPayers} → ${newPayers}`);
  const oldSplit = Object.entries(e.owed || {}).filter(([, v]) => v > 0).map(([id, v]) => `${memberName(tr, id)} ${fmtCur(v, tr.currency)}`).join(', ');
  const newSplit = Object.entries(p.owed || e.owed || {}).filter(([, v]) => v > 0).map(([id, v]) => `${memberName(tr, id)} ${fmtCur(v, tr.currency)}`).join(', ');
  if (oldSplit !== newSplit) changes.push(`${zh ? '分攤' : 'Split'}: ${newSplit}`);
  return `
    <div class="exp-diff-alert">
      <strong>${zh ? '待批核修改明細（批核前結餘維持原狀）' : 'Pending edit diff (official balances unchanged until approved)'}</strong>
      ${changes.map(line => `<span>${esc(line)}</span>`).join('') || `<span>${esc(oldName)} (${fmtCur(e.amount, tr.currency)})</span>`}
    </div>`;
}

/* ---------- Deal-Level Partial & Full Settlement Engine ---------- */
function dealSettlementFor(tr, e) {
  const empty = { rows: [], totalDebt: 0, totalSettled: 0, totalRemaining: 0, status: 'none' };
  if (!tr || !e || !expApproved(e) || (tr.members?.length || 0) <= 1) return empty;
  const nets = tr.members.map(m => ({
    id: m.id,
    net: (e.paid?.[m.id] || 0) - (e.owed?.[m.id] || 0)
  }));
  const creditors = nets.filter(x => x.net > 0).sort((a, b) => b.net - a.net);
  const debtors = nets.filter(x => x.net < 0);
  if (!creditors.length || !debtors.length) return empty;
  const mainCreditor = creditors[0].id;
  const approvedSets = (tr.settlements || []).filter(s => setApproved(s));

  const rows = [];
  let totalDebt = 0, totalSettled = 0, totalRemaining = 0;
  for (const d of debtors) {
    const debt = -d.net;
    let settled = 0;
    for (const s of approvedSets) {
      if (s.from !== d.id) continue;
      if (s.dealAlloc && Number(s.dealAlloc[e.id]) > 0) settled += Number(s.dealAlloc[e.id]);
      else if (s.expenseId === e.id) settled += Number(s.amount || 0);
    }
    const cappedSettled = Math.min(debt, settled);
    const remaining = Math.max(0, debt - settled);
    totalDebt += debt;
    totalSettled += cappedSettled;
    totalRemaining += remaining;
    rows.push({ from: d.id, to: mainCreditor, debt, settled: cappedSettled, remaining });
  }
  const status = totalDebt === 0 ? 'none' : (totalRemaining === 0 ? 'paid' : (totalSettled > 0 ? 'partial' : 'unpaid'));
  return { rows, totalDebt, totalSettled, totalRemaining, status };
}

function allUnpaidDealObligations(tr) {
  const out = [];
  if (!tr || (tr.members?.length || 0) <= 1) return out;
  for (const e of tr.expenses || []) {
    if (!expApproved(e)) continue;
    const ds = dealSettlementFor(tr, e);
    for (const r of ds.rows) {
      if (r.remaining > 0) {
        out.push({
          expenseId: e.id,
          expenseName: L(e, 'name') || e.name || 'Expense',
          dayId: e.dayId || '',
          from: r.from,
          to: r.to,
          debt: r.debt,
          settled: r.settled,
          remaining: r.remaining,
          isPartial: r.settled > 0
        });
      }
    }
  }
  return out;
}

function recordDealSettlement(tr, { from, to, amount, method = 'PayMe', expenseId = '', expenseIds = null, expenseName = '', dealAlloc = null }) {
  const requireApproval = typeof needsExpenseApproval === 'function' && needsExpenseApproval(tr);
  const st = {
    id: uid('s'),
    from,
    to,
    amount: Math.round(amount),
    method,
    status: requireApproval ? 'pending' : 'approved',
    ...(!requireApproval ? { approvedByUid: (typeof SYNC !== 'undefined' && SYNC.user?.uid) || 'owner' } : {}),
    submittedBy: actorTag(),
    created: Date.now(),
    updatedAt: Date.now()
  };
  if (expenseId) st.expenseId = expenseId;
  if (expenseName) st.expenseName = String(expenseName).slice(0, 120);
  if (Array.isArray(expenseIds) && expenseIds.length) st.expenseIds = expenseIds;
  if (dealAlloc && Object.keys(dealAlloc).length) st.dealAlloc = dealAlloc;
  (tr.settlements ||= []).push(st);
  if (typeof recordTripActivity === 'function') {
    const tag = expenseName ? ` (${expenseName})` : '';
    recordTripActivity(
      tr,
      'settle-add',
      `${memberName(tr, from)} paid ${fmtCur(st.amount, tr.currency)} to ${memberName(tr, to)}${tag} via ${method}`,
      `${memberName(tr, from)} 向 ${memberName(tr, to)} 支付 ${fmtCur(st.amount, tr.currency)}${tag} (${method})`
    );
  }
  return { settlement: st, requireApproval };
}

function payDealSheet(tr, { expenseId = '', expenseName = '', from, to, remaining, onDone = null }) {
  if (!tr || !from || !to || !(remaining > 0)) return;
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  const zh = isZh();
  const dec = curDecimals(tr.currency);
  const creditor = tr.members.find(m => m.id === to);
  const paymeUrl = creditor?.payme && /^https?:\/\//i.test(creditor.payme) ? creditor.payme : '';
  const cachedHkd = tr.currency !== 'HKD' && typeof fxLast === 'function' ? fxLast(tr.currency, 'HKD')?.rate || 0 : 0;
  const hkdHint = cachedHkd > 0 ? ` · ≈ ${fmtCur(Math.round(remaining * cachedHkd), 'HKD')}` : '';
  const fmtVal = c => +(c / 100).toFixed(dec);

  openSheet({
    title: expenseName ? (zh ? `找數：${expenseName}` : `Pay: ${expenseName}`) : (zh ? '部份／單筆找數' : 'Partial / Quick Pay'),
    submit: zh ? '記錄找數' : 'Record payment',
    body: `
      <div class="exp-paydeal-head">
        <div class="exp-paydeal-pair">
          <strong class="user-text">${esc(memberName(tr, from))}</strong>
          <em class="exp-arrow">→</em>
          <strong class="user-text">${esc(memberName(tr, to))}</strong>
        </div>
        <small class="muted">${zh ? '尚欠全額：' : 'Full remaining: '}<b>${fmtCur(remaining, tr.currency)}</b>${esc(hkdHint)}</small>
      </div>
      <div class="exp-pct-chips" role="group" aria-label="${zh ? '快速金額' : 'Quick amount'}">
        <button type="button" data-pct="0.25">25%</button>
        <button type="button" data-pct="0.5">50%</button>
        <button type="button" data-pct="1" class="on">${zh ? '全數' : 'Full'}</button>
      </div>
      <div class="pair exp-keep-2col">
        <label><span>${t('Amount')} (${esc(tr.currency)})</span>
          <input name="amount" class="exp-num-right" type="number" min="0" step="${dec === 0 ? '1' : '.01'}" inputmode="decimal" required value="${fmtVal(remaining)}">
        </label>
        <label><span>${zh ? '方式' : 'Method'}</span>
          <select name="method">
            <option value="PayMe">PayMe</option>
            <option value="FPS">FPS 轉數快</option>
            <option value="Cash">${zh ? '現金 Cash' : 'Cash'}</option>
          </select>
        </label>
      </div>
      ${(paymeUrl || creditor?.fps) ? `
        <div class="exp-paydeal-links">
          ${paymeUrl ? `<a class="btn" href="${esc(paymeUrl)}" target="_blank" rel="noopener">PayMe</a>` : ''}
          ${creditor?.fps ? `<button type="button" data-copy-fps="${esc(creditor.fps)}">FPS ${esc(creditor.fps)}</button>` : ''}
        </div>` : ''}
      <p class="field-hint">${zh ? '可輸入任何部份金額（例如先付一半），系統會自動扣減總結餘並標記此筆為「已付部份」或「已找數」。' : 'Enter any partial amount (e.g. pay half now). Automatically deducts from overall trip balance with zero double-counting.'}</p>
    `,
    onOpen: root => {
      const amtIn = root.querySelector('input[name="amount"]');
      root.querySelectorAll('[data-pct]').forEach(btn => {
        btn.addEventListener('click', () => {
          const pct = Number(btn.dataset.pct);
          const nextCents = pct === 1 ? remaining : Math.max(dec === 0 ? 100 : 1, Math.round(remaining * pct));
          if (amtIn) amtIn.value = String(fmtVal(nextCents));
          root.querySelectorAll('[data-pct]').forEach(b => b.classList.toggle('on', b === btn));
        });
      });
      root.querySelector('[data-copy-fps]')?.addEventListener('click', ev => {
        const val = ev.currentTarget.dataset.copyFps;
        copyTextWithToast(val, zh ? `已複製 FPS：${val}` : `Copied FPS: ${val}`);
      });
      amtIn?.focus();
      amtIn?.select();
    },
    onSubmit: f => {
      const amt = toCents(f.get('amount'));
      if (!Number.isFinite(amt) || amt <= 0) return sheetError(zh ? '請輸入大於 0 的金額。' : 'Enter a positive amount.');
      const method = String(f.get('method') || 'PayMe');
      const { requireApproval } = recordDealSettlement(tr, {
        from,
        to,
        amount: amt,
        method,
        expenseId,
        expenseName,
        ...(expenseId ? { dealAlloc: { [expenseId]: amt } } : {})
      });
      saveDb();
      closeSheet();
      renderExpensesTab();
      if (typeof onDone === 'function') onDone();
      const partialNote = amt < remaining
        ? (zh ? `（部份找數，尚欠 ${fmtCur(remaining - amt, tr.currency)}）` : ` (partial · ${fmtCur(remaining - amt, tr.currency)} left)`)
        : '';
      toast(requireApproval
        ? (zh ? '已提交找數紀錄，待確認' : 'Payment submitted for confirmation')
        : (zh ? `已記錄找數 ${fmtCur(amt, tr.currency)}${partialNote}` : `Recorded ${fmtCur(amt, tr.currency)}${partialNote}`));
    }
  });
}

function buildExpandedExpenseHtml(tr, e, zh, ownerView) {
  const spot = e.spotId && tr.spots.find(s => s.id === e.spotId);
  const fxText = e.orig && e.orig.rate
    ? (typeof fxFormatRate === 'function'
      ? fxFormatRate(e.orig.rate, e.orig.cur, tr.currency, curSymbol(tr.currency))
      : `${e.orig.cur}→${tr.currency} ${e.orig.rate}`)
    : '';
  const cat = normCat(e.category);
  const viewerId = (typeof currentViewerMember === 'function' ? currentViewerMember(tr)?.id : '') || '';
  const viewerPaid = (e.paid?.[viewerId] || 0) > 0;
  const ds = dealSettlementFor(tr, e);
  const myDebtRow = ds.rows.find(r => r.from === viewerId && r.remaining > 0) || null;

  return `
    <div class="exp-expand-panel">
      ${tr.members.length > 1 ? `
        <div class="exp-expand-head">
          <span>${zh ? '每人分擔與實付明細' : 'Per-person split breakdown'}</span>
          ${fxText ? `<small>${esc(fxText)}</small>` : ''}
        </div>
        <div class="exp-split-matrix">
          ${tr.members.map(m => {
            const paid = e.paid?.[m.id] || 0;
            const owed = e.owed?.[m.id] || 0;
            const net = paid - owed;
            const pct = e.amount > 0 ? Math.round((owed / e.amount) * 100) : 0;
            const excluded = paid === 0 && owed === 0;
            const focused = EXP_UI.personLens === m.id;
            const dRow = ds.rows.find(r => r.from === m.id) || null;
            const canActOnRow = Boolean(dRow && dRow.remaining > 0 && (viewerId === m.id || viewerPaid || ownerView));
            return `
              <div class="exp-matrix-row ${excluded ? 'is-excluded' : ''} ${focused ? 'is-focused' : ''}">
                <div class="exp-matrix-top">
                  <span class="exp-pbar-who">
                    <b class="exp-ava xs">${esc((m.name.trim()[0] || '?').toUpperCase())}</b>
                    <span class="user-text">${esc(m.name)}</span>
                    ${paid > 0 ? `<em class="exp-paid-pill">${zh ? '已付' : 'Paid'} ${fmtCur(paid, tr.currency)}</em>` : ''}
                    ${dRow && dRow.remaining === 0 ? `<em class="exp-deal-badge is-paid">${zh ? '已找數 ✓' : 'Paid ✓'}</em>` : ''}
                    ${dRow && dRow.settled > 0 && dRow.remaining > 0 ? `<em class="exp-deal-badge is-partial">${zh ? `尚欠 ${fmtCur(dRow.remaining, tr.currency)}` : `${fmtCur(dRow.remaining, tr.currency)} left`}</em>` : ''}
                  </span>
                  <span class="exp-matrix-right">
                    <b>${excluded ? (zh ? '無需分擔' : 'Excluded') : `${fmtCur(owed, tr.currency)} · ${pct}%`}</b>
                    ${canActOnRow ? `<button type="button" class="exp-mini-pay-btn" data-pay-deal="${esc(e.id)}|${esc(dRow.from)}|${esc(dRow.to)}|${dRow.remaining}">${viewerId === m.id ? (zh ? '找數' : 'Pay') : (zh ? '標記已付' : 'Mark paid')}</button>` : ''}
                  </span>
                </div>
                ${!excluded ? `
                  <div class="exp-matrix-bar-row">
                    <div class="exp-pbar-track"><i style="width:${pct}%;background:${CAT_PALETTE[cat] || 'var(--accent)'}"></i></div>
                    <small class="${net > 0 ? 'positive' : net < 0 ? 'negative' : 'muted'}">${net === 0 ? fmtCur(0, tr.currency) : signedCur(net, tr.currency)}</small>
                  </div>` : ''}
              </div>`;
          }).join('')}
        </div>
      ` : (fxText ? `<div class="exp-expand-head"><span>${zh ? '換算匯率' : 'Exchange rate'}</span><small>${esc(fxText)}</small></div>` : '')}

      ${buildPendingEditDiffHtml(tr, e, zh)}

      ${e.status === 'pending_delete' ? `
        <div class="exp-diff-alert">
          <strong>${zh ? `成員 ${e.submittedBy || ''} 申請刪除此筆已批核開支` : `${e.submittedBy || 'A member'} requested deleting this approved expense`}</strong>
        </div>` : ''}

      ${e.note ? `<p class="exp-item-note user-text">${esc(e.note)}</p>` : ''}

      ${(spot || e.submittedBy) ? `
        <div class="exp-expand-meta">
          ${spot ? `<a class="chip" href="#/trip/${esc(tr.id)}/map" data-focus-spot="${esc(spot.id)}">📍 <span class="user-text">${esc(L(spot, 'name'))}</span></a>` : '<span></span>'}
          ${e.submittedBy ? `<small class="muted">${zh ? '紀錄者：' : 'By '}${esc(e.submittedBy)}</small>` : ''}
        </div>` : ''}

      <div class="exp-expand-actions">
        <div class="exp-act-left">
          ${myDebtRow ? `<button type="button" class="primary" data-pay-deal="${esc(e.id)}|${esc(myDebtRow.from)}|${esc(myDebtRow.to)}|${myDebtRow.remaining}">${zh ? `找數 / 部份付款 (${fmtCur(myDebtRow.remaining, tr.currency)})` : `Pay / Partial (${fmtCur(myDebtRow.remaining, tr.currency)})`}</button>` : ''}
          ${e.status === 'rejected' ? `<button type="button" class="primary" data-edit-expense="${esc(e.id)}">${zh ? '修正並重新提交' : 'Fix & resubmit'}</button>` : ''}
          ${e.receiptId ? `<button type="button" data-open-receipt="${esc(e.receiptId)}">${zh ? '查看收據' : 'Receipt'}</button>` : ''}
          ${e.status !== 'rejected' ? `<button type="button" data-edit-expense="${esc(e.id)}">${zh ? '編輯' : t('Edit')}</button>` : ''}
          <button type="button" class="danger" data-del-expense="${esc(e.id)}">${e.status === 'pending_delete' ? (zh ? '已申請刪除' : 'Delete pending') : t('Delete')}</button>
        </div>
        ${ownerView && (e.status === 'pending' || e.status === 'pending_edit' || e.status === 'pending_delete') ? `
          <div class="exp-act-right">
            <button type="button" class="danger" data-reject-exp="${esc(e.id)}">${zh ? '退回' : 'Reject'}</button>
            <button type="button" class="primary" data-approve-exp="${esc(e.id)}">${zh ? '批核' : 'Approve'}</button>
          </div>` : ''}
      </div>
    </div>`;
}

/* ---------- Ledger Builder (Reusable for Search Without Focus Loss) ---------- */
function buildLedgerGroupsHtml(tr, activePerson, viewerId, ownerView, zh) {
  const dayIdx = id => tr.days.findIndex(d => d.id === id);
  const q = EXP_UI.searchQuery.trim().toLowerCase();

  let filtered = [...tr.expenses];
  if (activePerson) {
    filtered = filtered.filter(e => (e.owed?.[activePerson.id] || 0) > 0 || (e.paid?.[activePerson.id] || 0) > 0);
  }
  if (EXP_UI.catFilter) filtered = filtered.filter(e => normCat(e.category) === EXP_UI.catFilter);
  if (EXP_UI.dayFilter) {
    const daySet = new Set(tr.days.map(d => d.id));
    if (EXP_UI.dayFilter === '__unsched__') filtered = filtered.filter(e => !e.dayId || !daySet.has(e.dayId));
    else filtered = filtered.filter(e => e.dayId === EXP_UI.dayFilter);
  }
  if (EXP_UI.statusFilter === 'pending') filtered = filtered.filter(e => e.status && e.status !== 'approved');
  else if (EXP_UI.statusFilter === 'mine' && viewerId) filtered = filtered.filter(e => (e.owed?.[viewerId] || 0) > 0 || (e.paid?.[viewerId] || 0) > 0);
  else if (EXP_UI.statusFilter === 'receipt') filtered = filtered.filter(e => Boolean(e.receiptId));

  if (q) {
    filtered = filtered.filter(e => {
      const title = String(L(e, 'name') || '').toLowerCase();
      const rawTitle = String(e.name || '').toLowerCase();
      const note = String(e.note || '').toLowerCase();
      const catLbl = String(t(normCat(e.category)) || '').toLowerCase();
      const payers = Object.keys(e.paid || {}).map(id => memberName(tr, id).toLowerCase()).join(' ');
      const spot = e.spotId ? String(L(tr.spots.find(s => s.id === e.spotId), 'name') || '').toLowerCase() : '';
      return title.includes(q) || rawTitle.includes(q) || note.includes(q) || catLbl.includes(q) || payers.includes(q) || spot.includes(q);
    });
  }

  const modeLabel = e => {
    if (tr.members.length <= 1) return t(normCat(e.category));
    const cnt = Object.values(e.owed || {}).filter(v => v > 0).length;
    const m = e.mode || 'equal';
    const base = t({ equal: 'Equal', exact: 'Exact', percent: 'Percent', shares: 'Shares' }[m] || 'Equal');
    return `${base} · ${cnt}`;
  };

  const renderRow = e => {
    const isOpen = EXP_UI.expandedId === e.id;
    const cat = normCat(e.category);
    const payers = Object.entries(e.paid || {}).filter(([, v]) => v > 0).map(([id]) => memberName(tr, id)).join(' + ');
    const focusId = activePerson ? activePerson.id : viewerId;
    const fPaid = focusId ? (e.paid?.[focusId] || 0) : 0;
    const fOwed = focusId ? (e.owed?.[focusId] || 0) : 0;
    const fNet = fPaid - fOwed;

    let stakeTxt = '';
    let stakeCls = 'muted';
    if (e.status === 'pending') { stakeTxt = zh ? '待批核' : 'Pending'; stakeCls = 'warn-txt'; }
    else if (e.status === 'pending_edit') { stakeTxt = zh ? '修改待批' : 'Edit pending'; stakeCls = 'warn-txt'; }
    else if (e.status === 'pending_delete') { stakeTxt = zh ? '刪除待批' : 'Del pending'; stakeCls = 'negative'; }
    else if (e.status === 'rejected') { stakeTxt = zh ? '已退回' : 'Needs fix'; stakeCls = 'negative'; }
    else if (tr.members.length > 1 && focusId) {
      if (activePerson) {
        stakeTxt = fOwed > 0 ? `${zh ? '分擔' : 'Share'} ${fmtCur(fOwed, tr.currency)}` : (zh ? '無需分擔' : 'Excluded');
        stakeCls = fOwed > 0 ? 'muted' : 'muted';
      } else if (fNet > 0) {
        stakeTxt = `${zh ? '你代墊' : 'Lent'} ${fmtCur(fNet, tr.currency)}`;
        stakeCls = 'positive';
      } else if (fNet < 0) {
        stakeTxt = `${zh ? '你應付' : 'Owe'} ${fmtCur(-fNet, tr.currency)}`;
        stakeCls = 'negative';
      } else {
        stakeTxt = fOwed > 0 ? (zh ? '已自付' : 'Even') : (zh ? '未參與' : 'Not in');
        stakeCls = 'muted';
      }
    }

    const subMeta = tr.members.length > 1
      ? `<span class="user-text">${esc(payers)}</span> ${t('paid')} · ${esc(modeLabel(e))}`
      : esc(t(cat));

    const ds = tr.members.length > 1 && expApproved(e) ? dealSettlementFor(tr, e) : null;
    const dealBadgeHtml = ds && ds.status === 'paid'
      ? `<span class="exp-deal-badge is-paid">${zh ? '已找數 ✓' : 'Paid ✓'}</span>`
      : (ds && ds.status === 'partial'
        ? `<span class="exp-deal-badge is-partial">${zh ? `尚欠 ${fmtCur(ds.totalRemaining, tr.currency)}` : `Partial · ${fmtCur(ds.totalRemaining, tr.currency)} left`}</span>`
        : '');

    return `
      <li class="exp-item-card ${isOpen ? 'is-expanded' : ''} ${e.status && e.status !== 'approved' ? 'has-status-' + esc(e.status) : ''}">
        <div class="exp-row" data-exp-id="${esc(e.id)}" data-toggle-exp="${esc(e.id)}" role="button" tabindex="0" aria-expanded="${isOpen}">
          <span class="exp-cat-tile" style="--c:${CAT_PALETTE[cat] || '#64748b'}">
            ${expCatIcon(cat, 18)}
          </span>
          <span class="exp-text">
            <strong class="user-text">${esc(L(e, 'name'))}</strong>
            <small class="exp-subline">${subMeta}${dealBadgeHtml}${e.receiptId ? `<span class="exp-thumb-slot" data-receipt-thumb></span>` : ''}</small>
            ${e.rejectNote ? `<small class="negative">⚠ ${esc(e.rejectNote)}</small>` : ''}
          </span>
          <span class="exp-amt-col">
            <b>${fmtCur(e.amount, tr.currency)}</b>
            ${e.orig ? `<small class="orig">${esc(typeof fmtOrigAmount === 'function' ? fmtOrigAmount(e.orig.amount, e.orig.cur) : `${e.orig.cur} ${e.orig.amount}`)}</small>` : ''}
            ${stakeTxt ? `<small class="exp-stake ${stakeCls}">${esc(stakeTxt)}</small>` : ''}
          </span>
        </div>
        ${isOpen ? buildExpandedExpenseHtml(tr, e, zh, ownerView) : ''}
      </li>`;
  };

  if (!tr.expenses.length) {
    return `
      <section class="exp-empty-card">
        <div class="exp-empty-ico" aria-hidden="true">${expCatIcon('Food', 24)}</div>
        <h3>${zh ? '開始記錄旅程開支' : 'Start tracking trip expenses'}</h3>
        <p>${zh ? '即時換算多幣別匯率、掃描收據、按人自動拆帳與找數結算。' : 'Convert multi-currency bills, scan receipts, split fairly, and settle up in one tap.'}</p>
        <div class="exp-empty-actions">
          <button type="button" class="primary" data-empty-act="add">${t('Add expense')}</button>
          <button type="button" data-empty-act="import">${zh ? '匯入 Excel / CSV' : 'Import Excel / CSV'}</button>
        </div>
      </section>`;
  }

  if (!filtered.length) {
    return `<div class="exp-empty-filter"><p>${zh ? '沒有符合目前條件的開支項目' : 'No expenses match your current filters.'}</p><button type="button" class="text-btn" data-status-filter="all">${zh ? '重設篩選' : 'Reset filters'}</button></div>`;
  }

  if (EXP_UI.sortBy === 'amt-desc') {
    filtered.sort((a, b) => b.amount - a.amount || (b.created || 0) - (a.created || 0));
    const subTotal = filtered.reduce((s, e) => e.status === 'rejected' ? s : s + (activePerson ? (e.owed?.[activePerson.id] || 0) : e.amount), 0);
    return `
      <div class="exp-groups">
        <section class="exp-day-group">
          <header class="exp-day-head">
            <span>${zh ? `按金額排序 (${filtered.length} 筆)` : `Highest amount (${filtered.length})`}</span>
            <b class="exp-day-subtotal">${activePerson ? `${esc(activePerson.name)}: ` : ''}${fmtCur(subTotal, tr.currency)}</b>
          </header>
          <ul class="exp-list">${filtered.map(renderRow).join('')}</ul>
        </section>
      </div>`;
  }

  const dir = EXP_UI.sortBy === 'day-asc' ? 1 : -1;
  filtered.sort((a, b) => {
    const ia = dayIdx(a.dayId), ib = dayIdx(b.dayId);
    const oa = ia >= 0 ? ia : (dir === 1 ? -1 : -999);
    const ob = ib >= 0 ? ib : (dir === 1 ? -1 : -999);
    if (oa !== ob) return (oa - ob) * dir;
    return ((b.created || 0) - (a.created || 0));
  });

  const dayGroups = [];
  const seenDays = new Map();
  for (const e of filtered) {
    const key = dayIdx(e.dayId) >= 0 ? e.dayId : '__unsched__';
    if (!seenDays.has(key)) {
      const di = dayIdx(e.dayId);
      const dObj = di >= 0 ? tr.days[di] : null;
      const head = dObj
        ? `${zh ? `第 ${di + 1} 天` : `Day ${di + 1}`} · ${fmtDate(dObj.date, { weekday: 'short', day: 'numeric', month: 'short' })}${L(dObj, 'place') || L(dObj, 'title') ? ` · ${L(dObj, 'place') || L(dObj, 'title')}` : ''}`
        : (zh ? '行前預訂／未指定日子' : 'Pre-trip & unassigned');
      const grp = { key, head, color: di >= 0 ? DAY_COLORS[di % DAY_COLORS.length] : '#64748b', items: [] };
      seenDays.set(key, grp);
      dayGroups.push(grp);
    }
    seenDays.get(key).items.push(e);
  }

  const groupsHtml = `<div class="exp-groups">${dayGroups.map(g => {
    const daySub = g.items.reduce((sum, e) => {
      if (e.status === 'rejected') return sum;
      return sum + (activePerson ? (e.owed?.[activePerson.id] || 0) : e.amount);
    }, 0);
    return `
      <section class="exp-day-group">
        <header class="exp-day-head">
          <span><b class="gb-dot" style="background:${g.color}"></b><span class="user-text">${esc(g.head)}</span></span>
          <b class="exp-day-subtotal">${activePerson ? `${esc(activePerson.name)}: ` : ''}${fmtCur(daySub, tr.currency)}</b>
        </header>
        <ul class="exp-list">${g.items.map(renderRow).join('')}</ul>
      </section>`;
  }).join('')}</div>`;

  // Recorded settlements visible right on the main tab (filtered to active person when Person Lens is on)
  const visibleSets = (tr.settlements || []).filter(s => !activePerson || s.from === activePerson.id || s.to === activePerson.id);
  const settleSectionHtml = visibleSets.length && !EXP_UI.catFilter && !EXP_UI.dayFilter && EXP_UI.statusFilter !== 'receipt' ? `
    <section class="exp-day-group exp-settle-history">
      <header class="exp-day-head">
        <span>${zh ? `已記錄找數 (${visibleSets.length})` : `Recorded payments (${visibleSets.length})`}</span>
        <button type="button" class="text-btn exp-inline-link" data-open-settle="1">${zh ? '管理結算' : 'Manage'}</button>
      </header>
      <ul class="exp-list">
        ${[...visibleSets].reverse().map(s => `
          <li class="exp-item-card exp-payment-row">
            <div class="exp-pay-inner">
              <span class="exp-pay-ico" aria-hidden="true">⇄</span>
              <span class="exp-text">
                <strong class="user-text">${esc(memberName(tr, s.from))} → ${esc(memberName(tr, s.to))}</strong>
                <small>${esc(s.method || (zh ? '找數' : 'Payment'))} · ${esc(fmtDate(new Date(s.created).toISOString().slice(0, 10), { day: 'numeric', month: 'short' }))}${s.status === 'pending' ? ` · ${zh ? '待確認' : 'Pending'}` : ''}</small>
              </span>
              <b class="exp-pay-amt">${fmtCur(s.amount, tr.currency)}</b>
            </div>
          </li>`).join('')}
      </ul>
    </section>` : '';

  return groupsHtml + settleSectionHtml;
}

/* ================= MAIN EXPENSES TAB ================= */
function renderExpensesTab() {
  const tr = trip();
  if (!tr) return;
  ensureExpUiTrip(tr);

  const viewEl = $('#view');
  if (!viewEl) return;
  const prevScroll = viewEl.scrollTop;

  const zh = isZh();
  const isSolo = tr.members.length <= 1;
  const ownerView = typeof isTripOwner === 'function' ? isTripOwner(tr) : true;
  const viewerMember = typeof currentViewerMember === 'function' ? currentViewerMember(tr) : null;
  const viewerId = viewerMember?.id || '';
  const summaries = orderedSummaries(memberSummary(tr), viewerId);
  const mySummary = viewerId ? (summaries.find(m => m.id === viewerId) || null) : null;
  const activePerson = !isSolo && EXP_UI.personLens !== 'all' ? summaries.find(m => m.id === EXP_UI.personLens) : null;

  const totalApproved = tripTotal(tr);
  const allTx = !isSolo ? simplifyDebts(balances(tr)) : [];
  const personTx = activePerson ? allTx.filter(x => x.from === activePerson.id || x.to === activePerson.id) : [];

  // Foreign local-currency subtotal echo (track whether home-currency bills also exist so label is mathematically honest)
  const foreignMap = new Map();
  let hasHomeBills = false;
  for (const e of tr.expenses) {
    if (!expApproved(e)) continue;
    if (e.orig?.cur && e.orig.cur !== tr.currency && Number.isFinite(e.orig.amount)) {
      foreignMap.set(e.orig.cur, (foreignMap.get(e.orig.cur) || 0) + e.orig.amount);
    } else {
      hasHomeBills = true;
    }
  }
  const foreignEcho = [...foreignMap.entries()].slice(0, 2).map(([c, amt]) => typeof fmtOrigAmount === 'function' ? fmtOrigAmount(amt, c) : `${c} ${Math.round(amt).toLocaleString()}`).join(' + ');

  const pendingExpenses = tr.expenses.filter(e => e.status === 'pending' || e.status === 'pending_edit' || e.status === 'pending_delete');
  const pendingSettlements = (tr.settlements || []).filter(s => s.status === 'pending');
  const totalPendingCount = pendingExpenses.length + pendingSettlements.length;

  const dayIdx = id => tr.days.findIndex(d => d.id === id);
  const echoChips = [];
  if (activePerson) echoChips.push(['person', activePerson.name]);
  if (EXP_UI.catFilter) echoChips.push(['cat', t(EXP_UI.catFilter)]);
  if (EXP_UI.dayFilter) {
    const di = dayIdx(EXP_UI.dayFilter);
    echoChips.push(['day', di >= 0 ? (zh ? `第 ${di + 1} 天` : `Day ${di + 1}`) : (zh ? '行前' : 'Pre-trip')]);
  }
  if (EXP_UI.searchQuery.trim()) echoChips.push(['search', `“${EXP_UI.searchQuery.trim()}”`]);

  const capMax = tr.maxMembers || Math.max(6, tr.members.length);
  const linkedCount = tr.members.filter(m => m.email || m.uid).length;
  const hasAnyLedger = tr.expenses.length > 0 || (tr.settlements || []).length > 0;

  // Slim 3px budget accent inside Hero (only when budget is set)
  const budgetPct = tr.budget > 0 ? Math.round((totalApproved / tr.budget) * 100) : 0;
  const budgetRem = tr.budget > 0 ? tr.budget - totalApproved : 0;
  const budgetLineHtml = tr.budget > 0 ? `
    <button type="button" class="exp-budget-slim" id="exp-budget-btn">
      <div class="exp-budget-track"><i style="width:${Math.min(100, budgetPct)}%" class="${budgetPct > 100 ? 'is-over' : budgetPct > 85 ? 'is-warn' : ''}"></i></div>
      <div class="exp-budget-slim-meta">
        <span>${zh ? `預算 ${fmtCur(tr.budget, tr.currency)}` : `Budget ${fmtCur(tr.budget, tr.currency)}`}</span>
        <b class="${budgetRem < 0 ? 'is-over' : ''}">${budgetRem >= 0 ? `${zh ? '餘 ' : ''}${fmtCur(budgetRem, tr.currency)} (${budgetPct}%)` : `${zh ? '超支 ' : 'Over '}${fmtCur(-budgetRem, tr.currency)} (${budgetPct}%)`}</b>
      </div>
    </button>` : '';

  // Explicit "Who are you?" prompt when multi-member trip has no matched identity (NEVER hijacks slot 0!)
  const identityBannerHtml = !isSolo && !viewerMember ? `
    <section class="exp-whoami-card" role="region" aria-label="${zh ? '選擇你的身份' : 'Choose your member profile'}">
      <div class="exp-whoami-head">
        <strong>${zh ? '你是哪一位成員？' : 'Which member are you?'}</strong>
        <small>${zh ? '選擇後即可顯示你的個人結餘與預設付款人' : 'Select yourself to personalize balances & default payer'}</small>
      </div>
      <div class="exp-whoami-pills">
        ${tr.members.map(m => `<button type="button" class="exp-whoami-btn" data-claim-me="${esc(m.id)}"><b class="exp-ava xs">${esc((m.name.trim()[0] || '?').toUpperCase())}</b><span class="user-text">${esc(m.name)}</span></button>`).join('')}
      </div>
    </section>` : '';

  // Clean 2-Tier Finance Hero:
  // Tier 1: Full-width Group Total + honest foreign-currency subset directly below it (never mixed with personal share)
  // Tier 2: Crisp 2-column KPI strip (Your Share | Your Balance) aligned on the exact same baseline
  const activeDayCount = Math.max(1, tr.days.length);
  const approvedCount = tr.expenses.filter(expApproved).length;
  const heroKpiLeftHtml = isSolo
    ? `<small>${zh ? '帳單數' : 'Bills'}</small>
       <strong class="exp-kpi-val">${approvedCount} ${zh ? '筆' : ''}</strong>`
    : mySummary
      ? `<small>${zh ? '你個人消費' : 'Your share'}</small>
         <strong class="exp-kpi-val">${fmtCur(mySummary.share, tr.currency)}</strong>`
      : `<small>${zh ? '帳單數' : 'Bills'}</small>
         <strong class="exp-kpi-val">${approvedCount} ${zh ? '筆' : ''}</strong>`;

  const heroKpiRightHtml = isSolo
    ? `<small>${zh ? `日均 (${activeDayCount} 天)` : `Daily (${activeDayCount}d)`}</small>
       <strong class="exp-kpi-val">${fmtCur(Math.round(totalApproved / activeDayCount), tr.currency)}</strong>`
    : mySummary
      ? `<small class="${mySummary.net > 0 ? 'positive' : mySummary.net < 0 ? 'negative' : ''}">
           ${mySummary.net > 0 ? (zh ? '你應收回' : 'You get back') : mySummary.net < 0 ? (zh ? '你應支付' : 'You owe') : (zh ? '你已平帳' : 'All settled')}
         </small>
         <strong class="exp-kpi-val exp-my-net ${mySummary.net > 0 ? 'positive' : mySummary.net < 0 ? 'negative' : ''}">${signedCur(mySummary.net, tr.currency)}</strong>`
      : `<small>${zh ? '個人結餘' : 'Your balance'}</small>
         <strong class="exp-kpi-val is-muted">${zh ? '未選成員' : 'Unset'}</strong>`;

  const fxPrefix = hasHomeBills ? (zh ? '含外幣 ' : 'incl. ') : (zh ? '原幣 ' : 'Billed ');
  const foreignChipsHtml = [...foreignMap.entries()].slice(0, 3)
    .map(([c, amt]) => `<span class="exp-hero-fx-chip">${fxPrefix}${esc(typeof fmtOrigAmount === 'function' ? fmtOrigAmount(amt, c) : `${c} ${Math.round(amt).toLocaleString()}`)}</span>`)
    .join('');

  const heroCardHtml = `
    <section class="spend ${isSolo ? 'is-solo' : ''}">
      <div class="spend-head-row">
        <small>${isSolo ? (zh ? '總開支' : t('Spent')) : (zh ? '全團開支' : t('Spent'))}</small>
        <button type="button" class="exp-hero-more" id="exp-tools-btn" aria-label="${zh ? '開支工具與設定' : 'Expense tools & settings'}" title="${zh ? '成員、預算、分享與 Excel' : 'Members, Budget, Share & Excel'}">⋯</button>
      </div>
      <div class="spend-top">
        <b class="exp-hero-total">${fmtCur(totalApproved, tr.currency)}</b>
      </div>
      ${foreignChipsHtml ? `<div class="exp-hero-sub-row">${foreignChipsHtml}</div>` : ''}
      <div class="exp-hero-kpis">
        <div class="exp-hero-kpi">${heroKpiLeftHtml}</div>
        <div class="exp-hero-kpi is-right">${heroKpiRightHtml}</div>
      </div>
      ${budgetLineHtml}
      <div class="exp-hero-actions">
        <button type="button" class="exp-hero-act is-primary" id="add-expense">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
          <span>${zh ? '記帳' : 'Add'}</span>
        </button>
        <label class="exp-hero-act" id="tp-quick-scan">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M4 16v2a2 2 0 0 0 2 2h2M16 20h2a2 2 0 0 0 2-2v-2"/><path d="M7 12h10"/></svg>
          <span>${zh ? '掃描' : 'Scan'}</span>
          <input type="file" id="tp-quick-scan-input" accept="image/*,application/pdf,.pdf" multiple class="sr-only">
        </label>
        ${!isSolo ? `
          <button type="button" class="exp-hero-act" id="settle" ${hasAnyLedger ? '' : 'disabled'}>
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>
            <span>${zh ? '結算' : 'Settle'}</span>
          </button>` : `
          <button type="button" class="exp-hero-act" id="members">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/></svg>
            <span>${zh ? '加成員' : 'Members'}</span>
          </button>`}
      </div>
    </section>`;

  // Mobile 2-tab switch: Ledger-first by default; Insights on demand (desktop shows both side-by-side)
  const subViewTabsHtml = `
    <div class="segment exp-subview-tabs" role="tablist" aria-label="${zh ? '開支檢視模式' : 'Expense view'}">
      <button type="button" data-exp-subview="ledger" aria-pressed="${EXP_UI.subView === 'ledger'}">${zh ? `帳單 (${tr.expenses.length})` : `Bills (${tr.expenses.length})`}</button>
      <button type="button" data-exp-subview="insights" aria-pressed="${EXP_UI.subView === 'insights'}">${isSolo ? (zh ? '分析圖表' : 'Insights') : (zh ? '分析與成員' : 'Insights')}</button>
    </div>`;

  // Show Person Lens rail only when needed (when a person is selected OR on Categories/Daily tab) — never duplicates the People bar list
  const showLensRail = !isSolo && (Boolean(activePerson) || EXP_UI.chartTab !== 'person');
  const lensRailHtml = showLensRail ? `
    <div class="exp-lens-rail" role="tablist" aria-label="${zh ? '檢視視角' : 'Person lens'}">
      <button type="button" class="exp-lens-chip" data-person-lens="all" aria-pressed="${EXP_UI.personLens === 'all'}">
        ${zh ? `全團 (${tr.members.length})` : `All (${tr.members.length})`}
      </button>
      ${summaries.map(m => `
        <button type="button" class="exp-lens-chip" data-person-lens="${esc(m.id)}" aria-pressed="${EXP_UI.personLens === m.id}">
          <b class="exp-ava xs">${esc(m.initial)}</b>
          <span class="user-text">${esc(m.name)}${m.id === viewerId ? (zh ? ' · 你' : ' · You') : ''}</span>
        </button>`).join('')}
    </div>` : '';

  const personalCardHtml = activePerson ? `
    <section class="exp-personal-card exp-personal-statement">
      <div class="exp-ps-head">
        <div>
          <strong class="user-text">${esc(activePerson.name)}${activePerson.id === viewerId ? (zh ? ' (你)' : ' (You)') : ''}</strong>
          <small>${esc(activePerson.email || (activePerson.role === 'owner' ? (zh ? '旅程建立者' : 'Trip owner') : (zh ? '同行成員' : 'Companion')))}</small>
        </div>
        <div class="exp-ps-head-btns">
          ${activePerson.id !== viewerId ? `<button type="button" class="exp-ghost-btn is-light" data-claim-me="${esc(activePerson.id)}">${zh ? '這是我' : 'This is me'}</button>` : ''}
          <button type="button" class="exp-ghost-btn is-light" data-exp-subview="ledger">${zh ? '檢視帳單 →' : 'View bills →'}</button>
        </div>
      </div>
      <div class="exp-ps-kpis">
        <div><small>${zh ? '個人消費' : 'Consumed'}</small><b>${fmtCur(activePerson.share, tr.currency)}</b></div>
        <div><small>${zh ? '已代墊' : 'Paid out'}</small><b>${fmtCur(activePerson.paid, tr.currency)}</b></div>
        <div><small>${activePerson.net >= 0 ? (zh ? '淨應收' : 'Gets back') : (zh ? '淨應付' : 'Owes')}</small><b class="${activePerson.net > 0 ? 'positive' : activePerson.net < 0 ? 'negative' : ''}">${fmtCur(activePerson.net, tr.currency)}</b></div>
      </div>
      ${personTx.length ? `
        <div class="exp-ps-pairwise">
          ${personTx.map(x => {
            const incoming = x.to === activePerson.id;
            return `<span class="exp-ps-pair"><span>${incoming ? `${esc(memberName(tr, x.from))} ${zh ? '應付' : 'owes'}` : `${zh ? '應付給' : 'Owes'} ${esc(memberName(tr, x.to))}`}</span><b class="${incoming ? 'positive' : 'negative'}">${fmtCur(x.amount, tr.currency)}</b></span>`;
          }).join('')}
        </div>` : ''}
    </section>` : '';

  const analyticsHtml = tr.expenses.length ? `
    <section class="exp-analytics-card">
      <div class="segment exp-chart-tabs" role="tablist">
        ${!isSolo ? `<button type="button" data-chart-tab="person" aria-pressed="${EXP_UI.chartTab === 'person'}">${zh ? '成員' : 'People'}</button>` : ''}
        <button type="button" data-chart-tab="category" aria-pressed="${EXP_UI.chartTab === 'category'}">${zh ? '分類' : 'Categories'}</button>
        <button type="button" data-chart-tab="day" aria-pressed="${EXP_UI.chartTab === 'day'}">${zh ? '每日' : 'Daily'}</button>
      </div>
      ${EXP_UI.chartTab === 'person' && !isSolo
        ? buildPerPersonGraphHtml(tr, summaries, viewerId, zh)
        : EXP_UI.chartTab === 'category'
          ? buildCategoryDonutHtml(tr, summaries, zh)
          : buildDailyBarGraphHtml(tr, zh)}
    </section>` : `
    <section class="exp-analytics-card exp-insights-empty">
      <p class="hint">${zh ? '新增第一筆開支後，這裡會顯示成員消費、分類佔比與每日走勢。' : 'Add your first expense to see per-person, category, and daily insights.'}</p>
    </section>`;

  const approvalBannerHtml = totalPendingCount > 0 ? `
    <section class="exp-approval-box">
      <div class="exp-approval-head">
        <strong>${ownerView
          ? (zh ? `${totalPendingCount} 項等待你批核` : `${totalPendingCount} awaiting approval`)
          : (zh ? `${totalPendingCount} 項等待建立者批核` : `${totalPendingCount} pending review`)}</strong>
        <div class="exp-approval-btns">
          <button type="button" data-status-filter="${EXP_UI.statusFilter === 'pending' ? 'all' : 'pending'}">${EXP_UI.statusFilter === 'pending' ? (zh ? '全部' : 'All') : (zh ? '檢視' : 'View')}</button>
          ${ownerView ? `<button type="button" class="primary" id="exp-approve-all">${zh ? '全部批核' : 'Approve all'}</button>` : ''}
        </div>
      </div>
    </section>` : '';

  const showSearchRow = EXP_UI.searchOpen || Boolean(EXP_UI.searchQuery.trim()) || EXP_UI.sortBy !== 'day-desc';
  const utilityBarHtml = tr.expenses.length ? `
    <div class="exp-controls">
      <div class="exp-filter-bar">
        <div class="exp-filter-pills">
          ${[
            ['all', zh ? '全部' : 'All'],
            ...(!isSolo && viewerId ? [['mine', zh ? '與我有關' : 'My stake']] : []),
            ...(EXP_UI.statusFilter === 'pending' && totalPendingCount === 0 ? [['pending', zh ? '待批核' : 'Pending']] : []),
            ['receipt', zh ? '附收據' : 'Receipts']
          ].map(([k, lbl]) => `
            <button type="button" class="exp-fchip" data-status-filter="${k}" aria-pressed="${EXP_UI.statusFilter === k && (!echoChips.length || k !== 'all')}">${esc(lbl)}</button>
          `).join('')}
          ${EXP_UI.statusFilter === 'pending' && totalPendingCount > 0 ? `<button type="button" class="exp-fchip is-active-echo" data-status-filter="all">${zh ? `待批核 (${totalPendingCount})` : `Pending (${totalPendingCount})`} ✕</button>` : ''}
          ${echoChips.map(([type, lbl]) => `
            <button type="button" class="exp-fchip is-active-echo" data-clear-echo="${type}">${esc(lbl)} ✕</button>
          `).join('')}
        </div>
        <button type="button" class="exp-search-toggle" id="exp-search-toggle" aria-pressed="${showSearchRow}" aria-label="${zh ? '搜尋與排序' : 'Search & sort'}" title="${zh ? '搜尋與排序' : 'Search & sort'}">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
        </button>
      </div>
      ${showSearchRow ? `
        <div class="exp-search-row">
          <div class="exp-search-wrap">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
            <input type="search" id="exp-search" placeholder="${zh ? '搜尋項目、付款人、備註…' : 'Search bills, payer, note…'}" value="${esc(EXP_UI.searchQuery)}" aria-label="${zh ? '搜尋開支' : 'Search expenses'}">
          </div>
          <select id="exp-sort" class="exp-sort-sel" aria-label="${zh ? '排序方式' : 'Sort expenses'}">
            <option value="day-desc" ${EXP_UI.sortBy === 'day-desc' ? 'selected' : ''}>${zh ? '最新日期' : 'Newest day'}</option>
            <option value="day-asc" ${EXP_UI.sortBy === 'day-asc' ? 'selected' : ''}>${zh ? '行程順序' : 'Day 1 → N'}</option>
            <option value="amt-desc" ${EXP_UI.sortBy === 'amt-desc' ? 'selected' : ''}>${zh ? '金額由高至低' : 'Highest amount'}</option>
          </select>
        </div>` : ''}
    </div>` : '';

  viewEl.innerHTML = `
    <div class="exp-shell is-view-${EXP_UI.subView}">
      <div class="exp-rail">
        ${heroCardHtml}
        ${identityBannerHtml}
        ${subViewTabsHtml}
        <div class="exp-insights-pane">
          ${lensRailHtml}
          ${personalCardHtml}
          ${analyticsHtml}
        </div>
      </div>
      <div class="exp-main">
        ${approvalBannerHtml}
        ${utilityBarHtml}
        <div id="exp-ledger-host">${buildLedgerGroupsHtml(tr, activePerson, viewerId, ownerView, zh)}</div>
      </div>
    </div>`;

  // Restore scroll position so taps never violently jump the page
  viewEl.scrollTop = prevScroll;

  // Bind controls
  $('#add-expense').onclick = () => expenseForm();
  $('#tp-quick-scan-input')?.addEventListener('change', ev => {
    const input = ev.target;
    const files = [...(input.files || [])];
    try { input.value = ''; } catch {}
    if (!files.length) return;
    if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
    expenseForm();
    if (window.__tpExpenseBridge?.processFiles) {
      window.__tpExpenseBridge.processFiles(files);
    } else if (typeof window.__tpRunLegacyReceiptOcr === 'function') {
      window.__tpRunLegacyReceiptOcr(files);
    }
  });

  $('#members')?.addEventListener('click', () => membersSheet());
  $('#settle')?.addEventListener('click', () => settleSheet());
  $('#exp-tools-btn')?.addEventListener('click', () => expToolsSheet(tr, viewerMember, capMax, linkedCount, totalApproved));
  $('#exp-budget-btn')?.addEventListener('click', () => budgetSheet(tr));
  $('#exp-approve-all')?.addEventListener('click', () => approveAllPending(tr));
  $('#exp-search-toggle')?.addEventListener('click', () => {
    EXP_UI.searchOpen = !showSearchRow;
    renderExpensesTab();
    if (EXP_UI.searchOpen) setTimeout(() => $('#exp-search')?.focus(), 40);
  });

  const searchIn = $('#exp-search');
  if (searchIn) {
    searchIn.oninput = ev => {
      EXP_UI.searchQuery = ev.target.value;
      const host = $('#exp-ledger-host');
      if (host) {
        host.innerHTML = buildLedgerGroupsHtml(tr, activePerson, viewerId, ownerView, zh);
        window.__tpExpenseBridge?.enhanceList?.();
      }
    };
  }
  const sortSel = $('#exp-sort');
  if (sortSel) {
    sortSel.onchange = ev => {
      EXP_UI.sortBy = ev.target.value;
      renderExpensesTab();
    };
  }

  viewEl.onkeydown = ev => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    const tog = ev.target.closest?.('[data-toggle-exp]');
    if (!tog || ev.target.closest('button, a, input, select')) return;
    ev.preventDefault();
    const id = tog.dataset.toggleExp;
    EXP_UI.expandedId = EXP_UI.expandedId === id ? '' : id;
    renderExpensesTab();
  };

  viewEl.onclick = ev => {
    const subBtn = ev.target.closest('[data-exp-subview]');
    if (subBtn) {
      EXP_UI.subView = subBtn.dataset.expSubview === 'insights' ? 'insights' : 'ledger';
      renderExpensesTab();
      return;
    }
    const claimMe = ev.target.closest('[data-claim-me]');
    if (claimMe) {
      const mid = claimMe.dataset.claimMe;
      if (typeof setViewerMember === 'function') {
        const picked = setViewerMember(tr, mid);
        if (picked) {
          toast(zh ? `已設定你的身份為「${picked.name}」` : `Signed in view set to ${picked.name}`);
          renderExpensesTab();
        }
      }
      return;
    }
    const emptyAct = ev.target.closest('[data-empty-act]');
    if (emptyAct) {
      if (emptyAct.dataset.emptyAct === 'add') expenseForm();
      else if (emptyAct.dataset.emptyAct === 'import') expImportSheet(tr);
      return;
    }
    if (ev.target.closest('[data-open-settle]')) { settleSheet(); return; }

    const lens = ev.target.closest('[data-person-lens]');
    if (lens) {
      const next = lens.dataset.personLens;
      EXP_UI.personLens = (EXP_UI.personLens === next && next !== 'all') ? 'all' : next;
      renderExpensesTab();
      return;
    }
    const cTab = ev.target.closest('[data-chart-tab]');
    if (cTab) { EXP_UI.chartTab = cTab.dataset.chartTab; renderExpensesTab(); return; }

    const pMet = ev.target.closest('[data-pmetric]');
    if (pMet) { EXP_UI.personMetric = pMet.dataset.pmetric; renderExpensesTab(); return; }

    const catF = ev.target.closest('[data-cat-filter]');
    if (catF) {
      const c = catF.dataset.catFilter;
      EXP_UI.catFilter = EXP_UI.catFilter === c ? '' : c;
      if (EXP_UI.catFilter && window.innerWidth < 900) EXP_UI.subView = 'ledger';
      renderExpensesTab();
      return;
    }
    const dayF = ev.target.closest('[data-day-filter]');
    if (dayF) {
      const d = dayF.dataset.dayFilter;
      EXP_UI.dayFilter = EXP_UI.dayFilter === d ? '' : d;
      if (EXP_UI.dayFilter && window.innerWidth < 900) EXP_UI.subView = 'ledger';
      renderExpensesTab();
      return;
    }
    const stF = ev.target.closest('[data-status-filter]');
    if (stF) {
      const next = stF.dataset.statusFilter;
      EXP_UI.statusFilter = next;
      if (next === 'all') { EXP_UI.personLens = 'all'; EXP_UI.catFilter = ''; EXP_UI.dayFilter = ''; EXP_UI.searchQuery = ''; }
      renderExpensesTab();
      return;
    }
    const clr = ev.target.closest('[data-clear-echo]');
    if (clr) {
      const k = clr.dataset.clearEcho;
      if (k === 'person') EXP_UI.personLens = 'all';
      if (k === 'cat') EXP_UI.catFilter = '';
      if (k === 'day') EXP_UI.dayFilter = '';
      if (k === 'search') EXP_UI.searchQuery = '';
      renderExpensesTab();
      return;
    }
    const payDealBtn = ev.target.closest('[data-pay-deal]');
    if (payDealBtn) {
      ev.stopPropagation();
      const [expId, fromId, toId, remStr] = String(payDealBtn.dataset.payDeal || '').split('|');
      const expObj = (tr.expenses || []).find(x => x.id === expId);
      const rem = Number(remStr) || 0;
      if (expId && fromId && toId && rem > 0) {
        payDealSheet(tr, {
          expenseId: expId,
          expenseName: expObj ? (L(expObj, 'name') || expObj.name || '') : '',
          from: fromId,
          to: toId,
          remaining: rem
        });
      }
      return;
    }
    const openRc = ev.target.closest('[data-open-receipt]');
    if (openRc) {
      ev.stopPropagation();
      window.__tpOpenReceiptLightbox?.(openRc.dataset.openReceipt);
      return;
    }
    const editBtn = ev.target.closest('[data-edit-expense]');
    if (editBtn) {
      ev.stopPropagation();
      expenseForm(editBtn.dataset.editExpense);
      return;
    }
    const delBtn = ev.target.closest('[data-del-expense]');
    if (delBtn) {
      ev.stopPropagation();
      window.__tpDeleteOrRequestExpense?.(delBtn.dataset.delExpense);
      return;
    }
    const appBtn = ev.target.closest('[data-approve-exp]');
    if (appBtn) {
      ev.stopPropagation();
      approveExpenseItem(tr, appBtn.dataset.approveExp);
      return;
    }
    const rejBtn = ev.target.closest('[data-reject-exp]');
    if (rejBtn) {
      ev.stopPropagation();
      rejectExpenseSheet(tr, rejBtn.dataset.rejectExp);
      return;
    }
    if (ev.target.closest('[data-focus-spot]') || ev.target.closest('.exp-receipt-thumb')) return;

    const tog = ev.target.closest('[data-toggle-exp]');
    if (tog) {
      const id = tog.dataset.toggleExp;
      EXP_UI.expandedId = EXP_UI.expandedId === id ? '' : id;
      renderExpensesTab();
    }
  };

  // Guaranteed post-render enhancement (receipt thumbs, swipe gestures, Yume ❤️ balances) on EVERY render!
  window.__tpExpenseBridge?.enhanceList?.();
}

function expToolsSheet(tr, viewerMember, capMax, linkedCount, totalApproved) {
  const zh = isZh();
  const canShare = !tr._vaultId && typeof syncEnabled === 'function' && syncEnabled();
  const budgetSub = tr.budget > 0
    ? `${fmtCur(tr.budget, tr.currency)} · ${zh ? '已用 ' : ''}${Math.round((totalApproved / tr.budget) * 100)}%`
    : (zh ? '尚未設定旅程上限' : 'No trip limit set');
  const memberSub = viewerMember
    ? (zh ? `目前身份：${viewerMember.name}${linkedCount ? ` · ${linkedCount} 位已綁定 Gmail` : ''}` : `Viewing as ${viewerMember.name}${linkedCount ? ` · ${linkedCount} Gmail` : ''}`)
    : (zh ? `共 ${tr.members.length} 位 · 尚未選擇你的身份` : `${tr.members.length} members · identity unset`);

  openSheet({
    title: zh ? '開支工具與設定' : 'Expense tools & settings',
    submit: null,
    body: `
      <div class="exp-tools-list">
        <button type="button" class="exp-tool-row" data-etool="members">
          <div>
            <strong>${zh ? `同行成員與身份 (${tr.members.length}/${capMax})` : `Members & identity (${tr.members.length}/${capMax})`}</strong>
            <small>${esc(memberSub)}</small>
          </div>
          <span class="exp-tool-chev" aria-hidden="true">›</span>
        </button>
        <button type="button" class="exp-tool-row" data-etool="budget">
          <div>
            <strong>${zh ? '旅程預算' : 'Trip budget'}</strong>
            <small>${esc(budgetSub)}</small>
          </div>
          <span class="exp-tool-chev" aria-hidden="true">›</span>
        </button>
        ${canShare ? `
          <button type="button" class="exp-tool-row" data-etool="share">
            <div>
              <strong>${zh ? '共用旅程代碼' : 'Share trip & sync'}</strong>
              <small>${tr.shareId ? esc(formatShareCode(tr.shareId)) : (zh ? '建立多人即時同步代碼' : 'Create live collaborative code')}</small>
            </div>
            <span class="exp-tool-chev" aria-hidden="true">›</span>
          </button>` : ''}
        <button type="button" class="exp-tool-row" data-etool="io">
          <div>
            <strong>${zh ? '匯入 / 匯出 Excel & CSV' : 'Import / Export Excel & CSV'}</strong>
            <small>${zh ? '匯入帳單範本或下載完整報表' : 'Import spreadsheet or export report'}</small>
          </div>
          <span class="exp-tool-chev" aria-hidden="true">›</span>
        </button>
      </div>`,
    onOpen: root => {
      root.onclick = ev => {
        const act = ev.target.closest('[data-etool]')?.dataset.etool;
        if (!act) return;
        closeSheet();
        if (act === 'members') membersSheet();
        else if (act === 'budget') budgetSheet(tr);
        else if (act === 'share') { if (typeof shareTripSheet === 'function') shareTripSheet(tr.id); }
        else if (act === 'io') expIoMenuSheet(tr);
      };
    }
  });
}

function expIoMenuSheet(tr) {
  const zh = isZh();
  openSheet({
    title: zh ? '開支 Excel / CSV 匯入與匯出' : 'Expense Excel & CSV',
    submit: null,
    body: `<div class="menu">
      <button type="button" data-eio="import">${zh ? '匯入開支或下載 Excel 範本' : 'Import expenses / Excel template'}</button>
      <button type="button" data-eio="xlsx" ${tr.expenses.length ? '' : 'disabled'}>${zh ? '匯出完整旅程與開支 (.xlsx)' : 'Export Trip + Expenses (.xlsx)'}</button>
      <button type="button" data-eio="csv" ${tr.expenses.length ? '' : 'disabled'}>${t('Export CSV')} (.csv)</button>
    </div>`,
    onOpen: root => {
      root.onclick = ev => {
        const act = ev.target.closest('[data-eio]')?.dataset.eio;
        if (!act) return;
        closeSheet();
        if (act === 'import') expImportSheet(tr);
        else if (act === 'xlsx') window.xlsxExport?.(tr);
        else if (act === 'csv') exportCostsCsv();
      };
    }
  });
}

/* ---------- Fintech Add / Edit Expense Sheet (Hero Amount, Native-Currency Splits & Existing Receipt Preview) ---------- */
function expenseForm(id, prefill = null) {
  const tr = trip();
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  if (typeof SYNC !== 'undefined' && tr.shareId && tr.shareMode === 'view' && typeof isTripOwner === 'function' && !isTripOwner(tr)) {
    return toast('Read-only shared trip.');
  }
  const zh = isZh();
  const isSolo = tr.members.length <= 1;
  const requireApproval = typeof needsExpenseApproval === 'function' && needsExpenseApproval(tr);
  const rawExp = id && tr.expenses.find(x => x.id === id);
  const e = rawExp && rawExp.pendingPatch ? { ...rawExp, ...rawExp.pendingPatch, id: rawExp.id } : rawExp;

  const defaultMember = (typeof currentViewerMember === 'function' ? currentViewerMember(tr) : null) || tr.members[0];
  const payers = e ? Object.keys(e.paid).filter(k => e.paid[k] > 0) : [defaultMember?.id];
  const initBillCur = e?.orig?.cur || (!e && prefill?.billCur) || (!e && tr.lastBillCur) || tr.currency;
  const initIsForeign = initBillCur !== tr.currency;
  const initRate = e?.orig?.rate || (initIsForeign ? (fxLast(initBillCur, tr.currency)?.rate || 0) : 1);
  const tripDec = curDecimals(tr.currency);

  const initBillDec = fxDecimals(initBillCur);
  const initBillStep = initBillDec === 0 ? 100 : 1;
  const mapToBillInputs = map => {
    const entries = Object.entries(map || {}).filter(([, v]) => Number(v) > 0);
    if (!entries.length) return {};
    if (!initIsForeign || !e?.orig?.amount) {
      return Object.fromEntries(entries.map(([k, v]) => [k, fmtInputNum(v, tripDec)]));
    }
    const targetBillMinor = initBillDec === 0 ? Math.round(e.orig.amount) * 100 : Math.round(e.orig.amount * 100);
    const alloc = allocate(targetBillMinor, entries.map(([k]) => k), Object.fromEntries(entries), initBillStep);
    return Object.fromEntries(Object.entries(alloc).map(([k, v]) => [k, fmtInputNum(v, initBillDec)]));
  };

  const draft = {
    multiple: payers.length > 1,
    payer: payers[0] || defaultMember?.id,
    payers: new Set(payers.filter(Boolean)),
    paid: mapToBillInputs(e?.paid),
    included: new Set(e ? Object.keys(e.owed).filter(k => e.owed[k] > 0) : tr.members.map(m => m.id)),
    mode: e?.mode || 'equal',
    weights: Object.fromEntries(Object.entries(e?.weights || {}).map(([k, v]) => [k, String(v)])),
    owed: mapToBillInputs(e?.owed),
    splitInBillCur: initIsForeign,
    removeExistingReceipt: false
  };

  const today = tr.days.find(d => d.date === todayIso());
  const defDay = e ? e.dayId : (EXP_UI.dayFilter && EXP_UI.dayFilter !== '__unsched__' ? EXP_UI.dayFilter : (today?.id || tr.days[0]?.id || ''));
  const existingReceiptId = rawExp?.receiptId || '';
  const initBillAmtVal = e ? (e.orig ? e.orig.amount : +(e.amount / 100).toFixed(tripDec)) : (prefill?.billAmount || '');
  const initNameVal = e ? L(e, 'name') : (prefill?.name || '');
  const initCatVal = e ? normCat(e.category) : (prefill?.category ? normCat(prefill.category) : (EXP_UI.catFilter || 'Food'));
  const initNoteVal = e?.note || (!e && prefill?.note) || '';

  window.__tpPendingReceiptId = null;
  window.__tpPendingReceiptBlob = null;

  openSheet({
    title: t(rawExp ? 'Edit expense' : 'Add expense'),
    submit: t('Save'),
    body: `
      <div class="exp-form-hero">
        <div class="exp-form-hero-top">
          <span class="exp-form-lbl">${t('Amount')}</span>
          <label class="exp-scan-chip">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M4 16v2a2 2 0 0 0 2 2h2M16 20h2a2 2 0 0 0 2-2v-2"/><path d="M7 12h10"/></svg>
            <span>${existingReceiptId ? (zh ? '更換收據' : 'Replace receipt') : (zh ? '掃描／附加收據' : 'Scan receipt')}</span>
            <input id="rc-file" type="file" accept="image/*,application/pdf,.pdf" multiple>
          </label>
          <select id="rc-lang" class="sr-only" aria-hidden="true" tabindex="-1"><option value="auto">auto</option></select>
        </div>
        <div class="amount-row exp-aligned-amount">
          <label class="exp-cur-field"><span class="sr-only">${t('Bill currency')}</span><select name="billCur">${fxOptions(initBillCur, tr.currency)}</select></label>
          <label class="exp-amt-field"><span class="sr-only">${t('Amount')}</span><input name="billAmount" class="exp-num-right" type="number" min="0" max="9999999999" step="${fxDecimals(initBillCur) === 0 ? 1 : '.01'}" inputmode="decimal" required value="${esc(initBillAmtVal)}" placeholder="${fxDecimals(initBillCur) === 0 ? '0' : '0.00'}"></label>
        </div>
        <div id="rc-bar"><i></i></div>
        <p id="rc-status" class="muted" role="status"></p>
        <div id="rc-view" class="rc-view" hidden>
          <div class="rc-zoom" id="rc-zoom-box"><div class="rc-stage" id="rc-stage"><img id="rc-img" alt="${t('Receipt photo')}" draggable="false"><div class="rc-marks" id="rc-marks"></div></div></div>
          <div class="rc-tools"><p id="rc-picked" class="rc-picked"></p><button type="button" id="rc-zoom" class="rc-zoom-btn" aria-pressed="false">${t('Zoom')}</button></div>
        </div>
        ${existingReceiptId ? `
          <div class="exp-existing-rc" id="exp-existing-rc">
            <span class="exp-thumb-slot" id="exp-existing-rc-thumb"></span>
            <span class="exp-existing-rc-txt">${zh ? '已附加收據相片' : 'Attached receipt'}</span>
            <button type="button" class="text-btn" id="exp-rc-view">${zh ? '查看' : 'View'}</button>
            <button type="button" class="text-btn negative" id="exp-rc-remove">${zh ? '移除' : 'Remove'}</button>
          </div>` : ''}
      </div>

      <input type="hidden" name="amount" value="${e ? (e.amount / 100).toFixed(2) : ''}">
      <div class="fx-row" id="fx-row" hidden>
        <div class="fx-grid">
          <label><span>${t('Converted amount')} (<b>${esc(tr.currency)}</b>)</span><output id="fx-cur" class="fx-out" aria-live="polite">—</output></label>
          <label><span id="fx-scale-title">${zh ? '換算匯率' : 'Rate'} · <b id="fx-label"></b></span>
            <input id="fx-scaled-in" class="exp-num-right" type="number" min="0" step="any" inputmode="decimal" aria-label="${esc(t('Exchange rate'))}">
            <input type="hidden" name="fxRate" value="">
          </label>
        </div>
        <div class="fx-foot"><small id="fx-note" class="muted" role="status"></small>
          <button type="button" class="text-btn" id="fx-refresh">↻ ${t('Live rate')}</button></div>
      </div>

      <div class="exp-form-group">
        <label class="full"><span>${t('Title')}</span><input name="name" required maxlength="160" placeholder="${zh ? '例如：倉敷拉麵晚餐' : 'e.g. Kurashiki Ramen Dinner'}" value="${esc(initNameVal)}"></label>
        <div class="pair exp-keep-2col">
          <label><span>${t('Category')}</span><select name="category">${EXPENSE_CATS.map(c => `<option value="${c}" ${c === initCatVal ? 'selected' : ''}>${esc(t(c))}</option>`).join('')}</select></label>
          <label><span>${t('Day')}</span><select name="dayId"><option value="">${zh ? '行前／未指定' : 'Pre-trip'}</option>${tr.days.map((d, i) => `<option value="${esc(d.id)}" ${d.id === defDay ? 'selected' : ''}>${zh ? `第 ${i + 1} 天` : `Day ${i + 1}`} · ${esc(fmtDate(d.date, { day: 'numeric', month: 'short' }))}</option>`).join('')}</select></label>
        </div>
        <div class="pair exp-keep-2col">
          <label><span>${zh ? '備註' : 'Note'}</span><input name="note" maxlength="200" placeholder="${zh ? '選填備註' : 'Optional note'}" value="${esc(initNoteVal)}"></label>
          <label><span>${zh ? '關聯地點' : 'Place'}</span>
            <select name="spotId"><option value="">—</option>${tr.spots.filter(s => !s.backup).map(s => `<option value="${esc(s.id)}" ${s.id === (e?.spotId || '') ? 'selected' : ''}>${esc(L(s, 'name'))}</option>`).join('')}</select>
          </label>
        </div>
      </div>

      ${!isSolo ? `
        <section class="split">
          <div class="split-head">
            <h3>${t('Paid by')}</h3>
            <button type="button" class="exp-multi-pill" id="multi-btn" aria-pressed="${draft.multiple}">${zh ? '多人代墊' : t('Multiple')}</button>
          </div>
          <div id="paid-pills" class="exp-payer-rail"></div>
          <div id="paid-rows"></div>
          <output id="paid-total" class="exp-balance-echo"></output>
        </section>

        <section class="split">
          <div class="split-head">
            <h3>${zh ? '分擔方式' : t('Split between')}</h3>
            <div class="exp-split-head-right">
              <button type="button" class="exp-cur-toggle" id="exp-split-cur-btn" hidden></button>
              <button type="button" class="text-btn exp-sel-all" id="exp-select-all">${zh ? '全選' : 'All'}</button>
            </div>
          </div>
          <div class="segment exp-full-seg">${MODES.map(m => `<button type="button" data-mode="${m}">${t({ equal: 'Equal', exact: 'Exact', percent: 'Percent', shares: 'Shares' }[m])}</button>`).join('')}</div>
          <div id="owed-rows" class="exp-member-splits"></div>
          <output id="owed-total" class="exp-balance-echo"></output>
        </section>
      ` : ''}

      ${rawExp ? `<button type="button" class="danger wide" id="del-exp">${requireApproval && expApproved(rawExp) ? (zh ? '申請刪除此筆開支（須經建立者批核）' : 'Request deletion (needs Owner approval)') : t('Delete expense')}</button>` : ''}`,
    onOpen: root => {
      const submitBtn = document.getElementById('sheet-submit');
      const q = s => root.querySelector(s);
      const curSel = q('[name=billCur]'), billIn = q('[name=billAmount]'), scaledIn = q('#fx-scaled-in'), rateHidden = q('[name=fxRate]'), hidden = q('[name=amount]');
      let fxDate = e?.orig?.date || '', fxManual = !!e?.orig?.manual, fxSeq = 0;

      // Mount existing receipt preview if editing an expense with a receipt
      if (existingReceiptId) {
        const thumbHost = q('#exp-existing-rc-thumb');
        if (thumbHost && window.__tpExpenseBridge?.mountReceiptThumb) {
          window.__tpExpenseBridge.mountReceiptThumb(thumbHost, existingReceiptId).catch(() => {});
        }
        q('#exp-rc-view')?.addEventListener('click', () => window.__tpOpenReceiptLightbox?.(existingReceiptId));
        q('#exp-rc-remove')?.addEventListener('click', () => {
          draft.removeExistingReceipt = true;
          q('#exp-existing-rc')?.remove();
        });
      }

      const foreign = () => curSel.value !== tr.currency;
      const tripStep = () => curDecimals(tr.currency) === 0 ? 100 : 1;
      const unitScale = () => typeof fxUnitScale === 'function' ? fxUnitScale(curSel.value, tr.currency) : 1;
      const activeInputCur = () => (foreign() && draft.splitInBillCur) ? curSel.value : tr.currency;
      const activeInputDec = () => fxDecimals(activeInputCur());
      const activeInputSym = () => curSymbol(activeInputCur());
      let exactRate = NaN;
      const activeRate = () => {
        if (!foreign()) return 1;
        return Number.isFinite(exactRate) && exactRate > 0 ? exactRate : NaN;
      };
      const totalTripCents = () => toCents(hidden.value, tr.currency);
      const totalBillMinor = () => {
        const b = parseFloat(billIn.value);
        if (!Number.isFinite(b) || b <= 0) return NaN;
        return fxDecimals(curSel.value) === 0 ? Math.round(b) * 100 : Math.round(b * 100);
      };

      // Convert a map of input values (either billCur or tripCur) into exact trip cents summing to T
      const convertInputsToTripCents = (ids, valMap) => {
        const T = totalTripCents();
        const step = tripStep();
        if (!Number.isFinite(T) || T <= 0) return Object.fromEntries(ids.map(mid => [mid, NaN]));
        if (!foreign() || !draft.splitInBillCur) {
          return Object.fromEntries(ids.map(mid => [mid, toCents(valMap[mid] || '0', tr.currency)]));
        }
        const billCur = curSel.value;
        const billMinor = totalBillMinor();
        const rawParts = ids.map(mid => {
          const c = toCents(valMap[mid] || '0', billCur);
          return Number.isFinite(c) ? c : NaN;
        });
        if (rawParts.some(x => !Number.isFinite(x) || x < 0)) return Object.fromEntries(ids.map(mid => [mid, NaN]));
        const rawSum = rawParts.reduce((a, b) => a + b, 0);
        const tol = fxDecimals(billCur) === 0 ? 0 : 1;
        if (!Number.isFinite(billMinor) || Math.abs(rawSum - billMinor) > tol) {
          // Return proportional preview even before balanced so validation catches mismatch
          const r = activeRate();
          return Object.fromEntries(ids.map((mid, i) => [mid, Number.isFinite(r) ? fxToCents(rawParts[i] / 100, r, tr.currency) : NaN]));
        }
        // Balanced in bill currency -> BigInt quantum largest-remainder allocate into exact trip cents T!
        return allocate(T, ids, Object.fromEntries(ids.map((mid, i) => [mid, rawParts[i] / 100])), step);
      };

      const shares = () => {
        const step = tripStep();
        if (isSolo) return { [tr.members[0].id]: totalTripCents() };
        const ids = tr.members.filter(m => draft.included.has(m.id)).map(m => m.id);
        if (draft.mode === 'exact') return convertInputsToTripCents(ids, draft.owed);
        if (draft.mode === 'equal') return equalShares(totalTripCents(), ids, step);
        return allocate(totalTripCents(), ids, Object.fromEntries(ids.map(mid => [mid, draft.weights[mid] ?? (draft.mode === 'shares' ? 1 : 0)])), step);
      };

      const updateSubmitEcho = T => {
        if (!submitBtn) return;
        const baseVerb = requireApproval
          ? (zh ? '提交予建立者批核' : 'Submit for approval')
          : (zh ? '儲存開支' : t('Save'));
        if (!Number.isFinite(T) || T <= 0) { submitBtn.textContent = baseVerb; return; }
        const cnt = isSolo ? 1 : Math.max(1, draft.included.size);
        const perPerson = !isSolo && draft.mode === 'equal' && cnt > 1
          ? ` (${fmtCur(Math.round(T / cnt / tripStep()) * tripStep(), tr.currency)}${zh ? '/人' : '/p'})`
          : '';
        submitBtn.textContent = `${baseVerb} · ${fmtCur(T, tr.currency)}${perPerson}`;
      };

      const outputs = () => {
        const T = totalTripCents(), sh = shares();
        updateSubmitEcho(T);
        if (isSolo) return;

        const splitCurBtn = q('#exp-split-cur-btn');
        if (splitCurBtn) {
          const showToggle = foreign() && (draft.mode === 'exact' || draft.multiple);
          splitCurBtn.hidden = !showToggle;
          if (showToggle) {
            splitCurBtn.textContent = draft.splitInBillCur
              ? `${zh ? '按' : 'In '} ${curSel.value}`
              : `${zh ? '按' : 'In '} ${tr.currency}`;
          }
        }

        root.querySelectorAll('[data-share-out]').forEach(el => {
          const mid = el.dataset.shareOut;
          const v = sh[mid];
          const pct = Number.isFinite(T) && T > 0 && Number.isFinite(v) ? Math.round((v / T) * 100) : 0;
          el.textContent = Number.isFinite(v) ? `${fmtCur(v, tr.currency)} · ${pct}%` : '—';
          const bar = root.querySelector(`[data-share-bar="${mid}"]`);
          if (bar) bar.style.width = `${Math.min(100, Math.max(0, pct))}%`;
        });

        const inCur = activeInputCur();
        const inBillMode = foreign() && draft.splitInBillCur;
        const targetMinor = inBillMode ? totalBillMinor() : T;
        const balTol = inBillMode && fxDecimals(inCur) > 0 ? 1 : 0;

        if (draft.multiple && Number.isFinite(targetMinor)) {
          const paidSum = [...draft.payers].reduce((n, mid) => n + (toCents(draft.paid[mid] || '0', inCur) || 0), 0);
          const diff = targetMinor - paidSum;
          q('#paid-total').innerHTML = Math.abs(diff) <= balTol
            ? `<span class="positive">✓ ${fmtCur(paidSum, inCur)} / ${fmtCur(targetMinor, inCur)}</span>`
            : `<span class="negative">${fmtCur(paidSum, inCur)} / ${fmtCur(targetMinor, inCur)} (${zh ? '差額' : 'Diff'} ${signedCur(diff, inCur)})</span>`;
        } else if (q('#paid-total')) {
          q('#paid-total').innerHTML = '';
        }

        const owedTotalEl = q('#owed-total');
        if (!owedTotalEl) return;
        const wsum = [...draft.included].reduce((n, mid) => n + (Number(draft.weights[mid]) || 0), 0);
        if (draft.mode === 'exact') {
          const enteredSum = [...draft.included].reduce((n, mid) => n + (toCents(draft.owed[mid] || '0', inCur) || 0), 0);
          const rem = (Number.isFinite(targetMinor) ? targetMinor : 0) - enteredSum;
          owedTotalEl.innerHTML = Math.abs(rem) <= balTol && Number.isFinite(targetMinor) && targetMinor > 0
            ? `<span class="positive">✓ ${zh ? '金額已平衡' : 'Balanced'} · ${fmtCur(targetMinor, inCur)}</span>`
            : `<span class="negative">${zh ? '尚餘差額：' : 'Remaining: '}${signedCur(rem, inCur)}</span>`;
        } else if (draft.mode === 'percent') {
          const ok = Math.abs(wsum - 100) <= 0.01;
          owedTotalEl.innerHTML = `<span class="${ok ? 'positive' : 'negative'}">${+wsum.toFixed(2)}% / 100%</span>`;
        } else {
          owedTotalEl.innerHTML = Number.isFinite(T) && T > 0
            ? `<span class="positive">✓ ${zh ? `${draft.included.size} 人分擔 · ${fmtCur(T, tr.currency)}` : `${draft.included.size} people · ${fmtCur(T, tr.currency)}`}</span>`
            : '';
        }
      };

      const syncAmount = () => {
        if (!billIn.isConnected) return;
        const rawRate = activeRate();
        rateHidden.value = Number.isFinite(rawRate) && foreign() ? String(rawRate) : '';
        const bill = parseFloat(billIn.value);
        const c = foreign()
          ? fxToCents(bill, rawRate, tr.currency)
          : toCents(billIn.value, tr.currency);
        hidden.value = Number.isFinite(c) && c > 0 ? (c / 100).toFixed(2) : '';
        const fxCurEl = q('#fx-cur');
        if (fxCurEl) {
          fxCurEl.textContent = foreign() && Number.isFinite(c) && c > 0 ? fmtCur(c, tr.currency) : '—';
        }
        outputs();
      };

      const setRawRateIntoScaled = rawRate => {
        const sc = unitScale();
        if (Number.isFinite(rawRate) && rawRate > 0) {
          exactRate = rawRate;
          const scaled = rawRate * sc;
          scaledIn.value = scaled >= 100 ? +scaled.toFixed(2) : +scaled.toPrecision(4);
          rateHidden.value = String(rawRate);
        } else {
          exactRate = NaN;
          scaledIn.value = '';
          rateHidden.value = '';
        }
      };

      const setNote = txt => { const el = q('#fx-note'); if (el) el.textContent = txt; };
      const loadRate = async forceLive => {
        if (!billIn.isConnected) return;
        const from = curSel.value, my = ++fxSeq;
        if (from === tr.currency) return;
        const last = fxLast(from, tr.currency);
        if (!forceLive && !fxManual && !(exactRate > 0) && last) {
          setRawRateIntoScaled(last.rate);
          fxDate = last.date;
          syncAmount();
        }
        setNote(t(fxInfo(from)?.[3] ? 'Fetching today’s rate…' : 'No live rate for this currency, enter it.'));
        if (!(exactRate > 0)) {
          const fxCurEl = q('#fx-cur');
          if (fxCurEl && fxInfo(from)?.[3]) fxCurEl.textContent = zh ? '取得匯率中…' : 'Fetching…';
        }
        const live = (forceLive || !fxManual) ? await fxLive(from, tr.currency) : null;
        if (my !== fxSeq || !billIn.isConnected) return;
        if (live) {
          setRawRateIntoScaled(live.rate);
          fxDate = live.date;
          fxManual = false;
          setNote(`${t('Live rate')}${live.date ? ` · ${live.date}` : ''}`);
        } else if (exactRate > 0) {
          setNote(fxManual ? t('Your rate') : (last ? (zh ? `離線・上次匯率${last.date ? ' ' + last.date : ''}` : `Offline · last rate${last.date ? ' ' + last.date : ''}`) : t('Check the rate')));
        } else {
          setNote(t('Enter the exchange rate.'));
        }
        syncAmount();
      };

      const render = () => {
        if (isSolo) { outputs(); return; }
        const inDec = activeInputDec();
        const inStep = inDec === 0 ? '1' : '.01';
        const inSym = activeInputSym();

        q('#multi-btn').setAttribute('aria-pressed', String(draft.multiple));
        q('#paid-pills').innerHTML = tr.members.map(m => {
          const on = draft.multiple ? draft.payers.has(m.id) : draft.payer === m.id;
          return `<button type="button" class="exp-payer-chip" data-pay="${esc(m.id)}" aria-pressed="${on}"><b class="exp-ava xs">${esc((m.name.trim()[0] || '?').toUpperCase())}</b><span class="user-text">${esc(m.name)}</span></button>`;
        }).join('');

        q('#paid-rows').innerHTML = draft.multiple
          ? tr.members.filter(m => draft.payers.has(m.id)).map(m => `
              <label class="amt-row">
                <span class="user-text">${esc(m.name)}</span>
                <span class="exp-cur-input-wrap"><em>${esc(inSym)}</em><input class="exp-num-right" data-paid="${esc(m.id)}" type="number" min="0" step="${inStep}" inputmode="decimal" value="${esc(draft.paid[m.id] || '')}" aria-label="${esc(t('Paid amount'))}"></span>
              </label>`).join('')
          : '';

        q('#owed-rows').innerHTML = tr.members.map(m => {
          const inc = draft.included.has(m.id);
          let rightCtrl = `<b class="exp-split-out" data-share-out="${esc(m.id)}">—</b>`;
          if (inc && draft.mode === 'exact') {
            rightCtrl = `<span class="exp-cur-input-wrap"><em>${esc(inSym)}</em><input class="exp-num-right exp-split-in" data-owed="${esc(m.id)}" type="number" min="0" step="${inStep}" inputmode="decimal" value="${esc(draft.owed[m.id] || '')}" aria-label="${esc(t('Share amount'))}"></span>`;
          } else if (inc && (draft.mode === 'percent' || draft.mode === 'shares')) {
            rightCtrl = `<span class="exp-weight-wrap"><input class="exp-num-right exp-split-in" data-weight="${esc(m.id)}" type="number" min="0" step="${draft.mode === 'percent' ? '.01' : '.5'}" inputmode="decimal" value="${esc(draft.weights[m.id] ?? (draft.mode === 'shares' ? '1' : ''))}"><small data-share-out="${esc(m.id)}"></small></span>`;
          }
          return `
            <div class="exp-split-member ${inc ? 'is-in' : 'is-out'}">
              <div class="exp-split-line">
                <button type="button" class="exp-inc-check" data-inc="${esc(m.id)}" aria-pressed="${inc}">
                  <i class="exp-chk-box">${inc ? '✓' : ''}</i>
                  <span class="user-text">${esc(m.name)}</span>
                </button>
                ${rightCtrl}
              </div>
              ${inc ? `<div class="exp-pbar-track"><i data-share-bar="${esc(m.id)}" style="width:0%;background:var(--accent-vivid)"></i></div>` : ''}
            </div>`;
        }).join('');

        root.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === draft.mode)));
        outputs();
      };

      const onCurrency = () => {
        const f = foreign(), c = curSel.value, sc = unitScale();
        draft.splitInBillCur = f;
        q('#fx-row').hidden = !f;
        billIn.step = fxDecimals(c) === 0 ? 1 : '.01';
        billIn.placeholder = fxDecimals(c) === 0 ? '0' : '0.00';
        if (f) {
          q('#fx-label').textContent = `${sc} ${c} = ${curSymbol(tr.currency).trim()}`;
          const keep = e?.orig && e.orig.cur === c && !scaledIn.dataset.touched;
          const initR = keep ? e.orig.rate : (fxLast(c, tr.currency)?.rate || 0);
          setRawRateIntoScaled(initR);
          fxManual = keep ? !!e.orig.manual : false;
          // Immediately sync hidden amount + #fx-cur using initR (or clear if missing) so stale 1:1 amounts NEVER persist!
          syncAmount();
          if (keep) {
            setNote(fxManual ? t('Your rate') : (zh ? `已儲存匯率${e.orig.date ? ' · ' + e.orig.date : ''}` : `Saved rate${e.orig.date ? ' · ' + e.orig.date : ''}`));
          } else {
            loadRate(false);
          }
        } else {
          fxSeq++;
          exactRate = 1;
          syncAmount();
        }
        render();
      };

      curSel.onchange = () => { scaledIn.dataset.touched = '1'; onCurrency(); };
      billIn.addEventListener('input', syncAmount);
      scaledIn.addEventListener('input', () => {
        fxManual = true;
        scaledIn.dataset.touched = '1';
        const v = parseFloat(scaledIn.value) / unitScale();
        exactRate = v > 0 ? v : NaN;
        if (v > 0) fxSave(curSel.value, tr.currency, v, fxDate, true);
        setNote(t('Your rate'));
        syncAmount();
      });
      q('#fx-refresh').onclick = () => loadRate(true);

      root.onclick = ev => {
        if (ev.target.closest('#exp-split-cur-btn')) {
          const r = activeRate();
          const wasBill = draft.splitInBillCur;
          draft.splitInBillCur = !wasBill;
          const nextCur = activeInputCur();
          const nextDec = fxDecimals(nextCur);
          const nextStep = nextDec === 0 ? 100 : 1;
          const nextTotalMinor = draft.splitInBillCur ? totalBillMinor() : totalTripCents();
          if (Number.isFinite(r) && r > 0) {
            const conv = map => {
              const entries = Object.entries(map).filter(([, v]) => parseFloat(v) > 0);
              if (!entries.length) return;
              if (Number.isFinite(nextTotalMinor) && nextTotalMinor > 0) {
                const weights = Object.fromEntries(entries.map(([k, v]) => [k, parseFloat(v)]));
                const alloc = allocate(nextTotalMinor, entries.map(([k]) => k), weights, nextStep);
                for (const [k, cVal] of Object.entries(alloc)) map[k] = fmtInputNum(cVal, nextDec);
              } else {
                for (const [k, v] of entries) {
                  const res = wasBill ? parseFloat(v) * r : parseFloat(v) / r;
                  map[k] = nextDec === 0 ? String(Math.round(res)) : res.toFixed(nextDec);
                }
              }
            };
            conv(draft.paid);
            conv(draft.owed);
          }
          render();
          return;
        }
        if (ev.target.closest('#multi-btn')) {
          draft.multiple = !draft.multiple;
          const baseMinor = (foreign() && draft.splitInBillCur) ? totalBillMinor() : totalTripCents();
          if (draft.multiple) {
            draft.payers.add(draft.payer);
            if (!Object.keys(draft.paid).length && baseMinor > 0) draft.paid[draft.payer] = fmtInputNum(baseMinor, activeInputDec());
          } else draft.payers = new Set([draft.payer]);
          render();
          return;
        }
        if (ev.target.closest('#exp-select-all')) {
          tr.members.forEach(m => draft.included.add(m.id));
          render();
          return;
        }
        const pay = ev.target.closest('[data-pay]'), inc = ev.target.closest('[data-inc]'), mode = ev.target.closest('[data-mode]');
        if (pay) {
          const pid = pay.dataset.pay;
          if (draft.multiple) draft.payers.has(pid) ? draft.payers.delete(pid) : draft.payers.add(pid);
          else { draft.payer = pid; draft.payers = new Set([pid]); }
          render();
        }
        if (inc) {
          const mid = inc.dataset.inc;
          draft.included.has(mid) ? draft.included.delete(mid) : draft.included.add(mid);
          render();
        }
        if (mode) {
          draft.mode = mode.dataset.mode;
          if (draft.mode === 'percent') {
            const ids = tr.members.filter(m => draft.included.has(m.id)).map(m => m.id);
            ids.forEach(mid => {
              if (draft.weights[mid] === undefined || Number(draft.weights[mid]) > 100) {
                draft.weights[mid] = String(+(100 / Math.max(1, ids.length)).toFixed(2));
              }
            });
          }
          if (draft.mode === 'exact') {
            const baseMinor = (foreign() && draft.splitInBillCur) ? totalBillMinor() : totalTripCents();
            const dec = activeInputDec();
            const eq = equalShares(baseMinor, tr.members.filter(m => draft.included.has(m.id)).map(m => m.id), dec === 0 ? 100 : 1);
            for (const [k, v] of Object.entries(eq)) if (!draft.owed[k] && Number.isFinite(v)) draft.owed[k] = fmtInputNum(v, dec);
          }
          render();
        }
      };

      root.oninput = ev => {
        if (ev.target.dataset.paid) draft.paid[ev.target.dataset.paid] = ev.target.value;
        else if (ev.target.dataset.owed) draft.owed[ev.target.dataset.owed] = ev.target.value;
        else if (ev.target.dataset.weight) draft.weights[ev.target.dataset.weight] = ev.target.value;
        outputs();
      };

      q('#del-exp')?.addEventListener('click', () => {
        closeSheet();
        window.__tpDeleteOrRequestExpense?.(rawExp.id);
      });

      root._shares = shares;
      root._total = totalTripCents;
      root._paidMap = () => {
        if (isSolo) return { [tr.members[0].id]: totalTripCents() };
        if (!draft.multiple) return { [draft.payer]: totalTripCents() };
        return convertInputsToTripCents([...draft.payers], draft.paid);
      };
      root._fxDate = () => fxDate;
      root._fxManual = () => fxManual;
      window.initReceiptScan?.(root, tr);
      onCurrency();
      if (!rawExp) billIn.focus();
    },
    onSubmit: f => {
      const root = $('#sheet-body'), T = root._total();
      const foreignRateMissing = () => f.get('billCur') !== tr.currency && !(parseFloat(f.get('fxRate')) > 0);
      if (!Number.isFinite(T) || T <= 0) return sheetError(foreignRateMissing() ? 'Enter the exchange rate.' : 'Enter a positive amount.');
      const name = f.get('name').trim();
      if (!name) return sheetError('A name is required.');
      const paid = root._paidMap();
      const owed = root._shares();
      if (!isSolo && draft.mode === 'percent') {
        const ws = [...draft.included].reduce((n, mid) => n + (Number(draft.weights[mid]) || 0), 0);
        if (Math.abs(ws - 100) > 0.01) return sheetError('Percentages must add up to 100.');
      }
      if (!isSolo && (draft.mode === 'percent' || draft.mode === 'shares') && Object.values(owed).some(v => !Number.isFinite(v))) {
        return sheetError('Enter a value for at least one member.');
      }
      if (!Object.keys(owed).length || !Object.keys(paid).length) return sheetError('Select at least one member.');
      for (const v of [paid, owed]) {
        if (Object.values(v).some(x => !Number.isFinite(x) || x < 0) || Object.values(v).reduce((n, x) => n + x, 0) !== T) {
          return sheetError('Member amounts must match the expense total.');
        }
      }

      const cur = f.get('billCur');
      const rec = {
        amount: T,
        category: normCat(f.get('category')),
        dayId: f.get('dayId'),
        note: String(f.get('note') || '').trim().slice(0, 200),
        spotId: String(f.get('spotId') || ''),
        paid,
        owed,
        mode: isSolo ? 'equal' : draft.mode,
        updatedAt: Date.now()
      };
      if (cur !== tr.currency) rec.orig = { amount: parseFloat(f.get('billAmount')), cur, rate: parseFloat(f.get('fxRate')), date: root._fxDate(), manual: root._fxManual() };
      tr.lastBillCur = cur;
      if (!isSolo && (draft.mode === 'percent' || draft.mode === 'shares')) {
        rec.weights = Object.fromEntries(Object.keys(owed).map(mid => [mid, Number(draft.weights[mid] ?? 1)]));
      }

      const actor = actorTag();
      let savedExp;

      if (rawExp) {
        if (requireApproval && expApproved(rawExp)) {
          rawExp.status = 'pending_edit';
          rawExp.pendingPatch = { name, ...rec };
          if (window.__tpPendingReceiptId) {
            rawExp.receiptId = window.__tpPendingReceiptId;
            window.__tpPendingReceiptId = null;
          } else if (draft.removeExistingReceipt) {
            delete rawExp.receiptId;
          }
          rawExp.submittedBy = actor || rawExp.submittedBy || '';
          rawExp.updatedAt = Date.now();
          delete rawExp.rejectNote;
          savedExp = rawExp;
          if (typeof recordTripActivity === 'function') {
            recordTripActivity(tr, 'exp-edit-req', `Proposed edit on "${L(rawExp, 'name')}" → ${fmtCur(T, tr.currency)}`, `申請修改開支「${L(rawExp, 'name')}」→ ${fmtCur(T, tr.currency)}`);
          }
        } else {
          if (cur === tr.currency) delete rawExp.orig;
          if (rec.weights === undefined) delete rawExp.weights;
          Object.assign(rawExp, rec);
          setL(rawExp, 'name', name);
          delete rawExp.pendingPatch;
          delete rawExp.rejectNote;
          rawExp.status = requireApproval ? 'pending' : 'approved';
          if (actor) rawExp.submittedBy = actor;
          if (window.__tpPendingReceiptId) {
            rawExp.receiptId = window.__tpPendingReceiptId;
            window.__tpPendingReceiptId = null;
          } else if (draft.removeExistingReceipt) {
            const oldRid = rawExp.receiptId;
            delete rawExp.receiptId;
            if (oldRid) window.__tpExpenseBridge?.deleteReceiptBlob?.(oldRid).catch(() => {});
          }
          savedExp = rawExp;
          if (typeof recordTripActivity === 'function') {
            recordTripActivity(tr, 'exp-edit', `Updated expense "${name}" (${fmtCur(T, tr.currency)})`, `更新開支「${name}」(${fmtCur(T, tr.currency)})`);
          }
        }
      } else {
        savedExp = {
          id: uid('e'),
          created: Date.now(),
          name,
          status: requireApproval ? 'pending' : 'approved',
          ...(actor ? { submittedBy: actor } : {}),
          ...rec
        };
        if (window.__tpPendingReceiptId) {
          savedExp.receiptId = window.__tpPendingReceiptId;
          window.__tpPendingReceiptId = null;
        }
        tr.expenses.push(savedExp);
        if (typeof recordTripActivity === 'function') {
          recordTripActivity(
            tr,
            requireApproval ? 'exp-submit' : 'exp-add',
            `${requireApproval ? 'Submitted' : 'Added'} expense "${name}" (${fmtCur(T, tr.currency)})`,
            `${requireApproval ? '提交待批核開支' : '新增開支'}「${name}」(${fmtCur(T, tr.currency)})`
          );
        }
      }

      if (!rawExp && savedExp?.id && tr.members.length > 1) {
        EXP_UI.expandedId = savedExp.id;
        EXP_UI.subView = 'ledger';
      }
      saveDb();
      closeSheet();
      renderExpensesTab();
      toast(requireApproval ? (zh ? '已提交予建立者批核' : 'Submitted for Owner approval') : 'Saved');
      if (typeof window.__tpOnExpenseSaved === 'function') window.__tpOnExpenseSaved(savedExp, !rawExp);
      if (!rawExp && typeof window.rcContinue === 'function') window.rcContinue();
    }
  });
}

/* ---------- Compact iOS Members, Identity ("This is me"), PayMe/FPS & Capacity Sheet ---------- */
function removalImpact(tr, mid) {
  const blockers = [], resplit = [];
  for (const e of tr.expenses) {
    const inPaid = (e.paid?.[mid] || 0) > 0, inOwed = mid in (e.owed || {});
    if (!inPaid && !inOwed) continue;
    if (inPaid || (e.mode || 'equal') !== 'equal' || Object.keys(e.owed).length === 1) blockers.push(e);
    else resplit.push(e);
  }
  for (const st of tr.settlements || []) if (st.from === mid || st.to === mid) blockers.push({ name: t('Payment'), amount: st.amount });
  return { blockers, resplit };
}

function membersSheet(preserveScroll = false) {
  const tr = trip();
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  const prevScroll = preserveScroll ? ($('#sheet-body')?.scrollTop || 0) : 0;
  const zh = isZh();
  const ownerView = typeof isTripOwner === 'function' ? isTripOwner(tr) : true;
  const viewer = typeof currentViewerMember === 'function' ? currentViewerMember(tr) : null;
  const capMax = tr.maxMembers || Math.max(6, tr.members.length);

  openSheet({
    title: zh ? '成員、身份與人數上限' : 'Members & Identity',
    submit: null,
    body: `
      <div class="exp-ios-group">
        <div class="exp-ios-row exp-cap-row">
          <div>
            <strong>${zh ? '旅程人數上限' : 'Member capacity'}</strong>
            <small class="muted">${zh ? '含 Gmail 成員及離線親友（2–20）' : 'Gmail members & offline guests (2–20)'}</small>
          </div>
          <div class="exp-stepper">
            <button type="button" id="mem-cap-dec" ${!ownerView || capMax <= Math.max(2, tr.members.length) ? 'disabled' : ''}>−</button>
            <b>${tr.members.length}/${capMax}</b>
            <button type="button" id="mem-cap-inc" ${!ownerView || capMax >= 20 ? 'disabled' : ''}>+</button>
          </div>
        </div>
        ${tr.shareId ? `
          <label class="exp-ios-row exp-switch-row">
            <span>${zh ? '鎖定邀請連結（暫停加入）' : 'Lock new invite joins'}</span>
            <span class="exp-switch"><input type="checkbox" id="mem-lock-join" ${tr.joinLocked ? 'checked' : ''} ${!ownerView ? 'disabled' : ''}><i></i></span>
          </label>
          <label class="exp-ios-row exp-switch-row">
            <span>${zh ? '只限白名單 Gmail 加入' : 'Whitelist Gmail joins only'}</span>
            <span class="exp-switch"><input type="checkbox" id="mem-whitelist-only" ${tr.whitelistOnly ? 'checked' : ''} ${!ownerView ? 'disabled' : ''}><i></i></span>
          </label>
        ` : ''}
      </div>

      <ul class="exp-ios-group exp-roster-compact">
        ${tr.members.map(m => {
          const isMe = viewer?.id === m.id;
          const isEdit = EXP_UI.editingMemberId === m.id;
          const roleText = m.role === 'owner'
            ? (zh ? '建立者' : 'Owner')
            : m.uid ? (zh ? '已綁定 Gmail' : 'Gmail linked')
            : m.email ? (zh ? '白名單' : 'Whitelisted')
            : (zh ? '離線成員' : 'Offline');
          const sub = [roleText, m.email, m.payme ? 'PayMe' : '', m.fps ? `FPS ${m.fps}` : ''].filter(Boolean).join(' · ');
          const canEditSelf = ownerView || (SYNC?.user && m.uid === SYNC.user.uid) || isMe;

          return `
            <li class="exp-roster-row ${isEdit ? 'is-open' : ''}">
              <div class="exp-roster-summary" data-toggle-member="${esc(m.id)}">
                <b class="exp-ava">${esc((m.name.trim()[0] || '?').toUpperCase())}</b>
                <div class="exp-roster-info">
                  <strong class="user-text">${esc(m.name)}${isMe ? `<em class="exp-me-tag">${zh ? '你' : 'You'}</em>` : ''}</strong>
                  <small>${esc(sub)}</small>
                </div>
                <div class="exp-roster-quick">
                  ${!isMe ? `<button type="button" class="exp-mini-btn" data-set-me="${esc(m.id)}">${zh ? '這是我' : 'Me'}</button>` : ''}
                  <span class="exp-chev" aria-hidden="true">${isEdit ? '▴' : '▾'}</span>
                </div>
              </div>
              ${isEdit ? `
                <div class="exp-roster-drawer">
                  <div class="pair exp-keep-2col">
                    <label><span>${zh ? '名稱' : 'Name'}</span><input data-member-name="${esc(m.id)}" value="${esc(m.name)}" maxlength="40" ${!canEditSelf ? 'disabled' : ''}></label>
                    <label><span>Gmail</span><input data-member-email="${esc(m.id)}" type="email" value="${esc(m.email || '')}" maxlength="120" placeholder="friend@gmail.com" ${!ownerView || m.uid ? 'disabled' : ''}></label>
                  </div>
                  <div class="pair exp-keep-2col">
                    <label><span>PayMe ${zh ? '連結' : 'link'}</span><input data-member-payme="${esc(m.id)}" type="url" value="${esc(m.payme || '')}" maxlength="200" placeholder="https://payme.hsbc/..." ${!canEditSelf ? 'disabled' : ''}></label>
                    <label><span>FPS ${zh ? '轉數快' : 'ID / Phone'}</span><input data-member-fps="${esc(m.id)}" value="${esc(m.fps || '')}" maxlength="60" placeholder="${zh ? '電話或 FPS ID' : 'Phone or FPS ID'}" ${!canEditSelf ? 'disabled' : ''}></label>
                  </div>
                  <div class="exp-drawer-actions">
                    <button type="button" class="text-btn" data-view-person="${esc(m.id)}">${zh ? '檢視個人消費' : 'View spend'}</button>
                    ${ownerView && m.role !== 'owner' ? `<button type="button" class="danger" data-remove-member="${esc(m.id)}" ${tr.members.length < 2 ? 'disabled' : ''}>${m.uid ? (zh ? '撤銷權限' : 'Kick') : t('Remove')}</button>` : ''}
                  </div>
                </div>` : ''}
            </li>`;
        }).join('')}
      </ul>

      ${ownerView ? `
        <div class="exp-add-slot-row">
          <input id="new-member" maxlength="120" placeholder="${zh ? '輸入名稱或 friend@gmail.com' : 'Name or friend@gmail.com'}" aria-label="${esc(t('New member'))}">
          <button type="button" class="primary" id="add-member" ${tr.members.length >= capMax ? 'disabled' : ''}>${zh ? '新增' : 'Add'}</button>
        </div>` : ''}
      <p id="member-msg" class="hint"></p>`,
    onOpen: root => {
      if (preserveScroll) root.scrollTop = prevScroll;

      const syncCapSettings = async patch => {
        if (tr.shareId && window.__tpShareAdmin?.setShareSettings) {
          try { await window.__tpShareAdmin.setShareSettings(tr.id, patch); } catch (err) { toast(err.message); }
        } else {
          Object.assign(tr, patch);
          saveDb();
        }
        membersSheet(true);
        renderExpensesTab();
      };

      root.querySelector('#mem-cap-dec')?.addEventListener('click', () => syncCapSettings({ maxMembers: Math.max(2, tr.members.length, capMax - 1) }));
      root.querySelector('#mem-cap-inc')?.addEventListener('click', () => syncCapSettings({ maxMembers: Math.min(20, capMax + 1) }));
      root.querySelector('#mem-lock-join')?.addEventListener('change', ev => syncCapSettings({ joinLocked: ev.target.checked }));
      root.querySelector('#mem-whitelist-only')?.addEventListener('change', ev => syncCapSettings({ whitelistOnly: ev.target.checked }));

      const add = () => {
        const raw = root.querySelector('#new-member').value.trim();
        if (!raw) return sheetError(zh ? '請輸入成員名稱或 Gmail 地址' : 'Enter a member name or @gmail.com address.');
        if (tr.members.length >= capMax) return sheetError(zh ? `已達人數上限 (${capMax})，請先調高上限。` : `Reached member cap (${capMax}). Increase cap first.`);
        const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
        const email = isEmail ? raw.toLowerCase() : '';
        if (email && tr.members.some(x => x.email && x.email.toLowerCase() === email)) {
          return sheetError(zh ? '此 Gmail 已在名單中。' : 'That email is already in the member list.');
        }
        const name = isEmail ? raw.split('@')[0].slice(0, 40) : raw.slice(0, 40);
        tr.members.push({ id: uid('m'), name, email, uid: '', payme: '', fps: '', role: isEmail ? 'member' : 'guest', updatedAt: Date.now() });
        if (typeof recordTripActivity === 'function') recordTripActivity(tr, 'member-add', `Added member "${name}"${email ? ` (${email})` : ''}`, `新增成員「${name}」${email ? ` (${email})` : ''}`);
        saveDb();
        if (tr.shareId && window.__tpShareAdmin?.setShareSettings) window.__tpShareAdmin.setShareSettings(tr.id, {}).catch(() => {});
        membersSheet(true);
        renderExpensesTab();
      };

      root.querySelector('#add-member')?.addEventListener('click', add);
      root.querySelector('#new-member')?.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); add(); } });

      root.onchange = ev => {
        const ds = ev.target.dataset;
        if (ds.memberName) {
          const v = ev.target.value.trim();
          const m = tr.members.find(x => x.id === ds.memberName);
          if (!v) { ev.target.value = m.name; return sheetError('Enter a member name (1–40 characters).'); }
          m.name = v; m.updatedAt = Date.now();
          saveDb(); renderExpensesTab(); toast('Saved');
        } else if (ds.memberEmail && ownerView) {
          const v = ev.target.value.trim().toLowerCase();
          const m = tr.members.find(x => x.id === ds.memberEmail);
          if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return sheetError('Enter a valid Gmail / email address.');
          m.email = v; m.role = v ? 'member' : 'guest'; m.updatedAt = Date.now();
          saveDb();
          if (tr.shareId && window.__tpShareAdmin?.setShareSettings) window.__tpShareAdmin.setShareSettings(tr.id, {}).catch(() => {});
          toast('Saved');
        } else if (ds.memberPayme) {
          const m = tr.members.find(x => x.id === ds.memberPayme);
          if (m) { m.payme = ev.target.value.trim().slice(0, 200); m.updatedAt = Date.now(); saveDb(); toast('Saved'); }
        } else if (ds.memberFps) {
          const m = tr.members.find(x => x.id === ds.memberFps);
          if (m) { m.fps = ev.target.value.trim().slice(0, 60); m.updatedAt = Date.now(); saveDb(); toast('Saved'); }
        }
      };

      root.onclick = async ev => {
        const setMe = ev.target.closest('[data-set-me]');
        if (setMe) {
          ev.stopPropagation();
          if (typeof setViewerMember === 'function') {
            const picked = setViewerMember(tr, setMe.dataset.setMe);
            if (picked) {
              toast(zh ? `已設定「${picked.name}」為你的身份` : `Set ${picked.name} as you`);
              membersSheet(true);
              renderExpensesTab();
            }
          }
          return;
        }
        const vp = ev.target.closest('[data-view-person]');
        if (vp) {
          EXP_UI.personLens = vp.dataset.viewPerson;
          closeSheet();
          renderExpensesTab();
          return;
        }
        const b = ev.target.closest('[data-remove-member]');
        if (b) {
          const mid = b.dataset.removeMember;
          const m = tr.members.find(x => x.id === mid);
          if (!m) return;

          if (m.uid && tr.shareId && window.__tpShareAdmin?.kickSharedMember) {
            if (!confirm(zh ? `撤銷 ${m.name} (${m.email || ''}) 的即時存取權限？已有分帳紀錄會保留。` : `Revoke live trip access for ${m.name} (${m.email || ''})? Approved splits are preserved.`)) return;
            try {
              await window.__tpShareAdmin.kickSharedMember(tr.id, mid);
              membersSheet(true); renderExpensesTab();
              toast(zh ? '已撤銷連線權限' : 'Live access revoked');
            } catch (err) { toast(err.message); }
            return;
          }

          const { blockers, resplit } = removalImpact(tr, mid);
          if (blockers.length) {
            root.querySelector('#member-msg').innerHTML = `<b class="user-text">${esc(m.name)}</b> ${t('is a payer or has a fixed share in these expenses. Edit them first, then remove:')}<br>${blockers.map(x => `• <span class="user-text">${esc(L(x, 'name'))}</span> (${fmtCur(x.amount, tr.currency)})`).join('<br>')}`;
            return;
          }
          if (!confirm(`${t('Remove')} ${m.name}?` + (resplit.length ? `\n${resplit.length} × ${t('Equal')} → ${t('recalculated')}` : ''))) return;
          for (const x of resplit) {
            const ids = Object.keys(x.owed).filter(k => k !== mid);
            x.owed = equalShares(x.amount, tr.members.filter(mm => ids.includes(mm.id)).map(mm => mm.id));
          }
          for (const x of tr.expenses) if (x.paid) delete x.paid[mid];
          tr.deletedIds = tr.deletedIds || {};
          tr.deletedIds[mid] = Date.now();
          tr.members = tr.members.filter(x => x.id !== mid);
          if (EXP_UI.editingMemberId === mid) EXP_UI.editingMemberId = '';
          saveDb();
          membersSheet(true);
          renderExpensesTab();
          toast('Deleted');
          return;
        }
        const tog = ev.target.closest('[data-toggle-member]');
        if (tog && !ev.target.closest('button, input')) {
          const mid = tog.dataset.toggleMember;
          EXP_UI.editingMemberId = EXP_UI.editingMemberId === mid ? '' : mid;
          membersSheet(true);
        }
      };
    }
  });
}

/* ---------- Settle Up Sheet (Precision Table, PayMe/FPS Quick Actions & Per-Person Statements) ---------- */
const csvCell = v => { const x = String(v ?? ''); return /[",\n]/.test(x) || /^[=+\-@]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
function exportCostsCsv() {
  const tr = trip(), dayIdx = id => tr.days.findIndex(d => d.id === id);
  const head = ['Date', 'Title', 'Status', 'Category', 'Amount', 'Currency', 'Original amount', 'Original currency', 'Rate', 'Split', ...tr.members.map(m => `Paid: ${m.name}`), ...tr.members.map(m => `Share: ${m.name}`)];
  const rows = [...tr.expenses].sort((a, b) => (a.created || 0) - (b.created || 0)).map(e => {
    const di = dayIdx(e.dayId);
    return [di >= 0 ? tr.days[di].date : '', e.name, e.status || 'approved', normCat(e.category), (e.amount / 100).toFixed(2), tr.currency, e.orig ? e.orig.amount : '', e.orig ? e.orig.cur : '', e.orig ? e.orig.rate : '', e.mode || 'equal',
      ...tr.members.map(m => ((e.paid?.[m.id] || 0) / 100).toFixed(2)), ...tr.members.map(m => ((e.owed?.[m.id] || 0) / 100).toFixed(2))];
  });
  for (const st of tr.settlements || []) {
    rows.push([new Date(st.created).toISOString().slice(0, 10), `Payment: ${memberName(tr, st.from)} → ${memberName(tr, st.to)}`, st.status || 'approved', 'Settlement', (st.amount / 100).toFixed(2), tr.currency, '', '', '', st.method || 'payment', ...tr.members.map(() => ''), ...tr.members.map(() => '')]);
  }
  download(`${slug(tr.name)}-costs.csv`, '\ufeff' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv');
}

function buildSettlementSummaryText(tr, sum, tx, hkdRate, scopeMemberId = 'all') {
  const zh = isZh();
  const toHkdStr = cents => (tr.currency !== 'HKD' && hkdRate > 0)
    ? ` (≈ ${fmtCur(Math.round(cents * hkdRate), 'HKD')})`
    : '';

  if (scopeMemberId && scopeMemberId !== 'all') {
    const person = sum.find(r => r.id === scopeMemberId);
    if (person) {
      const pTx = tx.filter(x => x.from === person.id || x.to === person.id);
      const lines = [
        zh ? `【${L(tr, 'name')} — ${person.name} 個人結算明細】` : `[${L(tr, 'name')} — Personal Statement: ${person.name}]`,
        `${zh ? '個人消費' : 'Consumed'}: ${fmtCur(person.share, tr.currency)}${toHkdStr(person.share)}`,
        `${zh ? '已代墊' : 'Paid out'}: ${fmtCur(person.paid, tr.currency)}${toHkdStr(person.paid)}`,
        `${person.net >= 0 ? (zh ? '淨應收' : 'Gets back') : (zh ? '淨應付' : 'Owes')}: ${fmtCur(Math.abs(person.net), tr.currency)}${toHkdStr(Math.abs(person.net))}`
      ];
      if (pTx.length) {
        lines.push('', zh ? '轉帳指示：' : 'Transfers:');
        pTx.forEach(x => {
          const creditor = tr.members.find(m => m.id === x.to);
          const extra = [creditor?.payme ? `PayMe: ${creditor.payme}` : '', creditor?.fps ? `FPS: ${creditor.fps}` : ''].filter(Boolean).join(' · ');
          lines.push(`→ ${memberName(tr, x.from)} → ${memberName(tr, x.to)}: ${fmtCur(x.amount, tr.currency)}${toHkdStr(x.amount)}${extra ? ` (${extra})` : ''}`);
        });
      }
      return lines.join('\n');
    }
  }

  const lines = [
    zh ? `【${L(tr, 'name')} — 開支結算明細】` : `[${L(tr, 'name')} — Expense Settlement Summary]`,
    `${zh ? '已批核總開支' : 'Approved total'}: ${fmtCur(tripTotal(tr), tr.currency)}${toHkdStr(tripTotal(tr))}`,
    '',
    zh ? '每人實付 vs 個人消費：' : 'Per-person Paid vs. Actual Spend:'
  ];
  sum.forEach(r => {
    lines.push(`• ${r.name}: ${zh ? '實付' : 'Paid'} ${fmtCur(r.paid, tr.currency)} | ${zh ? '消費' : 'Consumed'} ${fmtCur(r.share, tr.currency)} | ${r.net >= 0 ? (zh ? '應收' : 'Gets') : (zh ? '應付' : 'Owes')} ${fmtCur(Math.abs(r.net), tr.currency)}${toHkdStr(Math.abs(r.net))}`);
  });
  if (tx.length) {
    lines.push('', zh ? '建議找數轉帳 (PayMe / FPS)：' : 'Recommended transfers (PayMe / FPS):');
    tx.forEach(x => {
      lines.push(`→ ${memberName(tr, x.from)} → ${memberName(tr, x.to)}: ${fmtCur(x.amount, tr.currency)}${toHkdStr(x.amount)}`);
    });
  }
  return lines.join('\n');
}

function settleSheet(preserveScroll = false) {
  const tr = trip();
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  const prevScroll = preserveScroll ? ($('#sheet-body')?.scrollTop || 0) : 0;
  const zh = isZh();
  const ownerView = typeof isTripOwner === 'function' ? isTripOwner(tr) : true;
  const requireApproval = typeof needsExpenseApproval === 'function' && needsExpenseApproval(tr);
  const viewer = typeof currentViewerMember === 'function' ? currentViewerMember(tr) : null;
  const viewerId = (typeof currentViewerMember === 'function' ? currentViewerMember(tr)?.id : '') || '';
  const net = balances(tr), tx = simplifyDebts(net), sum = orderedSummaries(memberSummary(tr), viewerId), log = tr.settlements || [];
  const pendingLogs = log.filter(s => s.status === 'pending');
  const approvedLogs = log.filter(s => setApproved(s));
  const unpaidDeals = allUnpaidDealObligations(tr);
  const dec = curDecimals(tr.currency);
  const cachedHkd = tr.currency !== 'HKD' && typeof fxLast === 'function' ? fxLast(tr.currency, 'HKD')?.rate || 0 : 0;
  const scopeId = (EXP_UI.settleScope !== 'all' && tr.members.some(m => m.id === EXP_UI.settleScope)) ? EXP_UI.settleScope : 'all';

  openSheet({
    title: t('Settle up'),
    submit: null,
    body: `
      ${pendingLogs.length ? `
        <div class="exp-approval-box">
          <strong>${zh ? '待確認收妥的找數紀錄' : 'Pending payment confirmations'}</strong>
          <ul class="exp-transfer-list">
            ${pendingLogs.map(s => {
              const canConfirm = ownerView || (viewer && viewer.id === s.to);
              return `<li class="exp-transfer-row">
                <div class="exp-tx-top">
                  <span class="user-text">${esc(memberName(tr, s.from))} → ${esc(memberName(tr, s.to))}${s.expenseName ? ` · ${esc(s.expenseName)}` : ''}${s.method ? ` · ${esc(s.method)}` : ''}</span>
                  <b>${fmtCur(s.amount, tr.currency)}</b>
                </div>
                <div class="exp-tx-btns">
                  <small class="muted">${esc(s.submittedBy || (zh ? '等待確認' : 'Awaiting confirmation'))}</small>
                  ${canConfirm ? `
                    <span class="exp-tx-btn-pair">
                      <button type="button" class="danger" data-reject-pay="${esc(s.id)}">${zh ? '退回' : 'Decline'}</button>
                      <button type="button" class="primary" data-confirm-pay="${esc(s.id)}">${zh ? '確認收妥' : 'Confirm'}</button>
                    </span>` : ''}
                </div>
              </li>`;
            }).join('')}
          </ul>
        </div>` : ''}

      <h3 class="exp-sec-h">${zh ? `每人實付與結餘 (${tr.currency})` : `Balance sheet (${tr.currency})`}</h3>
      <div class="exp-table-wrap">
        <table class="sum-table">
          <thead>
            <tr>
              <th>${zh ? '成員' : 'Member'}</th>
              <th class="num">${t('Balance')}</th>
            </tr>
          </thead>
          <tbody>
            ${sum.map(r => `
              <tr>
                <td>
                  <strong class="user-text sum-name">${esc(r.name)}</strong>
                  <small class="sum-sub">${zh ? '已付' : t('Paid')} ${fmtCur(r.paid, tr.currency)} · ${zh ? '消費' : t('Share')} ${fmtCur(r.share, tr.currency)}</small>
                </td>
                <td class="num"><b class="${r.net > 0 ? 'positive' : r.net < 0 ? 'negative' : ''}">${r.net > 0 ? '+' : r.net < 0 ? '−' : ''}${fmtCur(Math.abs(r.net), tr.currency)}</b></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>

      <h3 class="exp-sec-h">${zh ? '建議轉帳' : t('Transfers')}</h3>
      ${tx.length ? `<ul class="exp-ios-group exp-transfer-list">${tx.map((x, i) => {
        const hkdEcho = cachedHkd > 0 ? ` · ≈ ${fmtCur(Math.round(x.amount * cachedHkd), 'HKD')}` : '';
        const creditor = tr.members.find(m => m.id === x.to);
        const paymeUrl = creditor?.payme && /^https?:\/\//i.test(creditor.payme) ? creditor.payme : '';
        return `<li class="exp-transfer-row">
          <div class="exp-tx-top">
            <span class="user-text"><strong>${esc(memberName(tr, x.from))}</strong> <em class="exp-arrow">→</em> <strong>${esc(memberName(tr, x.to))}</strong></span>
            <b>${fmtCur(x.amount, tr.currency)}<small class="muted" data-hkd-echo="${x.amount}">${esc(hkdEcho)}</small></b>
          </div>
          <div class="exp-tx-btns">
            <span class="exp-tx-btn-pair">
              ${paymeUrl ? `<a class="btn exp-mini-btn" href="${esc(paymeUrl)}" target="_blank" rel="noopener">PayMe</a>` : ''}
              ${creditor?.fps ? `<button type="button" class="exp-mini-btn" data-copy-fps="${esc(creditor.fps)}">FPS ${esc(creditor.fps)}</button>` : ''}
              <button type="button" class="exp-mini-btn" data-wa-tx="${i}">WhatsApp</button>
            </span>
            <span class="exp-tx-btn-pair">
              <button type="button" class="exp-mini-btn" data-partial-tx="${i}">${zh ? '部份找數' : 'Partial'}</button>
              <button type="button" class="primary exp-mini-btn" data-pay="${i}">${requireApproval ? (zh ? '已付（待確認）' : 'Mark paid') : t('Mark paid')}</button>
            </span>
          </div>
        </li>`;
      }).join('')}</ul>` : `<p class="muted exp-settled-note">✓ ${t('All settled')}</p>`}

      ${unpaidDeals.length ? `
        <h3 class="exp-sec-h">${zh ? `逐筆／多選帳單找數 (${unpaidDeals.length})` : `Settle by deal (${unpaidDeals.length})`}</h3>
        <div class="exp-bydeal-wrap" id="exp-bydeal-wrap">
          <ul class="exp-ios-group exp-bydeal-list">
            ${unpaidDeals.map((d, idx) => `
              <li class="exp-bydeal-row" data-deal-pair="${esc(d.from)}|${esc(d.to)}">
                <label class="exp-bydeal-chk">
                  <input type="checkbox" data-deal-chk="${idx}">
                  <span class="exp-bydeal-info">
                    <strong class="user-text">${esc(d.expenseName)}</strong>
                    <small class="muted user-text">${esc(memberName(tr, d.from))} → ${esc(memberName(tr, d.to))}${d.isPartial ? ` · <em class="exp-deal-badge is-partial">${zh ? '部份' : 'Partial'}</em>` : ''}</small>
                  </span>
                </label>
                <span class="exp-bydeal-right">
                  <b>${fmtCur(d.remaining, tr.currency)}</b>
                  <button type="button" class="exp-mini-pay-btn" data-settle-one-deal="${idx}">${zh ? '找數' : 'Pay'}</button>
                </span>
              </li>`).join('')}
          </ul>
          <div class="exp-batch-bar" id="exp-batch-bar" hidden>
            <div class="exp-batch-top">
              <span id="exp-batch-summary"></span>
              <button type="button" class="text-btn" id="exp-batch-clear">${zh ? '清除' : 'Clear'}</button>
            </div>
            <div class="exp-batch-controls">
              <input id="exp-batch-amt" class="exp-num-right" type="number" min="0" step="${dec === 0 ? '1' : '.01'}" inputmode="decimal" aria-label="${t('Amount')}">
              <select id="exp-batch-method" aria-label="${zh ? '方式' : 'Method'}">
                <option value="PayMe">PayMe</option>
                <option value="FPS">FPS</option>
                <option value="Cash">${zh ? '現金' : 'Cash'}</option>
              </select>
              <button type="button" class="primary" id="exp-batch-submit">${zh ? '確認找數' : 'Pay selected'}</button>
            </div>
          </div>
        </div>` : ''}

      <div class="exp-share-statement">
        <div class="exp-stmt-head">
          <h3 class="exp-sec-h">${zh ? '分享明細' : 'Share statement'}</h3>
          <select id="settle-scope" class="exp-scope-sel" aria-label="${zh ? '明細對象' : 'Statement recipient'}">
            <option value="all" ${scopeId === 'all' ? 'selected' : ''}>${zh ? '全團總明細' : 'Full group'}</option>
            ${tr.members.map(m => `<option value="${esc(m.id)}" ${scopeId === m.id ? 'selected' : ''}>${esc(m.name)} ${zh ? '個人明細' : 'only'}</option>`).join('')}
          </select>
        </div>
        <div class="pair exp-keep-2col">
          <button type="button" id="settle-wa-all">${zh ? 'WhatsApp 傳送' : 'WhatsApp'}</button>
          <button type="button" id="settle-gmail-all">${zh ? 'Gmail 傳送' : 'Gmail'}</button>
        </div>
      </div>

      ${tr.members.length >= 2 ? `
        <details class="more exp-more-pay">
          <summary>${zh ? '記錄自訂／部份找數 (PayMe / FPS / 現金)' : 'Record custom / partial payment'}</summary>
          <div class="split exp-custom-pay">
            <div class="pair exp-keep-2col">
              <label><span>${zh ? '付款人' : 'From'}</span><select id="cp-from">${tr.members.map(m => `<option value="${esc(m.id)}" ${tx[0]?.from === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
              <label><span>${zh ? '收款人' : 'To'}</span><select id="cp-to">${tr.members.map(m => `<option value="${esc(m.id)}" ${(tx[0]?.to || tr.members[0]?.id) === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
            </div>
            <div class="pair exp-keep-2col">
              <label><span>${t('Amount')} (${esc(tr.currency)})</span><input id="cp-amt" class="exp-num-right" type="number" min="0" step="${dec === 0 ? '1' : '.01'}" inputmode="decimal" value="${tx[0] ? +(tx[0].amount / 100).toFixed(dec) : ''}"></label>
              <label><span>${zh ? '方式' : 'Method'}</span><select id="cp-method"><option value="PayMe">PayMe</option><option value="FPS">FPS 轉數快</option><option value="Cash">${zh ? '現金 Cash' : 'Cash'}</option></select></label>
            </div>
            <button type="button" class="primary wide" id="cp-submit">${requireApproval ? (zh ? '提交找數紀錄（待確認）' : 'Submit for confirmation') : (zh ? '記錄找數款項' : 'Record payment')}</button>
          </div>
        </details>` : ''}

      ${approvedLogs.length ? `
        <h3 class="exp-sec-h">${t('Payments')}</h3>
        <ul class="exp-ios-group exp-transfer-list">${[...approvedLogs].reverse().map(x => `
          <li class="exp-transfer-row is-compact">
            <div class="exp-tx-top">
              <span class="user-text">${esc(memberName(tr, x.from))} → ${esc(memberName(tr, x.to))}${x.expenseName ? ` · <em class="exp-deal-tag">${esc(x.expenseName)}</em>` : ''}${x.method ? ` · ${esc(x.method)}` : ''} · ${esc(fmtDate(new Date(x.created).toISOString().slice(0, 10), { day: 'numeric', month: 'short' }))}</span>
              <span><b>${fmtCur(x.amount, tr.currency)}</b> ${ownerView ? `<button type="button" class="text-btn" data-undo="${esc(x.id)}">${t('Undo')}</button>` : ''}</span>
            </div>
          </li>`).join('')}</ul>` : ''}

      <button type="button" class="text-btn" id="csv" ${tr.expenses.length ? '' : 'disabled'}>${t('Export CSV')}</button>`,
    onOpen: root => {
      if (preserveScroll) root.scrollTop = prevScroll;
      window.__tpExpenseBridge?.applyYumeHeart?.();

      let liveHkdRate = cachedHkd;
      const cachedEntry = tr.currency !== 'HKD' && typeof fxLast === 'function' ? fxLast(tr.currency, 'HKD') : null;
      if (tr.currency !== 'HKD' && (!liveHkdRate || cachedEntry?.date !== todayIso()) && typeof fxLive === 'function') {
        fxLive(tr.currency, 'HKD').then(r => {
          if (!r?.rate || !root.isConnected) return;
          liveHkdRate = r.rate;
          root.querySelectorAll('[data-hkd-echo]').forEach(el => {
            const c = Number(el.dataset.hkdEcho) || 0;
            el.textContent = ` · ≈ ${fmtCur(Math.round(c * liveHkdRate), 'HKD')}`;
          });
        });
      }

      const scopeSel = root.querySelector('#settle-scope');
      if (scopeSel) scopeSel.onchange = ev => { EXP_UI.settleScope = ev.target.value; };

      root.querySelector('#csv').onclick = exportCostsCsv;
      root.querySelector('#settle-wa-all').onclick = () => {
        const sc = scopeSel?.value || 'all';
        const text = buildSettlementSummaryText(tr, sum, tx, liveHkdRate, sc);
        if (typeof composeExternalMessage === 'function') composeExternalMessage('whatsapp', { body: text });
      };
      root.querySelector('#settle-gmail-all').onclick = () => {
        const sc = scopeSel?.value || 'all';
        const text = buildSettlementSummaryText(tr, sum, tx, liveHkdRate, sc);
        const targetMember = sc !== 'all' ? tr.members.find(m => m.id === sc) : null;
        const emails = targetMember ? (targetMember.email || '') : tr.members.map(m => m.email).filter(Boolean).join(',');
        if (typeof composeExternalMessage === 'function') {
          composeExternalMessage('gmail', {
            to: emails,
            subject: targetMember
              ? (zh ? `${L(tr, 'name')} — ${targetMember.name} 個人結算明細` : `${L(tr, 'name')} — ${targetMember.name} Settlement`)
              : (zh ? `${L(tr, 'name')} — 開支結算明細` : `${L(tr, 'name')} — Expense Settlement`),
            body: text
          });
        }
      };

      root.querySelector('#cp-submit')?.addEventListener('click', () => {
        const from = root.querySelector('#cp-from').value;
        const to = root.querySelector('#cp-to').value;
        const amt = toCents(root.querySelector('#cp-amt').value);
        const method = root.querySelector('#cp-method').value;
        if (!from || !to || from === to) return sheetError(zh ? '付款人與收款人不能相同。' : 'Payer and recipient must be different.');
        if (!Number.isFinite(amt) || amt <= 0) return sheetError('Enter a positive amount.');
        (tr.settlements ||= []).push({
          id: uid('s'),
          from,
          to,
          amount: amt,
          method,
          status: requireApproval ? 'pending' : 'approved',
          ...(!requireApproval ? { approvedByUid: (typeof SYNC !== 'undefined' && SYNC.user?.uid) || 'owner' } : {}),
          submittedBy: actorTag(),
          created: Date.now(),
          updatedAt: Date.now()
        });
        if (typeof recordTripActivity === 'function') {
          recordTripActivity(tr, 'settle-add', `${memberName(tr, from)} marked ${fmtCur(amt, tr.currency)} paid to ${memberName(tr, to)} (${method})`, `${memberName(tr, from)} 標記已向 ${memberName(tr, to)} 支付 ${fmtCur(amt, tr.currency)} (${method})`);
        }
        saveDb();
        settleSheet(true);
        renderExpensesTab();
        toast(requireApproval ? (zh ? '已提交找數紀錄，待確認' : 'Payment submitted for confirmation') : 'Saved');
      });

      // Multi-select Settle By Deal batch bar
      const byDealWrap = root.querySelector('#exp-bydeal-wrap');
      if (byDealWrap) {
        const batchBar = byDealWrap.querySelector('#exp-batch-bar');
        const batchSum = byDealWrap.querySelector('#exp-batch-summary');
        const batchAmt = byDealWrap.querySelector('#exp-batch-amt');
        const batchMethod = byDealWrap.querySelector('#exp-batch-method');
        const syncBatch = () => {
          const checked = [...byDealWrap.querySelectorAll('[data-deal-chk]:checked')].map(c => unpaidDeals[Number(c.dataset.dealChk)]).filter(Boolean);
          const lockPair = checked.length ? `${checked[0].from}|${checked[0].to}` : '';
          byDealWrap.querySelectorAll('.exp-bydeal-row').forEach(row => {
            const chk = row.querySelector('[data-deal-chk]');
            const incompatible = Boolean(lockPair && row.dataset.dealPair !== lockPair);
            row.classList.toggle('is-dimmed', incompatible);
            if (chk) chk.disabled = incompatible;
          });
          if (!checked.length) {
            if (batchBar) batchBar.hidden = true;
            return;
          }
          const totalCents = checked.reduce((s, d) => s + d.remaining, 0);
          if (batchBar) batchBar.hidden = false;
          if (batchSum) batchSum.textContent = zh
            ? `已選 ${checked.length} 筆（${memberName(tr, checked[0].from)} → ${memberName(tr, checked[0].to)}）· 合計 ${fmtCur(totalCents, tr.currency)}`
            : `${checked.length} selected (${memberName(tr, checked[0].from)} → ${memberName(tr, checked[0].to)}) · ${fmtCur(totalCents, tr.currency)}`;
          if (batchAmt) batchAmt.value = String(+(totalCents / 100).toFixed(dec));
        };
        byDealWrap.addEventListener('change', ev => {
          if (ev.target.matches('[data-deal-chk]')) syncBatch();
        });
        byDealWrap.querySelector('#exp-batch-clear')?.addEventListener('click', () => {
          byDealWrap.querySelectorAll('[data-deal-chk]:checked').forEach(c => { c.checked = false; });
          syncBatch();
        });
        byDealWrap.querySelector('#exp-batch-submit')?.addEventListener('click', () => {
          const checked = [...byDealWrap.querySelectorAll('[data-deal-chk]:checked')].map(c => unpaidDeals[Number(c.dataset.dealChk)]).filter(Boolean);
          if (!checked.length) return;
          const amt = toCents(batchAmt?.value);
          if (!Number.isFinite(amt) || amt <= 0) return sheetError(zh ? '請輸入大於 0 的金額。' : 'Enter a positive amount.');
          // Allocate amount sequentially across selected deals (supports partial batch settlement!)
          let left = amt;
          const dealAlloc = {};
          const ids = [];
          for (const d of checked) {
            if (left <= 0) break;
            const take = Math.min(left, d.remaining);
            if (take > 0) {
              dealAlloc[d.expenseId] = (dealAlloc[d.expenseId] || 0) + take;
              ids.push(d.expenseId);
              left -= take;
            }
          }
          const label = ids.length === 1 ? checked[0].expenseName : (zh ? `${ids.length} 筆帳單` : `${ids.length} deals`);
          recordDealSettlement(tr, {
            from: checked[0].from,
            to: checked[0].to,
            amount: amt,
            method: batchMethod?.value || 'PayMe',
            expenseId: ids.length === 1 ? ids[0] : '',
            expenseIds: ids,
            expenseName: label,
            dealAlloc
          });
          saveDb();
          settleSheet(true);
          renderExpensesTab();
          toast(zh ? `已記錄找數 ${fmtCur(amt, tr.currency)}（${label}）` : `Recorded ${fmtCur(amt, tr.currency)} (${label})`);
        });
      }

      root.onclick = ev => {
        const partialTxBtn = ev.target.closest('[data-partial-tx]');
        if (partialTxBtn) {
          const x = tx[Number(partialTxBtn.dataset.partialTx)];
          if (x) {
            payDealSheet(tr, {
              from: x.from,
              to: x.to,
              remaining: x.amount,
              onDone: () => settleSheet(true)
            });
          }
          return;
        }
        const oneDealBtn = ev.target.closest('[data-settle-one-deal]');
        if (oneDealBtn) {
          const d = unpaidDeals[Number(oneDealBtn.dataset.settleOneDeal)];
          if (d) {
            payDealSheet(tr, {
              expenseId: d.expenseId,
              expenseName: d.expenseName,
              from: d.from,
              to: d.to,
              remaining: d.remaining,
              onDone: () => settleSheet(true)
            });
          }
          return;
        }
        const fpsBtn = ev.target.closest('[data-copy-fps]');
        if (fpsBtn) {
          copyTextWithToast(fpsBtn.dataset.copyFps, zh ? `已複製 FPS：${fpsBtn.dataset.copyFps}` : `Copied FPS: ${fpsBtn.dataset.copyFps}`);
          return;
        }
        const waBtn = ev.target.closest('[data-wa-tx]');
        if (waBtn) {
          const x = tx[Number(waBtn.dataset.waTx)];
          if (!x) return;
          const hkdPart = liveHkdRate > 0 ? ` (≈ ${fmtCur(Math.round(x.amount * liveHkdRate), 'HKD')})` : '';
          const creditor = tr.members.find(m => m.id === x.to);
          const extra = [creditor?.payme ? `PayMe: ${creditor.payme}` : '', creditor?.fps ? `FPS: ${creditor.fps}` : ''].filter(Boolean).join(' · ');
          const msg = zh
            ? `Hi ${memberName(tr, x.from)}，「${L(tr, 'name')}」開支結算：請轉帳 ${fmtCur(x.amount, tr.currency)}${hkdPart} 予 ${memberName(tr, x.to)}${extra ? `（${extra}）` : ''}，謝謝！`
            : `Hi ${memberName(tr, x.from)}, for "${L(tr, 'name')}": please settle ${fmtCur(x.amount, tr.currency)}${hkdPart} to ${memberName(tr, x.to)}${extra ? ` (${extra})` : ''}. Thanks!`;
          if (typeof composeExternalMessage === 'function') composeExternalMessage('whatsapp', { body: msg });
          return;
        }
        const conf = ev.target.closest('[data-confirm-pay]');
        if (conf) {
          const s = (tr.settlements || []).find(x => x.id === conf.dataset.confirmPay);
          if (s) {
            s.status = 'approved';
            s.approvedByUid = (typeof SYNC !== 'undefined' && SYNC.user?.uid) || 'owner';
            s.updatedAt = Date.now();
            saveDb(); settleSheet(true); renderExpensesTab(); toast('Saved');
          }
          return;
        }
        const rejP = ev.target.closest('[data-reject-pay]');
        if (rejP) {
          tr.deletedIds = tr.deletedIds || {};
          tr.deletedIds[rejP.dataset.rejectPay] = Date.now();
          tr.settlements = (tr.settlements || []).filter(x => x.id !== rejP.dataset.rejectPay);
          saveDb(); settleSheet(true); renderExpensesTab();
          return;
        }
        const p = ev.target.closest('[data-pay]'), u = ev.target.closest('[data-undo]');
        if (p) {
          const x = tx[Number(p.dataset.pay)];
          (tr.settlements ||= []).push({
            id: uid('s'),
            from: x.from,
            to: x.to,
            amount: x.amount,
            method: 'PayMe/FPS',
            status: requireApproval ? 'pending' : 'approved',
            ...(!requireApproval ? { approvedByUid: (typeof SYNC !== 'undefined' && SYNC.user?.uid) || 'owner' } : {}),
            submittedBy: actorTag(),
            created: Date.now(),
            updatedAt: Date.now()
          });
        } else if (u && ownerView) {
          tr.deletedIds = tr.deletedIds || {};
          tr.deletedIds[u.dataset.undo] = Date.now();
          tr.settlements = (tr.settlements || []).filter(x => x.id !== u.dataset.undo);
        } else return;
        saveDb();
        settleSheet(true);
        renderExpensesTab();
        toast('Saved');
      };
    }
  });
}

/* ---------- Expenses Excel / CSV Import ---------- */
const EXP_HEAD_ALIASES = {
  date: 'Date', day: 'Date',
  item: 'Item', title: 'Item', name: 'Item', description: 'Item', expense: 'Item',
  category: 'Category', cat: 'Category', type: 'Category',
  amount: 'Amount', cost: 'Amount', price: 'Amount', total: 'Amount',
  'who paid': 'WhoPaid', 'who pay': 'WhoPaid', 'paid by': 'WhoPaid', payer: 'WhoPaid', payers: 'WhoPaid',
  'how to split': 'Split', split: 'Split', mode: 'Split', 'split mode': 'Split', 'split type': 'Split',
  converted: 'Converted', 'trip amount': 'Converted', 'converted amount': 'Converted',
  currency: 'Currency', cur: 'Currency', 'bill currency': 'Currency',
  'fx rate': 'Rate', rate: 'Rate', 'exchange rate': 'Rate', fx: 'Rate',
  'split details': 'Details', 'split between': 'Details', details: 'Details', shares: 'Details', weights: 'Details', participants: 'Details'
};
const expHeadOf = v => EXP_HEAD_ALIASES[String(v ?? '').trim().toLowerCase()] || '';

function expParsePairs(raw) {
  return String(raw || '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean).map(part => {
    const m = /^(.+?)\s*[:=]\s*([0-9]+(?:\.[0-9]+)?)\s*%?$/.exec(part);
    return m ? { name: m[1].trim(), val: parseFloat(m[2]), hasVal: true } : { name: part, val: NaN, hasVal: false };
  });
}

function expImportRows(tr, grid, sheetMembers = []) {
  const _expUnguard = x => (/^'[=+\-@]/.test(x) ? x.slice(1) : x);
  const _expDate = raw => {
    const m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(String(raw || '').trim());
    if (!m) return '';
    const iso = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`, d = new Date(iso + 'T00:00:00');
    return isNaN(d) || addDays(iso, 0) !== iso ? '' : iso;
  };
  const head = grid[0].map(expHeadOf), at = n => head.indexOf(n);
  if (at('Item') < 0 || at('Amount') < 0) throw Error('Header row not recognised. Need at least Item and Amount columns.');
  const out = { added: 0, skipped: 0, newMembers: [], problems: [], rows: [] };
  const capLimit = Math.min(20, Math.max(tr.maxMembers || 20, tr.members.length));
  const requireApproval = typeof needsExpenseApproval === 'function' && needsExpenseApproval(tr);

  const findOrAddMember = rawName => {
    const name = String(rawName || '').trim().slice(0, 40);
    if (!name) return null;
    let m = tr.members.find(x => x.name.trim().toLowerCase() === name.toLowerCase());
    if (!m) {
      if (tr.members.length >= capLimit) return null;
      m = { id: uid('m'), name, email: '', uid: '', role: 'guest' };
      tr.members.push(m);
      out.newMembers.push(name);
    }
    return m;
  };
  (sheetMembers || []).forEach(n => findOrAddMember(n));

  const existing = tr.expenses.slice();
  const sameMap = (a, b) => {
    const ka = Object.keys(a || {}).filter(k => a[k] > 0).sort(), kb = Object.keys(b || {}).filter(k => b[k] > 0).sort();
    return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
  };

  grid.slice(1).forEach((r, k) => {
    const v = n => (at(n) < 0 ? '' : _expUnguard(String(r[at(n)] ?? '').trim())), line = k + 2;
    const item = v('Item').slice(0, 160), rawAmt = v('Amount'), rawDate = v('Date');
    if (!item && !rawAmt) return;
    const log = (status, date, text, detail = '') => out.rows.push({ line, status, date, text, detail });
    const fail = msg => { out.problems.push(`Row ${line}: ${msg}`); log('error', rawDate, item || rawAmt || `Row ${line}`, msg); };
    if (!item) return fail('Item is required');

    const billAmt = parseFloat(rawAmt.replace(/,/g, ''));
    if (!Number.isFinite(billAmt) || billAmt <= 0) return fail(`Amount “${rawAmt}” must be a positive number`);

    let dayId = '', iso = '';
    if (rawDate) {
      iso = _expDate(rawDate);
      if (iso) dayId = tr.days.find(d => d.date === iso)?.id || '';
      else {
        const dm = /^day\s*(\d+)$/i.exec(rawDate);
        if (dm && tr.days[+dm[1] - 1]) { dayId = tr.days[+dm[1] - 1].id; iso = tr.days[+dm[1] - 1].date; }
        else return fail(`Date “${rawDate}” is not YYYY-MM-DD`);
      }
    }

    const rawCat = v('Category');
    let category = EXPENSE_CATS.find(c => c.toLowerCase() === rawCat.toLowerCase()) || '';
    const warns = [];
    if (!category) { category = 'Other'; if (rawCat) { out.problems.push(`Row ${line}: unknown category “${rawCat}”, used Other`); warns.push('category → Other'); } }

    const cur = (v('Currency') || tr.currency || 'HKD').toUpperCase();
    const isForeign = cur !== (tr.currency || 'HKD');
    const rawRate = parseFloat(v('Rate').replace(/,/g, '')), rawConv = parseFloat(v('Converted').replace(/,/g, ''));
    let rate = 1, T = toCents(String(billAmt), tr.currency);
    if (isForeign) {
      if (Number.isFinite(rawRate) && rawRate > 0) { rate = rawRate; T = fxToCents(billAmt, rate, tr.currency); }
      else if (Number.isFinite(rawConv) && rawConv > 0) { T = toCents(String(rawConv), tr.currency); rate = +(rawConv / billAmt).toPrecision(6); }
      else {
        const lastFx = typeof fxLast === 'function' ? fxLast(cur, tr.currency) : null;
        if (lastFx && lastFx.rate > 0) { rate = lastFx.rate; T = fxToCents(billAmt, rate, tr.currency); warns.push(`FX ${rate}`); }
        else return fail(`FX Rate required for ${cur}`);
      }
    }
    if (!Number.isFinite(T) || T <= 0) return fail('Converted amount must be positive');

    const rawPaid = v('WhoPaid');
    const paid = {};
    if (!rawPaid) {
      const def = tr.members[0]; if (!def) return fail('No trip members available');
      paid[def.id] = T;
    } else {
      const pairs = expParsePairs(rawPaid);
      if (pairs.length === 1 && !pairs[0].hasVal) {
        const m = findOrAddMember(pairs[0].name); if (!m) return fail(`Member cap (${capLimit}) reached`);
        paid[m.id] = T;
      } else if (pairs.every(p => p.hasVal)) {
        const sumRaw = pairs.reduce((s, p) => s + p.val, 0);
        const scale = isForeign && Math.abs(sumRaw - billAmt) <= 0.02 ? rate : 1;
        let sumCents = 0;
        for (const p of pairs) {
          const m = findOrAddMember(p.name); if (!m) return fail(`Member cap (${capLimit}) reached`);
          const c = Math.round(p.val * scale * 100);
          paid[m.id] = (paid[m.id] || 0) + c; sumCents += c;
        }
        const diff = T - sumCents;
        if (Math.abs(diff) <= 2 && pairs.length) { const firstId = Object.keys(paid)[0]; paid[firstId] += diff; }
        else if (Math.abs(diff) > 2) return fail(`Who paid totals ${(sumCents / 100).toFixed(2)}, expected ${(T / 100).toFixed(2)}`);
      } else return fail(`Who paid “${rawPaid}” format not recognised`);
    }

    const rawMode = (v('Split') || 'equal').toLowerCase();
    const mode = MODES.includes(rawMode) ? rawMode : 'equal';
    if (v('Split') && !MODES.includes(rawMode)) { out.problems.push(`Row ${line}: unknown split “${v('Split')}”, used Equal`); warns.push('split → Equal'); }
    const rawDet = v('Details');
    let owed = {}, weights;
    if (mode === 'equal') {
      const ids = rawDet ? expParsePairs(rawDet).map(p => findOrAddMember(p.name)?.id).filter(Boolean) : tr.members.map(m => m.id);
      const uniq = [...new Set(ids)];
      if (!uniq.length) return fail('No valid members in Split details');
      owed = equalShares(T, uniq);
    } else if (mode === 'exact') {
      const pairs = expParsePairs(rawDet);
      if (!pairs.length || !pairs.every(p => p.hasVal)) return fail('Exact split requires "Name: amount" in Split details');
      const sumRaw = pairs.reduce((s, p) => s + p.val, 0);
      const scale = isForeign && Math.abs(sumRaw - billAmt) <= 0.02 ? rate : 1;
      let sumCents = 0;
      for (const p of pairs) {
        const m = findOrAddMember(p.name); if (!m) return fail(`Member cap (${capLimit}) reached`);
        const c = Math.round(p.val * scale * 100);
        owed[m.id] = (owed[m.id] || 0) + c; sumCents += c;
      }
      const diff = T - sumCents;
      if (Math.abs(diff) <= 2) { const firstId = Object.keys(owed)[0]; owed[firstId] += diff; }
      else return fail(`Exact split totals ${(sumCents / 100).toFixed(2)}, expected ${(T / 100).toFixed(2)}`);
    } else if (mode === 'percent' || mode === 'shares') {
      const pairs = expParsePairs(rawDet);
      if (!pairs.length || !pairs.every(p => p.hasVal)) return fail(`${_expModeLabel(mode)} split requires "Name: value" in Split details`);
      const wMap = {}, ids = [];
      for (const p of pairs) {
        const m = findOrAddMember(p.name); if (!m) return fail(`Member cap (${capLimit}) reached`);
        if (!ids.includes(m.id)) ids.push(m.id);
        wMap[m.id] = p.val;
      }
      const wSum = ids.reduce((s, id) => s + (wMap[id] || 0), 0);
      if (mode === 'percent' && Math.abs(wSum - 100) > 0.05) return fail(`Percentages add up to ${wSum.toFixed(2)}%, expected 100%`);
      if (wSum <= 0) return fail('Split weights must be positive');
      owed = allocate(T, ids, wMap);
      weights = wMap;
    }

    const rec = {
      name: item,
      amount: T,
      category,
      dayId,
      paid,
      owed,
      mode,
      status: requireApproval ? 'pending' : 'approved',
      ...(actorTag() ? { submittedBy: actorTag() } : {}),
      updatedAt: Date.now() + k
    };
    if (isForeign) rec.orig = { amount: billAmt, cur, rate, date: iso || todayIso(), manual: true };
    if (weights) rec.weights = weights;

    const hit = existing.findIndex(e => (e.dayId || '') === dayId && e.name === item && e.amount === T && e.category === category && sameMap(e.paid, paid) && sameMap(e.owed, owed));
    const payerNames = Object.keys(paid).map(id => memberName(tr, id)).join(' + ');
    const detail = [fmtCur(T, tr.currency), category, `${payerNames} · ${_expModeLabel(mode)}`, ...warns].filter(Boolean).join(' · ');
    if (hit >= 0) { existing.splice(hit, 1); out.skipped++; return log('skip', iso, item, detail); }
    tr.expenses.push({ id: uid('e'), created: Date.now() + k, ...rec });
    out.added++;
    log('new', iso, item, detail);
  });
  return out;
}

const EXP_PREVIEW_ROWS = 150;
const EXP_CSV_STATUS = { new: 'New', skip: 'Already there', day: 'New day', error: 'Error' };
const EXP_COLS_LABEL = ['Date', 'Item', 'Category', 'Amount', 'Who paid', 'How to split', 'Converted', 'Currency', 'FX Rate', 'Split details'];
const _expModeLabel = m => ({ equal: 'Equal', exact: 'Exact', percent: 'Percent', shares: 'Shares' }[String(m || 'equal').toLowerCase()] || 'Equal');

function expPreview(tr, grid, sheetMembers) {
  const trial = { currency: tr.currency, maxMembers: tr.maxMembers, shareId: tr.shareId, shareOwnerUid: tr.shareOwnerUid, days: structuredClone(tr.days), members: structuredClone(tr.members), expenses: structuredClone(tr.expenses) };
  return expImportRows(trial, grid, sheetMembers);
}

function expUndoToast(msg, snap) {
  const tr = trip(), el = $('#toast'); el.replaceChildren(document.createTextNode(t(msg) + ' '));
  const b = document.createElement('button'); b.type = 'button'; b.className = 'text-btn'; b.style.cssText = 'color:#fff;text-decoration:underline;padding:0 4px';
  b.textContent = t('Undo'); b.onclick = () => { Object.assign(tr, structuredClone(snap)); saveDb(); el.hidden = true; renderExpensesTab(); };
  el.append(b); el.hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => { el.hidden = true; }, 7000);
}
if (typeof window !== 'undefined') window.expUndoToast = expUndoToast;

function expApply(tr, grid, sheetMembers) {
  const snap = structuredClone({ days: tr.days, spots: tr.spots, members: tr.members, expenses: tr.expenses });
  let r;
  try { r = expImportRows(tr, grid, sheetMembers); } catch (e) { Object.assign(tr, structuredClone(snap)); throw e; }
  if (!r.added && !r.newMembers.length) { Object.assign(tr, structuredClone(snap)); throw Error(r.skipped ? 'Nothing new: those expenses are already in the trip.' : (r.problems[0] || 'No expenses found in the file.')); }
  saveDb(); closeSheet(); renderExpensesTab();
  expUndoToast(`${t('Imported')} ${r.added} ${t('expenses')}${r.newMembers.length ? ` · +${r.newMembers.length} ${t('members')}` : ''}${r.skipped ? ` · ${r.skipped} ${t('skipped')}` : ''}`, snap);
}

function expPreviewHtml(res, fallback) {
  const errs = res.rows.filter(x => x.status === 'error').length, shown = res.rows.slice(0, EXP_PREVIEW_ROWS);
  const sum = [
    `<b>${res.added}</b> ${t('new expenses')}`,
    res.newMembers.length ? `<b>+${res.newMembers.length}</b> ${t('new members')} (${esc(res.newMembers.join(', '))})` : '',
    res.skipped ? `<b>${res.skipped}</b> ${t('already there')}` : '',
    errs ? `<b>${errs}</b> ${t('rows with errors')}` : ''
  ].filter(Boolean).join(' · ');
  const items = shown.map(x => `<li class="csv-row is-${x.status}"><span class="q-t">${esc(x.date || '—')}</span><span class="q-m"><b class="user-text">${esc(x.text)}</b>${x.detail ? `<small>${esc(x.detail)}</small>` : ''}</span><span class="csv-st">${t(EXP_CSV_STATUS[x.status])}</span></li>`).join('');
  return `<h3 class="csv-h">${t('Preview')}</h3>
    ${fallback ? `<p class="field-hint csv-warn">${t('The file is not UTF-8; it was read as Big5. Check that the text looks right.')}</p>` : ''}
    <p class="csv-sum">${sum || t('No expenses found in the file.')}</p>
    ${res.problems.length && !errs ? `<p class="field-hint csv-warn">${res.problems.length} ${t('warnings')}: ${esc(res.problems.slice(0, 3).join(' · '))}${res.problems.length > 3 ? ' …' : ''}</p>` : ''}
    <ol class="csv-queue csv-rows">${items}</ol>
    ${res.rows.length > shown.length ? `<p class="field-hint">… +${res.rows.length - shown.length} ${t('more rows')}</p>` : ''}
    <div class="csv-top"><button type="button" class="primary" data-exp="confirm" ${res.added || res.newMembers.length ? '' : 'disabled'}>${t('Import')} ${res.added} ${t('expenses')}</button>
      <button type="button" data-exp="import">${t('Choose another file')}</button></div>`;
}

function expImportSheet(tr) {
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  if (typeof window.__tpOpenSmartExpenseImport === 'function') return window.__tpOpenSmartExpenseImport(tr);
  let pending = null;
  openSheet({
    title: t('Import expenses'), submit: null,
    body: `<ol class="csv-steps">
        <li><b>${t('Download the blank template')}</b><small>${t('An Excel file laid out like the Days template, with matching colours, dropdowns for Category, Who paid and How to split, and a dedicated Members & Info sheet.')}</small>
          <button type="button" class="primary" data-exp="xlsx-blank">${t('Download Excel / Sheets template')}</button></li>
        <li><b>${t('Import the filled-in file')}</b><small>${t('Choose the .xlsx (in Google Sheets: File → Download → Microsoft Excel) or a .csv. You see a preview before anything is saved.')}</small>
          <button type="button" data-exp="import">${t('Choose file')}</button></li></ol>
      <p class="field-hint"><button type="button" class="text-btn" data-exp="xlsx-sample">${t('Download sample Excel / Sheets template')}</button> ${t('shows filled-in sample expenses across categories and split types.')}</p>
      <p class="field-hint">${t('Columns')}: ${EXP_COLS_LABEL.join(' · ')}. ${t('Importing only adds; matching expenses already in the trip are skipped.')}</p>
      <div id="exp-preview"></div>`,
    onOpen: root => {
      const g = id => root.querySelector('#' + id);
      const show = (grid, members, fallback) => {
        try { const res = expPreview(tr, grid, members); pending = { grid, members }; g('exp-preview').innerHTML = expPreviewHtml(res, fallback); g('exp-preview').scrollIntoView({ block: 'nearest' }); }
        catch (e) { pending = null; g('exp-preview').innerHTML = `<p class="csv-warn">${esc(t(e.message))}</p>`; }
      };
      root.onclick = async e => {
        const b = e.target.closest('button'); if (!b) return;
        switch (b.dataset.exp) {
          case 'import': {
            if (window.__tpEnsureLegacyIo) await window.__tpEnsureLegacyIo();
            const f = await window.csvPickFile(); if (!f) break;
            try {
              if (/\.xlsx$/i.test(f.name)) { g('exp-preview').innerHTML = `<p class="field-hint">${t('Reading Excel…')}</p>`; const { grid, members } = await window.expXlsxReadFile(f); show(grid, members, false); break; }
              if (window.__tpEnsureLegacyIo) await window.__tpEnsureLegacyIo();
              const { text, fallback } = await window.csvReadFile(f), grid = window.csvParse(text); if (grid.length < 2) throw Error('The file has no expense rows.'); show(grid, [], fallback);
            } catch (err) { pending = null; g('exp-preview').innerHTML = `<p class="csv-warn">${esc(t(err.message))}</p>`; }
            break;
          }
          case 'confirm': try { expApply(tr, pending.grid, pending.members); } catch (err) { toast(err.message); } break;
          case 'xlsx-blank': if (window.__tpEnsureLegacyIo) await window.__tpEnsureLegacyIo(); window.expXlsxTemplateDownload(tr); break;
          case 'xlsx-sample': if (window.__tpEnsureLegacyIo) await window.__tpEnsureLegacyIo(); window.expXlsxTemplateDownload(tr, true); break;
        }
      };
    }
  });
}
