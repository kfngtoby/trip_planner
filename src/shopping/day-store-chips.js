/* Days tab shopping: one short row of store chips per day + a photo-grid sheet per store.
   No MutationObserver: re-applies after renderDaysTab() runs.
   Ticking an item updates the open sheet and chip in place and saves once after a short pause. */

const CHAINS = [
  ['Donki', /donki|don[ ]*quijote|ドン・?キホーテ|ドンキ|唐吉訶德|唐吉诃德|驚安/i],
  ['松本清 Matsukiyo', /松本清|matsumoto|matsukiyo|マツモトキヨシ|マツキヨ/i],
  ['大國藥妝 Daikoku', /大國|大国|daikoku|ダイコク/i],
  ['Bic Camera', /bic[ ]*camera|ビックカメラ/i],
  ['Yodobashi', /yodobashi|ヨドバシ/i],
  ['Loft', /^loft|ロフト/i],
  ['Hands', /^hands|東急ハンズ|ハンズ/i],
  ['Uniqlo / GU', /uniqlo|ユニクロ|^gu$|^gu[ /]|ジーユー/i],
  ['Beams', /beams|ビームス/i],
  ['MUJI 無印良品', /muji|無印/i],
  ['Duty Free 免稅店', /duty[ ]*free|免稅|免税/i],
  ['便利店 Konbini', /7-?11|seven[ -]*eleven|lawson|family[ ]*mart|便利/i]
];
const LEGACY_RE = /^(🛍[^a-zA-Z0-9購必]*)?(購物清單|必買|當日必買|shopping[ ]*list|to[ ]*buy|buy[ ]*today)/i;

let SHEET = { dayId: '', key: '' };
let saveTimer = 0;
let pendingTr = null;
let shopDirty = false;

const zh = () => window.language === 'zh';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const getTrip = () => (typeof window.trip === 'function' ? window.trip() : null);
const byBought = (a, b) => Number(Boolean(a.bought)) - Number(Boolean(b.bought));

function money(n, cur) {
  const v = Number(n) || 0;
  if (v <= 0) return '';
  if (typeof window.fmtOrigAmount === 'function') return window.fmtOrigAmount(v, cur || 'JPY');
  return (cur === 'HKD' ? 'HK$' : '¥') + Math.round(v).toLocaleString();
}

function chainOf(store) {
  const s = String(store || '').trim();
  if (!s) return { key: '', label: zh() ? '未指定店舖' : 'No store' };
  for (const [label, re] of CHAINS) if (re.test(s)) return { key: label, label };
  return { key: s.toLowerCase(), label: s };
}

function dayLabel(tr, dayId) {
  const i = (tr.days || []).findIndex((d) => d.id === dayId);
  if (i < 0) return zh() ? '未指定日數' : 'Any day';
  return zh() ? `第 ${i + 1} 天` : `Day ${i + 1}`;
}

function imgPrint(url) {
  const s = String(url || '');
  if (!s) return '';
  return `${s.length}:${s.slice(0, 16)}:${s.slice(-16)}`;
}

function groupsFor(tr, dayId) {
  const map = new Map();
  (tr.shopping || []).filter((it) => it.dayId === dayId).forEach((it) => {
    const c = chainOf(it.store);
    if (!map.has(c.key)) map.set(c.key, { key: c.key, label: c.label, items: [] });
    map.get(c.key).items.push(it);
  });
  const arr = [...map.values()];
  arr.forEach((g) => g.items.sort(byBought));
  arr.sort((a, b) => Number(a.items.every((x) => x.bought)) - Number(b.items.every((x) => x.bought)) || a.label.localeCompare(b.label));
  return arr;
}

