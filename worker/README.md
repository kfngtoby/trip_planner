# Trip Planner Receipt Vision Worker (Cloudflare Workers AI)

Zero-cost, Hong Kong-compatible receipt vision proxy using **Cloudflare Workers AI** (`@cf/qwen/qwen3.8-27b`, 10,000 free Neurons/day).
**No Google AI Studio / Gemini API key required and no VPN needed.**

## Deploy from Cloudflare Dashboard (Zero Terminal)
1. Go to **Cloudflare Dashboard → Compute (Workers) → Workers & Pages → Create → Import a repository**.
2. Select `kfngtoby/trip_planner`, set **Root directory** to `worker`, **Deploy command** to `npx wrangler deploy`.
3. Click **Save and Deploy** — the `[ai] binding = "AI"` is configured automatically from `wrangler.toml`.
4. Copy your live `https://trip-receipt-vision.<your-subdomain>.workers.dev` URL from the Worker overview page.

## Optional Pro-tier bypass secret
Settings → Variables and Secrets → add `PRO_SHARED_SECRET` (type: Secret).

## Free tier economics
- 10,000 Neurons/day shared across all Workers AI models, reset 00:00 UTC, no credit card.
- App-level quota on top: 3 AI scans/day, 10/month per free user (configurable in `wrangler.toml`).
