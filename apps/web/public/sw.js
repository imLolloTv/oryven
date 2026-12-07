const ASSETS_CACHE = "oryven-assets-v1";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== ASSETS_CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept API calls, container boot version checks, HTML shell, or SW itself
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname === "/version.json" ||
    url.pathname === "/sw.js" ||
    url.pathname === "/index.html" ||
    request.mode === "navigate"
  ) {
    return;
  }

  // Cache-first only for immutable content-hashed Vite bundles
  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      caches.open(ASSETS_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      }),
    );
  }
});
