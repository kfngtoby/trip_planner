/* Trip Companion Cloudflare Edge Worker
   - Strict CORS origin allowlist (never `*` or blind reflection)
   - Persistent Cloudflare KV rate limiting keyed on SHA-256 hashed CF-Connecting-IP (with local dev fallback)
   - HMAC-SHA256 signed JWT Pro entitlements (`ENTITLEMENT_SECRET`, zero static client secrets)
   - StoreKit 2 JWS transaction verification endpoint (`/api/entitlements/verify`)
   - Edge-cached Photon geocoding (`/api/geo/search`) & Overpass POI (`/api/geo/nearby`) proxies with strict SSRF & QL-injection protection
   - Workers AI receipt extraction (`POST /` and `POST /api/receipt/scan`) with true streaming body-byte caps */

const ALLOWED_MIMES = new Set(['image/webp', 'image/jpeg', 'image/png']);
const ALLOWED_CURRENCIES = new Set([
  'JPY', 'HKD', 'USD', 'EUR', 'GBP', 'CNY', 'TWD', 'KRW', 'THB',
  'SGD', 'AUD', 'CAD', 'MYR', 'VND', 'PHP', 'IDR', 'CHF', 'NZD'
]);
const ALLOWED_CATS = new Set(['Food', 'Transport', 'Shopping', 'Stay', 'Tickets', 'Other']);
const ALLOWED_PRO_PRODUCTS = new Set([
  'com.tripcompanion.pro.monthly',
  'com.tripcompanion.pro.annual'
]);
const ALLOWED_GEO_LANGS = new Set(['en', 'de', 'fr', 'it', 'ja', 'zh']);

// Hardcoded upstream allowlist (zero SSRF)
const ARCGIS_GEOCODE_ENDPOINT = 'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates';
const PHOTON_ENDPOINT = 'https://photon.komoot.io/api';
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter'
];
const ARCGIS_CATEGORY_MAP = Object.freeze({
  any: 'Food,Shopping Center,Department Store,Clothing Store,Cosmetics Store,Bookstore,Hobby Shop,Toy Store,Museum,Tourist Attraction,Historic Site,Park',
  food: 'Restaurant,Japanese Food,Chinese Food,Asian Food,Cafe,Coffee Shop,Bakery,Noodle House,Sushi Restaurant,BBQ,Fast Food,Dessert',
  ramen: 'Japanese Food,Noodle House,Restaurant',
  sushi: 'Sushi Restaurant,Japanese Food,Restaurant',
  dessert: 'Coffee Shop,Bakery,Ice Cream Shop,Pastry Shop',
  udon: 'Japanese Food,Noodle House,Restaurant',
  yakiniku: 'Steak House,Japanese Food,BBQ',
  clothes: 'Clothing Store,Department Store,Shopping Center,Shoe Store',
  thrift: 'Clothing Store,Antique Shop,Department Store',
  tcg: 'Toy Store,Bookstore,Hobby Shop,Department Store',
  budget: 'Department Store,Discount Store,Convenience Store,Supermarket',
  beauty: 'Cosmetics Store,Pharmacy,Department Store',
  pharmacy: 'Pharmacy,Cosmetics Store,Convenience Store,Supermarket',
  arcade: 'Amusement Park,Tourist Attraction,Shopping Center',
  hobby: 'Bookstore,Hobby Shop,Toy Store,Clothing Store,Department Store,Shopping Center',
  sights: 'Tourist Attraction,Historic Site,Museum,Park,Zoo,Aquarium,Monument,Landmark,Theater'
});

// Explicit allowlisted category -> Overpass tag selectors (zero Overpass QL injection)
const OVERPASS_CATEGORY_TAGS = Object.freeze({
  any: [
    '[amenity~"^(restaurant|cafe|fast_food)$"]',
    '[shop~"^(clothes|fashion|second_hand|variety_store|discount|chemist|cosmetics|games|toys|hobby|trading_cards|department_store)$"]'
  ],
  food: ['[amenity~"^(restaurant|cafe|fast_food|ice_cream|pub)$"]'],
  ramen: ['[amenity~"^(restaurant|fast_food)$"][cuisine~"ramen|noodle",i]'],
  sushi: ['[amenity="restaurant"][cuisine~"sushi|sashimi",i]'],
  dessert: ['[amenity~"^(cafe|ice_cream)$"]', '[shop~"^(bakery|pastry|confectionery)$"]'],
  udon: ['[amenity~"^(restaurant|fast_food)$"][cuisine~"udon|soba",i]'],
  yakiniku: ['[amenity="restaurant"][cuisine~"yakiniku|barbecue|steak",i]'],
  clothes: ['[shop~"^(clothes|fashion|boutique|fashion_accessories|department_store)$"]'],
  thrift: ['[shop="second_hand"]'],
  tcg: ['[shop~"^(trading_cards|collector|games|toys|hobby|anime)$"]'],
  budget: ['[shop~"^(variety_store|discount|department_store)$"]'],
  beauty: ['[shop~"^(chemist|cosmetics|beauty|perfumery)$"]'],
  pharmacy: ['[amenity="pharmacy"]', '[shop="chemist"]'],
  arcade: ['[leisure="amusement_arcade"]', '[amenity="amusement_arcade"]'],
  hobby: ['[shop~"^(second_hand|trading_cards|collector|games|toys|hobby|anime|books|music)$"]'],
  sights: ['[tourism~"^(attraction|museum|viewpoint|gallery)$"]', '[historic~"^(castle|shrine|temple|monument)$"]']
});

const MAX_RECEIPT_BYTES = 1024 * 1024; // 1 MB decoded image cap
const MAX_JSON_BODY_BYTES = 1_450_000; // ~1.45 MB hard raw JSON byte cap (guards chunked requests)
const MAX_VERIFY_BODY_BYTES = 64 * 1024;

// Local dev fallback when QUOTA_KV isn't bound
const memFallback = new Map();

