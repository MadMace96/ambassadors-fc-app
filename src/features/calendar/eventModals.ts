import type { GameRecord, PlayerRecord, SessionPart, SessionRecord } from '../../shared/contracts.ts';
import { escapeHtml, getLocalTodayIso, resolveEffectiveSessionCoachName, resolveLoggedInCoachName } from '../../shared/utils/text.ts';
import { ensureStandardTeamTalkPart } from '../session-builder/templates.ts';

export interface PendingDeleteCalEvent {
  kind: 'game' | 'session';
  id: string;
  matchKey: string;
  matchingCount: number;
  seriesArmed: boolean;
}

export interface DuplicateSessionContext {
  rosterPlayers: Array<PlayerRecord & Record<string, any>>;
  resetEditingState: () => void;
  setCurrentSessionParts: (parts: SessionPart[]) => void;
  markSessionDirty: (dirty: boolean) => void;
  renderRoster: () => void;
  renderSessionParts: () => void;
  switchTab: (tabKey: string) => void;
  showToast: (msg: string) => void;
}

export function duplicateSessionIntoBuilder(
  sourceSession: SessionRecord | null | undefined,
  ctx: DuplicateSessionContext
): void {
  if (!sourceSession) return;
  if (typeof document !== 'undefined' && document.body && document.body.classList.contains('player-readonly-mode')) {
    ctx.showToast('Session Builder is locked in Player View.');
    return;
  }
  ctx.resetEditingState();
  const baseTitle = String(sourceSession.title || 'Training Session').replace(/\s*\(Copy\)$/i, '');
  const titleInp = document.getElementById('sessionTitleInput') as HTMLInputElement | null;
  const dateInp = document.getElementById('sessionDateInput') as HTMLInputElement | null;
  const sessTimeEl = document.getElementById('sessionTimeInput') as HTMLInputElement | null;
  const coachInp = document.getElementById('sessionCoachInput') as HTMLInputElement | null;
  if (titleInp) titleInp.value = baseTitle + ' (Copy)';
  if (dateInp) dateInp.value = getLocalTodayIso();
  if (sessTimeEl) sessTimeEl.value = sourceSession.time || '';
  if (coachInp) coachInp.value = resolveLoggedInCoachName(undefined, resolveEffectiveSessionCoachName(sourceSession.coach, sourceSession.createdByName));

  const rawCloned = (Array.isArray(sourceSession.parts) ? JSON.parse(JSON.stringify(sourceSession.parts)) : []).map(
    (part: Record<string, any>, idx: number) => {
      if (!part || typeof part !== 'object') return part;
      const copy = Object.assign({}, part);
      delete copy.comments;
      copy.id = 'part_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).slice(2, 5);
      return copy;
    }
  );
  const srcHidden = Array.isArray(sourceSession.hiddenPhaseTabs) ? sourceSession.hiddenPhaseTabs : [];
  const clonedParts = (srcHidden.includes('teamtalk')
    ? rawCloned
    : ensureStandardTeamTalkPart(rawCloned, sourceSession.sessionCoachingPoints || '')) as SessionPart[];
  ctx.setCurrentSessionParts(clonedParts);

  ctx.rosterPlayers.forEach(p => {
    p.present = true;
    p.attendanceStatus = 'present';
    p.absenceReason = '';
  });
  ctx.markSessionDirty(true);
  ctx.renderRoster();
  ctx.renderSessionParts();
  ctx.switchTab('builder');
  ctx.showToast('Cloned "' + baseTitle + '" with fresh attendance — pick date & Save!');
}

