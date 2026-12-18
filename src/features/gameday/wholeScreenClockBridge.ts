import { computeLiveMatchPlayerMinutes, recordLiveSubEvent, type LiveSubEventInput } from './playerMinutes.ts';
import { renderSubLogListView } from './gamePlannerState.ts';

export interface WholeScreenGamedayBridgeState {
  matchClockSeconds: number;
  matchClockInitialSeconds: number;
  matchClockInterval: any;
  gameHalfDurations?: Record<number, number>;
  gameLineups: Record<number, any[]>;
  gameSubLogs: any[];
  gameMatchNotes?: any[];
  gameRosterPlayers: any[];
  activeHalf: number;
  hasUnsavedGameChanges: boolean;
}

export function createWholeScreenGamedayBridge(
  state: WholeScreenGamedayBridgeState,
  markGameDirty: ((dirty: boolean) => void) | undefined,
  showToast: (msg: string) => void
) {
  const safeMarkDirty = (dirty: boolean) => {
    if (typeof markGameDirty === 'function') markGameDirty(dirty);
    else state.hasUnsavedGameChanges = Boolean(dirty);
  };

  return {
    getMatchClockState: () => ({
      seconds: state.matchClockSeconds,
      initialSeconds: state.matchClockInitialSeconds,
      isRunning: Boolean(state.matchClockInterval)
    }),
    onToggleMatchClock: () => {
      document.getElementById('toggleMatchClockBtn')?.click();
    },
    onResetMatchClock: () => {
      document.getElementById('resetMatchClockBtn')?.click();
    },
    onEndActiveHalf: () => {
      document.getElementById('endHalfBtn')?.click();
    },
    getGameMatchNotes: () => state.gameMatchNotes || [],
    onOpenMatchNote: (playerName = '', pos = '') => {
      if (typeof (window as any).__afcOpenMatchNote === 'function') {
        (window as any).__afcOpenMatchNote(playerName, pos);
      }
    },
    onOpenPlayerProfile: (playerName: string) => {
      if (typeof (window as any).__afcOpenPlayerProfileByName === 'function') {
        (window as any).__afcOpenPlayerProfileByName(playerName);
      }
    },
    getLiveMinutesSummary: () =>
      computeLiveMatchPlayerMinutes({
        gameLineups: state.gameLineups,
        subLogs: state.gameSubLogs,
        activeHalf: state.activeHalf,
        matchClockSeconds: state.matchClockSeconds,
        matchClockInitialSeconds: state.matchClockInitialSeconds,
        halfDurationsSeconds: state.gameHalfDurations,
        rosterNames: state.gameRosterPlayers.map(p => p?.name || '')
      }),
    onLiveSubEvent: (ev: LiveSubEventInput) => {
      const res = recordLiveSubEvent({
        subLogs: state.gameSubLogs,
        activeHalf: state.activeHalf,
        matchClockSeconds: state.matchClockSeconds,
        isClockRunning: Boolean(state.matchClockInterval),
        ...ev
      });
      if (res.logged) {
        renderSubLogListView({
          getGameSubLogs: () => state.gameSubLogs,
          markGameDirty: safeMarkDirty
        });
        if (res.message) showToast(res.message);
      }
      return res.logged;
    }
  };
}
