/* VerseTube service worker: offline app shell + runtime image caching.
   Bump CACHE under every release together with the ?v= asset version. */
var CACHE = "vt-v37";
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
  "/assets/css/verse.css?v=36",
  "/assets/js/site.js?v=36",
  "/assets/js/data.js?v=36",
  "/assets/js/videos.js?v=36",
  "/assets/js/videos-page.js?v=36",
  "/assets/js/facts.js?v=36",
  "/assets/js/home.js?v=36",
  "/assets/js/anime.js?v=36",
  "/assets/js/characters.js?v=36",
  "/assets/js/stories.js?v=36",
  "/assets/js/news.js?v=36",
  "/assets/js/big3.js?v=36",
  "/assets/js/settings.js?v=36",
  "/assets/js/help.js?v=36",
  "/assets/js/profile.js?v=36",
  "/assets/js/auth.js?v=36",
  "/assets/js/firebase-config.js?v=36",
  "/assets/js/wallpapers.js?v=36",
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
        putClone(req, res);
        /* Also key the response under both slash variants GitHub Pages may redirect between. */
        try {
          var p = url.pathname;
          if (p.endsWith("/")) putClone(p.replace(/\/$/, ""), res);
          else if (!p.endsWith(".html")) putClone(p + "/", res);
        } catch (err) {}
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          if (hit) return hit;
          return caches.match(url.pathname).then(function (hit2) {
            if (hit2) return hit2;
            var noSlash = url.pathname.replace(/\/$/, "");
            return caches.match(noSlash).then(function (hit3) {
              if (hit3) return hit3;
              var withSlash = noSlash + "/";
              return caches.match(withSlash).then(function (hit4) {
                return hit4 || caches.match("/index.html");
              });
            });
          });
        });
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
