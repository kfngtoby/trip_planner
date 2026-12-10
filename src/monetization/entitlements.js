/* Monetization & Tier Entitlement Engine (Free vs Trip Companion Pro).
   - Free: Unlimited local trips, $0 on-device Apple Vision/local OCR, 3 Edge AI scans/day (10/month).
   - Pro ($4.99/mo or $39/yr, Save 35%, 7-day trial): Real-time Group Sync, Cloud Receipt Vault,
     Unlimited Edge AI Cognition, Dynamic Island Live Activities, Offline Vector Map Packs.
   - Zero static client secrets: Production Pro tokens are HMAC-SHA256 JWTs minted server-side after
     StoreKit 2 JWS verification (/api/entitlements/verify). Demo Pro is explicitly flagged demoMode:true. */

import { getQuotaStatus } from '../expense/vision-client.js';
import {
  isStoreKitAvailable,
  purchaseStoreKitProduct,
  restoreStoreKitPurchases
} from '../ios/storekit-bridge.js';

const ENT_KEY = 'tp_entitlement_v2';
const DEMO_TRIAL_MS = 7 * 24 * 60 * 60 * 1000;

export const PRICING = Object.freeze({
  monthly: Object.freeze({
    id: 'com.tripcompanion.pro.monthly',
    plan: 'monthly',
    price: '$4.99',
    period: 'mo',
    raw: 4.99,
    currency: 'USD',
    label: '$4.99 / month',
    billingNote: 'Billed monthly · Cancel anytime'
  }),
  annual: Object.freeze({
    id: 'com.tripcompanion.pro.annual',
    plan: 'annual',
    price: '$39',
    period: 'yr',
    raw: 39,
    currency: 'USD',
    savings: 'Save 35%',
    trialDays: 7,
    label: '$39 / year',
    billingNote: '7-day free trial, then $39/yr ($3.25/mo) · Cancel anytime'
  }),
  tripPass: Object.freeze({
    id: 'com.tripcompanion.pro.trip_pass',
    plan: 'tripPass',
    price: '$5.99',
    period: 'trip',
    raw: 5.99,
    currency: 'USD',
    label: '$5.99 / trip',
    billingNote: 'One-time pass · Unlocks live sync & shared receipts for your entire group'
  })
});

export const FEATURES = Object.freeze({
  local_trips: Object.freeze({
    id: 'local_trips',
    title: 'Unlimited Local Trips',
    description: 'Create and edit unlimited offline itineraries, maps, and expense splits on-device.',
    proOnly: false,
    freeSummary: 'Unlimited',
    proSummary: 'Unlimited'
  }),
  on_device_ocr: Object.freeze({
    id: 'on_device_ocr',
    title: 'On-Device Apple Vision OCR',
    description: 'Instant $0 receipt recognition via Apple Vision (iOS) and local PDF text extraction.',
    proOnly: false,
    freeSummary: 'Unlimited ($0)',
    proSummary: 'Unlimited ($0)'
  }),
  edge_ai_scan: Object.freeze({
    id: 'edge_ai_scan',
    title: 'Edge AI Receipt Cognition',
    description: 'Multilingual handwritten & complex receipt extraction on Cloudflare Workers AI.',
    proOnly: false,
    freeDailyLimit: 3,
    freeMonthlyLimit: 10,
    freeSummary: '3/day (10/mo)',
    proSummary: 'Unlimited'
  }),
  group_sync: Object.freeze({
    id: 'group_sync',
    title: 'Real-Time Multi-Device Group Sync',
    description: 'Live itinerary & split-expense sync across every traveler in your trip.',
    proOnly: true,
    freeSummary: 'Local backup',
    proSummary: 'Real-time cloud'
  }),
  cloud_receipt_vault: Object.freeze({
    id: 'cloud_receipt_vault',
    title: 'Cloud Receipt Vault',
    description: 'Encrypted cross-device receipt archive synced with shared group expenses.',
    proOnly: true,
    freeSummary: 'On-device only',
    proSummary: 'Synced vault'
  }),
  dynamic_island: Object.freeze({
    id: 'dynamic_island',
    title: 'Dynamic Island Live Activities',
    description: 'Next stop ETA, walking distance, and live receipt scan status on Lock Screen & Island.',
    proOnly: true,
    freeSummary: 'In-app preview',
    proSummary: 'Native Live Activity'
  }),
  offline_maps: Object.freeze({
    id: 'offline_maps',
    title: 'Offline Vector Map Packs',
    description: 'Download full city vector map tiles for subway, shinkansen, and no-roaming travel.',
    proOnly: true,
    freeSummary: 'Recent area cache',
    proSummary: 'Full city packs'
  })
});

function storageRead() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(ENT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function storageWrite(val) {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!val) localStorage.removeItem(ENT_KEY);
    else localStorage.setItem(ENT_KEY, JSON.stringify(val));
  } catch {}
}

function defaultFreeEntitlement() {
  return {
    tier: 'free',
    source: 'none',
    plan: null,
    trial: false,
    demoMode: false,
    expiresAt: null,
    token: ''
  };
}

function emitEntitlementChange(ent) {
  if (typeof window !== 'undefined' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('tp:entitlement-change', { detail: ent }));
  }
}

