'use strict';
/* Router + Home + Trip shell + Days tab.
   Routes:  #/                    home (all trips)
            #/trip/<id>/map       overview map
            #/trip/<id>/days      day-by-day details
            #/trip/<id>/expenses  expenses & split */

let current = { tripId: null, tab: 'map' };
const openDays = new Map(); // tripId -> Set of expanded day ids (kept per session)

function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

function route() {
  closeSheet();
  destroyMap?.();
  const [, view, id, tab] = location.hash.split('/');
  const trip = view === 'trip' && getTrip(id);
  if (trip) { current = { tripId: id, tab: ['map', 'days', 'expenses'].includes(tab) ? tab : 'map' }; renderTrip(); }
  else { current = { tripId: null, tab: 'map' }; renderHome(); }
  window.scrollTo(0, 0);
  if (typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('tp:route-change', { detail: { ...current } }));
  }
}

const ICO_BACK = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
const ICO_MORE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="6" cy="12" r="1.75"/><circle cx="12" cy="12" r="1.75"/><circle cx="18" cy="12" r="1.75"/></svg>';
const ICO_TAB_MAP = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg>';
const ICO_TAB_DAYS = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="17" rx="3"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';
const ICO_TAB_EXP = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 10h18M7 15h3"/></svg>';
const ICO_LOCK_SM = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const ICO_UNLOCK_SM = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.6"/></svg>';
const ICO_SHARE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/></svg>';

const langToggle = () => `<div class="language" role="group" aria-label="Language"><button type="button" data-lang="en">EN</button><button type="button" data-lang="zh">中文</button></div>`;

/* ================= HOME ================= */
function tripDates(trip) {
  if (!trip.days.length) return t('No stops yet');
  const a = trip.days[0].date, b = trip.days[trip.days.length - 1].date;
  return a === b ? fmtDate(a) : `${fmtDate(a, { day: 'numeric', month: 'short' })} – ${fmtDate(b, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
function renderHome() {
  document.title = t('My trips');
  const zh = typeof language !== 'undefined' && language === 'zh';
  const trips = [...db.trips].sort((a, b) => (a.days[0]?.date || '9').localeCompare(b.days[0]?.date || '9'));
  $('#app').innerHTML = `
    <header class="bar bar-home"><h1 class="bar-title">${t('My trips')}</h1>${langToggle()}</header>
    <main class="home">
      <div id="account-slot"></div>
      ${trips.length ? `<ul class="trip-list">${trips.map(tr => `
        <li class="trip-row">
          <a class="trip-link" href="#/trip/${esc(tr.id)}/map">
            <span class="trip-name user-text">${esc(L(tr, 'name'))}</span>
            <span class="trip-meta"><span>${esc(tripDates(tr))}</span><span>${tr.days.length} <span>${zh ? '天' : 'days'}</span></span><span>${esc(tr.currency)} ${money(tripTotal(tr))}</span></span>
          </a>
          <button class="icon-btn" data-trip-menu="${esc(tr.id)}" aria-label="${t('Trip options')}">${ICO_MORE}</button>
          <span class="trip-strip">${tr.days.map((d, i) => `<i style="--c:${DAY_COLORS[i % DAY_COLORS.length]}"></i>`).join('')}</span>
        </li>`).join('')}</ul>`
      : `<p class="empty">${t('No trips yet. Create one to start planning.')}</p>`}
      <input id="import-file" type="file" accept=".json,application/json" hidden>
    </main>
    <div class="bottom-action"><button class="primary wide" id="new-trip">${t('New trip')}</button></div>`;
  $('#new-trip').onclick = () => tripForm();
  $('#import-file').onchange = importTrip;
  if (typeof renderAccount === 'function') renderAccount();
}

function tripForm(trip) {
  const editing = !!trip;
  if (editing && typeof guardTripUnlocked === 'function' && !guardTripUnlocked(trip)) return;
  openSheet({
    title: editing ? t('Rename trip') : t('New trip'),
    submit: editing ? t('Save') : t('Create trip'),
    body: `
      <label>${t('Trip name')}<input name="name" required maxlength="80" value="${esc(editing ? L(trip, 'name') : '')}" placeholder="${esc(t('e.g. Kyoto Autumn Trip'))}"></label>
      ${editing ? `<label>${t('Currency')}<input name="currency" maxlength="5" value="${esc(trip.currency)}"></label>` : `
      <div class="pair"><label>${t('Start date')}<input name="start" type="date" required value="${todayIso()}"></label>
      <label>${t('Number of days')}<input name="count" type="number" min="1" max="60" value="4" required inputmode="numeric"></label></div>
      <label>${t('Currency')}<input name="currency" maxlength="5" value="JPY"></label>`}`,
    onOpen: root => root.querySelector('[name=name]').focus(),
    onSubmit: f => {
      const name = f.get('name').trim(); if (!name) return sheetError('A name is required.');
      const currency = (f.get('currency') || 'JPY').trim().toUpperCase() || 'JPY';
      if (editing) { setL(trip, 'name', name); trip.currency = currency; saveDb(); route(); return; }
      const count = Math.min(60, Math.max(1, parseInt(f.get('count'), 10) || 1));
      const start = f.get('start') || todayIso();
      const nt = { id: uid('trip'), name, currency, members: [{ id: uid('m'), name: t('You') }], spots: [], expenses: [], settlements: [],
        days: Array.from({ length: count }, (_, i) => ({ id: uid('d'), date: addDays(start, i), title: '', place: '', items: [] })) };
      db.trips.push(nt); saveDb(); closeSheet(); go(`#/trip/${nt.id}/days`);
    }
  });
}

function tripIoMenu(id) {
  const trip = getTrip(id); if (!trip) return;
  openSheet({
    title: t('Import & Export'), submit: null,
    body: `<div class="menu">
      <p class="menu-section-head">${t('Excel (Days + Expenses)')}</p>
      <button type="button" data-act="trip-xlsx-in">${t('Import / template')} (Excel)</button>
      <button type="button" data-act="trip-xlsx-out" ${trip.days.length || trip.expenses.length ? '' : 'disabled'}>${t('Export Excel')} (${t('Days')} + ${t('Expenses')})</button>
      <p class="menu-section-head">${t('Download backup')}</p>
      <button type="button" data-act="export">${t('Export trip backup (.json)')}</button>
      <button type="button" data-act="kml">${t('Export for Google My Maps (KML)')}</button></div>`,
    onOpen: root => root.onclick = e => {
      const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
      if (act === 'trip-xlsx-in') { closeSheet(); window.tripXlsxImportSheet?.(trip); return; }
      if (act === 'trip-xlsx-out') { closeSheet(); window.xlsxExport?.(trip); return; }
      if (act === 'export') { download(`${slug(trip.name)}.json`, JSON.stringify({ version: 3, trip }, null, 2)); closeSheet(); return; }
      if (act === 'kml') { exportKml(trip); closeSheet(); return; }
    }
  });
}

