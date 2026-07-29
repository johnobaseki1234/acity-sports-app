// Bump this on every deploy that changes caching behavior — it's the only
// way the browser detects this file changed and installs the new worker.
const CACHE_NAME = "fenrix-v5";

const OFFLINE_FILES = [
  "/offline.html",
  "/manifest.json",
  "/icon-192x192.png",
  "/icon-512x512.png",
  // offline.html's centrepiece — must be available with zero network, so it is
  // precached here. Kept downscaled (~80KB) precisely because every install
  // pays for this list up front.
  "/fenrix-shattered-emblem.png",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();

  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(OFFLINE_FILES))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();

      await Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      );

      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);

  if (url.origin !== location.origin) return;

  // HTML pages — network-only. Never cache a full page: every deploy ships
  // a fresh build with newly hashed /_next/static/<buildId>/ asset paths, and
  // a cached page from a previous deploy would reference paths Vercel has
  // since garbage-collected once the next deployment is promoted (this is
  // what caused "Deployment not found" on installs that hit this fallback).
  // The only offline fallback is the static offline.html shell, which links
  // to no build-specific assets.
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request, { cache: "no-store" }).catch(
        () => caches.match("/offline.html")
      )
    );

    return;
  }

  // Static assets
  event.respondWith(
    caches.match(event.request).then(async (cached) => {
      const network = fetch(event.request)
        .then((response) => {
          const clone = response.clone();

          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, clone);
          });

          return response;
        })
        .catch(() => cached);

      return cached || network;
    })
  );
});

self.addEventListener("push", (event) => {
  let payload = { title: "Fenrix Sports", body: "" };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    // Non-JSON push payload — fall back to the default title/body.
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icon-192x192.png",
      badge: "/icon-192x192.png",
      data: { url: payload.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url === url && "focus" in client) return client.focus();
      }
      return clients.openWindow(url);
    })
  );
});