function securityHeaders(origin, allowedList, methods = 'GET, POST, OPTIONS', cacheControl = 'no-store') {
  const ok = Boolean(origin && allowedList.includes(origin));
  const h = {
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Device-Id, X-Pro-Token',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': cacheControl
  };
  if (ok) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function b64urlEncode(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecodeToBytes(str) {
  const norm = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = norm.length % 4 === 0 ? '' : '='.repeat(4 - (norm.length % 4));
  const bin = atob(norm + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlDecodeJson(str) {
  try {
    const bytes = b64urlDecodeToBytes(str);
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

async function sha256Hex(input) {
  const data = new TextEncoder().encode(String(input || ''));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function importHmacKey(secret, usages) {
  const raw = new TextEncoder().encode(String(secret || ''));
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, usages);
}

async function hmacSha256Hex(input, secret) {
  const key = await importHmacKey(secret, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(String(input || '')));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Mints an HS256-signed entitlement JWT using env.ENTITLEMENT_SECRET.
 */
export async function signEntitlementToken(payload, secret) {
  if (!secret || secret.length < 16) throw new Error('ENTITLEMENT_SECRET not configured');
  const headerB64 = b64urlEncode(new TextEncoder().encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const bodyB64 = b64urlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const signingInput = `${headerB64}.${bodyB64}`;
  const key = await importHmacKey(secret, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput));
  return `${signingInput}.${b64urlEncode(new Uint8Array(sig))}`;
}

/**
 * Verifies an HS256 entitlement JWT in constant time via Web Crypto crypto.subtle.verify.
 * Returns verified payload or null.
 */
export async function verifyEntitlementToken(token, secret) {
  if (!token || !secret || secret.length < 16) return null;
  const parts = String(token).trim().split('.');
  if (parts.length !== 3) return null;
  const [hB64, pB64, sB64] = parts;
  const header = b64urlDecodeJson(hB64);
  if (!header || header.alg !== 'HS256') return null;

  let sigBytes;
  try {
    sigBytes = b64urlDecodeToBytes(sB64);
  } catch {
    return null;
  }
  const key = await importHmacKey(secret, ['verify']);
  const valid = await crypto.subtle.verify(
    'HMAC',
    key,
    sigBytes,
    new TextEncoder().encode(`${hB64}.${pB64}`)
  );
  if (!valid) return null;

  const payload = b64urlDecodeJson(pB64);
  if (!payload || typeof payload !== 'object') return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (payload.tier !== 'pro') return null;
  return payload;
}

function extractBearerToken(request) {
  const auth = request.headers.get('Authorization') || '';
  if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
  const legacy = request.headers.get('X-Pro-Token') || '';
  return legacy.trim();
}

/**
 * Persistent KV rate limiter keyed strictly on hashed IP (never bypassable via client X-Device-Id rotation).
 * Falls back gracefully to in-memory Map if env.QUOTA_KV is not bound locally.
 */
async function checkRateLimitKV(env, scope, ipHash, dayLimit, monthLimit) {
  const now = new Date();
  const dayKey = `rl:${scope}:${ipHash}:d:${now.toISOString().slice(0, 10)}`;
  const monthKey = `rl:${scope}:${ipHash}:m:${now.toISOString().slice(0, 7)}`;

  const kv = env.QUOTA_KV;
  let dayCur = 0;
  let monthCur = 0;

  if (kv && typeof kv.get === 'function' && typeof kv.put === 'function') {
    const [dRaw, mRaw] = await Promise.all([kv.get(dayKey), kv.get(monthKey)]);
    dayCur = Number(dRaw) || 0;
    monthCur = Number(mRaw) || 0;
    if (dayCur + 1 > dayLimit || (monthLimit > 0 && monthCur + 1 > monthLimit)) {
      return { allowed: false, dayUsed: dayCur, monthUsed: monthCur, dayLimit, monthLimit, backend: 'kv' };
    }
    const nextDay = dayCur + 1;
    const nextMonth = monthCur + 1;
    await Promise.all([
      kv.put(dayKey, String(nextDay), { expirationTtl: 60 * 60 * 48 }),
      monthLimit > 0 ? kv.put(monthKey, String(nextMonth), { expirationTtl: 60 * 60 * 24 * 35 }) : Promise.resolve()
    ]);
    return { allowed: true, dayUsed: nextDay, monthUsed: nextMonth, dayLimit, monthLimit, backend: 'kv' };
  }

  dayCur = memFallback.get(dayKey) || 0;
  monthCur = memFallback.get(monthKey) || 0;
  if (dayCur + 1 > dayLimit || (monthLimit > 0 && monthCur + 1 > monthLimit)) {
    return { allowed: false, dayUsed: dayCur, monthUsed: monthCur, dayLimit, monthLimit, backend: 'memory-fallback' };
  }
  memFallback.set(dayKey, dayCur + 1);
  if (monthLimit > 0) memFallback.set(monthKey, monthCur + 1);
  return { allowed: true, dayUsed: dayCur + 1, monthUsed: monthCur + 1, dayLimit, monthLimit, backend: 'memory-fallback' };
}

/**
 * Reads a JSON request body enforcing an exact byte ceiling even for chunked transfer encoding.
 */
async function readJsonWithByteLimit(request, maxBytes) {
  const declared = Number(request.headers.get('Content-Length') || 0);
  if (declared > maxBytes) {
    return { ok: false, status: 413, error: 'Payload exceeds byte limit' };
  }
  if (!request.body) {
    return { ok: false, status: 400, error: 'Empty request body' };
  }
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch {}
        return { ok: false, status: 413, error: 'Payload exceeds byte limit' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400, error: 'Failed reading request stream' };
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    combined.set(c, offset);
    offset += c.byteLength;
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(combined);
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, status: 400, error: 'Expected JSON object' };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON body' };
  }
}

function sanitizeOutput(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const amount = Number(raw.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount >= 1e8) return null;
  const currency = ALLOWED_CURRENCIES.has(String(raw.currency || '').toUpperCase())
    ? String(raw.currency).toUpperCase()
    : 'JPY';
  const merchant = String(raw.merchant || '')
    .replace(/[<>"'`\\]/g, '')
    .trim()
    .slice(0, 80);
  const category = ALLOWED_CATS.has(raw.category) ? raw.category : 'Other';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.date || '')) ? raw.date : '';
  return { amount: Math.round(amount * 100) / 100, currency, merchant, category, date };
}

function extractJson(text) {
  const s = String(text || '').trim();
  const match = s.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try { return JSON.parse(match[0]); } catch { return null; }
}

function parseCoordParam(raw, min, max) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return NaN;
  return n;
}

function sanitizeQueryString(raw) {
  return String(raw || '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function normalizePhotonEdge(json) {
  const seen = new Set();
  return (json?.features || []).flatMap((f) => {
    const p = f?.properties || {};
    const coords = f?.geometry?.coordinates;
    const lon = Array.isArray(coords) ? Number(coords[0]) : NaN;
    const lat = Array.isArray(coords) ? Number(coords[1]) : NaN;
    const name = String(p.name || p.street || p.city || p.locality || '').trim().slice(0, 140);
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    const city = String(p.city || p.locality || p.county || p.state || '').trim().slice(0, 80);
    const address = [p.street, p.housenumber, p.district, p.city, p.state, p.country].filter(Boolean).join(', ').slice(0, 200);
    const key = `${name.toLowerCase()}@${lat.toFixed(3)},${lon.toFixed(3)}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{
      name,
      city,
      address: address || city,
      label: [name, city, p.state && p.state !== city ? p.state : ''].filter(Boolean).join(', '),
      lat: Math.round(lat * 1e6) / 1e6,
      lon: Math.round(lon * 1e6) / 1e6,
      osmValue: String(p.osm_value || '').slice(0, 40),
      source: 'Photon Edge'
    }];
  });
}

const WORKER_IRRELEVANT_TYPE_RE = /^(?:bank|atm|credit union|financial|insurance|real estate|attorney|lawyer|legal|accountant|tax|consulting|business|office|government|embassy|police|fire station|courthouse|prison|hospital|medical|clinic|dentist|doctor|veterinary|gas station|petrol|fuel|auto |car |tire|parking|car wash|repair|laundry|dry clean|storage|moving|utility|telecom|construction|contractor|factory|warehouse|funeral|cemetery|school|university|college|kindergarten|hotel|motel|hostel|inn|lodging|resort)/i;
const WORKER_IRRELEVANT_NAME_RE = /(?:銀行|櫃員機|\batm\b|\bhsbc\b|hang\s*seng|恆生銀行|恒生銀行|中國銀行|東亞銀行|渣打銀行|citibank|\bdbs\b|\bocbc\b|パチンコ|スロット|マルハン|賽馬會|jockey\s*club|\bbetting\b|\bcasino\b|保險|insurance|地產|real\s*estate|診所|牙醫|醫務所|醫院|clinic|dental|停車場|car\s*park|parking|加油站|油站|洗衣店|funeral|殯儀)/i;

function normalizeArcgisEdge(json, limit = 10, filterIrrelevant = false) {
  const rows = [];
  const seen = new Set();
  for (const c of (json?.candidates || [])) {
    if (rows.length >= limit) break;
    const loc = c?.location;
    const lat = Number(loc?.y);
    const lon = Number(loc?.x);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const a = c?.attributes || {};
    const name = String(a.PlaceName || c.address || '').trim().slice(0, 140);
    if (!name) continue;
    const rawType = String(a.Type || '').trim();
    if (filterIrrelevant && (WORKER_IRRELEVANT_TYPE_RE.test(rawType) || WORKER_IRRELEVANT_NAME_RE.test(name))) continue;
    const key = `${name.toLowerCase()}@${lat.toFixed(4)},${lon.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const city = String(a.City || a.Subregion || a.Region || '').trim().slice(0, 80);
    const addr = String(a.Place_addr || c.address || '').trim().slice(0, 200);
    const rawLink = String(a.URL || '').trim();
    const link = /^https?:\/\//i.test(rawLink) ? rawLink.slice(0, 300) : '';
    rows.push({
      name,
      city,
      address: addr || city,
      rawType,
      label: [rawType, addr || city].filter(Boolean).join(' · ').slice(0, 220),
      lat: Math.round(lat * 1e6) / 1e6,
      lon: Math.round(lon * 1e6) / 1e6,
      link,
      source: 'ArcGIS Edge'
    });
  }
  return rows;
}

function normalizeOverpassEdge(json, limit, lang = 'en') {
  const isZh = String(lang || '').toLowerCase().startsWith('zh');
  const rows = [];
  const seen = new Set();
  for (const e of (json?.elements || [])) {
    if (rows.length >= limit) break;
    const t = e?.tags || {};
    const name = String(
      isZh
        ? (t['name:zh-HK'] || t['name:zh-Hant'] || t['name:zh'] || t.name || t['name:ja'] || t['name:en'] || '')
        : (t['name:en'] || t.name || t['name:ja'] || '')
    ).trim().slice(0, 140);
    const lat = e.lat ?? e.center?.lat;
    const lon = e.lon ?? e.center?.lon;
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const key = `${name.toLowerCase()}@${lat.toFixed(4)},${lon.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const rawLink = String(t.website || t['contact:website'] || '').trim();
    const link = /^https?:\/\//i.test(rawLink) ? rawLink.slice(0, 300) : '';
    rows.push({
      osmId: `osm:${e.type}:${e.id}`,
      name,
      jp: String(t['name:ja'] || t.name || '').slice(0, 140),
      lat: Math.round(lat * 1e6) / 1e6,
      lon: Math.round(lon * 1e6) / 1e6,
      hours: String(t.opening_hours || '').slice(0, 120),
      link,
      address: [t['addr:city'], t['addr:suburb'], t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ').slice(0, 160),
      label: [t.shop || t.amenity || t.tourism || t.leisure, String(t.cuisine || '').split(';')[0]].filter(Boolean).join(' · ').replaceAll('_', ' '),
      source: 'OpenStreetMap Edge'
    });
  }
  return rows;
}

async function handleReceiptScan(request, env, headers, ipHash) {
  if (!env.AI) return Response.json({ error: 'Workers AI binding not configured' }, { status: 500, headers });

  const parsedBody = await readJsonWithByteLimit(request, MAX_JSON_BODY_BYTES);
  if (!parsedBody.ok) {
    return Response.json({ error: parsedBody.error }, { status: parsedBody.status, headers });
  }
  const body = parsedBody.data;
  const mime = String(body.mimeType || '');
  const b64 = String(body.imageBase64 || '').replace(/\s+/g, '');

  if (!ALLOWED_MIMES.has(mime) || !b64 || !/^[A-Za-z0-9+/=]+$/.test(b64)) {
    return Response.json({ error: 'Unsupported MIME or malformed base64 image' }, { status: 400, headers });
  }
  const approxDecodedBytes = Math.floor((b64.length * 3) / 4);
  if (approxDecodedBytes > MAX_RECEIPT_BYTES) {
    return Response.json({ error: 'Decoded image exceeds 1MB limit' }, { status: 413, headers });
  }

  const token = extractBearerToken(request);
  const verifiedPro = await verifyEntitlementToken(token, env.ENTITLEMENT_SECRET);
  const isPro = Boolean(verifiedPro);

  let rl = null;
  if (!isPro) {
    rl = await checkRateLimitKV(
      env,
      'vision',
      ipHash,
      Number(env.FREE_DAILY_LIMIT || 3),
      Number(env.FREE_MONTHLY_LIMIT || 10)
    );
    if (!rl.allowed) {
      return Response.json(
        { error: 'Free AI scan limit reached (3/day, 10/month). Upgrade to Pro for unlimited scans.', quota: rl },
        { status: 429, headers }
      );
    }
  }

  const model = env.VISION_MODEL || '@cf/qwen/qwen3.8-27b';
  const prompt = 'Extract the final payable receipt total as strict JSON only: {"amount":number,"currency":"ISO3","merchant":"short store name","category":"Food|Transport|Shopping|Stay|Tickets|Other","date":"YYYY-MM-DD or empty"}. Handle printed, handwritten, Chinese, Japanese, and multilingual receipts.';

  let aiRes;
  let aiTimer;
  try {
    aiRes = await Promise.race([
      env.AI.run(model, {
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } }
            ]
          }
        ],
        max_tokens: 120,
        temperature: 0
      }),
      new Promise((_, rej) => { aiTimer = setTimeout(() => rej(new Error('AI timeout')), 8500); })
    ]);
  } catch (err) {
    return Response.json(
      { error: err?.message === 'AI timeout' ? 'Vision inference timed out' : 'Vision service unavailable' },
      { status: 504, headers }
    );
  } finally {
    clearTimeout(aiTimer);
  }

  const rawText = aiRes?.response || aiRes?.choices?.[0]?.message?.content || '';
  const parsed = sanitizeOutput(extractJson(rawText));
  if (!parsed) {
    return Response.json({ error: 'Could not extract valid receipt total' }, { status: 422, headers });
  }
  return Response.json({ ok: true, tier: isPro ? 'pro' : 'free', receipt: parsed, quota: rl }, { status: 200, headers });
}

/**
 * StoreKit 2 JWS Receipt Verification endpoint.
 * Validates JWS structure, bundleId, productId, and expiry.
 * Enforces cryptographic verification via Apple App Store Server API / configured verifier before
 * minting a signed HMAC-SHA256 Pro JWT — never trusts unverified client payloads.
 */
async function handleEntitlementVerify(request, env, headers, ipHash) {
  const rl = await checkRateLimitKV(env, 'entitlement', ipHash, 30, 200);
  if (!rl.allowed) {
    return Response.json({ error: 'Too many verification attempts. Try again later.' }, { status: 429, headers });
  }

  const parsedBody = await readJsonWithByteLimit(request, MAX_VERIFY_BODY_BYTES);
  if (!parsedBody.ok) {
    return Response.json({ error: parsedBody.error }, { status: parsedBody.status, headers });
  }

  const jws = String(parsedBody.data.signedTransactionInfo || '').trim();
  const parts = jws.split('.');
  if (parts.length !== 3) {
    return Response.json({ error: 'Invalid StoreKit 2 JWS transaction format' }, { status: 400, headers });
  }

  const jwsHeader = b64urlDecodeJson(parts[0]);
  const jwsPayload = b64urlDecodeJson(parts[1]);
  if (!jwsHeader || !jwsPayload || jwsHeader.alg !== 'ES256' || !Array.isArray(jwsHeader.x5c) || !jwsHeader.x5c.length) {
    return Response.json({ error: 'Invalid StoreKit 2 JWS header or missing Apple x5c certificate chain' }, { status: 400, headers });
  }

  const expectedBundle = String(env.APPLE_BUNDLE_ID || 'app.tripcompanion.ios');
  if (jwsPayload.bundleId !== expectedBundle) {
    return Response.json({ error: 'Transaction bundleId mismatch' }, { status: 403, headers });
  }
  if (!ALLOWED_PRO_PRODUCTS.has(String(jwsPayload.productId || ''))) {
    return Response.json({ error: 'Unsupported subscription productId' }, { status: 400, headers });
  }
  const expiresMs = Number(jwsPayload.expiresDate || 0);
  if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
    return Response.json({ error: 'Subscription transaction has expired' }, { status: 402, headers });
  }

  // Cryptographic verification gate: requires ENTITLEMENT_SECRET AND configured Apple verification endpoint/key.
  // Never blindly mints production Pro JWTs from unverified x5c JWS strings.
  if (!env.ENTITLEMENT_SECRET || !env.APPLE_APP_STORE_VERIFY_URL || !env.APPLE_APP_STORE_VERIFY_KEY) {
    return Response.json({
      ok: false,
      verified: false,
      error: 'Apple App Store Server API verification keys are not yet provisioned on this Worker deployment.',
      parsedPreview: {
        productId: jwsPayload.productId,
        environment: String(jwsPayload.environment || 'Unknown'),
        expiresAt: expiresMs
      }
    }, { status: 501, headers });
  }

  try {
    const verifyRes = await fetch(env.APPLE_APP_STORE_VERIFY_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${env.APPLE_APP_STORE_VERIFY_KEY}`
      },
      body: JSON.stringify({ signedTransactionInfo: jws }),
      signal: AbortSignal.timeout(8000)
    });
    if (!verifyRes.ok) {
      return Response.json({ error: 'Apple transaction signature verification rejected' }, { status: 401, headers });
    }
    const plan = jwsPayload.productId === 'com.tripcompanion.pro.monthly' ? 'monthly' : 'annual';
    const nowSec = Math.floor(Date.now() / 1000);
    const expSec = Math.min(Math.floor(expiresMs / 1000), nowSec + 60 * 60 * 24 * 7);
    const token = await signEntitlementToken({
      sub: String(jwsPayload.originalTransactionId || jwsPayload.transactionId || 'apple-user').slice(0, 64),
      tier: 'pro',
      plan,
      iat: nowSec,
      exp: expSec
    }, env.ENTITLEMENT_SECRET);

    return Response.json({
      ok: true,
      verified: true,
      tier: 'pro',
      plan,
      expiresAt: expSec * 1000,
      token
    }, { status: 200, headers });
  } catch {
    return Response.json({ error: 'StoreKit verification service unavailable' }, { status: 503, headers });
  }
}

async function handleGeoSearch(request, env, origin, allowedList, ipHash) {
  const cacheHeaders = securityHeaders(origin, allowedList, 'GET, OPTIONS', 'public, max-age=3600, s-maxage=86400');
  const url = new URL(request.url);
  const q = sanitizeQueryString(url.searchParams.get('q'));
  if (!q || q.length < 1) {
    return Response.json({ error: 'Query parameter q (1-120 chars) is required' }, { status: 400, headers: cacheHeaders });
  }

  const lat = parseCoordParam(url.searchParams.get('lat'), -90, 90);
  const lon = parseCoordParam(url.searchParams.get('lon'), -180, 180);
  if (Number.isNaN(lat) || Number.isNaN(lon)) {
    return Response.json({ error: 'Invalid lat/lon range' }, { status: 400, headers: cacheHeaders });
  }

  const limitRaw = Number(url.searchParams.get('limit') || 10);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(20, Math.round(limitRaw))) : 10;
  const langParam = String(url.searchParams.get('lang') || 'en').toLowerCase();
  const lang = ALLOWED_GEO_LANGS.has(langParam) ? langParam : 'en';

  const rl = await checkRateLimitKV(env, 'geo', ipHash, Number(env.GEO_DAILY_LIMIT || 120), 0);
  if (!rl.allowed) {
    return Response.json({ error: 'Geo search rate limit exceeded. Try again shortly.' }, { status: 429, headers: securityHeaders(origin, allowedList, 'GET, OPTIONS', 'no-store') });
  }

  // Round bias coords to 2 decimals (~1.1 km) for higher Cloudflare edge cache hit ratio & location privacy
  const upstreamParams = new URLSearchParams({ q, limit: String(limit) });
  if (lang === 'en' || lang === 'de' || lang === 'fr') upstreamParams.set('lang', lang);
  if (lat !== null && lon !== null) {
    upstreamParams.set('lat', String(Math.round(lat * 100) / 100));
    upstreamParams.set('lon', String(Math.round(lon * 100) / 100));
  }

  const cacheKeyUrl = `https://edge-cache.internal/api/geo/search?${upstreamParams.toString()}&l=${lang}`;
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (cache) {
    const cached = await cache.match(cacheKeyUrl);
    if (cached) {
      return new Response(cached.body, {
        status: cached.status,
        headers: { ...cacheHeaders, 'Content-Type': 'application/json', 'X-Edge-Cache': 'HIT' }
      });
    }
  }

  let results = [];
  let source = 'arcgis-edge';
  try {
    const arcParams = new URLSearchParams({
      f: 'json',
      singleLine: q,
      maxLocations: String(limit),
      outFields: 'PlaceName,Place_addr,City,Subregion,Region,Type,URL',
      langCode: lang === 'zh' ? 'zh-HK' : lang
    });
    if (lat !== null && lon !== null) {
      arcParams.set('location', `${Math.round(lon * 100) / 100},${Math.round(lat * 100) / 100}`);
    }
    const arcRes = await fetch(`${ARCGIS_GEOCODE_ENDPOINT}?${arcParams.toString()}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'TripCompanionEdge/2.0' },
      signal: AbortSignal.timeout(4500)
    });
    if (arcRes.ok) {
      const arcJson = await arcRes.json();
      results = normalizeArcgisEdge(arcJson, limit);
    }
  } catch {}

  if (!results.length) {
    try {
      const res = await fetch(`${PHOTON_ENDPOINT}?${upstreamParams.toString()}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'TripCompanionEdge/2.0' },
        signal: AbortSignal.timeout(4500)
      });
      if (res.ok) {
        const json = await res.json();
        results = normalizePhotonEdge(json);
        source = 'photon-edge';
      }
    } catch {}
  }

  const bodyText = JSON.stringify({ ok: true, source, results });
  if (cache && results.length) {
    await cache.put(cacheKeyUrl, new Response(bodyText, {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600, s-maxage=86400' }
    }));
  }
  return new Response(bodyText, { status: 200, headers: { ...cacheHeaders, 'Content-Type': 'application/json', 'X-Edge-Cache': 'MISS' } });
}

