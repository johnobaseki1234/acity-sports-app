// Bump this on every deploy that changes caching behavior — it's the only
// way the browser detects this file changed and installs the new worker.
const CACHE_NAME = "fenrix-v6";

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
          .filter((key) => key.startsWith("fenrix-v") && key !== CACHE_NAME)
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

  // Only cache the offline shell and versioned framework assets. Leave page
  // data, API responses and capability links to the browser and server.
  if (url.search || event.request.headers.has("RSC") || event.request.headers.has("Authorization")) return;
  if (!OFFLINE_FILES.includes(url.pathname) && !url.pathname.startsWith("/_next/static/")) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(event.request);
    if (cached) return cached;
    const response = await fetch(event.request);
    const policy = response.headers.get("cache-control") || "";
    if (response.status === 200 && !response.redirected && !/private|no-store/i.test(policy)) {
      await cache.put(event.request, response.clone()).catch(() => {});
    }
    return response;
  })());
});

// ── Client-side notification inbox ──────────────────────────────
// There is no server-side notifications table (see FENRIX_AUDIT_V2 Fix 11):
// this IndexedDB store is the only record of what was pushed, so the bell
// in the header has something to show even for a page that wasn't open when
// the push arrived. Kept to the last INBOX_LIMIT entries.
const INBOX_DB = "fenrix-notifications";
const INBOX_STORE = "items";
const INBOX_LIMIT = 10;

function openInboxDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(INBOX_DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(INBOX_STORE)) {
        req.result.createObjectStore(INBOX_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function storeInboxItem(item) {
  const db = await openInboxDb();

  await new Promise((resolve, reject) => {
    const tx = db.transaction(INBOX_STORE, "readwrite");
    tx.objectStore(INBOX_STORE).put(item);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });

  const all = await new Promise((resolve, reject) => {
    const req = db.transaction(INBOX_STORE, "readonly").objectStore(INBOX_STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  const stale = all.sort((a, b) => b.ts - a.ts).slice(INBOX_LIMIT);
  if (stale.length > 0) {
    const tx = db.transaction(INBOX_STORE, "readwrite");
    const store = tx.objectStore(INBOX_STORE);
    for (const s of stale) store.delete(s.id);
  }

  // Live-updates any open tab's bell badge without it having to poll IndexedDB.
  new BroadcastChannel("fenrix-notifications").postMessage({ type: "new", item });
}

function makeInboxId() {
  return self.crypto?.randomUUID ? self.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

self.addEventListener("push", (event) => {
  let payload = { title: "Fenrix Sports", body: "" };
  try {
    if (event.data) payload = { ...payload, ...event.data.json() };
  } catch {
    // Non-JSON push payload — fall back to the default title/body.
  }

  const item = {
    id: makeInboxId(),
    title: payload.title,
    body: payload.body,
    url: payload.url || "/",
    ts: Date.now(),
    read: false,
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(payload.title, {
        body: payload.body,
        icon: "/icon-192x192.png",
        badge: "/icon-192x192.png",
        data: { url: payload.url || "/" },
      }),
      storeInboxItem(item).catch(() => {}),
    ])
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