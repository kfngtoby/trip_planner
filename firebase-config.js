/* Firebase web config (public project identifiers without Analytics measurementId;
   access is enforced by hardened firestore.rules + Google Auth).
   Override or disable ('null' / 'disabled') via VITE_FIREBASE_CONFIG at build time. */
(function () {
  const DEFAULT_FIREBASE_CONFIG = {
    apiKey: 'AIzaSyBx6UpJHtAGlT4UsGziIm2TRGHnzbzaNOs',
    authDomain: 'storage-cbd8a.firebaseapp.com',
    projectId: 'storage-cbd8a',
    storageBucket: 'storage-cbd8a.firebasestorage.app',
    messagingSenderId: '61214214441',
    appId: '1:61214214441:web:2ff30b41a2a10c94b04f38'
  };
  let cfg = DEFAULT_FIREBASE_CONFIG;
  try {
    const raw = typeof import.meta !== 'undefined' && import.meta.env ? String(import.meta.env.VITE_FIREBASE_CONFIG || '').trim() : '';
    if (raw === 'null' || raw === 'disabled' || raw === 'false') cfg = null;
    else if (raw) cfg = JSON.parse(raw);
  } catch {
    cfg = DEFAULT_FIREBASE_CONFIG;
  }
  window.FIREBASE_CONFIG = cfg;
  window.FUNCTIONS_REGION = 'us-central1';
})();
