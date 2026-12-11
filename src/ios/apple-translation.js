// Safari Web PWA Translation Helper + Client-Side PII Scrubber
// Hooks into locale.js `langchange` (EN / 中 toggle), translates missing itinerary
// items once with PII scrubbed, caches in item.zh, and persists to encrypted vault.

const PII_PATTERNS = [
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, // Emails
  /https?:\/\/[^\s)]+/gi,                         // URLs
  /\+?\d[\d\s\-()]{7,}\d/g,                       // Phone numbers
  /\b(?:PNR|REF|CONF|BOOKING)[\s:#-]*[A-Z0-9]{5,10}\b/gi // Booking / PNR codes
];

let translating = false;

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
    setTimeout(() => { el.hidden = true; }, 4000);
  }
}

async function translateTextWeb(text, from = 'en', to = 'zh-TW') {
  const { clean, tokens } = scrubPii(text);
  if (!clean.trim()) return text;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=${encodeURIComponent(from)}|${encodeURIComponent(to)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const translated = data?.responseData?.translatedText;
  if (!translated || /MYMEMORY WARNING/i.test(translated)) {
    throw new Error('Translation quota or service error');
  }
  return restorePii(translated, tokens);
}

export async function translateActiveTripMissing() {
  if (translating) return { count: 0 };
  const tr = getActiveTrip();
  if (!tr || !Array.isArray(tr.days)) return { count: 0 };

  const fields = [];
  tr.days.forEach((d) => {
    (d.items || []).forEach((it) => {
      if (it.title && !it.zh?.title) fields.push({ obj: it, key: 'title', text: it.title });
      if (it.note && !it.zh?.note) fields.push({ obj: it, key: 'note', text: it.note });
    });
  });
  if (!fields.length) return { count: 0 };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    notifyUser('目前為離線狀態，連線後再點按「中」即可自動翻譯未翻譯行程。');
    return { count: 0, offline: true };
  }

  translating = true;
  let translatedCount = 0;
  notifyUser(`正在翻譯 ${fields.length} 項行程內容…`);

  try {
    for (const f of fields) {
      try {
        const out = await translateTextWeb(f.text, 'en', 'zh-TW');
        if (out && out !== f.text) {
          f.obj.zh = f.obj.zh || {};
          f.obj.zh[f.key] = out;
          f.obj.zh[`_${f.key}`] = f.text;
          translatedCount += 1;
        }
      } catch {
        break;
      }
    }

    if (translatedCount > 0) {
      persistTrip(tr);
      if (typeof window.renderDaysTab === 'function') window.renderDaysTab();
      notifyUser(`已翻譯並儲存 ${translatedCount} 項行程內容`);
    } else {
      notifyUser('暫時未能連線至翻譯服務，請稍後再試。');
    }
  } finally {
    translating = false;
  }
  return { count: translatedCount };
}

function wireLanguageToggleHook() {
  window.addEventListener('langchange', () => {
    const lang = window.language || (document.documentElement.lang?.startsWith('zh') ? 'zh' : 'en');
    if (lang === 'zh') {
      setTimeout(() => {
        translateActiveTripMissing().catch(() => {});
      }, 120);
    }
  });
}

if (typeof window !== 'undefined') {
  window.__tpTranslation = {
    translateActiveTripMissing,
    scrubPii,
    restorePii
  };
  wireLanguageToggleHook();
}
