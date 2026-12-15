const AFC_BUILD_ID = '__AFC_BUILD_ID__';
const AFC_SHELL_CACHE = 'afc-shell-' + AFC_BUILD_ID;
const AFC_MEDIA_CACHE = 'afc-offline-media-v3';
const BUILD_PRECACHE_ASSETS = /*__AFC_PRECACHE_ASSETS__*/ [];

const BASE_SHELL_PRECACHE_URLS = [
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

const ENTRY_DOC_PATHS = new Set(['/', '/index.html', '/manifest.webmanifest']);

function isHashedBuildAssetPath(pathname) {
  return /^\/assets\/.+-[a-zA-Z0-9_-]{6,}\.(?:js|mjs|css|woff2?|png|svg|webp)$/i.test(pathname);
}

const IS_DEV_SW = AFC_BUILD_ID.startsWith('dev-') || AFC_BUILD_ID.includes('__AFC_BUILD_ID__');

self.addEventListener('install', (event) => {
  if (IS_DEV_SW) {
    self.skipWaiting();
    return;
  }
  event.waitUntil(
    caches.open(AFC_SHELL_CACHE)
      .then(async (cache) => {
        const allUrls = Array.from(new Set([...BASE_SHELL_PRECACHE_URLS, ...BUILD_PRECACHE_ASSETS])).filter(Boolean);
        await Promise.allSettled(
          allUrls.map(async (assetUrl) => {
            const req = ENTRY_DOC_PATHS.has(assetUrl)
              ? new Request(assetUrl, { cache: 'no-store' })
              : new Request(assetUrl, { cache: 'no-cache' });
            const resp = await fetch(req);
            if (resp && resp.ok) {
              await cache.put(assetUrl, resp);
            }
          })
        );
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('message', (event) => {
  if (event && event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    self.clients.claim()
      .then(() => caches.keys())
      .then((keys) => Promise.all(
        keys.map((key) => {
          const isOldShellCache =
            key !== AFC_SHELL_CACHE &&
            key !== AFC_MEDIA_CACHE &&
            (key.startsWith('afc-shell-') || key.startsWith('afc-app-shell-'));
          if (isOldShellCache) {
            return caches.delete(key);
          }
          return Promise.resolve();
        })
      ))
      .then(async () => {
        const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        allClients.forEach((client) => {
          try {
            client.postMessage({ type: 'AFC_SW_UPDATED', buildId: AFC_BUILD_ID, cache: AFC_SHELL_CACHE });
          } catch {}
        });
      })
  );
});

self.addEventListener('fetch', (event) => {
  if (IS_DEV_SW) return;
  const req = event.request;
  // Never intercept or cache API mutations or non-GET requests
  if (!req || req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  const isSameOrigin = url.origin === self.location.origin;

  // Never cache service worker script itself, API endpoints, Vite dev internals, or Firebase/Firestore traffic
  if (
    (isSameOrigin && url.pathname === '/sw.js') ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/firebase-applet-config.json' ||
    url.pathname.startsWith('/@vite/') ||
    url.pathname.startsWith('/@fs/') ||
    url.pathname.startsWith('/node_modules/')
  ) {
    return;
  }
  if (/firestore\.googleapis\.com|identitytoolkit\.googleapis\.com|securetoken\.googleapis\.com|firebaseinstallations\.googleapis\.com/i.test(url.hostname)) {
    return;
  }

  // Entry HTML documents: Network-First bypassing long-lived HTTP cache, with offline shell fallback
  if (isSameOrigin && (req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html'))) {
    event.respondWith(
      fetch(new Request(req, { cache: 'no-store' }))
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(AFC_SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return resp;
        })
        .catch(async () => {
          const cached =
            await caches.match(req) ||
            await caches.match('/index.html') ||
            await caches.match('/');
          return cached || Response.error();
        })
    );
    return;
  }

  // Web App Manifest: Network-First so install identity updates stay fresh, with offline fallback
  if (isSameOrigin && url.pathname === '/manifest.webmanifest') {
    event.respondWith(
      fetch(new Request(req, { cache: 'no-cache' }))
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(AFC_SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return resp;
        })
        .catch(async () => (await caches.match(req)) || Response.error())
    );
    return;
  }

  // Content-hashed production build assets (/assets/*-<hash>.*): Cache-First for instant offline launches
  if (isSameOrigin && isHashedBuildAssetPath(url.pathname)) {
    event.respondWith(
      caches.open(AFC_SHELL_CACHE).then(async (cache) => {
        const cachedResp = await cache.match(req);
        if (cachedResp) return cachedResp;
        try {
          const netResp = await fetch(req);
          if (netResp && netResp.ok) {
            cache.put(req, netResp.clone()).catch(() => {});
          }
          return netResp;
        } catch {
          return Response.error();
        }
      })
    );
    return;
  }

  // Unhashed same-origin modules/stylesheets (/src/*, etc.): Network-First with offline fallback
  if (isSameOrigin && (url.pathname.startsWith('/src/') || /\.(?:[tj]sx?|mjs|css)(\?|$)/i.test(url.pathname))) {
    event.respondWith(
      fetch(new Request(req, { cache: 'no-cache' }))
        .then((netResp) => {
          if (netResp && netResp.ok) {
            const copy = netResp.clone();
            caches.open(AFC_SHELL_CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return netResp;
        })
        .catch(async () => (await caches.match(req)) || Response.error())
    );
    return;
  }

  // Same-origin static assets (icons/crests) & approved remote fonts/Firebase SDK/drill media: Stale-While-Revalidate
  const isDriveImageEndpoint =
    /^lh\d+\.googleusercontent\.com$/i.test(url.hostname) ||
    /^drive\.usercontent\.google\.com$/i.test(url.hostname) ||
    (/^drive\.google\.com$/i.test(url.hostname) && /^\/(?:uc|thumbnail)$/i.test(url.pathname));
  const isCacheableRemoteAsset =
    isDriveImageEndpoint ||
    /^fonts\.(googleapis|gstatic)\.com$/i.test(url.hostname) ||
    /^www\.gstatic\.com$/i.test(url.hostname) ||
    /^(raw\.githubusercontent\.com|i\.ytimg\.com)$/i.test(url.hostname) ||
    /\.(png|jpg|jpeg|gif|webp|svg|woff2?|css|js)(\?|$)/i.test(url.pathname);

  if (isSameOrigin || isCacheableRemoteAsset) {
    event.respondWith(
      caches.match(req).then((cachedResp) => {
        const networkPromise = fetch(req)
          .then((netResp) => {
            const ct = netResp ? (netResp.headers.get('content-type') || '') : '';
            const isValidAssetResp =
              netResp &&
              ((!isSameOrigin && netResp.type === 'opaque') ||
                (netResp.ok && !/text\/html/i.test(ct)));
            if (isValidAssetResp) {
              const cacheName = isSameOrigin ? AFC_SHELL_CACHE : AFC_MEDIA_CACHE;
              const copy = netResp.clone();
              caches.open(cacheName).then((c) => c.put(req, copy)).catch(() => {});
            }
            return netResp;
          })
          .catch(() => cachedResp || Response.error());
        return cachedResp || networkPromise;
      })
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event && event.data ? event.data.json() : {};
  } catch {
    try {
      payload = { body: event && event.data ? event.data.text() : '' };
    } catch {
      payload = {};
    }
  }
  const data = (payload && typeof payload.data === 'object' && payload.data) || {};
  const title = (payload && payload.title) || 'Ambassadors FC';
  const options = {
    body: (payload && payload.body) || 'New update in Ambassadors FC',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: (payload && payload.tag) || data.id || 'afc-alert',
    renotify: true,
    data
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const qs = new URLSearchParams();
  if (data.id) qs.set('notifId', String(data.id));
  if (data.kind) qs.set('notifKind', String(data.kind));
  if (data.entityType) qs.set('notifEntityType', String(data.entityType));
  if (data.entityId) qs.set('notifEntityId', String(data.entityId));
  if (data.teamName) qs.set('notifTeam', String(data.teamName));
  if (data.title) qs.set('notifTitle', String(data.title));
  const targetUrl = '/?' + qs.toString();

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          try {
            client.postMessage({ type: 'AFC_NOTIFICATION_CLICK', data });
          } catch {}
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

