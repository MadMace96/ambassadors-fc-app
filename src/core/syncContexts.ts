import type { SessionPart } from '../shared/contracts.ts';
import type { AppState } from './appState.ts';
import type { CloudClubSyncContext } from './cloudClubSync.ts';
import { getClubDocRefs } from './cloudClubSync.ts';
import type { CloudTeamSyncContext } from './cloudTeamSync.ts';
import type { OfflineSyncContext } from './offlineSync.ts';

export interface SyncRuntimeActions {
  ensureFirebaseAuthReady: () => Promise<any>;
  applyClubBrandingTheme: () => void;
  saveGovernanceLocalStores: () => void;
  migrateTechnicalVideosToDrills: (persistNow?: boolean) => void;
  saveTeamSnapshotLocally: (teamName: string, snapshot: Record<string, any>) => void;
  writeMergedTeamSnapshotToCloud: (teamName: string, payload: any, opts?: Record<string, any>) => Promise<boolean>;
  syncMasterRosterToGameDay: (options?: Record<string, any>) => void;
  syncTeamSnapshotToIndexedDB: (teamName: string, snapshot: Record<string, any>) => Promise<void> | void;
  hydrateTeamFromIndexedDB: (teamName: string) => Promise<void>;
  syncClubMetaToIndexedDB: () => Promise<void> | void;
  syncPlayerToPermanentRegistry: (player: Record<string, any>, teamName: string) => void;
  enqueueOfflineSyncOp: (opType: string, entityKey: string, payload: unknown) => Promise<void>;
  refreshSyncQueueCount: () => Promise<number>;
  cacheOfflineSidelineAssets: () => Promise<void>;
  setCloudSyncBadge: (state: 'syncing' | 'error' | 'synced', label?: string) => void;
  hideSessionCloudConflictBanner: () => void;
  showSessionCloudConflictBanner: (cloudSess: Record<string, any>) => void;
  updateEditingSessionUI: () => void;
  renderActiveTeamTabOnly: (tabKey: string) => void;
  renderCalendar: () => void;
  renderRoster: () => void;
  renderSessionParts: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  populateTeamDropdowns: () => void;
  updateWorkspaceBadges: () => void;
  updateStickyActionBar: () => void;
  getCalendarVisibleTeams: () => string[];
  ensureInviteToken: (inv: Record<string, any>) => string;
  getInviteTeamsArray: (inv: Record<string, any>) => string[];
  syncDrillsFromGoogleSheet: () => Promise<void> | void;
  syncDrillsFromDriveFolder?: (folderUrlOrId?: string) => Promise<any>;
  validateUrlInviteTokenBanner: () => void;
  applyAccessControlUI: () => void;
  persistCurrentTeamState: (opts?: Record<string, any>) => Promise<void>;
  hasPendingTeamPersist: () => boolean;
  cancelPendingTeamPersist: () => void;
  onRestoreActiveGameOnBoot?: (game: Record<string, any>) => void;
  showToast: (msg: string) => void;
}

