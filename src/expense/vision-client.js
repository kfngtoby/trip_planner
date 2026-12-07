// Edge Vision client with Free-tier quota meter (3/day, 10/month), FileReader base64,
// 8.5s AbortController timeout, externalized Worker URL (VITE_WORKER_URL), and Bearer JWT Pro auth.
const QUOTA_KEY = 'tp_vision_quota_v1';
const DEVICE_KEY = 'tp_device_id_v1';
const DAY_LIMIT = 3;
const MONTH_LIMIT = 10;

function resolveWorkerUrl() {
  try {
    const envUrl = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_WORKER_URL : '';
    const clean = String(envUrl || '').trim().replace(/\/+$/, '');
    if (clean && /^https?:\/\//i.test(clean)) return clean;
  } catch {}
  return '';
}

export const VISION_WORKER_URL = resolveWorkerUrl();

function getDeviceId() {
  try {
    if (typeof localStorage === 'undefined') return 'device-ephemeral';
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : String(Date.now()) + Math.random().toString(36).slice(2);
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return 'device-ephemeral';
  }
}

export function getQuotaStatus() {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const month = now.toISOString().slice(0, 7);
  let state = { day, dayUsed: 0, month, monthUsed: 0 };
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = JSON.parse(localStorage.getItem(QUOTA_KEY) || '{}');
      if (saved.day === day) state.dayUsed = Number(saved.dayUsed) || 0;
      if (saved.month === month) state.monthUsed = Number(saved.monthUsed) || 0;
    }
  } catch { /* reset corrupted quota */ }
  return {
    ...state,
    dayLimit: DAY_LIMIT,
    monthLimit: MONTH_LIMIT,
    allowed: state.dayUsed < DAY_LIMIT && state.monthUsed < MONTH_LIMIT
  };
}

function recordQuotaUse() {
  try {
    if (typeof localStorage === 'undefined') return;
    const q = getQuotaStatus();
    localStorage.setItem(QUOTA_KEY, JSON.stringify({
      day: q.day,
      dayUsed: q.dayUsed + 1,
      month: q.month,
      monthUsed: q.monthUsed + 1
    }));
  } catch {}
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(reader.error || new Error('Base64 encoding failed'));
    reader.readAsDataURL(blob);
  });
}

export async function scanReceiptWithEdge(blob, endpointUrl = VISION_WORKER_URL, proToken = '') {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, offline: true, error: 'Saved locally — offline OCR active.' };
  }
  const base = String(endpointUrl || VISION_WORKER_URL || '').trim().replace(/\/+$/, '');
  if (!base || !/^https?:\/\//i.test(base)) {
    return { ok: false, unconfigured: true, error: 'Edge AI endpoint not configured — saved locally for on-device OCR.' };
  }

  const entToken = proToken || (typeof window !== 'undefined' ? window.__tpEntitlements?.getEntitlement?.()?.token || '' : '');
  const q = getQuotaStatus();
  if (!entToken && !q.allowed) {
    return {
      ok: false,
      limitReached: true,
      error: `Free AI scan limit reached (${DAY_LIMIT}/day, ${MONTH_LIMIT}/month). Upgrade to Pro for unlimited scans.`
    };
  }

  const imageBase64 = await blobToBase64(blob);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8500);
  try {
    const scanUrl = base.endsWith('/api/receipt/scan') ? base : `${base}/api/receipt/scan`;
    const res = await fetch(scanUrl, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Id': getDeviceId(),
        ...(entToken ? { 'Authorization': `Bearer ${entToken}` } : {})
      },
      body: JSON.stringify({ mimeType: blob.type || 'image/webp', imageBase64 })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, status: res.status, limitReached: res.status === 429, error: data.error || 'Scan failed' };
    }
    if (!entToken) recordQuotaUse();
    return { ok: true, receipt: data.receipt, tier: data.tier || 'free' };
  } catch (err) {
    const timedOut = err?.name === 'AbortError';
    return {
      ok: false,
      timeout: timedOut,
      error: timedOut ? 'Edge AI timed out — using local OCR.' : 'Network unavailable — using local OCR.'
    };
  } finally {
    clearTimeout(timer);
  }
}
