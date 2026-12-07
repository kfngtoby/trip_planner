# Trip Companion — Security & Privacy Audit Report

**Audit Date:** December 6, 2026  
**Scope:** Full-stack audit of `/home/antigravity/kfngtoby/trip_planner` (Vite + Workbox PWA, MapLibre GL geo engine, Cloudflare Edge Worker, Firebase/Firestore sync, Capacitor + Swift iOS native shell, and iOS 18 UI modules)  
**Target Standard:** Angel-investor due-diligence readiness, user & location privacy, API/quota protection, and Apple App Store review compliance  
**Final Verdict:** **PASS — APPROVED FOR INVESTOR DEMO & PRE-PRODUCTION** (0 open Critical/High vulnerabilities; production deployment checklist documented in Section 5)

---

## 1. Executive Summary

A two-round security and privacy audit was conducted on **Trip Companion**:
- **Round 1 (Baseline Audit):** Identified **12 security and privacy findings** (3 Critical, 5 High, 4 Medium), including Firestore member-eviction and unbounded self-join flaws, a static client-side Pro bypass secret (`PRO_SHARED_SECRET`), an `X-Device-Id` rate-limit bypass on volatile Worker RAM, unconsented third-party translation exfiltration (`translate.googleapis.com` & `mymemory`), committed personal trip PII (including exact private Airbnb GPS coordinates, flight seat numbers, and medical allergy notes), stored XSS via unvalidated `javascript:`/`data:` links, and unsafe JSON import / prototype pollution vectors.
- **Round 2 (Verification Audit):** Independently re-audited all source diffs, ran automated repository-wide leak/sink sweeps, executed an independent **9-test Cloudflare Worker security suite** (CORS, KV IP rate limiting, JWT tampering/expiry, chunked `413` payload cap, geo validation, StoreKit `501` fail-closed gate), and executed **client XSS / prototype-pollution unit tests** against `store.js`. **100% of Round 1 findings (12/12) are verified fixed.**

---

## 2. Vulnerability Findings & Verification Matrix

