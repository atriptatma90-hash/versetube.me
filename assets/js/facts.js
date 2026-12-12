/* Sidebar "did you know" rotation. */
var VT_FACTS = [
  "Naruto's favorite ramen is miso chashu pork.",
  "One Piece manga sales passed 500 million copies.",
  "Kakashi's face stayed hidden for 600 chapters.",
  "Gear 5 moves like classic Tex Avery cartoons.",
  "Itachi was 13 during the Uchiha massacre.",
  "Fans vote Zoro's \"nothing happened\" scene the best.",
  "Tobirama invented Shadow Clone and Edo Tensei.",
  "Xebec's full story at God Valley stays hidden."
];
(function () {
  "use strict";
  var i = 0;
  function show() {
    var el = document.getElementById("factLine");
    if (el) el.textContent = VT_FACTS[i % VT_FACTS.length];
    i++;
  }
  document.addEventListener("DOMContentLoaded", function () {
    show();
    setInterval(show, 12000);
  });
})();
