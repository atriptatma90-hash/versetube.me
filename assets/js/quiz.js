/* Quiz page boot: shared chrome + nav active state. Quiz logic lives in quiz-game.js. */
(function () {
  "use strict";
  document.addEventListener("DOMContentLoaded", function () {
    if (typeof VT === "undefined") return;
    VT.initTheme();
    VT.initNav("quiz");
    VT.Player.init();
    VT.initDialog();
    var top = document.getElementById("topSearch");
    if (top) top.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && top.value.trim()) location.href = "/characters?q=" + encodeURIComponent(top.value.trim());
    });
  });
})();
