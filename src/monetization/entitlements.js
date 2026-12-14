/* Entitlement contract (monetization UI & StoreKit billing disabled until subscriptions launch). */

import { getQuotaStatus } from '../expense/vision-client.js';

export const PRICING = Object.freeze({
  monthly: Object.freeze({ id: 'com.tripcompanion.pro.monthly', plan: 'monthly', price: '$4.99', period: 'mo', raw: 4.99, currency: 'USD', label: '$4.99 / month' }),
  annual: Object.freeze({ id: 'com.tripcompanion.pro.annual', plan: 'annual', price: '$39', period: 'yr', raw: 39, currency: 'USD', savings: 'Save 35%', trialDays: 7, label: '$39 / year' }),
  tripPass: Object.freeze({ id: 'com.tripcompanion.pro.trip_pass', plan: 'tripPass', price: '$5.99', period: 'trip', raw: 5.99, currency: 'USD', label: '$5.99 / trip' })
});

export const FEATURES = Object.freeze({
  local_trips: Object.freeze({ id: 'local_trips', title: 'Unlimited Local Trips', proOnly: false }),
  on_device_ocr: Object.freeze({ id: 'on_device_ocr', title: 'On-Device Apple Vision OCR', proOnly: false }),
  edge_ai_scan: Object.freeze({ id: 'edge_ai_scan', title: 'Edge AI Receipt Cognition', proOnly: false, freeDailyLimit: 3, freeMonthlyLimit: 10 }),
  group_sync: Object.freeze({ id: 'group_sync', title: 'Real-Time Multi-Device Group Sync', proOnly: true }),
  cloud_receipt_vault: Object.freeze({ id: 'cloud_receipt_vault', title: 'Cloud Receipt Vault', proOnly: true }),
  dynamic_island: Object.freeze({ id: 'dynamic_island', title: 'Dynamic Island Live Activities', proOnly: true }),
  offline_maps: Object.freeze({ id: 'offline_maps', title: 'Offline Vector Map Packs', proOnly: true })
});

export function getEntitlement() {
  return { tier: 'free', source: 'none', plan: null, trial: false, demoMode: false, expiresAt: null, token: '' };
}

export function isPro() {
  return false;
}

export function getEdgeQuota() {
  let q = { dayUsed: 0, dayLimit: 3, monthUsed: 0, monthLimit: 10, allowed: true };
  try { q = getQuotaStatus(); } catch {}
  return {
    ...q,
    unlimited: false,
    allowed: q.allowed,
    remainingToday: Math.max(0, q.dayLimit - q.dayUsed),
    remainingMonth: Math.max(0, q.monthLimit - q.monthUsed)
  };
}

export function canUseFeature(feat) {
  const key = String(feat || '').trim();
  if (key === 'local_trips' || key === 'on_device_ocr') return { allowed: true, proRequired: false };
  if (key === 'edge_ai_scan' || key === 'edge_ai_unlimited') {
    const q = getEdgeQuota();
    return { allowed: q.allowed, unlimited: false, remainingToday: q.remainingToday, remainingMonth: q.remainingMonth, proRequired: !q.allowed };
  }
  const meta = FEATURES[key];
  if (meta?.proOnly) return { allowed: false, proRequired: true, reason: `${meta.title} is currently unavailable.` };
  return { allowed: true, proRequired: false };
}

export async function purchasePro() {
  return { ok: false, unavailable: true, entitlement: getEntitlement(), message: 'Paid plans are not enabled yet.' };
}

export function openPaywall() {}

export function onEntitlementChange() {
  return () => {};
}

if (typeof window !== 'undefined') {
  window.__tpEntitlements = { PRICING, FEATURES, getEntitlement, isPro, canUseFeature, getEdgeQuota, purchasePro, openPaywall, onEntitlementChange };
}
