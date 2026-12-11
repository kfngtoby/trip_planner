// iOS 18 Native On-Device Translation Bridge + Client-Side PII Scrubber
// + Automatic hook into locale.js `langchange` event (EN / 中 toggle).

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

function getActiveTrip() {
  if (typeof window.trip === 'function') {
    const tr = window.trip();
    if (tr) return tr;
  }
  const trips = window.db?.trips;
  if (!Array.isArray(trips) || !trips.length) return null;
  const m = String(location.hash || '').match(/^#\/trip\/([^/?#]+)/);
  if (m) {
    const byHash = trips.find((t) => t && t.id === decodeURIComponent(m[1]));
    if (byHash) return byHash;
  }
  return trips.find((t) => t && t._vaultId) || null;
}

function persistTrip(tr) {
  if (tr?._vaultId && window.__tpVault?.persist) {
    window.__tpVault.persist(tr);
  }
  if (typeof window.saveDb === 'function') window.saveDb();
}

function notifyUser(msg) {
  if (typeof window.toast === 'function') {
    window.toast(msg);
    return;
  }
  const el = document.getElementById('toast');
  if (el) {
    el.textContent = msg;
    el.hidden = false;
    setTimeout(() => { el.hidden = true; }, 4200);
  }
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
  const tr = getActiveTrip();
  const day = tr?.days?.find((d) => d.id === dayId);
  if (!day || !Array.isArray(day.items) || !day.items.length) return { count: 0 };

  const isZh = target.toLowerCase().startsWith('zh');
  const fields = [];
  day.items.forEach((it) => {
    if (it.title && (!isZh || !it.zh?.title)) fields.push({ obj: it, key: 'title', text: it.title });
    if (it.note && (!isZh || !it.zh?.note)) fields.push({ obj: it, key: 'note', text: it.note });
  });
  if (!fields.length) return { count: 0 };

  const outputs = await translateTextsOnDevice(fields.map((f) => f.text), { source, target });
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

  persistTrip(tr);
  if (typeof window.renderDaysTab === 'function') window.renderDaysTab();
  return { count: fields.length, onDevice: true };
}

export async function translateActiveTripMissing(targetLang = 'zh') {
  const tr = getActiveTrip();
  if (!tr || !Array.isArray(tr.days)) return { count: 0 };

  const isZh = targetLang === 'zh';
  const missingDays = tr.days.filter((d) => (d.items || []).some((it) =>
    isZh ? ((it.title && !it.zh?.title) || (it.note && !it.zh?.note)) : false
  ));
  if (!missingDays.length) return { count: 0 };

  const status = await isOnDeviceTranslationAvailable();
  if (!status?.available) {
    notifyUser(isZh
      ? '本機離線翻譯需使用 iOS 18+ 原生 App（可在「設定 → 翻譯 → 已下載語言」安裝語言包）。'
      : 'Install the iOS 18+ app & offline language pack (Settings → Apps → Translate) for private on-device translation.');
    return { count: 0, available: false };
  }

  let total = 0;
  try {
    for (const d of missingDays) {
      const r = await translateDayItinerary(d.id, {
        source: isZh ? 'en' : 'zh-Hant',
        target: isZh ? 'zh-Hant' : 'en'
      });
      total += r.count || 0;
    }
    if (total > 0) {
      notifyUser(isZh ? `已於本機離線翻譯 ${total} 項行程內容` : `Translated ${total} itinerary fields on-device`);
    }
  } catch {
    notifyUser(isZh
      ? '請先到 iOS「設定 → App → 翻譯 → 已下載的語言」下載繁體中文語言包，即可完全離線翻譯。'
      : 'Please download the offline language pack in iOS Settings → Apps → Translate → Downloaded Languages.');
  }
  return { count: total, onDevice: true };
}

function wireLanguageToggleHook() {
  window.addEventListener('langchange', () => {
    const lang = window.language || (document.documentElement.lang?.startsWith('zh') ? 'zh' : 'en');
    if (lang === 'zh') {
      setTimeout(() => {
        translateActiveTripMissing('zh').catch(() => {});
      }, 120);
    }
  });
}

if (typeof window !== 'undefined') {
  window.__tpTranslation = {
    isAvailable: isOnDeviceTranslationAvailable,
    translateTexts: translateTextsOnDevice,
    translateDay: translateDayItinerary,
    translateActiveTripMissing,
    scrubPii,
    restorePii
  };
  wireLanguageToggleHook();
}
