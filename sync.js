/* Google Sign-In, 10-Character Shared Trips (XXXXX-XXXXX), Gmail Member Mapping,
   Owner Member Cap & Kick/Rotate Controls, Entity-Level Conflict-Free Merge,
   Join Notifications, Collaborator Activity Feed, and Cross-Phone Receipt Proof Sync. */
const FB_VER = '10.12.2';
const SYNC = {
  user: null,
  ready: false,
  status: '',
  fb: null,
  unsub: null,
  sharedUnsubs: new Map(),
  knownMembers: new Map(),
  timer: null,
  hashes: {},
  applying: false
};
const syncEnabled = () => !!window.FIREBASE_CONFIG;
const loadScript = src => new Promise((res, rej) => {
  if ([...document.scripts].some(s => s.src === src)) return res();
  const s = document.createElement('script');
  s.src = src;
  s.onload = res;
  s.onerror = () => rej(Error('Could not load ' + src));
  document.head.appendChild(s);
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
const syncSet = status => {
  SYNC.status = status;
  document.querySelectorAll('[data-sync-status]').forEach(el => { el.textContent = syncLabel(); });
};
const syncLabel = () => !syncEnabled()
  ? ''
  : !SYNC.user
    ? t('Not signed in')
    : ({ syncing: t('Syncing…'), ok: t('Synced'), offline: t('Offline: will sync later'), error: t('Sync problem') }[SYNC.status] || t('Synced'));

/* ---------- 10-character CSPRNG Share Code (XXXXX-XXXXX) & Smart URL/Code Parser ---------- */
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

function formatShareCode(code) {
  const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean.length === 10 ? `${clean.slice(0, 5)}-${clean.slice(5)}` : clean;
}

function extractShareCode(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';
  const urlMatch = /(?:#\/join\/|\/join\/)([A-Za-z0-9-]{6,15})/i.exec(str);
  const token = urlMatch ? urlMatch[1] : str;
  return token.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/* ---------- Roles, Gmail Identity & Activity Helpers ---------- */
function isTripOwner(tr) {
  if (!tr) return false;
  if (!tr.shareId) return true;
  if (!tr.shareOwnerUid) return false;
  return Boolean(SYNC.user && tr.shareOwnerUid === SYNC.user.uid);
}

const isReadOnlyViewer = tr => !!(tr && tr.shareId && tr.shareMode === 'view' && !isTripOwner(tr));
const needsExpenseApproval = tr => !!(tr && tr.shareId && !isTripOwner(tr));

const VIEWER_MEMBER_KEY = 'tp_viewer_member_v1';
function getViewerChoiceMap() {
  try { return JSON.parse(localStorage.getItem(VIEWER_MEMBER_KEY) || '{}'); } catch { return {}; }
}
function viewerChoiceKey(tripId) {
  return `${SYNC.user?.uid || 'local'}:${tripId}`;
}
function getSavedViewerMemberId(tripId) {
  if (!tripId) return '';
  const map = getViewerChoiceMap();
  return String(map[viewerChoiceKey(tripId)] || map[`local:${tripId}`] || '');
}
function memberMatchesDisplayName(memberNameStr, displayNameStr, emailStr) {
  const mn = String(memberNameStr || '').trim().toLowerCase();
  if (!mn) return false;
  const dn = String(displayNameStr || '').trim().toLowerCase();
  const handle = String(emailStr || '').split('@')[0].trim().toLowerCase();
  if (dn && (mn === dn || dn.split(/\s+/)[0] === mn || mn.split(/\s+/)[0] === dn)) return true;
  if (handle && mn === handle) return true;
  return false;
}

function currentActorInfo() {
  if (SYNC.user) {
    const email = String(SYNC.user.email || '').trim().toLowerCase();
    const name = String(SYNC.user.displayName || email.split('@')[0] || 'Member').trim().slice(0, 40);
    return { uid: SYNC.user.uid, email, name };
  }
  return { uid: '', email: '', name: typeof language !== 'undefined' && language === 'zh' ? '你' : 'You' };
}

function currentViewerMember(tr) {
  if (!tr || !Array.isArray(tr.members) || !tr.members.length) return null;
  // 1. Explicit per-trip saved user choice takes priority if user switched off a mis-bound slot
  const savedId = getSavedViewerMemberId(tr.id);
  const bySaved = savedId && tr.members.find(m => m.id === savedId);
  if (SYNC.user) {
    const email = String(SYNC.user.email || '').trim().toLowerCase();
    const byUid = tr.members.find(m => m.uid && m.uid === SYNC.user.uid);
    if (byUid) return byUid;
    if (email) {
      const byEmail = tr.members.find(m => m.email && m.email.toLowerCase() === email);
      if (byEmail) return byEmail;
    }
    if (bySaved) return bySaved;
    const byName = tr.members.find(m => !m.uid && memberMatchesDisplayName(m.name, SYNC.user.displayName, email));
    if (byName) return byName;
  } else if (bySaved) {
    return bySaved;
  }
  if (tr.members.length === 1) return tr.members[0];
  const byPlaceholder = tr.members.find(m => /^(you|你|me|我)$/i.test(String(m.name || '').trim()));
  if (byPlaceholder) return byPlaceholder;
  const byOwner = tr.members.find(m => m.role === 'owner' && (!tr.shareId || !m.uid || (SYNC.user && m.uid === SYNC.user.uid)));
  if (byOwner && tr.members.every(m => !m.uid) && tr.shareId && SYNC.user && tr.shareOwnerUid === SYNC.user.uid) return byOwner;
  return null;
}

function setViewerMember(tr, memberId) {
  if (!tr || !Array.isArray(tr.members)) return null;
  const target = tr.members.find(m => m.id === memberId);
  if (!target) return null;
  try {
    const map = getViewerChoiceMap();
    map[viewerChoiceKey(tr.id)] = target.id;
    map[`local:${tr.id}`] = target.id;
    localStorage.setItem(VIEWER_MEMBER_KEY, JSON.stringify(map));
  } catch {}
  if (SYNC.user) {
    const email = String(SYNC.user.email || '').trim().toLowerCase();
    const owner = isTripOwner(tr);
    // Cleanly release any previous slot that held this user's UID (repairs legacy slot-0 hijack)
    const prev = tr.members.find(m => m.id !== target.id && m.uid && m.uid === SYNC.user.uid);
    if (prev && (!target.uid || target.uid === SYNC.user.uid)) {
      prev.uid = '';
      if (prev.email && prev.email.toLowerCase() === email) prev.email = '';
      if (prev.role === 'owner') prev.role = 'guest';
      prev.updatedAt = Date.now();
    }
    if (!target.uid || target.uid === SYNC.user.uid) {
      target.uid = SYNC.user.uid;
      if (email) target.email = email;
      if (owner) target.role = 'owner';
      else if (target.role !== 'owner') target.role = 'member';
      target.updatedAt = Date.now();
      if (typeof saveDb === 'function') saveDb();
    }
  }
  return target;
}

function bindOwnerGmailSlot(tr) {
  if (!tr || !SYNC.user || !isTripOwner(tr)) return;
  const email = String(SYNC.user.email || '').trim().toLowerCase();
  const disp = String(SYNC.user.displayName || email.split('@')[0] || '').trim().slice(0, 40);
  const savedId = getSavedViewerMemberId(tr.id);
  const slot = tr.members.find(m => m.uid === SYNC.user.uid)
    || (email && tr.members.find(m => m.email && m.email.toLowerCase() === email))
    || (savedId && tr.members.find(m => m.id === savedId && (!m.uid || m.uid === SYNC.user.uid)))
    || tr.members.find(m => m.role === 'owner' && (!m.uid || m.uid === SYNC.user.uid))
    || tr.members.find(m => !m.uid && memberMatchesDisplayName(m.name, disp, email))
    || tr.members.find(m => !m.uid && /^(you|你|owner|建立者)$/i.test(String(m.name || '').trim()))
    || (tr.members.length === 1 && !tr.members[0].uid ? tr.members[0] : null);
  if (!slot) {
    // Do NOT hijack an unrelated named member (e.g. Kiko at index 0) — let the user pick "This is me".
    if (!tr.members.length) {
      tr.members.unshift({ id: uid('m'), name: disp || 'Owner', email, uid: SYNC.user.uid, role: 'owner' });
    }
    return;
  }
  slot.uid = SYNC.user.uid;
  if (email) slot.email = email;
  slot.role = 'owner';
  if (disp && /^(you|你|owner|建立者)$/i.test(slot.name.trim())) slot.name = disp;
}

const ACTIVITY_SEEN_KEY = 'tp_activity_seen_v1';
function getSeenMap() {
  try { return JSON.parse(localStorage.getItem(ACTIVITY_SEEN_KEY) || '{}'); } catch { return {}; }
}
function markActivitySeen(tripId) {
  try {
    const map = getSeenMap();
    map[tripId] = Date.now();
    localStorage.setItem(ACTIVITY_SEEN_KEY, JSON.stringify(map));
  } catch {}
  refreshHeaderActivityBadge();
}

function unreadActivityCount(tr) {
  if (!tr) return 0;
  const seenAt = Number(getSeenMap()[tr.id] || 0);
  const myUid = SYNC.user?.uid || '__local__';
  const unreadFeed = (tr.activity || []).filter(a => a && a.at > seenAt && (!a.actorUid || a.actorUid !== myUid)).length;
  const pendingApprovals = isTripOwner(tr)
    ? (tr.expenses || []).filter(e => e && (e.status === 'pending' || e.status === 'pending_edit' || e.status === 'pending_delete')).length
      + (tr.settlements || []).filter(s => s && s.status === 'pending').length
    : 0;
  return unreadFeed + pendingApprovals;
}

function refreshHeaderActivityBadge() {
  const btn = document.getElementById('trip-activity-btn');
  if (!btn || typeof trip !== 'function') return;
  const tr = trip();
  const count = unreadActivityCount(tr);
  const badge = btn.querySelector('.act-badge');
  if (badge) {
    badge.textContent = count > 9 ? '9+' : String(count);
    badge.hidden = count <= 0;
  }
}

function emitLiveNotice(label, tone = 'info') {
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('tp:scan-progress', { detail: { status: 'done', label, tone } }));
  }
  toast(label);
}

function recordTripActivity(tr, action, enText, zhText) {
  if (!tr) return;
  const actor = currentActorInfo();
  tr.activity = Array.isArray(tr.activity) ? tr.activity : [];
  tr.activity.unshift({
    id: uid('act'),
    at: Date.now(),
    action: String(action || 'edit'),
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.name,
    en: String(enText || '').slice(0, 220),
    zh: String(zhText || enText || '').slice(0, 220)
  });
  if (tr.activity.length > 40) tr.activity.length = 40;
  refreshHeaderActivityBadge();
}

function composeExternalMessage(channel, { to = '', subject = '', body = '' } = {}) {
  const cleanBody = String(body || '').trim();
  const cleanSub = String(subject || '').trim();
  if (channel === 'whatsapp') {
    const url = `https://wa.me/?text=${encodeURIComponent(cleanSub ? `${cleanSub}\n\n${cleanBody}` : cleanBody)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  const isMobile = /iP(hone|ad|od)|Android/i.test(navigator.userAgent || '');
  if (isMobile) {
    location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(cleanSub)}&body=${encodeURIComponent(cleanBody)}`;
  } else {
    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(cleanSub)}&body=${encodeURIComponent(cleanBody)}`;
    window.open(gmailUrl, '_blank', 'noopener,noreferrer');
  }
}

/* ---------- Entity-Level Conflict-Free Merge (Prevents Concurrent Edit Loss) ---------- */
function mergeByIdList(localArr = [], remoteArr = [], tombstones = {}, preferRemoteItem, clearedAt = 0) {
  const isCleared = it => clearedAt > 0 && Number(it?.updatedAt || it?.created || 0) <= clearedAt;
  const byId = new Map();
  const order = [];
  for (const it of localArr) {
    if (!it?.id || tombstones[it.id] || isCleared(it)) continue;
    byId.set(it.id, it);
    order.push(it.id);
  }
  for (const rIt of remoteArr) {
    if (!rIt?.id || tombstones[rIt.id] || isCleared(rIt)) continue;
    const lIt = byId.get(rIt.id);
    if (!lIt) {
      byId.set(rIt.id, rIt);
      order.push(rIt.id);
    } else {
      const rTs = Number(rIt.updatedAt || rIt.created || 0);
      const lTs = Number(lIt.updatedAt || lIt.created || 0);
      const win = typeof preferRemoteItem === 'function'
        ? preferRemoteItem(lIt, rIt, rTs >= lTs)
        : (rTs >= lTs ? rIt : lIt);
      byId.set(rIt.id, win);
    }
  }
  return order.filter(id => !tombstones[id] && byId.has(id)).map(id => byId.get(id));
}

function mergeSharedTrip(local, remote, meta = {}) {
  if (!local) return remote;
  if (!remote) return local;
  const clearedAt = Math.max(Number(local.clearedAt || 0), Number(remote.clearedAt || 0));
  const tombstones = { ...(local.deletedIds || {}), ...(remote.deletedIds || {}) };
  const trimTomb = Object.entries(tombstones).sort((a, b) => b[1] - a[1]).slice(0, 400);
  const cleanTombs = Object.fromEntries(trimTomb);

  const ownerUid = meta.ownerUid || remote.shareOwnerUid || local.shareOwnerUid || '';
  const mergedDays = mergeByIdList(local.days, remote.days, cleanTombs, (lDay, rDay, rNewer) => {
    const base = rNewer ? { ...lDay, ...rDay } : { ...rDay, ...lDay };
    base.items = mergeByIdList(lDay.items || [], rDay.items || [], cleanTombs, undefined, clearedAt);
    return base;
  });
  const mergedSpots = mergeByIdList(local.spots, remote.spots, cleanTombs, undefined, clearedAt);
  const mergedMembers = mergeByIdList(local.members, remote.members, cleanTombs);

  // Tamper protection: non-owner remote writes cannot self-approve pending expenses/edits/settlements without ownerUid stamp
  const mergedExpenses = mergeByIdList(local.expenses, remote.expenses, cleanTombs, (lExp, rExp, rNewer) => {
    if (ownerUid) {
      const lPending = lExp.status === 'pending' || lExp.status === 'pending_edit' || lExp.status === 'pending_delete';
      const rApproved = !rExp.status || rExp.status === 'approved';
      if (lPending && rApproved && rExp.approvedByUid !== ownerUid) return lExp;
    }
    return rNewer ? rExp : lExp;
  }, clearedAt);
  const mergedSettlements = mergeByIdList(local.settlements || [], remote.settlements || [], cleanTombs, (lSet, rSet, rNewer) => {
    if (ownerUid && lSet.status === 'pending' && (!rSet.status || rSet.status === 'approved') && rSet.approvedByUid !== ownerUid) {
      return lSet;
    }
    return rNewer ? rSet : lSet;
  }, clearedAt);

  const mergedShopping = mergeByIdList(local.shopping || [], remote.shopping || [], cleanTombs, (lSh, rSh, rNewer) => (rNewer ? rSh : lSh), clearedAt);

  const actMap = new Map();
  [...(remote.activity || []), ...(local.activity || [])].forEach(a => {
    if (a?.id && !actMap.has(a.id)) actMap.set(a.id, a);
  });
  const mergedActivity = [...actMap.values()].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 40);

  const remoteWinsScalar = (remote.updatedAt || 0) >= (local.updatedAt || 0);
  const next = {
    ...(remoteWinsScalar ? { ...local, ...remote } : { ...remote, ...local }),
    days: mergedDays,
    spots: mergedSpots,
    members: mergedMembers.length ? mergedMembers : local.members,
    expenses: mergedExpenses,
    settlements: mergedSettlements,
    shopping: mergedShopping,
    activity: mergedActivity,
    deletedIds: cleanTombs,
    clearedAt,
    maxMembers: Number(meta.maxMembers || remote.maxMembers || local.maxMembers || 6),
    joinLocked: meta.joinEnabled !== undefined ? !meta.joinEnabled : Boolean(remoteWinsScalar ? remote.joinLocked : local.joinLocked),
    shareId: meta.code || remote.shareId || local.shareId,
    shareMode: meta.shareMode || remote.shareMode || local.shareMode || 'edit',
    shareOwnerUid: ownerUid,
    updatedAt: Math.max(remote.updatedAt || 0, local.updatedAt || 0)
  };
  if (window.__tpPinSync?.reconcileTripPins) window.__tpPinSync.reconcileTripPins(next);
  return next;
}

function parseRemoteTripJson(rawJson) {
  const parsed = typeof safeJsonParse === 'function' ? safeJsonParse(rawJson) : JSON.parse(rawJson);
  const clean = typeof sanitizeTrip === 'function' ? sanitizeTrip(parsed) : parsed;
  if (clean && window.__tpPinSync?.reconcileTripPins) window.__tpPinSync.reconcileTripPins(clean);
  return clean;
}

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
  refreshHeaderActivityBadge();
  if (SYNC.user && SYNC.ready) { clearTimeout(SYNC.timer); SYNC.timer = setTimeout(syncPush, 900); }
}
function syncDeleteTrip(id) { db.deleted = db.deleted || {}; db.deleted[id] = Date.now(); delete SYNC.hashes[id]; }

const tripRef = id => SYNC.fb.fs.collection('users').doc(SYNC.user.uid).collection('trips').doc(id);
const sharedRef = code => SYNC.fb.fs.collection('sharedTrips').doc(code);

function clearSharedListeners() {
  SYNC.sharedUnsubs.forEach(u => { try { u(); } catch {} });
  SYNC.sharedUnsubs.clear();
  SYNC.knownMembers.clear();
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
      const zh = typeof language !== 'undefined' && language === 'zh';

      // Detect newly joined collaborators & alert Owner in real time
      const memberUids = Array.isArray(r.memberUids) ? r.memberUids : [];
      const profiles = (r.memberProfiles && typeof r.memberProfiles === 'object') ? r.memberProfiles : {};
      const prevSet = SYNC.knownMembers.get(code);
      if (prevSet) {
        for (const mUid of memberUids) {
          if (!prevSet.has(mUid) && mUid !== SYNC.user?.uid) {
            const prof = profiles[mUid] || {};
            const who = prof.email || prof.name || (zh ? '新成員' : 'A travel partner');
            const cap = r.maxMembers || remote.maxMembers || 6;
            emitLiveNotice(
              zh ? `🔔 ${who} 已加入你的旅程 (${memberUids.length}/${cap})` : `🔔 ${who} joined your trip (${memberUids.length}/${cap})`,
              'success'
            );
          }
        }
      }
      SYNC.knownMembers.set(code, new Set(memberUids));

      const local = db.trips.find(x => x.shareId === code || x.id === remote.id);
      const lt = local?.updatedAt || 0;
      const prevActTop = local?.activity?.[0]?.id || '';
      const modeChanged = local && (
        local.shareMode !== (r.shareMode || 'edit')
        || local.shareOwnerUid !== (r.ownerUid || '')
        || local.maxMembers !== (r.maxMembers || local.maxMembers)
        || local.joinLocked !== (r.joinEnabled === false)
      );

      if ((r.updatedAt || 0) > lt || modeChanged || !local) {
        SYNC.applying = true;
        const merged = local
          ? mergeSharedTrip(local, remote, {
              code,
              ownerUid: r.ownerUid || '',
              shareMode: r.shareMode || 'edit',
              maxMembers: r.maxMembers,
              joinEnabled: r.joinEnabled
            })
          : {
              ...remote,
              shareId: code,
              shareMode: r.shareMode || 'edit',
              shareOwnerUid: r.ownerUid || '',
              maxMembers: r.maxMembers || remote.maxMembers || 6,
              joinLocked: r.joinEnabled === false,
              updatedAt: r.updatedAt || Date.now()
            };

        // Sync Gmail profiles from shared doc onto matching member slots
        Object.values(profiles).forEach(p => {
          if (!p?.uid) return;
          const slot = merged.members.find(m => m.uid === p.uid || (p.email && m.email === p.email.toLowerCase()));
          if (slot) {
            slot.uid = p.uid;
            if (p.email) slot.email = p.email.toLowerCase();
            if (slot.role !== 'owner') slot.role = 'member';
          }
        });

        if (local) Object.assign(local, merged);
        else db.trips.push(merged);

        const latestAct = merged.activity?.[0];
        if (latestAct && latestAct.id !== prevActTop && latestAct.actorUid && latestAct.actorUid !== SYNC.user?.uid) {
          emitLiveNotice(`🔔 ${zh ? latestAct.zh : latestAct.en}`, 'info');
        }

        const target = local || merged;
        SYNC.hashes[target.id] = tripHash(target);
        SYNC.pushed = SYNC.pushed || {};
        SYNC.pushed['shared:' + code] = Math.max(r.updatedAt || 0, target.updatedAt || 0);
        try { localStorage.setItem(STORE_KEY, JSON.stringify(publicDbPayload())); } catch {}
        SYNC.applying = false;
        if (typeof tabDirty !== 'undefined' && tabDirty) tabDirty.map = tabDirty.days = tabDirty.shop = tabDirty.expenses = true;
        refreshHeaderActivityBadge();
        if (!document.getElementById('sheet')?.open) route();
      }
    } catch (err) {
      SYNC.applying = false;
      console.warn('shared merge', err);
    }
  }, e => console.warn('shared listen', code, e));
  SYNC.sharedUnsubs.set(code, unsub);
}

function attachAllSharedListeners() {
  (db?.trips || []).forEach(tr => { if (tr && !tr._vaultId && tr.shareId) listenSharedTrip(tr.shareId); });
}

function whitelistEmailsForTrip(tr) {
  return [...new Set((tr.members || []).map(m => String(m.email || '').trim().toLowerCase()).filter(Boolean))];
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
        const updateDoc = { json: JSON.stringify(tr), updatedAt: tr.updatedAt };
        if (isTripOwner(tr)) {
          updateDoc.maxMembers = Math.min(20, Math.max(2, Number(tr.maxMembers) || 6));
          updateDoc.joinEnabled = !tr.joinLocked;
          updateDoc.shareMode = tr.shareMode === 'view' ? 'view' : 'edit';
          updateDoc.whitelistOnly = Boolean(tr.whitelistOnly);
          updateDoc.whitelistEmails = whitelistEmailsForTrip(tr);
        }
        batch.update(sharedRef(tr.shareId), updateDoc);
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
        if (local) Object.assign(local, mergeSharedTrip(local, tr));
        else db.trips.push(tr);
        delete db.deleted[id];
        SYNC.hashes[id] = tripHash(local || tr);
        changed = true;
      } catch {}
    }
  }
  SYNC.applying = false;
  if (changed) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(publicDbPayload())); } catch {}
    if (typeof tabDirty !== 'undefined' && tabDirty) tabDirty.map = tabDirty.days = tabDirty.shop = tabDirty.expenses = true;
  }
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
  db.trips.forEach(tr => {
    if (tr && !tr._vaultId) {
      if (isTripOwner(tr)) bindOwnerGmailSlot(tr);
      SYNC.hashes[tr.id] = tripHash(tr);
      if (!tr.updatedAt) tr.updatedAt = 1;
    }
  });
  try {
    const snap = await SYNC.fb.fs.collection('users').doc(user.uid).collection('trips').get();
    const changed = syncApply(snap.docs.map(d => ({ id: d.id, data: d.data() })), true);
    db.syncMeta = { uid: user.uid, at: Date.now() };
    try { localStorage.setItem(STORE_KEY, JSON.stringify(publicDbPayload())); } catch {}
    SYNC.ready = true; SYNC.pushed = {}; snap.docs.forEach(d => { SYNC.pushed[d.id] = d.data().updatedAt; });
    attachAllSharedListeners();
    await syncPush();
    if (changed) route();
    SYNC.unsub?.();
    SYNC.unsub = SYNC.fb.fs.collection('users').doc(user.uid).collection('trips').onSnapshot(s => {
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

/* ---------- Cross-Phone Compressed Receipt Micro-Proof Sync ---------- */
async function blobToCompactProofDataUrl(blob, maxDim = 540, quality = 0.62) {
  const bmp = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * scale));
    c.height = Math.max(1, Math.round(bmp.height * scale));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    let dataUrl = c.toDataURL('image/webp', quality);
    if (!dataUrl.startsWith('data:image/webp') || dataUrl.length > 88000) {
      dataUrl = c.toDataURL('image/jpeg', 0.55);
    }
    return dataUrl.length < 92000 ? dataUrl : '';
  } finally {
    bmp.close?.();
  }
}

async function syncReceiptProof(tr, receiptId, blob) {
  if (!tr?.shareId || tr._vaultId || !receiptId || !blob || !SYNC.user) return false;
  try {
    await fbLoad();
    const dataUrl = await blobToCompactProofDataUrl(blob);
    if (!dataUrl) return false;
    await sharedRef(tr.shareId).collection('receipts').doc(receiptId).set({
      dataUrl,
      mimeType: dataUrl.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg',
      uploadedBy: String(SYNC.user.email || SYNC.user.uid || ''),
      createdAt: Date.now()
    });
    return true;
  } catch (err) {
    console.warn('receipt proof sync', err);
    return false;
  }
}

async function fetchReceiptProof(tr, receiptId) {
  if (!tr?.shareId || !receiptId || !SYNC.user) return null;
  try {
    await fbLoad();
    const doc = await sharedRef(tr.shareId).collection('receipts').doc(receiptId).get();
    if (!doc.exists) return null;
    const d = doc.data();
    if (!d?.dataUrl || !/^data:image\/(webp|jpeg|png);base64,/i.test(d.dataUrl)) return null;
    const res = await fetch(d.dataUrl);
    return await res.blob();
  } catch {
    return null;
  }
}

/* ---------- Share Creation, Member Cap, Rotate Code, Kick & Slot-Claiming Join ---------- */
async function enableShareForTrip(tripId) {
  const tr = getTrip(tripId);
  if (!tr) throw Error('Trip not found');
  if (tr._vaultId) throw Error('Private vault trips cannot be shared.');
  if (!SYNC.user) throw Error('Please sign in with Google first.');
  await fbLoad();
  bindOwnerGmailSlot(tr);
  tr.maxMembers = Math.min(20, Math.max(2, Math.max(tr.members.length, Number(tr.maxMembers) || 6)));
  if (!tr.shareId) {
    const code = genShareCode();
    const now = Date.now();
    const mode = tr.shareMode || 'edit';
    const ownerProfile = {
      uid: SYNC.user.uid,
      email: String(SYNC.user.email || '').toLowerCase(),
      name: String(SYNC.user.displayName || SYNC.user.email || 'Owner').slice(0, 40),
      joinedAt: now
    };
    const payload = { ...tr, shareId: code, shareMode: mode, shareOwnerUid: SYNC.user.uid, updatedAt: now };
    await sharedRef(code).set({
      json: JSON.stringify(payload),
      updatedAt: now,
      ownerUid: SYNC.user.uid,
      memberUids: [SYNC.user.uid],
      memberProfiles: { [SYNC.user.uid]: ownerProfile },
      shareMode: mode,
      maxMembers: tr.maxMembers,
      joinEnabled: !tr.joinLocked,
      whitelistOnly: Boolean(tr.whitelistOnly),
      whitelistEmails: whitelistEmailsForTrip(tr)
    });
    tr.shareId = code;
    tr.shareMode = mode;
    tr.shareOwnerUid = SYNC.user.uid;
    tr.updatedAt = now;
    SYNC.knownMembers.set(code, new Set([SYNC.user.uid]));
    SYNC.pushed = SYNC.pushed || {};
    SYNC.pushed['shared:' + code] = now;
    saveDb();
    listenSharedTrip(code);
  }
  const doc = await sharedRef(tr.shareId).get();
  const d = doc.exists ? doc.data() : {};
  const memberUids = Array.isArray(d.memberUids) ? d.memberUids : [SYNC.user.uid];
  SYNC.knownMembers.set(tr.shareId, new Set(memberUids));
  tr.shareMode = d.shareMode || tr.shareMode || 'edit';
  tr.shareOwnerUid = d.ownerUid || tr.shareOwnerUid || SYNC.user.uid;
  if (Number.isFinite(d.maxMembers)) tr.maxMembers = d.maxMembers;
  tr.joinLocked = d.joinEnabled === false;
  return {
    code: tr.shareId,
    members: Math.max(memberUids.length, tr.members.length),
    connectedCount: memberUids.length,
    maxMembers: tr.maxMembers,
    joinLocked: tr.joinLocked,
    shareMode: tr.shareMode,
    isOwner: tr.shareOwnerUid === SYNC.user.uid
  };
}

async function setShareSettings(tripId, patch = {}) {
  const tr = getTrip(tripId);
  if (!tr || !tr.shareId) throw Error('Trip is not shared yet.');
  if (!SYNC.user || !isTripOwner(tr)) throw Error('Only the trip owner can change sharing rules.');
  await fbLoad();
  if (patch.shareMode !== undefined) tr.shareMode = patch.shareMode === 'view' ? 'view' : 'edit';
  if (patch.maxMembers !== undefined) tr.maxMembers = Math.min(20, Math.max(tr.members.length, Math.max(2, Number(patch.maxMembers) || 6)));
  if (patch.joinLocked !== undefined) tr.joinLocked = Boolean(patch.joinLocked);
  if (patch.whitelistOnly !== undefined) tr.whitelistOnly = Boolean(patch.whitelistOnly);
  await sharedRef(tr.shareId).update({
    shareMode: tr.shareMode,
    maxMembers: tr.maxMembers,
    joinEnabled: !tr.joinLocked,
    whitelistOnly: Boolean(tr.whitelistOnly),
    whitelistEmails: whitelistEmailsForTrip(tr)
  });
  saveDb();
  return tr;
}

async function rotateShareCode(tripId) {
  const tr = getTrip(tripId);
  if (!tr || !tr.shareId) throw Error('Trip is not shared yet.');
  if (!SYNC.user || !isTripOwner(tr)) throw Error('Only the trip owner can rotate the share code.');
  await fbLoad();
  const oldCode = tr.shareId;
  const oldSnap = await sharedRef(oldCode).get();
  const oldData = oldSnap.exists ? oldSnap.data() : {};
  const newCode = genShareCode();
  const now = Date.now();
  tr.shareId = newCode;
  tr.updatedAt = now;
  recordTripActivity(tr, 'rotate-code', 'Owner rotated the 10-character invite code', '建立者已重設 10 位數邀請分享碼');
  await sharedRef(newCode).set({
    json: JSON.stringify(tr),
    updatedAt: now,
    ownerUid: SYNC.user.uid,
    memberUids: Array.isArray(oldData.memberUids) && oldData.memberUids.length ? oldData.memberUids : [SYNC.user.uid],
    memberProfiles: oldData.memberProfiles || {},
    shareMode: tr.shareMode || 'edit',
    maxMembers: tr.maxMembers || 6,
    joinEnabled: !tr.joinLocked,
    whitelistOnly: Boolean(tr.whitelistOnly),
    whitelistEmails: whitelistEmailsForTrip(tr)
  });
  try { await sharedRef(oldCode).delete(); } catch {}
  const oldUnsub = SYNC.sharedUnsubs.get(oldCode);
  if (oldUnsub) { try { oldUnsub(); } catch {} SYNC.sharedUnsubs.delete(oldCode); }
  SYNC.pushed = SYNC.pushed || {};
  SYNC.pushed['shared:' + newCode] = now;
  saveDb();
  listenSharedTrip(newCode);
  return newCode;
}

async function kickSharedMember(tripId, memberId) {
  const tr = getTrip(tripId);
  if (!tr || !isTripOwner(tr)) throw Error('Only the trip owner can remove members.');
  const m = tr.members.find(x => x.id === memberId);
  if (!m || m.role === 'owner') throw Error('Cannot remove the trip owner.');
  const kickedUid = m.uid;
  const kickedLabel = m.email || m.name;
  if (tr.shareId && kickedUid && SYNC.user) {
    await fbLoad();
    await sharedRef(tr.shareId).update({
      memberUids: firebase.firestore.FieldValue.arrayRemove(kickedUid)
    });
    SYNC.knownMembers.get(tr.shareId)?.delete(kickedUid);
  }
  const hasFinancialHistory = (tr.expenses || []).some(e => (e.paid?.[memberId] || 0) > 0 || (e.owed?.[memberId] || 0) > 0)
    || (tr.settlements || []).some(s => s.from === memberId || s.to === memberId);
  if (hasFinancialHistory) {
    m.uid = '';
    m.email = '';
    m.role = 'guest';
  } else if (tr.members.length > 1) {
    tr.deletedIds = tr.deletedIds || {};
    tr.deletedIds[memberId] = Date.now();
    tr.members = tr.members.filter(x => x.id !== memberId);
  }
  recordTripActivity(
    tr,
    'kick',
    `Removed live access for ${kickedLabel}`,
    `已撤銷 ${kickedLabel} 的即時協作權限`
  );
  saveDb();
  return { preservedHistory: hasFinancialHistory };
}

window.__tpShareAdmin = {
  enableShareForTrip,
  setShareSettings,
  rotateShareCode,
  kickSharedMember
};

async function joinSharedTrip(rawInput, claimMemberId = '') {
  const code = extractShareCode(rawInput);
  if (code.length < 6) throw Error('Enter a valid 10-character share code or invite link.');
  if (!SYNC.user) throw Error('Please sign in with Google first.');
  await fbLoad();
  const ref = sharedRef(code);
  const now = Date.now();
  const email = String(SYNC.user.email || '').trim().toLowerCase();
  const disp = String(SYNC.user.displayName || email.split('@')[0] || 'Member').trim().slice(0, 40);

  try {
    await ref.update({
      memberUids: firebase.firestore.FieldValue.arrayUnion(SYNC.user.uid),
      [`memberProfiles.${SYNC.user.uid}`]: { uid: SYNC.user.uid, email, name: disp, joinedAt: now }
    });
  } catch (err) {
    if (err?.code === 'not-found') throw Error('Share code not found.');
    if (err?.code === 'permission-denied') {
      throw Error('Cannot join: trip is at its member cap, join-locked by the owner, or restricted to whitelisted Gmail accounts.');
    }
  }

  const doc = await ref.get();
  if (!doc.exists) throw Error('Share code not found.');
  const data = doc.data();
  const tr = parseRemoteTripJson(data.json);
  if (!tr) throw Error('Shared trip payload is invalid.');
  tr.shareId = code;
  tr.shareMode = data.shareMode || 'edit';
  tr.shareOwnerUid = data.ownerUid || '';
  tr.maxMembers = Number(data.maxMembers || tr.maxMembers || 6);
  tr.joinLocked = data.joinEnabled === false;
  tr.updatedAt = data.updatedAt || now;

  // Gmail Identity Mapping & Pre-Created Slot Claiming
  let mySlot = tr.members.find(m => m.uid === SYNC.user.uid)
    || (email && tr.members.find(m => m.email && m.email.toLowerCase() === email));

  if (!mySlot && claimMemberId && claimMemberId !== '__new__') {
    const candidate = tr.members.find(m => m.id === claimMemberId && !m.uid && m.role !== 'owner');
    if (candidate) mySlot = candidate;
  }

  if (!mySlot && !claimMemberId) {
    const unlinked = tr.members.filter(m => !m.uid && !m.email && m.role !== 'owner');
    if (unlinked.length > 0) {
      return { needsSlotClaim: true, code, tripPreview: tr, unlinked };
    }
  }

  let joinedChanged = false;
  if (mySlot) {
    if (mySlot.uid !== SYNC.user.uid || mySlot.email !== email) {
      mySlot.uid = SYNC.user.uid;
      if (email) mySlot.email = email;
      if (mySlot.role !== 'owner') mySlot.role = 'member';
      joinedChanged = true;
    }
  } else {
    if (tr.members.length >= tr.maxMembers) {
      throw Error(`Trip member cap (${tr.maxMembers}) reached. Ask the owner to raise the cap or assign your Gmail to an existing slot.`);
    }
    mySlot = { id: uid('m'), name: disp, email, uid: SYNC.user.uid, role: 'member' };
    tr.members.push(mySlot);
    joinedChanged = true;
  }

  if (joinedChanged) {
    recordTripActivity(
      tr,
      'join',
      `${email || disp} joined & linked to "${mySlot.name}"`,
      `${email || disp} 已加入並綁定成員「${mySlot.name}」`
    );
    tr.updatedAt = Date.now();
  }

  const existing = db.trips.find(x => x.shareId === code || x.id === tr.id);
  SYNC.applying = true;
  if (existing) Object.assign(existing, mergeSharedTrip(existing, tr, { code, ownerUid: tr.shareOwnerUid, shareMode: tr.shareMode, maxMembers: tr.maxMembers, joinEnabled: !tr.joinLocked }));
  else db.trips.push(tr);
  const savedTrip = existing || tr;
  SYNC.hashes[savedTrip.id] = tripHash(savedTrip);
  SYNC.pushed = SYNC.pushed || {};
  SYNC.pushed['shared:' + code] = joinedChanged ? 0 : savedTrip.updatedAt;
  SYNC.applying = false;
  saveDb();
  listenSharedTrip(code);
  await syncPush();
  return { trip: savedTrip };
}

function shareTripSheet(tripId) {
  const zh = typeof language !== 'undefined' && language === 'zh';
  if (!SYNC.user) {
    openSheet({
      title: t('Share trip'), submit: null,
      body: `<div class="place-detail">
        <p>${t('Sign in with Google to sync this trip, bind your Gmail as Trip Owner, and generate a 10-character invite code.')}</p>
        <button type="button" class="primary wide" id="share-signin-btn">${t('Sign in with Google to share')}</button>
      </div>`,
      onOpen: root => {
        const btn = root.querySelector('#share-signin-btn');
        btn.onclick = async () => {
          btn.disabled = true;
          try {
            await signIn();
            if (SYNC.user) shareTripSheet(tripId);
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
    body: `<div id="share-box" class="place-detail"><p class="muted">${t('Preparing 10-character invite code…')}</p></div>`,
    onOpen: async root => {
      const box = root.querySelector('#share-box');
      const renderShareBox = async () => {
        const tr = getTrip(tripId);
        const { code, members, maxMembers, joinLocked, shareMode, isOwner } = await enableShareForTrip(tripId);
        const prettyCode = formatShareCode(code);
        const link = `${location.origin}${location.pathname}#/join/${prettyCode}`;
        const modeDesc = m => t(m === 'view'
          ? 'Viewers receive live itinerary & approved expense updates (read-only).'
          : 'Members can co-edit itinerary stops; expense changes require Owner approval.');
        const capTxt = zh ? `名額 ${members} / ${maxMembers} 人` : `${members} / ${maxMembers} member slots`;

        box.innerHTML = `
          <p id="share-desc" class="hint">${esc(modeDesc(shareMode))}</p>
          <div class="exp-share-code-card">
            <div>
              <small>${zh ? '10 位安全邀請碼' : '10-character invite code'}</small>
              <strong class="exp-code-mono">${esc(prettyCode)}</strong>
              <small>${esc(capTxt)}${joinLocked ? ` · ${zh ? '已鎖定加入' : 'Joins locked'}` : ''}</small>
            </div>
            <div class="exp-code-actions">
              <button type="button" id="copy-code">${t('Copy code')}</button>
              ${isOwner ? `<button type="button" class="text-btn" id="rotate-code">${zh ? '重設分享碼' : 'Rotate'}</button>` : ''}
            </div>
          </div>

          <div class="pair exp-keep-2col">
            <button type="button" class="primary" id="copy-link">${t('Copy invite link')}</button>
            <button type="button" id="gmail-invite">${zh ? 'Gmail 邀請' : 'Gmail invite'}</button>
          </div>
          <button type="button" id="wa-invite" class="wide">${zh ? 'WhatsApp 傳送邀請連結' : 'Send invite via WhatsApp'}</button>

          ${isOwner ? `
            <div class="split exp-gov-box">
              <label>${t('Access level')}
                <select id="share-mode">
                  <option value="edit" ${shareMode !== 'view' ? 'selected' : ''}>${zh ? '協作編輯（開支須經建立者批核）' : 'Co-edit (Expenses need Owner approval)'}</option>
                  <option value="view" ${shareMode === 'view' ? 'selected' : ''}>${t('Read only (view only)')}</option>
                </select>
              </label>
              <div class="exp-cap-row">
                <div>
                  <strong>${zh ? '旅程人數上限' : 'Member cap'}</strong>
                  <small class="muted">${zh ? '包含 Gmail 成員及離線同行親友' : 'Counts Gmail members & offline guests'}</small>
                </div>
                <div class="exp-stepper">
                  <button type="button" id="share-cap-dec" ${maxMembers <= Math.max(2, tr.members.length) ? 'disabled' : ''}>−</button>
                  <b id="share-cap-val">${tr.members.length} / ${maxMembers}</b>
                  <button type="button" id="share-cap-inc" ${maxMembers >= 20 ? 'disabled' : ''}>+</button>
                </div>
              </div>
              <label class="exp-toggle-row">
                <span>${zh ? '鎖定邀請連結（暫停新成員加入）' : 'Lock new joins via invite link'}</span>
                <input type="checkbox" id="share-lock-join" ${joinLocked ? 'checked' : ''}>
              </label>
              <button type="button" class="text-btn" id="open-members-gov">${zh ? '管理 Gmail 成員名單與白名單 →' : 'Manage Gmail roster & whitelist →'}</button>
            </div>
          ` : `<p class="hint"><strong>${t('Access level')}:</strong> ${esc(modeDesc(shareMode))}</p>`}`;

        const inviteBody = zh
          ? `邀請你加入旅程「${L(tr, 'name')}」！\n10 位邀請碼：${prettyCode}\n直接開啟連結：${link}`
          : `Join my trip "${L(tr, 'name')}" on Trip Companion!\n10-character code: ${prettyCode}\nDirect link: ${link}`;

        box.querySelector('#copy-code').onclick = () => navigator.clipboard?.writeText(prettyCode).then(() => toast('Code copied'));
        box.querySelector('#copy-link').onclick = () => navigator.clipboard?.writeText(link).then(() => toast('Invite link copied'));
        box.querySelector('#gmail-invite').onclick = () => composeExternalMessage('gmail', {
          subject: zh ? `旅程邀請：${L(tr, 'name')}` : `Trip invite: ${L(tr, 'name')}`,
          body: inviteBody
        });
        box.querySelector('#wa-invite').onclick = () => composeExternalMessage('whatsapp', { body: inviteBody });

        if (isOwner) {
          box.querySelector('#share-mode').onchange = async ev => {
            try {
              await setShareSettings(tripId, { shareMode: ev.target.value });
              toast(ev.target.value === 'view' ? 'Access: Read only' : 'Access: Read & Write');
              renderShareBox();
            } catch (err) { toast(err.message); }
          };
          box.querySelector('#share-cap-dec').onclick = async () => {
            await setShareSettings(tripId, { maxMembers: maxMembers - 1 });
            renderShareBox();
          };
          box.querySelector('#share-cap-inc').onclick = async () => {
            await setShareSettings(tripId, { maxMembers: maxMembers + 1 });
            renderShareBox();
          };
          box.querySelector('#share-lock-join').onchange = async ev => {
            await setShareSettings(tripId, { joinLocked: ev.target.checked });
            toast(ev.target.checked ? (zh ? '已鎖定新成員加入' : 'New joins locked') : (zh ? '已開放邀請加入' : 'Joins unlocked'));
            renderShareBox();
          };
          box.querySelector('#rotate-code').onclick = async () => {
            if (!confirm(zh ? '重設 10 位分享碼後，舊連結將立即失效。確定繼續？' : 'Rotate the 10-character code? Anyone with the old link will no longer be able to join.')) return;
            await rotateShareCode(tripId);
            toast(zh ? '已產生全新 10 位分享碼' : 'New 10-character code generated');
            renderShareBox();
          };
          box.querySelector('#open-members-gov').onclick = () => {
            if (typeof window.membersSheet === 'function') window.membersSheet();
          };
        }
      };

      try {
        await renderShareBox();
      } catch (e) {
        box.innerHTML = `<p class="negative">${esc(t(e.message || 'Could not share trip. Check Firestore rules.'))}</p>`;
      }
    }
  });
}

