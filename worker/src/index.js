const ALLOWED_MIMES = new Set(['image/webp', 'image/jpeg', 'image/png']);
const ALLOWED_CURRENCIES = new Set([
  'JPY', 'HKD', 'USD', 'EUR', 'GBP', 'CNY', 'TWD', 'KRW', 'THB',
  'SGD', 'AUD', 'CAD', 'MYR', 'VND', 'PHP', 'IDR', 'CHF', 'NZD'
]);
const ALLOWED_CATS = new Set(['Food', 'Transport', 'Shopping', 'Stay', 'Tickets', 'Other']);
const MAX_BYTES = 1024 * 1024; // 1 MB hard cap
const memBuckets = new Map();

function corsHeaders(origin, allowedList) {
  const ok = origin && allowedList.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : '',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Device-Id, X-Pro-Token',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store'
  };
}

function checkRateLimit(key, dayLimit, monthLimit) {
  const now = new Date();
  const dayKey = `${key}:d:${now.toISOString().slice(0, 10)}`;
  const monthKey = `${key}:m:${now.toISOString().slice(0, 7)}`;
  const d = (memBuckets.get(dayKey) || 0) + 1;
  const m = (memBuckets.get(monthKey) || 0) + 1;
  if (d > dayLimit || m > monthLimit) {
    return { allowed: false, dayUsed: d - 1, monthUsed: m - 1 };
  }
  memBuckets.set(dayKey, d);
  memBuckets.set(monthKey, m);
  return { allowed: true, dayUsed: d, monthUsed: m };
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

export default {
  async fetch(request, env) {
    const allowedOrigins = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
    const origin = request.headers.get('Origin') || '';
    const headers = corsHeaders(origin, allowedOrigins);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405, headers });
    }
    if (!allowedOrigins.includes(origin)) {
      return Response.json({ error: 'Origin not allowed' }, { status: 403, headers });
    }
    if (!env.GEMINI_API_KEY) {
      return Response.json({ error: 'Server vision key not configured' }, { status: 500, headers });
    }

    const contentLength = Number(request.headers.get('Content-Length') || 0);
    if (contentLength > MAX_BYTES) {
      return Response.json({ error: 'Payload exceeds 1MB limit' }, { status: 413, headers });
    }

    let body;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: 'Invalid JSON body' }, { status: 400, headers });
    }

    const mime = String(body.mimeType || '');
    const b64 = String(body.imageBase64 || '');
    if (!ALLOWED_MIMES.has(mime) || !b64 || b64.length > MAX_BYTES * 1.4) {
      return Response.json({ error: 'Unsupported or oversized image' }, { status: 400, headers });
    }

    // Monetization hook: Pro token bypasses free-tier limits
    const proToken = request.headers.get('X-Pro-Token') || '';
    const isPro = Boolean(env.PRO_SHARED_SECRET && proToken === env.PRO_SHARED_SECRET);
    if (!isPro) {
      const ip = request.headers.get('CF-Connecting-IP') || 'anon';
      const dev = (request.headers.get('X-Device-Id') || '').slice(0, 40);
      const rl = checkRateLimit(
        `${ip}:${dev}`,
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

    const model = env.GEMINI_MODEL || 'gemini-2.5-flash-lite';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
    const prompt = 'Extract the final payable receipt total as strict JSON: {"amount":number,"currency":"ISO3","merchant":"short store name","category":"Food|Transport|Shopping|Stay|Tickets|Other","date":"YYYY-MM-DD or empty"}. Handle printed, handwritten, and multilingual receipts. Return JSON only.';

    const upstream = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mime, data: b64 } }
          ]
        }],
        generationConfig: {
          responseMimeType: 'application/json',
          maxOutputTokens: 120,
          temperature: 0
        }
      })
    });

    if (!upstream.ok) {
      return Response.json({ error: 'Vision upstream error', status: upstream.status }, { status: 502, headers });
    }

    const data = await upstream.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    let parsed = null;
    try {
      parsed = sanitizeOutput(JSON.parse(rawText));
    } catch {
      parsed = null;
    }
    if (!parsed) {
      return Response.json({ error: 'Could not extract valid receipt total' }, { status: 422, headers });
    }
    return Response.json({ ok: true, receipt: parsed }, { status: 200, headers });
  }
};
