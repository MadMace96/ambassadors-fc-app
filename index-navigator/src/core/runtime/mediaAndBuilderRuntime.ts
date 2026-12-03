import {
  appendRecentDrillTagsMemory,
  computeRecommendedDrillsFromSignals,
  computeSquadRubricGaps as computeSquadRubricGapsBase,
  createDrillEditorController,
  evaluateTeamDocCompliance as evaluateTeamDocComplianceBase,
  matchDrillsForPlayerRubricGaps as matchDrillsForPlayerRubricGapsBase,
  openCreatorDrillsPageController,
  openDrillVideoInModalController,
  openEnlargedDiagramModalView,
  renderDrillLibraryView,
  syncDrillsFromGitHubRepoTask,
  syncDrillsFromGoogleSheetTask
} from '../../features/drills/index.ts';
import {
  appendCoachingLineToPartTask,
  buildDefaultScrimmageSlots as buildDefaultScrimmageSlotsBase,
  buildStandard5PartTemplate as buildStandard5PartTemplateBase,
  getScrimmagePoolPlayers as getScrimmagePoolPlayersBase,
  hideSessionCloudConflictBannerView,
  openInBuilderDrillDrawerView,
  openInBuilderVideoPickerModalView,
  renderInBuilderDrillDrawerListView,
  renderInBuilderVideoPickerListView,
  renderSessionDocThemeBannerView,
  renderSessionGameNotesBannerView,
  renderSessionPartsView,
  showSessionCloudConflictBannerView,
  syncLiveSessionAttendanceSnapshotTask,
  updateEditingSessionUIView,
  updateStickyActionBarView
} from '../../features/session-builder/index.ts';
import { appendDrillToCurrentSessionTask } from '../../features/session-builder/sessionPartActions.ts';
import {
  getFilmDedupeKey,
  isTechnicalVideoEntry,
  loadRecentWatchedFilms as loadRecentWatchedFilmsBase,
  mergeMigratedDrillsIntoDrillLibrary as mergeMigratedDrillsIntoDrillLibraryBase,
  openVideoMetadataModalView,
  openVideoModalViewer,
  removeWatchedFilmFromHistory as removeWatchedFilmFromHistoryBase,
  renderVideoLibraryView,
  saveWatchedFilmInHistory,
  SEED_TECHNICAL_VIMEO_DRILLS,
  syncVideosFromGoogleSheetTask,
  teardownActiveVimeoPlayer
} from '../../features/videos/index.ts';
import type { AppState } from '../appState.ts';
import { showToast } from '../uiFeedback.ts';

export interface MediaAndBuilderRuntimeDeps {
  persistCurrentTeamState: (options?: { immediate?: boolean }) => Promise<void>;
  updateWorkspaceBadges: () => void;
  switchTab: (tabKey: string) => void;
  recordEventAttendanceSnapshot: (eventMeta: any) => any;
  syncMasterRosterToGameDay: (options?: Record<string, any>) => void;
  renderRoster: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
}

