import { registerDriveBlobFetcher, registerHasDriveTokenChecker } from '../features/drills/drillMediaHelpers.ts';
import { extractGoogleDriveFileId, registerDriveBlobUrlResolver } from '../shared/utils/media.ts';

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.readonly'] as const;
export const DRIVE_WORKSPACE_SCOPES = DRIVE_SCOPES;

const DRIVE_OAUTH_APP_NAME = 'afcDriveOAuth';
const OFFLINE_MEDIA_CACHE_NAME = 'afc-offline-media-v3';
const TOKEN_TTL_MS = 55 * 60 * 1000;

// Strictly in-memory OAuth credentials; never written to localStorage/sessionStorage.
let cachedDriveAccessToken: string | null = null;
let cachedDriveTokenIssuedAt = 0;
let cachedDriveAccountEmail = '';
let authStateListenerBound = false;

const driveBlobUrlMap = new Map<string, string>();
const inFlightBlobFetches = new Map<string, Promise<string | null>>();
const failedAnonymousFetchAt = new Map<string, number>();

let cachedAppletFirebaseConfig: Record<string, any> | null = null;

async function loadAppletFirebaseConfig(fb: any): Promise<Record<string, any> | null> {
  if (cachedAppletFirebaseConfig) return cachedAppletFirebaseConfig;
  try {
    if (typeof fetch === 'function') {
      const resp = await fetch('/firebase-applet-config.json', { cache: 'no-store' });
      if (resp.ok) {
        const parsed = await resp.json();
        if (parsed && typeof parsed === 'object') {
          cachedAppletFirebaseConfig = parsed;
          return cachedAppletFirebaseConfig;
        }
      }
    }
  } catch {
    // fallback below
  }
  const primaryOpts = Array.isArray(fb?.apps) && fb.apps[0]?.options ? fb.apps[0].options : null;
  if (primaryOpts) cachedAppletFirebaseConfig = primaryOpts;
  return cachedAppletFirebaseConfig;
}

async function getDriveOAuthAuth(): Promise<{ fb: any; auth: any } | null> {
  const fb = (globalThis as any).firebase;
  if (!fb || typeof fb.initializeApp !== 'function' || typeof fb.auth !== 'function') {
    return null;
  }
  try {
    const existingApp = Array.isArray(fb.apps)
      ? fb.apps.find((app: any) => app && app.name === DRIVE_OAUTH_APP_NAME)
      : null;
    const cfg = existingApp ? null : await loadAppletFirebaseConfig(fb);
    if (!existingApp && !cfg) return null;
    const driveApp = existingApp || fb.initializeApp(cfg, DRIVE_OAUTH_APP_NAME);
    const driveAuth = fb.auth(driveApp);
    if (driveAuth && !authStateListenerBound && typeof driveAuth.onAuthStateChanged === 'function') {
      authStateListenerBound = true;
      driveAuth.onAuthStateChanged((user: any) => {
        if (!user) {
          cachedDriveAccessToken = null;
          cachedDriveTokenIssuedAt = 0;
          cachedDriveAccountEmail = '';
        } else if (user.email && !cachedDriveAccountEmail) {
          cachedDriveAccountEmail = String(user.email || '').trim();
        }
      });
    }
    return { fb, auth: driveAuth };
  } catch {
    return null;
  }
}

export function getDriveAccessToken(): string | null {
  if (!cachedDriveAccessToken) return null;
  if (Date.now() - cachedDriveTokenIssuedAt >= TOKEN_TTL_MS) {
    cachedDriveAccessToken = null;
    cachedDriveTokenIssuedAt = 0;
    return null;
  }
  return cachedDriveAccessToken;
}

export function hasDriveAccessToken(): boolean {
  return Boolean(getDriveAccessToken());
}

export function getDriveConnectedEmail(): string {
  return hasDriveAccessToken() ? cachedDriveAccountEmail : '';
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
  cachedDriveTokenIssuedAt = 0;
  cachedDriveAccountEmail = '';
}

export async function disconnectGoogleDriveAccount(): Promise<void> {
  clearDriveAccessToken();
  const handle = await getDriveOAuthAuth();
  if (handle && handle.auth && typeof handle.auth.signOut === 'function') {
    try {
      await handle.auth.signOut();
    } catch {
      // ignore secondary sign-out errors
    }
  }
}

