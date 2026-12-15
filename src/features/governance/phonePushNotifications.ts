import type { ClubActivityNotification } from '../../shared/contracts.ts';

const PHONE_ALERTS_OPT_OUT_KEY = 'afc_phone_alerts_opt_out';

export interface PhonePushSyncContext {
  auth: any;
  ensureFirebaseAuthReady: () => Promise<any>;
  currentUser: Record<string, any> | null;
  currentUserRole: string;
  isClubAdmin: boolean;
  userTeams: string[];
  userLibraryAccess: { drills: boolean; videos: boolean };
  playerNames: string[];
}

function isPhoneAlertsOptedOut(): boolean {
  try {
    return localStorage.getItem(PHONE_ALERTS_OPT_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

function setPhoneAlertsOptedOut(optOut: boolean): void {
  try {
    if (optOut) localStorage.setItem(PHONE_ALERTS_OPT_OUT_KEY, '1');
    else localStorage.removeItem(PHONE_ALERTS_OPT_OUT_KEY);
  } catch {
    /* ignore */
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function getBearerToken(auth: any, ensureFirebaseAuthReady?: () => Promise<any>): Promise<string> {
  try {
    if (auth && !auth.currentUser && typeof ensureFirebaseAuthReady === 'function') {
      await ensureFirebaseAuthReady();
    }
    const user = auth && auth.currentUser;
    if (user && typeof user.getIdToken === 'function') {
      return await user.getIdToken();
    }
  } catch {
    /* ignore */
  }
  return '';
}

async function getActiveSwRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) return reg;
  } catch {
    /* ignore */
  }
  return null;
}

export function getPhonePushStatus(): 'unsupported' | 'denied' | 'enabled' | 'paused' | 'default' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  if (Notification.permission === 'granted') {
    return isPhoneAlertsOptedOut() ? 'paused' : 'enabled';
  }
  return 'default';
}

export function updatePhoneAlertsButtonUi(): void {
  const btn = document.getElementById('inboxPhoneAlertsBtn') as HTMLButtonElement | null;
  if (!btn) return;
  const status = getPhonePushStatus();
  btn.classList.remove('is-enabled', 'is-blocked');
  if (status === 'unsupported') {
    btn.style.display = 'none';
    return;
  }
  btn.style.display = 'inline-flex';
  if (status === 'enabled') {
    btn.classList.add('is-enabled');
    btn.textContent = '\u2713 Phone Alerts On';
    btn.setAttribute('aria-label', 'Phone alerts enabled — click to pause');
  } else if (status === 'paused') {
    btn.textContent = 'Phone Alerts Paused';
    btn.setAttribute('aria-label', 'Phone alerts paused — click to resume');
  } else if (status === 'denied') {
    btn.classList.add('is-blocked');
    btn.textContent = 'Phone Alerts Blocked';
    btn.setAttribute('aria-label', 'Notifications are blocked in device or browser settings');
  } else {
    btn.textContent = 'Enable Phone Alerts';
    btn.setAttribute('aria-label', 'Enable direct phone notifications');
  }
}

export async function showLocalOsNotification(
  notif: ClubActivityNotification,
  kindLabel: string
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted' || isPhoneAlertsOptedOut()) return;

  const title = kindLabel + (notif.teamName ? ' • ' + notif.teamName : '');
  const bodyParts = [notif.title || 'New update in Ambassadors FC', notif.eventDate || '', notif.eventTime || ''].filter(Boolean);
  const options: NotificationOptions = {
    body: bodyParts.join(' — '),
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: notif.id,
    data: {
      id: notif.id,
      kind: notif.kind,
      entityType: notif.entityType,
      entityId: notif.entityId,
      teamName: notif.teamName,
      title: notif.title
    }
  };

  try {
    const reg = await getActiveSwRegistration();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(title, options);
      return;
    }
  } catch {
    /* fallback below */
  }

  try {
    const n = new Notification(title, options);
    n.onclick = () => {
      try {
        window.focus();
        window.dispatchEvent(new CustomEvent('afc:open-notification', { detail: notif }));
      } catch {
        /* ignore */
      }
      n.close();
    };
  } catch {
    /* ignore browsers disallowing direct Notification constructor */
  }
}

let lastSubSyncSig = '';

export async function syncPhonePushSubscriptionIfGranted(ctx: PhonePushSyncContext): Promise<boolean> {
  updatePhoneAlertsButtonUi();
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted' || isPhoneAlertsOptedOut()) return false;

  const email = String((ctx.currentUser && ctx.currentUser.email) || '').trim().toLowerCase();
  if (!email) return false;

  const reg = await getActiveSwRegistration();
  if (!reg || !reg.pushManager) return false;

  const token = await getBearerToken(ctx.auth, ctx.ensureFirebaseAuthReady);
  if (!token) return false;

  try {
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const keyResp = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
      const keyData = await keyResp.json().catch(() => null);
      if (!keyResp.ok || !keyData?.publicKey) return false;
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(String(keyData.publicKey))
      });
    }
    const subJson = sub.toJSON();
    const payload = {
      email,
      role: ctx.currentUserRole || '',
      isClubAdmin: Boolean(ctx.isClubAdmin),
      teams: Array.isArray(ctx.userTeams) ? ctx.userTeams : [],
      libraryAccess: ctx.userLibraryAccess || { drills: false, videos: false },
      playerNames: Array.isArray(ctx.playerNames) ? ctx.playerNames : [],
      subscription: subJson
    };
    const nextSig = JSON.stringify([email, payload.role, payload.isClubAdmin, payload.teams, payload.libraryAccess, payload.playerNames, subJson.endpoint]);
    if (nextSig === lastSubSyncSig) return true;

    const resp = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + token
      },
      body: JSON.stringify(payload)
    });
    if (resp.ok) {
      lastSubSyncSig = nextSig;
      return true;
    }
  } catch {
    /* ignore push registration failures */
  }
  return false;
}

