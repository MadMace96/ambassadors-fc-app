import { disconnectGoogleDriveAccount } from '../../core/driveOAuthClient.ts';
import { notifyNavigationTabChanged } from '../../core/navigationHistory.ts';
import { CLUB_ADMIN_EMAIL } from '../../shared/constants.ts';
import { escapeHtml, getLocalTodayIso, isPlaceholderCoachName, resolveLoggedInCoachName } from '../../shared/utils/text.ts';
import {
  ADMIN_PREVIEW_ROLES, computeUserPermissions, getEffectiveAdminPreviewRole,
  isInviteTokenRevoked, markCoachInviteAccepted, parseAndRedeemJoinCodes,
  saveUserAccessProfile, type AdminPreviewRole, type PermissionsRegistryContext
} from './permissions.ts';
import { closeSessionBuilderModalView, isSessionBuilderModalOpen, openSessionBuilderModalView } from '../session-builder/sessionStatusUi.ts';
import { enhanceBuilderPhaseTabsForMobile } from '../session-builder/mobilePhaseNav.ts';
import { closeTransientOverlayModals, initTopBarAndSheetControls, syncInboxTriggerControls, syncPrimaryNavAndDeveloperUi } from '../session-builder/topBarContextUi.ts';
import { setActiveGamedaySubpage, syncGamedaySubpageRoleAccess } from '../session-builder/stickyBarPopovers.ts';
import { syncMobileNavDrawerState } from './mobileNavDrawer.ts';

export interface SessionAccessContext extends PermissionsRegistryContext {
  auth: any;
  dirtyTabTracker: { setActiveTab: (tab: string) => void; consumeDirty: (tab: string) => void };
  getCurrentUser: () => Record<string, any> | null;
  setCurrentUser: (user: Record<string, any> | null) => void;
  setIsDemoUser: (demo: boolean) => void;
  setIsClubAdmin: (admin: boolean) => void;
  getCurrentUserRole: () => string;
  setCurrentUserRole: (role: string) => void;
  getUserTeams: () => string[];
  setUserTeams: (teams: string[]) => void;
  getUserLibraryAccess: () => { drills: boolean; videos: boolean };
  setUserLibraryAccess: (access: { drills: boolean; videos: boolean }) => void;
  getActiveTeamName: () => string;
  setActiveTeamName: (name: string) => void;
  getActiveTabKey: () => string;
  setActiveTabKey: (tab: string) => void;
  getActiveFilmSubTab?: () => 'club' | 'team' | 'drills';
  setActiveFilmSubTab?: (tab: 'club' | 'team' | 'drills') => void;
  getActiveUrlInviteToken: () => string;
  setActiveUrlInviteToken: (token: string) => void;
  canManageMasterRosterDeletes: () => boolean;
  clearActiveTeamMemoryLists: () => void;
  saveAdminViewModePrefs?: () => void;
  syncAllClubTeamsFromCloud?: () => Promise<void> | void;
  loadSessionIntoBuilder?: (sess: Record<string, any>) => void;
  getSavedSessions?: () => Array<Record<string, any>>;
  getCurrentEditingSessionId?: () => string | null;
  getCalendarHiddenTeams?: () => string[];
  getBadgeCounts: () => { gamesCount: number; drillsCount: number; videosCount: number; rosterCount: number };
  loadTeamStateFromStorage: (teamName: string) => void;
  persistCurrentTeamState: (opts?: Record<string, any>) => Promise<void> | void;
  syncUserRegistrationToCloud?: (email: string, profileUpdates?: Record<string, any> | null, inviteToken?: string) => Promise<boolean> | void;
  refreshClubDocFromCloud?: () => Promise<void> | void;
  attachFirestoreClubSync: () => Promise<void> | void;
  syncDrillsFromGoogleSheet: () => Promise<void> | void;
  syncLocalDrillMediaFiles?: () => Promise<void> | void;
  syncDrillsFromDriveFolder?: () => Promise<void> | void;
  renderCalendar: () => void;
  renderRoster: () => void;
  renderSessionGameNotesBanner: () => void;
  renderSessionParts: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  renderDrillLibrary: () => void;
  renderVideoLibrary: () => void;
  renderSettingsPanel: () => void;
  updateStickyActionBar: () => void;
  refreshNotificationsBadge?: () => void;
  maybePromptRoleOnboarding?: () => void;
  openRoleOnboardingGuide?: (initialRole?: string) => void;
  renderHomeWorkspace?: () => void;
  showToast: (msg: string) => void;
}

