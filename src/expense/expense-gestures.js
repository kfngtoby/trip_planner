// One-handed iOS swipe gestures (left=delete w/ Undo, right=edit) + XSS-safe receipt thumbnail lightbox.
import { getReceiptRecord, createManagedUrl, revokeReceiptUrl } from './receipt-db.js';

export function attachExpenseRowGestures(rowEl, { onDelete, onEdit }) {
  let startX = 0, startY = 0, dx = 0, tracking = false;

  rowEl.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    dx = 0;
    tracking = true;
    rowEl.style.transition = 'none';
  }, { passive: true });

  rowEl.addEventListener('touchmove', (e) => {
    if (!tracking) return;
    const curX = e.touches[0].clientX - startX;
    const curY = e.touches[0].clientY - startY;
    if (Math.abs(curY) > Math.abs(curX) && Math.abs(dx) < 10) {
      tracking = false;
      return;
    }
    dx = Math.max(-96, Math.min(96, curX));
    rowEl.style.transform = `translate3d(${dx}px, 0, 0)`;
  }, { passive: true });

  rowEl.addEventListener('touchend', () => {
    if (!tracking) return;
    tracking = false;
    rowEl.style.transition = 'transform 160ms cubic-bezier(.2,.8,.2,1)';
    rowEl.style.transform = 'translate3d(0, 0, 0)';
    if (dx <= -72 && typeof onDelete === 'function') onDelete();
    else if (dx >= 72 && typeof onEdit === 'function') onEdit();
  }, { passive: true });
}

export async function mountReceiptThumb(container, receiptId) {
  const rec = await getReceiptRecord(receiptId);
  if (!rec?.thumbBlob) return;
  const img = document.createElement('img');
  img.className = 'exp-receipt-thumb';
  img.alt = 'Attached receipt';
  img.width = 40;
  img.height = 40;
  img.src = createManagedUrl(`thumb:${receiptId}`, rec.thumbBlob);
  img.addEventListener('click', (e) => {
    e.stopPropagation();
    openReceiptLightbox(receiptId);
  });
  container.replaceChildren(img);
}

export async function openReceiptLightbox(receiptId) {
  const rec = await getReceiptRecord(receiptId);
  if (!rec?.fullBlob) return;
  const overlay = document.createElement('div');
  overlay.className = 'rc-lightbox';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  const img = document.createElement('img');
  img.className = 'rc-lightbox-img';
  img.alt = 'Receipt full view';
  img.src = createManagedUrl(`full:${receiptId}`, rec.fullBlob);

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'rc-lightbox-close';
  closeBtn.textContent = 'Close';

  const close = () => {
    revokeReceiptUrl(`full:${receiptId}`);
    overlay.remove();
  };
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

  overlay.append(closeBtn, img);
  document.body.append(overlay);
}