export function getEntitlement() {
  const saved = storageRead();
  if (!saved || typeof saved !== 'object' || saved.tier !== 'pro') {
    return defaultFreeEntitlement();
  }
  if (saved.source !== 'storekit' && saved.source !== 'verified') {
    storageWrite(null);
    return defaultFreeEntitlement();
  }
  const exp = Number(saved.expiresAt);
  if (Number.isFinite(exp) && exp > 0 && Date.now() > exp) {
    storageWrite(null);
    return defaultFreeEntitlement();
  }
  return {
    tier: 'pro',
    source: saved.source,
    plan: saved.plan === 'monthly' ? 'monthly' : saved.plan === 'tripPass' ? 'tripPass' : 'annual',
    trial: Boolean(saved.trial),
    demoMode: false,
    expiresAt: Number.isFinite(exp) ? exp : null,
    token: String(saved.token || '')
  };
}

export function isPro() {
  return getEntitlement().tier === 'pro';
}

export function getEdgeQuota() {
  const pro = isPro();
  let q = { dayUsed: 0, dayLimit: 3, monthUsed: 0, monthLimit: 10, allowed: true };
  try {
    q = getQuotaStatus();
  } catch {}
  return {
    ...q,
    unlimited: pro,
    allowed: pro || q.allowed,
    remainingToday: pro ? Infinity : Math.max(0, q.dayLimit - q.dayUsed),
    remainingMonth: pro ? Infinity : Math.max(0, q.monthLimit - q.monthUsed)
  };
}

export function canUseFeature(feat) {
  const key = String(feat || '').trim();
  const pro = isPro();
  if (key === 'local_trips' || key === 'on_device_ocr') {
    return { allowed: true, proRequired: false };
  }
  if (key === 'edge_ai_scan' || key === 'edge_ai_unlimited') {
    if (pro) return { allowed: true, unlimited: true, proRequired: false };
    const q = getEdgeQuota();
    return {
      allowed: q.allowed,
      unlimited: false,
      remainingToday: q.remainingToday,
      remainingMonth: q.remainingMonth,
      proRequired: !q.allowed,
      reason: q.allowed ? '' : `Daily scan limit reached (${q.dayLimit}/day, ${q.monthLimit}/month).`
    };
  }
  const meta = FEATURES[key];
  if (meta && meta.proOnly) {
    return {
      allowed: pro,
      proRequired: true,
      reason: pro ? '' : `${meta.title} is currently unavailable.`
    };
  }
  return { allowed: true, proRequired: false };
}

function normalizePlan(plan) {
  return plan === 'monthly' ? 'monthly' : plan === 'tripPass' ? 'tripPass' : 'annual';
}

export function activateDemoPro() {
  return deactivateDemoPro();
}

export function deactivateDemoPro() {
  storageWrite(null);
  const free = defaultFreeEntitlement();
  emitEntitlementChange(free);
  return free;
}

export function applyVerifiedProToken({ token, plan = 'annual', expiresAt, source = 'storekit' }) {
  if (!token || typeof token !== 'string') return getEntitlement();
  const normalized = normalizePlan(plan);
  const next = {
    tier: 'pro',
    source,
    plan: normalized,
    trial: false,
    demoMode: false,
    expiresAt: Number(expiresAt) || (Date.now() + 30 * 24 * 60 * 60 * 1000),
    token
  };
  storageWrite(next);
  emitEntitlementChange(next);
  return next;
}

export async function purchasePro() {
  return { ok: false, unavailable: true, entitlement: getEntitlement(), message: 'Paid plans are not enabled yet.' };
}

export async function restorePurchases() {
  if (isStoreKitAvailable()) {
    const res = await restoreStoreKitPurchases();
    if (res.ok && res.entitlementToken) {
      const ent = applyVerifiedProToken({
        token: res.entitlementToken,
        plan: res.plan || 'annual',
        expiresAt: res.expiresAt,
        source: 'storekit'
      });
      return { ok: true, restored: true, entitlement: ent, message: 'Purchases restored.' };
    }
    return { ok: Boolean(res.ok), restored: false, entitlement: getEntitlement(), message: res.error || 'No prior purchases found.' };
  }
  return {
    ok: true,
    restored: false,
    entitlement: getEntitlement(),
    message: 'No prior purchases found.'
  };
}

export function openPaywall() {
  // Billing & Pro paywall UI are intentionally disabled until subscriptions launch.
}

export function onEntitlementChange(cb) {
  if (typeof window === 'undefined' || typeof cb !== 'function') return () => {};
  const handler = (ev) => cb(ev.detail || getEntitlement());
  window.addEventListener('tp:entitlement-change', handler);
  return () => window.removeEventListener('tp:entitlement-change', handler);
}

if (typeof window !== 'undefined') {
  window.__tpEntitlements = {
    PRICING,
    FEATURES,
    getEntitlement,
    isPro,
    canUseFeature,
    getEdgeQuota,
    activateDemoPro,
    deactivateDemoPro,
    applyVerifiedProToken,
    purchasePro,
    restorePurchases,
    openPaywall,
    onEntitlementChange
  };
}
