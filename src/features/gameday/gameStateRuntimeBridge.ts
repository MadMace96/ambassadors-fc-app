import type { MatchCoachingNote, MatchStatTag } from '../../shared/contracts.ts';
import { openCustomConfirmModal, showToast } from '../../core/uiFeedback.ts';
import { isGameDayReadOnly } from './gamedayBannerUi.ts';
import { stopMatchClockTask } from './gamePlannerState.ts';
import { syncLiveGameStatsToSavedGamesTask } from './liveStatsPersistence.ts';
import { openEndHalfConfirmWorkflow, syncEndHalfButtonsView } from './endHalfWorkflow.ts';
import { openMatchNoteModal, renderMatchNotesFeedView } from './matchNotes.ts';
import { openMatchSummaryModal } from './matchSummaryModal.ts';
import { bindVoiceNoteHoldButton } from './voiceHoldRecorder.ts';
import { initVoicePopoutDock } from './voicePopoutDock.ts';
import { getNoteAssociatedPlayers } from './playerNameMatcher.ts';
import { isMatchNoteLinkedToPlayer, linkMatchNoteToPlayersByName } from './matchNoteFeedbackLink.ts';
import {
  applyMatchApprovalChoices,
  autoSyncMatchToPlayerProfiles,
  deleteMatchApprovalItem,
  openMatchApprovalPromptModal
} from './matchProfileSync.ts';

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
  rosterPlayers?: any[];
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
    onAfterHalfTimeSaved: () => {
      autoSyncMatchToPlayerProfiles(state, cb);
      openCurrentMatchSummary(state, cb, 1);
    },
    onAfterFullTimeSaved: () => {
      const syncRes = autoSyncMatchToPlayerProfiles(state, cb);
      openCurrentMatchSummary(state, cb, 'all');
      if (syncRes.items.length > 0) {
        const opponent = ((document.getElementById('gameOpponentInput') as HTMLInputElement | null)?.value ?? 'Opponent').trim() || 'Opponent';
        setTimeout(() => {
          openMatchApprovalPromptModal({
            opponent,
            items: syncRes.items,
            onSave: choices => applyMatchApprovalChoices(state, choices, { ...cb, showToast }),
            onDelete: (removed, remaining) => {
              deleteMatchApprovalItem(state, removed, { ...cb, showToast });
              const btn = document.getElementById('matchSummaryApprovalsBtn') as HTMLButtonElement | null;
              if (btn) {
                const left = remaining.filter(r => r.visibility === 'private').length;
                btn.textContent = left > 0 ? `Review Approvals (${left})` : 'Review Approvals';
              }
            },
            showToast
          });
        }, 120);
      }
    },
    showToast
  });
}

export function openCurrentMatchSummary(
  state: GamedayRuntimeStateSlice,
  cb?: Pick<GamedayRuntimeCallbacks, 'persistCurrentTeamState' | 'renderRoster'>,
  focusHalf: 'all' | 1 | 2 = 'all'
): void {
  const val = (id: string, fallback = '') =>
    ((document.getElementById(id) as HTMLInputElement | null)?.value ?? fallback).trim();
  const opponent = val('gameOpponentInput', 'Opponent');
  const syncRes = autoSyncMatchToPlayerProfiles(state, cb);
  const privateSyncCount = syncRes.items.filter(i => i.visibility === 'private').length;
  openMatchSummaryModal({
    focusHalf,
    teamName: state.activeTeamName || 'Ambassadors FC',
    opponent,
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
    privateSyncCount,
    onReviewApprovals:
      syncRes.items.length > 0
        ? () => {
            const fresh = autoSyncMatchToPlayerProfiles(state, cb);
            openMatchApprovalPromptModal({
              opponent,
              items: fresh.items,
              onSave: choices => {
                applyMatchApprovalChoices(state, choices, { ...cb, showToast });
                const btn = document.getElementById('matchSummaryApprovalsBtn') as HTMLButtonElement | null;
                if (btn) {
                  const left = choices.filter(c => c.visibility === 'private').length;
                  btn.textContent = left > 0 ? `Review Approvals (${left})` : 'Review Approvals';
                }
              },
              onDelete: (removed, remaining) => {
                deleteMatchApprovalItem(state, removed, { ...cb, showToast });
                const btn = document.getElementById('matchSummaryApprovalsBtn') as HTMLButtonElement | null;
                if (btn) {
                  const left = remaining.filter(r => r.visibility === 'private').length;
                  btn.textContent = left > 0 ? `Review Approvals (${left})` : 'Review Approvals';
                }
              },
              showToast
            });
          }
        : undefined,
    showToast
  });
}

