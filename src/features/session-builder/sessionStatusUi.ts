import { normalizePlayerAttendanceModel } from '../../shared/utils/evaluation.ts';
import { escapeHtml } from '../../shared/utils/text.ts';

export interface SessionStatusUiContext {
  currentUser: Record<string, any> | null;
  currentUserRole?: string;
  userTeams: string[];
  activeTabKey: string;
  activeTeamName: string;
  userLibraryAccess: { drills: boolean; videos: boolean };
  currentEditingSessionId: string | null;
  currentEditingGameId: string | null;
  savedSessions: Array<Record<string, any>>;
  savedGames: Array<Record<string, any>>;
  rosterPlayers: Array<Record<string, any>>;
  sessionEditBannerDismissed: boolean;
  isSessionReadOnlyView: boolean;
  setIsSessionReadOnlyView: (ro: boolean) => void;
  activeBuilderPhaseTab?: string;
  scrimmageEditUnlocked?: boolean;
  onSaveScrimmageLineupOnly?: () => void;
  hasUnsavedSessionChanges: boolean;
  hasUnsavedGameChanges: boolean;
  setLoadedEditingSessionUpdatedAt: (ts: number) => void;
  setPendingCloudConflictSession: (sess: Record<string, any> | null) => void;
  recordEventAttendanceSnapshot: (meta: Record<string, any>) => void;
  openInBuilderDrillDrawer: () => void;
}

export function syncLiveSessionAttendanceSnapshotTask(ctx: SessionStatusUiContext): void {
  if (!ctx.currentEditingSessionId) return;
  const sessIdx = ctx.savedSessions.findIndex(s => s.id === ctx.currentEditingSessionId);
  if (sessIdx < 0) return;
  const targetSess = ctx.savedSessions[sessIdx];
  const snapshot = ctx.rosterPlayers.map(p => {
    normalizePlayerAttendanceModel(p);
    return {
      name: p.name,
      status: p.attendanceStatus,
      reason: p.attendanceStatus === 'present' ? '' : p.absenceReason || ''
    };
  });
  targetSess.attendanceSnapshot = snapshot;
  targetSess.updatedAt = Date.now();
  ctx.setLoadedEditingSessionUpdatedAt(targetSess.updatedAt);
  ctx.recordEventAttendanceSnapshot({
    eventId: targetSess.id,
    eventType: 'session',
    title: targetSess.title || 'Training Session',
    date: targetSess.date || ''
  });
}

export function hideSessionCloudConflictBannerView(setPendingCloudConflictSession: (sess: null) => void): void {
  const conflictBanner = document.getElementById('sessionCloudConflictBanner');
  if (conflictBanner) conflictBanner.style.display = 'none';
  setPendingCloudConflictSession(null);
}

export function showSessionCloudConflictBannerView(
  cloudSess: Record<string, any> | null | undefined,
  setPendingCloudConflictSession: (sess: Record<string, any> | null) => void
): void {
  const conflictBanner = document.getElementById('sessionCloudConflictBanner');
  const conflictText = document.getElementById('sessionCloudConflictText');
  if (!conflictBanner || !cloudSess) return;
  setPendingCloudConflictSession(JSON.parse(JSON.stringify(cloudSess)));
  if (conflictText) {
    conflictText.textContent =
      '"' + (cloudSess.title || 'This session') + '" was updated on another device while you have unsaved edits open.';
  }
  conflictBanner.style.display = 'flex';
}

