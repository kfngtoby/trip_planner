# Trip Planner Receipt Vision Worker (Cloudflare)

Edge proxy for `<400ms` multilingual + handwritten receipt scanning.
Pinned to `gcp:asia-east1` (Taiwan, ~15–20 ms from Hong Kong) so Gemini Developer API calls never hit the Hong Kong (`asia-east2`) geo-block.

## Deploy in 2 Commands
```bash
cd worker
npx wrangler secret put GEMINI_API_KEY
npx wrangler deploy
```

Optional Pro-tier bypass secret:
```bash
npx wrangler secret put PRO_SHARED_SECRET
```
