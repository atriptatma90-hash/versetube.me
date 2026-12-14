/* Auth UI: email/password sign-in and sign-up via Firebase Auth.
   Google sign-in is wired too and works once the Google provider is enabled
   in the Firebase console. Loads the Firebase SDK lazily on first use. */
(function () {
  "use strict";
  var SDK = [
    "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js",
    "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js",
    "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js",
    "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage-compat.js"
  ];
  var sdkPromise = null;
  var subs = [];
  var state = { user: null, profile: null, ready: false };

  function configured() { return !!window.VT_AUTH_CONFIGURED; }
  function loadSdk() {
    if (sdkPromise) return sdkPromise;
    sdkPromise = new Promise(function (resolve, reject) {
      var i = 0;
      function next() {
        if (i >= SDK.length) return resolve(window.firebase);
        var s = document.createElement("script");
        s.src = SDK[i++];
        s.onload = next;
        s.onerror = function () { reject(new Error("SDK load failed")); };
        document.head.appendChild(s);
      }
      next();
    });
    return sdkPromise;
  }
  function initApp() {
    if (!window.firebase) return null;
    if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(window.VT_FIREBASE_CONFIG);
    return firebase;
  }
  function notify() {
    subs.forEach(function (fn) { try { fn(state); } catch (e) {} });
  }
  function errText(e) {
    var code = (e && e.code) || "";
    var map = {
      "auth/invalid-credential": "Wrong email or password.",
      "auth/user-not-found": "No account with that email.",
      "auth/wrong-password": "Wrong email or password.",
      "auth/email-already-in-use": "Account already exists. Sign in instead.",
      "auth/weak-password": "Password needs at least 6 characters.",
      "auth/invalid-email": "That email looks invalid.",
      "auth/operation-not-allowed": "This sign-in method is not enabled yet.",
      "auth/popup-closed-by-user": "Sign-in window closed."
    };
    return map[code] || ((e && e.message) || "Something went wrong.");
  }
  function toast(msg) { if (window.VT && VT.toast) VT.toast(msg); }

  function loadProfile(user) {
    var fb = initApp();
    if (!fb || !user) { state.profile = null; notify(); return Promise.resolve(null); }
    return fb.firestore().collection("users").doc(user.uid).get().then(function (doc) {
      state.profile = doc.exists ? doc.data() : null;
      notify();
      return state.profile;
    }).catch(function () { state.profile = null; notify(); return null; });
  }

  var btn = null, menu = null;
  function renderBtn() {
    if (!btn) return;
    if (state.user) {
      var p = state.profile || {};
      var name = p.name || state.user.displayName || state.user.email || "Profile";
      var initial = String(name).replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase() || "?";
      btn.classList.add("signed-in");
      btn.innerHTML = (p.avatarUrl
        ? '<img class="vt-auth-ava" src="' + p.avatarUrl.replace(/"/g, "&quot;") + '" alt="">'
        : '<span class="vt-auth-ava vt-auth-ava-initial">' + initial + "</span>") +
        '<span class="vt-auth-name">' + name.replace(/</g, "&lt;") + "</span>";
      btn.setAttribute("aria-label", "Your profile menu");
      btn.title = name;
    } else {
      btn.classList.remove("signed-in");
      btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c1.2-3.2 4-4.8 7.5-4.8s6.3 1.6 7.5 4.8"/></svg><span class="vt-auth-label">Sign in</span>';
      btn.setAttribute("aria-label", "Sign in");
      btn.title = "Sign in";
    }
  }

  function buildDialog() {
    var dlg = document.getElementById("vtAuthDlg");
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "vtAuthDlg";
    dlg.className = "vt-feedback-dlg vt-auth-dlg";
    dlg.innerHTML =
      '<form id="vtAuthForm" method="dialog">' +
      '<div class="vt-auth-notice" id="authNotice" hidden>Sign-in is not configured yet. Add the Firebase config to enable accounts.</div>' +
      '<div class="vt-auth-tabs"><button type="button" class="vt-auth-tab on" data-mode="signin">Sign in</button><button type="button" class="vt-auth-tab" data-mode="signup">Create account</button></div>' +
      '<label class="fb-label" id="authNameRow" style="display:none">Display name<input class="fb-input" id="authName" type="text" maxlength="30" autocomplete="name"></label>' +
      '<label class="fb-label">Email<input class="fb-input" id="authEmail" type="email" required autocomplete="email"><span class="fb-paste-row"><button type="button" class="button" data-paste-target="authEmail">Paste</button></span></label>' +
      '<label class="fb-label">Password<input class="fb-input" id="authPass" type="password" required minlength="6" autocomplete="current-password"><span class="fb-paste-row"><button type="button" class="button" data-paste-target="authPass">Paste</button></span></label>' +
      '<div class="vt-auth-err" id="authErr"></div>' +
      '<div class="fb-actions"><button type="button" class="button" id="authCancel">Cancel</button>' +
      '<button type="submit" class="button primary" id="authSubmit">Sign in</button></div>' +
      '<button type="button" class="vt-google-btn" id="authGoogle"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.3H12v4.5h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8.2z"/><path fill="#34A853" d="M12 23c3.1 0 5.7-1 7.6-2.8l-3.6-2.7c-1 .7-2.3 1.1-4 1.1-3.1 0-5.7-2.1-6.6-4.9H1.7v2.9C3.6 20.5 7.5 23 12 23z"/><path fill="#FBBC05" d="M5.4 13.7A6.6 6.6 0 0 1 5 12c0-.6.1-1.1.4-1.7V7.4H1.7A11 11 0 0 0 1 12c0 1.8.4 3.5 1 5l3.4-2.7z"/><path fill="#EA4335" d="M12 5.4c1.7 0 3.2.6 4.4 1.7l3.3-3.3C17.7 2 15.1 1 12 1 7.5 1 3.6 3.5 1.7 7.4l3.7 2.9c.9-2.8 3.5-4.9 6.6-4.9z"/></svg>Continue with Google</button>' +
      "</form>";
    document.body.appendChild(dlg);
    var mode = "signin";
    function setMode(m) {
      mode = m;
      dlg.querySelectorAll(".vt-auth-tab").forEach(function (b) { b.classList.toggle("on", b.getAttribute("data-mode") === m); });
      dlg.querySelector("#authNameRow").style.display = m === "signup" ? "" : "none";
      dlg.querySelector("#authName").required = m === "signup";
      dlg.querySelector("#authPass").autocomplete = m === "signup" ? "new-password" : "current-password";
      dlg.querySelector("#authSubmit").textContent = m === "signup" ? "Create account" : "Sign in";
      dlg.querySelector("#authErr").textContent = "";
    }
    dlg.querySelectorAll(".vt-auth-tab").forEach(function (b) {
      b.addEventListener("click", function () { setMode(b.getAttribute("data-mode")); });
    });
    dlg.addEventListener("click", function (e) {
      var r = dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close();
    });
    dlg.querySelector("#authCancel").addEventListener("click", function () { dlg.close(); });
    dlg.querySelector("#vtAuthForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var errEl = dlg.querySelector("#authErr");
      errEl.textContent = "";
      if (!configured()) { errEl.textContent = "Sign-in is not configured yet."; return; }
      var email = dlg.querySelector("#authEmail").value.trim();
      var pass = dlg.querySelector("#authPass").value;
      var name = dlg.querySelector("#authName").value.trim();
      var fb = initApp();
      var promise = mode === "signup"
        ? fb.auth().createUserWithEmailAndPassword(email, pass).then(function (cred) {
            var display = name || email.split("@")[0];
            return cred.user.updateProfile({ displayName: display }).then(function () {
              return fb.firestore().collection("users").doc(cred.user.uid).set({
                name: display, email: email, avatarUrl: "", avatarGrad: 0,
                effect: "none", nameAnim: "none", cardAnim: "fade", public: true,
                createdAt: fb.firestore.FieldValue.serverTimestamp(),
                updatedAt: fb.firestore.FieldValue.serverTimestamp()
              });
            }).then(function () { return cred; });
          })
        : fb.auth().signInWithEmailAndPassword(email, pass);
      promise.then(function () {
        dlg.close();
        toast(mode === "signup" ? "Account created" : "Signed in");
      }).catch(function (err) { errEl.textContent = errText(err); });
    });
    dlg.querySelector("#authGoogle").addEventListener("click", function () {
      var errEl = dlg.querySelector("#authErr");
      errEl.textContent = "";
      if (!configured()) { errEl.textContent = "Sign-in is not configured yet."; return; }
      var fb = initApp();
      var provider = new fb.auth.GoogleAuthProvider();
      fb.auth().signInWithPopup(provider).then(function (cred) {
        return fb.firestore().collection("users").doc(cred.user.uid).get().then(function (doc) {
          if (!doc.exists) {
            return fb.firestore().collection("users").doc(cred.user.uid).set({
              name: cred.user.displayName || "Member", email: cred.user.email || "",
              avatarUrl: cred.user.photoURL || "", avatarGrad: 0,
              effect: "none", nameAnim: "none", cardAnim: "fade", public: true,
              createdAt: fb.firestore.FieldValue.serverTimestamp(),
              updatedAt: fb.firestore.FieldValue.serverTimestamp()
            });
          }
        });
      }).then(function () { dlg.close(); toast("Signed in"); }).catch(function (err) { errEl.textContent = errText(err); });
    });
    dlg._setMode = setMode;
    function insertUndoable(input, text, replaceAll) {
      input.focus();
      if (replaceAll) { try { input.setSelectionRange(0, input.value.length); } catch (e) {} }
      var ok = false;
      try { ok = document.execCommand("insertText", false, text); } catch (e) {}
      if (!ok) {
        var start = (typeof input.selectionStart === "number") ? input.selectionStart : input.value.length;
        var end = (typeof input.selectionEnd === "number") ? input.selectionEnd : input.value.length;
        input.value = input.value.slice(0, start) + text + input.value.slice(end);
        var pos = start + text.length;
        try { input.setSelectionRange(pos, pos); } catch (e) {}
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      return ok;
    }
    function bindPaste(input) {
      if (!input) return;
      input.addEventListener("paste", function (e) {
        var cd = e.clipboardData || window.clipboardData;
        var text = cd ? cd.getData("text") : "";
        if (!text) return;
        e.preventDefault();
        insertUndoable(input, text, false);
      });
    }
    bindPaste(dlg.querySelector("#authEmail"));
    bindPaste(dlg.querySelector("#authPass"));
    bindPaste(dlg.querySelector("#authName"));
    dlg.querySelectorAll("[data-paste-target]").forEach(function (b) {
      b.addEventListener("click", function () {
        var input = dlg.querySelector("#" + b.getAttribute("data-paste-target"));
        if (!input) return;
        input.focus();
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(function (text) {
            text = (text || "").trim();
            if (!text) return;
            if (input.type === "email") text = text.split(/\s+/)[0];
            insertUndoable(input, text, true);
          }).catch(function () { toast("Clipboard was blocked by the browser."); });
        }
      });
    });
    return dlg;
  }

  function openDialog(mode) {
    var dlg = buildDialog();
    if (dlg._setMode) dlg._setMode(mode || "signin");
    var notice = dlg.querySelector("#authNotice");
    if (notice) notice.hidden = configured();
    if (typeof dlg.showModal === "function") { try { dlg.showModal(); } catch (e) { dlg.setAttribute("open", ""); } }
    else dlg.setAttribute("open", "");
    setTimeout(function () {
      var em = dlg.querySelector("#authEmail");
      if (em) { try { em.focus(); em.select(); } catch (e) {} }
    }, 60);
  }

  function ensureMenu() {
    if (menu) return menu;
    menu = document.createElement("div");
    menu.className = "vt-auth-menu";
    menu.innerHTML = '<a href="/profile">Profile</a><a href="/settings">Settings</a><button type="button" id="vtSignOut">Sign out</button>';
    document.body.appendChild(menu);
    menu.querySelector("#vtSignOut").addEventListener("click", function () {
      menu.classList.remove("open");
      var fb = initApp();
      if (fb) fb.auth().signOut();
    });
    document.addEventListener("click", function (e) {
      if (menu.classList.contains("open") && !e.target.closest(".vt-auth-menu") && e.target !== btn && !btn.contains(e.target)) menu.classList.remove("open");
    });
    return menu;
  }

  function init() {
    if (document.getElementById("vtAuthBtn")) return;
    var actions = document.querySelector(".topbar-actions");
    if (!actions) return;
    btn = document.createElement("button");
    btn.type = "button";
    btn.id = "vtAuthBtn";
    btn.className = "vt-auth-btn";
    renderBtn();
    var settingsBtn = actions.querySelector(".vt-settings-btn");
    var chatBtn = actions.querySelector(".vt-chat-btn");
    if (settingsBtn) actions.insertBefore(btn, settingsBtn);
    else if (chatBtn) actions.insertBefore(btn, chatBtn);
    else {
      var yt = actions.querySelector(".yt-link");
      if (yt) actions.insertBefore(btn, yt); else actions.appendChild(btn);
    }
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      if (state.user) {
        var m = ensureMenu();
        var r = btn.getBoundingClientRect();
        m.style.top = (r.bottom + 8) + "px";
        m.style.right = Math.max(8, window.innerWidth - r.right) + "px";
        m.classList.toggle("open");
      } else {
        openDialog("signin");
      }
    });
    if (configured()) {
      loadSdk().then(function () {
        var fb = initApp();
        fb.auth().onAuthStateChanged(function (user) {
          state.user = user || null;
          state.ready = true;
          if (user) loadProfile(user).then(renderBtn);
          else { state.profile = null; renderBtn(); notify(); }
        });
      }).catch(function () { state.ready = true; });
    } else {
      state.ready = true;
    }
    notify();
  }

  window.VTAuthUI = { init: init };
  var authApi = {
    get user() { return state.user; },
    get profile() { return state.profile; },
    configured: configured,
    loadSdk: loadSdk,
    initApp: initApp,
    openDialog: openDialog,
    signOut: function () { var fb = initApp(); if (fb) return fb.auth().signOut(); return Promise.resolve(); },
    reloadProfile: function () { if (state.user) return loadProfile(state.user).then(renderBtn); return Promise.resolve(null); },
    onChange: function (fn) { subs.push(fn); fn(state); return function () { subs = subs.filter(function (f) { return f !== fn; }); }; },
    displayName: function () {
      if (state.profile && state.profile.name) return state.profile.name;
      if (state.user) return state.user.displayName || "Member";
      return null;
    }
  };
  /* site.js assigns window.VT after this file runs, so attach lazily. */
  function attachAuth() {
    try {
      if (window.VT && !window.VT._auth) window.VT._auth = authApi;
    } catch (e) {}
  }
  attachAuth();
  if (window.VTAuthUI) {
    var origInit = window.VTAuthUI.init;
    window.VTAuthUI.init = function () { attachAuth(); return origInit.apply(null, arguments); };
  }
})();
