# Trip Companion Edge Worker

Unified Cloudflare Worker (`worker/src/index.js`) deployed via root [`wrangler.toml`](../wrangler.toml).

## Endpoints

- `GET /api/health` — Non-secret feature health check.
- `POST /` & `POST /api/receipt/scan` — Cloudflare Workers AI receipt cognition (`@cf/qwen/qwen3.8-27b`), enforced with true byte-stream cap (1.45 MB JSON / 1 MB decoded image), KV IP-hashed rate limiting (Free: 3/day, 10/month), and HMAC-SHA256 Pro JWT bypass.
- `POST /api/entitlements/verify` — StoreKit 2 JWS transaction verifier that validates Apple JWS format, bundle ID, product ID, expiry, and Apple App Store Server API verification before minting a short-lived HMAC-SHA256 Pro JWT.
- `GET /api/geo/search` — Edge-cached Photon geocoding proxy (`Cache-Control: s-maxage=86400`), input-validated, SSRF-hardened.
- `GET /api/geo/nearby` — Edge-cached nearby POI proxy (`Cache-Control: s-maxage=43200`) with **Google Places API (New)** (`searchNearby` + `searchText` Enterprise ratings/hours/price, hard-capped at `GOOGLE_PLACES_MONTHLY_CAP=850` for \$0 free tier) and automatic ArcGIS → Overpass fallback.

## Deploy

Run from the repository root:

```bash
npx wrangler kv namespace create QUOTA_KV
# Paste the returned namespace ID into root wrangler.toml
npx wrangler secret put ENTITLEMENT_SECRET
npx wrangler secret put GOOGLE_PLACES_API_KEY
npx wrangler deploy
```
