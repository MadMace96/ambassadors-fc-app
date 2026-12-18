import { closeAllStickyUpMenus } from './stickyBarPopovers.ts';

let topBarObserverBound = false;
let registeredSwitchTab: (tabKey: string) => void = () => {};
let registeredSignOut: () => void = () => {};
let registeredOpenRoleTutorial: () => void = () => {};

export function syncTopBarBottomCssVar(): void {
  if (typeof document === 'undefined') return;
  const topBar = document.querySelector<HTMLElement>('.top-bar');
  if (topBar) {
    const h = Math.max(52, Math.round(topBar.getBoundingClientRect().height));
    document.documentElement.style.setProperty('--top-bar-bottom', h + 'px');
  }
  const bottomNav = document.getElementById('bottomPrimaryNavBar');
  const bottomVisible = Boolean(bottomNav && window.getComputedStyle(bottomNav).display !== 'none');
  const bottomH = bottomVisible && bottomNav ? Math.max(0, Math.round(bottomNav.getBoundingClientRect().height)) : 0;
  document.documentElement.style.setProperty('--bottom-nav-height', bottomH + 'px');
  const previewBar = document.getElementById('builderPreviewBarRow');
  const previewVisible = Boolean(previewBar && window.getComputedStyle(previewBar).display !== 'none');
  const previewH = previewVisible && previewBar ? Math.max(0, Math.round(previewBar.getBoundingClientRect().height)) : 0;
  document.documentElement.style.setProperty('--builder-bar-height', previewH + 'px');
}

export function initTopBarAndSheetControls(
  onSwitchTab: (tabKey: string) => void,
  actions?: { onSignOut?: () => void; onOpenRoleTutorial?: () => void }
): void {
  registeredSwitchTab = onSwitchTab;
  if (actions?.onSignOut) registeredSignOut = actions.onSignOut;
  if (actions?.onOpenRoleTutorial) registeredOpenRoleTutorial = actions.onOpenRoleTutorial;
  if (typeof document === 'undefined' || topBarObserverBound) return;
  topBarObserverBound = true;

  const topBar = document.querySelector<HTMLElement>('.top-bar');
  const bottomNav = document.getElementById('bottomPrimaryNavBar');
  const previewBar = document.getElementById('builderPreviewBarRow');
  if ((topBar || bottomNav || previewBar) && typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => syncTopBarBottomCssVar());
    if (topBar) ro.observe(topBar);
    if (bottomNav) ro.observe(bottomNav);
    if (previewBar) ro.observe(previewBar);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', syncTopBarBottomCssVar);
  }
  syncTopBarBottomCssVar();

  // Profile, settings, library, tutorial & sign-out shortcuts inside top-right pop-out sheet
  document.getElementById('topBarProfileBtn')?.addEventListener('click', () => {
    closeAllStickyUpMenus();
    registeredSwitchTab('profile');
  });
  document.getElementById('topBarSettingsBtn')?.addEventListener('click', () => {
    closeAllStickyUpMenus();
    registeredSwitchTab('settings');
  });
  document.querySelectorAll<HTMLButtonElement>('#topBarMenuSheet [data-topmenu-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeAllStickyUpMenus();
      registeredSwitchTab(btn.getAttribute('data-topmenu-tab') || 'home');
    });
  });
  document.getElementById('topBarMenuRoleTutorialBtn')?.addEventListener('click', () => {
    closeAllStickyUpMenus();
    registeredOpenRoleTutorial();
  });
  document.getElementById('topBarMenuSignOutBtn')?.addEventListener('click', () => {
    closeAllStickyUpMenus();
    registeredSignOut();
  });

  // Dedicated Bottom Navigation Bar (Home & Calendar combined, Roster, Game Day)
  document.querySelectorAll<HTMLButtonElement>('#bottomPrimaryNavBar [data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      closeAllStickyUpMenus();
      registeredSwitchTab(btn.getAttribute('data-tab') || 'calendar');
    });
  });

  // Top-header Attendance tally calendar sheet toggle
  const attTrigger = document.getElementById('topBarAttTallyBtn');
  const attSheet = document.getElementById('playerAttendanceCalendarSheet');
  if (attTrigger && attSheet) {
    attTrigger.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = !attSheet.classList.contains('open');
      closeAllStickyUpMenus();
      if (willOpen) {
        attSheet.classList.add('open');
        attSheet.setAttribute('aria-hidden', 'false');
        attTrigger.setAttribute('aria-expanded', 'true');
      }
    });
    attSheet.addEventListener('click', e => {
      const t = e.target as HTMLElement | null;
      if (e.target === attSheet || t?.closest('.sticky-sheet-close-btn')) {
        closeAllStickyUpMenus();
      }
    });
  }
}