function mapGoogleTypeToCat(types = [], primaryType = '', fallbackCat = 'sights') {
  const all = [primaryType, ...(Array.isArray(types) ? types : [])].map((x) => String(x || '').toLowerCase());
  if (all.some((t) => /restaurant|cafe|coffee|bakery|food|ramen|sushi|bar|pub|ice_cream|meal|dessert/.test(t))) return 'food';
  if (all.some((t) => /clothing|fashion|shoe|thrift|book_store|gift_shop/.test(t))) return 'fashion';
  if (all.some((t) => /shop|store|mall|market|pharmacy|drugstore|department/.test(t))) return 'shopping';
  if (all.some((t) => /museum|park|attraction|landmark|gallery|temple|shrine|zoo|aquarium|theater/.test(t))) return 'sights';
  return fallbackCat === 'food' ? 'food' : (fallbackCat === 'shopping' || fallbackCat === 'pharmacy' ? 'shopping' : 'sights');
}

function normalizeGooglePlacesEdge(json, limit, fallbackCat) {
  const places = Array.isArray(json?.places) ? json.places : [];
  const out = [];
  const seen = new Set();
  for (const p of places) {
    if (p?.businessStatus && p.businessStatus !== 'OPERATIONAL') continue;
    const lat = Number(p?.location?.latitude);
    const lon = Number(p?.location?.longitude);
    const name = String(p?.displayName?.text || '').trim();
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const key = `${p.id || name.toLowerCase()}@${lat.toFixed(4)},${lon.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const rating = Number.isFinite(Number(p.rating)) ? Number(Number(p.rating).toFixed(1)) : null;
    const reviewCount = Number.isFinite(Number(p.userRatingCount)) ? Math.round(Number(p.userRatingCount)) : 0;
    const priceLevel = Object.prototype.hasOwnProperty.call(GOOGLE_PRICE_NUM, p.priceLevel)
      ? GOOGLE_PRICE_NUM[p.priceLevel]
      : null;
    const openNow = typeof p?.currentOpeningHours?.openNow === 'boolean' ? p.currentOpeningHours.openNow : null;
    const weekday = Array.isArray(p?.regularOpeningHours?.weekdayDescriptions) ? p.regularOpeningHours.weekdayDescriptions : [];
    const todayIdx = (new Date().getDay() + 6) % 7;
    const hours = String(weekday[todayIdx] || weekday[0] || '').trim();

    out.push({
      id: `gpl:${p.id || out.length}`,
      placeId: String(p.id || ''),
      name,
      address: String(p.formattedAddress || '').trim(),
      label: String(p.formattedAddress || name).trim(),
      lat,
      lon,
      cat: mapGoogleTypeToCat(p.types, p.primaryType, fallbackCat),
      categoryLabel: String(p?.primaryTypeDisplayName?.text || '').trim(),
      rawType: String(p.primaryType || '').trim(),
      rating,
      reviewCount,
      priceLevel,
      openNow,
      hours,
      gmaps: String(p.googleMapsUri || '').trim(),
      link: String(p.websiteUri || '').trim(),
      source: 'google-places'
    });
    if (out.length >= limit) break;
  }
  return out;
}

async function handleGeoNearby(request, env, origin, allowedList, ipHash) {
  const cacheHeaders = securityHeaders(origin, allowedList, 'GET, OPTIONS', 'public, max-age=1800, s-maxage=43200');
  const url = new URL(request.url);

  const lat = parseCoordParam(url.searchParams.get('lat'), -90, 90);
  const lon = parseCoordParam(url.searchParams.get('lon'), -180, 180);
  if (lat === null || lon === null || Number.isNaN(lat) || Number.isNaN(lon)) {
    return Response.json({ error: 'Valid lat (-90..90) and lon (-180..180) are required' }, { status: 400, headers: securityHeaders(origin, allowedList, 'GET, OPTIONS', 'no-store') });
  }

  const radiusRaw = Number(url.searchParams.get('radius') || 2000);
  const radius = Number.isFinite(radiusRaw) ? Math.max(100, Math.min(15000, Math.round(radiusRaw))) : 2000;
  const limitRaw = Number(url.searchParams.get('limit') || 20);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(20, Math.round(limitRaw))) : 20;
  const catRaw = String(url.searchParams.get('category') || 'any').toLowerCase().trim();
  const category = Object.prototype.hasOwnProperty.call(OVERPASS_CATEGORY_TAGS, catRaw) ? catRaw : 'any';
  const langParam = String(url.searchParams.get('lang') || 'en').toLowerCase();
  const lang = ALLOWED_GEO_LANGS.has(langParam) ? langParam : 'en';
  const queryText = String(url.searchParams.get('q') || '').trim().slice(0, 80);
  const openNowOnly = url.searchParams.get('openNow') === '1';
  const rankPref = url.searchParams.get('rank') === 'distance' ? 'DISTANCE' : 'POPULARITY';

  const rl = await checkRateLimitKV(env, 'geo', ipHash, Number(env.GEO_DAILY_LIMIT || 120), 0);
  if (!rl.allowed) {
    return Response.json({ error: 'Nearby POI rate limit exceeded. Try again shortly.' }, { status: 429, headers: securityHeaders(origin, allowedList, 'GET, OPTIONS', 'no-store') });
  }

  // Round to 3 decimals (~110m grid) for location privacy & Cloudflare Cache API reuse
  const rLat = Math.round(lat * 1000) / 1000;
  const rLon = Math.round(lon * 1000) / 1000;
  const cacheKeyUrl = `https://edge-cache.internal/api/geo/nearby?v=2&lat=${rLat}&lon=${rLon}&radius=${radius}&category=${category}&limit=${limit}&lang=${lang}&q=${encodeURIComponent(queryText.toLowerCase())}&open=${openNowOnly ? 1 : 0}&rank=${rankPref}`;
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (cache) {
    const cached = await cache.match(cacheKeyUrl);
    if (cached) {
      return new Response(cached.body, {
        status: cached.status,
        headers: { ...cacheHeaders, 'Content-Type': 'application/json', 'X-Edge-Cache': 'HIT' }
      });
    }
  }

  let results = [];
  let source = 'arcgis-edge';

  // Tier 1: Google Places API (New) — strict monthly $0 free-tier hard cap (default 850/mo < 1,000 Enterprise free cap)
  const googleKey = String(env.GOOGLE_PLACES_API_KEY || '').trim();
  if (googleKey) {
    const gQuota = await checkRateLimitKV(
      env,
      'gplaces-global',
      'all',
      Number(env.GOOGLE_PLACES_DAILY_CAP || 150),
      Number(env.GOOGLE_PLACES_MONTHLY_CAP || 850)
    );
    if (gQuota.allowed) {
      try {
        const gLang = lang === 'zh' ? 'zh-HK' : lang;
        const isText = Boolean(queryText);
        const endpoint = isText ? GOOGLE_PLACES_TEXT_ENDPOINT : GOOGLE_PLACES_NEARBY_ENDPOINT;
        const payload = isText
          ? {
              textQuery: queryText,
              maxResultCount: limit,
              languageCode: gLang,
              openNow: openNowOnly || undefined,
              rankPreference: rankPref === 'DISTANCE' ? 'DISTANCE' : 'RELEVANCE',
              locationBias: {
                circle: {
                  center: { latitude: rLat, longitude: rLon },
                  radius
                }
              }
            }
          : {
              includedTypes: GOOGLE_PLACES_TYPES[category] || GOOGLE_PLACES_TYPES.any,
              maxResultCount: limit,
              languageCode: gLang,
              rankPreference: rankPref,
              locationRestriction: {
                circle: {
                  center: { latitude: rLat, longitude: rLon },
                  radius
                }
              }
            };
        const gRes = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': googleKey,
            'X-Goog-FieldMask': GOOGLE_PLACES_FIELD_MASK
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(5000)
        });
        if (gRes.ok) {
          const gJson = await gRes.json();
          let gRows = normalizeGooglePlacesEdge(gJson, limit, category);
          if (openNowOnly && !isText) {
            gRows = gRows.filter((r) => r.openNow !== false);
          }
          if (gRows.length) {
            results = gRows;
            source = isText ? 'google-places-text' : 'google-places-nearby';
          }
        }
      } catch {
        // Fall through seamlessly to free ArcGIS/Overpass tiers
      }
    }
  }

  // Tier 2: ArcGIS World GeocodeServer (free fallback)
  if (!results.length) {
    try {
      const arcCat = ARCGIS_CATEGORY_MAP[category] || ARCGIS_CATEGORY_MAP.any;
      const arcParams = new URLSearchParams({
        f: 'json',
        category: arcCat,
        location: `${rLon},${rLat}`,
        maxLocations: String(limit),
        outFields: 'PlaceName,Place_addr,City,Subregion,Region,Type,URL',
        langCode: lang === 'zh' ? 'zh-HK' : lang
      });
      if (queryText) arcParams.set('singleLine', queryText);
      const arcRes = await fetch(`${ARCGIS_GEOCODE_ENDPOINT}?${arcParams.toString()}`, {
        headers: { Accept: 'application/json', 'User-Agent': 'TripCompanionEdge/2.0' },
        signal: AbortSignal.timeout(4500)
      });
      if (arcRes.ok) {
        const arcJson = await arcRes.json();
        results = normalizeArcgisEdge(arcJson, limit, true);
        source = 'arcgis-edge';
      }
    } catch {}
  }

  // Tier 3: Overpass OSM fallback
  if (!results.length) {
    const selectors = OVERPASS_CATEGORY_TAGS[category];
    const ql = `[out:json][timeout:8];(${selectors.map((sel) => `nwr${sel}(around:${radius},${rLat},${rLon});`).join('')});out center ${Math.min(80, limit * 3)};`;

    let overpassJson = null;
    for (const endpoint of OVERPASS_ENDPOINTS) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'TripCompanionEdge/2.0'
          },
          body: new URLSearchParams({ data: ql }),
          signal: AbortSignal.timeout(6000)
        });
        if (!res.ok) continue;
        const j = await res.json();
        if (j && Array.isArray(j.elements)) {
          overpassJson = j;
          break;
        }
      } catch {
        // Fall through to secondary allowlisted Overpass mirror
      }
    }

    if (overpassJson) {
      results = normalizeOverpassEdge(overpassJson, limit, lang);
      source = 'overpass-edge';
    }
  }

  const bodyText = JSON.stringify({ ok: true, source, category, results });

  if (cache && results.length) {
    await cache.put(cacheKeyUrl, new Response(bodyText, {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=1800, s-maxage=43200' }
    }));
  }
  return new Response(bodyText, { status: 200, headers: { ...cacheHeaders, 'Content-Type': 'application/json', 'X-Edge-Cache': 'MISS' } });
}

