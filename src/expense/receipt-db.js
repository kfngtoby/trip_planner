// Async IndexedDB receipt storage (blobs + 96px thumbnails + SHA-256 cognition cache) with pooled connection & URL lifecycle management.
const DB_NAME = 'trip_receipts_v1';
const DB_VERSION = 2;
const STORE = 'receipts';
const CACHE_STORE = 'cognitionCache';
const liveUrls = new Map();
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(CACHE_STORE)) {
        db.createObjectStore(CACHE_STORE, { keyPath: 'hash' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => { dbPromise = null; };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

export async function requestPersistentStorage() {
  try {
    if (navigator.storage?.persist) await navigator.storage.persist();
  } catch { /* ignore on unsupported browsers */ }
}

export async function saveReceiptBlob(id, fullBlob, thumbBlob, meta = {}) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ id, fullBlob, thumbBlob, meta, savedAt: Date.now() });
    tx.oncomplete = () => resolve(id);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getReceiptRecord(id) {
  if (!id) return null;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteReceiptBlob(id) {
  if (!id) return;
  revokeReceiptUrl(`thumb:${id}`);
  revokeReceiptUrl(`full:${id}`);
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCachedCognition(hash) {
  if (!hash) return null;
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction(CACHE_STORE, 'readonly');
    const req = tx.objectStore(CACHE_STORE).get(hash);
    req.onsuccess = () => resolve(req.result?.receipt || null);
    req.onerror = () => resolve(null);
  });
}

export async function setCachedCognition(hash, receipt) {
  if (!hash || !receipt) return;
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction(CACHE_STORE, 'readwrite');
    tx.objectStore(CACHE_STORE).put({ hash, receipt, cachedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export function createManagedUrl(key, blob) {
  revokeReceiptUrl(key);
  const url = URL.createObjectURL(blob);
  liveUrls.set(key, url);
  return url;
}

export function revokeReceiptUrl(key) {
  const old = liveUrls.get(key);
  if (old) {
    URL.revokeObjectURL(old);
    liveUrls.delete(key);
  }
}

export function revokeReceiptScope(prefix) {
  for (const [key, url] of liveUrls.entries()) {
    if (key.startsWith(prefix)) {
      URL.revokeObjectURL(url);
      liveUrls.delete(key);
    }
  }
}

export function revokeAllReceiptUrls() {
  for (const url of liveUrls.values()) URL.revokeObjectURL(url);
  liveUrls.clear();
}