export async function connectGoogleDriveAccount(): Promise<{
  ok: boolean;
  email?: string;
  error?: string;
}> {
  const handle = await getDriveOAuthAuth();
  if (!handle || !handle.auth || !handle.fb?.auth?.GoogleAuthProvider) {
    return { ok: false, error: 'Google sign-in SDK is not ready yet. Refresh and try again.' };
  }

  try {
    const provider = new handle.fb.auth.GoogleAuthProvider();
    DRIVE_SCOPES.forEach(scope => {
      provider.addScope(scope);
    });
    provider.setCustomParameters({ prompt: 'select_account' });

    const result = await handle.auth.signInWithPopup(provider);
    const credential = handle.fb.auth.GoogleAuthProvider.credentialFromResult
      ? handle.fb.auth.GoogleAuthProvider.credentialFromResult(result)
      : result?.credential;
    const accessToken = credential?.accessToken ? String(credential.accessToken).trim() : '';

    if (!accessToken) {
      return {
        ok: false,
        error: 'Google Drive permission was not granted. Please approve read-only Drive access.'
      };
    }

    cachedDriveAccessToken = accessToken;
    cachedDriveTokenIssuedAt = Date.now();
    cachedDriveAccountEmail = String(result?.user?.email || '').trim();
    failedAnonymousFetchAt.clear();

    return { ok: true, email: cachedDriveAccountEmail };
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { ok: false, error: 'Google sign-in was closed before finishing.' };
    }
    if (code === 'auth/popup-blocked') {
      return { ok: false, error: 'Pop-up was blocked by the browser. Allow pop-ups for this site and retry.' };
    }
    return {
      ok: false,
      error: String(err?.message || 'Unable to connect Google Drive right now.')
    };
  }
}

export function getCachedDriveBlobUrl(rawFileId: string): string {
  const fileId = extractGoogleDriveFileId(rawFileId) || String(rawFileId || '').trim();
  if (!fileId) return '';
  return driveBlobUrlMap.get(fileId) || '';
}

function makeProxyCacheKey(fileId: string): string {
  return '/api/drive-media-proxy?id=' + encodeURIComponent(fileId);
}

export async function hydrateCachedDriveBlobsFromStorage(): Promise<number> {
  if (typeof caches === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return 0;
  }
  try {
    const cache = await caches.open(OFFLINE_MEDIA_CACHE_NAME);
    const requests = await cache.keys();
    let hydrated = 0;
    await Promise.allSettled(
      requests.map(async req => {
        if (!/\/api\/drive-media-proxy\?/i.test(req.url)) return;
        const fileId = extractGoogleDriveFileId(req.url);
        if (!fileId || driveBlobUrlMap.has(fileId)) return;
        const resp = await cache.match(req);
        if (!resp || !resp.ok) return;
        const ct = String(resp.headers.get('content-type') || '').toLowerCase();
        if (ct && !ct.startsWith('image/')) return;
        const blob = await resp.blob();
        if (!blob || blob.size < 32) return;
        const objUrl = URL.createObjectURL(blob);
        driveBlobUrlMap.set(fileId, objUrl);
        hydrated++;
      })
    );
    return hydrated;
  } catch {
    return 0;
  }
}

async function storeImageResponseInMediaCache(cacheKey: string, resp: Response): Promise<string | null> {
  const ct = String(resp.headers.get('content-type') || '').toLowerCase();
  if (ct && !ct.startsWith('image/') && ct !== 'application/octet-stream') {
    return null;
  }
  const cloneForCache = resp.clone();
  const blob = await resp.blob();
  if (!blob || blob.size < 32) return null;
  if (typeof caches !== 'undefined') {
    caches
      .open(OFFLINE_MEDIA_CACHE_NAME)
      .then(cache => cache.put(new Request(cacheKey), cloneForCache))
      .catch(() => {});
  }
  const objUrl = URL.createObjectURL(blob);
  return objUrl;
}

