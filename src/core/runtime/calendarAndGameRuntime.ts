import {
  closeCalendarAddEventModalView,
  closeDeleteCalendarEventModalView,
  duplicateSessionIntoBuilder,
  executeDeleteCalendarEventTask,
  getCalendarTeamAccent as getCalendarTeamAccentBase,
  getCalendarVisibleTeamsList,
  getShortCalendarTeamTag,
  loadGameIntoPlannerView,
  loadSessionIntoBuilderView,
  openCalendarAddEventModalView,
  openDeleteCalendarEventModalView,
  renderCalendarView,
  resetSeriesDeleteArmStateView,
  saveCalendarEventsBatchToTeamTask,
  saveCalendarEventToTeamTask,
  saveCalendarHiddenTeams as saveCalendarHiddenTeamsBase,
  toggleTeamCalendarVisibilityTask
} from '../../features/calendar/index.ts';
import {
  computeLiveMatchPlayerMinutes,
  formatClockSeconds, createMatchNotesActions, openCurrentMatchSummary, recordLiveSubEvent, rememberActiveGameIdForTeam,
  renderGamePitchView, renderGameRosterView, renderLivePlayerMinutesView, renderMatchStatTaggerView,
  renderSetPieceLabView, renderSubLogListView, resetGamePlannerToBlankTask, stopMatchClockTask,
  syncEndHalfButtonsView, syncLiveGameStatsForState, triggerEndActiveHalfForState,
  updateLivePlayerMinutesDom, updateMatchClockDisplayView, type LiveSubEventInput
} from '../../features/gameday/index.ts';
import {
  DEFAULT_MOVABLE_PHASE_KEYS,
  isCustomPartTabKey,
  loadMovablePhaseOrder,
  resolvePartTabKey,
  type BuilderPhaseTabKey,
  type MovableBuilderPhaseKey
} from '../../features/session-builder/partsEditor.ts';
import type { AppState } from '../appState.ts';
import { getTeamDocSlug } from '../snapshotMerge.ts';
import { openCustomPromptModal, showToast } from '../uiFeedback.ts';

function sanitizeHiddenPhaseTabs(rawHidden: unknown, parts: any[] = []): MovableBuilderPhaseKey[] {
  if (!Array.isArray(rawHidden)) return [];
  const validSet = new Set<string>(DEFAULT_MOVABLE_PHASE_KEYS);
  const safeParts = Array.isArray(parts) ? parts.filter(p => p && typeof p === 'object') : [];
  const populatedPhases = new Set<string>(safeParts.map(p => resolvePartTabKey(p)));
  const out: MovableBuilderPhaseKey[] = [];
  rawHidden.forEach(item => {
    const k = String(item || '').trim() as MovableBuilderPhaseKey;
    if (validSet.has(k) && !populatedPhases.has(k) && !out.includes(k)) {
      out.push(k);
    }
  });
  return out;
}

