import type { ClubActivityNotification, SessionPart } from '../shared/contracts.ts';
import { clearSelectedScrimmagePitchSwap } from '../features/session-builder/scrimmageSwapHelpers.ts';
import { normalizePlayerAttendanceModel } from '../shared/utils/evaluation.ts';
import { saveClubEngagementLocal, type ClubEngagementStore } from './engagementTracking.ts';
import { computeDataSignature, fastClone, sanitizeForFirestore } from './perf.ts';
import { getTeamDocSlug, mergeTeamSnapshots, normalizeTombstoneMap } from './snapshotMerge.ts';
import { getDrillMediaDriveConfig } from './drillMediaResolver.ts';

export interface CloudTeamSyncContext {
  db: any;
  isCloudNetworkOffline: boolean;
  isFlushingOfflineSyncQueue: boolean;
  activeTabKey: string;
  activeTeamName: string;
  userTeams: string[];
  currentUser: Record<string, any> | null;
  isDemoUser?: boolean;
  isClubAdmin?: boolean;
  currentUserRole?: string;
  getHasPendingHeadCoachDrillWrite?: () => boolean;
  setHasPendingHeadCoachDrillWrite?: (dirty: boolean) => void;
  hydratedCloudTeams: Set<string>;
  latestCloudTeamSnapshots: Record<string, any>;
  teamSyncWriteLocks: Record<string, Promise<any>>;
  lastAppliedTeamCloudSig: Record<string, string>;
  dirtyTabTracker: {
    markAllDirty: (tabs: string[]) => void;
    markDirty: (tab: string) => void;
    consumeDirty: (tab: string) => void;
  };
  getCurrentEditingSessionId: () => string | null;
  setCurrentEditingSessionId: (id: string | null) => void;
  getCurrentEditingGameId: () => string | null;
  setCurrentEditingGameId: (id: string | null) => void;
  getLoadedEditingSessionUpdatedAt: () => number;
  setLoadedEditingSessionUpdatedAt: (ts: number) => void;
  getLoadedEditingSessionVersion?: () => number;
  setLoadedEditingSessionVersion?: (v: number) => void;
  getLoadedEditingSessionBase?: () => Record<string, any> | null;
  setLoadedEditingSessionBase?: (sess: Record<string, any> | null) => void;
  setHiddenBuilderPhases?: (phases: any[]) => void;
  setBuilderTabOrder?: (order: string[]) => void;
  setSessionAutoMergeBannerText?: (msg: string) => void;
  getHasUnsavedSessionChanges: () => boolean;
  setHasUnsavedSessionChanges: (dirty: boolean) => void;
  getHasUnsavedGameChanges?: () => boolean;
  setHasUnsavedGameChanges: (dirty: boolean) => void;
  getGameMatchStatTags?: () => any[];
  setGameMatchStatTags?: (tags: any[]) => void;
  onRestoreActiveGameOnBoot?: (game: Record<string, any>) => void;
  setIsSessionReadOnlyView: (ro: boolean) => void;
  setSessionEditBannerDismissed: (d: boolean) => void;
  setActiveHalf: (h: number) => void;
  getUnsubscribeTeamCloudListener: () => (() => void) | null;
  setUnsubscribeTeamCloudListener: (fn: (() => void) | null) => void;
  setLastCloudSyncError: (msg: string) => void;
  getLastSavedLibrariesSig: () => string;
  setLastSavedLibrariesSig: (sig: string) => void;
  getSavedSessions: () => Array<Record<string, any>>;
  getSavedGames: () => Array<Record<string, any>>;
  getRosterPlayers: () => Array<Record<string, any>>;
  getGameRosterPlayers: () => Array<Record<string, any>>;
  getTeamFilmLinks?: () => Array<Record<string, any>>;
  getCurrentSessionParts: () => Array<Record<string, any>>;
  setCurrentSessionParts: (parts: SessionPart[]) => void;
  getDeletedSessionIds: () => Record<string, number>;
  getDeletedGameIds: () => Record<string, number>;
  getDeletedPlayerIds: () => Record<string, number>;
  getDeletedTeamFilmIds?: () => Record<string, number>;
  applyResolvedTeamState: (snap: Record<string, any>) => void;
  getClubTeamsRegistry: () => Array<Record<string, any>>;
  getCoachInvitesRegistry: () => Array<Record<string, any>>;
  getUserAccessRegistry: () => Record<string, any>;
  getClubSecuritySettings: () => Record<string, any>;
  getVideoLibrary: () => Array<Record<string, any>>;
  getDrillLibrary: () => Array<Record<string, any>>;
  getDrillsGoogleSheetId: () => string;
  getSeasonsRegistry: () => Record<string, any>;
  getArchivedSeasonSnapshots: () => Record<string, any>;
  getPermanentPlayersRegistry: () => Record<string, any>;
  getDocCurriculumThemes: () => Record<string, any>;
  getClubBranding: () => Record<string, any>;
  getClubNotifications: () => ClubActivityNotification[];
  getClubEngagement?: () => ClubEngagementStore;
  getCalendarVisibleTeams: () => string[];
  ensureFirebaseAuthReady: () => Promise<any>;
  syncTeamSnapshotToIndexedDB: (teamName: string, snapshot: Record<string, any>) => Promise<void> | void;
  hydrateTeamFromIndexedDB?: (teamName: string) => Promise<void>;
  syncClubMetaToIndexedDB: () => Promise<void> | void;
  syncPlayerToPermanentRegistry: (player: Record<string, any>, teamName: string) => void;
  saveGovernanceLocalStores: () => void;
  enqueueOfflineSyncOp: (opType: string, entityKey: string, payload: unknown) => Promise<void>;
  refreshSyncQueueCount: () => Promise<number>;
  cacheOfflineSidelineAssets: () => Promise<void>;
  hasPendingTeamPersist?: () => boolean;
  cancelPendingTeamPersist?: () => void;
  getClubDocRefs: () => any[];
  setCloudSyncBadge: (state: 'syncing' | 'error' | 'synced', label?: string) => void;
  hideSessionCloudConflictBanner: () => void;
  showSessionCloudConflictBanner: (cloudSess: Record<string, any>, conflicts?: string[], localDraft?: Record<string, any> | null) => void;
  updateEditingSessionUI: () => void;
  syncMasterRosterToGameDay: () => void;
  renderActiveTeamTabOnly: (tabKey: string) => void;
  renderCalendar: () => void;
  renderRoster: () => void;
  renderSessionParts: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  populateTeamDropdowns: () => void;
  updateWorkspaceBadges: () => void;
  updateStickyActionBar: () => void;
  showToast: (msg: string) => void;
}