export function applyPreservedHalfMeta(record: Record<string, any>, prevGame: Record<string, any> | null): Record<string, any> {
  record.halfDurationsSeconds = prevGame?.halfDurationsSeconds ? JSON.parse(JSON.stringify(prevGame.halfDurationsSeconds)) : {};
  record.completedHalves = Array.isArray(prevGame?.completedHalves) ? prevGame.completedHalves.slice() : [];
  record.matchNotes = Array.isArray(prevGame?.matchNotes) ? JSON.parse(JSON.stringify(prevGame.matchNotes)) : [];
  record.deletedSyncEntryIds = Array.isArray(prevGame?.deletedSyncEntryIds) ? prevGame.deletedSyncEntryIds.slice() : [];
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
      isNoteLinked: note => {
        const tagged = getNoteAssociatedPlayers(note);
        if (tagged.length === 0) return false;
        const roster = Array.isArray(state.rosterPlayers) ? state.rosterPlayers : [];
        return tagged.every(nm => {
          const p = roster.find((rp: any) => rp && String(rp.name || '').trim().toLowerCase() === nm.toLowerCase());
          return p ? isMatchNoteLinkedToPlayer(p, note.id) : false;
        });
      },
      onSendToFeedback: note => {
        const roster = Array.isArray(state.rosterPlayers) ? state.rosterPlayers : [];
        const opp = (document.getElementById('gameOpponentInput') as HTMLInputElement | null)?.value || '';
        const date = (document.getElementById('gameDateInput') as HTMLInputElement | null)?.value || '';
        const author = state.currentUser?.displayName || state.currentUser?.email || 'Coach';
        const res = linkMatchNoteToPlayersByName({
          rosterPlayers: roster,
          note,
          ctx: { opponent: opp, date, author }
        });
        if (res.addedNames.length > 0) {
          void cb.persistCurrentTeamState({ immediate: true });
          cb.renderRoster();
          renderMatchNotesFeed();
          showToast('Linked note to Coaching Feedback for ' + res.addedNames.join(', ') + '!');
        } else if (res.alreadyLinkedNames.length > 0) {
          showToast('Already linked to ' + res.alreadyLinkedNames.join(', ') + '’s Coaching Feedback.');
        } else {
          showToast('Could not match tagged player on Master Roster.');
        }
      },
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
        getRosterPlayers: () => state.gameRosterPlayers || [],
        onSaveVoiceNote: note => {
          if (!Array.isArray(state.gameMatchNotes)) state.gameMatchNotes = [];
          state.gameMatchNotes.unshift(note);
          const snippet = note.text.length > 42 ? note.text.slice(0, 42) + '…' : note.text;
          const tagged = getNoteAssociatedPlayers(note);
          const tagSuffix = tagged.length ? ' → ' + tagged.join(', ') : '';
          persistNotes('Note saved' + tagSuffix + ': "' + snippet + '"');
        },
        onFallbackOpenModal: () => openNoteModal(''),
        showToast
      });
      initVoicePopoutDock();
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
  ['viewHalftimeStatsBtn', 'viewHalftimeNotesBtn'].forEach(id => {
    const htBtn = document.getElementById(id);
    if (htBtn) {
      htBtn.onclick = () => window.dispatchEvent(new CustomEvent('afc:open-halftime-summary'));
    }
  });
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

export function bindGamedayHalvesAndSummary(
  state: GamedayRuntimeStateSlice,
  cb: GamedayRuntimeCallbacks
): void {
  bindHalfSelectorAndEndBtn({
    setActiveHalf: half => {
      state.activeHalf = half;
    },
    getGameCompletedHalves: () => state.gameCompletedHalves || [],
    onEndActiveHalf: () => triggerEndActiveHalfForState(state, cb),
    renderGamePitch: cb.renderGamePitch
  });
  window.addEventListener('afc:open-halftime-summary', () => {
    openCurrentMatchSummary(state, cb, 'all');
  });
  syncEndHalfButtonsView(state.activeHalf || 1, state.gameCompletedHalves || []);
}
