import { saveLastFilmSubTab } from '../routePersistence.ts';
import {
  appendRecentDrillTagsMemory,
  applyCachedMediaToDrillLibrary,
  computeRecommendedDrillsFromSignals,
  computeSquadRubricGaps as computeSquadRubricGapsBase,
  createDrillEditorController,
  evaluateTeamDocCompliance as evaluateTeamDocComplianceBase,
  hasVisibleDrillContent,
  matchDrillsForPlayerRubricGaps as matchDrillsForPlayerRubricGapsBase,
  openCreatorDrillsPageController,
  openDrillVideoInModalController,
  openEnlargedDiagramModalView,
  renderDrillLibraryView,
  syncDrillsFromDriveFolderTask,
  syncLocalDrillMediaFilesTask,
  uploadAndSyncDrillMediaTask,
  syncDrillsFromGitHubRepoTask,
  syncDrillsFromGoogleSheetTask
} from '../../features/drills/index.ts';
import { createWholeScreenGamedayBridge } from '../../features/gameday/wholeScreenClockBridge.ts';
import {
  appendCoachingLineToPartTask,
  buildDefaultScrimmageSlots as buildDefaultScrimmageSlotsBase,
  buildStandard5PartTemplate as buildStandard5PartTemplateBase,
  type BuilderPhaseTabKey,
  createLargeFieldModalController,
  getScrimmagePoolPlayers as getScrimmagePoolPlayersBase,
  hideSessionCloudConflictBannerView, isSessionBuilderModalOpen,
  type LargeFieldOpenOptions,
  type MovableBuilderPhaseKey,
  openInBuilderDrillDrawerView,
  openInBuilderVideoPickerModalView,
  renderInBuilderDrillDrawerListView,
  renderInBuilderVideoPickerListView,
  renderSessionDocThemeBannerView,
  renderSessionGameNotesBannerView,
  renderSessionPartsView,
  resolveAssignableCoachesForSession,
  resolvePartPhaseKey,
  showSessionCloudConflictBannerView,
  syncLiveSessionAttendanceSnapshotTask,
  updateEditingSessionUIView,
  updateStickyActionBarView
} from '../../features/session-builder/index.ts';
import { addSessionPartToBuilderTask, appendDrillToCurrentSessionTask } from '../../features/session-builder/sessionPartActions.ts';
import {
  getFilmDedupeKey,
  isTechnicalVideoEntry,
  loadRecentWatchedFilms as loadRecentWatchedFilmsBase,
  mergeMigratedDrillsIntoDrillLibrary as mergeMigratedDrillsIntoDrillLibraryBase,
  openSendLibraryVideoToPlayerModal,
  openVideoMetadataModalView,
  openVideoModalViewer,
  removeWatchedFilmFromHistory as removeWatchedFilmFromHistoryBase,
  renderFilmWorkspaceView,
  saveWatchedFilmInHistory,
  SEED_TECHNICAL_VIMEO_DRILLS,
  syncVideosFromGoogleSheetTask,
  teardownActiveVimeoPlayer
} from '../../features/videos/index.ts';
import { connectGoogleDriveAccount } from '../driveOAuthClient.ts'; import type { AppState } from '../appState.ts';
import { notifyPlayerVideoWatched } from '../../features/videos/index.ts';
import {
  type ClubEngagementStore,
  getSessionReviewSummary,
  getVideoWatchSummary,
  hasUserReviewedSession,
  hasUserWatchedVideo,
  recordVideoWatchedFullyForUser,
  toggleSessionReviewedForUser
} from '../engagementTracking.ts';
import { copyTextToClipboard, openCustomConfirmModal, openCustomPromptModal, showToast } from '../uiFeedback.ts';
import { fastClone } from '../perf.ts';
import { getTeamDocSlug, normalizeTombstoneMap } from '../snapshotMerge.ts';
import type { PublishNotificationInput, TeamFilmLinkRecord } from '../../shared/contracts.ts';

export interface MediaAndBuilderRuntimeDeps {
  persistCurrentTeamState: (options?: { immediate?: boolean }) => Promise<void>;
  updateWorkspaceBadges: () => void;
  switchTab: (tabKey: string) => void;
  recordEventAttendanceSnapshot: (eventMeta: any) => any;
  syncMasterRosterToGameDay: (options?: Record<string, any>) => void;
  renderRoster: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  markGameDirty?: (dirty: boolean) => void;
  loadTeamStateFromStorage?: (teamName: string) => void;
  saveTeamSnapshotLocally?: (teamName: string, snapshot: Record<string, any>) => void;
  writeMergedTeamSnapshotToCloud?: (teamName: string, localState: any, options?: any) => Promise<any>;
  loadSessionIntoBuilder?: (s: any) => void;
  cacheOfflineSidelineAssets?: () => Promise<any>;
  refreshPlayerLearningSuiteIfOpen?: () => void;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
}

