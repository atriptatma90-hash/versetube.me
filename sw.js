/* VerseTube service worker: offline app shell + runtime image caching.
   Bump CACHE under every release together with the ?v= asset version. */
var CACHE = "vt-v38";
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
  "/logo.png",
  "/assets/css/verse.css?v=38",
  "/assets/js/site.js?v=38",
  "/assets/js/data.js?v=38",
  "/assets/js/videos.js?v=38",
  "/assets/js/videos-page.js?v=38",
  "/assets/js/facts.js?v=38",
  "/assets/js/home.js?v=38",
  "/assets/js/anime.js?v=38",
  "/assets/js/characters.js?v=38",
  "/assets/js/stories.js?v=38",
  "/assets/js/news.js?v=38",
  "/assets/js/big3.js?v=38",
  "/assets/js/settings.js?v=38",
  "/assets/js/help.js?v=38",
  "/assets/js/profile.js?v=38",
  "/assets/js/auth.js?v=38",
  "/assets/js/firebase-config.js?v=38",
  "/assets/js/wallpapers.js?v=38",
  "/assets/img/big3/fx-lightning.png",
  "/assets/img/big3/fx-spiral.png",
  "/assets/img/big3/fx-crescent.png"
];

function addWithRetry(cache, u) {
  return cache.add(u).catch(function () {
    return cache.add(u).catch(function () { return null; });
  });
}
self.addEventListener("install", function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(PRECACHE.map(function (u) { return addWithRetry(cache, u); })).then(function (results) {
        var ok = results.filter(Boolean).length;
        console.log("[vt-sw] precached " + ok + "/" + PRECACHE.length);
      });
    }).then(function () { return self.skipWaiting(); })
  );
});
self.addEventListener("message", function (e) {
  if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting();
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

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }

  /* Page navigations: network first, cached page fallback when offline. */
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then(function (res) {
        if (res && res.status === 200) putClone(req, res);
        return res;
      }).catch(function () {
        var candidates = [req, url.pathname, "/index.html"];
        if (url.pathname !== "/" && url.pathname.endsWith("/")) candidates.push(url.pathname.replace(/\/$/, ""));
        if (!url.pathname.endsWith("/") && !url.pathname.endsWith(".html")) candidates.push(url.pathname + "/");
        var chain = Promise.resolve(null);
        candidates.forEach(function (c) {
          chain = chain.then(function (found) {
            if (found) return found;
            return caches.match(c).then(function (hit) {
              if (hit && /text\/html/.test(hit.headers.get("content-type") || "")) return hit;
              return null;
            });
          });
        });
        return chain.then(function (hit) { return hit || caches.match("/index.html"); });
      })
    );
    return;
  }

  var path = url.pathname;
  var isAsset = path.indexOf("/assets/") === 0;
  var isImage = req.destination === "image" ||
    /anilist|ytimg|fandom|dicebear|thetvdb|wikia|nocookie|googleusercontent/.test(url.hostname);

  /* First-party assets and images: cache first, refresh in background. */
  if (isAsset || isImage) {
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
