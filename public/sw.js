// Bump the version whenever caching rules change: activate() drops old caches.
// v4 purges v3, which served stale /api responses (marked-done steps came back).
const CACHE_NAME = "traverse-cache-v4";
const OFFLINE_URL = "/offline.html";
const PRECACHE = ["/manifest.json", "/favicon.svg", "/icons/favicon-white.png", "/icons/favicon-black.png", OFFLINE_URL];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// Built assets have content hashes in their names, so a cached copy is never stale.
function isImmutableAsset(url) {
  return url.pathname.startsWith("/_astro/") || url.pathname.startsWith("/icons/") || url.pathname === "/favicon.svg";
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // Data is never served from cache: always the server's current answer.
  // (No respondWith → the browser fetches normally.)
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) return;

  // Pages: always the network. Offline, show the offline page rather than an
  // old copy of someone's day.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  if (isImmutableAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response && response.status === 200) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
          }),
      ),
    );
  }
  // Everything else: plain network.
});
