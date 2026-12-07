// Web Worker: off-main-thread 1024px WebP compression (strips EXIF/GPS), SHA-256 hashing, and O(N log N) PDF line bucketing.
async function sha256Hex(blob) {
  if (!self.crypto?.subtle) return '';
  const buf = await blob.arrayBuffer();
  const digest = await self.crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

self.onmessage = async (ev) => {
  const { id, type, payload } = ev.data || {};
  try {
    if (type === 'compress') {
      const { file, maxDim = 1024, thumbDim = 96, quality = 0.78 } = payload;
      let bmp;
      try {
        bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch {
        bmp = await createImageBitmap(file);
      }
      const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * scale));
      const h = Math.max(1, Math.round(bmp.height * scale));
      const fullCanvas = new OffscreenCanvas(w, h);
      fullCanvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
      const fullBlob = await fullCanvas.convertToBlob({ type: 'image/webp', quality });

      const tScale = Math.min(1, thumbDim / Math.max(bmp.width, bmp.height));
      const tw = Math.max(1, Math.round(bmp.width * tScale));
      const th = Math.max(1, Math.round(bmp.height * tScale));
      const thumbCanvas = new OffscreenCanvas(tw, th);
      thumbCanvas.getContext('2d').drawImage(bmp, 0, 0, tw, th);
      const thumbBlob = await thumbCanvas.convertToBlob({ type: 'image/webp', quality: 0.7 });
      bmp.close();

      const hash = await sha256Hex(fullBlob);
      self.postMessage({ id, ok: true, fullBlob, thumbBlob, hash, width: w, height: h });
    } else if (type === 'groupLines') {
      const items = [...(payload.items || [])].sort((a, b) => a.bbox.y1 - b.bbox.y1 || a.bbox.x0 - b.bbox.x0);
      const lines = [];
      for (const it of items) {
        const h = Math.max(1, it.bbox.y1 - it.bbox.y0);
        const last = lines[lines.length - 1];
        if (last && Math.abs(last.base - it.bbox.y1) < h * 0.5) {
          last.words.push(it);
        } else {
          lines.push({ base: it.bbox.y1, words: [it] });
        }
      }
      const out = lines.map((l) => {
        l.words.sort((a, b) => a.bbox.x0 - b.bbox.x0);
        return { text: l.words.map((w) => w.text).join(' '), words: l.words };
      });
      self.postMessage({ id, ok: true, lines: out });
    }
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || 'Worker error' });
  }
};
