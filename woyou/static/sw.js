/* 卧游 PWA service worker：只缓存应用壳，不缓存 API 与瓦片。 */
const CACHE = "woyou-shell-v27";
const ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/static/css/style.css",
  "/static/vendor/maplibre-gl.css",
  "/static/vendor/maplibre-gl.js",
  "/static/vendor/pannellum.css",
  "/static/vendor/pannellum.js",
  "/static/js/app.js",
  "/static/js/map.js",
  "/static/js/overlays.js",
  "/static/js/bookmarks.js",
  "/static/js/compare.js",
  "/static/js/health.js",
  "/static/js/imagery.js",
  "/static/js/measure.js",
  "/static/js/areas.js",
  "/static/js/amap.js",
  "/static/js/prefetch.js",
  "/static/data/land.geojson",
  "/static/data/cities.json",
  "/static/data/wonders.json",
  "/static/icon-192.png",
  "/static/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

async function cachePut(request, response) {
  if (response.ok) {
    const cache = await caches.open(CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

async function networkFirst(request) {
  try {
    return await cachePut(request, await fetch(request));
  } catch {
    const cached = await caches.match(request, { ignoreSearch: true });
    return cached || (request.mode === "navigate" ? caches.match("/") : Response.error());
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/tiles/")) return;
  if (request.mode === "navigate" || /\.(?:js|css)$/.test(url.pathname)) {
    event.respondWith(networkFirst(request));
    return;
  }
  event.respondWith(
    caches
      .match(request, { ignoreSearch: true })
      .then((cached) => cached || fetch(request).then((response) => cachePut(request, response)))
  );
});