export function buildOfflineSyncContext(state: AppState, actions: SyncRuntimeActions): OfflineSyncContext {
  return {
    get activeTeamName() {
      return state.activeTeamName;
    },
    get currentUser() {
      return state.currentUser;
    },
    get db() {
      return state.db;
    },
    get isCloudNetworkOffline() {
      return state.isCloudNetworkOffline;
    },
    get lastCloudSyncError() {
      return state.lastCloudSyncError;
    },
    get pendingSyncQueueCount() {
      return state.pendingSyncQueueCount;
    },
    get isFlushingOfflineSyncQueue() {
      return state.isFlushingOfflineSyncQueue;
    },
    setPendingSyncQueueCount: c => {
      state.pendingSyncQueueCount = c;
    },
    setIsFlushingOfflineSyncQueue: f => {
      state.isFlushingOfflineSyncQueue = f;
    },
    hydratedCloudTeams: state.hydratedCloudTeams,
    getDrillsGoogleSheetId: () => state.drillsGoogleSheetId,
    getClubBranding: () => state.clubBranding,
    setClubBranding: next => {
      state.clubBranding = next;
    },
    getClubNotifications: () => state.clubNotifications,
    setClubNotifications: next => {
      state.clubNotifications = next;
    },
    getClubEngagement: () => state.clubEngagement,
    setClubEngagement: next => {
      state.clubEngagement = next;
    },
    getClubTeamsRegistry: () => state.clubTeamsRegistry,
    setClubTeamsRegistry: next => {
      state.clubTeamsRegistry = next;
    },
    getClubSecuritySettings: () => state.clubSecuritySettings,
    getCoachInvitesRegistry: () => state.coachInvitesRegistry,
    getUserAccessRegistry: () => state.userAccessRegistry,
    getVideoLibrary: () => state.videoLibrary,
    setVideoLibrary: next => {
      state.videoLibrary = next;
    },
    getDrillLibrary: () => state.drillLibrary,
    getSeasonsRegistry: () => state.seasonsRegistry,
    setSeasonsRegistry: next => {
      state.seasonsRegistry = next as AppState['seasonsRegistry'];
    },
    getArchivedSeasonSnapshots: () => state.archivedSeasonSnapshots,
    setArchivedSeasonSnapshots: next => {
      state.archivedSeasonSnapshots = next;
    },
    getPermanentPlayersRegistry: () => state.permanentPlayersRegistry,
    setPermanentPlayersRegistry: next => {
      state.permanentPlayersRegistry = next;
    },
    getDocCurriculumThemes: () => state.docCurriculumThemes,
    getSavedSessions: () => state.savedSessions,
    onRecoverActiveTeamState: mergedSnap => {
      state.savedSessions = mergedSnap.sessions || [];
      state.savedGames = mergedSnap.games || [];
      state.rosterPlayers = mergedSnap.roster || [];
      state.gameRosterPlayers = mergedSnap.gameRoster || [];
      state.teamFilmLinks = mergedSnap.teamFilmLinks || [];
      state.deletedSessionIds = Object.assign({}, mergedSnap.deletedSessionIds || {});
      state.deletedGameIds = Object.assign({}, mergedSnap.deletedGameIds || {});
      state.deletedPlayerIds = Object.assign({}, mergedSnap.deletedPlayerIds || {});
      state.deletedTeamFilmIds = Object.assign({}, mergedSnap.deletedTeamFilmIds || {});
    },
    applyClubBrandingTheme: actions.applyClubBrandingTheme,
    saveGovernanceLocalStores: actions.saveGovernanceLocalStores,
    migrateTechnicalVideosToDrills: actions.migrateTechnicalVideosToDrills,
    saveTeamSnapshotLocally: actions.saveTeamSnapshotLocally,
    ensureFirebaseAuthReady: actions.ensureFirebaseAuthReady,
    getClubDocRefs: () => getClubDocRefs(state.db),
    writeMergedTeamSnapshotToCloud: actions.writeMergedTeamSnapshotToCloud,
    syncMasterRosterToGameDay: actions.syncMasterRosterToGameDay,
    renderActiveTeamTabOnly: actions.renderActiveTeamTabOnly,
    renderCalendar: actions.renderCalendar,
    renderRoster: actions.renderRoster,
    renderSessionParts: actions.renderSessionParts,
    renderGameRoster: actions.renderGameRoster,
    renderGamePitch: actions.renderGamePitch,
    updateWorkspaceBadges: actions.updateWorkspaceBadges,
    showToast: actions.showToast
  };
}

