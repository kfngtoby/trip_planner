import '../style.css';
import '../ios.css';
import '../nearby-fixes.css';
import '../disc-map-fix.css';
import './expense/expense-bridge.css';

// iPhone 15+ iOS 18 Design System & Pro Paywall styles (owned by @ui-designer)
import './ui/ios-design-system.css';
import './ui/pro-paywall.css';

// Core location consistency, GPS geo-engine, native iOS bridges & monetization (loaded before legacy DOMContentLoaded boot)
import './location/pin-sync.js';
import './location/geo-engine.js';
import './ios/capacitor-bridge.js';
import './ios/apple-vision-ocr.js';
import './ios/storekit-bridge.js';
import './ios/dynamic-island.js';
import './monetization/entitlements.js';

// Core + consolidated patches bundled in deterministic dependency order
import '@legacy-app';

// Modern ES-module Expense & Receipt Cognition bridge
import './expense/expense-bridge.js';

// iPhone 15+ Dynamic Island Live Pill, Unified One-Handed Gestures & Trip Pro Paywall
import './ui/dynamic-island-pill.js';
import './ui/one-handed-gestures.js';
import './ui/pro-paywall.js';