export function syncPrimaryNavAndDeveloperUi(params: {
  activeTabKey: string;
  isPlayerRole: boolean;
  isDeveloperAccount: boolean;
  isInboxAllowed?: boolean;
}): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-afc-developer', params.isDeveloperAccount ? 'true' : 'false');

  // Bottom bar tabs (Home, Club Hub, Roster, Game Day, Profile [Player], Inbox)
  document.querySelectorAll<HTMLButtonElement>('#bottomPrimaryNavBar [data-tab]').forEach(btn => {
    const tKey = btn.getAttribute('data-tab') || '';
    const desktopTab = document.querySelector(`.nav-tab[data-tab="${tKey}"]`) as HTMLElement | null;
    const hiddenForPlayer = params.isPlayerRole && (tKey === 'roster' || tKey === 'gameday');
    const hiddenForNonPlayer = !params.isPlayerRole && tKey === 'profile';
    const hiddenInbox = (tKey === 'inbox' || tKey === 'profile') && params.isInboxAllowed === false;
    const hiddenByDesktopPolicy =
      (tKey === 'videos' || tKey === 'roster' || tKey === 'gameday') &&
      Boolean(desktopTab && desktopTab.style.display === 'none');
    btn.style.display = hiddenForPlayer || hiddenForNonPlayer || hiddenInbox || hiddenByDesktopPolicy ? 'none' : 'flex';
    if (tKey === 'videos') {
      btn.classList.toggle('locked-tab', Boolean(desktopTab && desktopTab.classList.contains('locked-tab')));
    }
    const isCombinedHomeCalendar =
      tKey === 'calendar' && (params.activeTabKey === 'calendar' || params.activeTabKey === 'home');
    btn.classList.toggle('active', isCombinedHomeCalendar || tKey === params.activeTabKey);
  });

  const profileBtn = document.getElementById('topBarProfileBtn');
  if (profileBtn) {
    profileBtn.style.display = params.isPlayerRole ? 'none' : '';
    profileBtn.classList.toggle('active', params.activeTabKey === 'profile');
  }
  const settingsBtn = document.getElementById('topBarSettingsBtn');
  if (settingsBtn) {
    settingsBtn.classList.toggle('active', params.activeTabKey === 'settings');
  }
  const menuBtn = document.getElementById('topBarMenuBtn');
  if (menuBtn) {
    menuBtn.classList.toggle('active', (!params.isPlayerRole && params.activeTabKey === 'profile') || params.activeTabKey === 'settings');
  }
  document.querySelectorAll<HTMLButtonElement>('#topBarMenuSheet [data-topmenu-tab]').forEach(btn => {
    const tKey = btn.getAttribute('data-topmenu-tab') || '';
    const desktopTab = document.querySelector(`.nav-tab[data-tab="${tKey}"]`) as HTMLElement | null;
    const isHidden = (params.isPlayerRole && tKey === 'drills') || Boolean(desktopTab && desktopTab.style.display === 'none');
    btn.classList.toggle('topbar-role-hidden', isHidden);
    btn.hidden = isHidden;
    btn.style.display = '';
    btn.classList.toggle('active', tKey === params.activeTabKey);
  });
  syncTopBarBottomCssVar();
}

export function closeTransientOverlayModals(): void {
  if (typeof document === 'undefined') return;
  document.getElementById('loadSummaryModal')?.classList.remove('open', 'active');
  ['openRosterLoadSummaryBtn', 'rosterActionsLoadSummaryBtn'].forEach(id => {
    const sumBtn = document.getElementById(id);
    if (sumBtn) {
      sumBtn.classList.remove('active');
      sumBtn.setAttribute('aria-expanded', 'false');
    }
  });
}

export function syncInboxTriggerControls(visible: boolean, resetActive = false): void {
  if (typeof document === 'undefined') return;
  const mobileBtn = document.getElementById('navNotificationsBtn');
  if (mobileBtn) {
    mobileBtn.style.display = visible ? 'flex' : 'none';
    if (resetActive) mobileBtn.classList.remove('active');
  }
  const desktopBtn = document.getElementById('desktopNavInboxBtn');
  if (desktopBtn) {
    desktopBtn.style.display = visible ? 'inline-flex' : 'none';
    if (resetActive) desktopBtn.classList.remove('active');
  }
  if (!visible || resetActive) {
    ['navNotificationCountBadge', 'desktopNavInboxBadge'].forEach(id => {
      const b = document.getElementById(id);
      if (b && resetActive) b.style.display = 'none';
    });
  }
}