const GOOGLE_MAPS_HOST_RE = /^(?:www\.|maps\.)?google\.(?:com|co\.jp|com\.hk|com\.tw|co\.uk|com\.sg|com\.au|ca|de|fr|it|es|nl|co\.kr|com\.my|com\.th|com\.vn|com\.ph|co\.id|co\.in|com\.br|com\.mx|ch|at|se|no|dk|fi|pl|cz|pt|be|ie|co\.nz)$/i;
const IPV4_LITERAL_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export function validateMapLinkUrl(raw) {
  const str = String(raw || '').trim();
  if (!str || str.length > 1024) return { ok: false, error: 'Invalid or oversized URL' };
  let u;
  try {
    u = new URL(str);
  } catch {
    return { ok: false, error: 'Malformed URL' };
  }
  if (u.protocol !== 'https:') return { ok: false, error: 'Only HTTPS map URLs are allowed' };
  if (u.username || u.password || u.port) return { ok: false, error: 'Disallowed URL credentials or port' };
  const host = u.hostname.toLowerCase();
  if (!host || host.startsWith('[') || IPV4_LITERAL_RE.test(host) || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, error: 'Disallowed host' };
  }
  const path = u.pathname || '/';
  const allowed =
    host === 'maps.app.goo.gl'
    || (host === 'goo.gl' && path.startsWith('/maps'))
    || (host === 'g.co' && (path.startsWith('/kgs') || path.startsWith('/maps')))
    || host === 'maps.apple.com'
    || host === 'xhslink.com'
    || (GOOGLE_MAPS_HOST_RE.test(host) && path.startsWith('/maps'));

  if (!allowed) return { ok: false, error: 'Host is not an allowlisted map provider' };
  return { ok: true, url: u.href, host };
}

