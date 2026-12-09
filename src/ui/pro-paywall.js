// Trip Companion Pro Paywall Bottom Sheet (App Store Guideline 3.1.2 & 3.1.1 compliant)
// 100% XSS-safe DOM construction (zero innerHTML), wired to src/monetization/entitlements.js.

import appIconUrl from './assets/app-icon.webp';
import proHorizonUrl from './assets/pro-horizon.webp';
import { isNativeIOS } from '../ios/capacitor-bridge.js';

function isZh() {
  if (typeof language !== 'undefined') return language === 'zh';
  try {
    return document.documentElement.lang.startsWith('zh') || localStorage.getItem('trip-lang') === 'zh';
  } catch {
    return document.documentElement.lang.startsWith('zh');
  }
}

const FEATURE_COPY = {
  group_sync: 'Share one live itinerary and split balances across everyone on the trip.',
  cloud_vault: 'Keep full-resolution receipts synced privately across your trip group.',
  unlimited_ai: 'Remove the 3/day cap for unlimited automatic receipt scanning.',
  edge_ai_scan: 'Remove the 3/day cap for unlimited automatic receipt scanning.',
  dynamic_island: 'Follow your next stop, walking distance, and timing on your Lock Screen.',
  offline_maps: 'Save full city maps ahead of time for zero-signal subway and mountain legs.'
};

const FEATURE_COPY_ZH = {
  group_sync: '即時共享同一份行程，並為同遊夥伴自動精算分帳。',
  cloud_vault: '將高畫質收據私人備份並安全同步給行程群組成員。',
  unlimited_ai: '解除每日 3 次上限，隨時無限次自動辨識掃描收據。',
  edge_ai_scan: '解除每日 3 次上限，隨時無限次自動辨識掃描收據。',
  dynamic_island: '在鎖定畫面與動態島即時掌握下一站、步行距離與倒數時間。',
  offline_maps: '提前儲存完整城市離線地圖，地下鐵或山區無訊號也能順利導航。'
};

// Reordered with highest-value paid differentiators above the fold + calm traveler copy
const COMPARISON_ROWS = [
  ['Live group trip sync', 'Device only', 'Host unlocks whole group'],
  ['Receipt capture & parsing', '3 / day smart scan', 'Unlimited'],
  ['Shared receipt archive', 'This device', 'Synced with group'],
  ['Offline city maps', 'Recent area', 'Full city downloads'],
  ['Lock Screen live stop timer', '—', 'Included'],
  ['Unlimited trips & splits', 'Included', 'Included']
];

const COMPARISON_ROWS_ZH = [
  ['群組即時行程同步', '僅限此裝置', '建立者解鎖全團'],
  ['收據智能掃描解析', '每日 3 次', '無限制'],
  ['共享收據雲端檔案庫', '本機保存', '全團同步共用'],
  ['離線城市地圖', '近期區域', '完整城市下載'],
  ['鎖定畫面即時下一站計時', '—', '已包含'],
  ['無限建立行程與分帳', '已包含', '已包含']
];

let dialogEl = null;
let selectedPlan = 'annual';
let contextFeature = '';
let statusMessage = '';
let legalExpanded = false;
let demoExpanded = false;
let initialized = false;

function getEntitlementsApi() {
  return window.__tpEntitlements || null;
}

function isProActive() {
  try {
    return Boolean(getEntitlementsApi()?.isPro?.());
  } catch {
    return false;
  }
}

function allowDemoUi() {
  if (isNativeIOS()) return false;
  try {
    return new URLSearchParams(location.search).get('demo') === '1' || demoExpanded || isProActive();
  } catch {
    return demoExpanded || isProActive();
  }
}

function getPricing() {
  const apiPricing = getEntitlementsApi()?.PRICING;
  return {
    annual: {
      price: apiPricing?.annual?.price || '$39',
      period: apiPricing?.annual?.period || 'yr',
      savings: apiPricing?.annual?.savings || 'Save 35%',
      trialDays: apiPricing?.annual?.trialDays || 7
    },
    tripPass: {
      price: apiPricing?.tripPass?.price || '$5.99',
      period: apiPricing?.tripPass?.period || 'trip'
    },
    monthly: {
      price: apiPricing?.monthly?.price || '$4.99',
      period: apiPricing?.monthly?.period || 'mo'
    }
  };
}