export function updateEditingSessionUIView(ctx: SessionStatusUiContext): void {
  const banner = document.getElementById('editingSessionStatusBanner');
  const bannerText = document.getElementById('editingSessionBannerText');
  const saveBtn = document.getElementById('saveSessionBtn');
  const editSavedBtn = document.getElementById('editSavedSessionBtn');
  const savedBadge = document.getElementById('builderSavedStatusBadge');
  const editToolbarActions = document.getElementById('builderEditToolbarActions');
  const toggleCleanBtn = document.getElementById('toggleCleanPreviewBtn');
  const addPartCard = document.getElementById('builderAddPartCard');
  const editableMetaGrid = document.getElementById('sessionEditableMetaGrid');
  const readonlyMetaGrid = document.getElementById('sessionReadOnlyHeaderSummary');
  const headingTitle = document.getElementById('sessionBannerHeadingTitle');
  const creatorMetaEl = document.getElementById('sessionCreatorMetaLabel');
  const stickySaveBtn = document.getElementById('stickyPrimarySaveBtn');
  const isPlayerView = ctx.currentUserRole === 'Player';
  const duplicateBtn = document.getElementById('duplicateCurrentSessionBtn');
  const newBlankBtn = document.getElementById('newBlankSessionBtn');
  const attCard = document.getElementById('sessionAttendanceCard');
  const notesRecBanner = document.getElementById('sessionGameNotesRecBanner');
  const existingSess =
    ctx.currentEditingSessionId && ctx.savedSessions.find(s => s.id === ctx.currentEditingSessionId);
  const isExisting = Boolean(existingSess);

  if (!isExisting && !isPlayerView) ctx.setIsSessionReadOnlyView(false);
  const isReadOnly = isPlayerView || (isExisting && ctx.isSessionReadOnlyView);
  const activePhase = ctx.activeBuilderPhaseTab || 'teamtalk';

  if (banner) {
    banner.style.display = !isPlayerView && isExisting && !isReadOnly && !ctx.sessionEditBannerDismissed ? 'flex' : 'none';
  }
  if (isExisting && !isReadOnly && !isPlayerView && bannerText) {
    const origDate = existingSess && existingSess.date ? ' (' + existingSess.date + ')' : '';
    bannerText.textContent =
      'Editing "' + (existingSess && existingSess.title ? existingSess.title : 'Saved Session') + '"' + origDate + ' — saving updates this Calendar entry in place.';
  }
  if (editSavedBtn) editSavedBtn.style.display = !isPlayerView && isReadOnly ? 'inline-flex' : 'none';
  if (savedBadge) savedBadge.style.display = isReadOnly ? 'inline-flex' : 'none';
  if (editToolbarActions) editToolbarActions.style.display = isReadOnly ? 'none' : 'flex';
  if (duplicateBtn) duplicateBtn.style.display = isPlayerView ? 'none' : 'inline-flex';
  if (newBlankBtn) newBlankBtn.style.display = isPlayerView ? 'none' : 'inline-flex';
  if (toggleCleanBtn) toggleCleanBtn.style.display = isReadOnly ? 'none' : 'inline-flex';
  if (addPartCard) addPartCard.style.display = !isReadOnly && activePhase === 'template' ? 'flex' : 'none';
  if (attCard) attCard.style.display = !isPlayerView && activePhase === 'attendance' ? 'block' : 'none';
  if (notesRecBanner && isPlayerView) notesRecBanner.style.display = 'none';

  const sessTitleVal = ((document.getElementById('sessionTitleInput') as HTMLInputElement | null)?.value || 'Training Session').trim();
  const sessTeamVal = (document.getElementById('sessionTeamSelect') as HTMLSelectElement | null)?.value || ctx.activeTeamName || '';
  const sessDateVal = (document.getElementById('sessionDateInput') as HTMLInputElement | null)?.value || '';
  const sessTimeVal = ((document.getElementById('sessionTimeInput') as HTMLInputElement | null)?.value || '').trim();
  const sessCoachVal = ((document.getElementById('sessionCoachInput') as HTMLInputElement | null)?.value || 'Ambassadors FC Staff').trim();
  const creatorName =
    (existingSess && existingSess.createdByName) ||
    (ctx.currentUser && (ctx.currentUser.displayName || (ctx.currentUser.email ? String(ctx.currentUser.email).split('@')[0] : ''))) ||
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
    saveBtn.textContent = isExisting ? 'Save Changes to Session' : 'Save to Calendar';
  }
  if (stickySaveBtn && ctx.activeTabKey === 'builder') {
    stickySaveBtn.textContent = isReadOnly ? 'Edit Session' : isExisting ? 'Save Changes' : 'Save Session';
  }
}

