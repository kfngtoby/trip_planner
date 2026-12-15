import {
  planItineraryImport,
  applyItineraryImportPlan,
  parsePastedItineraryText,
  ITIN_CAT_ZH,
  ITIN_CAT_EN
} from './import-engine.js';

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isZhLang() {
  return (typeof window !== 'undefined' && window.language === 'zh') ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('tp_lang') === 'zh');
}

/**
 * Resolve a short Google/Apple Maps link via the app's existing Worker endpoint if configured.
 */
async function resolveShortMapLink(url) {
  if (typeof window.resolveMapLink === 'function') {
    const r = await window.resolveMapLink(url);
    if (r && Number.isFinite(r.lat) && Number.isFinite(r.lon)) return r;
  }
  const workerBase = (typeof window.TP_WORKER_URL === 'string' && window.TP_WORKER_URL) || '';
  if (!workerBase) return null;
  const resp = await fetch(`${workerBase.replace(/\/$/, '')}/resolve-map-link?url=${encodeURIComponent(url)}`);
  if (!resp.ok) return null;
  const data = await resp.json();
  if (data && Number.isFinite(Number(data.lat)) && Number.isFinite(Number(data.lon))) {
    return { lat: Number(data.lat), lon: Number(data.lon), name: data.name || '' };
  }
  return null;
}

/**
 * Geocode a place name using OpenStreetMap Nominatim (biased around trip's existing spots/city).
 */
async function geocodePlaceName(query, bias) {
  const q = String(query || '').trim();
  if (!q) return null;
  const params = new URLSearchParams({ q, format: 'json', limit: '1' });
  if (bias && Number.isFinite(bias.lat) && Number.isFinite(bias.lon)) {
    const d = 0.6;
    params.set('viewbox', `${bias.lon - d},${bias.lat + d},${bias.lon + d},${bias.lat - d}`);
  }
  const resp = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
    headers: { Accept: 'application/json' }
  });
  if (!resp.ok) return null;
  const arr = await resp.json();
  if (Array.isArray(arr) && arr[0]) {
    const lat = Number(arr[0].lat), lon = Number(arr[0].lon);
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat: +lat.toFixed(6), lon: +lon.toFixed(6) };
  }
  return null;
}

/**
 * Modern Unified Itinerary Import, Smart Pin Resolver & Diff Review Sheet.
 */
