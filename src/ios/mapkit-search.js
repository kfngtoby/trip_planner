/* JavaScript bridge to native Apple MapKit POI & forward-query search plugin. */

import { isNativeIOS, getNativePlugin } from './capacitor-bridge.js';

function getPlugin() {
  if (!isNativeIOS()) return null;
  return getNativePlugin('TripMapKitSearch');
}

function normalizeMapKitItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((it) => {
      const lat = Number(it?.lat);
      const lon = Number(it?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
      const name = String(it?.name || '').trim();
      if (!name) return null;
      const address = String(it?.address || '').trim();
      const rawCat = String(it?.category || '').toLowerCase();
      let cat = 'sights';
      if (/restaurant|cafe|bakery|food|brewery|winery/.test(rawCat)) cat = 'food';
      else if (/pharmacy|drug/.test(rawCat)) cat = 'shopping';
      else if (/store|mall|market|shop/.test(rawCat)) cat = 'shopping';
      return {
        name,
        address,
        lat,
        lon,
        cat,
        phone: String(it?.phone || ''),
        gmaps: `https://maps.apple.com/?ll=${lat.toFixed(6)},${lon.toFixed(6)}&q=${encodeURIComponent(name)}`,
        source: 'mapkit'
      };
    })
    .filter(Boolean);
}

export async function searchNearbyMapKit({ lat, lon, category = 'all', query = '', radiusKm = 2.5 } = {}) {
  const plugin = getPlugin();
  if (!plugin || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon))) return [];
  try {
    const res = await plugin.searchNearby({
      lat: Number(lat),
      lon: Number(lon),
      category: String(category || 'all'),
      query: String(query || '').slice(0, 120),
      radiusKm: Number(radiusKm) || 2.5
    });
    return normalizeMapKitItems(res?.results);
  } catch {
    return [];
  }
}

export async function resolveQueryMapKit(query, opts = {}) {
  const plugin = getPlugin();
  const clean = String(query || '').trim();
  if (!plugin || !clean) return [];
  try {
    const payload = { query: clean.slice(0, 200) };
    if (Number.isFinite(Number(opts.lat)) && Number.isFinite(Number(opts.lon))) {
      payload.lat = Number(opts.lat);
      payload.lon = Number(opts.lon);
    }
    const res = await plugin.resolveQuery(payload);
    return normalizeMapKitItems(res?.results);
  } catch {
    return [];
  }
}

async function findNearbyAdapter({ lat, lon, radiusM, radiusKm, category = 'all', query = '', limit = 15 } = {}) {
  const km = Number.isFinite(Number(radiusKm))
    ? Number(radiusKm)
    : (Number(radiusM) > 0 ? Number(radiusM) / 1000 : 2.5);
  const items = await searchNearbyMapKit({ lat, lon, category, query, radiusKm: km });
  const max = Math.max(1, Math.min(25, Number(limit) || 15));
  return items.slice(0, max);
}

async function searchPlacesAdapter(arg, opts = {}) {
  const cfg = typeof arg === 'object' && arg !== null ? arg : { query: arg, ...opts };
  const items = await resolveQueryMapKit(cfg.query, { lat: cfg.lat, lon: cfg.lon });
  const max = Math.max(1, Math.min(25, Number(cfg.limit) || 10));
  return items.slice(0, max);
}

if (typeof window !== 'undefined') {
  window.__tpMapKitSearch = {
    isAvailable: () => Boolean(getPlugin()),
    findNearby: findNearbyAdapter,
    searchPlaces: searchPlacesAdapter,
    searchNearby: searchNearbyMapKit,
    resolveQuery: resolveQueryMapKit
  };
}