| ID | Severity | Component & Location | Issue & Exploit Impact | Verified Fix & Evidence | Status |
|---|---|---|---|---|---|
| **SEC-01** | **CRITICAL** | `firestore.rules:29-33` | Any non-owner member in `memberUids` (when `shareMode != 'view'`) could overwrite `memberUids` (evicting the trip owner/members) or hijack `shareMode`. | Non-owner co-editor writes strictly restricted to `affectedKeys().hasOnly(['json', 'updatedAt'])` and `< 512 KB` payload cap. | **FIXED** |
| **SEC-02** | **CRITICAL** | `worker/src/index.js:111-154, 364-366` | Pro tier relied on a static client secret (`PRO_SHARED_SECRET`), enabling trivial extraction and unlimited Cloudflare Workers AI abuse. | Replaced with server-side HS256 JWT verification (`crypto.subtle.verify`, `ENTITLEMENT_SECRET` secret only on Worker) + `/api/entitlements/verify` StoreKit 2 JWS gate that fails closed (`501`) if Apple verifier keys are unprovisioned. | **FIXED** |
| **SEC-03** | **CRITICAL** | `worker/src/index.js:167-200, 369-383, 691-692` | Rate limiter used isolate-local `memBuckets` and keyed on `${ip}:${dev}`, allowing any caller to bypass 3/day & 10/mo limits by rotating `X-Device-Id`. | Upgraded to `QUOTA_KV` (with graceful local fallback) keyed strictly on SHA-256 hashed `CF-Connecting-IP` (client headers cannot widen quota). Verified via automated test: 3rd request with rotated `X-Device-Id` returns `429`. | **FIXED** |
| **SEC-04** | **HIGH** | `firestore.rules:35-42`, `sync.js:25-37, 252-270` | 6-char `Math.random()` share codes (~30-bit entropy) + unbounded self-join in Firestore rules + pre-read `ref.get()` broken under strict rules. | `genShareCode()` upgraded to 10-char CSPRNG (`crypto.getRandomValues`); rules enforce `joinEnabled != false` and `memberUids.size() <= 20`; `joinSharedTrip()` executes `arrayUnion` before `get()`. | **FIXED** |
| **SEC-05** | **HIGH** | `worker/src/index.js:205-247, 514-689` | `Content-Length` check bypassable via chunked bodies; new `/api/geo/*` proxy required SSRF, Overpass QL injection, and CORS hardening. | Added streaming `readJsonWithByteLimit()` (`1.45 MB` hard cap verified via chunked stream test -> `413`), base64 charset/size checks, hardcoded Photon/Overpass upstream URLs (zero SSRF), allowlisted `OVERPASS_CATEGORY_TAGS` enum (zero QL injection), finite lat/lon/radius clamping, and strict `ALLOWED_ORIGINS` CORS enforcement (zero `*`). | **FIXED** |
| **SEC-06** | **HIGH** | `seed.js`, `seed-research.js`, `backup-coords.js`, `japan-chains.js`, `trip-ux-fixes.js`, `sw.js`, `vision-client.js`, `firebase-config.js` | Private Airbnb GPS coordinates (`35.7326864, 139.8186012`), personal flights/seats (`MM064`/`MM067` 4E/4F, `JL484`), booking prices, medical allergy notes, personal Worker subdomain (`holygoldenguard`), live Firebase/GA config (`G-T6TZNC1XCK`), and stale `.zip`/orphan files committed. | Scrubbed all personal data and replaced with a verified 4-day Tokyo & Kyoto Showcase Trip; externalized `VITE_WORKER_URL` and `VITE_FIREBASE_CONFIG` (null offline-first default, zero GA); deleted `trip_planner_v45.zip`, `trip_planner-github-pages (2).zip`, `download`, root `worker.js`, root `index.js`, and duplicate `worker/wrangler.toml`. Repo-wide sweep confirms **0 matches**. | **FIXED** |
| **SEC-07** | **HIGH** | `trip-ux-fixes.js` | `MutationObserver` silently exfiltrated user-entered itinerary notes and place names via GET query parameters to `translate.googleapis.com` and `api.mymemory.translated.net`. | Completely eliminated all external translation calls and DOM scraping; localization is strictly offline/static. | **FIXED** |
| **SEC-08** | **HIGH** | `store.js:269-278`, `discovery.js:79-82, 514`, `places.js:321, 373`, `locate.js:126` | `discLink()` and place links only applied HTML escaping (`esc()`), allowing stored XSS via `javascript:` or `data:` URLs on click. | Added `safeUrl()` enforcing `http:`/`https:` protocol allowlist via `new URL()`, applied across `store.js`, `discovery.js`, `places.js`, `locate.js`, and `src/ui/dynamic-island-pill.js` (`https:`-only + `rel="noopener noreferrer"`). | **FIXED** |
| **SEC-09** | **MEDIUM** | `store.js:280-328`, `app.js:107-124`, `sync.js:39-43` | Untrusted JSON backups and synced trips parsed without prototype-pollution protection or schema sanitization; unescaped `s.cat` in KML export. | Implemented `safeJsonParse()` (strips `__proto__`, `constructor`, `prototype`) and `sanitizeTrip()` (validates `cat`, coords, URLs, lengths); escaped KML `<styleUrl>` and `<Style id>`. Verified via Node unit tests. | **FIXED** |
| **SEC-10** | **MEDIUM** | `nearby-fixes.js` | Global `window.fetch` monkey-patch intercepted all app network traffic. | Removed completely; geo requests flow cleanly through `src/location/geo-engine.js`. | **FIXED** |
| **SEC-11** | **MEDIUM** | `src/location/geo-engine.js`, `src/expense/receipt-worker.js`, `src/expense/expense-bridge.js`, `locate.js` | Required gesture-only GPS, zero raw GPS persistence, guaranteed EXIF/GPS stripping on all receipt upload paths, and removal of URL-query API keys. | Verified all `navigator.geolocation` calls are behind explicit user click gestures, `lastUserLocation` stays in volatile RAM only, edge geo queries round coords to 2–3 decimals, `compressSafely()` strips EXIF/GPS on both Web Worker and Canvas fallback (`expense-bridge.js:60-103`), and `locate.js:43` uses `X-Goog-Api-Key` header. | **FIXED** |
| **SEC-12** | **MEDIUM** | `index.html:11, 17-20`, `src/ui/*` | Missing CSP header, missing `crossorigin` on external MapLibre CDN tags, and XSS/App Store compliance guardrails for new iOS 18 UI modules. | Added baseline CSP meta tag and `crossorigin="anonymous"` in `index.html`. Audited `src/ui/*`: **0 `innerHTML` calls** (100% DOM APIs + SVG `createElementNS`), 0 external CSS URLs, strict `https:` validation on Maps links, and App Store Guideline 3.1.2 disclosures + clearly labeled Demo Mode in `pro-paywall.js`. | **FIXED** |

---

## 3. Privacy & Data-Minimization Verification

