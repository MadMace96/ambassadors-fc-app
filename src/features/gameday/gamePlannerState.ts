import { FORMATIONS } from '../../shared/constants.ts';
import type { MatchStatTag } from '../../shared/contracts.ts';
import { createDefaultSetPieces, getLocalTodayIso } from '../../shared/utils/index.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { formatClockSeconds } from './clock.ts';
import { syncGamedayBannerSummary, isGameDayReadOnly } from './gamedayBannerUi.ts';
import { syncEndHalfButtonsView } from './endHalfWorkflow.ts';

export interface SubLogContext {
  getGameSubLogs: () => any[];
  markGameDirty: (dirty: boolean) => void;
  onSubLogChanged?: () => void;
}

export function renderSubLogListView(ctx: SubLogContext): void {
  const list = document.getElementById('subLogList');
  if (!list) return;
  const isReadOnly = isGameDayReadOnly();
  const gameSubLogs = ctx.getGameSubLogs();
  list.innerHTML =
    gameSubLogs.length === 0
      ? '<div style="font-size:0.78rem;color:#94a3b8;text-align:center;padding:10px;">No substitutions logged yet.</div>'
      : gameSubLogs
          .map(
            (s, idx) => {
              const offName = String(s?.off || '').trim();
              const onName = String(s?.on || '').trim();
              const posTag = (p?: string) => (p ? ' <span style="opacity:0.72;font-size:0.7rem;">(' + escapeHtml(String(p)) + ')</span>' : '');
              const detailHtml =
                s?.kind === 'pos'
                  ? '<span style="color:#0369a1;font-weight:700;">POS: ' +
                    escapeHtml(formatPlayerShortName(offName || onName)) +
                    '</span> ' +
                    escapeHtml(String(s.offPos || '')) +
                    ' &rarr; <strong>' +
                    escapeHtml(String(s.onPos || '')) +
                    '</strong>'
                  : offName && onName
                    ? '<span style="color:#dc2626;font-weight:700;">OFF: ' +
                      escapeHtml(formatPlayerShortName(offName)) +
                      '</span>' + posTag(s.offPos) + ' &rarr; <span style="color:#059669;font-weight:700;">ON: ' +
                      escapeHtml(formatPlayerShortName(onName)) +
                      '</span>' + posTag(s.onPos)
                    : offName
                      ? '<span style="color:#dc2626;font-weight:700;">OFF: ' +
                        escapeHtml(formatPlayerShortName(offName)) +
                        '</span>' + posTag(s.offPos) + ' <span style="color:#64748b;">(to bench)</span>'
                      : '<span style="color:#059669;font-weight:700;">ON: ' +
                        escapeHtml(formatPlayerShortName(onName)) +
                        '</span>' + posTag(s.onPos);
              const halfTag = s?.half ? '<span style="color:#64748b;font-size:0.7rem;margin-right:4px;">H' + escapeHtml(String(s.half)) + '</span>' : '';
              return (
                '<div style="display:flex;align-items:center;justify-content:space-between;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:6px 10px;font-size:0.78rem;">' +
                '<div>' +
                halfTag +
                '<strong style="color:#0A2647;font-variant-numeric:tabular-nums;">' +
                escapeHtml(s.minute) +
                '</strong> • ' +
                detailHtml +
                '</div>' +
                (isReadOnly
                  ? ''
                  : '<button type="button" class="btn btn-danger btn-sm remove-sub-btn" data-idx="' +
                    idx +
                    '" style="padding:1px 6px;">&times;</button>') +
                '</div>'
              );
            }
          )
          .join('');
  if (typeof ctx.onSubLogChanged === 'function') ctx.onSubLogChanged();
  if (isReadOnly) return;
  list.querySelectorAll<HTMLElement>('.remove-sub-btn').forEach(btn => {
    btn.onclick = function () {
      if (isGameDayReadOnly()) return;
      const idx = parseInt((this as HTMLElement).dataset.idx || '0', 10);
      ctx.getGameSubLogs().splice(idx, 1);
      ctx.markGameDirty(true);
      renderSubLogListView(ctx);
    };
  });
}

