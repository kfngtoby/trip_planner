'use strict';
/* Unified Slowpoke launch splash transition (~1.5s smooth preload -> App) + Poketan-inspired Add to Home Screen onboarding. */
(function () {
  const isStandalone = () =>
    window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const zh = () => typeof language !== 'undefined' && language === 'zh';

  /* 1. Unified launch splash -> app cross-fade (replaces duplicate Overview preloader) */
  if (!sessionStorage.getItem('trips_splash_done')) {
    sessionStorage.setItem('trips_splash_done', '1');
    const startedAt = Date.now();
    const MIN_MS = 1350;
    const MAX_MS = 2200;
    const splash = document.createElement('div');
    splash.id = 'app-launch-splash';
    splash.setAttribute('aria-hidden', 'true');
    splash.innerHTML = `
      <div class="launch-card">
        <img src="icons/slowpoke.png" onerror="this.onerror=null;this.src='slowpoke.png';" alt="" width="108" height="94">
        <strong>Trips</strong>
        <span class="launch-track"><span class="launch-fill"></span></span>
      </div>`;
    document.body.appendChild(splash);
    const fill = splash.querySelector('.launch-fill');
    requestAnimationFrame(() => { if (fill) fill.style.width = '48%'; });
    setTimeout(() => { if (fill && !fill.classList.contains('done')) fill.style.width = '84%'; }, 550);

    let finished = false;
    const finishSplash = () => {
      if (finished) return;
      finished = true;
      const wait = Math.max(0, MIN_MS - (Date.now() - startedAt));
      setTimeout(() => {
        if (fill) {
          fill.style.width = '100%';
          fill.classList.add('done');
        }
        setTimeout(() => {
          splash.classList.add('leaving');
          setTimeout(() => splash.remove(), 340);
        }, 240);
      }, wait);
    };

    if (document.readyState === 'complete') finishSplash();
    else window.addEventListener('load', finishSplash, { once: true });
    setTimeout(finishSplash, MAX_MS);
  }

  /* 2. Add to Home Screen banner (only on My trips, only when not already installed) */
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    renderA2hsBanner();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    localStorage.setItem('a2hs_dismissed', '1');
    document.getElementById('a2hs-banner')?.remove();
  });

  function openIosInstallGuide() {
    if (typeof openSheet !== 'function') return;
    const isZh = zh();
    openSheet({
      title: isZh ? '加到主畫面（1 秒開啟）' : 'Add to Home Screen',
      submit: null,
      body: `
        <div class="a2hs-steps">
          <p class="muted">${isZh ? '免下載 App Store，加到主畫面後即可一鍵全螢幕開啟並離線使用。' : 'No App Store needed — open full-screen in 1 tap and use offline.'}</p>
          <div class="a2hs-step"><span class="a2hs-num">1</span><div><strong>${isZh ? '點選 Safari 底部的「分享」圖示 (⎋)' : 'Tap the Share button (⎋) in Safari'}</strong><small>${isZh ? '底部工具列中間的方框加向上箭頭' : 'The square with an upward arrow at the bottom bar'}</small></div></div>
          <div class="a2hs-step"><span class="a2hs-num">2</span><div><strong>${isZh ? '往下滑並點選「加入主畫面」' : 'Scroll down and tap “Add to Home Screen”'}</strong><small>${isZh ? '然後點右上角「新增」即完成！' : 'Then tap “Add” in the top-right corner.'}</small></div></div>
        </div>`
    });
  }

  function renderA2hsBanner() {
    const existing = document.getElementById('a2hs-banner');
    const onHome = !location.hash || location.hash === '#' || location.hash === '#/';
    if (!onHome || isStandalone() || localStorage.getItem('a2hs_dismissed') === '1') {
      existing?.remove();
      return;
    }
    if (!isIOS() && !deferredPrompt) {
      existing?.remove();
      return;
    }
    if (existing) return;
    const app = document.getElementById('app');
    if (!app) return;
    const isZh = zh();
    const banner = document.createElement('div');
    banner.id = 'a2hs-banner';
    banner.className = 'a2hs-banner';
    banner.innerHTML = `
      <img src="icon-192.png" alt="" width="38" height="38">
      <div class="a2hs-copy">
        <strong>${isZh ? '加到主畫面，一鍵開啟' : 'Add to Home Screen'}</strong>
        <small>${isZh ? '像原生 App 一樣全螢幕使用，支援離線' : 'Open in 1 tap like an app & use offline'}</small>
      </div>
      <button type="button" class="a2hs-cta" id="a2hs-action">${deferredPrompt ? (isZh ? '安裝' : 'Install') : (isZh ? '教學' : 'How')}</button>
      <button type="button" class="a2hs-close" id="a2hs-close" aria-label="Dismiss">✕</button>`;
    banner.querySelector('#a2hs-close').onclick = () => {
      localStorage.setItem('a2hs_dismissed', '1');
      banner.remove();
    };
    banner.querySelector('#a2hs-action').onclick = async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice?.outcome === 'accepted') localStorage.setItem('a2hs_dismissed', '1');
        deferredPrompt = null;
        banner.remove();
      } else {
        openIosInstallGuide();
      }
    };
    const slot = document.getElementById('account-slot');
    if (slot && slot.parentNode) slot.parentNode.insertBefore(banner, slot.nextSibling);
    else app.appendChild(banner);
  }

  window.addEventListener('hashchange', () => setTimeout(renderA2hsBanner, 60));
  window.addEventListener('DOMContentLoaded', () => setTimeout(renderA2hsBanner, 160));
})();
