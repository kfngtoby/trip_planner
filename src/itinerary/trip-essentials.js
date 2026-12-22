// Trip Essentials Drawer: Flights, Hotels, Insurance & Booking Codes with 1-tap copy.
// Persisted on trip.essentials[] (sanitized in store.js, backed up in .json, synced via Firestore).

const TYPES = [
  { id: 'flight', en: 'Flight', zh: '航班', ico: '✈️' },
  { id: 'hotel', en: 'Hotel', zh: '酒店', ico: '🏨' },
  { id: 'insurance', en: 'Insurance', zh: '保險', ico: '🛡️' },
  { id: 'note', en: 'Note', zh: '備忘', ico: '📝' }
];

function isZh() {
  return typeof window !== 'undefined' && window.language === 'zh';
}

function z(en, zh) {
  return isZh() ? zh : en;
}

function escHtml(s) {
  if (typeof window.esc === 'function') return window.esc(s);
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function typeMeta(id) {
  return TYPES.find((x) => x.id === id) || TYPES[3];
}

async function copyCode(text) {
  const val = String(text || '').trim();
  if (!val) return;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(val);
    } else {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    window.toast?.(z(`Copied “${val}”`, `已複製「${val}」`));
  } catch {
    window.toast?.(z('Could not copy code', '未能複製編號'));
  }
}

function emitEssentialsUpdated(tr) {
  if (typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('tp:essentials-updated', { detail: { tripId: tr?.id, count: tr?.essentials?.length || 0 } }));
  }
}

export function openEssentialForm(tr, existing = null, defaultType = 'flight') {
  if (!tr) return;
  if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
  if (!Array.isArray(tr.essentials)) tr.essentials = [];
  const editing = Boolean(existing);
  const initType = existing?.type || defaultType || 'flight';

  window.openSheet?.({
    title: editing ? z('Edit essential', '編輯行程資料') : z('Add flight, hotel or note', '新增航班、酒店或備忘'),
    submit: z('Save', '儲存'),
    body: `
      <div class="ess-type-row" role="radiogroup" aria-label="${escHtml(z('Type', '類型'))}">
        ${TYPES.map((tp) => `
          <button type="button" class="ess-type-pill" data-ess-type="${tp.id}" aria-pressed="${tp.id === initType}">
            <span aria-hidden="true">${tp.ico}</span><span>${escHtml(isZh() ? tp.zh : tp.en)}</span>
          </button>`).join('')}
        <input type="hidden" name="type" value="${escHtml(initType)}">
      </div>
      <label>${escHtml(z('Title', '名稱'))}
        <input name="title" required maxlength="160" value="${escHtml(existing?.title || '')}" placeholder="${escHtml(z('e.g. CX504 HKG → NRT or Park Hyatt Tokyo', '例如：CX504 HKG → NRT 或 新宿格拉斯麗酒店'))}">
      </label>
      <div class="pair">
        <label>${escHtml(z('Booking / Ref code', '預訂編號 / 參考號'))}
          <input name="code" maxlength="80" value="${escHtml(existing?.code || '')}" placeholder="${escHtml(z('e.g. ABC123', '例如：ABC123'))}">
        </label>
        <label>${escHtml(z('Date / Time', '日期 / 時間'))}
          <input name="when" maxlength="100" value="${escHtml(existing?.when || '')}" placeholder="${escHtml(z('e.g. Dec 21 · 09:05', '例如：12月21日 09:05'))}">
        </label>
      </div>
      <label>${escHtml(z('Address / Terminal', '地址 / 客運大樓'))}
        <input name="address" maxlength="240" value="${escHtml(existing?.address || '')}" placeholder="${escHtml(z('Terminal 1 / Hotel address', '一號客運大樓 / 酒店地址'))}">
      </label>
      <label>${escHtml(z('Booking link (optional)', '預訂連結（可選）'))}
        <input name="link" type="url" maxlength="400" value="${escHtml(existing?.link || '')}" placeholder="https://...">
      </label>
      <label>${escHtml(z('Notes', '備註'))}
        <textarea name="note" rows="2" maxlength="1000" placeholder="${escHtml(z('Check-in 15:00, luggage 23kg, PIN code…', '入住 15:00、行李 23kg、大門密碼…'))}">${escHtml(existing?.note || '')}</textarea>
      </label>
      ${editing ? `<button type="button" class="danger wide" data-ess-del="1">${escHtml(z('Delete item', '刪除此項目'))}</button>` : ''}
    `,
    onOpen: (root) => {
      const hidden = root.querySelector('input[name="type"]');
      root.querySelectorAll('[data-ess-type]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = btn.dataset.essType;
          if (hidden) hidden.value = val;
          root.querySelectorAll('[data-ess-type]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.essType === val)));
        });
      });
      root.querySelector('[data-ess-del]')?.addEventListener('click', () => {
        tr.essentials = tr.essentials.filter((x) => x.id !== existing.id);
        tr.updatedAt = Date.now();
        window.saveDb?.();
        emitEssentialsUpdated(tr);
        openTripEssentialsSheet(tr);
      });
      if (!editing) root.querySelector('input[name="title"]')?.focus();
    },
    onSubmit: (f) => {
      const title = String(f.get('title') || '').trim();
      if (!title) return window.sheetError?.(z('A title is required.', '請輸入名稱。'));
      const safeLink = typeof window.safeUrl === 'function' ? window.safeUrl(String(f.get('link') || '').trim()) : '';
      const entry = {
        id: existing?.id || (typeof window.uid === 'function' ? window.uid('ess') : `ess_${Date.now()}`),
        type: String(f.get('type') || 'note'),
        title: title.slice(0, 160),
        code: String(f.get('code') || '').trim().slice(0, 80),
        when: String(f.get('when') || '').trim().slice(0, 100),
        address: String(f.get('address') || '').trim().slice(0, 240),
        link: safeLink,
        note: String(f.get('note') || '').trim().slice(0, 1000),
        updatedAt: Date.now()
      };
      if (editing) {
        const idx = tr.essentials.findIndex((x) => x.id === existing.id);
        if (idx >= 0) tr.essentials[idx] = entry;
      } else {
        tr.essentials.push(entry);
      }
      tr.updatedAt = Date.now();
      window.saveDb?.();
      emitEssentialsUpdated(tr);
      openTripEssentialsSheet(tr);
    }
  });
}