function promptSlotClaimSheet(code, tripPreview, unlinked) {
  const zh = typeof language !== 'undefined' && language === 'zh';
  const email = String(SYNC.user?.email || '');
  const canAddNew = tripPreview.members.length < (tripPreview.maxMembers || 6);
  openSheet({
    title: zh ? '綁定你的 Gmail 成員身份' : 'Link your Gmail to a member slot',
    submit: null,
    body: `<div class="place-detail">
      <p class="hint">${zh
        ? `你正以 ${email} 加入「${L(tripPreview, 'name')}」。請選擇你在分帳名單中的對應成員，避免重複計算：`
        : `Joining "${L(tripPreview, 'name')}" as ${email}. Claim your existing member name so prior expense splits map to you:`}</p>
      <div class="menu">
        ${unlinked.map(m => `<button type="button" data-claim="${esc(m.id)}"><strong>${esc(m.name)}</strong><span class="chev-r">›</span></button>`).join('')}
        ${canAddNew ? `<button type="button" class="primary" data-claim="__new__">${zh ? '+ 以新成員身份加入' : '+ Join as a brand-new member'}</button>` : ''}
      </div>
    </div>`,
    onOpen: root => {
      root.onclick = async ev => {
        const b = ev.target.closest('[data-claim]');
        if (!b) return;
        b.disabled = true;
        try {
          const res = await joinSharedTrip(code, b.dataset.claim);
          if (res.trip) {
            closeSheet();
            toast(res.trip.shareMode === 'view' ? 'Joined shared trip (Read only)' : 'Joined shared trip');
            go(`#/trip/${res.trip.id}/expenses`);
          }
        } catch (err) {
          b.disabled = false;
          sheetError(err.message || 'Could not join trip.');
        }
      };
    }
  });
}