export function buildCloudTeamSyncContext(state: AppState, actions: SyncRuntimeActions): CloudTeamSyncContext {
  return {
    get db() {
      return state.db;
    },
    get isCloudNetworkOffline() {
      return state.isCloudNetworkOffline;
    },
    get isFlushingOfflineSyncQueue() {
      return state.isFlushingOfflineSyncQueue;
    },
    get activeTabKey() {
      return state.activeTabKey;
    },
    get activeTeamName() {
      return state.activeTeamName;
    },
    get userTeams() {
      return state.userTeams;
    },
    get currentUser() {
      return state.currentUser;
    },
    get isDemoUser() {
      return state.isDemoUser;
    },
    get isClubAdmin() {
      return state.isClubAdmin;
    },
    hydratedCloudTeams: state.hydratedCloudTeams,
    latestCloudTeamSnapshots: state.latestCloudTeamSnapshots,
    teamSyncWriteLocks: state.teamSyncWriteLocks,
    lastAppliedTeamCloudSig: state.lastAppliedTeamCloudSig,
    dirtyTabTracker: state.dirtyTabTracker,
    getCurrentEditingSessionId: () => state.currentEditingSessionId,
    setCurrentEditingSessionId: id => {
      state.currentEditingSessionId = id;
      if (!id) state.scrimmageEditUnlocked = false;
    },
    getCurrentEditingGameId: () => state.currentEditingGameId,
    setCurrentEditingGameId: id => {
      state.currentEditingGameId = id;
    },
    getLoadedEditingSessionUpdatedAt: () => state.loadedEditingSessionUpdatedAt,
    setLoadedEditingSessionUpdatedAt: ts => {
      state.loadedEditingSessionUpdatedAt = ts;
    },
    getHasUnsavedSessionChanges: () => state.hasUnsavedSessionChanges,
    setHasUnsavedSessionChanges: d => {
      state.hasUnsavedSessionChanges = d;
    },
    getHasUnsavedGameChanges: () => state.hasUnsavedGameChanges,
    setHasUnsavedGameChanges: d => {
      state.hasUnsavedGameChanges = d;
    },
    getGameMatchStatTags: () => state.gameMatchStatTags,
    setGameMatchStatTags: tags => {
      state.gameMatchStatTags = tags;
    },
    onRestoreActiveGameOnBoot: actions.onRestoreActiveGameOnBoot,
    setIsSessionReadOnlyView: ro => {
      state.isSessionReadOnlyView = ro;
      if (!ro) state.scrimmageEditUnlocked = false;
    },
    setSessionEditBannerDismissed: d => {
      state.sessionEditBannerDismissed = d;
    },
    setActiveHalf: h => {
      state.activeHalf = h;
    },
    getUnsubscribeTeamCloudListener: () => state.unsubscribeTeamCloudListener,
    setUnsubscribeTeamCloudListener: fn => {
      state.unsubscribeTeamCloudListener = fn;
    },
    setLastCloudSyncError: msg => {
      state.lastCloudSyncError = msg;
    },
    getLastSavedLibrariesSig: () => state.lastSavedLibrariesSig,
    setLastSavedLibrariesSig: sig => {
      state.lastSavedLibrariesSig = sig;
    },
    getSavedSessions: () => state.savedSessions,
    getSavedGames: () => state.savedGames,
    getRosterPlayers: () => state.rosterPlayers,
    getGameRosterPlayers: () => state.gameRosterPlayers,
    getTeamFilmLinks: () => state.teamFilmLinks,
    getCurrentSessionParts: () => state.currentSessionParts,
    setCurrentSessionParts: (parts: SessionPart[]) => {
      state.currentSessionParts = parts;
    },
    getDeletedSessionIds: () => state.deletedSessionIds,
    getDeletedGameIds: () => state.deletedGameIds,
    getDeletedPlayerIds: () => state.deletedPlayerIds,
    getDeletedTeamFilmIds: () => state.deletedTeamFilmIds,
    applyResolvedTeamState: snap => {
      state.savedSessions = snap.sessions || [];
      state.savedGames = snap.games || [];
      state.rosterPlayers = snap.roster || [];
      state.gameRosterPlayers = snap.gameRoster || [];
      state.teamFilmLinks = snap.teamFilmLinks || [];
      state.deletedSessionIds = Object.assign({}, snap.deletedSessionIds || {});
      state.deletedGameIds = Object.assign({}, snap.deletedGameIds || {});
      state.deletedPlayerIds = Object.assign({}, snap.deletedPlayerIds || {});
      state.deletedTeamFilmIds = Object.assign({}, snap.deletedTeamFilmIds || {});
      state.selectedScrimmageBenchPlayer = null;
      state.selectedScrimmageBenchPartIdx = -1;
    },
    getClubTeamsRegistry: () => state.clubTeamsRegistry,
    getCoachInvitesRegistry: () => state.coachInvitesRegistry,
    getUserAccessRegistry: () => state.userAccessRegistry,
    getClubSecuritySettings: () => state.clubSecuritySettings,
    getVideoLibrary: () => state.videoLibrary,
    getDrillLibrary: () => state.drillLibrary,
    getDrillsGoogleSheetId: () => state.drillsGoogleSheetId,
    getSeasonsRegistry: () => state.seasonsRegistry,
    getArchivedSeasonSnapshots: () => state.archivedSeasonSnapshots,
    getPermanentPlayersRegistry: () => state.permanentPlayersRegistry,
    getDocCurriculumThemes: () => state.docCurriculumThemes,
    getClubBranding: () => state.clubBranding,
    getClubNotifications: () => state.clubNotifications,
    getClubEngagement: () => state.clubEngagement,
    getCalendarVisibleTeams: actions.getCalendarVisibleTeams,
    ensureFirebaseAuthReady: actions.ensureFirebaseAuthReady,
    syncTeamSnapshotToIndexedDB: actions.syncTeamSnapshotToIndexedDB,
    hydrateTeamFromIndexedDB: actions.hydrateTeamFromIndexedDB,
    syncClubMetaToIndexedDB: actions.syncClubMetaToIndexedDB,
    syncPlayerToPermanentRegistry: actions.syncPlayerToPermanentRegistry,
    saveGovernanceLocalStores: actions.saveGovernanceLocalStores,
    enqueueOfflineSyncOp: actions.enqueueOfflineSyncOp,
    refreshSyncQueueCount: actions.refreshSyncQueueCount,
    cacheOfflineSidelineAssets: actions.cacheOfflineSidelineAssets,
    hasPendingTeamPersist: actions.hasPendingTeamPersist,
    cancelPendingTeamPersist: actions.cancelPendingTeamPersist,
    getClubDocRefs: () => getClubDocRefs(state.db),
    setCloudSyncBadge: actions.setCloudSyncBadge,
    hideSessionCloudConflictBanner: actions.hideSessionCloudConflictBanner,
    showSessionCloudConflictBanner: actions.showSessionCloudConflictBanner,
    updateEditingSessionUI: actions.updateEditingSessionUI,
    syncMasterRosterToGameDay: actions.syncMasterRosterToGameDay,
    renderActiveTeamTabOnly: actions.renderActiveTeamTabOnly,
    renderCalendar: actions.renderCalendar,
    renderRoster: actions.renderRoster,
    renderSessionParts: actions.renderSessionParts,
    renderGameRoster: actions.renderGameRoster,
    renderGamePitch: actions.renderGamePitch,
    populateTeamDropdowns: actions.populateTeamDropdowns,
    updateWorkspaceBadges: actions.updateWorkspaceBadges,
    updateStickyActionBar: actions.updateStickyActionBar,
    showToast: actions.showToast
  };
}