function renderPaywallContent() {
  if (!dialogEl) return;
  const zh = isZh();
  const pricing = getPricing();
  const proOn = isProActive();

  const hero = document.createElement('div');
  hero.className = 'tp-pw-hero';

  const grab = document.createElement('span');
  grab.className = 'tp-pw-grab';
  grab.setAttribute('aria-hidden', 'true');

  const img = document.createElement('img');
  img.className = 'tp-pw-hero-img';
  img.src = proHorizonUrl;
  img.alt = zh ? '日本海岸線行程插畫' : 'Japan coastal route illustration';

  const fade = document.createElement('div');
  fade.className = 'tp-pw-hero-fade';
  fade.setAttribute('aria-hidden', 'true');

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'tp-pw-close';
  closeBtn.setAttribute('aria-label', zh ? '關閉 Trip Companion Pro' : 'Close Trip Companion Pro');
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', closeProPaywall);

  hero.append(grab, img, fade, closeBtn);

  const body = document.createElement('div');
  body.className = 'tp-pw-body';

  const header = document.createElement('div');
  header.className = 'tp-pw-header';

  const icon = document.createElement('img');
  icon.className = 'tp-pw-appicon';
  icon.src = appIconUrl;
  icon.alt = zh ? 'Trip Companion 應用圖示' : 'Trip Companion app icon';
  icon.width = 54;
  icon.height = 54;

  const titles = document.createElement('div');
  titles.className = 'tp-pw-titles';

  const h2 = document.createElement('h2');
  h2.id = 'tp-pw-title';
  h2.textContent = proOn
    ? (zh ? 'Trip Companion Pro 已啟用' : 'Trip Companion Pro Active')
    : 'Trip Companion Pro';

  const sub = document.createElement('p');
  sub.textContent = zh
    ? '即時共享行程、無限掃描所有收據，並在每一站使用離線地圖。'
    : 'Share live itineraries, scan every receipt, and carry offline maps across every leg.';

  titles.append(h2, sub);
  header.append(icon, titles);
  body.appendChild(header);

  // Only show contextual reason banner for specific gated triggers (never duplicate generic copy)
  const ctxText = (zh ? FEATURE_COPY_ZH[contextFeature] : FEATURE_COPY[contextFeature]) || '';
  if (ctxText && !proOn) {
    const ctxBanner = document.createElement('div');
    ctxBanner.className = 'tp-pw-context';
    ctxBanner.textContent = ctxText;
    body.appendChild(ctxBanner);
  }

  // Connected 3-option segmented billing control
  const billing = document.createElement('div');
  billing.className = 'tp-pw-billing';

  const seg = document.createElement('div');
  seg.className = 'tp-pw-segment';
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-label', zh ? '計費方案' : 'Billing cadence');

  const makeSegOption = (planKey, nameText, metaText, subText = '') => {
    const label = document.createElement('label');
    label.className = `tp-pw-seg-opt${selectedPlan === planKey ? ' is-selected' : ''}`;

    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'tp-pw-plan';
    radio.value = planKey;
    radio.checked = selectedPlan === planKey;
    radio.addEventListener('change', () => {
      selectedPlan = planKey;
      statusMessage = '';
      renderPaywallContent();
    });

    const name = document.createElement('span');
    name.className = 'tp-pw-seg-name';
    name.textContent = nameText;

    const meta = document.createElement('span');
    meta.className = 'tp-pw-seg-meta';
    meta.textContent = metaText;

    label.append(radio, name, meta);
    if (subText) {
      const subEl = document.createElement('span');
      subEl.className = 'tp-pw-seg-sub';
      subEl.textContent = subText;
      label.append(subEl);
    }
    return label;
  };

  seg.append(
    makeSegOption(
      'annual',
      zh ? '年費方案' : 'Annual',
      zh ? `${pricing.annual.price} / 年` : `${pricing.annual.price}/${pricing.annual.period}`,
      zh ? '省 35%' : pricing.annual.savings
    ),
    makeSegOption(
      'tripPass',
      zh ? '單次行程' : 'Trip Pass',
      zh ? `${pricing.tripPass.price} / 行程` : `${pricing.tripPass.price} / trip`
    ),
    makeSegOption(
      'monthly',
      zh ? '月費方案' : 'Monthly',
      zh ? `${pricing.monthly.price} / 月` : `${pricing.monthly.price}/${pricing.monthly.period}`
    )
  );

  const priceLine = document.createElement('div');
  priceLine.className = 'tp-pw-price-line';

  const priceEl = document.createElement('strong');
  priceEl.className = 'tp-pw-price';
  priceEl.textContent = selectedPlan === 'annual'
    ? (zh ? `${pricing.annual.price} / 年（每月約 $3.25）` : `${pricing.annual.price} / ${pricing.annual.period} ($3.25/mo)`)
    : selectedPlan === 'tripPass'
      ? (zh ? `${pricing.tripPass.price} · 單次行程適用` : `${pricing.tripPass.price} · One trip`)
      : (zh ? `${pricing.monthly.price} / 月` : `${pricing.monthly.price} / ${pricing.monthly.period}`);

  const trialEl = document.createElement('span');
  trialEl.className = 'tp-pw-trial-note';
  trialEl.textContent = selectedPlan === 'annual'
    ? (zh ? `含 ${pricing.annual.trialDays} 天免費試用` : `${pricing.annual.trialDays}-day free trial`)
    : selectedPlan === 'tripPass'
      ? (zh ? '建立者即可解鎖全團成員' : 'Host unlocks entire group')
      : (zh ? '隨時可取消' : 'Cancel anytime');

  priceLine.append(priceEl, trialEl);
  billing.append(seg, priceLine);
  body.appendChild(billing);

  // Free vs Pro comparison table
  const table = document.createElement('table');
  table.className = 'tp-pw-table';
  table.setAttribute('aria-label', zh ? '免費版與 Pro 方案功能比較' : 'Free versus Pro feature comparison');

  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const [idx, colTitle] of (zh ? ['功能', '免費版', 'Pro'] : ['Feature', 'Free', 'Pro']).entries()) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = colTitle;
    if (idx === 2) th.className = 'is-pro-col';
    headRow.appendChild(th);
  }
  thead.appendChild(headRow);

  const tbody = document.createElement('tbody');
  for (const [feat, freeVal, proVal] of (zh ? COMPARISON_ROWS_ZH : COMPARISON_ROWS)) {
    const tr = document.createElement('tr');
    const tdFeat = document.createElement('td');
    tdFeat.textContent = feat;
    const tdFree = document.createElement('td');
    tdFree.textContent = freeVal;
    const tdPro = document.createElement('td');
    tdPro.className = 'is-pro-val';
    tdPro.textContent = proVal;
    tr.append(tdFeat, tdFree, tdPro);
    tbody.appendChild(tr);
  }
  table.append(thead, tbody);
  body.appendChild(table);

  // Web-only discreet Preview toggle (hidden in native iOS & hidden by default until opened or ?demo=1)
  if (allowDemoUi()) {
    const demoRow = document.createElement('div');
    demoRow.className = 'tp-pw-demo-row';

    const demoCopy = document.createElement('div');
    demoCopy.className = 'tp-pw-demo-copy';

    const demoTitle = document.createElement('strong');
    demoTitle.textContent = zh ? '網頁預覽模式' : 'Web Preview Mode';
    const demoSub = document.createElement('span');
    demoSub.textContent = proOn
      ? (zh ? '此瀏覽器已啟用 Pro 預覽權限。' : 'Preview entitlements active in this browser.')
      : (zh ? '可在 Safari／網頁版先體驗 Pro 功能狀態。' : 'Try Pro states locally in Safari/web preview.');
    demoCopy.append(demoTitle, demoSub);

    const switchLabel = document.createElement('label');
    switchLabel.className = 'tp-pw-switch';

    const switchInput = document.createElement('input');
    switchInput.type = 'checkbox';
    switchInput.setAttribute('role', 'switch');
    switchInput.setAttribute('aria-label', zh ? '切換網頁預覽 Pro' : 'Toggle Web Preview Pro');
    switchInput.checked = proOn;
    switchInput.addEventListener('change', async () => {
      const api = getEntitlementsApi();
      if (switchInput.checked) {
        await api?.activateDemoPro?.(selectedPlan);
        statusMessage = zh ? '已在此瀏覽器啟用 Pro 預覽。' : 'Preview Pro enabled in this browser.';
        window.__tpIsland?.pulse?.(zh ? 'Pro 預覽已啟用' : 'Pro preview active', 'pro');
      } else {
        await api?.deactivateDemoPro?.();
        statusMessage = zh ? '已切換回免費版。' : 'Returned to Free tier.';
        window.__tpIsland?.pulse?.(zh ? '目前為免費版' : 'Free tier active', 'info');
      }
      renderPaywallContent();
    });

    const switchTrack = document.createElement('span');
    switchTrack.className = 'tp-pw-switch-track';
    switchLabel.append(switchInput, switchTrack);

    demoRow.append(demoCopy, switchLabel);
    body.appendChild(demoRow);
  }

  const statusEl = document.createElement('p');
  statusEl.className = 'tp-pw-status';
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');
  statusEl.textContent = statusMessage;
  body.appendChild(statusEl);

  // Sticky Thumb-Zone Footer Dock
  const foot = document.createElement('div');
  foot.className = 'tp-pw-foot';

  const cta = document.createElement('button');
  cta.type = 'button';
  cta.className = `tp-pw-cta${proOn ? ' is-active-pro' : ''}`;
  cta.textContent = proOn
    ? (zh ? '繼續使用 Trip Companion Pro' : 'Continue with Trip Companion Pro')
    : selectedPlan === 'annual'
      ? (zh ? `開始 ${pricing.annual.trialDays} 天免費試用` : `Start ${pricing.annual.trialDays}-day free trial`)
      : selectedPlan === 'tripPass'
        ? (zh ? `解鎖單次行程通行證 (${pricing.tripPass.price})` : `Unlock Trip Pass (${pricing.tripPass.price})`)
        : (zh ? `以 ${pricing.monthly.price}/月訂閱` : `Subscribe for ${pricing.monthly.price}/${pricing.monthly.period}`);

  cta.addEventListener('click', async () => {
    if (proOn) {
      closeProPaywall();
      return;
    }
    const api = getEntitlementsApi();
    cta.disabled = true;
    cta.textContent = zh ? '處理中...' : 'Processing...';
    try {
      const res = typeof api?.purchasePro === 'function'
        ? await api.purchasePro(selectedPlan)
        : await api?.activateDemoPro?.(selectedPlan);
      if (isProActive()) {
        statusMessage = res?.message || (zh ? '已啟用 Trip Companion Pro。' : 'Trip Companion Pro activated.');
        window.__tpIsland?.pulse?.(zh ? 'Pro 已啟用' : 'Trip Pro active', 'pro');
      } else {
        statusMessage = res?.message || (zh ? '尚未完成購買。' : 'Purchase was not completed.');
      }
    } catch (err) {
      statusMessage = err?.message || (zh ? '目前無法完成購買。' : 'Unable to complete purchase right now.');
    }
    renderPaywallContent();
  });

  const links = document.createElement('div');
  links.className = 'tp-pw-links';

  const restoreBtn = document.createElement('button');
  restoreBtn.type = 'button';
  restoreBtn.className = 'tp-pw-link-btn';
  restoreBtn.textContent = zh ? '恢復購買' : 'Restore purchases';
  restoreBtn.addEventListener('click', async () => {
    const api = getEntitlementsApi();
    statusMessage = zh ? '正在檢查 App Store 購買紀錄...' : 'Checking App Store purchases...';
    renderPaywallContent();
    try {
      const res = await api?.restorePurchases?.();
      statusMessage = res?.restored
        ? (zh ? '已成功恢復購買項目。' : 'Purchases restored successfully.')
        : (res?.message || (zh ? '找不到此裝置的有效 App Store 訂閱紀錄。' : 'No active App Store subscription found for this device.'));
    } catch {
      statusMessage = zh ? '目前無法連線至 StoreKit。' : 'Unable to reach StoreKit right now.';
    }
    renderPaywallContent();
  });

  const termsBtn = document.createElement('button');
  termsBtn.type = 'button';
  termsBtn.className = 'tp-pw-link-btn';
  termsBtn.textContent = zh ? '條款與私隱權' : 'Terms & Privacy';
  termsBtn.addEventListener('click', () => {
    legalExpanded = !legalExpanded;
    renderPaywallContent();
  });

  links.append(restoreBtn, termsBtn);

  if (!isNativeIOS() && !allowDemoUi()) {
    const previewBtn = document.createElement('button');
    previewBtn.type = 'button';
    previewBtn.className = 'tp-pw-link-btn';
    previewBtn.textContent = zh ? '預覽 Pro' : 'Preview Pro';
    previewBtn.addEventListener('click', () => {
      demoExpanded = true;
      renderPaywallContent();
    });
    links.append(previewBtn);
  }

  const legal = document.createElement('p');
  legal.className = 'tp-pw-legal';
  legal.textContent = zh
    ? (legalExpanded
      ? `年費方案含 ${pricing.annual.trialDays} 天免費試用，其後每年以 ${pricing.annual.price} 自動續訂；月費方案每月 ${pricing.monthly.price} 自動續訂；單次行程通行證 (${pricing.tripPass.price}) 為單次購買不自動續訂。費用將於確認購買時從 Apple ID 帳戶扣款，除非於當前計費期結束前至少 24 小時在 iOS「設定」中取消，否則會自動續訂。`
      : `年費 ${pricing.annual.price}/年（含 ${pricing.annual.trialDays} 天試用）、單次行程 ${pricing.tripPass.price} 或月費 ${pricing.monthly.price}/月，可隨時於 iOS「設定」取消。`)
    : (legalExpanded
      ? 'Annual plan starts with a 7-day free trial, then renews at $39/year. Monthly plan renews at $4.99/month. Trip Pass ($5.99) is a non-renewing pass for one trip. Payment is charged to your Apple ID and subscriptions renew automatically unless cancelled at least 24 hours before renewal in iOS Settings.'
      : `Annual ${pricing.annual.price}/${pricing.annual.period} after ${pricing.annual.trialDays}-day trial, Trip Pass ${pricing.tripPass.price}, or ${pricing.monthly.price}/${pricing.monthly.period}. Cancel anytime in iOS Settings.`);

  foot.append(cta, links, legal);
  dialogEl.replaceChildren(hero, body, foot);
}