export function populateTeamDropdownsView(
  clubTeamsRegistry: Array<Record<string, any>>,
  userTeams: string[],
  activeTeamName: string,
  calendarHiddenTeams: string[] = []
): void {
  const hiddenSet = new Set(Array.isArray(calendarHiddenTeams) ? calendarHiddenTeams : []);
  const visibleTeams = userTeams.filter(t => !hiddenSet.has(t) || t === activeTeamName);
  const dropdownTeams = visibleTeams.length > 0 ? visibleTeams : userTeams;
  const targetSelectedTeam = dropdownTeams.includes(activeTeamName) ? activeTeamName : dropdownTeams[0] || '';
  const selects = ['globalTopTeamSelect', 'desktopTopBarTeamSelect', 'sessionTeamSelect', 'gameTeamSelect', 'teamFilmTeamSelect'];
  selects.forEach(id => {
    const sel = document.getElementById(id) as HTMLSelectElement | null;
    if (!sel) return;
    sel.innerHTML =
      dropdownTeams.length === 0
        ? '<option value="">No Teams Assigned</option>'
        : dropdownTeams
            .map(
              t =>
                '<option value="' +
                escapeHtml(t) +
                '"' +
                (t === targetSelectedTeam ? ' selected' : '') +
                '>' +
                escapeHtml(t) +
                '</option>'
            )
            .join('');
    if (dropdownTeams.length > 0 && targetSelectedTeam) {
      sel.value = targetSelectedTeam;
    }
  });

  const switcherBar = document.getElementById('topBarTeamSwitcherBar');
  const desktopTopSelect = document.getElementById('desktopTopBarTeamSelect');
  const subEl = document.getElementById('topBarActiveTeamSub');
  const showSwitcher = dropdownTeams.length > 0;
  if (switcherBar) switcherBar.style.display = showSwitcher ? 'block' : 'none';
  if (desktopTopSelect) desktopTopSelect.style.display = showSwitcher ? 'inline-block' : 'none';
  if (subEl && showSwitcher) subEl.style.display = 'none';

  const inviteBoxWrap = document.getElementById('inviteTeamsCheckboxesContainer');
  if (inviteBoxWrap) {
    const prevChecked = new Set(
      Array.from(inviteBoxWrap.querySelectorAll('input.invite-team-cb:checked')).map(
        cb => (cb as HTMLInputElement).value
      )
    );
    inviteBoxWrap.innerHTML = clubTeamsRegistry
      .map((t, idx) => {
        const shouldCheck = prevChecked.size > 0 ? prevChecked.has(t.name) : t.name === activeTeamName || idx === 0;
        return (
          '<label class="team-checkbox-pill"><input type="checkbox" class="invite-team-cb" value="' +
          escapeHtml(t.name) + '"' + (shouldCheck ? ' checked' : '') + '><span>' + escapeHtml(t.name) +
          '</span><span style="font-family:monospace;font-size:0.68rem;color:#64748b;">(' + escapeHtml(t.code) + ')</span></label>'
        );
      })
      .join('');
  }
}

export function updateWorkspaceBadgesView(ctx: SessionAccessContext): void {
  const counts = ctx.getBadgeCounts();
  const libAccess = ctx.getUserLibraryAccess();
  const drillHeaderBadge = document.getElementById('drillLibraryCountBadge');
  const videoHeaderBadge = document.getElementById('videoLibraryCountBadge');
  const drillSearchEl = document.getElementById('drillSearchInput') as HTMLInputElement | null;
  const drillCatEl = document.getElementById('drillCategoryFilter') as HTMLSelectElement | null;
  const isDrillFiltered = Boolean(
    (drillSearchEl && drillSearchEl.value.trim()) ||
    (drillCatEl && drillCatEl.value && drillCatEl.value !== 'ALL')
  );
  if (drillHeaderBadge && !isDrillFiltered) {
    const n = counts.drillsCount;
    drillHeaderBadge.textContent = libAccess.drills
      ? n + ' ' + (n === 1 ? 'Drill' : 'Drills') + ' Loaded'
      : 'Locked';
  }
  const vidSearchEl = document.getElementById('videoSearchInput') as HTMLInputElement | null;
  const vidCatEl = document.getElementById('videoCategoryFilter') as HTMLSelectElement | null;
  const isVideoFiltered = Boolean(
    (vidSearchEl && vidSearchEl.value.trim()) ||
    (vidCatEl && vidCatEl.value && vidCatEl.value !== 'ALL')
  );
  if (videoHeaderBadge && !isVideoFiltered) {
    const vCount = counts.videosCount;
    videoHeaderBadge.textContent = libAccess.videos
      ? vCount + ' ' + (vCount === 1 ? 'Clip' : 'Clips') + ' Loaded'
      : 'Locked';
  }
  if (typeof ctx.refreshNotificationsBadge === 'function') ctx.refreshNotificationsBadge();
}

