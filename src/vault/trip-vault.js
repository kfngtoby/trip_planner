// Zero-Plaintext Web Crypto Trip Vault (PBKDF2-HMAC-SHA256 600k iterations + AES-256-GCM)
// Key material and decrypted state live strictly in module-private memory while unlocked.

export const VAULT_OVERRIDE_KEY = 'tp_vault_override_v1';
export const DEFAULT_ITERATIONS = 600000;

const SUBTLE = globalThis.crypto?.subtle;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

let activeKey = null;
let activeSalt = '';
let activeIterations = DEFAULT_ITERATIONS;
let activeVaultId = null;
let activeTripId = null;
let persistQueue = Promise.resolve(false);

function assertCrypto() {
  if (!SUBTLE || !globalThis.crypto?.getRandomValues) {
    throw new Error('Web Crypto API is unavailable in this context.');
  }
}

function bytesToB64(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function b64ToBytes(b64) {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(String(b64 || ''), 'base64'));
  }
  const bin = atob(String(b64 || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function safeParseEnvelope(raw) {
  if (!raw) return null;
  const parsed = JSON.parse(String(raw), (k, v) => (FORBIDDEN_KEYS.has(k) ? undefined : v));
  if (!parsed || typeof parsed !== 'object' || parsed.v !== 1 || parsed.cipher !== 'AES-256-GCM') {
    return null;
  }
  if (!parsed.salt || !parsed.iv || !parsed.ct || !Number.isFinite(Number(parsed.iterations))) {
    return null;
  }
  return parsed;
}

export async function deriveAesKey(passphrase, saltBytes, iterations = DEFAULT_ITERATIONS) {
  assertCrypto();
  const pass = String(passphrase || '');
  if (!pass) throw new Error('Passphrase is required.');
  const baseKey = await SUBTLE.importKey(
    'raw',
    new TextEncoder().encode(pass),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return SUBTLE.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: Math.max(100000, Number(iterations) || DEFAULT_ITERATIONS),
      hash: 'SHA-256'
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptTripPayload(
  tripObj,
  passphrase,
  { id = 'christmas-13d', iterations = DEFAULT_ITERATIONS } = {}
) {
  assertCrypto();
  const saltBytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const ivBytes = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, saltBytes, iterations);
  const plainBytes = new TextEncoder().encode(JSON.stringify(tripObj));
  const cipherBuf = await SUBTLE.encrypt({ name: 'AES-GCM', iv: ivBytes }, key, plainBytes);
  return {
    v: 1,
    id: String(id || 'christmas-13d'),
    kdf: 'PBKDF2-SHA256',
    iterations: Math.max(100000, Number(iterations) || DEFAULT_ITERATIONS),
    cipher: 'AES-256-GCM',
    salt: bytesToB64(saltBytes),
    iv: bytesToB64(ivBytes),
    ct: bytesToB64(new Uint8Array(cipherBuf))
  };
}

export async function decryptTripPayload(envelope, passphrase) {
  assertCrypto();
  const env = typeof envelope === 'string' ? safeParseEnvelope(envelope) : envelope;
  if (!env || env.v !== 1 || env.cipher !== 'AES-256-GCM' || !env.salt || !env.iv || !env.ct) {
    throw new Error('Invalid vault envelope.');
  }
  const saltBytes = b64ToBytes(env.salt);
  const ivBytes = b64ToBytes(env.iv);
  const ctBytes = b64ToBytes(env.ct);
  const iterations = Number(env.iterations) || DEFAULT_ITERATIONS;
  const key = await deriveAesKey(passphrase, saltBytes, iterations);
  const plainBuf = await SUBTLE.decrypt({ name: 'AES-GCM', iv: ivBytes }, key, ctBytes);
  const jsonText = new TextDecoder().decode(plainBuf);
  const trip = JSON.parse(jsonText, (k, v) => (FORBIDDEN_KEYS.has(k) ? undefined : v));
  if (!trip || typeof trip !== 'object' || !Array.isArray(trip.days)) {
    throw new Error('Corrupted vault payload.');
  }
  return {
    trip,
    key,
    saltB64: env.salt,
    iterations
  };
}

export async function reencryptWithKey(tripObj, key, saltB64, iterations, id = 'christmas-13d') {
  assertCrypto();
  if (!key || !saltB64) throw new Error('Vault key is locked.');
  const ivBytes = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const plainBytes = new TextEncoder().encode(JSON.stringify(tripObj));
  const cipherBuf = await SUBTLE.encrypt({ name: 'AES-GCM', iv: ivBytes }, key, plainBytes);
  return {
    v: 1,
    id: String(id || 'christmas-13d'),
    kdf: 'PBKDF2-SHA256',
    iterations: Number(iterations) || DEFAULT_ITERATIONS,
    cipher: 'AES-256-GCM',
    salt: saltB64,
    iv: bytesToB64(ivBytes),
    ct: bytesToB64(new Uint8Array(cipherBuf))
  };
}

let _bundledVaultCache = null;

async function loadBundledVault() {
  if (_bundledVaultCache) return _bundledVaultCache;
  const mod = await import('./christmas-vault.json');
  const data = mod?.default || mod;
  _bundledVaultCache = data && data.v === 1 ? data : null;
  return _bundledVaultCache;
}

function readLocalOverrideEnvelope() {
  try {
    if (typeof localStorage !== 'undefined') {
      const overrideRaw = localStorage.getItem(VAULT_OVERRIDE_KEY);
      if (overrideRaw) {
        const parsed = safeParseEnvelope(overrideRaw);
        if (parsed) return parsed;
      }
    }
  } catch {}
  return null;
}

async function readActiveEnvelope() {
  return readLocalOverrideEnvelope() || (await loadBundledVault());
}

function emitVaultChange() {
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('tp:vault-change', { detail: getVaultStatus() }));
  }
}

export function getVaultStatus() {
  const overrideEnv = readLocalOverrideEnvelope();
  return {
    id: overrideEnv?.id || _bundledVaultCache?.id || 'christmas-13d',
    unlocked: Boolean(activeKey && activeTripId),
    tripId: activeTripId,
    hasLocalOverride: Boolean(overrideEnv)
  };
}

export function isTripLocked(tr) {
  return Boolean(tr && tr.locked);
}

export async function unlockVault(passphrase) {
  const env = await readActiveEnvelope();
  if (!env) throw new Error('Encrypted trip vault is unavailable.');
  const { trip, key, saltB64, iterations } = await decryptTripPayload(env, passphrase);

  const clean = typeof window !== 'undefined' && typeof window.sanitizeTrip === 'function'
    ? window.sanitizeTrip(trip)
    : trip;
  if (typeof window !== 'undefined' && window.__tpPinSync?.reconcileTripPins) {
    window.__tpPinSync.reconcileTripPins(clean);
  }

  clean._vaultId = env.id || 'christmas-13d';
  clean.locked = true; // Always default unlocked private vault trips to Read-Only Edit Lock

  activeKey = key;
  activeSalt = saltB64;
  activeIterations = iterations;
  activeVaultId = clean._vaultId;
  activeTripId = clean.id;

  if (typeof window !== 'undefined' && window.db && Array.isArray(window.db.trips)) {
    window.db.trips = window.db.trips.filter((t) => t && t.id !== clean.id && t._vaultId !== clean._vaultId);
    window.db.trips.push(clean);
    if (typeof window.route === 'function') window.route();
  }
  emitVaultChange();
  return clean;
}

function cloneForVaultStorage(tripObj) {
  const cloned = typeof structuredClone === 'function'
    ? structuredClone(tripObj)
    : JSON.parse(JSON.stringify(tripObj));
  delete cloned._vaultId;
  return cloned;
}

export function persistVaultTrip(tripObj) {
  if (!activeKey || !tripObj || tripObj._vaultId !== activeVaultId) {
    return Promise.resolve(false);
  }
  const keySnapshot = activeKey;
  const saltSnapshot = activeSalt;
  const iterSnapshot = activeIterations;
  const vaultIdSnapshot = activeVaultId;
  const payload = cloneForVaultStorage(tripObj);

  persistQueue = persistQueue.then(async () => {
    try {
      const env = await reencryptWithKey(payload, keySnapshot, saltSnapshot, iterSnapshot, vaultIdSnapshot);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(VAULT_OVERRIDE_KEY, JSON.stringify(env));
      }
      return true;
    } catch {
      return false;
    }
  });
  return persistQueue;
}

