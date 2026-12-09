// XSS-safe Private Trip Vault & Edit-Lock UI (100% DOM APIs + textContent; zero innerHTML)
import {
  getVaultStatus,
  unlockVault,
  lockVault,
  changeVaultPassphrase,
  toggleTripEditLock
} from './trip-vault.js';

let activeDialog = null;

function isZh() {
  try {
    return document.documentElement.lang.startsWith('zh') || localStorage.getItem('trip-lang') === 'zh';
  } catch {
    return document.documentElement.lang.startsWith('zh');
  }
}

function trTxt(en, zh) {
  return isZh() ? zh : en;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function lockSvg(unlocked = false, size = 16) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const r = document.createElementNS(NS, 'rect');
  r.setAttribute('x', '5');
  r.setAttribute('y', '11');
  r.setAttribute('width', '14');
  r.setAttribute('height', '10');
  r.setAttribute('rx', '2');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', unlocked ? 'M8 11V7a4 4 0 0 1 7.6-1.6' : 'M8 11V7a4 4 0 0 1 8 0v4');
  svg.append(r, p);
  return svg;
}

function openVaultDialog(mode = 'unlock') {
  if (activeDialog) {
    try { activeDialog.close(); } catch {}
    activeDialog.remove();
    activeDialog = null;
  }

  const dlg = el('dialog', 'tp-vault-dialog');
  dlg.id = 'tp-vault-dialog';
  dlg.setAttribute('aria-labelledby', 'tp-vault-dlg-title');

  const form = el('form', 'tp-vault-form');
  form.noValidate = true;

  const head = el('div', 'tp-vault-form-head');
  const title = el(
    'h2',
    '',
    mode === 'change' ? trTxt('Change Vault Passcode', '更改保險庫密碼') : trTxt('Unlock Private Trip Vault', '解鎖私密旅程保險庫')
  );
  title.id = 'tp-vault-dlg-title';
  const closeX = el('button', 'icon-btn', '✕');
  closeX.type = 'button';
  closeX.setAttribute('aria-label', trTxt('Close', '關閉'));
  head.append(title, closeX);

  const sub = el(
    'p',
    'tp-vault-sub',
    mode === 'change'
      ? trTxt('Re-encrypts your private trip locally on this device. Choose 8 or more characters.', '於此裝置本機重新加密私密旅程，請設定至少 8 個字元。')
      : trTxt('Protected locally on this device. Enter your passcode to unlock in read-only mode.', '此旅程已於裝置本機加密保護，請輸入密碼以唯讀模式解鎖。')
  );

  const buildPwField = (labelTxt, inputId, placeholder) => {
    const wrap = el('label', 'tp-vault-field');
    wrap.append(el('span', '', labelTxt));
    const row = el('div', 'tp-vault-input-wrap');
    const inp = document.createElement('input');
    inp.type = 'password';
    inp.id = inputId;
    inp.autocomplete = 'off';
    inp.autocapitalize = 'none';
    inp.spellcheck = false;
    inp.placeholder = placeholder;
    const eye = el('button', 'tp-vault-eye', trTxt('Show', '顯示'));
    eye.type = 'button';
    eye.addEventListener('click', () => {
      const showing = inp.type === 'text';
      inp.type = showing ? 'password' : 'text';
      eye.textContent = showing ? trTxt('Show', '顯示') : trTxt('Hide', '隱藏');
    });
    row.append(inp, eye);
    wrap.append(row);
    return { wrap, inp };
  };

  const f1 = buildPwField(
    mode === 'change' ? trTxt('New passcode (min 8 chars)', '新密碼（至少 8 個字元）') : trTxt('Passcode', '密碼'),
    'tp-vault-pass-1',
    mode === 'change' ? trTxt('At least 8 characters', '至少 8 個字元') : trTxt('Enter vault passcode', '輸入保險庫密碼')
  );
  const f2 = mode === 'change'
    ? buildPwField(trTxt('Confirm new passcode', '確認新密碼'), 'tp-vault-pass-2', trTxt('Re-enter passcode', '再次輸入密碼'))
    : null;

  const errEl = el('p', 'tp-vault-error', '');
  errEl.id = 'tp-vault-error';
  errEl.setAttribute('role', 'alert');

  const foot = el('div', 'tp-vault-form-foot');
  const cancelBtn = el('button', '', trTxt('Cancel', '取消'));
  cancelBtn.type = 'button';
  const submitBtn = el('button', 'primary', mode === 'change' ? trTxt('Update Passcode', '更新密碼') : trTxt('Unlock', '解鎖'));
  submitBtn.id = 'tp-vault-submit';
  submitBtn.type = 'submit';
  foot.append(cancelBtn, submitBtn);

  form.append(head, sub, f1.wrap);
  if (f2) form.append(f2.wrap);
  form.append(errEl, foot);
  dlg.append(form);
  document.body.appendChild(dlg);
  activeDialog = dlg;

  const cleanup = () => {
    try { dlg.close(); } catch {}
    dlg.remove();
    if (activeDialog === dlg) activeDialog = null;
  };

  closeX.addEventListener('click', cleanup);
  cancelBtn.addEventListener('click', cleanup);
  dlg.addEventListener('click', (ev) => {
    if (ev.target === dlg) cleanup();
  });

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    errEl.textContent = '';
    const v1 = f1.inp.value;
    if (!v1) {
      errEl.textContent = trTxt('Passcode is required.', '請輸入密碼。');
      f1.inp.focus();
      return;
    }
    if (mode === 'change') {
      if (v1.length < 8) {
        errEl.textContent = trTxt('Passcode must be at least 8 characters.', '密碼必須至少 8 個字元。');
        f1.inp.focus();
        return;
      }
      if (v1 !== (f2?.inp.value || '')) {
        errEl.textContent = trTxt('Passcodes do not match.', '兩次輸入的密碼不相符。');
        f2?.inp.focus();
        return;
      }
    }

    submitBtn.disabled = true;
    cancelBtn.disabled = true;
    submitBtn.textContent = mode === 'change' ? trTxt('Encrypting…', '正在加密…') : trTxt('Decrypting…', '正在解密…');
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 16)));

    try {
      if (mode === 'change') {
        await changeVaultPassphrase(v1);
        cleanup();
        window.toast?.(trTxt('Vault passcode updated', '保險庫密碼已更新'));
      } else {
        await unlockVault(v1);
        cleanup();
        window.toast?.(trTxt('Private vault unlocked (read-only)', '私密保險庫已解鎖（唯讀）'));
      }
    } catch {
      errEl.textContent = mode === 'change'
        ? trTxt('Could not update passcode.', '無法更新密碼。')
        : trTxt('Incorrect passphrase — try again', '密碼不正確，請重試');
      submitBtn.disabled = false;
      cancelBtn.disabled = false;
      submitBtn.textContent = mode === 'change' ? trTxt('Update Passcode', '更新密碼') : trTxt('Unlock', '解鎖');
      f1.inp.select();
      f1.inp.focus();
    }
  });

  if (typeof dlg.showModal === 'function') dlg.showModal();
  else dlg.setAttribute('open', '');
  setTimeout(() => f1.inp.focus(), 40);
}

