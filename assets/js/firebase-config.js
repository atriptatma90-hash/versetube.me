/* Firebase web config. Paste values from:
   Firebase console > Project settings > General > Your apps > Web app.
   These values are safe to commit. Auth stays in "not configured" mode until replaced. */
window.VT_FIREBASE_CONFIG = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT.firebasestorage.app",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};
window.VT_AUTH_CONFIGURED = !!(
  window.VT_FIREBASE_CONFIG.apiKey &&
  window.VT_FIREBASE_CONFIG.apiKey.indexOf("YOUR_") !== 0
);