function joinSharedTripSheet(prefill = '') {
  const zh = typeof language !== 'undefined' && language === 'zh';
  if (!SYNC.user) { toast('Sign in with Google first.'); return; }
  openSheet({
    title: t('Join shared trip'), submit: t('Join'),
    body: `<label>${t('Share code or invite link')}
        <input name="code" required maxlength="160" autocomplete="off" autocapitalize="characters" value="${esc(formatShareCode(extractShareCode(prefill)) || prefill)}" placeholder="K7M9P-2X4Q8">
      </label>
      <p class="hint">${zh ? '請輸入建立者提供的 10 位邀請碼（如 K7M9P-2X4Q8），或直接貼上邀請連結。' : 'Enter the 10-character invite code (e.g. K7M9P-2X4Q8) or paste the full invite link from the trip owner.'}</p>`,
    onOpen: root => root.querySelector('[name=code]').focus(),
    onSubmit: async f => {
      try {
        const res = await joinSharedTrip(f.get('code'));
        if (res.needsSlotClaim) {
          promptSlotClaimSheet(res.code, res.tripPreview, res.unlinked);
          return;
        }
        const tr = res.trip;
        closeSheet();
        toast(tr.shareMode === 'view' ? 'Joined shared trip (Read only)' : 'Joined shared trip');
        go(`#/trip/${tr.id}/map`);
      } catch (e) {
        sheetError(e.message || 'Could not join trip.');
      }
    }
  });
}