export function applyAccessControlUIView(ctx: SessionAccessContext): void {
  const currentUser = ctx.getCurrentUser();
  if (!currentUser) return;
  const perms = computeUserPermissions(currentUser.email, ctx);
  ctx.setIsClubAdmin(perms.isAdmin);
  ctx.setCurrentUserRole(perms.role);
  ctx.setUserTeams(perms.teams);
  ctx.setUserLibraryAccess(perms.libraryAccess);

  const isClubAdmin = perms.isAdmin;
  const isBaseAdmin = Boolean(perms.isBaseAdmin);
  const currentUserRole = perms.role;
  const userTeams = perms.teams;
  const userLibraryAccess = perms.libraryAccess;
  const isTeamManager = currentUserRole === 'Team Manager';
  const isPlayerView = currentUserRole === 'Player';
  const isPendingApproval = perms.approvalStatus === 'pending';
  const isDeniedApproval = perms.approvalStatus === 'denied';
  const isCoachOrAdmin = isClubAdmin || currentUserRole === 'Head Coach' || currentUserRole === 'Assistant Coach';

  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.toggle('player-readonly-mode', isPlayerView);
    document.body.classList.toggle('team-manager-gameday-readonly', isTeamManager);
  }

  const badgeText = document.getElementById('navUserBadgeText');
  if (badgeText) {
    badgeText.textContent =
      (currentUser.displayName || 'Staff') +
      (isPendingApproval ? ' (Pending Approval)' : isClubAdmin ? ' (Club Admin)' : ' (' + currentUserRole + ')');
  }
  const coachInputEl = document.getElementById('sessionCoachInput') as HTMLInputElement | null;
  const loggedInCoachName = resolveLoggedInCoachName(currentUser);
  if (coachInputEl && loggedInCoachName && isPlaceholderCoachName(coachInputEl.value)) {
    coachInputEl.value = loggedInCoachName;
  }

  const cleanEmailKey = String(currentUser.email || '').trim().toLowerCase();
  const userProf = cleanEmailKey ? ctx.userAccessRegistry[cleanEmailKey] : null;
  const userAvatarImg = document.getElementById('navUserAvatarImg') as HTMLImageElement | null;
  const userStatusDot = document.getElementById('navSignedInDot') as HTMLElement | null;
  const avatarSrc = userProf && userProf.avatarUrl ? String(userProf.avatarUrl).trim() : '';
  if (userAvatarImg) {
    if (avatarSrc) {
      userAvatarImg.src = avatarSrc;
      userAvatarImg.style.display = 'inline-block';
    } else {
      userAvatarImg.removeAttribute('src');
      userAvatarImg.style.display = 'none';
    }
  }
  if (userStatusDot) {
    userStatusDot.style.display = avatarSrc ? 'none' : 'inline-block';
  }

  const playerSuiteBtn = document.getElementById('openPlayerLearningSuiteBtn');
  if (playerSuiteBtn) playerSuiteBtn.style.display = 'none';
  const myProfileBtn = document.getElementById('openMyPlayerProfileBtn');
  if (myProfileBtn) myProfileBtn.style.display = 'none';

  const showMobilePreviewBtn = Boolean(isClubAdmin && !isPendingApproval && !isDeniedApproval);
  const topBarMobileBtn = document.getElementById('topBarMobilePreviewBtn');
  if (topBarMobileBtn) topBarMobileBtn.style.display = showMobilePreviewBtn ? 'inline-flex' : 'none';
  const settingsMobileBtn = document.getElementById('openMobilePreviewFromSettingsBtn');
  if (settingsMobileBtn) settingsMobileBtn.style.display = showMobilePreviewBtn ? 'inline-flex' : 'none';

  const isPrimaryAdminEmail = String(currentUser.email || '').trim().toLowerCase() === CLUB_ADMIN_EMAIL.toLowerCase();
  const previewBanner = document.getElementById('adminRolePreviewBanner');
  if (previewBanner) {
    const activePreviewRole = getEffectiveAdminPreviewRole(ctx.adminViewModePrefs);
    const showPreviewBanner = isPrimaryAdminEmail;
    previewBanner.style.display = showPreviewBanner ? 'inline-flex' : 'none';
    if (showPreviewBanner) {
      previewBanner.innerHTML =
        '<div class="admin-role-preview-inner">' +
        '<div id="adminPreviewDropdownHost" class="dev-preview-dropdown-host" title="Preview App Role"></div></div>';

      const ddHost = document.getElementById('adminPreviewDropdownHost');
      if (ddHost) {
        enhanceBuilderPhaseTabsForMobile(ddHost, {
          phaseDefs: ADMIN_PREVIEW_ROLES.map(r => ({ key: r, label: r })),
          activePhase: activePreviewRole,
          presentCount: 0,
          countByPhase: {},
          canShowPlusMenu: false,
          hideArrows: true,
          onSelectPhase: nextRoleRaw => {
            const nextRole = (nextRoleRaw || 'Club Admin') as AdminPreviewRole;
            ctx.adminViewModePrefs.previewRole = nextRole;
            ctx.adminViewModePrefs.adminModeEnabled = nextRole === 'Club Admin';
            if (ctx.saveAdminViewModePrefs) ctx.saveAdminViewModePrefs();
            applyAccessControlUIView(ctx);
            if (ctx.syncAllClubTeamsFromCloud) ctx.syncAllClubTeamsFromCloud();
            ctx.renderCalendar();
            ctx.renderDrillLibrary();
            ctx.renderVideoLibrary();
            ctx.renderRoster();
            ctx.renderGameRoster();
            ctx.renderGamePitch();
            ctx.renderSettingsPanel();
            ctx.showToast(
              nextRole === 'Club Admin'
                ? 'Returned to Club Admin Mode.'
                : 'Previewing app as ' + nextRole + '.'
            );
            if (typeof ctx.maybePromptRoleOnboarding === 'function') {
              ctx.maybePromptRoleOnboarding();
            }
          }
        });
      }
    } else {
      previewBanner.innerHTML = '';
    }
  }

  const adminPanel = document.getElementById('adminAccessPanel');
  const backupCard = document.getElementById('clubBackupRestoreCard');
  const teamsCard = document.getElementById('settingsTeamsCard');
  const createTeamBtn = document.getElementById('createNewTeamFromSettingsBtn');
  const roleBadge = document.getElementById('settingsRoleBadge');
  const libBadge = document.getElementById('settingsLibraryBadge');

  if (adminPanel) adminPanel.style.display = isClubAdmin ? 'flex' : 'none';
  if (backupCard) backupCard.style.display = isClubAdmin && !isPendingApproval && !isDeniedApproval ? 'block' : 'none';
  if (teamsCard) teamsCard.style.display = isClubAdmin ? 'none' : 'block';
  if (createTeamBtn) createTeamBtn.style.display = isClubAdmin ? 'inline-flex' : 'none';
  const canAddNewDrills = Boolean(userLibraryAccess.drills && (isClubAdmin || currentUserRole === 'Head Coach'));
  const addNewDrillBtn = document.getElementById('adminAddNewDrillBtn');
  if (addNewDrillBtn) addNewDrillBtn.style.display = canAddNewDrills ? 'inline-flex' : 'none';
  if (roleBadge) {
    roleBadge.textContent = isPendingApproval ? 'Pending Approval' : currentUserRole;
    roleBadge.className =
      'badge ' + (isPendingApproval ? 'badge-amber' : isClubAdmin ? 'badge-navy' : userTeams.length > 0 ? 'badge-emerald' : 'badge-amber');
  }
  if (libBadge) {
    if (isPendingApproval || isDeniedApproval) {
      libBadge.textContent = isPendingApproval ? 'Awaiting Admin Approval' : 'Access Suspended';
      libBadge.className = 'badge ' + (isPendingApproval ? 'badge-amber' : 'badge-red');
    } else if (isPlayerView) {
      libBadge.textContent = 'Player Access (Sessions, Goals & Film)';
      libBadge.className = 'badge badge-navy';
    } else if (isTeamManager && !userLibraryAccess.drills && !userLibraryAccess.videos) {
      libBadge.textContent = 'Team Manager (Attendance & Schedules)';
      libBadge.className = 'badge badge-navy';
    } else {
      const bothUnlocked = userLibraryAccess.drills && userLibraryAccess.videos;
      const noneUnlocked = !userLibraryAccess.drills && !userLibraryAccess.videos;
      libBadge.textContent = bothUnlocked ? 'Libraries Unlocked' : noneUnlocked ? 'Libraries Locked' : 'Partial Library Access';
      libBadge.className = 'badge ' + (bothUnlocked ? 'badge-emerald' : noneUnlocked ? 'badge-red' : 'badge-amber');
    }
  }

  const bulkReplaceBtn = document.getElementById('bulkReplaceRosterBtn');
  if (bulkReplaceBtn) {
    bulkReplaceBtn.style.display = ctx.canManageMasterRosterDeletes() ? 'inline-flex' : 'none';
  }

  const gamedayNavBtn = document.querySelector('.nav-tab[data-tab="gameday"]') as HTMLElement | null;
  const videoNavBtn = document.querySelector('.nav-tab[data-tab="videos"]') as HTMLElement | null;
  const rosterNavBtn = document.querySelector('.nav-tab[data-tab="roster"]') as HTMLElement | null;
  const profileNavBtn = document.getElementById('desktopNavProfileBtn') as HTMLElement | null;
  const drillsSubBtn = document.getElementById('filmSubTabDrillsBtn');
  if (gamedayNavBtn) gamedayNavBtn.style.display = isPlayerView ? 'none' : 'inline-flex';
  if (rosterNavBtn) rosterNavBtn.style.display = isPlayerView || isTeamManager ? 'none' : 'inline-flex';
  if (profileNavBtn) profileNavBtn.style.display = isPlayerView && !isPendingApproval && !isDeniedApproval ? 'inline-flex' : 'none';
  if (drillsSubBtn) drillsSubBtn.style.display = isCoachOrAdmin ? 'inline-flex' : 'none';
  if (!isCoachOrAdmin && ctx.getActiveFilmSubTab?.() === 'drills') ctx.setActiveFilmSubTab?.('club');
  if (videoNavBtn) {
    videoNavBtn.classList.toggle('locked-tab', !userLibraryAccess.videos);
    videoNavBtn.style.display = isTeamManager && !userLibraryAccess.videos ? 'none' : 'inline-flex';
  }
  syncGamedaySubpageRoleAccess(isTeamManager);

  let activeTabKey = ctx.getActiveTabKey() === 'home' ? 'calendar' : ctx.getActiveTabKey();
  if (activeTabKey === 'drills') {
    if (isCoachOrAdmin && userLibraryAccess.drills) {
      activeTabKey = 'videos';
      ctx.setActiveFilmSubTab?.('drills');
    } else {
      activeTabKey = 'calendar';
    }
  }
  ctx.setActiveTabKey(activeTabKey);
  if (isPlayerView && isSessionBuilderModalOpen()) closeSessionBuilderModalView();
  if (
    activeTabKey === 'builder' ||
    (isPlayerView && (activeTabKey === 'gameday' || activeTabKey === 'roster')) ||
    (isTeamManager && activeTabKey === 'roster') ||
    (activeTabKey === 'videos' && !userLibraryAccess.videos && isTeamManager)
  ) {
    activeTabKey = 'calendar';
    ctx.setActiveTabKey('calendar');
    document.querySelectorAll('.nav-tab').forEach(btn => btn.classList.toggle('active', btn.getAttribute('data-tab') === 'calendar'));
    document.querySelectorAll('.workspace-section').forEach(sec => sec.classList.toggle('active', sec.id === 'tab-calendar'));
  }

  const drillLocked = document.getElementById('drillLibraryLockedPanel');
  const drillCard = document.getElementById('drillLibraryContentCard');
  if (drillLocked && drillCard) {
    drillLocked.style.display = userLibraryAccess.drills ? 'none' : 'block';
    drillCard.style.display = userLibraryAccess.drills ? 'block' : 'none';
  }

  const videoLocked = document.getElementById('videoLibraryLockedPanel');
  const videoCard = document.getElementById('videoLibraryContentCard');
  if (videoLocked && videoCard) {
    videoLocked.style.display = userLibraryAccess.videos ? 'none' : 'block';
    videoCard.style.display = userLibraryAccess.videos ? 'block' : 'none';
  }

  const approvalGate = document.getElementById('pendingAdminApprovalGate');
  const approvalDetailsEl = document.getElementById('pendingApprovalDetailsText');
  const pendingGate = document.getElementById('pendingTeamAccessGate');
  const teamTabs = ['home', 'calendar', 'gameday', 'roster', 'inbox'];
  const gatedTabs = ['home', 'calendar', 'gameday', 'roster', 'inbox', 'videos'];
  const hasAnyTeam = userTeams.length > 0;
  if (!hasAnyTeam || isPendingApproval || isDeniedApproval) closeSessionBuilderModalView();

  if (approvalGate) {
    approvalGate.style.display = (isPendingApproval || isDeniedApproval) && gatedTabs.includes(activeTabKey) ? 'block' : 'none';
  }
  if (approvalDetailsEl && (isPendingApproval || isDeniedApproval)) {
    const reqList = Array.isArray(perms.requestedTeams) && perms.requestedTeams.length > 0 ? perms.requestedTeams.join(', ') : 'None listed';
    approvalDetailsEl.innerHTML =
      '<div><strong>Account:</strong> ' +
      escapeHtml(currentUser.email || '') +
      '</div>' +
      '<div><strong>Requested Team(s):</strong> ' +
      escapeHtml(reqList) +
      '</div>' +
      '<div style="margin-top:4px;color:' +
      (isDeniedApproval ? '#dc2626' : '#92400e') +
      ';font-weight:700;">' +
      (isDeniedApproval ? 'This registration request was declined by a Club Admin.' : 'Status: Waiting for Club Admin review') +
      '</div>';
  }

  if (pendingGate) {
    pendingGate.style.display = !isPendingApproval && !isDeniedApproval && !hasAnyTeam && teamTabs.includes(activeTabKey) ? 'block' : 'none';
  }

  teamTabs.forEach(tKey => {
    const sec = document.getElementById('tab-' + tKey);
    if (!sec) return;
    sec.classList.toggle('active', Boolean(hasAnyTeam && !isPendingApproval && !isDeniedApproval && activeTabKey === tKey));
  });
  if (isPendingApproval || isDeniedApproval) {
    document.getElementById('tab-videos')?.classList.remove('active');
  }

  const activeTeamName = ctx.getActiveTeamName();
  const hiddenTeams = typeof ctx.getCalendarHiddenTeams === 'function' ? ctx.getCalendarHiddenTeams() : [];
  const visiblePool = userTeams.filter(t => !hiddenTeams.includes(t));
  const effectivePool = visiblePool.length > 0 ? visiblePool : userTeams;
  if (!hasAnyTeam || isPendingApproval || isDeniedApproval) {
    ctx.setActiveTeamName('');
    const subEl = document.getElementById('topBarActiveTeamSub');
    if (subEl) subEl.textContent = isPendingApproval ? 'Pending Admin Approval' : isDeniedApproval ? 'Access Suspended' : 'Pending Team Access';
    ctx.clearActiveTeamMemoryLists();
    populateTeamDropdownsView(ctx.clubTeamsRegistry, userTeams, '', hiddenTeams);
    updateWorkspaceBadgesView(ctx);
  } else if (!activeTeamName || !effectivePool.includes(activeTeamName)) {
    ctx.loadTeamStateFromStorage(effectivePool[0]);
  } else {
    populateTeamDropdownsView(ctx.clubTeamsRegistry, userTeams, activeTeamName, hiddenTeams);
  }
  syncInboxTriggerControls(!isPendingApproval && !isDeniedApproval);
  if (typeof ctx.refreshNotificationsBadge === 'function') ctx.refreshNotificationsBadge();
  initTopBarAndSheetControls(t => switchTabView(t, ctx), {
    onSignOut: () => signOutCoachTask(ctx),
    onOpenRoleTutorial: () => {
      if (typeof ctx.openRoleOnboardingGuide === 'function') {
        ctx.openRoleOnboardingGuide(ctx.getCurrentUserRole() || undefined);
      }
    }
  });
  syncPrimaryNavAndDeveloperUi({ activeTabKey: ctx.getActiveTabKey(), isPlayerRole: isPlayerView, isDeveloperAccount: isPrimaryAdminEmail, isInboxAllowed: !isPendingApproval && !isDeniedApproval });
  if (ctx.getActiveTabKey() === 'home' && hasAnyTeam && !isPendingApproval && !isDeniedApproval) ctx.renderHomeWorkspace?.();
  syncMobileNavDrawerState();
  ctx.updateStickyActionBar();
}