function decorateHomeVault() {
  const home = document.querySelector('main.home');
  if (!home) return;

  home.querySelector('#tp-vault-card')?.remove();
  home.querySelector('#tp-vault-bar')?.remove();
  home.querySelectorAll('.tp-vault-trip-badge').forEach((n) => n.remove());

  const trips = Array.isArray(window.db?.trips) ? window.db.trips : [];
  const tripLinks = [...home.querySelectorAll('a.trip-link')];
  for (const tr of trips) {
    if (!tr || (!tr._vaultId && !tr.locked)) continue;
    const expectedHref = `#/trip/${tr.id}/map`;
    const link = tripLinks.find((a) => a.getAttribute('href') === expectedHref);
    const meta = link?.querySelector('.trip-meta');
    if (meta) {
      const badge = el('span', 'tp-vault-trip-badge');
      const lbl = el('span', '', tr._vaultId
        ? (tr.locked ? trTxt('Private · Read-only', '私密 · 唯讀') : trTxt('Private · Editing', '私密 · 可編輯'))
        : trTxt('Read-only', '唯讀'));
      badge.append(lockSvg(!tr.locked, 12), lbl);
      meta.appendChild(badge);
    }
  }

  const status = getVaultStatus();
  const listEl = home.querySelector('.trip-list');

  if (!status.unlocked) {
    const card = el('button', 'tp-vault-card');
    card.type = 'button';
    card.id = 'tp-vault-card';

    const ico = el('span', 'tp-vault-ico');
    ico.append(lockSvg(false, 20));
    ico.setAttribute('aria-hidden', 'true');

    const copy = el('span', 'tp-vault-copy');
    copy.append(
      el('strong', '', trTxt('Private Trip Vault', '私密行程保險庫')),
      el('small', '', trTxt('Locked on this device · Tap to unlock', '已於此裝置鎖定 · 點按解鎖'))
    );

    const cta = el('span', 'tp-vault-cta', trTxt('Unlock', '解鎖'));
    card.append(ico, copy, cta);
    card.addEventListener('click', () => openVaultDialog('unlock'));

    if (listEl) listEl.after(card);
    else home.appendChild(card);
  } else {
    const bar = el('div', 'tp-vault-active-bar');
    bar.id = 'tp-vault-bar';

    const lockBtn = el('button', 'tp-vault-btn primary');
    lockBtn.type = 'button';
    lockBtn.id = 'tp-vault-lock-btn';
    lockBtn.append(lockSvg(false, 15), el('span', '', trTxt('Lock Vault', '鎖定保險庫')));
    lockBtn.addEventListener('click', () => lockVault());

    const passBtn = el('button', 'tp-vault-btn', trTxt('Change Passcode', '更改密碼'));
    passBtn.type = 'button';
    passBtn.id = 'tp-vault-pass-btn';
    passBtn.addEventListener('click', () => openVaultDialog('change'));

    bar.append(lockBtn, passBtn);
    if (listEl) listEl.after(bar);
    else home.appendChild(bar);
  }
}