/* ---------- Collaborator Activity & Change Feed Sheet (Header Bell 🔔) ---------- */
function openActivitySheet(tripId) {
  const tr = getTrip(tripId) || (typeof trip === 'function' ? trip() : null);
  if (!tr) return;
  const zh = typeof language !== 'undefined' && language === 'zh';
  markActivitySeen(tr.id);
  const pendingExp = (tr.expenses || []).filter(e => e.status === 'pending' || e.status === 'pending_edit' || e.status === 'pending_delete');
  const pendingSet = (tr.settlements || []).filter(s => s.status === 'pending');
  const items = tr.activity || [];
  const relTime = ts => {
    const mins = Math.max(0, Math.round((Date.now() - (ts || 0)) / 60000));
    if (mins < 1) return zh ? '剛剛' : 'just now';
    if (mins < 60) return `${mins}m`;
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return `${hrs}h`;
    return `${Math.round(hrs / 24)}d`;
  };

  openSheet({
    title: zh ? '協作動態與變更紀錄' : 'Activity & collaborator changes',
    submit: null,
    body: `<div class="place-detail">
      ${(pendingExp.length || pendingSet.length) ? `
        <div class="exp-pending-banner">
          <span>${zh
            ? `有 ${pendingExp.length + pendingSet.length} 項開支／找數變更等待批核`
            : `${pendingExp.length + pendingSet.length} expense/settlement item(s) awaiting Owner approval`}</span>
          <button type="button" class="primary" id="act-jump-exp">${zh ? '前往批核' : 'Review'}</button>
        </div>` : ''}
      ${items.length ? `<ul class="exp-act-list">${items.map(a => `
        <li>
          <div class="exp-act-main">
            <strong>${esc(zh ? (a.zh || a.en) : a.en)}</strong>
            <small>${esc(a.actorEmail || a.actorName || '')}</small>
          </div>
          <time class="exp-act-time">${esc(relTime(a.at))}</time>
        </li>`).join('')}</ul>`
        : `<p class="muted">${zh ? '暫無協作變更紀錄。當成員加入、編輯行程或提交開支時，會在此即時顯示。' : 'No collaborator changes yet. Joins, itinerary edits, and expense submissions appear here.'}</p>`}
    </div>`,
    onOpen: root => {
      root.querySelector('#act-jump-exp')?.addEventListener('click', () => {
        closeSheet();
        go(`#/trip/${tr.id}/expenses`);
      });
    }
  });
}

function checkPendingJoinHash() {
  const m = /^#\/join\/([A-Za-z0-9-]{6,15})$/.exec(location.hash || '');
  if (m && SYNC.user) {
    const code = extractShareCode(m[1]);
    location.hash = '#/';
    setTimeout(() => joinSharedTripSheet(code), 150);
  }
}

async function syncInit() {
  if (!syncEnabled()) return;
  db.trips.forEach(tr => { SYNC.hashes[tr.id] = tripHash(tr); });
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