export function getTeamDocRefs(db: any, teamName: string): any[] {
  if (!db || !teamName) return [];
  const slug = getTeamDocSlug(teamName);
  if (!slug) return [];
  return [
    db.collection('afc_teams').doc(slug),
    db.collection('artifacts').doc('ambassadors-fc').collection('public').doc('data').collection('afc_teams').doc(slug)
  ];
}

export function saveTeamSnapshotLocallyTask(
  teamName: string,
  snapshot: Record<string, any>,
  syncTeamSnapshotToIndexedDB: (teamName: string, snapshot: Record<string, any>) => Promise<void> | void
): void {
  if (!teamName || !snapshot) return;
  const slug = getTeamDocSlug(teamName);
  const cleanSnapshot = {
    teamName,
    teamSlug: slug,
    sessions: fastClone(Array.isArray(snapshot.sessions) ? snapshot.sessions : []),
    games: fastClone(Array.isArray(snapshot.games) ? snapshot.games : []),
    roster: fastClone(Array.isArray(snapshot.roster) ? snapshot.roster : []),
    gameRoster: fastClone(Array.isArray(snapshot.gameRoster) ? snapshot.gameRoster : []),
    teamFilmLinks: fastClone(Array.isArray(snapshot.teamFilmLinks) ? snapshot.teamFilmLinks : []),
    deletedSessionIds: normalizeTombstoneMap(snapshot.deletedSessionIds),
    deletedGameIds: normalizeTombstoneMap(snapshot.deletedGameIds),
    deletedPlayerIds: normalizeTombstoneMap(snapshot.deletedPlayerIds),
    deletedTeamFilmIds: normalizeTombstoneMap(snapshot.deletedTeamFilmIds),
    updatedAt: Number(snapshot.updatedAt || Date.now())
  };
  const teamJson = JSON.stringify(cleanSnapshot);
  try {
    localStorage.setItem('afc_team_state_' + teamName, teamJson);
  } catch {
    try {
      localStorage.removeItem('afc_v2_pre_migration_safety_backup');
      localStorage.setItem('afc_team_state_' + teamName, teamJson);
    } catch {
      /* ignore quota overflow for full team snapshot */
    }
  }
  try {
    localStorage.setItem('afc_roster_backup_' + slug, JSON.stringify(cleanSnapshot.roster));
  } catch {
    /* ignore */
  }
  syncTeamSnapshotToIndexedDB(teamName, cleanSnapshot);
}

