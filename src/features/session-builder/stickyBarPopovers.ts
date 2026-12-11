import { enhanceBuilderPhaseTabsForMobile } from './mobilePhaseNav.ts';

export interface StickyBarPopoverHandlersOptions {
  closeSessionBuilderModal: () => void;
  openInBuilderDrillDrawer?: (opts?: any) => void;
  updateStickyActionBar: () => void;
}

const GAMEDAY_SUBPAGE_LABELS: Record<string, string> = {
  lineup: 'Lineup & Pitch',
  subs: 'Subbing',
  notes: 'Coaching Notes',
  stats: 'Live Stats',
  attendance: 'Attendance'
};

const GAMEDAY_SUBPAGE_DEFS = [
  { key: 'lineup', label: 'Lineup & Pitch' },
  { key: 'subs', label: 'Substitution Tracker' },
  { key: 'notes', label: 'Coaching Notes' },
  { key: 'stats', label: 'Live Stat Tagging' },
  { key: 'attendance', label: 'Attendance & Call-Ups' }
];

export function setActiveGamedaySubpage(rawPageKey: string): void {
  if (typeof document === 'undefined') return;
  const pageKey = GAMEDAY_SUBPAGE_LABELS[rawPageKey] ? rawPageKey : 'lineup';

  document.querySelectorAll<HTMLElement>('#gamedaySubpageTabsBar .builder-phase-tab-item').forEach(item => {
    const isMatch = item.getAttribute('data-gameday-page') === pageKey;
    item.classList.toggle('active', isMatch);
    const btn = item.querySelector('[role="tab"]');
    if (btn) btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
  });

  document.querySelectorAll<HTMLElement>('.gameday-subpage-panel').forEach(panel => {
    panel.classList.toggle('active', panel.getAttribute('data-gameday-panel') === pageKey);
  });

  document.querySelectorAll<HTMLElement>('#stickyGamedayPagesMenu .sticky-up-menu-item').forEach(item => {
    item.classList.toggle('active', item.getAttribute('data-gameday-page') === pageKey);
  });

  const pagesTrigger = document.getElementById('stickyGamedayPagesBtn');
  if (pagesTrigger) {
    pagesTrigger.innerHTML =
      '<span class="sticky-hide-mobile">Page: </span>' + (GAMEDAY_SUBPAGE_LABELS[pageKey] || 'Lineup & Pitch') + ' &#9662;';
  }

  const gamedayTabsBar = document.getElementById('gamedaySubpageTabsBar');
  if (gamedayTabsBar) {
    enhanceBuilderPhaseTabsForMobile(gamedayTabsBar, {
      phaseDefs: GAMEDAY_SUBPAGE_DEFS,
      activePhase: pageKey,
      presentCount: 0,
      countByPhase: {},
      canShowPlusMenu: false,
      onSelectPhase: nextPage => setActiveGamedaySubpage(nextPage)
    });
  }
}

export function closeAllStickyUpMenus(): void {
  if (typeof document === 'undefined') return;
  document.querySelectorAll<HTMLElement>('.sticky-up-menu.open').forEach(menu => {
    menu.classList.remove('open');
    menu.style.position = '';
    menu.style.left = '';
    menu.style.right = '';
    menu.style.bottom = '';
  });
  document.querySelectorAll('.sticky-menu-trigger[aria-expanded="true"]').forEach(btn => {
    btn.setAttribute('aria-expanded', 'false');
  });
}

export function isPlayerProfileViewOpen(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.getElementById('playerAttendanceModal');
  return Boolean(el && (el.classList.contains('open') || el.classList.contains('active')));
}

export function getActivePlayerProfileSubtab(): string {
  if (typeof document === 'undefined') return 'profile';
  const activeBtn = document.querySelector('#playerAttendanceModal .profile-subtab-btn.active');
  return activeBtn?.getAttribute('data-profile-tab') || 'profile';
}

let stickyBarBound = false;

