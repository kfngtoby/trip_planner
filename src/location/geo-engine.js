/* GPS-Aware, Intent-Anticipating Location & Find Nearby Engine.
   - Pure ranking & geo math (Node-testable) combining live GPS + active day previous stop + day centroid + fuzzy match.
   - Strictly privacy-safe: navigator.geolocation ONLY fires on explicit user gesture, never persisted to localStorage,
     and coordinates sent to the Cloudflare Edge Geo Proxy are rounded to 3 decimals (~110m) for privacy & edge caching.
   - Interactive one-handed Pin Confirmation Harness (100% XSS-safe DOM creation, draggable MapLibre GL preview pin). */

const RAD = Math.PI / 180;
const EARTH_KM = 6371;

// Volatile in-RAM user position (never written to localStorage or third-party trackers)
let lastUserLocation = null;

function getWorkerBaseUrl() {
  try {
    const envUrl = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_WORKER_URL : '';
    const raw = String(envUrl || '').trim().replace(/\/+$/, '');
    if (raw && /^https?:\/\//i.test(raw)) return raw;
  } catch {}
  return '';
}

export function safeHttpUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
  } catch {
    return '';
  }
}

export function isValidCoord(lat, lon) {
  return Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))
    && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lon)) <= 180;
}

export function roundCoord(val, decimals = 3) {
  const n = Number(val);
  if (!Number.isFinite(n)) return NaN;
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}

export function haversineKm(a, b) {
  if (!a || !b || !isValidCoord(a.lat, a.lon) || !isValidCoord(b.lat, b.lon)) return Infinity;
  const dLat = (Number(b.lat) - Number(a.lat)) * RAD;
  const dLon = (Number(b.lon) - Number(a.lon)) * RAD;
  const lat1 = Number(a.lat) * RAD;
  const lat2 = Number(b.lat) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(km) {
  if (!Number.isFinite(km)) return '';
  if (km < 1) return `${Math.max(10, Math.round(km * 1000))} m`;
  return km < 10 ? `${km.toFixed(1)} km` : `${Math.round(km)} km`;
}

export function getLastUserLocation() {
  return lastUserLocation ? { ...lastUserLocation } : null;
}

/**
 * Strictly opt-in GPS request — must only be invoked from an explicit user tap/gesture.
 */
export function requestUserLocation(opts = {}) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Location is unavailable on this device.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = {
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
          ts: Date.now()
        };
        lastUserLocation = loc;
        resolve({ ...loc });
      },
      (err) => {
        const msg = err?.code === 1
          ? 'Location permission was denied.'
          : err?.code === 3
            ? 'Location request timed out.'
            : 'Could not determine location.';
        reject(new Error(msg));
      },
      {
        enableHighAccuracy: true,
        timeout: opts.timeout || 10000,
        maximumAge: opts.maximumAge ?? 45000
      }
    );
  });
}

function normText(s) {
  return String(s || '').normalize('NFKC').toLowerCase().trim();
}

export function fuzzyMatchScore(query, candidate) {
  const q = normText(query);
  if (!q) return 0.5;
  const fields = [candidate?.name, candidate?.jp, candidate?.city, candidate?.address, candidate?.label]
    .map(normText)
    .filter(Boolean);
  if (!fields.length) return 0;

  let best = 0;
  for (const f of fields) {
    if (f === q) return 1.0;
    if (f.startsWith(q)) best = Math.max(best, 0.92);
    else if (f.includes(q)) best = Math.max(best, 0.78);
  }
  const tokens = q.split(/[\s,·・/\\-]+/).filter((w) => w.length >= 2);
  if (tokens.length) {
    const joined = fields.join(' ');
    const matched = tokens.filter((tok) => joined.includes(tok)).length;
    best = Math.max(best, (matched / tokens.length) * 0.72);
  }
  return best;
}

/**
 * Computes active day's previous stop and spatial centroid for anticipatory ranking.
 */