function chipHtml(g, dayId) {
  const done = g.items.every((it) => it.bought);
  const nb = g.items.filter((it) => it.bought).length;
  const cells = [0, 1, 2, 3].map((i) => {
    const it = g.items[i];
    if (!it) return '<i></i>';
    return it.imgUrl ? `<img src="${esc(it.imgUrl)}" alt="" loading="lazy">` : '<i class="e">📷</i>';
  }).join('');
  return `<button type="button" class="tp-dchip${done ? ' done' : ''}" data-dshop-open="${esc(dayId)}" data-chain="${esc(g.key)}"><span class="tp-dmosaic">${cells}</span><span class="tp-dchip-txt"><b>${esc(g.label)}</b><small>${done ? '✓ ' : ''}${nb}/${g.items.length}</small></span></button>`;
}

function blockHtml(tr, dayId) {
  const groups = groupsFor(tr, dayId);
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  const bought = groups.reduce((n, g) => n + g.items.filter((x) => x.bought).length, 0);
  if (!total) {
    return `<button type="button" class="tp-dshop-empty" data-dshop-add="${esc(dayId)}">🛍 + ${zh() ? '加入購物項目' : 'Add shopping item'}</button>`;
  }
  return `<div class="tp-dshop-head"><b>🛍 ${zh() ? '購物' : 'Shopping'}</b><span>${bought} / ${total}</span><button type="button" class="tp-dshop-add" data-dshop-add="${esc(dayId)}" aria-label="Add">+</button></div><div class="tp-dshop-chips">${groups.map((g) => chipHtml(g, dayId)).join('')}</div>`;
}

export function sigFor(tr, dayId) {
  const parts = (tr.shopping || []).filter((it) => it.dayId === dayId)
    .map((it) => [
      it.id,
      it.bought ? 1 : 0,
      it.name || '',
      it.jpName || '',
      it.store || '',
      it.qty || 1,
      it.estPrice || 0,
      it.estCur || 'JPY',
      it.forWho || '',
      it.note || '',
      imgPrint(it.imgUrl)
    ].join(':'));
  return `${zh() ? 'z' : 'e'}|${parts.join(',')}`;
}

function hideLegacy(body) {
  body.querySelectorAll(':scope > div, :scope > section, :scope > details').forEach((el) => {
    if (el.classList.contains('tp-dshop') || el.classList.contains('tp-dshop-legacy')) return;
    if (el.querySelector('.compact-stop, .stop-event-card')) return;
    const first = el.firstElementChild;
    if (!first) return;
    if (LEGACY_RE.test((first.textContent || '').trim())) el.classList.add('tp-dshop-legacy');
  });
}

function enhanceDays() {
  const tr = getTrip();
  if (!tr) return;
  document.querySelectorAll('section.day[id^="day-"]').forEach((sec) => {
    const dayId = sec.id.slice(4);
    if (!(tr.days || []).some((d) => d.id === dayId)) return;
    const body = document.getElementById('body-' + dayId) || sec;
    hideLegacy(body);
    let blk = [...body.querySelectorAll(':scope > .tp-dshop')].find((el) => el.dataset.day === dayId);
    if (!blk) {
      blk = document.createElement('div');
      blk.className = 'tp-dshop';
      blk.dataset.day = dayId;
      body.appendChild(blk);
    }
    const sig = sigFor(tr, dayId);
    if (blk.dataset.sig !== sig) {
      blk.innerHTML = blockHtml(tr, dayId);
      blk.dataset.sig = sig;
    }
  });
}

function remainingText(items) {
  const by = new Map();
  items.filter((it) => !it.bought && it.estPrice > 0).forEach((it) => {
    const c = it.estCur || 'JPY';
    by.set(c, (by.get(c) || 0) + it.estPrice * (it.qty || 1));
  });
  return [...by.entries()].map(([c, v]) => money(v, c)).join(' + ');
}

