/* 4-Agent Expense Bridge:
   - Senior Engineer: Web Worker 1024px WebP compression + IndexedDB receipt storage + live Workers AI scan
   - UX Designer: One-handed iOS swipe-left Delete (3s Undo toast), swipe-right Edit, 40x40 receipt thumbnails + lightbox
   - Code Reviewer: 100% textContent/DOM-node rendering (zero innerHTML XSS), safe URL.revokeObjectURL lifecycle
   - Cost Manager: Free-tier AI scan quota meter (3/day, 10/month) + unlimited local IndexedDB receipt attachment */

import {
  requestPersistentStorage,
  saveReceiptBlob,
  deleteReceiptBlob
} from './receipt-db.js';
import {
  scanReceiptWithEdge,
  getQuotaStatus,
  VISION_WORKER_URL
} from './vision-client.js';
import {
  attachExpenseRowGestures,
  mountReceiptThumb
} from './expense-gestures.js';

let worker = null;
let pendingReceiptId = null;
let undoTimer = null;

function getWorker() {
  if (!worker && typeof Worker !== 'undefined') {
    worker = new Worker(new URL('./receipt-worker.js', import.meta.url), { type: 'module' });
  }
  return worker;
}

function compressInWorker(file) {
  return new Promise((resolve, reject) => {
    const w = getWorker();
    if (!w) return reject(new Error('Web Worker unavailable'));
    const id = String(Date.now()) + Math.random().toString(36).slice(2);
    const onMsg = (ev) => {
      if (ev.data?.id !== id) return;
      w.removeEventListener('message', onMsg);
      if (ev.data.ok) resolve(ev.data);
      else reject(new Error(ev.data.error || 'Compression failed'));
    };
    w.addEventListener('message', onMsg);
    w.postMessage({ id, type: 'compress', payload: { file, maxDim: 1024, thumbDim: 96, quality: 0.78 } });
  });
}

function showUndoToast(label, onUndo, onCommit) {
  clearTimeout(undoTimer);
  let bar = document.getElementById('tp-undo-toast');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'tp-undo-toast';
    bar.className = 'tp-undo-toast';
    bar.setAttribute('role', 'status');
    document.body.append(bar);
  }
  const msg = document.createElement('span');
  msg.textContent = label;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Undo';
  btn.addEventListener('click', () => {
    clearTimeout(undoTimer);
    bar.remove();
    onUndo();
  });
  bar.replaceChildren(msg, btn);
  undoTimer = setTimeout(() => {
    bar.remove();
    onCommit();
  }, 3200);
}

function enhanceExpensesList() {
  if (typeof window.trip !== 'function') return;
  const tr = window.trip();
  if (!tr) return;
  const expById = new Map((tr.expenses || []).map((e) => [e.id, e]));

  document.querySelectorAll('.exp-row[data-edit-expense]').forEach((row) => {
    if (row.dataset.tpEnhanced) return;
    row.dataset.tpEnhanced = '1';
    const id = row.dataset.editExpense;
    const exp = expById.get(id);
    if (!exp) return;

    // 1. Mount 40x40 IndexedDB receipt thumbnail beside expense row
    if (exp.receiptId) {
      const slot = document.createElement('span');
      slot.className = 'exp-thumb-slot';
      row.insertBefore(slot, row.lastElementChild);
      mountReceiptThumb(slot, exp.receiptId).catch(() => {});
    }

    // 2. One-handed iOS swipe gestures (left=Delete w/ Undo, right=Quick Edit)
    attachExpenseRowGestures(row, {
      onEdit: () => {
        if (typeof window.expenseForm === 'function') window.expenseForm(id);
      },
      onDelete: () => {
        const idx = tr.expenses.findIndex((x) => x.id === id);
        if (idx < 0) return;
        const [removed] = tr.expenses.splice(idx, 1);
        if (typeof window.saveDb === 'function') window.saveDb();
        if (typeof window.renderExpensesTab === 'function') window.renderExpensesTab();
        showUndoToast(
          `Deleted "${removed.name}"`,
          () => {
            tr.expenses.splice(idx, 0, removed);
            if (typeof window.saveDb === 'function') window.saveDb();
            if (typeof window.renderExpensesTab === 'function') window.renderExpensesTab();
          },
          () => {
            if (removed.receiptId) deleteReceiptBlob(removed.receiptId).catch(() => {});
          }
        );
      }
    });
  });

  // 3. Bottom thumb-zone quick-scan button next to Add expense
  const dock = document.querySelector('.bottom-action.above-tabs');
  if (dock && !dock.querySelector('#tp-quick-scan')) {
    dock.classList.add('tp-thumb-dock');
    const scanBtn = document.createElement('button');
    scanBtn.type = 'button';
    scanBtn.id = 'tp-quick-scan';
    scanBtn.className = 'tp-scan-pill';
    scanBtn.textContent = '📷 Scan';
    scanBtn.addEventListener('click', () => {
      if (typeof window.expenseForm === 'function') window.expenseForm();
      setTimeout(() => document.getElementById('rc-file')?.click(), 60);
    });
    dock.prepend(scanBtn);
  }
}

