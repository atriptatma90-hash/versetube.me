/* VerseTube Anime Quiz: round engine, XP progression, badges and results.
   Loaded only on /quiz. All progress stays in localStorage. */
(function () {
  "use strict";

  function $(id) { return document.getElementById(id); }
  function esc(s) { return VT.esc(s); }
  function titleOf(m) {
    var t = m && m.title;
    if (typeof t === "string") return t || "Untitled";
    return (t && (t.english || t.romaji)) || "Untitled";
  }
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function todayKey() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function dayDiff(a, b) {
    var pa = new Date(a + "T00:00:00"), pb = new Date(b + "T00:00:00");
    return Math.round((pb - pa) / 86400000);
  }

  /* ---------- progression ---------- */
  var RANKS = [
    { at: 1, name: "Academy" },
    { at: 3, name: "Genin" },
    { at: 5, name: "Chunin" },
    { at: 7, name: "Jonin" },
    { at: 10, name: "Kage" },
    { at: 15, name: "Legend" }
  ];
  var PACES = {
    chill: { sec: 20, mult: 1, label: "Chill", sub: "20s, 1x XP" },
    normal: { sec: 15, mult: 1.25, label: "Normal", sub: "15s, 1.25x XP" },
    rush: { sec: 8, mult: 1.6, label: "Rush", sub: "8s, 1.6x XP" }
  };
  var BADGES = [
    { id: "first", name: "First Steps", desc: "Finish your first round", icon: "check" },
    { id: "perfect", name: "Flawless", desc: "Score 10 of 10", icon: "crown" },
    { id: "streak5", name: "On Fire", desc: "Hit a 5 answer streak", icon: "flame" },
    { id: "streak10", name: "Unstoppable", desc: "Clear a whole round in a streak", icon: "flame" },
    { id: "quick", name: "Quick Draw", desc: "Answer correctly in under 2.5s", icon: "bolt" },
    { id: "rounds10", name: "Regular", desc: "Play 10 rounds", icon: "layers" },
    { id: "century", name: "Century", desc: "Get 100 answers right", icon: "star" },
    { id: "allmodes", name: "Triple Threat", desc: "Play all three modes", icon: "grid" },
    { id: "level5", name: "Chunin Exam", desc: "Reach level 5", icon: "medal" },
    { id: "rushperfect", name: "Rush Master", desc: "Go flawless on Rush pace", icon: "bolt" },
    { id: "daily3", name: "Dedicated", desc: "Keep a 3 day streak", icon: "calendar" },
    { id: "nohints", name: "No Help Needed", desc: "Go flawless without a hint", icon: "eye" }
  ];
  var ICONS = {
    check: '<path d="M20 6 9 17l-5-5"/>',
    crown: '<path d="M3 7l4 4 5-6 5 6 4-4v11H3z"/>',
    flame: '<path d="M12 3c3 3.5 5 6 5 9a5 5 0 0 1-10 0c0-2 1-3.6 2.4-5.2.4 1.2 1 2 1.6 2.4C11 7 11.5 5 12 3z"/>',
    bolt: '<path d="M13 2 4 14h6l-1 8 9-12h-6z"/>',
    layers: '<path d="M12 3 3 8l9 5 9-5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    star: '<path d="m12 3 2.7 5.7 6.3.9-4.5 4.4 1 6.2-5.5-3-5.5 3 1-6.2L3 9.6l6.3-.9z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    medal: '<circle cx="12" cy="14" r="5"/><path d="M8 3h8l-2 6H10z"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    eye: '<path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>'
  };
  function iconSvg(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || ICONS.star) + "</svg>";
  }
  function levelNeed(l) { return 400 + (l - 1) * 220; }
  function levelInfo(xp) {
    var level = 1, rest = Math.max(0, xp || 0), need = levelNeed(1);
    while (rest >= need && level < 99) { rest -= need; level++; need = levelNeed(level); }
    return { level: level, into: rest, need: need };
  }
  function rankOf(level) {
    var r = RANKS[0].name;
    RANKS.forEach(function (x) { if (level >= x.at) r = x.name; });
    return r;
  }

  var PKEY = "vt:quizprofile";
  function defaultProfile() {
    return {
      v: 1, xp: 0, rounds: 0, answered: 0, correct: 0, bestStreak: 0,
      best: { character: 0, series: 0, mixed: 0 },
      modes: {}, badges: {},
      daily: { last: "", streak: 0, claim: "" },
      mode: "character", pace: "normal"
    };
  }
  function loadProfile() {
    var p = defaultProfile();
    try {
      var raw = JSON.parse(localStorage.getItem(PKEY) || "null");
      if (raw && typeof raw === "object") {
        p = Object.assign(p, raw);
        p.best = Object.assign({ character: 0, series: 0, mixed: 0 }, raw.best || {});
        p.modes = Object.assign({}, raw.modes || {});
        p.badges = Object.assign({}, raw.badges || {});
        p.daily = Object.assign({ last: "", streak: 0, claim: "" }, raw.daily || {});
      }
    } catch (e) {}
    if (!PACES[p.pace]) p.pace = "normal";
    if (["character", "series", "mixed"].indexOf(p.mode) < 0) p.mode = "character";
    return p;
  }
  var prof = loadProfile();
  function saveProfile() {
    try { localStorage.setItem(PKEY, JSON.stringify(prof)); } catch (e) {}
  }

  /* ---------- sound ---------- */
  var actx = null;
  var soundOn = true;
  try { soundOn = localStorage.getItem("vt:quizsound") !== "off"; } catch (e) {}
  function tone(freq, dur, type, vol, delay) {
    if (!soundOn) return;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      var t0 = actx.currentTime + (delay || 0);
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = type || "sine";
      o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.08, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(actx.destination);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) {}
  }
  function sfxCorrect() { tone(660, 0.12, "triangle", 0.07, 0); tone(990, 0.16, "triangle", 0.06, 0.08); }
  function sfxWrong() { tone(190, 0.2, "sawtooth", 0.05, 0); tone(140, 0.24, "sawtooth", 0.04, 0.1); }
  function sfxLevel() { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.2, "triangle", 0.06, i * 0.09); }); }
  function sfxClick() { tone(420, 0.05, "square", 0.03, 0); }

  /* ---------- quiz state ---------- */
  var quiz = {
    active: false, loading: false, locked: true, gen: 0,
    mode: prof.mode, pace: prof.pace, total: 10, q: 0,
    score: 0, streak: 0, bestStreak: 0, roundXp: 0,
    timer: null, timeLeft: 0, timeTotal: 15, paused: false,
    current: null, pools: { character: [], series: [] }, used: { character: {}, series: {} },
    results: [], fastCorrect: 0, hintUsed: false, hintUsedAny: false,
    preloaded: {}, dailyBonus: 0
  };

  /* ---------- rendering: profile / lobby ---------- */
  function renderProfile() {
    var li = levelInfo(prof.xp);
    var rank = rankOf(li.level);
    var acc = prof.answered ? Math.round(prof.correct / prof.answered * 100) : 0;
    var bestRound = Math.max(prof.best.character || 0, prof.best.series || 0, prof.best.mixed || 0);
    var set = function (id, text) { var el = $(id); if (el) el.textContent = text; };
    set("qpLevel", li.level);
    set("qpRank", rank);
    set("qpXpText", li.into + " / " + li.need + " XP");
    set("qpBest", bestRound + "/10");
    set("qpAcc", acc + "%");
    set("qpStreak", prof.bestStreak);
    var bar = $("qpBar");
    if (bar) bar.style.width = clamp(li.into / li.need * 100, 0, 100) + "%";
    var crumb = $("quizCount");
    if (crumb) crumb.textContent = "Level " + li.level + " \u00b7 " + rank;

    var owned = Object.keys(prof.badges).length;
    var badgesEl = $("qpBadges");
    if (badgesEl) {
      badgesEl.innerHTML = BADGES.slice(0, 8).map(function (b) {
        var on = !!prof.badges[b.id];
        return '<span class="qp-badge' + (on ? "" : " locked") + '" title="' + esc(b.name) + ': ' + esc(b.desc) + '">' + iconSvg(b.icon) + "</span>";
      }).join("");
    }
    var grid = $("quizBadgeGrid");
    if (grid) {
      grid.innerHTML = BADGES.map(function (b) {
        var on = !!prof.badges[b.id];
        return '<span class="quiz-badge' + (on ? " on" : "") + '" title="' + esc(b.name) + ': ' + esc(b.desc) + '">' + iconSvg(b.icon) + "</span>";
      }).join("");
    }
    var list = $("quizBadgeList");
    if (list) {
      list.innerHTML = BADGES.map(function (b) {
        var on = !!prof.badges[b.id];
        return '<div class="quiz-badge-row' + (on ? " on" : "") + '"><span class="quiz-badge' + (on ? " on" : "") + '">' + iconSvg(b.icon) + '</span><span><b>' + esc(b.name) + "</b>" + esc(on ? "Unlocked" : b.desc) + "</span></div>";
      }).join("");
    }
    var daily = $("quizDailyStreak");
    if (daily) daily.textContent = prof.daily.streak + (prof.daily.streak === 1 ? " day" : " days");
    var note = $("quizDailyNote");
    if (note) {
      note.textContent = prof.daily.claim === todayKey()
        ? "Bonus collected today. Come back tomorrow."
        : (prof.daily.last === todayKey() ? "Round started today. Finish it to claim the bonus." : "Play a round today to start or keep your streak.");
    }
    var rankList = $("quizRankLadder");
    if (rankList) {
      rankList.innerHTML = RANKS.map(function (r) {
        var state = li.level >= r.at ? " on" : "";
        var cur = rank === r.name ? " cur" : "";
        return '<div class="quiz-rank' + state + cur + '"><span>' + esc(r.name) + "</span><small>Lv " + r.at + "+</small></div>";
      }).join("");
    }
    document.querySelectorAll("[data-best]").forEach(function (el) {
      var k = el.getAttribute("data-best");
      var n = prof.best[k] || 0;
      el.textContent = n ? "Best " + n + "/10" : "No rounds yet";
    });
    document.querySelectorAll("[data-quiz-mode]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-quiz-mode") === quiz.mode);
    });
    document.querySelectorAll("[data-pace]").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-pace") === quiz.pace);
    });
    document.querySelectorAll("[data-quiz-sound]").forEach(function (b) {
      b.classList.toggle("muted", !soundOn);
      b.setAttribute("aria-label", soundOn ? "Mute sound" : "Enable sound");
      b.innerHTML = soundOn
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a9 9 0 0 1 0 12"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6M21 9l-5 6"/></svg>';
    });
  }

  /* ---------- data ---------- */
  var CHAR_Q = "query ($p: Int) { Page(page: $p, perPage: 40) { characters(sort: FAVOURITES_DESC) { id name { full userPreferred first middle last } image { large } media(perPage: 1, type: ANIME) { nodes { title { english romaji } } } } } }";
  var SERIES_Q = "query ($p: Int) { Page(page: $p, perPage: 40) { media(type: ANIME, sort: POPULARITY_DESC) { id title { english romaji } coverImage { extraLarge large } format seasonYear genres averageScore } } }";
  async function fetchPool(mode) {
    var page = 1 + Math.floor(Math.random() * 12);
    if (mode === "series") {
      var r = await VT.anilist(SERIES_Q, { p: page }, "quiz-series:" + page);
      var list = (((r.data || {}).Page || {}).media || []).filter(function (m) {
        return m && m.coverImage && (m.coverImage.extraLarge || m.coverImage.large);
      });
      return list.map(function (m) {
        return {
          id: m.id, name: titleOf(m), img: m.coverImage.extraLarge || m.coverImage.large,
          hint: [m.format ? String(m.format).replace(/_/g, " ") : "", m.seasonYear || "", (m.genres || []).slice(0, 2).join(" / ")].filter(Boolean).join(" \u00b7 ")
        };
      });
    }
    var rc = await VT.anilist(CHAR_Q, { p: page }, "quiz-char:" + page);
    var chars = (((rc.data || {}).Page || {}).characters || []).filter(function (c) { return c && c.image && c.image.large && c.name; });
    return chars.map(function (c) {
      var med = c.media && c.media.nodes && c.media.nodes[0];
      var nm = "";
      try { nm = VT.charName({ name: c.name, media: c.media }); } catch (e) { nm = c.name.userPreferred || c.name.full || ""; }
      return {
        id: c.id, name: nm || "Unknown", img: c.image.large,
        hint: med ? ("From " + (med.title.english || med.title.romaji || "")) : ""
      };
    }).filter(function (x) { return x.name && x.name !== "Unknown"; });
  }
  function preload(url) {
    return new Promise(function (resolve) {
      if (!url) { resolve(false); return; }
      if (quiz.preloaded[url] === "ok") { resolve(true); return; }
      if (quiz.preloaded[url] === "bad") { resolve(false); return; }
      var im = new Image(), done = false;
      function fin(ok) {
        if (done) return; done = true;
        quiz.preloaded[url] = ok ? "ok" : "bad";
        resolve(ok);
      }
      im.onload = function () { fin(true); };
      im.onerror = function () { fin(false); };
      im.decoding = "async";
      try { im.referrerPolicy = "no-referrer"; } catch (e) {}
      im.src = url;
      setTimeout(function () { fin(!!(im.complete && im.naturalWidth > 0)); }, 7000);
    });
  }
  function questionMode() {
    if (quiz.mode !== "mixed") return quiz.mode;
    return quiz.q % 2 === 0 ? "character" : "series";
  }
  async function pickTarget(qmode) {
    if (!quiz.pools[qmode] || !quiz.pools[qmode].length) {
      quiz.pools[qmode] = await fetchPool(qmode);
      quiz.used[qmode] = {};
    }
    for (var guard = 0; guard < 10; guard++) {
      var pool = quiz.pools[qmode] || [];
      var remaining = pool.filter(function (x) { return !quiz.used[qmode][x.id]; });
      if (!remaining.length) {
        quiz.pools[qmode] = await fetchPool(qmode);
        quiz.used[qmode] = {};
        remaining = quiz.pools[qmode];
      }
      if (!remaining.length) return null;
      var target = remaining[Math.floor(Math.random() * remaining.length)];
      quiz.used[qmode][target.id] = 1;
      var ok = await preload(target.img);
      if (ok) return target;
    }
    return null;
  }
  function prefetchNext(qmode) {
    var pool = quiz.pools[qmode] || [];
    var spare = shuffle(pool.filter(function (x) { return !quiz.used[qmode][x.id] && !quiz.preloaded[x.img]; })).slice(0, 2);
    spare.forEach(function (x) { preload(x.img); });
  }

  /* ---------- visual effects ---------- */
  function burst(n) {
    var stage = document.querySelector(".quiz-stage");
    if (!stage) return;
    var box = document.createElement("div");
    box.className = "quiz-confetti";
    var colors = ["#ffd700", "#4ade80", "#38bdf8", "#f472b6", "#fb923c", "#ffffff"];
    for (var i = 0; i < n; i++) {
      var s = document.createElement("span");
      s.style.left = (8 + Math.random() * 84) + "%";
      s.style.background = colors[i % colors.length];
      s.style.setProperty("--dx", (Math.random() * 160 - 80) + "px");
      s.style.setProperty("--rot", (Math.random() * 720 - 360) + "deg");
      s.style.animationDuration = (0.9 + Math.random() * 0.8) + "s";
      s.style.animationDelay = (Math.random() * 0.18) + "s";
      box.appendChild(s);
    }
    stage.appendChild(box);
    setTimeout(function () { box.remove(); }, 2200);
  }
  function floatXp(n) {
    var el = $("quizFloat");
    if (!el) return;
    el.textContent = "+" + n + " XP";
    el.classList.remove("go");
    void el.offsetWidth;
    el.classList.add("go");
  }

  /* ---------- round flow ---------- */
  function showLobby() {
    quiz.gen++;
    stopTimer();
    quiz.active = false;
    quiz.locked = true;
    var start = $("quizStart"), game = $("quizGame"), end = $("quizEnd");
    if (start) start.hidden = false;
    if (game) game.hidden = true;
    if (end) end.hidden = true;
    renderProfile();
  }
  function startRound() {
    quiz.gen++;
    stopTimer();
    quiz.active = true; quiz.loading = false; quiz.locked = true;
    quiz.q = 0; quiz.score = 0; quiz.streak = 0; quiz.bestStreak = 0; quiz.roundXp = 0;
    quiz.pools = { character: [], series: [] }; quiz.used = { character: {}, series: {} };
    quiz.results = []; quiz.fastCorrect = 0; quiz.hintUsedAny = false; quiz.current = null;
    quiz.timeTotal = PACES[quiz.pace].sec;
    prof.mode = quiz.mode; prof.pace = quiz.pace;

    var today = todayKey();
    quiz.dailyBonus = 0;
    if (prof.daily.last !== today) {
      var prev = prof.daily.last;
      prof.daily.streak = prev && dayDiff(prev, today) === 1 ? (prof.daily.streak || 0) + 1 : 1;
      prof.daily.last = today;
    }
    if (prof.daily.claim !== today) quiz.dailyBonus = 75 + 25 * Math.min(Math.max(prof.daily.streak, 1) - 1, 6);
    saveProfile();

    var start = $("quizStart"), game = $("quizGame"), end = $("quizEnd");
    if (start) start.hidden = true;
    if (game) game.hidden = false;
    if (end) end.hidden = true;
    var stage = document.querySelector(".quiz-stage");
    if (stage) stage.classList.remove("is-end");
    buildDots();
    updateHud();
    loadQuestion();
  }
  function buildDots() {
    var dots = $("quizDots");
    if (!dots) return;
    dots.innerHTML = "";
    for (var i = 0; i < quiz.total; i++) {
      var d = document.createElement("span");
      d.className = "quiz-dot" + (i === 0 ? " now" : "");
      dots.appendChild(d);
    }
  }
  function updateDots() {
    var dots = $("quizDots");
    if (!dots) return;
    var els = dots.querySelectorAll(".quiz-dot");
    els.forEach(function (el, i) {
      el.className = "quiz-dot";
      var r = quiz.results[i];
      if (r) el.classList.add(r.ok ? "done-ok" : "done-no");
      else if (i === quiz.q && quiz.active) el.classList.add("now");
    });
  }
  function updateHud() {
    var set = function (id, v) { var el = $(id); if (el) el.textContent = v; };
    set("quizMetaQ", "Question " + Math.min(quiz.q + 1, quiz.total) + " of " + quiz.total);
    set("quizScore", quiz.roundXp);
    set("quizStreak", quiz.streak);
    var chip = document.querySelector(".quiz-chip.streak");
    if (chip) chip.classList.toggle("hot", quiz.streak >= 2);
    updateDots();
  }
  function renderArt(wrap, target) {
    wrap.className = "quiz-art";
    wrap.innerHTML = "";
    var bg = document.createElement("div");
    bg.className = "quiz-art-bg";
    try { bg.style.backgroundImage = 'url("' + String(target.img).replace(/"/g, "%22") + '")'; } catch (e) {}
    wrap.appendChild(bg);
    var fb = document.createElement("span");
    fb.className = "letter-fallback";
    fb.textContent = String(target.name).charAt(0).toUpperCase();
    wrap.appendChild(fb);
    var im = new Image();
    im.className = "quiz-art-img";
    im.alt = "";
    im.decoding = "async";
    try { im.referrerPolicy = "no-referrer"; } catch (e) {}
    im.addEventListener("load", function () {
      im.classList.add("on");
      if (fb && fb.parentNode) fb.remove();
    });
    im.src = target.img;
    wrap.appendChild(im);
  }
  async function loadQuestion() {
    if (quiz.loading || !quiz.active) return;
    quiz.loading = true;
    quiz.locked = true;
    stopTimer();
    var gen = quiz.gen;
    var qmode = questionMode();
    var wrap = $("quizImgWrap"), opts = $("quizOptions");
    var next = $("quizNext"), hintBtn = $("quizHintBtn"), hintText = $("quizHintText");
    if (!wrap || !opts) { quiz.loading = false; return; }
    quiz.hintUsed = false;
    wrap.className = "quiz-art";
    wrap.innerHTML = '<span class="letter-fallback">?</span>';
    opts.innerHTML = "";
    feedback("Loading question...", "");
    if (next) next.hidden = true;
    if (hintText) hintText.textContent = "";
    if (hintBtn) { hintBtn.hidden = true; hintBtn.disabled = false; hintBtn.textContent = "Hint (-35%)"; }
    updateHud();
    try {
      var target = await pickTarget(qmode);
      if (gen !== quiz.gen) { quiz.loading = false; return; }
      if (!target) throw new Error("empty pool");
      var pool = quiz.pools[qmode] || [];
      var seen = {}, distractors = [];
      shuffle(pool.filter(function (x) { return x.id !== target.id; })).forEach(function (x) {
        if (distractors.length >= 3) return;
        if (!x.name || x.name === target.name || seen[x.name]) return;
        seen[x.name] = 1;
        distractors.push(x);
      });
      if (distractors.length < 3) throw new Error("few options");
      var options = shuffle([target].concat(distractors)).map(function (x) {
        return { label: x.name, ok: x.id === target.id };
      });
      quiz.current = { target: target, options: options, qmode: qmode };
      renderArt(wrap, target);
      var qel = $("quizQ");
      if (qel) qel.textContent = qmode === "character" ? "Who is this character?" : "Which anime is this?";
      opts.innerHTML = options.map(function (o, i) {
        return '<button type="button" class="quiz-opt" data-opt="' + i + '"><span class="quiz-key">' + (i + 1) + "</span><span>" + esc(o.label) + "</span></button>";
      }).join("");
      opts.querySelectorAll("[data-opt]").forEach(function (b) {
        b.addEventListener("click", function () { answer(+b.getAttribute("data-opt"), false); });
      });
      if (hintBtn) hintBtn.hidden = !target.hint;
      updateHud();
      feedback("", "");
      quiz.locked = false;
      quiz.loading = false;
      quiz.timeLeft = quiz.timeTotal;
      quizUpdateTimer();
      startTimer();
      prefetchNext(qmode);
      setTimeout(function () { if (quiz.current && !quiz.locked) { var f = opts.querySelector("[data-opt]"); if (f) f.focus({ preventScroll: true }); } }, 40);
    } catch (e) {
      quiz.loading = false;
      quiz.locked = true;
      feedback("Could not load a question. Check your connection and try again.", "no");
      if (next) { next.hidden = false; next.textContent = "Try again"; }
      if (hintBtn) hintBtn.hidden = true;
    }
  }
  function feedback(text, cls) {
    var f = $("quizFeedback");
    if (!f) return;
    f.textContent = text || "";
    f.className = "quiz-feedback" + (cls ? " " + cls : "");
  }
  function startTimer() {
    stopTimer();
    quiz.paused = false;
    quiz.timer = setInterval(function () {
      if (quiz.paused) return;
      quiz.timeLeft = Math.max(0, quiz.timeLeft - 0.1);
      quizUpdateTimer();
      if (quiz.timeLeft <= 0) {
        stopTimer();
        answer(-1, true);
      }
    }, 100);
  }
  function stopTimer() {
    if (quiz.timer) { clearInterval(quiz.timer); quiz.timer = null; }
  }
  function quizUpdateTimer() {
    var bar = $("quizTimerFill"), num = $("quizTimerNum"), row = document.querySelector(".quiz-timerrow");
    var pct = clamp(quiz.timeLeft / quiz.timeTotal, 0, 1) * 100;
    if (bar) bar.style.width = pct + "%";
    if (num) num.textContent = Math.max(0, Math.ceil(quiz.timeLeft));
    if (row) row.classList.toggle("warn", quiz.timeLeft <= Math.max(3, quiz.timeTotal * 0.3));
  }
  function answer(sel, timedOut) {
    if (quiz.locked || !quiz.current) return;
    quiz.locked = true;
    stopTimer();
    var cur = quiz.current;
    var correctIdx = -1;
    cur.options.forEach(function (o, i) { if (o.ok) correctIdx = i; });
    var correct = !timedOut && sel === correctIdx;
    var answerText = cur.options[correctIdx] ? cur.options[correctIdx].label : cur.target.name;
    var gained = 0;
    if (correct) {
      var ratio = clamp(quiz.timeLeft / quiz.timeTotal, 0, 1);
      var speed = Math.round(50 * ratio);
      quiz.streak++;
      quiz.bestStreak = Math.max(quiz.bestStreak, quiz.streak);
      var streakBonus = Math.min(50, (quiz.streak - 1) * 10);
      gained = Math.round((100 + speed + streakBonus) * PACES[quiz.pace].mult * (quiz.hintUsed ? 0.65 : 1));
      quiz.score++;
      quiz.roundXp += gained;
      if (quiz.timeTotal - quiz.timeLeft < 2.5) quiz.fastCorrect++;
      sfxCorrect();
      floatXp(gained);
      burst(quiz.streak >= 3 ? 22 : 12);
    } else {
      quiz.streak = 0;
      sfxWrong();
    }
    quiz.results[quiz.q] = {
      ok: correct, timedOut: !!timedOut, answer: answerText,
      picked: sel >= 0 && cur.options[sel] ? cur.options[sel].label : "",
      hint: quiz.hintUsed, mode: cur.qmode
    };
    var box = $("quizOptions");
    if (box) {
      box.querySelectorAll("[data-opt]").forEach(function (b) {
        var i = +b.getAttribute("data-opt");
        b.disabled = true;
        if (i === correctIdx) b.classList.add("correct");
        else if (i === sel) b.classList.add("wrong");
      });
    }
    var art = $("quizImgWrap");
    if (art) art.classList.add(correct ? "correct-ring" : "wrong-ring");
    if (timedOut) feedback("Time up. It was " + answerText + ".", "no");
    else if (correct) feedback("Correct. " + (quiz.streak >= 2 ? quiz.streak + " in a row. " : "") + "+" + gained + " XP", "ok");
    else feedback("Not quite. It was " + answerText + ".", "no");
    var next = $("quizNext");
    if (next) {
      next.hidden = false;
      next.textContent = quiz.q + 1 >= quiz.total ? "See results" : "Next question";
      setTimeout(function () { try { next.focus({ preventScroll: true }); } catch (e) {} }, 30);
    }
    updateHud();
  }
  function nextQuestion() {
    if (!quiz.active) return;
    if (!quiz.locked) return;
    if (!quiz.current) { loadQuestion(); return; }
    quiz.q++;
    if (quiz.q >= quiz.total) { endRound(); return; }
    loadQuestion();
  }

  /* ---------- rewards ---------- */
  function unlockedBadges() {
    var out = [];
    var modes = Object.keys(prof.modes).filter(function (k) { return prof.modes[k]; }).length;
    var perfect = quiz.score === quiz.total;
    if (prof.rounds >= 1) out.push("first");
    if (perfect) out.push("perfect");
    if (quiz.bestStreak >= 5) out.push("streak5");
    if (quiz.bestStreak >= 10) out.push("streak10");
    if (quiz.fastCorrect > 0) out.push("quick");
    if (prof.rounds >= 10) out.push("rounds10");
    if (prof.correct >= 100) out.push("century");
    if (modes >= 3) out.push("allmodes");
    if (levelInfo(prof.xp).level >= 5) out.push("level5");
    if (perfect && quiz.pace === "rush") out.push("rushperfect");
    if ((prof.daily.streak || 0) >= 3) out.push("daily3");
    if (perfect && !quiz.hintUsedAny) out.push("nohints");
    return out;
  }
  function endRound() {
    quiz.active = false;
    quiz.locked = true;
    stopTimer();
    var total = quiz.total;
    var correct = quiz.score;
    var accuracy = Math.round(correct / total * 100);
    var levelBefore = levelInfo(prof.xp).level;
    var bonus = quiz.dailyBonus || 0;
    var perfectBonus = correct === total ? 250 : 0;
    var xpGain = quiz.roundXp + bonus + perfectBonus;

    prof.xp += xpGain;
    prof.rounds += 1;
    prof.answered += total;
    prof.correct += correct;
    prof.bestStreak = Math.max(prof.bestStreak, quiz.bestStreak);
    prof.best[quiz.mode] = Math.max(prof.best[quiz.mode] || 0, correct);
    prof.modes[quiz.mode] = true;
    if (bonus > 0) prof.daily.claim = todayKey();
    var newBadges = [];
    unlockedBadges().forEach(function (id) {
      if (!prof.badges[id]) {
        prof.badges[id] = new Date().toISOString().slice(0, 10);
        var def = BADGES.filter(function (b) { return b.id === id; })[0];
        if (def) newBadges.push(def);
      }
    });
    saveProfile();

    var levelAfter = levelInfo(prof.xp);
    var grade = correct >= 10 ? "S+" : correct >= 9 ? "S" : correct >= 8 ? "A" : correct >= 6 ? "B" : correct >= 4 ? "C" : "D";
    var headline = correct >= 10 ? "Flawless round." : correct >= 8 ? "Sharp eye." : correct >= 6 ? "Solid run." : correct >= 4 ? "Getting there." : "Rough one. Run it back.";

    var game = $("quizGame"), end = $("quizEnd");
    if (game) game.hidden = true;
    if (end) end.hidden = false;
    var stage = document.querySelector(".quiz-stage");
    if (stage) stage.classList.add("is-end");

    var set = function (id, v) { var el = $(id); if (el) el.textContent = v; };
    set("quizGrade", grade);
    set("quizFinal", headline + " You got " + correct + " of " + total + ".");
    set("quizEndSub", "Accuracy " + accuracy + "% \u00b7 Longest streak " + quiz.bestStreak);
    set("quizEndCorrect", correct + "/" + total);
    set("quizEndAcc", accuracy + "%");
    set("quizEndStreak", quiz.bestStreak);
    set("quizEndBest", (prof.best[quiz.mode] || 0) + "/10");
    set("quizXpGain", "+" + xpGain + " XP");
    set("quizXpBarText", levelAfter.into + " / " + levelAfter.need + " XP");
    set("quizLevelNow", "Level " + levelAfter.level + " \u00b7 " + rankOf(levelAfter.level));

    var xpbar = $("quizXpBar");
    var beforePct = levelBefore === levelAfter.level ? clamp((levelInfo(prof.xp - xpGain).into) / levelAfter.need * 100, 0, 100) : 0;
    if (xpbar) {
      xpbar.style.width = beforePct + "%";
      setTimeout(function () { xpbar.style.width = clamp(levelAfter.into / levelAfter.need * 100, 0, 100) + "%"; }, 120);
    }
    var up = $("quizLevelUp");
    if (up) up.hidden = levelAfter.level <= levelBefore;
    if (levelAfter.level > levelBefore) setTimeout(sfxLevel, 350);

    var unlocked = $("quizUnlocked");
    if (unlocked) {
      unlocked.innerHTML = newBadges.map(function (b, i) {
        return '<span class="ub" style="animation-delay:' + (i * 0.07) + 's">' + iconSvg(b.icon) + esc(b.name) + "</span>";
      }).join("");
      unlocked.hidden = !newBadges.length;
    }
    var review = $("quizReview");
    if (review) {
      review.innerHTML = quiz.results.map(function (r, i) {
        return '<span class="quiz-rv ' + (r && r.ok ? "ok" : "no") + '">Q' + (i + 1) + (r && r.ok ? " correct" : " missed") + "</span>";
      }).join("");
    }
    var missed = $("quizMissed");
    if (missed) {
      var rows = quiz.results.map(function (r, i) {
        if (!r || r.ok) return "";
        return '<div>Q' + (i + 1) + ": <b>" + esc(r.answer) + "</b>" + (r.timedOut ? " (ran out of time)" : r.picked ? " (you picked " + esc(r.picked) + ")" : "") + "</div>";
      }).filter(Boolean);
      missed.innerHTML = rows.length ? "<strong>Review</strong>" + rows.join("") : "";
      missed.hidden = !rows.length;
    }
    if (correct >= 8) burst(correct === total ? 44 : 24);
    renderProfile();
  }

  /* ---------- share ---------- */
  function shareResult() {
    var level = levelInfo(prof.xp);
    var text = "VerseTube Anime Quiz \u00b7 " + quiz.score + "/" + quiz.total + " in " + PACES[quiz.pace].label + " \u00b7 Level " + level.level + " " + rankOf(level.level) + " \u00b7 versetube.me/quiz";
    function done() { try { VT.toast("Result copied to clipboard"); } catch (e) {} }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(function () { window.prompt("Copy your result", text); });
    } else {
      window.prompt("Copy your result", text);
    }
  }

  /* ---------- wiring ---------- */
  function setMode(mode) {
    if (!PACES[quiz.pace]) quiz.pace = "normal";
    quiz.mode = mode;
    prof.mode = mode;
    saveProfile();
    sfxClick();
    renderProfile();
  }
  function setPace(pace) {
    if (!PACES[pace]) return;
    quiz.pace = pace;
    prof.pace = pace;
    saveProfile();
    sfxClick();
    renderProfile();
  }
  function toggleSound() {
    soundOn = !soundOn;
    try { localStorage.setItem("vt:quizsound", soundOn ? "on" : "off"); } catch (e) {}
    renderProfile();
    if (soundOn) sfxClick();
  }

  document.addEventListener("DOMContentLoaded", function () {
    if (typeof VT === "undefined") return;
    var stage = $("quizStage") || $("toolQuiz");
    if (!stage) return;
    quiz.mode = prof.mode;
    quiz.pace = prof.pace;
    renderProfile();

    document.querySelectorAll("[data-quiz-mode]").forEach(function (b) {
      b.addEventListener("click", function () {
        if (quiz.active) return;
        setMode(b.getAttribute("data-quiz-mode"));
      });
    });
    document.querySelectorAll("[data-pace]").forEach(function (b) {
      b.addEventListener("click", function () { setPace(b.getAttribute("data-pace")); });
    });
    document.querySelectorAll("[data-quiz-sound]").forEach(function (b) {
      b.addEventListener("click", toggleSound);
    });
    var startBtn = $("quizStartBtn");
    if (startBtn) startBtn.addEventListener("click", startRound);
    var again = $("quizAgainBtn");
    if (again) again.addEventListener("click", startRound);
    var change = $("quizChangeMode");
    if (change) change.addEventListener("click", showLobby);
    var share = $("quizShareBtn");
    if (share) share.addEventListener("click", shareResult);
    var next = $("quizNext");
    if (next) next.addEventListener("click", nextQuestion);
    var quit = $("quizQuit");
    if (quit) quit.addEventListener("click", function () {
      if (!quiz.active) return;
      showLobby();
    });
    var hint = $("quizHintBtn");
    if (hint) hint.addEventListener("click", function () {
      if (quiz.locked || !quiz.current || quiz.hintUsed) return;
      var ht = $("quizHintText");
      if (ht) ht.textContent = quiz.current.target.hint || "";
      quiz.hintUsed = true;
      quiz.hintUsedAny = true;
      hint.disabled = true;
      hint.textContent = "Hint used";
      sfxClick();
    });
    document.addEventListener("keydown", function (e) {
      if (!quiz.active) return;
      var tag = (document.activeElement && document.activeElement.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Escape") { showLobby(); return; }
      if (!quiz.locked) {
        var n = parseInt(e.key, 10);
        if (n >= 1 && n <= 4) { e.preventDefault(); answer(n - 1, false); return; }
        if (e.key === "h" || e.key === "H") { if (hint) hint.click(); return; }
      } else if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") {
        var nx = $("quizNext");
        if (nx && !nx.hidden) { e.preventDefault(); nextQuestion(); }
      }
    });
    document.addEventListener("visibilitychange", function () {
      if (!quiz.active) return;
      if (document.hidden) {
        quiz.paused = true;
      } else {
        quiz.paused = false;
      }
    });
  });
})();