export function switchTabView(rawTabKey: string, ctx: SessionAccessContext): void {
  const libAccess = ctx.getUserLibraryAccess();
  const role = ctx.getCurrentUserRole();
  const isPlayerView = role === 'Player';
  const currentUser = ctx.getCurrentUser();
  const perms = currentUser ? computeUserPermissions(currentUser.email, ctx) : { approvalStatus: 'approved' };
  const isPendingOrDenied = perms.approvalStatus === 'pending' || perms.approvalStatus === 'denied';
  const hasAnyTeam = ctx.getUserTeams().length > 0;

  if (rawTabKey === 'builder' && !isPlayerView && !isPendingOrDenied && hasAnyTeam) {
    const baseTab = ctx.getActiveTabKey() && ctx.getActiveTabKey() !== 'builder' ? ctx.getActiveTabKey() : 'calendar';
    ctx.setActiveTabKey(baseTab);
    ctx.dirtyTabTracker.consumeDirty('builder');
    document.querySelectorAll('.nav-tab').forEach(btn => btn.classList.toggle('active', btn.getAttribute('data-tab') === baseTab));
    document.querySelectorAll('.workspace-section').forEach(sec => sec.classList.toggle('active', sec.id === 'tab-' + baseTab));
    openSessionBuilderModalView({ returnTab: baseTab });
    ctx.renderRoster();
    ctx.renderSessionGameNotesBanner();
    ctx.renderSessionParts();
    ctx.updateStickyActionBar();
    return;
  }

  closeSessionBuilderModalView();
  closeTransientOverlayModals();
  const isCoachOrAdmin = role === 'Club Admin' || role === 'Head Coach' || role === 'Assistant Coach';
  let tabKey = rawTabKey === 'builder' || rawTabKey === 'home' ? 'calendar' : rawTabKey;
  if (tabKey === 'drills') {
    if (isCoachOrAdmin) {
      tabKey = 'videos';
      ctx.setActiveFilmSubTab?.('drills');
    } else {
      tabKey = 'calendar';
    }
  }
  if (!isCoachOrAdmin && ctx.getActiveFilmSubTab?.() === 'drills') ctx.setActiveFilmSubTab?.('club');
  if (
    (isPlayerView && (tabKey === 'gameday' || tabKey === 'roster')) ||
    (role === 'Team Manager' && tabKey === 'roster') ||
    (tabKey === 'videos' && !libAccess.videos && role === 'Team Manager')
  ) {
    tabKey = 'calendar';
  }
  ctx.setActiveTabKey(tabKey);
  notifyNavigationTabChanged(tabKey);
  ctx.dirtyTabTracker.setActiveTab(tabKey);
  ctx.dirtyTabTracker.consumeDirty(tabKey);
  document.querySelectorAll('.nav-tab').forEach(btn => btn.classList.toggle('active', btn.getAttribute('data-tab') === tabKey));
  document.querySelectorAll('.workspace-section').forEach(sec => { sec.classList.toggle('active', sec.id === 'tab-' + tabKey); if (sec.id === 'playerAttendanceModal' || sec.id === 'loadSummaryModal') sec.classList.remove('open'); });
  syncPrimaryNavAndDeveloperUi({ activeTabKey: tabKey, isPlayerRole: isPlayerView, isDeveloperAccount: Boolean(currentUser && String(currentUser.email || '').trim().toLowerCase() === CLUB_ADMIN_EMAIL.toLowerCase()), isInboxAllowed: !isPendingOrDenied });
  syncMobileNavDrawerState();

  const approvalGate = document.getElementById('pendingAdminApprovalGate');
  const pendingGate = document.getElementById('pendingTeamAccessGate');
  const teamTabs = ['home', 'calendar', 'gameday', 'roster', 'inbox'];
  const gatedTabs = ['home', 'calendar', 'gameday', 'roster', 'inbox', 'videos'];

  if (approvalGate) approvalGate.style.display = isPendingOrDenied && gatedTabs.includes(tabKey) ? 'block' : 'none';
  if (isPendingOrDenied && gatedTabs.includes(tabKey)) {
    const sec = document.getElementById('tab-' + tabKey);
    if (sec) sec.classList.remove('active');
    if (pendingGate) pendingGate.style.display = 'none';
    ctx.updateStickyActionBar();
    return;
  }

  if (pendingGate) pendingGate.style.display = !hasAnyTeam && teamTabs.includes(tabKey) ? 'block' : 'none';
  if (!hasAnyTeam && teamTabs.includes(tabKey)) {
    const sec = document.getElementById('tab-' + tabKey);
    if (sec) sec.classList.remove('active');
    ctx.updateStickyActionBar();
    return;
  }

  if (tabKey === 'home') ctx.renderHomeWorkspace?.();
  if (tabKey === 'calendar') ctx.renderCalendar();
  if (tabKey === 'gameday') {
    syncGamedaySubpageRoleAccess(role === 'Team Manager');
    if (role === 'Team Manager') setActiveGamedaySubpage('stats');
    ctx.renderGameRoster();
    ctx.renderGamePitch();
  }
  if (tabKey === 'videos') {
    ctx.renderVideoLibrary();
    if (isCoachOrAdmin) {
      ctx.renderDrillLibrary();
      if (ctx.getActiveFilmSubTab?.() === 'drills') {
        void ctx.syncLocalDrillMediaFiles?.();
        void ctx.syncDrillsFromDriveFolder?.();
        void ctx.syncDrillsFromGoogleSheet();
      }
    }
  }
  if (tabKey === 'roster') ctx.renderRoster();
  if (tabKey === 'inbox' && typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('afc:render-inbox'));
  if (tabKey === 'profile' || tabKey === 'settings') {
    ctx.renderSettingsPanel();
    if (ctx.getCurrentUser() && typeof ctx.refreshClubDocFromCloud === 'function') {
      void ctx.refreshClubDocFromCloud();
    }
  }
  ctx.updateStickyActionBar();
}

