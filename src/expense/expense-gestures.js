// One-handed iOS 17+ swipe gestures (left=delete w/ Undo, right=edit) + Pinch/Double-tap/Thumb-bar Receipt Lightbox.
import { getReceiptRecord, saveReceiptBlob, createManagedUrl, revokeReceiptUrl } from './receipt-db.js';
import { triggerHaptic } from '../ios/capacitor-bridge.js';

async function resolveReceiptRecord(receiptId) {
  let rec = await getReceiptRecord(receiptId);
  if (rec?.fullBlob) return rec;
  if (typeof window !== 'undefined' && typeof window.fetchReceiptProof === 'function' && typeof window.trip === 'function') {
    const blob = await window.fetchReceiptProof(window.trip(), receiptId);
    if (blob) {
      await saveReceiptBlob(receiptId, blob, blob, { syncedProof: true, type: blob.type });
      rec = await getReceiptRecord(receiptId);
    }
  }
  return rec;
}

export function attachExpenseRowGestures(rowEl, { onDelete, onEdit }) {
  let startX = 0, startY = 0, dx = 0, tracking = false, lockedHorizontal = false, crossed = false;

  rowEl.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    dx = 0;
    tracking = true;
    lockedHorizontal = false;
    crossed = false;
    rowEl.style.transition = 'none';
  }, { passive: true });

  rowEl.addEventListener('touchmove', (e) => {
    if (!tracking) return;
    const curX = e.touches[0].clientX - startX;
    const curY = e.touches[0].clientY - startY;
    if (!lockedHorizontal) {
      if (Math.abs(curY) > Math.abs(curX) && Math.abs(curY) > 8) {
        tracking = false;
        rowEl.style.transform = '';
        return;
      }
      if (Math.abs(curX) > 10) lockedHorizontal = true;
      else return;
    }
    dx = Math.max(-108, Math.min(108, curX));
    rowEl.style.transform = `translate3d(${dx}px, 0, 0)`;
    const del = dx <= -56;
    const edit = dx >= 56;
    rowEl.classList.toggle('tp-swipe-del', del);
    rowEl.classList.toggle('tp-swipe-edit', edit);
    if ((del || edit) && !crossed) {
      crossed = true;
      triggerHaptic('light');
    } else if (!del && !edit) {
      crossed = false;
    }
  }, { passive: true });

  const finish = () => {
    if (!tracking) return;
    tracking = false;
    crossed = false;
    rowEl.classList.remove('tp-swipe-del', 'tp-swipe-edit');
    rowEl.style.transition = 'transform 180ms cubic-bezier(.2,.8,.2,1)';
    rowEl.style.transform = 'translate3d(0, 0, 0)';
    if (dx <= -72 && typeof onDelete === 'function') { triggerHaptic('medium'); onDelete(); }
    else if (dx >= 72 && typeof onEdit === 'function') { triggerHaptic('light'); onEdit(); }
    dx = 0;
  };

  rowEl.addEventListener('touchend', finish, { passive: true });
  rowEl.addEventListener('touchcancel', finish, { passive: true });
}

export async function mountReceiptThumb(container, receiptId) {
  const rec = await resolveReceiptRecord(receiptId);
  if (!rec?.thumbBlob) return;
  const img = document.createElement('img');
  img.className = 'exp-receipt-thumb';
  img.alt = 'Attached receipt';
  img.width = 36;
  img.height = 36;
  img.loading = 'lazy';
  img.src = createManagedUrl(`thumb:${receiptId}`, rec.thumbBlob);
  img.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openReceiptLightbox(receiptId);
  });
  container.replaceChildren(img);
}

