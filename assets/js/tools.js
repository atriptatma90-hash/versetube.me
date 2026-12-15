/* Homepage franchise tools: Watch Order, Sequel Locator, Anime Quiz (live AniList). */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function esc(s) { return VT.esc(s); }
  function titleOf(m) {
    var t = m && m.title;
    if (typeof t === "string") return t || "Untitled";
    return (t && (t.english || t.romaji)) || "Untitled";
  }
  function dateKey(d) {
    if (!d || !d.year) return 99999999;
    return d.year * 10000 + ((d.month || 1) * 100) + (d.day || 1);
  }
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function fmtDate(d) {
    if (!d || !d.year) return "TBA";
    var s = "";
    if (d.day) s += d.day + " ";
    if (d.month) s += MONTHS[d.month - 1] + " ";
    return s + d.year;
  }
  function metaOf(m) {
    var parts = [fmtDate(m.startDate)];
    if (m.format) parts.push(String(m.format).replace(/_/g, " "));
    if (m.episodes) parts.push(m.episodes + " ep");
    if (m.averageScore) parts.push("\u2605 " + (m.averageScore / 10).toFixed(1));
    return parts.join(" \u00b7 ");
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function thumbInto(row, m) {
    var art = row.querySelector(".wo-thumb");
    var cover = m.coverImage && (m.coverImage.large || m.coverImage.extraLarge);
    if (art && cover) VT.setArt(art, cover, titleOf(m));
  }
  var REL_LABEL = {
    PREQUEL: "Prequel", SEQUEL: "Sequel", SIDE_STORY: "Side story", SPIN_OFF: "Spin-off",
    ALTERNATIVE: "Alternative", ADAPTATION: "Adaptation", SUMMARY: "Summary",
    COMPILATION: "Compilation", CHARACTER: "Character", OTHER: "Related"
  };
  var REL_FIELDS = "id type title { english romaji } coverImage { large extraLarge } bannerImage startDate { year month day } format episodes averageScore seasonYear popularity";

  /* Shared anime search dropdown. onPick(media) fires on selection. */
  function attachSearch(input, drop, onPick) {
    if (!input || !drop) return;
    var timer = null, seq = 0;
    function hide() { drop.classList.remove("open"); drop.innerHTML = ""; }
    input.addEventListener("input", function () {
      clearTimeout(timer);
      var q = input.value.trim();
      if (q.length < 2) { hide(); return; }
      var my = ++seq;
      timer = setTimeout(function () {
        VT.anilistBrowse({ sort: ["SEARCH_MATCH"], search: q }).then(function (r) {
          if (my !== seq) return;
          var list = (r.list || []).slice(0, 6);
          if (!list.length) { hide(); return; }
          drop.innerHTML = list.map(function (m, i) {
            var cover = m.coverImage && (m.coverImage.large || m.coverImage.extraLarge);
            var sub = [m.seasonYear || "", m.format ? String(m.format).replace(/_/g, " ") : "", m.episodes ? m.episodes + " ep" : ""].filter(Boolean).join(" \u00b7 ");
            return '<button type="button" class="tool-drop-item" data-pick="' + i + '">' +
              (cover ? '<img src="' + esc(cover) + '" alt="" loading="lazy">' : "") +
              "<span><strong>" + esc(titleOf(m)) + "</strong><small>" + esc(sub) + "</small></span></button>";
          }).join("");
          drop.classList.add("open");
          drop.querySelectorAll("[data-pick]").forEach(function (b) {
            b.addEventListener("click", function () {
              var m = list[+b.getAttribute("data-pick")];
              hide();
              if (m) onPick(m);
            });
          });
        }).catch(function () { hide(); });
      }, 350);
    });
    input.addEventListener("keydown", function (e) { if (e.key === "Escape") hide(); });
    document.addEventListener("click", function (e) {
      if (!e.target.closest || (!e.target.closest("#" + drop.id) && e.target !== input)) hide();
    });
  }

  /* ---------- Watch Order ---------- */
  var REL_Q = "query ($id: Int) { Media(id: $id, type: ANIME) { " + REL_FIELDS +
    " relations { edges { relationType node { " + REL_FIELDS + " } } } } }";
  function relLabel(r) { return REL_LABEL[r] || "Related"; }
  function loadWatchOrder(media) {
    var out = $("woResults"), status = $("woStatus");
    if (!out) return;
    out.innerHTML = "";
    if (status) status.textContent = "Tracing relations for " + titleOf(media) + "...";
    var visited = new Map();
    var start = { media: media, depth: 0, rel: "SELECTED", from: "" };
    visited.set(media.id, start);
    var queue = [start];
    function step() {
      if (!queue.length || visited.size >= 48) {
        renderWatchOrder(visited);
        return;
      }
      var item = queue.shift();
      if (item.depth >= 2) { step(); return; }
      VT.anilist(REL_Q, { id: item.media.id }, "wo:" + item.media.id).then(function (r) {
        var edges = (((r.data || {}).Media || {}).relations || {}).edges || [];
        edges.forEach(function (e) {
          var n = e.node;
          if (!n || !n.id || visited.has(n.id) || visited.size >= 48) return;
          if (n.type && n.type !== "ANIME") return;
          if (e.relationType === "CHARACTER") return;
          var entry = { media: n, depth: item.depth + 1, rel: e.relationType || "OTHER", from: titleOf(item.media) };
          visited.set(n.id, entry);
          queue.push(entry);
        });
        step();
      }).catch(function () { step(); });
    }
    step();
  }
  function renderWatchOrder(visited) {
    var out = $("woResults"), status = $("woStatus");
    var items = Array.from(visited.values()).sort(function (a, b) {
      return dateKey(a.media.startDate) - dateKey(b.media.startDate) || titleOf(a.media).localeCompare(titleOf(b.media));
    });
    out.innerHTML = items.map(function (it) {
      var via = it.depth === 0 ? "Starting point" : relLabel(it.rel) + " of " + it.from;
      return '<button type="button" class="wo-row' + (it.depth === 0 ? " sel" : "") + '" data-woid="' + it.media.id + '">' +
        '<span class="wo-thumb"><span class="letter-fallback">' + esc(titleOf(it.media).charAt(0)) + "</span></span>" +
        '<span class="wo-main"><strong>' + esc(titleOf(it.media)) + "</strong><small>" + esc(metaOf(it.media)) + " \u00b7 " + esc(via) + "</small></span>" +
        '<span class="rel-badge rel-' + esc(it.rel) + '">' + esc(relLabel(it.rel)) + "</span></button>";
    }).join("");
    items.forEach(function (it, i) {
      var row = out.querySelector('[data-woid="' + it.media.id + '"]');
      if (row) thumbInto(row, it.media);
    });
    out.querySelectorAll("[data-woid]").forEach(function (b) {
      b.addEventListener("click", function () {
        var it = visited.get(+b.getAttribute("data-woid"));
        if (!it) return;
        var inp = $("woSearch");
        if (inp) inp.value = titleOf(it.media);
        loadWatchOrder(it.media);
      });
    });
    if (status) {
      status.textContent = items.length + (items.length === 1 ? " title" : " titles") + " in chronological order." +
        (visited.size >= 48 ? " Showing the closest 48 related titles." : "");
    }
  }

  /* ---------- Sequel Locator ---------- */
  var manualWatched = [];
  try { manualWatched = JSON.parse(localStorage.getItem("vt:watched") || "[]") || []; } catch (e) { manualWatched = []; }
  var suggestions = new Map();
  function saveManual() {
    try { localStorage.setItem("vt:watched", JSON.stringify(manualWatched)); } catch (e) {}
  }
  function renderChips() {
    var wrap = $("seqChips");
    if (!wrap) return;
    wrap.innerHTML = manualWatched.map(function (m) {
      return '<span class="seq-chip">' + esc(m.title) + '<button type="button" data-unwatch="' + m.id + '" aria-label="Remove ' + esc(m.title) + '">\u00d7</button></span>';
    }).join("");
    wrap.querySelectorAll("[data-unwatch]").forEach(function (b) {
      b.addEventListener("click", function () {
        var id = +b.getAttribute("data-unwatch");
        manualWatched = manualWatched.filter(function (m) { return m.id !== id; });
        saveManual();
        renderChips();
      });
    });
  }
  function addManual(m) {
    var title = titleOf(m);
    if (manualWatched.some(function (x) { return x.id === m.id; })) { VT.toast(title + " is already in your watched list."); return; }
    manualWatched.push({ id: m.id, title: title });
    saveManual();
    renderChips();
    if (suggestions.has(m.id)) { suggestions.delete(m.id); renderSuggestions(); }
    VT.toast("Added " + title + " to watched titles.");
  }
  function relBatch(ids) {
    var vars = {}, parts = [];
    ids.forEach(function (id, i) {
      vars["i" + i] = id;
      parts.push("m" + i + ": Media(id: $i" + i + ") { id title { english romaji } relations { edges { relationType node { " + REL_FIELDS + " } } } }");
    });
    var q = "query(" + ids.map(function (_, i) { return "$i" + i + ":Int"; }).join(",") + "){ " + parts.join(" ") + " }";
    return VT.anilist(q, vars, "seqrel:" + ids.join(",")).then(function (r) { return r.data || {}; });
  }
  function renderSuggestions() {
    var out = $("seqResults");
    if (!out) return;
    var list = Array.from(suggestions.values()).sort(function (a, b) {
      return dateKey(a.node.startDate) - dateKey(b.node.startDate) || titleOf(a.node).localeCompare(titleOf(b.node));
    });
    out.innerHTML = list.map(function (s) {
      return '<div class="wo-row" style="cursor:default">' +
        '<span class="wo-thumb"><span class="letter-fallback">' + esc(titleOf(s.node).charAt(0)) + "</span></span>" +
        '<span class="wo-main"><strong>' + esc(titleOf(s.node)) + "</strong><small>" + esc(metaOf(s.node)) + " \u00b7 after " + esc(s.from) + "</small></span>" +
        '<span class="rel-badge rel-' + esc(s.rel) + '">' + esc(relLabel(s.rel)) + "</span>" +
        '<span class="seq-actions"><a class="button" href="/anime?s=' + s.node.id + '">Open</a>' +
        '<button type="button" class="button" data-addseq="' + s.node.id + '">Watched</button></span></div>';
    }).join("");
    list.forEach(function (s) {
      var row = out.querySelector("[data-addseq='" + s.node.id + "']");
      var wrapRow = row ? row.closest(".wo-row") : null;
      if (wrapRow) thumbInto(wrapRow, s.node);
    });
    out.querySelectorAll("[data-addseq]").forEach(function (b) {
      b.addEventListener("click", function () {
        var s = suggestions.get(+b.getAttribute("data-addseq"));
        if (s) addManual(s.node);
      });
    });
  }
  async function scanSequels() {
    var status = $("seqStatus"), btn = $("seqScan"), userInput = $("seqUser");
    if (!status || !btn) return;
    var username = userInput ? userInput.value.trim() : "";
    var watched = new Map();
    manualWatched.forEach(function (m) { watched.set(m.id, m.title); });
    var note = "";
    btn.disabled = true;
    btn.textContent = "Scanning";
    try {
      if (username) {
        try {
          var ur = await VT.anilist("query ($name: String) { User(name: $name) { id name } }", { name: username }, "aluser:" + username.toLowerCase());
          var user = ur.data && ur.data.User;
          if (!user) throw new Error("user not found");
          var listIds = [];
          try {
            var lr = await VT.anilist("query ($id: Int) { MediaListList(userId: $id, type: ANIME, sort: UPDATED_DESC) { lists { entries { mediaId status updatedAt } } } }", { id: user.id }, "alulist:" + user.id);
            listIds = flattenList(lr.data);
          } catch (e) {
            var lr2 = await VT.anilist("query ($id: Int) { MediaListList(userId: $id, type: ANIME) { lists { entries { mediaId status } } } }", { id: user.id }, "alulist2:" + user.id);
            listIds = flattenList(lr2.data);
          }
          listIds.forEach(function (id) { if (!watched.has(id)) watched.set(id, ""); });
          try { localStorage.setItem("vt:aluser", username); } catch (e) {}
        } catch (e) {
          note = "AniList list unavailable. Check the spelling or list privacy. Showing titles added here. ";
        }
      }
      if (!watched.size) {
        status.textContent = "Enter an AniList username or add watched titles above.";
        return;
      }
      var ids = Array.from(watched.keys()).slice(0, 240);
      suggestions = new Map();
      var RELPRI = { SEQUEL: 0, SIDE_STORY: 1, SPIN_OFF: 2 };
      for (var i = 0; i < ids.length; i += 10) {
        var chunk = ids.slice(i, i + 10);
        status.textContent = note + "Scanning " + Math.min(i + 10, ids.length) + " of " + ids.length + " titles...";
        var data = await relBatch(chunk).catch(function () { return {}; });
        chunk.forEach(function (id, k) {
          var m = data["m" + k];
          if (!m) return;
          var edges = (((m || {}).relations || {}).edges) || [];
          edges.forEach(function (e) {
            if (["SEQUEL", "SIDE_STORY", "SPIN_OFF"].indexOf(e.relationType) < 0) return;
            var n = e.node;
            if (!n || !n.id || watched.has(n.id)) return;
            if (n.type && n.type !== "ANIME") return;
            var cur = suggestions.get(n.id);
            if (!cur || RELPRI[e.relationType] < RELPRI[cur.rel]) {
              suggestions.set(n.id, { node: n, rel: e.relationType, from: titleOf(m) });
            }
          });
        });
      }
      renderSuggestions();
      status.textContent = note + (suggestions.size
        ? suggestions.size + (suggestions.size === 1 ? " related title" : " related titles") + " not on your list, oldest first."
        : "No missing sequels found in the titles scanned.");
    } finally {
      btn.disabled = false;
      btn.textContent = "Scan";
    }
  }
  function flattenList(data) {
    var ids = [], seen = {};
    var lists = (((data || {}).MediaListList || {}).lists) || [];
    lists.forEach(function (g) {
      ((g || {}).entries || []).forEach(function (en) {
        if (en && en.mediaId && !seen[en.mediaId]) { seen[en.mediaId] = 1; ids.push(en.mediaId); }
      });
    });
    return ids;
  }

  /* ---------- Anime Quiz ---------- */
  var QUIZ_SERIES_Q = "query ($p: Int) { Page(page: $p, perPage: 40) { media(type: ANIME, sort: POPULARITY_DESC) { " + REL_FIELDS + " genres } } }";
  var QUIZ_CHAR_Q = "query ($p: Int) { Page(page: $p, perPage: 40) { characters(sort: FAVOURITES_DESC) { id name { full userPreferred } image { large } media(perPage: 1, type: ANIME) { nodes { title { english romaji } } } } } }";
  var quiz = { mode: "character", score: 0, streak: 0, bestStreak: 0, q: 0, total: 10, current: null, locked: true, timer: null, timeLeft: 15, pool: [], used: {}, loading: false, gen: 0 };
  function preloadQuizImg(url) {
    return new Promise(function (resolve) {
      var im = new Image(), done = false;
      function fin(ok) { if (done) return; done = true; resolve(ok); }
      im.onload = function () { fin(true); };
      im.onerror = function () { fin(false); };
      im.decoding = "async";
      try { im.referrerPolicy = "no-referrer"; } catch (e) {}
      im.src = url;
      setTimeout(function () { fin(!!(im.complete && im.naturalWidth > 0)); }, 8000);
    });
  }
  function quizBest() {
    try { return JSON.parse(localStorage.getItem("vt:quizbest") || "{}") || {}; } catch (e) { return {}; }
  }
  function quizBestText() {
    var b = quizBest();
    return { character: b.character || 0, series: b.series || 0 };
  }
  function refreshQuizBest() {
    var el = $("quizBest");
    if (!el) return;
    var b = quizBestText();
    el.textContent = "Best: Character " + b.character + "/10 \u00b7 Series " + b.series + "/10";
  }
  function quizStopTimer() {
    if (quiz.timer) { clearInterval(quiz.timer); quiz.timer = null; }
  }
  function quizSetFeedback(t) { var f = $("quizFeedback"); if (f) f.textContent = t || ""; }
  async function fetchQuizPool(mode) {
    var page = 1 + Math.floor(Math.random() * 12);
    if (mode === "series") {
      var r = await VT.anilist(QUIZ_SERIES_Q, { p: page }, "quiz-series:" + page);
      var list = (((r.data || {}).Page || {}).media || []).filter(function (m) { return m && m.coverImage && (m.coverImage.extraLarge || m.coverImage.large); });
      return list.map(function (m) {
        return { id: m.id, name: titleOf(m), img: m.coverImage.extraLarge || m.coverImage.large, hint: [m.format ? String(m.format).replace(/_/g, " ") : "", m.seasonYear || "", (m.genres || []).slice(0, 2).join(" \u00b7 ")].filter(Boolean).join(" \u00b7 ") };
      });
    }
    var rc = await VT.anilist(QUIZ_CHAR_Q, { p: page }, "quiz-char:" + page);
    var chars = (((rc.data || {}).Page || {}).characters || []).filter(function (c) { return c && c.image && c.image.large && c.name; });
    return chars.map(function (c) {
      var med = c.media && c.media.nodes && c.media.nodes[0];
      return {
        id: c.id,
        name: c.name.userPreferred || c.name.full || "Unknown",
        img: c.image.large,
        hint: med ? ("From " + (med.title.english || med.title.romaji || "")) : ""
      };
    });
  }
  function quizDisplayName(item) { return item.name; }
  async function loadQuestion() {
    if (quiz.loading) return;
    quiz.loading = true;
    quiz.locked = true;
    quizStopTimer();
    var wrap = $("quizImgWrap"), opts = $("quizOptions"), next = $("quizNext"), hintBtn = $("quizHintBtn"), hintText = $("quizHintText");
    if (!wrap || !opts) { quiz.loading = false; return; }
    var gen = quiz.gen;
    wrap.className = "quiz-imgwrap" + (quiz.mode === "series" ? " series" : "");
    opts.innerHTML = "";
    quizSetFeedback("Loading question...");
    if (next) next.hidden = true;
    if (hintText) hintText.textContent = "";
    if (hintBtn) hintBtn.hidden = true;
    try {
      var tries = 0;
      while ((!quiz.pool.length || Object.keys(quiz.used).length >= quiz.pool.length) && tries < 2) {
        quiz.pool = await fetchQuizPool(quiz.mode);
        quiz.used = {};
        tries++;
      }
      if (!quiz.pool.length) throw new Error("empty pool");
      /* Pick a target whose image actually loads. Options and the timer
         only start after the picture is on screen, never on a blank box. */
      var target = null, imgOk = false, guard = 0;
      while (!imgOk && guard < 8) {
        if (gen !== quiz.gen) { quiz.loading = false; return; }
        var remaining = quiz.pool.filter(function (x) { return !quiz.used[x.id]; });
        if (!remaining.length) { quiz.pool = await fetchQuizPool(quiz.mode); quiz.used = {}; remaining = quiz.pool; }
        if (!remaining.length) break;
        target = remaining[Math.floor(Math.random() * remaining.length)];
        quiz.used[target.id] = 1;
        guard++;
        imgOk = await preloadQuizImg(target.img);
      }
      if (gen !== quiz.gen) { quiz.loading = false; return; }
      if (!target || !imgOk) throw new Error("image load failed");
      var seenNames = {}, distractors = [];
      var shuffledPool = shuffle(quiz.pool.filter(function (x) { return x.id !== target.id; }));
      for (var i = 0; i < shuffledPool.length && distractors.length < 3; i++) {
        var dn = quizDisplayName(shuffledPool[i]);
        if (!dn || dn === target.name || seenNames[dn]) continue;
        seenNames[dn] = 1;
        distractors.push(shuffledPool[i]);
      }
      if (distractors.length < 3) throw new Error("few options");
      var options = shuffle([target].concat(distractors)).map(function (x) {
        return { label: quizDisplayName(x), ok: x.id === target.id };
      });
      quiz.current = { target: target, options: options };
      wrap.innerHTML = '<span class="letter-fallback">' + esc(String(target.name).charAt(0)) + "</span>";
      VT.setArt(wrap, target.img, "");
      var qel = $("quizQ");
      if (qel) qel.textContent = quiz.mode === "character" ? "Who is this character?" : "Which anime is this?";
      opts.innerHTML = options.map(function (o, i) {
        return '<button type="button" class="quiz-opt" data-opt="' + i + '">' + (i + 1) + ". " + esc(o.label) + "</button>";
      }).join("");
      opts.querySelectorAll("[data-opt]").forEach(function (b) {
        b.addEventListener("click", function () { answerQuiz(+b.getAttribute("data-opt"), false); });
      });
      var mq = $("quizMetaQ");
      if (mq) mq.textContent = "Question " + (quiz.q + 1) + " of " + quiz.total;
      var ms = $("quizScore"); if (ms) ms.textContent = "Score " + quiz.score;
      var mk = $("quizStreak"); if (mk) mk.textContent = "Streak " + quiz.streak;
      if (hintBtn) hintBtn.hidden = !target.hint;
      quizSetFeedback("");
      quiz.locked = false;
      quiz.timeLeft = 15;
      quizUpdateTimer();
      quiz.timer = setInterval(function () {
        quiz.timeLeft -= 0.1;
        if (quiz.timeLeft <= 0) { quiz.timeLeft = 0; quizUpdateTimer(); answerQuiz(-1, true); return; }
        quizUpdateTimer();
      }, 100);
    } catch (e) {
      quizSetFeedback("Quiz data failed to load. Check your connection and try again.");
      if (next) { next.hidden = false; next.textContent = "Try again"; }
    } finally {
      quiz.loading = false;
    }
  }
  function quizUpdateTimer() {
    var bar = $("quizTimerFill");
    if (bar) bar.style.width = Math.max(0, quiz.timeLeft / 15 * 100) + "%";
  }
  function answerQuiz(sel, timedOut) {
    if (quiz.locked || !quiz.current) return;
    quiz.locked = true;
    quizStopTimer();
    var opts = quiz.current.options;
    var correctIdx = -1;
    opts.forEach(function (o, i) { if (o.ok) correctIdx = i; });
    var correct = !timedOut && sel === correctIdx;
    if (correct) {
      quiz.score++;
      quiz.streak++;
      quiz.bestStreak = Math.max(quiz.bestStreak, quiz.streak);
    } else {
      quiz.streak = 0;
    }
    var box = $("quizOptions");
    if (box) {
      box.querySelectorAll("[data-opt]").forEach(function (b) {
        var i = +b.getAttribute("data-opt");
        b.disabled = true;
        if (i === correctIdx) b.classList.add("correct");
        else if (i === sel) b.classList.add("wrong");
      });
    }
    var ms = $("quizScore"); if (ms) ms.textContent = "Score " + quiz.score;
    var mk = $("quizStreak"); if (mk) mk.textContent = "Streak " + quiz.streak;
    var answerText = opts[correctIdx] ? opts[correctIdx].label : quiz.current.target.name;
    quizSetFeedback(timedOut ? "Time up. It was " + answerText + "." : correct ? "Correct. " + answerText + "." : "Not quite. It was " + answerText + ".");
    var next = $("quizNext");
    if (next) {
      next.hidden = false;
      next.textContent = quiz.q + 1 >= quiz.total ? "See results" : "Next question";
    }
  }
  function quizNext() {
    quiz.q++;
    if (quiz.q >= quiz.total) { showQuizEnd(); return; }
    loadQuestion();
  }
  function showQuizEnd() {
    quizStopTimer();
    var game = $("quizGame"), end = $("quizEnd"), fin = $("quizFinal");
    if (game) game.hidden = true;
    if (fin) fin.textContent = "You scored " + quiz.score + " of " + quiz.total + ". Best streak: " + quiz.bestStreak + ".";
    var best = quizBest();
    best[quiz.mode] = Math.max(best[quiz.mode] || 0, quiz.score);
    try { localStorage.setItem("vt:quizbest", JSON.stringify(best)); } catch (e) {}
    refreshQuizBest();
    if (end) end.hidden = false;
  }
  function startQuiz() {
    quizStopTimer();
    quiz.gen++;
    quiz.score = 0; quiz.streak = 0; quiz.bestStreak = 0; quiz.q = 0;
    quiz.pool = []; quiz.used = {}; quiz.current = null; quiz.locked = true;
    var start = $("quizStart"), game = $("quizGame"), end = $("quizEnd");
    if (start) start.hidden = true;
    if (end) end.hidden = true;
    if (game) game.hidden = false;
    loadQuestion();
  }
  function resetQuizToStart() {
    quizStopTimer();
    quiz.gen++;
    quiz.locked = true;
    var start = $("quizStart"), game = $("quizGame"), end = $("quizEnd");
    if (start) start.hidden = false;
    if (game) game.hidden = true;
    if (end) end.hidden = true;
    refreshQuizBest();
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (typeof VT === "undefined") return;
    /* Land on the requested tool section when arriving via /#toolQuiz etc.
       Native fragment scrolling is unreliable here (smooth behavior plus
       the spotlight hero resizing after load), so jump instantly. */
    try {
      var hid = location.hash;
      if (hid === "#toolWatch" || hid === "#toolSequel" || hid === "#toolQuiz") {
        var ht = document.querySelector(hid);
        if (ht) {
          setTimeout(function () {
            try { ht.scrollIntoView({ behavior: "instant", block: "start" }); }
            catch (e) { ht.scrollIntoView(); }
          }, 120);
        }
      }
    } catch (e) {}
    /* Watch Order */
    attachSearch($("woSearch"), $("woDrop"), function (m) {
      var inp = $("woSearch");
      if (inp) inp.value = titleOf(m);
      loadWatchOrder(m);
    });
    /* Sequel Locator */
    renderChips();
    var savedUser = "";
    try { savedUser = localStorage.getItem("vt:aluser") || ""; } catch (e) {}
    var userInp = $("seqUser");
    if (userInp && savedUser) userInp.value = savedUser;
    attachSearch($("seqAddSearch"), $("seqDrop"), function (m) {
      addManual(m);
      var inp = $("seqAddSearch");
      if (inp) inp.value = "";
    });
    var scanBtn = $("seqScan");
    if (scanBtn) scanBtn.addEventListener("click", function () { scanSequels(); });
    if (userInp) userInp.addEventListener("keydown", function (e) { if (e.key === "Enter") scanSequels(); });
    /* Quiz */
    document.querySelectorAll("[data-quiz-mode]").forEach(function (b) {
      b.addEventListener("click", function () {
        quiz.mode = b.getAttribute("data-quiz-mode");
        document.querySelectorAll("[data-quiz-mode]").forEach(function (x) { x.classList.toggle("active", x === b); });
        resetQuizToStart();
      });
    });
    var qs = $("quizStartBtn");
    if (qs) qs.addEventListener("click", startQuiz);
    var qa = $("quizAgainBtn");
    if (qa) qa.addEventListener("click", startQuiz);
    var qn = $("quizNext");
    if (qn) qn.addEventListener("click", function () {
      if (quiz.current && quiz.locked && quiz.current) quizNext();
      else if (!quiz.current) loadQuestion();
    });
    var qh = $("quizHintBtn");
    if (qh) qh.addEventListener("click", function () {
      var ht = $("quizHintText");
      if (ht && quiz.current) ht.textContent = quiz.current.target.hint || "";
    });
    document.addEventListener("keydown", function (e) {
      var game = $("quizGame");
      if (!game || game.hidden || quiz.locked || quiz.loading) return;
      var tag = (document.activeElement && document.activeElement.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      var n = parseInt(e.key, 10);
      if (n >= 1 && n <= 4) answerQuiz(n - 1, false);
    });
    refreshQuizBest();
  });
})();
