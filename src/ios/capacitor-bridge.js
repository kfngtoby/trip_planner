/* Capacitor iOS Runtime Bridge with graceful Safari/PWA web fallbacks. */

export function getCapacitor() {
  if (typeof window === 'undefined') return null;
  return window.Capacitor || null;
}

export function isNativeCapacitor() {
  const cap = getCapacitor();
  try {
    return Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  } catch {
    return false;
  }
}

export function isNativeIOS() {
  const cap = getCapacitor();
  try {
    return isNativeCapacitor() && typeof cap.getPlatform === 'function' && cap.getPlatform() === 'ios';
  } catch {
    return false;
  }
}

export function isStandalonePWA() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator?.standalone === true
  );
}

export function isIOSSafariOrShell() {
  if (isNativeIOS()) return true;
  if (typeof navigator === 'undefined') return false;
  return /iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function getNativePlugin(pluginName) {
  const cap = getCapacitor();
  if (!cap || !isNativeCapacitor()) return null;
  const plugins = cap.Plugins || {};
  return plugins[pluginName] || null;
}

export async function triggerHaptic(style = 'light') {
  const haptics = getNativePlugin('Haptics');
  if (haptics) {
    try {
      if (style === 'success' || style === 'warning' || style === 'error') {
        await haptics.notification?.({ type: style.toUpperCase() });
      } else {
        const impact = style === 'heavy' ? 'HEAVY' : style === 'medium' ? 'MEDIUM' : 'LIGHT';
        await haptics.impact?.({ style: impact });
      }
      return true;
    } catch {}
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(style === 'medium' || style === 'heavy' ? 14 : 8);
      return true;
    }
  } catch {}
  return false;
}

export function getPlatformInfo() {
  return {
    native: isNativeCapacitor(),
    iosNative: isNativeIOS(),
    standalonePwa: isStandalonePWA(),
    iosLike: isIOSSafariOrShell(),
    hasDynamicIslandSafeArea: isIOSSafariOrShell() && typeof window !== 'undefined' && window.innerHeight >= 844
  };
}

if (typeof window !== 'undefined') {
  window.__tpCapacitor = {
    isNativeCapacitor,
    isNativeIOS,
    isStandalonePWA,
    isIOSSafariOrShell,
    getNativePlugin,
    triggerHaptic,
    getPlatformInfo
  };
}