function cardHtml(it, dayTag) {
  const jp = it.jpName || '';
  const main = jp || it.name || '';
  const sub = jp && it.name && jp !== it.name ? it.name : '';
  const tot = it.estPrice > 0 ? money(it.estPrice * (it.qty || 1), it.estCur) : '';
  const photo = it.imgUrl
    ? `<button type="button" class="tp-dcard-img" data-dshop-staff="${esc(it.id)}" aria-label="${esc(zh() ? '放大圖片 / 問店員' : 'Show staff / zoom photo')}"><img src="${esc(it.imgUrl)}" alt=""><em class="tp-dcard-ask">🙋</em></button>`
    : `<button type="button" class="tp-dcard-img" data-dshop-photo="${esc(it.id)}" aria-label="${esc(zh() ? '加入商品圖片' : 'Add photo')}"><span class="ph">📷<small>${zh() ? '加圖' : 'Add photo'}</small></span></button>`;
  return `<article class="tp-dcard${it.bought ? ' is-bought' : ''}" data-card="${esc(it.id)}">
    <button type="button" class="tp-dcard-chk" data-dshop-buy="${esc(it.id)}" aria-pressed="${Boolean(it.bought)}" aria-label="Bought">${it.bought ? '✓' : ''}</button>
    ${photo}
    <div class="tp-dcard-info">
      <b>${esc(main)}</b>
      ${sub ? `<small>${esc(sub)}</small>` : ''}
      ${dayTag ? `<small>📅 ${esc(dayTag)}</small>` : ''}
      <div class="tp-dcard-row"><span>${it.qty > 1 ? '×' + it.qty : ''}</span><span>${esc(tot)}</span></div>
      <div class="tp-dcard-acts">
        <button type="button" data-dshop-staff="${esc(it.id)}">🙋 ${zh() ? '問店員' : 'Staff'}</button>
        <button type="button" data-dshop-edit="${esc(it.id)}">${zh() ? '編輯' : 'Edit'}</button>
      </div>
    </div>
  </article>`;
}

function paintSheet() {
  const host = document.getElementById('tp-dsheet');
  const tr = getTrip();
  if (!host || !tr) return;
  const all = (tr.shopping || []).filter((it) => chainOf(it.store).key === SHEET.key);
  const today = all.filter((it) => it.dayId === SHEET.dayId).sort(byBought);
  const other = all.filter((it) => it.dayId !== SHEET.dayId).sort(byBought);
  if (!today.length && !other.length) {
    window.closeSheet?.();
    return;
  }
  const nb = today.filter((it) => it.bought).length;
  const rem = remainingText(today);
  const sc = document.getElementById('sheet-body');
  const top = sc ? sc.scrollTop : 0;
  const prog = zh() ? `已買 ${nb} / ${today.length}` : `${nb} of ${today.length} bought`;
  const otherHtml = other.length
    ? `<h4 class="tp-dother">${zh() ? '其他日子同一店舖' : 'Same store, other days'}</h4><div class="tp-dgrid">${other.map((it) => cardHtml(it, dayLabel(tr, it.dayId))).join('')}</div>`
    : '';
  host.innerHTML = `<p class="tp-dsheet-prog">${prog}${rem ? ' · ≈ ' + esc(rem) : ''}</p><div class="tp-dgrid">${today.map((it) => cardHtml(it, '')).join('')}</div>${otherHtml}`;
  if (sc) sc.scrollTop = top;
}

function paintProgress(tr) {
  const p = document.querySelector('#tp-dsheet .tp-dsheet-prog');
  if (!p) return;
  const today = (tr.shopping || []).filter((it) => chainOf(it.store).key === SHEET.key && it.dayId === SHEET.dayId);
  const nb = today.filter((it) => it.bought).length;
  const rem = remainingText(today);
  const prog = zh() ? `已買 ${nb} / ${today.length}` : `${nb} of ${today.length} bought`;
  p.textContent = prog + (rem ? ' · ≈ ' + rem : '');
}