export function buildCloudClubSyncContext(state: AppState, actions: SyncRuntimeActions): CloudClubSyncContext {
  return {
    get db() {
      return state.db;
    },
    get isCloudNetworkOffline() {
      return state.isCloudNetworkOffline;
    },
    get activeTabKey() {
      return state.activeTabKey;
    },
    get currentUser() {
      return state.currentUser;
    },
    getCurrentUserRole: () => state.currentUserRole,
    getUserLibraryAccess: () => state.userLibraryAccess,
    getRosterPlayers: () => state.rosterPlayers,
    get userTeams() {
      return state.userTeams;
    },
    dirtyTabTracker: state.dirtyTabTracker,
    getLastAppliedClubCloudSig: () => state.lastAppliedClubCloudSig,
    setLastAppliedClubCloudSig: sig => {
      state.lastAppliedClubCloudSig = sig;
    },
    getUnsubscribeSharedLibsListener: () => state.unsubscribeSharedLibsListener,
    setUnsubscribeSharedLibsListener: fn => {
      state.unsubscribeSharedLibsListener = fn;
    },
    setLastCloudSyncError: msg => {
      state.lastCloudSyncError = msg;
    },
    getDrillsGoogleSheetId: () => state.drillsGoogleSheetId,
    setDrillsGoogleSheetId: id => {
      state.drillsGoogleSheetId = id;
    },
    getDrillLibrary: () => state.drillLibrary,
    getVideoLibrary: () => state.videoLibrary,
    getClubTeamsRegistry: () => state.clubTeamsRegistry,
    setClubTeamsRegistry: next => {
      state.clubTeamsRegistry = next;
    },
    getClubSecuritySettings: () => state.clubSecuritySettings,
    setClubSecuritySettings: next => {
      state.clubSecuritySettings = next as AppState['clubSecuritySettings'];
    },
    getCoachInvitesRegistry: () => state.coachInvitesRegistry,
    setCoachInvitesRegistry: next => {
      state.coachInvitesRegistry = next;
    },
    getUserAccessRegistry: () => state.userAccessRegistry,
    getSeasonsRegistry: () => state.seasonsRegistry,
    setSeasonsRegistry: next => {
      state.seasonsRegistry = next as AppState['seasonsRegistry'];
    },
    getArchivedSeasonSnapshots: () => state.archivedSeasonSnapshots,
    getPermanentPlayersRegistry: () => state.permanentPlayersRegistry,
    getDocCurriculumThemes: () => state.docCurriculumThemes,
    getClubBranding: () => state.clubBranding,
    setClubBranding: next => {
      state.clubBranding = next;
    },
    getClubNotifications: () => state.clubNotifications,
    setClubNotifications: next => {
      state.clubNotifications = next;
    },
    getClubEngagement: () => state.clubEngagement,
    setClubEngagement: next => {
      state.clubEngagement = next;
    },
    getIsClubAdmin: () => state.isClubAdmin,
    ensureInviteToken: actions.ensureInviteToken,
    getInviteTeamsArray: actions.getInviteTeamsArray,
    syncDrillsFromGoogleSheet: actions.syncDrillsFromGoogleSheet,
    syncDrillsFromDriveFolder: actions.syncDrillsFromDriveFolder,
    migrateTechnicalVideosToDrills: actions.migrateTechnicalVideosToDrills,
    syncClubMetaToIndexedDB: actions.syncClubMetaToIndexedDB,
    applyClubBrandingTheme: actions.applyClubBrandingTheme,
    saveGovernanceLocalStores: actions.saveGovernanceLocalStores,
    validateUrlInviteTokenBanner: actions.validateUrlInviteTokenBanner,
    applyAccessControlUI: actions.applyAccessControlUI,
    renderActiveTeamTabOnly: actions.renderActiveTeamTabOnly,
    ensureFirebaseAuthReady: actions.ensureFirebaseAuthReady,
    enqueueOfflineSyncOp: actions.enqueueOfflineSyncOp,
    setCloudSyncBadge: actions.setCloudSyncBadge,
    persistCurrentTeamState: actions.persistCurrentTeamState,
    buildTeamSyncContext: () => buildCloudTeamSyncContext(state, actions),
    showToast: actions.showToast
  };
}
