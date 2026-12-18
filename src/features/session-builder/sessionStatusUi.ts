import { normalizePlayerAttendanceModel } from '../../shared/utils/evaluation.ts';
import { escapeHtml, resolveEffectiveSessionCoachName, resolveLoggedInCoachName } from '../../shared/utils/text.ts';
import {
  bindStickyBarPopoverAndProxyHandlers,
  closeAllStickyUpMenus,
  isPlayerProfileViewOpen
} from './stickyBarPopovers.ts';
import { syncGamedayBottomSaveBar } from '../gameday/gamedayBannerUi.ts';
import { syncTopBarBottomCssVar } from './topBarContextUi.ts';

export interface SessionStatusUiContext {
  currentUser: Record<string, any> | null;
  currentUserRole?: string;
  isClubAdmin?: boolean;
  userTeams: string[];
  activeTabKey: string;
  activeFilmSubTab?: 'club' | 'team' | 'drills';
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

export function isSessionBuilderModalOpen(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.getElementById('sessionBuilderModal')?.classList.contains('open'));
}

export function setSessionPlanDetailsExpanded(expanded: boolean): void {
  if (typeof document === 'undefined') return;
  const toggleBtn = document.getElementById('toggleSessionPlanDetailsBtn');
  const drawer = document.getElementById('sessionPlanMetaDrawer');
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
  }
  if (drawer) {
    drawer.hidden = !expanded;
  }
}

export function openSessionBuilderModalView(opts?: { returnTab?: string; scrollToTop?: boolean }): void {
  if (typeof document === 'undefined') return;
  const modal = document.getElementById('sessionBuilderModal');
  if (!modal) return;
  closeAllStickyUpMenus();
  setSessionPlanDetailsExpanded(typeof window !== 'undefined' ? window.innerWidth > 768 : true);
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  document.body?.classList.add('sb-modal-open');
  if (opts?.scrollToTop !== false) {
    const bodyEl = document.getElementById('sessionBuilderModalBody');
    if (bodyEl) bodyEl.scrollTop = 0;
  }
}

function isDesktopBuilderViewport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  return window.innerWidth > 780 && !document.documentElement.classList.contains('mobile-preview-frame');
}

function syncBuilderActionBarPlacement(useDesktopBottomBar: boolean): void {
  if (typeof document === 'undefined') return;
  const pill = document.getElementById('unsavedStatusPill');
  const builderGroup = document.querySelector<HTMLElement>('.sticky-ctx-group[data-sticky-ctx="builder"]');
  const stickyInner = document.querySelector<HTMLElement>('#stickyBottomActionBar .sticky-action-inner');
  const stickyControls = document.querySelector<HTMLElement>('#stickyBottomActionBar .sticky-action-controls');
  const previewLeft = document.getElementById('builderPreviewBarLeft');
  const previewRight = document.getElementById('builderPreviewBarRight');
  if (useDesktopBottomBar && previewLeft && previewRight) {
    if (pill && pill.parentElement !== previewLeft) previewLeft.appendChild(pill);
    if (builderGroup && builderGroup.parentElement !== previewRight) previewRight.appendChild(builderGroup);
    document.body?.classList.add('sb-desktop-bottom-bar');
    return;
  }
  if (stickyInner && pill && pill.parentElement !== stickyInner) {
    if (stickyControls && stickyControls.parentElement === stickyInner) {
      stickyInner.insertBefore(pill, stickyControls);
    } else {
      stickyInner.appendChild(pill);
    }
  }
  if (stickyControls && builderGroup && builderGroup.parentElement !== stickyControls) {
    stickyControls.insertBefore(builderGroup, stickyControls.firstChild);
  }
  document.body?.classList.remove('sb-desktop-bottom-bar');
}