export async function openReceiptLightbox(receiptId) {
  const rec = await resolveReceiptRecord(receiptId);
  const zh = typeof window.language === 'string'
    ? window.language === 'zh'
    : document.documentElement.lang.startsWith('zh');
  if (!rec?.fullBlob) {
    if (typeof window.toast === 'function') {
      window.toast(zh ? '收據相片尚未同步或僅存於原上傳裝置' : 'Receipt photo not available on this device yet.');
    }
    return;
  }

  const overlay = document.createElement('div');
  overlay.className = 'rc-lightbox';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', zh ? '收據預覽' : 'Receipt preview');

  const stage = document.createElement('div');
  stage.className = 'rc-lightbox-stage';

  const img = document.createElement('img');
  img.className = 'rc-lightbox-img';
  img.alt = zh ? '完整收據相片' : 'Receipt full view';
  img.draggable = false;
  img.src = createManagedUrl(`full:${receiptId}`, rec.fullBlob);
  stage.append(img);

  // One-handed bottom thumb-zone bar: Shrink (-), Reset (1x), Enlarge (+), Close
  const bar = document.createElement('div');
  bar.className = 'rc-lightbox-bar';

  const makeBtn = (label, aria) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    if (aria) b.setAttribute('aria-label', aria);
    return b;
  };
  const zoomOutBtn = makeBtn('−', zh ? '縮小收據' : 'Shrink receipt');
  const resetBtn = makeBtn('1×', zh ? '重設縮放' : 'Reset zoom');
  const zoomInBtn = makeBtn('+', zh ? '放大收據' : 'Enlarge receipt');
  const closeBtn = makeBtn(zh ? '完成' : 'Done', zh ? '關閉收據' : 'Close receipt');
  closeBtn.className = 'rc-lightbox-done';
  bar.append(zoomOutBtn, resetBtn, zoomInBtn, closeBtn);

  let scale = 1, tx = 0, ty = 0;
  let lastTap = 0, pinchDist0 = 0, pinchScale0 = 1;
  let dragX0 = 0, dragY0 = 0, dragTx0 = 0, dragTy0 = 0, dragging = false;

  const applyTransform = (animate = false) => {
    img.style.transition = animate ? 'transform 180ms cubic-bezier(.2,.8,.2,1)' : 'none';
    img.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale})`;
    resetBtn.textContent = `${scale.toFixed(1).replace(/\.0$/, '')}×`;
  };

  const setScale = (next) => {
    scale = Math.max(1, Math.min(4, next));
    if (scale === 1) { tx = 0; ty = 0; }
    applyTransform(true);
  };

  const close = () => {
    revokeReceiptUrl(`full:${receiptId}`);
    overlay.remove();
  };

  zoomOutBtn.addEventListener('click', (e) => { e.stopPropagation(); setScale(scale - 0.6); });
  zoomInBtn.addEventListener('click', (e) => { e.stopPropagation(); setScale(scale + 0.6); });
  resetBtn.addEventListener('click', (e) => { e.stopPropagation(); setScale(1); });
  closeBtn.addEventListener('click', (e) => { e.stopPropagation(); close(); });
  overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target === stage) close(); });

  // Pinch-to-zoom, 1-finger pan / swipe-down-to-dismiss, and double-tap enlarge/shrink
  stage.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      dragging = false;
      pinchDist0 = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      pinchScale0 = scale;
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTap < 280) {
        lastTap = 0;
        setScale(scale > 1.2 ? 1 : 2.4);
        return;
      }
      lastTap = now;
      dragging = true;
      dragX0 = e.touches[0].clientX;
      dragY0 = e.touches[0].clientY;
      dragTx0 = tx;
      dragTy0 = ty;
    }
  }, { passive: true });

  stage.addEventListener('touchmove', (e) => {
    if (e.touches.length === 2 && pinchDist0 > 0) {
      e.preventDefault();
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      scale = Math.max(1, Math.min(4, pinchScale0 * (d / pinchDist0)));
      if (scale === 1) { tx = 0; ty = 0; }
      applyTransform(false);
    } else if (e.touches.length === 1 && dragging) {
      const dx = e.touches[0].clientX - dragX0;
      const dy = e.touches[0].clientY - dragY0;
      if (scale > 1.02) {
        e.preventDefault();
        tx = dragTx0 + dx;
        ty = dragTy0 + dy;
        applyTransform(false);
      } else if (dy > 0) {
        ty = dy;
        applyTransform(false);
      }
    }
  }, { passive: false });

  stage.addEventListener('touchend', (e) => {
    if (e.touches.length < 2) pinchDist0 = 0;
    if (e.touches.length === 0 && dragging) {
      dragging = false;
      if (scale <= 1.02 && ty > 110) close();
      else if (scale <= 1.02) { tx = 0; ty = 0; applyTransform(true); }
    }
  }, { passive: true });

  overlay.append(stage, bar);
  document.body.append(overlay);
}
