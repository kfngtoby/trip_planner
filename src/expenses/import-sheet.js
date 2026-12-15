import {
  planExpenseImport,
  applyExpenseImportPlan,
  parsePastedExpenseText,
  EXP_CAT_ZH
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
 * Modern Unified Expense Import & Diff Review Sheet.
 * Supports: Drag/Drop & File Picker (.xlsx/.csv/.tsv), Clipboard Paste (Google Sheets / Notes),
 * Auto-FX resolution, 3-Tier Diff Review (Changed / New / Fuzzy / Unchanged / Error), and full Undo.
 */
export function openSmartExpenseImportSheet(tr) {
  if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
  const zh = isZhLang();
  const tripCur = (tr.currency || 'HKD').toUpperCase();
  const fmtAmt = (cents, cur) => (typeof window.fmtCur === 'function' ? window.fmtCur(cents, cur || tripCur) : `${cur || tripCur} ${(cents / 100).toFixed(2)}`);

  let inputTab = 'file'; // 'file' | 'paste'
  let filterTab = 'actionable'; // 'actionable' | 'update' | 'new' | 'same' | 'error'
  let plan = null;
  let sourceLabel = '';
  let fallbackEnc = false;

  const resolveFx = async (from, to) => {
    if (from === to) return 1;
    if (typeof window.fxLive === 'function') {
      try {
        const live = await window.fxLive(from, to);
        if (live && live.rate > 0) return live.rate;
      } catch {}
    }
    if (typeof window.fxLast === 'function') {
      const cached = window.fxLast(from, to);
      if (cached && cached.rate > 0) return cached.rate;
    }
    return 0;
  };

  const renderInputStage = () => `
    <div class="imp-shell">
      <div class="segment imp-tabs" role="tablist">
        <button type="button" data-imp-tab="file" aria-pressed="${inputTab === 'file'}">${zh ? '上傳檔案 (.xlsx / .csv)' : 'Upload file (.xlsx / .csv)'}</button>
        <button type="button" data-imp-tab="paste" aria-pressed="${inputTab === 'paste'}">${zh ? '貼上表格 / 文字' : 'Paste Sheets / Notes'}</button>
      </div>
      ${inputTab === 'file' ? `
        <div class="imp-dropzone" id="imp-dropzone" role="button" tabindex="0">
          <div class="imp-drop-ico" aria-hidden="true">📄</div>
          <strong>${zh ? '點選或拖放檔案到此處' : 'Tap to choose or drop a file'}</strong>
          <small>${zh ? '支援 Google Sheets / Excel (.xlsx)、CSV、TSV · 自動偵測修改差異與匯率' : 'Supports Google Sheets / Excel (.xlsx), CSV, TSV · Auto-detects edits & live FX'}</small>
          <button type="button" class="primary imp-pick-btn" data-imp="pick">${zh ? '選擇檔案' : 'Choose file'}</button>
        </div>
      ` : `
        <div class="imp-paste-box">
          <textarea id="imp-paste-ta" rows="6" placeholder="${zh
            ? '直接從 Google Sheets 複製貼上，或每行輸入一筆：\n12/15 一蘭拉麵 ¥1,500 Toby\n12/15 機場快線 HK$200 Kiko'
            : 'Paste rows directly from Google Sheets, or type one per line:\n12/15 Ichiran Ramen ¥1,500 Toby\n12/15 Airport Express HK$200 Kiko'}"></textarea>
          <button type="button" class="primary" data-imp="parse-paste">${zh ? '預覽匯入差異' : 'Preview & check diff'}</button>
        </div>
      `}
      <div id="imp-status" class="imp-status"></div>
      <div class="imp-tpl-bar">
        <span>${zh ? '需要新版 Google Sheets 範本？' : 'Need the Google Sheets template?'}</span>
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
    const actionableCount = s.updateCount + s.newCount + s.fuzzyCount;
    const visibleRows = plan.rows.map((r, idx) => ({ r, idx })).filter(({ r }) => {
      if (filterTab === 'actionable') return r.status !== 'same';
      if (filterTab === 'update') return r.status === 'update' || r.status === 'fuzzy';
      if (filterTab === 'new') return r.status === 'new';
      if (filterTab === 'same') return r.status === 'same';
      if (filterTab === 'error') return r.status === 'error';
      return true;
    });

    const badgeOf = status => ({
      update: [zh ? '已修改' : 'Changed', 'is-update'],
      new: [zh ? '新增' : 'New', 'is-new'],
      fuzzy: [zh ? '疑似重複' : 'Possible match', 'is-fuzzy'],
      same: [zh ? '未變動' : 'Unchanged', 'is-same'],
      error: [zh ? '異常' : 'Error', 'is-error']
    }[status] || ['', '']);

    const fxNote = Object.entries(plan.fxUsed || {})
      .map(([c, r]) => `1 ${c} = ${Number(r.toPrecision(4))} ${tripCur}`).join(' · ');

    const rowsHtml = visibleRows.length ? visibleRows.map(({ r, idx }) => {
      const [badgeTxt, badgeCls] = badgeOf(r.status);
      const amtStr = r.record ? fmtAmt(r.record.amount, tripCur) : '';
      const catStr = r.record ? (zh ? (EXP_CAT_ZH[r.record.category] || r.record.category) : r.record.category) : '';
      const changesHtml = (r.changes || []).length ? `
        <div class="imp-deltas">
          ${r.changes.map(c => `<div class="imp-delta"><span>${escHtml(c.label)}:</span> <s>${escHtml(c.before)}</s> → <b>${escHtml(c.after)}</b></div>`).join('')}
        </div>` : '';
      const notesHtml = [
        r.appNewer ? `<span class="imp-warn-pill">⚠ ${zh ? 'App 較新（預設略過，可手動改為更新）' : 'App is newer (skipped by default)'}</span>` : '',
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
        <li class="imp-row ${badgeCls} ${r.action === 'skip' && r.status !== 'error' ? 'is-dim' : ''}">
          <div class="imp-row-head">
            <div class="imp-row-title">
              <span class="imp-badge ${badgeCls}">${badgeTxt}</span>
              <b class="user-text">${escHtml(r.item)}</b>
            </div>
            <div class="imp-row-meta">
              ${r.date ? `<span>${escHtml(r.date)}</span>` : ''}
              ${catStr ? `<span>${escHtml(catStr)}</span>` : ''}
              ${amtStr ? `<strong>${escHtml(amtStr)}</strong>` : ''}
            </div>
          </div>
          ${r.error ? `<p class="imp-row-err">${escHtml(r.error)}</p>` : ''}
          ${changesHtml}
          ${notesHtml ? `<div class="imp-row-notes">${notesHtml}</div>` : ''}
          ${ctrlHtml}
        </li>`;
    }).join('') : `<li class="imp-empty">${zh ? '此分類沒有項目。' : 'No rows in this filter.'}</li>`;

    const applyLabelParts = [];
    if (actionCounts.update) applyLabelParts.push(zh ? `更新 ${actionCounts.update} 筆` : `Update ${actionCounts.update}`);
    if (actionCounts.add) applyLabelParts.push(zh ? `新增 ${actionCounts.add} 筆` : `Add ${actionCounts.add}`);
    const applyLabel = applyLabelParts.length
      ? (zh ? `套用：${applyLabelParts.join(' · ')}` : `Apply: ${applyLabelParts.join(' · ')}`)
      : (zh ? '沒有需要套用的變更' : 'No changes selected');

    return `
      <div class="imp-shell">
        <div class="imp-review-bar">
          <div>
            <strong>${escHtml(sourceLabel || (zh ? '差異預覽' : 'Diff preview'))}</strong>
            <small>${zh
              ? `共 ${s.total} 列 · ${s.updateCount} 修改 · ${s.newCount} 新增${s.fuzzyCount ? ` · ${s.fuzzyCount} 疑似重複` : ''} · ${s.sameCount} 未變動`
              : `${s.total} rows · ${s.updateCount} changed · ${s.newCount} new${s.fuzzyCount ? ` · ${s.fuzzyCount} similar` : ''} · ${s.sameCount} unchanged`}</small>
          </div>
          <button type="button" class="text-btn" data-imp="reset">${zh ? '更換檔案' : 'Change file'}</button>
        </div>
        ${fallbackEnc ? `<p class="field-hint csv-warn">${zh ? '檔案非 UTF-8，已以 Big5 讀取，請確認文字無亂碼。' : 'File was not UTF-8; decoded as Big5. Please verify text.'}</p>` : ''}
        ${fxNote ? `<p class="field-hint">${zh ? '使用匯率：' : 'FX rates used: '}${escHtml(fxNote)}</p>` : ''}
        ${plan.newMembers.length ? `<p class="field-hint">${zh ? '將新增成員：' : 'New members to add: '}<b>${escHtml(plan.newMembers.map(m => m.name).join(', '))}</b></p>` : ''}
        <div class="imp-filters" role="tablist">
          <button type="button" data-imp-filter="actionable" aria-pressed="${filterTab === 'actionable'}">${zh ? `待處理 (${actionableCount + s.errorCount})` : `Review (${actionableCount + s.errorCount})`}</button>
          ${s.updateCount + s.fuzzyCount ? `<button type="button" data-imp-filter="update" aria-pressed="${filterTab === 'update'}">${zh ? `修改/疑似 (${s.updateCount + s.fuzzyCount})` : `Changed (${s.updateCount + s.fuzzyCount})`}</button>` : ''}
          ${s.newCount ? `<button type="button" data-imp-filter="new" aria-pressed="${filterTab === 'new'}">${zh ? `新增 (${s.newCount})` : `New (${s.newCount})`}</button>` : ''}
          ${s.sameCount ? `<button type="button" data-imp-filter="same" aria-pressed="${filterTab === 'same'}">${zh ? `未變動 (${s.sameCount})` : `Unchanged (${s.sameCount})`}</button>` : ''}
          ${s.errorCount ? `<button type="button" data-imp-filter="error" aria-pressed="${filterTab === 'error'}">${zh ? `異常 (${s.errorCount})` : `Errors (${s.errorCount})`}</button>` : ''}
        </div>
        <ol class="imp-list">${rowsHtml}</ol>
        <div class="imp-footer">
          <button type="button" class="primary imp-apply-btn" data-imp="apply" ${actionCounts.add + actionCounts.update > 0 ? '' : 'disabled'}>${applyLabel}</button>
        </div>
      </div>`;
  };

  window.openSheet({
    title: zh ? '匯入開支 (智慧比對)' : 'Import expenses',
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
        setStatus(zh ? '正在比對差異與取得最新匯率…' : 'Comparing diff & fetching live FX…');
        try {
          const requireApproval = typeof window.needsExpenseApproval === 'function' && window.needsExpenseApproval(tr);
          const actor = typeof window.actorTag === 'function' ? window.actorTag() : '';
          plan = await planExpenseImport(tr, grid, {
            sheetMembers: meta.members || [],
            fxRates: meta.fxRates || {},
            exportedAt: meta.exportedAt || 0,
            resolveFx,
            zh,
            fmtAmount: fmtAmt,
            requireApproval,
            actor
          });
          sourceLabel = meta.label || '';
          fallbackEnc = Boolean(meta.fallback);
          filterTab = (plan.summary.updateCount + plan.summary.newCount + plan.summary.fuzzyCount + plan.summary.errorCount) > 0 ? 'actionable' : 'same';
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
            const res = await window.expXlsxReadFile(f);
            await runPlan(res.grid, { members: res.members, fxRates: res.fxRates, exportedAt: res.exportedAt, label: f.name, fallback: false });
          } else {
            const { text, fallback } = await window.csvReadFile(f);
            const grid = window.csvParse(text);
            if (grid.length < 2) throw new Error(zh ? '檔案內找不到任何開支列。' : 'The file has no expense rows.');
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
          const grid = parsePastedExpenseText(raw, tripCur);
          if (grid.length < 2) {
            setStatus(zh ? '請貼上包含項目與金額的內容（支援 Google Sheets 表格或每行一筆）。' : 'Paste rows containing item and amount (Google Sheets table or one expense per line).', true);
            return;
          }
          await runPlan(grid, { label: zh ? '剪貼簿貼上' : 'Pasted text' });
        } else if (act === 'reset') {
          plan = null;
          repaint();
        } else if (act === 'xlsx-blank' || act === 'xlsx-sample') {
          if (window.__tpEnsureLegacyIo) await window.__tpEnsureLegacyIo();
          window.expXlsxTemplateDownload(tr, act === 'xlsx-sample');
        } else if (act === 'apply' && plan) {
          const snap = structuredClone({ days: tr.days, spots: tr.spots, members: tr.members, expenses: tr.expenses });
          try {
            const res = applyExpenseImportPlan(tr, plan, typeof window.uid === 'function' ? window.uid : undefined);
            if (!res.added && !res.updated && !res.newMembers.length) {
              Object.assign(tr, structuredClone(snap));
              window.toast?.(zh ? '沒有套用任何變更。' : 'No changes applied.');
              return;
            }
            if (tr._vaultId && window.__tpVault?.persist) window.__tpVault.persist(tr);
            window.saveDb?.();
            window.closeSheet?.();
            window.renderExpensesTab?.();
            const parts = [];
            if (res.updated) parts.push(zh ? `已更新 ${res.updated} 筆` : `Updated ${res.updated}`);
            if (res.added) parts.push(zh ? `新增 ${res.added} 筆` : `Added ${res.added}`);
            if (res.newMembers.length) parts.push(zh ? `+${res.newMembers.length} 成員` : `+${res.newMembers.length} members`);
            if (typeof window.expUndoToast === 'function') window.expUndoToast(parts.join(' · '), snap);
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