function paintCard(it) {
  document.querySelectorAll('#tp-dsheet .tp-dcard').forEach((card) => {
    if (card.dataset.card !== it.id) return;
    card.classList.toggle('is-bought', Boolean(it.bought));
    const chk = card.querySelector('.tp-dcard-chk');
    if (chk) {
      chk.setAttribute('aria-pressed', String(Boolean(it.bought)));
      chk.textContent = it.bought ? '✓' : '';
    }
  });
}

function paintChip(tr) {
  const blk = [...document.querySelectorAll('.tp-dshop')].find((el) => el.dataset.day === SHEET.dayId);
  if (!blk) return;
  const groups = groupsFor(tr, SHEET.dayId);
  const g = groups.find((x) => x.key === SHEET.key);
  const chip = [...blk.querySelectorAll('.tp-dchip')].find((c) => c.dataset.chain === SHEET.key);
  if (g && chip) {
    const done = g.items.every((x) => x.bought);
    const nb = g.items.filter((x) => x.bought).length;
    chip.classList.toggle('done', done);
    const small = chip.querySelector('small');
    if (small) small.textContent = `${done ? '✓ ' : ''}${nb}/${g.items.length}`;
  }
  const total = groups.reduce((n, x) => n + x.items.length, 0);
  const bought = groups.reduce((n, x) => n + x.items.filter((y) => y.bought).length, 0);
  const span = blk.querySelector('.tp-dshop-head span');
  if (span) span.textContent = `${bought} / ${total}`;
  blk.dataset.sig = sigFor(tr, SHEET.dayId);
}

function flushSave() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = 0;
  const tr = pendingTr;
  pendingTr = null;
  try {
    if (tr && tr._vaultId && window.__tpVault?.persist) window.__tpVault.persist(tr);
    window.saveDb?.();
  } catch (err) {
    console.warn('day shop save', err);
  }
}

function queueSave(tr) {
  pendingTr = tr;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 500);
}

function refreshShopTab() {
  if (/\/shop$/.test(location.hash)) window.renderShoppingTab?.();
  else shopDirty = true;
}

function toggleBought(id) {
  const tr = getTrip();
  const it = (tr?.shopping || []).find((x) => x.id === id);
  if (!it) return;
  if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
  it.bought = !it.bought;
  it.updatedAt = Date.now();
  tr.updatedAt = Date.now();
  queueSave(tr);
  try { navigator.vibrate?.(10); } catch {}
  paintCard(it);
  paintProgress(tr);
  if (it.dayId === SHEET.dayId) paintChip(tr);
  else enhanceDays();
  refreshShopTab();
}

function reopenStoreIfAny(dayId, key) {
  const tr = getTrip();
  if (!tr) return;
  const hasItems = (tr.shopping || []).some((it) => chainOf(it.store).key === key && it.dayId === dayId)
    || (tr.shopping || []).some((it) => chainOf(it.store).key === key);
  if (hasItems) openStore(dayId, key);
}

function openStaff(id) {
  const tr = getTrip();
  const it = (tr?.shopping || []).find((x) => x.id === id);
  if (!it || typeof window.__tpOpenStaffCard !== 'function') return;
  const back = { ...SHEET };
  window.closeSheet?.();
  window.__tpOpenStaffCard(it, {
    onClose: () => reopenStoreIfAny(back.dayId, back.key)
  });
}

function editItem(id) {
  const tr = getTrip();
  const it = (tr?.shopping || []).find((x) => x.id === id);
  if (!it || typeof window.__tpOpenShopFormForItem !== 'function') return;
  const back = { ...SHEET };
  window.closeSheet?.();
  window.__tpOpenShopFormForItem(tr, it, () => {
    enhanceDays();
    refreshShopTab();
    reopenStoreIfAny(back.dayId, back.key);
  });
}

function addPhoto(id) {
  const tr = getTrip();
  const it = (tr?.shopping || []).find((x) => x.id === id);
  if (!it || typeof window.__tpQuickPhotoForShopItem !== 'function') return;
  window.__tpQuickPhotoForShopItem(tr, it, () => {
    enhanceDays();
    paintSheet();
  });
}