export function bindStickyBarPopoverAndProxyHandlers(opts: StickyBarPopoverHandlersOptions): void {
  if (typeof document === 'undefined' || stickyBarBound) return;
  stickyBarBound = true;

  const wireMenuToggle = (triggerId: string, menuId: string) => {
    const trigger = document.getElementById(triggerId);
    const menu = document.getElementById(menuId) as HTMLElement | null;
    if (!trigger || !menu) return;
    trigger.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = !menu.classList.contains('open');
      closeAllStickyUpMenus();
      if (willOpen) {
        menu.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
        const rect = trigger.getBoundingClientRect();
        const menuWidth = menu.offsetWidth || 224;
        const clampedLeft = Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8));
        menu.style.position = 'fixed';
        menu.style.left = Math.round(clampedLeft) + 'px';
        menu.style.right = 'auto';
        menu.style.bottom = Math.max(48, Math.round(window.innerHeight - rect.top + 8)) + 'px';
      }
    });
    menu.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('.sticky-up-menu-item')) {
        closeAllStickyUpMenus();
      }
    });
  };

  wireMenuToggle('stickyBuilderMoreBtn', 'stickyBuilderMoreMenu');
  wireMenuToggle('stickyGamedayPagesBtn', 'stickyGamedayPagesMenu');
  wireMenuToggle('stickyGamedayMoreBtn', 'stickyGamedayMoreMenu');

  const controlsScroller = document.querySelector('.sticky-action-controls');
  if (controlsScroller) {
    controlsScroller.addEventListener('scroll', () => {
      closeAllStickyUpMenus();
    });
  }

  document.querySelectorAll<HTMLElement>('#gamedaySubpageTabsBar [data-gameday-page]').forEach(el => {
    el.addEventListener('click', () => {
      const pageKey = el.getAttribute('data-gameday-page') || 'lineup';
      setActiveGamedaySubpage(pageKey);
    });
  });

  document.querySelectorAll<HTMLElement>('#stickyGamedayPagesMenu [data-gameday-page]').forEach(el => {
    el.addEventListener('click', () => {
      const pageKey = el.getAttribute('data-gameday-page') || 'lineup';
      setActiveGamedaySubpage(pageKey);
    });
  });

  const activeGdTab = document.querySelector('#gamedaySubpageTabsBar .builder-phase-tab-item.active');
  setActiveGamedaySubpage(activeGdTab?.getAttribute('data-gameday-page') || 'lineup');

  const newBlankGameBtn = document.getElementById('newBlankGameBtn');
  if (newBlankGameBtn) {
    newBlankGameBtn.addEventListener('click', () => {
      setActiveGamedaySubpage('lineup');
    });
  }

  document.getElementById('stickyGamedayCopyLastMenuItem')?.addEventListener('click', () => {
    document.getElementById('copyLastGameLineupBtn')?.click();
  });
  document.getElementById('stickyGamedayNewGameMenuItem')?.addEventListener('click', () => {
    document.getElementById('newBlankGameBtn')?.click();
  });

  document.addEventListener('click', e => {
    const target = e.target as HTMLElement | null;
    if (!target || !target.closest('.sticky-menu-wrap')) {
      closeAllStickyUpMenus();
    }
    if (target && target.closest('#playerAttendanceModal .profile-subtab-btn')) {
      setTimeout(() => opts.updateStickyActionBar(), 0);
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const openMenu = document.querySelector('.sticky-up-menu.open');
      if (openMenu) {
        e.stopPropagation();
        closeAllStickyUpMenus();
      }
    }
  });

  const builderPrintBtn = document.getElementById('stickyBuilderPrintBtn');
  if (builderPrintBtn) {
    builderPrintBtn.addEventListener('click', () => {
      window.print();
    });
  }

  const builderAddDrillsBtn = document.getElementById('stickyBuilderAddDrillsBtn');
  if (builderAddDrillsBtn) {
    builderAddDrillsBtn.addEventListener('click', () => {
      opts.openInBuilderDrillDrawer?.();
    });
  }

  const profileSaveBtn = document.getElementById('stickyProfileSaveBtn');
  if (profileSaveBtn) {
    profileSaveBtn.addEventListener('click', () => {
      const subtab = getActivePlayerProfileSubtab();
      if (subtab === 'idp') {
        document.getElementById('savePlayerIdpSummaryBtn')?.click();
      } else {
        document.getElementById('savePlayerProfileDetailsBtn')?.click();
      }
    });
  }

  const bulkRosterBtn = document.getElementById('toggleBulkRosterPasteBtn');
  if (bulkRosterBtn) {
    bulkRosterBtn.addEventListener('click', () => {
      setTimeout(() => {
        const drawer = document.getElementById('bulkRosterPasteDrawer');
        if (drawer && drawer.style.display === 'block' && typeof drawer.scrollIntoView === 'function') {
          drawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }, 20);
    });
  }

  const profileModalEl = document.getElementById('playerAttendanceModal');
  if (profileModalEl && typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(() => {
      opts.updateStickyActionBar();
    });
    observer.observe(profileModalEl, { attributes: true, attributeFilter: ['class'] });
  }
}
