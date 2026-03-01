// Airfaiba CRM Service Worker v2
const CACHE_VERSION = "v2";
const CACHE_NAME    = `airfaiba-crm-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  "/",
  "/manifest.json",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-192.png",
  "/icon-maskable-512.png",
];

/* ── Install ── */
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        // addAll will fail if any URL fails — use individual adds to be resilient
        return Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(url).catch((e) => console.warn("[SW] Failed to cache:", url, e.message))
          )
        );
      })
      .then(() => self.skipWaiting())
  );
});

/* ── Activate: remove old caches ── */
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) =>
        Promise.all(
          names
            .filter((n) => n.startsWith("airfaiba-crm-") && n !== CACHE_NAME)
            .map((n) => { console.log("[SW] Deleting old cache:", n); return caches.delete(n); })
        )
      )
      .then(() => self.clients.claim())
  );
});

/* ── Fetch strategy ── */
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // 1. Skip non-GET and cross-origin requests
  if (request.method !== "GET") return;
  if (url.origin !== self.location.origin) return;

  // 2. API calls — always network only, never cache
  if (url.pathname.startsWith("/api/")) return;

  // 3. SPA navigation — network first, fall back to cached index
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          // Cache a copy of the index for offline use
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request, clone));
          }
          return res;
        })
        .catch(() =>
          caches.match("/").then((cached) =>
            cached || caches.match("/index.html")
          )
        )
    );
    return;
  }

  // 4. Static assets — cache first, update in background (stale-while-revalidate)
  if (
    url.pathname.match(/\.(js|css|png|jpg|jpeg|svg|ico|woff2?|ttf)$/) ||
    url.pathname === "/manifest.json"
  ) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((res) => {
            if (res.ok) cache.put(request, res.clone());
            return res;
          })
          .catch(() => null);
        return cached || fetchPromise;
      })
    );
  }
});

/* ── Push notifications ── */
self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data = {};
  try { data = event.data.json(); } catch { data = { title: "Notification", body: event.data.text() }; }

  event.waitUntil(
    self.registration.showNotification(data.title || "Airfaiba CRM", {
      body:    data.body  || "",
      icon:    data.icon  || "/icon-192.png",
      badge:   "/icon-192.png",
      data:    { url: data.url || "/dashboard" },
      vibrate: [200, 100, 200],
    })
  );
});

/* ── Notification click ── */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/dashboard";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});
