/* Profile: edit your public card (name, avatar, effect, name animation,
   card transition) or view another member at /profile?u=UID. */
(function () {
  "use strict";
  var EFFECTS = {
    none: "",
    spiral: "/assets/img/big3/fx-spiral.png",
    bolt: "/assets/img/big3/fx-lightning.png",
    moon: "/assets/img/big3/fx-crescent.png"
  };
  var EFFECT_CLS = { none: "", spiral: "spin", bolt: "flicker", moon: "orbit" };
  var GRADS = [
    "linear-gradient(135deg,#a3e635,#16a34a)",
    "linear-gradient(135deg,#38bdf8,#2563eb)",
    "linear-gradient(135deg,#f472b6,#9333ea)",
    "linear-gradient(135deg,#fb923c,#dc2626)",
    "linear-gradient(135deg,#facc15,#f97316)",
    "linear-gradient(135deg,#5eead4,#0d9488)"
  ];
  var pendingFile = null;

  function esc(s) { return (typeof VT !== "undefined" && VT.esc) ? VT.esc(s) : String(s == null ? "" : s); }
  function auth() { return (window.VT && VT._auth) || null; }
  function toast(m) { if (typeof VT !== "undefined" && VT.toast) VT.toast(m); }

  function decoEl() { return document.getElementById("profileDeco"); }
  function applyDeco(effect) {
    var d = decoEl();
    if (!d) return;
    var src = EFFECTS[effect] || "";
    if (!src) { d.removeAttribute("src"); d.style.display = "none"; return; }
    d.style.display = "";
    d.className = "profile-deco " + (EFFECT_CLS[effect] || "");
    if (d.getAttribute("src") !== src) d.setAttribute("src", src);
  }
  function applyNameAnim(el, anim) {
    el.className = "pname pname-" + (anim || "none");
  }
  function applyCardAnim(card, anim) {
    card.classList.remove("pf-anim-fade", "pf-anim-slide", "pf-anim-pop");
    void card.offsetWidth;
    card.classList.add("pf-anim-" + (anim || "fade"));
  }
  function avatarHTML(profile, name) {
    if (profile && profile.avatarUrl) {
      return '<img class="profile-ava-img" src="' + esc(profile.avatarUrl) + '" alt="" onerror="this.remove()">';
    }
    var initial = String(name || "?").replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase() || "?";
    var bg = GRADS[(profile && profile.avatarGrad) || 0] || GRADS[0];
    return '<span class="profile-ava-img profile-ava-initial" style="background:' + bg + '">' + esc(initial) + "</span>";
  }
  function renderCard(card, data) {
    var wrap = card.querySelector(".profile-ava-wrap");
    if (wrap) wrap.innerHTML = avatarHTML(data, data.name) + '<img id="profileDeco" class="profile-deco" alt="" onerror="this.remove()">';
    var nm = card.querySelector(".pname");
    if (nm) { nm.textContent = data.name || "Member"; applyNameAnim(nm, data.nameAnim); }
    var em = card.querySelector(".profile-email");
    if (em) em.textContent = data.email || "";
    applyDeco(data.effect);
    applyCardAnim(card, data.cardAnim);
  }

  function markGroup(attr, value) {
    document.querySelectorAll("[data-" + attr + "]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-" + attr) === value);
    });
  }
  function groupVal(attr) {
    var b = document.querySelector("[data-" + attr + "].active");
    return b ? b.getAttribute("data-" + attr) : null;
  }

  function renderMembers() {
    var list = document.getElementById("memberList");
    var a = auth();
    if (!list || !a || !a.configured()) { if (list) list.innerHTML = '<p class="set-note">Members appear here after sign-in is configured.</p>'; return; }
    a.loadSdk().then(function () {
      var fb = a.initApp();
      return fb.firestore().collection("users").where("public", "==", true).orderBy("updatedAt", "desc").limit(12).get();
    }).then(function (snap) {
      if (!snap || snap.empty) { list.innerHTML = '<p class="set-note">No public profiles yet.</p>'; return; }
      list.innerHTML = snap.docs.map(function (doc) {
        var p = doc.data();
        return '<a class="member-row" href="/profile?u=' + encodeURIComponent(doc.id) + '">' +
          '<span class="member-ava">' + (p.avatarUrl
            ? '<img src="' + esc(p.avatarUrl) + '" alt="" onerror="this.parentNode.classList.add(\'grad\')">' 
            : "") + esc(String(p.name || "?").replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase() || "?") + "</span>" +
          '<span class="member-main"><strong class="pname-' + esc(p.nameAnim || "none") + '">' + esc(p.name || "Member") + "</strong>" +
          "<small>" + esc(p.effect && p.effect !== "none" ? p.effect : "no effect") + "</small></span>" +
          '<span class="b3-row-arrow">›</span></a>';
      }).join("");
    }).catch(function () {
      list.innerHTML = '<p class="set-note">Members list needs Firestore indexes and rules. See the setup steps.</p>';
    });
  }

  function initEditor(state) {
    var a = auth();
    var gate = document.getElementById("profileGate");
    var wrap = document.getElementById("profileWrap");
    if (!state.user) {
      if (gate) gate.hidden = false;
      if (wrap) wrap.hidden = true;
      var gt = document.getElementById("profileGateText");
      if (gt) gt.textContent = a && a.configured() ? "Sign in to view your profile." : "Sign-in is not configured yet.";
      return;
    }
    if (gate) gate.hidden = true;
    if (wrap) wrap.hidden = false;
    var p = state.profile || { name: state.user.displayName || "", effect: "none", nameAnim: "none", cardAnim: "fade", avatarGrad: 0 };
    var nameInput = document.getElementById("pfName");
    if (nameInput && document.activeElement !== nameInput) nameInput.value = p.name || "";
    markGroup("effect", p.effect || "none");
    markGroup("nameanim", p.nameAnim || "none");
    markGroup("cardanim", p.cardAnim || "fade");
    markGroup("grad", String(p.avatarGrad || 0));
    var card = document.getElementById("profileCard");
    if (card) renderCard(card, p);
    var em = document.getElementById("profileEmailShow");
    if (em) em.textContent = state.user.email || "";
  }

  function initPublic(uid) {
    var a = auth();
    var pub = document.getElementById("profilePublicWrap");
    var card = document.getElementById("profilePublicCard");
    if (!pub || !card) return;
    pub.hidden = false;
    var gate = document.getElementById("profileGate");
    var wrap = document.getElementById("profileWrap");
    if (gate) gate.hidden = true;
    if (wrap) wrap.hidden = true;
    if (!a || !a.configured()) {
      card.querySelector(".profile-email").textContent = "Sign-in is not configured yet.";
      return;
    }
    a.loadSdk().then(function () {
      var fb = a.initApp();
      return fb.firestore().collection("users").doc(uid).get();
    }).then(function (doc) {
      if (!doc.exists) {
        card.querySelector(".profile-email").textContent = "Profile not found.";
        return;
      }
      var p = doc.data();
      renderCard(card, p);
      var em = card.querySelector(".profile-email");
      if (em && p.createdAt && p.createdAt.toDate) {
        var d = p.createdAt.toDate();
        em.textContent = "Member since " + d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
      }
    }).catch(function () {
      card.querySelector(".profile-email").textContent = "Profile unavailable.";
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (typeof VT !== "undefined") { VT.initTheme(); VT.initNav("settings"); VT.Player.init(); VT.initDialog(); }
    var params = new URLSearchParams(location.search);
    var uid = params.get("u");
    var signinBtn = document.getElementById("profileSigninBtn");
    if (signinBtn) signinBtn.addEventListener("click", function () {
      var a = auth();
      if (a) a.openDialog("signin");
    });
    // live preview for editor controls
    document.querySelectorAll("[data-effect],[data-nameanim],[data-cardanim],[data-grad]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (b.parentElement) {
          b.parentElement.querySelectorAll("button").forEach(function (x) { x.classList.toggle("active", x === b); });
        }
        var card = document.getElementById("profileCard");
        var name = (document.getElementById("pfName") || {}).value || "Your name";
        var data = {
          name: name,
          effect: groupVal("effect") || "none",
          nameAnim: groupVal("nameanim") || "none",
          cardAnim: groupVal("cardanim") || "fade",
          avatarGrad: parseInt(groupVal("grad") || "0", 10) || 0,
          avatarUrl: (auth() && auth().profile && auth().profile.avatarUrl) || ""
        };
        if (b.hasAttribute("data-effect")) data.effect = b.getAttribute("data-effect");
        if (b.hasAttribute("data-nameanim")) data.nameAnim = b.getAttribute("data-nameanim");
        if (b.hasAttribute("data-cardanim")) data.cardAnim = b.getAttribute("data-cardanim");
        if (b.hasAttribute("data-grad")) data.avatarGrad = parseInt(b.getAttribute("data-grad"), 10) || 0;
        if (card) renderCard(card, data);
      });
    });
    var nameInput = document.getElementById("pfName");
    if (nameInput) nameInput.addEventListener("input", function () {
      var nm = document.querySelector("#profileCard .pname");
      if (nm) nm.textContent = nameInput.value || "Your name";
    });
    var fileInput = document.getElementById("pfAvatarFile");
    if (fileInput) fileInput.addEventListener("change", function () {
      pendingFile = fileInput.files && fileInput.files[0] ? fileInput.files[0] : null;
      if (!pendingFile) return;
      var url = URL.createObjectURL(pendingFile);
      var wrapEl = document.querySelector("#profileCard .profile-ava-wrap");
      if (wrapEl) {
        var old = wrapEl.querySelector(".profile-ava-img");
        if (old) old.remove();
        var img = document.createElement("img");
        img.className = "profile-ava-img";
        img.src = url;
        img.alt = "";
        var deco = decoEl();
        wrapEl.insertBefore(img, deco || null);
      }
    });
    var saveBtn = document.getElementById("pfSave");
    if (saveBtn) saveBtn.addEventListener("click", function () {
      var a = auth();
      if (!a || !a.user) return;
      var name = (document.getElementById("pfName").value || "").trim();
      if (!name) { toast("Name is empty."); return; }
      saveBtn.disabled = true;
      saveBtn.textContent = "Saving";
      var fb = a.initApp();
      var data = {
        name: name,
        effect: groupVal("effect") || "none",
        nameAnim: groupVal("nameanim") || "none",
        cardAnim: groupVal("cardanim") || "fade",
        avatarGrad: parseInt(groupVal("grad") || "0", 10) || 0,
        public: true,
        updatedAt: fb.firestore.FieldValue.serverTimestamp()
      };
      var prevAvatar = (a.profile && a.profile.avatarUrl) || "";
      var done = function () {
        return fb.firestore().collection("users").doc(a.user.uid).set(data, { merge: true }).then(function () {
          return a.reloadProfile();
        }).then(function () {
          saveBtn.disabled = false;
          saveBtn.textContent = "Save profile";
          toast("Profile saved");
        });
      };
      if (pendingFile) {
        var ref = fb.storage().ref("avatars/" + a.user.uid + "/" + Date.now() + "-" + pendingFile.name);
        ref.put(pendingFile).then(function () { return ref.getDownloadURL(); }).then(function (url) {
          data.avatarUrl = url;
          pendingFile = null;
          return done();
        }).catch(function () {
          data.avatarUrl = prevAvatar;
          toast("Upload failed. Profile saved without the new photo.");
          return done();
        });
      } else {
        data.avatarUrl = prevAvatar;
        done();
      }
    });
    var tries = 0;
    (function trySubscribe() {
      var a = auth();
      if (a) {
        a.onChange(function (state) {
          if (uid) initPublic(uid);
          else initEditor(state);
          renderMembers();
        });
      } else if (tries++ < 60) {
        setTimeout(trySubscribe, 50);
      } else if (uid) {
        initPublic(uid);
      }
    })();
    var top = document.getElementById("topSearch");
    if (top) top.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && top.value.trim()) location.href = "/characters?q=" + encodeURIComponent(top.value.trim());
    });
  });
})();
