/* PWA Web Share Target + Native iOS Share Extension Intake Bridge */

import { isNativeIOS, getNativePlugin } from './capacitor-bridge.js';

function getSharePlugin() {
  if (!isNativeIOS()) return null;
  return getNativePlugin('TripShareIntake');
}

function getAppPlugin() {
  if (!isNativeIOS()) return null;
  return getNativePlugin('App');
}

function buildCombinedShareText({ title = '', text = '', url = '' } = {}) {
  const parts = [];
  const t = String(title || '').trim();
  const body = String(text || '').trim();
  const link = String(url || '').trim();
  if (t && !body.includes(t)) parts.push(t);
  if (body) parts.push(body);
  if (link && !body.includes(link)) parts.push(link);
  return parts.join('\n').trim().slice(0, 2500);
}

function openSharedPlaceIntake(combinedText) {
  if (!combinedText || typeof window === 'undefined') return;
  let attempts = 0;
  const tryOpen = () => {
    attempts += 1;
    const ready = typeof window.simpleAdd === 'function' && typeof window.trip === 'function';
    if (!ready) {
      if (attempts < 25) setTimeout(tryOpen, 150);
      return;
    }
    let tr = window.trip();
    if (!tr) {
      const firstTrip = window.db?.trips?.[0];
      if (firstTrip && typeof window.go === 'function') {
        window.go(`/trip/${firstTrip.id}/map`);
        if (attempts < 25) setTimeout(() => openSharedPlaceIntake(combinedText), 180);
        return;
      }
      return;
    }
    if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) {
      return;
    }
    window.simpleAdd('quick', combinedText);
  };
  tryOpen();
}

function checkWebShareTargetParams() {
  if (typeof window === 'undefined' || !window.location?.search) return;
  try {
    const params = new URLSearchParams(window.location.search);
    const title = params.get('title') || '';
    const text = params.get('text') || '';
    const url = params.get('url') || '';
    if (!title && !text && !url) return;
    const combined = buildCombinedShareText({ title, text, url });
    params.delete('title');
    params.delete('text');
    params.delete('url');
    const qs = params.toString();
    const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash || ''}`;
    window.history.replaceState(null, '', cleanUrl);
    if (combined) openSharedPlaceIntake(combined);
  } catch {}
}

async function checkNativePendingShare() {
  const plugin = getSharePlugin();
  if (!plugin || typeof plugin.consumePendingShare !== 'function') return;
  try {
    const res = await plugin.consumePendingShare();
    if (!res?.payload) return;
    const parsed = typeof res.payload === 'string' ? JSON.parse(res.payload) : res.payload;
    const combined = buildCombinedShareText(parsed);
    if (combined) openSharedPlaceIntake(combined);
  } catch {}
}

export function initShareIntake() {
  if (typeof window === 'undefined') return;
  const resolveShortUrl = async (rawUrl) => {
    const plugin = getSharePlugin();
    if (!plugin || typeof plugin.resolveShortLink !== 'function') return null;
    try {
      const res = await plugin.resolveShortLink({ url: String(rawUrl || '') });
      return res?.finalUrl ? { finalUrl: res.finalUrl, url: res.finalUrl } : null;
    } catch {
      return null;
    }
  };
  window.__tpShareIntake = { resolveShortUrl };
  window.__tpNativeResolveMapLink = resolveShortUrl;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      checkWebShareTargetParams();
      checkNativePendingShare();
    }, { once: true });
  } else {
    checkWebShareTargetParams();
    checkNativePendingShare();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkNativePendingShare();
    }
  });

  const appPlugin = getAppPlugin();
  appPlugin?.addListener?.('appUrlOpen', () => {
    checkNativePendingShare();
  });
}

initShareIntake();