export function redeemTeamCodeForCurrentUserTask(
  rawCodeInput: string,
  ctx: SessionAccessContext
): { ok: boolean; msg?: string; pendingApproval?: boolean; teams?: string[] } {
  const currentUser = ctx.getCurrentUser();
  if (!currentUser) return { ok: false, msg: 'Please sign in first.' };
  const { matchedTeams, invalidCodes } = parseAndRedeemJoinCodes(rawCodeInput, ctx.clubTeamsRegistry);
  if (matchedTeams.length === 0) {
    return {
      ok: false,
      msg:
        invalidCodes.length > 0
          ? 'Invalid Team Join Code: ' + invalidCodes.join(', ') + '. Check with your Head Coach.'
          : 'Please enter a valid Team Join Code.'
    };
  }
  const cleanEmail = String(currentUser.email || '').trim().toLowerCase();
  const existing = ctx.userAccessRegistry[cleanEmail] || { email: cleanEmail, teams: [] };
  const seedPerms = computeUserPermissions(cleanEmail, ctx);
  const effectiveRole = existing.role || seedPerms.role || 'Assistant Coach';
  const isTeamManager = effectiveRole === 'Team Manager';
  const isPrimaryAdmin = cleanEmail === CLUB_ADMIN_EMAIL.toLowerCase();
  const alreadyApprovedWithTeams =
    existing.approvalStatus === 'approved' && Array.isArray(existing.teams) && existing.teams.length > 0;
  const needsApproval = !isPrimaryAdmin && !alreadyApprovedWithTeams;

  if (needsApproval) {
    const mergedReq = Array.from(new Set([...(existing.requestedTeams || []), ...matchedTeams]));
    saveUserAccessProfile(
      cleanEmail,
      {
        name: currentUser.displayName || cleanEmail.split('@')[0],
        role: effectiveRole,
        teams: [],
        requestedTeams: mergedReq,
        approvalStatus: 'pending',
        requestedAt: existing.requestedAt || getLocalTodayIso(),
        libraryAccess: { drills: false, videos: false }
      },
      ctx
    );
    ctx.persistCurrentTeamState();
    applyAccessControlUIView(ctx);
    ctx.renderSettingsPanel();
    return { ok: true, pendingApproval: true, teams: matchedTeams };
  }

  const updatedTeams = Array.from(new Set([...(existing.teams || []), ...matchedTeams]));
  saveUserAccessProfile(
    cleanEmail,
    {
      name: currentUser.displayName || cleanEmail.split('@')[0],
      role: effectiveRole,
      teams: updatedTeams,
      approvalStatus: 'approved',
      libraryAccess: isTeamManager ? existing.libraryAccess || { drills: false, videos: false } : { drills: true, videos: true },
      acceptedAt: existing.acceptedAt || getLocalTodayIso(),
      lastSignedInAt: getLocalTodayIso()
    },
    ctx
  );
  markCoachInviteAccepted(cleanEmail, currentUser.displayName, undefined, ctx);
  if (typeof ctx.syncUserRegistrationToCloud === 'function') {
    void ctx.syncUserRegistrationToCloud(cleanEmail, ctx.userAccessRegistry[cleanEmail] || null, '');
  } else {
    ctx.persistCurrentTeamState();
  }
  applyAccessControlUIView(ctx);
  const activeTeamName = ctx.getActiveTeamName();
  const userTeams = ctx.getUserTeams();
  if (!activeTeamName || !userTeams.includes(activeTeamName)) {
    ctx.loadTeamStateFromStorage(matchedTeams[0]);
  }
  ctx.renderDrillLibrary();
  ctx.renderVideoLibrary();
  ctx.renderSettingsPanel();
  updateWorkspaceBadgesView(ctx);
  return { ok: true, pendingApproval: false, teams: matchedTeams };
}

