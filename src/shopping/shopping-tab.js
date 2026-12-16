/**
 * Minimalist, Japan-Ready Shared Shopping List Tab (`#/trip/<id>/shop`).
 * - Grouped by Store / Location (Donki, 松本清, Bic Camera, etc.)
 * - Ultra-clean collapsed checklist row: Checkbox + Thumbnail + Name/JP + Qty & Est. Price
 * - Tap row to expand details + 1-tap "🙋 問店員 / Show Staff" full-screen Japanese Staff Card
 * - Tap photo thumbnail directly to launch Staff Card in 1 tap
 * - Shared live via tr.shopping[] (Firestore + localStorage + Excel 3rd tab)
 * - Viewer-first ("Me" pinned first in For-whom filter & picker)
 */

const SHOP_UI = {
  tripId: '',
  expandedId: '',
  storeFilter: 'all',
  whoFilter: 'all',
  hideBought: false
};

const JAPAN_STORE_PRESETS = [
  'Donki 唐吉訶德',
  '松本清 Matsumoto Kiyoshi',
  '大國藥妝 Daikoku',
  'Bic Camera',
  'Loft',
  'Hands',
  'Uniqlo / GU',
  'Beams',
  '無印良品 MUJI',
  '機場免稅店 Airport Duty Free',
  '便利店 7-11 / Lawson / FamilyMart'
];

const STAFF_PHRASES = [
  {
    key: 'find',
    labelZh: '搵貨位置',
    labelEn: 'Where is it?',
    jp: 'すみません、これを探しています。\nどこにありますか？',
    subZh: '不好意思，我在找這個商品，請問在哪裡？',
    subEn: "Excuse me, I'm looking for this. Where can I find it?"
  },
  {
    key: 'stock',
    labelZh: '問有無貨',
    labelEn: 'In stock?',
    jp: 'すみません、これの在庫はありますか？',
    subZh: '不好意思，請問這個還有貨嗎？',
    subEn: 'Excuse me, do you have this in stock?'
  },
  {
    key: 'taxfree',
    labelZh: '問免稅',
    labelEn: 'Tax-free?',
    jp: '免税（タックスフリー）はできますか？',
    subZh: '請問這裡可以辦理免稅嗎？',
    subEn: 'Is tax-free shopping available here?'
  },
  {
    key: 'variant',
    labelZh: '問其他款/碼',
    labelEn: 'Other size/color?',
    jp: '他の色やサイズはありますか？',
    subZh: '請問有其他顏色或尺寸嗎？',
    subEn: 'Do you have other colors or sizes?'
  }
];

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isZhLang() {
  return (typeof window !== 'undefined' && window.language === 'zh') ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('tp_lang') === 'zh');
}

function fmtShopPrice(amount, cur) {
  const n = Number(amount) || 0;
  if (n <= 0) return '';
  if (typeof window.fmtOrigAmount === 'function') return window.fmtOrigAmount(n, cur || 'JPY');
  const sym = cur === 'JPY' ? '¥' : cur === 'HKD' ? 'HK$' : `${cur || 'JPY'} `;
  return `${sym}${Math.round(n).toLocaleString()}`;
}

