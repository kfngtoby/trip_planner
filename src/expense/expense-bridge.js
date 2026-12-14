/* Expense Receipt Bridge:
   - Off-main-thread WebP compression (strips EXIF/GPS, with main-thread Canvas fallback)
   - SHA-256 cognition cache + IndexedDB receipt storage + Cross-Phone Shared Receipt Proof sync
   - 3-stage $0-first OCR pipeline (SHA-256 cache -> Apple Vision -> Edge AI / local Tesseract)
   - Swipe-left Delete (Owner-approval aware) & swipe-right Quick Edit gestures */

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
  VISION_WORKER_URL
} from './vision-client.js';
import {
  attachExpenseRowGestures,
  mountReceiptThumb,
  openReceiptLightbox
} from './expense-gestures.js';
import { recognizeReceiptOnDevice } from '../ios/apple-vision-ocr.js';
import { isNativeIOS } from '../ios/capacitor-bridge.js';

let worker = null;
let undoTimer = null;

if (typeof window !== 'undefined') {
  window.__tpOpenReceiptLightbox = openReceiptLightbox;
}

function ensureYumeHeartStyle() {
  if (document.getElementById('tp-exp-heart-css')) return;
  const style = document.createElement('style');
  style.id = 'tp-exp-heart-css';
  style.textContent = `.tp-heart-owe { color: #e11d48; }`;
  document.head.appendChild(style);
}

function formatHeartOweEl(amtEl) {
  if (!amtEl || amtEl.dataset.tpHeartDone) return;
  const raw = amtEl.textContent.trim();
  if (amtEl.classList.contains('negative') || /^[−-]/.test(raw) || /^(應付|Owes)\s+/i.test(raw)) {
    amtEl.textContent = `❤️ ${raw.replace(/^(?:應付|Owes)\s+/i, '').replace(/^[−-]\s*/, '')}`;
    amtEl.classList.remove('negative');
    amtEl.classList.add('tp-heart-owe');
    amtEl.dataset.tpHeartDone = '1';
  }
}

