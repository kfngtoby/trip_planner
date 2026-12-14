'use strict';
/* Interactive Group & Per-Person Expense Engine:
   - Integer-cent accounting with largest-remainder allocation (zero rounding drift)
   - Gmail member identity mapping, Owner Member Cap (2–20), Whitelist & Historical-Safe Kick
   - Maker–Checker Owner Approval workflow (pending, pending_edit shadow diff, pending_delete, rejected w/ note)
   - Interactive Per-Person Lens + 3-Mode Visual Analytics (Per-Person Bars, SVG Category Donut, Daily Trend Bars)
   - Expandable Per-Bill Breakdown Cards with Synced Receipt Proof, HK "幾算" 100-unit FX & HKD PayMe/FPS Settle-Up */

function allocate(total, ids, weights) {
  const out = {};
  if (!ids.length || !Number.isFinite(total)) return out;
  const w = ids.map(id => Math.max(0, Math.round((Number(weights?.[id] ?? 1) || 0) * 100)));
  const W = w.reduce((a, b) => a + b, 0);
  if (!W) { ids.forEach(id => { out[id] = NaN; }); return out; }
  const parts = ids.map((id, i) => ({ id, i, base: Math.floor(total * w[i] / W), rem: (total * w[i]) % W }));
  let left = total - parts.reduce((n, p) => n + p.base, 0);
  [...parts].sort((a, b) => b.rem - a.rem || a.i - b.i).forEach(p => { if (left > 0 && p.rem > 0) { p.base++; left--; } });
  parts.forEach(p => { out[p.id] = p.base; });
  return out;
}
const equalShares = (total, ids) => allocate(total, ids);
const MODES = ['equal', 'exact', 'percent', 'shares'];

const CAT_PALETTE = {
  Accommodation: '#2a7fb8',
  Flights: '#6a4fc2',
  Transport: '#0e7490',
  Food: '#d9822b',
  Shopping: '#c2408f',
  Attractions: '#2f8a5b',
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
const expCatIcon = (cat, size = 17) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${EXP_CAT_ICONS[cat] || EXP_CAT_ICONS.Other}</svg>`;

const expApproved = e => typeof isApprovedExpense === 'function'
  ? isApprovedExpense(e)
  : (!e || !e.status || e.status === 'approved' || e.status === 'pending_edit' || e.status === 'pending_delete');
const setApproved = s => typeof isApprovedSettlement === 'function'
  ? isApprovedSettlement(s)
  : (!s || !s.status || s.status === 'approved');
const fmtCur = (cents, cur) => typeof fmtMoney === 'function' ? fmtMoney(cents, cur) : `${cur} ${money(Math.abs(cents))}`;
const signedCur = (cents, cur) => `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${fmtCur(Math.abs(cents), cur)}`;
const isZh = () => (typeof window !== 'undefined' && typeof window.language === 'string')
  ? window.language === 'zh'
  : (typeof language !== 'undefined' && language === 'zh');

function balances(tr) {
  const net = Object.fromEntries(tr.members.map(m => [m.id, 0]));
  for (const e of tr.expenses) {
    if (!expApproved(e)) continue;
    for (const [id, v] of Object.entries(e.paid || {})) net[id] = (net[id] || 0) + v;
    for (const [id, v] of Object.entries(e.owed || {})) net[id] = (net[id] || 0) - v;
  }
  for (const s of tr.settlements || []) {
    if (!setApproved(s)) continue;
    net[s.from] = (net[s.from] || 0) + s.amount;
    net[s.to] = (net[s.to] || 0) - s.amount;
  }
  return net;
}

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
      const cat = EXPENSE_CATS.includes(e.category) ? e.category : 'Other';
      byCat[cat] = (byCat[cat] || 0) + ow;
    }
    return {
      id: m.id,
      name: m.name,
      email: m.email || '',
      uid: m.uid || '',
      role: m.role || 'guest',
      initial: (m.name.trim()[0] || '?').toUpperCase(),
      net: net[m.id] || 0,
      paid,
      share,
      byCat
    };
  });
}

/* ---------- Interactive Expense Cockpit State ---------- */
const EXP_UI = {
  tripId: '',
  personLens: 'all',
  chartTab: 'person',     // 'person' | 'category' | 'day'
  personMetric: 'share',  // 'share' | 'paid'
  catFilter: '',
  dayFilter: '',
  statusFilter: 'all',    // 'all' | 'pending' | 'mine' | 'receipt'
  expandedId: ''
};

function ensureExpUiTrip(tr) {
  if (EXP_UI.tripId !== tr.id) {
    EXP_UI.tripId = tr.id;
    EXP_UI.personLens = 'all';
    EXP_UI.catFilter = '';
    EXP_UI.dayFilter = '';
    EXP_UI.statusFilter = 'all';
    EXP_UI.expandedId = '';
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
        e.approvedByUid = (typeof SYNC !== 'undefined' && SYNC.user?.uid) || 'owner';
        e.updatedAt = Date.now();
      }
      count++;
    }
  }
  for (const s of tr.settlements || []) {
    if (s.status === 'pending') {
      s.status = 'approved';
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

  // Non-owner deleting an already-approved expense must request Owner approval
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
        if (removed.receiptId && typeof helpers.deleteReceiptBlob === 'function') {
          helpers.deleteReceiptBlob(removed.receiptId).catch(() => {});
        }
      }
    );
  } else {
    toast('Deleted');
  }
};

/* ---------- 3-Mode Interactive Visual Graph Builders ---------- */
function buildPerPersonGraphHtml(tr, summaries, zh) {
  const maxVal = Math.max(1, ...summaries.map(m => EXP_UI.personMetric === 'share' ? m.share : Math.max(m.share, m.paid)));
  return `
    <div class="exp-chart-body">
      <div class="exp-chart-subbar">
        <small class="muted">${zh ? '點按成員長條檢視其個人帳單' : 'Tap any member bar to inspect personal bills'}</small>
        <div class="exp-mini-seg" role="group">
          <button type="button" data-pmetric="share" aria-pressed="${EXP_UI.personMetric === 'share'}">${zh ? '個人消費' : 'Consumed'}</button>
          <button type="button" data-pmetric="paid" aria-pressed="${EXP_UI.personMetric === 'paid'}">${zh ? '代墊 vs 消費' : 'Paid vs Share'}</button>
        </div>
      </div>
      <div class="exp-person-bars">
        ${summaries.map(m => {
          const selected = EXP_UI.personLens === m.id;
          const dimmed = EXP_UI.personLens !== 'all' && !selected;
          if (EXP_UI.personMetric === 'share') {
            const wPct = m.share > 0 ? Math.max(10, Math.round((m.share / maxVal) * 100)) : 0;
            return `
              <button type="button" class="exp-pbar-card ${selected ? 'is-selected' : ''} ${dimmed ? 'is-dimmed' : ''}" data-person-lens="${esc(m.id)}">
                <div class="exp-pbar-top">
                  <span class="exp-pbar-who"><b class="exp-ava">${esc(m.initial)}</b><span class="user-text">${esc(m.name)}</span></span>
                  <span class="exp-pbar-nums">
                    <strong>${fmtCur(m.share, tr.currency)}</strong>
                    <small class="${m.net > 0 ? 'positive' : m.net < 0 ? 'negative' : 'muted'}">${m.net > 0 ? (zh ? '應收 ' : '+') + fmtCur(m.net, tr.currency) : m.net < 0 ? (zh ? '應付 ' : '−') + fmtCur(m.net, tr.currency) : (zh ? '已平帳' : 'Settled')}</small>
                  </span>
                </div>
                <div class="exp-pbar-track">
                  <div class="exp-pbar-fill" style="width:${wPct}%">
                    ${EXPENSE_CATS.map(c => {
                      const seg = m.share > 0 ? (m.byCat[c] / m.share) * 100 : 0;
                      return seg > 0 ? `<i style="width:${seg.toFixed(2)}%;background:${CAT_PALETTE[c]}" title="${esc(t(c))}"></i>` : '';
                    }).join('')}
                  </div>
                </div>
              </button>`;
          }
          const paidPct = Math.round((m.paid / maxVal) * 100);
          const sharePct = Math.round((m.share / maxVal) * 100);
          return `
            <button type="button" class="exp-pbar-card ${selected ? 'is-selected' : ''} ${dimmed ? 'is-dimmed' : ''}" data-person-lens="${esc(m.id)}">
              <div class="exp-pbar-top">
                <span class="exp-pbar-who"><b class="exp-ava">${esc(m.initial)}</b><span class="user-text">${esc(m.name)}</span></span>
                <strong class="${m.net > 0 ? 'positive' : m.net < 0 ? 'negative' : 'muted'}">${m.net > 0 ? (zh ? '應收 ' : 'Gets ') + fmtCur(m.net, tr.currency) : m.net < 0 ? (zh ? '應付 ' : 'Owes ') + fmtCur(m.net, tr.currency) : (zh ? '已平帳' : 'Settled')}</strong>
              </div>
              <div class="exp-dual-lines">
                <div class="exp-dual-row"><span>${zh ? '實付' : 'Paid'}</span><div class="exp-pbar-track"><i style="width:${paidPct}%;background:var(--pos)"></i></div><b>${fmtCur(m.paid, tr.currency)}</b></div>
                <div class="exp-dual-row"><span>${zh ? '消費' : 'Share'}</span><div class="exp-pbar-track"><i style="width:${sharePct}%;background:var(--accent-vivid)"></i></div><b>${fmtCur(m.share, tr.currency)}</b></div>
              </div>
            </button>`;
        }).join('')}
      </div>
    </div>`;
}

function buildCategoryDonutHtml(tr, summaries, zh) {
  const activePerson = EXP_UI.personLens !== 'all' ? summaries.find(m => m.id === EXP_UI.personLens) : null;
  const totals = {};
  let grand = 0;
  for (const c of EXPENSE_CATS) {
    const val = activePerson
      ? (activePerson.byCat[c] || 0)
      : tr.expenses.reduce((n, e) => (expApproved(e) && (e.category || 'Other') === c) ? n + e.amount : n, 0);
    totals[c] = val;
    grand += val;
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
  const centerLabel = selCat ? t(selCat) : (activePerson ? activePerson.name : (zh ? '總消費' : 'Total'));
  const centerAmt = selCat ? totals[selCat] : grand;
  const centerPct = selCat && grand > 0
    ? `${Math.round((totals[selCat] / grand) * 100)}%`
    : (activePerson ? (zh ? '個人消費' : 'Personal') : `${fmtRingAmt(Math.round(grand / Math.max(1, tr.members.length)))}${zh ? '/人' : '/p'}`);

  const visibleCats = EXPENSE_CATS.filter(c => totals[c] > 0 || EXP_UI.catFilter === c);

  return `
    <div class="exp-donut-layout">
      <div class="exp-donut-wrap">
        <svg viewBox="0 0 120 120" class="exp-donut-svg" aria-label="${esc(t('Category'))}">
          <circle cx="60" cy="60" r="${R}" fill="none" stroke="var(--line)" stroke-width="11.5"></circle>
          ${arcs.map(a => `
            <circle cx="60" cy="60" r="${R}" fill="none"
              data-cat-filter="${esc(a.cat)}"
              class="exp-donut-arc"
              stroke="${CAT_PALETTE[a.cat]}"
              stroke-width="${selCat === a.cat ? 14 : 11.5}"
              stroke-dasharray="${Math.max(0, a.len - 1.5)} ${C}"
              stroke-dashoffset="${-a.offset}"
              opacity="${!selCat || selCat === a.cat ? '1' : '0.26'}"></circle>`).join('')}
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
              <span class="exp-cat-lbl"><i style="background:${CAT_PALETTE[c]}"></i>${esc(t(c))}</span>
              <b>${fmtCur(val, tr.currency)} <small>(${pct}%)</small></b>
            </button>`;
        }).join('')}
      </div>
    </div>`;
}