export function enterWorkspaceAsCoachTask(
  userObj: Record<string, any> | null | undefined,
  isBypass: boolean,
  ctx: SessionAccessContext
): void {
  const nextUser = userObj || { email: '', displayName: 'Staff' };
  ctx.setCurrentUser(nextUser);
  ctx.setIsDemoUser(Boolean(isBypass));

  const cleanEmail = String(nextUser.email || '').trim().toLowerCase();
  if (isBypass && cleanEmail === CLUB_ADMIN_EMAIL.toLowerCase()) {
    ctx.adminViewModePrefs.adminModeEnabled = true;
    ctx.adminViewModePrefs.previewRole = 'Club Admin';
    if (ctx.saveAdminViewModePrefs) ctx.saveAdminViewModePrefs();
  }
  if (cleanEmail) {
    if (!ctx.userAccessRegistry[cleanEmail]) {
      const seedPerms = computeUserPermissions(cleanEmail, ctx);
      saveUserAccessProfile(
        cleanEmail,
        {
          name: nextUser.displayName || cleanEmail.split('@')[0],
          role: seedPerms.role,
          teams: seedPerms.teams,
          libraryAccess: seedPerms.libraryAccess,
          approvalStatus: 'approved',
          acceptedAt: getLocalTodayIso(),
          lastSignedInAt: getLocalTodayIso()
        },
        ctx
      );
    }
    const prePerms = computeUserPermissions(cleanEmail, ctx);
    const usedInviteToken = ctx.getActiveUrlInviteToken();
    if (!isBypass && (prePerms.approvalStatus === 'approved' || prePerms.approvalStatus === 'pending')) {
      if (prePerms.approvalStatus === 'approved') {
        markCoachInviteAccepted(cleanEmail, nextUser.displayName, usedInviteToken, ctx);
        ctx.setActiveUrlInviteToken('');
      }
      if (typeof ctx.syncUserRegistrationToCloud === 'function') {
        void ctx.syncUserRegistrationToCloud(cleanEmail, ctx.userAccessRegistry[cleanEmail] || null, usedInviteToken);
      } else {
        ctx.persistCurrentTeamState();
      }
    }
  }

  const overlay = document.getElementById('authGateOverlay');
  if (overlay) overlay.style.display = 'none';
  const indicator = document.getElementById('navSignedInIndicator');
  if (indicator) indicator.style.display = 'inline-flex';
  try { localStorage.setItem('afc_last_signed_in_coach', JSON.stringify(nextUser)); } catch { /* ignore */ }

  applyAccessControlUIView(ctx);
  ctx.attachFirestoreClubSync();
  const userTeams = ctx.getUserTeams();
  const activeAfterAccess = ctx.getActiveTeamName();
  const paramTeam = typeof window !== 'undefined' ? (new URLSearchParams(window.location.search || '').get('team') || '').trim() : '';
  if (userTeams.length > 0 && (!activeAfterAccess || !userTeams.includes(activeAfterAccess))) {
    ctx.loadTeamStateFromStorage(paramTeam && userTeams.includes(paramTeam) ? paramTeam : userTeams[0]);
  }
  ctx.renderDrillLibrary();
  ctx.renderVideoLibrary();
  ctx.renderSettingsPanel();
  switchTabView(ctx.getActiveTabKey(), ctx);
  if (!isBypass && typeof ctx.maybePromptRoleOnboarding === 'function') {
    ctx.maybePromptRoleOnboarding();
  }
}

