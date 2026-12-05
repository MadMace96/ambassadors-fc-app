import { isHostedPreviewEnvironment } from '../shared/utils/index.ts';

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
        try {
          db.settings(
            isHostedPreviewEnvironment()
              ? { experimentalForceLongPolling: true }
              : { experimentalAutoDetectLongPolling: true }
          );
        } catch (settingsErr) {}
      }
      if (db && initialOffline && typeof db.disableNetwork === 'function') {
        try {
          db.disableNetwork().catch(() => {});
        } catch (netErr) {}
      }
    }
  } catch (e) {}

  return { app, auth, db };
}

export interface NetworkListenersContext {
  db: any;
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
    if (ctx.db && typeof ctx.db.disableNetwork === 'function') {
      try {
        ctx.db.disableNetwork().catch(() => {});
      } catch (e) {}
    }
    ctx.setLastCloudSyncError('Device is offline — changes saved locally');
    ctx.refreshSyncQueueCount();
  });

  window.addEventListener('online', () => {
    ctx.setOffline(false);
    if (ctx.db && typeof ctx.db.enableNetwork === 'function') {
      try {
        ctx.db.enableNetwork().catch(() => {});
      } catch (e) {}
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
  auth: any,
  getInFlightPromise: () => Promise<any> | null,
  setInFlightPromise: (p: Promise<any> | null) => void,
  setLastCloudSyncError: (msg: string) => void
): () => Promise<any> {
  return function ensureFirebaseAuthReady(): Promise<any> {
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
