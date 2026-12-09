/* Stage 3 + Shared Trips (Read-only / Read & Write): Google sign-in + per-trip & shared-trip sync (Firebase Auth + Firestore).
   - Private trips: users/{uid}/trips/{tripId} = { json, updatedAt, deleted }.
   - Shared trips: sharedTrips/{shareId} = { json, updatedAt, ownerUid, memberUids, shareMode: 'edit' | 'view' }.
   - Switching Google accounts on the same device resets local state first so Account A's trips never leak into Account B. */
const FB_VER = '10.12.2';
const SYNC = { user: null, ready: false, status: '', fb: null, unsub: null, sharedUnsubs: new Map(), timer: null, hashes: {}, applying: false };
const syncEnabled = () => !!window.FIREBASE_CONFIG;
const loadScript = src => new Promise((res, rej) => {
  if ([...document.scripts].some(s => s.src === src)) return res();
  const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(Error('Could not load ' + src)); document.head.appendChild(s);
});
async function fbLoad() {
  if (SYNC.fb) return SYNC.fb;
  const base = `https://www.gstatic.com/firebasejs/${FB_VER}/firebase-`;
  await loadScript(base + 'app-compat.js');
  await Promise.all(['auth', 'firestore', 'functions'].map(m => loadScript(`${base}${m}-compat.js`)));
  const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(window.FIREBASE_CONFIG);
  SYNC.fb = { app, auth: firebase.auth(), fs: firebase.firestore(), fn: app.functions(window.FUNCTIONS_REGION || 'us-central1') };
  return SYNC.fb;
}
const tripHash = tr => { const { updatedAt, ...rest } = tr; return JSON.stringify(rest); };
const syncSet = (status) => { SYNC.status = status; document.querySelectorAll('[data-sync-status]').forEach(el => el.textContent = syncLabel()); };
const syncLabel = () => !syncEnabled() ? '' : !SYNC.user ? t('Not signed in') : ({ syncing: t('Syncing…'), ok: t('Synced'), offline: t('Offline: will sync later'), error: t('Sync problem') }[SYNC.status] || t('Synced'));

function genShareCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const len = 10;
  let out = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint8Array(len);
    crypto.getRandomValues(buf);
    for (let i = 0; i < len; i++) out += chars[buf[i] % chars.length];
    return out;
  }
  for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function parseRemoteTripJson(rawJson) {
  const parsed = typeof safeJsonParse === 'function' ? safeJsonParse(rawJson) : JSON.parse(rawJson);
  const clean = typeof sanitizeTrip === 'function' ? sanitizeTrip(parsed) : parsed;
  if (clean && window.__tpPinSync?.reconcileTripPins) window.__tpPinSync.reconcileTripPins(clean);
  return clean;
}

const isReadOnlyViewer = tr => !!(tr && tr.shareId && tr.shareMode === 'view' && tr.shareOwnerUid && SYNC.user && tr.shareOwnerUid !== SYNC.user.uid);
const publicDbPayload = () => ({ ...db, trips: (db?.trips || []).filter(t => t && !t._vaultId) });

/* Called by saveDb() after every local save. Stamps changed trips and schedules a push. */
function syncHook() {
  if (SYNC.applying || !syncEnabled()) return;
  let changed = false;
  for (const tr of db.trips) {
    if (!tr || tr._vaultId) continue;
    const h = tripHash(tr);
    if (SYNC.hashes[tr.id] !== h) { tr.updatedAt = Date.now(); SYNC.hashes[tr.id] = h; changed = true; }
  }
  if (changed) try { localStorage.setItem(STORE_KEY, JSON.stringify(publicDbPayload())); } catch {}
  if (SYNC.user && SYNC.ready) { clearTimeout(SYNC.timer); SYNC.timer = setTimeout(syncPush, 1200); }
}
function syncDeleteTrip(id) { db.deleted = db.deleted || {}; db.deleted[id] = Date.now(); delete SYNC.hashes[id]; }

const tripRef = id => SYNC.fb.fs.collection('users').doc(SYNC.user.uid).collection('trips').doc(id);
const sharedRef = code => SYNC.fb.fs.collection('sharedTrips').doc(code);

function clearSharedListeners() {
  SYNC.sharedUnsubs.forEach(u => { try { u(); } catch {} });
  SYNC.sharedUnsubs.clear();
}

