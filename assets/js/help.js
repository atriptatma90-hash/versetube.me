/* Help: static FAQ accordions (native details elements). */
(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", function () {
    if (typeof VT !== "undefined") { VT.initTheme(); VT.initNav("help"); VT.Player.init(); VT.initDialog(); }
    var top = document.getElementById("topSearch");
    if (top) top.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && top.value.trim()) location.href = "/characters?q=" + encodeURIComponent(top.value.trim());
    });
  });
})();