export function openTripEssentialsSheet(tr, opts = {}) {
  if (!tr) return;
  if (!Array.isArray(tr.essentials)) tr.essentials = [];
  if (opts.openAdd) {
    openEssentialForm(tr, null, opts.defaultType || 'flight');
    return;
  }
  const list = tr.essentials;
  const order = { flight: 0, hotel: 1, insurance: 2, note: 3 };
  const sorted = [...list].sort((a, b) => (order[a.type] ?? 9) - (order[b.type] ?? 9));

  const cardsHtml = sorted.length
    ? `<div class="ess-list">${sorted.map((it) => {
      const meta = typeMeta(it.type);
      return `<article class="ess-card" data-ess-id="${escHtml(it.id)}">
        <div class="ess-card-top">
          <span class="ess-badge" aria-hidden="true">${meta.ico}</span>
          <div class="ess-card-main">
            <strong class="user-text">${escHtml(it.title)}</strong>
            ${it.when ? `<small class="ess-when">${escHtml(it.when)}</small>` : ''}
          </div>
          <button type="button" class="text-btn ess-edit-btn" data-ess-edit="${escHtml(it.id)}">${escHtml(z('Edit', '編輯'))}</button>
        </div>
        ${it.code ? `<div class="ess-code-row">
          <span class="ess-code-val">${escHtml(it.code)}</span>
          <button type="button" class="ess-copy-btn" data-ess-copy="${escHtml(it.code)}">${escHtml(z('Copy code', '複製編號'))}</button>
        </div>` : ''}
        ${it.address ? `<p class="ess-meta user-text">${escHtml(it.address)}</p>` : ''}
        ${it.note ? `<p class="ess-note user-text">${escHtml(it.note)}</p>` : ''}
        ${it.link ? `<div class="ess-links"><a class="btn" target="_blank" rel="noopener noreferrer" href="${escHtml(it.link)}">${escHtml(z('Open booking', '開啟連結'))}</a></div>` : ''}
      </article>`;
    }).join('')}</div>`
    : `<div class="ess-empty">
        <p>${escHtml(z('Keep flight numbers, hotel check-in details, and confirmation codes handy offline.', '離線保存航班編號、酒店地址同預訂參考號，隨時一按複製。'))}</p>
        <div class="ess-quick-row">
          <button type="button" class="primary" data-ess-add="flight">✈️ ${escHtml(z('+ Add Flight', '+ 新增航班'))}</button>
          <button type="button" data-ess-add="hotel">🏨 ${escHtml(z('+ Add Hotel', '+ 新增酒店'))}</button>
        </div>
      </div>`;

  window.openSheet?.({
    title: z('Trip Essentials', '航班・酒店・重要資料'),
    submit: null,
    body: `
      <div class="ess-sheet">
        ${cardsHtml}
        ${sorted.length ? `<div class="ess-foot-actions">
          <button type="button" class="primary wide" data-ess-add="flight">${escHtml(z('+ Add flight, hotel or note', '+ 新增航班 / 酒店 / 備忘'))}</button>
        </div>` : ''}
      </div>
    `,
    onOpen: (root) => {
      root.addEventListener('click', (ev) => {
        const copyBtn = ev.target.closest('[data-ess-copy]');
        if (copyBtn) {
          ev.stopPropagation();
          copyCode(copyBtn.dataset.essCopy);
          return;
        }
        const editBtn = ev.target.closest('[data-ess-edit]');
        if (editBtn) {
          const item = tr.essentials.find((x) => x.id === editBtn.dataset.essEdit);
          if (item) openEssentialForm(tr, item);
          return;
        }
        const addBtn = ev.target.closest('[data-ess-add]');
        if (addBtn) {
          openEssentialForm(tr, null, addBtn.dataset.essAdd || 'flight');
        }
      });
    }
  });
}

if (typeof window !== 'undefined') {
  window.openTripEssentialsSheet = openTripEssentialsSheet;
}
