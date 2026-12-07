/* Firebase web config (optional — leave null for offline-first local mode without Google Analytics).
   In production builds, inject VITE_FIREBASE_CONFIG JSON via CI environment secrets (never commit private keys
   or unconsented analytics measurementId). Access is enforced by hardened firestore.rules + Firebase Auth. */
(function () {
  try {
    const raw = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_FIREBASE_CONFIG : '';
    window.FIREBASE_CONFIG = raw ? JSON.parse(raw) : null;
  } catch {
    window.FIREBASE_CONFIG = null;
  }
  window.FUNCTIONS_REGION = 'us-central1';
})();
