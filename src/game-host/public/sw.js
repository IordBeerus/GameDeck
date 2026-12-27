/* GameDeck offline service worker, registered on a game's own origin only when the user
   chooses "Install for offline play". Serves cached build files first, then the network. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

async function fromCache(request) {
  const keys = (await caches.keys()).filter((k) => k.startsWith("gamedeck-build-"));
  for (const key of keys) {
    const cache = await caches.open(key);
    const hit = (await cache.match(request)) || (await cache.match(request, { ignoreSearch: true }));
    if (hit) return hit;
  }
  return null;
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname === "/__gamedeck/manifest.json" || url.pathname === "/__gamedeck/install.html") return;
  event.respondWith(
    (async () => {
      const cached = await fromCache(event.request);
      if (cached) return cached;
      try {
        return await fetch(event.request);
      } catch (err) {
        if (event.request.mode === "navigate") {
          const index = await fromCache(new Request("/index.html"));
          if (index) return index;
        }
        throw err;
      }
    })(),
  );
});
