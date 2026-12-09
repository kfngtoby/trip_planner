/* $0 On-Device Apple Vision OCR Bridge (iOS Capacitor -> VisionOCRPlugin.swift)
   with clean graceful fallback when running in Safari / PWA. */

import { getNativePlugin, isNativeIOS } from './capacitor-bridge.js';

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      reject(new Error('FileReader unavailable'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || '');
      const i = s.indexOf(',');
      resolve(i >= 0 ? s.slice(i + 1) : s);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read receipt image'));
    reader.readAsDataURL(blob);
  });
}

export function isNativeVisionAvailable() {
  return isNativeIOS() && Boolean(getNativePlugin('TripVisionOCR'));
}

/**
 * Runs $0 on-device Apple Vision VNRecognizeTextRequest on native iOS.
 * Returns { ok, available, engine, text, lines, receipt } so expense-bridge can prefill
 * immediately without consuming Edge AI quota.
 */
export async function recognizeReceiptOnDevice(blob, opts = {}) {
  const plugin = getNativePlugin('TripVisionOCR');
  if (!isNativeIOS() || !plugin || typeof plugin.recognizeText !== 'function') {
    return { ok: false, available: false, engine: 'web-fallback' };
  }

  try {
    const imageBase64 = await blobToBase64(blob);
    const languages = Array.isArray(opts.languages) && opts.languages.length
      ? opts.languages
      : ['ja-JP', 'zh-Hant', 'zh-Hans', 'en-US', 'ko-KR'];

    const res = await plugin.recognizeText({
      imageBase64,
      recognitionLevel: opts.fast ? 'fast' : 'accurate',
      languages,
      usesLanguageCorrection: true
    });

    const lines = Array.isArray(res?.lines) ? res.lines : [];
    const text = String(res?.text || lines.map((l) => l.text).join('\n')).trim();

    let receipt = null;
    if (res?.parsed && Number(res.parsed.amount) > 0) {
      receipt = {
        amount: Number(res.parsed.amount),
        currency: String(res.parsed.currency || opts.defaultCurrency || 'JPY').toUpperCase(),
        merchant: String(res.parsed.merchant || '').slice(0, 80),
        category: String(res.parsed.category || 'Food'),
        date: String(res.parsed.date || '')
      };
    } else if (lines.length && typeof window !== 'undefined') {
      if (typeof window.__tpEnsureLegacyOcr === 'function' && typeof window.rcParseLines !== 'function') {
        await window.__tpEnsureLegacyOcr();
      }
      if (typeof window.rcParseLines === 'function') {
        const normalizedLines = lines.map((l) => ({
          text: String(l.text || ''),
          words: [{ text: String(l.text || ''), bbox: l.bbox || { x0: 0, y0: 0, x1: 100, y1: 16 } }]
        }));
        const cands = window.rcParseLines(normalizedLines);
        if (cands?.[0]?.val > 0) {
          const lang = typeof window.rcLanguage === 'function' ? window.rcLanguage(text) : 'en';
          const cur = typeof window.rcCurrency === 'function'
            ? window.rcCurrency(text, lang, opts.defaultCurrency)
            : null;
          receipt = {
            amount: cands[0].val,
            currency: cur?.code || opts.defaultCurrency || 'JPY',
            merchant: String(lines[0]?.text || '').trim().slice(0, 80),
            category: 'Food',
            date: ''
          };
        }
      }
    }

    return {
      ok: Boolean(receipt && receipt.amount > 0),
      available: true,
      engine: 'apple-vision-on-device',
      text,
      lines,
      receipt
    };
  } catch (err) {
    return {
      ok: false,
      available: true,
      engine: 'apple-vision-on-device',
      error: err?.message || 'Apple Vision OCR failed'
    };
  }
}

if (typeof window !== 'undefined') {
  window.__tpAppleVision = {
    isNativeVisionAvailable,
    recognizeReceiptOnDevice
  };
}
