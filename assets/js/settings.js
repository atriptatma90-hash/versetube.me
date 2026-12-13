/* Settings: appearance (theme/layout/accent), background music, winter toggle.
   All values persist in the same localStorage keys the shell already uses. */
(function () {
  "use strict";
  function markActive(containerId, attr, value) {
    var c = document.getElementById(containerId);
    if (!c) return;
    c.querySelectorAll("button").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute(attr) === value);
    });
  }
  function syncAppearance() {
    if (typeof VT === "undefined") return;
    markActive("setTheme", "data-theme-set", VT.getTheme());
    var re = document.body.classList.contains("re-mode");
    markActive("setLayout", "data-layout-set", re ? "re-green" : "std");
    var iceVal = document.body.classList.contains("re-blue") ? "blue"
      : document.body.classList.contains("re-mode") ? "green"
      : document.body.classList.contains("ice-blue") ? "blue" : "green";
    markActive("setIce", "data-ice-set", iceVal);
  }
  function syncBgm() {
    var bgm = (typeof VT !== "undefined" && VT._bgm) || null;
    var toggle = document.getElementById("setBgmToggle");
    var slider = document.getElementById("setBgmVol");
    var list = document.getElementById("setBgmTracks");
    if (!bgm || !bgm.audio) {
      if (toggle) toggle.textContent = "Unavailable";
      return;
    }
    if (toggle) toggle.textContent = bgm.audio.paused ? "Play" : "Pause";
    if (slider && document.activeElement !== slider) slider.value = Math.round(bgm.audio.volume * 100);
    if (list && !list.children.length) {
      list.innerHTML = bgm.tracks.map(function (t, i) {
        return '<button type="button" class="set-track" data-i="' + i + '">' + VT.esc(t.t) + "<small>" + VT.esc(t.a) + " · Pixabay</small></button>";
      }).join("");
      list.querySelectorAll(".set-track").forEach(function (b) {
        b.addEventListener("click", function () {
          bgm.playTrack(parseInt(b.getAttribute("data-i"), 10));
          setTimeout(syncBgm, 350);
        });
      });
    }
    if (list) {
      list.querySelectorAll(".set-track").forEach(function (b, bi) {
        b.classList.toggle("on", bi === bgm.getIndex());
      });
    }
  }
  document.addEventListener("DOMContentLoaded", function () {
    if (typeof VT !== "undefined") { VT.initTheme(); VT.initNav("settings"); VT.Player.init(); VT.initDialog(); }
    document.querySelectorAll("[data-theme-set]").forEach(function (b) {
      b.addEventListener("click", function () { if (typeof VT !== "undefined") VT.setTheme(b.getAttribute("data-theme-set")); syncAppearance(); });
    });
    document.querySelectorAll("[data-layout-set]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (typeof VT !== "undefined" && VT.setLayoutMode) VT.setLayoutMode(b.getAttribute("data-layout-set"), false);
        syncAppearance();
      });
    });
    document.querySelectorAll("[data-ice-set]").forEach(function (b) {
      b.addEventListener("click", function () {
        var v = b.getAttribute("data-ice-set");
        if (document.body.classList.contains("re-mode")) {
          if (typeof VT !== "undefined" && VT.setLayoutMode) VT.setLayoutMode(v === "blue" ? "re-blue" : "re-green", false);
        } else {
          document.body.classList.toggle("ice-blue", v === "blue");
          document.body.classList.toggle("ice-green", v !== "blue");
        }
        try { localStorage.setItem("vt-ice", v); } catch (e) {}
        syncAppearance();
      });
    });
    var toggle = document.getElementById("setBgmToggle");
    if (toggle) toggle.addEventListener("click", function () {
      var bgm = (typeof VT !== "undefined" && VT._bgm) || null;
      if (bgm) { bgm.toggle(); setTimeout(syncBgm, 350); }
    });
    var slider = document.getElementById("setBgmVol");
    if (slider) slider.addEventListener("input", function () {
      var bgm = (typeof VT !== "undefined" && VT._bgm) || null;
      var v = parseInt(slider.value, 10) || 0;
      if (bgm) bgm.audio.volume = v / 100;
      try { localStorage.setItem("vt-bgm-vol", String(v)); } catch (e) {}
    });
    var snowBtn = document.getElementById("setSnow");
    function syncSnow() {
      var off = false;
      try { off = localStorage.getItem("vt-snow") === "off"; } catch (e) {}
      if (snowBtn) snowBtn.textContent = off ? "Off" : "On";
    }
    if (snowBtn) snowBtn.addEventListener("click", function () {
      var off = false;
      try { off = localStorage.getItem("vt-snow") === "off"; } catch (e) {}
      try { localStorage.setItem("vt-snow", off ? "on" : "off"); } catch (e) {}
      location.reload();
    });
    var spinBtn = document.getElementById("setSnowSpin");
    function syncSpin() {
      var off = false;
      try { off = localStorage.getItem("vt-snowspin") === "off"; } catch (e) {}
      if (spinBtn) spinBtn.textContent = off ? "Off" : "On";
    }
    if (spinBtn) spinBtn.addEventListener("click", function () {
      var off = false;
      try { off = localStorage.getItem("vt-snowspin") === "off"; } catch (e) {}
      try { localStorage.setItem("vt-snowspin", off ? "on" : "off"); } catch (e) {}
      document.documentElement.setAttribute("data-snowspin", off ? "on" : "off");
      syncSpin();
    });
    syncSpin();
    var top = document.getElementById("topSearch");
    if (top) top.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && top.value.trim()) location.href = "/characters?q=" + encodeURIComponent(top.value.trim());
    });
    syncAppearance();
    syncBgm();
    syncSnow();
    setInterval(syncBgm, 1200);
  });
})();