function attachEdgeScanInterceptor() {
  document.addEventListener('change', async (ev) => {
    const input = ev.target;
    if (!input || input.id !== 'rc-file') return;
    const file = input.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;

    // Take over image scan with Web Worker + IndexedDB + Workers AI
    ev.stopImmediatePropagation();
    const statusEl = document.getElementById('rc-status');
    const setStatus = (txt) => { if (statusEl) statusEl.textContent = txt; };

    try {
      setStatus('Compressing receipt on-device…');
      const { fullBlob, thumbBlob } = await compressInWorker(file);
      const rid = `rc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await saveReceiptBlob(rid, fullBlob, thumbBlob, { name: file.name, type: fullBlob.type });
      pendingReceiptId = rid;

      const q = getQuotaStatus();
      setStatus(`Attached locally · Scanning (${q.dayLimit - q.dayUsed} free AI scans left today)…`);
      const res = await scanReceiptWithEdge(fullBlob, VISION_WORKER_URL);

      if (res.ok && res.receipt) {
        const r = res.receipt;
        const form = document.getElementById('sheet-form');
        const curSel = form?.querySelector('[name=billCur]');
        const amtIn = form?.querySelector('[name=billAmount]');
        const nameIn = form?.querySelector('[name=name]');
        const catSel = form?.querySelector('[name=category]');

        if (curSel && r.currency && [...curSel.options].some((o) => o.value === r.currency)) {
          curSel.value = r.currency;
          curSel.dispatchEvent(new Event('change', { bubbles: true }));
        }
        if (amtIn && r.amount > 0) {
          amtIn.value = String(r.amount);
          amtIn.dispatchEvent(new Event('input', { bubbles: true }));
        }
        if (nameIn && r.merchant && !nameIn.value.trim()) {
          nameIn.value = r.merchant;
        }
        if (catSel && r.category && [...catSel.options].some((o) => o.value === r.category)) {
          catSel.value = r.category;
        }
        const qAfter = getQuotaStatus();
        setStatus(`✓ Scanned ${r.currency} ${r.amount}${r.merchant ? ` · ${r.merchant}` : ''} (${qAfter.dayUsed}/${qAfter.dayLimit} today)`);
      } else {
        setStatus(`Receipt attached locally · ${res.error || 'Enter amount manually.'}`);
      }
    } catch (err) {
      setStatus(`Receipt error: ${err?.message || 'Enter amount manually.'}`);
    }
  }, true);

  // Attach pendingReceiptId to the newly saved expense when Save succeeds
  document.getElementById('sheet-form')?.addEventListener('submit', () => {
    if (!pendingReceiptId || typeof window.trip !== 'function') return;
    const rid = pendingReceiptId;
    const tr = window.trip();
    const prevLen = tr?.expenses?.length || 0;
    setTimeout(() => {
      if (tr && tr.expenses.length > prevLen) {
        tr.expenses[tr.expenses.length - 1].receiptId = rid;
        pendingReceiptId = null;
        if (typeof window.saveDb === 'function') window.saveDb();
        if (typeof window.renderExpensesTab === 'function') window.renderExpensesTab();
      }
    }, 30);
  });
}

function boot() {
  requestPersistentStorage();
  attachEdgeScanInterceptor();

  if (typeof window.renderExpensesTab === 'function') {
    const origRender = window.renderExpensesTab;
    window.renderExpensesTab = function patchedRenderExpensesTab(...args) {
      const out = origRender.apply(this, args);
      enhanceExpensesList();
      return out;
    };
  }
  enhanceExpensesList();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(boot, 0));
} else {
  setTimeout(boot, 0);
}