function ensureDialog() {
  if (!dialogEl) {
    dialogEl = document.getElementById('tp-pro-paywall');
    if (!dialogEl) {
      dialogEl = document.createElement('dialog');
      dialogEl.id = 'tp-pro-paywall';
      dialogEl.className = 'tp-pw-dialog';
      dialogEl.setAttribute('aria-labelledby', 'tp-pw-title');
      dialogEl.addEventListener('click', (e) => {
        if (e.target === dialogEl) closeProPaywall();
      });
      dialogEl.addEventListener('close', () => {
        window.dispatchEvent(new CustomEvent('tp:paywall-toggle', { detail: { open: false } }));
      });
      document.body.appendChild(dialogEl);
    }
    window.__tpGestures?.attachSheetPullDismiss?.(dialogEl, '.tp-pw-hero', '.tp-pw-body', closeProPaywall);
  }
  return dialogEl;
}

export function openProPaywall(feature = '') {
  contextFeature = typeof feature === 'string' ? feature : '';
  statusMessage = '';
  const dlg = ensureDialog();
  renderPaywallContent();
  if (!dlg.open) {
    dlg.showModal();
    window.dispatchEvent(new CustomEvent('tp:paywall-toggle', { detail: { open: true } }));
  }
}

export function closeProPaywall() {
  if (dialogEl?.open) {
    dialogEl.close();
  }
}

