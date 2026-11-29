'use strict';
/* Enhanced Asian, Mainland China, and Handwritten Receipt OCR layer (95-receipt-ocr-asia-handwritten).
   Wraps rcPrepare, rcClean, rcCurrency, and rcParseLines from receipt.js without altering
   the Tesseract worker, PDF text extractor, multi-photo queue, or tap-to-pick overlay. */
(function () {
  const ISO_CODES = new Set([
    'HKD', 'TWD', 'SGD', 'JPY', 'KRW', 'THB', 'MYR', 'CNY', 'RMB',
    'USD', 'EUR', 'GBP', 'AUD', 'CAD', 'NZD', 'IDR', 'VND', 'PHP', 'INR', 'MOP', 'CHF'
  ]);
  const DOLLAR_CURS = new Set(['HKD', 'TWD', 'SGD', 'USD', 'AUD', 'CAD', 'NZD']);
  const YEN_YUAN_CURS = new Set(['JPY', 'CNY']);

  const HW_MAP = {
    O: '0', o: '0', D: '0', Q: '0', 'Ø': '0', 'θ': '0',
    l: '1', I: '1', '|': '1', '!': '1',
    Z: '2', z: '2',
    A: '4', H: '4',
    S: '5', s: '5',
    G: '6', b: '6',
    T: '7', F: '7', t: '7',
    B: '8',
    g: '9', q: '9'
  };

  function mapHw(tok) {
    return tok.replace(/[OoDQØθlI|!ZzAHSsGbTFtBgq]/g, ch => HW_MAP[ch] || ch);
  }

  const VALID_NUM = /^(?:\d{1,3}(?:[.,'’ ]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)$/;
  const normSpaceThousands = s => s.replace(/(\d) (\d{3})\b/g, '$1,$2');
  const NUM_CH = '0-9OoDQØθlI|!ZzAHSsGbTFtBgq';
  const CUR_PREFIX_RE = new RegExp(
    `((?:HK\\s?\\$|NT\\s?\\$|US\\s?\\$|S\\s?\\$|A\\s?\\$|MOP\\s?\\$?|[¥￥$€£₩฿₫₹₱]|\\b(?:RMB|CNY|JPY|HKD|TWD|KRW|THB|SGD|MYR|USD|EUR|GBP|AUD|CAD|NZD|Rp\\.?)\\b|\\bRM(?!B\\b))\\s?)([${NUM_CH}][${NUM_CH}.,'’]*(?: [${NUM_CH}]{3}(?:[.,][${NUM_CH}]{1,2})?)?)`,
    'g'
  );
  const CUR_SUFFIX_RE = new RegExp(
    `(?<![A-Za-z])([${NUM_CH}][${NUM_CH}.,'’]*(?: [${NUM_CH}]{3}(?:[.,][${NUM_CH}]{1,2})?)?)(\\s?(?:円|元|圓|圆|块|塊|원|บาท|\\/-|\\/=-|—|~|也|整|正))(?![A-Za-z])`,
    'g'
  );
  const MIXED_NUM_RE = new RegExp(
    `(?<![A-Za-z])[${NUM_CH}][${NUM_CH}.,'’]*(?: [${NUM_CH}]{3}(?:[.,][${NUM_CH}]{1,2})?)?(?![A-Za-z])`,
    'g'
  );
  const CN_Y_RE = new RegExp(`(?<![A-Za-z])Y([${NUM_CH}][${NUM_CH}.,'’]*)`, 'g');

  function rcRepairHandwrittenLine(line) {
    let s = String(line || '');
    // Repair Mainland Fapiao/thermal "Y128.00" or "YlZO" -> "¥128.00" / "¥120"
    if (/[\u4e00-\u9fff]/.test(s)) {
      s = s.replace(CN_Y_RE, (m, tok) => {
        if (ISO_CODES.has(tok.toUpperCase())) return m;
        const rep = mapHw(tok);
        return VALID_NUM.test(rep) ? '¥' + normSpaceThousands(rep) : m;
      });
    }
    // 1. Currency-prefixed token (strictly after currency symbol or whole-word ISO code, plus unspaced RM)
    s = s.replace(CUR_PREFIX_RE, (m, prefix, tok) => {
      if (ISO_CODES.has(tok.split(/\s/)[0].toUpperCase())) return m;
      const rep = mapHw(tok);
      return VALID_NUM.test(rep) ? prefix + normSpaceThousands(rep) : m;
    });
    // 2. Currency-suffixed token (e.g. "SOO円", "B,SOO원", "Z4O元", "3SB.OO元整")
    s = s.replace(CUR_SUFFIX_RE, (m, tok, sfx) => {
      if (ISO_CODES.has(tok.split(/\s/)[0].toUpperCase())) return m;
      const rep = mapHw(tok);
      return VALID_NUM.test(rep) ? normSpaceThousands(rep) + sfx : m;
    });
    // 3. Standalone mixed digit+lookalike token (must contain >= 1 real digit, never an ISO code)
    s = s.replace(MIXED_NUM_RE, tok => {
      if (!/\d/.test(tok) || ISO_CODES.has(tok.split(/\s/)[0].toUpperCase())) return tok;
      const rep = mapHw(tok);
      return VALID_NUM.test(rep) ? normSpaceThousands(rep) : tok;
    });
    return s;
  }

  // Track if heavy handwritten repair occurred in the latest OCR pass
  let lastPassRepairedCount = 0;

  if (typeof window.rcClean === 'function') {
    const origRcClean = window.rcClean;
    window.rcClean = function (text) {
      const base = origRcClean.apply(this, arguments);
      const fixed = rcRepairHandwrittenLine(base);
      if (fixed !== base) lastPassRepairedCount++;
      return fixed;
    };
  }

  /* Upgrade rcPrepare: use min(R,G,B) ink-darkening + dynamic contrast stretch so faint blue/red pen
     on white or yellow carbon-copy slips stays dark and crisp for Tesseract. */
  if (typeof window.rcPrepare === 'function') {
    window.rcPrepare = async function (file) {
      let bmp;
      try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { bmp = await createImageBitmap(file); }
      const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k);
      c.height = Math.round(bmp.height * k);
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close?.();
      const preview = await rcBlobUrl(c);
      const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
      // Compute ink-weighted luminance (blends min(R,G,B) so blue/red pen ink pops on white/yellow paper)
      const hist = new Uint32Array(256);
      const lum = new Uint8Array(d.length / 4);
      for (let i = 0, j = 0; i < d.length; i += 4, j++) {
        const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const m = Math.min(d[i], d[i + 1], d[i + 2]);
        const v = Math.round(0.45 * y + 0.55 * m);
        lum[j] = v;
        hist[v]++;
      }
      // Dynamic 2nd–92nd percentile stretch
      const total = lum.length;
      let acc = 0, lo = 0, hi = 255;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= total * 0.02) { lo = v; break; } }
      acc = 0;
      for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= total * 0.08) { hi = v; break; } }
      const span = Math.max(40, hi - lo);
      for (let i = 0, j = 0; i < d.length; i += 4, j++) {
        const stretched = Math.max(0, Math.min(255, Math.round(((lum[j] - lo) / span) * 255)));
        d[i] = d[i + 1] = d[i + 2] = stretched;
      }
      g.putImageData(img, 0, 0);
      lastPassRepairedCount = 0;
      return { canvas: c, preview, w: c.width, h: c.height, lines: null };
    };
  }

  /* Upgrade rcCurrency:
     1. Recognize Mainland China e-pay screenshots (WeChat Pay / Alipay / Meituan / Didi) as CNY.
     2. Use tripCur to disambiguate bare '$' (HKD/TWD/SGD/USD/AUD/CAD/NZD) and bare '¥' (JPY/CNY). */
  if (typeof window.rcCurrency === 'function') {
    const origRcCurrency = window.rcCurrency;
    window.rcCurrency = function (text, lang, tripCur) {
      const res = origRcCurrency.apply(this, arguments);
      const tc = (tripCur || '').toUpperCase();
      if (/微信支付|支付宝|支付成功|交易成功|账单详情|美团|滴滴出行/.test(text || '')) {
        return { code: 'CNY', sure: true };
      }
      if (res && !res.sure && tc) {
        if (DOLLAR_CURS.has(res.code) && DOLLAR_CURS.has(tc) && /\$/g.test(text || '') && !/HK\$|NT\$|US\$|S\$|A\$|C\$|NZ\$/i.test(text || '')) {
          return { code: tc, sure: false };
        }
        if (YEN_YUAN_CURS.has(res.code) && YEN_YUAN_CURS.has(tc) && /[¥￥]/.test(text || '') && lang !== 'ja' && lang !== 'zh-Hans') {
          return { code: tc, sure: false };
        }
      }
      return res;
    };
  }

  /* Upgrade rcParseLines:
     1. Mainland China: promote 实收/实收金额 over pre-discount 应收 when no 找零 (change) line exists;
        boost Fapiao (小写) and WeChat/Alipay leading-minus primary total (-128.50).
     2. Inline '=' sum boost (e.g. "120 + 30 = 150").
     3. Cash-tendered minus change arithmetic cross-check.
     4. Surface low-confidence hint when heavy handwritten repair occurred. */
  if (typeof window.rcParseLines === 'function') {
    const origRcParseLines = window.rcParseLines;
    window.rcParseLines = function (lines) {
      const list = origRcParseLines.apply(this, arguments);
      if (!Array.isArray(lines) || !lines.length) return list;

      const fullText = lines.map(l => l.text || '').join('\n');
      const hasChange = /找零|找续|找續|お釣り|おつり|\bchange\b/i.test(fullText);
      const isEpay = /微信支付|支付宝|支付成功|交易成功|账单详情|美团|滴滴/.test(fullText);

      const near = (a, b) => Math.abs(a - b) < 0.011;
      const cashVals = [], changeVals = [];

      lines.forEach(l => {
        const txt = l.text || '';
        const nums = [...txt.matchAll(/\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?/g)]
          .map(m => parseFloat(m[0].replace(/,/g, '')))
          .filter(v => v > 0 && v < 1e7);
        if (!nums.length) return;
        const last = nums[nums.length - 1];
        if (/找零|找续|找續|お釣り|おつり|\bchange\b/i.test(txt)) changeVals.push(last);
        else if (/现金|現金|收现|收現|お預り|お預かり|\bcash\b|\btender/i.test(txt)) cashVals.push(last);
      });

      const impliedTotals = [];
      for (const c of cashVals) {
        for (const ch of changeVals) {
          if (c > ch) impliedTotals.push(Math.round((c - ch) * 100) / 100);
        }
      }

      for (const item of list) {
        const lbl = item.label || '';
        // Mainland 实收 / 实收金额 when no cash change line exists (actual paid after discounts)
        if (!hasChange && /实收|實收/.test(lbl)) {
          item.score += 13.5; // overcomes skip (-6) and beats pre-discount 应收 (+6)
        }
        // Fapiao (小写)
        if (/小写|小寫/.test(lbl)) {
          item.score += 6.5;
        }
        // WeChat / Alipay primary signed amount line ("-128.50")
        if (isEpay && /^\s*-\s*\d+(?:\.\d{1,2})?\s*$/.test(lbl)) {
          item.score += 7.5;
        }
        // Inline '=' sum boost ("120 + 30 = 150")
        if (/=\s*[¥￥$A-Za-z]*\s*\d/.test(lbl)) {
          item.score += 2.0;
        }
        // Cash - Change arithmetic cross-check
        if (impliedTotals.some(v => near(v, item.val))) {
          item.score += 2.5;
        }
      }

      list.sort((a, b) => b.score - a.score || b.val - a.val);

      if (lastPassRepairedCount >= 2) {
        setTimeout(() => {
          const st = document.getElementById('rc-status');
          if (st && st.textContent && !/verify|核對/i.test(st.textContent)) {
            const zh = typeof language !== 'undefined' && language === 'zh';
            st.textContent += zh
              ? ' · 手寫數字辨識 — 請核對或點選收據上的總額'
              : ' · Handwritten scan — please verify or tap the total on the photo';
          }
        }, 120);
      }

      return list;
    };
  }
})();