export function updateMatchClockDisplayView(
  matchClockSeconds: number,
  matchClockInitialSeconds: number,
  matchClockInterval: any
): void {
  const formatted = formatClockSeconds(matchClockSeconds);
  const isActiveOrElapsed = Boolean(matchClockInterval) || matchClockSeconds > 0;
  const prefixEl = document.getElementById('matchClockPrefixLabel');
  if (prefixEl) {
    prefixEl.style.display = isActiveOrElapsed ? 'none' : 'inline-block';
    if (!isActiveOrElapsed) prefixEl.textContent = 'COUNT TO:';
  }
  const displayEl = document.getElementById('matchClockDisplay');
  if (displayEl) {
    displayEl.textContent = formatted;
    displayEl.style.display = isActiveOrElapsed ? 'inline-block' : 'none';
  }
  const sepEl = document.getElementById('matchClockSep');
  if (sepEl) sepEl.style.display = isActiveOrElapsed ? 'inline-block' : 'none';
  const targetInput = document.getElementById('matchClockTargetInput') as HTMLInputElement | null;
  if (targetInput && document.activeElement !== targetInput) {
    targetInput.value = formatClockSeconds(matchClockInitialSeconds);
  }
  const readout = document.getElementById('statTaggerClockReadout');
  if (readout) readout.textContent = formatted;
  const lfClockEl = document.getElementById('lfMatchClockDisplay');
  if (lfClockEl) {
    lfClockEl.textContent = formatted;
    lfClockEl.classList.toggle('is-running', Boolean(matchClockInterval));
  }
  const lfToggleBtn = document.getElementById('lfMatchClockToggleBtn');
  if (lfToggleBtn) {
    lfToggleBtn.textContent = matchClockInterval ? 'Pause' : 'Start';
    lfToggleBtn.className = 'btn btn-sm ' + (matchClockInterval ? 'btn-amber' : 'btn-emerald');
  }
  const elapsedMins = Math.max(1, Math.ceil(Math.max(0, matchClockSeconds) / 60));
  const subMinEl = document.getElementById('subMinuteInput') as HTMLInputElement | null;
  if (subMinEl && matchClockInterval && document.activeElement !== subMinEl) subMinEl.value = formatted;
  const statMinEl = document.getElementById('statTaggerMinuteInput') as HTMLInputElement | null;
  if (statMinEl && matchClockInterval && document.activeElement !== statMinEl) {
    statMinEl.value = elapsedMins + "'";
  }
}

export function stopMatchClockTask(
  getMatchClockInterval: () => any,
  setMatchClockInterval: (iv: any) => void
): void {
  const iv = getMatchClockInterval();
  if (iv) {
    clearInterval(iv);
    setMatchClockInterval(null);
  }
  const toggleBtn = document.getElementById('toggleMatchClockBtn');
  if (toggleBtn) toggleBtn.textContent = 'Start';
  const lfToggleBtn = document.getElementById('lfMatchClockToggleBtn');
  if (lfToggleBtn) {
    lfToggleBtn.textContent = 'Start';
    lfToggleBtn.className = 'btn btn-emerald btn-sm';
  }
  const statToggleBtn = document.getElementById('statTaggerClockToggleBtn');
  if (statToggleBtn) {
    statToggleBtn.textContent = 'Start';
    statToggleBtn.className = 'btn btn-emerald btn-sm';
  }
}

export interface ResetGamePlannerContext {
  setCurrentEditingGameId: (id: string | null) => void;
  setActiveHalf: (half: number) => void;
  setOpponentFormation: (f: string) => void;
  setShowOpponentOverlay: (v: boolean) => void;
  setActiveSetPieceScenario: (s: string) => void;
  setGameSetPieces: (sp: any) => void;
  setGameLineups: (lineups: { 1: any[]; 2: any[] }) => void;
  setGameSubLogs: (logs: any[]) => void;
  setGameMatchStatTags?: (tags: MatchStatTag[]) => void;
  setGameMatchNotes?: (notes: any[]) => void;
  setGameHalfDurations?: (d: Record<number, number>) => void;
  setGameCompletedHalves?: (h: number[]) => void;
  setIncludeTrainOnlyInGame?: (include: boolean) => void;
  markGameDirty: (dirty: boolean) => void;
  renderSubLogList: () => void;
  renderGameRoster?: () => void;
  renderGamePitch: () => void;
  renderSessionGameNotesBanner: () => void;
}

