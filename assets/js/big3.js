/* The Big 3: One Piece / Naruto / Bleach leaderboard podium.
   Live AniList stats (score, popularity, episodes). Metric tabs reorder the podium.
   One Piece = Conqueror's Haki strikes, Naruto = chakra waves, Bleach = Getsuga slash. */
(function () {
  "use strict";
  var metric = "score";
  var SERIES = [
    { key: "op", label: "One Piece", id: 21, color: "#e11d48", finish: "Toei · 1999", tag: "The pirate king chase", logo: "https://artworks.thetvdb.com/banners/v4/series/81797/clearlogo/611b618cca648.png" },
    { key: "naruto", label: "Naruto", id: 20, color: "#f97316", finish: "Pierrot · 2002", tag: "Hidden Leaf shinobi", logo: "https://artworks.thetvdb.com/banners/v4/series/79824/clearlogo/611b5d93d80ea.png" },
    { key: "bleach", label: "Bleach", id: 269, color: "#6366f1", finish: "Pierrot · 2004", tag: "Substitute Soul Reaper", logo: "https://artworks.thetvdb.com/banners/v4/series/74796/clearlogo/611b6233b8698.png" }
  ];
  var FALLBACK = {
    op: { score: 87, pop: 672000, eps: 1140, year: 1999, studio: "Toei Animation", cover: "", banner: "" },
    naruto: { score: 84, pop: 430000, eps: 220, year: 2002, studio: "Pierrot", cover: "", banner: "" },
    bleach: { score: 82, pop: 386000, eps: 366, year: 2004, studio: "Pierrot", cover: "", banner: "" }
  };
  var data = {}, loaded = false;

  function esc(s) { return (typeof VT !== "undefined" && VT.esc) ? VT.esc(s) : String(s == null ? "" : s); }
  function fmtPop(n) {
    if (!n) return "—";
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, "") + "M";
    if (n >= 1000) return Math.round(n / 1000) + "K";
    return String(n);
  }
  function fmtMetric(d, m) {
    if (m === "score") return d.score ? (d.score / 10).toFixed(1) : "—";
    if (m === "pop") return fmtPop(d.pop);
    return d.eps ? d.eps.toLocaleString() : "—";
  }
  function fmtMetricVal(v, m) {
    if (m === "score") return (v / 10).toFixed(1);
    if (m === "pop") return fmtPop(Math.round(v));
    return Math.round(v).toLocaleString();
  }
  function metricLabel(m) { return m === "score" ? "AniList score" : m === "pop" ? "popularity" : "episodes"; }
  function metricVal(d, m) { return m === "score" ? (d.score || 0) : m === "pop" ? (d.pop || 0) : (d.eps || 0); }

  var FX_IMG = {
    op: '<img class="b3-effect fx-bolt" src="/assets/img/big3/fx-lightning.png" alt="" onerror="this.remove()">',
    bleach: '<img class="b3-effect fx-moon" src="/assets/img/big3/fx-crescent.png" alt="" onerror="this.remove()">'
  };
  var FX_SPIRAL = '<img class="b3-effect fx-spiral" src="/assets/img/big3/fx-spiral.png" alt="" onerror="this.remove()">';

  function sortedSeries() {
    return SERIES.slice().sort(function (a, b) {
      return metricVal(data[b.key] || {}, metric) - metricVal(data[a.key] || {}, metric);
    });
  }

  function cardHTML(s, rank, delay) {
    var d = data[s.key] || FALLBACK[s.key];
    var first = rank === 1;
    var medal = d.cover
      ? '<img class="b3-medal" src="' + esc(d.cover) + '" alt="' + esc(s.label) + '" loading="lazy" onerror="this.remove()">'
      : '<span class="b3-medal b3-medal-ph">' + esc(s.label.charAt(0)) + "</span>";
    return '<div class="b3-cell rankcell-' + rank + '">' +
      '<article class="big3-card theme-' + s.key + (first ? " first" : "") + '" data-key="' + s.key + '" style="--d:' + delay + 'ms;--theme:' + s.color + '" tabindex="0" role="button" aria-label="' + esc(s.label) + ', rank ' + rank + '. Activate for aura burst.">' +
      '<div class="b3-banner">' +
      (d.banner ? '<img src="' + esc(d.banner) + '" alt="" loading="lazy" onerror="this.remove()">' : "") +
      '<span class="b3-banner-grad"></span>' + (FX_IMG[s.key] || "") +
      '<img class="b3-logo" src="' + esc(s.logo) + '" alt="' + esc(s.label) + '" loading="lazy" onerror="var h=this.closest(\'.big3-card\').querySelector(\'.b3-name\');if(h)h.classList.remove(\'sr\');this.remove()">' +
      '<span class="b3-rank rank-' + rank + '">' + rank + "</span>" +
      "</div>" +
      (s.key === "naruto" ? FX_SPIRAL : "") +
      medal +
      '<h3 class="b3-name sr">' + esc(s.label) + "</h3>" +
      '<div class="b3-big" style="color:' + s.color + '" data-count="' + metricVal(d, metric) + '" data-fmt="' + metric + '">0</div>' +
      '<div class="b3-big-label">' + esc(metricLabel(metric)) + "</div>" +
      '<div class="b3-sub">Score ' + (d.score ? (d.score / 10).toFixed(1) : "—") + " · " + fmtPop(d.pop) + " pop · " + (d.eps ? d.eps.toLocaleString() : "—") + " eps</div>" +
      '<div class="b3-sub2">' + esc(d.studio || s.finish.split(" · ")[0]) + " · " + esc(d.year || "") + "</div>" +
      "</article>" +
      '<div class="b3-step" style="--d:' + (delay + 160) + 'ms"><span>' + rank + "</span></div>" +
      "</div>";
  }

  function countUps(root) {
    root.querySelectorAll(".b3-big[data-count]").forEach(function (el) {
      var end = parseFloat(el.getAttribute("data-count")) || 0;
      var fmt = el.getAttribute("data-fmt");
      var t0 = null;
      function tick(ts) {
        if (!t0) t0 = ts;
        var p = Math.min(1, (ts - t0) / 750);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = fmtMetricVal(end * eased, fmt);
        if (p < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  function renderPodium() {
    var pod = document.getElementById("big3Podium");
    if (!pod) return;
    var s = sortedSeries();
    /* podium order: 2nd left, 1st center (raised), 3rd right */
    pod.innerHTML = cardHTML(s[1], 2, 140) + cardHTML(s[0], 1, 0) + cardHTML(s[2], 3, 280);
    countUps(pod);
    pod.querySelectorAll(".big3-card").forEach(function (c) {
      function burst() {
        c.classList.remove("burst");
        void c.offsetWidth;
        c.classList.add("burst");
        setTimeout(function () { c.classList.remove("burst"); }, 950);
      }
      c.addEventListener("click", burst);
      c.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); burst(); } });
    });
  }

  function renderVs() {
    var wrap = document.getElementById("big3Bars");
    if (!wrap) return;
    var stats = [
      { key: "score", label: "Score", get: function (d) { return d.score || 0; }, fmt: function (v) { return (v / 10).toFixed(1); } },
      { key: "pop", label: "Popularity", get: function (d) { return d.pop || 0; }, fmt: function (v) { return fmtPop(v); } },
      { key: "eps", label: "Episodes", get: function (d) { return d.eps || 0; }, fmt: function (v) { return v.toLocaleString(); } }
    ];
    wrap.innerHTML = '<div class="b3-vs">' + stats.map(function (st) {
      var total = SERIES.reduce(function (a, s) { return a + st.get(data[s.key] || {}); }, 0) || 1;
      var segs = SERIES.map(function (s) {
        var v = st.get(data[s.key] || {});
        return '<span class="b3-vs-seg" data-w="' + (v / total * 100).toFixed(1) + '" style="background:' + s.color + '">' + esc(s.label) + " " + esc(st.fmt(v)) + "</span>";
      }).join("");
      return '<div class="b3-vs-row"><div class="b3-vs-head"><span>' + esc(st.label) + "</span></div>" +
        '<div class="b3-vs-bar">' + segs + "</div></div>";
    }).join("") + "</div>";
    requestAnimationFrame(function () {
      wrap.querySelectorAll(".b3-vs-seg").forEach(function (b) { b.style.width = b.getAttribute("data-w") + "%"; });
    });
  }

  function renderRows() {
    var wrap = document.getElementById("big3Rows");
    if (!wrap) return;
    var s = sortedSeries();
    wrap.innerHTML = s.map(function (sr, i) {
      var d = data[sr.key] || FALLBACK[sr.key];
      var thumb = d.banner || d.cover;
      return '<div class="b3-row" style="animation-delay:' + (i * 70) + 'ms">' +
        '<span class="b3-row-rank rank-' + (i + 1) + '">' + (i + 1) + "</span>" +
        (thumb ? '<img class="b3-thumb" src="' + esc(thumb) + '" alt="" loading="lazy" onerror="this.remove()">' : "") +
        '<span class="b3-row-main"><strong style="color:' + sr.color + '">' + esc(sr.label) + "</strong>" +
        "<small>" + fmtMetric(d, metric) + " " + esc(metricLabel(metric)) + " · " + (d.eps ? d.eps.toLocaleString() : "—") + " eps</small></span>" +
        '<span class="b3-row-arrow">›</span></div>';
    }).join("");
  }

  function renderAll() {
    renderPodium();
    renderVs();
    renderRows();
    var cnt = document.getElementById("big3Count");
    if (cnt) cnt.textContent = loaded ? "Live AniList rankings" : "Saved snapshot";
  }

  function applyMedia(media) {
    media.forEach(function (m) {
      var s = SERIES.filter(function (x) { return x.id === m.id; })[0];
      if (!s) return;
      data[s.key] = {
        score: m.meanScore || FALLBACK[s.key].score,
        pop: m.popularity || FALLBACK[s.key].pop,
        eps: m.episodes || FALLBACK[s.key].eps,
        year: (m.seasonYear || (m.startDate && m.startDate.year) || ""),
        studio: (m.studios && m.studios.nodes && m.studios.nodes[0] && m.studios.nodes[0].name) || "",
        cover: (m.coverImage && (m.coverImage.extraLarge || m.coverImage.large)) || "",
        banner: m.bannerImage || ""
      };
    });
    SERIES.forEach(function (s) { if (!data[s.key]) data[s.key] = FALLBACK[s.key]; });
    loaded = true;
    renderAll();
  }

  function loadFallbackCovers() {
    SERIES.forEach(function (s) {
      if (data[s.key] && data[s.key].cover) return;
      if (typeof VT !== "undefined" && VT.anilistAnime) {
        VT.anilistAnime(s.label).then(function (m) {
          if (m && m.coverImage && (m.coverImage.extraLarge || m.coverImage.large)) {
            if (!data[s.key]) data[s.key] = Object.assign({}, FALLBACK[s.key]);
            data[s.key].cover = m.coverImage.extraLarge || m.coverImage.large;
            if (m.bannerImage) data[s.key].banner = m.bannerImage;
            renderAll();
          }
        }).catch(function () {});
      }
    });
  }

  function load() {
    SERIES.forEach(function (s) { data[s.key] = FALLBACK[s.key]; });
    renderAll();
    var q = "query($ids:[Int]){Page(perPage:3){media(id_in:$ids,type:ANIME){id,meanScore,popularity,episodes,seasonYear,startDate{year},coverImage{extraLarge,large},bannerImage,studios(isMain:true){nodes{name}}}}}";
    fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: q, variables: { ids: SERIES.map(function (s) { return s.id; }) } })
    }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (j) {
      var media = j && j.data && j.data.Page && j.data.Page.media;
      if (media && media.length) applyMedia(media);
      else loadFallbackCovers();
    }).catch(function () { loadFallbackCovers(); });
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (typeof VT !== "undefined") { VT.initTheme(); VT.initNav("big3"); VT.Player.init(); VT.initDialog(); }
    document.querySelectorAll("#big3Tabs button").forEach(function (b) {
      b.addEventListener("click", function () {
        metric = b.getAttribute("data-metric");
        document.querySelectorAll("#big3Tabs button").forEach(function (x) { x.classList.toggle("active", x === b); });
        renderAll();
      });
    });
    var top = document.getElementById("topSearch");
    if (top) top.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && top.value.trim()) location.href = "/characters?q=" + encodeURIComponent(top.value.trim());
    });
    load();
  });
})();
