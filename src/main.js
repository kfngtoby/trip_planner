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
import './ios/dynamic-island.js';
import './ios/mapkit-search.js';
import './ios/share-intake.js';
import './monetization/entitlements.js';
import './vault/trip-vault.js';

// Core + consolidated patches bundled in deterministic dependency order
import '@legacy-app';
import './shopping/shop-collapse.js';

// Lazy-loaded Expenses + Find Nearby + Excel/CSV IO + Receipt/Photo OCR + Fashion Guide chunks
let _expPromise;
let _ioPromise;
let _ocrPromise;
let _fashionPromise;

if (typeof window !== 'undefined') {
  window.discover = async (tr, dayId, mode = 'shop') => {
    const mod = await import('./location/find-nearby.js');
    return mod.openFindNearby(tr, dayId, mode);
  };

  window.__tpEnsureLegacyExpenses = () => (_expPromise ||= import('@legacy-expenses').then(() => import('./expense/expense-bridge.js')));
  window.__tpEnsureLegacyIo = () => (_ioPromise ||= window.__tpEnsureLegacyExpenses().then(() => import('@legacy-io')));
  window.__tpEnsureLegacyOcr = () => (_ocrPromise ||= import('@legacy-ocr'));
  window.__tpEnsureLegacyFashion = () => (_fashionPromise ||= import('@legacy-fashion'));

  const lazyExp = (fn, guardFirstArg = false) => function lazyExpStub(...args) {
    if (guardFirstArg && typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(args[0])) return;
    return window.__tpEnsureLegacyExpenses().then(() => {
      const impl = window[fn];
      if (typeof impl === 'function' && impl !== lazyExpStub) return impl(...args);
    });
  };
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

  window.renderShoppingTab = async () => {
    const mod = await import('./shopping/shopping-tab.js');
    return mod.renderShoppingTab();
  };
  window.__tpOpenShopFormForDay = async (tr, dayId, onSaved) => {
    const mod = await import('./shopping/shopping-tab.js');
    return mod.openShopItemForm(tr, null, { dayId, onSaved });
  };
  window.__tpOpenShopFormForItem = async (tr, item, onSaved) => {
    const mod = await import('./shopping/shopping-tab.js');
    return mod.openShopItemForm(tr, item, { onSaved });
  };
  window.__tpQuickPhotoForShopItem = async (tr, item, onDone) => {
    const mod = await import('./shopping/shopping-tab.js');
    const zh = typeof window.language !== 'undefined' && window.language === 'zh';
    return mod.quickPickPhotoForItem(tr, item, zh, onDone);
  };
  window.__tpResetShoppingUi = async () => {
    const mod = await import('./shopping/shopping-tab.js');
    return mod.resetShoppingUi();
  };
  window.__tpJumpToShopDay = async (tr, dayId) => {
    const mod = await import('./shopping/shopping-tab.js');
    mod.setShopDayFilter(tr.id, dayId);
    if (typeof window.go === 'function') window.go(`#/trip/${tr.id}/shop`);
  };
  window.__tpOpenStaffCard = async (item, opts) => {
    const mod = await import('./shopping/shopping-tab.js');
    const zh = typeof window.language !== 'undefined' && window.language === 'zh';
    return mod.openStaffCard(item, zh, opts);
  };
  window.openTripEssentialsSheet = async (tr, opts) => {
    const mod = await import('./itinerary/trip-essentials.js');
    return mod.openTripEssentialsSheet(tr, opts);
  };
  window.renderExpensesTab = lazyExp('renderExpensesTab');
  window.expenseForm = lazyExp('expenseForm');
  window.membersSheet = lazyExp('membersSheet');
  window.settleSheet = lazyExp('settleSheet');
  window.__tpOpenSmartExpenseImport = async (tr) => {
    if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
    await window.__tpEnsureLegacyExpenses();
    const mod = await import('./expenses/import-sheet.js');
    return mod.openSmartExpenseImportSheet(tr);
  };
  window.__tpOpenSmartItineraryImport = async (tr) => {
    if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
    await window.__tpEnsureLegacyIo();
    const mod = await import('./itinerary/import-sheet.js');
    return mod.openSmartItineraryImportSheet(tr);
  };
  window.__tpOpenMasterWorkbookImport = async (tr) => {
    if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
    await window.__tpEnsureLegacyIo();
    const mod = await import('./io/master-import-sheet.js');
    return mod.openMasterWorkbookImportSheet(tr);
  };
  window.expImportSheet = (tr) => window.__tpOpenSmartExpenseImport(tr);
  window.csvImportSheet = (tr) => window.__tpOpenSmartItineraryImport(tr);
  window.tripXlsxImportSheet = (tr) => window.__tpOpenMasterWorkbookImport(tr);
  window.xlsxExport = lazyIo('xlsxExport', false);
  window.xlsxTemplateDownload = lazyIo('xlsxTemplateDownload', false);
  window.expXlsxExport = lazyIo('expXlsxExport', false);
  window.expXlsxTemplateDownload = lazyIo('expXlsxTemplateDownload', false);
  window.csvExport = lazyIo('csvExport', false);
  window.initReceiptScan = lazyOcr('initReceiptScan');
  window.wireLocate = lazyOcr('wireLocate');

  // Ensure Clear all entries also clears trip.shopping[] (with deletedIds tombstones for cloud sync)
  if (typeof window.undoToast === 'function') {
    const origUndoToast = window.undoToast;
    window.undoToast = function patchedUndoToast(msg, snap, ...rest) {
      if (msg === 'Cleared all entries') {
        const tr = typeof window.trip === 'function' ? window.trip() : null;
        if (tr) {
          if (Array.isArray(tr.shopping) && tr.shopping.length) {
            if (!tr.deletedIds || typeof tr.deletedIds !== 'object') tr.deletedIds = {};
            const delAt = Date.now();
            tr.shopping.forEach((it) => { if (it?.id) tr.deletedIds[it.id] = delAt; });
          }
          tr.shopping = [];
          tr._clearedEntries = true;
          tr.updatedAt = Date.now();
          if (tr._vaultId && window.__tpVault?.persist) window.__tpVault.persist(tr);
          if (typeof window.saveDb === 'function') window.saveDb();
          window.__tpResetShoppingUi?.();
          if (typeof window.renderShoppingTab === 'function') window.renderShoppingTab();
        }
      }
      return origUndoToast.call(this, msg, snap, ...rest);
    };
  }

  // If initial URL opens directly on Expenses or Shop tab, render once the chunk resolves
  if ((window.location.hash || '').endsWith('/expenses')) {
    window.__tpEnsureLegacyExpenses().then(() => {
      if ((window.location.hash || '').endsWith('/expenses')) window.renderExpensesTab?.();
    });
  } else if ((window.location.hash || '').endsWith('/shop')) {
    window.renderShoppingTab?.();
  }
}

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