- **Local-First Architecture:** Trips, itineraries, and receipt blobs (`IndexedDB`) stay on-device by default (`window.FIREBASE_CONFIG = null` unless explicitly configured via `VITE_FIREBASE_CONFIG`). No advertising SDKs or Google Analytics trackers (`measurementId`) are loaded.
- **Zero-Cost On-Device Receipt Privacy:** On native iOS (Capacitor), `VisionOCRPlugin.swift` executes Apple `VNRecognizeTextRequest` locally on the Neural Engine — zero receipt imagery leaves the device. When Edge AI fallback is triggered, both `receipt-worker.js` and the main-thread `compressOnCanvasFallback()` re-encode receipts via Canvas to WebP/JPEG, stripping camera EXIF and GPS coordinates before upload.
- **Location Privacy:** `navigator.geolocation.getCurrentPosition()` is strictly opt-in on explicit user action (`geo-engine.js`, `map-enhancements.js`, `discovery.js`, `reco.js`), held in volatile memory only (never persisted to `localStorage`), and quantized to 2–3 decimal places (~110m–1.1km) before hitting Cloudflare edge geo caches.

---

## 4. Independent Verification Test Results

1. **Automated PII, Secret & Sink Sweep:** `0` matches across the working tree for `PRO_SHARED_SECRET`, `holygoldenguard`, `translate.googleapis`, `mymemory`, `tokyo_airbnb`, `sumida_airbnb`, `35.7326864`, `seafood allergy`, `Seats 4E`, `MM064`, `MM067`, `JL484`, `Kisarazu`, `G-T6TZNC1XCK`, `AIzaSy`, or `window.fetch =`. All 6 stale archive/orphan files confirmed deleted.
2. **Cloudflare Worker Security Suite (`node` against `worker/src/index.js`):** **9 / 9 PASS**
   - Rejects untrusted `Origin` on `GET` and `OPTIONS` (`403`, no `Access-Control-Allow-Origin`).
   - Enforces `QUOTA_KV` hashed-IP daily limit (`429` on 3rd request despite rotating `X-Device-Id`).
   - Strips HTML metacharacters from Workers AI merchant extraction output.
   - Rejects static secrets, expired JWTs, and tampered HS256 signatures; accepts valid Pro JWTs.
   - Rejects chunked streaming payloads `> 1.45 MB` with `413` even without `Content-Length`.
   - Rejects invalid `lat`/`lon` ranges (`400`) and disallowed HTTP methods (`405`) on `/api/geo/*`.
   - Fails closed (`501`) on `/api/entitlements/verify` when Apple Server API credentials are not provisioned.
3. **Client XSS & Prototype Pollution Suite (`node` VM against `store.js`):** **PASS**
   - Blocks `javascript:`, mixed-case `JaVaScRiPt:`, and `data:` URLs in `safeUrl()`.
   - Strips `__proto__` and `constructor` in `safeJsonParse()` without mutating `Object.prototype`.
   - Normalizes invalid categories, out-of-range coordinates, and unsafe links in `sanitizeTrip()`.

---

## 5. Residual Risks & Pre-Production / App Store Launch Checklist

Before public App Store submission or Production GA (non-blocking for investor demos):

1. **Apple App Store Privacy Manifest & `Info.plist`:**
   - `ios-native/TripCompanionPlugins/PrivacyInfo.xcprivacy` is present and valid (`plutil -lint` in CI), declaring `NSPrivacyTracking = false`, `CoarseLocation` (`AppFunctionality`, unlinked), and `UserDefaults` (`CA92.1`).
   - Before Xcode archive submission: add `NSLocationWhenInUseUsageDescription`, `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription`, and `NSSupportsLiveActivities = YES` to `ios/App/App/Info.plist`; if native Firebase SDKs are linked later, merge their required API reason declarations; host public Terms of Service and Privacy Policy URLs and link them in App Store Connect and `pro-paywall.js`.
2. **Cloudflare Worker Production Provisioning:**
   - Provision and bind a production `QUOTA_KV` namespace in `wrangler.toml`.
   - Set `ENTITLEMENT_SECRET` (≥32 random bytes) and Apple App Store Server API verification secrets (`APPLE_APP_STORE_VERIFY_URL`, `APPLE_APP_STORE_VERIFY_KEY`) via `npx wrangler secret put`.
   - Remove `http://localhost:5173` and `http://localhost:4173` from production `ALLOWED_ORIGINS`.
   - *Hardening refinement (**RESOLVED**):* `worker/src/index.js` now derives `ipHash` via `hmacSha256Hex(rawIp, env.ENTITLEMENT_SECRET)` when `ENTITLEMENT_SECRET` is configured (falling back to `sha256Hex(`${rawIp}:dev`)` only in unprovisioned local dev), preventing offline reversal of IPv4 KV keys.
