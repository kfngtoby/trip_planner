// Single unified Light + Dark Mode iOS 18 stylesheet (replaces 8 legacy cascade layers)
import './ui/app-ios.css';

// Core location consistency, GPS geo-engine, native iOS bridges, vault & monetization (loaded before legacy DOMContentLoaded boot)
import './location/pin-sync.js';
import './location/geo-engine.js';
import './ios/capacitor-bridge.js';
import './ios/apple-vision-ocr.js';
import './ios/storekit-bridge.js';
import './ios/dynamic-island.js';
import './monetization/entitlements.js';
import './vault/trip-vault.js';

// Core + consolidated patches bundled in deterministic dependency order
import '@legacy-app';

// Modern ES-module Expense & Receipt Cognition bridge
import './expense/expense-bridge.js';

// iPhone 15+ Dynamic Island Live Pill, Unified One-Handed Gestures, Trip Pro Paywall & Private Vault UI
import './ui/dynamic-island-pill.js';
import './ui/one-handed-gestures.js';
import './ui/pro-paywall.js';
import './vault/vault-ui.js';

// Purge legacy pre-Workbox app caches (trips-v*) and unvalidated v1 tile/CDN caches on boot
// so returning devices immediately receive the updated showcase bundle and clean map tiles.
if (typeof window !== 'undefined' && 'caches' in window && typeof window.caches?.keys === 'function') {
  window.caches.keys()
    .then((keys) => Promise.all(
      keys
        .filter((k) => k.startsWith('trips-v') || k === 'tiles-gl-v1' || k === 'cdn-libs-v1')
        .map((k) => window.caches.delete(k))
    ))
    .catch(() => {});
}

// Automatically pick up updated PWA builds on iOS standalone & desktop without getting stuck on stale shells.
if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof navigator.serviceWorker?.addEventListener === 'function') {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let swReloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || swReloading) return;
    try {
      const last = Number(sessionStorage.getItem('tp_sw_reloaded_at') || 0);
      if (Date.now() - last < 10000) return;
      sessionStorage.setItem('tp_sw_reloaded_at', String(Date.now()));
    } catch {}
    swReloading = true;
    window.location.reload();
  });

  let lastSwCheckAt = Date.now();
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastSwCheckAt < 60000) return;
      lastSwCheckAt = Date.now();
      navigator.serviceWorker.getRegistration?.().then((reg) => reg?.update?.()).catch(() => {});
    });
  }
}
