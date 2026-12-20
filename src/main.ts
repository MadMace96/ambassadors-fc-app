import {
  bootstrapInitialWorkspaceState,
  initGlobalEscapeModalCloser,
  initPwaInstallControls,
  parseSmartBootParams
} from './core/appLifecycle.ts';
import { initMobileBackNavigation } from './core/navigationHistory.ts';
import { onDomReady } from './core/perf.ts';
import { saveLastFilmSubTab } from './core/routePersistence.ts';
import { createAppRuntime } from './core/runtimeFacade.ts';
import { initThemeController } from './core/themeController.ts';
import { copyTextToClipboard, openCustomConfirmModal, openCustomPromptModal, pruneExpiredToasts, showToast } from './core/uiFeedback.ts';
import { initAuthDomHandlers, initInviteDomHandlers } from './features/auth/index.ts';
import { closeExpandedCalendarDayModalView, initCalendarDomHandlers } from './features/calendar/index.ts';
import { initDrillsAndVideosDomHandlers } from './features/drills/index.ts';
import { initGameDayDomHandlers, initWorkloadSummaryModal } from './features/gameday/index.ts';
import {
  bindPhonePushUiAndClickListeners,
  consumeBootNotificationDeepLink,
  initGovernanceDomHandlers,
  initNotificationsModalController,
  initSeasonAndCallUpModals,
  resolveCurrentUserPlayerNames
} from './features/governance/index.ts';
import { initRosterDomHandlers } from './features/roster/index.ts';
import { initBuilderDomHandlers } from './features/session-builder/index.ts';

