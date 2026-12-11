// Safari Web PWA Translation Helper + Client-Side PII Scrubber
// Hooks into locale.js `langchange` (EN / 中 toggle), skips already-Chinese text,
// chunks long notes, throttles requests, caches in .zh, and persists to encrypted vault.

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

function needsTranslation(text) {
  const s = String(text || '').trim();
  if (!s || !/[A-Za-z]{2,}/.test(s)) return false;
  const cjk = (s.match(/[\u4e00-\u9fff]/g) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  return latin > cjk;
}

function splitChunks(text, maxLen = 420) {
  const s = String(text || '');
  if (s.length <= maxLen) return [s];
  const parts = [];
  let cur = '';
  for (const seg of s.split(/(?<=[.!?\n。！？])\s+/)) {
    if ((cur + (cur ? ' ' : '') + seg).length <= maxLen) {
      cur = cur ? `${cur} ${seg}` : seg;
    } else {
      if (cur) parts.push(cur);
      if (seg.length <= maxLen) {
        cur = seg;
      } else {
        for (let i = 0; i < seg.length; i += maxLen) {
          parts.push(seg.slice(i, i + maxLen));
        }
        cur = '';
      }
    }
  }
  if (cur) parts.push(cur);
  return parts;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

function refreshActiveViews() {
  if (typeof window.renderDaysTab === 'function') window.renderDaysTab();
  if (typeof window.refreshPlaces === 'function') window.refreshPlaces();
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

async function fetchMyMemory(chunk, from = 'en', to = 'zh-TW') {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=${encodeURIComponent(from)}|${encodeURIComponent(to)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const translated = data?.responseData?.translatedText;
  if (!translated || /MYMEMORY WARNING/i.test(translated)) {
    throw new Error('Quota or service error');
  }
  return translated;
}

async function translateTextWeb(text, from = 'en', to = 'zh-TW') {
  const { clean, tokens } = scrubPii(text);
  if (!clean.trim()) return text;
  const chunks = splitChunks(clean, 420);
  const out = [];
  for (const ch of chunks) {
    let translated;
    try {
      translated = await fetchMyMemory(ch, from, to);
    } catch {
      await sleep(500);
      translated = await fetchMyMemory(ch, from, to);
    }
    out.push(translated);
    if (chunks.length > 1) await sleep(150);
  }
  return restorePii(out.join(' '), tokens);
}

export async function translateActiveTripMissing() {
  if (translating) return { count: 0 };
  const tr = getActiveTrip();
  if (!tr || !Array.isArray(tr.days)) return { count: 0 };

  const fields = [];
  tr.days.forEach((d) => {
    if (needsTranslation(d.title) && !d.zh?.title) {
      fields.push({ obj: d, key: 'title', text: d.title });
    }
    (d.items || []).forEach((it) => {
      if (needsTranslation(it.title) && !it.zh?.title) fields.push({ obj: it, key: 'title', text: it.title });
      if (needsTranslation(it.note) && !it.zh?.note) fields.push({ obj: it, key: 'note', text: it.note });
    });
  });
  (tr.spots || []).forEach((sp) => {
    if (needsTranslation(sp.name) && !sp.zh?.name) fields.push({ obj: sp, key: 'name', text: sp.name });
    if (needsTranslation(sp.note) && !sp.zh?.note) fields.push({ obj: sp, key: 'note', text: sp.note });
  });

  if (!fields.length) return { count: 0 };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    notifyUser('目前為離線狀態，連線後再點按「中」即可自動翻譯未翻譯行程。');
    return { count: 0, offline: true };
  }

  translating = true;
  let translatedCount = 0;
  let consecutiveFailures = 0;
  notifyUser(`正在翻譯 ${fields.length} 項行程與地點內容…`);

  try {
    for (const f of fields) {
      try {
        const out = await translateTextWeb(f.text, 'en', 'zh-TW');
        consecutiveFailures = 0;
        if (out && out !== f.text) {
          f.obj.zh = f.obj.zh || {};
          f.obj.zh[f.key] = out;
          f.obj.zh[`_${f.key}`] = f.text;
          translatedCount += 1;
          if (translatedCount % 10 === 0) {
            persistTrip(tr);
            refreshActiveViews();
          }
        }
      } catch {
        consecutiveFailures += 1;
        if (consecutiveFailures >= 3) break;
      }
      await sleep(150);
    }

    if (translatedCount > 0) {
      persistTrip(tr);
      refreshActiveViews();
      const remaining = fields.length - translatedCount;
      notifyUser(remaining > 0
        ? `已翻譯 ${translatedCount} 項（餘下 ${remaining} 項可稍後再點按「中」續譯）`
        : `已翻譯並儲存全部 ${translatedCount} 項內容`);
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
