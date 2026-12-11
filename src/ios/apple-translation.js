// iOS 18 Native On-Device Translation Bridge + Client-Side PII Scrubber.
// Zero network egress: translates itinerary items strictly on-device via AppleTranslationPlugin.

const PII_PATTERNS = [
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, // Emails
  /https?:\/\/[^\s)]+/gi,                         // URLs
  /\+?\d[\d\s\-()]{7,}\d/g,                       // Phone numbers
  /\b(?:PNR|REF|CONF|BOOKING)[\s:#-]*[A-Z0-9]{5,10}\b/gi // Booking / PNR codes
];

export function scrubPii(text) {
  let clean = String(text || '');
  const tokens = [];
  PII_PATTERNS.forEach((re) => {
    clean = clean.replace(re, (match) => {
      const key = `__PII_${tokens.length}__`;
      tokens.push({ key, value: match });
      return key;
    });
  });
  return { clean, tokens };
}

export function restorePii(text, tokens) {
  let out = String(text || '');
  (tokens || []).forEach(({ key, value }) => {
    out = out.split(key).join(value);
  });
  return out;
}

function getNativePlugin() {
  return window.Capacitor?.Plugins?.AppleTranslation || null;
}

export async function isOnDeviceTranslationAvailable() {
  const plugin = getNativePlugin();
  if (!plugin || typeof plugin.isAvailable !== 'function') {
    return { available: false, onDevice: false };
  }
  try {
    return await plugin.isAvailable();
  } catch {
    return { available: false, onDevice: false };
  }
}

export async function translateTextsOnDevice(texts, { source = 'en', target = 'zh-Hant' } = {}) {
  const plugin = getNativePlugin();
  if (!plugin || typeof plugin.translateBatch !== 'function') {
    throw new Error('On-device translation is only available in the iOS 18+ native app.');
  }
  const scrubbed = texts.map((t) => scrubPii(t));
  const res = await plugin.translateBatch({
    texts: scrubbed.map((s) => s.clean),
    source,
    target
  });
  const translated = Array.isArray(res?.translations) ? res.translations : [];
  return translated.map((t, i) => restorePii(t, scrubbed[i]?.tokens));
}

export async function translateDayItinerary(dayId, { source = 'en', target = 'zh-Hant' } = {}) {
  const tr = typeof window.trip === 'function' ? window.trip() : null;
  const day = tr?.days?.find((d) => d.id === dayId);
  if (!day || !Array.isArray(day.items) || !day.items.length) return { count: 0 };

  const fields = [];
  day.items.forEach((it) => {
    if (it.title) fields.push({ obj: it, key: 'title', text: it.title });
    if (it.note) fields.push({ obj: it, key: 'note', text: it.note });
  });
  if (!fields.length) return { count: 0 };

  const outputs = await translateTextsOnDevice(fields.map((f) => f.text), { source, target });
  const isZh = target.toLowerCase().startsWith('zh');

  fields.forEach((f, idx) => {
    const out = outputs[idx];
    if (!out) return;
    if (isZh) {
      f.obj.zh = f.obj.zh || {};
      f.obj.zh[f.key] = out;
      f.obj.zh[`_${f.key}`] = f.text;
    } else {
      f.obj[f.key] = out;
    }
  });

  if (typeof window.saveDb === 'function') window.saveDb();
  if (typeof window.renderDaysTab === 'function') window.renderDaysTab();
  return { count: fields.length, onDevice: true };
}

if (typeof window !== 'undefined') {
  window.__tpTranslation = {
    isAvailable: isOnDeviceTranslationAvailable,
    translateTexts: translateTextsOnDevice,
    translateDay: translateDayItinerary,
    scrubPii,
    restorePii
  };
}