onDomReady(() => {
  try {
    const rt = createAppRuntime();
    const { state } = rt;
    initThemeController(showToast);
    const bootParams = parseSmartBootParams();
    state.activeUrlInviteToken = bootParams.paramToken;

  initAuthDomHandlers(
    {
      getAuth: () => state.auth,
      getCurrentUser: () => state.currentUser,
      getIsDemoUser: () => state.isDemoUser,
      getIsRegisterMode: () => state.isRegisterMode,
      setIsRegisterMode: val => { state.isRegisterMode = val; },
      getActiveTabKey: () => state.activeTabKey,
      getActiveTeamName: () => state.activeTeamName,
      getUserTeams: () => state.userTeams,
      getActiveUrlInviteToken: () => state.activeUrlInviteToken,
      getCoachInvitesRegistry: () => state.coachInvitesRegistry,
      getUserAccessRegistry: () => state.userAccessRegistry,
      getClubSecuritySettings: () => state.clubSecuritySettings,
      getClubTeamsRegistry: () => state.clubTeamsRegistry,
      isInviteTokenRevoked: rt.isInviteTokenRevoked,
      parseAndRedeemJoinCodes: rt.parseAndRedeemJoinCodes,
      computeUserPermissions: rt.computeUserPermissions,
      saveUserAccessProfile: rt.saveUserAccessProfile,
      enterWorkspaceAsCoach: rt.enterWorkspaceAsCoach,
      signOutCoach: rt.signOutCoach,
      redeemTeamCodeForCurrentUser: rt.redeemTeamCodeForCurrentUser,
      prefetchClubSecurityAndTeamsOnBoot: rt.prefetchClubSecurityAndTeamsOnBoot,
      applyAccessControlUI: rt.applyAccessControlUI,
      switchTab: rt.switchTab,
      validateUrlInviteTokenBanner: rt.validateUrlInviteTokenBanner,
      persistCurrentTeamState: rt.persistCurrentTeamState,
      loadTeamStateFromStorage: rt.loadTeamStateFromStorage,
      renderSettingsPanel: rt.renderSettingsPanel,
      showToast
    },
    bootParams
  );

  initInviteDomHandlers({
    getIsClubAdmin: () => state.isClubAdmin,
    getCurrentUser: () => state.currentUser,
    getDb: () => state.db,
    getClubTeamsRegistry: () => state.clubTeamsRegistry,
    getCoachInvitesRegistry: () => state.coachInvitesRegistry,
    getLatestGeneratedInviteUrl: () => state.latestGeneratedInviteUrl,
    setLatestGeneratedInviteUrl: url => { state.latestGeneratedInviteUrl = url; },
    ensureFirebaseAuthReady: rt.ensureFirebaseAuthReady,
    saveUserAccessProfile: rt.saveUserAccessProfile,
    buildSmartRegistrationInviteUrl: rt.buildSmartRegistrationInviteUrl,
    copyTextToClipboard,
    persistCurrentTeamState: rt.persistCurrentTeamState,
    renderSettingsPanel: rt.renderSettingsPanel,
    openCustomConfirmModal,
    showToast
  });

  bootstrapInitialWorkspaceState(
    {
      getCurrentUser: () => state.currentUser,
      getActiveTeamName: () => state.activeTeamName,
      getActiveTabKey: () => state.activeTabKey,
      getLastResumeSyncAt: () => state.lastResumeSyncAt,
      setLastResumeSyncAt: ts => { state.lastResumeSyncAt = ts; },
      getDrillsLiveSyncTimer: () => state.drillsLiveSyncTimer,
      setDrillsLiveSyncTimer: t => { state.drillsLiveSyncTimer = t; },
      persistTeamScheduler: rt.persistTeamScheduler,
      enterWorkspaceAsCoach: rt.enterWorkspaceAsCoach,
      prefetchClubSecurityAndTeamsOnBoot: rt.prefetchClubSecurityAndTeamsOnBoot,
      refreshClubDocFromCloud: rt.refreshClubDocFromCloud,
      migrateLegacyLocalStateToIndexedDB: rt.migrateLegacyLocalStateToIndexedDB,
      hydrateStateFromIndexedDB: rt.hydrateStateFromIndexedDB,
      refreshSyncQueueCount: rt.refreshSyncQueueCount,
      flushOfflineSyncQueue: rt.flushOfflineSyncQueue,
      cacheOfflineSidelineAssets: rt.cacheOfflineSidelineAssets,
      syncAllClubTeamsFromCloud: rt.syncAllClubTeamsFromCloud,
      attachFirestoreTeamSync: rt.attachFirestoreTeamSync,
      renderSessionParts: rt.renderSessionParts,
      renderGamePitch: rt.renderGamePitch,
      renderSubLogList: rt.renderSubLogList,
      syncDrillsFromGoogleSheet: rt.syncDrillsFromGoogleSheet,
      syncDrillsFromDriveFolder: rt.syncDrillsFromDriveFolder,
      syncLocalDrillMediaFiles: rt.syncLocalDrillMediaFiles,
      syncDrillsFromGitHubRepo: rt.syncDrillsFromGitHubRepo,
      syncVideosFromGoogleSheet: rt.syncVideosFromGoogleSheet,
      pruneExpiredToasts,
      applyClubBrandingTheme: rt.applyClubBrandingTheme
    },
    bootParams.isSmartInviteLink,
    bootParams.isPreviewBypassRequested
  );

  initPwaInstallControls(openCustomConfirmModal, showToast, {
    flushPendingPersistence: () => (rt.persistTeamScheduler.hasPending() ? rt.persistTeamScheduler.flush() : undefined)
  });

  rt.drillEditorController.bindDrillEditModalEvents();
  const { closeVideoPlayer, closeDiagramLightbox } = initDrillsAndVideosDomHandlers({
    getIsClubAdmin: () => state.isClubAdmin,
    getCurrentUserRole: () => state.currentUserRole,
    openAdminDrillMetadataModal: rt.openAdminDrillMetadataModal,
    setDrillVisibleLimit: limit => {
      state.drillVisibleLimit = limit;
    },
    setVideoVisibleLimit: limit => {
      state.videoVisibleLimit = limit;
    },
    renderDrillLibrary: rt.renderDrillLibrary,
    renderVideoLibrary: rt.renderVideoLibrary,
    renderInBuilderDrillDrawerList: rt.renderInBuilderDrillDrawerList,
    renderSessionParts: rt.renderSessionParts,
    syncDrillsFromDriveFolder: rt.syncDrillsFromDriveFolder,
    syncLocalDrillMediaFiles: rt.syncLocalDrillMediaFiles,
    uploadDrillMediaFiles: rt.uploadDrillMediaFiles,
    cacheOfflineSidelineAssets: rt.cacheOfflineSidelineAssets,
    persistCurrentTeamState: rt.persistCurrentTeamState,
    teardownActiveVimeoPlayer: rt.teardownActiveVimeoPlayer,
    openCreatorDrillsPage: rt.openCreatorDrillsPage,
    renderSettingsPanel: rt.renderSettingsPanel,
    showToast
  });

  initCalendarDomHandlers({
    getCurrentUser: () => state.currentUser,
    getCalendarViewMode: () => state.calendarViewMode,
    setCalendarViewMode: mode => {
      state.calendarViewMode = mode;
    },
    getCalendarCursorDate: () => state.calendarCursorDate,
    setCalendarCursorDate: d => {
      state.calendarCursorDate = d;
    },
    getUserTeams: () => state.userTeams,
    getCalendarVisibleTeams: rt.getCalendarVisibleTeams,
    getActiveTeamName: () => state.activeTeamName,
    getSavedSessions: () => state.savedSessions,
    getSavedGames: () => state.savedGames,
    getPendingDeleteCalEvent: () => state.pendingDeleteCalEvent,
    getSeriesDeleteArmedTimer: () => state.seriesDeleteArmedTimer,
    setSeriesDeleteArmedTimer: t => {
      state.seriesDeleteArmedTimer = t;
    },
    renderCalendar: rt.renderCalendar,
    saveCalendarEventsBatchToTeam: rt.saveCalendarEventsBatchToTeam,
    saveCalendarEventToTeam: rt.saveCalendarEventToTeam,
    closeCalendarAddEventModal: rt.closeCalendarAddEventModal,
    openCalendarAddEventModal: rt.openCalendarAddEventModal,
    closeDeleteCalendarEventModal: rt.closeDeleteCalendarEventModal,
    resetSeriesDeleteArmState: rt.resetSeriesDeleteArmState,
    executeDeleteCalendarEvent: rt.executeDeleteCalendarEvent,
    buildStandard5PartTemplate: rt.buildStandard5PartTemplate,
    persistCurrentTeamState: rt.persistCurrentTeamState,
    loadTeamStateFromStorage: rt.loadTeamStateFromStorage,
    loadGameIntoPlanner: rt.loadGameIntoPlanner,
    loadSessionIntoBuilder: rt.loadSessionIntoBuilder,
    publishActivityNotification: rt.publishActivityNotification,
    showToast
  });
  const { closeTrialModal, closeAiSynthModal, closeSessionBuilderModal } = initBuilderDomHandlers({
    getActiveTeamName: () => state.activeTeamName,
    getCurrentUser: () => state.currentUser,
    getSessionReturnTab: () => state.sessionReturnTab,
    setActiveBuilderPhaseTab: tab => {
      state.activeBuilderPhaseTab = tab;
    },
    getHiddenBuilderPhases: () => state.hiddenBuilderPhases,
    setHiddenBuilderPhases: phases => {
      state.hiddenBuilderPhases = Array.isArray(phases) ? phases : [];
    },
    getBuilderTabOrder: () => state.builderTabOrder,
    setBuilderTabOrder: order => {
      state.builderTabOrder = Array.isArray(order) ? order : [];
    },
    getCurrentEditingSessionId: () => state.currentEditingSessionId,
    setCurrentEditingSessionId: id => {
      state.currentEditingSessionId = id;
    },
    setLoadedEditingSessionUpdatedAt: ts => {
      state.loadedEditingSessionUpdatedAt = ts;
    },
    setIsSessionReadOnlyView: ro => {
      state.isSessionReadOnlyView = ro;
    },
    setScrimmageEditUnlocked: unlocked => {
      state.scrimmageEditUnlocked = unlocked;
    },
    setSessionEditBannerDismissed: d => {
      state.sessionEditBannerDismissed = d;
    },
    getPendingCloudConflictSession: () => state.pendingCloudConflictSession,
    getCurrentSessionParts: () => state.currentSessionParts,
    setCurrentSessionParts: parts => {
      state.currentSessionParts = parts;
    },
    getSavedSessions: () => state.savedSessions,
    getRosterPlayers: () => state.rosterPlayers,
    getDrillLibrary: () => state.drillLibrary,
    markSessionDirty: rt.markSessionDirty,
    hideSessionCloudConflictBanner: rt.hideSessionCloudConflictBanner,
    updateEditingSessionUI: rt.updateEditingSessionUI,
    updateStickyActionBar: rt.updateStickyActionBar,
    loadSessionIntoBuilder: rt.loadSessionIntoBuilder,
    duplicateSessionObject: rt.duplicateSessionObject,
    recordEventAttendanceSnapshot: rt.recordEventAttendanceSnapshot,
    persistCurrentTeamState: rt.persistCurrentTeamState,
    renderSessionParts: rt.renderSessionParts,
    renderCalendar: rt.renderCalendar,
    renderRoster: rt.renderRoster,
    buildStandard5PartTemplate: rt.buildStandard5PartTemplate,
    buildDefaultScrimmageSlots: rt.buildDefaultScrimmageSlots,
    getScrimmagePoolPlayers: rt.getScrimmagePoolPlayers,
    openDeleteCalendarEventModal: rt.openDeleteCalendarEventModal,
    openInBuilderDrillDrawer: rt.openInBuilderDrillDrawer,
    closeInBuilderDrillDrawer: rt.closeInBuilderDrillDrawer,
    renderInBuilderDrillDrawerList: rt.renderInBuilderDrillDrawerList,
    closeInBuilderVideoPickerModal: rt.closeInBuilderVideoPickerModal,
    renderInBuilderVideoPickerList: rt.renderInBuilderVideoPickerList,
    getDocThemeForMonth: rt.getDocThemeForMonth,
    computeSquadRubricGaps: rt.computeSquadRubricGaps,
    switchTab: rt.switchTab,
    publishActivityNotification: rt.publishActivityNotification,
    showToast
  });

  initGameDayDomHandlers({
    getActiveTeamName: () => state.activeTeamName,
    getCurrentEditingGameId: () => state.currentEditingGameId,
    setCurrentEditingGameId: id => {
      state.currentEditingGameId = id;
    },
    getSavedGames: () => state.savedGames,
    getRosterPlayers: () => state.rosterPlayers,
    getGameRosterPlayers: () => state.gameRosterPlayers,
    getGameLineups: () => state.gameLineups,
    getGameSubLogs: () => state.gameSubLogs,
    getGameMatchStatTags: () => state.gameMatchStatTags,
    getIncludeTrainOnlyInGame: () => state.includeTrainOnlyInGame,
    setIncludeTrainOnlyInGame: val => {
      state.includeTrainOnlyInGame = val;
    },
    getActiveHalf: () => state.activeHalf,
    setActiveHalf: half => {
      state.activeHalf = half;
    },
    getOpponentFormation: () => state.opponentFormation,
    setOpponentFormation: fmt => {
      state.opponentFormation = fmt;
    },
    getShowOpponentOverlay: () => state.showOpponentOverlay,
    setShowOpponentOverlay: show => {
      state.showOpponentOverlay = show;
    },
    getGameSetPieces: () => state.gameSetPieces,
    setGameSetPieces: sp => {
      state.gameSetPieces = sp;
    },
    getActiveSetPieceScenario: () => state.activeSetPieceScenario,
    setActiveSetPieceScenario: scen => {
      state.activeSetPieceScenario = scen;
    },
    getMatchClockSeconds: () => state.matchClockSeconds,
    setMatchClockSeconds: s => {
      state.matchClockSeconds = s;
    },
    getMatchClockInitialSeconds: () => state.matchClockInitialSeconds,
    setMatchClockInitialSeconds: s => {
      state.matchClockInitialSeconds = s;
    },
    getMatchClockInterval: () => state.matchClockInterval,
    setMatchClockInterval: iv => {
      state.matchClockInterval = iv;
    },
    markGameDirty: rt.markGameDirty,
    renderSessionGameNotesBanner: rt.renderSessionGameNotesBanner,
    renderGamePitch: rt.renderGamePitch,
    renderGameRoster: rt.renderGameRoster,
    renderSubLogList: rt.renderSubLogList,
    renderSetPieceLab: rt.renderSetPieceLab,
    renderCalendar: rt.renderCalendar,
    renderRoster: rt.renderRoster,
    updateMatchClockDisplay: rt.updateMatchClockDisplay,
    stopMatchClock: rt.stopMatchClock,
    onEndActiveHalf: rt.endActiveHalf,
    getGameCompletedHalves: () => state.gameCompletedHalves,
    resetGamePlannerToBlank: rt.resetGamePlannerToBlank,
    openDeleteCalendarEventModal: rt.openDeleteCalendarEventModal,
    recordEventAttendanceSnapshot: rt.recordEventAttendanceSnapshot,
    syncMasterRosterToGameDay: rt.syncMasterRosterToGameDay,
    openLargeGamePitchModal: () => rt.openLargeFieldModal({ mode: 'gameday' }),
    persistCurrentTeamState: rt.persistCurrentTeamState,
    publishActivityNotification: rt.publishActivityNotification,
    showToast
  });

  const { closePlayerAttProfile } = initRosterDomHandlers({
    getActiveTeamName: () => state.activeTeamName,
    getRosterPlayers: () => state.rosterPlayers,
    setRosterPlayers: list => {
      state.rosterPlayers = list;
    },
    getDeletedPlayerIds: () => state.deletedPlayerIds,
    getIsSessionReadOnlyView: () => state.isSessionReadOnlyView,
    setMasterRosterStatusFilter: f => {
      state.masterRosterStatusFilter = f;
    },
    setMasterRosterPosFilter: pos => {
      state.masterRosterPosFilter = pos;
    },
    getMasterRosterSortBy: () => state.masterRosterSortBy,
    setMasterRosterSortBy: s => {
      state.masterRosterSortBy = s;
    },
    getMasterRosterSortDir: () => state.masterRosterSortDir,
    setMasterRosterSortDir: d => {
      state.masterRosterSortDir = d;
    },
    getPlayerProfileReturnTab: () => state.playerProfileReturnTab,
    switchTab: rt.switchTab,
    canManageMasterRosterDeletes: () =>
      Boolean(state.isClubAdmin || state.currentUserRole === 'Club Admin' || state.currentUserRole === 'Head Coach'),
    syncMasterRosterToGameDay: rt.syncMasterRosterToGameDay,
    syncLiveSessionAttendanceSnapshot: rt.syncLiveSessionAttendanceSnapshot,
    markSessionDirty: rt.markSessionDirty,
    persistCurrentTeamState: rt.persistCurrentTeamState,
    renderRoster: rt.renderRoster,
    renderSessionParts: rt.renderSessionParts,
    renderGameRoster: rt.renderGameRoster,
    renderGamePitch: rt.renderGamePitch,
    showToast
  });

  initGovernanceDomHandlers({
    getIsClubAdmin: () => state.isClubAdmin,
    getClubTeamsRegistry: () => state.clubTeamsRegistry,
    getVersionHistoryLog: () => state.versionHistoryLog,
    getDocCurriculumThemes: () => state.docCurriculumThemes,
    getClubBranding: () => state.clubBranding,
    setClubBranding: b => {
      state.clubBranding = b;
    },
    buildFullClubBackupPayload: rt.buildFullClubBackupPayload,
    restoreFullClubBackupPayload: rt.restoreFullClubBackupPayload,
    openCustomConfirmModal,
    openCustomPromptModal,
    redeemTeamCodeForCurrentUser: rt.redeemTeamCodeForCurrentUser,
    persistCurrentTeamState: rt.persistCurrentTeamState,
    applyAccessControlUI: rt.applyAccessControlUI,
    loadTeamStateFromStorage: rt.loadTeamStateFromStorage,
    renderSettingsPanel: rt.renderSettingsPanel,
    renderDocGovernanceSettings: rt.renderDocGovernanceSettings,
    renderCalendar: rt.renderCalendar,
    renderSessionDocThemeBanner: rt.renderSessionDocThemeBanner,
    applyClubBrandingTheme: rt.applyClubBrandingTheme,
    saveGovernanceLocalStores: rt.saveGovernanceLocalStores,
    showToast
  });

  const { closeSeasonModal, closeCallUpModal } = initSeasonAndCallUpModals({
    getIsClubAdmin: () => state.isClubAdmin,
    getCurrentUser: () => state.currentUser,
    getActiveTeamName: () => state.activeTeamName,
    getClubTeamsRegistry: () => state.clubTeamsRegistry,
    getSeasonsRegistry: () => state.seasonsRegistry,
    getArchivedSeasonSnapshots: () => state.archivedSeasonSnapshots,
    getPermanentPlayersRegistry: () => state.permanentPlayersRegistry,
    getRosterPlayers: () => state.rosterPlayers,
    getGameRosterPlayers: () => state.gameRosterPlayers,
    getCurrentSessionParts: () => state.currentSessionParts,
    setSavedSessions: s => {
      state.savedSessions = s;
    },
    setSavedGames: g => {
      state.savedGames = g;
    },
    getTeamSnapshotForCompliance: rt.getTeamSnapshotForCompliance,
    getScrimmagePoolPlayers: rt.getScrimmagePoolPlayers,
    syncPlayerToPermanentRegistry: rt.syncPlayerToPermanentRegistry,
    syncMasterRosterToGameDay: rt.syncMasterRosterToGameDay,
    saveGovernanceLocalStores: rt.saveGovernanceLocalStores,
    persistCurrentTeamState: rt.persistCurrentTeamState,
    renderDocGovernanceSettings: rt.renderDocGovernanceSettings,
    renderRoster: rt.renderRoster,
    renderCalendar: rt.renderCalendar,
    renderGameRoster: rt.renderGameRoster,
    renderGamePitch: rt.renderGamePitch,
    renderSessionParts: rt.renderSessionParts,
    markGameDirty: rt.markGameDirty,
    markSessionDirty: rt.markSessionDirty,
    showToast
  });

  const { closeLoadModal } = initWorkloadSummaryModal({
    getActiveTeamName: () => state.activeTeamName,
    getCurrentUser: () => state.currentUser,
    getCurrentUserRole: () => state.currentUserRole,
    getSavedSessions: () => state.savedSessions,
    getSavedGames: () => state.savedGames,
    getRosterPlayers: () => state.rosterPlayers,
    getClubEngagement: () => state.clubEngagement,
    getCurrentSessionParts: () => state.currentSessionParts,
    setCurrentSessionParts: parts => { state.currentSessionParts = parts; },
    appendCoachingLineToPart: rt.appendCoachingLineToPart,
    persistCurrentTeamState: rt.persistCurrentTeamState,
    switchTab: rt.switchTab,
    updateStickyActionBar: rt.updateStickyActionBar,
    onOpenPlayerProfile: idx => rt.openPlayerAttendanceModal(idx, 'attendance', undefined, 'roster'),
    showToast
  });

  initNotificationsModalController({
    getCurrentUser: () => state.currentUser,
    getCurrentUserRole: () => state.currentUserRole,
    getIsClubAdmin: () => state.isClubAdmin,
    getUserTeams: () => state.userTeams,
    getUserLibraryAccess: () => state.userLibraryAccess,
    getCurrentPlayerNames: () => resolveCurrentUserPlayerNames(state.currentUser, state.userAccessRegistry, state.rosterPlayers),
    getActiveTeamName: () => state.activeTeamName,
    getClubNotifications: () => state.clubNotifications,
    getSavedSessions: () => state.savedSessions,
    getSavedGames: () => state.savedGames,
    getRosterPlayers: () => state.rosterPlayers,
    persistCurrentTeamState: rt.persistCurrentTeamState,
    loadTeamStateFromStorage: rt.loadTeamStateFromStorage,
    loadSessionIntoBuilder: rt.loadSessionIntoBuilder,
    loadGameIntoPlanner: rt.loadGameIntoPlanner,
    openPlayerProfileByIdx: (idx, initialTab) => rt.openPlayerAttendanceModal(idx, initialTab || 'idp'),
    openDrillLibraryWithFilter: searchTerm => {
      const searchEl = document.getElementById('drillSearchInput') as HTMLInputElement | null;
      if (searchEl) searchEl.value = searchTerm;
      state.drillVisibleLimit = 24;
      rt.switchTab('drills');
      rt.renderDrillLibrary();
    },
    openFilmSubTab: sub => { state.activeFilmSubTab = sub; saveLastFilmSubTab(sub); rt.switchTab('videos'); },
    switchTab: rt.switchTab,
    renderCalendar: rt.renderCalendar,
    showToast
  });
  bindPhonePushUiAndClickListeners({ getSyncContext: rt.getPhonePushSyncContext, showToast });
  (window as any).__afcOpenPlayerProfileByName = (playerName: string) => {
    const key = String(playerName || '').trim().toLowerCase();
    const idx = state.rosterPlayers.findIndex(p => String(p?.name || '').trim().toLowerCase() === key);
    if (idx < 0) return showToast('Profile not found for ' + playerName + ' (call-up/guest player).');
    document.getElementById('closeLargeFieldModalBtn')?.click();
    rt.openPlayerAttendanceModal(idx, 'profile', undefined, 'gameday');
  };
  const bootNotif = consumeBootNotificationDeepLink();
  if (bootNotif && state.currentUser) window.dispatchEvent(new CustomEvent('afc:open-notification', { detail: bootNotif }));

  const openPlsBtn = document.getElementById('openPlayerLearningSuiteBtn');
  if (openPlsBtn) {
    openPlsBtn.onclick = () => rt.openPlayerLearningSuite(null);
  }
  const openMyProfileBtn = document.getElementById('openMyPlayerProfileBtn');
  if (openMyProfileBtn) {
    openMyProfileBtn.onclick = () => rt.openMatchedPlayerOwnProfile('idp');
  }

  const modalCloseCallbacks = {
    closeInBuilderDrillDrawer: rt.closeInBuilderDrillDrawer,
    closeInBuilderVideoPickerModal: rt.closeInBuilderVideoPickerModal,
    closeDrillEditor: rt.drillEditorController.closeDrillEditor,
    closeDeleteCalendarEventModal: rt.closeDeleteCalendarEventModal,
    closeCalendarAddEventModal: rt.closeCalendarAddEventModal,
    closeExpandedCalendarDayModal: closeExpandedCalendarDayModalView,
    closePlayerAttProfile,
    closeTrialModal,
    closeSeasonModal,
    closeCallUpModal,
    closeAiSynthModal,
    closeLoadModal,
    closeDiagramLightbox,
    closeVideoPlayer,
    closeLargeFieldModal: rt.closeLargeFieldModal,
    closePlayerLearningSuiteModal: rt.closePlayerLearningSuiteModal,
    closeRoleOnboardingModal: rt.closeRoleOnboarding,
    closeSessionBuilderModal
  };
  initGlobalEscapeModalCloser(modalCloseCallbacks);

  initMobileBackNavigation({
    ...modalCloseCallbacks,
    getActiveTabKey: () => state.activeTabKey,
    getActiveDrillCreatorFilter: () => state.activeDrillCreatorFilter,
    setActiveDrillCreatorFilter: val => {
      state.activeDrillCreatorFilter = val;
    },
    setDrillVisibleLimit: limit => {
      state.drillVisibleLimit = limit;
    },
    switchTab: rt.switchTab
  });
  } catch (err) {
    const btn = document.getElementById('previewBypassLoginBtn');
    if (btn) btn.textContent = 'Skip Sign-In & Open App Preview (Admin Mode)';
    const status = document.getElementById('authStatusText');
    if (status) {
      status.textContent = 'App initialization error — please reload the page.';
    }
    if (typeof console !== 'undefined' && console.error) {
      console.error('App boot failed:', err);
    }
  }
});
