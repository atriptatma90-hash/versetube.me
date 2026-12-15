/* VerseTube service worker: offline app shell + runtime image caching.
   Bump CACHE under every release together with the ?v= asset version. */
var CACHE = "vt-v50";
var PRECACHE = [
  "/",
  "/index.html",
  "/anime",
  "/characters",
  "/big3",
  "/news",
  "/stories",
  "/settings",
  "/help",
  "/profile",
  "/videos",
  "/wallpapers",
  "/quiz",
  "/anime.html",
  "/characters.html",
  "/big3.html",
  "/news.html",
  "/stories.html",
  "/settings.html",
  "/help.html",
  "/profile.html",
  "/videos.html",
  "/wallpapers.html",
  "/quiz.html",
  "/logo.png",
  "/assets/js/site.js?v=50",
  "/assets/js/data.js?v=50",
  "/assets/js/videos.js?v=50",
  "/assets/js/videos-page.js?v=50",
  "/assets/js/facts.js?v=50",
  "/assets/js/home.js?v=50",
  "/assets/js/tools.js?v=50",
  "/assets/js/quiz.js?v=50",
  "/assets/js/quiz-game.js?v=50",
  "/assets/sfx/quiz-correct.mp3",
  "/assets/sfx/quiz-wrong.mp3",
  "/assets/sfx/quiz-click.mp3",
  "/assets/sfx/quiz-win.mp3",
  "/assets/js/anime.js?v=50",
  "/assets/js/characters.js?v=50",
  "/assets/js/stories.js?v=50",
  "/assets/js/news.js?v=50",
  "/assets/js/big3.js?v=50",
  "/assets/js/settings.js?v=50",
  "/assets/js/help.js?v=50",
  "/assets/js/profile.js?v=50",
  "/assets/js/auth.js?v=50",
  "/assets/js/firebase-config.js?v=50",
  "/assets/js/wallpapers.js?v=50",
  "/assets/img/big3/fx-lightning.png",
  "/assets/img/big3/fx-spiral.png",
  "/assets/img/big3/fx-crescent.png"
];

function addWithRetry(cache, u) {
  return cache.add(u).catch(function () {
    return cache.add(u).catch(function () { return null; });
  });
}
var CRITICAL = [
  "/",
  "/index.html",
  "/logo.png",
  "/assets/js/site.js?v=50"
];
self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* Critical shell must succeed atomically. If the network drops during
         install, the install fails and the browser retries on a later online
         visit instead of activating a half-cached worker. */
      return cache.addAll(CRITICAL).then(function () {
        return Promise.all(PRECACHE.map(function (u) { return addWithRetry(cache, u); }));
      }).then(function (results) {
        var ok = results.filter(Boolean).length;
        console.log("[vt-sw] precached " + ok + "/" + PRECACHE.length);
      });
    }).then(function () { return self.skipWaiting(); })
  );
});
var backfilling = false;
self.addEventListener("message", function (e) {
  if (e.data && e.data.type === "SKIP_WAITING") { self.skipWaiting(); return; }
  if (e.data && e.data.type === "BACKFILL" && !backfilling) {
    backfilling = true;
    e.waitUntil(
      caches.open(CACHE).then(function (cache) {
        var chain = Promise.resolve();
        PRECACHE.forEach(function (u) {
          chain = chain.then(function () {
            return cache.match(u).then(function (hit) {
              if (!hit) return addWithRetry(cache, u);
              return null;
            });
          });
        });
        return chain;
      }).then(function () { backfilling = false; }, function () { backfilling = false; })
    );
  }
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) { return k !== CACHE ? caches.delete(k) : Promise.resolve(); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function putClone(req, res) {
  var copy = res.clone();
  caches.open(CACHE).then(function (cache) { cache.put(req, copy); }).catch(function () {});
  return res;
}

function assetKey(url) {
  /* Key first-party assets by their full versioned URL. Pairing a fresh HTML
     page with an older ?v= script from cache can hide a release until reload. */
  return url.origin + url.pathname + url.search;
}
function matchOldAsset(req, url) {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return cache.keys().then(function (keys) {
        var found = null;
        keys.some(function (k) {
          try {
            if (new URL(k.url).pathname === url.pathname) { found = k; return true; }
          } catch (e) {}
          return false;
        });
        return found ? cache.match(found) : undefined;
      });
    });
  });
}
function htmlHit(candidate) {
  var opts = (typeof candidate === "string") ? { ignoreSearch: true } : undefined;
  return caches.match(candidate, opts).then(function (hit) {
    if (hit && /text\/html/.test(hit.headers.get("content-type") || "")) return hit;
    return null;
  });
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }

  /* Page navigations: network first with HTTP cache bypassed, cached page fallback when offline. */
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req, { cache: "no-store" }).then(function (res) {
        if (res && res.status === 200) putClone(req, res);
        return res;
      }).catch(function () {
        var candidates = [req, url.pathname, "/index.html"];
        if (url.pathname !== "/" && url.pathname.endsWith("/")) candidates.push(url.pathname.replace(/\/$/, ""));
        if (!url.pathname.endsWith("/") && !url.pathname.endsWith(".html")) { candidates.push(url.pathname + "/"); candidates.push(url.pathname + ".html"); }
        var chain = Promise.resolve(null);
        candidates.forEach(function (c) {
          chain = chain.then(function (found) {
            if (found) return found;
            return htmlHit(c);
          });
        });
        return chain.then(function (hit) { return hit || htmlHit("/index.html"); });
      })
    );
    return;
  }

  var path = url.pathname;
  var isAsset = path.indexOf("/assets/") === 0;
  var isImage = req.destination === "image" ||
    /anilist|ytimg|fandom|dicebear|thetvdb|wikia|nocookie|googleusercontent/.test(url.hostname);

  /* First-party assets keyed by exact ?v= URL: cache first, refresh in background.
     Images and other hosts stay on stale-while-revalidate. */
  if (isAsset) {
    var firstParty = url.origin === self.location.origin;
    e.respondWith(
      (firstParty ? caches.open(CACHE).then(function (c) { return c.match(assetKey(url)); }) : caches.match(req)).then(function (hit) {
        var net = fetch(req).then(function (res) {
          if (res && (res.status === 200 || res.type === "opaque")) {
            if (firstParty) {
              var copy = res.clone();
              caches.open(CACHE).then(function (c) { c.put(assetKey(url), copy); }).catch(function () {});
              return res;
            }
            return putClone(req, res);
          }
          return res;
        }).catch(function () { return hit || (firstParty ? matchOldAsset(req, url) : undefined); });
        return hit || net;
      })
    );
    return;
  }
  if (isImage) {
    e.respondWith(
      caches.match(req).then(function (hit) {
        var net = fetch(req).then(function (res) {
          if (res && (res.status === 200 || res.type === "opaque")) putClone(req, res);
          return res;
        }).catch(function () { return hit; });
        return hit || net;
      })
    );
    return;
  }

  /* Everything else (feeds, wiki APIs): stale while revalidate. */
  e.respondWith(
    caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.status === 200) putClone(req, res);
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});