function listenSharedTrip(code) {
  if (!SYNC.user || !code || SYNC.sharedUnsubs.has(code)) return;
  const unsub = sharedRef(code).onSnapshot(doc => {
    if (!doc.exists || doc.metadata.hasPendingWrites) return;
    const r = doc.data();
    if (!r || !r.json) return;
    try {
      const remote = parseRemoteTripJson(r.json);
      if (!remote) return;
      remote.shareId = code;
      remote.shareMode = r.shareMode || 'edit';
      remote.shareOwnerUid = r.ownerUid || '';
      remote.updatedAt = r.updatedAt || Date.now();
      const local = db.trips.find(x => x.shareId === code || x.id === remote.id);
      const lt = local?.updatedAt || 0;
      const modeChanged = local && (local.shareMode !== remote.shareMode || local.shareOwnerUid !== remote.shareOwnerUid);
      if (remote.updatedAt > lt || modeChanged) {
        SYNC.applying = true;
        if (local) {
          if (remote.updatedAt > lt) Object.assign(local, remote);
          else { local.shareMode = remote.shareMode; local.shareOwnerUid = remote.shareOwnerUid; }
        } else {
          db.trips.push(remote);
        }
        SYNC.hashes[remote.id] = tripHash(local || remote);
        SYNC.pushed = SYNC.pushed || {};
        SYNC.pushed['shared:' + code] = Math.max(remote.updatedAt, local?.updatedAt || 0);
        try { localStorage.setItem(STORE_KEY, JSON.stringify(publicDbPayload())); } catch {}
        SYNC.applying = false;
        if (!document.getElementById('sheet')?.open) route();
      }
    } catch {}
  }, e => console.warn('shared listen', code, e));
  SYNC.sharedUnsubs.set(code, unsub);
}

function attachAllSharedListeners() {
  (db?.trips || []).forEach(tr => { if (tr && !tr._vaultId && tr.shareId) listenSharedTrip(tr.shareId); });
}

async function syncPush() {
  if (!SYNC.user || !SYNC.ready) return;
  if (!navigator.onLine) return syncSet('offline');
  try {
    syncSet('syncing');
    const batch = SYNC.fb.fs.batch();
    let ops = 0;
    for (const tr of db.trips) {
      if (!tr || tr._vaultId) continue;
      if (tr.updatedAt && tr.updatedAt > (SYNC.pushed?.[tr.id] || 0)) {
        batch.set(tripRef(tr.id), { json: JSON.stringify(tr), updatedAt: tr.updatedAt, deleted: false });
        ops++;
      }
      if (tr.shareId && !isReadOnlyViewer(tr) && tr.updatedAt && tr.updatedAt > (SYNC.pushed?.['shared:' + tr.shareId] || 0)) {
        batch.update(sharedRef(tr.shareId), { json: JSON.stringify(tr), updatedAt: tr.updatedAt });
        ops++;
      }
    }
    for (const [id, ts] of Object.entries(db.deleted || {})) {
      if (ts > (SYNC.pushed?.[id] || 0)) {
        batch.set(tripRef(id), { json: '', updatedAt: ts, deleted: true });
        ops++;
      }
    }
    if (ops) await batch.commit();
    SYNC.pushed = SYNC.pushed || {};
    db.trips.forEach(t => {
      if (!t || t._vaultId) return;
      SYNC.pushed[t.id] = t.updatedAt || 0;
      if (t.shareId) SYNC.pushed['shared:' + t.shareId] = t.updatedAt || 0;
    });
    Object.entries(db.deleted || {}).forEach(([id, ts]) => { SYNC.pushed[id] = ts; });
    syncSet('ok');
  } catch (e) { console.warn('sync push', e); syncSet(navigator.onLine ? 'error' : 'offline'); }
}

/* Apply remote docs to the local db. Returns true if anything local changed. */
function syncApply(docs, first) {
  let changed = false; db.deleted = db.deleted || {}; SYNC.applying = true;
  for (const d of docs) {
    const id = d.id, r = d.data, local = getTrip(id), lt = local?.updatedAt || 0, tomb = db.deleted[id] || 0;
    if (local?._vaultId) continue;
    if (r.deleted) {
      if (local && r.updatedAt > lt) { db.trips = db.trips.filter(x => x.id !== id); changed = true; }
      if (r.updatedAt > tomb) db.deleted[id] = r.updatedAt;
      continue;
    }
    if (tomb > r.updatedAt) continue;
    const remoteWins = r.updatedAt > lt || (first && id === SEED_TRIP?.id && !SYNC.hadMeta);
    if (remoteWins && r.updatedAt !== lt) {
      try {
        const tr = parseRemoteTripJson(r.json);
        if (!tr) continue;
        tr.updatedAt = r.updatedAt;
        if (local) Object.assign(local, tr); else db.trips.push(tr);
        delete db.deleted[id];
        SYNC.hashes[id] = tripHash(tr);
        changed = true;
      } catch {}
    }
  }
  SYNC.applying = false;
  if (changed) try { localStorage.setItem(STORE_KEY, JSON.stringify(publicDbPayload())); } catch {}
  return changed;
}

