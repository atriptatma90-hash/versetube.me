/* VerseTube shared shell: themes, toast, cache, live-data clients
   (AniList primary, Jikan backup, Fandom wikis), detail dialog, cards. */
var VT = (function () {
  "use strict";

  /* ---------- themes (DownloadVerse-style data-theme switch) ---------- */
  var THEMES = ["verse", "black", "white", "re"];
  function getTheme() {
    var m = /[?&]theme=([a-z]+)/.exec(location.search);
    if (m && THEMES.indexOf(m[1]) > -1) return m[1];
    try { return localStorage.getItem("vt-theme") || "re"; } catch (e) { return "re"; }
  }
  function setTheme(t) {
    if (THEMES.indexOf(t) < 0) t = "verse";
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem("vt-theme", t); } catch (e) {}
    var sel = document.getElementById("theme");
    if (sel) sel.value = t;
  }
  function initTheme() {
    setTheme(getTheme());
    var sel = document.getElementById("theme");
    if (sel) sel.addEventListener("change", function () { setTheme(sel.value); });
  }

  /* ---------- toast ---------- */
  var toastTimer = null;
  function toast(msg, ms) {
    var el = document.getElementById("toast");
    if (!el) return;
    var dur = ms || 4200;
    el.innerHTML = esc(msg) + '<span class="vt-toast-fill" style="animation-duration:' + dur + 'ms"></span>';
    el.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, dur);
  }

  /* ---------- cache (localStorage, TTL) ---------- */
  function cacheGet(key) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (o.exp && Date.now() > o.exp) { localStorage.removeItem(key); return null; }
      return o.val;
    } catch (e) { return null; }
  }
  function cacheSet(key, val, ttlMs) {
    try {
      localStorage.setItem(key, JSON.stringify({ val: val, exp: Date.now() + (ttlMs || 864e5) }));
    } catch (e) {}
  }
  function fetchJSON(url, opts) {
    opts = opts || {};
    var key = "vt:" + (opts.cacheKey || url);
    var ttl = opts.ttl == null ? 864e5 : opts.ttl;
    if (!opts.noCache) {
      var hit = cacheGet(key);
      if (hit) return Promise.resolve({ data: hit, cached: true });
    }
    loadStart();
    return fetch(url, opts.fetchOpts || {}).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (j) { cacheSet(key, j, ttl); return { data: j, cached: false }; })
      .then(function (v) { loadDone(); return v; }, function (e) { loadDone(); throw e; });
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  /* ---------- Fandom wikis (MediaWiki API, CORS via origin=*) ---------- */
  // wiki: "naruto" | "onepiece" -> https://<wiki>.fandom.com/api.php
  function fandom(wiki, params, cacheKey) {
    var q = Object.keys(params).map(function (k) {
      return encodeURIComponent(k) + "=" + encodeURIComponent(params[k]);
    }).join("&");
    var url = "https://" + wiki + ".fandom.com/api.php?origin=*&format=json&" + q;
    var key2 = cacheKey || ("fandom:" + wiki + ":" + q);
    return fetchJSON(url, { cacheKey: key2 }).catch(function () {
      var proxyUrl = "https://vt-proxy-xi.vercel.app/api/proxy?url=" + encodeURIComponent(
        "https://" + wiki + ".fandom.com/api.php?format=json&" + q);
      return fetchJSON(proxyUrl, { cacheKey: key2 + ":proxy", ttl: 3600e3 });
    });
  }
  function fandomSearch(wiki, term, limit) {
    return fandom(wiki, { action: "query", list: "search", srsearch: term, srlimit: limit || 8, srnamespace: 0 },
      "fandom-search:" + wiki + ":" + term).then(function (r) {
      var out = ((r.data.query || {}).search || []).map(function (s) { return s.title; });
      return { titles: out, cached: r.cached };
    });
  }
  function fandomImage(wiki, title, size) {
    return fandom(wiki, { action: "query", prop: "pageimages", titles: title, pithumbsize: size || 600 },
      "fandom-img:" + wiki + ":" + title).then(function (r) {
      var pages = (r.data.query || {}).pages || {};
      var k = Object.keys(pages)[0];
      var p = k ? pages[k] : null;
      var thumb = p && p.thumbnail ? p.thumbnail.source : null;
      var pageUrl = "https://" + wiki + ".fandom.com/wiki/" + encodeURIComponent(title.replace(/ /g, "_"));
      return { img: thumb, pageUrl: pageUrl, cached: r.cached };
    });
  }
  /* Strip wikitext to a readable plain-text summary (first ~3 paras). */
  function wikitextSummary(wikitext, maxChars) {
    var t = String(wikitext || "");
    t = t.replace(/<!--[\s\S]*?-->/g, "");
    // {{Nihongo|English|kanji|romaji}} holds the readable title: keep it.
    t = t.replace(/\{\{(?:[Nn]ihongo|[Tt]ranslation)\|([^}|{\n]+)[^}]*\}\}/g, "$1");
    // File/Image/Category links carry no article text: drop them whole.
    t = t.replace(/\[\[(File|Image|Category|Special|Help|Template):[^\]]*\]\]/gi, " ");
    // Strip remaining templates iteratively (infoboxes nest).
    var prev;
    do { prev = t; t = t.replace(/\{\{[^{}]*\}\}/g, " "); } while (t !== prev);
    t = t.replace(/__[A-Z]+__/g, " ");
    t = t.replace(/<ref[^>]*>[\s\S]*?<\/ref\s*>/gi, " ").replace(/<ref[^/]*\/>/gi, " ");
    t = t.replace(/<\/?[a-z][^>]*>/gi, " ");
    t = t.replace(/\[\^[^\]]*\]/g, " ");
    var lines = t.split("\n"), paras = [], cur = "";
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i].trim();
      if (/^==[^=]/.test(ln) && paras.length) break; // stop at first section
      if (!ln || ln.charAt(0) === "|" || ln.charAt(0) === "!" || ln.charAt(0) === "}"
          || /^\{\|/.test(ln) || /^\|\+/.test(ln)) continue;
      ln = ln.replace(/\[\[([^|\]]*\|)?([^\]]+)\]\]/g, "$2");
      ln = ln.replace(/'{2,5}/g, "");
      if (!ln) continue;
      cur += (cur ? " " : "") + ln;
      if (/[.!?]"?$/.test(ln) && cur.length > 120) { paras.push(cur); cur = ""; if (paras.length >= 3) break; }
    }
    if (cur && paras.length < 3) paras.push(cur);
    var out = paras.join("\n\n").replace(/[ \t]{2,}/g, " ").replace(/ — /g, ": ").replace(/—/g, ": ").trim();
    if (out.length > (maxChars || 1400)) out = out.slice(0, maxChars || 1400).replace(/\s+\S*$/, "") + "…";
    return out;
  }
  function fandomSummary(wiki, title, maxChars) {
    return fandom(wiki, { action: "parse", page: title, prop: "wikitext" },
      "fandom-wiki:" + wiki + ":" + title).then(function (r) {
      var wt = r.data.parse && r.data.parse.wikitext ? r.data.parse.wikitext["*"] : "";
      var pageUrl = "https://" + wiki + ".fandom.com/wiki/" + encodeURIComponent(title.replace(/ /g, "_"));
      var fm = String(wt).match(/\[\[(?:File|Image):([^\]\n|]+)/i);
      var firstImg = fm ? ("https://" + wiki + ".fandom.com/wiki/Special:FilePath/" +
        encodeURIComponent(fm[1].trim().replace(/ /g, "_")) + "?width=800") : null;
      return { text: wikitextSummary(wt, maxChars), pageUrl: pageUrl, img: firstImg, cached: r.cached };
    });
  }

  /* ---------- AniList (primary anime/character API, no key, CORS open) ---------- */
  function anilist(query, variables, cacheKey) {
    // AniList's gateway returns 404 on explicit JSON nulls in variables
    // (e.g. {s:"Naruto", id:null}): omitted nullable vars are fine, so strip them
    var vars = {};
    Object.keys(variables || {}).forEach(function (k) {
      if (variables[k] !== null && variables[k] !== undefined) vars[k] = variables[k];
    });
    var key = "vt:anilist:" + (cacheKey || (query + JSON.stringify(vars)));
    if (cacheKey !== null) {
      var hit = cacheGet(key);
      if (hit) return Promise.resolve({ data: hit, cached: true });
    }
    loadStart();
    return fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({ query: query, variables: vars })
    }).then(function (r) {
      if (!r.ok) throw new Error("AniList HTTP " + r.status);
      return r.json();
    }).then(function (j) {
      if (j.errors) throw new Error(j.errors[0].message);
      cacheSet(key, j.data, 7 * 864e5);
      return { data: j.data, cached: false };
    }).then(function (v) { loadDone(); return v; }, function (e) { loadDone(); throw e; });
  }
  var ANIME_Q = "query ($s: String, $id: Int) { Media(search: $s, id: $id, type: ANIME, sort: SEARCH_MATCH) {" +
    "id idMal title { romaji english } coverImage { extraLarge large } bannerImage averageScore meanScore popularity " +
    "episodes status format genres description(asHtml: false) siteUrl trailer { id site } externalLinks { url site } streamingEpisodes { site url } } }";
  function anilistAnime(search, id) {
    return anilist(ANIME_Q, { s: search || null, id: id || null }, "anime3:" + (id || String(search).toLowerCase())).then(function (r) {
      return { anime: r.data.Media, cached: r.cached };
    });
  }
  /* Browse any anime: trending / popular / search (one query, 18 per page). */
  var BROWSE_Q = "query ($sort: [MediaSort], $search: String) { Page(page: 1, perPage: 18) {" +
    "media(type: ANIME, sort: $sort, search: $search) {" +
    "id idMal title { romaji english } coverImage { extraLarge large } averageScore meanScore popularity seasonYear episodes format status genres description(asHtml: false) trailer { id site } externalLinks { url site } streamingEpisodes { site url } } } }";
  function anilistBrowse(opts) {
    opts = opts || {};
    var sort = opts.sort || ["TRENDING_DESC"];
    var key = "browse4:" + sort.join(",") + ":" + (opts.search || "").toLowerCase();
    return anilist(BROWSE_Q, { sort: sort, search: opts.search || null }, key).then(function (r) {
      return { list: ((r.data.Page || {}).media || []).filter(Boolean), cached: r.cached };
    });
  }
  /* Characters of a given anime (for the detail dialog). */
  var MEDIA_CHARS_Q = "query ($id: Int) { Media(id: $id) { characters(perPage: 14, sort: [ROLE, RELEVANCE]) {" +
    "edges { role node { id name { first middle last full userPreferred } image { large } description(asHtml: false) siteUrl " +
    "media(perPage: 2, type: ANIME) { nodes { title { romaji english } } } } } } } }";
  function anilistMediaCharacters(id) {
    return anilist(MEDIA_CHARS_Q, { id: id }, "mchars:" + id).then(function (r) {
      var edges = ((((r.data || {}).Media || {}).characters || {}).edges) || [];
      return { list: edges.map(function (e) { var n = e.node; n.role = e.role; return n; }), cached: r.cached };
    });
  }
  /* Search ANY character across all anime. */
  var CHAR_SEARCH_Q = "query ($q: String) { Page(page: 1, perPage: 24) {" +
    "characters(search: $q, sort: [FAVOURITES_DESC]) {" +
    "id name { first middle last full userPreferred native alternative } image { large } description(asHtml: false) gender age dateOfBirth { year month day } bloodType siteUrl " +
    "media(perPage: 3, type: ANIME) { nodes { title { romaji english } } } } } }";
  function anilistCharacterSearch(q) {
    return anilist(CHAR_SEARCH_Q, { q: q }, "charsearch:" + q.toLowerCase()).then(function (r) {
      var list = ((r.data.Page || {}).characters || []).filter(Boolean);
      list.forEach(function (c) {
        var m = c.media && c.media.nodes && c.media.nodes[0];
        c.series = m ? (m.title.romaji || m.title.english || "") : "";
      });
      return { list: list, cached: r.cached };
    });
  }
  var CHAR_Q = "query ($s: String) { Character(search: $s, sort: SEARCH_MATCH) {" +
    "id name { full native alternative } image { large } description(asHtml: false) gender age dateOfBirth { year month day } bloodType siteUrl } }";
  function anilistCharacter(search) {
    return anilist(CHAR_Q, { s: search }, "char:" + search.toLowerCase()).then(function (r) {
      return { character: r.data.Character, cached: r.cached };
    });
  }

  /* ---------- Jikan (backup; strict rate limit: 3/s) ---------- */
  var jikanQueue = Promise.resolve();
  function jikan(path, cacheKey, retries) {
    function run() {
      return fetchJSON("https://api.jikan.moe/v4" + path, { cacheKey: "jikan:" + (cacheKey || path), ttl: 7 * 864e5 })
        .catch(function (err) {
          if ((retries || 0) < 2 && /HTTP (429|504|500)/.test(String(err && err.message))) {
            return new Promise(function (res) { setTimeout(res, 1500 * ((retries || 0) + 1)); })
              .then(function () { return jikan(path, cacheKey, (retries || 0) + 1); });
          }
          throw err;
        });
    }
    jikanQueue = jikanQueue.then(function () { return new Promise(function (res) { setTimeout(res, 450); }); });
    return jikanQueue.then(run);
  }
  /* ---------- videos linked to a topic (matches the channel's own titles) ---------- */
  function relatedVideos(keys, limit, fallbackKeys) {
    function scoreFor(ks) {
      var ksl = (ks || []).map(function (k) { return String(k).toLowerCase(); });
      return (window.VIDEOS || []).map(function (v) {
        var t = (v.title || "").toLowerCase(), score = 0;
        ksl.forEach(function (k) { if (k && t.indexOf(k) > -1) score += k.length > 5 ? 2 : 1; });
        return { v: v, score: score };
      }).filter(function (x) { return x.score > 0; });
    }
    var scored = scoreFor(keys);
    if (!scored.length && fallbackKeys) scored = scoreFor(fallbackKeys);
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.slice(0, limit || 4).map(function (x) { return x.v; });
  }
  function miniVideoHTML(v) {
    return '<div class="mini-video" data-yt="' + esc(v.id) + '">' +
      '<img src="' + esc(v.thumb) + '" alt="' + esc(v.title) + '" loading="lazy" onerror="VT.thumbFail(this)">' +
      "<span>" + esc(v.title) + "</span></div>";
  }
  function bindMiniVideos(root) {
    (root || document).querySelectorAll(".mini-video[data-yt]").forEach(function (el) {
      el.addEventListener("click", function () {
        if (window.VTPlayer) window.VTPlayer.open(el.getAttribute("data-yt"));
      });
    });
  }

  /* Progressive art: the letter fallback stays visible until the live
     image actually loads (Fandom's CDN 403s hotlinks that send a
     Referer, so images load with no-referrer; failures keep the letter).
     The img is appended immediately (opacity 0 until .on) so the browser
     can lazy-load it only near the viewport instead of eagerly fetching
     every offscreen card image. A detached lazy Image would never load,
     which is why append must happen before src is set. */
  function setArt(container, url, alt) {
    if (!container || !url) return;
    var im = new Image();
    im.alt = alt || "";
    im.className = "vt-img";
    im.decoding = "async";
    var urgent = !!(container.closest && (container.closest("#detailArt") || container.closest(".quiz-imgwrap")));
    try { im.loading = urgent ? "eager" : "lazy"; } catch (e) {}
    try { im.fetchPriority = urgent ? "high" : "low"; } catch (e) {}
    try { im.referrerPolicy = "no-referrer"; } catch (e) {}
    im.addEventListener("load", function () {
      requestAnimationFrame(function () { requestAnimationFrame(function () { im.classList.add("on"); }); });
    });
    im.addEventListener("error", function () { im.remove(); });
    container.appendChild(im);
    im.src = url;
  }

  /* Thumbnail fallback: dead/removed YouTube IDs 404 on ytimg: swap to
     the site logo so cards never show a broken image. */
  function thumbFail(el) {
    if (!el || el.getAttribute("data-fallback") === "1") return;
    el.setAttribute("data-fallback", "1");
    el.onerror = null;
    el.src = "/logo.png";
  }

  /* ---------- tabbed detail dialog (DownloadVerse-style) ---------- */
  function openDetail(o) {
    // o: {eyebrow, title, sub, img, facts[[k,v]], tabs:[{id,label,html}], sourceUrl, sourceLabel, cached}
    var dlg = document.getElementById("detailDialog");
    if (!dlg) return;
    document.getElementById("detailEyebrow").textContent = o.eyebrow || "";
    document.getElementById("detailTitle").textContent = o.title || "";
    document.getElementById("detailSub").textContent = o.sub || "";
    var art = document.getElementById("detailArt");
    art.innerHTML = '<div class="letter-fallback">' + esc((o.title || "?").charAt(0)) + "</div>";
    if (o.img) setArt(art, o.img, o.title || "");
    var facts = document.getElementById("detailFacts");
    facts.innerHTML = (o.facts || []).map(function (f) {
      return '<div class="fact"><span>' + esc(f[0]) + "</span><strong>" + esc(f[1]) + "</strong></div>";
    }).join("");
    var tabBar = document.getElementById("detailTabs");
    var body = document.getElementById("detailBody");
    tabBar.innerHTML = "";
    (o.tabs || []).forEach(function (t, i) {
      var b = document.createElement("button");
      b.textContent = t.label;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", i === 0 ? "true" : "false");
      b._tabId = t.id;
      b._tabHTML = t.html; // mutable: async loaders can update via setTabHTML
      b.addEventListener("click", function () {
        tabBar.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-selected", "false"); });
        b.setAttribute("aria-selected", "true");
        body.innerHTML = b._tabHTML;
        bindMiniVideos(body);
      });
      tabBar.appendChild(b);
    });
    body.innerHTML = o.tabs && o.tabs.length ? o.tabs[0].html : "";
    bindMiniVideos(body);
    // delegation: character rows inside any tab -> shared character dialog
    body.onclick = function (e) {
      var el = e.target && e.target.closest ? e.target.closest("[data-charidx]") : null;
      if (!el) return;
      var list = VT._detailChars || [];
      var c = list[+el.getAttribute("data-charidx")];
      if (c && openCharacter) openCharacter(c);
    };
    var foot = document.getElementById("detailFoot");
    foot.innerHTML = (o.cached
      ? '<span class="badge cache">Saved snapshot</span>'
      : '<span class="badge live">Live</span>') +
      (o.sourceUrl ? ' <a href="' + esc(o.sourceUrl) + '" target="_blank" rel="noopener">' +
        esc(o.sourceLabel || "Read full article") + " ↗</a>" : "");
    if (typeof dlg.showModal === "function") dlg.showModal();
    else { dlg.setAttribute("open", ""); }
  }
  function initDialog() {
    var dlg = document.getElementById("detailDialog");
    if (!dlg) return;
    var close = document.getElementById("detailClose");
    if (close) close.addEventListener("click", function () { dlg.close ? dlg.close() : dlg.removeAttribute("open"); });
    dlg.addEventListener("click", function (e) {
      /* Backdrop clicks target the dialog itself; clicks on content inside
         (incl. keyboard-activated tabs, whose clientX/Y are 0) must not close. */
      if (e.target === dlg) dlg.close ? dlg.close() : dlg.removeAttribute("open");
    });
  }

  /* Turn AniList/Fandom description HTML or markdown into clean plain text:
     block tags -> newlines, drop spoiler markers (~!…!~), markdown links
     [text](url) -> text, __bold__ / _italic_ / '''…''' markers removed.
     Callers wrap the result in esc().replace(/\n/g, "<br>"). */
  function wikiText(html, maxChars) {
    var s = String(html || "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n");
    var d = document.createElement("div");
    d.innerHTML = s;
    var t = (d.textContent || "")
      .replace(/~!|!~/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/'''?/g, "")
      .replace(/__(.*?)__/g, "$1")
      .replace(/ — /g, ": ").replace(/—/g, ": ")
      .replace(/(^|[\s(])_([^_\n]+)_(?=[\s.,;:!?)]|$)/g, "$1$2")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n /g, "\n")
      .trim();
    var max = maxChars || 2000;
    if (t.length > max) t = t.slice(0, max).replace(/\s+\S*$/, "") + "…";
    return t;
  }

  /* Display name for a live AniList character. AniList stores given-name
     first, but some series use family-name first in English (One Piece
     "Monkey D. Luffy", Dragon Ball "Son Goku"): reorder for those. */
  function charName(c) {
    var n = (c && c.name) || {};
    var series = (c && c.series) || "";
    if (!series && c && c.media && c.media.nodes && c.media.nodes[0]) {
      series = c.media.nodes[0].title.english || c.media.nodes[0].title.romaji || "";
    }
    if (n.last && /one piece|dragon ball/i.test(series)) {
      return [n.last, n.middle, n.first].filter(Boolean).join(" ");
    }
    return n.userPreferred || n.full || [n.first, n.middle, n.last].filter(Boolean).join(" ");
  }

  /* ---------- Heroes-Wiki-style character file (infobox) ----------
     Style reference: hero.fandom.com infoboxes (Full Name / Aliases /
     Origin / Occupation / Powers & Skills / Hobby / Goals / Family /
     Allies / Enemies / Type). Data via MediaWiki API on hero/villains
     wikis when an exact page exists; otherwise an AniList-built file
     with the same presentation, so every popular anime character gets
     a file either way. */
  function splitTopLevel(s) {
    var parts = [], depth = 0, bdepth = 0, cur = "", i;
    for (i = 0; i < s.length; i++) {
      var two = s.substr(i, 2);
      if (two === "{{") { depth++; cur += two; i++; continue; }
      if (two === "}}") { depth--; cur += two; i++; continue; }
      if (two === "[[") { bdepth++; cur += two; i++; continue; }
      if (two === "]]") { bdepth--; cur += two; i++; continue; }
      if (s.charAt(i) === "|" && depth === 0 && bdepth === 0) { parts.push(cur); cur = ""; continue; }
      cur += s.charAt(i);
    }
    parts.push(cur);
    return parts;
  }
  function topLevelEq(s) {
    var depth = 0, bdepth = 0, i;
    for (i = 0; i < s.length; i++) {
      var two = s.substr(i, 2);
      if (two === "{{") { depth++; i++; continue; }
      if (two === "}}") { depth--; i++; continue; }
      if (two === "[[") { bdepth++; i++; continue; }
      if (two === "]]") { bdepth--; i++; continue; }
      if (s.charAt(i) === "=" && depth === 0 && bdepth === 0) return i;
    }
    return -1;
  }
  function cleanWikiField(s) {
    if (!s) return "";
    s = String(s).replace(/<gallery>[\s\S]*?<\/gallery>/gi, "");
    s = s.replace(/<br\s*\/?>/gi, "\n");
    var prev, guard = 0;
    do {
      prev = s;
      s = s.replace(/\{\{[^{}]*\}\}/g, function (m) {
        var parts = m.slice(2, -2).split("|");
        if (/^\s*scroll box\b/i.test(parts[0])) return " " + parts.slice(1).join("|") + " ";
        if (/^\s*w\b/i.test(parts[0])) return " " + (parts[1] || "") + " ";
        return " ";
      });
    } while (s !== prev && ++guard < 12);
    s = s.replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, " ");
    s = s.replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, "$1");
    s = s.replace(/\[\[([^\]]+)\]\]/g, "$1");
    s = s.replace(/<[^>]+>/g, " ");
    s = s.replace(/'{2,}/g, "");
    s = s.replace(/^\*\s*/gm, "• ");
    s = s.replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n").replace(/\n{2,}/g, "\n");
    return s.trim();
  }
  function parseWikiInfobox(wt) {
    var fields = {}, lead = "";
    var re = /\{\{([^{}|]+)/g, m, foundEnd = 0;
    while ((m = re.exec(wt))) {
      if (m[1].trim().toLowerCase().indexOf("infobox") < 0) continue;
      var depth = 0, i = m.index, end = -1;
      while (i < wt.length) {
        var two = wt.substr(i, 2);
        if (two === "{{") { depth++; i += 2; continue; }
        if (two === "}}") { depth--; i += 2; if (depth === 0) { end = i; break; } continue; }
        i++;
      }
      if (end < 0) break;
      foundEnd = end;
      splitTopLevel(wt.slice(m.index + 2, end - 2)).slice(1).forEach(function (p) {
        var eq = topLevelEq(p);
        if (eq < 0) return;
        var k = p.slice(0, eq).trim().toLowerCase();
        var v = cleanWikiField(p.slice(eq + 1));
        if (k && v && !fields[k]) fields[k] = v;
      });
      break;
    }
    lead = wikitextSummary(wt.slice(foundEnd), 1600);
    return { fields: fields, lead: lead };
  }
  function heroesCharacter(name, seriesHint) {
    function tryWiki(wiki) {
      return fandomSearch(wiki, name, 6).then(function (r) {
        var fold = function (t) {
          return String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
        };
        var norm = function (t) { return fold(t).replace(/\s*\(.*?\)\s*$/, "").replace(/\/.*$/, ""); };
        var seriesKey = seriesHint ? fold(seriesHint).split(/[\s:]+/).filter(Boolean)[0] : "";
        var title = null, bestScore = -1;
        (r.titles || []).forEach(function (t) {
          if (t.indexOf("/") >= 0 || norm(t) !== norm(name)) return;
          var paren = /\(([^)]+)\)\s*$/.exec(t);
          var score = 0;
          if (!paren) score = 3;
          else if (seriesKey && fold(paren[1]).indexOf(seriesKey) > -1) score = 2;
          else if (seriesKey) score = -1; /* disambiguated to another series: reject */
          else score = 1;
          if (score > bestScore) { bestScore = score; title = score < 0 ? null : t; }
        });
        if (!title) return null;
        return fandom(wiki, { action: "parse", page: title, prop: "wikitext", section: 0 },
          "hwparse:" + wiki + ":" + title).then(function (pr) {
          var wt = pr.data && pr.data.parse && pr.data.parse.wikitext && pr.data.parse.wikitext["*"];
          if (!wt) return null;
          var parsed = parseWikiInfobox(wt);
          if (!Object.keys(parsed.fields).length) return null;
          return {
            source: wiki, title: title, fields: parsed.fields, lead: parsed.lead,
            pageUrl: "https://" + wiki + ".fandom.com/wiki/" + encodeURIComponent(title.replace(/ /g, "_"))
          };
        });
      });
    }
    return tryWiki("hero").then(function (hw) { return hw || tryWiki("villains"); });
  }
  var HW_FIELD_MAP = [
    ["fullname", "Full Name"], ["full_name", "Full Name"], ["name", "Full Name"],
    ["alias", "Aliases"], ["aliases", "Aliases"],
    ["origin", "Origin"],
    ["occupation", "Occupation"],
    ["skills", "Powers & Skills"], ["powers", "Powers & Skills"], ["powers & skills", "Powers & Skills"],
    ["power", "Powers & Skills"], ["abilities", "Powers & Skills"],
    ["hobby", "Hobby"], ["hobbies", "Hobby"],
    ["goals", "Goals"],
    ["crimes", "Crimes"],
    ["family", "Family"],
    ["friends", "Allies"], ["allies", "Allies"],
    ["enemies", "Enemies"],
    ["type of hero", "Type"], ["type of villain", "Type"], ["type", "Type"]
  ];
  function hwRows(hw) {
    var rows = [], seen = {};
    HW_FIELD_MAP.forEach(function (pair) {
      var v = hw.fields[pair[0]];
      if (!v || seen[pair[1]]) return;
      seen[pair[1]] = true;
      if (v.length > 400) v = v.slice(0, 400).replace(/\s+\S*$/, "") + "…";
      rows.push([pair[1], v]);
    });
    return rows;
  }
  function charFileHTML(badge, note, rows) {
    return '<div class="hw-file"><div class="hw-file-head"><span class="badge purple">' + esc(badge) +
      '</span><span class="src-note">' + esc(note) + '</span></div><dl class="hw-grid">' +
      rows.map(function (r) {
        return '<div class="hw-row"><dt>' + esc(r[0]) + "</dt><dd>" +
          esc(r[1]).replace(/\n/g, "<br>") + "</dd></div>";
      }).join("") + "</dl></div>";
  }
  function hwTabHTML(hw) {
    var wikiName = hw.source === "villains" ? "Villains Wiki" : "Heroes Wiki";
    return charFileHTML(hw.source === "villains" ? "VILLAIN FILE" : "HERO FILE",
        hw.source + ".fandom.com", hwRows(hw)) +
      (hw.lead
        ? '<h4>About</h4><div class="wiki-text">' + esc(hw.lead).replace(/\n/g, "<br>") + "</div>"
        : "") +
      '<p class="src-note" style="margin-top:14px">File data from <a href="' + esc(hw.pageUrl) +
      '" target="_blank" rel="noopener">' + wikiName + "</a> (CC-BY-SA). Trimmed. Full file on the wiki.</p>";
  }
  function injectCharFile(opts) {
    var tabBar = document.getElementById("detailTabs");
    var body = document.getElementById("detailBody");
    var titleEl = document.getElementById("detailTitle");
    if (!tabBar || !body || !titleEl || titleEl.textContent !== opts.title) return;
    var fileHTML = charFileHTML(opts.badge, opts.note, opts.rows);
    var ovBtn = null;
    tabBar.querySelectorAll("button").forEach(function (b) { if (b._tabId === "ov") ovBtn = b; });
    if (!ovBtn && tabBar.querySelector("button")) ovBtn = tabBar.querySelector("button");
    /* Full hw file lives in its own tab; only the compact AniList fallback
       (no tab) is prepended to Overview so the bio stays readable. */
    if (ovBtn && !opts.tabHTML) {
      ovBtn._tabHTML = fileHTML + ovBtn._tabHTML;
      if (ovBtn.getAttribute("aria-selected") === "true") {
        body.innerHTML = ovBtn._tabHTML;
        bindMiniVideos(body);
      }
    }
    var typeRow = null;
    opts.rows.forEach(function (r) { if (r[0] === "Type") typeRow = r; });
    var factsEl = document.getElementById("detailFacts");
    if (typeRow && factsEl && factsEl.textContent.indexOf("Type") < 0) {
      factsEl.insertAdjacentHTML("beforeend",
        '<div class="fact"><span>Type</span><strong>' + esc(typeRow[1]) + "</strong></div>");
    }
    if (opts.tabLabel && opts.tabHTML && !tabBar.querySelector("button[data-charfile]")) {
      var b = document.createElement("button");
      b.textContent = opts.tabLabel;
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", "false");
      b.setAttribute("data-charfile", "1");
      b.addEventListener("click", function () {
        tabBar.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-selected", "false"); });
        b.setAttribute("aria-selected", "true");
        body.innerHTML = opts.tabHTML;
        bindMiniVideos(body);
        if (typeof placeGliders === "function") setTimeout(placeGliders, 0);
      });
      var vd = null;
      tabBar.querySelectorAll("button").forEach(function (x) {
        if (x.textContent.indexOf("Videos") === 0) vd = x;
      });
      if (vd) tabBar.insertBefore(b, vd); else tabBar.appendChild(b);
      if (typeof placeGliders === "function") setTimeout(placeGliders, 0);
    }
  }
  function aniFileRows(data) {
    var bio = data.bio || data.c || {};
    var nm = bio.name || {};
    var rows = [["Full Name", data.name]];
    if (nm.native) rows.push(["Native Name", nm.native]);
    if (nm.alternative && nm.alternative.length) {
      var al = nm.alternative.slice(0, 4).join(", ");
      if (nm.alternative.length > 4) al += " +" + (nm.alternative.length - 4) + " more";
      rows.push(["Aliases", al]);
    }
    var series = data.series || (data.c && data.c.series);
    if (!series && data.c && data.c.media && data.c.media.nodes && data.c.media.nodes[0]) {
      var mm = data.c.media.nodes[0];
      series = mm.title.english || mm.title.romaji || "";
    }
    if (series) rows.push(["Origin", series]);
    if (bio.age) rows.push(["Age", String(bio.age)]);
    if (bio.gender) rows.push(["Gender", bio.gender.charAt(0).toUpperCase() + bio.gender.slice(1).toLowerCase()]);
    if (bio.dateOfBirth && bio.dateOfBirth.month) {
      var MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      rows.push(["Birthday", MN[bio.dateOfBirth.month - 1] + (bio.dateOfBirth.day ? " " + bio.dateOfBirth.day : "")]);
    }
    if (bio.bloodType) rows.push(["Blood Type", bio.bloodType]);
    return rows;
  }
  function enrichCharacterFile(data) {
    if (!data || !data.name) return;
    heroesCharacter(data.name, data.series).then(function (hw) {
      if (hw) {
        injectCharFile({
          title: data.name,
          badge: hw.source === "villains" ? "VILLAIN FILE" : "HERO FILE",
          note: hw.source + ".fandom.com",
          rows: hwRows(hw),
          tabLabel: hw.source === "villains" ? "Villain File" : "Hero File",
          tabHTML: hwTabHTML(hw)
        });
      } else {
        injectCharFile({
          title: data.name, badge: "CHARACTER FILE", note: "AniList",
          rows: aniFileRows(data), tabLabel: null, tabHTML: null
        });
      }
    }).catch(function () {
      injectCharFile({
        title: data.name, badge: "CHARACTER FILE", note: "AniList",
        rows: aniFileRows(data), tabLabel: null, tabHTML: null
      });
    });
  }

  /* Shared character dialog for LIVE (AniList) characters: used by the
     anime detail's Characters tab and the characters page search results. */
  function openCharacter(c) {
    if (!c) return;
    var name = charName(c) || "?";
    var media = c.media && c.media.nodes && c.media.nodes[0];
    var series = c.series || (media && (media.title.english || media.title.romaji)) || "";
    var rel = relatedVideos([name].concat(c.keys || []), 4, series ? [series] : null);
    var desc = wikiText(c.description, 2400);
    openDetail({
      eyebrow: (series ? series.toUpperCase() + " · CHARACTER" : "CHARACTER"),
      title: name, sub: series, img: c.image && (c.image.large || c.image.medium),
      facts: [
        ["Series", series || "-"],
        ["Source", "AniList"],
        ["Videos", rel.length + " on VerseTube"]
      ],
      tabs: [
        { id: "ov", label: "Overview", html: '<div class="wiki-text">' + (desc ? esc(desc).replace(/\n/g, "<br>") : "No bio yet. Open the AniList page for details.") + "</div>" },
        { id: "vd", label: "Videos (" + rel.length + ")", html: rel.length ? rel.map(miniVideoHTML).join("") : "<p>No VerseTube video on this character yet.</p>" }
      ],
      sourceUrl: c.siteUrl, sourceLabel: "Open on AniList", cached: false
    });
    enrichCharacterFile({ name: name, series: series, bio: c, c: c });
  }

  /* ---------- shared video player overlay ---------- */
  var Player = {
    open: function (id) {
      id = String(id || "").trim();
      if (!id) return;
      var ov = document.getElementById("playerOverlay");
      var wrap = document.getElementById("playerWrap");
      var btn = document.getElementById("watchOnYt");
      if (!ov || !wrap) return;
      wrap.innerHTML = '<iframe src="https://www.youtube.com/embed/' + encodeURIComponent(id) +
        '?autoplay=1&rel=0" allow="autoplay; encrypted-media" allowfullscreen></iframe>';
      if (btn) btn.href = "https://www.youtube.com/watch?v=" + encodeURIComponent(id);
      ov.classList.add("show");
    },
    close: function () {
      var ov = document.getElementById("playerOverlay");
      var wrap = document.getElementById("playerWrap");
      if (ov) ov.classList.remove("show");
      if (wrap) wrap.innerHTML = "";
    },
    init: function () {
      var ov = document.getElementById("playerOverlay");
      if (!ov) return;
      var c = document.getElementById("playerClose");
      if (c) c.addEventListener("click", Player.close);
      ov.addEventListener("click", function (e) { if (e.target === ov) Player.close(); });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape") Player.close(); });
      window.VTPlayer = Player;
    }
  };

  /* ---------- winter vibe: pixel lights, snowfall, caps, gliders, reveals ---------- */
  var loadCount = 0, loadBarEl = null, loadHideTimer = null;
  function ensureLoadBar() {
    if (loadBarEl) return loadBarEl;
    loadBarEl = document.createElement("div");
    loadBarEl.className = "vt-loadbar";
    loadBarEl.innerHTML = "<i></i>";
    document.body.appendChild(loadBarEl);
    return loadBarEl;
  }
  function loadStart() {
    loadCount++;
    if (loadHideTimer) { clearTimeout(loadHideTimer); loadHideTimer = null; }
    ensureLoadBar().classList.add("on");
  }
  function loadDone() {
    loadCount = Math.max(0, loadCount - 1);
    if (!loadCount && loadBarEl) {
      loadHideTimer = setTimeout(function () { if (loadBarEl) loadBarEl.classList.remove("on"); }, 280);
    }
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function pxRects(cells) {
    return cells.map(function (c) { return "M" + c[0] + " " + c[1] + "h" + c[2] + "v" + c[3] + "h" + (-c[2]) + "z"; }).join("");
  }
  /* Pixel string lights: sagging square-pixel wire + teardrop bulbs that
     blink on slow random cycles (step-end, on ~18% of each cycle). */
  function lightsSVG(widthCss) {
    var rnd = mulberry32(20261225);
    var W = Math.max(228, Math.ceil(widthCss / 2));
    var SPACING = 15;
    var COLORS = [
      ["#ff3d57", "#ffb3bd"],
      ["#ffc93c", "#fff1b8"],
      ["#4fe07f", "#c8ffd9"],
      ["#45a8ff", "#c9e6ff"]
    ];
    var OUTER = [[0, 0], [7, 0], [0, 1], [7, 1], [0, 2], [7, 2], [1, 3], [6, 3], [2, 4], [5, 4], [3, 5], [4, 5]];
    var INNER = [
      [2, 0], [3, 0], [4, 0], [5, 0], [2, 1], [3, 1], [4, 1], [5, 1],
      [2, 2], [3, 2], [4, 2], [5, 2], [3, 3], [4, 3], [3, 4], [4, 4]
    ];
    var wire = [];
    for (var x = 0; x < W; x++) {
      var t = (x % 60) / 60;
      wire.push([x, 1 + Math.round(4 * Math.sin(Math.PI * t)), 1, 1]);
    }
    var out = '<svg width="' + widthCss + '" height="24" viewBox="0 0 ' + W + ' 12" preserveAspectRatio="none" shape-rendering="crispEdges" focusable="false" aria-hidden="true">';
    out += '<path fill="#35945e" d="' + pxRects(wire) + '"/>';
    var bi = 0;
    for (var bx = 4; bx < W - 8; bx += SPACING, bi++) {
      var pair = COLORS[bi % COLORS.length];
      var dur = (2.7 + rnd() * 2.9).toFixed(2);
      var delay = (rnd() * parseFloat(dur)).toFixed(2);
      var ty = 4 + (bi % 2);
      var outer = OUTER.map(function (c) { return [bx + c[0], ty + c[1], 1, 1]; });
      var inner = INNER.map(function (c) { return [bx + c[0], ty + c[1], 1, 1]; });
      var socket = [[bx + 3, ty - 1, 2, 1]];
      out += '<g class="bulb" style="--dur:' + dur + 's;--delay:-' + delay + 's">' +
        '<path fill="#20261f" d="' + pxRects(socket) + '"/>' +
        '<path fill="' + pair[0] + '" opacity="0.28" d="' + pxRects(outer) + '"/>' +
        '<path fill="' + pair[0] + '" d="' + pxRects(inner) + '"/>' +
        '<path fill="' + pair[1] + '" d="' + pxRects([[bx + 2, ty, 1, 1]]) + '"/></g>';
    }
    return out + "</svg>";
  }
  var lightsBuiltFor = 0;
  function buildLights() {
    var host = document.querySelector(".vt-lights");
    if (!host) return;
    var w = host.clientWidth || window.innerWidth || 456;
    if (lightsBuiltFor && Math.abs(w - lightsBuiltFor) < 4) return;
    lightsBuiltFor = w;
    host.innerHTML = lightsSVG(w);
  }
  /* Garland hangs under the topbar and snow sits on its top edge, both
     anchored to the topbar's page position (absolute in the document),
     so they scroll away with the page instead of sticking to screen. */
  function positionWinterChrome() {
    /* Garland lives inside the pill (desktop) or topbar (mobile) via CSS
       anchoring — just re-parent it to the visible host on layout changes. */
    var lights = document.querySelector(".vt-lights");
    if (!lights) return;
    var pill = document.querySelector(".pill-nav");
    var host = null;
    if (pill && pill.getBoundingClientRect().width > 0) host = pill;
    else host = document.querySelector(".topbar") || document.body;
    if (host && lights.parentNode !== host) {
      host.appendChild(lights);
      lightsBuiltFor = 0;
    }
  }
  /* Top chrome: hamburger + brand in the topbar, pill nav clone (desktop),
     mobile bottom-pill clone, hidden drawer sidebar with backdrop. */
  function initChrome() {
    var sidebar = document.querySelector(".sidebar");
    var topbar = document.querySelector(".topbar");
    if (!sidebar || !topbar) return;
    var burger = topbar.querySelector(".vt-burger");
    if (!burger) {
      burger = document.createElement("button");
      burger.type = "button";
      burger.className = "vt-burger";
      burger.setAttribute("aria-label", "Open menu");
      burger.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16" style="stroke:var(--accent)"/><path d="M4 12h16" stroke="#ffffff"/><path d="M4 17h11" stroke="#8b8b93"/></svg>';
      burger.addEventListener("click", function () { document.body.classList.toggle("side-open"); });
      topbar.insertBefore(burger, topbar.firstChild);
    }
    var brand = sidebar.querySelector(".brand");
    if (brand) topbar.insertBefore(brand, burger.nextSibling);
    var yt = topbar.querySelector(".yt-link");
    if (yt && !yt.querySelector("svg")) {
      yt.innerHTML = '<svg viewBox="0 0 34 24" aria-hidden="true"><rect width="34" height="24" rx="6" fill="#ff0033"/><path d="M14.5 7.4v9.2L22.5 12z" fill="#fff"/></svg>';
      yt.setAttribute("aria-label", "VerseTube on YouTube");
      yt.setAttribute("title", "VerseTube on YouTube");
    }
    var searchInp = document.getElementById("topSearch");
    if (searchInp && !topbar.querySelector(".kbd-hint")) {
      var kh = document.createElement("button");
      kh.type = "button";
      kh.className = "kbd-hint snowflake-btn";
      kh.textContent = "\u2744";
      kh.setAttribute("aria-label", "Toggle green / blue");
      kh.setAttribute("title", "Green / blue (Ctrl+\u2318+S focuses search)");
      kh.addEventListener("click", function () {
        var spinOn = true;
        try { spinOn = localStorage.getItem("vt-snowspin") !== "off"; } catch (e) {}
        if (spinOn) {
          kh.classList.remove("spin");
          void kh.offsetWidth;
          kh.classList.add("spin");
          setTimeout(function () { kh.classList.remove("spin"); }, 550);
        }
        if (document.body.classList.contains("re-blue")) setLayoutMode("re-green");
        else if (document.body.classList.contains("re-mode")) setLayoutMode("re-blue");
        else {
          var blue = !document.body.classList.contains("ice-blue");
          document.body.classList.toggle("ice-blue", blue);
          document.body.classList.toggle("ice-green", !blue);
          try { localStorage.setItem("vt-ice", blue ? "blue" : "green"); } catch (e) {}
          toast(blue ? "Ice blue" : "Ice green");
        }
      });
      searchInp.parentNode.insertBefore(kh, searchInp.nextSibling);
    }
    var actionsEl = topbar.querySelector(".topbar-actions");
    if (actionsEl && !actionsEl.querySelector(".vt-about-btn")) {
      var msb = document.createElement("button");
      msb.type = "button";
      msb.className = "mobile-search-btn";
      msb.setAttribute("aria-label", "Search");
      msb.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
      msb.addEventListener("click", function () {
        var open = document.body.classList.toggle("search-open");
        if (open) { var inp2 = document.getElementById("topSearch"); if (inp2) setTimeout(function () { inp2.focus(); }, 60); }
      });
      actionsEl.insertBefore(msb, yt);
      var rb = document.createElement("button");
      rb.type = "button";
      rb.className = "re-mode-toggle topbar-btn";
      rb.textContent = "THEME";
      rb.setAttribute("aria-pressed", document.body.classList.contains("re-mode") ? "true" : "false");
      rb.setAttribute("aria-label", "Switch layout");
      rb.setAttribute("title", "Switch theme");
      rb.addEventListener("click", cycleLayout);
      actionsEl.insertBefore(rb, yt);
      var ct = document.createElement("button");
      ct.type = "button";
      ct.className = "re-color-toggle";
      ct.setAttribute("aria-label", "Toggle green / blue");
      ct.setAttribute("title", "Green / blue");
      ct.innerHTML = '<span class="dot-g"></span><span class="dot-b"></span>';
      ct.addEventListener("click", function () {
        setLayoutMode(document.body.classList.contains("re-blue") ? "re-green" : "re-blue");
      });
      actionsEl.insertBefore(ct, rb);
    }
    if (!sidebar.querySelector(".vt-side-close")) {
      var close = document.createElement("button");
      close.type = "button";
      close.className = "vt-side-close";
      close.textContent = "\u00d7";
      close.setAttribute("aria-label", "Close menu");
      close.addEventListener("click", function () { document.body.classList.remove("side-open"); });
      sidebar.insertBefore(close, sidebar.firstChild);
    }
    if (!document.querySelector(".vt-side-backdrop")) {
      var bd = document.createElement("div");
      bd.className = "vt-side-backdrop";
      bd.addEventListener("click", function () { document.body.classList.remove("side-open"); });
      document.body.appendChild(bd);
    }
    sidebar.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest(".nav-button")) document.body.classList.remove("side-open");
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") document.body.classList.remove("side-open");
    });
    var srcNav = sidebar.querySelector(".navigation");
    if (srcNav && !document.querySelector(".pill-nav")) {
      var pill = document.createElement("nav");
      pill.className = "navigation pill-nav";
      pill.setAttribute("aria-label", "Primary");
      srcNav.querySelectorAll(".nav-button").forEach(function (a) { pill.appendChild(a.cloneNode(true)); });
      var div = document.createElement("span");
      div.className = "pill-div";
      pill.appendChild(div);
      var sBtn = document.createElement("button");
      sBtn.type = "button";
      sBtn.className = "pill-iconbtn";
      sBtn.setAttribute("aria-label", "Search");
      sBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>';
      sBtn.addEventListener("click", function () {
        var open = document.body.classList.toggle("search-open");
        if (open) { var inp = document.getElementById("topSearch"); if (inp) setTimeout(function () { inp.focus(); }, 60); }
      });
      pill.appendChild(sBtn);
      var tBtn = document.createElement("button");
      tBtn.type = "button";
      tBtn.className = "pill-iconbtn";
      tBtn.setAttribute("aria-label", "Change theme");
      tBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M4.8 4.8l2.1 2.1M17.1 17.1l2.1 2.1M19.2 4.8l-2.1 2.1M6.9 17.1l-2.1 2.1"/></svg>';
      tBtn.addEventListener("click", function () {
        var order = ["verse", "black", "white", "re"];
        var next = order[(order.indexOf(getTheme()) + 1) % order.length];
        setTheme(next);
        toast("Theme: " + next.charAt(0).toUpperCase() + next.slice(1));
      });
      pill.appendChild(tBtn);
      var actions = topbar.querySelector(".topbar-actions");
      if (actions) topbar.insertBefore(pill, actions); else topbar.appendChild(pill);
    }
    if (srcNav && !document.querySelector(".mobile-pill-nav")) {
      var mp = document.createElement("nav");
      mp.className = "navigation mobile-pill-nav";
      mp.setAttribute("aria-label", "Primary");
      srcNav.querySelectorAll(".nav-button").forEach(function (a) { mp.appendChild(a.cloneNode(true)); });
      document.body.appendChild(mp);
    }
    /* Theme cycle button for widths where the pill (and its sun button) is hidden. */
    var topActions = topbar.querySelector(".topbar-actions");
    if (topActions && !topActions.querySelector(".theme-cycle-btn")) {
      var cyc = document.createElement("button");
      cyc.type = "button";
      cyc.className = "theme-cycle-btn";
      cyc.setAttribute("aria-label", "Change theme");
      cyc.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M4.8 4.8l2.1 2.1M17.1 17.1l2.1 2.1M19.2 4.8l2.1 2.1M6.9 17.1l2.1 2.1"/></svg>';
      cyc.addEventListener("click", function () {
        var order = ["verse", "black", "white", "re"];
        var next = order[(order.indexOf(getTheme()) + 1) % order.length];
        setTheme(next);
        toast("Theme: " + next.charAt(0).toUpperCase() + next.slice(1));
      });
      var ytEl = topActions.querySelector(".yt-link");
      if (ytEl) topActions.insertBefore(cyc, ytEl); else topActions.appendChild(cyc);
    }
  }
  function snowCapSVG() {
    var cells = [];
    for (var x = 0; x < 320; x += 2) {
      var u = x / 320;
      var env = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0.02, u))), 0.4);
      var g1 = Math.exp(-Math.pow(u - 0.24, 2) / 0.0098);
      var g2 = Math.exp(-Math.pow(u - 0.58, 2) / 0.005);
      var g3 = Math.exp(-Math.pow(u - 0.83, 2) / 0.0072);
      var jit = ((Math.sin(x * 12.9898) * 43758.5453) % 1 + 1) % 1;
      var h = Math.round(2 + env * (1.5 + 7 * g1 + 4 * g2 + 5.5 * g3 + jit * 1.6));
      if (h > 11) h = 11;
      cells.push([x, 12 - h, 2, h]);
    }
    return '<svg viewBox="0 0 320 12" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="' + pxRects(cells) + '"/></svg>';
  }
  function initSnowfall() {
    var wrap = document.createElement("div");
    wrap.className = "vt-snowfall";
    wrap.setAttribute("aria-hidden", "true");
    var cv = document.createElement("canvas");
    wrap.appendChild(cv);
    document.body.appendChild(wrap);
    var reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var flakes = [], raf = null, lastT = 0;
    var STAR_CELLS = [
      [0, -4], [0, -3], [0, -2], [0, 2], [0, 3], [0, 4],
      [-4, 0], [-3, 0], [3, 0], [4, 0],
      [-3, -3], [-2, -2], [2, -2], [3, -3], [-3, 3], [-2, 2], [2, 2], [3, 3],
      [-1, -1], [1, -1], [-1, 1], [1, 1],
      [0, -1], [0, 1], [-1, 0], [1, 0], [0, 0]
    ];
    function resize() {
      var W = window.innerWidth, H = window.innerHeight;
      cv.width = Math.max(2, Math.ceil(W / 2));
      cv.height = Math.max(2, Math.ceil(H / 2));
      cv.style.width = W + "px";
      cv.style.height = H + "px";
      var count = Math.max(28, Math.min(85, Math.round(W * H / 17000)));
      var ALPHAS = [0.75, 0.9, 1];
      flakes = [];
      for (var i = 0; i < count; i++) {
        var isStar = Math.random() < 0.07;
        var sz = isStar ? 1 : (Math.random() < 0.65 ? 1 : 2);
        flakes.push({
          x: Math.random() * cv.width, y: Math.random() * cv.height,
          s: sz,
          v: isStar ? 0.18 + Math.random() * 0.18
            : (sz === 1 ? 0.12 + Math.random() * 0.2 : 0.25 + Math.random() * 0.28),
          ph: Math.random() * 6.283, sw: (0.08 + Math.random() * 0.3) * (isStar ? 1.8 : 1),
          a: ALPHAS[Math.floor(Math.random() * ALPHAS.length)],
          star: isStar
        });
      }
    }
    function draw() {
      var ctx = cv.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, cv.width, cv.height);
      var light = document.documentElement.getAttribute("data-theme") === "white";
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        ctx.fillStyle = light ? "rgba(143,180,232," + f.a + ")" : "rgba(255,255,255," + f.a + ")";
        if (f.star) {
          for (var j = 0; j < STAR_CELLS.length; j++) {
            var c = STAR_CELLS[j];
            ctx.fillRect(Math.round(f.x) + c[0] * f.s, Math.round(f.y) + c[1] * f.s, f.s, f.s);
          }
        } else {
          ctx.fillRect(Math.round(f.x), Math.round(f.y), f.s, f.s);
        }
      }
    }
    function tick(t) {
      var dt = Math.min(50, (t - lastT) || 16.7) / 16.7;
      lastT = t;
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.y += f.v * dt;
        f.ph += 0.01 * dt;
        f.x += Math.sin(f.ph) * f.sw * dt;
        if (f.y > cv.height) { f.y = -2; f.x = Math.random() * cv.width; }
        if (f.x < 0) f.x += cv.width;
        if (f.x > cv.width) f.x -= cv.width;
      }
      draw();
      if (!document.hidden && !reduced) raf = requestAnimationFrame(tick);
      else raf = null;
    }
    resize();
    draw();
    if (!reduced) {
      raf = requestAnimationFrame(tick);
      document.addEventListener("visibilitychange", function () {
        if (document.hidden) { if (raf) cancelAnimationFrame(raf); raf = null; }
        else if (!raf) { lastT = 0; raf = requestAnimationFrame(tick); }
      });
    }
    var rto = null;
    window.addEventListener("resize", function () {
      clearTimeout(rto);
      rto = setTimeout(function () { resize(); draw(); }, 180);
    });
  }
  function initSanta() {
    var brand = document.querySelector(".brand");
    if (!brand) return;
    var img = brand.querySelector("img");
    if (!img || brand.querySelector(".vt-santa-hat")) return;
    var mark = document.createElement("span");
    mark.className = "brand-mark";
    img.parentNode.insertBefore(mark, img);
    mark.appendChild(img);
    var HAT = [
      ".....KKK.......",
      "....KRRRK......",
      "...KRRRRRKK....",
      "..KRRRRRRKKK...",
      "..KDRRRK..KWWK.",
      ".KDRRRRK..KWWWK",
      ".KDRRRRRK..KWWK",
      ".KRRRRRRK...KK.",
      "KWWWWWWWWWWK...",
      "KWWWWWWWWWWWK..",
      "KBBBBBBBBBBBK.."
    ];
    var byHat = { R: [], D: [], W: [], K: [], B: [] };
    HAT.forEach(function (row, ry) {
      for (var cx = 0; cx < row.length; cx++) {
        var ch = row.charAt(cx);
        if (byHat[ch]) byHat[ch].push([cx, ry, 1, 1]);
      }
    });
    mark.insertAdjacentHTML("beforeend",
      '<svg class="vt-santa-hat" viewBox="0 0 15 11" aria-hidden="true">' +
      '<path fill="#1a1424" d="' + pxRects(byHat.K) + '"/>' +
      '<path fill="#e8384f" d="' + pxRects(byHat.R) + '"/>' +
      '<path fill="#a3203a" d="' + pxRects(byHat.D) + '"/>' +
      '<path fill="#ffffff" d="' + pxRects(byHat.W) + '"/>' +
      '<path fill="#bcd4ee" d="' + pxRects(byHat.B) + '"/></svg>');
  }
  function ensureGlider(container, cls) {
    var g = container.querySelector(":scope > .vt-glider");
    if (!g) {
      g = document.createElement("span");
      g.className = "vt-glider " + cls;
      container.insertBefore(g, container.firstChild);
    }
    return g;
  }
  function placeGlider(container, target, cls, underline) {
    var g = ensureGlider(container, cls);
    container.classList.add("has-glider");
    var first = !g._placed;
    if (first) g.style.transition = "none";
    g.style.opacity = "1";
    g.style.width = target.offsetWidth + "px";
    if (underline) {
      g.style.transform = "translateX(" + target.offsetLeft + "px)";
    } else {
      g.style.height = target.offsetHeight + "px";
      g.style.transform = "translate(" + target.offsetLeft + "px," + target.offsetTop + "px)";
    }
    if (first) { void g.offsetWidth; g.style.transition = ""; g._placed = true; }
  }
  function placeGliders() {
    document.querySelectorAll(".navigation,.filter-tabs,.detail-tabs").forEach(function (c) {
      var target = null, cls = "", underline = false;
      if (c.classList.contains("navigation")) { target = c.querySelector(".nav-button.active"); cls = "vt-nav-glider"; }
      else if (c.classList.contains("detail-tabs")) { target = c.querySelector('button[aria-selected="true"]'); cls = "vt-underline-glider"; underline = true; }
      else {
        target = c.querySelector("button.active");
        if (target && c.querySelectorAll("button").length < 2) target = null;
        cls = "vt-tab-glider";
      }
      if (target && target.getBoundingClientRect().width) placeGlider(c, target, cls, underline);
      else { var g = c.querySelector(":scope > .vt-glider"); if (g) g.style.opacity = "0"; }
    });
  }
  var revealIO = null;
  function observeReveals(root) {
    if (!("IntersectionObserver" in window)) return;
    if (!revealIO) {
      revealIO = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          var el = en.target;
          revealIO.unobserve(el);
          el.classList.add("in");
          setTimeout(function () {
            el.classList.remove("rev"); el.classList.remove("in"); el.style.transitionDelay = "";
          }, 700);
        });
      }, { threshold: 0.06, rootMargin: "0px 0px -40px 0px" });
    }
    (root || document).querySelectorAll(".media-card:not([data-rev]),.short-card:not([data-rev]),.wall-card:not([data-rev]),.section-top:not([data-rev])").forEach(function (el, i) {
      el.setAttribute("data-rev", "1");
      el.classList.add("rev");
      el.style.transitionDelay = ((i % 6) * 45) + "ms";
      revealIO.observe(el);
    });
    /* Safety: reveal anything already in view if IO never fires (headless, print, odd webviews). */
    setTimeout(function () {
      (root || document).querySelectorAll(".media-card.rev,.short-card.rev,.wall-card.rev,.section-top.rev").forEach(function (el) {
        var r = el.getBoundingClientRect();
        if (r.top < window.innerHeight && r.bottom > 0) {
          el.classList.add("in");
          setTimeout(function () { el.classList.remove("rev"); el.classList.remove("in"); el.style.transitionDelay = ""; }, 750);
        }
      });
    }, 1500);
  }
  function initDragScroll() {
    var shelf = null, startX = 0, startY = 0, startL = 0, moved = false;
    document.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "mouse") return;
      var s = e.target.closest ? e.target.closest(".shorts-shelf,#homeAnime,#homeChars,#homeArcs,#homeVideos,#homeTop10") : null;
      if (!s) return;
      shelf = s; startX = e.clientX; startY = e.clientY; startL = s.scrollLeft; moved = false;
    });
    document.addEventListener("pointermove", function (e) {
      if (!shelf) return;
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;
      if (!moved && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 6) { shelf = null; return; }
      if (Math.abs(dx) > 6) moved = true;
      if (moved) shelf.scrollLeft = startL - dx;
    });
    function endDrag() {
      if (shelf && moved) {
        var s = shelf;
        s.setAttribute("data-dragged", "1");
        setTimeout(function () { s.removeAttribute("data-dragged"); }, 80);
      }
      shelf = null;
    }
    document.addEventListener("pointerup", endDrag);
    document.addEventListener("pointercancel", endDrag);
    document.addEventListener("click", function (e) {
      var s = e.target.closest ? e.target.closest("[data-dragged]") : null;
      if (s) { e.preventDefault(); e.stopPropagation(); }
    }, true);
  }
  function initDetailSwipe() {
    var body = document.getElementById("detailBody");
    var dlg = document.getElementById("detailDialog");
    if (!body || !dlg) return;
    var sx = 0, sy = 0;
    body.addEventListener("touchstart", function (e) {
      var t = e.changedTouches[0]; sx = t.clientX; sy = t.clientY;
    }, { passive: true });
    body.addEventListener("touchend", function (e) {
      var t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (Math.abs(dx) < 60 || Math.abs(dy) > 45) return;
      var btns = dlg.querySelectorAll(".detail-tabs button");
      if (btns.length < 2) return;
      var idx = 0;
      btns.forEach(function (b, i) { if (b.getAttribute("aria-selected") === "true") idx = i; });
      var next = btns[(idx + (dx < 0 ? 1 : -1) + btns.length) % btns.length];
      if (next) next.click();
    }, { passive: true });
  }
  function initImgFade() {
    document.addEventListener("load", function (e) {
      var t = e.target;
      if (t && t.tagName === "IMG") t.classList.add("on");
    }, true);
    document.querySelectorAll("img").forEach(function (im) {
      if (im.complete && im.naturalWidth) im.classList.add("on");
    });
  }
  function initShelfButtons() {
    document.querySelectorAll(".shorts-shelf,#homeAnime,#homeChars,#homeArcs,#homeVideos,#homeTop10").forEach(function (shelf) {
      if (!shelf.parentNode || shelf.parentNode.classList.contains("shelf-wrap")) return;
      var wrap = document.createElement("div");
      wrap.className = "shelf-wrap";
      shelf.parentNode.insertBefore(wrap, shelf);
      wrap.appendChild(shelf);
      var btns = {};
      [["prev", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4.5L8 12l6.5 7.5"/></svg>'], ["next", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 4.5L16 12l-6.5 7.5"/></svg>']].forEach(function (pair) {
        var dir = pair[0];
        var b = document.createElement("button");
        b.type = "button";
        b.className = "shelf-btn " + dir;
        b.innerHTML = pair[1];
        b.setAttribute("aria-label", dir === "prev" ? "Scroll left" : "Scroll right");
        b.addEventListener("click", function () {
          shelf.scrollBy({ left: (dir === "prev" ? -1 : 1) * shelf.clientWidth * 0.8, behavior: "smooth" });
        });
        wrap.appendChild(b);
        btns[dir] = b;
      });
      function upd() {
        if (btns.prev) btns.prev.classList.toggle("off", shelf.scrollLeft < 10);
        if (btns.next) btns.next.classList.toggle("off", shelf.scrollLeft + shelf.clientWidth >= shelf.scrollWidth - 10);
      }
      shelf.addEventListener("scroll", upd, { passive: true });
      window.addEventListener("load", upd);
      setTimeout(upd, 300);
      setTimeout(upd, 1500);
      upd();
    });
  }
  function initScrollTop() {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "vt-totop";
    b.textContent = "\u2191";
    b.setAttribute("aria-label", "Back to top");
    b.addEventListener("click", function () {
      var reduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    });
    document.body.appendChild(b);
    window.addEventListener("scroll", function () {
      b.classList.toggle("show", (window.scrollY || 0) > 600);
    }, { passive: true });
  }
  function openAbout() {
    openDetail({
      eyebrow: "ABOUT", title: "About VerseTube", sub: "Anime wiki \u00b7 lore \u00b7 4K wallpapers",
      img: "/logo.png",
      facts: [["Data", "AniList \u00b7 MyAnimeList"], ["Wiki summaries", "Naruto \u00b7 One Piece (CC-BY-SA)"], ["Wallpapers", "4KWallVerse"], ["Tools", "Watch Order \u00b7 Sequel Locator \u00b7 Quiz"]],
      tabs: [{ id: "ov", label: "About", html:
        '<div class="wiki-text"><p class="about-lead">VerseTube is a free anime wiki for checking scores and finding what to watch next.</p>' +
        '<ul class="about-list">' +
        '<li><strong><a href="/anime">Browse every anime</a></strong> with live scores, episode counts, genres, and synopses.</li>' +
        '<li><strong><a href="/characters">Search any character</a></strong> across all series and open a full character file.</li>' +
        '<li><strong><a href="/stories">Read story arc summaries</a></strong> from the Naruto and One Piece wikis.</li>' +
        '<li><strong><a href="/wallpapers">Download free 4K wallpapers</a></strong> for phones and desktops in portrait and landscape.</li>' +
        '<li><strong><a href="/videos">Watch VerseTube videos</a></strong> and shorts from the channel feed.</li>' +
        '<li>Use <strong>Watch Order</strong> to sort a franchise by air date.</li>' +
        '<li>Use <strong>Sequel Locator</strong> to find related titles you have not added yet.</li>' +
        '<li>Play the <strong>Anime Quiz</strong> to test how well you know characters and series.</li>' +
        "</ul>" +
        '<p class="src-note" style="margin-top:14px">Data sources:</p>' +
        '<ul class="about-list about-sources">' +
        '<li>Anime data comes from <a href="https://anilist.co" target="_blank" rel="noopener">AniList</a> and <a href="https://myanimelist.net" target="_blank" rel="noopener">MyAnimeList</a> via Jikan. Results are cached for hours. Saved snapshots appear if an API is unavailable.</li>' +
        '<li>Wiki summaries come from <a href="https://naruto.fandom.com" target="_blank" rel="noopener">Naruto Wiki</a> and <a href="https://onepiece.fandom.com" target="_blank" rel="noopener">One Piece Wiki</a> under CC-BY-SA. Text is trimmed and links to the full articles are included.</li>' +
        '<li>Wallpapers come from <a href="https://4kwallverse.vercel.app" target="_blank" rel="noopener">4KWallVerse</a>. Download links are signed fresh on every visit.</li>' +
        "</ul></div>"
      }],
      sourceUrl: "https://anilist.co", sourceLabel: "AniList", cached: false
    });
  }
  function setLayoutMode(mode, silent) {
    var on = mode !== "std";
    document.body.classList.toggle("re-mode", on);
    document.body.classList.toggle("re-green", mode === "re-green");
    document.body.classList.toggle("re-blue", mode === "re-blue");
    try { localStorage.setItem("vt-layout", mode); } catch (e) {}
    document.querySelectorAll(".re-mode-toggle").forEach(function (b) { b.setAttribute("aria-pressed", on ? "true" : "false"); });
    var brandEl = document.querySelector(".brand");
    if (brandEl) {
      var spans = brandEl.querySelectorAll(":scope > span");
      for (var i = 0; i < spans.length; i++) {
        if (!spans[i].classList.contains("brand-mark")) {
          spans[i].innerHTML = on
            ? '<span class="vr-logo-re">Verse</span><span class="vr-logo-tube">Tube</span>'
            : '<span class="vr-logo-re">Verse</span><span class="vr-logo-tube">Tube</span>';
          break;
        }
      }
    }
    if (on) initReMode();
    setTimeout(function () { placeGliders(); positionWinterChrome(); buildLights(); }, 60);
    if (!silent) toast(mode === "re-blue" ? "Cool layout (blue)" : mode === "re-green" ? "Cool layout (green)" : "Default layout");
  }
  function setReMode(on, silent) { setLayoutMode(on ? "re-green" : "std", silent); }
  function cycleLayout() {
    /* THEME toggles Default (std) <-> Cool only; green/blue is the
       separate dots toggle inside Cool mode. */
    setLayoutMode(document.body.classList.contains("re-mode") ? "std" : "re-green");
  }
  function syncRailActive() {
    var act = document.querySelector(".pill-nav .nav-button.active, .sidebar .nav-button.active");
    document.querySelectorAll(".re-rail .rail-btn[data-page]").forEach(function (b) {
      if (act) b.classList.toggle("active", b.getAttribute("data-page") === act.getAttribute("data-page"));
    });
  }
  function initReMode() {
    if (document.querySelector(".re-rail")) return;
    var sidebar = document.querySelector(".sidebar");
    var rail = document.createElement("nav");
    rail.className = "re-rail";
    rail.setAttribute("aria-label", "Quick navigation");
    if (sidebar) {
      sidebar.querySelectorAll(".nav-button").forEach(function (a) {
        var b = a.cloneNode(true);
        b.className = "rail-btn";
        b.removeAttribute("id");
        rail.appendChild(b);
      });
    }
    var sp = document.createElement("div");
    sp.className = "rail-sp";
    rail.appendChild(sp);
    var tBtn = document.createElement("button");
    tBtn.type = "button";
    tBtn.className = "rail-btn re-mode-toggle";
    tBtn.setAttribute("aria-label", "Back to VerseTube layout");
    tBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9.5 4v16"/></svg>';
    tBtn.addEventListener("click", function () { setReMode(false); });
    rail.appendChild(tBtn);
    document.body.appendChild(rail);
    syncRailActive();
    var trend = document.createElement("aside");
    trend.className = "re-trend";
    trend.setAttribute("aria-label", "Top trending anime");
    trend.innerHTML = '<div class="re-trend-head"><h3>Top Trending</h3><div class="re-tabs" role="tablist"><button type="button" class="re-tab on" data-sort="TRENDING_DESC">DAY</button><button type="button" class="re-tab" data-sort="POPULARITY_DESC">WEEK</button><button type="button" class="re-tab" data-sort="SCORE_DESC">MONTH</button></div></div><ol class="re-trend-list"><li class="re-trend-load">Loading\u2026</li></ol>';
    document.body.appendChild(trend);
    function loadTrend(sort) {
      var list = trend.querySelector(".re-trend-list");
      list.innerHTML = '<li class="re-trend-load">Loading\u2026</li>';
      anilistBrowse({ sort: [sort] }).then(function (r) {
        var items = (r.list || []).slice(0, 5);
        list.innerHTML = items.length ? items.map(function (a, i) {
          var t = a.title ? (a.title.english || a.title.romaji || "") : "";
          var sc = a.averageScore ? "\u2605 " + (a.averageScore / 10).toFixed(1) : "";
          var meta = [a.format ? a.format.replace(/_/g, " ") : "", a.episodes ? a.episodes + " ep" : ""].filter(Boolean).join(" \u00b7 ");
          var cover = a.coverImage && (a.coverImage.extraLarge || a.coverImage.large);
          var thumb = cover
            ? '<span class="re-trend-thumb"><img src="' + esc(cover) + '" alt="" loading="lazy" onerror="this.remove()"></span>'
            : '<span class="re-trend-thumb re-trend-thumb-empty">' + esc(String(t).charAt(0) || "?") + "</span>";
          return '<li><a class="re-trend-item" href="/anime?s=' + a.id + '"><span class="re-rank">' + (i + 1) + '</span><span class="re-trend-txt"><h4>' + esc(t) + '</h4><div class="re-meta">' + esc(sc) + (sc && meta ? " " : "") + "<span>" + esc(meta) + "</span></div></span>" +
            thumb + "</a></li>";
        }).join("") : '<li class="re-trend-load">No data right now.</li>';
      }).catch(function () { list.innerHTML = '<li class="re-trend-load">Trending unavailable.</li>'; });
    }
    trend.querySelectorAll(".re-tab").forEach(function (b) {
      b.addEventListener("click", function () {
        trend.querySelectorAll(".re-tab").forEach(function (x) { x.classList.toggle("on", x === b); });
        loadTrend(b.getAttribute("data-sort"));
      });
    });
    loadTrend("TRENDING_DESC");
  }
  /* ---- anime news feeds (RSS via owned vt-proxy, cached, auto-refresh) ---- */
  var NEWS_FEEDS = [
    { id: "ann", name: "Anime News Network", short: "ANN", url: "https://www.animenewsnetwork.com/all/rss.xml?category=news" },
    { id: "ac", name: "Anime Corner", short: "AC", url: "https://animecorner.me/feed/" },
    { id: "mal", name: "MyAnimeList", short: "MAL", url: "https://myanimelist.net/rss/news.xml" }
  ];
  function parseRSS(text, feed) {
    var out = [];
    try {
      var doc = new DOMParser().parseFromString(text, "text/xml");
      var items = doc.querySelectorAll("item");
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        function tx(sel) {
          var n = it.getElementsByTagName(sel)[0];
          return n && n.textContent ? n.textContent.trim() : "";
        }
        var title = decodeXMLEntities(tx("title")), link = tx("link");
        if (!title || !link) continue;
        var desc = decodeXMLEntities(tx("description").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim());
        if (desc.length > 220) desc = desc.slice(0, 220).replace(/\s+\S*$/, "") + "\u2026";
        var cats = [];
        var cn = it.getElementsByTagName("category");
        for (var ci = 0; ci < cn.length && ci < 3; ci++) cats.push(cn[ci].textContent.trim());
        var ts = Date.parse(tx("pubDate") || tx("dc:date") || tx("date")) || 0;
        var img = "";
        try {
          var enc = it.getElementsByTagName("enclosure")[0];
          if (enc && enc.getAttribute("url") && /^image\//.test(enc.getAttribute("type") || "image/")) img = enc.getAttribute("url");
          if (!img) { var mc = it.getElementsByTagName("media:content")[0]; if (mc && mc.getAttribute("url")) img = mc.getAttribute("url"); }
          if (!img) { var mt = it.getElementsByTagName("media:thumbnail")[0]; if (mt && mt.getAttribute("url")) img = mt.getAttribute("url"); }
          if (!img) {
            var rawHtml = tx("content:encoded") + " " + tx("description");
            var im = rawHtml.match(/<img[^>]+src=["']([^"']+)["']/i);
            if (im) img = im[1];
          }
          if (img) img = img.replace(/&amp;/g, "&").trim();
        } catch (e) {}
        out.push({ title: title, link: link, ts: ts, snippet: desc, cats: cats, source: feed.id, sourceName: feed.name, img: img });
      }
    } catch (e) {}
    return out;
  }
  function newsImgCache() {
    try { return JSON.parse(localStorage.getItem("vt:newsImgs") || "{}") || {}; } catch (e) { return {}; }
  }
  function saveNewsImgCache(c) {
    try {
      var keys = Object.keys(c);
      if (keys.length > 400) { var keep = {}; keys.slice(-300).forEach(function (k) { keep[k] = c[k]; }); c = keep; }
      localStorage.setItem("vt:newsImgs", JSON.stringify(c));
    } catch (e) {}
  }
  function applyNewsImgs(items, c) {
    c = c || newsImgCache();
    (items || []).forEach(function (it) { if (!it.img && c[it.link]) it.img = c[it.link]; });
    return items;
  }
  function ogImageFromHTML(html) {
    var m = html.match(/<meta[^>]+property=["']og:image["'][^>]*>/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    var url = "";
    if (m) {
      var cm = m[0].match(/content=["']([^"']+)["']/i);
      if (cm) url = cm[1];
      else if (m[1]) url = m[1];
    }
    if (!url) {
      var tm = html.match(/<meta[^>]+name=["']twitter:image["'][^>]*>/i);
      if (tm) { var tc = tm[0].match(/content=["']([^"']+)["']/i); if (tc) url = tc[1]; }
    }
    return url ? url.replace(/&amp;/g, "&").trim() : "";
  }
  /* Fetch each article's og:image (best image) via vt-proxy; cached per link.
     onOne(item) fires as each image resolves so pages can patch the DOM live. */
  function enrichNewsImages(items, onOne) {
    var cache = newsImgCache();
    var queue = [];
    (items || []).forEach(function (it) {
      if (it.img) return;
      if (cache[it.link]) { it.img = cache[it.link]; if (onOne) onOne(it); return; }
      /* tried before, no image: retry only while the story is fresh */
      if (Object.prototype.hasOwnProperty.call(cache, it.link) && !(it.ts && Date.now() - it.ts < 6 * 3600e3)) return;
      queue.push(it);
    });
    if (!queue.length) return Promise.resolve(items);
    var cursor = 0;
    function worker() {
      var it = queue[cursor++];
      if (!it) return Promise.resolve();
      var url = "https://vt-proxy-xi.vercel.app/api/proxy?url=" + encodeURIComponent(it.link);
      var ctl = (typeof AbortController !== "undefined") ? new AbortController() : null;
      var timer = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) {} }, 14000) : null;
      return fetch(url, ctl ? { signal: ctl.signal } : undefined).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      }).then(function (html) {
        var img = ogImageFromHTML(html);
        cache[it.link] = img;
        saveNewsImgCache(cache);
        if (img) { it.img = img; if (onOne) onOne(it); }
      }).catch(function () {
        cache[it.link] = "";
        saveNewsImgCache(cache);
      }).then(function () {
        if (timer) clearTimeout(timer);
        return worker();
      });
    }
    var workers = [];
    for (var w = 0; w < Math.min(5, queue.length); w++) workers.push(worker());
    return Promise.all(workers).then(function () { return items; });
  }
  function fetchNews(force) {
    var cache = null;
    try { cache = JSON.parse(localStorage.getItem("vt:newsCache") || "null"); } catch (e) {}
    if (!force && cache && cache.items && cache.items.length && Date.now() - cache.t < 15 * 60e3) {
      return Promise.resolve({ items: applyNewsImgs(cache.items), cached: true, at: cache.t });
    }
    var jobs = NEWS_FEEDS.map(function (f) {
      var url = "https://vt-proxy-xi.vercel.app/api/proxy?url=" + encodeURIComponent(f.url);
      return fetch(url).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      }).then(function (tx) { return parseRSS(tx, f); }).catch(function () { return []; });
    });
    return Promise.all(jobs).then(function (lists) {
      var seen = {}, merged = [];
      lists.forEach(function (l) {
        l.forEach(function (it) {
          var key = it.link || it.title.toLowerCase();
          if (seen[key]) return;
          seen[key] = 1;
          merged.push(it);
        });
      });
      merged.sort(function (a, b) { return b.ts - a.ts; });
      merged = merged.slice(0, 60);
      applyNewsImgs(merged);
      if (merged.length) {
        try { localStorage.setItem("vt:newsCache", JSON.stringify({ t: Date.now(), items: merged })); } catch (e) {}
      }
      return { items: merged, cached: false, at: Date.now() };
    });
  }

  /* ---- auto-integrate YouTube uploads (RSS via owned vt-proxy, cached) ---- */
  var YT_CHANNEL_ID = "UC4gJt6UJCGfY5EvMSIkJcRw"; /* @TheVerseTube canonical channel ID */
  function fmtViewsYT(n) {
    n = parseInt(n, 10) || 0;
    if (n < 1000) return n + " views";
    if (n < 1e6) return String(Math.round(n / 100) / 10).replace(/\.0$/, "") + "K views";
    return String(Math.round(n / 1e5) / 10).replace(/\.0$/, "") + "M views";
  }
  function fmtAgoYT(iso) {
    var t = new Date(iso).getTime();
    if (!t) return "";
    var d = Math.floor((Date.now() - t) / 1000);
    if (d < 3600) return Math.max(1, Math.round(d / 60)) + " minutes ago";
    if (d < 86400) return Math.round(d / 3600) + " hours ago";
    var days = Math.floor(d / 86400);
    if (days === 1) return "Yesterday";
    if (days < 7) return days + " days ago";
    if (days < 30) { var w = Math.floor(days / 7); return w === 1 ? "1 week ago" : w + " weeks ago"; }
    if (days < 365) { var mo = Math.floor(days / 30); return mo === 1 ? "1 month ago" : mo + " months ago"; }
    var y = Math.floor(days / 365);
    return y === 1 ? "1 year ago" : y + " years ago";
  }
  function decodeXMLEntities(s) {
    var t = document.createElement("textarea");
    t.innerHTML = s || "";
    return t.value;
  }
  function parseYTRSS(xml) {
    var out = [];
    String(xml).split(/<entry>/).slice(1).forEach(function (en) {
      var id = (en.match(/<yt:videoId>([^<]+)<\/yt:videoId>/) || [])[1];
      if (!id) return;
      var title = decodeXMLEntities((en.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "");
      var link = (en.match(/<link rel="alternate" href="([^"]+)"/) || [])[1] || "";
      var pub = (en.match(/<published>([^<]+)<\/published>/) || [])[1] || "";
      var views = (en.match(/media:statistics[^>]*views="(\d+)"/) || [])[1] || "";
      var thumb = (en.match(/<media:thumbnail url="([^"]+)"/) || [])[1] || ("https://i.ytimg.com/vi/" + id + "/hqdefault.jpg");
      var durM = en.match(/<media:content[^>]*duration="(\d+)"/);
      var dur = durM ? Math.floor(durM[1] / 60) + ":" + ("0" + (durM[1] % 60)).slice(-2) : "";
      out.push({ id: id, title: title, thumb: thumb, views: fmtViewsYT(views), ago: fmtAgoYT(pub), duration: dur, isShort: /\/shorts\//.test(link) });
    });
    return out;
  }
  function mergeAutoVideos(list) {
    if (!list || !list.length) return;
    var seen = {}, out = [];
    list.forEach(function (v) { if (!seen[v.id]) { seen[v.id] = 1; out.push(v); } });
    (window.VIDEOS || []).forEach(function (v) { if (!seen[v.id]) { seen[v.id] = 1; out.push(v); } });
    window.VIDEOS = out;
    var vc = document.getElementById("navVideoCount");
    if (vc) vc.textContent = out.length;
    try { localStorage.setItem("vt:autoVideos2", JSON.stringify({ t: Date.now(), v: list })); } catch (e) {}
    window.dispatchEvent(new CustomEvent("vt:videos"));
  }
  function autoVideos() {
    var cached = null;
    try { cached = JSON.parse(localStorage.getItem("vt:autoVideos2") || "null"); } catch (e) {}
    if (cached && cached.v && cached.v.length) {
      mergeAutoVideos(cached.v);
      applyStatsCache();
      if (Date.now() - cached.t < 15 * 60e3) { refreshStats(); return; }
    }
    var feed = "https://www.youtube.com/feeds/videos.xml?channel_id=" + YT_CHANNEL_ID;
    var urls = [
      "https://vt-proxy-xi.vercel.app/api/proxy?url=" + encodeURIComponent(feed),
      feed,
      "https://inv.nadeko.net/feeds/videos.xml?channel_id=" + YT_CHANNEL_ID,
      "https://invidious.nerdvpn.de/feeds/videos.xml?channel_id=" + YT_CHANNEL_ID
    ];
    function attempt(i) {
      if (i >= urls.length) return;
      var ctl = ("AbortController" in window) ? new AbortController() : null;
      var to = ctl ? setTimeout(function () { ctl.abort(); }, 8000) : null;
      fetch(urls[i], ctl ? { signal: ctl.signal } : undefined).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.text();
      }).then(function (tx) {
        if (to) clearTimeout(to);
        var list = parseYTRSS(tx);
        if (list.length) mergeAutoVideos(list); else attempt(i + 1);
      }).catch(function () { if (to) clearTimeout(to); attempt(i + 1); });
    }
    attempt(0);
    refreshStats();
  }
  function statsCacheGet() {
    try { return JSON.parse(localStorage.getItem("vt:statsCache") || "null"); } catch (e) { return null; }
  }
  function applyStatsCache() {
    var c = statsCacheGet();
    if (!c || !c.m) return;
    (window.VIDEOS || []).forEach(function (v) {
      var s = c.m[v.id];
      if (s) { if (s.v) v.views = s.v; if (s.a) v.ago = s.a; if (s.d) v.duration = s.d; }
    });
  }
  function isoDurationYT(iso) {
    var m = /PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/.exec(iso || "");
    if (!m) return "";
    var h = +m[1] || 0, mi = +m[2] || 0, sec = +m[3] || 0;
    var mm = h ? h + ":" + ("0" + mi).slice(-2) : String(mi);
    return mm + ":" + ("0" + sec).slice(-2);
  }
  function refreshStats() {
    var c = statsCacheGet();
    if (c && c.t && Date.now() - c.t < 24 * 3600e3) return;
    var rssIds = {};
    try { var ac = JSON.parse(localStorage.getItem("vt:autoVideos2") || "null"); ((ac && ac.v) || []).forEach(function (v) { rssIds[v.id] = 1; }); } catch (e) {}
    var targets = (window.VIDEOS || []).filter(function (v) { return !rssIds[v.id]; }).slice(0, 24);
    if (!targets.length) return;
    var found = {};
    function saveAndDispatch() {
      var map = (c && c.m) || {};
      Object.keys(found).forEach(function (k) { map[k] = found[k]; });
      try { localStorage.setItem("vt:statsCache", JSON.stringify({ t: Date.now(), m: map })); } catch (e) {}
      applyStatsCache();
      window.dispatchEvent(new CustomEvent("vt:videos"));
    }
    function viaLemnos() {
      return fetch("https://vt-proxy-xi.vercel.app/api/proxy?url=" + encodeURIComponent("https://yt.lemnoslife.com/videos?part=snippet,statistics&id=" + targets.map(function (v) { return v.id; }).join(",")))
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (j) {
          (j.items || []).forEach(function (it) {
            found[it.id] = { v: fmtViewsYT(it.statistics && it.statistics.viewCount), a: fmtAgoYT(it.snippet && it.snippet.publishedAt), d: isoDurationYT(it.snippet && it.snippet.duration) };
          });
          if (!Object.keys(found).length) throw new Error("empty");
        });
    }
    function viaPipedOne(v) {
      return fetch("https://vt-proxy-xi.vercel.app/api/proxy?url=" + encodeURIComponent("https://pipedapi.kavin.rocks/streams/" + v.id)).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      }).then(function (j) {
        found[v.id] = { v: fmtViewsYT(j.views), a: fmtAgoYT(j.uploadDate), d: j.duration ? (Math.floor(j.duration / 60) + ":" + ("0" + (j.duration % 60)).slice(-2)) : "" };
      }).catch(function () {});
    }
    viaLemnos().catch(function () {
      var seq = Promise.resolve();
      targets.forEach(function (v) { seq = seq.then(function () { return viaPipedOne(v); }); });
      return seq;
    }).then(saveAndDispatch).catch(function () { saveAndDispatch(); });
  }
  /* ---- background music (Pixabay royalty-free lofi, human-created) ---- */
  function initBGM() {
    if (document.querySelector(".bgm-cluster")) return;
    var actions = document.querySelector(".topbar-actions");
    var yt = document.querySelector(".yt-link");
    if (!actions) return;
    var TRACKS = [
      { t: "Coffee Lofi - Chill Lofi Ambient", a: "Lofi_Music_Library", src: "https://cdn.pixabay.com/audio/2025/12/30/audio_c6c6e726a9.mp3" },
      { t: "Anime Opening Emotional Journey", a: "alex-morgan", src: "https://cdn.pixabay.com/audio/2026/07/25/audio_f9cd18c4c9.mp3" },
      { t: "Lofi - Lofi Chill - Lofi Girl", a: "MondaMusic", src: "https://cdn.pixabay.com/audio/2026/02/26/audio_0462234e77.mp3" },
      { t: "lofi jazz music", a: "lofidreams", src: "https://cdn.pixabay.com/audio/2026/02/15/audio_808b227045.mp3" },
      { t: "Lofi girl chill lofi beats - lofi ambient", a: "Lofi_Music_Library", src: "https://cdn.pixabay.com/audio/2026/01/06/audio_2e752c8e21.mp3" }
    ];
    var idx = 0, vol = 10, savedPos = 0;
    try {
      var si = parseInt(localStorage.getItem("vt-bgm-track") || "0", 10);
      if (si >= 0 && si < TRACKS.length) idx = si;
      var sv = parseInt(localStorage.getItem("vt-bgm-vol") || "10", 10);
      if (!isNaN(sv)) vol = Math.max(0, Math.min(100, sv));
      var spv = parseFloat(localStorage.getItem("vt-bgm-pos") || "0");
      if (!isNaN(spv) && spv > 0) savedPos = spv;
    } catch (e) {}
    var au = document.createElement("audio");
    au.preload = "none";
    au.volume = vol / 100;
    var cluster = document.createElement("span");
    cluster.className = "bgm-cluster";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bgm-btn";
    btn.setAttribute("aria-label", "Play background music");
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
    var caret = document.createElement("button");
    caret.type = "button";
    caret.className = "bgm-caret";
    caret.textContent = "\u25BE";
    caret.setAttribute("aria-label", "Music options");
    var pop = document.createElement("span");
    pop.className = "bgm-pop";
    pop.innerHTML = '<span class="bgm-pop-head">' +
      '<button type="button" class="bgm-nav bgm-prev" aria-label="Previous track"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg></button>' +
      '<span class="bgm-now"><strong>' + esc(TRACKS[idx].t) + '</strong><span>' + esc(TRACKS[idx].a) + ' \u00b7 Pixabay</span></span>' +
      '<button type="button" class="bgm-nav bgm-next" aria-label="Next track"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg></button>' +
      '</span>' +
      '<span class="bgm-pop-row"><label>Volume</label><input type="range" class="bgm-vol" min="0" max="100" step="1" value="' + vol + '"></span>' +
      TRACKS.map(function (t, i) {
        return '<button type="button" class="bgm-track' + (i === idx ? " on" : "") + '" data-i="' + i + '">' + esc(t.t) + "<small>" + esc(t.a) + " \u00b7 Pixabay</small></button>";
      }).join("");
    cluster.appendChild(btn);
    cluster.appendChild(caret);
    cluster.appendChild(pop);
    actions.insertBefore(cluster, yt);
    document.body.appendChild(au);
    function syncBtn() {
      var playing = !au.paused;
      btn.classList.toggle("on", playing);
      btn.setAttribute("aria-label", playing ? "Pause background music" : "Play background music");
      btn.title = TRACKS[idx].t + " \u2014 " + TRACKS[idx].a + (playing ? "" : " (click to play, 10% volume)");
    }
    function savePosNow() {
      try { if (au.src) localStorage.setItem("vt-bgm-pos", String(au.currentTime || 0)); } catch (e) {}
    }
    function applyTrack(i, autoplay, resume) {
      var ni = ((i % TRACKS.length) + TRACKS.length) % TRACKS.length;
      if (ni === idx && au.src) {
        if (autoplay) au.play().then(syncBtn).catch(function () { syncBtn(); });
        return;
      }
      idx = ni;
      au.src = TRACKS[idx].src;
      try {
        localStorage.setItem("vt-bgm-track", String(idx));
        localStorage.setItem("vt-bgm-pos", "0");
      } catch (e) {}
      if (resume && resume > 0) {
        au.addEventListener("loadedmetadata", function seekOnce() {
          try { au.currentTime = resume; } catch (e) {}
        }, { once: true });
      }
      pop.querySelectorAll(".bgm-track").forEach(function (b, bi) { b.classList.toggle("on", bi === idx); });
      var nowT = pop.querySelector(".bgm-now strong"), nowA = pop.querySelector(".bgm-now span");
      if (nowT) nowT.textContent = TRACKS[idx].t;
      if (nowA) nowA.textContent = TRACKS[idx].a + " \u00b7 Pixabay";
      syncBtn();
      if (autoplay) au.play().then(syncBtn).catch(function () { syncBtn(); });
    }
    function setPlaying(on) {
      if (on) {
        if (!au.src) au.src = TRACKS[idx].src;
        au.play().then(function () { syncBtn(); toast("BGM: " + TRACKS[idx].t); }).catch(function () { syncBtn(); });
      } else {
        au.pause();
      }
      syncBtn();
      try { localStorage.setItem("vt-bgm", on ? "on" : "off"); } catch (e) {}
    }
    var bgmPressTimer = null, bgmLongPressed = false;
    btn.addEventListener("pointerdown", function () {
      bgmLongPressed = false;
      bgmPressTimer = setTimeout(function () { bgmLongPressed = true; pop.classList.add("open"); }, 450);
    });
    btn.addEventListener("pointerup", function () { if (bgmPressTimer) clearTimeout(bgmPressTimer); });
    btn.addEventListener("pointerleave", function () { if (bgmPressTimer) clearTimeout(bgmPressTimer); });
    btn.addEventListener("click", function () {
      if (bgmLongPressed) { bgmLongPressed = false; return; }
      setPlaying(au.paused);
    });
    caret.addEventListener("click", function (e) { e.stopPropagation(); pop.classList.toggle("open"); });
    pop.addEventListener("click", function (e) { e.stopPropagation(); });
    document.addEventListener("click", function (e) {
      if (!e.target.closest || !e.target.closest(".bgm-cluster")) pop.classList.remove("open");
    });
    var slider = pop.querySelector(".bgm-vol");
    slider.addEventListener("input", function () {
      vol = parseInt(slider.value, 10) || 0;
      au.volume = vol / 100;
      try { localStorage.setItem("vt-bgm-vol", String(vol)); } catch (e) {}
    });
    pop.querySelector(".bgm-prev").addEventListener("click", function () {
      applyTrack(idx - 1, true);
      try { localStorage.setItem("vt-bgm", "on"); } catch (e) {}
    });
    pop.querySelector(".bgm-next").addEventListener("click", function () {
      applyTrack(idx + 1, true);
      try { localStorage.setItem("vt-bgm", "on"); } catch (e) {}
    });
    pop.querySelectorAll(".bgm-track").forEach(function (b) {
      b.addEventListener("click", function () {
        applyTrack(parseInt(b.getAttribute("data-i"), 10), true);
        try { localStorage.setItem("vt-bgm", "on"); } catch (e) {}
      });
    });
    au.addEventListener("ended", function () { applyTrack(idx + 1, true); });
    au.addEventListener("play", syncBtn);
    au.addEventListener("pause", function () { savePosNow(); syncBtn(); });
    var lastSavedSec = -1;
    au.addEventListener("timeupdate", function () {
      var sec = Math.floor(au.currentTime || 0);
      if (sec !== lastSavedSec) { lastSavedSec = sec; savePosNow(); }
    });
    window.addEventListener("pagehide", savePosNow);
    applyTrack(idx, false, savedPos);
    var pref = "on";
    try { pref = localStorage.getItem("vt-bgm") || "on"; } catch (e) {}
    if (pref === "on") {
      au.play().then(syncBtn).catch(function () {
        syncBtn();
        var kick = function () {
          au.play().then(syncBtn).catch(function () {});
          window.removeEventListener("pointerdown", kick);
          window.removeEventListener("keydown", kick);
        };
        window.addEventListener("pointerdown", kick);
        window.addEventListener("keydown", kick);
      });
    }
    try {
      VT._bgm = {
        tracks: TRACKS,
        audio: au,
        getIndex: function () { return idx; },
        toggle: function () { setPlaying(au.paused); },
        next: function () { applyTrack(idx + 1, true); try { localStorage.setItem("vt-bgm", "on"); } catch (e) {} },
        prev: function () { applyTrack(idx - 1, true); try { localStorage.setItem("vt-bgm", "on"); } catch (e) {} },
        playTrack: function (i) { applyTrack(i, true); try { localStorage.setItem("vt-bgm", "on"); } catch (e) {} }
      };
    } catch (e) {}
  }
  /* ---- feedback dialog (opens a prefilled GitHub issue; no backend) ---- */
  function initFeedback() {
    if (document.getElementById("vtFeedbackDlg")) return;
    var dlg = document.createElement("dialog");
    dlg.id = "vtFeedbackDlg";
    dlg.className = "vt-feedback-dlg";
    dlg.innerHTML =
      '<form method="dialog" id="vtFeedbackForm">' +
      "<h2>Send feedback</h2>" +
      '<label class="fb-label">Name (optional)<input class="fb-input" id="fbName" type="text" maxlength="60" autocomplete="name"></label>' +
      '<label class="fb-label">Message<textarea class="fb-input" id="fbMsg" rows="5" required maxlength="2000" placeholder="What happened, and on which page?"></textarea></label>' +
      '<div class="fb-actions"><button type="button" class="button" id="fbCancel">Cancel</button>' +
      '<button type="submit" class="button primary">Send</button></div>' +
      "</form>";
    document.body.appendChild(dlg);
    function openFb() {
      document.body.classList.remove("side-open");
      if (typeof dlg.showModal === "function") { try { dlg.showModal(); } catch (e) { dlg.setAttribute("open", ""); } }
      else dlg.setAttribute("open", "");
      var t = dlg.querySelector("#fbMsg");
      if (t) setTimeout(function () { t.focus(); }, 60);
    }
    document.addEventListener("click", function (e) {
      var ab2 = e.target.closest ? e.target.closest('[data-action="about"]') : null;
      if (ab2) { e.preventDefault(); document.body.classList.remove("side-open"); openAbout(); return; }
      var b = e.target.closest ? e.target.closest('[data-action="feedback"]') : null;
      if (b) { e.preventDefault(); openFb(); }
    });
    dlg.querySelector("#fbCancel").addEventListener("click", function () { dlg.close(); });
    dlg.addEventListener("click", function (e) {
      var r = dlg.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dlg.close();
    });
    dlg.querySelector("#vtFeedbackForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var msg = (dlg.querySelector("#fbMsg").value || "").trim();
      var nm = (dlg.querySelector("#fbName").value || "").trim();
      if (!msg) return;
      var bodyText = msg + "\n\nPage: " + location.pathname;
      if (nm) bodyText += "\nName: " + nm;
      window.open("https://github.com/atriptatma90-hash/versetube.me/issues/new?title=" + encodeURIComponent("Feedback") + "&body=" + encodeURIComponent(bodyText), "_blank", "noopener");
      dlg.close();
      toast("Thanks. GitHub opened to finish posting");
    });
  }

  /* ---- live chat panel (ambient global chat, Cool-style) ---- */
  function initChat() {
    if (document.querySelector(".re-chat-panel")) return;
    var actions = document.querySelector(".topbar-actions");
    var yt = document.querySelector(".yt-link");
    if (actions && !actions.querySelector(".vt-settings-btn")) {
      var gear = document.createElement("a");
      gear.href = "/settings";
      gear.className = "vt-settings-btn";
      gear.setAttribute("aria-label", "Settings");
      gear.title = "Settings";
      gear.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
      actions.insertBefore(gear, yt);
    }
    var panel = document.createElement("aside");
    panel.className = "re-chat-panel";
    panel.setAttribute("aria-label", "Live chat");
    panel.innerHTML =
      '<div class="chat-head"><span class="chat-globe">GLOBAL</span><span class="chat-count" id="chatCount">1,204 here</span>' +
      '<span class="chat-head-btns">' +
      '<button type="button" class="chat-iconbtn" id="chatRules" title="Community rules" aria-label="Community rules"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6z"/></svg></button>' +
      '<button type="button" class="chat-iconbtn" id="chatExpand" title="Expand" aria-label="Expand chat"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/></svg></button>' +
      '<button type="button" class="chat-iconbtn" id="chatClose" title="Close" aria-label="Close chat">\u00d7</button>' +
      "</span></div>" +
      '<div class="chat-music"><div class="chat-music-row">' +
      '<img class="chat-music-art" id="chatMusicArt" src="/logo.png" alt="VerseTube" onerror="this.remove()">' +
      '<div class="chat-music-txt"><strong id="chatTrackTitle">Coffee Lofi - Chill Lofi Ambient</strong><span id="chatTrackArtist">Lofi_Music_Library \u00b7 Pixabay</span></div>' +
      '<span class="chat-music-time" id="chatTrackTime">0:00 / --:--</span>' +
      '<span class="chat-eq paused" id="chatEq"><i></i><i></i><i></i><i></i></span>' +
      '<button type="button" class="chat-music-btn" id="chatShuffle" title="Next BGM track" aria-label="Next BGM track"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 3h5v5M21 3l-7.5 7.5M8 21H3v-5M3 21l7.5-7.5M16 21h5v-5M21 21l-7-7M21 3l-7 7"/></svg></button>' +
      '<button type="button" class="chat-music-btn play" id="chatPlay" aria-label="Play radio"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg></button>' +
      '</div><div class="chat-music-bar"><i id="chatMusicFill"></i></div></div>' +
      '<div class="chat-msgs" id="chatMsgs"></div>' +
      '<form class="chat-inputrow" id="chatForm"><button type="button" class="chat-help" id="chatHelp" title="Chat help" aria-label="Chat help">?</button>' +
      '<input class="chat-input" id="chatInput" placeholder="Message GLOBAL\u2026" autocomplete="off" maxlength="240">' +
      '<button type="submit" class="chat-send" aria-label="Send message"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button></form>';
    document.body.appendChild(panel);
    var ticker = document.createElement("button");
    ticker.type = "button";
    ticker.className = "chat-ticker";
    ticker.setAttribute("aria-label", "Open live chat");
    ticker.innerHTML = '<span class="chat-ticker-dot"></span><span class="chat-ticker-name">GLOBAL</span><span class="chat-ticker-text">live chat</span><span class="chat-ticker-count">1,284</span>';
    var chatPopTimer = null, lastChatPop = 0;
    function showChatTicker(force) {
      var now = Date.now();
      if (!force && now - lastChatPop < 7000) return;
      lastChatPop = now;
      ticker.classList.add("show");
      clearTimeout(chatPopTimer);
      chatPopTimer = setTimeout(function () { ticker.classList.remove("show"); }, 4000);
    }
    document.body.appendChild(ticker);
    var tickName = ticker.querySelector(".chat-ticker-name");
    var tickText = ticker.querySelector(".chat-ticker-text");
    var tickCount = ticker.querySelector(".chat-ticker-count");
    function updateTicker(m, force) {
      if (!tickName || !m) return;
      tickName.textContent = m.n;
      tickName.style.color = m.gold ? "#facc15" : (m.c || "#e8e8ef");
      tickText.textContent = String(m.t || "").replace(/\[spoiler\]|\[\/spoiler\]/g, "");
      showChatTicker(force);
    }
    ticker.addEventListener("click", function () { panel.classList.add("open"); setTimeout(function () { input.focus(); }, 250); });
    var msgs = panel.querySelector("#chatMsgs");
    var input = panel.querySelector("#chatInput");
    var countEl = panel.querySelector("#chatCount");
    function scrollChat() {
      if (msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 90) msgs.scrollTop = msgs.scrollHeight;
    }
    function timeOf(minsAgo) {
      var d = new Date(Date.now() - (minsAgo || 0) * 60000);
      var hh = ("0" + d.getHours()).slice(-2), mm = ("0" + d.getMinutes()).slice(-2);
      return hh + ":" + mm;
    }
    function hashHue(s) {
      var h = 0, i;
      for (i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
      return h;
    }
    function loadMyReactions() {
      try { return JSON.parse(localStorage.getItem("vt-myreactions") || "[]") || []; } catch (e) { return []; }
    }
    function saveMyReactions(list) {
      try { localStorage.setItem("vt-myreactions", JSON.stringify(list.slice(-200))); } catch (e) {}
    }
    function newMid() {
      return "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    }
    function msgEl(m) {
      var d = document.createElement("div");
      d.className = "chat-msg";
      if (m.mid) d.setAttribute("data-mid", m.mid);
      var seed = m.seed || m.n;
      var hue = hashHue(seed);
      var initials = String(m.n).replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
      var avatar = '<span class="chat-ava-wrap ' + esc(m.role || "") + '">' +
        '<span class="chat-ava-fallback" style="background:linear-gradient(135deg,hsl(' + hue + ' 72% 46%),hsl(' + ((hue + 70) % 360) + ' 74% 30%))">' + esc(initials) + "</span>" +
        '<img class="chat-ava" src="https://api.dicebear.com/9.x/adventurer/svg?seed=' + encodeURIComponent(seed) + '" alt="" loading="lazy" onerror="this.remove()"></span>';
      var reply = m.reply ? '<span class="chat-reply">\u21AA <b>' + esc(m.reply.n) + "</b> " + esc(m.reply.t) + "</span>" : "";
      var txt = esc(m.t).replace(/\[spoiler\]([\s\S]*?)\[\/spoiler\]/g, '<span class="chat-spoiler">$1</span>');
      var nameCls = m.gold ? " gold" : (m.holo ? " holo" : "");
      var badgeTxt = m.role === "mod" ? "MOD" : m.role === "vip" ? "VIP" : (m.badge || "");
      var badgeCls = m.role === "mod" ? "mod" : m.role === "vip" ? "vip" : "star";
      var reacts = "";
      var myRx = loadMyReactions();
      if (Array.isArray(m.reactions) && m.reactions.length) {
        reacts = '<div class="chat-reactions">' + m.reactions.map(function (r) {
          var on = myRx.indexOf((m.mid || "") + "|" + r.e) > -1;
          return '<button type="button" class="chat-reaction' + (on ? " reacted" : "") + '" data-e="' + esc(r.e) + '" aria-pressed="' + on + '">' + esc(r.e) + " " + r.c + "</button>";
        }).join("") + "</div>";
      } else if (m.reactions) {
        var on2 = myRx.indexOf((m.mid || "") + "|\u2764") > -1;
        reacts = '<div class="chat-reactions"><button type="button" class="chat-reaction' + (on2 ? " reacted" : "") + '" data-e="\u2764" aria-pressed="' + on2 + '">\u2764 ' + m.reactions + "</button></div>";
      }
      d.innerHTML = avatar +
        '<div><div class="chat-name-row"><span class="chat-name' + nameCls + '"' + (nameCls ? "" : ' style="color:' + esc(m.c || "#e8e8ef") + '"') + ">" + esc(m.n) + "</span>" +
        (badgeTxt ? '<span class="chat-badge ' + badgeCls + '">' + esc(badgeTxt) + "</span>" : "") +
        '<span class="chat-time">' + timeOf(m.mins) + "</span></div>" + reply +
        '<div class="chat-text">' + txt + "</div>" + reacts +
        "</div>";
      return d;
    }
    function chatPick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
    var CHAT_USERS = [
      { n: "TitanSlayer99", c: "#38bdf8", role: "mod" },
      { n: "KozukiFan", c: "#a3e635", role: "vip" },
      { n: "WaifuWarrior", c: "#facc15", gold: true },
      { n: "KagebunshinKai", c: "#c084fc", holo: true },
      { n: "BladeOfEmber", c: "#7dd3fc", badge: "\u2605" },
      { n: "MakiZenith", c: "#f472b6" }, { n: "PierrotEnjoyer", c: "#fb923c" },
      { n: "ShinobiNoMono", c: "#a78bfa" }, { n: "CloudGremlin", c: "#4ade80" },
      { n: "RamenIchiraku", c: "#fda4af" }, { n: "NoCapNami", c: "#fbbf24" },
      { n: "SakuraStorm", c: "#f9a8d4" }, { n: "VoidWalker07", c: "#94a3b8" },
      { n: "GojoEnjoyer", c: "#67e8f9" }, { n: "StrawHatSora", c: "#fca5a5" },
      { n: "DemonPrincess", c: "#f0abfc" }, { n: "PixelRonin", c: "#86efac" },
      { n: "EchoFox99", c: "#fdba74" }, { n: "MoonRabbitYuki", c: "#e7e5e4" },
      { n: "CaptainKurogane", c: "#93c5fd" }, { n: "SugarRushMika", c: "#f9a8d4" },
      { n: "NebulaNeko", c: "#a5b4fc" }, { n: "JujutsuSorcerer", c: "#6ee7b7" },
      { n: "BladeDanceRen", c: "#fda4af" }, { n: "ShadowMonarchAsh", c: "#c4b5fd" }
    ];
    var CHAT_ANIME = ["One Piece", "Jujutsu Kaisen", "Demon Slayer", "Bleach", "Naruto", "Black Clover", "Attack on Titan", "Chainsaw Man", "Spy x Family", "Frieren", "Vinland Saga", "Mob Psycho 100", "Fullmetal Alchemist", "Hunter x Hunter", "Dandadan", "Tokyo Revengers", "The Apothecary Diaries", "My Hero Academia", "Death Note", "Cowboy Bebop"];
    var CHAT_CHARS = ["Luffy", "Gojo", "Tanjiro", "Ichigo", "Naruto", "Asta", "Eren", "Denji", "Frieren", "Edward", "Gon", "Sasuke", "Zoro", "Nami", "Hinata", "Itachi", "Madara", "Anya", "Yuji", "Levi"];
    var CHAT_TEMPLATES = [
      "that {a} episode genuinely carried my whole week",
      "rewatching {a} at 2am was a mistake, now I cannot sleep",
      "calling it now: [spoiler]{c} returns next arc[/spoiler] watch",
      "hot take: {c} solos their verse and it is not close",
      "the soundtrack in {a} deserves its own playlist honestly",
      "{a} animation this week was actually insane",
      "episode {e} of {a} broke me, still thinking about it",
      "{c} supremacy arc is never ending and I am here for it",
      "the pacing in {a} lately is perfect, no filler nonsense",
      "whoever storyboarded that {a} fight deserves a raise",
      "I came here to relax and {a} chose violence",
      "{c} walking in like that was pure cinema",
      "soundtrack in {a} ep {e} lives in my head rent free",
      "unpopular opinion: {a} is top 3 of this season",
      "the studio cooked so hard on {a} this week",
      "no ending talk pls [spoiler]I am 2 eps behind[/spoiler] need a minute",
      "{c} character development is actually elite writing",
      "watching {a} weekly is torture, give me all episodes now",
      "the comedy in {a} always sneaks up on me",
      "peak fiction is back today, no spoilers please",
      "that {c} entrance lived rent free in my head all day",
      "episode {e} felt like a movie, the budget went crazy",
      "manga readers acting smug rn, we waited years for this {a} scene",
      "{c} vs the whole verse next episode, who is winning",
      "sub or dub for {a}? I keep switching every season",
      "anyone else rewatching {a} from ep 1 just to feel something",
      "the {a} opening song has no business going this hard",
      "manga {a} readers, how far ahead are we talking?",
      "{c} deserved better writing this arc ngl",
      "binged all of {a} in one weekend, zero regrets, zero sleep",
      "that one {a} filler ep everyone defends... I still skip it",
      "who is carrying {a} this season for you? mine is {c}",
      "the artstyle consistency in {a} is actually impressive",
      "finally caught up on {a}, now the weekly wait hurts",
      "{a} power scaling makes no sense and I love it anyway",
      "put {a} on the watchlist with me, you will thank me later",
      "that cliffhanger in ep {e} should be illegal",
      "OST of {a} in my playlist on loop since yesterday",
      "controversial: {a} mid arc > {a} final arc so far",
      "streaming {a} while doing literally anything else rn"
    ];
    var CHAT_REPLIES = [
      "this. exactly this.",
      "hard agree, that carried the whole arc",
      "finally someone said it",
      "real. I was thinking the same thing",
      "counterpoint: the manga version hits even harder",
      "you are cooking today",
      "this is the correct take and nothing else matters",
      "fr, I rewatched that scene three times",
      "the way I nodded reading this"
    ];
    var usedChatTexts = {}, lastChatUser = "", lastChatText = "", recentChat = [];
    function fillTpl(t) {
      var a = chatPick(CHAT_ANIME), c = chatPick(CHAT_CHARS), e = String(1 + Math.floor(Math.random() * 24));
      return t.replace(/\{a\}/g, a).replace(/\{c\}/g, c).replace(/\{e\}/g, e);
    }
    function makeAmbientMessage(wantReply) {
      var u = null, guard = 0, text = "";
      do {
        u = chatPick(CHAT_USERS); guard++;
      } while (guard < 12 && (u.n === lastChatUser || recentChat.slice(-3).some(function (x) { return x.n === u.n; })));
      lastChatUser = u.n;
      var reply = null;
      if ((wantReply || Math.random() < 0.3) && recentChat.length) {
        for (var ri = recentChat.length - 1; ri >= 0; ri--) {
          if (recentChat[ri].n !== u.n) {
            var prevText = recentChat[ri].t;
            var cut = prevText.slice(0, 44);
            var spAt = cut.lastIndexOf(" ");
            if (spAt > 12) cut = cut.slice(0, spAt);
            reply = { n: recentChat[ri].n, t: cut + (prevText.length > 44 ? "\u2026" : "") };
            break;
          }
        }
      }
      var tries = 0;
      do {
        text = fillTpl(reply && Math.random() < 0.65 ? chatPick(CHAT_REPLIES) : chatPick(CHAT_TEMPLATES));
        tries++;
      } while ((usedChatTexts[text] || text === lastChatText) && tries < 12);
      usedChatTexts[text] = 1;
      lastChatText = text;
      if (Object.keys(usedChatTexts).length > 400) usedChatTexts = {};
      var m = { n: u.n, c: u.c, seed: u.n, role: u.role, gold: u.gold, holo: u.holo, badge: u.badge, t: text, mins: 0, reply: reply, mid: newMid() };
      if (Math.random() < 0.42) {
        var emos = ["\u2764", "\uD83D\uDD25", "\uD83D\uDE02", "\uD83D\uDC40", "\uD83D\uDCAF", "\u2728"].sort(function () { return Math.random() - 0.5; });
        var nr = 1 + Math.floor(Math.random() * 2);
        m.reactions = emos.slice(0, nr).map(function (e) { return { e: e, c: 2 + Math.floor(Math.random() * 48) }; });
      }
      recentChat.push({ n: u.n, t: text });
      if (recentChat.length > 8) recentChat.shift();
      return m;
    }
    
    for (var si = 0; si < 9; si++) {
      var sm = makeAmbientMessage(si === 4 || si === 7);
      sm.mins = 36 - si * 4;
      msgs.appendChild(msgEl(sm));
      updateTicker(sm);
    }
    try {
      var mineSaved = JSON.parse(localStorage.getItem("vt-chatmine") || "[]");
      mineSaved.forEach(function (m) { if (!m.mid) m.mid = newMid(); msgs.appendChild(msgEl(m)); });
      var savedName = localStorage.getItem("vt-chatname");
      if (savedName) input.placeholder = "Message as " + savedName + "\u2026";
    } catch (e) {}
    msgs.scrollTop = msgs.scrollHeight;
    function scheduleNext() {
      setTimeout(function () {
        if (document.hidden) { scheduleNext(); return; }
        if (Math.random() < 0.1) {
          var su = chatPick(CHAT_USERS);
          var sys = document.createElement("div");
          sys.className = "chat-system";
          sys.innerHTML = "<b>" + esc(su.n) + "</b> " + (Math.random() < 0.6 ? "joined GLOBAL" : "is now watching with us");
          msgs.appendChild(sys);
          var allSys = msgs.querySelectorAll(".chat-system");
          while (allSys.length > 10) msgs.removeChild(allSys[0]);
          scrollChat();
          scheduleNext();
          return;
        }
        var mm = makeAmbientMessage(false);
        function post() {
          updateTicker(mm);
          msgs.appendChild(msgEl(mm));
          var all = msgs.querySelectorAll(".chat-msg");
          while (all.length > 60) msgs.removeChild(all[0]);
          scrollChat();
          scheduleNext();
        }
        if (Math.random() < 0.55) {
          var ty = document.createElement("div");
          ty.className = "chat-typing";
          ty.innerHTML = '<span class="chat-typing-name">' + esc(mm.n) + "</span><i></i><i></i><i></i>";
          msgs.appendChild(ty);
          scrollChat();
          setTimeout(function () { ty.remove(); post(); }, 1100 + mm.t.length * 16 + Math.random() * 800);
        } else post();
      }, 3800 + Math.random() * 5200);
    }
    scheduleNext();
    var online = 1284;
    setInterval(function () {
      online = Math.max(900, Math.min(2400, online + Math.floor(Math.random() * 25) - 12));
      countEl.textContent = online.toLocaleString() + " here";
      if (tickCount) tickCount.textContent = online.toLocaleString();
    }, 5000);
    countEl.textContent = online.toLocaleString() + " here";
    /* music bar: wired to the real BGM audio element (same player as the topbar note) */
    var titleEl = panel.querySelector("#chatTrackTitle");
    var artistEl = panel.querySelector("#chatTrackArtist");
    var timeEl2 = panel.querySelector("#chatTrackTime");
    var fillEl = panel.querySelector("#chatMusicFill");
    var eqEl = panel.querySelector("#chatEq");
    var playBtn = panel.querySelector("#chatPlay");
    var PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
    var PAUSE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
    function fmtTrackTime(s) {
      if (!isFinite(s) || s < 0) s = 0;
      s = Math.floor(s);
      return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2);
    }
    function bgmCtl() {
      try { return VT._bgm || null; } catch (e) { return null; }
    }
    function syncChatMusic() {
      var bgm = bgmCtl();
      if (!bgm || !bgm.audio) return;
      var tr = bgm.tracks[bgm.getIndex()];
      if (tr) {
        titleEl.textContent = tr.t;
        artistEl.textContent = tr.a + " \u00b7 Pixabay";
      }
      var au2 = bgm.audio;
      var cur = au2.currentTime || 0, dur = au2.duration || 0;
      timeEl2.textContent = fmtTrackTime(cur) + " / " + (dur ? fmtTrackTime(dur) : "--:--");
      fillEl.style.width = (dur ? Math.min(100, cur / dur * 100) : 0) + "%";
      var isPlaying = !au2.paused;
      playBtn.innerHTML = isPlaying ? PAUSE_SVG : PLAY_SVG;
      playBtn.setAttribute("aria-label", isPlaying ? "Pause radio" : "Play radio");
      eqEl.classList.toggle("paused", !isPlaying);
    }
    var bgm0 = bgmCtl();
    if (bgm0 && bgm0.audio) {
      bgm0.audio.addEventListener("timeupdate", syncChatMusic);
      bgm0.audio.addEventListener("loadedmetadata", syncChatMusic);
      bgm0.audio.addEventListener("play", syncChatMusic);
      bgm0.audio.addEventListener("pause", syncChatMusic);
    }
    playBtn.addEventListener("click", function () {
      var b = bgmCtl();
      if (b) { b.toggle(); setTimeout(syncChatMusic, 350); }
    });
    panel.querySelector("#chatShuffle").addEventListener("click", function () {
      var b = bgmCtl();
      if (b) { b.next(); setTimeout(syncChatMusic, 350); }
    });
    syncChatMusic();
    setInterval(syncChatMusic, 1000);
    /* panel controls */
    function closePanel() { panel.classList.remove("open"); }
    panel.querySelector("#chatClose").addEventListener("click", closePanel);
    panel.querySelector("#chatExpand").addEventListener("click", function () { panel.classList.toggle("wide"); });
    function showRules() { toast("Be kind, no spam \u00b7 mark spoilers with [spoiler] tags"); }
    panel.querySelector("#chatRules").addEventListener("click", showRules);
    panel.querySelector("#chatHelp").addEventListener("click", showRules);
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") closePanel(); });
    document.querySelectorAll('[data-action="chat"]').forEach(function (lb) {
      lb.addEventListener("click", function () {
        document.body.classList.remove("side-open");
        panel.classList.toggle("open");
        if (panel.classList.contains("open")) { scrollChat(); setTimeout(function () { input.focus(); }, 200); }
      });
    });
    msgs.addEventListener("click", function (e) {
      var rb = e.target.closest ? e.target.closest(".chat-reaction") : null;
      if (rb) {
        var wrap = rb.closest(".chat-msg");
        var key = (wrap ? wrap.getAttribute("data-mid") || "" : "") + "|" + (rb.getAttribute("data-e") || "");
        var mine2 = loadMyReactions();
        var at = mine2.indexOf(key);
        var parts = rb.textContent.trim().split(/\s+/);
        var cnt = parseInt(parts[parts.length - 1], 10) || 0;
        var emo = rb.getAttribute("data-e") || parts[0];
        if (at > -1) {
          cnt = Math.max(0, cnt - 1);
          rb.classList.remove("reacted");
          rb.setAttribute("aria-pressed", "false");
          mine2.splice(at, 1);
        } else {
          cnt = cnt + 1;
          rb.classList.add("reacted");
          rb.setAttribute("aria-pressed", "true");
          mine2.push(key);
        }
        saveMyReactions(mine2);
        rb.textContent = emo + " " + cnt;
        rb.classList.remove("pop");
        void rb.offsetWidth;
        rb.classList.add("pop");
        return;
      }
      var sp = e.target.closest ? e.target.closest(".chat-spoiler") : null;
      if (sp) sp.classList.toggle("open");
    });
    panel.querySelector("#chatForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var v = input.value.trim();
      if (!v) return;
      var name = null;
      try {
        if (VT._auth && VT._auth.displayName()) name = VT._auth.displayName();
      } catch (err) {}
      if (!name) { try { name = localStorage.getItem("vt-chatname"); } catch (err) {} }
      if (!name) {
        name = "Guest-" + Math.floor(1000 + Math.random() * 9000);
        try { localStorage.setItem("vt-chatname", name); } catch (err) {}
        input.placeholder = "Message as " + name + "\u2026";
        toast("Posting as " + name);
      }
      var effColor = "#a3e635";
      try {
        var ep = VT._auth && VT._auth.profile;
        if (ep) {
          if (ep.effect === "spiral") effColor = "#38bdf8";
          else if (ep.effect === "bolt") effColor = "#f87171";
          else if (ep.effect === "moon") effColor = "#a5b4fc";
        }
      } catch (err) {}
      var mine = { n: name, c: effColor, seed: name, t: v, mins: 0, mid: newMid() };
      updateTicker(mine, true);
      msgs.appendChild(msgEl(mine));
      scrollChat();
      input.value = "";
      try {
        var arr = JSON.parse(localStorage.getItem("vt-chatmine") || "[]");
        arr.push(mine);
        localStorage.setItem("vt-chatmine", JSON.stringify(arr.slice(-30)));
      } catch (err) {}
    });
    if (/[?&]chat=1/.test(location.search)) panel.classList.add("open");
  }
  /* ---- news ticker popup (rotating headlines, 4s each, fades out) ---- */
  function initNewsTicker() {
    if (document.getElementById("newsTicker")) return;
    if (/\/news(\.html)?($|[?#])/.test(location.pathname)) return;
    if (/^\/((settings|help|profile)(\.html)?)($|[?#])/.test(location.pathname)) return;
    try { if (sessionStorage.getItem("vt-news-tick-off")) return; } catch (e) {}
    var SHORT = { ann: "ANN", ac: "Anime Corner", mal: "MAL" };
    var el = document.createElement("button");
    el.type = "button";
    el.className = "news-ticker";
    el.id = "newsTicker";
    el.setAttribute("aria-label", "Open anime news");
    el.innerHTML = '<span class="news-tick-ava"></span><span class="news-tick-name"></span><span class="news-tick-text"></span><span class="news-tick-time"></span><span class="news-tick-close" role="button" aria-label="Dismiss news popup">\u00d7</span>';
    document.body.appendChild(el);
    var items = [], idx = 0, hideTimer = null, nextTimer = null, off = false;
    function ago(ts) {
      if (!ts) return "";
      var d = Math.floor((Date.now() - ts) / 1000);
      if (d < 60) return "now";
      if (d < 3600) return Math.floor(d / 60) + "m";
      if (d < 86400) return Math.floor(d / 3600) + "h";
      return Math.floor(d / 86400) + "d";
    }
    function showNext() {
      if (off || document.hidden || !items.length) return;
      var it = items[idx % items.length];
      idx++;
      var ava = el.querySelector(".news-tick-ava");
      ava.textContent = (SHORT[it.source] || "N").charAt(0);
      ava.className = "news-tick-ava src-" + it.source;
      el.setAttribute("data-src", it.source || "");
      el.querySelector(".news-tick-name").textContent = SHORT[it.source] || it.sourceName || "";
      el.querySelector(".news-tick-text").textContent = it.title || "";
      el.querySelector(".news-tick-time").textContent = ago(it.ts);
      el.classList.remove("swap");
      void el.offsetWidth;
      el.classList.add("show", "swap");
      clearTimeout(hideTimer);
      clearTimeout(nextTimer);
      hideTimer = setTimeout(function () {
        el.classList.remove("show");
        nextTimer = setTimeout(showNext, 7000);
      }, 4000);
    }
    el.addEventListener("click", function (e) {
      if (e.target.closest && e.target.closest(".news-tick-close")) {
        off = true;
        try { sessionStorage.setItem("vt-news-tick-off", "1"); } catch (err) {}
        el.classList.remove("show");
        return;
      }
      location.href = "/news";
    });
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && !off && items.length && !el.classList.contains("show")) {
        clearTimeout(nextTimer);
        nextTimer = setTimeout(showNext, 1500);
      }
    });
    fetchNews(false).then(function (r) {
      items = (r.items || []).slice(0, 12);
      if (items.length) setTimeout(showNext, 2500);
    }).catch(function () {});
  }
  function initFooter() {
    if (document.querySelector(".vt-footer")) return;
    function pxMap(rows, pal) {
      var by = {};
      rows.forEach(function (r, y) {
        for (var x = 0; x < r.length; x++) {
          var ch = r.charAt(x);
          if (!pal[ch]) continue;
          (by[ch] = by[ch] || []).push([x, y, 1, 1]);
        }
      });
      var s = "";
      Object.keys(by).forEach(function (ch) { s += '<path fill="' + pal[ch] + '" d="' + pxRects(by[ch]) + '"/>'; });
      return '<svg viewBox="0 0 ' + rows[0].length + " " + rows.length + '" shape-rendering="crispEdges" aria-hidden="true">' + s + "</svg>";
    }
    var tree = pxMap([
      "....Y....",
      "....G....",
      "...GYG...",
      "..GGGGG..",
      ".GRGGYGG.",
      "..GGGGG..",
      ".GGGRGGG.",
      "..GYGGG..",
      "GGGGGGGGG",
      "....B....",
      "...BBB..."
    ], { G: "#1f9d55", B: "#7c4a21", Y: "#ffd700", R: "#e8384f" });
    var snowman = pxMap([
      "..KKK..",
      "..KKK..",
      ".KKKKK.",
      "..WWW..",
      ".WWWWW.",
      ".KWKWK.",
      "..OW...",
      "KRRRRRK",
      ".WWWWW.",
      "KWWKWWK",
      ".WWWWW."
    ], { W: "#ffffff", K: "#14141c", R: "#e8384f", O: "#fb923c" });
    function gift(box, rib) {
      return pxMap([
        ".Y...Y.",
        "..YYY..",
        ".BBBBB.",
        "BBBYBBB",
        "BBBYBBB",
        "BBBBBBB"
      ], { B: box, Y: rib });
    }
    var ftr = document.createElement("footer");
    ftr.className = "vt-footer";
    ftr.setAttribute("aria-label", "VerseTube");
    ftr.innerHTML =
      '<div class="vt-foot-scene" aria-hidden="true">' +
      '<span class="vt-foot-item sm">' + tree + "</span>" +
      '<span class="vt-foot-item lg">' + tree + "</span>" +
      '<span class="vt-foot-item man">' + snowman + "</span>" +
      '<span class="vt-foot-logo"><span class="vt-foot-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5v14l11-7z" fill="#fff"/></svg></span>' +
      '<span class="vt-foot-word"><span class="fw-a">VERSE</span><span class="fw-b">TUBE</span></span></span>' +
      '<span class="vt-foot-item gift">' + gift("#e8384f", "#ffd700") + "</span>" +
      '<span class="vt-foot-item gift sm">' + gift("#16a34a", "#ffffff") + "</span>" +
      '<span class="vt-foot-item lg">' + tree + "</span>" +
      '<span class="vt-foot-item sm">' + tree + "</span>" +
      '<span class="vt-foot-ground"></span>' +
      "</div>";
    var main = document.querySelector("#main");
    if (main && main.parentNode) main.parentNode.insertBefore(ftr, main.nextSibling);
  }
  var winterStarted = false;
  function initWinter() {
    if (winterStarted || !document.body) return;
    winterStarted = true;
    try { document.documentElement.setAttribute("data-snowspin", localStorage.getItem("vt-snowspin") === "off" ? "off" : "on"); } catch (e) {}
    ensureLoadBar();
    var snowOn = true;
    try { snowOn = localStorage.getItem("vt-snow") !== "off"; } catch (e) {}
    if (!snowOn) document.body.classList.add("no-winter");
    if (snowOn) {
      var lights = document.createElement("div");
      lights.className = "vt-lights";
      lights.setAttribute("aria-hidden", "true");
      document.body.appendChild(lights);
    }
    initChrome();
    initBGM();
    if (snowOn) {
      positionWinterChrome();
      buildLights();
      /* garland parent is set by positionWinterChrome (pill on desktop,
         topbar on mobile) with CSS inset ends — always attached. */
      initSnowfall();
      initSanta();
      document.querySelectorAll(".navigation").forEach(function (nav) {
        if (nav.querySelector(".vt-snowcap")) return;
        var cap = document.createElement("span");
        cap.className = "vt-snowcap";
        cap.setAttribute("aria-hidden", "true");
        cap.innerHTML = snowCapSVG(false);
        nav.appendChild(cap);
      });
    }
    initDetailSwipe();
    initDragScroll();
    initImgFade();
    initShelfButtons();
    initScrollTop();
    autoVideos();
    initFeedback();
    initChat();
    initNewsTicker();
    if (window.VTAuthUI) VTAuthUI.init();
    try {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).then(function (reg) {
          window.__vtSW = reg;
          try { reg.update().catch(function () {}); } catch (e) {}
          try {
            navigator.serviceWorker.ready.then(function (r2) {
              if (r2 && r2.active) r2.active.postMessage({ type: "BACKFILL" });
            }).catch(function () {});
          } catch (e) {}
          if (reg.waiting) {
            try { reg.waiting.postMessage({ type: "SKIP_WAITING" }); } catch (e) {}
          }
          reg.addEventListener("updatefound", function () {
            var nw = reg.installing;
            if (!nw) return;
            nw.addEventListener("statechange", function () {
              if (nw.state === "installed" && navigator.serviceWorker.controller) {
                try { nw.postMessage({ type: "SKIP_WAITING" }); } catch (e) {}
              }
            });
          });
        }).catch(function (err) {
          try { console.warn("[vt-sw] register failed", err && err.message); } catch (e) {}
        });
      }
    } catch (e) {}
    initFooter();
    var layoutParam = /[?&]layout=(re-blue|re-green|re|std)/.exec(location.search);
    var storedLayout = "std";
    try { storedLayout = localStorage.getItem("vt-layout") || "std"; } catch (e) {}
    var initLayout = layoutParam ? layoutParam[1] : storedLayout;
    if (initLayout === "re") initLayout = "re-green";
    var iceParam = /[?&]ice=(blue|green)/.exec(location.search);
    var iceMode = iceParam ? iceParam[1] : "green";
    if (!iceParam) { try { iceMode = localStorage.getItem("vt-ice") || "green"; } catch (e) {} }
    document.body.classList.toggle("ice-blue", iceMode === "blue");
    document.body.classList.toggle("ice-green", iceMode !== "blue");
    setLayoutMode(initLayout, true);
    document.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && (e.key === "s" || e.key === "S")) {
        var inp = document.getElementById("topSearch");
        if (inp) { e.preventDefault(); document.body.classList.add("search-open"); inp.focus(); }
      }
    });
    placeGliders();
    observeReveals(document);
    document.addEventListener("click", function (e) {
      var b = e.target.closest ? e.target.closest(".navigation .nav-button,.filter-tabs button,.detail-tabs button") : null;
      if (b) setTimeout(placeGliders, 0);
    });
    var rto = null;
    window.addEventListener("resize", function () {
      clearTimeout(rto);
      rto = setTimeout(function () { positionWinterChrome(); buildLights(); placeGliders(); }, 160);
    });
    window.addEventListener("scroll", function () {
      if (!(window.scrollY > 0)) positionWinterChrome();
    }, { passive: true });
    if (typeof MutationObserver !== "undefined") {
      var mto = null;
      var mo = new MutationObserver(function () {
        clearTimeout(mto);
        mto = setTimeout(function () { placeGliders(); observeReveals(document); }, 140);
      });
      mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    }
  }
  if (document.readyState === "complete") setTimeout(initWinter, 0);
  else document.addEventListener("DOMContentLoaded", initWinter);

  /* ---------- nav active state + footer year ---------- */
  function initNav(page) {
    document.querySelectorAll(".navigation .nav-button").forEach(function (a) {
      if (a.getAttribute("data-page") === page) a.classList.add("active");
      else a.classList.remove("active");
    });
    document.querySelectorAll(".re-rail .rail-btn[data-page]").forEach(function (a) {
      a.classList.toggle("active", a.getAttribute("data-page") === page);
    });
    var vc = document.getElementById("navVideoCount");
    if (vc && window.VIDEOS) vc.textContent = VIDEOS.length;
    var y = document.getElementById("year");
    if (y) y.textContent = new Date().getFullYear();
    var label = document.getElementById("crumbTitle");
    if (label && !label.textContent) label.textContent = page.charAt(0).toUpperCase() + page.slice(1);
    setTimeout(placeGliders, 0);
  }

  return {
    THEMES: THEMES, getTheme: getTheme, setTheme: setTheme, initTheme: initTheme,
    toast: toast, cacheGet: cacheGet, cacheSet: cacheSet, fetchJSON: fetchJSON, esc: esc,
    fandom: fandom, fandomSearch: fandomSearch, fandomImage: fandomImage,
    wikitextSummary: wikitextSummary, fandomSummary: fandomSummary,
    anilist: anilist, anilistAnime: anilistAnime, anilistCharacter: anilistCharacter,
    anilistBrowse: anilistBrowse, anilistMediaCharacters: anilistMediaCharacters,
    anilistCharacterSearch: anilistCharacterSearch,
    jikan: jikan, relatedVideos: relatedVideos, miniVideoHTML: miniVideoHTML, bindMiniVideos: bindMiniVideos,
    openDetail: openDetail, initDialog: initDialog, Player: Player, initNav: initNav, setArt: setArt,
    thumbFail: thumbFail, openCharacter: openCharacter, charName: charName, wikiText: wikiText, _detailChars: [],
    heroesCharacter: heroesCharacter, enrichCharacterFile: enrichCharacterFile, injectCharFile: injectCharFile,
    fetchNews: fetchNews, NEWS_FEEDS: NEWS_FEEDS, enrichNewsImages: enrichNewsImages,
    setLayoutMode: setLayoutMode, openAbout: openAbout
  };
})();
