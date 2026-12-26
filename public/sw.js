/* Service Worker for English 11 — Offline-Ready Standalone App (iOS & Android) */
const CACHE_NAME = "english11-app-v19";
const CORE_ASSETS = [
  "/",
  "/index.html",
  "/styles.css?v=xmas19",
  "/units.js?v=xmas19",
  "/listening-data.js?v=xmas19",
  "/vocab-data.js?v=xmas19",
  "/data.js?v=xmas19",
  "/app.js?v=xmas19",
  "/manifest.json",
  "/santa-hat.svg",
  "/icons/xmas-fox.png?v=xmas18",
  "/icons/apple-touch-icon.png",
  "/icons/icon-192.png",
  "/icons/icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          CORE_ASSETS.map((asset) =>
            fetch(asset, { cache: "no-store" })
              .then((res) => (res && res.ok ? cache.put(asset, res) : null))
              .catch(() => null)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Always bypass cache for live API calls, teacher portal, and Range-streamed audio files (critical for iOS Safari!)
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/teacher") ||
    url.pathname.startsWith("/audio/")
  ) {
    return;
  }

  // Only handle same-origin app assets
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req, { cache: "no-store" })
      .then((networkRes) => {
        if (networkRes && networkRes.status === 200) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
        }
        return networkRes;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === "navigate") {
            return caches.match("/index.html");
          }
          return new Response("Offline", { status: 503 });
        })
      )
  );
});