export function openCalendarAddEventModalView(
  isoDate: string,
  defaultKind: string,
  ctx: { userTeams: string[]; activeTeamName: string }
): void {
  if (typeof document !== 'undefined' && document.body && document.body.classList.contains('player-readonly-mode')) {
    return;
  }
  const modal = document.getElementById('calendarAddEventModal');
  const teamSel = document.getElementById('calEvTeamSelect') as HTMLSelectElement | null;
  const dateInp = document.getElementById('calEvDateInput') as HTMLInputElement | null;
  const timeInp = document.getElementById('calEvTimeInput') as HTMLInputElement | null;
  const titleInp = document.getElementById('calEvTitleInput') as HTMLInputElement | null;
  const locInp = document.getElementById('calEvLocationInput') as HTMLInputElement | null;
  const subEl = document.getElementById('calEvModalDateSubtitle');
  if (!modal) return;

  const targetIso = isoDate || getLocalTodayIso();
  const kind = defaultKind === 'game' ? 'game' : 'session';
  modal.dataset.eventKind = kind;

  if (teamSel) {
    const availableTeams = ctx.userTeams.length ? ctx.userTeams : ctx.activeTeamName ? [ctx.activeTeamName] : [];
    teamSel.innerHTML = availableTeams.length
      ? availableTeams
          .map(
            t =>
              '<option value="' + escapeHtml(t) + '"' + (t === ctx.activeTeamName ? ' selected' : '') + '>' +
              escapeHtml(t) +
              '</option>'
          )
          .join('')
      : '<option value="">No Teams Assigned</option>';
  }
  if (dateInp) dateInp.value = targetIso;
  if (timeInp) timeInp.value = kind === 'game' ? '10:00 AM' : '5:30 PM';
  if (titleInp) titleInp.value = '';
  if (locInp) locInp.value = 'Field 1';
  if (subEl) {
    const dObj = new Date(targetIso + 'T12:00:00');
    subEl.textContent = isNaN(dObj.getTime())
      ? targetIso
      : dObj.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
  }

  const syncCalEvKindUI = (activeKind: string) => {
    modal.dataset.eventKind = activeKind;
    const sessBtn = document.getElementById('calEvKindSessionBtn');
    const gameBtn = document.getElementById('calEvKindGameBtn');
    const titleLbl = document.getElementById('calEvTitleLabel');
    const locWrap = document.getElementById('calEvLocationWrap');
    const structWrap = document.getElementById('calEvSessionStructureWrap');
    const saveOpenBtn = document.getElementById('calEvSaveAndOpenBtn');

    if (sessBtn) {
      const isSess = activeKind === 'session';
      sessBtn.className = isSess ? 'cal-ev-tab active' : 'cal-ev-tab';
      sessBtn.setAttribute('aria-selected', isSess ? 'true' : 'false');
    }
    if (gameBtn) {
      const isGame = activeKind === 'game';
      gameBtn.className = isGame ? 'cal-ev-tab active' : 'cal-ev-tab';
      gameBtn.setAttribute('aria-selected', isGame ? 'true' : 'false');
    }
    if (titleLbl) titleLbl.textContent = activeKind === 'game' ? 'Opponent Name' : 'Session Title / Topic (Optional)';
    if (titleInp) {
      titleInp.placeholder =
        activeKind === 'game' ? 'e.g. Force SC' : 'e.g. First Touch & Finishing (or leave blank to fill later)';
    }
    if (locWrap) locWrap.style.display = activeKind === 'game' ? 'block' : 'none';
    if (structWrap) structWrap.style.display = activeKind === 'session' ? 'block' : 'none';
    if (saveOpenBtn) saveOpenBtn.textContent = activeKind === 'game' ? 'Save & Open Game Day' : 'Save & Build Now';
  };

  syncCalEvKindUI(kind);

  const sessKindBtn = document.getElementById('calEvKindSessionBtn');
  const gameKindBtn = document.getElementById('calEvKindGameBtn');
  if (sessKindBtn) {
    sessKindBtn.onclick = () => {
      if (timeInp && (!timeInp.value || timeInp.value === '10:00 AM')) timeInp.value = '5:30 PM';
      syncCalEvKindUI('session');
    };
  }
  if (gameKindBtn) {
    gameKindBtn.onclick = () => {
      if (timeInp && (!timeInp.value || timeInp.value === '5:30 PM')) timeInp.value = '10:00 AM';
      syncCalEvKindUI('game');
    };
  }

  modal.classList.add('open');
  if (timeInp) setTimeout(() => timeInp.focus(), 40);
}

export function closeCalendarAddEventModalView(): void {
  const modal = document.getElementById('calendarAddEventModal');
  if (modal) modal.classList.remove('open');
}

export interface DeleteCalendarModalState {
  getPending: () => PendingDeleteCalEvent | null;
  setPending: (next: PendingDeleteCalEvent | null) => void;
  getTimer: () => ReturnType<typeof setTimeout> | null;
  setTimer: (next: ReturnType<typeof setTimeout> | null) => void;
}