export function openSmartItineraryImportSheet(tr) {
  if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
  const zh = isZhLang();

  let inputTab = 'file';
  let filterTab = 'actionable';
  let plan = null;
  let sourceLabel = '';
  let fallbackEnc = false;
  let locating = false;

  // Compute geographic bias from existing pinned spots on this trip
  const pinnedSpots = (tr.spots || []).filter(s => Number.isFinite(s.lat) && Number.isFinite(s.lon));
  const tripBias = pinnedSpots.length ? {
    lat: pinnedSpots.reduce((s, p) => s + p.lat, 0) / pinnedSpots.length,
    lon: pinnedSpots.reduce((s, p) => s + p.lon, 0) / pinnedSpots.length
  } : null;

  const renderInputStage = () => `
    <div class="imp-shell">
      <div class="segment imp-tabs" role="tablist">
        <button type="button" data-imp-tab="file" aria-pressed="${inputTab === 'file'}">${zh ? '上傳檔案 (.xlsx / .csv)' : 'Upload file (.xlsx / .csv)'}</button>
        <button type="button" data-imp-tab="paste" aria-pressed="${inputTab === 'paste'}">${zh ? '貼上表格 / 文字' : 'Paste Sheets / Notes'}</button>
      </div>
      ${inputTab === 'file' ? `
        <div class="imp-dropzone" id="imp-dropzone" role="button" tabindex="0">
          <div class="imp-drop-ico" aria-hidden="true">🗺️</div>
          <strong>${zh ? '點選或拖放行程檔案到此處' : 'Tap to choose or drop an itinerary file'}</strong>
          <small>${zh ? '支援 Google Sheets / Excel (.xlsx)、CSV、TSV · 自動擷取地圖連結座標並比對修改差異' : 'Supports Google Sheets / Excel (.xlsx), CSV, TSV · Extracts map pin coords & diffs edits'}</small>
          <button type="button" class="primary imp-pick-btn" data-imp="pick">${zh ? '選擇檔案' : 'Choose file'}</button>
        </div>
      ` : `
        <div class="imp-paste-box">
          <textarea id="imp-paste-ta" rows="6" placeholder="${zh
            ? '直接從 Google Sheets 複製貼上，或每行輸入一個景點：\nDay 1 10:00 淺草寺\nDay 1 14:30 Shibuya Sky https://maps.apple.com/?ll=35.6595,139.7004'
            : 'Paste rows from Google Sheets, or type one stop per line:\nDay 1 10:00 Senso-ji Temple\nDay 1 14:30 Shibuya Sky https://maps.apple.com/?ll=35.6595,139.7004'}"></textarea>
          <button type="button" class="primary" data-imp="parse-paste">${zh ? '預覽行程差異' : 'Preview & check diff'}</button>
        </div>
      `}
      <div id="imp-status" class="imp-status"></div>
      <div class="imp-tpl-bar">
        <span>${zh ? '需要新版雙語 Google Sheets 範本？' : 'Need the bilingual Google Sheets template?'}</span>
        <div class="imp-tpl-links">
          <button type="button" class="text-btn" data-imp="xlsx-blank">${zh ? '下載空白範本 (.xlsx)' : 'Blank template (.xlsx)'}</button>
          <span aria-hidden="true">·</span>
          <button type="button" class="text-btn" data-imp="xlsx-sample">${zh ? '下載範例 (.xlsx)' : 'Sample (.xlsx)'}</button>
        </div>
      </div>
    </div>`;

  const renderDiffStage = () => {
    const s = plan.summary;
    const actionCounts = {
      add: plan.rows.filter(r => r.action === 'add').length,
      update: plan.rows.filter(r => r.action === 'update').length
    };
    const unpinnedActive = plan.rows.filter(r => r.action !== 'skip' && r.pinStatus === 'unpinned').length;
    const actionableCount = s.updateCount + s.newCount + s.fuzzyCount;

    const visibleRows = plan.rows.map((r, idx) => ({ r, idx })).filter(({ r }) => {
      if (filterTab === 'actionable') return r.status !== 'same';
      if (filterTab === 'update') return r.status === 'update' || r.status === 'fuzzy';
      if (filterTab === 'new') return r.status === 'new';
      if (filterTab === 'same') return r.status === 'same';
      return true;
    });

    const badgeOf = status => ({
      update: [zh ? '已修改' : 'Changed', 'is-update'],
      new: [zh ? '新增' : 'New', 'is-new'],
      fuzzy: [zh ? '疑似重複' : 'Possible match', 'is-fuzzy'],
      same: [zh ? '未變動' : 'Unchanged', 'is-same']
    }[status] || ['', '']);

    const pinPill = r => {
      if (r.pinStatus === 'exact' || r.pinStatus === 'resolved' || r.pinStatus === 'linked') {
        return `<span class="imp-note-pill">📍 ${zh ? '已定位' : 'Pinned'}</span>`;
      }
      return `<span class="imp-warn-pill">📍 ${zh ? '未定位（仍可匯入）' : 'Unpinned'}</span>`;
    };

    const rowsHtml = visibleRows.length ? visibleRows.map(({ r, idx }) => {
      const [badgeTxt, badgeCls] = badgeOf(r.status);
      const rec = r.record;
      const catStr = zh ? (ITIN_CAT_ZH[rec.cat] || rec.cat) : (ITIN_CAT_EN[rec.cat] || rec.cat);
      const changesHtml = (r.changes || []).length ? `
        <div class="imp-deltas">
          ${r.changes.map(c => `<div class="imp-delta"><span>${escHtml(c.label)}:</span> <s>${escHtml(c.before)}</s> → <b>${escHtml(c.after)}</b></div>`).join('')}
        </div>` : '';
      const notesHtml = [
        pinPill(r),
        r.appNewer ? `<span class="imp-warn-pill">⚠ ${zh ? 'App 較新（預設略過）' : 'App is newer'}</span>` : '',
        ...(r.notes || []).map(n => `<span class="imp-note-pill">${escHtml(n)}</span>`)
      ].filter(Boolean).join(' ');

      let ctrlHtml = '';
      if (r.status === 'update' || r.status === 'fuzzy') {
        ctrlHtml = `
          <div class="imp-row-acts" role="group">
            <button type="button" data-row-act="update" data-row-idx="${idx}" aria-pressed="${r.action === 'update'}">${zh ? '更新' : 'Update'}</button>
            <button type="button" data-row-act="add" data-row-idx="${idx}" aria-pressed="${r.action === 'add'}">${zh ? '另作新增' : 'Add new'}</button>
            <button type="button" data-row-act="skip" data-row-idx="${idx}" aria-pressed="${r.action === 'skip'}">${zh ? '略過' : 'Skip'}</button>
          </div>`;
      } else if (r.status === 'new') {
        ctrlHtml = `
          <label class="imp-row-check">
            <input type="checkbox" data-row-toggle="${idx}" ${r.action === 'add' ? 'checked' : ''}>
            <span>${r.action === 'add' ? (zh ? '匯入' : 'Import') : (zh ? '略過' : 'Skip')}</span>
          </label>`;
      }

      return `
        <li class="imp-row ${badgeCls} ${r.action === 'skip' ? 'is-dim' : ''}">
          <div class="imp-row-head">
            <div class="imp-row-title">
              <span class="imp-badge ${badgeCls}">${badgeTxt}</span>
              <b class="user-text">${escHtml(rec.title)}</b>
            </div>
            <div class="imp-row-meta">
              <span>${zh ? `第 ${rec.dayNum} 天` : `Day ${rec.dayNum}`}</span>
              ${rec.time ? `<span>${escHtml(rec.time)}</span>` : ''}
              <span>${escHtml(catStr)}</span>
            </div>
          </div>
          ${changesHtml}
          <div class="imp-row-notes">${notesHtml}</div>
          ${ctrlHtml}
        </li>`;
    }).join('') : `<li class="imp-empty">${zh ? '此分類沒有項目。' : 'No stops in this filter.'}</li>`;

    const applyParts = [];
    if (actionCounts.update) applyParts.push(zh ? `更新 ${actionCounts.update} 筆` : `Update ${actionCounts.update}`);
    if (actionCounts.add) applyParts.push(zh ? `新增 ${actionCounts.add} 筆` : `Add ${actionCounts.add}`);
    const applyLabel = applyParts.length
      ? (zh ? `套用：${applyParts.join(' · ')}` : `Apply: ${applyParts.join(' · ')}`)
      : (zh ? '沒有需要套用的變更' : 'No changes selected');

    return `
      <div class="imp-shell">
        <div class="imp-review-bar">
          <div>
            <strong>${escHtml(sourceLabel || (zh ? '行程差異預覽' : 'Itinerary diff preview'))}</strong>
            <small>${zh
              ? `共 ${s.total} 個景點 · ${s.updateCount} 修改 · ${s.newCount} 新增 · ${s.sameCount} 未變動`
              : `${s.total} stops · ${s.updateCount} changed · ${s.newCount} new · ${s.sameCount} unchanged`}</small>
          </div>
          <button type="button" class="text-btn" data-imp="reset">${zh ? '更換檔案' : 'Change file'}</button>
        </div>
        ${fallbackEnc ? `<p class="field-hint csv-warn">${zh ? '檔案非 UTF-8，已以 Big5 讀取，請確認文字無亂碼。' : 'Decoded as Big5; verify text.'}</p>` : ''}
        ${unpinnedActive > 0 ? `
          <div class="imp-locate-bar">
            <span>${zh ? `有 ${unpinnedActive} 個景點未附地圖座標` : `${unpinnedActive} stops have no map pin yet`}</span>
            <button type="button" data-imp="auto-locate" ${locating ? 'disabled' : ''}>${locating ? (zh ? '定位中…' : 'Locating…') : (zh ? '📍 自動搜尋座標' : '📍 Auto-locate')}</button>
          </div>` : ''}
        <div class="imp-filters" role="tablist">
          <button type="button" data-imp-filter="actionable" aria-pressed="${filterTab === 'actionable'}">${zh ? `待處理 (${actionableCount})` : `Review (${actionableCount})`}</button>
          ${s.updateCount + s.fuzzyCount ? `<button type="button" data-imp-filter="update" aria-pressed="${filterTab === 'update'}">${zh ? `修改/疑似 (${s.updateCount + s.fuzzyCount})` : `Changed (${s.updateCount + s.fuzzyCount})`}</button>` : ''}
          ${s.newCount ? `<button type="button" data-imp-filter="new" aria-pressed="${filterTab === 'new'}">${zh ? `新增 (${s.newCount})` : `New (${s.newCount})`}</button>` : ''}
          ${s.sameCount ? `<button type="button" data-imp-filter="same" aria-pressed="${filterTab === 'same'}">${zh ? `未變動 (${s.sameCount})` : `Unchanged (${s.sameCount})`}</button>` : ''}
        </div>
        <ol class="imp-list">${rowsHtml}</ol>
        <div class="imp-footer">
          <button type="button" class="primary imp-apply-btn" data-imp="apply" ${actionCounts.add + actionCounts.update > 0 ? '' : 'disabled'}>${applyLabel}</button>
        </div>
      </div>`;
  };

  window.openSheet({
    title: zh ? '匯入行程 (智慧比對與定位)' : 'Import itinerary',
    submit: null,
    body: `<div id="imp-root">${renderInputStage()}</div>`,
    onOpen: root => {
      const mount = root.querySelector('#imp-root');
      const repaint = () => {
        mount.innerHTML = plan ? renderDiffStage() : renderInputStage();
        bindDropzone();
      };
      const setStatus = (msg, isErr = false) => {
        const el = mount.querySelector('#imp-status');
        if (el) el.innerHTML = msg ? `<p class="${isErr ? 'csv-warn' : 'field-hint'}">${escHtml(msg)}</p>` : '';
      };

      const runPlan = async (grid, meta = {}) => {
        setStatus(zh ? '正在比對差異與解析地圖連結…' : 'Comparing diff & parsing map links…');
        try {
          plan = await planItineraryImport(tr, grid, {
            exportedAt: meta.exportedAt || 0,
            resolveShortLink: resolveShortMapLink,
            zh
          });
          sourceLabel = meta.label || '';
          fallbackEnc = Boolean(meta.fallback);
          filterTab = (plan.summary.updateCount + plan.summary.newCount + plan.summary.fuzzyCount) > 0 ? 'actionable' : 'same';
          repaint();
        } catch (err) {
          plan = null;
          setStatus(err.message || (zh ? '解析失敗' : 'Import failed'), true);
        }
      };

      const handleFile = async f => {
        if (!f) return;
        setStatus(zh ? '正在讀取檔案…' : 'Reading file…');
        try {
          if (window.__tpEnsureLegacyIo) await window.__tpEnsureLegacyIo();
          if (/\.xlsx$/i.test(f.name)) {
            const res = await window.xlsxReadFile(f);
            const grid = Array.isArray(res) ? res : res.grid;
            const exportedAt = Array.isArray(res) ? 0 : (res.exportedAt || 0);
            await runPlan(grid, { exportedAt, label: f.name, fallback: false });
          } else {
            const { text, fallback } = await window.csvReadFile(f);
            const grid = window.csvParse(text);
            if (grid.length < 2) throw new Error(zh ? '檔案內找不到任何行程列。' : 'The file has no itinerary rows.');
            await runPlan(grid, { label: f.name, fallback });
          }
        } catch (err) {
          plan = null;
          setStatus(err.message || (zh ? '讀取檔案失敗' : 'Failed to read file'), true);
        }
      };

      const bindDropzone = () => {
        const dz = mount.querySelector('#imp-dropzone');
        if (!dz) return;
        dz.ondragover = ev => { ev.preventDefault(); dz.classList.add('is-drag'); };
        dz.ondragleave = () => dz.classList.remove('is-drag');
        dz.ondrop = ev => {
          ev.preventDefault();
          dz.classList.remove('is-drag');
          const f = ev.dataTransfer?.files?.[0];
          if (f) handleFile(f);
        };
      };
      bindDropzone();

      root.onchange = e => {
        const chk = e.target.closest('[data-row-toggle]');
        if (chk && plan) {
          const i = Number(chk.dataset.rowToggle);
          if (plan.rows[i]) {
            plan.rows[i].action = chk.checked ? 'add' : 'skip';
            repaint();
          }
        }
      };

      root.onclick = async e => {
        const tabBtn = e.target.closest('[data-imp-tab]');
        if (tabBtn) { inputTab = tabBtn.dataset.impTab; repaint(); return; }

        const fltBtn = e.target.closest('[data-imp-filter]');
        if (fltBtn) { filterTab = fltBtn.dataset.impFilter; repaint(); return; }

        const rowAct = e.target.closest('[data-row-act]');
        if (rowAct && plan) {
          const i = Number(rowAct.dataset.rowIdx);
          if (plan.rows[i]) {
            plan.rows[i].action = rowAct.dataset.rowAct;
            repaint();
          }
          return;
        }

        const btn = e.target.closest('[data-imp]');
        if (!btn) return;
        const act = btn.dataset.imp;

        if (act === 'pick') {
          if (window.__tpEnsureLegacyIo) await window.__tpEnsureLegacyIo();
          const f = await window.csvPickFile();
          if (f) await handleFile(f);
        } else if (act === 'parse-paste') {
          const raw = mount.querySelector('#imp-paste-ta')?.value || '';
          const grid = parsePastedItineraryText(raw);
          if (grid.length < 2) {
            setStatus(zh ? '請貼上包含行程或地點的內容。' : 'Paste rows containing stops or places.', true);
            return;
          }
          await runPlan(grid, { label: zh ? '剪貼簿貼上' : 'Pasted text' });
        } else if (act === 'reset') {
          plan = null;
          repaint();
        } else if (act === 'xlsx-blank' || act === 'xlsx-sample') {
          if (window.__tpEnsureLegacyIo) await window.__tpEnsureLegacyIo();
          window.xlsxTemplateDownload(tr, act === 'xlsx-sample');
        } else if (act === 'auto-locate' && plan && !locating) {
          locating = true;
          repaint();
          const targets = plan.rows.filter(r => r.action !== 'skip' && r.pinStatus === 'unpinned');
          let found = 0;
          for (const r of targets.slice(0, 15)) {
            try {
              const q = r.record.location || r.record.title;
              const coords = await geocodePlaceName(q, tripBias);
              if (coords) {
                r.record.coords = coords;
                r.pinStatus = 'resolved';
                r.notes.push(zh ? '已透過地名自動定位' : 'Auto-located by place name');
                found++;
              }
            } catch {}
            // Respect Nominatim rate limit politely
            await new Promise(res => setTimeout(res, 350));
          }
          locating = false;
          plan.summary.unpinnedCount = plan.rows.filter(r => r.action !== 'skip' && r.pinStatus === 'unpinned').length;
          repaint();
          window.toast?.(zh ? `已自動定位 ${found} / ${targets.length} 個地點` : `Located ${found} / ${targets.length} places`);
        } else if (act === 'apply' && plan) {
          const snap = typeof window.snapshot === 'function'
            ? window.snapshot(tr)
            : structuredClone({ days: tr.days, spots: tr.spots });
          try {
            const res = applyItineraryImportPlan(tr, plan, typeof window.uid === 'function' ? window.uid : undefined);
            if (!res.added && !res.updated && !res.newDays) {
              Object.assign(tr, structuredClone(snap));
              window.toast?.(zh ? '沒有套用任何變更。' : 'No changes applied.');
              return;
            }
            if (tr._vaultId && window.__tpVault?.persist) window.__tpVault.persist(tr);
            window.saveDb?.();
            window.closeSheet?.();
            window.route?.();
            const parts = [];
            if (res.updated) parts.push(zh ? `已更新 ${res.updated} 個景點` : `Updated ${res.updated} stops`);
            if (res.added) parts.push(zh ? `新增 ${res.added} 個景點` : `Added ${res.added} stops`);
            if (res.pinned) parts.push(zh ? `📍 ${res.pinned} 個座標` : `📍 ${res.pinned} pinned`);
            if (typeof window.undoToast === 'function') window.undoToast(parts.join(' · '), snap);
            else window.toast?.(parts.join(' · '));
          } catch (err) {
            Object.assign(tr, structuredClone(snap));
            window.toast?.(err.message || (zh ? '匯入失敗' : 'Import failed'));
          }
        }
      };
    }
  });
}
