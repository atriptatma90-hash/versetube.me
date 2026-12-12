/* Anime database: featured / trending / popular / search (live AniList)
   + tabbed detail with synopsis, characters and VerseTube videos. */
(function () {
  "use strict";
  var mode = "trending", searchQ = "", searchTimer = null;

  function artHTML(letter) {
    return '<div class="card-art portrait"><div class="letter-fallback">' + VT.esc(letter) + "</div></div>";
  }
  function titleOf(m) {
    var t = m && m.title;
    if (typeof t === "string") return t || "Untitled";
    return (t && (t.english || t.romaji)) || "Untitled";
  }
  function cardHTML(m, i) {
    var meta = [];
    if (m.averageScore) meta.push("★ " + (m.averageScore / 10).toFixed(1));
    if (m.episodes) meta.push(m.episodes + " ep");
    if (m.format && m.format !== "TV") meta.push(m.format);
    return '<div class="media-card" data-media="' + i + '">' +
      artHTML(titleOf(m).charAt(0)) +
      '<div class="card-body"><h3>' + VT.esc(titleOf(m)) + "</h3>" +
      '<div class="card-sub">' + VT.esc((m.genres || []).slice(0, 3).join(" · ") || (m.status || "").replace(/_/g, " ").toLowerCase()) + "</div>" +
      '<div class="card-meta">' + VT.esc(meta.join(" · ") || "live file") + "</div></div></div>";
  }

  function showSkeleton(grid) {
    grid.innerHTML = ['2/3', '2/3', '2/3', '2/3'].map(function (r) {
      return '<div><div class="skel" style="aspect-ratio:' + r + '"></div><div class="skel" style="height:14px;margin:10px 0 6px;width:90%"></div></div>';
    }).join("");
  }

  function renderCards(grid, list) {
    grid.innerHTML = list.map(cardHTML).join("");
    grid.querySelectorAll("[data-media]").forEach(function (el) {
      el.addEventListener("click", function () {
        var m = list[+el.getAttribute("data-media")];
        if (m && m.id) openMedia(m);
        else if (m) openCurated(m); // curated fallback entry (no live data)
      });
    });
    list.forEach(function (m, i) {
      var art = grid.querySelector('[data-media="' + i + '"] .card-art');
      var cover = m.coverImage && (m.coverImage.extraLarge || m.coverImage.large);
      if (art && cover) VT.setArt(art, cover, titleOf(m));
    });
    var n = document.getElementById("animeCount");
    if (n) n.textContent = list.length + (mode === "search" || mode === "trending" || mode === "popular" ? " results" : " series");
    if (!list.length) {
      grid.innerHTML = '<div class="empty-state"><div class="big">🔍</div><p>No anime found. Try another title.</p></div>';
    }
  }

  function render() {
    var grid = document.getElementById("animeGrid");
    if (!grid) return;
    if (mode === "featured") {
      // curated picks — hydrate each from live AniList so covers/scores load;
      // one retry covers transient API blips, plain curated cards if still down
      var curated = VT_DATA.ANIME || [];
      showSkeleton(grid);
      var hydrate = function (a) {
        return VT.anilistAnime(a.search).then(function (r) {
          return r.anime && r.anime.id ? r.anime : null;
        }).catch(function () {
          return new Promise(function (ok) { setTimeout(ok, 900); }).then(function () {
            return VT.anilistAnime(a.search, null).then(function (r) {
              return r.anime && r.anime.id ? r.anime : null;
            }).catch(function () { return null; });
          });
        });
      };
      Promise.all(curated.map(hydrate)).then(function (list) {
        var live = list.filter(Boolean);
        renderCards(grid, live.length ? live : curated);
      });
      return;
    }
    showSkeleton(grid);
    var req;
    if (mode === "trending") req = VT.anilistBrowse({ sort: ["TRENDING_DESC"] });
    else if (mode === "popular") req = VT.anilistBrowse({ sort: ["POPULARITY_DESC"] });
    else {
      if (!searchQ) {
        grid.innerHTML = '<div class="empty-state"><div class="big">🔎</div><p>Type a title above — search the whole anime catalog live.</p></div>';
        document.getElementById("animeCount").textContent = "search";
        return;
      }
      req = VT.anilistBrowse({ sort: ["SEARCH_MATCH"], search: searchQ });
    }
    req.then(function (r) { renderCards(grid, r.list); })
      .catch(function () {
        VT.toast("AniList is offline right now — try again shortly.");
        if (mode !== "featured") grid.innerHTML = '<div class="empty-state"><div class="big">📴</div><p>Catalog offline. The featured shelf still works.</p></div>';
      });
  }

  function setMode(m) {
    mode = m;
    document.querySelectorAll("#seriesTabs button").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-series") === m);
    });
    render();
  }

  function extLink(m, test, fallbackUrl) {
    var links = m.externalLinks || [];
    for (var i = 0; i < links.length; i++) {
      if (test.test(links[i].site || "")) return links[i].url;
    }
    return fallbackUrl;
  }
  var STREAM_KEYS = ["crunchyroll", "netflix", "hulu", "funimation", "hidive", "disney", "prime video", "amazon", "bilibili", "ani-one", "muse", "viu", "iqiyi", "wetv", "bahamut", "danime", "u-next", "abema", "paramount", "peacock", "apple tv"];
  function watchSites(m) {
    var seen = {}, out = [];
    function add(site, url) {
      if (!site || !url) return;
      var key = String(site).toLowerCase();
      if (seen[key]) return;
      seen[key] = 1;
      out.push({ site: String(site), url: String(url) });
    }
    (m.streamingEpisodes || []).forEach(function (ep) { add(ep.site, ep.url); });
    (m.externalLinks || []).forEach(function (l) {
      var s = String(l.site || "").toLowerCase();
      if (STREAM_KEYS.some(function (k) { return s.indexOf(k) > -1; })) add(l.site, l.url);
    });
    return out;
  }
  function ratingsHTML(m, mal) {
    var q = encodeURIComponent(titleOf(m));
    var ani = m.averageScore ? (m.averageScore / 10).toFixed(2) : "—";
    var mean = m.meanScore ? (m.meanScore / 10).toFixed(2) : "";
    var malTxt = !m.idMal ? "—"
      : (mal === null ? "Loading…"
        : (mal && mal.score ? mal.score + " / 10 (" + (mal.scored_by || 0) + " votes)" : "Unavailable"));
    var imdb = extLink(m, /imdb/i, "https://www.imdb.com/find/?q=" + q);
    var rt = extLink(m, /rotten/i, "https://www.rottentomatoes.com/search?search=" + q);
    var wiki = extLink(m, /wikipedia/i, "https://en.wikipedia.org/wiki/Special:Search?search=" + q);
    var wsites = watchSites(m);
    var watchChips = wsites.length ? wsites.map(function (w) {
      return '<a class="rate-chip" href="' + VT.esc(w.url) + '" target="_blank" rel="noopener">' + VT.esc(w.site) + ' \u2197</a>';
    }).join("") :
      '<a class="rate-chip" href="https://www.crunchyroll.com/search?query=' + q + '" target="_blank" rel="noopener">Crunchyroll \u2197</a>' +
      '<a class="rate-chip" href="https://www.netflix.com/search?q=' + q + '" target="_blank" rel="noopener">Netflix \u2197</a>';
    return '<div class="rate-rows">' +
      '<div class="rate-row"><span>AniList</span><strong>\u2605 ' + VT.esc(ani) + (mean ? ' <small>(mean ' + VT.esc(mean) + ")</small>" : "") + "</strong></div>" +
      '<div class="rate-row"><span>MyAnimeList</span><strong>' + VT.esc(malTxt) + "</strong></div>" +
      '<div class="rate-row"><span>Popularity</span><strong>' + (m.popularity ? Number(m.popularity).toLocaleString() : "—") + "</strong></div>" +
      "</div>" +
      '<div class="rate-chips">' +
      '<a class="rate-chip" href="' + VT.esc(imdb) + '" target="_blank" rel="noopener">IMDb \u2197</a>' +
      '<a class="rate-chip" href="' + VT.esc(rt) + '" target="_blank" rel="noopener">Rotten Tomatoes \u2197</a>' +
      '<a class="rate-chip" href="' + VT.esc(wiki) + '" target="_blank" rel="noopener">Wikipedia \u2197</a>' +
      "</div>" +
      '<h4 style="margin:18px 0 8px;font-size:14px;letter-spacing:.5px">Where to watch</h4>' +
      '<div class="rate-chips">' + watchChips + "</div>" +
      '<p class="src-note" style="margin-top:12px">Scores from AniList and MyAnimeList (via Jikan). IMDb / Rotten Tomatoes don\u2019t offer a free ratings API, so those open their title pages directly. Streaming availability varies by region.</p>';
  }

  /* ---------- detail dialog ---------- */
  function buildTabs(m, rel) {
    var tabs = [
      { id: "ov", label: "Overview", html: '<div class="wiki-text">' + VT.esc(plain(m.description) || "No synopsis yet — open the AniList page for details.").replace(/\n/g, "<br>") + "</div>" },
      { id: "ch", label: "Characters", html: '<div class="skel" style="height:140px"></div>' }
    ];
    if (m.trailer && (m.trailer.site || "").toUpperCase() === "YOUTUBE" && m.trailer.id) {
      tabs.push({ id: "tr", label: "Trailer", html: '<div class="trailer-facade" data-yt="' + VT.esc(m.trailer.id) + '" role="button" tabindex="0" aria-label="Play trailer"><img src="https://i.ytimg.com/vi/' + VT.esc(m.trailer.id) + '/hqdefault.jpg" alt="Trailer thumbnail" loading="lazy" onerror="VT.thumbFail(this)"><span class="trailer-play">\u25B6</span><span class="trailer-cap">Watch trailer on YouTube</span></div>' });
    }
    tabs.push({ id: "rt", label: "Ratings", html: ratingsHTML(m, null) });
    tabs.push({ id: "vd", label: "Videos (" + rel.length + ")", html: rel.length ? rel.map(VT.miniVideoHTML).join("") : "<p>No VerseTube video on this yet — request one in the comments.</p>" });
    return tabs;
  }

  function openMedia(m) {
    var title = titleOf(m);
    var rel = VT.relatedVideos([title].concat((m.title && m.title.romaji ? [m.title.romaji] : []) || []), 4);
    var cached = arguments[1] === true;
    var factsList = [
      ["Score", m.averageScore ? (m.averageScore / 10).toFixed(2) + " / 10" : "—"],
      ["Episodes", m.episodes || "—"],
      ["Status", String(m.status || "—").replace(/_/g, " ")],
      ["Format", m.format || "—"],
      ["Genres", (m.genres || []).slice(0, 4).join(", ") || "—"]
    ];
    var wsites0 = watchSites(m);
    if (wsites0.length) factsList.push(["Watch", wsites0.map(function (w) { return w.site; }).join(", ")]);
    VT.openDetail({
      eyebrow: "ANIME · LIVE", title: title, sub: (m.genres || []).join(" · "),
      img: m.coverImage && (m.coverImage.extraLarge || m.coverImage.large),
      facts: factsList,
      tabs: buildTabs(m, rel),
      sourceUrl: m.siteUrl, sourceLabel: "Open on AniList", cached: cached
    });
    // live characters for the Characters tab (clicks delegated in openDetail)
    VT.anilistMediaCharacters(m.id).then(function (r) {
      if (!r.list.length) return;
      VT._detailChars = r.list;
      setTabHTML("ch", r.list.map(function (c, i) {
        var media = c.media && c.media.nodes && c.media.nodes[0];
        var img = (c.image && (c.image.large || c.image.medium)) || "";
        var nm = VT.charName(c);
        return '<div class="mini-video" data-charidx="' + i + '" role="button" tabindex="0">' +
          '<img src="' + VT.esc(img) + '" alt="' + VT.esc(nm) + '" loading="lazy" onerror="VT.thumbFail(this)">' +
          "<span><strong>" + VT.esc(nm) + '</strong> <span class="src-note">' + VT.esc(c.role || "") +
          (media ? " · " + VT.esc(media.title.romaji || "") : "") + "</span></span></div>";
      }).join(""));
    }).catch(function () {
      setTabHTML("ch", "<p>Character list offline right now — open the AniList page instead.</p>");
    });
    if (m.idMal) {
      VT.jikan("/anime/" + m.idMal, "mal:" + m.idMal).then(function (r) {
        setTabHTML("rt", ratingsHTML(m, (r.data && r.data.data) || {}));
      }).catch(function () { setTabHTML("rt", ratingsHTML(m, {})); });
    }
  }

  function setTabHTML(id, html) {
    // only replace if that tab is currently visible OR stash for later click:
    // simplest — replace the matching button's stored html by re-opening is overkill;
    // tabs render into #detailBody on click, so store html in the tab element.
    var tabBar = document.getElementById("detailTabs");
    var buttons = tabBar ? tabBar.querySelectorAll("button") : [];
    for (var i = 0; i < buttons.length; i++) {
      if (buttons[i]._tabId === id) { buttons[i]._tabHTML = html; break; }
    }
    var active = tabBar && tabBar.querySelector('button[aria-selected="true"]');
    if (active && active._tabId === id) document.getElementById("detailBody").innerHTML = html;
  }

  function plain(html) {
    return VT.wikiText(html, 2400);
  }

  /* ---------- boot ---------- */
  document.addEventListener("DOMContentLoaded", function () {
    VT.initTheme(); VT.initNav("anime"); VT.Player.init(); VT.initDialog();
    document.querySelectorAll("#seriesTabs button").forEach(function (b) {
      b.addEventListener("click", function () { setMode(b.getAttribute("data-series")); });
    });
    var s = document.getElementById("animeSearch");
    if (s) s.addEventListener("input", function () {
      searchQ = s.value.trim();
      if (searchQ && mode !== "search") setMode("search");
      clearTimeout(searchTimer);
      searchTimer = setTimeout(render, 420);
    });
    var top = document.getElementById("topSearch");
    if (top) top.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && top.value.trim()) location.href = "/characters?q=" + encodeURIComponent(top.value.trim());
    });
    var db = document.getElementById("detailBody");
    if (db) db.addEventListener("click", function (e) {
      var f = e.target.closest ? e.target.closest(".trailer-facade") : null;
      if (!f || f.classList.contains("playing")) return;
      var yid = (f.getAttribute("data-yt") || "").trim();
      f.classList.add("playing");
      f.innerHTML = '<iframe src="https://www.youtube.com/embed/' + encodeURIComponent(yid) + '?autoplay=1&rel=0" title="Trailer" allow="autoplay; encrypted-media" allowfullscreen></iframe>';
    });
    render();

    // deep link: /anime?s=<id|title>
    var sm = /[?&]s=([^&#]*)/.exec(location.search);
    if (sm) {
      var want = decodeURIComponent(sm[1]);
      var hit = null;
      if (/^\d+$/.test(want)) {
        VT.anilistAnime(null, +want).then(function (r) { if (r.anime) openMedia(r.anime, r.cached); }).catch(function () {});
      } else {
        hit = (VT_DATA.ANIME || []).filter(function (a) {
          return String(a.search || a.title).toLowerCase() === want.toLowerCase() || a.title.toLowerCase() === want.toLowerCase();
        })[0];
        if (hit) setTimeout(function () { openCurated(hit); }, 300);
        else {
          VT.anilistBrowse({ sort: ["SEARCH_MATCH"], search: want }).then(function (r) {
            if (r.list.length) openMedia(r.list[0], r.cached);
          }).catch(function () {});
        }
      }
    }
  });

  /* curated entry (VT_DATA.ANIME has blurb/mal but no live data yet) */
  function openCurated(a) {
    VT.anilistAnime(a.search).then(function (r) {
      if (r.anime) openMedia(r.anime, r.cached);
      else throw new Error("nf");
    }).catch(function () {
      VT.toast("Anime API offline — showing saved snapshot.");
      VT.openDetail({
        eyebrow: "ANIME", title: a.title, sub: a.blurb, img: null,
        facts: [["MyAnimeList", "MAL #" + a.mal], ["Source", "Saved snapshot"]],
        tabs: [{ id: "ov", label: "Overview", html: '<div class="wiki-text">' + VT.esc(a.blurb) + "</div>" }],
        cached: true
      });
    });
  }
})();
