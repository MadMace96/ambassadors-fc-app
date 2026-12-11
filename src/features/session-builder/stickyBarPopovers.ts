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
  setpieces: 'Set-Piece Lab',
  attendance: 'Attendance'
};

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
    pagesTrigger.innerHTML = 'Page: ' + (GAMEDAY_SUBPAGE_LABELS[pageKey] || 'Lineup & Pitch') + ' &#9662;';
  }
}

export function closeAllStickyUpMenus(): void {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('.sticky-up-menu.open').forEach(menu => {
    menu.classList.remove('open');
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
    const menu = document.getElementById(menuId);
    if (!trigger || !menu) return;
    trigger.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = !menu.classList.contains('open');
      closeAllStickyUpMenus();
      if (willOpen) {
        menu.classList.add('open');
        trigger.setAttribute('aria-expanded', 'true');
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

  const newBlankGameBtn = document.getElementById('newBlankGameBtn');
  if (newBlankGameBtn) {
    newBlankGameBtn.addEventListener('click', () => {
      setActiveGamedaySubpage('lineup');
    });
  }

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

  const builderBackMenuBtn = document.getElementById('stickyBuilderBackBtn');
  if (builderBackMenuBtn) {
    builderBackMenuBtn.addEventListener('click', () => {
      opts.closeSessionBuilderModal();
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
