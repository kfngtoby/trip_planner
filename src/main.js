// Single unified Light + Dark Mode iOS 18 stylesheet (replaces 8 legacy cascade layers)
import './ui/app-ios.css';
import './ui/launch-splash.js';

// Core location consistency, GPS geo-engine, native iOS bridges, vault & monetization (loaded before legacy DOMContentLoaded boot)
import './location/pin-sync.js';
import './location/geo-engine.js';
import './location/map-ux-v2.js';
import './ios/capacitor-bridge.js';
import './ios/apple-vision-ocr.js';
import './ios/apple-translation.js';
import './ios/storekit-bridge.js';
import './ios/dynamic-island.js';
import './ios/mapkit-search.js';
import './ios/share-intake.js';
import './monetization/entitlements.js';
import './vault/trip-vault.js';

// Core + consolidated patches bundled in deterministic dependency order
import '@legacy-app';
import './location/winter-shops-patch.js';

// Lazy-loaded Find Nearby + Excel/CSV IO + Receipt/Photo OCR + Fashion Guide chunks
let _ioPromise;
let _ocrPromise;
let _fashionPromise;

if (typeof window !== 'undefined') {
  window.discover = async (tr, dayId, mode = 'shop') => {
    const mod = await import('./location/find-nearby.js');
    return mod.openFindNearby(tr, dayId, mode);
  };

  window.__tpEnsureLegacyIo = () => (_ioPromise ||= import('@legacy-io'));
  window.__tpEnsureLegacyOcr = () => (_ocrPromise ||= import('@legacy-ocr'));
  window.__tpEnsureLegacyFashion = () => (_fashionPromise ||= import('@legacy-fashion'));

  const lazyIo = (fn, guardFirstArg = false) => function lazyIoStub(...args) {
    if (guardFirstArg && typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(args[0])) return;
    return window.__tpEnsureLegacyIo().then(() => {
      const impl = window[fn];
      if (typeof impl === 'function' && impl !== lazyIoStub) return impl(...args);
    });
  };
  const lazyOcr = (fn) => function lazyOcrStub(...args) {
    return window.__tpEnsureLegacyOcr().then(() => {
      const impl = window[fn];
      if (typeof impl === 'function' && impl !== lazyOcrStub) return impl(...args);
    });
  };

  window.csvImportSheet = lazyIo('csvImportSheet', true);
  window.tripXlsxImportSheet = lazyIo('tripXlsxImportSheet', true);
  window.xlsxExport = lazyIo('xlsxExport', false);
  window.xlsxTemplateDownload = lazyIo('xlsxTemplateDownload', false);
  window.expXlsxExport = lazyIo('expXlsxExport', false);
  window.expXlsxTemplateDownload = lazyIo('expXlsxTemplateDownload', false);
  window.csvExport = lazyIo('csvExport', false);
  window.initReceiptScan = lazyOcr('initReceiptScan');
  window.wireLocate = lazyOcr('wireLocate');
}

// Modern ES-module Expense & Receipt Cognition bridge
import './expense/expense-bridge.js';

// iPhone 15+ Dynamic Island Live Pill, Unified One-Handed Gestures & Private Vault UI
import './ui/dynamic-island-pill.js';
import './ui/one-handed-gestures.js';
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