function onSheetClick(e) {
  const buy = e.target.closest('[data-dshop-buy]');
  if (buy) { toggleBought(buy.dataset.dshopBuy); return; }
  const ph = e.target.closest('[data-dshop-photo]');
  if (ph) { addPhoto(ph.dataset.dshopPhoto); return; }
  const ed = e.target.closest('[data-dshop-edit]');
  if (ed) { editItem(ed.dataset.dshopEdit); return; }
  const st = e.target.closest('[data-dshop-staff]');
  if (st) openStaff(st.dataset.dshopStaff);
}

function openStore(dayId, key) {
  const tr = getTrip();
  if (!tr || typeof window.openSheet !== 'function') return;
  SHEET = { dayId, key };
  const found = groupsFor(tr, dayId).find((g) => g.key === key);
  const title = found ? found.label : (zh() ? '未指定店舖' : 'No store');
  window.openSheet({
    title,
    submit: null,
    body: '<div id="tp-dsheet"></div>',
    onOpen: () => {
      paintSheet();
      document.getElementById('tp-dsheet')?.addEventListener('click', onSheetClick);
    }
  });
}

function onDocClick(e) {
  const add = e.target.closest?.('[data-dshop-add]');
  if (add) {
    e.preventDefault();
    e.stopPropagation();
    const tr = getTrip();
    if (tr && typeof window.__tpOpenShopFormForDay === 'function') {
      window.__tpOpenShopFormForDay(tr, add.dataset.dshopAdd, () => enhanceDays());
    }
    return;
  }
  const open = e.target.closest?.('[data-dshop-open]');
  if (open) {
    e.preventDefault();
    e.stopPropagation();
    openStore(open.dataset.dshopOpen, open.dataset.chain || '');
  }
}

