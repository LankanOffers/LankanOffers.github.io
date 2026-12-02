/*
 * Lanka Offers service worker (hand-written, no build plugin).
 *  - Pages, RSC payloads and /data/*.json: network-first, so a redeploy with new
 *    offers shows up on the next online visit; cached copy when offline.
 *  - Hashed static assets (/_next/static, icons, fonts): cache-first.
 *  - Offline fallback page for navigations that were never cached.
 * Works under any base path because everything is resolved from the registration scope.
 */
const VERSION = "v1";
const STATIC_CACHE = `lo-static-${VERSION}`;
const RUNTIME_CACHE = `lo-runtime-${VERSION}`;
const SCOPE_PATH = new URL(self.registration.scope).pathname; // e.g. "/" or "/lanka-offers/"
const OFFLINE_URL = `${SCOPE_PATH}offline.html`;
const PRECACHE = [OFFLINE_URL, `${SCOPE_PATH}manifest.webmanifest`, `${SCOPE_PATH}icons/icon.svg`, `${SCOPE_PATH}icons/icon-192.png`];
const MAX_STATIC_ENTRIES = 200;
const MAX_RUNTIME_ENTRIES = 80;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("lo-") && ![STATIC_CACHE, RUNTIME_CACHE].includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith(`${SCOPE_PATH}_next/static/`) ||
    url.pathname.startsWith(`${SCOPE_PATH}icons/`) ||
    /\.(?:woff2?|png|svg|ico)$/.test(url.pathname)
  );
}

function isData(request, url) {
  return (
    url.pathname.startsWith(`${SCOPE_PATH}data/`) ||
    url.pathname.endsWith(".txt") ||
    request.headers.get("RSC") === "1"
  );
}

async function networkFirst(request, { fallbackToOffline = false } = {}) {
  const cache = await caches.open(RUNTIME_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) {
      await cache.put(request, response.clone());
      trim(RUNTIME_CACHE, MAX_RUNTIME_ENTRIES);
    }
    return response;
  } catch (error) {
    const cached = (await cache.match(request)) || (await cache.match(request, { ignoreSearch: true }));
    if (cached) return cached;
    if (fallbackToOffline) {
      const offline = await caches.match(OFFLINE_URL);
      if (offline) return offline;
    }
    throw error;
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(STATIC_CACHE);
    await cache.put(request, response.clone());
    trim(STATIC_CACHE, MAX_STATIC_ENTRIES);
  }
  return response;
}

// The first page view loads before the worker controls it, so the page sends the
// URLs it already loaded (HTML, CSS, JS, fonts) to be cached for offline use.
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "CACHE_URLS" || !Array.isArray(data.urls)) return;
  event.waitUntil(
    Promise.all(
      data.urls.slice(0, 100).map(async (href) => {
        try {
          const url = new URL(href, self.location.origin);
          if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) return;
          const cacheName = isStaticAsset(url) ? STATIC_CACHE : RUNTIME_CACHE;
          const cache = await caches.open(cacheName);
          if (await cache.match(url.href)) return;
          const response = await fetch(url.href, { credentials: "same-origin" });
          if (response.ok) await cache.put(url.href, response);
        } catch {
          // Best effort only.
        }
      }),
    ),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, { fallbackToOffline: true }));
  } else if (isData(request, url)) {
    event.respondWith(networkFirst(request));
  } else if (isStaticAsset(url)) {
    event.respondWith(cacheFirst(request));
  }
});
