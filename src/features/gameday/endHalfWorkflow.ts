import { escapeHtml } from '../../shared/utils/text.ts';
import { formatClockSeconds } from './clock.ts';
import { isGameDayReadOnly } from './gamedayBannerUi.ts';

export interface EndHalfWorkflowContext {
  getActiveTeamName: () => string;
  getActiveHalf: () => number;
  setActiveHalf: (half: number) => void;
  getMatchClockSeconds: () => number;
  setMatchClockSeconds: (secs: number) => void;
  stopClockSilently: () => void;
  getGameLineups: () => Record<number, any[]>;
  getGameSubLogs: () => any[];
  getGameMatchStatTags: () => any[];
  getGameHalfDurations: () => Record<number, number>;
  setGameHalfDurations: (next: Record<number, number>) => void;
  getGameCompletedHalves: () => number[];
  setGameCompletedHalves: (next: number[]) => void;
  syncLiveGameStatsToSavedGames: (opts?: { createIfMissing?: boolean; forceSave?: boolean; markClean?: boolean }) => {
    saved: boolean;
    gameRecord: Record<string, any> | null;
  };
  persistCurrentTeamState: (opts?: { immediate?: boolean }) => void | Promise<void>;
  updateMatchClockDisplay: () => void;
  renderSubLogList: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  renderCalendar: () => void;
  renderRoster: () => void;
  renderSessionGameNotesBanner: () => void;
  openCustomConfirmModal: (opts: {
    title?: string;
    message?: string;
    detailsHtml?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    confirmBtnClass?: string;
    onConfirm?: () => void;
  }) => void;
  onAfterHalfTimeSaved?: () => void;
  onAfterFullTimeSaved?: () => void;
  showToast: (msg: string) => void;
}

export function getEndHalfLabel(activeHalf: number, compact = false): string {
  const half = activeHalf === 2 ? 2 : 1;
  if (compact) return half === 1 ? 'End 1H' : 'End 2H';
  return half === 1 ? 'End 1st Half' : 'End 2nd Half';
}

export function syncEndHalfButtonsView(activeHalf: number, completedHalves: number[] = []): void {
  if (typeof document === 'undefined') return;
  const half = activeHalf === 2 ? 2 : 1;
  const readOnly = isGameDayReadOnly();
  const done = completedHalves.includes(half);

  const mainBtn = document.getElementById('endHalfBtn') as HTMLButtonElement | null;
  if (mainBtn) {
    mainBtn.textContent = done ? getEndHalfLabel(half) + ' (Saved)' : getEndHalfLabel(half);
    mainBtn.disabled = readOnly;
    mainBtn.style.display = readOnly ? 'none' : '';
    mainBtn.classList.toggle('is-half-saved', done);
  }

  const lfBtn = document.getElementById('lfEndHalfBtn') as HTMLButtonElement | null;
  if (lfBtn) {
    lfBtn.textContent = getEndHalfLabel(half, true);
    lfBtn.disabled = readOnly;
    lfBtn.style.display = readOnly ? 'none' : '';
    lfBtn.classList.toggle('is-half-saved', done);
  }

  const h1Done = completedHalves.includes(1);
  ['viewHalftimeStatsBtn', 'viewHalftimeNotesBtn'].forEach(id => {
    const htBtn = document.getElementById(id) as HTMLButtonElement | null;
    if (htBtn) htBtn.style.display = h1Done ? 'inline-flex' : 'none';
  });
}

export function buildWholeScreenClockBoxHtml(clockState: { seconds: number; isRunning: boolean }, activeHalf: number): string {
  const readOnly = isGameDayReadOnly();
  return (
    '<div id="lfMatchClockBox" class="lf-gd-clock-box">' +
      '<span id="lfMatchClockDisplay" class="lf-gd-clock-display' + (clockState.isRunning ? ' is-running' : '') + '" aria-live="polite" title="Live match timer">' +
        formatClockSeconds(clockState.seconds) +
      '</span>' +
      '<button type="button" class="btn btn-sm ' + (clockState.isRunning ? 'btn-amber' : 'btn-emerald') + '" id="lfMatchClockToggleBtn">' +
        (clockState.isRunning ? 'Pause' : 'Start') +
      '</button>' +
      '<button type="button" class="btn btn-outline btn-sm" id="lfMatchClockResetBtn">Reset</button>' +
      (readOnly
        ? ''
        : '<button type="button" class="btn btn-sm lf-gd-end-half-btn" id="lfEndHalfBtn" title="Stop timer and save all sub rotations and match stats">' +
            escapeHtml(getEndHalfLabel(activeHalf, true)) +
          '</button>') +
    '</div>'
  );
}