function tripMenu(id) {
  const trip = getTrip(id); if (!trip) return;
  openSheet({
    title: L(trip, 'name'), titleUserText: true, submit: null,
    body: `<div class="menu">
      <button type="button" data-act="toggle-lock">${trip.locked ? ICO_UNLOCK_SM : ICO_LOCK_SM}<span>${trip.locked ? t('Unlock editing') : t('Lock editing (read-only)')}</span></button>
      ${trip._vaultId ? `<button type="button" data-act="lock-vault">${ICO_LOCK_SM}<span>${t('Lock private vault')}</span></button>` : ''}
      <button type="button" data-act="rename">${t('Rename trip')}</button>
      <button type="button" data-act="duplicate">${t('Duplicate trip')}</button>
      <button type="button" data-act="io" class="menu-sub-btn"><span>${t('Import & Export')}</span><span class="chev-r" aria-hidden="true">›</span></button>
      <button type="button" data-act="clear-entries" class="danger">${t('Clear all entries')}</button>
      ${trip._vaultId ? '' : `<button type="button" data-act="delete" class="danger">${t('Delete trip')}</button>`}</div>`,
    onOpen: root => root.onclick = e => {
      const act = e.target.closest('[data-act]')?.dataset.act; if (!act) return;
      if (act === 'toggle-lock') {
        closeSheet();
        if (window.__tpVault?.toggleEditLock) window.__tpVault.toggleEditLock(id);
        else { trip.locked = !trip.locked; saveDb(); route(); }
        return;
      }
      if (act === 'lock-vault') {
        closeSheet();
        window.__tpVault?.lock?.();
        return;
      }
      if (act === 'rename') { if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(trip)) return; tripForm(trip); return; }
      if (act === 'io') { tripIoMenu(id); return; }
      if (act === 'clear-entries') {
        if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(trip)) return;
        if (!confirm(`${t('Clear all entries')}: “${L(trip, 'name')}”?\n${t('Keeps trip name, days/dates, currency and members; clears all stops, places and expenses.')}`)) return;
        const snap = snapshot(trip);
        trip.days.forEach(d => { d.title = ''; d.place = ''; d.items = []; delete d.zh; });
        trip.spots = [];
        trip.expenses = [];
        trip.settlements = [];
        if (trip._vaultId && window.__tpVault?.persist) window.__tpVault.persist(trip);
        saveDb(); closeSheet(); route();
        undoToast('Cleared all entries', snap);
        return;
      }
      if (act === 'duplicate') {
        const c = structuredClone(trip);
        c.id = uid('trip');
        delete c._vaultId;
        delete c.shareId;
        delete c.shareMode;
        delete c.shareOwnerUid;
        c.locked = false;
        c.name = trip.name + ' (copy)';
        if (c.zh?.name) c.zh.name = c.zh.name + '（複本）';
        if (c.zh?._name) c.zh._name = c.name;
        db.trips.push(c); saveDb(); closeSheet(); route();
        return;
      }
      if (act === 'delete') {
        if (trip._vaultId) return toast('Private vault trips cannot be deleted here — use Lock private vault.');
        if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(trip)) return;
        if (confirm(`${t('Delete trip')}: “${L(trip, 'name')}”?`)) { db.trips = db.trips.filter(x => x.id !== id); if (typeof syncDeleteTrip === 'function') syncDeleteTrip(id); saveDb(); closeSheet(); go('#/'); }
      }
    }
  });
}

async function importTrip(e) {
  const file = e.target.files[0]; if (!file) return;
  try {
    if (file.size > 3e6) throw Error('Backup file is too large.');
    const data = typeof safeJsonParse === 'function' ? safeJsonParse(await file.text()) : JSON.parse(await file.text());
    if (!data || data.version !== 3) throw Error('Not a trip backup.');
    const trip = typeof sanitizeTrip === 'function' ? sanitizeTrip(data.trip) : data.trip;
    if (!trip) throw Error('Not a trip backup.');
    if (getTrip(trip.id)) trip.id = uid('trip');
    db.trips.push(trip); saveDb(); toast('Saved'); route();
  } catch (err) { toast(err.message); } finally { e.target.value = ''; }
}

function exportKml(trip) {
  const styles = Object.entries(CATS).map(([k, c]) => { const h = c.color.slice(1); return `<Style id="${esc(k)}"><IconStyle><color>ff${h.slice(4)}${h.slice(2, 4)}${h.slice(0, 2)}</color></IconStyle></Style>`; }).join('');
  const folders = [...trip.days.map(d => ({ name: `${fmtDate(d.date)} ${d.title}`, spots: trip.spots.filter(s => s.days[0] === d.id) })),
    { name: 'Other places', spots: trip.spots.filter(s => !trip.days.some(d => d.id === s.days[0])) }]
    .filter(f => f.spots.some(hasCoords))
    .map(f => `<Folder><name>${esc(f.name)}</name>${f.spots.filter(hasCoords).map(s => `<Placemark><name>${esc(s.name)}</name><description>${esc([s.city, s.note, s.link].filter(Boolean).join('\n'))}</description><styleUrl>#${esc(CATS[s.cat] ? s.cat : 'sights')}</styleUrl><Point><coordinates>${s.lon},${s.lat},0</coordinates></Point></Placemark>`).join('')}</Folder>`).join('');
  download(`${slug(trip.name)}.kml`, `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${esc(trip.name)}</name>${styles}${folders}</Document></kml>`, 'application/vnd.google-earth.kml+xml');
}

/* ================= TRIP SHELL ================= */
const trip = () => getTrip(current.tripId);

function renderTrip() {
  const tr = trip();
  const canShare = typeof syncEnabled === 'function' && syncEnabled() && !tr._vaultId;
  document.title = L(tr, 'name');
  $('#app').innerHTML = `
    <header class="bar trip-bar">
      <a class="icon-btn back" href="#/" aria-label="${t('All trips')}">${ICO_BACK}</a>
      <div class="title-wrap" id="title-wrap"><button class="bar-title trip-title user-text" id="trip-title" aria-label="${t('Rename trip')}">${esc(L(tr, 'name'))}</button></div>
      ${canShare ? `<button class="icon-btn" id="trip-share-btn" data-trip-share="${esc(tr.id)}" aria-label="${t('Share trip')}">${ICO_SHARE}</button>` : ''}
      <button class="icon-btn" data-trip-menu="${esc(tr.id)}" aria-label="${t('Trip options')}">${ICO_MORE}</button>
    </header>
    <main id="view" class="view view-${current.tab}"></main>
    <nav class="tabbar" role="tablist" aria-label="${t('Trip views')}">
      ${[['map', 'Overview', ICO_TAB_MAP], ['days', 'Days', ICO_TAB_DAYS], ['expenses', 'Expenses', ICO_TAB_EXP]].map(([k, label, ico]) =>
        `<a role="tab" href="#/trip/${esc(tr.id)}/${k}" aria-selected="${current.tab === k}"><span aria-hidden="true" class="tab-ico">${ico}</span><span>${t(label)}</span></a>`).join('')}
    </nav>`;
  $('#trip-title').onclick = inlineRename;
  $('#trip-share-btn')?.addEventListener('click', () => { if (typeof shareTripSheet === 'function') shareTripSheet(tr.id); });
  if (current.tab === 'map') renderMapTab();
  if (current.tab === 'days') renderDaysTab();
  if (current.tab === 'expenses') renderExpensesTab();
}

function inlineRename() {
  const tr = trip(), wrap = $('#title-wrap');
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  const curName = L(tr, 'name');
  wrap.innerHTML = `<input id="title-input" class="title-input" maxlength="80" aria-label="${esc(t('Trip name'))}" value="${esc(curName)}">`;
  const input = $('#title-input'); input.focus(); input.select();
  let finished = false;
  const done = save => {
    if (finished) return; finished = true; // Enter triggers blur when the input is removed
    const v = input.value.trim();
    if (save && v && v !== curName) { setL(tr, 'name', v); saveDb(); toast('Saved'); }
    const shown = L(tr, 'name');
    wrap.innerHTML = `<button class="bar-title trip-title user-text" id="trip-title" aria-label="${esc(t('Rename trip'))}">${esc(shown)}</button>`;
    $('#trip-title').onclick = inlineRename; document.title = shown;
  };
  input.onkeydown = e => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); };
  input.onblur = () => done(true);
}

