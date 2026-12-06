// Edge Vision client with Free-tier quota meter (3/day, 10/month) and offline queue.
const QUOTA_KEY = 'tp_vision_quota_v1';
const DEVICE_KEY = 'tp_device_id_v1';
const DAY_LIMIT = 3;
const MONTH_LIMIT = 10;

// Live hardened Workers AI endpoint (Cloudflare, native AI binding — no API keys, HK-compatible).
export const VISION_WORKER_URL = 'https://trip-planner.holygoldenguard.workers.dev';

function getDeviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2));
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

export function getQuotaStatus() {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const month = now.toISOString().slice(0, 7);
  let state = { day, dayUsed: 0, month, monthUsed: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(QUOTA_KEY) || '{}');
    if (saved.day === day) state.dayUsed = Number(saved.dayUsed) || 0;
    if (saved.month === month) state.monthUsed = Number(saved.monthUsed) || 0;
  } catch { /* reset corrupted quota */ }
  return { ...state, dayLimit: DAY_LIMIT, monthLimit: MONTH_LIMIT, allowed: state.dayUsed < DAY_LIMIT && state.monthUsed < MONTH_LIMIT };
}

function recordQuotaUse() {
  const q = getQuotaStatus();
  localStorage.setItem(QUOTA_KEY, JSON.stringify({
    day: q.day, dayUsed: q.dayUsed + 1, month: q.month, monthUsed: q.monthUsed + 1
  }));
}

async function blobToBase64(blob) {
  const buf = await blob.arrayBuffer();
  let bin = '';
  const bytes = new Uint8Array(buf);
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export async function scanReceiptWithEdge(blob, endpointUrl = VISION_WORKER_URL, proToken = '') {
  if (!navigator.onLine) return { ok: false, offline: true, error: 'Saved locally — will scan when online.' };
  const q = getQuotaStatus();
  if (!proToken && !q.allowed) {
    return { ok: false, limitReached: true, error: `Free AI scan limit reached (${DAY_LIMIT}/day, ${MONTH_LIMIT}/month).` };
  }
  const imageBase64 = await blobToBase64(blob);
  const res = await fetch(endpointUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Device-Id': getDeviceId(),
      ...(proToken ? { 'X-Pro-Token': proToken } : {})
    },
    body: JSON.stringify({ mimeType: blob.type || 'image/webp', imageBase64 })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, status: res.status, error: data.error || 'Scan failed' };
  if (!proToken) recordQuotaUse();
  return { ok: true, receipt: data.receipt };
}