export function computeAnchorContext(tr, dayId) {
  if (!tr || !Array.isArray(tr.spots)) return { prevStop: null, dayCentroid: null, tripCentroid: null };
  const spotById = new Map(tr.spots.map((s) => [s.id, s]));
  const day = Array.isArray(tr.days) ? (tr.days.find((d) => d.id === dayId) || tr.days[0]) : null;

  const dayCoords = [];
  if (day && Array.isArray(day.items)) {
    for (const it of day.items) {
      const s = it?.spotId ? spotById.get(it.spotId) : null;
      if (s && isValidCoord(s.lat, s.lon)) dayCoords.push(s);
    }
  }
  const prevStop = dayCoords.length ? dayCoords[dayCoords.length - 1] : null;
  const centroidOf = (arr) => {
    if (!arr.length) return null;
    const sum = arr.reduce((acc, p) => ({ lat: acc.lat + Number(p.lat), lon: acc.lon + Number(p.lon) }), { lat: 0, lon: 0 });
    return { lat: sum.lat / arr.length, lon: sum.lon / arr.length };
  };
  const allValid = tr.spots.filter((s) => !s.backup && isValidCoord(s.lat, s.lon));
  return {
    prevStop,
    dayCentroid: centroidOf(dayCoords),
    tripCentroid: centroidOf(allValid)
  };
}

function isZhLang(lang) {
  if (lang === 'zh') return true;
  if (lang === 'en') return false;
  try {
    return document.documentElement?.lang?.startsWith('zh') || localStorage.getItem('trip-lang') === 'zh';
  } catch {
    return false;
  }
}

/**
 * Ranks candidate places using live GPS + active day's previous stop + day/trip centroid + fuzzy query match.
 * Attaches { score (0..100), confidence ('high'|'medium'|'low'), distanceFromUserKm, distanceFromPrevKm, distanceKm, reason }.
 */