/* ================= DAYS TAB ================= */
/* ---- day planning helpers (pure, no DOM) ---- */
const kmBetween = (a, b) => {
  const r = x => x * Math.PI / 180, h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const itemSpot = (tr, it) => { const s = it.spotId && tr.spots.find(x => x.id === it.spotId); return s && hasCoords(s) ? s : null; };
const fmtKm = k => k < 1 ? `${Math.round(k * 1000)} m` : `${k.toFixed(k < 10 ? 1 : 0)} km`;
const pathKm = pts => pts.reduce((n, p, i) => i ? n + kmBetween(pts[i - 1], p) : 0, 0);
// Stops that carry a clock time are sorted among themselves; untimed stops keep their position.
function sortItemsByTime(items) {
  const mins = it => timeMins(it.time);
  const slots = items.map((it, i) => mins(it) === null ? -1 : i).filter(i => i >= 0);
  const sorted = slots.map(i => items[i]).sort((a, b) => mins(a) - mins(b));
  const out = [...items]; slots.forEach((slot, k) => out[slot] = sorted[k]);
  return out;
}
const snapshot = tr => structuredClone({ days: tr.days, spots: tr.spots, expenses: tr.expenses });
function undoToast(msg, snap) {
  const tr = trip(), el = $('#toast'); el.replaceChildren(document.createTextNode(t(msg) + ' '));
  const b = document.createElement('button'); b.type = 'button'; b.className = 'text-btn'; b.style.cssText = 'color:#fff;text-decoration:underline;padding:0 4px';
  b.textContent = t('Undo'); b.onclick = () => { Object.assign(tr, structuredClone(snap)); saveDb(); el.hidden = true; renderDaysTab(); };
  el.append(b); el.hidden = false; clearTimeout(toast.timer); toast.timer = setTimeout(() => el.hidden = true, 7000);
}
const dayCost = (tr, d) => tr.expenses.reduce((n, e) => e.dayId === d.id ? n + e.amount : n, 0);
function dayStats(tr, d) {
  const pts = d.items.map(it => itemSpot(tr, it)).filter(Boolean), km = pathKm(pts), cost = dayCost(tr, d);
  return (pts.length > 1 ? ` · ≈${fmtKm(km)}` : '') + (cost ? ` · ${esc(tr.currency)}\u00A0${money(cost)}` : '');
}
function legHtml(tr, d, ix) {
  const a = ix && itemSpot(tr, d.items[ix - 1]), b = itemSpot(tr, d.items[ix]);
  const dist = a && b ? `≈${fmtKm(kmBetween(a, b))}` : '';
  return dist ? `<li class="leg" aria-hidden="true">↓ ${dist}</li>` : '';
}
function dayAction(act, dayId, extra) {
  const tr = trip(), d = tr.days.find(x => x.id === dayId); if (!d) return;
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  const snap = snapshot(tr);
  if (act === 'sort') {
    const next = sortItemsByTime(d.items);
    if (next.every((it, i) => it === d.items[i])) return toast('Already in time order');
    d.items = next; saveDb(); renderDaysTab(); return undoToast('Sorted by time', snap);
  }
}
// Times belong to the row (slot), not to the stop: reordering moves the details and leaves each time where it is.
function reorderKeepingTimes(items, from, to) {
  const times = items.map(x => x.time), [it] = items.splice(from, 1); items.splice(to, 0, it);
  items.forEach((x, k) => { x.time = times[k]; });
}
// Dragging swaps two stops: the dragged one and the one it lands on trade places. Times stay with their slots.
function swapKeepingTimes(items, a, b) {
  const times = items.map(x => x.time); [items[a], items[b]] = [items[b], items[a]];
  items.forEach((x, k) => { x.time = times[k]; });
}
function moveItem(dayId, itemId, dir) {
  const tr = trip();
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  const d = tr.days.find(x => x.id === dayId), i = d?.items.findIndex(x => x.id === itemId);
  if (i < 0 || i + dir < 0 || i + dir >= d.items.length) return;
  reorderKeepingTimes(d.items, i, i + dir); saveDb(); renderDaysTab();
}

function openSet() {
  const tr = trip();
  if (!openDays.has(tr.id)) {
    const today = todayDay(tr);
    openDays.set(tr.id, new Set([(today || tr.days[0])?.id].filter(Boolean)));
  }
  return openDays.get(tr.id);
}

function renderDaysTab() {
  const tr = trip(), open = openSet(), allOpen = tr.days.length && tr.days.every(d => open.has(d.id));
  $('#view').innerHTML = `
    <div class="toolbar">
      <span class="toolbar-group">
        <button id="expand-all" class="text-btn" ${allOpen ? 'disabled' : ''}>${t('Expand all')}</button>
        <button id="collapse-all" class="text-btn" ${open.size ? '' : 'disabled'}>${t('Collapse all')}</button>
      </span>
      <span class="toolbar-group">${todayDay(tr) ? `<button id="jump-today" class="text-btn">${t('Today')}</button>` : ''}<button id="csv-import" class="text-btn">${t('Import / template')}</button><button id="xlsx-export" class="text-btn" ${tr.days.length ? '' : 'disabled'}>${t('Export Excel')}</button></span>
    </div>
    ${tr.days.length ? tr.days.map((d, i) => dayCard(tr, d, i, open.has(d.id))).join('') : `<p class="empty">No stops yet</p>`}
    <div class="add-day-row"><button id="add-day" class="text-btn">+ ${t('Add day')}</button></div>`;
  $('#expand-all').onclick = () => { tr.days.forEach(d => open.add(d.id)); renderDaysTab(); };
  $('#collapse-all').onclick = () => { open.clear(); renderDaysTab(); $('#view').scrollTo({ top: 0 }); };
  $('#jump-today')?.addEventListener('click', () => { const td = todayDay(tr); open.add(td.id); renderDaysTab(); document.getElementById('day-' + td.id)?.scrollIntoView({ block: 'start' }); });
  $('#csv-import').onclick = () => window.csvImportSheet?.(tr);
  $('#xlsx-export').onclick = () => window.xlsxExport?.(tr);
  $('#add-day').onclick = () => {
    if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
    const last = tr.days[tr.days.length - 1];
    const d = { id: uid('d'), date: last ? addDays(last.date, 1) : todayIso(), title: '', place: '', items: [] };
    tr.days.push(d); open.add(d.id); saveDb(); renderDaysTab();
    document.getElementById('day-' + d.id)?.scrollIntoView({ block: 'center' });
  };
}

function dayCard(tr, d, i, isOpen) {
  const color = DAY_COLORS[i % DAY_COLORS.length], spots = daySpots(tr, d), route = gmapsRouteUrl(spots);
  const isToday = d.date === todayIso();
  return `<section class="day ${isOpen ? 'open' : ''}" id="day-${esc(d.id)}" style="--c:${color}">
    <div class="day-bar"><button class="day-head" data-toggle-day="${esc(d.id)}" aria-expanded="${isOpen}" aria-controls="body-${esc(d.id)}">
      <span class="day-num"><span>Day ${i + 1}</span><small>${esc(fmtDate(d.date))}</small></span>
      <span class="day-sum"><strong class="user-text">${esc(L(d, 'title') || L(d, 'place') || '—')}</strong>
        <small>${d.place && d.title ? `<span class="user-text">${esc(L(d, 'place'))}</span> · ` : ''}${d.items.length} <span>${t('stops')}</span>${dayStats(tr, d)}${isToday ? ' · <b class="today">●</b>' : ''}</small></span>
      <span class="chev" aria-hidden="true"></span>
    </button>
    <span class="day-icons"><button type="button" class="icon-btn" data-edit-day="${esc(d.id)}" aria-label="${t('Edit day')}" title="${t('Edit day')}">${PEN}</button><button type="button" class="icon-btn danger" data-del-day="${esc(d.id)}" aria-label="${t('Delete day')}" title="${t('Delete day')}">${TRASH}</button></span></div>
    <div class="day-body" id="body-${esc(d.id)}" ${isOpen ? '' : 'hidden'}>
      ${d.items.length ? `<ol class="stops">${d.items.map((it, ix) => {
        const s = it.spotId && tr.spots.find(x => x.id === it.spotId), k = stopCat(tr, it);
        return `${legHtml(tr, d, ix)}<li class="stop">
          <span class="stop-del" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>${t('Remove')}</span>
          <div class="stop-in has-reorder" data-edit-item="${esc(d.id)}|${esc(it.id)}" data-stop="${esc(d.id)}|${esc(it.id)}">
          <span class="stop-time user-text">${esc(it.time)}</span>
          <div class="stop-main">
            <button class="stop-title user-text" data-edit-item="${esc(d.id)}|${esc(it.id)}"><span class="cat-badge sm" style="--c:${CATS[k].color}" title="${esc(CATS[k].label)}">${catIcon(k, 12)}</span><span>${esc(L(it, 'title') || '—')}</span></button>
            ${it.note ? `<p class="user-text">${esc(L(it, 'note')).replace(/\n/g, '<br>')}</p>` : ''}
            ${s ? `<div class="chips-row"><a class="chip" href="#/trip/${esc(tr.id)}/map" data-focus-spot="${esc(s.id)}"><em class="cat-mini" style="--c:${CATS[s.cat]?.color || color}">${catIcon(s.cat, 15)}</em><span class="user-text">${esc(L(s, 'name'))}</span></a>
              <a class="chip" target="_blank" rel="noopener" href="${esc(gmapsDirectionsUrl(s))}">${t('Directions')}</a></div>` : ''}
          </div><span class="reorder"><span class="drag-handle" role="button" tabindex="0" data-drag="${esc(d.id)}|${esc(it.id)}" aria-label="${t('Drag to reorder')}" title="${t('Drag to reorder')}">⠿</span><button type="button" class="stop-del-btn" data-del-item="${esc(d.id)}|${esc(it.id)}" aria-label="${t('Remove')}" title="${t('Remove')}">${TRASH}</button></span></div></li>`; }).join('')}</ol>` : `<p class="muted">No stops yet</p>`}
      <div class="day-actions">
        <button data-add-item="${esc(d.id)}" class="primary">+ ${t('Add stop')}</button>
        ${route ? `<a class="btn" target="_blank" rel="noopener" href="${esc(route)}">${t('Route in Google Maps')}</a>` : ''}
        ${d.items.length > 1 ? `<button data-sort="${esc(d.id)}">${t('Sort by time')}</button>` : ''}
      </div>
    </div></section>`;
}

const PEN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z"/></svg>';
const TRASH = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
// Delete a whole day. Days with stops ask first; Undo stays on screen for a few seconds either way.
function deleteDay(dayId) {
  const tr = trip(), d = tr.days.find(x => x.id === dayId); if (!d) return;
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  if (d.items.length && !confirm(`${t('Delete day')}? (${d.items.length} ${t('stops')})`)) return;
  const snap = snapshot(tr);
  tr.days = tr.days.filter(x => x.id !== dayId);
  tr.expenses.forEach(e => { if (e.dayId === dayId) e.dayId = ''; });
  if (window.__tpPinSync?.reconcileTripPins) window.__tpPinSync.reconcileTripPins(tr);
  else tr.spots.forEach(s => s.days = s.days.filter(x => x !== dayId));
  openSet().delete(dayId); saveDb(); closeSheet(); renderDaysTab(); undoToast('Day deleted', snap);
}
// Quick remove for one stop (Undo restores it) with immediate Overview<->Days pin sync.
function removeItem(dayId, itemId) {
  const tr = trip(), d = tr.days.find(x => x.id === dayId); if (!d || !d.items.some(x => x.id === itemId)) return;
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  const snap = snapshot(tr), view = $('#view'), top = view ? view.scrollTop : 0;
  if (window.__tpPinSync?.deleteStopAndSync) window.__tpPinSync.deleteStopAndSync(tr, dayId, itemId);
  else d.items = d.items.filter(x => x.id !== itemId);
  saveDb(); renderDaysTab();
  if (view) view.scrollTop = top; undoToast('Stop removed', snap);
}

function dayForm(dayId) {
  const tr = trip(), d = tr.days.find(x => x.id === dayId);
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  openSheet({
    title: t('Edit day'), submit: t('Save'),
    body: `<label>${t('Date')}<input type="date" name="date" required value="${esc(d.date)}"></label>
      <label>${t('Day title')}<input name="title" maxlength="120" value="${esc(L(d, 'title'))}"></label>
      <label>${t('Area')}<input name="place" maxlength="120" value="${esc(L(d, 'place'))}" placeholder="${esc(t('e.g. Kyoto'))}"></label>
      <button type="button" class="danger wide del-big" id="del-day">${TRASH} ${t('Delete day')}${d.items.length ? ` · ${d.items.length} ${t('stops')}` : ''}</button>`,
    onOpen: root => root.querySelector('#del-day').onclick = () => deleteDay(dayId),
    onSubmit: f => {
      d.date = f.get('date') || d.date; setL(d, 'title', f.get('title').trim()); setL(d, 'place', f.get('place').trim());
      tr.days.sort((a, b) => a.date.localeCompare(b.date));
      saveDb(); closeSheet(); renderDaysTab();
    }
  });
}

function itemForm(dayId, itemId) {
  const tr = trip(), d = tr.days.find(x => x.id === dayId) || tr.days[0], pending = { spot: null };
  if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
  if (!d) return;
  const it = itemId ? d.items.find(x => x.id === itemId) : { time: '', title: '', note: '', spotId: '' };
  openSheet({
    title: itemId ? t('Edit stop') : t('Add stop'), submit: t('Save'),
    body: `<div class="pair pair-time"><label>${t('Time')}<input name="time" maxlength="40" value="${esc(it.time)}" placeholder="09:00"></label>
      <label>${t('Title')}<input name="title" required maxlength="160" value="${esc(itemId ? L(it, 'title') : it.title)}"></label></div>
      <label>${t('Notes')}<textarea name="note" rows="3" maxlength="1500">${esc(itemId ? L(it, 'note') : it.note)}</textarea></label>
      <label>${t('Type')}<select name="cat"><option value="">${t('Auto')}</option>${Object.entries(CATS).map(([k, c]) => `<option value="${k}" ${k === it.cat ? 'selected' : ''}>${esc(t(c.label))}</option>`).join('')}</select></label>
      <div class="place-pick" id="place-pick"><label for="pp-q">${t('Map place')}</label>
        <input type="hidden" name="spotId" value="${esc(it.spotId || '')}">
        <div class="pp-chip" id="pp-chip" hidden></div>
        <input id="pp-q" class="pp-q" type="search" autocomplete="off" autocapitalize="off" enterkeyhint="search" placeholder="${esc(t('Search saved places, or type a new one'))}">
        <ul class="pp-list" id="pp-list" role="listbox" hidden></ul>
        <small class="field-hint">${t('Links this stop to a pin on the map. Leave empty for a plain stop.')}</small></div>
      <label>${t('Day')}<select name="dayId">${tr.days.map((x, i) => `<option value="${esc(x.id)}" ${x.id === d.id ? 'selected' : ''}>${typeof language !== 'undefined' && language === 'zh' ? `第 ${i + 1} 天` : `Day ${i + 1}`} · ${esc(fmtDate(x.date))}</option>`).join('')}</select></label>
      <p class="field-hint">${itemId ? t('Swipe left on a stop to remove (with Undo) or swipe right to quick-edit.') : ''}</p>`,
    onOpen: root => {
      placePicker(root, tr, pending); if (!itemId) root.querySelector('[name=title]').focus();
      const sel = root.querySelector('[name=cat]'), auto = sel?.options?.[0];
      const val = n => root.querySelector(`[name=${n}]`)?.value || '';
      const upd = () => {
        if (!auto || !root.querySelector('[name=spotId]')) return;
        const id = val('spotId'), sp = (pending.spot && pending.spot.id === id ? pending.spot : tr.spots.find(x => x.id === id)) || null;
        auto.textContent = `${t('Auto')}: ${t(CATS[guessStopCat(val('title'), sp, val('note'))].label)}`;
      };
      const opts = root._signal ? { signal: root._signal } : undefined;
      ['input', 'change', 'click'].forEach(ev => root.addEventListener(ev, () => setTimeout(upd, 0), opts));
      upd();
    },
    onSubmit: f => {
      const title = f.get('title').trim(); if (!title) return sheetError('A name is required.');
      if (pending.spot && f.get('spotId') === pending.spot.id) tr.spots.push(pending.spot);
      it.time = f.get('time').trim();
      setL(it, 'title', title);
      setL(it, 'note', f.get('note').trim());
      it.spotId = f.get('spotId');
      if (CATS[f.get('cat')]) it.cat = f.get('cat'); else delete it.cat;
      const target = tr.days.find(x => x.id === f.get('dayId')) || d;
      if (!itemId) { it.id = uid('i'); target.items.push(it); }
      else if (target !== d) { d.items = d.items.filter(x => x !== it); target.items.push(it); }
      if (window.__tpPinSync?.reconcileTripPins) window.__tpPinSync.reconcileTripPins(tr);
      openSet().add(target.id); saveDb(); closeSheet(); renderDaysTab();
    }
  });
}


/* ================= PLACE PICKER (stop editor) ================= */
function placePicker(root, tr, pending) {
  const box = root.querySelector('#place-pick'), hid = box.querySelector('[name=spotId]'), chip = box.querySelector('#pp-chip'),
    q = box.querySelector('#pp-q'), list = box.querySelector('#pp-list');
  const norm = s => String(s || '').normalize('NFKC').toLowerCase();
  const field = n => root.querySelector(`[name=${n}]`)?.value || '';
  const all = () => (pending.spot ? [pending.spot] : []).concat(tr.spots);
  const byId = id => all().find(x => x.id === id);
  const label = s => `<span class="pp-ico" style="--c:${CATS[s.cat]?.color || '#5b6472'}">${catIcon(s.cat, 16)}</span><span class="pp-txt"><strong class="user-text">${esc(L(s, 'name'))}</strong><small class="user-text">${esc([L(s, 'city'), hasCoords(s) ? '' : t('no pin')].filter(Boolean).join(' · '))}</small></span>`;
  let rows = [], act = -1, token = 0, found = null, searching = false;

  const paintChip = () => {
    const s = byId(hid.value);
    chip.hidden = !s; q.hidden = !!s;
    if (s) chip.innerHTML = `<button type="button" class="pp-main" data-pp="change" aria-label="${esc(t('Change place'))}">${label(s)}</button><button type="button" class="pp-x" data-pp="clear" aria-label="${esc(t('Clear place'))}">✕</button>`;
  };
  const choose = s => { hid.value = s.id; q.value = ''; found = null; hide(); paintChip(); };
  const hide = () => { list.hidden = true; act = -1; };

  const hits = text => {
    const hay = norm(text); if (!hay.trim()) return [];
    return tr.spots.map(s => {
      const names = [s.name, L(s, 'name'), s.jp].map(norm).filter(Boolean);
      let score = names.some(n => n.length > 2 && hay.includes(n)) ? 3 : 0;
      score += new Set(names.join(' ').split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3 && hay.includes(w))).size;
      return { s, score };
    }).filter(x => x.score).sort((a, b) => b.score - a.score).map(x => x.s);
  };
  const dayNow = () => field('dayId') || tr.days[0]?.id;
  const render = () => {
    const query = norm(q.value).trim(), dayId = dayNow(), out = [], seen = new Set(), add = (head, arr) => {
      const fresh = arr.filter(s => !seen.has(s.id)); if (!fresh.length) return;
      out.push({ head }); fresh.forEach(s => { seen.add(s.id); out.push({ s }); });
    };
    if (query) {
      const rank = s => { const n = norm(s.name), ln = norm(L(s, 'name')), j = norm(s.jp), c = norm(s.city), lc = norm(L(s, 'city')); return n.startsWith(query) || ln.startsWith(query) || j.startsWith(query) ? 0 : n.includes(query) || ln.includes(query) || j.includes(query) ? 1 : c.includes(query) || lc.includes(query) ? 2 : 9; };
      const m = all().filter(s => rank(s) < 9).sort((a, b) => rank(a) - rank(b) || L(a, 'name').localeCompare(L(b, 'name'))).slice(0, 8);
      m.forEach(s => out.push({ s }));
      if (!m.length) out.push({ note: t('No saved place matches.') });
      out.push({ act: 'new' }, { act: 'find' });
      if (found) out.push(...found);
    } else {
      add(t('Suggested'), hits(`${field('title')} ${field('note')}`).slice(0, 3));
      add(t('This day'), tr.spots.filter(s => s.days.includes(dayId)).sort((a, b) => L(a, 'name').localeCompare(L(b, 'name'))).slice(0, 6));
      const rest = tr.spots.filter(s => !seen.has(s.id)).sort((a, b) => L(a, 'name').localeCompare(L(b, 'name')));
      if (rest.length) { out.push({ head: `${t('All places')} (${rest.length})` }); rest.slice(0, 5).forEach(s => out.push({ s })); if (rest.length > 5) out.push({ note: t('Type to search the rest.') }); }
      if (!out.length) out.push({ note: t('No saved places yet. Type a name to add one.') });
    }
    rows = out.filter(r => r.s || r.act || r.hit);
    let n = -1;
    list.innerHTML = out.map(r => {
      if (r.head) return `<li class="pp-head" role="presentation">${esc(r.head)}</li>`;
      if (r.note) return `<li class="pp-note" role="presentation">${esc(r.note)}</li>`;
      n++;
      const icoPin = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6-5.6-6-10.5a6 6 0 1 1 12 0C18 15.4 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.2"/></svg>';
      const icoPlus = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
      const icoSearch = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
      if (r.s) return `<li role="option"><button type="button" class="pp-row" data-i="${n}">${label(r.s)}</button></li>`;
      if (r.hit) return `<li role="option"><button type="button" class="pp-row" data-i="${n}"><span class="pp-ico">${icoPin}</span><span class="pp-txt"><strong class="user-text">${esc(r.hit.name)}</strong><small class="user-text">${esc(r.hit.reason || r.hit.label)}</small></span></button></li>`;
      const text = q.value.trim();
      return `<li role="option"><button type="button" class="pp-row pp-act" data-i="${n}"><span class="pp-ico">${r.act === 'new' ? icoPlus : icoSearch}</span><span class="pp-txt"><strong>${r.act === 'new' ? esc(t('Add as a new place')) : esc(t('Find on the map'))}: “${esc(text)}”</strong><small>${r.act === 'new' ? esc(t('No pin yet. You can set it later.')) : esc(t('Smart GPS & route-aware search with pin preview.'))}</small></span></button></li>`;
    }).join('');
    list.hidden = false; if (act >= rows.length) act = -1;
    mark();
  };
  const mark = () => list.querySelectorAll('.pp-row').forEach((b, i) => b.classList.toggle('on', i === act));
  const guessCat = text => /ramen|拉麵|ラーメン|lunch|dinner|restaurant|cafe|café|sushi|yakiniku|izakaya|beef|food|食/i.test(`${text} ${field('title')}`) ? 'food' : 'sights';
  const create = (name, extra = {}) => {
    pending.spot = { id: uid('p'), name: name.slice(0, 160), jp: '', city: '', cat: guessCat(name), lat: NaN, lon: NaN, note: '', hours: '', link: '', gmaps: '', days: [], ...extra };
    choose(pending.spot);
  };
  const run = async i => {
    const r = rows[i]; if (!r) return;
    if (r.s) return choose(r.s);
    if (r.hit) {
      let x = r.hit;
      if (window.__tpGeoEngine?.openPinConfirmHarness) {
        const confirmed = await window.__tpGeoEngine.openPinConfirmHarness(x, { defaultCat: guessCat(x.name), confirmLabel: t('Use this pin') });
        if (!confirmed) return;
        x = confirmed;
      }
      const city = x.city || (x.label || x.address || '').split(',').map(z => z.trim()).find((z, k) => k > 0 && /[市町村区]|city|ward/i.test(z)) || '';
      return create(x.name, { lat: x.lat, lon: x.lon, city, cat: x.cat || guessCat(x.name) });
    }
    if (r.act === 'new') return create(q.value.trim());
    if (r.act === 'find') {
      const my = ++token, text = q.value.trim(); searching = true; found = [{ note: t('Searching…') }]; render();
      try { const res = await geocode(text, { trip: tr, dayId: dayNow() }); if (my !== token) return; found = res.length ? res.map(hit => ({ hit })) : [{ note: t('No results. Try the Japanese name or add the city.') }]; }
      catch (e) { if (my !== token) return; found = [{ note: t(e.message) }]; }
      finally { if (my === token) searching = false; }
      render();
    }
  };
  list.addEventListener('pointerdown', e => e.preventDefault());
  list.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) run(Number(b.dataset.i)); });
  chip.addEventListener('click', e => {
    const b = e.target.closest('[data-pp]'); if (!b) return;
    if (b.dataset.pp === 'clear') { hid.value = ''; paintChip(); }
    else { hid.value = ''; paintChip(); q.focus(); }
  });
  q.addEventListener('focus', () => { render(); setTimeout(() => list.scrollIntoView({ block: 'nearest' }), 0); });
  q.addEventListener('input', () => { token++; searching = false; found = null; act = -1; render(); });
  q.addEventListener('blur', () => setTimeout(() => {
    if (searching || document.getElementById('tp-pin-confirm-overlay')) return;
    hide();
  }, 150));
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.hidden) render(); if (rows.length) { act = (act + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length; mark(); list.querySelectorAll('.pp-row')[act]?.scrollIntoView({ block: 'nearest' }); } }
    else if (e.key === 'Enter') { e.preventDefault(); if (act >= 0) run(act); else if (rows.length && q.value.trim()) run(0); }
    else if (e.key === 'Escape' && !list.hidden) { e.preventDefault(); e.stopPropagation(); hide(); }
  });
  paintChip();
}