async function syncStart(user) {
  SYNC.user = user; SYNC.ready = false; syncSet('syncing');
  clearSharedListeners();
  if (db.syncMeta?.uid && db.syncMeta.uid !== user.uid) {
    if (typeof window !== 'undefined' && window.__tpVault?.lock) window.__tpVault.lock();
    db = { version: 3, trips: [structuredClone(SEED_TRIP)] };
    if (typeof applySeedPatches === 'function') db.trips.forEach(applySeedPatches);
    SYNC.hashes = {};
    try { localStorage.setItem(STORE_KEY, JSON.stringify(publicDbPayload())); } catch {}
  }
  SYNC.hadMeta = !!(db.syncMeta && db.syncMeta.uid === user.uid);
  db.trips.forEach(tr => { if (tr && !tr._vaultId) { SYNC.hashes[tr.id] = tripHash(tr); if (!tr.updatedAt) tr.updatedAt = 1; } });
  try {
    const snap = await SYNC.fb.fs.collection('users').doc(user.uid).collection('trips').get();
    const changed = syncApply(snap.docs.map(d => ({ id: d.id, data: d.data() })), true);
    db.syncMeta = { uid: user.uid, at: Date.now() }; try { localStorage.setItem(STORE_KEY, JSON.stringify(publicDbPayload())); } catch {}
    SYNC.ready = true; SYNC.pushed = {}; snap.docs.forEach(d => SYNC.pushed[d.id] = d.data().updatedAt);
    attachAllSharedListeners();
    await syncPush();
    if (changed) route();
    SYNC.unsub?.(); SYNC.unsub = SYNC.fb.fs.collection('users').doc(user.uid).collection('trips').onSnapshot(s => {
      if (s.metadata.hasPendingWrites) return;
      const docs = s.docChanges().map(c => ({ id: c.doc.id, data: c.doc.data() }));
      if (syncApply(docs, false)) {
        attachAllSharedListeners();
        if (!document.getElementById('sheet')?.open) route();
      }
    }, e => { console.warn('sync listen', e); syncSet('error'); });
    checkPendingJoinHash();
  } catch (e) { console.warn('sync start', e); syncSet(navigator.onLine ? 'error' : 'offline'); }
}

async function enableShareForTrip(tripId) {
  const tr = getTrip(tripId);
  if (!tr) throw Error('Trip not found');
  if (tr._vaultId) throw Error('Private vault trips cannot be shared.');
  if (!SYNC.user) throw Error('Please sign in with Google first.');
  await fbLoad();
  if (!tr.shareId) {
    const code = genShareCode();
    const now = Date.now();
    const mode = tr.shareMode || 'edit';
    const payload = { ...tr, shareId: code, shareMode: mode, shareOwnerUid: SYNC.user.uid, updatedAt: now };
    await sharedRef(code).set({
      json: JSON.stringify(payload),
      updatedAt: now,
      ownerUid: SYNC.user.uid,
      memberUids: [SYNC.user.uid],
      shareMode: mode,
      joinEnabled: true
    });
    tr.shareId = code;
    tr.shareMode = mode;
    tr.shareOwnerUid = SYNC.user.uid;
    tr.updatedAt = now;
    SYNC.pushed = SYNC.pushed || {};
    SYNC.pushed['shared:' + code] = now;
    saveDb();
    listenSharedTrip(code);
  }
  const doc = await sharedRef(tr.shareId).get();
  const d = doc.exists ? doc.data() : {};
  const members = Array.isArray(d.memberUids) ? d.memberUids.length : 1;
  const shareMode = d.shareMode || tr.shareMode || 'edit';
  const ownerUid = d.ownerUid || tr.shareOwnerUid || SYNC.user.uid;
  tr.shareMode = shareMode;
  tr.shareOwnerUid = ownerUid;
  return { code: tr.shareId, members, shareMode, isOwner: ownerUid === SYNC.user.uid };
}

async function setShareMode(tripId, mode) {
  const tr = getTrip(tripId);
  if (!tr || !tr.shareId) throw Error('Trip is not shared yet.');
  if (!SYNC.user) throw Error('Please sign in with Google first.');
  const next = mode === 'view' ? 'view' : 'edit';
  await fbLoad();
  await sharedRef(tr.shareId).update({ shareMode: next });
  tr.shareMode = next;
  saveDb();
  return next;
}