export function rankCandidates(candidates, context = {}) {
  const {
    query = '',
    userPos = null,
    prevStop = null,
    dayCentroid = null,
    tripCentroid = null,
    preferredCat = '',
    lang
  } = context;

  const zh = isZhLang(lang);
  const hasUser = Boolean(userPos && isValidCoord(userPos.lat, userPos.lon));
  const hasPrev = Boolean(prevStop && isValidCoord(prevStop.lat, prevStop.lon));
  const anchor = dayCentroid || tripCentroid || prevStop || userPos || null;
  const hasAnchor = Boolean(anchor && isValidCoord(anchor.lat, anchor.lon));

  return (Array.isArray(candidates) ? candidates : [])
    .filter((c) => c && c.name)
    .map((c) => {
      const hasLL = isValidCoord(c.lat, c.lon);
      const distUser = hasUser && hasLL ? haversineKm(userPos, c) : Infinity;
      const distPrev = hasPrev && hasLL ? haversineKm(prevStop, c) : Infinity;
      const distAnchor = hasAnchor && hasLL ? haversineKm(anchor, c) : Infinity;

      const textScore = fuzzyMatchScore(query, c); // 0..1
      // Exponential proximity decay curves (0..1)
      const userProx = Number.isFinite(distUser) ? Math.exp(-distUser / 4.0) : 0;
      const prevProx = Number.isFinite(distPrev) ? Math.exp(-distPrev / 5.5) : 0;
      const anchorProx = Number.isFinite(distAnchor) ? Math.exp(-distAnchor / 18.0) : 0;
      const metaBonus = (c.address ? 0.05 : 0) + (c.hours ? 0.03 : 0) + (preferredCat && c.cat === preferredCat ? 0.07 : 0);

      let rawScore;
      if (query.trim()) {
        rawScore = textScore * 0.50 + userProx * 0.22 + prevProx * 0.18 + anchorProx * 0.10 + metaBonus;
      } else {
        rawScore = userProx * 0.44 + prevProx * 0.36 + anchorProx * 0.15 + metaBonus;
      }
      if (!hasLL) rawScore *= 0.65;

      const score = Math.max(1, Math.min(99, Math.round(rawScore * 100)));
      const confidence = score >= 70 ? 'high' : score >= 42 ? 'medium' : 'low';

      const reasons = [];
      if (Number.isFinite(distUser) && distUser <= 25) {
        reasons.push(zh ? `距離你 ${formatDistance(distUser)}` : `${formatDistance(distUser)} from you`);
      }
      if (Number.isFinite(distPrev) && distPrev <= 30) {
        const prevLabel = prevStop?.name ? prevStop.name.slice(0, 22) : (zh ? '上一站' : 'previous stop');
        reasons.push(zh ? `距 ${prevLabel} ${formatDistance(distPrev)}` : `${formatDistance(distPrev)} from ${prevLabel}`);
      } else if (Number.isFinite(distAnchor) && distAnchor <= 50 && !reasons.length) {
        reasons.push(zh ? `距路線 ${formatDistance(distAnchor)}` : `${formatDistance(distAnchor)} from day route`);
      }
      if (textScore >= 0.9 && query.trim()) reasons.push(zh ? '完全相符' : 'Exact name match');

      const distanceKm = Number.isFinite(distUser)
        ? distUser
        : Number.isFinite(distPrev)
          ? distPrev
          : Number.isFinite(distAnchor)
            ? distAnchor
            : null;

      return {
        ...c,
        lat: hasLL ? Number(c.lat) : NaN,
        lon: hasLL ? Number(c.lon) : NaN,
        score,
        confidence,
        distanceFromUserKm: Number.isFinite(distUser) ? distUser : null,
        distanceFromPrevKm: Number.isFinite(distPrev) ? distPrev : null,
        distanceKm,
        reason: reasons.slice(0, 2).join(' · ') || (c.city || (zh ? '地圖搜尋結果' : 'Map result'))
      };
    })
    .sort((a, b) => b.score - a.score || (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
}

function normalizePhotonFeatures(data) {
  const seen = new Set();
  return (data?.features || []).flatMap((f) => {
    const p = f?.properties || {};
    const coords = f?.geometry?.coordinates;
    const lon = Array.isArray(coords) ? Number(coords[0]) : NaN;
    const lat = Array.isArray(coords) ? Number(coords[1]) : NaN;
    const name = String(p.name || p.street || p.city || p.locality || '').trim();
    if (!name || !isValidCoord(lat, lon)) return [];
    const city = String(p.city || p.locality || p.county || p.state || '').trim();
    const addrParts = [p.street, p.housenumber, p.district, p.city, p.state, p.country].filter(Boolean);
    const address = addrParts.join(', ');
    const key = `${normText(name)}@${lat.toFixed(3)},${lon.toFixed(3)}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{
      name,
      jp: '',
      city,
      address: address || city,
      label: [name, city, p.state && p.state !== city ? p.state : ''].filter(Boolean).join(', '),
      lat,
      lon,
      osmValue: String(p.osm_value || ''),
      source: 'Photon'
    }];
  });
}

const CAT_KEYWORDS = {
  any: 'restaurant cafe shop',
  food: 'restaurant cafe',
  sights: 'museum temple park attraction',
  shopping: 'shopping mall store',
  pharmacy: 'pharmacy drugstore',
  hobby: 'vintage thrift bookstore hobby'
};

const DIRECT_OVERPASS_SELECTORS = {
  any: ['[amenity~"^(restaurant|cafe|fast_food)$"]', '[shop~"^(clothes|second_hand|variety_store|chemist|books|hobby)$"]'],
  food: ['[amenity~"^(restaurant|cafe|fast_food)$"]'],
  sights: ['[tourism~"^(attraction|museum|viewpoint)$"]', '[historic~"^(castle|shrine|temple)$"]'],
  shopping: ['[shop~"^(mall|department_store|variety_store|clothes|gift)$"]'],
  pharmacy: ['[amenity="pharmacy"]', '[shop="chemist"]'],
  hobby: ['[shop~"^(second_hand|trading_cards|games|toys|hobby|books|music)$"]']
};

function normalizeOverpassClient(data, limit = 18) {
  const seen = new Set();
  const out = [];
  for (const e of data?.elements || []) {
    const g = e?.tags || {};
    const lat = Number(e.lat ?? e.center?.lat);
    const lon = Number(e.lon ?? e.center?.lon);
    const name = String(g['name:en'] || g.name || g['name:ja'] || g['name:zh'] || '').trim();
    if (!name || !isValidCoord(lat, lon)) continue;
    const key = `${normText(name)}@${lat.toFixed(3)},${lon.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      name,
      jp: String(g['name:ja'] || g.name || '').trim(),
      city: String(g['addr:city'] || g['addr:suburb'] || g['addr:quarter'] || '').trim(),
      address: [g['addr:street'], g['addr:housenumber'], g['addr:suburb'], g['addr:city']].filter(Boolean).join(', '),
      hours: String(g.opening_hours || ''),
      lat,
      lon,
      source: 'OpenStreetMap'
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Parses Google Maps, Apple Maps, and raw "lat, lon" coordinates offline.
 */
export function extractCoordsFromMapUrl(rawInput) {
  const raw = String(rawInput || '').trim();
  const out = { url: raw, lat: NaN, lon: NaN, name: '', address: '', provider: 'unknown', isShort: false };
  if (!raw) return out;

  const rawCoords = raw.match(/^\s*(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})\s*$/);
  if (rawCoords) {
    const lat = Number(rawCoords[1]);
    const lon = Number(rawCoords[2]);
    if (isValidCoord(lat, lon)) {
      out.lat = Number(lat.toFixed(6));
      out.lon = Number(lon.toFixed(6));
      out.provider = 'coords';
      return out;
    }
  }

  let u = null;
  try { u = new URL(raw); } catch {}
  const host = u ? u.hostname.toLowerCase() : '';
  if (host === 'maps.apple.com') out.provider = 'apple';
  else if (host.includes('google') || host === 'goo.gl' || host === 'g.co' || host === 'maps.app.goo.gl') out.provider = 'google';

  const llParam = u ? (u.searchParams.get('ll') || u.searchParams.get('sll') || '') : '';
  const m = raw.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)
    || raw.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/)
    || llParam.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/)
    || raw.match(/[?&](?:q|query|ll|destination|center)=(-?\d+(?:\.\d+)?)(?:,|%2C)\s*(-?\d+(?:\.\d+)?)/i);

  if (m) {
    const lat = Number(m[1]);
    const lon = Number(m[2]);
    if (isValidCoord(lat, lon)) {
      out.lat = Number(lat.toFixed(6));
      out.lon = Number(lon.toFixed(6));
    }
  }

  const p = raw.match(/\/place\/([^/@?]+)/);
  if (p) {
    try { out.name = decodeURIComponent(p[1].replace(/\+/g, ' ')).trim(); } catch {}
  }
  if (!out.name && u) {
    const q = u.searchParams.get('q') || u.searchParams.get('name') || u.searchParams.get('query') || '';
    if (q && !/^\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*$/.test(q)) {
      out.name = q.trim().slice(0, 120);
    }
  }
  if (u) {
    const addr = u.searchParams.get('address') || '';
    if (addr) out.address = addr.trim().slice(0, 200);
  }
  out.isShort = !isValidCoord(out.lat, out.lon)
    && /(?:maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/(?:kgs|maps)|xhslink\.com)/i.test(raw);
  return out;
}

/**
 * Resolves Google/Apple Maps share links & mobile short links into coordinates + place metadata.
 * Tier 1: offline URL parse -> Tier 2: native iOS TripShareIntake -> Tier 3: Cloudflare Edge /api/geo/resolve-link.
 */
export async function resolveMapLink(rawUrl, opts = {}) {
  const parsed = extractCoordsFromMapUrl(rawUrl);
  if (isValidCoord(parsed.lat, parsed.lon)) {
    return { ok: true, ...parsed, finalUrl: parsed.url, via: 'offline' };
  }
  if (!/^https?:\/\//i.test(parsed.url)) {
    return { ok: false, ...parsed, via: 'invalid' };
  }

  // Native iOS ShareExtensionPlugin can follow short links without CORS limits
  if (typeof window !== 'undefined' && window.__tpShareIntake?.resolveShortUrl) {
    try {
      const nativeRes = await window.__tpShareIntake.resolveShortUrl(parsed.url);
      if (nativeRes?.finalUrl) {
        const after = extractCoordsFromMapUrl(nativeRes.finalUrl);
        return {
          ok: isValidCoord(after.lat, after.lon) || Boolean(after.name),
          ...after,
          name: after.name || parsed.name,
          address: after.address || parsed.address,
          finalUrl: nativeRes.finalUrl,
          via: 'ios-native'
        };
      }
    } catch {}
  }

  const workerBase = getWorkerBaseUrl();
  if (workerBase) {
    try {
      const qs = new URLSearchParams({ url: parsed.url });
      const res = await fetch(`${workerBase}/api/geo/resolve-link?${qs.toString()}`, { signal: opts.signal });
      if (res.ok) {
        const j = await res.json();
        return {
          ok: isValidCoord(j.lat, j.lon) || Boolean(j.name),
          url: parsed.url,
          finalUrl: j.finalUrl || parsed.url,
          lat: Number.isFinite(Number(j.lat)) ? Number(j.lat) : NaN,
          lon: Number.isFinite(Number(j.lon)) ? Number(j.lon) : NaN,
          name: j.name || parsed.name || '',
          address: j.address || parsed.address || '',
          provider: j.provider || parsed.provider,
          isShort: parsed.isShort,
          via: 'worker'
        };
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
    }
  }

  return { ok: false, ...parsed, via: 'unavailable' };
}

/**
 * GPS + context-aware place search. Prefers native iOS MapKit ($0) -> Cloudflare Edge /api/geo/search,
 * falling back cleanly to Photon and Nominatim.
 */
export async function searchPlaces(query, context = {}) {
  const q = String(query || '').trim().slice(0, 120);
  if (!q) return [];
  const { signal, lang = 'en', limit = 10, trip: tr, dayId } = context;
  const anchorCtx = tr ? computeAnchorContext(tr, dayId) : {};
  const userPos = context.userPos || getLastUserLocation();
  const prevStop = context.prevStop || anchorCtx.prevStop || null;
  const dayCentroid = context.dayCentroid || anchorCtx.dayCentroid || null;
  const tripCentroid = context.tripCentroid || anchorCtx.tripCentroid || null;
  const bias = userPos || prevStop || dayCentroid || tripCentroid || null;

  let raw = [];
  if (typeof window !== 'undefined' && window.__tpMapKitSearch?.isAvailable?.()) {
    try {
      raw = await window.__tpMapKitSearch.searchPlaces({
        query: q,
        lat: bias?.lat,
        lon: bias?.lon,
        limit
      });
    } catch {}
  }

  const workerBase = getWorkerBaseUrl();
  if (!raw.length && workerBase) {
    try {
      const qs = new URLSearchParams({ q, limit: String(Math.min(20, Math.max(1, limit))) });
      if (lang === 'zh' || lang === 'ja' || lang === 'en') qs.set('lang', lang);
      if (bias && isValidCoord(bias.lat, bias.lon)) {
        qs.set('lat', String(roundCoord(bias.lat, 3)));
        qs.set('lon', String(roundCoord(bias.lon, 3)));
      }
      const res = await fetch(`${workerBase}/api/geo/search?${qs.toString()}`, { signal });
      if (res.ok) {
        const j = await res.json();
        if (Array.isArray(j.results)) raw = j.results;
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
    }
  }

  if (!raw.length) {
    try {
      const qs = new URLSearchParams({ q, limit: String(Math.min(12, Math.max(1, limit))) });
      if (lang === 'en') qs.set('lang', 'en');
      if (bias && isValidCoord(bias.lat, bias.lon)) {
        qs.set('lat', String(roundCoord(bias.lat, 3)));
        qs.set('lon', String(roundCoord(bias.lon, 3)));
      }
      const res = await fetch(`https://photon.komoot.io/api?${qs.toString()}`, { signal });
      if (res.ok) raw = normalizePhotonFeatures(await res.json());
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
    }
  }

  if (!raw.length) {
    try {
      const accept = lang === 'zh' ? 'zh-HK,zh-TW,ja,en' : 'en,ja';
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=${encodeURIComponent(accept)}&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
      if (res.ok) {
        const arr = await res.json();
        raw = (arr || []).flatMap((h) => {
          const lat = Number(h.lat);
          const lon = Number(h.lon);
          if (!isValidCoord(lat, lon)) return [];
          const name = String(h.name || String(h.display_name || '').split(',')[0] || '').trim();
          return name ? [{ name, jp: '', city: '', address: String(h.display_name || ''), label: String(h.display_name || name), lat, lon, source: 'Nominatim' }] : [];
        });
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
    }
  }

  return rankCandidates(raw, { query: q, userPos, prevStop, dayCentroid, tripCentroid, lang });
}

async function queryDirectOverpass(lat, lon, radiusM, category, limit, signal) {
  const selectors = DIRECT_OVERPASS_SELECTORS[category] || DIRECT_OVERPASS_SELECTORS.any;
  const ql = `[out:json][timeout:8];(${selectors.map((s) => `nwr${s}(around:${radiusM},${lat.toFixed(4)},${lon.toFixed(4)});`).join('')});out center ${Math.min(48, limit * 2)};`;
  const timeoutSig = AbortSignal?.timeout ? AbortSignal.timeout(9500) : null;
  const combined = signal && timeoutSig && AbortSignal.any ? AbortSignal.any([signal, timeoutSig]) : (signal || timeoutSig);
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: ql }),
    signal: combined || undefined
  });
  if (!res.ok) return [];
  return normalizeOverpassClient(await res.json(), limit);
}

/**
 * Nearby POI search:
 * 1) Native iOS MapKit ($0) -> 2) Cloudflare Edge (/api/geo/nearby) -> 3) Parallel Photon + compact Overpass fallback.
 */
export async function findNearby(lat, lon, opts = {}) {
  if (!isValidCoord(lat, lon)) return [];
  const {
    radiusM = 2000,
    category = 'any',
    limit = 20,
    signal,
    trip: tr,
    dayId,
    lang
  } = opts;
  const rLat = roundCoord(lat, 3);
  const rLon = roundCoord(lon, 3);
  const clampedR = Math.max(200, Math.min(12000, Math.round(Number(radiusM) || 2000)));
  const workerBase = getWorkerBaseUrl();
  let rows = [];

  if (typeof window !== 'undefined' && window.__tpMapKitSearch?.isAvailable?.()) {
    try {
      rows = await window.__tpMapKitSearch.findNearby({
        lat,
        lon,
        radiusM: clampedR,
        category,
        query: opts.query || '',
        limit
      });
    } catch {}
  }

  if (!rows.length && workerBase) {
    try {
      const qs = new URLSearchParams({
        lat: String(rLat),
        lon: String(rLon),
        radius: String(clampedR),
        category: String(category || 'any'),
        limit: String(Math.max(1, Math.min(25, limit)))
      });
      const res = await fetch(`${workerBase}/api/geo/nearby?${qs.toString()}`, { signal });
      if (res.ok) {
        const j = await res.json();
        if (Array.isArray(j.results)) rows = j.results;
      }
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
    }
  }

  if (!rows.length) {
    const kw = CAT_KEYWORDS[category] || CAT_KEYWORDS.any;
    const photonQs = new URLSearchParams({ q: kw, lat: String(rLat), lon: String(rLon), limit: '15' });
    const [photonRows, overpassRows] = await Promise.all([
      fetch(`https://photon.komoot.io/api?${photonQs.toString()}`, { signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => (j ? normalizePhotonFeatures(j).filter((p) => haversineKm({ lat, lon }, p) <= 6) : []))
        .catch((err) => { if (err?.name === 'AbortError') throw err; return []; }),
      queryDirectOverpass(rLat, rLon, clampedR, category, limit, signal)
        .catch((err) => { if (err?.name === 'AbortError') throw err; return []; })
    ]);
    rows = [...overpassRows, ...photonRows];
    if (!rows.length && clampedR < 2200) {
      rows = await queryDirectOverpass(rLat, rLon, 2500, category, limit, signal)
        .catch((err) => { if (err?.name === 'AbortError') throw err; return []; });
    }
  }

  const anchorCtx = tr ? computeAnchorContext(tr, dayId) : {};
  return rankCandidates(rows, {
    userPos: opts.userPos || getLastUserLocation() || { lat, lon },
    prevStop: opts.prevStop || anchorCtx.prevStop,
    dayCentroid: opts.dayCentroid || anchorCtx.dayCentroid,
    tripCentroid: opts.tripCentroid || anchorCtx.tripCentroid,
    lang
  });
}

/**
 * Interactive one-handed Pin Confirmation Harness.
 * Shows distance, address, confidence badge, editable name/category, and draggable MapLibre GL preview pin.
 * 100% XSS-safe DOM creation (zero innerHTML).
 */
export function openPinConfirmHarness(candidate, opts = {}) {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(candidate || null);
      return;
    }

    const existing = document.getElementById('tp-pin-confirm-overlay');
    if (existing) existing.remove();

    const state = {
      name: String(candidate?.name || '').trim(),
      jp: String(candidate?.jp || '').trim(),
      city: String(candidate?.city || '').trim(),
      address: String(candidate?.address || candidate?.label || '').trim(),
      cat: String(candidate?.cat || opts.defaultCat || 'sights'),
      lat: Number(candidate?.lat),
      lon: Number(candidate?.lon),
      confidence: candidate?.confidence || 'medium',
      score: Number(candidate?.score) || 70,
      reason: String(candidate?.reason || ''),
      hours: String(candidate?.hours || ''),
      link: safeHttpUrl(candidate?.link || '')
    };

    const overlay = document.createElement('div');
    overlay.id = 'tp-pin-confirm-overlay';
    overlay.className = 'tp-pin-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Confirm map pin');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2200;background:var(--backdrop-scrim,rgba(15,23,42,.52));display:flex;align-items:flex-end;justify-content:center;padding:0;';

    const card = document.createElement('div');
    card.className = 'tp-pin-sheet';
    card.style.cssText = 'width:100%;max-width:460px;background:var(--surface,#fff);color:var(--ink,#111827);border-radius:26px 26px 0 0;padding:12px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:var(--shadow-sheet,0 -12px 40px rgba(0,0,0,.22));max-height:88dvh;overflow-y:auto;';

    const grab = document.createElement('div');
    grab.style.cssText = 'width:38px;height:4px;border-radius:999px;background:var(--line-strong,rgba(100,116,139,.35));margin:0 auto 10px;';

    const isZh = document.documentElement.lang.startsWith('zh') || (() => { try { return localStorage.getItem('trip-lang') === 'zh'; } catch { return false; } })();
    const header = document.createElement('div');
    header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;';
    const title = document.createElement('h3');
    title.textContent = isZh ? '確認地點位置' : 'Confirm Pin Location';
    title.style.cssText = 'margin:0;font-size:17px;font-weight:700;letter-spacing:-.01em;';

    const badge = document.createElement('span');
    const confColors = {
      high: 'background:var(--pos-tint,#dcfce7);color:var(--pos,#166534);',
      medium: 'background:var(--warn-tint,#fef9c3);color:var(--warn,#854d0e);',
      low: 'background:var(--neg-tint,#fee2e2);color:var(--neg,#991b1b);'
    };
    badge.style.cssText = `font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;font-variant-numeric:tabular-nums;${confColors[state.confidence] || confColors.medium}`;
    badge.textContent = state.confidence === 'high'
      ? `${isZh ? '高準確度' : 'High match'} · ${state.score}%`
      : state.confidence === 'medium'
        ? `${isZh ? '請確認圖釘' : 'Verify pin'} · ${state.score}%`
        : `${isZh ? '低信心度' : 'Low confidence'} · ${state.score}%`;
    header.append(title, badge);

    // Interactive mini MapLibre preview
    const mapBox = document.createElement('div');
    mapBox.style.cssText = 'width:100%;height:176px;border-radius:14px;overflow:hidden;background:var(--surface-2,#e2e8f0);position:relative;margin-bottom:10px;border:1px solid var(--line,rgba(15,23,42,.08));';

    const coordPill = document.createElement('div');
    coordPill.style.cssText = 'position:absolute;left:8px;bottom:8px;z-index:2;background:rgba(15,23,42,.82);color:#fff;font-size:12px;padding:4px 8px;border-radius:8px;font-variant-numeric:tabular-nums;pointer-events:none;';
    const updateCoordPill = () => {
      coordPill.textContent = isValidCoord(state.lat, state.lon)
        ? `${state.lat.toFixed(5)}, ${state.lon.toFixed(5)} · ${isZh ? '拖曳圖釘微調位置' : 'Drag pin to fine-tune'}`
        : (isZh ? '未有位置' : 'No coordinates set');
    };
    updateCoordPill();
    mapBox.append(coordPill);

    const metaWrap = document.createElement('div');
    metaWrap.style.cssText = 'display:grid;gap:8px;margin-bottom:14px;';

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.value = state.name;
    nameInput.maxLength = 160;
    nameInput.setAttribute('aria-label', isZh ? '地點名稱' : 'Place name');
    nameInput.placeholder = isZh ? '地點名稱' : 'Place name';
    nameInput.style.cssText = 'width:100%;min-height:44px;padding:10px 12px;border-radius:12px;border:1px solid var(--line-strong,rgba(15,23,42,.16));background:var(--surface,#fff);color:var(--ink,#111827);font-size:16px;font-weight:600;box-sizing:border-box;';

    const addrLine = document.createElement('p');
    addrLine.style.cssText = 'margin:0;font-size:13px;color:var(--muted,#52606d);line-height:1.4;';
    addrLine.textContent = state.address || state.city || (isZh ? '已驗證地圖座標' : 'Verified map coordinate');

    const distLine = document.createElement('p');
    distLine.style.cssText = 'margin:0;font-size:13px;font-weight:600;color:var(--accent-vivid,#0e7490);font-variant-numeric:tabular-nums;';
    distLine.textContent = state.reason || (candidate?.distanceKm != null ? `${formatDistance(candidate.distanceKm)} ${isZh ? '距離' : 'away'}` : (isZh ? '準備標記' : 'Ready to pin'));

    metaWrap.append(nameInput, addrLine, distLine);

    const foot = document.createElement('div');
    foot.style.cssText = 'display:grid;grid-template-columns:1fr 1.6fr;gap:10px;';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = isZh ? '取消' : 'Cancel';
    cancelBtn.style.cssText = 'min-height:48px;border-radius:14px;border:1px solid var(--line-strong,rgba(15,23,42,.15));background:var(--surface-2,transparent);color:var(--ink,inherit);font-size:15px;font-weight:600;';

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.textContent = opts.confirmLabel || (isZh ? '確認圖釘' : 'Confirm Pin');
    confirmBtn.style.cssText = 'min-height:48px;border-radius:14px;border:0;background:var(--accent,#183a63);color:var(--accent-ink,#fff);font-size:15px;font-weight:700;';

    foot.append(cancelBtn, confirmBtn);
    card.append(grab, header, mapBox, metaWrap, foot);
    overlay.append(card);
    document.body.append(overlay);

    let miniMap = null;
    const cleanup = (val) => {
      try { miniMap?.remove(); } catch {}
      miniMap = null;
      overlay.remove();
      resolve(val);
    };

    cancelBtn.addEventListener('click', () => cleanup(null));
    overlay.addEventListener('click', (e) => { if (e.target === overlay) cleanup(null); });
    confirmBtn.addEventListener('click', () => {
      const trimmed = nameInput.value.trim();
      if (!trimmed) { nameInput.focus(); return; }
      cleanup({ ...state, name: trimmed });
    });

    // Mount lightweight MapLibre GL mini-map with draggable confirmation marker
    if (typeof window !== 'undefined' && window.maplibregl && isValidCoord(state.lat, state.lon)) {
      const isDark = Boolean(window.matchMedia?.('(prefers-color-scheme: dark)')?.matches);
      try {
        miniMap = new window.maplibregl.Map({
          container: mapBox,
          style: isDark ? 'https://tiles.openfreemap.org/styles/dark' : 'https://tiles.openfreemap.org/styles/positron',
          center: [state.lon, state.lat],
          zoom: 15.2,
          attributionControl: false,
          dragRotate: false,
          touchPitch: false
        });
        const marker = new window.maplibregl.Marker({ color: '#0a7a5c', draggable: true })
          .setLngLat([state.lon, state.lat])
          .addTo(miniMap);
        marker.on('dragend', () => {
          const ll = marker.getLngLat();
          state.lat = Number(ll.lat.toFixed(6));
          state.lon = Number(ll.lng.toFixed(6));
          state.confidence = 'high';
          state.score = 99;
          badge.textContent = isZh ? '手動標記 · 99%' : 'Pinned manually · 99%';
          badge.style.cssText = 'font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;background:#dcfce7;color:#166534;';
          updateCoordPill();
        });
      } catch {
        // Headless/offline fallback keeps clean coordinate pill
      }
    }
  });
}

if (typeof window !== 'undefined') {
  window.__tpGeoEngine = {
    searchPlaces,
    findNearby,
    rankCandidates,
    computeAnchorContext,
    openPinConfirmHarness,
    requestUserLocation,
    getLastUserLocation,
    extractCoordsFromMapUrl,
    resolveMapLink,
    haversineKm,
    formatDistance,
    roundCoord
  };
}