function sanitizeSessionTabOrder(rawOrder: unknown, parts: any[] = []): string[] {
  const customKeys = new Set<string>();
  const safeParts = Array.isArray(parts) ? parts.filter(p => p && typeof p === 'object') : [];
  safeParts.forEach(p => {
    const tk = resolvePartTabKey(p);
    if (isCustomPartTabKey(tk)) customKeys.add(tk);
  });
  if (!Array.isArray(rawOrder) || rawOrder.length === 0) {
    if (customKeys.size === 0) return [];
    return [...Array.from(customKeys), ...loadMovablePhaseOrder()];
  }
  const builtInSet = new Set<string>(DEFAULT_MOVABLE_PHASE_KEYS);
  const seen = new Set<string>();
  const out: string[] = [];
  rawOrder.forEach(raw => {
    const k = String(raw || '').trim();
    if (!k || k === 'attendance' || seen.has(k)) return;
    if (builtInSet.has(k) || customKeys.has(k)) {
      seen.add(k);
      out.push(k);
    }
  });
  DEFAULT_MOVABLE_PHASE_KEYS.forEach(k => {
    if (!seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  });
  customKeys.forEach(k => {
    if (!seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  });
  return out;
}

export interface CalendarAndGameRuntimeDeps {
  updateStickyActionBar: () => void;
  persistCurrentTeamState: (options?: { immediate?: boolean }) => Promise<void>;
  updateWorkspaceBadges: () => void;
  saveTeamSnapshotLocally: (teamName: string, snapshot: Record<string, any>) => void;
  writeMergedTeamSnapshotToCloud: (teamName: string, localState: any, options?: any) => Promise<any>;
  getDocThemeForMonth: (monthKey: string) => any;
  evaluateTeamDocCompliance: (teamName: string, monthKey: string) => any;
  loadTeamStateFromStorage: (teamName: string) => void;
  renderSettingsPanel: () => void;
  renderSessionGameNotesBanner: () => void;
  renderSessionParts: () => void;
  renderRoster: () => void;
  hideSessionCloudConflictBanner: () => void;
  markSessionDirty: (isDirty: boolean) => void;
  switchTab: (tabKey: string) => void;
  populateTeamDropdowns: () => void;
  syncAllClubTeamsFromCloud?: () => Promise<void>;
  openLargeFieldModal?: (opts: { mode: 'scrimmage' | 'gameday'; partIdx?: number; side?: 'navy' | 'white' }) => void;
  refreshLargeFieldModal?: () => void;
  openPlayerLearningSuite?: (initialSession?: any) => void;
  recordEventAttendanceSnapshot?: (meta: any) => void;
}

export function createCalendarAndGameRuntime(state: AppState, deps: CalendarAndGameRuntimeDeps) {
  function saveCalendarHiddenTeams() {
    saveCalendarHiddenTeamsBase(state.calendarHiddenTeams);
  }

  function getCalendarVisibleTeams() {
    return getCalendarVisibleTeamsList(state.userTeams, state.activeTeamName, state.calendarHiddenTeams);
  }

  function toggleTeamCalendarVisibility(teamName: string, showOnCal = true) {
    const ok = toggleTeamCalendarVisibilityTask(
      teamName,
      Boolean(showOnCal),
      state.userTeams,
      state.activeTeamName,
      state.calendarHiddenTeams,
      next => {
        state.calendarHiddenTeams = next;
      },
      showToast
    );
    if (!ok) return false;
    state.dirtyTabTracker.markDirty('calendar');
    const nextVisible = getCalendarVisibleTeamsList(state.userTeams, state.activeTeamName, state.calendarHiddenTeams);
    if (!showOnCal && teamName === state.activeTeamName && nextVisible.length > 0) {
      deps.loadTeamStateFromStorage(nextVisible[0]);
    } else {
      deps.populateTeamDropdowns();
      if (showOnCal && !state.hydratedCloudTeams.has(teamName) && typeof deps.syncAllClubTeamsFromCloud === 'function') {
        deps
          .syncAllClubTeamsFromCloud()
          .then(() => {
            if (state.activeTabKey === 'calendar') renderCalendar();
          })
          .catch(() => {});
      }
    }
    return true;
  }

  function getCalendarTeamAccent(teamName: string) {
    return getCalendarTeamAccentBase(teamName, state.clubTeamsRegistry);
  }

  function markGameDirty(isDirty: boolean) {
    state.hasUnsavedGameChanges = Boolean(isDirty);
    const delGameBtn = document.getElementById('deleteCurrentGameBtn') as HTMLButtonElement | null;
    if (delGameBtn) {
      const isExistingGame = Boolean(
        state.currentEditingGameId && state.savedGames.some(g => g.id === state.currentEditingGameId)
      );
      const isReadOnly = typeof document !== 'undefined' && Boolean(document.body?.classList.contains('team-manager-gameday-readonly'));
      delGameBtn.style.display = isReadOnly ? 'none' : 'inline-flex';
      delGameBtn.setAttribute('data-unsaved', isExistingGame ? 'false' : 'true');
      delGameBtn.title = isExistingGame
        ? 'Delete this saved game from the Calendar'
        : 'No saved calendar game selected yet';
    }
    deps.updateStickyActionBar();
  }

  function getGameDayRendererContext() {
    return {
      activeHalf: state.activeHalf,
      gameLineups: state.gameLineups,
      gameRosterPlayers: state.gameRosterPlayers,
      opponentFormation: state.opponentFormation,
      showOpponentOverlay: state.showOpponentOverlay,
      activeSetPieceScenario: state.activeSetPieceScenario,
      gameSetPieces: state.gameSetPieces,
      includeTrainOnlyInGame: state.includeTrainOnlyInGame,
      onUpdateGameSetPieces: (next: any) => {
        state.gameSetPieces = next;
      },
      onUpdateOpponentFormation: (formation: string) => { state.opponentFormation = formation; },
      onLiveSubEvent: handleLiveSubEvent,
      getLiveMinutesSummary,
      gameMatchNotes: state.gameMatchNotes,
      onOpenMatchNote: (p: string, pos?: string) => notesActions.openNoteModal(p, pos),
      markGameDirty,
      persistCurrentTeamState: (opts?: { immediate?: boolean }) => deps.persistCurrentTeamState(opts),
      openCustomPromptModal,
      openLargeGamePitchModal: () => { if (typeof deps.openLargeFieldModal === 'function') deps.openLargeFieldModal({ mode: 'gameday' }); },
      onRenderMatchStatTagger: () => renderMatchStatTagger(),
      showToast
    };
  }
  const getLiveMinutesSummary = () => computeLiveMatchPlayerMinutes({
    gameLineups: state.gameLineups, subLogs: state.gameSubLogs, activeHalf: state.activeHalf,
    matchClockSeconds: state.matchClockSeconds, matchClockInitialSeconds: state.matchClockInitialSeconds,
    halfDurationsSeconds: state.gameHalfDurations,
    rosterNames: state.gameRosterPlayers.map(p => p?.name || '')
  });
  const handleLiveSubEvent = (ev: LiveSubEventInput) => {
    const res = recordLiveSubEvent({ subLogs: state.gameSubLogs, activeHalf: state.activeHalf, matchClockSeconds: state.matchClockSeconds, isClockRunning: Boolean(state.matchClockInterval), ...ev });
    if (res.logged) { renderSubLogList(); if (res.message) showToast(res.message); }
    return res.logged;
  };

  const syncLiveGameStatsToSavedGames = (opts?: { createIfMissing?: boolean; forceSave?: boolean; markClean?: boolean }) =>
    syncLiveGameStatsForState(state, { recordEventAttendanceSnapshot: deps.recordEventAttendanceSnapshot, markGameDirty }, opts);

  function renderMatchStatTagger() {
    renderMatchStatTaggerView({
      activeTeamName: state.activeTeamName,
      activeHalf: state.activeHalf,
      gameLineups: state.gameLineups,
      gameRosterPlayers: state.gameRosterPlayers,
      rosterPlayers: state.rosterPlayers,
      includeTrainOnlyInGame: state.includeTrainOnlyInGame,
      matchClockSeconds: state.matchClockSeconds,
      getMatchClockSeconds: () => state.matchClockSeconds,
      matchClockInitialSeconds: state.matchClockInitialSeconds,
      matchClockInterval: state.matchClockInterval,
      currentUser: state.currentUser,
      getGameMatchStatTags: () => state.gameMatchStatTags,
      setGameMatchStatTags: next => { state.gameMatchStatTags = next; },
      syncLiveGameStatsToSavedGames,
      markGameDirty,
      persistCurrentTeamState: opts => deps.persistCurrentTeamState(opts),
      renderRoster: () => deps.renderRoster(),
      showToast
    });
  }

  function renderSetPieceLab() { renderSetPieceLabView(getGameDayRendererContext()); }
  function renderGamePitch() {
    renderGamePitchView(getGameDayRendererContext());
    notesActions.renderMatchNotesFeed();
    if (typeof deps.refreshLargeFieldModal === 'function') deps.refreshLargeFieldModal();
  }
  function renderGameRoster() { renderGameRosterView(getGameDayRendererContext()); }
  function renderSubLogList() {
    renderSubLogListView({ getGameSubLogs: () => state.gameSubLogs, markGameDirty, onSubLogChanged: () => renderLivePlayerMinutesView(getLiveMinutesSummary()) });
  }
  function updateMatchClockDisplay() {
    updateMatchClockDisplayView(state.matchClockSeconds, state.matchClockInitialSeconds, state.matchClockInterval);
    syncEndHalfButtonsView(state.activeHalf, state.gameCompletedHalves);
    updateLivePlayerMinutesDom(getLiveMinutesSummary());
  }

  function stopMatchClock(reason?: 'paused' | 'completed' | 'reset') {
    const wasRunning = Boolean(state.matchClockInterval);
    stopMatchClockTask(() => state.matchClockInterval, iv => { state.matchClockInterval = iv; });
    if (!wasRunning && reason !== 'completed') return;
    const syncRes = syncLiveGameStatsToSavedGames({ createIfMissing: true, markClean: true });
    if (syncRes.saved) {
      void deps.persistCurrentTeamState({ immediate: true });
      renderCalendar();
      deps.renderRoster();
    }
    if (reason === 'completed') {
      const targetStr = formatClockSeconds(Math.max(1, state.matchClockInitialSeconds || 40 * 60));
      showToast(syncRes.saved ? 'Timer reached ' + targetStr + ' — match stats saved!' : 'Half / Match Timer reached ' + targetStr + '!');
    } else if (reason === 'paused' && syncRes.saved) {
      showToast('Timer paused — match stats saved!');
    }
  }

  const notesActions = createMatchNotesActions(state, {
    recordEventAttendanceSnapshot: deps.recordEventAttendanceSnapshot, markGameDirty, persistCurrentTeamState: opts => deps.persistCurrentTeamState(opts),
    updateMatchClockDisplay, renderSubLogList, renderGameRoster, renderGamePitch, renderCalendar, renderRoster: () => deps.renderRoster(), renderSessionGameNotesBanner: () => deps.renderSessionGameNotesBanner()
  });
  if (typeof window !== 'undefined') (window as any).__afcOpenMatchNote = (p: string, pos?: string) => notesActions.openNoteModal(p, pos);
  document.getElementById('openMatchNoteBtn')?.addEventListener('click', () => notesActions.openNoteModal(''));
  const endActiveHalf = () => triggerEndActiveHalfForState(state, {
    recordEventAttendanceSnapshot: deps.recordEventAttendanceSnapshot, markGameDirty, persistCurrentTeamState: opts => deps.persistCurrentTeamState(opts),
    updateMatchClockDisplay, renderSubLogList, renderGameRoster, renderGamePitch, renderCalendar, renderRoster: () => deps.renderRoster(), renderSessionGameNotesBanner: () => deps.renderSessionGameNotesBanner()
  });

  function resetGamePlannerToBlank() {
    rememberActiveGameIdForTeam(state.activeTeamName, null);
    resetGamePlannerToBlankTask({
      setCurrentEditingGameId: id => { state.currentEditingGameId = id; },
      setActiveHalf: half => { state.activeHalf = half; },
      setOpponentFormation: fmt => { state.opponentFormation = fmt; },
      setShowOpponentOverlay: show => { state.showOpponentOverlay = show; },
      setActiveSetPieceScenario: scen => { state.activeSetPieceScenario = scen; },
      setGameSetPieces: sp => { state.gameSetPieces = sp; },
      setGameLineups: lineups => { state.gameLineups = lineups; },
      setGameSubLogs: logs => { state.gameSubLogs = logs; },
      setGameMatchStatTags: tags => { state.gameMatchStatTags = tags; },
      setGameMatchNotes: n => { state.gameMatchNotes = n; },
      setGameHalfDurations: d => { state.gameHalfDurations = d; },
      setGameCompletedHalves: h => { state.gameCompletedHalves = h; },
      setIncludeTrainOnlyInGame: inc => { state.includeTrainOnlyInGame = inc; },
      markGameDirty, renderSubLogList, renderGameRoster, renderGamePitch, renderSessionGameNotesBanner: () => deps.renderSessionGameNotesBanner()
    });
  }

  function duplicateSessionObject(sourceSession: any) {
    if (state.currentUserRole === 'Player') {
      showToast('Players have read-only access to Sessions, Team Goals, and Film.');
      return;
    }
    duplicateSessionIntoBuilder(sourceSession, {
      rosterPlayers: state.rosterPlayers,
      resetEditingState: () => {
        state.currentEditingSessionId = null;
        state.loadedEditingSessionUpdatedAt = 0;
        state.sessionEditBannerDismissed = false;
        deps.hideSessionCloudConflictBanner();
        state.isSessionReadOnlyView = false;
        state.scrimmageEditUnlocked = false;
        const hiddenFromSource = sanitizeHiddenPhaseTabs(sourceSession?.hiddenPhaseTabs, sourceSession?.parts);
        state.hiddenBuilderPhases = hiddenFromSource;
        state.builderTabOrder = sanitizeSessionTabOrder(sourceSession?.tabOrder, sourceSession?.parts);
        state.activeBuilderPhaseTab = hiddenFromSource.includes('teamtalk')
          ? DEFAULT_MOVABLE_PHASE_KEYS.find(k => !hiddenFromSource.includes(k)) || 'attendance'
          : 'teamtalk';
      },
      setCurrentSessionParts: next => {
        state.currentSessionParts = next;
      },
      markSessionDirty: isDirty => deps.markSessionDirty(isDirty),
      renderRoster: () => deps.renderRoster(),
      renderSessionParts: () => deps.renderSessionParts(),
      switchTab: tabKey => deps.switchTab(tabKey),
      showToast
    });
  }

  function openCalendarAddEventModal(isoDate: string, defaultKind?: string) {
    if (state.currentUserRole === 'Player') return;
    openCalendarAddEventModalView(isoDate, defaultKind as any, {
      userTeams: getCalendarVisibleTeams(),
      activeTeamName: state.activeTeamName
    });
  }

  function closeCalendarAddEventModal() {
    closeCalendarAddEventModalView();
  }

  function getCalendarPersistenceContext() {
    return {
      activeTeamName: state.activeTeamName,
      savedSessions: state.savedSessions,
      savedGames: state.savedGames,
      persistCurrentTeamState: (opts?: { immediate?: boolean }) => deps.persistCurrentTeamState(opts),
      renderCalendar,
      updateWorkspaceBadges: () => deps.updateWorkspaceBadges(),
      getTeamDocSlug,
      saveTeamSnapshotLocally: (teamName: string, snap: Record<string, any>) =>
        deps.saveTeamSnapshotLocally(teamName, snap),
      getCalendarVisibleTeams,
      writeMergedTeamSnapshotToCloud: async (teamName: string, localState: any, options?: any) => {
        await deps.writeMergedTeamSnapshotToCloud(teamName, localState, options);
      }
    };
  }

  async function saveCalendarEventsBatchToTeam(targetTeam: string, sessionsToAdd: any[], gamesToAdd: any[]) {
    return saveCalendarEventsBatchToTeamTask(targetTeam, sessionsToAdd, gamesToAdd, getCalendarPersistenceContext());
  }

  async function saveCalendarEventToTeam(targetTeam: string, kind: 'game' | 'session', record: Record<string, any>) {
    return saveCalendarEventToTeamTask(targetTeam, kind, record, getCalendarPersistenceContext());
  }

  function getStoredTeamState(teamName: string): { savedSessions: any[]; savedGames: any[] } | null {
    const clean = String(teamName || '').trim();
    if (!clean) return null;
    const cleanNorm = clean.toLowerCase();
    const activeNorm = String(state.activeTeamName || '').trim().toLowerCase();
    if (clean === state.activeTeamName || (activeNorm && cleanNorm === activeNorm)) {
      return { savedSessions: state.savedSessions, savedGames: state.savedGames };
    }
    const canonicalUserTeam =
      state.userTeams.find(t => String(t || '').trim().toLowerCase() === cleanNorm) || clean;
    try {
      const snap = JSON.parse(
        localStorage.getItem('afc_team_state_' + canonicalUserTeam) ||
          localStorage.getItem('afc_team_state_' + clean) ||
          'null'
      );
      if (snap && typeof snap === 'object') {
        return {
          savedSessions: Array.isArray(snap.sessions) ? snap.sessions : [],
          savedGames: Array.isArray(snap.games) ? snap.games : []
        };
      }
    } catch {
      /* ignore */
    }
    const snapshots = state.latestCloudTeamSnapshots || {};
    let cloudSnap = snapshots[canonicalUserTeam] || snapshots[clean];
    if (!cloudSnap || typeof cloudSnap !== 'object') {
      const targetSlug = getTeamDocSlug(canonicalUserTeam);
      for (const k of Object.keys(snapshots)) {
        if (String(k).trim().toLowerCase() === cleanNorm || (targetSlug && getTeamDocSlug(k) === targetSlug)) {
          cloudSnap = snapshots[k];
          break;
        }
      }
    }
    if (cloudSnap && typeof cloudSnap === 'object') {
      return {
        savedSessions: Array.isArray(cloudSnap.sessions) ? cloudSnap.sessions : [],
        savedGames: Array.isArray(cloudSnap.games) ? cloudSnap.games : []
      };
    }
    return null;
  }

  function renderCalendar() {
    renderCalendarView({
      currentUserRole: state.currentUserRole,
      calendarCursorDate: state.calendarCursorDate,
      calendarViewMode: state.calendarViewMode,
      activeTabKey: state.activeTabKey,
      activeTeamName: state.activeTeamName,
      userTeams: state.userTeams,
      savedSessions: state.savedSessions,
      savedGames: state.savedGames,
      getCalendarVisibleTeams,
      getCalendarTeamAccent,
      getShortCalendarTeamTag,
      toggleTeamCalendarVisibility,
      getDocThemeForMonth: monthKey => deps.getDocThemeForMonth(monthKey),
      evaluateTeamDocCompliance: (teamName, monthKey) => deps.evaluateTeamDocCompliance(teamName, monthKey),
      persistCurrentTeamState: (opts?: { immediate?: boolean }) => deps.persistCurrentTeamState(opts),
      loadTeamStateFromStorage: teamName => deps.loadTeamStateFromStorage(teamName),
      getTeamState: teamName => getStoredTeamState(teamName) || { savedSessions: state.savedSessions, savedGames: state.savedGames },
      getStoredTeamState,
      switchTab: tabKey => deps.switchTab(tabKey),
      loadGameIntoPlanner,
      loadSessionIntoBuilder,
      openSessionReflections: s => deps.openPlayerLearningSuite?.(s),
      openCalendarAddEventModal,
      setActiveBuilderPhaseTab: tab => {
        const next = String(tab || '').trim();
        state.activeBuilderPhaseTab = (next === 'template' ? 'teamtalk' : next) as BuilderPhaseTabKey;
        deps.renderSessionParts();
      },
      renderSettingsPanel: () => deps.renderSettingsPanel(),
      showToast
    });
  }

  const deleteCalModalState = {
    getPending: () => state.pendingDeleteCalEvent,
    setPending: (next: any) => {
      state.pendingDeleteCalEvent = next;
    },
    getTimer: () => state.seriesDeleteArmedTimer,
    setTimer: (next: any) => {
      state.seriesDeleteArmedTimer = next;
    }
  };

  function resetSeriesDeleteArmState() {
    resetSeriesDeleteArmStateView(deleteCalModalState);
  }

  function openDeleteCalendarEventModal(kind: 'game' | 'session', id: string) {
    openDeleteCalendarEventModalView(kind, id, {
      savedGames: state.savedGames,
      savedSessions: state.savedSessions,
      activeTeamName: state.activeTeamName,
      state: deleteCalModalState
    });
  }

  function closeDeleteCalendarEventModal() {
    closeDeleteCalendarEventModalView(deleteCalModalState);
  }

  async function executeDeleteCalendarEvent(deleteAllMatching: boolean) {
    return executeDeleteCalendarEventTask(deleteAllMatching, {
      state: deleteCalModalState,
      activeTeamName: state.activeTeamName,
      getSavedGames: () => state.savedGames,
      setSavedGames: next => {
        state.savedGames = next;
      },
      getSavedSessions: () => state.savedSessions,
      setSavedSessions: next => {
        state.savedSessions = next;
      },
      deletedGameIds: state.deletedGameIds,
      deletedSessionIds: state.deletedSessionIds,
      getCurrentEditingGameId: () => state.currentEditingGameId,
      setCurrentEditingGameId: next => {
        state.currentEditingGameId = next;
      },
      getCurrentEditingSessionId: () => state.currentEditingSessionId,
      setCurrentEditingSessionId: next => {
        state.currentEditingSessionId = next;
      },
      setLoadedEditingSessionUpdatedAt: ts => {
        state.loadedEditingSessionUpdatedAt = ts;
      },
      getActiveTabKey: () => state.activeTabKey,
      markSessionDirty: isDirty => deps.markSessionDirty(isDirty),
      markGameDirty,
      persistCurrentTeamState: (opts?: { immediate?: boolean }) => deps.persistCurrentTeamState(opts),
      renderCalendar,
      updateWorkspaceBadges: () => deps.updateWorkspaceBadges(),
      switchTab: tabKey => deps.switchTab(tabKey),
      showToast
    });
  }

  function loadGameIntoPlanner(g: any, opts?: { skipTabSwitch?: boolean }) {
    if (state.currentUserRole === 'Player' && !opts?.skipTabSwitch) {
      showToast('Players have read-only access to Sessions, Team Goals, and Film.');
      return;
    }
    loadGameIntoPlannerView(g, {
      setCurrentEditingGameId: id => { state.currentEditingGameId = id; },
      setActiveHalf: half => { state.activeHalf = half; },
      setOpponentFormation: f => { state.opponentFormation = f; },
      setShowOpponentOverlay: v => { state.showOpponentOverlay = v; },
      setGameSetPieces: sp => { state.gameSetPieces = sp; },
      setActiveSetPieceScenario: sc => { state.activeSetPieceScenario = sc; },
      setGameLineups: (l: Record<number, any[]>) => { state.gameLineups = { 1: l[1] || [], 2: l[2] || [] }; },
      setGameSubLogs: s => { state.gameSubLogs = s; },
      setGameMatchStatTags: tags => { state.gameMatchStatTags = tags; },
      setGameMatchNotes: n => { state.gameMatchNotes = n; },
      setGameHalfDurations: d => { state.gameHalfDurations = d; },
      setGameCompletedHalves: h => { state.gameCompletedHalves = h; },
      setIncludeTrainOnlyInGame: inc => { state.includeTrainOnlyInGame = inc; },
      gameRosterPlayers: state.gameRosterPlayers,
      markGameDirty,
      renderSubLogList,
      renderGameRoster,
      renderGamePitch,
      renderSessionGameNotesBanner: () => deps.renderSessionGameNotesBanner(),
      activeTeamName: state.activeTeamName,
      switchTab: tabKey => deps.switchTab(tabKey)
    }, opts);
    syncEndHalfButtonsView(state.activeHalf, state.gameCompletedHalves);
  }

  function loadSessionIntoBuilder(s: any, opts?: { startInEditMode?: boolean }) {
    if (!s || typeof s !== 'object') return;
    if (state.currentUserRole === 'Player' && typeof deps.openPlayerLearningSuite === 'function') {
      if (s && s.id) state.currentEditingSessionId = s.id;
      deps.openPlayerLearningSuite(s || null);
      return;
    }
    if (state.activeTabKey && state.activeTabKey !== 'builder') {
      state.sessionReturnTab = state.activeTabKey;
    }
    const safeParts = Array.isArray(s.parts) ? s.parts.filter((p: any) => p && typeof p === 'object') : [];
    const hiddenFromSession = sanitizeHiddenPhaseTabs(s?.hiddenPhaseTabs, safeParts);
    state.hiddenBuilderPhases = hiddenFromSession;
    state.builderTabOrder = sanitizeSessionTabOrder(s?.tabOrder, safeParts);
    state.activeBuilderPhaseTab = hiddenFromSession.includes('teamtalk')
      ? DEFAULT_MOVABLE_PHASE_KEYS.find(k => !hiddenFromSession.includes(k)) || 'attendance'
      : 'teamtalk';
    loadSessionIntoBuilderView(s, {
      initLoadedSessionState: sess => {
        state.currentEditingSessionId = sess.id || null;
        state.loadedEditingSessionUpdatedAt = Number(sess.updatedAt || 0);
        state.sessionEditBannerDismissed = false;
        deps.hideSessionCloudConflictBanner();
        state.isSessionReadOnlyView = !(opts?.startInEditMode || s.isPlaceholder);
        state.scrimmageEditUnlocked = false;
      },
      setCurrentSessionParts: parts => {
        state.currentSessionParts = parts;
      },
      rosterPlayers: state.rosterPlayers,
      markSessionDirty: isDirty => deps.markSessionDirty(isDirty),
      renderRoster: () => deps.renderRoster(),
      renderSessionParts: () => deps.renderSessionParts(),
      switchTab: tabKey => deps.switchTab(tabKey)
    });
  }

  if (typeof window !== 'undefined' && !(window as any).__afcHalftimeListenerBound) {
    (window as any).__afcHalftimeListenerBound = true;
    window.addEventListener('afc:open-halftime-summary', () => {
      openCurrentMatchSummary(state, { persistCurrentTeamState: deps.persistCurrentTeamState, renderRoster: deps.renderRoster }, 1);
    });
  }

  return {
    saveCalendarHiddenTeams,
    getCalendarVisibleTeams,
    toggleTeamCalendarVisibility,
    getCalendarTeamAccent,
    markGameDirty,
    renderSetPieceLab,
    renderGamePitch,
    renderGameRoster,
    renderMatchStatTagger,
    renderSubLogList,
    updateMatchClockDisplay,
    stopMatchClock, endActiveHalf,
    openMatchNoteModal: notesActions.openNoteModal, renderMatchNotesFeed: notesActions.renderMatchNotesFeed,
    resetGamePlannerToBlank,
    duplicateSessionObject,
    openCalendarAddEventModal,
    closeCalendarAddEventModal,
    saveCalendarEventsBatchToTeam,
    saveCalendarEventToTeam,
    renderCalendar,
    resetSeriesDeleteArmState,
    openDeleteCalendarEventModal,
    closeDeleteCalendarEventModal,
    executeDeleteCalendarEvent,
    loadGameIntoPlanner,
    loadSessionIntoBuilder
  };
}
