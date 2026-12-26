// Bump the version whenever caching rules change: activate() drops old caches.
// v6: Today opens offline from the last copy of its page (PAGES).
const CACHE_NAME = "traverse-cache-v6";
const PAGES = "traverse-pages-v1";
const TODAY = "/today";
const SLOW_MS = 5000;
const OFFLINE_URL = "/offline.html";
// Holds the queue that keeps ticks made offline: Today needs it, but its name
// has no hash, so the network's copy wins when there is one.
const QUEUE_SCRIPT = "/sw-register.js";
const PRECACHE = [
  QUEUE_SCRIPT,
  "/manifest.json",
  "/favicon.svg",
  "/icons/icon-192.png",
  "/icons/apple-touch-icon.png",
  OFFLINE_URL,
];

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
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME && key !== PAGES)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// Built assets have content hashes in their names, so a cached copy is never stale.
function isImmutableAsset(url) {
  return (
    url.pathname.startsWith("/_astro/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname === "/favicon.svg"
  );
}

// Pages come from the network. The last Today page is kept so it opens with no
// signal, or a very slow one; it fills itself from the device's copy of the
// day and refreshes when it can. A signed-out page means nobody is here now,
// so the kept page (someone's day) goes.
async function page(event, path) {
  const pages = await caches.open(PAGES);
  // "/" too: that's where older home screen icons open.
  const kept =
    path === TODAY || path === "/" ? await pages.match(TODAY) : undefined;
  const fresh = fetch(event.request).then(async (response) => {
    if (response.status === 200) {
      if (path === TODAY) await pages.put(TODAY, response.clone());
      else if (path === "/login") await pages.delete(TODAY);
    }
    return response;
  });
  event.waitUntil(fresh.catch(() => undefined));
  try {
    if (!kept || path !== TODAY) return await fresh;
    const slow = new Promise((resolve) =>
      setTimeout(() => resolve(kept.clone()), SLOW_MS),
    );
    return await Promise.race([fresh, slow]);
  } catch {
    return kept || (await caches.match(OFFLINE_URL)) || Response.error();
  }
}

// What the page loaded before this worker was in charge (a first visit),
// Today's own page included.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "KEEP" || !Array.isArray(event.data.urls)) return;
  if (event.data.today) {
    event.waitUntil(
      caches
        .open(PAGES)
        .then(async (pages) => {
          if (await pages.match(TODAY)) return;
          const response = await fetch(TODAY);
          if (response.status === 200 && !response.redirected)
            await pages.put(TODAY, response);
        })
        .catch(() => undefined),
    );
  }
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        event.data.urls
          .filter((u) => isImmutableAsset(new URL(u, self.location.origin)))
          .map(async (u) => {
            if (!(await cache.match(u)))
              await cache.add(u).catch(() => undefined);
          }),
      ),
    ),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  // Signing out or deleting the account: the kept page goes with it.
  if (
    request.method === "POST" &&
    (url.pathname === "/api/auth/logout" ||
      url.pathname === "/api/account/delete")
  ) {
    event.waitUntil(caches.delete(PAGES));
    return;
  }
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  // Data is never served from cache: always the server's current answer.
  // (No respondWith → the browser fetches normally.)
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/"))
    return;

  if (request.mode === "navigate") {
    event.respondWith(page(event, url.pathname));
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
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, clone));
            }
            return response;
          }),
      ),
    );
  }

  if (url.pathname === QUEUE_SCRIPT) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.status === 200) {
            const clone = response.clone();
            event.waitUntil(
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(QUEUE_SCRIPT, clone)),
            );
          }
          return response;
        })
        .catch(
          async () => (await caches.match(QUEUE_SCRIPT)) || Response.error(),
        ),
    );
  }
  // Everything else: plain network.
});
