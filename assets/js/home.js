/* Home: anime wiki first (index, characters, arcs, wallpapers), videos last. */
(function () {
  "use strict";

  function bindCards(root, selector, handler) {
    root.querySelectorAll(selector).forEach(function (el) {
      el.addEventListener("click", handler);
    });
  }

  /* --- Spotlight hero: auto-rotating trending banner behind the intro,
     ambient-blur layer + sharp layer crossfading, dot-fill progress,
     swipe/hover pause (default-style hero) --- */
  function initSpotlight(list) {
    var intro = document.querySelector(".intro");
    if (!intro || !list || list.length < 2) return;
    var ordered = list.slice();
    var opIdx = ordered.findIndex(function (a) {
      var t = ((a.title && (a.title.english || a.title.romaji)) || "").toUpperCase();
      return t.indexOf("ONE PIECE") > -1;
    });
    if (opIdx > 0) ordered.unshift(ordered.splice(opIdx, 1)[0]);
    var slides = ordered.filter(function (a) { return a.coverImage && (a.coverImage.extraLarge || a.coverImage.large); }).slice(0, 5);
    if (slides.length < 2) return;
    var reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    intro.classList.add("has-spot");
    var heroArt = intro.querySelector(".hero-art");
    if (heroArt) heroArt.style.display = "none";
    var layer = document.createElement("div");
    layer.className = "spot-slides";
    layer.setAttribute("aria-hidden", "true");
    var cap = document.createElement("a");
    cap.className = "spot-cap";
    cap.href = "/anime";
    var dots = document.createElement("div");
    dots.className = "spot-dots";
    function logoKind(title) {
      var t = String(title || "").toUpperCase();
      if (t.indexOf("ONE PIECE") > -1) return "pirate";
      if (t.indexOf("BLACK CLOVER") > -1) return "gothic";
      if (t.indexOf("DEMON SLAYER") > -1 || t.indexOf("KIMETSU") > -1) return "demon";
      if (t.indexOf("JUJUTSU KAISEN") > -1 || t.indexOf("DANDADAN") > -1) return "comic";
      if (t.indexOf("ATTACK ON TITAN") > -1 || t.indexOf("SHINGEKI") > -1) return "titan";
      if (t.indexOf("BLEACH") > -1) return "bleach";
      if (t.indexOf("NARUTO") > -1 || t.indexOf("BORUTO") > -1) return "naruto";
      if (t.indexOf("SPY") > -1 && t.indexOf("FAMILY") > -1) return "family";
      return "default";
    }
    var LOGO_CURATED = [
      ["ONE PIECE", "https://artworks.thetvdb.com/banners/v4/series/81797/clearlogo/611b618cca648.png"],
      ["BLACK CLOVER", "https://artworks.thetvdb.com/banners/v4/series/331753/clearlogo/611c1abd9aca1.png"],
      ["BLEACH", "https://artworks.thetvdb.com/banners/v4/series/74796/clearlogo/611b6233b8698.png"],
      ["DEMON SLAYER", "https://artworks.thetvdb.com/banners/v4/series/348545/clearlogo/611c7fa8222d6.png"],
      ["JUJUTSU KAISEN", "https://artworks.thetvdb.com/banners/v4/series/377543/clearlogo/611c681d42ac0.png"],
      ["ATTACK ON TITAN", "https://artworks.thetvdb.com/banners/v4/series/267440/clearlogo/611b6d0ca3a5d.png"],
      ["NARUTO SHIPPUDEN", "https://artworks.thetvdb.com/banners/v4/series/79824/clearlogo/611b5d91088c8.png"],
      ["NARUTO", "https://artworks.thetvdb.com/banners/v4/series/79824/clearlogo/611b5d93d80ea.png"],
      ["SPY X FAMILY", "https://artworks.thetvdb.com/banners/v4/series/405920/clearlogo/618101ca2543d.png"],
      ["SPY FAMILY", "https://artworks.thetvdb.com/banners/v4/series/405920/clearlogo/618101ca2543d.png"],
      ["CHAINSAW MAN", "https://artworks.thetvdb.com/banners/v4/series/397934/clearlogo/6827f7180e114.png"]
    ];
    function logoCacheGet() {
      try { return JSON.parse(localStorage.getItem("vt:logoCache") || "{}"); } catch (e) { return {}; }
    }
    function slugifyTitle(t) {
      return String(t || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    }
    function getLogoUrl(a) {
      var t = String((a.title && (a.title.english || a.title.romaji)) || "").toUpperCase();
      for (var i = 0; i < LOGO_CURATED.length; i++) {
        if (t.indexOf(LOGO_CURATED[i][0]) > -1) return LOGO_CURATED[i][1];
      }
      var cache = logoCacheGet();
      return cache[slugifyTitle(t)] || null;
    }
    function proxyFetchText(url) {
      return fetch("https://vt-proxy-xi.vercel.app/api/proxy?url=" + encodeURIComponent(url)).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      });
    }
    function extractClearlogo(html) {
      var m = String(html).match(/https:\/\/artworks\.thetvdb\.com\/banners\/v4\/series\/\d+\/clearlogo\/[^"'\s]+\.png/);
      return m ? m[0] : null;
    }
    function resolveLogo(a, i) {
      if (getLogoUrl(a)) return;
      var rawTitle = (a.title && (a.title.english || a.title.romaji)) || "";
      var slug = slugifyTitle(rawTitle);
      var base = slug.replace(/-season-\d+$/, "").replace(/-\d+$/, "");
      var tries = [slug, base].filter(function (v, ix, arr) { return v && arr.indexOf(v) === ix; });
      function save(u) {
        if (!u) return;
        a.logoUrl = u;
        var cache = logoCacheGet();
        cache[slug] = u;
        cache[base] = u;
        try { localStorage.setItem("vt:logoCache", JSON.stringify(cache)); } catch (e) {}
        if (i === idx) {
          var wrap = info.querySelector(".spot-logo-wrap");
          var img = wrap ? wrap.querySelector(".spot-logo-img") : null;
          if (wrap && img) { img.src = u; img.classList.remove("hide"); }
        }
      }
      function attempt(n) {
        if (n >= tries.length) {
          proxyFetchText("https://thetvdb.com/search?query=" + encodeURIComponent(rawTitle)).then(function (html) {
            var m = String(html).match(/href="(\/series\/[^"]+)"/);
            if (!m) throw new Error("no series");
            return proxyFetchText("https://thetvdb.com" + m[1]);
          }).then(function (html) { save(extractClearlogo(html)); }).catch(function () {});
          return;
        }
        proxyFetchText("https://thetvdb.com/series/" + tries[n]).then(function (html) {
          var u = extractClearlogo(html);
          if (u) save(u); else attempt(n + 1);
        }).catch(function () { attempt(n + 1); });
      }
      attempt(0);
    }
    function setSlideImg(s, url) {
      s.querySelectorAll("img").forEach(function (im) {
        if (im.getAttribute("src") !== url) {
          im.src = url;
          if (im.classList.contains("spot-sharp")) { try { im.fetchPriority = "high"; } catch (e) {} }
        }
      });
    }
    slides.forEach(function (a, i) {
      var t = a.title ? (a.title.english || a.title.romaji) : "";
      var s = document.createElement("div");
      s.className = "spot-slide" + (i === 0 ? " on" : "");
      s.innerHTML = '<img class="spot-amb" alt="" referrerpolicy="no-referrer"><img class="spot-sharp" alt="" referrerpolicy="no-referrer">';
      layer.appendChild(s);
      s._imgUrl = a.bannerImage || a.coverImage.extraLarge || a.coverImage.large;
      if (i === 0) setSlideImg(s, s._imgUrl);
      if (a.id) {
        VT.anilistAnime(null, a.id).then(function (r) {
          if (r.anime && r.anime.bannerImage) {
            s._imgUrl = r.anime.bannerImage;
            if (s.classList.contains("on")) setSlideImg(s, s._imgUrl);
          }
        }).catch(function () {});
      }
      var b = document.createElement("button");
      b.type = "button";
      b.className = "spot-dot" + (i === 0 ? " on" : "");
      b.setAttribute("aria-label", "Show " + t);
      b.addEventListener("click", function () { go(i); restartTimer(); });
      dots.appendChild(b);
    });
    intro.insertBefore(layer, intro.firstChild);
    var info = document.createElement("div");
    info.className = "spot-info";
    intro.appendChild(info);
    var prevB = document.createElement("button");
    prevB.type = "button";
    prevB.className = "spot-arrow prev";
    prevB.setAttribute("aria-label", "Previous spotlight");
    prevB.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4.5L8 12l6.5 7.5"/></svg>';
    prevB.addEventListener("click", function () { go(idx - 1); restartTimer(); });
    intro.appendChild(prevB);
    var nextB = document.createElement("button");
    nextB.type = "button";
    nextB.className = "spot-arrow next";
    nextB.setAttribute("aria-label", "Next spotlight");
    nextB.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 4.5L16 12l-6.5 7.5"/></svg>';
    nextB.addEventListener("click", function () { go(idx + 1); restartTimer(); });
    intro.appendChild(nextB);
    intro.appendChild(cap);
    intro.appendChild(dots);
    var idx = 0, timer = null, paused = false;
    var DUR = 6000;
    function render() {
      layer.querySelectorAll(".spot-slide").forEach(function (s, i) {
        s.classList.toggle("on", i === idx);
        if (i === idx && s._imgUrl) setSlideImg(s, s._imgUrl);
      });
      dots.querySelectorAll(".spot-dot").forEach(function (d, i) {
        d.classList.toggle("on", i === idx);
        d.innerHTML = (i === idx && !reduced) ? '<i style="animation-duration:' + DUR + 'ms"></i>' : "";
      });
      var a = slides[idx];
      var t = a.title ? (a.title.english || a.title.romaji) : "";
      cap.textContent = "Now trending: " + t + " \u2192";
      cap.href = "/anime?s=" + a.id;
      cap.classList.remove("pop");
      void cap.offsetWidth;
      cap.classList.add("pop");
      info.style.removeProperty("--sa");
      var badges = '<div class="spot-badges">' +
        (a.averageScore ? '<span class="spot-badge gold">\u2605 ' + (a.averageScore / 10).toFixed(1) + "</span>" : "") +
        (a.format ? '<span class="spot-badge">' + VT.esc(String(a.format).replace(/_/g, " ")) + "</span>" : "") +
        (a.seasonYear ? '<span class="spot-badge yr">' + a.seasonYear + "</span>" : "") +
        "</div>";
      var syn = a.description ? VT.wikiText(a.description, 320) : "";
      var detailUrl = "/anime?s=" + a.id;
      var hasTrailer = !!(a.trailer && a.trailer.id && (a.trailer.site || "").toUpperCase() === "YOUTUBE");
      var actions = '<div class="spot-actions">' +
        (hasTrailer
          ? '<button type="button" class="spot-btn primary" data-trailer="' + VT.esc(a.trailer.id) + '"><span>\u25B6 TRAILER</span></button>'
          : '<a class="spot-btn primary" href="' + VT.esc(detailUrl) + '"><span>\u25B6 WATCH NOW</span></a>') +
        '<a class="spot-btn ghost" href="' + VT.esc(detailUrl) + '"><span>\u24D8 DETAILS</span></a>' +
        "</div>";
      var logoUrl = a.logoUrl || getLogoUrl(a);
      if (logoUrl) a.logoUrl = logoUrl;
      var invertLogo = /SPY.*FAMILY/i.test(t);
      var logoHTML = '<div class="spot-logo-wrap' + (logoUrl ? " has-logo" : "") + '">' +
        (logoUrl ? '<img class="spot-logo-img" src="' + VT.esc(logoUrl) + '" alt="' + VT.esc(t) + ' logo" loading="eager"' + (invertLogo ? ' style="filter:invert(1) brightness(1.7) drop-shadow(0 12px 28px rgba(0,0,0,.7))"' : "") + ' onload="this.parentNode.classList.add(\'has-logo\')" onerror="this.classList.add(\'hide\');this.parentNode.classList.remove(\'has-logo\')">' : "") +
        '<div class="spot-logo" data-logo="' + logoKind(t) + '">' + VT.esc(t) + "</div></div>";
      info.innerHTML = badges + logoHTML +
        (syn ? '<p class="spot-syn">' + VT.esc(syn) + "</p>" : "") +
        actions;
    }
    function go(n) { idx = (n + slides.length) % slides.length; render(); }
    function restartTimer() {
      if (timer) clearInterval(timer);
      timer = null;
      if (!reduced) {
        timer = setInterval(function () { if (!paused && !document.hidden) go(idx + 1); }, DUR);
      }
    }
    function setPaused(p) {
      paused = p;
      intro.classList.toggle("spot-paused", p);
    }
    function syncOverHero() {
      var r = intro.getBoundingClientRect();
      document.body.classList.toggle("over-hero", r.bottom > 90);
    }
    window.addEventListener("scroll", syncOverHero, { passive: true });
    window.addEventListener("resize", syncOverHero);
    syncOverHero();
    intro.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest("[data-trailer]") : null;
      if (b && window.VTPlayer) VT.Player.open(b.getAttribute("data-trailer"));
    });
    intro.addEventListener("pointerenter", function () { setPaused(true); });
    intro.addEventListener("pointerleave", function () { setPaused(false); });
    intro.addEventListener("focusin", function () { setPaused(true); });
    intro.addEventListener("focusout", function () { setPaused(false); });
    var sx = 0, sy = 0;
    intro.addEventListener("touchstart", function (e) {
      var t = e.changedTouches[0]; sx = t.clientX; sy = t.clientY;
    }, { passive: true });
    intro.addEventListener("touchend", function (e) {
      var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) { go(idx + (dx < 0 ? 1 : -1)); restartTimer(); }
    }, { passive: true });
    slides.forEach(function (a, i) { resolveLogo(a, i); });
    render();
    restartTimer();
  }

  /* --- Trending anime: live AniList (all series), curated fallback --- */
  function renderAnime() {
    var grid = document.getElementById("homeAnime");
    if (!grid) return;
    function paint(list, linkFn) {
      grid.innerHTML = list.map(function (a, i) {
        var cover = a.coverImage && (a.coverImage.extraLarge || a.coverImage.large);
        var t = a.title ? (a.title.english || a.title.romaji) : a.title;
        var meta = a.mal != null ? "MAL #" + a.mal
          : (a.averageScore ? "★ " + (a.averageScore / 10).toFixed(1) : "") +
            (a.episodes ? (a.mal != null || a.averageScore ? " · " : "") + a.episodes + " ep" : "");
        return '<div class="media-card" data-anime="' + i + '">' +
          '<div class="card-art portrait"><div class="letter-fallback">' + VT.esc(String(t).charAt(0)) + "</div></div>" +
          '<div class="card-body"><h3>' + VT.esc(t) + "</h3>" +
          '<div class="card-sub">' + VT.esc(a.blurb || (a.genres || []).slice(0, 3).join(" · ") || "Live anime file") + "</div>" +
          '<div class="card-meta">' + VT.esc(meta || "tap for live info") + "</div></div></div>";
      }).join("");
      grid.querySelectorAll("[data-anime]").forEach(function (el) {
        el.addEventListener("click", function () { linkFn(list[+el.getAttribute("data-anime")]); });
      });
      list.forEach(function (a, i) {
        var art = grid.querySelector('[data-anime="' + i + '"] .card-art');
        if (!art) return;
        if (a.coverImage) {
          var cover = a.coverImage.extraLarge || a.coverImage.large;
          if (cover) {
            VT.setArt(art, cover, a.title && (a.title.english || a.title.romaji));
            if (a.averageScore) {
              var b = document.createElement("div");
              b.className = "card-badges";
              b.innerHTML = '<span class="badge gold">★ ' + a.averageScore + "</span>";
              art.appendChild(b);
            }
            return;
          }
        }
        VT.anilistAnime(a.search).then(function (r) {
          if (!r.anime || !r.anime.coverImage) return;
          VT.setArt(art, r.anime.coverImage.extraLarge || r.anime.coverImage.large, a.title);
          if (r.anime.averageScore) {
            var b = document.createElement("div");
            b.className = "card-badges";
            b.innerHTML = '<span class="badge gold">★ ' + r.anime.averageScore + "</span>";
            art.appendChild(b);
          }
        }).catch(function () {});
      });
    }
    VT.anilistBrowse({ sort: ["POPULARITY_DESC"] }).then(function (r) {
      if (!r.list.length) throw new Error("empty");
      paint(r.list.slice(0, 8), function (m) { location.href = "/anime?s=" + m.id; });
      initSpotlight(r.list.slice(0, 8));
    }).catch(function () {
      var list = (VT_DATA.ANIME || []).slice(0, 4);
      paint(list, function (a) { location.href = "/anime?s=" + encodeURIComponent(a.search || a.title); });
    });
  }

  /* --- Character preview: 6 cards, live wiki images --- */
  function renderChars() {
    var chars = (VT_DATA.CHARACTERS || []).filter(function (c, i) {
      return [0, 4, 8, 12, 13, 17].indexOf(i) > -1;
    });
    var cg = document.getElementById("homeChars");
    if (!cg) return;
    cg.innerHTML = chars.map(function (c, i) {
      return '<div class="media-card" data-char="' + i + '">' +
        '<div class="card-art portrait"><div class="letter-fallback">' + VT.esc(c.name.charAt(0)) + "</div></div>" +
        '<div class="card-body"><h3>' + VT.esc(c.name) + "</h3>" +
        '<div class="card-sub">' + VT.esc(c.blurb) + "</div>" +
        '<div class="card-meta"><span class="badge purple">' + VT.esc(c.series) + "</span></div></div></div>";
    }).join("");
    bindCards(cg, "[data-char]", function (e) {
      var el = e.currentTarget;
      location.href = "/characters#c=" + encodeURIComponent(chars[+el.getAttribute("data-char")].name);
    });
    chars.forEach(function (c, i) {
      VT.fandomImage(c.wiki, c.page, 400).then(function (r) {
        if (!r.img) return;
        var card = cg.querySelector('[data-char="' + i + '"] .card-art');
        if (card) VT.setArt(card, r.img, c.name);
      }).catch(function () {});
    });
  }

  /* --- Story arcs preview --- */
  function renderArcs() {
    var grid = document.getElementById("homeArcs");
    if (!grid) return;
    var picks = [0, 4, 6, 10];
    var arcs = picks.map(function (i) { return VT_DATA.ARCS[i]; }).filter(Boolean);
    grid.innerHTML = arcs.map(function (a, i) {
      return '<div class="media-card" data-arc="' + i + '">' +
        '<div class="card-body"><h3>' + VT.esc(a.title) + "</h3>" +
        '<div class="card-sub">' + VT.esc(a.blurb) + "</div>" +
        '<div class="card-meta"><span class="badge purple">' + VT.esc(a.series) + "</span> · tap to read the full story</div></div></div>";
    }).join("");
    bindCards(grid, "[data-arc]", function () { location.href = "/stories"; });
  }

  /* --- Top 10 today: giant outlined ranks behind posters (default-style) --- */
  function renderTop10() {
    var row = document.getElementById("homeTop10");
    if (!row) return;
    VT.anilistBrowse({ sort: ["TRENDING_DESC"] }).then(function (r) {
      var list = (r.list || []).slice(0, 10);
      if (!list.length) { row.innerHTML = ""; return; }
      row.innerHTML = list.map(function (a, i) {
        var t = a.title ? (a.title.english || a.title.romaji || "") : "";
        var meta = [a.format ? a.format.replace(/_/g, " ") : "", a.episodes ? a.episodes + " ep" : ""].filter(Boolean).join(" \u00b7 ");
        return '<a class="top10-item" href="/anime?s=' + a.id + '" aria-label="' + VT.esc(t) + '">' +
          '<span class="top10-num">' + (i + 1) + "</span>" +
          '<span class="top10-card"><span class="card-art portrait"><span class="letter-fallback">' + VT.esc(String(t).charAt(0)) + "</span></span>" +
          '<span class="top10-meta"><strong>' + VT.esc(t) + "</strong><small>" + VT.esc(meta) + "</small></span></span></a>";
      }).join("");
      var arts = row.querySelectorAll(".top10-card .card-art");
      list.forEach(function (a, i) {
        if (arts[i] && a.coverImage) VT.setArt(arts[i], a.coverImage.extraLarge || a.coverImage.large, a.title && (a.title.english || a.title.romaji));
      });
    }).catch(function () { row.innerHTML = ""; });
  }

  /* --- Latest anime news headlines (ANN + Anime Corner + MAL, cached) --- */
  function renderNews() {
    var list = document.getElementById("homeNews");
    if (!list || !VT.fetchNews) return;
    VT.fetchNews(false).then(function (r) {
      var items = (r.items || []).slice(0, 5);
      if (!items.length) { list.innerHTML = ""; return; }
      var SHORT = { ann: "ANN", ac: "Anime Corner", mal: "MAL" };
      list.innerHTML = items.map(function (it, i) {
        var ago = "";
        if (it.ts) {
          var d = Math.floor((Date.now() - it.ts) / 1000);
          ago = d < 3600 ? Math.max(1, Math.floor(d / 60)) + "m ago" : d < 86400 ? Math.floor(d / 3600) + "h ago" : Math.floor(d / 86400) + "d ago";
        }
        var thumb = it.img
          ? '<img class="news-thumb" src="' + VT.esc(it.img) + '" alt="" loading="lazy" onerror="this.remove()">'
          : '<span class="news-thumb-ph"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 5h13v14H4z"/><path d="M17 8h3v11a1 1 0 0 1-1 1H5"/><path d="M7 9h7M7 13h7M7 17h4"/></svg></span>';
        return '<a class="news-item" href="' + VT.esc(it.link) + '" data-link="' + VT.esc(it.link) + '" target="_blank" rel="noopener" style="animation-delay:' + (i * 60) + 'ms">' +
          '<span class="news-thumbwrap">' + thumb + '</span><span class="news-main">' +
          '<span class="news-title">' + VT.esc(it.title) + "</span>" +
          '<span class="news-meta"><span class="news-src src-' + VT.esc(it.source) + '">' + VT.esc(SHORT[it.source] || "") + "</span><time>" + VT.esc(ago) + "</time></span></span>" +
          '<span class="news-arrow">\u203A</span></a>';
      }).join("");
      if (VT.enrichNewsImages) VT.enrichNewsImages(items, function (it) {
        if (!it.img) return;
        list.querySelectorAll(".news-item[data-link]").forEach(function (a) {
          if (a.getAttribute("data-link") !== it.link) return;
          var w = a.querySelector(".news-thumbwrap");
          if (w) w.innerHTML = '<span class="news-thumb-ph"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 5h13v14H4z"/><path d="M17 8h3v11a1 1 0 0 1-1 1H5"/><path d="M7 9h7M7 13h7M7 17h4"/></svg></span><img class="news-thumb" src="' + VT.esc(it.img) + '" alt="" loading="lazy" onerror="this.remove()">';
        });
      }).catch(function () {});
    }).catch(function () { list.innerHTML = ""; });
  }

  /* --- 4K wallpapers promo strip (via vt-proxy, 5-min cache) --- */
  function renderWalls() {
    var shelf = document.getElementById("homeWalls");
    if (!shelf) return;
    var VAULT = "https://coc-image-vault.vercel.app";
    var PROXY = "https://vt-proxy-xi.vercel.app/api/proxy?url=" + encodeURIComponent(VAULT + "/api/list");
    function cardHTML(f) {
      var thumb = VAULT + "/thumbs/640/" + encodeURIComponent(f.name) + ".webp";
      var nm = f.name.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ");
      return '<a class="wall-strip-card" href="/wallpapers" style="text-decoration:none;color:inherit" aria-label="4K wallpaper: ' + VT.esc(nm) + '">' +
        '<span class="thumb" style="display:block"><img src="' + VT.esc(thumb) + '" alt="4K anime wallpaper: ' + VT.esc(nm) + '" loading="lazy"></span></a>';
    }
    VT.fetchJSON(PROXY, { cacheKey: "walls", ttl: 5 * 60e3 }).then(function (r) {
      var files = ((r.data || {}).files || []).filter(function (f) { return (f.section || "main") === "main"; }).slice(0, 24);
      if (!files.length) { shelf.innerHTML = ""; return; }
      /* probe real dimensions and show landscape wallpapers in 16:9 cards */
      var found = [], settled = 0, done = false;
      function finish() {
        if (done) return;
        done = true;
        shelf.innerHTML = (found.length >= 4 ? found.slice(0, 10) : files.slice(0, 10)).map(cardHTML).join("");
      }
      files.forEach(function (f) {
        var im = new Image();
        im.onload = function () {
          if (im.naturalWidth >= im.naturalHeight) found.push(f);
          if (++settled >= files.length || found.length >= 10) finish();
        };
        im.onerror = function () { if (++settled >= files.length) finish(); };
        im.src = VAULT + "/thumbs/640/" + encodeURIComponent(f.name) + ".webp";
      });
      setTimeout(finish, 4000);
    }).catch(function () { shelf.innerHTML = '<p>Wallpaper gallery offline right now. <a href="/wallpapers">open the full gallery</a>.</p>'; });
  }

  /* --- Videos (secondary, last) --- */
  function renderVideos() {
    var count = document.getElementById("navVideoCount");
    if (count) count.textContent = (window.VIDEOS || []).length;

    var vids = (window.VIDEOS || []).filter(function (v) { return !v.isShort; }).slice(0, 6);
    var grid = document.getElementById("homeVideos");
    if (grid) {
      grid.innerHTML = vids.map(function (v) {
        return '<div class="media-card" data-yt="' + VT.esc(v.id) + '">' +
          '<div class="card-art"><img src="' + VT.esc(v.thumb) + '" alt="' + VT.esc(v.title) + '" loading="lazy" onerror="VT.thumbFail(this)"></div>' +
          '<div class="card-body"><h3>' + VT.esc(v.title) + "</h3>" +
          '<div class="card-meta">' + VT.esc([v.views, v.ago].filter(Boolean).join(" · ")) + "</div></div></div>";
      }).join("");
      bindCards(grid, "[data-yt]", function (e) { VT.Player.open(e.currentTarget.getAttribute("data-yt")); });
    }
    var shorts = (window.VIDEOS || []).filter(function (v) { return v.isShort; }).slice(0, 8);
    var shelf = document.getElementById("homeShorts");
    if (shelf) {
      shelf.innerHTML = shorts.map(function (v) {
        return '<div class="short-card" data-yt="' + VT.esc(v.id) + '">' +
          '<div class="thumb"><img src="' + VT.esc(v.thumb) + '" alt="' + VT.esc(v.title) + '" loading="lazy" onerror="VT.thumbFail(this)"></div>' +
          '<div class="info"><div class="title">' + VT.esc(v.title) + '</div><div class="short-meta">' + VT.esc([v.views, v.ago].filter(Boolean).join(" \u00b7 ")) + "</div></div></div>";
      }).join("");
      bindCards(shelf, "[data-yt]", function (e) { VT.Player.open(e.currentTarget.getAttribute("data-yt")); });
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    VT.initTheme(); VT.initNav("home"); VT.Player.init(); VT.initDialog();
    renderAnime();
    renderTop10();
    renderChars();
    renderArcs();
    renderNews();
    renderWalls();
    renderVideos();
    window.addEventListener("vt:videos", renderVideos);
    var top = document.getElementById("topSearch");
    if (top) top.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && top.value.trim()) location.href = "/characters?q=" + encodeURIComponent(top.value.trim());
    });
  });
})();