export async function writeMergedTeamSnapshotToCloudTask(
  teamName: string,
  localState: Record<string, any>,
  options: Record<string, any> | undefined,
  ctx: CloudTeamSyncContext
): Promise<boolean> {
  if (!teamName || !localState) return false;
  const opts = options && typeof options === 'object' ? options : {};
  const runLocked = async (): Promise<boolean> => {
    let baseToWrite = fastClone(localState);
    if (!ctx.db || ctx.isCloudNetworkOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      if (!opts.skipQueueFallback) {
        await ctx.enqueueOfflineSyncOp('team_update', teamName, baseToWrite);
      }
      return false;
    }
    const authUser = await ctx.ensureFirebaseAuthReady();
    if (!authUser) {
      if (!opts.skipQueueFallback) {
        await ctx.enqueueOfflineSyncOp('team_update', teamName, baseToWrite);
      }
      return false;
    }

    const refs = getTeamDocRefs(ctx.db, teamName);
    if (!refs.length) return false;

    let remoteCloudSnap = ctx.latestCloudTeamSnapshots[teamName] || null;
    for (const ref of refs) {
      try {
        const snap = await ref.get();
        if (snap.exists && snap.data()) {
          const d = snap.data();
          if (!remoteCloudSnap || Number(d.updatedAt || 0) >= Number(remoteCloudSnap.updatedAt || 0)) {
            remoteCloudSnap = d;
          }
        }
      } catch {
        /* ignore single ref fetch error */
      }
    }

    if (remoteCloudSnap) {
      ctx.hydratedCloudTeams.add(teamName);
      ctx.latestCloudTeamSnapshots[teamName] = remoteCloudSnap;
      const mergeRes = mergeTeamSnapshots(baseToWrite, remoteCloudSnap);
      baseToWrite = mergeRes.merged;
      baseToWrite.updatedAt = Math.max(Number(baseToWrite.updatedAt || 0), Date.now());
      saveTeamSnapshotLocallyTask(teamName, baseToWrite, ctx.syncTeamSnapshotToIndexedDB);

      if (teamName === ctx.activeTeamName) {
        ctx.applyResolvedTeamState({
          sessions: fastClone(baseToWrite.sessions || []),
          games: fastClone(baseToWrite.games || []),
          roster: fastClone(baseToWrite.roster || []).map(normalizePlayerAttendanceModel),
          gameRoster: fastClone(baseToWrite.gameRoster || baseToWrite.roster || []).map(normalizePlayerAttendanceModel),
          teamFilmLinks: fastClone(baseToWrite.teamFilmLinks || []),
          deletedSessionIds: Object.assign({}, baseToWrite.deletedSessionIds || {}),
          deletedGameIds: Object.assign({}, baseToWrite.deletedGameIds || {}),
          deletedPlayerIds: Object.assign({}, baseToWrite.deletedPlayerIds || {}),
          deletedTeamFilmIds: Object.assign({}, baseToWrite.deletedTeamFilmIds || {})
        });
      }
    }

    const payload = sanitizeForFirestore(fastClone(baseToWrite));
    ctx.latestCloudTeamSnapshots[teamName] = payload;
    ctx.lastAppliedTeamCloudSig[teamName] = computeDataSignature(payload);
    const results = await Promise.allSettled(refs.map(ref => Promise.resolve().then(() => ref.set(payload, { merge: false }))));
    const anySuccess = results.some(r => r.status === 'fulfilled');
    if (!anySuccess && !opts.skipQueueFallback) {
      await ctx.enqueueOfflineSyncOp('team_update', teamName, payload);
    }
    return anySuccess;
  };

  const prevLock = ctx.teamSyncWriteLocks[teamName] || Promise.resolve();
  const nextLock = prevLock.then(runLocked, runLocked);
  ctx.teamSyncWriteLocks[teamName] = nextLock.catch(() => false);
  return nextLock;
}

