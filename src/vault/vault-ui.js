// XSS-safe Private Trip Vault & Edit-Lock UI (100% DOM APIs + textContent; zero innerHTML)
import {
  getVaultStatus,
  unlockVault,
  lockVault,
  changeVaultPassphrase,
  toggleTripEditLock
} from './trip-vault.js';

let activeDialog = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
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
  const title = el('h2', '', mode === 'change' ? 'Change Vault Passcode' : 'Unlock Private Trip Vault');
  title.id = 'tp-vault-dlg-title';
  const closeX = el('button', 'icon-btn', '✕');
  closeX.type = 'button';
  closeX.setAttribute('aria-label', 'Close');
  head.append(title, closeX);

  const sub = el(
    'p',
    'tp-vault-sub',
    mode === 'change'
      ? 'Re-encrypts your private trip locally with PBKDF2-SHA256 (600,000 rounds) and AES-256-GCM. Choose 8+ characters.'
      : 'Encrypted with AES-256-GCM. Enter your passphrase to unlock your private trip in read-only mode on this device.'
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
    const eye = el('button', 'tp-vault-eye', 'Show');
    eye.type = 'button';
    eye.addEventListener('click', () => {
      const showing = inp.type === 'text';
      inp.type = showing ? 'password' : 'text';
      eye.textContent = showing ? 'Show' : 'Hide';
    });
    row.append(inp, eye);
    wrap.append(row);
    return { wrap, inp };
  };

  const f1 = buildPwField(
    mode === 'change' ? 'New passphrase (min 8 chars)' : 'Passphrase',
    'tp-vault-pass-1',
    mode === 'change' ? 'At least 8 characters' : 'Enter vault passphrase'
  );
  const f2 = mode === 'change'
    ? buildPwField('Confirm new passphrase', 'tp-vault-pass-2', 'Re-enter passphrase')
    : null;

  const errEl = el('p', 'tp-vault-error', '');
  errEl.id = 'tp-vault-error';
  errEl.setAttribute('role', 'alert');

  const foot = el('div', 'tp-vault-form-foot');
  const cancelBtn = el('button', '', 'Cancel');
  cancelBtn.type = 'button';
  const submitBtn = el('button', 'primary', mode === 'change' ? 'Update Passcode' : 'Unlock');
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
      errEl.textContent = 'Passphrase is required.';
      f1.inp.focus();
      return;
    }
    if (mode === 'change') {
      if (v1.length < 8) {
        errEl.textContent = 'Passphrase must be at least 8 characters.';
        f1.inp.focus();
        return;
      }
      if (v1 !== (f2?.inp.value || '')) {
        errEl.textContent = 'Passphrases do not match.';
        f2?.inp.focus();
        return;
      }
    }

    submitBtn.disabled = true;
    cancelBtn.disabled = true;
    submitBtn.textContent = mode === 'change' ? 'Encrypting…' : 'Decrypting…';
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 16)));

    try {
      if (mode === 'change') {
        await changeVaultPassphrase(v1);
        cleanup();
        window.toast?.('Vault passcode updated');
      } else {
        await unlockVault(v1);
        cleanup();
        window.toast?.('Private vault unlocked (read-only)');
      }
    } catch {
      errEl.textContent = mode === 'change'
        ? 'Could not update passcode.'
        : 'Incorrect passphrase — try again';
      submitBtn.disabled = false;
      cancelBtn.disabled = false;
      submitBtn.textContent = mode === 'change' ? 'Update Passcode' : 'Unlock';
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
      const label = tr._vaultId
        ? (tr.locked ? '🔒 Private · Read-only' : '🔓 Private · Editing')
        : '🔒 Read-only';
      meta.appendChild(el('span', 'tp-vault-trip-badge', label));
    }
  }

  const status = getVaultStatus();
  const anchor = home.querySelector('.home-tools');

  if (!status.unlocked) {
    const card = el('button', 'tp-vault-card');
    card.type = 'button';
    card.id = 'tp-vault-card';

    const ico = el('span', 'tp-vault-ico', '🔒');
    ico.setAttribute('aria-hidden', 'true');

    const copy = el('span', 'tp-vault-copy');
    copy.append(
      el('strong', '', 'Private Trip Vault'),
      el('small', '', 'AES-256-GCM encrypted · Tap to unlock')
    );

    const cta = el('span', 'tp-vault-cta', 'Unlock');
    card.append(ico, copy, cta);
    card.addEventListener('click', () => openVaultDialog('unlock'));

    if (anchor) anchor.before(card);
    else home.appendChild(card);
  } else {
    const bar = el('div', 'tp-vault-active-bar');
    bar.id = 'tp-vault-bar';

    const lockBtn = el('button', 'tp-vault-btn primary', '🔒 Lock Vault');
    lockBtn.type = 'button';
    lockBtn.id = 'tp-vault-lock-btn';
    lockBtn.addEventListener('click', () => lockVault());

    const passBtn = el('button', 'tp-vault-btn', 'Change Passcode');
    passBtn.type = 'button';
    passBtn.id = 'tp-vault-pass-btn';
    passBtn.addEventListener('click', () => openVaultDialog('change'));

    bar.append(lockBtn, passBtn);
    if (anchor) anchor.before(bar);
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

  const status = el(
    'span',
    'tp-lock-status',
    tr.locked ? '🔒 Read-only' : '🔓 Editing unlocked'
  );

  const actions = el('span', 'tp-lock-actions');
  const toggleBtn = el(
    'button',
    `tp-lock-pill${tr.locked ? ' accent' : ''}`,
    tr.locked ? 'Unlock Editing' : 'Lock Editing'
  );
  toggleBtn.type = 'button';
  toggleBtn.id = 'tp-edit-lock-toggle';
  toggleBtn.addEventListener('click', () => toggleTripEditLock(tr.id));
  actions.append(toggleBtn);

  if (tr._vaultId) {
    const lockVaultBtn = el('button', 'tp-lock-pill', '🔒 Lock Vault');
    lockVaultBtn.type = 'button';
    lockVaultBtn.id = 'tp-trip-lock-vault-btn';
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