let lastSwipe = 0;
function wireSwipe() {
  // Superseded by unified iOS one-handed gesture engine (src/ui/one-handed-gestures.js)
  // which handles swipe-left Delete (w/ Undo) + swipe-right Quick Edit consistently across Home, Days & Expenses.
}

/* ================= DRAG TO REORDER ================= */
function wireDrag() {
  let g = null;
  const mv = (li, v) => li.querySelectorAll('.stop-main,.reorder').forEach(el => { el.style.transform = v; });
  document.addEventListener('click', e => { if (e.target.closest('.drag-handle')) { e.stopPropagation(); e.preventDefault(); } }, true);
  document.body.addEventListener('keydown', e => {
    const h = e.target.closest?.('.drag-handle'); if (!h || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault(); const [a, b] = h.dataset.drag.split('|'); moveItem(a, b, e.key === 'ArrowUp' ? -1 : 1);
    document.querySelector(`[data-drag="${h.dataset.drag}"]`)?.focus();
  });
  document.addEventListener('touchmove', e => { if (g) e.preventDefault(); }, { passive: false });
  const haptic = () => { try { navigator.vibrate?.(8); } catch {} };
  const swapShifts = (g, a, b) => {
    const order = g.lis.map((_, i) => i); [order[a], order[b]] = [order[b], order[a]];
    const tops = []; let y = g.rects[0].top;
    order.forEach((it, k) => { tops[it] = y; y += g.rects[it].h + g.gaps[k]; });
    return g.lis.map((_, i) => tops[i] - g.rects[i].top);
  };
  const update = () => {
    const dy = (g.y - g.y0) + ((g.sc ? g.sc.scrollTop : 0) - g.s0);
    mv(g.li, `translateY(${dy}px) scale(1.03)`);
    const c = g.rects[g.from].top + g.rects[g.from].h / 2 + dy; let to = g.from, best = Infinity;
    g.rects.forEach((r, i) => { const dist = Math.abs(c - (r.top + r.h / 2)); if (dist < best) { best = dist; to = i; } });
    if (to !== g.to) {
      haptic(); g.to = to;
      const sh = to === g.from ? null : swapShifts(g, g.from, to);
      g.lis.forEach((x, i) => {
        if (x === g.li) return;
        x.classList.toggle('swap-target', !!sh && i === to);
        mv(x, sh && Math.abs(sh[i]) > 0.5 ? `translateY(${sh[i]}px)` : '');
      });
    }
  };
  const tick = () => {
    if (!g) return;
    if (g.sc) { const r = g.sc.getBoundingClientRect(), edge = 80;
      if (g.y < r.top + edge) g.sc.scrollTop -= Math.ceil(16 * (1 - Math.max(0, g.y - r.top) / edge));
      else if (g.y > r.bottom - edge) g.sc.scrollTop += Math.ceil(16 * (1 - Math.max(0, r.bottom - g.y) / edge)); }
    update(); g.raf = requestAnimationFrame(tick);
  };
  document.body.addEventListener('pointerdown', e => {
    const h = e.target.closest('.drag-handle'); if (!h || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(trip())) return;
    const li = h.closest('li.stop'), ol = li && li.parentElement; if (!li || !ol) return;
    const lis = [...ol.children].filter(x => x.classList.contains('stop')), from = lis.indexOf(li), sc = $('#view'), s0 = sc ? sc.scrollTop : 0;
    const rects = lis.map(x => { const r = x.getBoundingClientRect(); return { top: r.top + s0, h: r.height }; });
    const gaps = rects.map((r, i) => i < rects.length - 1 ? rects[i + 1].top - r.top - r.h : 0);
    g = { id: e.pointerId, h, li, ol, lis, rects, gaps, from, to: from, y0: e.clientY, y: e.clientY, s0, sc, raf: 0 };
    try { h.setPointerCapture(e.pointerId); } catch {}
    li.classList.add('dragging'); ol.classList.add('drag-on'); haptic(); g.raf = requestAnimationFrame(tick);
  });
  document.body.addEventListener('pointermove', e => { if (g && e.pointerId === g.id) g.y = e.clientY; });
  const end = e => {
    if (!g || e.pointerId !== g.id) return;
    const { h, li, ol, lis, from, to, sc } = g; cancelAnimationFrame(g.raf); g = null; lastSwipe = Date.now();
    const cancel = e.type === 'pointercancel' || to === from;
    if (cancel) {
      li.classList.add('settling'); mv(li, '');
      lis.forEach(x => { if (x !== li) { mv(x, ''); x.classList.remove('swap-target'); } });
      setTimeout(() => { li.classList.remove('dragging', 'settling'); ol.classList.remove('drag-on'); }, 220);
      return;
    }
    const grab = li.querySelector('.stop-main')?.getBoundingClientRect().top;
    li.classList.remove('dragging'); ol.classList.remove('drag-on'); lis.forEach(x => { mv(x, ''); x.classList.remove('swap-target'); });
    const tr = trip();
    if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
    const [dId, iId] = h.dataset.drag.split('|'), d = tr.days.find(x => x.id === dId); if (!d) return;
    const top = sc ? sc.scrollTop : 0; swapKeepingTimes(d.items, from, to);
    saveDb(); renderDaysTab(); if (sc) sc.scrollTop = top;
    const nh = document.querySelector(`[data-drag="${h.dataset.drag}"]`), nli = nh?.closest('li.stop');
    if (nli && grab != null) {
      const parts = [...nli.querySelectorAll('.stop-main,.reorder')], now = parts[0]?.getBoundingClientRect().top;
      if (now != null) {
        parts.forEach(p => { p.style.transition = 'none'; p.style.transform = `translateY(${grab - now}px) scale(1.03)`; });
        nli.classList.add('dropped'); nli.getBoundingClientRect();
        requestAnimationFrame(() => { parts.forEach(p => { p.style.transition = ''; p.style.transform = ''; }); });
        setTimeout(() => { nli.classList.remove('dropped'); parts.forEach(p => { p.style.transition = ''; }); }, 600);
      }
    }
    haptic(); nh?.focus({ preventScroll: true });
  };
  document.body.addEventListener('pointerup', end);
  document.body.addEventListener('pointercancel', end);
}

/* Unified App Helper Bridge for One-Handed Gestures, FAB & Dynamic Island */
if (typeof window !== 'undefined') {
  window.__tpApp = {
    getCurrent: () => ({ ...current }),
    getTrip: () => trip(),
    editTrip: (id) => {
      const tr = getTrip(id);
      if (!tr || (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr))) return;
      tripForm(tr);
    },
    deleteTripWithUndo: (id) => {
      const idx = db?.trips?.findIndex(x => x.id === id);
      if (idx == null || idx < 0) return;
      const target = db.trips[idx];
      if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(target)) return;
      if (target?._vaultId) {
        window.__tpVault?.lock?.();
        return;
      }
      const [removed] = db.trips.splice(idx, 1);
      saveDb();
      route();
      const el = $('#toast');
      if (!el) return;
      el.replaceChildren(document.createTextNode(`${t('Deleted')}: ${removed.name} `));
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'text-btn'; b.style.cssText = 'color:#fff;text-decoration:underline;padding:0 4px';
      b.textContent = t('Undo');
      b.onclick = () => {
        db.trips.splice(Math.min(idx, db.trips.length), 0, removed);
        saveDb(); el.hidden = true; route();
      };
      el.append(b); el.hidden = false;
      clearTimeout(toast.timer);
      toast.timer = setTimeout(() => {
        el.hidden = true;
        if (typeof syncDeleteTrip === 'function' && !db.trips.some(x => x.id === id)) syncDeleteTrip(id);
      }, 6000);
    },
    editStop: (dayId, itemId) => itemForm(dayId, itemId),
    deleteStopWithUndo: (dayId, itemId) => removeItem(dayId, itemId),
    openAddStop: (dayId) => {
      const tr = trip();
      if (!tr || !tr.days?.length) { tripForm(); return; }
      if (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr)) return;
      const d = tr.days.find(x => x.id === dayId) || (typeof daysFilter !== 'undefined' && tr.days.find(x => x.id === daysFilter)) || todayDay(tr) || tr.days[0];
      if (d) itemForm(d.id);
    },
    openQuickScan: () => {
      const tr = trip();
      if (!tr || (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr))) return;
      if (typeof window.expenseForm === 'function') {
        window.expenseForm();
        setTimeout(() => document.getElementById('rc-file')?.click(), 60);
      }
    },
    openFindNearby: () => {
      const tr = trip();
      if (!tr) return;
      const d = (typeof overviewDay === 'function' ? overviewDay(tr) : null) || tr.days?.[0];
      if (d && typeof window.discover === 'function') window.discover(tr, d.id, 'shop');
    },
    switchTab: (tab) => {
      if (!current.tripId || !['map', 'days', 'expenses'].includes(tab)) return;
      go(`#/trip/${current.tripId}/${tab}`);
    },
    markStopVisited: (dayId, itemId) => {
      const tr = trip();
      if (!tr || (typeof guardTripUnlocked === 'function' && !guardTripUnlocked(tr))) return;
      const d = tr?.days?.find(x => x.id === dayId);
      const it = d?.items?.find(x => x.id === itemId);
      if (!it) return;
      const next = !it.visited;
      it.visited = next;
      if (it.spotId) {
        const sp = tr.spots?.find(s => s.id === it.spotId);
        if (sp) sp.visited = next;
      }
      saveDb();
      if (current.tab === 'days') renderDaysTab();
      else if (current.tab === 'map' && typeof updatePins === 'function') updatePins();
    }
  };
}

