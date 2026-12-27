/* GameDeck app-shell service worker: caches static assets and artwork; offline fallback page. */
const STATIC = "gamedeck-static-v1";
const MEDIA = "gamedeck-media-v1";
const PAGES = "gamedeck-pages-v1";
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(STATIC).then((c) => c.addAll(["/offline.html", "/icon.svg"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => ![STATIC, MEDIA, PAGES].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});
async function trimMedia() {
  const cache = await caches.open(MEDIA);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - 300; i++) await cache.delete(keys[i]);
}
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { const copy = res.clone(); caches.open(STATIC).then((c) => c.put(req, copy)); return res; })));
    return;
  }
  if (url.pathname.startsWith("/media/") || url.pathname.startsWith("/_next/image")) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(MEDIA).then((c) => c.put(req, copy)).then(trimMedia); } return res; })));
    return;
  }
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).catch(async () => (await caches.match(req, { ignoreSearch: true, cacheName: PAGES })) || caches.match("/offline.html")),
    );
  }
});

/* Downloads page asks us to keep a player page (and its scripts) for offline play. */
self.addEventListener("message", (e) => {
  const d = e.data || {};
  if (d.type === "cache-page" && typeof d.url === "string" && d.url.startsWith("/play/")) {
    e.waitUntil(
      (async () => {
        const res = await fetch(d.url, { credentials: "same-origin" });
        if (!res.ok) return;
        const html = await res.clone().text();
        await (await caches.open(PAGES)).put(d.url, res);
        const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map((m) => m[1]))];
        const cache = await caches.open(STATIC);
        await Promise.all(assets.map((a) => cache.add(a).catch(() => {})));
      })(),
    );
  }
  if (d.type === "uncache-page" && typeof d.url === "string") {
    e.waitUntil(caches.open(PAGES).then((c) => c.delete(d.url)));
  }
});
