// Async IndexedDB receipt storage (blobs + 96px thumbnails) with URL lifecycle management.
const DB_NAME = 'trip_receipts_v1';
const STORE = 'receipts';
const liveUrls = new Map();

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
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
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteReceiptBlob(id) {
  revokeReceiptUrl(id);
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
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

export function revokeAllReceiptUrls() {
  for (const url of liveUrls.values()) URL.revokeObjectURL(url);
  liveUrls.clear();
}
