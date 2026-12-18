import type { MatchCoachingNote, MatchStatTag } from '../../shared/contracts.ts';
import { openCustomConfirmModal, showToast } from '../../core/uiFeedback.ts';
import { isGameDayReadOnly } from './gamedayBannerUi.ts';
import { stopMatchClockTask } from './gamePlannerState.ts';
import { syncLiveGameStatsToSavedGamesTask } from './liveStatsPersistence.ts';
import { openEndHalfConfirmWorkflow, syncEndHalfButtonsView } from './endHalfWorkflow.ts';
import { openMatchNoteModal, renderMatchNotesFeedView } from './matchNotes.ts';

export interface GamedayRuntimeStateSlice {
  activeTeamName: string;
  currentEditingGameId: string | null;
  savedGames: any[];
  gameRosterPlayers: any[];
  includeTrainOnlyInGame: boolean;
  opponentFormation: string;
  showOpponentOverlay: boolean;
  gameSetPieces: any;
  gameLineups: { 1: any[]; 2: any[] };
  gameSubLogs: any[];
  gameMatchStatTags: MatchStatTag[];
  gameMatchNotes: MatchCoachingNote[];
  gameHalfDurations: Record<number, number>;
  gameCompletedHalves: number[];
  activeHalf: number;
  matchClockSeconds: number;
  matchClockInterval: any;
  currentUser?: any;
}

export interface GamedayRuntimeCallbacks {
  recordEventAttendanceSnapshot?: (meta: any) => void;
  markGameDirty: (dirty: boolean) => void;
  persistCurrentTeamState: (opts?: { immediate?: boolean }) => void | Promise<void>;
  updateMatchClockDisplay: () => void;
  renderSubLogList: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  renderCalendar: () => void;
  renderRoster: () => void;
  renderSessionGameNotesBanner: () => void;
}

export function syncLiveGameStatsForState(
  state: GamedayRuntimeStateSlice,
  cb: Pick<GamedayRuntimeCallbacks, 'recordEventAttendanceSnapshot' | 'markGameDirty'>,
  opts?: { createIfMissing?: boolean; forceSave?: boolean; markClean?: boolean }
) {
  return syncLiveGameStatsToSavedGamesTask(
    {
      activeTeamName: state.activeTeamName,
      currentEditingGameId: state.currentEditingGameId,
      setCurrentEditingGameId: id => {
        state.currentEditingGameId = id;
      },
      savedGames: state.savedGames,
      gameRosterPlayers: state.gameRosterPlayers,
      includeTrainOnlyInGame: state.includeTrainOnlyInGame,
      opponentFormation: state.opponentFormation,
      showOpponentOverlay: state.showOpponentOverlay,
      gameSetPieces: state.gameSetPieces,
      gameLineups: state.gameLineups,
      gameSubLogs: state.gameSubLogs,
      gameMatchStatTags: state.gameMatchStatTags,
      gameMatchNotes: state.gameMatchNotes,
      gameHalfDurations: state.gameHalfDurations,
      gameCompletedHalves: state.gameCompletedHalves,
      recordEventAttendanceSnapshot: cb.recordEventAttendanceSnapshot,
      markGameDirty: cb.markGameDirty
    },
    opts
  );
}

export function triggerEndActiveHalfForState(state: GamedayRuntimeStateSlice, cb: GamedayRuntimeCallbacks): void {
  openEndHalfConfirmWorkflow({
    getActiveTeamName: () => state.activeTeamName,
    getActiveHalf: () => state.activeHalf,
    setActiveHalf: half => {
      state.activeHalf = half;
    },
    getMatchClockSeconds: () => state.matchClockSeconds,
    setMatchClockSeconds: s => {
      state.matchClockSeconds = s;
    },
    stopClockSilently: () =>
      stopMatchClockTask(
        () => state.matchClockInterval,
        iv => {
          state.matchClockInterval = iv;
        }
      ),
    getGameLineups: () => state.gameLineups,
    getGameSubLogs: () => state.gameSubLogs,
    getGameMatchStatTags: () => state.gameMatchStatTags,
    getGameHalfDurations: () => state.gameHalfDurations,
    setGameHalfDurations: next => {
      state.gameHalfDurations = next;
    },
    getGameCompletedHalves: () => state.gameCompletedHalves,
    setGameCompletedHalves: next => {
      state.gameCompletedHalves = next;
    },
    syncLiveGameStatsToSavedGames: opts => syncLiveGameStatsForState(state, cb, opts),
    persistCurrentTeamState: cb.persistCurrentTeamState,
    updateMatchClockDisplay: cb.updateMatchClockDisplay,
    renderSubLogList: cb.renderSubLogList,
    renderGameRoster: cb.renderGameRoster,
    renderGamePitch: cb.renderGamePitch,
    renderCalendar: cb.renderCalendar,
    renderRoster: cb.renderRoster,
    renderSessionGameNotesBanner: cb.renderSessionGameNotesBanner,
    openCustomConfirmModal,
    showToast
  });
}

