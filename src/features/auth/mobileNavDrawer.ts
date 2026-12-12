import { escapeHtml } from '../../shared/utils/text.ts';

interface MobileNavTabDef {
  key: string;
  label: string;
  iconSvg: string;
}

const MOBILE_NAV_TABS: MobileNavTabDef[] = [
  {
    key: 'calendar',
    label: 'Calendar',
    iconSvg:
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>'
  },
  {
    key: 'gameday',
    label: 'Game Day',
    iconSvg:
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7l3 2.2-1.1 3.5H10.1L9 9.2 12 7z"/><path d="M12 3v4M20.5 9.2l-5.5 0M17.3 19.3l-3.4-6.6M6.7 19.3l3.4-6.6M3.5 9.2l5.5 0"/></svg>'
  },
  {
    key: 'drills',
    label: 'Drills',
    iconSvg:
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><line x1="12" y1="5" x2="12" y2="19"/><circle cx="12" cy="12" r="2.5"/></svg>'
  },
  {
    key: 'videos',
    label: 'Videos',
    iconSvg:
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><polygon points="10,9 16,12 10,15" fill="currentColor" stroke="none"/></svg>'
  },
  {
    key: 'roster',
    label: 'Roster',
    iconSvg:
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>'
  },
  {
    key: 'settings',
    label: 'Settings',
    iconSvg:
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>'
  }
];

let boundOnSelectTab: ((tabKey: string) => void) | null = null;
let drawerListenersBound = false;

export function isMobileNavDrawerOpen(): boolean {
  const drawer = document.getElementById('mobileNavDrawer');
  return Boolean(drawer && drawer.classList.contains('open'));
}

export function closeMobileNavDrawer(restoreFocus = false): void {
  const drawer = document.getElementById('mobileNavDrawer');
  const backdrop = document.getElementById('mobileNavDrawerBackdrop');
  const menuBtn = document.getElementById('mobileNavMenuBtn');
  if (drawer) {
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
  }
  if (backdrop) {
    backdrop.classList.remove('open');
  }
  if (menuBtn) {
    menuBtn.setAttribute('aria-expanded', 'false');
    if (restoreFocus) menuBtn.focus();
  }
  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.remove('mobile-nav-drawer-open');
  }
}

