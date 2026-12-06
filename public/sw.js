const AFC_SHELL_CACHE = 'afc-app-shell-v4-0-0';
const AFC_MEDIA_CACHE = 'afc-offline-media-v3';
const SHELL_PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icon.svg',
  '/Logo-ambassadors.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(AFC_SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.map((key) => {
          if (key !== AFC_SHELL_CACHE && key !== AFC_MEDIA_CACHE) {
            return caches.delete(key);
          }
          return Promise.resolve();
        })
      ))
      .then(() => self.clients.claim())
      .then(async () => {
        const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        allClients.forEach((client) => {
          try {
            client.postMessage({ type: 'AFC_SW_UPDATED', cache: AFC_SHELL_CACHE });
          } catch {}
        });
      })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // Never intercept API routes, Vite internal dev endpoints, or Firestore/Firebase auth/sync traffic
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/@vite/') ||
    url.pathname.startsWith('/@fs/') ||
    url.pathname.startsWith('/node_modules/')
  ) {
    return;
  }
  if (/firestore\.googleapis\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|firebaseinstallations\.googleapis\.com/i.test(url.hostname)) {
    return;
  }

  // Navigation requests (HTML app shell): Network-first with instant cached fallback for cold-boot offline launch
  if (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html')) {
    if (url.origin === self.location.origin) {
      event.respondWith(
        fetch(req)
          .then((resp) => {
            if (resp && resp.ok) {
              const copy = resp.clone();
              caches.open(AFC_SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
            }
            return resp;
          })
          .catch(async () => {
            const cached = await caches.match(req) || await caches.match('/') || await caches.match('/index.html');
            return cached || Response.error();
          })
      );
      return;
    }
  }

  const isSameOrigin = url.origin === self.location.origin;

  // Same-origin application modules & stylesheets (/src/*, .ts, .tsx, .js, .mjs, .css): Network-First with offline fallback
  if (isSameOrigin && (url.pathname.startsWith('/src/') || /\.(?:[tj]sx?|mjs|css)(\?|$)/i.test(url.pathname))) {
    event.respondWith(
      fetch(req)
        .then((netResp) => {
          if (netResp && netResp.ok) {
            const copy = netResp.clone();
            caches.open(AFC_SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return netResp;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          return cached || Response.error();
        })
    );
    return;
  }

  // Same-origin static assets & cached Firebase/Font scripts/drill GIFs: Stale-While-Revalidate / Cache-First
  const isCacheableRemoteAsset =
    /^fonts\.(googleapis|gstatic)\.com$/i.test(url.hostname) ||
    /^www\.gstatic\.com$/i.test(url.hostname) ||
    /^(raw\.githubusercontent\.com|i\.ytimg\.com)$/i.test(url.hostname) ||
    (/\.(png|jpg|jpeg|gif|webp|svg|woff2?|css|js)(\?|$)/i.test(url.pathname));

  if (isSameOrigin || isCacheableRemoteAsset) {
    event.respondWith(
      caches.match(req).then((cachedResp) => {
        const networkPromise = fetch(req)
          .then((netResp) => {
            if (netResp && (netResp.ok || netResp.type === 'opaque')) {
              const cacheName = isSameOrigin ? AFC_SHELL_CACHE : AFC_MEDIA_CACHE;
              const copy = netResp.clone();
              caches.open(cacheName).then((c) => c.put(req, copy)).catch(() => {});
            }
            return netResp;
          })
          .catch(() => cachedResp);
        return cachedResp || networkPromise;
      })
    );
  }
});
