/* Anime News: live HackerNews-style headline list (ANN + Anime Corner + MAL),
   auto-refreshing every 5 minutes while the page is open. */
(function () {
  "use strict";
  var source = "all", query = "", items = [], countdown = 300, searchTimer = null, lastLoadAt = 0;
  var SHORT = { ann: "ANN", ac: "Anime Corner", mal: "MAL" };

  function fmtAgo(ts) {
    if (!ts) return "";
    var d = Math.floor((Date.now() - ts) / 1000);
    if (d < 60) return "just now";
    if (d < 3600) return Math.floor(d / 60) + "m ago";
    if (d < 86400) return Math.floor(d / 3600) + "h ago";
    var days = Math.floor(d / 86400);
    return days === 1 ? "1d ago" : days + "d ago";
  }
  function filtered() {
    return items.filter(function (it) {
      var okS = source === "all" || it.source === source;
      var hay = (it.title + " " + (it.snippet || "") + " " + (it.cats || []).join(" ")).toLowerCase();
      return okS && (!query || hay.indexOf(query) > -1);
    });
  }
  var THUMB_PH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 5h13v14H4z"/><path d="M17 8h3v11a1 1 0 0 1-1 1H5"/><path d="M7 9h7M7 13h7M7 17h4"/></svg>';
  function thumbHTML(it) {
    var ph = '<span class="news-thumb-ph">' + THUMB_PH + "</span>";
    return it.img
      ? ph + '<img class="news-thumb" src="' + VT.esc(it.img) + '" alt="" loading="lazy" onerror="this.remove()">'
      : ph;
  }
  function patchThumb(it) {
    if (!it.img) return;
    document.querySelectorAll(".news-item[data-link]").forEach(function (a) {
      if (a.getAttribute("data-link") !== it.link) return;
      var w = a.querySelector(".news-thumbwrap");
      if (w) { w.classList.remove("noimg"); w.innerHTML = thumbHTML(it); }
    });
  }
  function rowHTML(it, i) {
    var fresh = it.ts && Date.now() - it.ts < 2 * 3600e3;
    var cats = (it.cats || []).slice(0, 2).map(function (c) {
      return '<span class="news-cat">' + VT.esc(c) + "</span>";
    }).join("");
    return '<a class="news-item" href="' + VT.esc(it.link) + '" data-link="' + VT.esc(it.link) + '" target="_blank" rel="noopener" style="animation-delay:' + Math.min(i * 45, 450) + 'ms">' +
      '<span class="news-thumbwrap">' + thumbHTML(it) + '</span><span class="news-main">' +
      '<span class="news-title">' + VT.esc(it.title) + (fresh ? '<span class="news-fresh">NEW</span>' : "") + "</span>" +
      (it.snippet ? '<span class="news-snippet">' + VT.esc(it.snippet) + "</span>" : "") +
      '<span class="news-meta"><span class="news-src src-' + VT.esc(it.source) + '">' + VT.esc(SHORT[it.source] || it.sourceName || "") + "</span>" + cats +
      '<time data-ts="' + (it.ts || 0) + '">' + VT.esc(fmtAgo(it.ts)) + "</time></span></span>" +
      '<span class="news-arrow">\u203A</span></a>';
  }
  function render() {
    var list = document.getElementById("newsList");
    var n = document.getElementById("newsCount");
    if (!list) return;
    var data = filtered();
    if (n) n.textContent = data.length ? data.length + " headlines" : "";
    if (!data.length) {
      list.innerHTML = items.length
        ? '<div class="empty-state"><div class="big">\uD83D\uDD0E</div><p>No headlines match your filter.</p></div>'
        : '<div class="empty-state"><div class="big">\uD83D\uDCDD</div><p>News feeds are unreachable right now. Hit Refresh to try again.</p></div>';
      return;
    }
    list.innerHTML = data.map(rowHTML).join("");
  }
  function setUpdated(at) {
    var el = document.getElementById("newsUpdated");
    if (!el) return;
    var d = new Date(at);
    var hh = ("0" + d.getHours()).slice(-2), mm = ("0" + d.getMinutes()).slice(-2);
    el.textContent = "Updated " + hh + ":" + mm + " \u00b7 auto-refresh in " + Math.floor(countdown / 60) + ":" + ("0" + (countdown % 60)).slice(-2);
  }
  function load(force) {
    var btn = document.getElementById("newsRefresh");
    if (btn) btn.classList.add("spin");
    countdown = 300;
    lastLoadAt = Date.now();
    VT.fetchNews(force).then(function (r) {
      items = r.items || [];
      render();
      setUpdated(r.at || Date.now());
      if (VT.enrichNewsImages) VT.enrichNewsImages(items, patchThumb).catch(function () {});
    }).catch(function () {
      render();
    }).then(function () {
      if (btn) btn.classList.remove("spin");
    });
  }
  document.addEventListener("DOMContentLoaded", function () {
    VT.initTheme(); VT.initNav("news"); VT.Player.init(); VT.initDialog();
    document.querySelectorAll("#newsTabs button").forEach(function (b) {
      b.addEventListener("click", function () {
        source = b.getAttribute("data-source");
        document.querySelectorAll("#newsTabs button").forEach(function (x) { x.classList.toggle("active", x === b); });
        render();
      });
    });
    var s = document.getElementById("newsSearch");
    if (s) s.addEventListener("input", function () {
      query = s.value.trim().toLowerCase();
      clearTimeout(searchTimer);
      searchTimer = setTimeout(render, 180);
    });
    var rb = document.getElementById("newsRefresh");
    if (rb) rb.addEventListener("click", function () { load(true); });
    var top = document.getElementById("topSearch");
    if (top) top.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && top.value.trim()) location.href = "/characters?q=" + encodeURIComponent(top.value.trim());
    });
    load(false);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && lastLoadAt && Date.now() - lastLoadAt > 4 * 60e3) load(true);
    });
    setInterval(function () {
      if (!document.hidden) {
        countdown--;
        if (countdown <= 0) load(true);
        else {
          setUpdated(Date.now() - 1000);
          document.querySelectorAll(".news-item time[data-ts]").forEach(function (t) {
            t.textContent = fmtAgo(parseInt(t.getAttribute("data-ts"), 10) || 0);
          });
        }
      }
    }, 1000);
  });
})();