export function extractMapInfoFromUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  const out = { lat: null, lon: null, name: '', address: '', provider: 'unknown' };
  let u;
  try {
    u = new URL(s);
  } catch {
    return out;
  }
  const host = u.hostname.toLowerCase();
  out.provider = host === 'maps.apple.com' ? 'apple' : host.includes('xhslink') ? 'xhs' : 'google';

  const llParam = u.searchParams.get('ll') || u.searchParams.get('sll') || '';
  const coordMatch = s.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)
    || s.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
    || llParam.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/)
    || s.match(/[?&](?:q|query|destination|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i);

  if (coordMatch) {
    const lat = Number(coordMatch[1]);
    const lon = Number(coordMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      out.lat = Number(lat.toFixed(6));
      out.lon = Number(lon.toFixed(6));
    }
  }

  const placeSeg = s.match(/\/place\/([^/@?]+)/);
  if (placeSeg) {
    try { out.name = decodeURIComponent(placeSeg[1].replace(/\+/g, ' ')).trim(); } catch {}
  }
  if (!out.name) {
    const qParam = u.searchParams.get('q') || u.searchParams.get('name') || u.searchParams.get('query') || '';
    if (qParam && !/^\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*$/.test(qParam)) {
      out.name = qParam.trim().slice(0, 120);
    }
  }
  const addr = u.searchParams.get('address') || '';
  if (addr) out.address = addr.trim().slice(0, 200);
  return out;
}