export function applyPreservedHalfMeta(record: Record<string, any>, prevGame: Record<string, any> | null): Record<string, any> {
  record.halfDurationsSeconds = prevGame?.halfDurationsSeconds ? JSON.parse(JSON.stringify(prevGame.halfDurationsSeconds)) : {};
  record.completedHalves = Array.isArray(prevGame?.completedHalves) ? prevGame.completedHalves.slice() : [];
  record.matchNotes = Array.isArray(prevGame?.matchNotes) ? JSON.parse(JSON.stringify(prevGame.matchNotes)) : [];
  return record;
}

export function createMatchNotesActions(state: GamedayRuntimeStateSlice, cb: GamedayRuntimeCallbacks) {
  const persistNotes = (msg?: string) => {
    const res = syncLiveGameStatsForState(state, cb, { createIfMissing: true, forceSave: true, markClean: true });
    if (res.saved) void cb.persistCurrentTeamState({ immediate: true });
    renderMatchNotesFeed();
    cb.renderGamePitch();
    cb.renderSessionGameNotesBanner();
    if (msg) showToast(msg);
  };
  const deleteNote = (noteId: string) => {
    const idx = (state.gameMatchNotes || []).findIndex(n => n && n.id === noteId);
    if (idx < 0) return;
    state.gameMatchNotes.splice(idx, 1);
    persistNotes('Removed match note.');
  };
  const openNoteModal = (playerName = '', pos = '') => {
    openMatchNoteModal(
      {
        getRosterPlayers: () => state.gameRosterPlayers,
        getGameLineups: () => state.gameLineups,
        getGameMatchNotes: () => state.gameMatchNotes,
        getActiveHalf: () => state.activeHalf,
        getMatchClockSeconds: () => state.matchClockSeconds,
        getAuthorName: () => state.currentUser?.displayName || state.currentUser?.email || '',
        onSaveNote: note => {
          if (!Array.isArray(state.gameMatchNotes)) state.gameMatchNotes = [];
          state.gameMatchNotes.unshift(note);
          const who = note.playerName || 'Team';
          persistNotes('Saved match note for ' + who + '!');
        },
        onDeleteNote: deleteNote,
        showToast
      },
      playerName,
      pos
    );
  };
  const renderMatchNotesFeed = () => {
    renderMatchNotesFeedView({
      containerEl: document.getElementById('matchNotesFeedBox'),
      notes: state.gameMatchNotes,
      isReadOnly: isGameDayReadOnly(),
      onAddNote: () => openNoteModal(''),
      onEditPlayerNote: (p, pos) => openNoteModal(p, pos),
      onDeleteNote: deleteNote
    });
  };
  return { openNoteModal, renderMatchNotesFeed, deleteNote };
}

export function bindHalfSelectorAndEndBtn(ctx: {
  setActiveHalf: (half: number) => void;
  getGameCompletedHalves?: () => number[];
  onEndActiveHalf?: () => void;
  renderGamePitch: () => void;
}): void {
  const endHalfBtn = document.getElementById('endHalfBtn');
  if (endHalfBtn) {
    endHalfBtn.onclick = () => {
      if (!isGameDayReadOnly()) ctx.onEndActiveHalf?.();
    };
  }
  const h1Btn = document.getElementById('selectHalf1Btn');
  const h2Btn = document.getElementById('selectHalf2Btn');
  if (h1Btn && h2Btn) {
    const activate = (half: 1 | 2) => {
      ctx.setActiveHalf(half);
      h1Btn.className = 'btn btn-sm ' + (half === 1 ? 'btn-primary' : 'btn-outline');
      h2Btn.className = 'btn btn-sm ' + (half === 2 ? 'btn-primary' : 'btn-outline');
      syncEndHalfButtonsView(half, ctx.getGameCompletedHalves ? ctx.getGameCompletedHalves() : []);
      ctx.renderGamePitch();
    };
    h1Btn.onclick = () => activate(1);
    h2Btn.onclick = () => activate(2);
  }
}
