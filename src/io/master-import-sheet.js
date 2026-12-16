import { planItineraryImport, applyItineraryImportPlan, ITIN_CAT_ZH, ITIN_CAT_EN } from '../itinerary/import-engine.js';
import { planExpenseImport, applyExpenseImportPlan, EXP_CAT_ZH } from '../expenses/import-engine.js';
import { planShoppingImport, applyShoppingImportPlan } from '../shopping/import-engine.js';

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
 * All-in-One Master Workbook Importer (`行程 + 開支 + 購物清單` in ONE upload, ONE diff preview, ONE apply + Undo).
 */
export function openMasterWorkbookImportSheet(tr) {
  if (typeof window.guardTripUnlocked === 'function' && !window.guardTripUnlocked(tr)) return;
  const zh = isZhLang();
  const tripCur = (tr.currency || 'HKD').toUpperCase();
  const fmtAmt = (cents, cur) => (typeof window.fmtCur === 'function' ? window.fmtCur(cents, cur || tripCur) : `${cur || tripCur} ${(cents / 100).toFixed(2)}`);

  let fileName = '';
  let plans = null; // { itin, exp, shop }
  let activeSec = 'itin'; // 'itin' | 'exp' | 'shop'
  let showUnchanged = false;

  const resolveFx = async (from, to) => {
    if (from === to) return 1;
    if (typeof window.fxLive === 'function') {
      try { const l = await window.fxLive(from, to); if (l?.rate > 0) return l.rate; } catch {}
    }
    if (typeof window.fxLast === 'function') {
      const c = window.fxLast(from, to); if (c?.rate > 0) return c.rate;
    }
    return 0;
  };

  const countActive = p => (p?.rows || []).filter(r => r.action === 'add' || r.action === 'update').length;

  const renderInputStage = () => `
    <div class="imp-shell">
      <div class="imp-dropzone" id="mimp-dropzone" role="button" tabindex="0">
        <div class="imp-drop-ico" aria-hidden="true">📊</div>
        <strong>${zh ? '一站式匯入 Master Excel (.xlsx)' : 'All-in-One Master Excel Import (.xlsx)'}</strong>
        <small>${zh ? '一次過自動讀取「行程 + 開支 + 購物清單」全部 3 個分頁，顯示差異預覽後一鍵套用。' : 'Reads Itinerary + Expenses + Shopping tabs from one .xlsx workbook, previews all diffs, and applies in 1 tap.'}</small>
        <button type="button" class="primary imp-pick-btn" data-mimp="pick">${zh ? '選擇 Excel 檔案 (.xlsx)' : 'Choose Excel file (.xlsx)'}</button>
      </div>
      <div id="mimp-status" class="imp-status"></div>
      <div class="imp-tpl-bar">
        <span>${zh ? '需要 3 分頁 Master 範本？' : 'Need the 3-tab Master workbook?'}</span>
        <div class="imp-tpl-links">
          <button type="button" class="text-btn" data-mimp="export">${zh ? '匯出目前旅程' : 'Export current trip'}</button>
          <span aria-hidden="true">·</span>
          <button type="button" class="text-btn" data-mimp="blank">${zh ? '空白範本' : 'Blank'}</button>
          <span aria-hidden="true">·</span>
          <button type="button" class="text-btn" data-mimp="sample">${zh ? '日本範例' : 'Sample'}</button>
        </div>
      </div>
    </div>`;

  const renderRowList = (secKey, plan) => {
    if (!plan) return `<p class="imp-empty">${zh ? '此檔案沒有包含此分頁。' : 'This tab was not present in the file.'}</p>`;
    const visible = plan.rows.map((r, idx) => ({ r, idx })).filter(({ r }) => showUnchanged || r.status !== 'same');
    if (!visible.length) {
      return `<p class="imp-empty">${zh ? '此分頁全部項目均與 App 相同（無需更新）。' : 'All rows in this tab match the app (nothing to change).'}</p>`;
    }
    const badgeOf = st => ({
      update: [zh ? '已修改' : 'Changed', 'is-update'],
      new: [zh ? '新增' : 'New', 'is-new'],
      fuzzy: [zh ? '疑似重複' : 'Similar', 'is-fuzzy'],
      same: [zh ? '未變動' : 'Same', 'is-same'],
      error: [zh ? '異常' : 'Error', 'is-error']
    }[st] || ['', '']);

    return `<ol class="imp-list">${visible.map(({ r, idx }) => {
      const [bTxt, bCls] = badgeOf(r.status);
      const rec = r.record || {};
      let title = '', meta = '';
      if (secKey === 'itin') {
        title = rec.title || '';
        const catStr = zh ? (ITIN_CAT_ZH[rec.cat] || rec.cat) : (ITIN_CAT_EN[rec.cat] || rec.cat);
        meta = `<span>${zh ? `第 ${rec.dayNum} 天` : `Day ${rec.dayNum}`}</span>${rec.time ? `<span>${escHtml(rec.time)}</span>` : ''}<span>${escHtml(catStr)}</span>`;
      } else if (secKey === 'exp') {
        title = r.item || rec.name || '';
        const catStr = rec.category ? (zh ? (EXP_CAT_ZH[rec.category] || rec.category) : rec.category) : '';
        meta = `${r.date ? `<span>${escHtml(r.date)}</span>` : ''}${catStr ? `<span>${escHtml(catStr)}</span>` : ''}${rec.amount ? `<strong>${escHtml(fmtAmt(rec.amount, tripCur))}</strong>` : ''}`;
      } else {
        title = rec.name || rec.jpName || '';
        const priceTxt = rec.estPrice > 0 ? `${rec.estCur || 'JPY'} ${Math.round(rec.estPrice * (rec.qty || 1)).toLocaleString()}` : '';
        meta = `${rec.store ? `<span>${escHtml(rec.store)}</span>` : ''}${rec.qty > 1 ? `<span>×${rec.qty}</span>` : ''}${priceTxt ? `<strong>${escHtml(priceTxt)}</strong>` : ''}`;
      }

      const deltas = (r.changes || []).length ? `
        <div class="imp-deltas">
          ${r.changes.map(c => `<div class="imp-delta"><span>${escHtml(c.label)}:</span> <s>${escHtml(c.before)}</s> → <b>${escHtml(c.after)}</b></div>`).join('')}
        </div>` : '';

      let ctrl = '';
      if (r.status === 'update' || r.status === 'fuzzy') {
        ctrl = `<div class="imp-row-acts" role="group">
          <button type="button" data-msec="${secKey}" data-mact="update" data-midx="${idx}" aria-pressed="${r.action === 'update'}">${zh ? '更新' : 'Update'}</button>
          <button type="button" data-msec="${secKey}" data-mact="add" data-midx="${idx}" aria-pressed="${r.action === 'add'}">${zh ? '另作新增' : 'Add new'}</button>
          <button type="button" data-msec="${secKey}" data-mact="skip" data-midx="${idx}" aria-pressed="${r.action === 'skip'}">${zh ? '略過' : 'Skip'}</button>
        </div>`;
      } else if (r.status === 'new') {
        ctrl = `<label class="imp-row-check">
          <input type="checkbox" data-mtog="${secKey}:${idx}" ${r.action === 'add' ? 'checked' : ''}>
          <span>${r.action === 'add' ? (zh ? '匯入' : 'Import') : (zh ? '略過' : 'Skip')}</span>
        </label>`;
      }

      return `<li class="imp-row ${bCls} ${r.action === 'skip' && r.status !== 'error' ? 'is-dim' : ''}">
        <div class="imp-row-head">
          <div class="imp-row-title"><span class="imp-badge ${bCls}">${bTxt}</span><b class="user-text">${escHtml(title)}</b></div>
          <div class="imp-row-meta">${meta}</div>
        </div>
        ${r.error ? `<p class="imp-row-err">${escHtml(r.error)}</p>` : ''}
        ${deltas}
        ${ctrl}
      </li>`;
    }).join('')}</ol>`;
  };

  const renderReviewStage = () => {
    const nItin = countActive(plans.itin);
    const nExp = countActive(plans.exp);
    const nShop = countActive(plans.shop);
    const totalActive = nItin + nExp + nShop;

    const tabs = [
      plans.itin ? ['itin', `${zh ? '行程' : 'Itinerary'} (${nItin})`] : null,
      plans.exp ? ['exp', `${zh ? '開支' : 'Expenses'} (${nExp})`] : null,
      plans.shop ? ['shop', `${zh ? '購物' : 'Shopping'} (${nShop})`] : null
    ].filter(Boolean);

    if (!plans[activeSec] && tabs[0]) activeSec = tabs[0][0];

    const parts = [];
    if (nItin) parts.push(zh ? `行程 ${nItin}` : `Itinerary ${nItin}`);
    if (nExp) parts.push(zh ? `開支 ${nExp}` : `Expenses ${nExp}`);
    if (nShop) parts.push(zh ? `購物 ${nShop}` : `Shopping ${nShop}`);
    const applyTxt = totalActive > 0
      ? (zh ? `一鍵套用全部變更（${parts.join(' · ')}）` : `Apply all (${parts.join(' · ')})`)
      : (zh ? '沒有需要套用的變更' : 'No changes selected');

    return `
      <div class="imp-shell">
        <div class="imp-review-bar">
          <div>
            <strong>${escHtml(fileName)}</strong>
            <small>${zh ? `偵測到 ${tabs.length} 個分頁 · 共 ${totalActive} 項變更待套用` : `Detected ${tabs.length} tabs · ${totalActive} changes ready`}</small>
          </div>
          <button type="button" class="text-btn" data-mimp="reset">${zh ? '更換檔案' : 'Change file'}</button>
        </div>
        <div class="imp-filters" role="tablist">
          ${tabs.map(([k, lbl]) => `<button type="button" data-mimp-sec="${k}" aria-pressed="${activeSec === k}">${escHtml(lbl)}</button>`).join('')}
          <button type="button" data-mimp="toggle-same" aria-pressed="${showUnchanged}">${showUnchanged ? (zh ? '隱藏未變動' : 'Hide same') : (zh ? '顯示未變動' : 'Show same')}</button>
        </div>
        ${renderRowList(activeSec, plans[activeSec])}
        <div class="imp-footer">
          <button type="button" class="primary imp-apply-btn" data-mimp="apply" ${totalActive > 0 ? '' : 'disabled'}>${applyTxt}</button>
        </div>
      </div>`;
  };

  window.openSheet({
    title: zh ? 'Master Excel 一站式匯入' : 'All-in-One Excel Import',
    submit: null,
    body: `<div id="mimp-root">${renderInputStage()}</div>`,
    onOpen: root => {
      const mount = root.querySelector('#mimp-root');
      const repaint = () => {
        mount.innerHTML = plans ? renderReviewStage() : renderInputStage();
        bindDrop();
      };
      const setStatus = (msg, isErr = false) => {
        const el = mount.querySelector('#mimp-status');
        if (el) el.innerHTML = msg ? `<p class="${isErr ? 'csv-warn' : 'field-hint'}">${escHtml(msg)}</p>` : '';
      };

      const handleFile = async f => {
        if (!f) return;
        setStatus(zh ? '正在讀取全部 3 個分頁並比對差異…' : 'Reading all 3 tabs & computing diffs…');
        try {
          if (window.__tpEnsureLegacyIo) await window.__tpEnsureLegacyIo();
          const res = await window.masterXlsxReadFile(f);
          const nextPlans = { itin: null, exp: null, shop: null };
          if (res.itin?.grid?.length > 1) {
            nextPlans.itin = await planItineraryImport(tr, res.itin.grid, {
              exportedAt: res.exportedAt,
              startDate: res.itin.startDate || '',
              zh
            });
          }
          if (res.exp?.grid?.length > 1) {
            const requireApproval = typeof window.needsExpenseApproval === 'function' && window.needsExpenseApproval(tr);
            const actor = typeof window.actorTag === 'function' ? window.actorTag() : '';
            nextPlans.exp = await planExpenseImport(tr, res.exp.grid, {
              sheetMembers: res.exp.members || [],
              fxRates: res.exp.fxRates || {},
              exportedAt: res.exportedAt,
              resolveFx,
              zh,
              fmtAmount: fmtAmt,
              requireApproval,
              actor
            });
          }
          if (res.shop?.length > 1) {
            nextPlans.shop = planShoppingImport(tr, res.shop, { zh });
          }
          plans = nextPlans;
          fileName = f.name;
          activeSec = countActive(plans.itin) ? 'itin' : countActive(plans.exp) ? 'exp' : countActive(plans.shop) ? 'shop' : (plans.itin ? 'itin' : plans.exp ? 'exp' : 'shop');
          repaint();
        } catch (err) {
          plans = null;
          setStatus(err.message || (zh ? '讀取檔案失敗' : 'Failed to read Excel file'), true);
        }
      };

      const bindDrop = () => {
        const dz = mount.querySelector('#mimp-dropzone');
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
      bindDrop();

      root.onchange = e => {
        const chk = e.target.closest('[data-mtog]');
        if (chk && plans) {
          const [sec, iStr] = chk.dataset.mtog.split(':');
          const r = plans[sec]?.rows?.[Number(iStr)];
          if (r) { r.action = chk.checked ? 'add' : 'skip'; repaint(); }
        }
      };

      root.onclick = async e => {
        const secBtn = e.target.closest('[data-mimp-sec]');
        if (secBtn) { activeSec = secBtn.dataset.mimpSec; repaint(); return; }

        const rowAct = e.target.closest('[data-mact]');
        if (rowAct && plans) {
          const r = plans[rowAct.dataset.msec]?.rows?.[Number(rowAct.dataset.midx)];
          if (r) { r.action = rowAct.dataset.mact; repaint(); }
          return;
        }

        const btn = e.target.closest('[data-mimp]');
        if (!btn) return;
        const act = btn.dataset.mimp;

        if (act === 'pick') {
          if (window.__tpEnsureLegacyIo) await window.__tpEnsureLegacyIo();
          const f = await window.csvPickFile();
          if (f) await handleFile(f);
        } else if (act === 'reset') {
          plans = null;
          repaint();
        } else if (act === 'toggle-same') {
          showUnchanged = !showUnchanged;
          repaint();
        } else if (act === 'export' || act === 'blank' || act === 'sample') {
          if (window.__tpEnsureLegacyIo) await window.__tpEnsureLegacyIo();
          if (act === 'export') window.xlsxExport?.(tr);
          else window.xlsxTemplateDownload?.(tr, act === 'sample');
        } else if (act === 'apply' && plans) {
          const snap = structuredClone({ days: tr.days, spots: tr.spots, members: tr.members, expenses: tr.expenses, shopping: tr.shopping || [] });
          try {
            const uidFn = typeof window.uid === 'function' ? window.uid : undefined;
            const rI = plans.itin ? applyItineraryImportPlan(tr, plans.itin, uidFn) : { added: 0, updated: 0 };
            const rE = plans.exp ? applyExpenseImportPlan(tr, plans.exp, uidFn) : { added: 0, updated: 0 };
            const rS = plans.shop ? applyShoppingImportPlan(tr, plans.shop, uidFn) : { added: 0, updated: 0 };
            tr.updatedAt = Date.now();
            if (tr._vaultId && window.__tpVault?.persist) window.__tpVault.persist(tr);
            window.saveDb?.();
            window.closeSheet?.();
            window.route?.();
            const sum = [];
            if (rI.added + rI.updated) sum.push(zh ? `行程 ${rI.added + rI.updated}` : `Itinerary ${rI.added + rI.updated}`);
            if (rE.added + rE.updated) sum.push(zh ? `開支 ${rE.added + rE.updated}` : `Expenses ${rE.added + rE.updated}`);
            if (rS.added + rS.updated) sum.push(zh ? `購物 ${rS.added + rS.updated}` : `Shopping ${rS.added + rS.updated}`);
            const msg = zh ? `已套用：${sum.join(' · ')}` : `Applied: ${sum.join(' · ')}`;
            if (typeof window.undoToast === 'function') window.undoToast(msg, snap);
            else window.toast?.(msg);
          } catch (err) {
            Object.assign(tr, structuredClone(snap));
            window.toast?.(err.message || (zh ? '匯入失敗' : 'Import failed'));
          }
        }
      };
    }
  });
}