export function createMediaAndBuilderRuntime(state: AppState, deps: MediaAndBuilderRuntimeDeps) {
  function getSessionStatusUiContext() {
    return {
      currentUser: state.currentUser,
      currentUserRole: state.currentUserRole,
      isClubAdmin: state.isClubAdmin,
      userTeams: state.userTeams,
      activeTabKey: state.activeTabKey,
      activeFilmSubTab: state.activeFilmSubTab,
      activeTeamName: state.activeTeamName,
      userLibraryAccess: state.userLibraryAccess,
      currentEditingSessionId: state.currentEditingSessionId,
      currentEditingGameId: state.currentEditingGameId,
      savedSessions: state.savedSessions,
      savedGames: state.savedGames,
      rosterPlayers: state.rosterPlayers,
      sessionEditBannerDismissed: state.sessionEditBannerDismissed,
      isSessionReadOnlyView: state.isSessionReadOnlyView,
      setIsSessionReadOnlyView: (ro: boolean) => {
        state.isSessionReadOnlyView = Boolean(ro);
      },
      activeBuilderPhaseTab: state.activeBuilderPhaseTab,
      scrimmageEditUnlocked: state.scrimmageEditUnlocked,
      onSaveScrimmageLineupOnly: saveScrimmageLineupOnly,
      hasUnsavedSessionChanges: state.hasUnsavedSessionChanges,
      hasUnsavedGameChanges: state.hasUnsavedGameChanges,
      setLoadedEditingSessionUpdatedAt: (ts: number) => {
        state.loadedEditingSessionUpdatedAt = ts;
      },
      setPendingCloudConflictSession: (sess: any) => {
        state.pendingCloudConflictSession = sess;
      },
      recordEventAttendanceSnapshot: (eventMeta: any) => deps.recordEventAttendanceSnapshot(eventMeta),
      openInBuilderDrillDrawer
    };
  }

  function syncLiveSessionAttendanceSnapshot() {
    syncLiveSessionAttendanceSnapshotTask(getSessionStatusUiContext());
  }

  function hideSessionCloudConflictBanner() {
    hideSessionCloudConflictBannerView(sess => {
      state.pendingCloudConflictSession = sess;
    });
  }

  function showSessionCloudConflictBanner(cloudSess: Record<string, any>) {
    showSessionCloudConflictBannerView(cloudSess, sess => {
      state.pendingCloudConflictSession = sess;
    });
  }

  function updateEditingSessionUI() {
    updateEditingSessionUIView(getSessionStatusUiContext());
  }

  function updateStickyActionBar() {
    updateStickyActionBarView(getSessionStatusUiContext());
  }

  function markSessionDirty(isDirty: boolean) {
    state.hasUnsavedSessionChanges = Boolean(isDirty);
    updateEditingSessionUI();
    updateStickyActionBar();
  }

  function rememberRecentDrillTags(tagsList: string[]) {
    state.recentDrillTagsMemory = appendRecentDrillTagsMemory(state.recentDrillTagsMemory, tagsList);
  }

  function loadRecentWatchedFilms(teamName?: string) {
    return loadRecentWatchedFilmsBase(teamName || state.activeTeamName || 'club');
  }

  function recordWatchedFilmInHistory(item: any) {
    saveWatchedFilmInHistory(state.activeTeamName || 'club', item);
  }

  function removeWatchedFilmFromHistory(item: any) {
    return removeWatchedFilmFromHistoryBase(state.activeTeamName || 'club', item);
  }

  function getActiveUserIdentity() {
    const u = state.currentUser;
    const email = String((u && u.email) || '').trim().toLowerCase();
    const name = String((u && u.displayName) || (email ? email.split('@')[0] : 'Player')).trim();
    return { email, name, role: state.currentUserRole || 'Player' };
  }

  function openVideoItemInModal(item: any, options?: any) {
    openVideoModalViewer(item, {
      ...(options || {}),
      enforceFirstWatchNoScrub: state.currentUserRole === 'Player',
      onRecordHistory: recordWatchedFilmInHistory,
      getVideoWatchStatus: targetItem => {
        const { email } = getActiveUserIdentity();
        const mine = hasUserWatchedVideo(state.clubEngagement, targetItem, email);
        const clubSum = getVideoWatchSummary(state.clubEngagement, targetItem);
        return {
          watched: mine.watched,
          watchCount: mine.watchCount,
          totalClubWatches: clubSum.totalWatches
        };
      },
      onVideoCompleted: (targetItem, method) => {
        const { email, name, role } = getActiveUserIdentity();
        if (!email) return;
        const res = recordVideoWatchedFullyForUser(state.clubEngagement, {
          item: targetItem,
          email,
          name,
          role,
          method
        });
        state.clubEngagement = res.store; void deps.persistCurrentTeamState();
        notifyPlayerVideoWatched({ role, email, displayName: name, teamName: state.activeTeamName || '', targetItem, method, watchCount: res.watchCount, rosterPlayers: state.rosterPlayers, userAccessRegistry: state.userAccessRegistry, publishActivityNotification: deps.publishActivityNotification });
        renderVideoLibrary(); if (isSessionBuilderModalOpen()) renderSessionParts();
        showToast((method === 'manual' ? 'Marked watched: ' : 'Completed video: ') + (targetItem.title || 'Training Video') + ' (' + res.watchCount + '×)');
      }
    });
  }

  function openDrillVideoInModal(item: any, options?: any) {
    openDrillVideoInModalController(item, options, openVideoItemInModal);
  }

  function openCreatorDrillsPage(creatorName: string, creatorUrl = '') {
    openCreatorDrillsPageController(creatorName, creatorUrl, {
      setCreatorFilter: filter => {
        state.activeDrillCreatorFilter = filter;
      },
      setDrillVisibleLimit: limit => {
        state.drillVisibleLimit = limit;
      },
      teardownActiveVimeoPlayer,
      closeInBuilderDrillDrawer,
      switchTab: tabKey => deps.switchTab(tabKey)
    });
  }

  const drillEditorController = createDrillEditorController({
    getIsClubAdmin: () => state.isClubAdmin,
    getCurrentUserRole: () => state.currentUserRole,
    getCurrentUserEmail: () => String((state.currentUser && state.currentUser.email) || '').trim().toLowerCase(),
    getActiveTeamName: () => state.activeTeamName,
    getDrillLibrary: () => state.drillLibrary,
    rememberRecentDrillTags,
    getRecentDrillTags: () => state.recentDrillTagsMemory,
    appendDrillToCurrentSession: (d, opts) => appendDrillToCurrentSession(d, opts),
    switchTab: tabKey => deps.switchTab(tabKey),
    markHeadCoachDrillWritePending: () => {
      state.hasPendingHeadCoachDrillWrite = true;
    },
    persistCurrentTeamState: opts => deps.persistCurrentTeamState(opts),
    publishActivityNotification: deps.publishActivityNotification,
    renderDrillLibrary,
    renderInBuilderDrillDrawerList,
    updateWorkspaceBadges: () => deps.updateWorkspaceBadges(),
    showToast
  });

  function openAdminDrillMetadataModal(drillItem: any = null) {
    drillEditorController.openAdminDrillMetadataModal(drillItem);
  }

  function appendDrillToCurrentSession(d: any, options: Record<string, any> = {}) {
    if (d) {
      const targetPhase = resolvePartPhaseKey({ type: (d.category || 'technical').toLowerCase(), title: d.title });
      if (targetPhase !== 'attendance') {
        if (state.hiddenBuilderPhases.includes(targetPhase)) {
          state.hiddenBuilderPhases = state.hiddenBuilderPhases.filter(k => k !== targetPhase);
        }
        state.activeBuilderPhaseTab = targetPhase;
      }
    }
    return appendDrillToCurrentSessionTask(state.currentSessionParts, d, options, {
      markSessionDirty,
      renderSessionParts
    });
  }

  function computeRecommendedDrillsFromGameNotes() {
    return computeRecommendedDrillsFromSignals({
      liveHalftimeTalk: (document.getElementById('halftimeTalkInput') as HTMLTextAreaElement | null)?.value || '',
      livePostGameNotes: (document.getElementById('postGameNotesInput') as HTMLTextAreaElement | null)?.value || '',
      liveMatchNotes: state.gameMatchNotes,
      liveOpponent: (document.getElementById('gameOpponentInput') as HTMLInputElement | null)?.value || '',
      currentEditingGameId: state.currentEditingGameId,
      savedGames: state.savedGames,
      rosterPlayers: state.rosterPlayers,
      drillLibrary: state.drillLibrary
    });
  }

  function getDocThemeForMonth(monthKey: string) {
    if (!monthKey || !state.docCurriculumThemes || typeof state.docCurriculumThemes !== 'object') return null;
    const t = state.docCurriculumThemes[monthKey];
    return t && t.title ? t : null;
  }

  function getTeamSnapshotForCompliance(teamName: string) {
    if (!teamName) return null;
    if (teamName === state.activeTeamName) {
      return { sessions: state.savedSessions, games: state.savedGames, roster: state.rosterPlayers };
    }
    try {
      const localSnap = JSON.parse(localStorage.getItem('afc_team_state_' + teamName) || 'null');
      if (localSnap) return localSnap;
    } catch (e) {}
    if (state.latestCloudTeamSnapshots[teamName]) {
      return state.latestCloudTeamSnapshots[teamName];
    }
    return null;
  }

  function evaluateTeamDocCompliance(teamName: string, monthKey: string) {
    const theme = getDocThemeForMonth(monthKey);
    const snap = getTeamSnapshotForCompliance(teamName);
    const sessions = snap && Array.isArray(snap.sessions) ? snap.sessions : [];
    return evaluateTeamDocComplianceBase({ sessions, monthKey, theme });
  }

  function computeSquadRubricGaps() {
    return computeSquadRubricGapsBase(state.rosterPlayers);
  }

  function matchDrillsForPlayerRubricGaps(player: any) {
    return matchDrillsForPlayerRubricGapsBase(player, state.drillLibrary);
  }

  function openEnlargedDiagramModal(titleOrDrillObj: any, imgUrl?: string, coachingPoints?: string, extraMeta?: any) {
    openEnlargedDiagramModalView(titleOrDrillObj, imgUrl, coachingPoints, extraMeta);
  }

  function getBuilderPickerContext() {
    return {
      userLibraryAccess: state.userLibraryAccess,
      getCurrentSessionParts: () => state.currentSessionParts,
      setCurrentSessionParts: (nextParts: Record<string, any>[]) => {
        state.currentSessionParts = nextParts;
      },
      getDrillLibrary: () => state.drillLibrary,
      getVideoLibrary: () => state.videoLibrary,
      getDrawerSessionAddedCount: () => state.drawerSessionAddedCount,
      setDrawerSessionAddedCount: (count: number) => {
        state.drawerSessionAddedCount = count;
      },
      getDocThemeForMonth,
      computeRecommendedDrillsFromGameNotes,
      appendCoachingLineToPart,
      appendDrillToCurrentSession,
      openDrillVideoInModal,
      openVideoItemInModal,
      openEnlargedDiagramModal,
      markSessionDirty,
      renderSessionParts,
      onConnectGoogleDrive: connectAndSyncGoogleDrive,
      showToast
    };
  }

  function openInBuilderDrillDrawer(opts: Record<string, any> = {}) {
    openInBuilderDrillDrawerView(getBuilderPickerContext(), opts);
  }

  function closeInBuilderDrillDrawer() {
    const backdrop = document.getElementById('inBuilderDrillDrawerBackdrop');
    if (backdrop) backdrop.classList.remove('open');
  }

  function renderSessionDocThemeBanner() {
    renderSessionDocThemeBannerView(getBuilderPickerContext());
  }

  function renderSessionGameNotesBanner() {
    renderSessionGameNotesBannerView(getBuilderPickerContext());
  }

  function renderInBuilderDrillDrawerList() {
    renderInBuilderDrillDrawerListView(getBuilderPickerContext());
  }

  function openInBuilderVideoPickerModal(preferredPartIdx = -1) {
    openInBuilderVideoPickerModalView(getBuilderPickerContext(), preferredPartIdx);
  }

  function closeInBuilderVideoPickerModal() {
    const modal = document.getElementById('inBuilderVideoPickerModal');
    if (modal) modal.classList.remove('open');
  }

  function renderInBuilderVideoPickerList() {
    renderInBuilderVideoPickerListView(getBuilderPickerContext());
  }

  async function syncDrillsFromGoogleSheet() {
    const res = await syncDrillsFromGoogleSheetTask({
      drillsGoogleSheetId: state.drillsGoogleSheetId,
      isDrillsSyncInFlight: state.isDrillsSyncInFlight,
      setDrillsSyncInFlight: val => {
        state.isDrillsSyncInFlight = val;
      },
      getDrillLibrary: () => state.drillLibrary,
      setDrillLibrary: next => {
        state.drillLibrary = next;
      },
      persistCurrentTeamState: () => deps.persistCurrentTeamState(),
      renderDrillLibrary,
      renderInBuilderDrillDrawerList,
      renderSessionParts,
      updateWorkspaceBadges: () => deps.updateWorkspaceBadges(),
      publishActivityNotification: deps.publishActivityNotification
    });
    if (applyCachedMediaToDrillLibrary(state.drillLibrary)) {
      await deps.persistCurrentTeamState();
      renderDrillLibrary();
      renderInBuilderDrillDrawerList();
      renderSessionParts();
      deps.updateWorkspaceBadges();
    }
    return res;
  }

  function renderDrillLibrary() {
    renderDrillLibraryView({
      isClubAdmin: state.isClubAdmin,
      userLibraryAccess: state.userLibraryAccess,
      drillLibrary: state.drillLibrary,
      activeDrillCreatorFilter: state.activeDrillCreatorFilter,
      setActiveDrillCreatorFilter: val => {
        state.activeDrillCreatorFilter = val;
      },
      drillVisibleLimit: state.drillVisibleLimit,
      setDrillVisibleLimit: val => {
        state.drillVisibleLimit = val;
      },
      openAdminDrillMetadataModal,
      openDrillVideoInModal,
      appendDrillToCurrentSession,
      switchTab: tabKey => deps.switchTab(tabKey),
      persistCurrentTeamState: opts => deps.persistCurrentTeamState(opts),
      renderInBuilderDrillDrawerList,
      getCurrentUser: () => state.currentUser,
      getCurrentUserRole: () => state.currentUserRole,
      getActiveTeamName: () => state.activeTeamName,
      getClubEngagement: () => state.clubEngagement,
      setClubEngagement: next => {
        state.clubEngagement = next;
      },
      publishActivityNotification: deps.publishActivityNotification,
      updateWorkspaceBadges: () => deps.updateWorkspaceBadges(),
      openCustomConfirmModal,
      showToast
    });
  }

  async function syncDrillsFromGitHubRepo() {
    return syncDrillsFromGitHubRepoTask({
      drillLibrary: state.drillLibrary,
      persistCurrentTeamState: () => deps.persistCurrentTeamState(),
      renderDrillLibrary,
      renderInBuilderDrillDrawerList,
      updateWorkspaceBadges: () => deps.updateWorkspaceBadges()
    });
  }

  async function syncDrillsFromDriveFolder(folderUrlOrId?: string, accessToken?: string) {
    return syncDrillsFromDriveFolderTask({
      folderUrlOrId,
      accessToken,
      drillLibrary: state.drillLibrary,
      persistCurrentTeamState: () => deps.persistCurrentTeamState(),
      renderDrillLibrary,
      renderInBuilderDrillDrawerList,
      renderSessionParts,
      updateWorkspaceBadges: () => deps.updateWorkspaceBadges()
    });
  }

  async function syncLocalDrillMediaFiles() {
    return syncLocalDrillMediaFilesTask({
      drillLibrary: state.drillLibrary,
      persistCurrentTeamState: () => deps.persistCurrentTeamState(),
      renderDrillLibrary,
      renderInBuilderDrillDrawerList,
      renderSessionParts,
      updateWorkspaceBadges: () => deps.updateWorkspaceBadges()
    });
  }

  async function uploadDrillMediaFiles(fileList: File[] | FileList) {
    return uploadAndSyncDrillMediaTask(fileList, {
      drillLibrary: state.drillLibrary,
      persistCurrentTeamState: () => deps.persistCurrentTeamState(),
      renderDrillLibrary,
      renderInBuilderDrillDrawerList,
      renderSessionParts,
      updateWorkspaceBadges: () => deps.updateWorkspaceBadges()
    });
  }

  async function connectAndSyncGoogleDrive() {
    const authRes = await connectGoogleDriveAccount();
    if (!authRes.ok) {
      showToast(authRes.error || 'Could not connect Google Drive.');
      return;
    }
    const idx = await syncDrillsFromDriveFolder();
    void deps.persistCurrentTeamState({ immediate: true });
    renderDrillLibrary();
    renderInBuilderDrillDrawerList();
    renderSessionParts();
    if (typeof deps.refreshPlayerLearningSuiteIfOpen === 'function') {
      deps.refreshPlayerLearningSuiteIfOpen();
    }
    if (typeof deps.cacheOfflineSidelineAssets === 'function') {
      void deps.cacheOfflineSidelineAssets();
    }
    if (idx && idx.accessState === 'ok') {
      showToast('Google Drive connected — loaded ' + idx.files.length + ' GIFs.');
    } else if (idx && idx.accessState === 'private') {
      showToast(
        'Connected' +
          (authRes.email ? ' (' + authRes.email + ')' : '') +
          ', but that folder is not shared with this Google account.'
      );
    } else {
      showToast('Google Drive connected' + (authRes.email ? ' as ' + authRes.email : '') + '.');
    }
  }

  function mergeMigratedDrillsIntoDrillLibrary(videoEntries: any[]) {
    return mergeMigratedDrillsIntoDrillLibraryBase(videoEntries, state.drillLibrary);
  }

  function openVideoMetadataModal(vidItem: any) {
    openVideoMetadataModalView(vidItem, {
      persistCurrentTeamState: () => deps.persistCurrentTeamState(),
      renderVideoLibrary,
      renderInBuilderVideoPickerList,
      showToast
    });
  }

  async function syncVideosFromGoogleSheet() {
    return syncVideosFromGoogleSheetTask({
      getVideoLibrary: () => state.videoLibrary,
      setVideoLibrary: next => {
        state.videoLibrary = next;
      },
      isTechnicalVideoEntry,
      mergeMigratedDrillsIntoDrillLibrary,
      seedTechnicalVimeoDrills: SEED_TECHNICAL_VIMEO_DRILLS,
      persistCurrentTeamState: () => deps.persistCurrentTeamState(),
      renderVideoLibrary,
      renderDrillLibrary,
      renderInBuilderDrillDrawerList,
      renderInBuilderVideoPickerList,
      updateWorkspaceBadges: () => deps.updateWorkspaceBadges(),
      publishActivityNotification: deps.publishActivityNotification
    });
  }

  function renderVideoLibrary() {
    const canAccessDrills =
      state.isClubAdmin ||
      state.currentUserRole === 'Head Coach' ||
      state.currentUserRole === 'Assistant Coach' ||
      (state.currentUserRole === 'Team Manager' && Boolean(state.userLibraryAccess?.drills));
    const drillsCount = (Array.isArray(state.drillLibrary) ? state.drillLibrary : []).filter(hasVisibleDrillContent).length;
    renderFilmWorkspaceView({
      activeTeamName: state.activeTeamName, userTeams: state.userTeams, currentUser: state.currentUser,
      currentUserRole: state.currentUserRole, rosterPlayers: state.rosterPlayers, teamFilmLinks: state.teamFilmLinks,
      userAccessRegistry: state.userAccessRegistry, publishActivityNotification: deps.publishActivityNotification,
      deletedTeamFilmIds: state.deletedTeamFilmIds, activeFilmSubTab: state.activeFilmSubTab,
      setActiveFilmSubTab: tab => { state.activeFilmSubTab = tab; saveLastFilmSubTab(tab); },
      canAccessDrills, drillsCount,
      onSubTabChanged: tab => {
        if (tab === 'drills' && canAccessDrills) {
          renderDrillLibrary();
          void syncLocalDrillMediaFiles();
          void syncDrillsFromDriveFolder();
          void syncDrillsFromGoogleSheet();
        }
        updateStickyActionBar();
      },
      userLibraryAccess: state.userLibraryAccess, videoLibrary: state.videoLibrary, drillLibrary: state.drillLibrary,
      videoVisibleLimit: state.videoVisibleLimit, setVideoVisibleLimit: val => { state.videoVisibleLimit = val; },
      onSelectTeam: teamName => { if (teamName && deps.loadTeamStateFromStorage) deps.loadTeamStateFromStorage(teamName); },
      onMoveLinkToTeam: async (movedLink: TeamFilmLinkRecord, targetTeamName: string, fromTeamName: string) => {
        if (!targetTeamName || targetTeamName === fromTeamName) return;
        const now = Date.now();
        // 1. Tombstone & remove from the source team
        state.deletedTeamFilmIds[movedLink.id] = now;
        const srcIdx = state.teamFilmLinks.findIndex(l => l && l.id === movedLink.id);
        if (srcIdx >= 0) state.teamFilmLinks.splice(srcIdx, 1);

        // 2. Load target team snapshot from localStorage or cloud cache
        let targetSnap: Record<string, any> | null = null;
        try {
          const raw = JSON.parse(localStorage.getItem('afc_team_state_' + targetTeamName) || 'null');
          if (raw && typeof raw === 'object') targetSnap = fastClone(raw);
        } catch {
          targetSnap = null;
        }
        if (!targetSnap && state.latestCloudTeamSnapshots[targetTeamName]) {
          targetSnap = fastClone(state.latestCloudTeamSnapshots[targetTeamName]);
        }
        const nextSnap: Record<string, any> = targetSnap || {
          teamName: targetTeamName,
          teamSlug: getTeamDocSlug(targetTeamName),
          sessions: [],
          games: [],
          roster: [],
          gameRoster: [],
          teamFilmLinks: [],
          deletedSessionIds: {},
          deletedGameIds: {},
          deletedPlayerIds: {},
          deletedTeamFilmIds: {},
          updatedAt: now
        };
        const targetDeletedFilms = normalizeTombstoneMap(nextSnap.deletedTeamFilmIds);
        delete targetDeletedFilms[movedLink.id];
        const existingLinks = Array.isArray(nextSnap.teamFilmLinks)
          ? nextSnap.teamFilmLinks.filter((l: any) => l && l.id !== movedLink.id)
          : [];
        const targetEntry: TeamFilmLinkRecord = { ...movedLink, teamName: targetTeamName, updatedAt: now };
        nextSnap.teamName = targetTeamName;
        nextSnap.teamSlug = getTeamDocSlug(targetTeamName);
        nextSnap.teamFilmLinks = [targetEntry, ...existingLinks];
        nextSnap.deletedTeamFilmIds = targetDeletedFilms;
        nextSnap.updatedAt = now;

        deps.saveTeamSnapshotLocally?.(targetTeamName, nextSnap);
        state.latestCloudTeamSnapshots[targetTeamName] = fastClone(nextSnap);

        await deps.persistCurrentTeamState({ immediate: true });
        if (deps.writeMergedTeamSnapshotToCloud) {
          await deps.writeMergedTeamSnapshotToCloud(targetTeamName, nextSnap);
        }
        renderVideoLibrary();
        showToast('Moved "' + (movedLink.title || 'Review Link') + '" to ' + targetTeamName);
      },
      onPersistTeamState: () => deps.persistCurrentTeamState({ immediate: true }),
      onRefreshFilmTab: () => renderVideoLibrary(),
      openVideoItemInModal,
      openVideoMetadataModal,
      openSendVideoToPlayerModal: vidItem =>
        openSendLibraryVideoToPlayerModal(vidItem, {
          activeTeamName: state.activeTeamName, userTeams: state.userTeams, currentUser: state.currentUser,
          rosterPlayers: state.rosterPlayers as any[], teamFilmLinks: state.teamFilmLinks,
          userAccessRegistry: state.userAccessRegistry, cloudSnapshots: state.latestCloudTeamSnapshots,
          saveTeamSnapshotLocally: deps.saveTeamSnapshotLocally,
          writeMergedTeamSnapshotToCloud: deps.writeMergedTeamSnapshotToCloud,
          publishActivityNotification: deps.publishActivityNotification,
          onPersistTeamState: () => deps.persistCurrentTeamState({ immediate: true }),
          onRefreshFilmTab: () => renderVideoLibrary(), showToast
        }),
      openCustomConfirmModal,
      copyTextToClipboard,
      showToast,
      getVideoWatchCardStatus: vid => {
        const { email } = getActiveUserIdentity();
        const mine = hasUserWatchedVideo(state.clubEngagement, vid, email);
        const sum = getVideoWatchSummary(state.clubEngagement, vid);
        return { userWatched: mine.watched, userCount: mine.watchCount, totalWatches: sum.totalWatches, uniqueWatchers: sum.uniqueWatchers };
      }
    });
  }

  function getScrimmagePoolPlayers(part: any) {
    return getScrimmagePoolPlayersBase(part, state.rosterPlayers);
  }

  function buildDefaultScrimmageSlots(formationName: string, sideKey: string, assignedNames: string[], part: any) {
    return buildDefaultScrimmageSlotsBase(formationName, sideKey as 'navy' | 'white', assignedNames, part, state.rosterPlayers);
  }

  function buildStandard5PartTemplate() {
    return buildStandard5PartTemplateBase(state.rosterPlayers);
  }

  const isSavedRoScrimmageUnlockable = () =>
    Boolean(
      state.currentUserRole !== 'Player' &&
        state.isSessionReadOnlyView &&
        state.currentEditingSessionId &&
        state.savedSessions.some(s => s.id === state.currentEditingSessionId)
    );

  const toggleScrimmageEditMode = (unlocked: boolean) => {
    state.scrimmageEditUnlocked = Boolean(unlocked);
    if (!unlocked) {
      state.selectedScrimmageBenchPlayer = null;
      state.selectedScrimmageBenchPartIdx = -1;
    }
    updateEditingSessionUI();
    updateStickyActionBar();
    renderSessionParts();
  };

  function getSessionPartsEditorContext() {
    return {
      activeTeamName: state.activeTeamName,
      currentUserRole: state.currentUserRole,
      userTeams: state.userTeams,
      rosterPlayers: state.rosterPlayers,
      getCurrentSessionParts: () => state.currentSessionParts,
      getFilmDedupeKey,
      loadRecentWatchedFilms,
      removeWatchedFilmFromHistory,
      openInBuilderVideoPickerModal,
      openVideoItemInModal,
      markSessionDirty,
      renderSessionParts,
      showToast,
      getSelectedBenchPlayer: () => state.selectedScrimmageBenchPlayer,
      setSelectedBenchPlayer: (name: string | null) => { state.selectedScrimmageBenchPlayer = name; },
      getSelectedBenchPartIdx: () => state.selectedScrimmageBenchPartIdx,
      setSelectedBenchPartIdx: (idx: number) => { state.selectedScrimmageBenchPartIdx = idx; },
      openTrialPlayerModal: (partIdx: number) => (window as any).openTrialPlayerModal?.(partIdx),
      openClubCallUpModal: (mode: string, partIdx: number) => (window as any).openClubCallUpModal?.(mode, partIdx),
      syncMasterRosterToGameDay: (opts?: Record<string, any>) => deps.syncMasterRosterToGameDay(opts),
      persistCurrentTeamState: (opts?: { immediate?: boolean }) => deps.persistCurrentTeamState(opts),
      renderRoster: () => deps.renderRoster(),
      renderGameRoster: () => deps.renderGameRoster(),
      renderGamePitch: () => deps.renderGamePitch(),
      isSessionReadOnlyView: state.isSessionReadOnlyView,
      scrimmageEditUnlocked: state.scrimmageEditUnlocked,
      onToggleScrimmageEditMode: toggleScrimmageEditMode,
      onSaveScrimmageLineupOnly: saveScrimmageLineupOnly,
      openLargeScrimmageField: (partIdx: number, side: 'navy' | 'white') => {
        largeFieldController.openLargeFieldModal({ mode: 'scrimmage', partIdx, side });
      },
      currentEditingSessionId: state.currentEditingSessionId,
      savedSessions: state.savedSessions,
      getActiveBuilderPhaseTab: () => state.activeBuilderPhaseTab,
      setActiveBuilderPhaseTab: (tab: string) => { state.activeBuilderPhaseTab = tab; },
      getHiddenBuilderPhases: () => state.hiddenBuilderPhases,
      setHiddenBuilderPhases: (phases: MovableBuilderPhaseKey[]) => { state.hiddenBuilderPhases = Array.isArray(phases) ? phases : []; },
      getBuilderTabOrder: () => state.builderTabOrder,
      setBuilderTabOrder: (order: string[]) => { state.builderTabOrder = Array.isArray(order) ? order : []; },
      getAssignableCoaches: () => resolveAssignableCoachesForSession(state),
      onAddPartFromPlusMenu: (partType: string) => {
        if (state.isSessionReadOnlyView) state.isSessionReadOnlyView = false;
        addSessionPartToBuilderTask(partType, { fromPlusMenu: true }, {
          getCurrentSessionParts: () => state.currentSessionParts,
          getHiddenBuilderPhases: () => state.hiddenBuilderPhases,
          setHiddenBuilderPhases: phases => { state.hiddenBuilderPhases = Array.isArray(phases) ? phases : []; },
          getBuilderTabOrder: () => state.builderTabOrder,
          setBuilderTabOrder: order => { state.builderTabOrder = Array.isArray(order) ? order : []; },
          setActiveBuilderPhaseTab: tab => { state.activeBuilderPhaseTab = tab; },
          buildDefaultScrimmageSlots,
          markSessionDirty,
          updateEditingSessionUI,
          renderSessionParts,
          showToast
        });
      },
      updateEditingSessionUI,
      buildDefaultScrimmageSlots,
      getDraggedPartIdx: () => state.draggedSessionPartIdx,
      setDraggedPartIdx: (idx: number | null) => {
        state.draggedSessionPartIdx = idx;
      },
      renderSessionGameNotesBanner,
      openInBuilderDrillDrawer,
      openDrillVideoInModal,
      openEnlargedDiagramModal,
      onSelectPlayerTeam: (teamName: string) => {
        if (teamName && deps.loadTeamStateFromStorage) {
          deps.loadTeamStateFromStorage(teamName);
          const pick = [...state.savedSessions].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0];
          if (pick && deps.loadSessionIntoBuilder) deps.loadSessionIntoBuilder(pick);
        }
      },
      onSelectPlayerSessionId: (sessId: string) => {
        const found = state.savedSessions.find(s => s && s.id === sessId);
        if (found && deps.loadSessionIntoBuilder) deps.loadSessionIntoBuilder(found);
      },
      isCurrentSessionReviewed: (sessId: string | null) => {
        const { email } = getActiveUserIdentity();
        return hasUserReviewedSession(state.clubEngagement, sessId, email);
      },
      onTogglePlayerSessionReview: (sessId: string) => {
        const { email, name, role } = getActiveUserIdentity();
        if (!email || !sessId) return;
        const res = toggleSessionReviewedForUser(state.clubEngagement, {
          sessionId: sessId,
          teamName: state.activeTeamName,
          email,
          name,
          role
        });
        state.clubEngagement = res.store;
        void deps.persistCurrentTeamState();
        renderSessionParts();
        showToast(res.reviewed ? 'Marked session plan reviewed!' : 'Removed session review mark.');
      },
      getSessionReviewSummary: (sessId: string | null) => getSessionReviewSummary(state.clubEngagement, sessId),
      getVideoWatchSummaryForItem: (item: Record<string, any>) => {
        const s = getVideoWatchSummary(state.clubEngagement, item);
        return { totalWatches: s.totalWatches, uniqueWatchers: s.uniqueWatchers };
      },
      drillLibrary: state.drillLibrary,
      getClubEngagement: () => state.clubEngagement,
      setClubEngagement: (next: ClubEngagementStore) => {
        state.clubEngagement = next;
      },
      getCurrentUser: () => state.currentUser,
      publishActivityNotification: deps.publishActivityNotification
    };
  }

  async function saveScrimmageLineupOnly() {
    if (!state.activeTeamName) {
      showToast('Join a team first to save scrimmage lineups.');
      return;
    }
    const savedSess = state.currentEditingSessionId
      ? state.savedSessions.find(s => s && s.id === state.currentEditingSessionId)
      : null;
    if (!savedSess) {
      showToast('Open a saved session first to update its scrimmage lineup.');
      return;
    }
    const existingParts: any[] = Array.isArray(savedSess.parts) ? savedSess.parts : [];
    const curParts: any[] = Array.isArray(state.currentSessionParts) ? state.currentSessionParts : [];
    curParts.forEach((curPart, curIdx) => {
      if (!curPart) return;
      const isScrim = String(curPart.type || '').toLowerCase() === 'scrimmage';
      if (!isScrim) return;
      let target = existingParts.find(p => p && curPart.id && p.id === curPart.id);
      if (!target && existingParts[curIdx]) target = existingParts[curIdx];
      if (!target) return;
      target.title = curPart.title;
      target.duration = curPart.duration;
      target.coachingPoints = curPart.coachingPoints;
      target.notes = curPart.notes;
      target.scrimmageGuests = JSON.parse(JSON.stringify(curPart.scrimmageGuests || []));
      target.scrimmageNavy = JSON.parse(JSON.stringify(curPart.scrimmageNavy || []));
      target.scrimmageWhite = JSON.parse(JSON.stringify(curPart.scrimmageWhite || []));
      target.scrimmageNavyColor = curPart.scrimmageNavyColor || 'navy';
      target.scrimmageWhiteColor = curPart.scrimmageWhiteColor || 'white';
      target.scrimmageNavyFormation = curPart.scrimmageNavyFormation || '4-4-2 Flat';
      target.scrimmageWhiteFormation = curPart.scrimmageWhiteFormation || '4-4-2 Diamond';
      target.scrimmageNavySlots = JSON.parse(JSON.stringify(curPart.scrimmageNavySlots || []));
      target.scrimmageWhiteSlots = JSON.parse(JSON.stringify(curPart.scrimmageWhiteSlots || []));
    });
    const nowTs = Date.now();
    savedSess.updatedAt = nowTs;
    state.loadedEditingSessionUpdatedAt = nowTs;
    state.scrimmageEditUnlocked = false;
    state.hasUnsavedSessionChanges = false;
    state.selectedScrimmageBenchPlayer = null;
    state.selectedScrimmageBenchPartIdx = -1;
    await deps.persistCurrentTeamState({ immediate: true });
    updateEditingSessionUI();
    updateStickyActionBar();
    renderSessionParts();
    showToast('Saved scrimmage lineup for "' + (savedSess.title || 'Session') + '"!');
  }

  const largeFieldController = createLargeFieldModalController({
    getActiveTeamName: () => state.activeTeamName,
    getRosterPlayers: () => state.rosterPlayers,
    getCurrentSessionParts: () => state.currentSessionParts,
    getSelectedBenchPlayer: () => state.selectedScrimmageBenchPlayer,
    setSelectedBenchPlayer: name => {
      state.selectedScrimmageBenchPlayer = name;
    },
    getSelectedBenchPartIdx: () => state.selectedScrimmageBenchPartIdx,
    setSelectedBenchPartIdx: idx => {
      state.selectedScrimmageBenchPartIdx = idx;
    },
    isScrimmageReadOnly: () => state.currentUserRole === 'Player',
    canUnlockScrimmageEdit: () => false,
    onToggleScrimmageEditMode: toggleScrimmageEditMode,
    isScrimmageLineupSaveOnlyMode: () => isSavedRoScrimmageUnlockable(),
    onSaveScrimmageLineupOnly: saveScrimmageLineupOnly,
    markSessionDirty,
    renderSessionParts,
    renderRoster: () => deps.renderRoster(),
    renderGameRoster: () => deps.renderGameRoster(),
    renderGamePitch: () => deps.renderGamePitch(),
    syncMasterRosterToGameDay: (opts?: Record<string, any>) => deps.syncMasterRosterToGameDay(opts),
    persistCurrentTeamState: (opts?: { immediate?: boolean }) => deps.persistCurrentTeamState(opts),
    openTrialPlayerModal: (partIdx: number) => {
      if (typeof (window as any).openTrialPlayerModal === 'function') {
        (window as any).openTrialPlayerModal(partIdx);
      }
    },
    openClubCallUpModal: (mode: string, partIdx: number) => {
      if (typeof (window as any).openClubCallUpModal === 'function') {
        (window as any).openClubCallUpModal(mode, partIdx);
      }
    },
    getActiveHalf: () => state.activeHalf,
    setActiveHalf: half => {
      state.activeHalf = half;
    },
    getGameLineups: () => state.gameLineups,
    getGameRosterPlayers: () => state.gameRosterPlayers,
    getIncludeTrainOnlyInGame: () => state.includeTrainOnlyInGame,
    getOpponentFormation: () => state.opponentFormation,
    getShowOpponentOverlay: () => state.showOpponentOverlay,
    setShowOpponentOverlay: show => {
      state.showOpponentOverlay = show;
    },
    markGameDirty: (dirty: boolean) => {
      if (typeof deps.markGameDirty === 'function') deps.markGameDirty(dirty);
      else state.hasUnsavedGameChanges = Boolean(dirty);
    },
    ...createWholeScreenGamedayBridge(state, deps.markGameDirty, showToast),
    openCustomPromptModal,
    showToast
  });

  function appendCoachingLineToPart(partIdx: number, lineText: string) {
    return appendCoachingLineToPartTask(partIdx, lineText, getSessionPartsEditorContext());
  }

  function renderSessionParts() {
    renderSessionPartsView(getSessionPartsEditorContext());
    largeFieldController.refreshIfOpen();
  }

  return {
    teardownActiveVimeoPlayer,
    syncLiveSessionAttendanceSnapshot,
    hideSessionCloudConflictBanner,
    showSessionCloudConflictBanner,
    updateEditingSessionUI,
    updateStickyActionBar,
    markSessionDirty,
    rememberRecentDrillTags,
    openVideoItemInModal,
    openDrillVideoInModal,
    openCreatorDrillsPage,
    drillEditorController,
    openAdminDrillMetadataModal,
    appendDrillToCurrentSession,
    getDocThemeForMonth,
    getTeamSnapshotForCompliance,
    evaluateTeamDocCompliance,
    computeSquadRubricGaps,
    matchDrillsForPlayerRubricGaps,
    openInBuilderDrillDrawer,
    closeInBuilderDrillDrawer,
    renderSessionDocThemeBanner,
    renderSessionGameNotesBanner,
    renderInBuilderDrillDrawerList,
    openInBuilderVideoPickerModal,
    closeInBuilderVideoPickerModal,
    renderInBuilderVideoPickerList,
    syncDrillsFromGoogleSheet,
    renderDrillLibrary,
    syncDrillsFromDriveFolder,
    syncLocalDrillMediaFiles,
    uploadDrillMediaFiles,
    connectAndSyncGoogleDrive,
    syncDrillsFromGitHubRepo,
    syncVideosFromGoogleSheet,
    renderVideoLibrary,
    getScrimmagePoolPlayers,
    buildDefaultScrimmageSlots,
    buildStandard5PartTemplate,
    appendCoachingLineToPart,
    renderSessionParts,
    openLargeFieldModal: (opts: LargeFieldOpenOptions) => largeFieldController.openLargeFieldModal(opts),
    closeLargeFieldModal: () => largeFieldController.closeLargeFieldModal(),
    refreshLargeFieldModal: () => largeFieldController.refreshIfOpen()
  };
}
