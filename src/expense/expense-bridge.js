/* Expense Bridge:
   - Off-main-thread WebP compression (strips EXIF/GPS, with main-thread Canvas fallback that ALSO strips EXIF/GPS)
   - SHA-256 cognition cache + IndexedDB receipt storage (images & PDFs)
   - 3-stage $0-first pipeline:
     1) SHA-256 local cache (<5ms)
     2) $0 On-Device Apple Vision OCR on native iOS / PDF text extraction
     3) Cloudflare Workers AI Edge Cognition (3/day, 10/mo Free; Unlimited Pro) + paywall prompt when limit reached
   - Emits 'tp:receipt-scan' & 'tp:scan-progress' for live Dynamic Island feedback
   - One-handed iOS 17+ gestures: swipe-left Delete (Undo), swipe-right Edit, Enlarge/Shrink density toggle, Lightbox */

import {
  requestPersistentStorage,
  saveReceiptBlob,
  deleteReceiptBlob,
  getCachedCognition,
  setCachedCognition,
  revokeReceiptScope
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
import { recognizeReceiptOnDevice } from '../ios/apple-vision-ocr.js';
import { isPro, openPaywall } from '../monetization/entitlements.js';

const DENSE_KEY = 'tp_exp_dense_v1';
let worker = null;
let undoTimer = null;

function ensureExpenseAlignmentStyles() {
  if (document.getElementById('tp-exp-align-css')) return;
  const style = document.createElement('style');
  style.id = 'tp-exp-align-css';
  style.textContent = `
    .spend-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .bal-list li { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .bal-list li b { font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
    .bal-list li b.tp-heart-owe { color: #e11d48; }
    .exp-row { display: flex; align-items: center; gap: 10px; text-align: left; }
    .exp-row .exp-text { flex: 1 1 auto; min-width: 0; }
    .exp-row > b { flex-shrink: 0; text-align: right; font-variant-numeric: tabular-nums; line-height: 1.25; }
    .exp-row > b .orig { display: block; text-align: right; }
    .bottom-action.above-tabs.tp-thumb-dock { display: flex; align-items: center; justify-content: center; gap: 8px; }
    .bottom-action.above-tabs.tp-thumb-dock #add-expense { flex: 1 1 auto; text-align: center; }
  `;
  document.head.appendChild(style);
}

function applyYumeHeartBalances() {
  document.querySelectorAll('.bal-list li').forEach((li) => {
    const nameEl = li.querySelector('.user-text');
    const amtEl = li.querySelector('b');
    if (!nameEl || !amtEl) return;
    if (nameEl.textContent.trim().toLowerCase() !== 'yume') return;
    const raw = amtEl.textContent.trim();
    if (amtEl.classList.contains('negative') || /^[−-]/.test(raw)) {
      amtEl.textContent = `❤️ ${raw.replace(/^[−-]\s*/, '')}`;
      amtEl.classList.remove('negative');
      amtEl.classList.add('tp-heart-owe');
    }
  });
}

function emitScanProgress(status, label, tone = 'info') {
  if (typeof window === 'undefined' || typeof CustomEvent !== 'function') return;
  const detail = { status, label, tone };
  window.dispatchEvent(new CustomEvent('tp:scan-progress', { detail }));
  window.dispatchEvent(new CustomEvent('tp:receipt-scan', { detail }));
}

function getWorker() {
  if (!worker && typeof Worker !== 'undefined') {
    worker = new Worker(new URL('./receipt-worker.js', import.meta.url), { type: 'module' });
  }
  return worker;
}

async function sha256HexFallback(blob) {
  if (!crypto?.subtle) return '';
  const buf = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Main-thread Canvas fallback that ALWAYS re-encodes images to WebP/JPEG so EXIF & GPS metadata
 * are stripped even if Web Workers / OffscreenCanvas are unavailable. Never uploads raw File bytes.
 */
async function compressOnCanvasFallback(file, maxDim = 1024, thumbDim = 96, quality = 0.78) {
  const bmp = await createImageBitmap(file);
  const drawScaled = (dim, q) => new Promise((resolve, reject) => {
    const scale = Math.min(1, dim / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * scale));
    c.height = Math.max(1, Math.round(bmp.height * scale));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    c.toBlob((blob) => {
      if (blob) resolve(blob);
      else c.toBlob((jpg) => jpg ? resolve(jpg) : reject(new Error('Canvas encode failed')), 'image/jpeg', q);
    }, 'image/webp', q);
  });
  try {
    const [fullBlob, thumbBlob] = await Promise.all([
      drawScaled(maxDim, quality),
      drawScaled(thumbDim, 0.7)
    ]);
    const hash = await sha256HexFallback(fullBlob);
    return { fullBlob, thumbBlob, hash };
  } finally {
    bmp.close?.();
  }
}

async function compressSafely(file) {
  try {
    return await new Promise((resolve, reject) => {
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
  } catch {
    return compressOnCanvasFallback(file);
  }
}

function isZhLang() {
  return typeof window.language === 'string'
    ? window.language === 'zh'
    : document.documentElement.lang.startsWith('zh');
}

function showUndoToast(label, onUndo, onCommit) {
  if (typeof window.__tpGestures?.showUndoBar === 'function') {
    window.__tpGestures.showUndoBar(label, onUndo, onCommit, 4000);
    return;
  }
  clearTimeout(undoTimer);
  let bar = document.getElementById('tp-gesture-undo');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'tp-gesture-undo';
    bar.className = 'tp-undo-bar';
    bar.setAttribute('role', 'status');
    document.body.append(bar);
  }
  const msg = document.createElement('span');
  msg.textContent = label;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = isZhLang() ? '撤銷' : 'Undo';
  btn.addEventListener('click', () => {
    clearTimeout(undoTimer);
    bar.remove();
    onUndo();
  });
  bar.replaceChildren(msg, btn);
  undoTimer = setTimeout(() => {
    bar.remove();
    onCommit?.();
  }, 4000);
}

function makeBridgeSvg(paths, size = 18) {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

function applyExtractedReceipt(r) {
  const form = document.getElementById('sheet-form');
  if (!form || !r) return;
  const curSel = form.querySelector('[name=billCur]');
  const amtIn = form.querySelector('[name=billAmount]');
  const nameIn = form.querySelector('[name=name]');
  const catSel = form.querySelector('[name=category]');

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
}

function enhanceExpensesList() {
  if (typeof window.trip !== 'function') return;
  const tr = window.trip();
  if (!tr) return;

  ensureExpenseAlignmentStyles();
  applyYumeHeartBalances();
  revokeReceiptScope('thumb:');
  const expById = new Map((tr.expenses || []).map((e) => [e.id, e]));
  const listEl = document.querySelector('.exp-list');
  if (listEl) {
    listEl.classList.toggle('tp-exp-compact', localStorage.getItem(DENSE_KEY) === '1');
  }

  document.querySelectorAll('.exp-row[data-edit-expense]').forEach((row) => {
    if (row.dataset.tpEnhanced) return;
    row.dataset.tpEnhanced = '1';
    const id = row.dataset.editExpense;
    const exp = expById.get(id);
    if (!exp) return;

    if (exp.receiptId) {
      const slot = document.createElement('span');
      slot.className = 'exp-thumb-slot';
      row.insertBefore(slot, row.lastElementChild);
      mountReceiptThumb(slot, exp.receiptId).catch(() => {});
    }

    attachExpenseRowGestures(row, {
      onEdit: () => {
        if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
        if (typeof window.expenseForm === 'function') window.expenseForm(id);
      },
      onDelete: () => {
        if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
        const idx = tr.expenses.findIndex((x) => x.id === id);
        if (idx < 0) return;
        const [removed] = tr.expenses.splice(idx, 1);
        if (typeof window.saveDb === 'function') window.saveDb();
        if (typeof window.renderExpensesTab === 'function') window.renderExpensesTab();
        const nm = typeof window.L === 'function' ? window.L(removed, 'name') : removed.name;
        showUndoToast(
          isZhLang() ? `已刪除「${nm}」` : `Deleted "${nm}"`,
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

  const isZh = isZhLang;
  const dock = document.querySelector('.bottom-action.above-tabs');
  if (dock && !dock.querySelector('#tp-quick-scan')) {
    dock.classList.add('tp-thumb-dock');

    const scanBtn = document.createElement('button');
    scanBtn.type = 'button';
    scanBtn.id = 'tp-quick-scan';
    scanBtn.className = 'tp-scan-pill';
    const scanTxt = document.createElement('span');
    scanTxt.textContent = isZh() ? '掃描' : 'Scan';
    scanBtn.append(
      makeBridgeSvg(['M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M4 16v2a2 2 0 0 0 2 2h2M16 20h2a2 2 0 0 0 2-2v-2', 'M7 12h10'], 18),
      scanTxt
    );
    scanBtn.addEventListener('click', () => {
      const curTr = window.trip?.();
      if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(curTr)) return;
      if (typeof window.expenseForm === 'function') window.expenseForm();
      setTimeout(() => document.getElementById('rc-file')?.click(), 60);
    });

    const denseBtn = document.createElement('button');
    denseBtn.type = 'button';
    denseBtn.id = 'tp-dense-toggle';
    denseBtn.className = 'tp-scan-pill tp-dense-btn';
    const updateDenseLabel = () => {
      const compact = localStorage.getItem(DENSE_KEY) === '1';
      denseBtn.replaceChildren(makeBridgeSvg(
        compact
          ? ['M4 6h16M4 12h16M4 18h16']
          : ['M8 6h13M8 12h13M8 18h13', 'M3 6h1M3 12h1M3 18h1'],
        18
      ));
      denseBtn.setAttribute('aria-label', compact
        ? (isZh() ? '展開開支卡片' : 'Enlarge expense cards')
        : (isZh() ? '精簡開支列表' : 'Shrink expense cards'));
    };
    updateDenseLabel();
    denseBtn.addEventListener('click', () => {
      const next = localStorage.getItem(DENSE_KEY) === '1' ? '0' : '1';
      localStorage.setItem(DENSE_KEY, next);
      document.querySelector('.exp-list')?.classList.toggle('tp-exp-compact', next === '1');
      updateDenseLabel();
    });

    dock.prepend(scanBtn, denseBtn);
  }
}

async function handlePdfReceipt(file, setStatus) {
  const zh = isZhLang();
  if (typeof window.__tpEnsureLegacyOcr === 'function') await window.__tpEnsureLegacyOcr();
  if (typeof window.rcPreparePdf !== 'function') return false;
  setStatus(zh ? '正在讀取 PDF 收據…' : 'Reading PDF receipt…');
  emitScanProgress('scanning', zh ? '讀取 PDF 收據…' : 'Reading PDF receipt…');
  const prep = await window.rcPreparePdf(file);
  const blob = await new Promise((res) => prep.canvas.toBlob(res, 'image/webp', 0.82));
  if (!blob) return false;
  const { fullBlob, thumbBlob, hash } = await compressSafely(blob);
  const rid = `rc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await saveReceiptBlob(rid, fullBlob, thumbBlob, { name: file.name, type: fullBlob.type, isPdf: true });
  window.__tpPendingReceiptId = rid;

  if (prep.lines?.length && typeof window.rcParseLines === 'function') {
    const cands = window.rcParseLines(prep.lines);
    const text = prep.lines.map((l) => l.text).join('\n');
    const lang = typeof window.rcLanguage === 'function' ? window.rcLanguage(text) : 'en';
    const tr = typeof window.trip === 'function' ? window.trip() : null;
    const cur = typeof window.rcCurrency === 'function' ? window.rcCurrency(text, lang, tr?.currency) : null;
    if (cands?.[0]?.val > 0) {
      const receipt = { amount: cands[0].val, currency: cur?.code || tr?.currency || 'JPY', merchant: '', category: 'Other' };
      applyExtractedReceipt(receipt);
      setStatus(zh ? `✓ 本機已解析 PDF（${receipt.currency} ${receipt.amount}）` : `✓ PDF parsed on-device (${receipt.currency} ${receipt.amount})`);
      emitScanProgress('done', `✓ ${receipt.currency} ${receipt.amount}`, 'success');
      return true;
    }
  }

  const cached = await getCachedCognition(hash);
  if (cached) {
    applyExtractedReceipt(cached);
    setStatus(zh ? `✓ 快取即時辨識 · ${cached.currency} ${cached.amount}` : `✓ Instant cache hit · ${cached.currency} ${cached.amount}`);
    emitScanProgress('done', `✓ ${cached.currency} ${cached.amount}`, 'success');
    return true;
  }

  const q = getQuotaStatus();
  const pro = isPro();
  const left = Math.max(0, q.dayLimit - q.dayUsed);
  setStatus(pro
    ? (zh ? '已附加 PDF · 正在智能辨識…' : 'PDF attached · Scanning receipt…')
    : (zh ? `已附加 PDF · 辨識中（今日餘 ${left} 次掃描）…` : `PDF attached · Scanning (${left} scans left today)…`));
  emitScanProgress('scanning', zh ? '正在掃描收據…' : 'Scanning receipt…');
  const res = await scanReceiptWithEdge(fullBlob, VISION_WORKER_URL);
  if (res.ok && res.receipt) {
    await setCachedCognition(hash, res.receipt);
    applyExtractedReceipt(res.receipt);
    setStatus(zh ? `✓ 已掃描 ${res.receipt.currency} ${res.receipt.amount}` : `✓ Scanned ${res.receipt.currency} ${res.receipt.amount}`);
    emitScanProgress('done', `✓ ${res.receipt.currency} ${res.receipt.amount}`, 'success');
    return true;
  }
  setStatus(zh ? `已本機儲存 PDF · ${res.error || '請手動輸入金額。'}` : `PDF attached locally · ${res.error || 'Enter amount manually.'}`);
  emitScanProgress('error', zh ? '收據已儲存於本機' : 'Receipt saved locally', 'warn');
  return true;
}

function attachEdgeScanInterceptor() {
  document.addEventListener('change', async (ev) => {
    const input = ev.target;
    if (!input || input.id !== 'rc-file') return;
    const files = [...(input.files || [])];
    const file = files[0];
    if (!file) return;

    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isImg = file.type.startsWith('image/');
    if (!isPdf && !isImg) return;

    const hasAiChannel = isNativeIOS() || Boolean(VISION_WORKER_URL && navigator.onLine);
    if (files.length > 1 && !hasAiChannel) return;

    ev.stopImmediatePropagation();
    const zh = isZhLang();
    const statusEl = document.getElementById('rc-status');
    const setStatus = (txt) => { if (statusEl) statusEl.textContent = txt; };

    const fallbackToLegacyOcr = () => {
      if (typeof window.__tpRunLegacyReceiptOcr === 'function') {
        window.__tpRunLegacyReceiptOcr(files);
        return true;
      }
      return false;
    };

    try {
      if (isPdf) {
        await handlePdfReceipt(file, setStatus);
        return;
      }

      setStatus(zh ? '正在移除定位資訊並壓縮相片…' : 'Stripping EXIF & compressing on-device…');
      emitScanProgress('scanning', zh ? '正在壓縮收據…' : 'Compressing receipt…');
      const { fullBlob, thumbBlob, hash } = await compressSafely(file);
      const rid = `rc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await saveReceiptBlob(rid, fullBlob, thumbBlob, { name: file.name, type: fullBlob.type });
      window.__tpPendingReceiptId = rid;

      // Stage 1: Instant SHA-256 local cache (<5ms)
      const cached = await getCachedCognition(hash);
      if (cached) {
        applyExtractedReceipt(cached);
        setStatus(zh
          ? `✓ 快取即時辨識 · ${cached.currency} ${cached.amount}${cached.merchant ? ` · ${cached.merchant}` : ''}`
          : `✓ Instant cache hit · ${cached.currency} ${cached.amount}${cached.merchant ? ` · ${cached.merchant}` : ''}`);
        emitScanProgress('done', `✓ ${cached.currency} ${cached.amount}`, 'success');
        return;
      }

      // Stage 2: $0 On-Device Apple Vision OCR (native iOS Capacitor shell)
      const tr = typeof window.trip === 'function' ? window.trip() : null;
      const nativeVision = await recognizeReceiptOnDevice(fullBlob, { defaultCurrency: tr?.currency || 'JPY' });
      if (nativeVision.ok && nativeVision.receipt) {
        await setCachedCognition(hash, nativeVision.receipt);
        applyExtractedReceipt(nativeVision.receipt);
        setStatus(zh
          ? `✓ Apple Vision 本機辨識 · ${nativeVision.receipt.currency} ${nativeVision.receipt.amount}`
          : `✓ Apple Vision ($0 on-device) · ${nativeVision.receipt.currency} ${nativeVision.receipt.amount}`);
        emitScanProgress('done', `✓ ${nativeVision.receipt.currency} ${nativeVision.receipt.amount}`, 'success');
        return;
      }

      // Stage 3: Cloudflare Workers AI Edge Cognition (only when configured & online; otherwise run local Tesseract OCR)
      if (!VISION_WORKER_URL || !navigator.onLine) {
        if (fallbackToLegacyOcr()) return;
      }

      const q = getQuotaStatus();
      const pro = isPro();
      const left = Math.max(0, q.dayLimit - q.dayUsed);
      setStatus(pro
        ? (zh ? '已本機保存 · 正在智能掃描…' : 'Attached locally · Scanning receipt…')
        : (zh ? `已本機保存 · 辨識中（今日餘 ${left} 次掃描）…` : `Attached locally · Identifying (${left} scans left today)…`));
      emitScanProgress('scanning', zh ? 'AI 讀取收據中…' : 'Edge AI reading receipt…');
      const res = await scanReceiptWithEdge(fullBlob, VISION_WORKER_URL);

      if (res.ok && res.receipt) {
        await setCachedCognition(hash, res.receipt);
        applyExtractedReceipt(res.receipt);
        const qAfter = getQuotaStatus();
        setStatus(pro
          ? (zh
            ? `✓ 已掃描 ${res.receipt.currency} ${res.receipt.amount}${res.receipt.merchant ? ` · ${res.receipt.merchant}` : ''}`
            : `✓ Scanned ${res.receipt.currency} ${res.receipt.amount}${res.receipt.merchant ? ` · ${res.receipt.merchant}` : ''}`)
          : (zh
            ? `✓ 已掃描 ${res.receipt.currency} ${res.receipt.amount}${res.receipt.merchant ? ` · ${res.receipt.merchant}` : ''}（今日 ${qAfter.dayUsed}/${qAfter.dayLimit}）`
            : `✓ Scanned ${res.receipt.currency} ${res.receipt.amount}${res.receipt.merchant ? ` · ${res.receipt.merchant}` : ''} (${qAfter.dayUsed}/${qAfter.dayLimit} today)`));
        emitScanProgress('done', `✓ ${res.receipt.currency} ${res.receipt.amount}`, 'success');
      } else if (!fallbackToLegacyOcr()) {
        setStatus(zh ? `收據已儲存於本機 · ${res.error || '請手動輸入金額。'}` : `Receipt attached locally · ${res.error || 'Enter amount manually.'}`);
        emitScanProgress('error', zh ? '已儲存於本機' : 'Saved locally', 'warn');
      }
    } catch (err) {
      if (!fallbackToLegacyOcr()) {
        setStatus(zh ? `收據掃描出錯：${err?.message || '請手動輸入金額。'}` : `Receipt error: ${err?.message || 'Enter amount manually.'}`);
        emitScanProgress('error', zh ? '掃描出錯' : 'Scan error', 'warn');
      }
    } finally {
      try { input.value = ''; } catch {}
    }
  }, true);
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
  window.addEventListener('langchange', () => {
    const isZh = (typeof window.language === 'string' ? window.language === 'zh' : document.documentElement.lang.startsWith('zh'));
    const scanSpan = document.querySelector('#tp-quick-scan span');
    if (scanSpan) scanSpan.textContent = isZh ? '掃描' : 'Scan';
    const denseBtn = document.getElementById('tp-dense-toggle');
    if (denseBtn) {
      const compact = localStorage.getItem(DENSE_KEY) === '1';
      denseBtn.setAttribute('aria-label', compact ? (isZh ? '展開開支卡片' : 'Enlarge expense cards') : (isZh ? '精簡開支列表' : 'Shrink expense cards'));
    }
  });
  enhanceExpensesList();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(boot, 0));
} else {
  setTimeout(boot, 0);
}
