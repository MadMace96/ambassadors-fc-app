export const DRIVE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly'
] as const;

const DRIVE_OAUTH_APP_NAME = 'afcDriveOAuth';

// In-memory ONLY per Workspace integration security rules (never persisted to localStorage/sessionStorage).
let cachedDriveAccessToken: string | null = null;
let cachedDriveAccountEmail = '';
let driveAuthListenerBound = false;
let isDriveAuthInProgress = false;

async function getDriveFirebaseAuth(): Promise<any | null> {
  const fb = (globalThis as any).firebase;
  if (!fb || typeof fb.initializeApp !== 'function' || typeof fb.auth !== 'function') {
    return null;
  }

  let existingApp: any = null;
  if (Array.isArray(fb.apps)) {
    existingApp = fb.apps.find((a: any) => a && a.name === DRIVE_OAUTH_APP_NAME) || null;
  }

  if (!existingApp) {
    try {
      const resp = await fetch('/firebase-applet-config.json', { cache: 'no-store' });
      if (!resp.ok) return null;
      const cfg = await resp.json();
      if (!cfg || !cfg.apiKey || !cfg.authDomain || !cfg.projectId) {
        return null;
      }
      existingApp = fb.initializeApp(cfg, DRIVE_OAUTH_APP_NAME);
    } catch {
      return null;
    }
  }

  const driveAuth = typeof existingApp.auth === 'function' ? existingApp.auth() : fb.auth(existingApp);
  if (driveAuth && !driveAuthListenerBound && typeof driveAuth.onAuthStateChanged === 'function') {
    driveAuthListenerBound = true;
    driveAuth.onAuthStateChanged((user: any) => {
      if (!user) {
        if (!isDriveAuthInProgress) {
          cachedDriveAccessToken = null;
          cachedDriveAccountEmail = '';
        }
      }
    });
  }
  return driveAuth || null;
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function getConnectedDriveAccountEmail(): string {
  return cachedDriveAccountEmail;
}

export function hasConnectedDriveToken(): boolean {
  return Boolean(cachedDriveAccessToken);
}

export async function clearDriveAccessToken(): Promise<void> {
  cachedDriveAccessToken = null;
  cachedDriveAccountEmail = '';
  try {
    const fb = (globalThis as any).firebase;
    if (fb && Array.isArray(fb.apps)) {
      const existingApp = fb.apps.find((a: any) => a && a.name === DRIVE_OAUTH_APP_NAME);
      const driveAuth = existingApp && typeof existingApp.auth === 'function' ? existingApp.auth() : null;
      if (driveAuth && driveAuth.currentUser && typeof driveAuth.signOut === 'function') {
        await driveAuth.signOut();
      }
    }
  } catch {
    // ignore signOut failure
  }
}

export async function connectGoogleDriveWithOAuth(): Promise<{ accessToken: string; email: string }> {
  const fb = (globalThis as any).firebase;
  const driveAuth = await getDriveFirebaseAuth();
  if (!driveAuth || !fb || !fb.auth || !fb.auth.GoogleAuthProvider) {
    throw new Error('Google Drive sign-in is unavailable right now.');
  }

  const provider = new fb.auth.GoogleAuthProvider();
  DRIVE_WORKSPACE_SCOPES.forEach(scope => provider.addScope(scope));
  provider.setCustomParameters({ prompt: 'select_account' });

  isDriveAuthInProgress = true;
  try {
    const result = await driveAuth.signInWithPopup(provider);
    const credential =
      typeof fb.auth.GoogleAuthProvider.credentialFromResult === 'function'
        ? fb.auth.GoogleAuthProvider.credentialFromResult(result)
        : result?.credential;
    const accessToken = String((credential && credential.accessToken) || '').trim();
    if (!accessToken) {
      throw new Error('Google Drive permission was not granted.');
    }
    cachedDriveAccessToken = accessToken;
    cachedDriveAccountEmail = String((result && result.user && result.user.email) || '').trim();
    return {
      accessToken,
      email: cachedDriveAccountEmail
    };
  } finally {
    isDriveAuthInProgress = false;
  }
}
