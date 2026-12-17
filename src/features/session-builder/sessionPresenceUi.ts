import {
  getClientDeviceId,
  getOtherActiveEditors,
  getSessionActorMeta,
  removeActiveEditorHeartbeat,
  upsertActiveEditorHeartbeat
} from '../../core/sessionSyncMerge.ts';
import { escapeHtml } from '../../shared/utils/text.ts';

export interface SessionPresenceContext {
  currentUser: Record<string, any> | null;
  currentUserRole?: string;
  activeTeamName: string;
  currentEditingSessionId: string | null;
  savedSessions: Array<Record<string, any>>;
  isSessionReadOnlyView: boolean;
  scrimmageEditUnlocked?: boolean;
  hasUnsavedSessionChanges: boolean;
  sessionSaveState?: 'idle' | 'saving' | 'saved' | 'pending_offline' | 'conflict' | 'dirty';
  pendingSyncQueueCount?: number;
  isCloudNetworkOffline?: boolean;
  activeSessionConflictState?: { conflicts: string[]; remoteSession: any; localSession: any } | null;
  sessionAutoMergeBannerText?: string;
  setSessionAutoMergeBannerText?: (msg: string) => void;
  persistCurrentTeamState?: (opts?: { immediate?: boolean }) => Promise<void> | void;
  updateStickyActionBar?: () => void;
}

export interface SavePillPresentation {
  cssStateClass: 'saving' | 'dirty' | 'offline-pending' | 'conflict' | 'saved';
  label: string;
}

let activeHeartbeatTimer: ReturnType<typeof setInterval> | null = null;
let latestHeartbeatCtx: SessionPresenceContext | null = null;
let syncListenerBound = false;

export function bindSyncStatusPillListener(onStatusChanged: () => void): void {
  if (syncListenerBound || typeof window === 'undefined') return;
  syncListenerBound = true;
  window.addEventListener('afc:sync-status-changed', () => onStatusChanged());
  window.addEventListener('online', () => onStatusChanged());
  window.addEventListener('offline', () => onStatusChanged());
}

export function resolveSessionSavePillState(
  ctx: SessionPresenceContext,
  isReadOnly: boolean,
  isScrimmageUnlocked: boolean
): SavePillPresentation {
  if (ctx.activeSessionConflictState) {
    return { cssStateClass: 'conflict', label: 'Conflict detected' };
  }
  if (ctx.sessionSaveState === 'saving') {
    return { cssStateClass: 'saving', label: 'Saving...' };
  }
  if (isScrimmageUnlocked) {
    return { cssStateClass: 'dirty', label: 'Unsaved scrimmage changes' };
  }
  if (!isReadOnly && ctx.hasUnsavedSessionChanges) {
    return { cssStateClass: 'dirty', label: 'Unsaved changes' };
  }
  const offlineOrQueued =
    ctx.sessionSaveState === 'pending_offline' ||
    Number(ctx.pendingSyncQueueCount || 0) > 0 ||
    Boolean(ctx.isCloudNetworkOffline) ||
    (typeof navigator !== 'undefined' && navigator.onLine === false);
  if (offlineOrQueued) {
    return { cssStateClass: 'offline-pending', label: 'Pending sync (offline)' };
  }
  return { cssStateClass: 'saved', label: 'Session saved' };
}

export function renderSessionPresenceAndMergeBanners(ctx: SessionPresenceContext): void {
  if (typeof document === 'undefined') return;

  const chipEl = document.getElementById('sessionActiveEditorsChip');
  if (chipEl) {
    const sess =
      ctx.currentEditingSessionId && Array.isArray(ctx.savedSessions)
        ? ctx.savedSessions.find(s => s && s.id === ctx.currentEditingSessionId)
        : null;
    const myDevId = getClientDeviceId();
    const others = sess ? getOtherActiveEditors(sess.activeEditors, myDevId) : [];
    if (others.length > 0 && ctx.currentUserRole !== 'Player') {
      const names = others.map(e => e.displayName || 'Coach');
      const label =
        names.length === 1
          ? names[0] + ' also editing'
          : names[0] + ' + ' + (names.length - 1) + ' other' + (names.length > 2 ? 's' : '') + ' editing';
      chipEl.innerHTML = '<span class="sb-presence-dot" aria-hidden="true"></span><span>' + escapeHtml(label) + '</span>';
      chipEl.title = 'Active co-editors: ' + names.join(', ');
      chipEl.style.display = 'inline-flex';
    } else {
      chipEl.style.display = 'none';
      chipEl.innerHTML = '';
    }
  }

  const mergeBanner = document.getElementById('sessionAutoMergeBanner');
  const mergeText = document.getElementById('sessionAutoMergeText');
  const dismissBtn = document.getElementById('dismissAutoMergeBannerBtn');
  const msg = String(ctx.sessionAutoMergeBannerText || '').trim();
  if (mergeBanner && mergeText) {
    if (msg) {
      mergeText.textContent = msg;
      mergeBanner.style.display = 'flex';
      if (dismissBtn) {
        dismissBtn.onclick = () => {
          ctx.setSessionAutoMergeBannerText?.('');
          mergeBanner.style.display = 'none';
        };
      }
    } else {
      mergeBanner.style.display = 'none';
    }
  }
}