async function readLimitedText(response, maxBytes = 65536) {
  if (!response?.body) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        chunks.push(value.subarray(0, Math.max(0, value.byteLength - (total - maxBytes))));
        try { await reader.cancel(); } catch {}
        break;
      }
      chunks.push(value);
    }
  } catch {
    return '';
  }
  const combined = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const c of chunks) {
    combined.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(combined);
}

async function handleGeoResolveLink(request, env, origin, allowedList, ipHash) {
  const noStore = securityHeaders(origin, allowedList, 'GET, OPTIONS', 'no-store');
  const cacheHeaders = securityHeaders(origin, allowedList, 'GET, OPTIONS', 'public, max-age=2592000');
  const reqUrl = new URL(request.url);
  const rawTarget = reqUrl.searchParams.get('url') || '';

  const check = validateMapLinkUrl(rawTarget);
  if (!check.ok) {
    return Response.json({ error: check.error }, { status: 400, headers: noStore });
  }

  const rl = await checkRateLimitKV(env, 'geo-resolve', ipHash, Number(env.GEO_RESOLVE_DAILY_LIMIT || 120), Number(env.GEO_RESOLVE_MONTHLY_LIMIT || 3000));
  if (!rl.allowed) {
    return Response.json({ error: 'Resolve link rate limit exceeded.' }, { status: 429, headers: noStore });
  }

  const cacheKeyUrl = `https://edge-cache.internal/api/geo/resolve-link?url=${encodeURIComponent(check.url)}`;
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  if (cache) {
    const cached = await cache.match(cacheKeyUrl);
    if (cached) {
      return new Response(cached.body, {
        status: cached.status,
        headers: { ...cacheHeaders, 'Content-Type': 'application/json', 'X-Edge-Cache': 'HIT' }
      });
    }
  }

  let currentUrl = check.url;
  let lastHtml = '';
  for (let hop = 0; hop < 3; hop++) {
    const hopCheck = validateMapLinkUrl(currentUrl);
    if (!hopCheck.ok) break;
    let res;
    try {
      res = await fetch(hopCheck.url, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
          Accept: 'text/html,application/xhtml+xml'
        },
        signal: AbortSignal.timeout(4500)
      });
    } catch {
      return Response.json({ error: 'Map link resolution timed out' }, { status: 504, headers: noStore });
    }

    const loc = res.headers.get('Location');
    if (res.status >= 300 && res.status < 400 && loc) {
      let nextUrl = '';
      try { nextUrl = new URL(loc, hopCheck.url).href; } catch { nextUrl = ''; }
      if (!nextUrl) break;
      try {
        const nu = new URL(nextUrl);
        if (nu.hostname.toLowerCase() === 'consent.google.com') {
          const cont = nu.searchParams.get('continue') || '';
          const contCheck = validateMapLinkUrl(cont);
          if (contCheck.ok) {
            currentUrl = contCheck.url;
            continue;
          }
          break;
        }
      } catch {}
      const nextCheck = validateMapLinkUrl(nextUrl);
      if (!nextCheck.ok) {
        return Response.json({ error: 'Redirect blocked by host policy' }, { status: 400, headers: noStore });
      }
      currentUrl = nextCheck.url;
      continue;
    }

    if (res.ok && (res.headers.get('Content-Type') || '').includes('text/html')) {
      lastHtml = await readLimitedText(res, 65536);
    }
    break;
  }

  const info = extractMapInfoFromUrl(currentUrl);
  if ((!Number.isFinite(info.lat) || !info.name) && lastHtml) {
    if (!Number.isFinite(info.lat)) {
      const m = lastHtml.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || lastHtml.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
      if (m) {
        const lat = Number(m[1]);
        const lon = Number(m[2]);
        if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
          info.lat = Number(lat.toFixed(6));
          info.lon = Number(lon.toFixed(6));
        }
      }
    }
    if (!info.name) {
      const og = lastHtml.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{1,120})["']/i)
        || lastHtml.match(/<title>([^<]{1,120})<\/title>/i);
      if (og) info.name = og[1].replace(/\s*[-·]\s*(?:Google 地圖|Google Maps|Apple Maps).*$/i, '').trim();
    }
  }

  const bodyText = JSON.stringify({
    ok: true,
    finalUrl: currentUrl,
    lat: info.lat,
    lon: info.lon,
    name: info.name,
    address: info.address,
    provider: info.provider
  });

  if (cache) {
    await cache.put(cacheKeyUrl, new Response(bodyText, {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=2592000' }
    }));
  }
  return new Response(bodyText, { status: 200, headers: { ...cacheHeaders, 'Content-Type': 'application/json', 'X-Edge-Cache': 'MISS' } });
}