function buildDailyBarGraphHtml(tr, zh) {
  const activePid = EXP_UI.personLens !== 'all' ? EXP_UI.personLens : '';
  const cols = tr.days.map((d, idx) => {
    let approvedAmt = 0, pendingAmt = 0;
    for (const e of tr.expenses) {
      if (e.dayId !== d.id || e.status === 'rejected') continue;
      const val = activePid ? (e.owed?.[activePid] || 0) : e.amount;
      if (e.status === 'pending') pendingAmt += val;
      else approvedAmt += val;
    }
    return { id: d.id, label: `D${idx + 1}`, date: d.date, total: approvedAmt + pendingAmt, approvedAmt, pendingAmt };
  });
  const maxDay = Math.max(1, ...cols.map(c => c.total));
  const activeCols = cols.filter(c => c.total > 0);
  const avg = activeCols.length ? Math.round(activeCols.reduce((s, c) => s + c.total, 0) / activeCols.length) : 0;

  return `
    <div class="exp-chart-body">
      <div class="exp-chart-subbar">
        <small class="muted">${zh ? '點按日子柱狀圖篩選當日帳單' : 'Tap any day bar to filter bills below'}</small>
        <small class="muted">${zh ? '有消費日均' : 'Active-day avg'} <b>${fmtCur(avg, tr.currency)}</b></small>
      </div>
      <div class="exp-day-bars">
        ${cols.map(c => {
          const hPct = c.total > 0 ? Math.max(10, Math.round((c.total / maxDay) * 100)) : 3;
          const active = EXP_UI.dayFilter === c.id;
          const dimmed = EXP_UI.dayFilter && !active;
          const pendPct = c.total > 0 ? Math.round((c.pendingAmt / c.total) * 100) : 0;
          return `
            <button type="button" class="exp-dbar-col ${active ? 'is-selected' : ''} ${dimmed ? 'is-dimmed' : ''}" data-day-filter="${esc(c.id)}" title="${esc(c.label)} · ${fmtCur(c.total, tr.currency)}">
              <small class="exp-dbar-val">${c.total > 0 ? money(c.total, tr.currency) : '—'}</small>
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

/* ---------- Inline Expandable Per-Person Item Breakdown ---------- */
function buildExpandedExpenseHtml(tr, e, zh, ownerView) {
  const spot = e.spotId && tr.spots.find(s => s.id === e.spotId);
  const scale = e.orig ? (typeof fxUnitScale === 'function' ? fxUnitScale(e.orig.cur, tr.currency) : 1) : 1;
  const fxText = e.orig && e.orig.rate
    ? `${scale} ${e.orig.cur} = ${curSymbol(tr.currency)}${+(e.orig.rate * scale).toFixed(scale > 1 ? 2 : 4)}`
    : '';

  return `
    <div class="exp-expand-panel">
      <div class="exp-expand-head">
        <span>${zh ? '此帳單每人分擔與實付明細' : 'Per-person split & paid breakdown'}</span>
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
          return `
            <div class="exp-matrix-row ${excluded ? 'is-excluded' : ''} ${focused ? 'is-focused' : ''}">
              <div class="exp-matrix-top">
                <span class="exp-pbar-who">
                  <b class="exp-ava sm">${esc((m.name.trim()[0] || '?').toUpperCase())}</b>
                  <span class="user-text">${esc(m.name)}</span>
                  ${paid > 0 ? `<em class="exp-paid-pill">${zh ? '已付' : 'Paid'} ${fmtCur(paid, tr.currency)}</em>` : ''}
                </span>
                <b>${excluded ? (zh ? '無需分擔' : 'Excluded') : `${fmtCur(owed, tr.currency)} (${pct}%)`}</b>
              </div>
              ${!excluded ? `
                <div class="exp-matrix-bar-row">
                  <div class="exp-pbar-track"><i style="width:${pct}%;background:${CAT_PALETTE[e.category] || 'var(--accent)'}"></i></div>
                  <small class="${net > 0 ? 'positive' : net < 0 ? 'negative' : 'muted'}">${net === 0 ? fmtCur(0, tr.currency) : signedCur(net, tr.currency)}</small>
                </div>` : ''}
            </div>`;
        }).join('')}
      </div>

      ${e.status === 'pending_edit' && e.pendingPatch ? `
        <div class="exp-diff-alert">
          <strong>${zh ? '待批核修改對比（批核前正式結餘維持原金額）：' : 'Pending edit diff (official balance keeps original amount until approved):'}</strong>
          <span>${esc(L(e, 'name'))} (${fmtCur(e.amount, tr.currency)}) → ${esc(e.pendingPatch.name || L(e, 'name'))} (${fmtCur(e.pendingPatch.amount, tr.currency)})</span>
        </div>` : ''}

      ${e.status === 'pending_delete' ? `
        <div class="exp-diff-alert">
          <strong>${zh ? `成員 ${e.submittedBy || ''} 申請刪除此筆已批核開支` : `${e.submittedBy || 'A member'} requested deleting this approved expense`}</strong>
        </div>` : ''}

      ${e.note ? `<p class="exp-item-note user-text">${esc(e.note)}</p>` : ''}

      <div class="exp-expand-meta">
        ${spot ? `<a class="chip" href="#/trip/${esc(tr.id)}/map" data-focus-spot="${esc(spot.id)}">📍 <span class="user-text">${esc(L(spot, 'name'))}</span></a>` : '<span></span>'}
        ${e.submittedBy ? `<small class="muted">${zh ? '紀錄者：' : 'By '}${esc(e.submittedBy)}</small>` : ''}
      </div>

      <div class="exp-expand-actions">
        <div class="exp-act-left">
          ${e.receiptId ? `<button type="button" data-open-receipt="${esc(e.receiptId)}">${zh ? '查看收據相片' : 'Receipt proof'}</button>` : ''}
          <button type="button" data-edit-expense="${esc(e.id)}">${zh ? '編輯分帳' : 'Edit split'}</button>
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

/* ================= MAIN EXPENSES TAB ================= */
function renderExpensesTab() {
  const tr = trip();
  if (!tr) return;
  ensureExpUiTrip(tr);
  const zh = isZh();
  const ownerView = typeof isTripOwner === 'function' ? isTripOwner(tr) : true;
  const viewerMember = typeof currentViewerMember === 'function' ? currentViewerMember(tr) : tr.members[0];
  const viewerId = viewerMember?.id || tr.members[0]?.id || '';
  const summaries = memberSummary(tr);
  const mySummary = summaries.find(m => m.id === viewerId) || summaries[0] || { share: 0, paid: 0, net: 0, name: '' };
  const activePerson = EXP_UI.personLens !== 'all' ? summaries.find(m => m.id === EXP_UI.personLens) : null;

  // Foreign local-currency subtotal echo (if all foreign bills share one local currency like JPY)
  const foreignMap = new Map();
  for (const e of tr.expenses) {
    if (expApproved(e) && e.orig?.cur && e.orig.cur !== tr.currency && Number.isFinite(e.orig.amount)) {
      foreignMap.set(e.orig.cur, (foreignMap.get(e.orig.cur) || 0) + e.orig.amount);
    }
  }
  const foreignEcho = [...foreignMap.entries()].slice(0, 2).map(([c, amt]) => typeof fmtOrigAmount === 'function' ? fmtOrigAmount(amt, c) : `${c} ${Math.round(amt).toLocaleString()}`).join(' + ');

  const pendingExpenses = tr.expenses.filter(e => e.status === 'pending' || e.status === 'pending_edit' || e.status === 'pending_delete');
  const pendingSettlements = (tr.settlements || []).filter(s => s.status === 'pending');
  const totalPendingCount = pendingExpenses.length + pendingSettlements.length;

  // Cross-filter expenses by Person Lens + Graph Category + Graph Day + Utility Status
  const dayIdx = id => tr.days.findIndex(d => d.id === id);
  let filtered = [...tr.expenses].sort((a, b) => (dayIdx(b.dayId) - dayIdx(a.dayId)) || (b.created || 0) - (a.created || 0));
  if (activePerson) {
    filtered = filtered.filter(e => (e.owed?.[activePerson.id] || 0) > 0 || (e.paid?.[activePerson.id] || 0) > 0);
  }
  if (EXP_UI.catFilter) filtered = filtered.filter(e => (e.category || 'Other') === EXP_UI.catFilter);
  if (EXP_UI.dayFilter) filtered = filtered.filter(e => (e.dayId || '__unsched__') === EXP_UI.dayFilter);
  if (EXP_UI.statusFilter === 'pending') filtered = filtered.filter(e => e.status && e.status !== 'approved');
  else if (EXP_UI.statusFilter === 'mine') filtered = filtered.filter(e => (e.owed?.[viewerId] || 0) > 0 || (e.paid?.[viewerId] || 0) > 0);
  else if (EXP_UI.statusFilter === 'receipt') filtered = filtered.filter(e => Boolean(e.receiptId));

  // Group filtered items by Day
  const dayGroups = [];
  const seenDays = new Map();
  for (const e of filtered) {
    const key = dayIdx(e.dayId) >= 0 ? e.dayId : '__unsched__';
    if (!seenDays.has(key)) {
      const di = dayIdx(e.dayId);
      const dObj = di >= 0 ? tr.days[di] : null;
      const head = dObj
        ? `${zh ? `第 ${di + 1} 天` : `Day ${di + 1}`} · ${fmtDate(dObj.date, { weekday: 'short', day: 'numeric', month: 'short' })}${L(dObj, 'place') || L(dObj, 'title') ? ` · ${L(dObj, 'place') || L(dObj, 'title')}` : ''}`
        : (zh ? '未指定日子／行前預訂' : 'Pre-trip & unassigned date');
      const grp = { key, head, color: di >= 0 ? DAY_COLORS[di % DAY_COLORS.length] : '#64748b', items: [] };
      seenDays.set(key, grp);
      dayGroups.push(grp);
    }
    seenDays.get(key).items.push(e);
  }

  // Active filter echo chips
  const echoChips = [];
  if (activePerson) echoChips.push(['person', `${zh ? '成員' : 'Person'}: ${activePerson.name}`]);
  if (EXP_UI.catFilter) echoChips.push(['cat', t(EXP_UI.catFilter)]);
  if (EXP_UI.dayFilter) {
    const di = dayIdx(EXP_UI.dayFilter);
    echoChips.push(['day', di >= 0 ? (zh ? `第 ${di + 1} 天` : `Day ${di + 1}`) : (zh ? '未指定日子' : 'Unassigned')]);
  }

  const capMax = tr.maxMembers || Math.max(6, tr.members.length);
  const linkedCount = tr.members.filter(m => m.email || m.uid).length;
  const modeLabel = e => {
    const cnt = Object.values(e.owed || {}).filter(v => v > 0).length;
    const m = e.mode || 'equal';
    const base = t({ equal: 'Equal', exact: 'Exact', percent: 'Percent', shares: 'Shares' }[m] || 'Equal');
    return `${base} (${cnt})`;
  };

  $('#view').innerHTML = `
    <section class="spend">
      <div class="exp-lens-strip" role="tablist" aria-label="${zh ? '檢視視角' : 'Person lens'}">
        <button type="button" class="exp-lens-pill" data-person-lens="all" aria-pressed="${EXP_UI.personLens === 'all'}">
          ${zh ? `全團 (${tr.members.length})` : `All Group (${tr.members.length})`}
        </button>
        ${summaries.map(m => `
          <button type="button" class="exp-lens-pill" data-person-lens="${esc(m.id)}" aria-pressed="${EXP_UI.personLens === m.id}">
            <b class="exp-ava xs">${esc(m.initial)}</b>
            <span class="user-text">${esc(m.name)}${m.id === viewerId ? (zh ? ' (你)' : ' (You)') : ''}</span>
          </button>`).join('')}
      </div>

      ${!activePerson ? `
        <div class="spend-top">
          <span>
            <small>${zh ? '已批核全團總開支' : t('Spent')}</small>
            <b>${fmtCur(tripTotal(tr), tr.currency)}</b>
            <small class="exp-hero-sub">${foreignEcho ? `${esc(foreignEcho)} · ` : ''}${zh ? '你個人消費' : 'Your actual spend'} <strong>${fmtCur(mySummary.share, tr.currency)}</strong></small>
          </span>
          <div class="exp-hero-right">
            <small class="${mySummary.net > 0 ? 'positive' : mySummary.net < 0 ? 'negative' : ''}">
              ${mySummary.net > 0 ? (zh ? '你應收回' : 'You get back') : mySummary.net < 0 ? (zh ? '你應支付' : 'You owe') : (zh ? '你已平帳' : 'All settled')}
            </small>
            <strong class="exp-my-net ${mySummary.net > 0 ? 'positive' : mySummary.net < 0 ? 'negative' : ''}">${fmtCur(mySummary.net, tr.currency)}</strong>
            <button type="button" id="settle" ${tr.expenses.length || (tr.settlements || []).length ? '' : 'disabled'}>${t('Settle up')}</button>
          </div>
        </div>
      ` : `
        <div class="exp-personal-statement">
          <div class="exp-ps-head">
            <div>
              <strong class="user-text">${esc(activePerson.name)} · ${zh ? '個人消費總表' : 'Personal Statement'}</strong>
              <small>${esc(activePerson.email || (activePerson.role === 'owner' ? (zh ? '旅程建立者' : 'Trip Owner') : (zh ? '離線同行成員' : 'Offline guest')))}</small>
            </div>
            <button type="button" id="settle" ${tr.expenses.length ? '' : 'disabled'}>${t('Settle up')}</button>
          </div>
          <div class="exp-ps-grid">
            <div><small>${zh ? '個人實際消費' : 'Actual spend'}</small><b>${fmtCur(activePerson.share, tr.currency)}</b></div>
            <div><small>${zh ? '已代墊／實付' : 'Paid out'}</small><b>${fmtCur(activePerson.paid, tr.currency)}</b></div>
            <div><small>${activePerson.net >= 0 ? (zh ? '淨應收' : 'Gets back') : (zh ? '淨應付' : 'Owes')}</small><b class="${activePerson.net > 0 ? 'positive' : activePerson.net < 0 ? 'negative' : ''}">${fmtCur(activePerson.net, tr.currency)}</b></div>
          </div>
        </div>
      `}

      <div class="exp-hero-foot">
        <button type="button" id="members" class="exp-gov-pill">
          <span class="exp-dot-online"></span>
          <span>${zh ? `成員與人數上限 (${tr.members.length}/${capMax})` : `Gmail & Members (${tr.members.length}/${capMax})`}</span>
          ${linkedCount ? `<small>· ${linkedCount} Gmail</small>` : ''}
        </button>
        ${!tr._vaultId && typeof syncEnabled === 'function' && syncEnabled() ? `
          <button type="button" id="exp-share-btn" class="exp-gov-pill">${tr.shareId ? formatShareCode(tr.shareId) : t('Share trip')}</button>
        ` : ''}
      </div>
    </section>

    ${tr.expenses.length ? `
      <section class="exp-analytics-card">
        <div class="segment exp-chart-tabs" role="tablist">
          <button type="button" data-chart-tab="person" aria-pressed="${EXP_UI.chartTab === 'person'}">${zh ? '每人對比圖' : 'Per Person'}</button>
          <button type="button" data-chart-tab="category" aria-pressed="${EXP_UI.chartTab === 'category'}">${zh ? '類別圓環圖' : 'Category Ring'}</button>
          <button type="button" data-chart-tab="day" aria-pressed="${EXP_UI.chartTab === 'day'}">${zh ? '每日走勢圖' : 'Daily Trend'}</button>
        </div>
        ${EXP_UI.chartTab === 'person'
          ? buildPerPersonGraphHtml(tr, summaries, zh)
          : EXP_UI.chartTab === 'category'
            ? buildCategoryDonutHtml(tr, summaries, zh)
            : buildDailyBarGraphHtml(tr, zh)}
      </section>
    ` : ''}

    ${totalPendingCount > 0 ? `
      <section class="exp-approval-box">
        <div class="exp-approval-head">
          <div>
            <strong>${ownerView
              ? (zh ? `有 ${totalPendingCount} 項開支／找數等待你批核` : `${totalPendingCount} item(s) waiting for your approval`)
              : (zh ? `${totalPendingCount} 項提交等待建立者批核（暫不計入正式結餘）` : `${totalPendingCount} item(s) awaiting Owner approval`)}</strong>
          </div>
          <div class="exp-approval-btns">
            <button type="button" data-status-filter="${EXP_UI.statusFilter === 'pending' ? 'all' : 'pending'}">${EXP_UI.statusFilter === 'pending' ? (zh ? '顯示全部' : 'Show all') : (zh ? '只看待批核' : 'Filter pending')}</button>
            ${ownerView ? `<button type="button" class="primary" id="exp-approve-all">${zh ? '全部批核' : 'Approve all'}</button>` : ''}
          </div>
        </div>
      </section>
    ` : ''}

    <div class="exp-utility-bar">
      <div class="exp-filter-pills">
        ${[
          ['all', zh ? '全部' : 'All'],
          ['mine', zh ? '與我有關' : 'My stake'],
          ['pending', zh ? '待批核' : 'Pending'],
          ['receipt', zh ? '附收據' : 'Receipts']
        ].map(([k, lbl]) => `
          <button type="button" class="exp-fchip" data-status-filter="${k}" aria-pressed="${EXP_UI.statusFilter === k && (!echoChips.length || k !== 'all')}">${esc(lbl)}</button>
        `).join('')}
        ${echoChips.map(([type, lbl]) => `
          <button type="button" class="exp-fchip is-active-echo" data-clear-echo="${type}">${esc(lbl)} ✕</button>
        `).join('')}
      </div>
      <button type="button" class="exp-io-btn" id="exp-io-open">Excel / CSV</button>
    </div>

    ${dayGroups.length ? `<div class="exp-groups">${dayGroups.map(g => {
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
          <ul class="exp-list">
            ${g.items.map(e => {
              const isOpen = EXP_UI.expandedId === e.id;
              const payers = Object.entries(e.paid || {}).filter(([, v]) => v > 0).map(([id]) => memberName(tr, id)).join(' + ');
              const focusId = activePerson ? activePerson.id : viewerId;
              const fPaid = e.paid?.[focusId] || 0;
              const fOwed = e.owed?.[focusId] || 0;
              const fNet = fPaid - fOwed;

              let stakeTxt = zh ? '無需分擔' : 'Not involved';
              let stakeCls = 'muted';
              if (e.status === 'pending') { stakeTxt = zh ? `待批核 · 分擔 ${fmtCur(fOwed, tr.currency)}` : `Pending · Share ${fmtCur(fOwed, tr.currency)}`; stakeCls = 'warn-txt'; }
              else if (e.status === 'pending_edit') { stakeTxt = zh ? '修改待批核' : 'Edit pending'; stakeCls = 'warn-txt'; }
              else if (e.status === 'pending_delete') { stakeTxt = zh ? '刪除待批核' : 'Delete pending'; stakeCls = 'negative'; }
              else if (e.status === 'rejected') { stakeTxt = zh ? '已退回修改' : 'Needs fix'; stakeCls = 'negative'; }
              else if (activePerson) { stakeTxt = fOwed > 0 ? `${zh ? '個人分擔' : 'Share'} ${fmtCur(fOwed, tr.currency)}` : (zh ? '無需分擔' : 'Excluded'); stakeCls = fOwed > 0 ? '' : 'muted'; }
              else if (fNet > 0) { stakeTxt = `${zh ? '你代墊' : 'You lent'} ${fmtCur(fNet, tr.currency)}`; stakeCls = 'positive'; }
              else if (fNet < 0) { stakeTxt = `${zh ? '你應付' : 'You owe'} ${fmtCur(-fNet, tr.currency)}`; stakeCls = 'negative'; }

              return `
                <li class="exp-item-card ${isOpen ? 'is-expanded' : ''} ${e.status && e.status !== 'approved' ? 'has-status-' + esc(e.status) : ''}">
                  <div class="exp-row" data-exp-id="${esc(e.id)}" data-toggle-exp="${esc(e.id)}" role="button" tabindex="0" aria-expanded="${isOpen}">
                    <span class="exp-cat-tile" style="--c:${CAT_PALETTE[e.category] || '#64748b'}">
                      ${expCatIcon(e.category, 18)}
                    </span>
                    <span class="exp-text">
                      <strong class="user-text">${esc(L(e, 'name'))}</strong>
                      <small><span class="user-text">${esc(payers)}</span> ${t('paid')} · ${esc(modeLabel(e))}</small>
                      <span class="exp-part-row">
                        ${tr.members.slice(0, 8).map(m => {
                          const inc = (e.owed?.[m.id] || 0) > 0;
                          return `<i class="exp-mini-ava ${inc ? 'is-in' : 'is-out'}" title="${esc(m.name)}">${esc((m.name.trim()[0] || '?').toUpperCase())}</i>`;
                        }).join('')}
                        ${e.receiptId ? `<span class="exp-thumb-slot" data-receipt-thumb></span>` : ''}
                      </span>
                      ${e.rejectNote ? `<small class="negative">⚠ ${esc(e.rejectNote)}</small>` : ''}
                    </span>
                    <span class="exp-amt-col">
                      <b>${fmtCur(e.amount, tr.currency)}</b>
                      ${e.orig ? `<small class="orig">${esc(typeof fmtOrigAmount === 'function' ? fmtOrigAmount(e.orig.amount, e.orig.cur) : `${e.orig.cur} ${e.orig.amount}`)}</small>` : ''}
                      <small class="exp-stake ${stakeCls}">${esc(stakeTxt)}</small>
                    </span>
                    <button type="button" class="icon-btn exp-quick-edit" data-edit-expense="${esc(e.id)}" aria-label="${t('Edit expense')}" title="${t('Edit expense')}">✎</button>
                  </div>
                  ${isOpen ? buildExpandedExpenseHtml(tr, e, zh, ownerView) : ''}
                </li>`;
            }).join('')}
          </ul>
        </section>`;
    }).join('')}</div>`
    : `<p class="empty">${tr.expenses.length ? (zh ? '沒有符合目前篩選條件的開支項目' : 'No expenses match the active filters.') : t('No expenses')}</p>`}

    <div class="bottom-action above-tabs tp-thumb-dock">
      <button type="button" class="tp-scan-pill" id="tp-quick-scan">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M4 16v2a2 2 0 0 0 2 2h2M16 20h2a2 2 0 0 0 2-2v-2"/><path d="M7 12h10"/></svg>
        <span>${zh ? '掃描' : 'Scan'}</span>
      </button>
      <button type="button" class="primary wide" id="add-expense">${t('Add expense')}</button>
    </div>`;

  $('#add-expense').onclick = () => expenseForm();
  $('#tp-quick-scan').onclick = () => {
    if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
    expenseForm();
    setTimeout(() => document.getElementById('rc-file')?.click(), 60);
  };
  $('#members').onclick = membersSheet;
  $('#settle').onclick = settleSheet;
  $('#exp-share-btn')?.addEventListener('click', () => { if (typeof shareTripSheet === 'function') shareTripSheet(tr.id); });
  $('#exp-approve-all')?.addEventListener('click', () => approveAllPending(tr));
  $('#exp-io-open')?.addEventListener('click', () => expIoMenuSheet(tr));

  $('#view').onclick = ev => {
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
      renderExpensesTab();
      return;
    }
    const dayF = ev.target.closest('[data-day-filter]');
    if (dayF) {
      const d = dayF.dataset.dayFilter;
      EXP_UI.dayFilter = EXP_UI.dayFilter === d ? '' : d;
      renderExpensesTab();
      return;
    }
    const stF = ev.target.closest('[data-status-filter]');
    if (stF) {
      const next = stF.dataset.statusFilter;
      EXP_UI.statusFilter = next;
      if (next === 'all') { EXP_UI.personLens = 'all'; EXP_UI.catFilter = ''; EXP_UI.dayFilter = ''; }
      renderExpensesTab();
      return;
    }
    const clr = ev.target.closest('[data-clear-echo]');
    if (clr) {
      const k = clr.dataset.clearEcho;
      if (k === 'person') EXP_UI.personLens = 'all';
      if (k === 'cat') EXP_UI.catFilter = '';
      if (k === 'day') EXP_UI.dayFilter = '';
      renderExpensesTab();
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

function receiptScanHtml() {
  const zh = isZh();
  return `<div class="scan-box">
    <div class="exp-scan-bar">
      <label class="btn scan-btn">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M4 16v2a2 2 0 0 0 2 2h2M16 20h2a2 2 0 0 0 2-2v-2"/><path d="M7 12h10"/></svg>
        <span>${zh ? '掃描或附加收據相片 / PDF' : 'Scan or attach receipt'}</span>
        <input id="rc-file" type="file" accept="image/*,application/pdf,.pdf" multiple>
      </label>
      <select id="rc-lang" class="sr-only" aria-hidden="true" tabindex="-1"><option value="auto">auto</option></select>
      <small class="muted exp-scan-hint">${zh ? '自動辨識金額並跨手機同步收據' : 'Auto-reads total & syncs proof'}</small>
    </div>
    <div id="rc-bar"><i></i></div>
    <p id="rc-status" class="muted" role="status"></p>
    <div id="rc-view" class="rc-view" hidden>
      <div class="rc-zoom" id="rc-zoom-box"><div class="rc-stage" id="rc-stage"><img id="rc-img" alt="${t('Receipt photo')}" draggable="false"><div class="rc-marks" id="rc-marks"></div></div></div>
      <div class="rc-tools"><p id="rc-picked" class="rc-picked"></p><button type="button" id="rc-zoom" class="rc-zoom-btn" aria-pressed="false">${t('Zoom')}</button></div>
    </div>
  </div>`;
}

/* ---------- Add / Edit Expense Sheet (Baseline-Aligned, HK 100-unit FX & Live Echoing) ---------- */
function expenseForm(id) {
  const tr = trip();
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  if (typeof SYNC !== 'undefined' && tr.shareId && tr.shareMode === 'view' && typeof isTripOwner === 'function' && !isTripOwner(tr)) {
    return toast('Read-only shared trip.');
  }
  const zh = isZh();
  const requireApproval = typeof needsExpenseApproval === 'function' && needsExpenseApproval(tr);
  const rawExp = id && tr.expenses.find(x => x.id === id);
  // If editing an expense that already has a pendingPatch, prefill from the pendingPatch
  const e = rawExp && rawExp.pendingPatch ? { ...rawExp, ...rawExp.pendingPatch, id: rawExp.id } : rawExp;

  const defaultMember = (typeof currentViewerMember === 'function' ? currentViewerMember(tr) : tr.members[0]) || tr.members[0];
  const payers = e ? Object.keys(e.paid).filter(k => e.paid[k] > 0) : [defaultMember?.id];
  const draft = {
    multiple: payers.length > 1,
    payer: payers[0] || defaultMember?.id,
    payers: new Set(payers.filter(Boolean)),
    paid: Object.fromEntries(Object.entries(e?.paid || {}).map(([k, v]) => [k, (v / 100).toFixed(2)])),
    included: new Set(e ? Object.keys(e.owed).filter(k => e.owed[k] > 0) : tr.members.map(m => m.id)),
    mode: e?.mode || 'equal',
    weights: Object.fromEntries(Object.entries(e?.weights || {}).map(([k, v]) => [k, String(v)])),
    owed: Object.fromEntries(Object.entries(e?.owed || {}).map(([k, v]) => [k, (v / 100).toFixed(2)]))
  };
  const today = tr.days.find(d => d.date === todayIso());
  const defDay = e ? e.dayId : (EXP_UI.dayFilter && EXP_UI.dayFilter !== '__unsched__' ? EXP_UI.dayFilter : (today?.id || tr.days[0]?.id || ''));
  const billCur = e?.orig?.cur || (!e && tr.lastBillCur) || tr.currency;

  window.__tpPendingReceiptId = null;
  window.__tpPendingReceiptBlob = null;

  openSheet({
    title: t(rawExp ? 'Edit expense' : 'Add expense'),
    submit: t('Save'),
    body: `
      ${receiptScanHtml()}
      <div class="amount-row exp-aligned-amount">
        <label><span>${t('Bill currency')}</span><select name="billCur">${fxOptions(billCur, tr.currency)}</select></label>
        <label><span>${t('Amount')}</span><input name="billAmount" class="exp-num-right" type="number" min="0" max="9999999999" step="${fxDecimals(billCur) === 0 ? 1 : '.01'}" inputmode="decimal" required value="${e ? (e.orig ? e.orig.amount : +(e.amount / 100).toFixed(curDecimals(tr.currency))) : ''}" placeholder="${fxDecimals(billCur) === 0 ? '0' : '0.00'}"></label>
      </div>
      <input type="hidden" name="amount" value="${e ? (e.amount / 100).toFixed(2) : ''}">
      <div class="fx-row" id="fx-row" hidden>
        <div class="fx-grid">
          <label><span>${t('Converted amount')} (<b>${esc(tr.currency)}</b>)</span><output id="fx-cur" class="fx-out" aria-live="polite">—</output></label>
          <label><span id="fx-scale-title">${zh ? '香港常用匯率' : 'Exchange rate'} · <b id="fx-label"></b></span>
            <input id="fx-scaled-in" class="exp-num-right" type="number" min="0" step="any" inputmode="decimal" aria-label="${esc(t('Exchange rate'))}">
            <input type="hidden" name="fxRate" value="">
          </label>
        </div>
        <div class="fx-foot"><small id="fx-note" class="muted" role="status"></small>
          <button type="button" class="text-btn" id="fx-refresh">↻ ${t('Live rate')}</button></div>
      </div>

      <label class="full"><span>${t('Title')}</span><input name="name" required maxlength="160" placeholder="${zh ? '例如：倉敷拉麵晚餐' : 'e.g. Kurashiki Ramen Dinner'}" value="${esc(e ? L(e, 'name') : '')}"></label>

      <div class="pair exp-keep-2col">
        <label>${t('Category')}<select name="category">${EXPENSE_CATS.map(c => `<option value="${c}" ${c === (e?.category || EXP_UI.catFilter || 'Food') ? 'selected' : ''}>${esc(t(c))}</option>`).join('')}</select></label>
        <label>${t('Day')}<select name="dayId"><option value="">${zh ? '行前／未指定' : 'Unassigned'}</option>${tr.days.map((d, i) => `<option value="${esc(d.id)}" ${d.id === defDay ? 'selected' : ''}>${zh ? `第 ${i + 1} 天` : `Day ${i + 1}`} · ${esc(fmtDate(d.date, { day: 'numeric', month: 'short' }))}</option>`).join('')}</select></label>
      </div>

      <div class="pair exp-keep-2col">
        <label>${zh ? '備註（選填）' : 'Note (optional)'}<input name="note" maxlength="200" placeholder="${zh ? '例如：不含酒精／免稅袋 #2' : 'e.g. Excludes alcohol'}" value="${esc(e?.note || '')}"></label>
        <label>${zh ? '關聯行程地點（選填）' : 'Linked place (optional)'}
          <select name="spotId"><option value="">—</option>${tr.spots.filter(s => !s.backup).map(s => `<option value="${esc(s.id)}" ${s.id === (e?.spotId || '') ? 'selected' : ''}>${esc(L(s, 'name'))}</option>`).join('')}</select>
        </label>
      </div>

      <section class="split">
        <div class="split-head">
          <h3>${t('Paid by')}</h3>
          <button type="button" class="exp-multi-pill" id="multi-btn" aria-pressed="${draft.multiple}">${zh ? '多人代墊' : t('Multiple')}</button>
        </div>
        <div id="paid-pills" class="pills"></div>
        <div id="paid-rows"></div>
        <output id="paid-total"></output>
      </section>

      <section class="split">
        <div class="split-head">
          <h3>${zh ? '每人分擔明細' : t('Split between')}</h3>
          <button type="button" class="text-btn exp-sel-all" id="exp-select-all">${zh ? `全選 (${tr.members.length})` : `Select all (${tr.members.length})`}</button>
        </div>
        <div class="segment exp-full-seg">${MODES.map(m => `<button type="button" data-mode="${m}">${t({ equal: 'Equal', exact: 'Exact', percent: 'Percent', shares: 'Shares' }[m])}</button>`).join('')}</div>
        <div id="owed-rows" class="exp-member-splits"></div>
        <output id="owed-total" class="exp-balance-echo"></output>
      </section>

      ${rawExp ? `<button type="button" class="danger wide" id="del-exp">${requireApproval && expApproved(rawExp) ? (zh ? '申請刪除此筆開支（須經建立者批核）' : 'Request deletion (needs Owner approval)') : t('Delete expense')}</button>` : ''}`,
    onOpen: root => {
      const submitBtn = document.getElementById('sheet-submit');
      const total = () => toCents(root.querySelector('[name=amount]').value);
      const q = s => root.querySelector(s);
      const curSel = q('[name=billCur]'), billIn = q('[name=billAmount]'), scaledIn = q('#fx-scaled-in'), rateHidden = q('[name=fxRate]'), hidden = q('[name=amount]');
      let fxDate = e?.orig?.date || '', fxManual = !!e?.orig?.manual, fxSeq = 0;
      const foreign = () => curSel.value !== tr.currency;
      const unitScale = () => typeof fxUnitScale === 'function' ? fxUnitScale(curSel.value, tr.currency) : 1;

      const shares = () => {
        const ids = tr.members.filter(m => draft.included.has(m.id)).map(m => m.id);
        if (draft.mode === 'exact') return Object.fromEntries(ids.map(id => [id, toCents(draft.owed[id] || '0')]));
        if (draft.mode === 'equal') return equalShares(total(), ids);
        return allocate(total(), ids, Object.fromEntries(ids.map(id => [id, draft.weights[id] ?? (draft.mode === 'shares' ? 1 : 0)])));
      };

      const updateSubmitEcho = (T, sh) => {
        if (!submitBtn) return;
        const baseVerb = requireApproval
          ? (zh ? '提交予建立者批核' : 'Submit for Owner approval')
          : (zh ? '儲存開支' : t('Save'));
        if (!Number.isFinite(T) || T <= 0) {
          submitBtn.textContent = baseVerb;
          return;
        }
        const cnt = Math.max(1, draft.included.size);
        const perPerson = draft.mode === 'equal' && cnt > 1
          ? ` (${fmtCur(Math.round(T / cnt), tr.currency)}${zh ? '/人' : '/p'})`
          : '';
        submitBtn.textContent = `${baseVerb} · ${fmtCur(T, tr.currency)}${perPerson}`;
      };

      const outputs = () => {
        const T = total(), sh = shares();
        root.querySelectorAll('[data-share-out]').forEach(el => {
          const mid = el.dataset.shareOut;
          const v = sh[mid];
          const pct = Number.isFinite(T) && T > 0 && Number.isFinite(v) ? Math.round((v / T) * 100) : 0;
          el.textContent = Number.isFinite(v) ? `${fmtCur(v, tr.currency)} (${pct}%)` : '—';
          const bar = root.querySelector(`[data-share-bar="${mid}"]`);
          if (bar) bar.style.width = `${Math.min(100, Math.max(0, pct))}%`;
        });

        const paidSum = [...draft.payers].reduce((n, mid) => n + (toCents(draft.paid[mid] || '0') || 0), 0);
        const owedSum = Object.values(sh).reduce((n, v) => n + (v || 0), 0);
        root.querySelector('#paid-total').innerHTML = draft.multiple && Number.isFinite(T)
          ? `<span class="${paidSum !== T ? 'negative' : 'positive'}">${fmtCur(paidSum, tr.currency)} / ${fmtCur(T, tr.currency)}</span>`
          : '';

        const wsum = [...draft.included].reduce((n, mid) => n + (Number(draft.weights[mid]) || 0), 0);
        if (draft.mode === 'exact') {
          const rem = (Number.isFinite(T) ? T : 0) - owedSum;
          root.querySelector('#owed-total').innerHTML = rem === 0 && Number.isFinite(T) && T > 0
            ? `<span class="positive">${zh ? '✓ 金額已平衡 · 尚餘 ' : '✓ Balanced · '}${fmtCur(0, tr.currency)}</span>`
            : `<span class="negative">${zh ? '尚待分配差額：' : 'Remaining to allocate: '}${signedCur(rem, tr.currency)}</span>`;
        } else if (draft.mode === 'percent') {
          const ok = Math.abs(wsum - 100) <= 0.01;
          root.querySelector('#owed-total').innerHTML = `<span class="${ok ? 'positive' : 'negative'}">${+wsum.toFixed(2)}% / 100%</span>`;
        } else {
          root.querySelector('#owed-total').innerHTML = Number.isFinite(T) && T > 0
            ? `<span class="positive">${zh ? `✓ ${draft.included.size} 人分擔 · 合共 ${fmtCur(T, tr.currency)}` : `✓ Split across ${draft.included.size} · ${fmtCur(T, tr.currency)}`}</span>`
            : '';
        }
        updateSubmitEcho(T, sh);
      };

      const syncAmount = () => {
        const sc = unitScale();
        const scaledVal = parseFloat(scaledIn.value);
        const rawRate = foreign() ? (scaledVal > 0 ? scaledVal / sc : NaN) : 1;
        rateHidden.value = Number.isFinite(rawRate) && foreign() ? String(rawRate) : '';
        const bill = parseFloat(billIn.value), c = fxToCents(bill, rawRate);
        hidden.value = Number.isFinite(c) ? (c / 100).toFixed(2) : '';
        q('#fx-cur').textContent = foreign() && Number.isFinite(c) ? fmtCur(c, tr.currency) : '—';
        outputs();
      };

      const setRawRateIntoScaled = (rawRate) => {
        const sc = unitScale();
        if (rawRate > 0) {
          scaledIn.value = +((rawRate * sc).toPrecision(sc > 1 ? 4 : 6));
          rateHidden.value = String(rawRate);
        } else {
          scaledIn.value = '';
          rateHidden.value = '';
        }
      };

      const setNote = txt => { q('#fx-note').textContent = txt; };
      const loadRate = async forceLive => {
        const from = curSel.value, my = ++fxSeq;
        if (from === tr.currency) return;
        const last = fxLast(from, tr.currency);
        if (!forceLive && !fxManual && !scaledIn.value && last) {
          setRawRateIntoScaled(last.rate);
          fxDate = last.date;
          syncAmount();
        }
        setNote(t(fxInfo(from)?.[3] ? 'Fetching today’s rate…' : 'No live rate for this currency, enter it.'));
        const live = (forceLive || !fxManual) ? await fxLive(from, tr.currency) : null;
        if (my !== fxSeq) return;
        if (live) {
          setRawRateIntoScaled(live.rate);
          fxDate = live.date;
          fxManual = false;
          setNote(`${t('Live rate')}${live.date ? ` · ${live.date}` : ''}`);
        } else if (scaledIn.value) {
          setNote(fxManual ? t('Your rate') : (last ? (zh ? `離線・上次匯率${last.date ? ' ' + last.date : ''}` : `Offline · last rate${last.date ? ' ' + last.date : ''}`) : t('Check the rate')));
        } else {
          setNote(t('Enter the exchange rate.'));
        }
        syncAmount();
      };

      const onCurrency = () => {
        const f = foreign(), c = curSel.value, sc = unitScale();
        q('#fx-row').hidden = !f;
        billIn.step = fxDecimals(c) === 0 ? 1 : '.01';
        billIn.placeholder = fxDecimals(c) === 0 ? '0' : '0.00';
        if (f) {
          q('#fx-label').textContent = `${sc} ${c} = ${curSymbol(tr.currency).trim()}`;
          const keep = e?.orig && e.orig.cur === c && !scaledIn.dataset.touched;
          const initRate = keep ? e.orig.rate : (fxLast(c, tr.currency)?.rate || 0);
          setRawRateIntoScaled(initRate);
          fxManual = keep ? !!e.orig.manual : false;
          if (keep) {
            setNote(fxManual ? t('Your rate') : (zh ? `已儲存匯率${e.orig.date ? ' · ' + e.orig.date : ''}` : `Saved rate${e.orig.date ? ' · ' + e.orig.date : ''}`));
            syncAmount();
          } else loadRate(false);
        } else {
          fxSeq++;
          syncAmount();
        }
      };

      curSel.onchange = () => { scaledIn.dataset.touched = '1'; onCurrency(); };
      billIn.addEventListener('input', syncAmount);
      scaledIn.addEventListener('input', () => {
        fxManual = true;
        scaledIn.dataset.touched = '1';
        const v = parseFloat(scaledIn.value) / unitScale();
        if (v > 0) fxSave(curSel.value, tr.currency, v, fxDate, true);
        setNote(t('Your rate'));
        syncAmount();
      });
      q('#fx-refresh').onclick = () => loadRate(true);

      const render = () => {
        q('#multi-btn').setAttribute('aria-pressed', String(draft.multiple));
        q('#paid-pills').innerHTML = tr.members.map(m => {
          const on = draft.multiple ? draft.payers.has(m.id) : draft.payer === m.id;
          return `<button type="button" data-pay="${esc(m.id)}" aria-pressed="${on}" class="user-text">${esc(m.name)}${on ? ' ✓' : ''}</button>`;
        }).join('');
        q('#paid-rows').innerHTML = draft.multiple
          ? tr.members.filter(m => draft.payers.has(m.id)).map(m => `<label class="amt-row"><span class="user-text">${esc(m.name)}</span><input class="exp-num-right" data-paid="${esc(m.id)}" type="number" min="0" step=".01" inputmode="decimal" value="${esc(draft.paid[m.id] || '')}" aria-label="${esc(t('Paid amount'))}"></label>`).join('')
          : '';

        q('#owed-rows').innerHTML = tr.members.map(m => {
          const inc = draft.included.has(m.id);
          let rightCtrl = `<b class="exp-split-out" data-share-out="${esc(m.id)}">—</b>`;
          if (inc && draft.mode === 'exact') {
            rightCtrl = `<input class="exp-num-right exp-split-in" data-owed="${esc(m.id)}" type="number" min="0" step=".01" inputmode="decimal" value="${esc(draft.owed[m.id] || '')}" aria-label="${esc(t('Share amount'))}">`;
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

      root.onclick = ev => {
        if (ev.target.closest('#multi-btn')) {
          draft.multiple = !draft.multiple;
          if (draft.multiple) {
            draft.payers.add(draft.payer);
            if (!Object.keys(draft.paid).length && total() > 0) draft.paid[draft.payer] = (total() / 100).toFixed(2);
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
            const eq = equalShares(total(), tr.members.filter(m => draft.included.has(m.id)).map(m => m.id));
            for (const [k, v] of Object.entries(eq)) if (!draft.owed[k] && Number.isFinite(v)) draft.owed[k] = (v / 100).toFixed(2);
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
      root._total = total;
      root._fxDate = () => fxDate;
      root._fxManual = () => fxManual;
      window.initReceiptScan?.(root, tr);
      render();
      onCurrency();
      if (!rawExp) billIn.focus();
    },
    onSubmit: f => {
      const root = $('#sheet-body'), T = root._total();
      const foreignRateMissing = () => f.get('billCur') !== tr.currency && !(parseFloat(f.get('fxRate')) > 0);
      if (!Number.isFinite(T) || T <= 0) return sheetError(foreignRateMissing() ? 'Enter the exchange rate.' : 'Enter a positive amount.');
      const name = f.get('name').trim();
      if (!name) return sheetError('A name is required.');
      const paid = draft.multiple ? Object.fromEntries([...draft.payers].map(mid => [mid, toCents(draft.paid[mid] || '0')])) : { [draft.payer]: T };
      const owed = root._shares();
      if (draft.mode === 'percent') {
        const ws = [...draft.included].reduce((n, mid) => n + (Number(draft.weights[mid]) || 0), 0);
        if (Math.abs(ws - 100) > 0.01) return sheetError('Percentages must add up to 100.');
      }
      if ((draft.mode === 'percent' || draft.mode === 'shares') && Object.values(owed).some(v => !Number.isFinite(v))) {
        return sheetError('Enter a value for at least one member.');
      }
      if (!Object.keys(owed).length || !Object.keys(paid).length || !draft.payer) return sheetError('Select at least one member.');
      for (const v of [paid, owed]) {
        if (Object.values(v).some(x => !Number.isFinite(x) || x < 0) || Object.values(v).reduce((n, x) => n + x, 0) !== T) {
          return sheetError('Member amounts must match the expense total.');
        }
      }

      const cur = f.get('billCur');
      const rec = {
        amount: T,
        category: f.get('category'),
        dayId: f.get('dayId'),
        note: String(f.get('note') || '').trim().slice(0, 200),
        spotId: String(f.get('spotId') || ''),
        paid,
        owed,
        mode: draft.mode,
        updatedAt: Date.now()
      };
      if (cur !== tr.currency) rec.orig = { amount: parseFloat(f.get('billAmount')), cur, rate: parseFloat(f.get('fxRate')), date: root._fxDate(), manual: root._fxManual() };
      tr.lastBillCur = cur;
      if (draft.mode === 'percent' || draft.mode === 'shares') {
        rec.weights = Object.fromEntries(Object.keys(owed).map(mid => [mid, Number(draft.weights[mid] ?? 1)]));
      }

      const actor = actorTag();
      let savedExp;

      if (rawExp) {
        // Non-owner editing an already-approved bill: protect approved balance via pendingPatch shadow diff!
        if (requireApproval && expApproved(rawExp)) {
          rawExp.status = 'pending_edit';
          rawExp.pendingPatch = { name, ...rec };
          if (window.__tpPendingReceiptId) {
            rawExp.receiptId = window.__tpPendingReceiptId;
            window.__tpPendingReceiptId = null;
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

      saveDb();
      closeSheet();
      renderExpensesTab();
      toast(requireApproval ? (zh ? '已提交予建立者批核' : 'Submitted for Owner approval') : 'Saved');
      if (typeof window.__tpOnExpenseSaved === 'function') window.__tpOnExpenseSaved(savedExp, !rawExp);
      if (!rawExp && typeof window.rcContinue === 'function') window.rcContinue();
    }
  });
}

/* ---------- Gmail Members & Owner Capacity Governance Sheet ---------- */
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

function membersSheet() {
  const tr = trip();
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  const zh = isZh();
  const ownerView = typeof isTripOwner === 'function' ? isTripOwner(tr) : true;
  const capMax = tr.maxMembers || Math.max(6, tr.members.length);

  openSheet({
    title: zh ? '成員名單、Gmail 綁定與人數上限' : 'Gmail Members & Capacity',
    submit: null,
    body: `
      <div class="split exp-gov-box">
        <div class="exp-cap-row">
          <div>
            <strong>${zh ? '旅程人數上限' : 'Member capacity'}</strong>
            <small class="muted">${zh ? '同時計算 Gmail 成員及離線親友（上限 2–20）' : 'Counts Gmail members & offline guests (2–20)'}</small>
          </div>
          <div class="exp-stepper">
            <button type="button" id="mem-cap-dec" ${!ownerView || capMax <= Math.max(2, tr.members.length) ? 'disabled' : ''}>−</button>
            <b>${tr.members.length} / ${capMax}</b>
            <button type="button" id="mem-cap-inc" ${!ownerView || capMax >= 20 ? 'disabled' : ''}>+</button>
          </div>
        </div>
        ${tr.shareId ? `
          <label class="exp-toggle-row">
            <span>${zh ? '鎖定邀請連結（暫停新成員加入）' : 'Lock new joins via invite link'}</span>
            <input type="checkbox" id="mem-lock-join" ${tr.joinLocked ? 'checked' : ''} ${!ownerView ? 'disabled' : ''}>
          </label>
          <label class="exp-toggle-row">
            <span>${zh ? '僅限已預留 Gmail 白名單帳戶加入' : 'Restrict joins to whitelisted Gmail addresses only'}</span>
            <input type="checkbox" id="mem-whitelist-only" ${tr.whitelistOnly ? 'checked' : ''} ${!ownerView ? 'disabled' : ''}>
          </label>
        ` : ''}
      </div>

      <ul class="exp-roster-list">
        ${tr.members.map(m => {
          const roleBadge = m.role === 'owner'
            ? (zh ? '建立者' : 'Owner')
            : m.uid
              ? (zh ? '已綁定 Gmail' : 'Gmail linked')
              : m.email
                ? (zh ? '已預留白名單' : 'Whitelisted Gmail')
                : (zh ? '離線成員' : 'Offline guest');
          return `
            <li class="exp-roster-item">
              <div class="exp-roster-top">
                <b class="exp-ava">${esc((m.name.trim()[0] || '?').toUpperCase())}</b>
                <div class="exp-roster-fields">
                  <input data-member-name="${esc(m.id)}" value="${esc(m.name)}" maxlength="40" ${!ownerView && m.uid !== SYNC?.user?.uid ? 'disabled' : ''} aria-label="${esc(t('Member name'))}">
                  <input data-member-email="${esc(m.id)}" type="email" value="${esc(m.email || '')}" maxlength="120" placeholder="${zh ? '選填：預留 friend@gmail.com' : 'Optional: friend@gmail.com'}" ${!ownerView || m.uid ? 'disabled' : ''}>
                  <small class="exp-role-tag">${esc(roleBadge)}</small>
                </div>
                <div class="exp-roster-btns">
                  <button type="button" class="text-btn" data-view-person="${esc(m.id)}">${zh ? '消費' : 'Spend'}</button>
                  ${ownerView && m.role !== 'owner' ? `<button type="button" class="danger" data-remove-member="${esc(m.id)}" ${tr.members.length < 2 ? 'disabled' : ''}>${m.uid ? (zh ? '撤銷' : 'Kick') : t('Remove')}</button>` : ''}
                </div>
              </div>
            </li>`;
        }).join('')}
      </ul>

      ${ownerView ? `
        <div class="exp-add-slot-row">
          <input id="new-member" maxlength="120" placeholder="${zh ? '輸入名稱或 friend@gmail.com' : 'Name or friend@gmail.com'}" aria-label="${esc(t('New member'))}">
          <button type="button" class="primary" id="add-member" ${tr.members.length >= capMax ? 'disabled' : ''}>${zh ? '新增名額' : t('Add member')}</button>
        </div>` : ''}
      <p id="member-msg" class="hint"></p>`,
    onOpen: root => {
      const syncCapSettings = async patch => {
        if (tr.shareId && window.__tpShareAdmin?.setShareSettings) {
          try { await window.__tpShareAdmin.setShareSettings(tr.id, patch); } catch (err) { toast(err.message); }
        } else {
          Object.assign(tr, patch);
          saveDb();
        }
        membersSheet();
        renderExpensesTab();
      };

      root.querySelector('#mem-cap-dec')?.addEventListener('click', () => syncCapSettings({ maxMembers: Math.max(2, tr.members.length, capMax - 1) }));
      root.querySelector('#mem-cap-inc')?.addEventListener('click', () => syncCapSettings({ maxMembers: Math.min(20, capMax + 1) }));
      root.querySelector('#mem-lock-join')?.addEventListener('change', ev => syncCapSettings({ joinLocked: ev.target.checked }));
      root.querySelector('#mem-whitelist-only')?.addEventListener('change', ev => syncCapSettings({ whitelistOnly: ev.target.checked }));

      const add = () => {
        const raw = root.querySelector('#new-member').value.trim();
        if (!raw) return sheetError(zh ? '請輸入成員名稱或 Gmail 地址' : 'Enter a member name or @gmail.com address.');
        if (tr.members.length >= (tr.maxMembers || 6)) return sheetError(zh ? `已達人數上限 (${tr.maxMembers})，請先調高上限。` : `Reached member cap (${tr.maxMembers}). Increase cap first.`);
        const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
        const email = isEmail ? raw.toLowerCase() : '';
        if (email && tr.members.some(x => x.email && x.email.toLowerCase() === email)) {
          return sheetError(zh ? '此 Gmail 已在名單中。' : 'That email is already in the member list.');
        }
        const name = isEmail ? raw.split('@')[0].slice(0, 40) : raw.slice(0, 40);
        tr.members.push({ id: uid('m'), name, email, uid: '', role: isEmail ? 'member' : 'guest', updatedAt: Date.now() });
        if (typeof recordTripActivity === 'function') recordTripActivity(tr, 'member-add', `Added member slot "${name}"${email ? ` (${email})` : ''}`, `新增成員名額「${name}」${email ? ` (${email})` : ''}`);
        saveDb();
        if (tr.shareId && window.__tpShareAdmin?.setShareSettings) window.__tpShareAdmin.setShareSettings(tr.id, {}).catch(() => {});
        membersSheet();
        renderExpensesTab();
      };

      root.querySelector('#add-member')?.addEventListener('click', add);
      root.querySelector('#new-member')?.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); add(); } });

      root.onchange = ev => {
        const nameId = ev.target.dataset.memberName;
        const emailId = ev.target.dataset.memberEmail;
        if (nameId) {
          const v = ev.target.value.trim();
          const m = tr.members.find(x => x.id === nameId);
          if (!v) { ev.target.value = m.name; return sheetError('Enter a member name (1–40 characters).'); }
          m.name = v;
          m.updatedAt = Date.now();
          saveDb();
          renderExpensesTab();
          toast('Saved');
        } else if (emailId && ownerView) {
          const v = ev.target.value.trim().toLowerCase();
          const m = tr.members.find(x => x.id === emailId);
          if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return sheetError('Enter a valid Gmail / email address.');
          m.email = v;
          m.role = v ? 'member' : 'guest';
          m.updatedAt = Date.now();
          saveDb();
          if (tr.shareId && window.__tpShareAdmin?.setShareSettings) window.__tpShareAdmin.setShareSettings(tr.id, {}).catch(() => {});
          toast('Saved');
        }
      };

      root.onclick = async ev => {
        const vp = ev.target.closest('[data-view-person]');
        if (vp) {
          EXP_UI.personLens = vp.dataset.viewPerson;
          closeSheet();
          renderExpensesTab();
          return;
        }
        const b = ev.target.closest('[data-remove-member]');
        if (!b) return;
        const mid = b.dataset.removeMember;
        const m = tr.members.find(x => x.id === mid);
        if (!m) return;

        // Connected Gmail user kick (revokes live Firestore access while preserving financial history if needed)
        if (m.uid && tr.shareId && window.__tpShareAdmin?.kickSharedMember) {
          if (!confirm(zh ? `撤銷 ${m.name} (${m.email || ''}) 的即時存取權限？已有分帳紀錄會安全保留。` : `Revoke live trip access for ${m.name} (${m.email || ''})? Approved bill splits will be preserved.`)) return;
          try {
            await window.__tpShareAdmin.kickSharedMember(tr.id, mid);
            membersSheet();
            renderExpensesTab();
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
        saveDb();
        membersSheet();
        renderExpensesTab();
        toast('Deleted');
      };
    }
  });
}

/* ---------- Settle Up Sheet (Aligned Tabular Summary, Dual-Currency HKD, Partial Pay & PayMe/FPS/Gmail) ---------- */
const csvCell = v => { const x = String(v ?? ''); return /[",\n]/.test(x) || /^[=+\-@]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
function exportCostsCsv() {
  const tr = trip(), dayIdx = id => tr.days.findIndex(d => d.id === id);
  const head = ['Date', 'Title', 'Status', 'Category', 'Amount', 'Currency', 'Original amount', 'Original currency', 'Rate', 'Split', ...tr.members.map(m => `Paid: ${m.name}`), ...tr.members.map(m => `Share: ${m.name}`)];
  const rows = [...tr.expenses].sort((a, b) => (a.created || 0) - (b.created || 0)).map(e => {
    const di = dayIdx(e.dayId);
    return [di >= 0 ? tr.days[di].date : '', e.name, e.status || 'approved', e.category, (e.amount / 100).toFixed(2), tr.currency, e.orig ? e.orig.amount : '', e.orig ? e.orig.cur : '', e.orig ? e.orig.rate : '', e.mode || 'equal',
      ...tr.members.map(m => ((e.paid?.[m.id] || 0) / 100).toFixed(2)), ...tr.members.map(m => ((e.owed?.[m.id] || 0) / 100).toFixed(2))];
  });
  for (const st of tr.settlements || []) {
    rows.push([new Date(st.created).toISOString().slice(0, 10), `Payment: ${memberName(tr, st.from)} → ${memberName(tr, st.to)}`, st.status || 'approved', 'Settlement', (st.amount / 100).toFixed(2), tr.currency, '', '', '', st.method || 'payment', ...tr.members.map(() => ''), ...tr.members.map(() => '')]);
  }
  download(`${slug(tr.name)}-costs.csv`, '\ufeff' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\n'), 'text/csv');
}

function buildSettlementSummaryText(tr, sum, tx, hkdRate) {
  const zh = isZh();
  const toHkdStr = cents => (tr.currency !== 'HKD' && hkdRate > 0)
    ? ` (≈ ${fmtCur(Math.round(cents * hkdRate), 'HKD')})`
    : '';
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

function settleSheet() {
  const tr = trip();
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  const zh = isZh();
  const ownerView = typeof isTripOwner === 'function' ? isTripOwner(tr) : true;
  const requireApproval = typeof needsExpenseApproval === 'function' && needsExpenseApproval(tr);
  const viewer = typeof currentViewerMember === 'function' ? currentViewerMember(tr) : tr.members[0];
  const net = balances(tr), tx = simplifyDebts(net), sum = memberSummary(tr), log = tr.settlements || [];
  const pendingLogs = log.filter(s => s.status === 'pending');
  const approvedLogs = log.filter(s => setApproved(s));
  const cachedHkd = tr.currency !== 'HKD' && typeof fxLast === 'function' ? fxLast(tr.currency, 'HKD')?.rate || 0 : 0;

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
              return `<li class="exp-transfer-card">
                <div class="exp-tx-top">
                  <span class="user-text">${esc(memberName(tr, s.from))} → ${esc(memberName(tr, s.to))}${s.method ? ` · ${esc(s.method)}` : ''}</span>
                  <b>${fmtCur(s.amount, tr.currency)}</b>
                </div>
                <div class="exp-tx-btns">
                  <small class="muted">${esc(s.submittedBy || (zh ? '等待確認' : 'Awaiting confirmation'))}</small>
                  ${canConfirm ? `
                    <span>
                      <button type="button" class="danger" data-reject-pay="${esc(s.id)}">${zh ? '退回' : 'Decline'}</button>
                      <button type="button" class="primary" data-confirm-pay="${esc(s.id)}">${zh ? '確認收妥' : 'Confirm received'}</button>
                    </span>` : ''}
                </div>
              </li>`;
            }).join('')}
          </ul>
        </div>` : ''}

      <h3 class="exp-sec-h">${zh ? `每人實付 vs 個人消費 (${tr.currency})` : `Per-person balance sheet (${tr.currency})`}</h3>
      <div class="exp-table-wrap">
        <table class="sum-table">
          <thead>
            <tr>
              <th>${zh ? '成員' : 'Member'}</th>
              <th class="num">${t('Paid')}</th>
              <th class="num">${zh ? '個人消費' : t('Share')}</th>
              <th class="num">${t('Balance')}</th>
            </tr>
          </thead>
          <tbody>
            ${sum.map(r => `
              <tr>
                <td class="user-text">${esc(r.name)}</td>
                <td class="num muted">${money(r.paid, tr.currency)}</td>
                <td class="num muted">${money(r.share, tr.currency)}</td>
                <td class="num"><b class="${r.net > 0 ? 'positive' : r.net < 0 ? 'negative' : ''}">${r.net > 0 ? '+' : r.net < 0 ? '−' : ''}${money(Math.abs(r.net), tr.currency)}</b></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>

      <h3 class="exp-sec-h">${zh ? '建議最少次數找數轉帳' : t('Transfers')}</h3>
      ${tx.length ? `<ul class="exp-transfer-list">${tx.map((x, i) => {
        const hkdEcho = cachedHkd > 0 ? ` · ≈ ${fmtCur(Math.round(x.amount * cachedHkd), 'HKD')}` : '';
        return `<li class="exp-transfer-card">
          <div class="exp-tx-top">
            <span class="user-text"><strong>${esc(memberName(tr, x.from))}</strong> → <strong>${esc(memberName(tr, x.to))}</strong></span>
            <b>${fmtCur(x.amount, tr.currency)}<small class="muted" data-hkd-echo="${x.amount}">${esc(hkdEcho)}</small></b>
          </div>
          <div class="exp-tx-btns">
            <button type="button" data-wa-tx="${i}">WhatsApp / PayMe</button>
            <button type="button" class="primary" data-pay="${i}">${requireApproval ? (zh ? '標記已付（待確認）' : 'Mark paid') : t('Mark paid')}</button>
          </div>
        </li>`;
      }).join('')}</ul>` : `<p class="muted">${t('All settled')}</p>`}

      ${tr.members.length >= 2 ? `
        <section class="split exp-custom-pay">
          <h3>${zh ? '記錄自訂／部份找數金額 (PayMe / FPS / 現金)' : 'Record custom / partial payment'}</h3>
          <div class="pair exp-keep-2col">
            <label>${zh ? '付款人' : 'From'}<select id="cp-from">${tr.members.map(m => `<option value="${esc(m.id)}" ${tx[0]?.from === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
            <label>${zh ? '收款人' : 'To'}<select id="cp-to">${tr.members.map(m => `<option value="${esc(m.id)}" ${(tx[0]?.to || tr.members[0]?.id) === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></label>
          </div>
          <div class="pair exp-keep-2col">
            <label>${t('Amount')} (${esc(tr.currency)})<input id="cp-amt" class="exp-num-right" type="number" min="0" step="${curDecimals(tr.currency) === 0 ? '1' : '.01'}" inputmode="decimal" value="${tx[0] ? +(tx[0].amount / 100).toFixed(curDecimals(tr.currency)) : ''}"></label>
            <label>${zh ? '方式' : 'Method'}<select id="cp-method"><option value="PayMe">PayMe</option><option value="FPS">FPS 轉數快</option><option value="Cash">${zh ? '現金 Cash' : 'Cash'}</option></select></label>
          </div>
          <button type="button" class="primary wide" id="cp-submit">${requireApproval ? (zh ? '提交找數紀錄（待確認）' : 'Submit payment for confirmation') : (zh ? '記錄找數款項' : 'Record payment')}</button>
        </section>` : ''}

      <div class="pair exp-keep-2col">
        <button type="button" id="settle-wa-all">${zh ? 'WhatsApp 傳送總明細' : 'WhatsApp summary'}</button>
        <button type="button" id="settle-gmail-all">${zh ? 'Gmail 傳送每人明細' : 'Gmail statement'}</button>
      </div>

      ${approvedLogs.length ? `
        <h3 class="exp-sec-h">${t('Payments')}</h3>
        <ul class="exp-transfer-list">${[...approvedLogs].reverse().map(x => `
          <li class="exp-transfer-card is-compact">
            <div class="exp-tx-top">
              <span class="user-text">${esc(memberName(tr, x.from))} → ${esc(memberName(tr, x.to))}${x.method ? ` · ${esc(x.method)}` : ''} · ${esc(fmtDate(new Date(x.created).toISOString().slice(0, 10), { day: 'numeric', month: 'short' }))}</span>
              <span><b>${fmtCur(x.amount, tr.currency)}</b> ${ownerView ? `<button type="button" class="text-btn" data-undo="${esc(x.id)}">${t('Undo')}</button>` : ''}</span>
            </div>
          </li>`).join('')}</ul>` : ''}

      <button type="button" class="text-btn" id="csv" ${tr.expenses.length ? '' : 'disabled'}>${t('Export CSV')}</button>`,
    onOpen: root => {
      let liveHkdRate = cachedHkd;
      if (tr.currency !== 'HKD' && !liveHkdRate && typeof fxLive === 'function') {
        fxLive(tr.currency, 'HKD').then(r => {
          if (!r?.rate) return;
          liveHkdRate = r.rate;
          root.querySelectorAll('[data-hkd-echo]').forEach(el => {
            const c = Number(el.dataset.hkdEcho) || 0;
            el.textContent = ` · ≈ ${fmtCur(Math.round(c * liveHkdRate), 'HKD')}`;
          });
        });
      }

      root.querySelector('#csv').onclick = exportCostsCsv;
      root.querySelector('#settle-wa-all').onclick = () => {
        const text = buildSettlementSummaryText(tr, sum, tx, liveHkdRate);
        if (typeof composeExternalMessage === 'function') composeExternalMessage('whatsapp', { body: text });
      };
      root.querySelector('#settle-gmail-all').onclick = () => {
        const text = buildSettlementSummaryText(tr, sum, tx, liveHkdRate);
        const emails = tr.members.map(m => m.email).filter(Boolean).join(',');
        if (typeof composeExternalMessage === 'function') {
          composeExternalMessage('gmail', {
            to: emails,
            subject: zh ? `${L(tr, 'name')} — 開支結算明細` : `${L(tr, 'name')} — Expense Settlement`,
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
          submittedBy: actorTag(),
          created: Date.now(),
          updatedAt: Date.now()
        });
        if (typeof recordTripActivity === 'function') {
          recordTripActivity(tr, 'settle-add', `${memberName(tr, from)} marked ${fmtCur(amt, tr.currency)} paid to ${memberName(tr, to)} (${method})`, `${memberName(tr, from)} 標記已向 ${memberName(tr, to)} 支付 ${fmtCur(amt, tr.currency)} (${method})`);
        }
        saveDb();
        settleSheet();
        renderExpensesTab();
        toast(requireApproval ? (zh ? '已提交找數紀錄，待確認' : 'Payment submitted for confirmation') : 'Saved');
      });

      root.onclick = ev => {
        const waBtn = ev.target.closest('[data-wa-tx]');
        if (waBtn) {
          const x = tx[Number(waBtn.dataset.waTx)];
          if (!x) return;
          const hkdPart = liveHkdRate > 0 ? ` (≈ ${fmtCur(Math.round(x.amount * liveHkdRate), 'HKD')})` : '';
          const msg = zh
            ? `Hi ${memberName(tr, x.from)}，「${L(tr, 'name')}」開支結算：請透過 PayMe / FPS 轉帳 ${fmtCur(x.amount, tr.currency)}${hkdPart} 予 ${memberName(tr, x.to)}，謝謝！`
            : `Hi ${memberName(tr, x.from)}, for "${L(tr, 'name')}": please settle ${fmtCur(x.amount, tr.currency)}${hkdPart} to ${memberName(tr, x.to)} via PayMe / FPS. Thanks!`;
          if (typeof composeExternalMessage === 'function') composeExternalMessage('whatsapp', { body: msg });
          return;
        }
        const conf = ev.target.closest('[data-confirm-pay]');
        if (conf) {
          const s = (tr.settlements || []).find(x => x.id === conf.dataset.confirmPay);
          if (s) { s.status = 'approved'; s.updatedAt = Date.now(); saveDb(); settleSheet(); renderExpensesTab(); toast('Saved'); }
          return;
        }
        const rejP = ev.target.closest('[data-reject-pay]');
        if (rejP) {
          tr.deletedIds = tr.deletedIds || {};
          tr.deletedIds[rejP.dataset.rejectPay] = Date.now();
          tr.settlements = (tr.settlements || []).filter(x => x.id !== rejP.dataset.rejectPay);
          saveDb();
          settleSheet();
          renderExpensesTab();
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
        settleSheet();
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
    let rate = 1, T = Math.round(billAmt * 100);
    if (isForeign) {
      if (Number.isFinite(rawRate) && rawRate > 0) { rate = rawRate; T = Math.round(billAmt * rate * 100); }
      else if (Number.isFinite(rawConv) && rawConv > 0) { T = Math.round(rawConv * 100); rate = +(rawConv / billAmt).toPrecision(6); }
      else {
        const lastFx = typeof fxLast === 'function' ? fxLast(cur, tr.currency) : null;
        if (lastFx && lastFx.rate > 0) { rate = lastFx.rate; T = Math.round(billAmt * rate * 100); warns.push(`FX ${rate}`); }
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