export async function unsubscribePhonePush(auth: any, email: string): Promise<void> {
  setPhoneAlertsOptedOut(true);
  lastSubSyncSig = '';
  const reg = await getActiveSwRegistration();
  const sub = reg?.pushManager ? await reg.pushManager.getSubscription().catch(() => null) : null;
  if (sub) {
    const token = await getBearerToken(auth);
    if (token) {
      await fetch('/api/push/unsubscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + token
        },
        body: JSON.stringify({ endpoint: sub.endpoint, email })
      }).catch(() => {});
    }
    await sub.unsubscribe().catch(() => {});
  }
  updatePhoneAlertsButtonUi();
}

export async function dispatchPushToServer(
  notif: ClubActivityNotification,
  auth: any,
  ensureFirebaseAuthReady: () => Promise<any>
): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const token = await getBearerToken(auth, ensureFirebaseAuthReady);
  if (!token) return;
  await fetch('/api/push/dispatch', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + token
    },
    body: JSON.stringify({ notification: notif })
  }).catch(() => {});
}

export function bindPhonePushUiAndClickListeners(opts: {
  getSyncContext: () => PhonePushSyncContext;
  showToast: (msg: string) => void;
}): void {
  updatePhoneAlertsButtonUi();
  const btn = document.getElementById('inboxPhoneAlertsBtn') as HTMLButtonElement | null;
  if (btn) {
    btn.onclick = async () => {
      const status = getPhonePushStatus();
      if (status === 'unsupported') {
        opts.showToast('Push notifications are not supported on this browser.');
        return;
      }
      if (status === 'denied') {
        opts.showToast('Phone notifications are blocked in browser or OS settings.');
        return;
      }
      if (status === 'enabled') {
        const ctx = opts.getSyncContext();
        const email = String((ctx.currentUser && ctx.currentUser.email) || '').trim().toLowerCase();
        await unsubscribePhonePush(ctx.auth, email);
        opts.showToast('Phone alerts paused.');
        return;
      }
      setPhoneAlertsOptedOut(false);
      if (Notification.permission === 'granted') {
        const synced = await syncPhonePushSubscriptionIfGranted(opts.getSyncContext());
        updatePhoneAlertsButtonUi();
        opts.showToast(synced ? 'Phone alerts enabled!' : 'Alerts enabled in browser!');
        return;
      }
      const perm = await Notification.requestPermission();
      updatePhoneAlertsButtonUi();
      if (perm === 'granted') {
        await syncPhonePushSubscriptionIfGranted(opts.getSyncContext());
        opts.showToast('Phone alerts enabled!');
      } else if (perm === 'denied') {
        opts.showToast('Notifications blocked. Enable them in your phone or browser settings.');
      }
    };
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && !(window as any).__afcPushClickBound) {
    (window as any).__afcPushClickBound = true;
    navigator.serviceWorker.addEventListener('message', (evt: MessageEvent) => {
      if (evt?.data?.type === 'AFC_NOTIFICATION_CLICK' && evt.data.data) {
        window.dispatchEvent(new CustomEvent('afc:open-notification', { detail: evt.data.data }));
      }
    });
  }
}

export function consumeBootNotificationDeepLink(): Partial<ClubActivityNotification> | null {
  if (typeof window === 'undefined') return null;
  try {
    const qs = new URLSearchParams(window.location.search || '');
    const kind = (qs.get('notifKind') || '').trim();
    const entityType = (qs.get('notifEntityType') || '').trim();
    if (!kind && !entityType) return null;
    const detail: Partial<ClubActivityNotification> = {
      id: (qs.get('notifId') || '').trim(),
      kind: (kind || 'training_scheduled') as ClubActivityNotification['kind'],
      entityType: (entityType || 'session') as ClubActivityNotification['entityType'],
      entityId: (qs.get('notifEntityId') || '').trim(),
      teamName: (qs.get('notifTeam') || '').trim(),
      title: (qs.get('notifTitle') || '').trim()
    };
    ['notifId', 'notifKind', 'notifEntityType', 'notifEntityId', 'notifTeam', 'notifTitle'].forEach(k => qs.delete(k));
    const cleanSearch = qs.toString();
    const cleanUrl = window.location.pathname + (cleanSearch ? '?' + cleanSearch : '') + window.location.hash;
    window.history.replaceState({}, '', cleanUrl);
    return detail;
  } catch {
    return null;
  }
}