export default {
  async fetch(request, env) {
    const allowedOrigins = String(env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const origin = request.headers.get('Origin') || '';
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const headers = securityHeaders(origin, allowedOrigins);

    if (request.method === 'OPTIONS') {
      if (origin && !allowedOrigins.includes(origin)) {
        return new Response(null, { status: 403, headers });
      }
      return new Response(null, { status: 204, headers });
    }

    if (path === '/api/health' && request.method === 'GET') {
      return Response.json({
        ok: true,
        service: 'trip-companion-edge',
        features: {
          vision: Boolean(env.AI),
          kvQuota: Boolean(env.QUOTA_KV),
          geoProxy: true,
          googlePlaces: Boolean(env.GOOGLE_PLACES_API_KEY),
          linkResolver: true,
          entitlements: Boolean(env.ENTITLEMENT_SECRET)
        }
      }, { status: 200, headers });
    }

    if (!origin || !allowedOrigins.includes(origin)) {
      return Response.json({ error: 'Origin not allowed' }, { status: 403, headers });
    }

    const rawIp = request.headers.get('CF-Connecting-IP') || 'anon-local';
    const ipHash = (env.ENTITLEMENT_SECRET
      ? await hmacSha256Hex(rawIp, env.ENTITLEMENT_SECRET)
      : await sha256Hex(`${rawIp}:dev`)
    ).slice(0, 24);

    if ((path === '/' || path === '/api/receipt/scan') && request.method === 'POST') {
      return handleReceiptScan(request, env, headers, ipHash);
    }
    if (path === '/api/entitlements/verify' && request.method === 'POST') {
      return handleEntitlementVerify(request, env, headers, ipHash);
    }
    if (path === '/api/geo/search' && request.method === 'GET') {
      return handleGeoSearch(request, env, origin, allowedOrigins, ipHash);
    }
    if (path === '/api/geo/nearby' && request.method === 'GET') {
      return handleGeoNearby(request, env, origin, allowedOrigins, ipHash);
    }
    if (path === '/api/geo/resolve-link' && request.method === 'GET') {
      return handleGeoResolveLink(request, env, origin, allowedOrigins, ipHash);
    }

    return Response.json({ error: 'Route or method not allowed' }, { status: 405, headers });
  }
};
