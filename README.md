# Trip Companion

An **iOS-first, offline-capable travel companion** engineered for iPhone 15 / 15 Pro / 15 Pro Max / 16 Pro — built with **Vite + Workbox PWA**, a **Capacitor + Swift native iOS shell** (Apple Vision OCR, ActivityKit Dynamic Island, StoreKit 2), a **unified MapLibre GL** map engine, and a **hardened Cloudflare Edge Worker**.

Out of the box, first-time visitors land in a curated **4-Day Tokyo & Kyoto Showcase Trip** with verified coordinates, synced day itineraries, and live multi-member group expense balances.

---

## Architecture Overview

```
┌──────────────────────────────────────────────────────────────────────────┐
│                     iPhone 15+ Native Shell / Safari PWA                 │
│  ┌─────────────────────┐  ┌─────────────────────┐  ┌──────────────────┐  │
│  │  src/ui/ (iOS 18)   │  │  src/location/      │  │  src/expense/    │  │
│  │ • Dynamic Island    │  │ • pin-sync.js       │  │ • WebP EXIF-free │  │
│  │   Live Pill         │  │   (Single Source of │  │   compression    │  │
│  │ • One-Handed Swipe  │  │    Truth sync)      │  │ • SHA-256 cache  │  │
│  │   & Thumb-Zone FAB  │  │ • geo-engine.js     │  │ • 3-Stage OCR    │  │
│  │ • Pro Paywall Sheet │  │   (GPS + Prev-Stop  │  │   Cache → Vision │  │
│  └──────────┬──────────┘  │    + Pin Confirm)   │  │   → Edge AI      │  │
│             │             └──────────┬──────────┘  └────────┬─────────┘  │
│  ┌──────────┴────────────────────────┴──────────────────────┴─────────┐  │
│  │  src/ios/ Bridges + src/monetization/entitlements.js               │  │
│  │  • capacitor-bridge.js  • apple-vision-ocr.js  • dynamic-island.js │  │
│  │  • storekit-bridge.js   (graceful Safari/PWA fallbacks)            │  │
│  └──────────────────────────────┬─────────────────────────────────────┘  │
└─────────────────────────────────┼────────────────────────────────────────┘
          Native iOS (Capacitor)  │  HTTPS (Strict CORS + Bearer JWT)
   ┌──────────────────────────────┴──────────────┐
   ▼                                             ▼
┌─────────────────────────────────┐  ┌─────────────────────────────────────┐
│ ios-native/TripCompanionPlugins │  │ Cloudflare Worker (worker/src/)     │
│ • VisionOCRPlugin.swift ($0)    │  │ • POST /api/receipt/scan (WorkersAI)│
│ • TripLiveActivityPlugin.swift  │  │ • POST /api/entitlements/verify     │
│   (ActivityKit Dynamic Island)  │  │   (StoreKit 2 JWS → HMAC-SHA256 JWT)│
│ • StoreKitPlugin.swift          │  │ • GET /api/geo/search (Photon Edge) │
│ • PrivacyInfo.xcprivacy         │  │ • GET /api/geo/nearby (Overpass)    │
└─────────────────────────────────┘  │ • QUOTA_KV (IP-hashed rate limits)  │
                                     └─────────────────────────────────────┘
```

### Core Engineering Pillars

1. **Single-Source-of-Truth Overview ↔ Days Pin Consistency (`src/location/pin-sync.js`)**
   - `day.items[].spotId` is the sole authoritative source for `spot.days[]`.
   - `reconcileTripPins(tr)` executes deterministically on load, save, stop edit/delete/move, and Overview pin edits (`syncOverviewSpotDaysEdit`), eliminating pin drift across views.
2. **GPS-Aware Anticipatory Location Engine & Unified MapLibre GL (`src/location/geo-engine.js`)**
   - One map engine (**MapLibre GL JS** + OpenFreeMap vector tiles) powers both Overview and Find Nearby (zero Leaflet dependencies, zero global `window.fetch` monkey-patches).
   - Ranks place candidates using opt-in live GPS (`requestUserLocation`, strictly on user gesture, volatile RAM only), active day's previous stop & centroid, and fuzzy text similarity.
   - Interactive one-handed **Pin Confirmation Harness** previews distance, address, confidence score, and a draggable MapLibre pin before committing.
3. **3-Stage $0-First Receipt Cognition (`src/expense/*` + `src/ios/apple-vision-ocr.js`)**
   - Off-main-thread WebP compression strips EXIF & GPS metadata before storage or upload (with matching Canvas fallback).
   - Pipeline order: SHA-256 local cache (<5ms) → **$0 on-device Apple Vision OCR** (`VNRecognizeTextRequest` on native iOS) / local PDF text parser → Cloudflare Workers AI (`@cf/qwen/qwen3.8-27b`).