export function openEndHalfConfirmWorkflow(ctx: EndHalfWorkflowContext): void {
  if (isGameDayReadOnly()) return;
  if (!ctx.getActiveTeamName()) {
    ctx.showToast('Join a team first to save match data.');
    return;
  }

  const half = ctx.getActiveHalf() === 2 ? 2 : 1;
  const elapsedSecs = Math.max(0, Math.floor(ctx.getMatchClockSeconds() || 0));
  const prevDurations = ctx.getGameHalfDurations() || {};
  const recordedSecs = Math.max(elapsedSecs, Math.floor(Number(prevDurations[half] || 0)));
  const subLogs = Array.isArray(ctx.getGameSubLogs()) ? ctx.getGameSubLogs() : [];
  const statTags = Array.isArray(ctx.getGameMatchStatTags()) ? ctx.getGameMatchStatTags() : [];
  const halfSubs = subLogs.filter(s => Number(s?.half || 1) === half).length;
  const halfStats = statTags.filter(t => Number(t?.half || 1) === half).length;
  const halfTitle = half === 1 ? '1st Half' : '2nd Half';
  const nextStepCopy =
    half === 1
      ? 'Saves all playing time, sub rotations, and stats, then advances to the 2nd Half and resets the clock to 00:00.'
      : 'Stops the clock and saves all playing time, sub rotations, and logged stats for the full match.';

  const detailsHtml =
    '<div class="gd-end-half-summary">' +
      '<div><strong>Time recorded:</strong> ' + escapeHtml(formatClockSeconds(recordedSecs)) + '</div>' +
      '<div><strong>Sub &amp; position logs:</strong> ' + halfSubs + ' this half (' + subLogs.length + ' total)</div>' +
      '<div><strong>Logged match stats:</strong> ' + halfStats + ' this half (' + statTags.length + ' total)</div>' +
    '</div>';

  ctx.openCustomConfirmModal({
    title: 'End ' + halfTitle + ' & Save?',
    message: nextStepCopy,
    detailsHtml,
    confirmLabel: 'End ' + halfTitle + ' & Save',
    cancelLabel: 'Keep Playing',
    confirmBtnClass: 'btn btn-emerald btn-sm',
    onConfirm: () => {
      ctx.stopClockSilently();

      const nextDurations = { ...(ctx.getGameHalfDurations() || {}) };
      if (recordedSecs > 0 || !nextDurations[half]) {
        nextDurations[half] = recordedSecs;
      }
      ctx.setGameHalfDurations(nextDurations);

      const nextCompleted = Array.from(new Set([...(ctx.getGameCompletedHalves() || []), half])).sort((a, b) => a - b);
      ctx.setGameCompletedHalves(nextCompleted);

      const syncRes = ctx.syncLiveGameStatsToSavedGames({ createIfMissing: true, forceSave: true, markClean: true });

      if (half === 1) {
        const lineups = ctx.getGameLineups();
        const h1 = Array.isArray(lineups[1]) ? lineups[1] : [];
        const h2 = Array.isArray(lineups[2]) ? lineups[2] : [];
        const h2HasPlayers = h2.some(s => String(s?.playerName || '').trim());
        if (!h2HasPlayers && h1.length > 0) {
          lineups[2] = h1.map((slot, idx) => ({
            ...slot,
            id: 'h2_' + idx
          }));
        }
        ctx.setActiveHalf(2);
        const h1Btn = document.getElementById('selectHalf1Btn');
        const h2Btn = document.getElementById('selectHalf2Btn');
        if (h1Btn && h2Btn) {
          h1Btn.className = 'btn btn-outline btn-sm';
          h2Btn.className = 'btn btn-primary btn-sm';
        }
        ctx.setMatchClockSeconds(0);
      }

      if (syncRes.saved) {
        void ctx.persistCurrentTeamState({ immediate: true });
      }
      ctx.updateMatchClockDisplay();
      syncEndHalfButtonsView(ctx.getActiveHalf(), nextCompleted);
      ctx.renderSubLogList();
      ctx.renderGameRoster();
      ctx.renderGamePitch();
      ctx.renderCalendar();
      ctx.renderRoster();
      ctx.renderSessionGameNotesBanner();

      if (half === 1) {
        ctx.showToast(
          '1st Half ended & saved (' + formatClockSeconds(recordedSecs) + ', ' + subLogs.length + ' logs, ' + statTags.length + ' stats). Ready for 2nd Half!'
        );
        ctx.onAfterHalfTimeSaved?.();
      } else {
        ctx.showToast(
          '2nd Half ended & match saved (' + subLogs.length + ' sub/pos logs, ' + statTags.length + ' stats)!'
        );
        ctx.onAfterFullTimeSaved?.();
      }
    }
  });
}
