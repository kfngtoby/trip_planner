'use strict';
/* Add to Home Screen onboarding banner + iOS Safari install sheet (live EN/中文 sync on langchange). */
(function () {
  const isStandalone = () =>
    window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const zh = () => typeof language !== 'undefined' && language === 'zh';

  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    renderA2hsBanner(true);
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
          <div class="a2hs-step"><span class="a2hs-num">1</span><div><strong>${isZh ? '點按 Safari 底部的「分享」圖示 (⎋)' : 'Tap the Share button (⎋) in Safari'}</strong><small>${isZh ? '底部工具列中間的方框加向上箭頭' : 'The square with an upward arrow at the bottom bar'}</small></div></div>
          <div class="a2hs-step"><span class="a2hs-num">2</span><div><strong>${isZh ? '往下滑並點按「加入主畫面」' : 'Scroll down and tap “Add to Home Screen”'}</strong><small>${isZh ? '然後點按右上角「新增」即完成！' : 'Then tap “Add” in the top-right corner.'}</small></div></div>
        </div>`
    });
  }

  function renderA2hsBanner(force = false) {
    const existing = document.getElementById('a2hs-banner');
    const onHome = !location.hash || location.hash === '#' || location.hash === '#/';
    const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
    if (!onHome || isNative || isStandalone() || localStorage.getItem('a2hs_dismissed') === '1') {
      existing?.remove();
      return;
    }
    if (!isIOS() && !deferredPrompt) {
      existing?.remove();
      return;
    }
    if (existing && !force) return;
    existing?.remove();
    const home = document.querySelector('main.home');
    if (!home) return;
    const isZh = zh();
    const banner = document.createElement('div');
    banner.id = 'a2hs-banner';
    banner.className = 'a2hs-banner';
    banner.innerHTML = `
      <img src="icon-192.png" alt="" width="40" height="40">
      <div class="a2hs-copy">
        <strong>${isZh ? '加到主畫面，一鍵開啟' : 'Add to Home Screen'}</strong>
        <small>${isZh ? '像原生 App 一樣全螢幕使用，支援離線' : 'Open in 1 tap like an app & use offline'}</small>
      </div>
      <button type="button" class="a2hs-cta" id="a2hs-action">${deferredPrompt ? (isZh ? '安裝' : 'Install') : (isZh ? '教學' : 'How')}</button>
      <button type="button" class="a2hs-close" id="a2hs-close" aria-label="${isZh ? '關閉' : 'Dismiss'}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg></button>`;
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
    home.appendChild(banner);
  }

  window.addEventListener('hashchange', () => setTimeout(() => renderA2hsBanner(false), 60));
  window.addEventListener('langchange', () => setTimeout(() => renderA2hsBanner(true), 20));
  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', () => setTimeout(() => renderA2hsBanner(false), 160));
  } else {
    setTimeout(() => renderA2hsBanner(false), 160);
  }
})();
