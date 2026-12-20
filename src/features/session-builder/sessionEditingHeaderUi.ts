import { escapeHtml, resolveEffectiveSessionCoachName, resolveLoggedInCoachName } from '../../shared/utils/text.ts';
import type { SessionStatusUiContext } from './sessionStatusUi.ts';

export function updateEditingSessionUIView(ctx: SessionStatusUiContext): void {
  const bannerText = document.getElementById('editingSessionBannerText');
  const saveBtn = document.getElementById('saveSessionBtn');
  const editSavedBtn = document.getElementById('editSavedSessionBtn');
  const savedBadge = document.getElementById('builderSavedStatusBadge');
  const editToolbarActions = document.getElementById('builderEditToolbarActions');
  const addPartCard = document.getElementById('builderAddPartCard');
  const editableMetaGrid = document.getElementById('sessionEditableMetaGrid');
  const readonlyMetaGrid = document.getElementById('sessionReadOnlyHeaderSummary');
  const headingTitle = document.getElementById('sessionBannerHeadingTitle');
  const creatorMetaEl = document.getElementById('sessionCreatorMetaLabel');
  const isPlayerView = ctx.currentUserRole === 'Player';
  const duplicateBtn = document.getElementById('duplicateCurrentSessionBtn');
  const newBlankBtn = document.getElementById('newBlankSessionBtn');
  const saveCopyBtn = document.getElementById('saveAsNewSessionCopyBtn');
  const startFreshBtn = document.getElementById('exitEditingSessionModeBtn');
  const deleteSessBtn = document.getElementById('deleteCurrentSessionBtn');
  const dangerDivider = document.getElementById('stickyEditSessionDangerDivider');
  const attCard = document.getElementById('sessionAttendanceCard');
  const notesRecBanner = document.getElementById('sessionGameNotesRecBanner');
  const existingSess =
    ctx.currentEditingSessionId && ctx.savedSessions.find(s => s.id === ctx.currentEditingSessionId);
  const isExisting = Boolean(existingSess);

  if (!isExisting && !isPlayerView) ctx.setIsSessionReadOnlyView(false);
  const isReadOnly = isPlayerView || (isExisting && ctx.isSessionReadOnlyView);
  const activePhase = ctx.activeBuilderPhaseTab || 'teamtalk';
  const showSavedEditActions = !isPlayerView && isExisting && !isReadOnly;

  if (bannerText) {
    if (showSavedEditActions) {
      const origDate = existingSess && existingSess.date ? ' (' + existingSess.date + ')' : '';
      bannerText.textContent =
        'Editing "' + (existingSess && existingSess.title ? existingSess.title : 'Saved Session') + '"' + origDate + ' — saving updates this session in place.';
    } else {
      bannerText.textContent = 'Manage, duplicate, or reset this session plan.';
    }
  }
  if (editSavedBtn) editSavedBtn.style.display = !isPlayerView && isReadOnly ? 'inline-flex' : 'none';
  if (savedBadge) savedBadge.style.display = !isPlayerView && isReadOnly ? 'inline-flex' : 'none';
  if (editToolbarActions) {
    editToolbarActions.style.display = isReadOnly ? 'none' : 'inline-flex';
    editToolbarActions.classList.toggle('active', !isReadOnly);
  }
  if (duplicateBtn) duplicateBtn.style.display = isPlayerView ? 'none' : 'flex';
  if (newBlankBtn) newBlankBtn.style.display = isPlayerView ? 'none' : 'flex';
  if (saveCopyBtn) saveCopyBtn.style.display = showSavedEditActions ? 'flex' : 'none';
  if (startFreshBtn) startFreshBtn.style.display = showSavedEditActions ? 'flex' : 'none';
  if (deleteSessBtn) deleteSessBtn.style.display = showSavedEditActions ? 'flex' : 'none';
  if (dangerDivider) dangerDivider.style.display = showSavedEditActions ? 'block' : 'none';
  if (addPartCard) addPartCard.style.display = 'none';
  if (attCard) attCard.style.display = !isPlayerView && activePhase === 'attendance' ? 'block' : 'none';
  if (notesRecBanner && isPlayerView) notesRecBanner.style.display = 'none';

  const sessTitleVal = ((document.getElementById('sessionTitleInput') as HTMLInputElement | null)?.value || 'Training Session').trim();
  const sessTeamVal = (document.getElementById('sessionTeamSelect') as HTMLSelectElement | null)?.value || ctx.activeTeamName || '';
  const sessDateVal = (document.getElementById('sessionDateInput') as HTMLInputElement | null)?.value || '';
  const sessTimeVal = ((document.getElementById('sessionTimeInput') as HTMLInputElement | null)?.value || '').trim();
  const coachInputEl = document.getElementById('sessionCoachInput') as HTMLInputElement | null;
  const loggedInCoach = resolveLoggedInCoachName(ctx.currentUser);
  if (coachInputEl && !isReadOnly && !coachInputEl.value.trim() && loggedInCoach) {
    coachInputEl.value = loggedInCoach;
  }
  const sessCoachVal = resolveEffectiveSessionCoachName(
    coachInputEl?.value,
    existingSess ? existingSess.createdByName : undefined,
    ctx.currentUser
  );
  const creatorName =
    (existingSess && existingSess.createdByName) ||
    loggedInCoach ||
    sessCoachVal;

  if (creatorMetaEl) {
    creatorMetaEl.textContent = isExisting
      ? 'Created by ' + creatorName
      : 'New Session • Author: ' + creatorName;
  }

  if (headingTitle) {
    headingTitle.textContent = isReadOnly ? sessTitleVal || 'Training Session' : 'Session Plan';
  }
  if (editableMetaGrid) {
    editableMetaGrid.style.display = isReadOnly ? 'none' : 'grid';
  }
  if (readonlyMetaGrid) {
    if (isReadOnly) {
      readonlyMetaGrid.style.display = 'grid';
      readonlyMetaGrid.innerHTML =
        '<div class="session-readonly-meta-chip"><span class="session-meta-label">Team</span><div class="session-readonly-val">' + escapeHtml(sessTeamVal || 'Team') + '</div></div>' +
        '<div class="session-readonly-meta-chip"><span class="session-meta-label">Date</span><div class="session-readonly-val">' + escapeHtml(sessDateVal || 'TBD') + '</div></div>' +
        (sessTimeVal ? '<div class="session-readonly-meta-chip"><span class="session-meta-label">Time</span><div class="session-readonly-val">' + escapeHtml(sessTimeVal) + '</div></div>' : '') +
        '<div class="session-readonly-meta-chip"><span class="session-meta-label">Coach</span><div class="session-readonly-val">' + escapeHtml(sessCoachVal) + '</div></div>' +
        (creatorName ? '<div class="session-readonly-meta-chip"><span class="session-meta-label">Created By</span><div class="session-readonly-val">' + escapeHtml(creatorName) + '</div></div>' : '');
    } else {
      readonlyMetaGrid.style.display = 'none';
      readonlyMetaGrid.innerHTML = '';
    }
  }

  if (saveBtn) {
    saveBtn.textContent = isExisting ? 'Save Changes' : 'Save Session';
  }
}