function compressImageFile(file, maxSide = 640, quality = 0.76) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image'));
      img.onload = () => {
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function orderedMembersForViewer(tr) {
  const list = (tr.members || []).slice();
  const viewerId = (typeof window.currentViewerMember === 'function' ? window.currentViewerMember(tr)?.id : '') || '';
  if (!viewerId || list.length <= 1) return { members: list, viewerId };
  const idx = list.findIndex(m => m.id === viewerId);
  if (idx <= 0) return { members: list, viewerId };
  return { members: [list[idx], ...list.slice(0, idx), ...list.slice(idx + 1)], viewerId };
}

function resolveWhoLabel(tr, forWho, viewerId, zh) {
  if (!forWho) return '';
  const m = (tr.members || []).find(x => x.id === forWho);
  if (m) return `${m.name}${m.id === viewerId ? (zh ? ' (你)' : ' (You)') : ''}`;
  return forWho;
}

/**
 * Full-Screen High-Contrast Japan Store Staff Card ("問店員").
 * Designed to hand straight to a Japanese clerk — large photo, huge Japanese name, quantity in Japanese, quick phrases.
 */
export function openStaffCard(item, zh = isZhLang()) {
  document.getElementById('tp-staff-overlay')?.remove();
  let phraseKey = 'find';
  let zoomed = false;

  const ov = document.createElement('div');
  ov.id = 'tp-staff-overlay';
  ov.className = 'shop-staff-overlay';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');

  const renderCard = () => {
    const p = STAFF_PHRASES.find(x => x.key === phraseKey) || STAFF_PHRASES[0];
    const jpMain = item.jpName || item.name;
    const subName = item.jpName && item.name && item.jpName !== item.name ? item.name : '';
    const qtyJp = item.qty > 1 ? `${item.qty}個 ほしいです` : '1個 ほしいです';

    ov.innerHTML = `
      <div class="shop-staff-card">
        <div class="shop-staff-top">
          <span class="shop-staff-badge">🇯🇵 ${zh ? '店員協助卡' : 'Staff Card'}</span>
          <button type="button" class="shop-staff-close" data-staff-close aria-label="${zh ? '關閉' : 'Close'}">✕</button>
        </div>
        <div class="shop-staff-ask">
          <p class="shop-staff-jp-ask">${escHtml(p.jp).replace(/\n/g, '<br>')}</p>
          <small>${escHtml(zh ? p.subZh : p.subEn)}</small>
        </div>
        ${item.imgUrl ? `
          <div class="shop-staff-img-wrap ${zoomed ? 'is-zoomed' : ''}" data-staff-zoom>
            <img src="${escHtml(item.imgUrl)}" alt="${escHtml(jpMain)}">
            <span class="shop-staff-zoom-hint">${zoomed ? (zh ? '點按縮小' : 'Tap to fit') : (zh ? '點按放大圖片' : 'Tap to zoom')}</span>
          </div>` : ''}
        <div class="shop-staff-product">
          <strong class="shop-staff-jp-name">${escHtml(jpMain)}</strong>
          ${subName ? `<span class="shop-staff-sub-name">${escHtml(subName)}</span>` : ''}
          <div class="shop-staff-pills">
            <span class="shop-staff-qty">${escHtml(qtyJp)}</span>
            ${item.estPrice > 0 ? `<span class="shop-staff-price">≈ ${escHtml(fmtShopPrice(item.estPrice, item.estCur))}</span>` : ''}
          </div>
          ${item.note ? `<p class="shop-staff-note">${escHtml(item.note)}</p>` : ''}
        </div>
        <div class="shop-staff-phrases" role="group">
          ${STAFF_PHRASES.map(ph => `
            <button type="button" data-staff-phrase="${ph.key}" aria-pressed="${ph.key === phraseKey}">
              ${escHtml(zh ? ph.labelZh : ph.labelEn)}
            </button>`).join('')}
        </div>
      </div>`;
  };

  renderCard();
  ov.addEventListener('click', e => {
    if (e.target === ov || e.target.closest('[data-staff-close]')) {
      ov.remove();
      return;
    }
    if (e.target.closest('[data-staff-zoom]')) {
      zoomed = !zoomed;
      renderCard();
      return;
    }
    const phBtn = e.target.closest('[data-staff-phrase]');
    if (phBtn) {
      phraseKey = phBtn.dataset.staffPhrase;
      renderCard();
    }
  });
  document.body.appendChild(ov);
}

/**
 * Add / Edit Shopping Item Modal Sheet.
 */
function openShopItemForm(tr, existing = null) {
  if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
  const zh = isZhLang();
  const editing = Boolean(existing);
  const { members, viewerId } = orderedMembersForViewer(tr);
  const existingStores = [...new Set((tr.shopping || []).map(x => x.store).filter(Boolean))];
  const storeOptions = [...new Set([...existingStores, ...JAPAN_STORE_PRESETS])];
  let imgDataUrl = existing?.imgUrl || '';

  const defaultFor = editing ? (existing.forWho || '') : (viewerId || '');

  window.openSheet({
    title: editing ? (zh ? '編輯購物項目' : 'Edit item') : (zh ? '新增必買項目' : 'Add shopping item'),
    submit: editing ? (zh ? '儲存' : 'Save') : (zh ? '加入清單' : 'Add to list'),
    body: `
      <label class="full">
        <span>${zh ? '商品名稱' : 'Item name'}</span>
        <input name="name" required maxlength="160" value="${escHtml(existing?.name || '')}" placeholder="${zh ? '例如：Loxonin 止痛藥 / Fino 髮膜' : 'e.g. Loxonin Pain Relief / Fino Hair Mask'}">
      </label>
      <label class="full">
        <span>${zh ? '日文原名 (問店員用 · 強烈建議)' : 'Japanese name (for store staff)'}</span>
        <input name="jpName" maxlength="160" value="${escHtml(existing?.jpName || '')}" placeholder="${zh ? '例如：ロキソニンSプレミアム / フィーノ プレミアムタッチ' : 'e.g. ロキソニンSプレミアム'}">
      </label>
      <label class="full">
        <span>${zh ? '店舖 / 地點' : 'Store / Location'}</span>
        <input name="store" list="shop-store-list" maxlength="100" value="${escHtml(existing?.store || (SHOP_UI.storeFilter !== 'all' ? SHOP_UI.storeFilter : ''))}" placeholder="${zh ? '例如：松本清、Donki、Beams' : 'e.g. Matsumoto Kiyoshi, Donki, Beams'}">
        <datalist id="shop-store-list">${storeOptions.map(s => `<option value="${escHtml(s)}"></option>`).join('')}</datalist>
      </label>
      <div class="pair">
        <label>
          <span>${zh ? '數量' : 'Qty'}</span>
          <input name="qty" type="number" min="1" max="999" step="1" inputmode="numeric" value="${existing?.qty || 1}">
        </label>
        <label>
          <span>${zh ? '預估單價' : 'Est. unit price'}</span>
          <input name="estPrice" type="number" min="0" step="any" inputmode="decimal" value="${existing?.estPrice > 0 ? existing.estPrice : ''}" placeholder="0">
        </label>
      </div>
      <div class="pair">
        <label>
          <span>${zh ? '幣別' : 'Currency'}</span>
          <select name="estCur">
            ${['JPY', 'HKD', 'USD', 'TWD', 'KRW', 'EUR', 'GBP', 'THB', 'SGD', 'CNY'].map(c =>
              `<option value="${c}" ${(existing?.estCur || 'JPY') === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </label>
        <label>
          <span>${zh ? '幫邊個買' : 'For whom'}</span>
          <select name="forWho">
            <option value="">${zh ? '未指定 / 共用' : 'Anyone / Shared'}</option>
            ${members.map(m => `<option value="${escHtml(m.id)}" ${defaultFor === m.id ? 'selected' : ''}>${escHtml(m.name)}${m.id === viewerId ? (zh ? ' (你)' : ' (You)') : ''}</option>`).join('')}
            <option value="${zh ? '手信 / 親友' : 'Souvenir / Gift'}" ${defaultFor === '手信 / 親友' || defaultFor === 'Souvenir / Gift' ? 'selected' : ''}>${zh ? '手信 / 親友' : 'Souvenir / Gift'}</option>
          </select>
        </label>
      </div>
      <div class="shop-photo-field">
        <div class="shop-photo-head">
          <span>${zh ? '商品圖片 (問店員最方便)' : 'Product photo (best for showing staff)'}</span>
          <label class="shop-photo-pick">
            <span>📷 ${zh ? '從相簿選取' : 'Upload photo'}</span>
            <input type="file" id="shop-img-file" accept="image/*" hidden>
          </label>
        </div>
        <div id="shop-img-prev" class="shop-img-prev">${imgDataUrl ? `<img src="${escHtml(imgDataUrl)}" alt=""><button type="button" class="text-btn" id="shop-img-clear">${zh ? '移除圖片' : 'Remove'}</button>` : ''}</div>
        <input name="imgUrl" type="url" value="${/^https?:\/\//i.test(imgDataUrl) ? escHtml(imgDataUrl) : ''}" placeholder="${zh ? '或貼上圖片網址 (https://...)' : 'Or paste image URL (https://...)'}">
      </div>
      <label class="full">
        <span>${zh ? '規格 / 備註 (顏色、容量、退稅提示)' : 'Variant / Notes (size, color, tax-free)'}</span>
        <input name="note" maxlength="400" value="${escHtml(existing?.note || '')}" placeholder="${zh ? '例如：藍色 24 錠裝 / M 碼 / 滿 ¥5,500 免稅' : 'e.g. Blue 24-pack / Size M'}">
      </label>
      ${editing ? `<button type="button" class="danger wide" id="shop-del-btn">${zh ? '刪除此項目' : 'Delete item'}</button>` : ''}`,
    onOpen: root => {
      root.querySelector('[name=name]')?.focus();
      const prevEl = root.querySelector('#shop-img-prev');
      const urlIn = root.querySelector('[name=imgUrl]');

      const paintPreview = () => {
        prevEl.innerHTML = imgDataUrl
          ? `<img src="${escHtml(imgDataUrl)}" alt=""><button type="button" class="text-btn" id="shop-img-clear">${zh ? '移除圖片' : 'Remove'}</button>`
          : '';
        prevEl.querySelector('#shop-img-clear')?.addEventListener('click', () => {
          imgDataUrl = '';
          if (urlIn) urlIn.value = '';
          paintPreview();
        });
      };
      paintPreview();

      root.querySelector('#shop-img-file')?.addEventListener('change', async ev => {
        const f = ev.target.files?.[0];
        if (!f) return;
        try {
          imgDataUrl = await compressImageFile(f);
          if (urlIn) urlIn.value = '';
          paintPreview();
        } catch {
          window.toast?.(zh ? '圖片讀取失敗' : 'Could not read image');
        }
      });

      urlIn?.addEventListener('input', () => {
        const u = urlIn.value.trim();
        if (/^https?:\/\//i.test(u)) { imgDataUrl = u; paintPreview(); }
      });

      root.querySelector('#shop-del-btn')?.addEventListener('click', () => {
        if (!tr.deletedIds || typeof tr.deletedIds !== 'object') tr.deletedIds = {};
        tr.deletedIds[existing.id] = Date.now();
        tr.shopping = (tr.shopping || []).filter(x => x.id !== existing.id);
        tr.updatedAt = Date.now();
        if (tr._vaultId && window.__tpVault?.persist) window.__tpVault.persist(tr);
        window.saveDb?.();
        window.closeSheet?.();
        renderShoppingTab();
        window.toast?.(zh ? '已刪除' : 'Deleted');
      });
    },
    onSubmit: f => {
      const name = String(f.get('name') || '').trim();
      const jpName = String(f.get('jpName') || '').trim();
      if (!name && !jpName) return window.sheetError?.(zh ? '請輸入商品名稱或日文原名' : 'Enter an item name');
      const urlVal = String(f.get('imgUrl') || '').trim();
      const finalImg = /^https?:\/\//i.test(urlVal) ? urlVal : imgDataUrl;
      const rec = {
        id: existing?.id || (typeof window.uid === 'function' ? window.uid('sh') : `sh_${Date.now()}`),
        name: name || jpName,
        jpName,
        store: String(f.get('store') || '').trim(),
        qty: Math.max(1, Math.min(999, Math.round(Number(f.get('qty')) || 1))),
        estPrice: Math.max(0, Number(f.get('estPrice')) || 0),
        estCur: String(f.get('estCur') || 'JPY').trim().toUpperCase() || 'JPY',
        forWho: String(f.get('forWho') || '').trim(),
        imgUrl: finalImg,
        note: String(f.get('note') || '').trim(),
        bought: existing ? Boolean(existing.bought) : false,
        created: existing?.created || Date.now(),
        updatedAt: Date.now()
      };
      if (!Array.isArray(tr.shopping)) tr.shopping = [];
      if (editing) {
        const idx = tr.shopping.findIndex(x => x.id === existing.id);
        if (idx >= 0) tr.shopping[idx] = rec;
      } else {
        tr.shopping.unshift(rec);
      }
      tr.updatedAt = Date.now();
      if (tr._vaultId && window.__tpVault?.persist) window.__tpVault.persist(tr);
      window.saveDb?.();
      window.closeSheet?.();
      renderShoppingTab();
      window.toast?.(zh ? '已儲存' : 'Saved');
    }
  });
}

/**
 * Main Shopping List Tab Renderer (`<main data-panel="shop">`).
 */
export function renderShoppingTab() {
  const tr = typeof window.trip === 'function' ? window.trip() : null;
  const host = document.querySelector('main[data-panel="shop"]');
  if (!tr || !host) return;

  if (SHOP_UI.tripId !== tr.id) {
    SHOP_UI.tripId = tr.id;
    SHOP_UI.expandedId = '';
    SHOP_UI.storeFilter = 'all';
    SHOP_UI.whoFilter = 'all';
  }
  if (!Array.isArray(tr.shopping)) tr.shopping = [];

  const zh = isZhLang();
  const { members, viewerId } = orderedMembersForViewer(tr);
  const allItems = tr.shopping;
  const stores = [...new Set(allItems.map(x => x.store || '').filter(Boolean))];
  const whoTags = [...new Set(allItems.map(x => x.forWho || '').filter(Boolean))];
  // Order whoTags with viewerId first
  whoTags.sort((a, b) => (a === viewerId ? -1 : b === viewerId ? 1 : 0));

  const filtered = allItems.filter(it => {
    if (SHOP_UI.storeFilter !== 'all' && (it.store || '') !== SHOP_UI.storeFilter) return false;
    if (SHOP_UI.whoFilter !== 'all' && (it.forWho || '') !== SHOP_UI.whoFilter) return false;
    if (SHOP_UI.hideBought && it.bought) return false;
    return true;
  });

  const remaining = allItems.filter(x => !x.bought);
  const boughtCount = allItems.length - remaining.length;
  // Subtotal of remaining items grouped by currency
  const estByCur = new Map();
  remaining.forEach(x => {
    if (x.estPrice > 0) {
      const c = x.estCur || 'JPY';
      estByCur.set(c, (estByCur.get(c) || 0) + x.estPrice * (x.qty || 1));
    }
  });
  const estText = [...estByCur.entries()].map(([c, v]) => fmtShopPrice(v, c)).join(' + ');

  // Group filtered items by Store (unbought first inside each store)
  const uncategorized = zh ? '未指定店舖' : 'Any store';
  const groups = new Map();
  filtered.forEach(it => {
    const k = it.store || uncategorized;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(it);
  });
  groups.forEach(arr => arr.sort((a, b) => Number(a.bought) - Number(b.bought) || (b.created || 0) - (a.created || 0)));

  const renderItemRow = it => {
    const isOpen = SHOP_UI.expandedId === it.id;
    const totalEst = it.estPrice > 0 ? fmtShopPrice(it.estPrice * (it.qty || 1), it.estCur) : '';
    const whoLbl = resolveWhoLabel(tr, it.forWho, viewerId, zh);
    const hasStaffInfo = Boolean(it.jpName || it.imgUrl);

    return `
      <li class="shop-item ${it.bought ? 'is-bought' : ''} ${isOpen ? 'is-expanded' : ''}">
        <div class="shop-row" data-shop-toggle="${escHtml(it.id)}">
          <button type="button" class="shop-chk ${it.bought ? 'is-on' : ''}" data-shop-buy="${escHtml(it.id)}" aria-label="${it.bought ? (zh ? '取消已買' : 'Mark unbought') : (zh ? '標記已買' : 'Mark bought')}" aria-pressed="${it.bought}">
            ${it.bought ? '✓' : ''}
          </button>
          ${it.imgUrl ? `
            <button type="button" class="shop-thumb" data-shop-staff="${escHtml(it.id)}" aria-label="${zh ? '放大圖片 / 問店員' : 'Show staff / zoom photo'}">
              <img src="${escHtml(it.imgUrl)}" alt="" loading="lazy">
            </button>` : `
            <span class="shop-thumb is-empty" aria-hidden="true">🛍️</span>`}
          <div class="shop-main">
            <strong class="user-text">${escHtml(it.name)}</strong>
            ${it.jpName && it.jpName !== it.name ? `<small class="shop-jp">${escHtml(it.jpName)}</small>` : ''}
            ${whoLbl ? `<span class="shop-who-tag">${escHtml(whoLbl)}</span>` : ''}
          </div>
          <div class="shop-right">
            ${it.qty > 1 ? `<span class="shop-qty">×${it.qty}</span>` : ''}
            ${totalEst ? `<b class="shop-price">${escHtml(totalEst)}</b>` : ''}
          </div>
        </div>
        ${isOpen ? `
          <div class="shop-expand">
            ${it.imgUrl ? `
              <button type="button" class="shop-exp-img" data-shop-staff="${escHtml(it.id)}">
                <img src="${escHtml(it.imgUrl)}" alt="${escHtml(it.jpName || it.name)}">
                <span>🔍 ${zh ? '點按全螢幕問店員' : 'Tap for full-screen Staff Card'}</span>
              </button>` : ''}
            <div class="shop-exp-meta">
              ${it.jpName ? `<div><small>${zh ? '日文原名' : 'Japanese'}</small><b>${escHtml(it.jpName)}</b></div>` : ''}
              ${it.store ? `<div><small>${zh ? '店舖' : 'Store'}</small><span>${escHtml(it.store)}</span></div>` : ''}
              ${it.estPrice > 0 ? `<div><small>${zh ? '預估' : 'Estimate'}</small><span>${escHtml(fmtShopPrice(it.estPrice, it.estCur))}${it.qty > 1 ? ` × ${it.qty} = ${escHtml(totalEst)}` : ''}</span></div>` : ''}
              ${it.note ? `<div><small>${zh ? '備註' : 'Notes'}</small><span>${escHtml(it.note)}</span></div>` : ''}
            </div>
            <div class="shop-exp-acts">
              <button type="button" class="primary" data-shop-staff="${escHtml(it.id)}">🙋 ${zh ? '問店員' : 'Show Staff'}</button>
              <button type="button" data-shop-expense="${escHtml(it.id)}">💳 ${zh ? '記帳' : 'Log Expense'}</button>
              <button type="button" data-shop-edit="${escHtml(it.id)}">${zh ? '編輯' : 'Edit'}</button>
            </div>
          </div>` : ''}
      </li>`;
  };

  host.innerHTML = `
    <div class="shop-shell">
      <section class="shop-hero">
        <div class="shop-hero-info">
          <small>${zh ? '購物清單' : 'Shopping list'}</small>
          <div class="shop-hero-nums">
            <strong>${zh ? `待買 ${remaining.length} 件` : `${remaining.length} to buy`}</strong>
            ${estText ? `<span class="shop-hero-est">≈ ${escHtml(estText)}</span>` : ''}
          </div>
          ${allItems.length ? `<small class="shop-hero-prog">${zh ? `已買 ${boughtCount} / ${allItems.length} 件` : `${boughtCount} of ${allItems.length} bought`}</small>` : ''}
        </div>
        <div class="shop-hero-btns">
          <button type="button" class="shop-io-btn" id="shop-io-btn" aria-label="${zh ? '匯入 / 匯出 Excel' : 'Import / Export Excel'}" title="${zh ? '從 Excel 匯入或匯出購物清單' : 'Import or export Shopping Excel'}">Excel</button>
          <button type="button" class="primary shop-add-btn" id="shop-add-btn">+ ${zh ? '新增' : 'Add'}</button>
        </div>
      </section>

      ${allItems.length ? `
        <div class="shop-filters">
          <button type="button" class="shop-chip" data-shop-store="all" aria-pressed="${SHOP_UI.storeFilter === 'all'}">${zh ? '全部店舖' : 'All stores'}</button>
          ${stores.map(st => `<button type="button" class="shop-chip" data-shop-store="${escHtml(st)}" aria-pressed="${SHOP_UI.storeFilter === st}">${escHtml(st)}</button>`).join('')}
          ${whoTags.length > 1 ? whoTags.map(w => `<button type="button" class="shop-chip is-who" data-shop-who="${escHtml(w)}" aria-pressed="${SHOP_UI.whoFilter === w}">${escHtml(resolveWhoLabel(tr, w, viewerId, zh))}</button>`).join('') : ''}
          ${boughtCount > 0 ? `<button type="button" class="shop-chip" data-shop-hide-bought aria-pressed="${SHOP_UI.hideBought}">${zh ? '隱藏已買' : 'Hide bought'}</button>` : ''}
        </div>` : ''}

      ${filtered.length ? [...groups.entries()].map(([storeName, list]) => {
        const leftInStore = list.filter(x => !x.bought).length;
        return `
          <section class="shop-group">
            <header class="shop-group-head">
              <strong>${escHtml(storeName)}</strong>
              <small>${zh ? `尚餘 ${leftInStore} / ${list.length}` : `${leftInStore} left · ${list.length}`}</small>
            </header>
            <ul class="shop-list">${list.map(renderItemRow).join('')}</ul>
          </section>`;
      }).join('') : `
        <section class="shop-empty">
          <div class="shop-empty-ico" aria-hidden="true">🛍️</div>
          <h3>${zh ? '建立你的日本必買清單' : 'Build your trip shopping list'}</h3>
          <p>${zh ? '按店舖分類、附上圖片及日文原名，在店內一鍵開啟「問店員卡」直接給店員看！' : 'Group by store with photos and Japanese names — tap Show Staff in any store for instant help.'}</p>
          <button type="button" class="primary" id="shop-empty-add">+ ${zh ? '新增第一件商品' : 'Add first item'}</button>
        </section>`}
    </div>`;

  host.querySelector('#shop-add-btn')?.addEventListener('click', () => openShopItemForm(tr));
  host.querySelector('#shop-empty-add')?.addEventListener('click', () => openShopItemForm(tr));
  host.querySelector('#shop-io-btn')?.addEventListener('click', () => {
    if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
    window.openSheet({
      title: zh ? '購物清單 Excel 匯入 / 匯出' : 'Shopping Excel Import / Export',
      submit: null,
      body: `<div class="menu">
        <button type="button" class="primary" data-sio="import">📥 ${zh ? '匯入 Excel 購物清單 (.xlsx)' : 'Import Shopping Excel (.xlsx)'}</button>
        <button type="button" data-sio="export">📤 ${zh ? '匯出整份行程與購物清單 (.xlsx)' : 'Export Trip & Shopping (.xlsx)'}</button>
        <button type="button" data-sio="sample">📄 ${zh ? '下載含日本範例的範本 (.xlsx)' : 'Download sample template (.xlsx)'}</button>
        <p class="field-hint">${zh ? '支援匯入 3 分頁活頁簿中的「購物清單 / Shopping」分頁；相同 _id 會自動更新狀態、數量與預估價格，不會重複。' : 'Reads the Shopping tab from your workbook; matching _id rows update status, qty & price without duplicating.'}</p>
      </div>`,
      onOpen: root => {
        root.onclick = async ev => {
          const act = ev.target.closest('[data-sio]')?.dataset.sio;
          if (!act) return;
          if (window.__tpEnsureLegacyIo) await window.__tpEnsureLegacyIo();
          if (act === 'export') { window.closeSheet?.(); window.xlsxExport?.(tr); return; }
          if (act === 'sample') { window.closeSheet?.(); window.xlsxTemplateDownload?.(tr, true); return; }
          if (act === 'import') {
            const f = await window.csvPickFile?.();
            if (!f) return;
            try {
              const grid = await window.shopXlsxReadFile(f);
              const head = grid[0].map(h => String(h || '').trim().toLowerCase());
              const findCol = re => head.findIndex(h => re.test(h));
              const cStat = findCol(/^(?:狀態|status)/i);
              const cStore = findCol(/^(?:店舖|store)/i);
              const cName = findCol(/^(?:商品名稱|item|name)/i);
              const cJp = findCol(/^(?:日文原名|japanese)/i);
              const cQty = findCol(/^(?:數量|qty)/i);
              const cPrice = findCol(/^(?:預估單價|est|price)/i);
              const cCur = findCol(/^(?:幣別|cur)/i);
              const cFor = findCol(/^(?:幫邊個買|for)/i);
              const cNote = findCol(/^(?:備註|notes?)/i);
              const cImg = findCol(/^(?:圖片連結|image)/i);
              const cId = findCol(/^_id$/i);
              const memberByName = new Map((tr.members || []).map(m => [m.name.trim().toLowerCase(), m.id]));
              const seenIds = new Set();
              let added = 0, updated = 0;

              for (let r = 1; r < grid.length; r++) {
                const row = grid[r];
                const name = cName >= 0 ? String(row[cName] || '').trim() : '';
                const jpName = cJp >= 0 ? String(row[cJp] || '').trim() : '';
                if (!name && !jpName) continue;
                if (/^\d+\s*(?:件商品|items?)$/i.test(name)) continue;
                const rawId = cId >= 0 ? String(row[cId] || '').trim() : '';
                const rawFor = cFor >= 0 ? String(row[cFor] || '').trim() : '';
                const forWho = memberByName.get(rawFor.toLowerCase()) || rawFor;
                const rec = {
                  name: name || jpName,
                  jpName,
                  store: cStore >= 0 ? String(row[cStore] || '').trim() : '',
                  qty: Math.max(1, Math.min(999, Math.round(Number(cQty >= 0 ? row[cQty] : 1) || 1))),
                  estPrice: Math.max(0, Number(String(cPrice >= 0 ? row[cPrice] : 0).replace(/[^\d.]/g, '')) || 0),
                  estCur: (cCur >= 0 ? String(row[cCur] || 'JPY').trim().toUpperCase() : 'JPY') || 'JPY',
                  forWho,
                  note: cNote >= 0 ? String(row[cNote] || '').trim() : '',
                  imgUrl: cImg >= 0 ? String(row[cImg] || '').trim() : '',
                  bought: cStat >= 0 ? /^✅|bought|已買|true|yes/i.test(String(row[cStat] || '').trim()) : false,
                  updatedAt: Date.now() + r
                };
                const existingHit = rawId && !seenIds.has(rawId) ? tr.shopping.find(x => x.id === rawId) : null;
                if (existingHit) {
                  seenIds.add(rawId);
                  Object.assign(existingHit, rec, { imgUrl: rec.imgUrl || existingHit.imgUrl || '' });
                  updated++;
                } else {
                  tr.shopping.push({ id: typeof window.uid === 'function' ? window.uid('sh') : `sh_${Date.now()}_${r}`, created: Date.now() + r, ...rec });
                  added++;
                }
              }
              tr.updatedAt = Date.now();
              if (tr._vaultId && window.__tpVault?.persist) window.__tpVault.persist(tr);
              window.saveDb?.();
              window.closeSheet?.();
              renderShoppingTab();
              window.toast?.(zh ? `已匯入：更新 ${updated} 件 · 新增 ${added} 件` : `Imported: ${updated} updated · ${added} added`);
            } catch (err) {
              window.toast?.(err.message || (zh ? '匯入失敗' : 'Import failed'));
            }
          }
        };
      }
    });
  });

  host.onclick = e => {
    const storeBtn = e.target.closest('[data-shop-store]');
    if (storeBtn) { SHOP_UI.storeFilter = storeBtn.dataset.shopStore; renderShoppingTab(); return; }

    const whoBtn = e.target.closest('[data-shop-who]');
    if (whoBtn) {
      const val = whoBtn.dataset.shopWho;
      SHOP_UI.whoFilter = SHOP_UI.whoFilter === val ? 'all' : val;
      renderShoppingTab();
      return;
    }

    if (e.target.closest('[data-shop-hide-bought]')) {
      SHOP_UI.hideBought = !SHOP_UI.hideBought;
      renderShoppingTab();
      return;
    }

    const buyBtn = e.target.closest('[data-shop-buy]');
    if (buyBtn) {
      e.stopPropagation();
      if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
      const it = tr.shopping.find(x => x.id === buyBtn.dataset.shopBuy);
      if (it) {
        it.bought = !it.bought;
        it.updatedAt = Date.now();
        tr.updatedAt = Date.now();
        if (tr._vaultId && window.__tpVault?.persist) window.__tpVault.persist(tr);
        window.saveDb?.();
        window.haptic?.();
        renderShoppingTab();
      }
      return;
    }

    const staffBtn = e.target.closest('[data-shop-staff]');
    if (staffBtn) {
      e.stopPropagation();
      const it = tr.shopping.find(x => x.id === staffBtn.dataset.shopStaff);
      if (it) openStaffCard(it, zh);
      return;
    }

    const editBtn = e.target.closest('[data-shop-edit]');
    if (editBtn) {
      e.stopPropagation();
      const it = tr.shopping.find(x => x.id === editBtn.dataset.shopEdit);
      if (it) openShopItemForm(tr, it);
      return;
    }

    const expBtn = e.target.closest('[data-shop-expense]');
    if (expBtn) {
      e.stopPropagation();
      const it = tr.shopping.find(x => x.id === expBtn.dataset.shopExpense);
      if (it && typeof window.expenseForm === 'function') {
        const preAmt = it.estPrice > 0 ? String(+(it.estPrice * (it.qty || 1)).toFixed(2)) : '';
        window.expenseForm(null, {
          name: it.name,
          category: 'Shopping',
          billAmount: preAmt,
          billCur: it.estCur || 'JPY',
          note: it.store ? `${it.store}${it.note ? ' · ' + it.note : ''}` : it.note
        });
      }
      return;
    }

    const row = e.target.closest('[data-shop-toggle]');
    if (row) {
      const id = row.dataset.shopToggle;
      SHOP_UI.expandedId = SHOP_UI.expandedId === id ? '' : id;
      renderShoppingTab();
    }
  };
}
