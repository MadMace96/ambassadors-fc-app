import { ensureInviteToken, getInviteTeamsArray } from '../../features/auth/index.ts';
import { syncMasterRosterToGameDayTask } from '../../features/roster/index.ts';
import { buildPreviewDemoRosterAndSessions } from '../../features/session-builder/sessionPartActions.ts';
import { isSessionBuilderModalOpen } from '../../features/session-builder/sessionStatusUi.ts';
import { migrateTechnicalVideosToDrillsTask } from '../../features/videos/index.ts';
import { getLocalTodayIso, resolveLoggedInCoachName } from '../../shared/utils/index.ts';
import type { AppState } from '../appState.ts';
import { saveLastActiveTeam } from '../routePersistence.ts';
import {
  applyCloudClubDataTask,
  attachFirestoreClubSyncTask,
  prefetchClubSecurityAndTeamsOnBootTask,
  refreshClubDocFromCloudTask,
  syncAllClubTeamsFromCloudTask,
  syncUserRegistrationToCloudTask
} from '../cloudClubSync.ts';
import {
  applyCloudTeamDataTask,
  attachFirestoreTeamSyncTask,
  executePersistCurrentTeamStateTask,
  getTeamDocRefs as getTeamDocRefsBase,
  loadTeamStateFromStorageTask,
  saveTeamSnapshotLocallyTask,
  writeMergedTeamSnapshotToCloudTask
} from '../cloudTeamSync.ts';
import { createEnsureFirebaseAuthReady } from '../firebaseClient.ts';
import {
  cacheOfflineSidelineAssetsTask,
  enqueueOfflineSyncOpTask,
  flushOfflineSyncQueueTask,
  hydrateStateFromIndexedDBTask,
  hydrateTeamFromIndexedDBTask,
  migrateLegacyLocalStateToIndexedDBTask,
  refreshSyncQueueCountTask,
  setCloudSyncBadgeView,
  syncClubMetaToIndexedDBTask,
  syncTeamSnapshotToIndexedDBTask
} from '../offlineSync.ts';
import { createDebouncedScheduler } from '../perf.ts';
import { buildCloudClubSyncContext, buildCloudTeamSyncContext, buildOfflineSyncContext, type SyncRuntimeActions } from '../syncContexts.ts';
import { showToast } from '../uiFeedback.ts';

export interface SyncRuntimeDeps {
  applyClubBrandingTheme: () => void;
  saveGovernanceLocalStores: () => void;
  syncPlayerToPermanentRegistry: (p: any, teamName?: string) => void;
  hideSessionCloudConflictBanner: () => void;
  showSessionCloudConflictBanner: (cloudSess: Record<string, any>) => void;
  updateEditingSessionUI: () => void;
  renderCalendar: () => void;
  renderHomeWorkspace?: () => void;
  renderRoster: () => void;
  renderSessionParts: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  renderDrillLibrary: () => void;
  renderVideoLibrary: () => void;
  renderSettingsPanel: () => void;
  populateTeamDropdowns: () => void;
  updateWorkspaceBadges: () => void;
  updateStickyActionBar: () => void;
  getCalendarVisibleTeams: () => string[];
  syncDrillsFromGoogleSheet: () => Promise<any>;
  syncDrillsFromDriveFolder?: (folderUrlOrId?: string) => Promise<any>;
  validateUrlInviteTokenBanner: () => void;
  applyAccessControlUI: () => void;
  loadGameIntoPlanner?: (g: any, opts?: { skipTabSwitch?: boolean }) => void;
}