export function resetSeriesDeleteArmStateView(state: DeleteCalendarModalState): void {
  const timer = state.getTimer();
  if (timer) {
    clearTimeout(timer);
    state.setTimer(null);
  }
  const pending = state.getPending();
  if (pending) pending.seriesArmed = false;
  const seriesBtn = document.getElementById('confirmDeleteSeriesCalEvBtn');
  if (seriesBtn) {
    seriesBtn.classList.remove('cal-delete-series-armed');
    if (seriesBtn.dataset.baseLabel) seriesBtn.textContent = seriesBtn.dataset.baseLabel;
  }
}

export function openDeleteCalendarEventModalView(
  kind: string,
  id: string,
  ctx: {
    savedGames: GameRecord[];
    savedSessions: SessionRecord[];
    activeTeamName: string;
    state: DeleteCalendarModalState;
  }
): void {
  const modal = document.getElementById('deleteCalendarEventModal');
  const titleEl = document.getElementById('delCalEvModalTitle');
  const summaryEl = document.getElementById('delCalEvModalSummary');
  const singleBtn = document.getElementById('confirmDeleteSingleCalEvBtn');
  const seriesWrap = document.getElementById('delCalSeriesGuardrailWrap');
  const seriesBtn = document.getElementById('confirmDeleteSeriesCalEvBtn');
  if (!modal || !summaryEl) return;

  const isGame = kind === 'game';
  const target: (GameRecord & { team?: string }) | (SessionRecord & { team?: string }) | undefined = isGame
    ? ctx.savedGames.find(g => g.id === id)
    : ctx.savedSessions.find(s => s.id === id);
  if (!target) return;

  const gameTarget = target as GameRecord & { team?: string };
  const sessTarget = target as SessionRecord & { team?: string };
  const labelTitle = isGame ? 'vs ' + (gameTarget.opponent || 'Opponent FC') : sessTarget.title || 'Training Session';
  const teamLabel = target.team || ctx.activeTeamName || 'Team';
  const matchKey = isGame
    ? String(gameTarget.opponent || '').trim().toLowerCase()
    : String(sessTarget.title || '').trim().toLowerCase();
  const matchingCount = isGame
    ? ctx.savedGames.filter(g => String(g.opponent || '').trim().toLowerCase() === matchKey).length
    : ctx.savedSessions.filter(s => String(s.title || '').trim().toLowerCase() === matchKey).length;

  ctx.state.setPending({ kind: isGame ? 'game' : 'session', id, matchKey, matchingCount, seriesArmed: false });
  resetSeriesDeleteArmStateView(ctx.state);

  if (titleEl) titleEl.textContent = isGame ? 'Delete Game from Calendar?' : 'Delete Session from Calendar?';
  summaryEl.innerHTML =
    '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:4px;">' +
      '<span class="badge ' + (isGame ? 'badge-emerald' : 'badge-navy') + '">' + (isGame ? 'GAME' : 'SESSION') + '</span>' +
      '<span class="badge badge-amber">' + escapeHtml(teamLabel) + '</span>' +
      (matchingCount > 1 ? '<span class="badge badge-red">Series &bull; ' + matchingCount + ' occurrences</span>' : '<span class="badge">Single Event</span>') +
    '</div>' +
    '<div style="font-weight:900;color:#0A2647;margin-bottom:2px;">' + escapeHtml(labelTitle) + '</div>' +
    '<div style="font-size:0.75rem;color:#64748b;">' +
      escapeHtml(target.date || 'Unscheduled') + (target.time ? ' • ' + escapeHtml(target.time) : '') +
    '</div>';

  if (singleBtn) singleBtn.textContent = isGame ? 'Delete This Game Only' : 'Delete This Session Only';
  if (seriesWrap && seriesBtn) {
    if (matchingCount > 1 && matchKey) {
      const baseLbl = 'Delete All ' + matchingCount + ' "' + labelTitle.slice(0, 20) + (labelTitle.length > 20 ? '…' : '') + '"';
      seriesBtn.dataset.baseLabel = baseLbl;
      seriesBtn.textContent = baseLbl;
      seriesWrap.style.display = 'flex';
    } else {
      seriesBtn.dataset.baseLabel = '';
      seriesWrap.style.display = 'none';
    }
  }
  modal.classList.add('open');
}

export function closeDeleteCalendarEventModalView(state: DeleteCalendarModalState): void {
  resetSeriesDeleteArmStateView(state);
  const modal = document.getElementById('deleteCalendarEventModal');
  if (modal) modal.classList.remove('open');
  state.setPending(null);
}