function decorateTripLockBanner() {
  const app = document.getElementById('app');
  if (!app) return;
  app.querySelector('#tp-lock-banner')?.remove();

  const tr = typeof window.trip === 'function' ? window.trip() : null;
  if (!tr || (!tr.locked && !tr._vaultId)) return;

  const banner = el('div', `tp-lock-banner${tr.locked ? '' : ' is-unlocked'}`);
  banner.id = 'tp-lock-banner';

  const status = el('span', 'tp-lock-status');
  status.append(lockSvg(!tr.locked, 14), el('span', '', tr.locked ? trTxt('Read-only', '唯讀') : trTxt('Editing unlocked', '已允許編輯')));

  const actions = el('span', 'tp-lock-actions');
  const toggleBtn = el(
    'button',
    `tp-lock-pill${tr.locked ? ' accent' : ''}`,
    tr.locked ? trTxt('Unlock Editing', '解除編輯鎖定') : trTxt('Lock Editing', '鎖定編輯')
  );
  toggleBtn.type = 'button';
  toggleBtn.id = 'tp-edit-lock-toggle';
  toggleBtn.addEventListener('click', () => toggleTripEditLock(tr.id));
  actions.append(toggleBtn);

  if (tr._vaultId) {
    const lockVaultBtn = el('button', 'tp-lock-pill');
    lockVaultBtn.type = 'button';
    lockVaultBtn.id = 'tp-trip-lock-vault-btn';
    lockVaultBtn.append(lockSvg(false, 13), el('span', '', trTxt('Lock Vault', '鎖定保險庫')));
    lockVaultBtn.addEventListener('click', () => lockVault());
    actions.append(lockVaultBtn);
  }

  banner.append(status, actions);

  const panels = app.querySelector('#trip-panels');
  if (panels) {
    panels.prepend(banner);
  } else {
    const bar = app.querySelector('header.bar.trip-bar');
    if (bar) bar.insertAdjacentElement('afterend', banner);
    else app.prepend(banner);
  }
}

function installVaultHooks() {
  if (typeof window.renderHome === 'function' && !window.renderHome.__tpVaultWrapped) {
    const origHome = window.renderHome;
    window.renderHome = function wrappedRenderHome(...args) {
      const out = origHome.apply(this, args);
      decorateHomeVault();
      return out;
    };
    window.renderHome.__tpVaultWrapped = true;
  }

  if (typeof window.renderTrip === 'function' && !window.renderTrip.__tpVaultWrapped) {
    const origTrip = window.renderTrip;
    window.renderTrip = function wrappedRenderTrip(...args) {
      const out = origTrip.apply(this, args);
      decorateTripLockBanner();
      return out;
    };
    window.renderTrip.__tpVaultWrapped = true;
  }

  decorateHomeVault();
  decorateTripLockBanner();
}

window.addEventListener('tp:vault-change', () => {
  decorateHomeVault();
  decorateTripLockBanner();
});
window.addEventListener('langchange', () => {
  decorateHomeVault();
  decorateTripLockBanner();
});
window.addEventListener('hashchange', () => {
  setTimeout(() => {
    decorateHomeVault();
    decorateTripLockBanner();
  }, 0);
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(installVaultHooks, 0));
} else {
  queueMicrotask(installVaultHooks);
}

export { openVaultDialog, decorateHomeVault, decorateTripLockBanner };
