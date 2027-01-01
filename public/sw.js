// Raise this number when the offline workout page changes, so installed phones
// fetch the new page instead of keeping their saved copy.
const CACHE_VERSION = "compass-shell-v7";
const STATIC_ASSETS = [
  "/manifest.webmanifest",
  "/apple-touch-icon.png",
  "/icon-192.png",
  "/icon-512.png",
  "/icon.png",
  "/favicon-32.png",
  "/logo-mark.svg",
  "/logo.svg",
  "/logo.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_VERSION);
      await cache.addAll(STATIC_ASSETS);
      // Cache the stable logger shell and its entry assets before an offline
      // workout is started. The session itself still comes from Firestore's
      // persistent local cache and the local pending-set queue.
      const response = await fetch("/workout/offline");
      if (!response.ok) return;
      await cache.put("/workout/offline", response.clone());
      const html = await response.text();
      const assets = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^\"]+)"/g)]
        .map((match) => match[1]);
      await Promise.allSettled(assets.map((asset) => cache.add(asset)));
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (url.pathname.startsWith("/__/auth/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && (url.pathname.startsWith("/workout/") || url.pathname === "/fitness")) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_VERSION);
          const cached = await cache.match(request, { ignoreSearch: url.pathname === "/workout/offline" });
          if (cached) return cached;
          if (url.pathname.startsWith("/workout/") && url.pathname !== "/workout/offline") {
            const id = url.pathname.split("/")[2];
            return Response.redirect(new URL(`/workout/offline?id=${encodeURIComponent(id)}`, self.location.origin), 302);
          }
          return Response.error();
        }),
    );
    return;
  }

  const cacheable =
    STATIC_ASSETS.includes(url.pathname) ||
    url.pathname.startsWith("/_next/static/");

  if (!cacheable) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      const fetched = fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => cached || Response.error());

      return cached || fetched;
    }),
  );
});