function applyYumeHeartBalances() {
  ensureYumeHeartStyle();
  const isYumeName = (txt) => /^yume(?:\s*\(|$|\s*·)/i.test(String(txt || '').trim());

  document.querySelectorAll('.exp-pbar-row, .exp-pbar-card, .exp-matrix-row, #sheet .sum-table tbody tr, .exp-settle-row').forEach((row) => {
    const nameEl = row.querySelector('.user-text');
    if (!nameEl || !isYumeName(nameEl.textContent)) return;
    row.querySelectorAll('.negative').forEach(formatHeartOweEl);
  });

  const psHead = document.querySelector('.exp-personal-statement .exp-ps-head .user-text');
  if (psHead && isYumeName(psHead.textContent)) {
    document.querySelectorAll('.exp-personal-statement .negative').forEach(formatHeartOweEl);
  }

  const tr = typeof window.trip === 'function' ? window.trip() : null;
  const viewer = tr && typeof window.currentViewerMember === 'function' ? window.currentViewerMember(tr) : null;
  if (viewer && /^yume$/i.test(String(viewer.name || '').trim())) {
    document.querySelectorAll('.spend .exp-my-net.negative').forEach(formatHeartOweEl);
  }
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
    nameIn.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (catSel && r.category && [...catSel.options].some((o) => o.value === r.category)) {
    catSel.value = r.category;
  }
}

function enhanceExpensesList() {
  if (typeof window.trip !== 'function') return;
  const tr = window.trip();
  if (!tr) return;

  applyYumeHeartBalances();
  revokeReceiptScope('thumb:');
  const expById = new Map((tr.expenses || []).map((e) => [e.id, e]));

  document.querySelectorAll('.exp-row[data-exp-id]').forEach((row) => {
    if (row.dataset.tpEnhanced) return;
    row.dataset.tpEnhanced = '1';
    const id = row.dataset.expId;
    const exp = expById.get(id);
    if (!exp) return;

    const thumbSlot = row.querySelector('[data-receipt-thumb]');
    if (thumbSlot && exp.receiptId) {
      mountReceiptThumb(thumbSlot, exp.receiptId).catch(() => {});
    }

    attachExpenseRowGestures(row, {
      onEdit: () => {
        if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
        if (typeof window.expenseForm === 'function') window.expenseForm(id);
      },
      onDelete: () => {
        if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
        if (typeof window.__tpDeleteOrRequestExpense === 'function') {
          window.__tpDeleteOrRequestExpense(id, { showUndoToast, deleteReceiptBlob });
        }
      }
    });
  });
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
  window.__tpPendingReceiptBlob = fullBlob;

  if (prep.lines?.length && typeof window.rcParseLines === 'function') {
    const cands = window.rcParseLines(prep.lines);
    const text = prep.lines.map((l) => l.text).join('\n');
    const lang = typeof window.rcLanguage === 'function' ? window.rcLanguage(text) : 'en';
    const tr = typeof window.trip === 'function' ? window.trip() : null;
    const cur = typeof window.rcCurrency === 'function' ? window.rcCurrency(text, lang, tr?.currency) : null;
    if (cands?.[0]?.val > 0) {
      const receipt = { amount: cands[0].val, currency: cur?.code || tr?.currency || 'JPY', merchant: '', category: 'Other' };
      applyExtractedReceipt(receipt);
      setStatus(zh ? `✓ 已解析 PDF（${receipt.currency} ${receipt.amount}）` : `✓ PDF parsed (${receipt.currency} ${receipt.amount})`);
      emitScanProgress('done', `✓ ${receipt.currency} ${receipt.amount}`, 'success');
      return true;
    }
  }

  const cached = await getCachedCognition(hash);
  if (cached) {
    applyExtractedReceipt(cached);
    setStatus(zh ? `✓ 即時辨識 · ${cached.currency} ${cached.amount}` : `✓ Recognized · ${cached.currency} ${cached.amount}`);
    emitScanProgress('done', `✓ ${cached.currency} ${cached.amount}`, 'success');
    return true;
  }

  setStatus(zh ? '已附加 PDF · 正在辨識收據…' : 'PDF attached · Scanning receipt…');
  emitScanProgress('scanning', zh ? '正在掃描收據…' : 'Scanning receipt…');
  const res = await scanReceiptWithEdge(fullBlob, VISION_WORKER_URL);
  if (res.ok && res.receipt) {
    await setCachedCognition(hash, res.receipt);
    applyExtractedReceipt(res.receipt);
    setStatus(zh ? `✓ 已掃描 ${res.receipt.currency} ${res.receipt.amount}` : `✓ Scanned ${res.receipt.currency} ${res.receipt.amount}`);
    emitScanProgress('done', `✓ ${res.receipt.currency} ${res.receipt.amount}`, 'success');
    return true;
  }
  setStatus(zh ? '已附加 PDF 收據（同步預覽已就緒）' : 'PDF receipt attached (synced proof ready).');
  emitScanProgress('done', zh ? '收據已附加' : 'Receipt attached', 'info');
  return true;
}

async function processReceiptFiles(files) {
  const file = files?.[0];
  if (!file) return;
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  const isImg = file.type.startsWith('image/');
  if (!isPdf && !isImg) return;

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

    setStatus(zh ? '正在移除 GPS 私隱資訊並壓縮收據…' : 'Stripping EXIF & compressing receipt…');
    emitScanProgress('scanning', zh ? '正在壓縮收據…' : 'Compressing receipt…');
    const { fullBlob, thumbBlob, hash } = await compressSafely(file);
    const rid = `rc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    await saveReceiptBlob(rid, fullBlob, thumbBlob, { name: file.name, type: fullBlob.type });
    window.__tpPendingReceiptId = rid;
    window.__tpPendingReceiptBlob = fullBlob;

    const cached = await getCachedCognition(hash);
    if (cached) {
      applyExtractedReceipt(cached);
      setStatus(zh
        ? `✓ 已辨識 · ${cached.currency} ${cached.amount}${cached.merchant ? ` · ${cached.merchant}` : ''}`
        : `✓ Recognized · ${cached.currency} ${cached.amount}${cached.merchant ? ` · ${cached.merchant}` : ''}`);
      emitScanProgress('done', `✓ ${cached.currency} ${cached.amount}`, 'success');
      return;
    }

    const tr = typeof window.trip === 'function' ? window.trip() : null;
    const nativeVision = await recognizeReceiptOnDevice(fullBlob, { defaultCurrency: tr?.currency || 'JPY' });
    if (nativeVision.ok && nativeVision.receipt) {
      await setCachedCognition(hash, nativeVision.receipt);
      applyExtractedReceipt(nativeVision.receipt);
      setStatus(zh
        ? `✓ Apple Vision 辨識 · ${nativeVision.receipt.currency} ${nativeVision.receipt.amount}`
        : `✓ Apple Vision · ${nativeVision.receipt.currency} ${nativeVision.receipt.amount}`);
      emitScanProgress('done', `✓ ${nativeVision.receipt.currency} ${nativeVision.receipt.amount}`, 'success');
      return;
    }

    if (!VISION_WORKER_URL || !navigator.onLine) {
      if (fallbackToLegacyOcr()) return;
    }

    setStatus(zh ? '已附加收據 · 正在辨識金額…' : 'Receipt attached · Reading amount…');
    emitScanProgress('scanning', zh ? '讀取收據中…' : 'Reading receipt…');
    const res = await scanReceiptWithEdge(fullBlob, VISION_WORKER_URL);

    if (res.ok && res.receipt) {
      await setCachedCognition(hash, res.receipt);
      applyExtractedReceipt(res.receipt);
      setStatus(zh
        ? `✓ 已掃描 ${res.receipt.currency} ${res.receipt.amount}${res.receipt.merchant ? ` · ${res.receipt.merchant}` : ''}`
        : `✓ Scanned ${res.receipt.currency} ${res.receipt.amount}${res.receipt.merchant ? ` · ${res.receipt.merchant}` : ''}`);
      emitScanProgress('done', `✓ ${res.receipt.currency} ${res.receipt.amount}`, 'success');
    } else if (!fallbackToLegacyOcr()) {
      setStatus(zh ? '✓ 收據相片已附加（儲存後同步至團隊預覽）' : '✓ Receipt photo attached (syncs proof on save).');
      emitScanProgress('done', zh ? '收據已附加' : 'Receipt attached', 'info');
    }
  } catch {
    if (!fallbackToLegacyOcr()) {
      setStatus(zh ? '請手動確認收據金額。' : 'Please enter the receipt amount manually.');
      emitScanProgress('error', zh ? '請手動輸入' : 'Manual entry', 'warn');
    }
  }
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
    try {
      await processReceiptFiles(files);
    } finally {
      try { input.value = ''; } catch {}
    }
  }, true);
}

window.__tpOnExpenseSaved = (savedExp) => {
  const blob = window.__tpPendingReceiptBlob;
  window.__tpPendingReceiptBlob = null;
  if (savedExp?.receiptId && blob && typeof window.syncReceiptProof === 'function' && typeof window.trip === 'function') {
    window.syncReceiptProof(window.trip(), savedExp.receiptId, blob).catch(() => {});
  }
};

window.__tpExpenseBridge = {
  enhanceList: enhanceExpensesList,
  applyYumeHeart: applyYumeHeartBalances,
  processFiles: processReceiptFiles,
  mountReceiptThumb,
  openReceiptLightbox,
  deleteReceiptBlob
};

requestPersistentStorage();
attachEdgeScanInterceptor();
enhanceExpensesList();