function ensureStyles() {
  if (document.getElementById('tp-dshop-css')) return;
  const st = document.createElement('style');
  st.id = 'tp-dshop-css';
  st.textContent = `
    .tp-dshop-legacy { display: none !important; }
    .tp-dshop { margin: 10px 0 2px; padding: 10px; border-radius: 14px; background: rgba(128,128,128,.09); }
    .tp-dshop-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; font-size: 14px; }
    .tp-dshop-head span { opacity: .65; font-size: 13px; margin-left: auto; }
    .tp-dshop-add { width: 32px; height: 32px; border-radius: 50%; border: none; background: rgba(128,128,128,.22); color: inherit; font-size: 20px; line-height: 1; padding: 0; }
    .tp-dshop-empty { width: 100%; padding: 10px; border: 1px dashed rgba(128,128,128,.4); border-radius: 12px; background: none; color: inherit; opacity: .75; font-size: 14px; }
    .tp-dshop-chips { display: flex; gap: 8px; overflow-x: auto; scroll-snap-type: x proximity; padding-bottom: 2px; -webkit-overflow-scrolling: touch; }
    .tp-dchip { flex: none; scroll-snap-align: start; display: flex; align-items: center; gap: 8px; padding: 6px 12px 6px 6px; min-height: 52px; border: 1px solid rgba(128,128,128,.28); border-radius: 14px; background: rgba(128,128,128,.12); color: inherit; text-align: left; }
    .tp-dchip.done { opacity: .55; }
    .tp-dmosaic { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; width: 44px; height: 44px; border-radius: 9px; overflow: hidden; flex: none; background: rgba(128,128,128,.2); }
    .tp-dmosaic img, .tp-dmosaic i { width: 100%; height: 100%; object-fit: cover; display: flex; align-items: center; justify-content: center; font-style: normal; font-size: 10px; background: rgba(128,128,128,.15); }
    .tp-dchip-txt { display: flex; flex-direction: column; max-width: 120px; }
    .tp-dchip-txt b { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tp-dchip-txt small { opacity: .65; font-size: 12px; }
    .tp-dsheet-prog { margin: 0 0 10px; font-size: 14px; opacity: .75; }
    .tp-dgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .tp-dcard { position: relative; border: 1px solid rgba(128,128,128,.25); border-radius: 14px; overflow: hidden; background: rgba(128,128,128,.08); display: flex; flex-direction: column; }
    .tp-dcard.is-bought { opacity: .5; }
    .tp-dcard-img { display: block; position: relative; width: 100%; aspect-ratio: 1 / 1; padding: 0; border: none; background: rgba(128,128,128,.14); color: inherit; }
    .tp-dcard-img img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .tp-dcard-img .ph { display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100%; font-size: 28px; border: 2px dashed rgba(128,128,128,.4); box-sizing: border-box; border-radius: 12px; }
    .tp-dcard-img .ph small { font-size: 12px; opacity: .7; }
    .tp-dcard-ask { position: absolute; right: 6px; bottom: 6px; font-style: normal; background: rgba(0,0,0,.55); color: #fff; border-radius: 12px; padding: 2px 7px; font-size: 13px; }
    .tp-dcard-chk { position: absolute; left: 6px; top: 6px; z-index: 2; width: 36px; height: 36px; padding: 0; border-radius: 50%; border: 2px solid #fff; background: rgba(0,0,0,.35); color: #fff; font-size: 18px; display: flex; align-items: center; justify-content: center; }
    .tp-dcard-chk[aria-pressed='true'] { background: #16a34a; }
    .tp-dcard-info { padding: 8px 10px 10px; display: flex; flex-direction: column; gap: 2px; flex: 1; }
    .tp-dcard-info b { font-size: 14px; line-height: 1.25; }
    .tp-dcard-info small { opacity: .65; font-size: 12px; }
    .tp-dcard-row { display: flex; justify-content: space-between; font-size: 13px; margin-top: 2px; }
    .tp-dcard-acts { display: flex; gap: 6px; margin-top: auto; padding-top: 6px; }
    .tp-dcard-acts button { flex: 1; min-height: 32px; padding: 0 6px; border-radius: 9px; border: 1px solid rgba(128,128,128,.28); background: rgba(128,128,128,.12); color: inherit; font-size: 12px; font-weight: 600; }
    .tp-dother { margin: 16px 0 8px; font-size: 13px; opacity: .7; }
  `;
  document.head.appendChild(st);
}

function wrapRender() {
  const f = window.renderDaysTab;
  if (typeof f !== 'function') return false;
  if (f.__tpDshop) return true;
  const w = function () {
    const r = f.apply(this, arguments);
    try { enhanceDays(); } catch (err) { console.warn('day shop chips', err); }
    requestAnimationFrame(() => { try { enhanceDays(); } catch {} });
    return r;
  };
  w.__tpDshop = true;
  window.renderDaysTab = w;
  return true;
}

function boot() {
  if (typeof window === 'undefined' || window.__tpDshopBooted) return;
  window.__tpDshopBooted = true;
  ensureStyles();
  if (!wrapRender()) setTimeout(wrapRender, 600);
  document.addEventListener('click', onDocClick, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
  });
  window.addEventListener('pagehide', flushSave);
  window.addEventListener('tp:route-change', (ev) => {
    flushSave();
    setTimeout(enhanceDays, 80);
    const tab = ev && ev.detail ? ev.detail.tab : '';
    if (shopDirty && (tab === 'shop' || /\/shop$/.test(location.hash))) {
      shopDirty = false;
      setTimeout(() => window.renderShoppingTab?.(), 0);
    }
  });
  window.addEventListener('tp:days-list-rendered', enhanceDays);
  window.addEventListener('langchange', () => setTimeout(enhanceDays, 30));
  setTimeout(enhanceDays, 150);
}

if (typeof window !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
}