export async function fetchAndCacheDriveBlobUrl(rawFileId: string): Promise<string | null> {
  const fileId = extractGoogleDriveFileId(rawFileId) || String(rawFileId || '').trim();
  if (!fileId || !/^[A-Za-z0-9_-]{10,120}$/.test(fileId)) return null;

  const existingBlob = driveBlobUrlMap.get(fileId);
  if (existingBlob) return existingBlob;

  const pending = inFlightBlobFetches.get(fileId);
  if (pending) return pending;

  const task = (async (): Promise<string | null> => {
    const cacheKey = makeProxyCacheKey(fileId);

    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(OFFLINE_MEDIA_CACHE_NAME);
        const cachedResp = await cache.match(cacheKey);
        if (cachedResp && cachedResp.ok) {
          const ct = String(cachedResp.headers.get('content-type') || '').toLowerCase();
          if (!ct || ct.startsWith('image/') || ct === 'application/octet-stream') {
            const blob = await cachedResp.blob();
            if (blob && blob.size >= 32) {
              const cachedObjUrl = URL.createObjectURL(blob);
              driveBlobUrlMap.set(fileId, cachedObjUrl);
              return cachedObjUrl;
            }
          }
        }
      } catch {
        // continue to network fetch
      }
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return null;
    }

    const token = getDriveAccessToken();
    if (!token) {
      const lastAnonFail = failedAnonymousFetchAt.get(fileId) || 0;
      if (Date.now() - lastAnonFail < 60000) {
        return null;
      }
    }

    try {
      const canUseProxy =
        typeof window !== 'undefined' &&
        /^https?:/i.test(window.location.protocol) &&
        !/github\.io$/i.test(String(window.location.hostname || ''));

      if (canUseProxy) {
        const proxyResp = await fetch(cacheKey, {
          method: 'GET',
          headers: token ? { Authorization: 'Bearer ' + token } : undefined
        });
        if (proxyResp.ok) {
          const objUrl = await storeImageResponseInMediaCache(cacheKey, proxyResp);
          if (objUrl) {
            driveBlobUrlMap.set(fileId, objUrl);
            return objUrl;
          }
        }
      }

      if (token) {
        const directApiResp = await fetch(
          'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?alt=media&supportsAllDrives=true',
          {
            method: 'GET',
            headers: {
              Authorization: 'Bearer ' + token,
              Accept: 'image/gif,image/webp,image/png,image/jpeg,image/*,*/*;q=0.8'
            }
          }
        );
        if (directApiResp.ok) {
          const objUrl = await storeImageResponseInMediaCache(cacheKey, directApiResp);
          if (objUrl) {
            driveBlobUrlMap.set(fileId, objUrl);
            return objUrl;
          }
        } else if (directApiResp.status === 401) {
          clearDriveAccessToken();
        }
      } else {
        failedAnonymousFetchAt.set(fileId, Date.now());
      }
    } catch {
      if (!token) {
        failedAnonymousFetchAt.set(fileId, Date.now());
      }
    }

    return null;
  })();

  inFlightBlobFetches.set(fileId, task);
  try {
    return await task;
  } finally {
    inFlightBlobFetches.delete(fileId);
  }
}

export async function hydrateDriveImagesInContainer(rootEl: ParentNode | null | undefined): Promise<void> {
  if (!rootEl || !hasDriveAccessToken()) return;
  const imgs = Array.from(rootEl.querySelectorAll('img[data-drive-id]')) as HTMLImageElement[];
  const targets = imgs.filter(img => {
    const fid = extractGoogleDriveFileId(img.getAttribute('data-drive-id') || '');
    if (!fid) return false;
    const currentSrc = img.getAttribute('src') || '';
    return !currentSrc.startsWith('blob:') && !currentSrc.startsWith('data:');
  });
  if (targets.length === 0) return;

  const batchSize = 6;
  for (let i = 0; i < targets.length; i += batchSize) {
    const batch = targets.slice(i, i + batchSize);
    await Promise.allSettled(
      batch.map(async img => {
        const fid = extractGoogleDriveFileId(img.getAttribute('data-drive-id') || '');
        if (!fid) return;
        const blobUrl = await fetchAndCacheDriveBlobUrl(fid);
        if (!blobUrl || !img.isConnected) return;
        const wrap = img.closest('.gif-preview-wrap');
        if (wrap) {
          wrap.querySelectorAll('.drill-media-unavailable').forEach(el => el.remove());
          const enlargeHint = wrap.querySelector('.gif-enlarge-hint') as HTMLElement | null;
          if (enlargeHint) enlargeHint.style.display = '';
        }
        img.style.display = '';
        img.setAttribute('data-drive-blob-tried', '1');
        img.src = blobUrl;
      })
    );
  }
}

registerDriveBlobUrlResolver(getCachedDriveBlobUrl);
registerDriveBlobFetcher(fetchAndCacheDriveBlobUrl);
registerHasDriveTokenChecker(hasDriveAccessToken);