async function joinSharedTrip(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 6) throw Error('Enter a valid share code.');
  if (!SYNC.user) throw Error('Please sign in with Google first.');
  await fbLoad();
  const ref = sharedRef(code);
  // Join first (permitted by strict Firestore rules without pre-read), then read the document
  try {
    await ref.update({
      memberUids: firebase.firestore.FieldValue.arrayUnion(SYNC.user.uid)
    });
  } catch (err) {
    // Existing member may re-join (memberUids size unchanged), so fall through to read
    if (err?.code === 'not-found') throw Error('Share code not found.');
  }
  const doc = await ref.get();
  if (!doc.exists) throw Error('Share code not found.');
  const data = doc.data();
  const tr = parseRemoteTripJson(data.json);
  if (!tr) throw Error('Shared trip payload is invalid.');
  tr.shareId = code;
  tr.shareMode = data.shareMode || 'edit';
  tr.shareOwnerUid = data.ownerUid || '';
  tr.updatedAt = data.updatedAt || Date.now();
  const existing = db.trips.find(x => x.shareId === code || x.id === tr.id);
  SYNC.applying = true;
  if (existing) Object.assign(existing, tr);
  else db.trips.push(tr);
  SYNC.hashes[tr.id] = tripHash(tr);
  SYNC.pushed = SYNC.pushed || {};
  SYNC.pushed['shared:' + code] = tr.updatedAt;
  SYNC.applying = false;
  saveDb();
  listenSharedTrip(code);
  await syncPush();
  return tr;
}

function shareTripSheet(tripId) {
  const zh = typeof language !== 'undefined' && language === 'zh';
  if (!SYNC.user) {
    openSheet({
      title: t('Share trip'), submit: null,
      body: `<div class="place-detail">
        <p>${t('Sign in with Google to sync this trip and generate a live share code for your travel partners.')}</p>
        <button type="button" class="primary wide" id="share-signin-btn">${t('Sign in with Google to share')}</button>
      </div>`,
      onOpen: root => {
        const btn = root.querySelector('#share-signin-btn');
        btn.onclick = async () => {
          btn.disabled = true;
          try {
            await signIn();
            if (SYNC.user) {
              shareTripSheet(tripId);
              return;
            }
          } finally {
            if (btn) btn.disabled = false;
          }
        };
      }
    });
    return;
  }
  openSheet({
    title: t('Share trip'), submit: null,
    body: `<div id="share-box" class="place-detail"><p class="muted">${t('Creating share code…')}</p></div>`,
    onOpen: async root => {
      const box = root.querySelector('#share-box');
      try {
        const { code, members, shareMode, isOwner } = await enableShareForTrip(tripId);
        const link = `${location.origin}${location.pathname}#/join/${code}`;
        const modeDesc = m => t(m === 'view'
          ? 'Others can view this trip and receive live updates, but cannot edit it.'
          : 'Anyone with the code can view and co-edit this trip in real time.');
        const memberTxt = zh ? `${members} 位成員已連線` : `${members} member${members === 1 ? '' : 's'} connected`;
        box.innerHTML = `
          <p id="share-desc">${esc(modeDesc(shareMode))}</p>
          ${isOwner ? `<label>${t('Access level')}
            <select id="share-mode">
              <option value="edit" ${shareMode !== 'view' ? 'selected' : ''}>${t('Read & Write (can edit)')}</option>
              <option value="view" ${shareMode === 'view' ? 'selected' : ''}>${t('Read only (view only)')}</option>
            </select>
          </label>` : `<p class="hint"><strong>${t('Access level')}:</strong> ${t(shareMode === 'view' ? 'Read only (view only)' : 'Read & Write (can edit)')}</p>`}
          <div class="coord-row"><span><strong>${esc(code)}</strong><small>${esc(memberTxt)}</small></span>
            <button type="button" id="copy-code">${t('Copy code')}</button></div>
          <button type="button" class="primary wide" id="copy-link">${t('Copy invite link')}</button>
          <p class="hint">${t('Share the code or link with your travel partner. They tap “Join shared trip” on My trips.')}</p>`;
        box.querySelector('#copy-code').onclick = () => navigator.clipboard?.writeText(code).then(() => toast('Code copied'));
        box.querySelector('#copy-link').onclick = () => navigator.clipboard?.writeText(link).then(() => toast('Invite link copied'));
        const sel = box.querySelector('#share-mode');
        if (sel) {
          sel.onchange = async () => {
            const prev = shareMode;
            sel.disabled = true;
            try {
              const next = await setShareMode(tripId, sel.value);
              box.querySelector('#share-desc').textContent = modeDesc(next);
              toast(next === 'view' ? 'Access: Read only' : 'Access: Read & Write');
            } catch (err) {
              sel.value = prev;
              toast(err.message || 'Could not update access');
            } finally {
              sel.disabled = false;
            }
          };
        }
      } catch (e) {
        box.innerHTML = `<p class="negative">${esc(t(e.message || 'Could not share trip. Check Firestore rules.'))}</p>`;
      }
    }
  });
}

