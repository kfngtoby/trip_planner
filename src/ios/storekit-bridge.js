/* StoreKit 2 Bridge (iOS Capacitor -> StoreKitPlugin.swift -> Worker /api/entitlements/verify)
   with safe web/Safari PWA fallback. Never holds signing secrets on the client. */

import { getNativePlugin, isNativeIOS } from './capacitor-bridge.js';

function getVerifyEndpoint() {
  try {
    const envUrl = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_WORKER_URL : '';
    const base = String(envUrl || '').trim().replace(/\/+$/, '');
    if (base && /^https?:\/\//i.test(base)) return `${base}/api/entitlements/verify`;
  } catch {}
  return '';
}

export function isStoreKitAvailable() {
  return isNativeIOS() && Boolean(getNativePlugin('TripStoreKit'));
}

export async function getStoreKitProducts(productIds = ['com.tripcompanion.pro.monthly', 'com.tripcompanion.pro.annual']) {
  const plugin = getNativePlugin('TripStoreKit');
  if (!isStoreKitAvailable() || !plugin?.getProducts) {
    return {
      native: false,
      products: [
        { id: 'com.tripcompanion.pro.monthly', displayPrice: '$4.99', plan: 'monthly' },
        { id: 'com.tripcompanion.pro.annual', displayPrice: '$39.00', plan: 'annual' }
      ]
    };
  }
  try {
    const res = await plugin.getProducts({ productIds });
    return { native: true, products: Array.isArray(res?.products) ? res.products : [] };
  } catch (err) {
    return { native: true, products: [], error: err?.message || 'Failed to load App Store products' };
  }
}

export async function verifyTransactionWithWorker(jwsRepresentation) {
  const endpoint = getVerifyEndpoint();
  if (!endpoint || !jwsRepresentation) {
    return { ok: false, error: 'Entitlement verification server not configured.' };
  }
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signedTransactionInfo: jwsRepresentation })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      return { ok: false, status: res.status, error: data.error || 'Receipt verification failed.' };
    }
    return {
      ok: true,
      entitlementToken: String(data.token || ''),
      plan: data.plan || 'annual',
      expiresAt: Number(data.expiresAt) || null
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Network error verifying purchase.' };
  }
}

export async function purchaseStoreKitProduct(productId) {
  const plugin = getNativePlugin('TripStoreKit');
  if (!isStoreKitAvailable() || !plugin?.purchase) {
    return { ok: false, native: false, error: 'StoreKit 2 is only available in the native iOS app.' };
  }
  try {
    const res = await plugin.purchase({ productId });
    if (res?.cancelled) return { ok: false, native: true, cancelled: true };
    if (!res?.jwsRepresentation) {
      return { ok: false, native: true, error: res?.error || 'Missing signed transaction from StoreKit.' };
    }
    const verified = await verifyTransactionWithWorker(res.jwsRepresentation);
    if (!verified.ok) return { ok: false, native: true, error: verified.error };
    return {
      ok: true,
      native: true,
      entitlementToken: verified.entitlementToken,
      plan: verified.plan,
      expiresAt: verified.expiresAt
    };
  } catch (err) {
    return { ok: false, native: true, error: err?.message || 'StoreKit purchase error.' };
  }
}

export async function restoreStoreKitPurchases() {
  const plugin = getNativePlugin('TripStoreKit');
  if (!isStoreKitAvailable() || !plugin?.restorePurchases) {
    return { ok: false, native: false, error: 'StoreKit restore requires native iOS.' };
  }
  try {
    const res = await plugin.restorePurchases();
    const tx = Array.isArray(res?.transactions) ? res.transactions[0] : null;
    if (!tx?.jwsRepresentation) {
      return { ok: true, native: true, restored: false, error: 'No active Pro subscription found.' };
    }
    const verified = await verifyTransactionWithWorker(tx.jwsRepresentation);
    if (!verified.ok) return { ok: false, native: true, error: verified.error };
    return {
      ok: true,
      native: true,
      restored: true,
      entitlementToken: verified.entitlementToken,
      plan: verified.plan,
      expiresAt: verified.expiresAt
    };
  } catch (err) {
    return { ok: false, native: true, error: err?.message || 'Restore failed.' };
  }
}

if (typeof window !== 'undefined') {
  window.__tpStoreKit = {
    isStoreKitAvailable,
    getStoreKitProducts,
    purchaseStoreKitProduct,
    restoreStoreKitPurchases,
    verifyTransactionWithWorker
  };
}