export async function executePersistCurrentTeamStateTask(ctx: CloudTeamSyncContext): Promise<void> {
  const nowTs = Date.now();
  const targetTeamToSave = ctx.activeTeamName;
  const rosterPlayers = ctx.getRosterPlayers();
  if (targetTeamToSave && Array.isArray(rosterPlayers)) {
    rosterPlayers.forEach(p => {
      normalizePlayerAttendanceModel(p);
      if (!Number(p.updatedAt || 0)) p.updatedAt = nowTs;
      ctx.syncPlayerToPermanentRegistry(p, targetTeamToSave);
    });
  }
  const videoLibrary = ctx.getVideoLibrary();
  const drillLibrary = ctx.getDrillLibrary();
  const drillsGoogleSheetId = ctx.getDrillsGoogleSheetId();
  const clubTeamsRegistry = ctx.getClubTeamsRegistry();
  const coachInvitesRegistry = ctx.getCoachInvitesRegistry();
  const userAccessRegistry = ctx.getUserAccessRegistry();
  const clubSecuritySettings = ctx.getClubSecuritySettings();

  const nextLibSig = computeDataSignature([videoLibrary, drillLibrary, drillsGoogleSheetId]);
  const libsChanged = nextLibSig !== ctx.getLastSavedLibrariesSig();
  try {
    localStorage.setItem('afc_club_teams', JSON.stringify(clubTeamsRegistry));
    localStorage.setItem('afc_coach_invites', JSON.stringify(coachInvitesRegistry));
    localStorage.setItem('afc_user_access_registry', JSON.stringify(userAccessRegistry));
    localStorage.setItem('afc_club_security_settings', JSON.stringify(clubSecuritySettings));
    if (libsChanged) {
      localStorage.setItem('afc_videos_shared', JSON.stringify(videoLibrary));
      localStorage.setItem('afc_drills_shared', JSON.stringify(drillLibrary));
      ctx.setLastSavedLibrariesSig(nextLibSig);
    }
    if (drillsGoogleSheetId) localStorage.setItem('afc_drills_google_sheet_id', drillsGoogleSheetId);
  } catch {
    /* ignore */
  }
  ctx.saveGovernanceLocalStores();
  ctx.syncClubMetaToIndexedDB();

  let teamState: Record<string, any> | null = null;
  if (targetTeamToSave) {
    const targetSlug = getTeamDocSlug(targetTeamToSave);
    const rawFilms = ctx.getTeamFilmLinks ? ctx.getTeamFilmLinks() : [];
    const scopedFilms = Array.isArray(rawFilms)
      ? rawFilms.filter((item: any) => {
          if (!item || typeof item !== 'object') return false;
          const itemTeam = String(item.teamName || '').trim();
          if (!itemTeam || !targetSlug) return true;
          return getTeamDocSlug(itemTeam) === targetSlug;
        })
      : [];
    teamState = {
      teamName: targetTeamToSave,
      teamSlug: targetSlug,
      sessions: fastClone(ctx.getSavedSessions()),
      games: fastClone(ctx.getSavedGames()),
      roster: fastClone(rosterPlayers),
      gameRoster: fastClone(ctx.getGameRosterPlayers()),
      teamFilmLinks: fastClone(scopedFilms),
      deletedSessionIds: Object.assign({}, ctx.getDeletedSessionIds()),
      deletedGameIds: Object.assign({}, ctx.getDeletedGameIds()),
      deletedPlayerIds: Object.assign({}, ctx.getDeletedPlayerIds()),
      deletedTeamFilmIds: Object.assign({}, ctx.getDeletedTeamFilmIds ? ctx.getDeletedTeamFilmIds() : {}),
      updatedAt: nowTs
    };
    saveTeamSnapshotLocallyTask(targetTeamToSave, teamState, ctx.syncTeamSnapshotToIndexedDB);
  }

  ctx.updateWorkspaceBadges();

  if (ctx.getClubEngagement) {
    saveClubEngagementLocal(ctx.getClubEngagement());
  }

  const currentCleanEmail = String((ctx.currentUser && ctx.currentUser.email) || '').trim().toLowerCase();
  const isAdminWriter = Boolean(ctx.isClubAdmin);
  const engagementVal = ctx.getClubEngagement ? ctx.getClubEngagement() : null;

  let clubPayload: Record<string, any>;
  if (isAdminWriter) {
    const driveCfg = getDrillMediaDriveConfig();
    clubPayload = fastClone({
      videos: videoLibrary,
      drills: drillLibrary,
      drillsGoogleSheetId: drillsGoogleSheetId || '',
      drillMediaDriveFolderUrl: driveCfg.folderUrl,
      drillMediaDriveFolderId: driveCfg.folderId,
      drillMediaDriveUpdatedAt: driveCfg.updatedAt,
      clubTeams: clubTeamsRegistry,
      coachInvites: coachInvitesRegistry,
      userAccessRegistry,
      clubSecuritySettings,
      seasonsRegistry: ctx.getSeasonsRegistry(),
      archivedSeasonSnapshots: ctx.getArchivedSeasonSnapshots(),
      permanentPlayersRegistry: ctx.getPermanentPlayersRegistry(),
      docCurriculumThemes: ctx.getDocCurriculumThemes(),
      clubBranding: ctx.getClubBranding(),
      clubNotifications: ctx.getClubNotifications(),
      invitesUpdatedAt: nowTs
    }) as Record<string, any>;
    if (engagementVal) {
      clubPayload.clubEngagement = fastClone(engagementVal);
    }

    const fb = (globalThis as any).firebase;
    if (clubSecuritySettings.removedAccessEmails && typeof clubSecuritySettings.removedAccessEmails === 'object') {
      if (!clubPayload.userAccessRegistry || typeof clubPayload.userAccessRegistry !== 'object') {
        clubPayload.userAccessRegistry = {};
      }
      Object.keys(clubSecuritySettings.removedAccessEmails).forEach(removedEm => {
        if (removedEm && !Object.prototype.hasOwnProperty.call(userAccessRegistry, removedEm) && fb?.firestore?.FieldValue) {
          clubPayload.userAccessRegistry[removedEm] = fb.firestore.FieldValue.delete();
        }
      });
    }
  } else {
    const scopedAccess: Record<string, any> = {};
    if (currentCleanEmail && userAccessRegistry[currentCleanEmail]) {
      scopedAccess[currentCleanEmail] = fastClone(userAccessRegistry[currentCleanEmail]);
    }
    clubPayload = fastClone({
      userAccessRegistry: scopedAccess,
      permanentPlayersRegistry: ctx.getPermanentPlayersRegistry(),
      clubNotifications: ctx.getClubNotifications()
    }) as Record<string, any>;
    if (
      ctx.currentUserRole === 'Head Coach' &&
      typeof ctx.getHasPendingHeadCoachDrillWrite === 'function' &&
      ctx.getHasPendingHeadCoachDrillWrite()
    ) {
      clubPayload.drills = fastClone(drillLibrary);
    }
    if (engagementVal) {
      clubPayload.clubEngagement = fastClone(engagementVal);
    }
  }

  const fb = (globalThis as any).firebase;

  const cleanClubPayload = sanitizeForFirestore(clubPayload);

  if (!ctx.db || ctx.isCloudNetworkOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    ctx.setLastCloudSyncError('Offline mode — queued in outbox & saved in IndexedDB');
    await ctx.enqueueOfflineSyncOp('club_update', 'shared_libraries', cleanClubPayload);
    if (teamState && targetTeamToSave) {
      await ctx.enqueueOfflineSyncOp('team_update', targetTeamToSave, fastClone(teamState));
    }
    return;
  }

  ctx.setCloudSyncBadge('syncing', 'Syncing...');
  const authUser = await ctx.ensureFirebaseAuthReady();
  if (!authUser) {
    await ctx.enqueueOfflineSyncOp('club_update', 'shared_libraries', cleanClubPayload);
    if (teamState && targetTeamToSave) {
      await ctx.enqueueOfflineSyncOp('team_update', targetTeamToSave, fastClone(teamState));
    }
    return;
  }

  const firestoreClubPayload = sanitizeForFirestore(
    Object.assign({}, cleanClubPayload, {
      updatedAt: fb?.firestore?.FieldValue ? fb.firestore.FieldValue.serverTimestamp() : Date.now()
    })
  );

  const [clubResults, teamWriteSuccess] = await Promise.all([
    Promise.allSettled(ctx.getClubDocRefs().map(ref => Promise.resolve().then(() => ref.set(firestoreClubPayload, { merge: true })))),
    teamState && targetTeamToSave
      ? writeMergedTeamSnapshotToCloudTask(targetTeamToSave, teamState, undefined, ctx)
      : Promise.resolve(true)
  ]);

  const clubSuccess = clubResults.some(r => r.status === 'fulfilled');
  if (clubSuccess && typeof ctx.setHasPendingHeadCoachDrillWrite === 'function') {
    ctx.setHasPendingHeadCoachDrillWrite(false);
  }
  if (clubSuccess && teamWriteSuccess) {
    ctx.setLastCloudSyncError('');
    await ctx.refreshSyncQueueCount();
    ctx.cacheOfflineSidelineAssets();
  } else if (!clubSuccess) {
    const firstErr = clubResults.find(r => r.status === 'rejected') as PromiseRejectedResult | undefined;
    ctx.setLastCloudSyncError((firstErr && firstErr.reason && firstErr.reason.message) || 'Firestore sync unavailable');
    await ctx.enqueueOfflineSyncOp('club_update', 'shared_libraries', clubPayload);
  } else {
    ctx.setLastCloudSyncError('');
    await ctx.refreshSyncQueueCount();
  }
}