export function signOutCoachTask(ctx: SessionAccessContext): void {
  ctx.setCurrentUser(null);
  ctx.setIsDemoUser(false);
  ctx.setIsClubAdmin(false);
  ctx.setUserTeams([]);
  ctx.setActiveTeamName('');
  ctx.setUserLibraryAccess({ drills: false, videos: false });
  try { localStorage.removeItem('afc_last_signed_in_coach'); } catch { /* ignore */ }
  const coachInputEl = document.getElementById('sessionCoachInput') as HTMLInputElement | null;
  if (coachInputEl) coachInputEl.value = '';
  if (ctx.auth) { try { ctx.auth.signOut(); } catch { /* ignore */ } }
  void disconnectGoogleDriveAccount();
  const overlay = document.getElementById('authGateOverlay');
  if (overlay) overlay.style.display = 'flex';
  const indicator = document.getElementById('navSignedInIndicator');
  if (indicator) indicator.style.display = 'none';
  const previewBanner = document.getElementById('adminRolePreviewBanner');
  if (previewBanner) previewBanner.style.display = 'none';
  const topBarMobileBtn = document.getElementById('topBarMobilePreviewBtn');
  if (topBarMobileBtn) topBarMobileBtn.style.display = 'none';
  const settingsMobileBtn = document.getElementById('openMobilePreviewFromSettingsBtn');
  if (settingsMobileBtn) settingsMobileBtn.style.display = 'none';
  syncInboxTriggerControls(false, true);
  closeTransientOverlayModals();
  ctx.updateStickyActionBar(); syncMobileNavDrawerState();
  ctx.showToast('Signed out.');
}