// Mount secondary Home Pro entry row BELOW the trip list & Vault (never demoting user trips)
function enhanceHomeWithProRow() {
  const home = document.querySelector('main.home');
  if (!home) return;
  let row = home.querySelector('#tp-home-pro-row');
  const proOn = isProActive();
  const zh = isZh();

  if (!row) {
    row = document.createElement('button');
    row.type = 'button';
    row.id = 'tp-home-pro-row';
    row.className = 'tp-home-pro-row';
    row.addEventListener('click', () => openProPaywall('home'));
    const a2hs = home.querySelector('#a2hs-banner');
    if (a2hs) a2hs.before(row);
    else home.appendChild(row);
  }

  const icon = document.createElement('img');
  icon.className = 'tp-home-pro-icon';
  icon.src = appIconUrl;
  icon.alt = '';
  icon.width = 40;
  icon.height = 40;

  const copy = document.createElement('span');
  copy.className = 'tp-home-pro-copy';
  const title = document.createElement('strong');
  title.textContent = 'Trip Companion Pro';
  const desc = document.createElement('span');
  desc.textContent = zh
    ? (proOn ? '群組即時同步、無限收據掃描與離線城市地圖已啟用' : '群組即時同步、無限收據掃描與離線城市地圖')
    : (proOn ? 'Live group sync, unlimited scans & offline maps active' : 'Live group sync, unlimited receipt scans & offline city maps');
  copy.append(title, desc);

  const chev = document.createElement('span');
  chev.className = 'tp-home-pro-chev';
  chev.setAttribute('aria-hidden', 'true');
  const chevSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  chevSvg.setAttribute('viewBox', '0 0 24 24');
  chevSvg.setAttribute('width', '18');
  chevSvg.setAttribute('height', '18');
  chevSvg.setAttribute('fill', 'none');
  chevSvg.setAttribute('stroke', 'currentColor');
  chevSvg.setAttribute('stroke-width', '2.2');
  chevSvg.setAttribute('stroke-linecap', 'round');
  chevSvg.setAttribute('stroke-linejoin', 'round');
  const chevPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  chevPath.setAttribute('d', 'M9 6l6 6-6 6');
  chevSvg.append(chevPath);
  chev.append(chevSvg);

  row.replaceChildren(icon, copy, chev);
}

export function initProPaywall() {
  if (initialized) return;
  initialized = true;

  window.__tpOpenPaywall = openProPaywall;
  window.__tpPaywall = {
    open: openProPaywall,
    close: closeProPaywall
  };

  window.addEventListener('tp:open-paywall', (ev) => {
    openProPaywall(ev?.detail?.feature || '');
  });

  window.addEventListener('tp:entitlement-change', () => {
    if (dialogEl?.open) renderPaywallContent();
    enhanceHomeWithProRow();
  });

  window.addEventListener('langchange', () => {
    if (dialogEl?.open) renderPaywallContent();
    enhanceHomeWithProRow();
  });

  const appRoot = document.getElementById('app');
  if (appRoot) {
    const obs = new MutationObserver(() => {
      if (document.querySelector('main.home') && !document.getElementById('tp-home-pro-row')) {
        enhanceHomeWithProRow();
      }
    });
    obs.observe(appRoot, { childList: true });
  }

  window.addEventListener('hashchange', () => setTimeout(enhanceHomeWithProRow, 40));
  setTimeout(enhanceHomeWithProRow, 60);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(initProPaywall, 0));
} else {
  setTimeout(initProPaywall, 0);
}
