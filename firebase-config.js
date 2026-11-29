/* Firebase web config. Leave FIREBASE_CONFIG as null and the app works offline-only (data stays on the device).
   These values are not secrets; access is controlled by firestore.rules and by Google Sign-In. */
window.FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBx6UpJHtAGlT4UsGziIm2TRGHnzbzaNOs',
  authDomain: 'storage-cbd8a.firebaseapp.com',
  projectId: 'storage-cbd8a',
  storageBucket: 'storage-cbd8a.firebasestorage.app',
  messagingSenderId: '61214214441',
  appId: '1:61214214441:web:2ff30b41a2a10c94b04f38',
  measurementId: 'G-T6TZNC1XCK'
};
window.FUNCTIONS_REGION = 'us-central1'; // must match the region in functions/index.js
