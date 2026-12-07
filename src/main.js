import '../style.css';
import '../ios.css';
import '../nearby-fixes.css';
import '../disc-map-fix.css';
import './expense/expense-bridge.css';

// iPhone 15+ iOS 18 Design System, Vault & Pro Paywall styles (owned by @ui-designer / vault)
import './ui/ios-design-system.css';
import './ui/pro-paywall.css';
import './vault/vault-ui.css';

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
