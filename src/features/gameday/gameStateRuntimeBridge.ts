import type { MatchCoachingNote, MatchStatTag } from '../../shared/contracts.ts';
import { openCustomConfirmModal, showToast } from '../../core/uiFeedback.ts';
import { isGameDayReadOnly } from './gamedayBannerUi.ts';
import { stopMatchClockTask } from './gamePlannerState.ts';
import { syncLiveGameStatsToSavedGamesTask } from './liveStatsPersistence.ts';
import { openEndHalfConfirmWorkflow, syncEndHalfButtonsView } from './endHalfWorkflow.ts';
import { openMatchNoteModal, renderMatchNotesFeedView } from './matchNotes.ts';
import { openMatchSummaryModal } from './matchSummaryModal.ts';
import { bindVoiceNoteHoldButton } from './voiceHoldRecorder.ts';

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
  matchClockInitialSeconds?: number;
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
    onAfterFullTimeSaved: () => openCurrentMatchSummary(state),
    showToast
  });
}

export function openCurrentMatchSummary(state: GamedayRuntimeStateSlice): void {
  const val = (id: string, fallback = '') =>
    ((document.getElementById(id) as HTMLInputElement | null)?.value ?? fallback).trim();
  openMatchSummaryModal({
    teamName: state.activeTeamName || 'Ambassadors FC',
    opponent: val('gameOpponentInput', 'Opponent'),
    date: val('gameDateInput'),
    time: val('gameTimeInput'),
    location: val('gameLocationInput'),
    goalsFor: parseInt(val('gameGoalsForInput', '0'), 10) || 0,
    goalsAgainst: parseInt(val('gameGoalsAgainstInput', '0'), 10) || 0,
    gameLineups: state.gameLineups,
    subLogs: Array.isArray(state.gameSubLogs) ? state.gameSubLogs : [],
    matchStatTags: Array.isArray(state.gameMatchStatTags) ? state.gameMatchStatTags : [],
    matchNotes: Array.isArray(state.gameMatchNotes) ? state.gameMatchNotes : [],
    activeHalf: state.activeHalf,
    matchClockSeconds: state.matchClockSeconds,
    matchClockInitialSeconds: Number(state.matchClockInitialSeconds || 2400),
    halfDurationsSeconds: state.gameHalfDurations || {},
    completedHalves: Array.isArray(state.gameCompletedHalves) ? state.gameCompletedHalves : [],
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
  const openNoteModal = (playerName = '', pos = '', editingNoteId?: string) => {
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
          const existingIdx = state.gameMatchNotes.findIndex(n => n && n.id === note.id);
          const who = note.playerName || 'Team';
          if (existingIdx >= 0) {
            state.gameMatchNotes[existingIdx] = note;
            persistNotes('Updated match note for ' + who + '!');
          } else {
            state.gameMatchNotes.unshift(note);
            persistNotes('Saved match note for ' + who + '!');
          }
        },
        onDeleteNote: deleteNote,
        showToast
      },
      playerName,
      pos,
      undefined,
      editingNoteId
    );
  };
  const renderMatchNotesFeed = () => {
    renderMatchNotesFeedView({
      containerEl: document.getElementById('matchNotesFeedBox'),
      notes: state.gameMatchNotes,
      isReadOnly: isGameDayReadOnly(),
      onAddNote: () => openNoteModal(''),
      onEditPlayerNote: (p, pos, editId) => openNoteModal(p, pos, editId),
      onDeleteNote: deleteNote
    });
  };
  if (typeof document !== 'undefined') {
    const voiceBtn = document.getElementById('gameVoiceHoldBtn') as HTMLButtonElement | null;
    if (voiceBtn) {
      voiceBtn.dataset.gdReadonly = isGameDayReadOnly() ? '1' : '0';
      bindVoiceNoteHoldButton({
        buttonEl: voiceBtn,
        getActiveHalf: () => state.activeHalf || 1,
        getMatchClockSeconds: () => state.matchClockSeconds || 0,
        getAuthorName: () => state.currentUser?.displayName || state.currentUser?.email || '',
        onSaveVoiceNote: note => {
          if (!Array.isArray(state.gameMatchNotes)) state.gameMatchNotes = [];
          state.gameMatchNotes.unshift(note);
          const snippet = note.text.length > 42 ? note.text.slice(0, 42) + '…' : note.text;
          persistNotes('Voice note saved: "' + snippet + '"');
        },
        onFallbackOpenModal: () => openNoteModal(''),
        showToast
      });
    }
  }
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