export function closeSessionBuilderModalView(): void {
  if (typeof document === 'undefined') return;
  closeAllStickyUpMenus();
  const modal = document.getElementById('sessionBuilderModal');
  if (modal) {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  }
  syncBuilderActionBarPlacement(false);
  document.body?.classList.remove('sb-modal-open');
  document.body?.classList.remove('sb-has-preview-bar');
  document.body?.classList.remove('mpn-outline-open');
  document.body?.classList.remove('clean-preview-mode');
  document.body?.classList.remove('clean-preview-show-lineup');
  syncTopBarBottomCssVar();
}

export function bindSessionBuilderModalCloseHandlers(opts: {
  updateStickyActionBar: () => void;
  openInBuilderDrillDrawer?: (opts?: any) => void;
  showToast: (msg: string) => void;
}): () => void {
  const closeSessionBuilderModal = () => {
    closeSessionBuilderModalView();
    opts.updateStickyActionBar();
  };
  const closeBtn = document.getElementById('closeSessionBuilderModalBtn');
  if (closeBtn) closeBtn.onclick = closeSessionBuilderModal;
  const togglePlanBtn = document.getElementById('toggleSessionPlanDetailsBtn');
  if (togglePlanBtn) {
    togglePlanBtn.onclick = () => {
      if (typeof window !== 'undefined' && window.innerWidth > 768) return;
      const isExpanded = togglePlanBtn.getAttribute('aria-expanded') === 'true';
      setSessionPlanDetailsExpanded(!isExpanded);
    };
  }
  const backdrop = document.getElementById('sessionBuilderModal');
  if (backdrop) {
    backdrop.addEventListener('click', e => {
      if (e.target !== backdrop) return;
      if (document.getElementById('unsavedStatusPill')?.classList.contains('dirty')) {
        opts.showToast('Unsaved session edits — click Save or × to close.');
        return;
      }
      closeSessionBuilderModal();
    });
  }
  bindStickyBarPopoverAndProxyHandlers({
    closeSessionBuilderModal,
    openInBuilderDrillDrawer: opts.openInBuilderDrillDrawer,
    updateStickyActionBar: opts.updateStickyActionBar
  });
  return closeSessionBuilderModal;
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

export function updateStickyActionBarView(ctx: SessionStatusUiContext): void {
  const bar = document.getElementById('stickyBottomActionBar');
  const pill = document.getElementById('unsavedStatusPill');
  const statusText = document.getElementById('unsavedStatusText');
  if (!bar || !pill || !statusText) return;

  const approvalBlocked = document.getElementById('pendingAdminApprovalGate')?.style.display === 'block';
  const pendingTeamBlocked = document.getElementById('pendingTeamAccessGate')?.style.display === 'block';
  const hasWorkspaceAccess = Boolean(ctx.currentUser && ctx.userTeams.length > 0 && !approvalBlocked && !pendingTeamBlocked);
  const isPlayerView = ctx.currentUserRole === 'Player';
  const builderOpen = isSessionBuilderModalOpen();
  const profileOpen = !builderOpen && isPlayerProfileViewOpen();
  const attendanceSummaryOpen = Boolean(document.getElementById('loadSummaryModal')?.classList.contains('active'));

  let activeCtx = '';
  if (hasWorkspaceAccess) {
    if (builderOpen && !isPlayerView) {
      activeCtx = 'builder';
    } else if (profileOpen) {
      activeCtx = 'profile';
    } else if (attendanceSummaryOpen) {
      activeCtx = '';
    } else if (ctx.activeTabKey === 'gameday' && !isPlayerView) {
      activeCtx = 'gameday';
    } else if (ctx.activeTabKey === 'roster' && !isPlayerView) {
      activeCtx = 'roster';
    }
  }

  const inDrillsView = Boolean(
    hasWorkspaceAccess &&
    !builderOpen &&
    !profileOpen &&
    !attendanceSummaryOpen &&
    (ctx.activeTabKey === 'drills' || (ctx.activeTabKey === 'videos' && ctx.activeFilmSubTab === 'drills')) &&
    !isPlayerView &&
    ctx.currentUserRole !== 'Team Manager' &&
    ctx.userLibraryAccess.drills
  );
  const canAddDrill = Boolean(inDrillsView && document.getElementById('adminAddNewDrillBtn')?.style.display !== 'none');
  const drillAddBottomBar = document.getElementById('drillAddBottomBar');
  if (drillAddBottomBar) drillAddBottomBar.classList.toggle('visible', canAddDrill);
  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.toggle('has-drill-add-bottom-bar', canAddDrill);
  }
  if (canAddDrill) syncTopBarBottomCssVar();
  syncGamedayBottomSaveBar(activeCtx === 'gameday', Boolean(ctx.hasUnsavedGameChanges));

  const previewBarRow = document.getElementById('builderPreviewBarRow');
  const togglePreviewBtn = document.getElementById('toggleCleanPreviewBtn');
  const useDesktopBottomBar = activeCtx === 'builder' && isDesktopBuilderViewport();
  syncBuilderActionBarPlacement(useDesktopBottomBar);
  bar.classList.toggle('visible', Boolean(activeCtx) && !useDesktopBottomBar);
  document.querySelectorAll<HTMLElement>('.sticky-ctx-group').forEach(group => {
    const isMatch = group.getAttribute('data-sticky-ctx') === activeCtx;
    group.classList.toggle('active', isMatch);
  });
  const syncCleanPreviewBar = (opts: {
    inBuilder: boolean;
    isReadOnly: boolean;
    isScrimmageUnlocked: boolean;
  }) => {
    const swapHintEl = document.getElementById('cleanPreviewSwapHint');
    const benchBtn = document.getElementById('cleanPreviewBenchToggleBtn') as HTMLButtonElement | null;
    const saveSwapsBtn = document.getElementById('cleanPreviewSaveSwapsBtn') as HTMLButtonElement | null;
    const inCleanPreview = opts.inBuilder && Boolean(document.body?.classList.contains('clean-preview-mode'));
    const hasScrimmage = Boolean(document.querySelector('#sessionBuilderModal .scrimmage-pitch'));
    const canSwap = inCleanPreview && !isPlayerView && hasScrimmage;
    if (swapHintEl) {
      swapHintEl.style.display = canSwap ? 'inline-flex' : 'none';
    }
    if (benchBtn) {
      benchBtn.style.display = 'none';
      document.body?.classList.remove('clean-preview-show-lineup');
    }
    if (saveSwapsBtn) {
      const hasPendingSave = inCleanPreview && !isPlayerView && (ctx.hasUnsavedSessionChanges || opts.isScrimmageUnlocked);
      saveSwapsBtn.style.display = hasPendingSave ? 'inline-flex' : 'none';
      saveSwapsBtn.textContent = opts.isReadOnly ? '✓ Save Lineup' : '✓ Save Changes';
      saveSwapsBtn.onclick = () => {
        if (opts.isReadOnly) {
          if (typeof ctx.onSaveScrimmageLineupOnly === 'function') ctx.onSaveScrimmageLineupOnly();
        } else {
          document.getElementById('saveSessionBtn')?.click();
        }
      };
    }
  };

  if (!activeCtx) {
    if (previewBarRow) previewBarRow.classList.remove('visible');
    if (togglePreviewBtn) togglePreviewBtn.style.display = 'inline-flex';
    document.body?.classList.remove('sb-has-preview-bar');
    syncCleanPreviewBar({ inBuilder: false, isReadOnly: true, isScrimmageUnlocked: false });
    closeAllStickyUpMenus();
    syncTopBarBottomCssVar();
    return;
  }

  if (activeCtx === 'builder') {
    pill.style.display = 'inline-flex';
    const isEditingExisting = Boolean(
      ctx.currentEditingSessionId && ctx.savedSessions.some(s => s.id === ctx.currentEditingSessionId)
    );
    const isReadOnly = isEditingExisting && ctx.isSessionReadOnlyView;
    const isScrimmageUnlocked = Boolean(
      isReadOnly && !isPlayerView && (ctx.scrimmageEditUnlocked || ctx.hasUnsavedSessionChanges)
    );
    const showPreviewBtn = true;
    const showPreviewBar = useDesktopBottomBar || showPreviewBtn;
    const editActions = document.getElementById('builderEditToolbarActions');
    const editSavedBtn = document.getElementById('editSavedSessionBtn');
    const scrimmageSaveBtn = document.getElementById('stickySaveScrimmageOnlyBtn') as HTMLButtonElement | null;
    const savedBadge = document.getElementById('builderSavedStatusBadge');
    pill.classList.toggle('dirty', isScrimmageUnlocked || (!isReadOnly && ctx.hasUnsavedSessionChanges));
    if (togglePreviewBtn) togglePreviewBtn.style.display = showPreviewBtn ? 'inline-flex' : 'none';
    if (previewBarRow) previewBarRow.classList.toggle('visible', showPreviewBar);
    document.body?.classList.toggle('sb-has-preview-bar', showPreviewBar);

    if (isScrimmageUnlocked) {
      pill.style.display = 'inline-flex';
      statusText.textContent = 'Unsaved scrimmage changes';
      if (savedBadge) savedBadge.style.display = 'none';
      if (editActions) {
        editActions.style.display = 'none';
        editActions.classList.remove('active');
      }
      if (editSavedBtn) editSavedBtn.style.display = 'none';
      if (scrimmageSaveBtn) {
        scrimmageSaveBtn.style.display = 'inline-flex';
        scrimmageSaveBtn.onclick = () => {
          if (typeof ctx.onSaveScrimmageLineupOnly === 'function') ctx.onSaveScrimmageLineupOnly();
        };
      }
    } else if (isReadOnly) {
      pill.style.display = 'none';
      statusText.textContent = '';
      if (savedBadge) savedBadge.style.display = 'inline-flex';
      if (editActions) {
        editActions.style.display = 'none';
        editActions.classList.remove('active');
      }
      if (editSavedBtn) editSavedBtn.style.display = 'inline-flex';
      if (scrimmageSaveBtn) scrimmageSaveBtn.style.display = 'none';
    } else {
      pill.style.display = 'inline-flex';
      statusText.textContent = ctx.hasUnsavedSessionChanges ? 'Unsaved changes' : 'Session saved';
      if (savedBadge) savedBadge.style.display = 'none';
      if (editActions) {
        editActions.style.display = 'inline-flex';
        editActions.classList.add('active');
      }
      if (editSavedBtn) editSavedBtn.style.display = 'none';
      if (scrimmageSaveBtn) scrimmageSaveBtn.style.display = 'none';
    }
    syncCleanPreviewBar({ inBuilder: true, isReadOnly, isScrimmageUnlocked });
    syncTopBarBottomCssVar();
    return;
  }

  syncCleanPreviewBar({ inBuilder: false, isReadOnly: true, isScrimmageUnlocked: false });

  if (previewBarRow) previewBarRow.classList.remove('visible');
  if (togglePreviewBtn) togglePreviewBtn.style.display = 'inline-flex';
  document.body?.classList.remove('sb-has-preview-bar');

  pill.classList.remove('dirty');
  if (activeCtx === 'gameday' && ctx.hasUnsavedGameChanges) {
    pill.style.display = 'inline-flex';
    pill.classList.add('dirty');
    statusText.textContent = 'Unsaved match changes';
  } else if (activeCtx === 'profile') {
    pill.style.display = 'inline-flex';
    const playerName = (document.getElementById('playerAttModalName')?.textContent || '').trim();
    statusText.textContent = playerName || '360° Player Profile';
    const saveProfileProxy = document.getElementById('stickyProfileSaveBtn');
    if (saveProfileProxy) {
      saveProfileProxy.style.display = 'inline-flex';
      saveProfileProxy.innerHTML = '&#10003; Save Profile &amp; Sync';
    }
  } else {
    pill.style.display = 'none';
    statusText.textContent = '';
  }
  syncTopBarBottomCssVar();
}