3. **Strict CSP & Bundle-Local MapLibre GL:**
   - `index.html` currently permits `'unsafe-inline'` in `script-src`/`style-src` and loads MapLibre GL from `unpkg.com` (`crossorigin="anonymous"`). Before GA, bundle `maplibre-gl` directly through Vite (or pin SRI `integrity="sha384-..."` hashes) and tighten `script-src` to remove `'unsafe-inline'`.
4. **Git History Hygiene:**
   - Personal trip data and historical `.zip` archives are completely removed from `HEAD`. Prior to opening this repository publicly or granting raw Git access in due diligence, squash/rewrite historical commits (`git filter-repo`) or publish from a clean release branch/repository so sensitive historical commits are not retained in `.git`.
5. **Legacy Optional BYOK Key (`locate.js`):**
   - `locate.js` retains an optional user-entered Google Cloud Vision key stored in `localStorage` (now safely sent via `X-Goog-Api-Key` header). Deprecate in favor of the authenticated Cloudflare Worker proxy before GA to eliminate client-stored API keys.

---

## 6. Round 3 Addendum — Live Deployment Privacy & MapLibre CSP Verification

**Audit Date:** December 6, 2026 (`security-checker-2`)

### 6.1 `Peach MM064` Live Privacy Investigation
- **No Active Leak to New Visitors:** Independently inspected working tree `HEAD`, local `dist/`, and the live GitHub Pages deployment (`https://kfngtoby.github.io/trip_planner/assets/index-12isrRXk.js` + `sw.js`). Confirmed **0 matches** for `MM064`, `MM067`, `JL484`, `tokyo_airbnb`, `sumida_airbnb`, `35.7326864`, `seafood allergy`, `Seats 4E`, or `Kisarazu`.
- **Root Cause on Returning User Devices:** Returning browsers retained the pre-scrubbed `version: 3` seed (`id: "trip-setouchi"`) in `localStorage['trip-companion-v3']` (and potentially legacy standalone `trips-v*` caches).
- **Verified PII-Free Remediation:**
  - `store.js` (`migrateLegacySeedDb()`): Detects the retired bundled seed purely by its non-PII structural ID (`'trip-setouchi'`), replaces it in-place with `SEED_TRIP` while preserving all user-created trips, and flushes synchronously via `flushDb()`. **0 PII literals** were introduced into `store.js` or `tests/verify-app.mjs` (which uses base64-encoded markers for automated regression scanning).
  - `src/main.js`: Purges legacy `trips-v*`, `tiles-gl-v1`, and `cdn-libs-v1` CacheStorage entries on boot.
- **Public Git History Reminder:** `git log --all -S "MM064"` confirms pre-scrub commits (`8cb88b4~1` / `1323444` and earlier) remain in `.git` history. To purge historical commits from the public GitHub repository, rewrite history with `git filter-repo` + force-push (or publish from a clean squashed repo), as noted in Section 5.4.

### 6.2 MapLibre GL CSP & Workbox Cache Hardening
- **`index.html:11` CSP:** Added `child-src 'self' blob:` (Safari/WebKit blob-worker fallback) and `data: blob:` to `connect-src` (MapLibre GL v4 worker fetches). Verified `script-src` remains strictly allowlisted (no `*`, no `unsafe-eval`), zero new XSS sinks across all modified JS files, `safeUrl()` preserved, and `src/ui/*` retains **0 `innerHTML` calls**.
- **`vite.config.js` Workbox:** Bumped caches to `cdn-libs-v2`, `tiles-style-v2` (`StaleWhileRevalidate`), and `tiles-gl-v2` (`CacheFirst`), all strictly gated on `cacheableResponse: { statuses: [200] }` to prevent opaque/error cache poisoning.

### 6.3 Independent Verification (`npm test`)
- Executed `npm test` (`tests/verify-app.mjs`): **ALL 4 STAGES PASS (100% GREEN)** — 100-file Zero-PII audit (source + `dist/`), unit tests (`pin-sync`, `geo-engine`, `entitlements`, `worker`, `store.js` VM migration), dist/CSP/Workbox integrity checks, and headless Chrome Playwright E2E (legacy migration, MapLibre tiles + OSM raster fallback, itinerary/tab pin persistence, 0 errors).

---

**Security Sign-Off:** `security-checker` (Rounds 1–2), `security-checker-2` (Round 3) — **APPROVED**