function writeLocalPresenceHeartbeat(ctx: SessionPresenceContext, removeOnly = false): void {
  if (!ctx.currentEditingSessionId || !Array.isArray(ctx.savedSessions)) return;
  if (ctx.currentUserRole === 'Player' || ctx.currentUserRole === 'Team Manager') return;
  const sess = ctx.savedSessions.find(s => s && s.id === ctx.currentEditingSessionId);
  if (!sess) return;
  const actor = getSessionActorMeta(ctx.currentUser);
  const nowTs = Date.now();
  sess.activeEditors = removeOnly
    ? removeActiveEditorHeartbeat(sess.activeEditors, actor.deviceId, nowTs)
    : upsertActiveEditorHeartbeat(sess.activeEditors, actor, nowTs);
  renderSessionPresenceAndMergeBanners(ctx);
  const offline = Boolean(ctx.isCloudNetworkOffline) || (typeof navigator !== 'undefined' && navigator.onLine === false);
  if (!offline && typeof ctx.persistCurrentTeamState === 'function') {
    void ctx.persistCurrentTeamState({ immediate: false });
  }
}

export function startSessionPresenceHeartbeat(ctx: SessionPresenceContext): void {
  latestHeartbeatCtx = ctx;
  if (activeHeartbeatTimer) return;
  writeLocalPresenceHeartbeat(ctx, false);
  activeHeartbeatTimer = setInterval(() => {
    if (!latestHeartbeatCtx) return;
    const modal = typeof document !== 'undefined' ? document.getElementById('sessionBuilderModal') : null;
    if (!modal || !modal.classList.contains('open')) {
      stopSessionPresenceHeartbeat();
      return;
    }
    writeLocalPresenceHeartbeat(latestHeartbeatCtx, false);
  }, 25000);
}

export function stopSessionPresenceHeartbeat(): void {
  if (activeHeartbeatTimer) {
    clearInterval(activeHeartbeatTimer);
    activeHeartbeatTimer = null;
  }
  if (latestHeartbeatCtx) {
    writeLocalPresenceHeartbeat(latestHeartbeatCtx, true);
    latestHeartbeatCtx = null;
  }
}

export function hideSessionCloudConflictPromptView(setters: {
  setPendingCloudConflictSession: (sess: null) => void;
  setActiveSessionConflictState?: (st: null) => void;
  setSessionSaveState?: (st: 'idle' | 'saving' | 'saved' | 'pending_offline' | 'conflict' | 'dirty') => void;
}): void {
  const conflictBanner = document.getElementById('sessionCloudConflictBanner');
  if (conflictBanner) conflictBanner.style.display = 'none';
  setters.setPendingCloudConflictSession(null);
  setters.setActiveSessionConflictState?.(null);
  setters.setSessionSaveState?.('idle');
}

export function showSessionCloudConflictPromptView(
  cloudSess: Record<string, any> | null | undefined,
  conflicts: string[] | undefined,
  localSess: Record<string, any> | null | undefined,
  setters: {
    setPendingCloudConflictSession: (sess: Record<string, any> | null) => void;
    setActiveSessionConflictState?: (st: { conflicts: string[]; remoteSession: any; localSession: any } | null) => void;
    setSessionSaveState?: (st: 'idle' | 'saving' | 'saved' | 'pending_offline' | 'conflict' | 'dirty') => void;
  }
): void {
  const conflictBanner = document.getElementById('sessionCloudConflictBanner');
  const conflictText = document.getElementById('sessionCloudConflictText');
  const conflictMeta = document.getElementById('sessionCloudConflictMeta');
  const copyBtn = document.getElementById('saveConflictCopySessionBtn');
  if (!conflictBanner || !cloudSess) return;

  const clonedRemote = JSON.parse(JSON.stringify(cloudSess));
  const clonedLocal = localSess ? JSON.parse(JSON.stringify(localSess)) : null;
  const conflictList = Array.isArray(conflicts) && conflicts.length > 0 ? conflicts : [];
  setters.setPendingCloudConflictSession(clonedRemote);
  setters.setActiveSessionConflictState?.({
    conflicts: conflictList,
    remoteSession: clonedRemote,
    localSession: clonedLocal
  });
  setters.setSessionSaveState?.('conflict');

  const editorLabel = String(cloudSess.lastEditedByUserId || cloudSess.coach || 'another coach').trim();
  if (conflictText) {
    conflictText.textContent = cloudSess._deletedInCloud
      ? '"' + (cloudSess.title || 'This session') + '" was removed on another device while you had unsaved edits.'
      : '"' +
        (cloudSess.title || 'This session') +
        '" was updated by ' +
        editorLabel +
        ' (v' +
        Math.max(1, Number(cloudSess.version || 1)) +
        ') while you have unsaved edits open.';
  }
  if (conflictMeta) {
    if (conflictList.length > 0) {
      conflictMeta.innerHTML =
        '<span class="sb-conflict-meta-label">Colliding edits:</span>' +
        conflictList.map(c => '<span class="sb-conflict-field-chip">' + escapeHtml(c) + '</span>').join('');
      conflictMeta.style.display = 'flex';
    } else {
      conflictMeta.style.display = 'none';
      conflictMeta.innerHTML = '';
    }
  }
  if (copyBtn) {
    copyBtn.style.display = cloudSess._deletedInCloud ? 'none' : 'inline-flex';
  }
  conflictBanner.style.display = 'flex';
}