4. **Hardened Cloudflare Edge Worker (`worker/src/index.js` + root `wrangler.toml`)**
   - Persistent `QUOTA_KV` rate limiting keyed on SHA-256 hashed `CF-Connecting-IP` (graceful local in-memory fallback when unbound).
   - Stateless **HMAC-SHA256 JWT** Pro tokens (`ENTITLEMENT_SECRET`) verified via Web Crypto `crypto.subtle.verify` — zero static client secrets.
   - Edge-cached `/api/geo/search` (Photon) and `/api/geo/nearby` (Overpass) with hardcoded upstream allowlists (SSRF-safe), strict coordinate/query validation, explicit Overpass category enums (QL-injection-safe), and Cloudflare Cache API caching.

---

## Monetization Matrix (`src/monetization/entitlements.js`)

| Capability | Free ($0) | Trip Companion Pro (`$4.99/mo` or `$39/yr` · Save 35%, 7-day trial) |
|---|---|---|
| Local trips, days, maps & expense splits | Unlimited | Unlimited |
| On-device Apple Vision & local PDF OCR | Unlimited ($0) | Unlimited ($0) |
| Cloudflare Edge AI Receipt Cognition | 3 scans/day (10/month) | Unlimited |
| Real-time multi-device group sync | Local JSON/Excel backup | Live Firestore group sync |
| Cloud Receipt Vault | On-device IndexedDB | Synced across trip members |
| Dynamic Island Live Activities | In-app live pill preview | Native iOS ActivityKit Live Activity |
| Offline Vector Map Packs | Recent viewport tile cache | Full city vector tile packs |

> **Investor Demo Mode:** In web/Safari previews where StoreKit 2 is unavailable, the paywall includes a clearly labeled **Demo Mode** toggle powered by `activateDemoPro()` so investors can experience Pro states without spoofing production server tokens.

---

## Local Development & Deployment

### 1. Run & Build the Vite PWA

```bash
npm install
npm run dev      # Local dev server (http://localhost:5173/trip_planner/)
npm run build    # Produces precached Vite + Workbox PWA in dist/
npm run preview  # Preview production build
```

Optional environment variables (`.env.local`, never committed):

```bash
VITE_WORKER_URL=https://your-worker.your-subdomain.workers.dev
VITE_FIREBASE_CONFIG={"apiKey":"...","authDomain":"...","projectId":"..."}
```

### 2. Deploy the Cloudflare Edge Worker

```bash
npx wrangler kv namespace create QUOTA_KV
# Uncomment [[kv_namespaces]] in root wrangler.toml and add the namespace id
npx wrangler secret put ENTITLEMENT_SECRET
npx wrangler deploy
```

### 3. Build the Native iOS App (Capacitor + Swift)

Requirements: macOS with Xcode 16+ and CocoaPods / Swift Package Manager.

```bash
npm run build
npx @capacitor/cli@6 add ios
mkdir -p ios/App/App/TripCompanionPlugins
cp -R ios-native/TripCompanionPlugins/* ios/App/App/TripCompanionPlugins/
npx @capacitor/cli@6 sync ios
npx @capacitor/cli@6 open ios
```

In Xcode:
1. Add `ios/App/App/TripCompanionPlugins/*.swift` and `PrivacyInfo.xcprivacy` to the `App` target.
2. Enable **Push Notifications / Live Activities** (`NSSupportsLiveActivities = YES` in `Info.plist`) and add a Widget Extension target hosting `TripLiveActivityWidget`.
3. Enable **In-App Purchase** capability and configure `com.tripcompanion.pro.monthly` and `com.tripcompanion.pro.annual` in App Store Connect.

GitHub Actions automatically verifies the Vite build, Swift plugin syntax (`swiftc -parse`), `PrivacyInfo.xcprivacy` (`plutil -lint`), and `capacitor sync ios` on `macos-15` via [`.github/workflows/ios-capacitor.yml`](.github/workflows/ios-capacitor.yml).

---

## Security & Privacy

See [`SECURITY_AUDIT.md`](SECURITY_AUDIT.md) for the full due-diligence security review covering Firestore access rules, Cloudflare KV IP-hashed quotas, HMAC-SHA256 JWT entitlements, SSRF/XSS/prototype-pollution defenses, strict opt-in geolocation, EXIF stripping, and zero unconsented third-party translation calls.