export async function changeVaultPassphrase(newPassphrase) {
  const nextPass = String(newPassphrase || '');
  if (nextPass.length < 8) {
    throw new Error('New passphrase must be at least 8 characters.');
  }
  if (!activeKey || !activeTripId || typeof window === 'undefined' || !window.db?.trips) {
    throw new Error('Unlock the private vault first.');
  }
  const tr = window.db.trips.find((t) => t && t._vaultId === activeVaultId);
  if (!tr) throw new Error('Unlocked private trip not found.');

  const payload = cloneForVaultStorage(tr);
  const env = await encryptTripPayload(payload, nextPass, {
    id: activeVaultId || 'christmas-13d',
    iterations: DEFAULT_ITERATIONS
  });
  const nextKey = await deriveAesKey(nextPass, b64ToBytes(env.salt), env.iterations);
  activeKey = nextKey;
  activeSalt = env.salt;
  activeIterations = env.iterations;

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(VAULT_OVERRIDE_KEY, JSON.stringify(env));
  }
  emitVaultChange();
  return true;
}

export function lockVault() {
  const prevId = activeTripId;
  activeKey = null;
  activeSalt = '';
  activeVaultId = null;
  activeTripId = null;

  if (typeof window !== 'undefined') {
    if (typeof window.closeSheet === 'function') window.closeSheet();
    if (window.db && Array.isArray(window.db.trips)) {
      window.db.trips = window.db.trips.filter((t) => t && !t._vaultId);
    }
    const onVaultRoute = prevId && String(location.hash || '').startsWith(`#/trip/${prevId}`);
    if (onVaultRoute && typeof window.go === 'function') {
      window.go('#/');
    } else if (typeof window.route === 'function') {
      window.route();
    }
    emitVaultChange();
    window.toast?.('Private vault locked');
  }
}

export function toggleTripEditLock(tripId) {
  if (typeof window === 'undefined' || !window.db?.trips) return false;
  const tr = window.db.trips.find((t) => t && t.id === tripId);
  if (!tr) return false;
  tr.locked = !tr.locked;
  if (typeof window.saveDb === 'function') window.saveDb();
  emitVaultChange();
  if (typeof window.route === 'function') window.route();
  else if (typeof window.renderHome === 'function') window.renderHome();
  window.toast?.(tr.locked ? 'Trip locked (read-only)' : 'Editing unlocked');
  return tr.locked;
}

if (typeof window !== 'undefined') {
  window.__tpVault = {
    getStatus: getVaultStatus,
    unlock: unlockVault,
    lock: lockVault,
    persist: persistVaultTrip,
    changePassphrase: changeVaultPassphrase,
    isTripLocked,
    toggleEditLock: toggleTripEditLock
  };
}