function joinSharedTripSheet(prefill = '') {
  if (!SYNC.user) { toast('Sign in with Google first.'); return; }
  openSheet({
    title: t('Join shared trip'), submit: t('Join'),
    body: `<label>${t('Share code')}<input name="code" required maxlength="12" autocomplete="off" autocapitalize="characters" value="${esc(prefill)}" placeholder="K7M9P2"></label>
      <p class="hint">${t('Ask the trip owner to tap Share to get the 6-character code.')}</p>`,
    onOpen: root => root.querySelector('[name=code]').focus(),
    onSubmit: async f => {
      try {
        const tr = await joinSharedTrip(f.get('code'));
        closeSheet();
        toast(tr.shareMode === 'view' ? 'Joined shared trip (Read only)' : 'Joined shared trip');
        go(`#/trip/${tr.id}/map`);
      } catch (e) {
        sheetError(e.message || 'Could not join trip.');
      }
    }
  });
}

function checkPendingJoinHash() {
  const m = /^#\/join\/([A-Za-z0-9]{4,12})$/.exec(location.hash || '');
  if (m && SYNC.user) {
    const code = m[1].toUpperCase();
    location.hash = '#/';
    setTimeout(() => joinSharedTripSheet(code), 150);
  }
}

async function syncInit() {
  if (!syncEnabled()) return;
  db.trips.forEach(tr => SYNC.hashes[tr.id] = tripHash(tr));
  try {
    await fbLoad();
    SYNC.fb.auth.onAuthStateChanged(u => {
      if (u) syncStart(u).then(renderAccount);
      else { SYNC.unsub?.(); clearSharedListeners(); SYNC.user = null; SYNC.ready = false; renderAccount(); }
    });
    SYNC.fb.auth.getRedirectResult().catch(e => toast(e.message || 'Sign-in failed'));
    window.addEventListener('online', () => SYNC.user && syncPush());
    window.addEventListener('hashchange', checkPendingJoinHash);
  } catch (e) { console.warn('firebase load', e); syncSet('offline'); }
}
async function signIn() {
  try {
    await fbLoad();
    const p = new firebase.auth.GoogleAuthProvider();
    try { await SYNC.fb.auth.signInWithPopup(p); }
    catch (e) { if (/popup|operation-not-supported|web-storage/.test(e.code || '')) await SYNC.fb.auth.signInWithRedirect(p); else throw e; }
  } catch (e) { toast(e.message || 'Sign-in failed'); }
}
async function signOutNow() { try { await SYNC.fb.auth.signOut(); toast(t('Signed out. Trips stay on this phone.')); } catch {} }

/* Small account strip on the home screen. */
function accountHtml() {
  if (!syncEnabled()) return '';
  return SYNC.user
    ? `<div class="account"><span>${esc(SYNC.user.email || SYNC.user.displayName || '')}</span><small data-sync-status>${esc(syncLabel())}</small><button class="text-btn" id="acct-sync">${t('Sync now')}</button><button class="text-btn" id="acct-join">${t('Join shared trip')}</button><button class="text-btn" id="acct-out">${t('Sign out')}</button></div>`
    : `<div class="account"><span>${t('Sync trips between your phones')}</span><button class="text-btn" id="acct-in">${t('Sign in with Google')}</button></div>`;
}
function renderAccount() {
  const el = document.getElementById('account-slot'); if (!el) return;
  el.innerHTML = accountHtml();
  el.querySelector('#acct-in')?.addEventListener('click', signIn);
  el.querySelector('#acct-out')?.addEventListener('click', signOutNow);
  el.querySelector('#acct-sync')?.addEventListener('click', syncPush);
  el.querySelector('#acct-join')?.addEventListener('click', () => joinSharedTripSheet());
}
window.addEventListener('langchange', () => renderAccount());
