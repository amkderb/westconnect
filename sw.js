/* WestConnect service worker.
 * The page and its icons are kept on the phone, so it opens with no signal.
 * Anything going to Supabase is left alone: that has to hit the network.
 * Pages are fetched fresh when there is signal, so a new upload shows up
 * straight away; the cached copy is only the fallback.
 */

var CACHE = "westconnect-v4";
var SHELL = [
  "./",
  "westconnect.html",
  "manifest.json",
  "icon.svg"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(SHELL);
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var url = new URL(event.request.url);

  // leave the database alone, and anything that is not our own files
  if (event.request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;

  var isPage = event.request.mode === "navigate" || /\.html?$/i.test(url.pathname) || url.pathname.endsWith("/");

  if (isPage) {
    // fresh first, cache only when the network is gone
    event.respondWith(
      fetch(event.request).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
        return res;
      }).catch(function () {
        return caches.match(event.request).then(function (hit) {
          return hit || caches.match("westconnect.html") || caches.match("./");
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(function (hit) {
      if (hit) return hit;
      return fetch(event.request).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(event.request, copy); });
        return res;
      });
    })
  );
});