export function createSyncRuntime(state: AppState, deps: SyncRuntimeDeps) {
  const ensureFirebaseAuthReady = createEnsureFirebaseAuthReady(
    () => state.auth,
    () => state.firebaseCloudReadyPromise,
    p => {
      state.firebaseCloudReadyPromise = p;
    },
    msg => {
      state.lastCloudSyncError = msg;
    }
  );

  function renderActiveTeamTabOnly(tabKey: string) {
    if (tabKey === 'home' && deps.renderHomeWorkspace) deps.renderHomeWorkspace();
    else if (tabKey === 'calendar') deps.renderCalendar();
    else if (tabKey === 'roster') deps.renderRoster();
    else if (tabKey === 'gameday') {
      deps.renderGameRoster();
      deps.renderGamePitch();
    } else if (tabKey === 'drills' || tabKey === 'videos') {
      deps.renderVideoLibrary();
      deps.renderDrillLibrary();
    }
    else if (tabKey === 'inbox' && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('afc:render-inbox'));
    else if (tabKey === 'profile' || tabKey === 'settings') deps.renderSettingsPanel();
    if (isSessionBuilderModalOpen()) deps.renderSessionParts();
  }

  function migrateTechnicalVideosToDrills(persistNow = false) {
    migrateTechnicalVideosToDrillsTask({
      getVideoLibrary: () => state.videoLibrary,
      setVideoLibrary: next => {
        state.videoLibrary = next;
      },
      drillLibrary: state.drillLibrary,
      persistNow
    });
  }

  const syncActions: SyncRuntimeActions = {
    ensureFirebaseAuthReady,
    applyClubBrandingTheme: () => deps.applyClubBrandingTheme(),
    saveGovernanceLocalStores: () => deps.saveGovernanceLocalStores(),
    migrateTechnicalVideosToDrills,
    saveTeamSnapshotLocally: (teamName, snapshot) => {
      saveTeamSnapshotLocallyTask(teamName, snapshot, syncTeamSnapshotToIndexedDB);
    },
    writeMergedTeamSnapshotToCloud: async (teamName, localState, options) => {
      return writeMergedTeamSnapshotToCloudTask(teamName, localState, options, getCloudTeamSyncContext());
    },
    syncMasterRosterToGameDay: options => {
      syncMasterRosterToGameDayTask(options, {
        rosterPlayers: state.rosterPlayers,
        gameRosterPlayers: state.gameRosterPlayers,
        setGameRosterPlayers: next => {
          state.gameRosterPlayers = next;
        },
        gameLineups: state.gameLineups,
        gameSubLogs: state.gameSubLogs
      });
    },
    syncTeamSnapshotToIndexedDB: async (teamName, snapshot) => {
      return syncTeamSnapshotToIndexedDBTask(teamName, snapshot);
    },
    hydrateTeamFromIndexedDB: async (teamName: string) => {
      await hydrateTeamFromIndexedDBTask(teamName, getOfflineSyncContext());
    },
    syncClubMetaToIndexedDB: async () => {
      return syncClubMetaToIndexedDBTask(getOfflineSyncContext());
    },
    syncPlayerToPermanentRegistry: (p, teamName) => deps.syncPlayerToPermanentRegistry(p, teamName),
    enqueueOfflineSyncOp: async (opType, entityKey, payload) => {
      return enqueueOfflineSyncOpTask(opType, entityKey, payload, getOfflineSyncContext());
    },
    refreshSyncQueueCount: async () => {
      return refreshSyncQueueCountTask(getOfflineSyncContext());
    },
    cacheOfflineSidelineAssets: async () => {
      return cacheOfflineSidelineAssetsTask(state.savedSessions, state.drillLibrary, state.isCloudNetworkOffline);
    },
    setCloudSyncBadge: (badgeState, label) => {
      setCloudSyncBadgeView(badgeState, label || '', state.lastCloudSyncError, state.pendingSyncQueueCount);
    },
    hideSessionCloudConflictBanner: () => deps.hideSessionCloudConflictBanner(),
    showSessionCloudConflictBanner: cloudSess => deps.showSessionCloudConflictBanner(cloudSess),
    updateEditingSessionUI: () => deps.updateEditingSessionUI(),
    renderActiveTeamTabOnly,
    renderCalendar: () => deps.renderCalendar(),
    renderRoster: () => deps.renderRoster(),
    renderSessionParts: () => deps.renderSessionParts(),
    renderGameRoster: () => deps.renderGameRoster(),
    renderGamePitch: () => deps.renderGamePitch(),
    populateTeamDropdowns: () => deps.populateTeamDropdowns(),
    updateWorkspaceBadges: () => deps.updateWorkspaceBadges(),
    updateStickyActionBar: () => deps.updateStickyActionBar(),
    getCalendarVisibleTeams: () => deps.getCalendarVisibleTeams(),
    ensureInviteToken,
    getInviteTeamsArray,
    syncDrillsFromGoogleSheet: async () => {
      await deps.syncDrillsFromGoogleSheet();
    },
    syncDrillsFromDriveFolder: async (folderUrlOrId?: string) => {
      if (typeof deps.syncDrillsFromDriveFolder === 'function') {
        return deps.syncDrillsFromDriveFolder(folderUrlOrId);
      }
      return null;
    },
    validateUrlInviteTokenBanner: () => deps.validateUrlInviteTokenBanner(),
    applyAccessControlUI: () => deps.applyAccessControlUI(),
    persistCurrentTeamState: opts => persistCurrentTeamState(opts),
    hasPendingTeamPersist: () => persistTeamScheduler.hasPending(),
    cancelPendingTeamPersist: () => persistTeamScheduler.cancel(),
    onRestoreActiveGameOnBoot: g => deps.loadGameIntoPlanner?.(g, { skipTabSwitch: true }),
    showToast
  };

  function getOfflineSyncContext() {
    return buildOfflineSyncContext(state, syncActions);
  }

  function getCloudTeamSyncContext() {
    return buildCloudTeamSyncContext(state, syncActions);
  }

  function getCloudClubSyncContext() {
    return buildCloudClubSyncContext(state, syncActions);
  }

  async function syncClubMetaToIndexedDB() {
    return syncClubMetaToIndexedDBTask(getOfflineSyncContext());
  }

  async function syncTeamSnapshotToIndexedDB(teamName: string, snapshot: Record<string, any>) {
    return syncTeamSnapshotToIndexedDBTask(teamName, snapshot);
  }

  async function migrateLegacyLocalStateToIndexedDB() {
    return migrateLegacyLocalStateToIndexedDBTask(getOfflineSyncContext());
  }

  async function hydrateStateFromIndexedDB() {
    return hydrateStateFromIndexedDBTask(getOfflineSyncContext());
  }

  async function refreshSyncQueueCount() {
    return refreshSyncQueueCountTask(getOfflineSyncContext());
  }

  async function flushOfflineSyncQueue() {
    return flushOfflineSyncQueueTask(getOfflineSyncContext());
  }

  async function cacheOfflineSidelineAssets() {
    return cacheOfflineSidelineAssetsTask(state.savedSessions, state.drillLibrary, state.isCloudNetworkOffline);
  }

  function setCloudSyncBadge(badgeState: 'syncing' | 'error' | 'synced', label: string) {
    setCloudSyncBadgeView(badgeState, label, state.lastCloudSyncError, state.pendingSyncQueueCount);
  }

  function getTeamDocRefs(teamName: string) {
    return getTeamDocRefsBase(state.db, teamName);
  }

  function saveTeamSnapshotLocally(teamName: string, snapshot: Record<string, any>) {
    saveTeamSnapshotLocallyTask(teamName, snapshot, syncTeamSnapshotToIndexedDB);
  }

  async function writeMergedTeamSnapshotToCloud(teamName: string, localState: any, options?: any) {
    return writeMergedTeamSnapshotToCloudTask(teamName, localState, options, getCloudTeamSyncContext());
  }

  async function executePersistCurrentTeamState() {
    return executePersistCurrentTeamStateTask(getCloudTeamSyncContext());
  }

  const persistTeamScheduler = createDebouncedScheduler(() => executePersistCurrentTeamState(), 550);

  function saveActiveTeamLocalQuick() {
    const tName = state.activeTeamName;
    if (!tName) return;
    const nowTs = Date.now();
    (state.rosterPlayers || []).forEach((p: any) => {
      if (p && !Number(p.updatedAt || 0)) p.updatedAt = nowTs;
    });
    saveTeamSnapshotLocallyTask(
      tName,
      {
        teamName: tName,
        teamSlug: '',
        sessions: state.savedSessions || [],
        games: state.savedGames || [],
        roster: state.rosterPlayers || [],
        gameRoster: state.gameRosterPlayers || [],
        teamFilmLinks: state.teamFilmLinks || [],
        deletedSessionIds: state.deletedSessionIds || {},
        deletedGameIds: state.deletedGameIds || {},
        deletedPlayerIds: state.deletedPlayerIds || {},
        deletedTeamFilmIds: state.deletedTeamFilmIds || {},
        updatedAt: nowTs
      },
      syncTeamSnapshotToIndexedDB
    );
  }

  function persistCurrentTeamState(options?: { immediate?: boolean }): Promise<void> {
    saveActiveTeamLocalQuick();
    if (options && options.immediate === true) {
      return persistTeamScheduler.flush() as Promise<void>;
    }
    persistTeamScheduler.schedule();
    return Promise.resolve();
  }

  function syncMasterRosterToGameDay(options?: Record<string, any>) {
    syncActions.syncMasterRosterToGameDay(options);
  }

  function applyCloudTeamData(teamName: string, cloud: any) {
    applyCloudTeamDataTask(teamName, cloud, getCloudTeamSyncContext());
  }

  function applyCloudClubData(data: any) {
    applyCloudClubDataTask(data, getCloudClubSyncContext());
  }

  async function syncAllClubTeamsFromCloud() {
    return syncAllClubTeamsFromCloudTask(getCloudClubSyncContext());
  }

  async function attachFirestoreTeamSync(teamName: string) {
    return attachFirestoreTeamSyncTask(teamName, getCloudTeamSyncContext());
  }

  async function attachFirestoreClubSync() {
    return attachFirestoreClubSyncTask(getCloudClubSyncContext());
  }

  async function prefetchClubSecurityAndTeamsOnBoot() {
    return prefetchClubSecurityAndTeamsOnBootTask(getCloudClubSyncContext());
  }

  async function refreshClubDocFromCloud() {
    return refreshClubDocFromCloudTask(getCloudClubSyncContext());
  }

  async function syncUserRegistrationToCloud(
    email: string,
    profileUpdates?: Record<string, any> | null,
    inviteToken = ''
  ) {
    return syncUserRegistrationToCloudTask(email, profileUpdates, inviteToken, getCloudClubSyncContext());
  }

  function loadTeamStateFromStorage(teamName: string) {
    loadTeamStateFromStorageTask(teamName, {
      ...getCloudTeamSyncContext(),
      setActiveTeamName: name => {
        state.activeTeamName = name;
        saveLastActiveTeam(name);
      },
      buildPreviewDemoRosterAndSessions: tName =>
        buildPreviewDemoRosterAndSessions(tName, getLocalTodayIso(), state.currentSessionParts, resolveLoggedInCoachName(state.currentUser))
    });
  }

  return {
    persistTeamScheduler,
    ensureFirebaseAuthReady,
    migrateTechnicalVideosToDrills,
    syncClubMetaToIndexedDB,
    syncTeamSnapshotToIndexedDB,
    migrateLegacyLocalStateToIndexedDB,
    hydrateStateFromIndexedDB,
    refreshSyncQueueCount,
    flushOfflineSyncQueue,
    cacheOfflineSidelineAssets,
    setCloudSyncBadge,
    getTeamDocRefs,
    saveTeamSnapshotLocally,
    writeMergedTeamSnapshotToCloud,
    persistCurrentTeamState,
    syncMasterRosterToGameDay,
    applyCloudTeamData,
    applyCloudClubData,
    syncAllClubTeamsFromCloud,
    attachFirestoreTeamSync,
    attachFirestoreClubSync,
    prefetchClubSecurityAndTeamsOnBoot,
    refreshClubDocFromCloud,
    syncUserRegistrationToCloud,
    loadTeamStateFromStorage
  };
}
