/* Stories: story-arc index with live Fandom summaries + linked videos. */
(function () {
  "use strict";
  var series = "all", query = "";
  function filtered() {
    return VT_DATA.ARCS.map(function (a, i) { a._i = i; return a; }).filter(function (a) {
      var okS = series === "all" ? true : (series === "naruto" ? a.series === "Naruto" : a.series === "One Piece");
      var okQ = !query || a.title.toLowerCase().indexOf(query) > -1;
      return okS && okQ;
    });
  }
  function render() {
    var grid = document.getElementById("arcGrid");
    if (!grid) return;
    var list = filtered();
    var n = document.getElementById("arcCount");
    if (n) n.textContent = list.length + " stories";
    grid.innerHTML = list.map(function (a) {
      return '<div class="media-card" data-arc="' + a._i + '">' +
        '<div class="card-art"><div class="letter-fallback">' + VT.esc(a.title.charAt(0)) + "</div></div>" +
        '<div class="card-body"><h3>' + VT.esc(a.title) + "</h3>" +
        '<div class="card-sub">' + VT.esc(a.blurb) + "</div>" +
        '<div class="card-meta"><span class="badge purple">' + VT.esc(a.series) + "</span> · tap to read the full story</div></div></div>";
    }).join("");
    grid.querySelectorAll("[data-arc]").forEach(function (el) {
      el.addEventListener("click", function () { openArc(VT_DATA.ARCS[+el.getAttribute("data-arc")]); });
    });
    list.forEach(function (a) {
      var art = grid.querySelector('[data-arc="' + a._i + '"] .card-art');
      if (!art) return;
      VT.fandomImage(a.wiki, a.page, 600).then(function (r) {
        if (r.img) { VT.setArt(art, r.img, a.title); return null; }
        return VT.fandomSummary(a.wiki, a.page, 60);
      }).then(function (s) {
        if (s && s.img) VT.setArt(art, s.img, a.title);
      }).catch(function () {});
    });
  }
  function openArc(a) {
    VT.openDetail({
      eyebrow: a.series.toUpperCase() + " · STORY", title: a.title, sub: a.blurb, img: null,
      facts: [["Series", a.series], ["Wiki", a.wiki + ".fandom.com"], ["Source", "Loading live…"]],
      tabs: [{ id: "st", label: "Story", html: '<div class="skel" style="height:160px"></div>' }],
      cached: false
    });
    var imgP = VT.fandomImage(a.wiki, a.page, 800).catch(function () { return { img: null, pageUrl: "" }; });
    var sumP = VT.fandomSummary(a.wiki, a.page, 2200).catch(function () { return { text: "", pageUrl: "" }; });
    Promise.all([imgP, sumP]).then(function (rs) {
      var img = rs[0].img || (rs[1] && rs[1].img), sum = rs[1];
      var pageUrl = (sum && sum.pageUrl) || rs[0].pageUrl ||
        ("https://" + a.wiki + ".fandom.com/wiki/" + encodeURIComponent(a.page.replace(/ /g, "_")));
      if (!sum.text) VT.toast("Story text is offline — open the full wiki article instead.");
      var rel = VT.relatedVideos([a.title].concat(a.keys || []), 5, [a.series]);
      var beatsHTML = (a.beats && a.beats.length)
        ? "<h4>Key moments</h4><ul>" + a.beats.map(function (b) { return "<li>" + VT.esc(b) + "</li>"; }).join("") + "</ul>"
        : "";
      var facts = [["Series", a.series], ["Wiki", a.wiki + ".fandom.com"],
        ["Source", sum.text ? "Fandom wiki (CC-BY-SA, trimmed)" : "Saved snapshot"]];
      if (a.beats && a.beats.length) facts.push(["Key moments", a.beats.length]);
      var tabs = [
        { id: "st", label: "Story",
          html: sum.text
            ? '<div class="wiki-text">' + VT.esc(sum.text).replace(/\n/g, "<br>") + "</div>" + beatsHTML
            : '<div class="wiki-text"><p>' + VT.esc(a.blurb) + "</p>" + beatsHTML +
              '<p class="src-note" style="margin-top:12px">Live wiki text is unavailable right now \u2014 the full article is one tap away below.</p></div>' }
      ];
      if (a.cast) {
        tabs.push({ id: "cast", label: "Characters",
          html: '<div class="wiki-text"><p>' + VT.esc(a.cast) + "</p></div>" +
            '<p class="src-note">Search any of these names on the <a href="/characters">Character Wiki</a> for full files.</p>' });
      }
      tabs.push({ id: "vd", label: "Videos (" + rel.length + ")",
        html: rel.length ? rel.map(VT.miniVideoHTML).join("") : "<p>No VerseTube video on this arc yet.</p>" });
      VT.openDetail({
        eyebrow: a.series.toUpperCase() + " · STORY", title: a.title, sub: a.blurb,
        img: img,
        facts: facts,
        tabs: tabs,
        sourceUrl: pageUrl, sourceLabel: "Full article on the " + a.series + " Wiki",
        cached: !sum.text
      });
    });
  }
  document.addEventListener("DOMContentLoaded", function () {
    VT.initTheme(); VT.initNav("stories"); VT.Player.init(); VT.initDialog();
    document.querySelectorAll("#seriesTabs button").forEach(function (b) {
      b.addEventListener("click", function () {
        series = b.getAttribute("data-series");
        document.querySelectorAll("#seriesTabs button").forEach(function (x) { x.classList.remove("active"); });
        b.classList.add("active");
        render();
      });
    });
    var s = document.getElementById("arcSearch");
    if (s) s.addEventListener("input", function () { query = s.value.trim().toLowerCase(); render(); });
    var top = document.getElementById("topSearch");
    if (top) top.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && top.value.trim()) location.href = "/characters?q=" + encodeURIComponent(top.value.trim());
    });
    render();
  });
})();