export function createMediaAndBuilderRuntime(state: AppState, deps: MediaAndBuilderRuntimeDeps) {
  function getSessionStatusUiContext() {
    return {
      currentUser: state.currentUser,
      userTeams: state.userTeams,
      activeTabKey: state.activeTabKey,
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

  function openVideoItemInModal(item: any, options?: any) {
    openVideoModalViewer(item, {
      ...(options || {}),
      onRecordHistory: recordWatchedFilmInHistory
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
    getDrillLibrary: () => state.drillLibrary,
    rememberRecentDrillTags,
    getRecentDrillTags: () => state.recentDrillTagsMemory,
    persistCurrentTeamState: opts => deps.persistCurrentTeamState(opts),
    renderDrillLibrary,
    renderInBuilderDrillDrawerList,
    updateWorkspaceBadges: () => deps.updateWorkspaceBadges(),
    showToast
  });

  function openAdminDrillMetadataModal(drillItem: any = null) {
    drillEditorController.openAdminDrillMetadataModal(drillItem);
  }

  function appendDrillToCurrentSession(d: any, options: Record<string, any> = {}) {
    return appendDrillToCurrentSessionTask(state.currentSessionParts, d, options, {
      markSessionDirty,
      renderSessionParts
    });
  }

  function computeRecommendedDrillsFromGameNotes() {
    return computeRecommendedDrillsFromSignals({
      liveHalftimeTalk: (document.getElementById('halftimeTalkInput') as HTMLTextAreaElement | null)?.value || '',
      livePostGameNotes: (document.getElementById('postGameNotesInput') as HTMLTextAreaElement | null)?.value || '',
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
    return syncDrillsFromGoogleSheetTask({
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
      updateWorkspaceBadges: () => deps.updateWorkspaceBadges()
    });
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
      updateWorkspaceBadges: () => deps.updateWorkspaceBadges()
    });
  }

  function renderVideoLibrary() {
    renderVideoLibraryView({
      userLibraryAccess: state.userLibraryAccess,
      videoLibrary: state.videoLibrary,
      videoVisibleLimit: state.videoVisibleLimit,
      setVideoVisibleLimit: val => {
        state.videoVisibleLimit = val;
      },
      openVideoItemInModal,
      openVideoMetadataModal
    });
  }

  function getScrimmagePoolPlayers(part: any) {
    return getScrimmagePoolPlayersBase(part, state.rosterPlayers);
  }

  function buildDefaultScrimmageSlots(formationName: string, sideKey: string, assignedNames: string[], part: any) {
    return buildDefaultScrimmageSlotsBase(
      formationName,
      sideKey as 'navy' | 'white',
      assignedNames,
      part,
      state.rosterPlayers
    );
  }

  function buildStandard5PartTemplate() {
    return buildStandard5PartTemplateBase(state.rosterPlayers);
  }

  function getSessionPartsEditorContext() {
    return {
      activeTeamName: state.activeTeamName,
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
      setSelectedBenchPlayer: (name: string | null) => {
        state.selectedScrimmageBenchPlayer = name;
      },
      getSelectedBenchPartIdx: () => state.selectedScrimmageBenchPartIdx,
      setSelectedBenchPartIdx: (idx: number) => {
        state.selectedScrimmageBenchPartIdx = idx;
      },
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
      syncMasterRosterToGameDay: (opts?: Record<string, any>) => deps.syncMasterRosterToGameDay(opts),
      persistCurrentTeamState: (opts?: { immediate?: boolean }) => deps.persistCurrentTeamState(opts),
      renderRoster: () => deps.renderRoster(),
      renderGameRoster: () => deps.renderGameRoster(),
      renderGamePitch: () => deps.renderGamePitch(),
      isSessionReadOnlyView: state.isSessionReadOnlyView,
      currentEditingSessionId: state.currentEditingSessionId,
      savedSessions: state.savedSessions,
      getDraggedPartIdx: () => state.draggedSessionPartIdx,
      setDraggedPartIdx: (idx: number | null) => {
        state.draggedSessionPartIdx = idx;
      },
      renderSessionGameNotesBanner,
      openInBuilderDrillDrawer,
      openDrillVideoInModal,
      openEnlargedDiagramModal
    };
  }

  function appendCoachingLineToPart(partIdx: number, lineText: string) {
    return appendCoachingLineToPartTask(partIdx, lineText, getSessionPartsEditorContext());
  }

  function renderSessionParts() {
    renderSessionPartsView(getSessionPartsEditorContext());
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
    syncDrillsFromGitHubRepo,
    syncVideosFromGoogleSheet,
    renderVideoLibrary,
    getScrimmagePoolPlayers,
    buildDefaultScrimmageSlots,
    buildStandard5PartTemplate,
    appendCoachingLineToPart,
    renderSessionParts
  };
}
