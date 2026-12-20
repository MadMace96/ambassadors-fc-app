export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCozRxKShn4C6HNI8m7LGkA5frMM7yEvUY',
  authDomain: 'ambassadors-fc.firebaseapp.com',
  projectId: 'ambassadors-fc',
  storageBucket: 'ambassadors-fc.firebasestorage.app',
  messagingSenderId: '165928714512',
  appId: '1:165928714512:web:3834e4189441c04c20a595',
  measurementId: 'G-6P5VXRMN8J'
};

export interface FirebaseClientHandles {
  app: any;
  auth: any;
  db: any;
}

export function initFirebaseClient(initialOffline: boolean): FirebaseClientHandles {
  let app: any = null;
  let auth: any = null;
  let db: any = null;
  const fb = (globalThis as any).firebase;
  try {
    if (typeof fb !== 'undefined') {
      app = fb.apps.length ? fb.app() : fb.initializeApp(FIREBASE_CONFIG);
      auth = fb.auth();
      db = fb.firestore();
      if (db && typeof db.settings === 'function') {
        const supportsStreams = typeof ReadableStream !== 'undefined' && typeof fetch === 'function';
        try {
          db.settings({
            experimentalAutoDetectLongPolling: true,
            useFetchStreams: supportsStreams,
            merge: true
          });
        } catch {
          try {
            db.settings({ experimentalAutoDetectLongPolling: true, merge: true });
          } catch (fallbackErr) {
            console.warn('[firebase] Could not apply Firestore settings:', fallbackErr);
          }
        }
      }
      if (db && initialOffline && typeof db.disableNetwork === 'function') {
        try {
          db.disableNetwork().catch(() => { /* network already offline */ });
        } catch (netErr) {
          console.warn('[firebase] Could not disable Firestore network:', netErr);
        }
      }
    }
  } catch (err) {
    console.warn('[firebase] Client initialization failed:', err);
  }

  return { app, auth, db };
}

const FIREBASE_COMPAT_URLS = [
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js'
];

let firebaseBgLoadPromise: Promise<FirebaseClientHandles> | null = null;

function loadExternalScriptAsync(src: string): Promise<boolean> {
  return new Promise(resolve => {
    if (typeof document === 'undefined' || !document.head) {
      resolve(false);
      return;
    }
    const existing = Array.from(document.scripts || []).find(s => s.src === src);
    if (existing) {
      if ((existing as any).dataset?.loaded === '1') {
        resolve(true);
        return;
      }
      existing.addEventListener('load', () => resolve(true), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      script.dataset.loaded = '1';
      resolve(true);
    };
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export function loadFirebaseCompatSdkInBackground(
  initialOffline: boolean,
  onReady: (handles: FirebaseClientHandles) => void
): Promise<FirebaseClientHandles> {
  if (typeof (globalThis as any).firebase !== 'undefined') {
    const handles = initFirebaseClient(initialOffline);
    onReady(handles);
    return Promise.resolve(handles);
  }
  if (initialOffline || typeof document === 'undefined') {
    return Promise.resolve({ app: null, auth: null, db: null });
  }
  if (firebaseBgLoadPromise) return firebaseBgLoadPromise;

  firebaseBgLoadPromise = new Promise(resolve => {
    setTimeout(async () => {
      for (const url of FIREBASE_COMPAT_URLS) {
        const ok = await loadExternalScriptAsync(url);
        if (!ok) {
          const empty = { app: null, auth: null, db: null };
          resolve(empty);
          return;
        }
      }
      const handles = initFirebaseClient(
        typeof navigator !== 'undefined' && navigator.onLine === false
      );
      try {
        onReady(handles);
      } catch {
        // never crash startup if late cloud hydration encounters an error
      }
      resolve(handles);
    }, 0);
  });
  return firebaseBgLoadPromise;
}

export interface NetworkListenersContext {
  getDb: () => any;
  getActiveTeamName: () => string;
  getCurrentUser: () => any;
  setOffline: (offline: boolean) => void;
  setLastCloudSyncError: (msg: string) => void;
  refreshSyncQueueCount: () => void;
  setCloudSyncBadge: (state: string, label: string) => void;
  flushOfflineSyncQueue: () => Promise<any>;
  syncAllClubTeamsFromCloud: () => Promise<any>;
  attachFirestoreTeamSync: (teamName: string) => Promise<any>;
  cacheOfflineSidelineAssets: () => Promise<any>;
  attachFirestoreClubSync: () => Promise<any>;
}

export function bindCloudNetworkListeners(ctx: NetworkListenersContext): void {
  if (typeof window === 'undefined' || (window as any).__afcNetworkListenersBound) return;
  (window as any).__afcNetworkListenersBound = true;

  window.addEventListener('offline', () => {
    ctx.setOffline(true);
    const db = ctx.getDb();
    if (db && typeof db.disableNetwork === 'function') {
      try {
        db.disableNetwork().catch(() => { /* ignore offline transition rejection */ });
      } catch (err) {
        console.warn('[firebase] disableNetwork error:', err);
      }
    }
    ctx.setLastCloudSyncError('Device is offline — changes saved locally');
    ctx.refreshSyncQueueCount();
  });

  window.addEventListener('online', () => {
    ctx.setOffline(false);
    const db = ctx.getDb();
    if (db && typeof db.enableNetwork === 'function') {
      try {
        db.enableNetwork().catch(() => { /* ignore online transition rejection */ });
      } catch (err) {
        console.warn('[firebase] enableNetwork error:', err);
      }
    }
    ctx.setCloudSyncBadge('syncing', 'Syncing...');
    ctx.flushOfflineSyncQueue()
      .then(() => {
        ctx.syncAllClubTeamsFromCloud().catch(() => {});
        const activeTeam = ctx.getActiveTeamName();
        if (typeof activeTeam === 'string' && activeTeam) {
          ctx.attachFirestoreTeamSync(activeTeam).catch(() => {});
        }
      })
      .catch(() => {});
    ctx.cacheOfflineSidelineAssets().catch(() => {});
    if (ctx.getCurrentUser()) {
      ctx.attachFirestoreClubSync().catch(() => {});
    }
  });
}

export function createEnsureFirebaseAuthReady(
  getAuth: () => any,
  getInFlightPromise: () => Promise<any> | null,
  setInFlightPromise: (p: Promise<any> | null) => void,
  setLastCloudSyncError: (msg: string) => void
): () => Promise<any> {
  return function ensureFirebaseAuthReady(): Promise<any> {
    const auth = typeof getAuth === 'function' ? getAuth() : null;
    if (!auth) return Promise.resolve(null);
    if (auth.currentUser) return Promise.resolve(auth.currentUser);
    const inFlight = getInFlightPromise();
    if (!inFlight) {
      const nextPromise: Promise<any> = auth
        .signInAnonymously()
        .then((cred: any) => {
          setInFlightPromise(null);
          return (cred && cred.user) || auth.currentUser;
        })
        .catch((err: any) => {
          setInFlightPromise(null);
          setLastCloudSyncError((err && err.message) || 'Anonymous auth disabled');
          return null;
        });
      setInFlightPromise(nextPromise);
      return nextPromise;
    }
    return inFlight;
  };
}