export function validateUrlInviteTokenBannerView(
  activeUrlInviteToken: string,
  coachInvitesRegistry: Array<Record<string, any>>,
  clubSecuritySettings: Record<string, any>
): void {
  const inviteBanner = document.getElementById('invitePrefillBanner');
  if (!inviteBanner || !activeUrlInviteToken) return;
  const cleanToken = activeUrlInviteToken.trim().toUpperCase();
  const matchedInv = coachInvitesRegistry.find(inv => String(inv.inviteToken || '').trim().toUpperCase() === cleanToken);
  const revoked = isInviteTokenRevoked(cleanToken, clubSecuritySettings, coachInvitesRegistry) || Boolean(matchedInv && matchedInv.revoked);
  const redeemed = Boolean(matchedInv && (matchedInv.accepted || matchedInv.redeemedAt));

  if (revoked) {
    inviteBanner.style.background = '#fef2f2';
    inviteBanner.style.borderColor = '#fecaca';
    inviteBanner.style.color = '#991b1b';
    inviteBanner.innerHTML = '&#128683; Invitation Revoked — This single-use invite token has been revoked by a Club Admin. Please request a fresh invite.';
  } else if (redeemed) {
    inviteBanner.style.background = '#fffbeb';
    inviteBanner.style.borderColor = '#fde68a';
    inviteBanner.style.color = '#92400e';
    inviteBanner.innerHTML = '&#9888; Single-Use Invite Already Claimed — This invite link was already used to create an account. Please sign in below instead.';
  } else {
    inviteBanner.style.background = '#ecfdf5';
    inviteBanner.style.borderColor = '#6ee7b7';
    inviteBanner.style.color = '#065f46';
    inviteBanner.innerHTML =
      '&#10003; Staff Invitation Detected — Your email and single-use invitation token (<code>' +
      escapeHtml(cleanToken) +
      '</code>) are pre-filled below.';
  }
}