export function resetGamePlannerToBlankTask(ctx: ResetGamePlannerContext): void {
  ctx.setCurrentEditingGameId(null);
  ctx.setActiveHalf(1);
  ctx.setOpponentFormation('4-3-3');
  ctx.setShowOpponentOverlay(false);
  ctx.setActiveSetPieceScenario('att_corner');
  ctx.setGameSetPieces(createDefaultSetPieces());

  const oppFormSel = document.getElementById('opponentFormationSelect') as HTMLSelectElement | null;
  if (oppFormSel) oppFormSel.value = '4-3-3';

  const h1Btn = document.getElementById('selectHalf1Btn');
  const h2Btn = document.getElementById('selectHalf2Btn');
  if (h1Btn && h2Btn) {
    h1Btn.className = 'btn btn-primary btn-sm';
    h2Btn.className = 'btn btn-outline btn-sm';
  }

  const oppInput = document.getElementById('gameOpponentInput') as HTMLInputElement | null;
  const dateInput = document.getElementById('gameDateInput') as HTMLInputElement | null;
  const timeInput = document.getElementById('gameTimeInput') as HTMLInputElement | null;
  const locInput = document.getElementById('gameLocationInput') as HTMLInputElement | null;
  const gfInput = document.getElementById('gameGoalsForInput') as HTMLInputElement | null;
  const gaInput = document.getElementById('gameGoalsAgainstInput') as HTMLInputElement | null;
  const talkInput = document.getElementById('halftimeTalkInput') as HTMLTextAreaElement | null;
  const postInput = document.getElementById('postGameNotesInput') as HTMLTextAreaElement | null;

  if (oppInput) oppInput.value = 'Opponent FC';
  if (dateInput) dateInput.value = getLocalTodayIso();
  if (timeInput) timeInput.value = '10:00 AM';
  if (locInput) locInput.value = 'Field 1';
  if (gfInput) gfInput.value = '0';
  if (gaInput) gaInput.value = '0';
  if (talkInput) talkInput.value = '';
  if (postInput) postInput.value = '';

  const formEl = document.getElementById('gameFormationSelect') as HTMLSelectElement | null;
  if (formEl) formEl.value = '4-4-2 Flat';
  const formVal = (formEl && formEl.value) || '4-4-2 Flat';
  const slots = (FORMATIONS as Record<string, any[]>)[formVal] || FORMATIONS['4-4-2 Flat'] || [];
  ctx.setGameLineups({
    1: slots.map((s: any, i: number) => ({ id: 'h1_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' })),
    2: slots.map((s: any, i: number) => ({ id: 'h2_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' }))
  });
  ctx.setGameSubLogs([]);
  if (typeof ctx.setGameMatchStatTags === 'function') ctx.setGameMatchStatTags([]);
  if (typeof ctx.setGameMatchNotes === 'function') ctx.setGameMatchNotes([]);
  if (typeof ctx.setGameHalfDurations === 'function') ctx.setGameHalfDurations({});
  if (typeof ctx.setGameCompletedHalves === 'function') ctx.setGameCompletedHalves([]);
  if (typeof ctx.setIncludeTrainOnlyInGame === 'function') ctx.setIncludeTrainOnlyInGame(false);
  const includeChk = document.getElementById('includeTrainOnlyGameCheckbox') as HTMLInputElement | null;
  if (includeChk) includeChk.checked = false;
  ctx.markGameDirty(false);
  syncEndHalfButtonsView(1, []);
  ctx.renderSubLogList();
  if (typeof ctx.renderGameRoster === 'function') ctx.renderGameRoster();
  ctx.renderGamePitch();
  ctx.renderSessionGameNotesBanner();
  syncGamedayBannerSummary();
}
