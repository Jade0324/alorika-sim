/**
 * sw.js — Offline-ready Service Worker for Alorika Tech Support Simulator.
 * - API calls (/api/*.php) are never cached (always live network).
 * - App code (HTML/JS/CSS/JSON) uses network-first with cache fallback so local
 *   edits show immediately while still booting offline in classroom demos.
 * - Static media (textures, voice MP3s) and pinned Three.js CDN modules use
 *   stale-while-revalidate / cache-first for fast cold loads & full offline play.
 */
const CACHE = 'alorika-sim-v4';

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Never cache dynamic PHP API endpoints or large streaming video range requests
  if (url.pathname.includes('/api/') || req.headers.has('range')) return;

  const isPinnedCdn = url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('/three@');
  const isSameOrigin = url.origin === self.location.origin;
  if (!isSameOrigin && !isPinnedCdn) return;

  const isStaticAsset = isPinnedCdn || /\.(jpg|jpeg|png|webp|mp3|ogg|svg|woff2?)$/i.test(url.pathname);

  if (isStaticAsset) {
    // Cache-first for immutable CDN modules and media assets
    e.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // Network-first for HTML/JS/CSS/JSON so updates appear instantly, offline fallback if disconnected
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      try {
        const res = await fetch(req);
        if (res && res.ok) cache.put(req, res.clone());
        return res;
      } catch {
        const cached = await cache.match(req);
        if (cached) return cached;
        throw new Error('Offline and not cached');
      }
    })
  );
});