export function syncMobileNavDrawerState(): void {
  const drawer = document.getElementById('mobileNavDrawer');
  if (!drawer) return;

  const clubTitle = (document.getElementById('topBarClubTitleText')?.textContent || 'Ambassadors FC').trim();
  const teamSubEl = document.getElementById('topBarActiveTeamSub');
  const activeTeam = teamSubEl && teamSubEl.style.display !== 'none' ? (teamSubEl.textContent || '').trim() : '';
  const crestSrc = (document.getElementById('topBarClubCrestImg') as HTMLImageElement | null)?.getAttribute('src') || 'Logo-ambassadors.png';
  const signedInInd = document.getElementById('navSignedInIndicator');
  const userBadgeText = (document.getElementById('navUserBadgeText')?.textContent || '').trim();
  const userAvatar = document.getElementById('navUserAvatarImg') as HTMLImageElement | null;
  const avatarSrc = userAvatar && userAvatar.style.display !== 'none' ? userAvatar.getAttribute('src') || '' : '';
  const showUserChip = Boolean(signedInInd && signedInInd.style.display !== 'none' && userBadgeText);

  const itemsHtml = MOBILE_NAV_TABS.map(tab => {
    const desktopTab = document.querySelector(`.nav-tab[data-tab="${tab.key}"]`) as HTMLElement | null;
    if (desktopTab && desktopTab.style.display === 'none') return '';
    const isActive = Boolean(desktopTab && desktopTab.classList.contains('active'));
    const isLocked = Boolean(desktopTab && desktopTab.classList.contains('locked-tab'));
    return (
      '<button type="button" class="mobile-nav-drawer-item' +
      (isActive ? ' active' : '') +
      (isLocked ? ' locked' : '') +
      '" data-mobile-nav-tab="' +
      tab.key +
      '"' +
      (isActive ? ' aria-current="page"' : '') +
      '>' +
        '<span class="mobile-nav-drawer-item-icon">' + tab.iconSvg + '</span>' +
        '<span class="mobile-nav-drawer-item-label">' + escapeHtml(tab.label) + '</span>' +
        (isLocked ? '<span class="mobile-nav-drawer-lock">Locked</span>' : '') +
      '</button>'
    );
  }).join('');

  drawer.innerHTML =
    '<div class="mobile-nav-drawer-header">' +
      '<div class="mobile-nav-drawer-brand">' +
        '<div class="mobile-nav-drawer-crest">' +
          '<img src="' + escapeHtml(crestSrc) + '" alt="' + escapeHtml(clubTitle) + '">' +
        '</div>' +
        '<div class="mobile-nav-drawer-titles">' +
          '<div class="mobile-nav-drawer-club">' + escapeHtml(clubTitle) + '</div>' +
          (activeTeam ? '<div class="mobile-nav-drawer-team">' + escapeHtml(activeTeam) + '</div>' : '') +
        '</div>' +
      '</div>' +
      '<button type="button" id="closeMobileNavDrawerBtn" class="mobile-nav-drawer-close" aria-label="Close navigation menu">&times;</button>' +
    '</div>' +
    '<nav class="mobile-nav-drawer-list" aria-label="Mobile Workspace Navigation">' +
      itemsHtml +
    '</nav>' +
    (showUserChip
      ? '<div class="mobile-nav-drawer-footer">' +
          '<div class="mobile-nav-drawer-user">' +
            (avatarSrc
              ? '<img src="' + escapeHtml(avatarSrc) + '" alt="" class="mobile-nav-drawer-avatar">'
              : '<span class="mobile-nav-drawer-dot" aria-hidden="true"></span>') +
            '<span class="mobile-nav-drawer-user-text">' + escapeHtml(userBadgeText) + '</span>' +
          '</div>' +
        '</div>'
      : '');

  const closeBtn = document.getElementById('closeMobileNavDrawerBtn');
  if (closeBtn) {
    closeBtn.onclick = () => closeMobileNavDrawer(true);
  }
  drawer.querySelectorAll('[data-mobile-nav-tab]').forEach(btn => {
    (btn as HTMLButtonElement).onclick = () => {
      const tabKey = btn.getAttribute('data-mobile-nav-tab') || 'calendar';
      closeMobileNavDrawer(false);
      if (boundOnSelectTab) boundOnSelectTab(tabKey);
    };
  });
}

export function openMobileNavDrawer(): void {
  const drawer = document.getElementById('mobileNavDrawer');
  const backdrop = document.getElementById('mobileNavDrawerBackdrop');
  const menuBtn = document.getElementById('mobileNavMenuBtn');
  if (!drawer) return;
  syncMobileNavDrawerState();
  drawer.hidden = false;
  if (backdrop) backdrop.hidden = false;
  requestAnimationFrame(() => {
    drawer.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    if (backdrop) backdrop.classList.add('open');
  });
  if (menuBtn) menuBtn.setAttribute('aria-expanded', 'true');
  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.add('mobile-nav-drawer-open');
  }
  const firstItem = drawer.querySelector('[data-mobile-nav-tab]') as HTMLElement | null;
  if (firstItem) setTimeout(() => firstItem.focus(), 40);
}

export function initMobileNavDrawer(onSelectTab: (tabKey: string) => void): void {
  boundOnSelectTab = onSelectTab;
  syncMobileNavDrawerState();
  if (drawerListenersBound) return;
  drawerListenersBound = true;

  const menuBtn = document.getElementById('mobileNavMenuBtn');
  const backdrop = document.getElementById('mobileNavDrawerBackdrop');
  if (menuBtn) {
    menuBtn.onclick = () => {
      if (isMobileNavDrawerOpen()) closeMobileNavDrawer(false);
      else openMobileNavDrawer();
    };
  }
  if (backdrop) {
    backdrop.onclick = () => closeMobileNavDrawer(true);
  }
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && isMobileNavDrawerOpen()) {
      e.preventDefault();
      e.stopPropagation();
      closeMobileNavDrawer(true);
    }
  });
  window.addEventListener('resize', () => {
    if (
      isMobileNavDrawerOpen() &&
      window.innerWidth > 780 &&
      !document.documentElement.classList.contains('mobile-preview-frame')
    ) {
      closeMobileNavDrawer(false);
    }
  });
}