export function updateStickyActionBarView(ctx: SessionStatusUiContext): void {
  const bar = document.getElementById('stickyBottomActionBar');
  const pill = document.getElementById('unsavedStatusPill');
  const statusText = document.getElementById('unsavedStatusText');
  const primaryBtn = document.getElementById('stickyPrimarySaveBtn') as HTMLButtonElement | null;
  const secondaryBtn = document.getElementById('stickySecondaryActionBtn') as HTMLButtonElement | null;
  if (!bar || !pill || !statusText || !primaryBtn || !secondaryBtn) return;

  const isPlayerView = ctx.currentUserRole === 'Player';
  const showBar = Boolean(
    !isPlayerView &&
      ctx.currentUser &&
      ctx.userTeams.length > 0 &&
      (ctx.activeTabKey === 'builder' || ctx.activeTabKey === 'gameday')
  );
  bar.classList.toggle('visible', showBar);
  if (!showBar) return;

  if (ctx.activeTabKey === 'builder') {
    const isEditingExisting = Boolean(
      ctx.currentEditingSessionId && ctx.savedSessions.some(s => s.id === ctx.currentEditingSessionId)
    );
    const isReadOnly = isEditingExisting && ctx.isSessionReadOnlyView;
    const isScrimmageUnlocked = Boolean(isReadOnly && ctx.scrimmageEditUnlocked);
    pill.classList.toggle('dirty', isScrimmageUnlocked || (!isReadOnly && ctx.hasUnsavedSessionChanges));
    if (isScrimmageUnlocked) {
      statusText.textContent = 'Rearranging Scrimmage Lineups Only';
      primaryBtn.innerHTML = '&#10003; Save Scrimmage Lineup';
      secondaryBtn.style.display = 'none';
      primaryBtn.onclick = () => {
        if (typeof ctx.onSaveScrimmageLineupOnly === 'function') ctx.onSaveScrimmageLineupOnly();
      };
    } else if (isReadOnly) {
      statusText.textContent = 'Saved Session (Clean View)';
      primaryBtn.innerHTML = '&#9998; Edit Session';
      secondaryBtn.style.display = 'none';
      primaryBtn.onclick = () => {
        const btn = document.getElementById('editSavedSessionBtn');
        if (btn) (btn as HTMLElement).click();
      };
    } else {
      statusText.textContent = ctx.hasUnsavedSessionChanges
        ? isEditingExisting
          ? 'Unsaved edits to saved session'
          : 'Unsaved session changes'
        : 'Session saved to Calendar';
      primaryBtn.textContent = isEditingExisting ? 'Save Changes' : 'Save Session';
      secondaryBtn.style.display = ctx.userLibraryAccess.drills ? 'inline-flex' : 'none';
      secondaryBtn.innerHTML = '&#128218; + Drills';
      primaryBtn.onclick = () => {
        const btn = document.getElementById('saveSessionBtn');
        if (btn) (btn as HTMLElement).click();
      };
      secondaryBtn.onclick = () => ctx.openInBuilderDrillDrawer();
    }
  } else if (ctx.activeTabKey === 'gameday') {
    pill.classList.toggle('dirty', ctx.hasUnsavedGameChanges);
    statusText.textContent = ctx.hasUnsavedGameChanges ? 'Unsaved match changes' : 'Game saved to Calendar';
    primaryBtn.textContent = 'Save Game';
    secondaryBtn.style.display = 'inline-flex';
    secondaryBtn.textContent = 'Auto-Fill';
    primaryBtn.onclick = () => {
      const btn = document.getElementById('saveGameBtn');
      if (btn) (btn as HTMLElement).click();
    };
    secondaryBtn.onclick = () => {
      const btn = document.getElementById('autoFillGameHalfBtn');
      if (btn) (btn as HTMLElement).click();
    };
  }
}