export function prepareWorkspaceForTeamSwitchTask(
  prevTeam: string,
  nextTeam: string,
  ctx: CloudTeamSyncContext
): void {
  if (!prevTeam || prevTeam === nextTeam) return;
  clearSelectedScrimmagePitchSwap();
  const profileSec = document.getElementById('playerAttendanceModal');
  if (profileSec && (profileSec.classList.contains('open') || profileSec.classList.contains('active'))) {
    profileSec.classList.remove('open', 'active');
    const activeSection = document.getElementById('tab-' + (ctx.activeTabKey || 'calendar'));
    if (activeSection) activeSection.classList.add('active');
  }
  document.getElementById('largeFieldModal')?.classList.remove('open');
  document.getElementById('playerLearningSuiteModal')?.classList.remove('open');
  ctx.setIsSessionReadOnlyView(false);
  ctx.setCurrentSessionParts([]);
  const titleInp = document.getElementById('sessionTitleInput') as HTMLInputElement | null;
  if (titleInp) titleInp.value = '';
  const timeInp = document.getElementById('sessionTimeInput') as HTMLInputElement | null;
  if (timeInp) timeInp.value = '';
  ctx.dirtyTabTracker.markAllDirty(['calendar', 'roster', 'builder', 'gameday', 'videos']);
}
