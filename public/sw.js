const CACHE_NAME = "crystal-shop-local-v1";
const APP_SHELL = ["/", "/login", "/pos", "/sales", "/manage", "/inventory", "/purchases", "/finance", "/expenses", "/financials", "/register", "/manifest.json", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const scripts = new Set();
      for (const path of APP_SHELL) {
        try {
          const response = await fetch(path, { cache: "no-store" });
          if (!response.ok) continue;
          const copy = response.clone();
          await cache.put(path, copy);
          const html = await response.text();
          for (const match of html.matchAll(/<script[^>]+src="([^"]+)"/g)) scripts.add(match[1]);
        } catch { /* an optional shell route can be warmed on first visit */ }
      }
      await Promise.all([...scripts].map(async (script) => {
        try { const response = await fetch(script, { cache: "no-store" }); if (response.ok) await cache.put(script, response); } catch { /* retry at runtime */ }
      }));
    }).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Stale-while-revalidate for the application shell. API responses and
// Supabase traffic are never cached here; business snapshots live in IndexedDB.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/_next/data/")) return;
  if (url.origin !== self.location.origin) return; // let cross-origin (e.g. Supabase) pass through untouched

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request);
      const networkFetch = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            cache.put(event.request, response.clone());
          }
          return response;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