/* ================= GLOBAL WIRING ================= */
function bootApp() {
  loadDb();
  document.body.addEventListener('click', e => {
    const el = e.target.closest('[data-trip-menu],[data-toggle-day],[data-edit-day],[data-add-item],[data-edit-item],[data-focus-spot],[data-mv],[data-del-item],[data-sort],[data-del-day]');
    if (!el) return;
    const ds = el.dataset;
    if (ds.tripMenu) tripMenu(ds.tripMenu);
    else if (ds.toggleDay) { const s = openSet(); s.has(ds.toggleDay) ? s.delete(ds.toggleDay) : s.add(ds.toggleDay); renderDaysTab(); }
    else if (ds.editDay) dayForm(ds.editDay);
    else if (ds.addItem) itemForm(ds.addItem);
    else if (ds.delDay) deleteDay(ds.delDay);
    else if (ds.editItem) { if (e.target.closest('a')) return; const [dId, iId] = ds.editItem.split('|'); itemForm(dId, iId); }
    else if (ds.mv) { const [a, b, c] = ds.mv.split('|'); moveItem(a, b, Number(c)); }
    else if (ds.delItem) { const [a, b] = ds.delItem.split('|'); removeItem(a, b); }
    else if (ds.sort) dayAction('sort', ds.sort);
    else if (ds.focusSpot) { e.preventDefault(); pendingFocus = ds.focusSpot; go(`#/trip/${current.tripId}/map`); }
  });
  $('#sheet-form').onsubmit = e => {
    e.preventDefault();
    if (!sheetHandlers?.onSubmit) return closeSheet();
    $('#sheet-error').textContent = '';
    sheetHandlers.onSubmit(new FormData(e.target), e.target);
  };
  $('#sheet-close').onclick = closeSheet;
  $('#sheet').addEventListener('click', e => { if (e.target === $('#sheet')) closeSheet(); });
  wireDrag();
  window.addEventListener('hashchange', () => route());
  window.addEventListener('langchange', () => {
    if (current.tripId && typeof window.__tpRefreshTripLanguage === 'function') {
      window.__tpRefreshTripLanguage();
    } else if (!$('#sheet').open) {
      route();
    }
  });
  route();
  if (typeof syncInit === 'function') syncInit();
}
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootApp, { once: true });
} else {
  queueMicrotask(bootApp);
}