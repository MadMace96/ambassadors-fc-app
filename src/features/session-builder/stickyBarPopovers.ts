import { closeTransientOverlayModals } from './topBarContextUi.ts';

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

export function setActiveGamedaySubpage(rawPageKey: string): void {
  if (typeof document === 'undefined') return;
  const pageKey = GAMEDAY_SUBPAGE_LABELS[rawPageKey] ? rawPageKey : 'lineup';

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
}

export function closeAllStickyUpMenus(): void {
  if (typeof document === 'undefined') return;
  document.querySelectorAll<HTMLElement>('.sticky-sheet-backdrop.open, #stickyBuilderMoreSheet.open').forEach(sheet => {
    sheet.classList.remove('open');
    sheet.setAttribute('aria-hidden', 'true');
  });
  document.querySelectorAll('.sticky-menu-trigger[aria-expanded="true"], #stickyBuilderMoreBtn[aria-expanded="true"], #topBarAttTallyBtn[aria-expanded="true"]').forEach(btn => {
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

  const wireSheetToggle = (triggerId: string, sheetId: string) => {
    const trigger = document.getElementById(triggerId);
    const sheet = document.getElementById(sheetId) as HTMLElement | null;
    if (!trigger || !sheet) return;
    trigger.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = !sheet.classList.contains('open');
      closeAllStickyUpMenus();
      if (willOpen) {
        if (sheetId !== 'stickyBuilderMoreSheet' && sheetId !== 'stickyEditSessionSheet') {
          closeTransientOverlayModals();
        }
        sheet.classList.add('open');
        sheet.setAttribute('aria-hidden', 'false');
        trigger.setAttribute('aria-expanded', 'true');
      }
    });
    sheet.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (
        e.target === sheet ||
        (target && (target.closest('.sticky-up-menu-item') || target.closest('.sticky-sheet-close-btn')))
      ) {
        closeAllStickyUpMenus();
      }
    });
  };

  wireSheetToggle('topBarMenuBtn', 'topBarMenuSheet');
  wireSheetToggle('stickyBuilderMoreBtn', 'stickyBuilderMoreSheet');
  wireSheetToggle('stickyBuilderEditSessionBtn', 'stickyEditSessionSheet');
  wireSheetToggle('stickyGamedayPagesBtn', 'stickyGamedayPagesSheet');
  wireSheetToggle('stickyGamedayMoreBtn', 'stickyGamedayMoreSheet');
  wireSheetToggle('stickyRosterActionsBtn', 'stickyRosterActionsSheet');
  wireSheetToggle('stickyOpenAddPlayerBtn', 'stickyAddPlayerSheet');

  document.getElementById('stickyOpenAddPlayerBtn')?.addEventListener('click', () => {
    setTimeout(() => document.getElementById('masterNewPlayerNameInput')?.focus(), 40);
  });

  const controlsScroller = document.querySelector('.sticky-action-controls');
  if (controlsScroller) {
    controlsScroller.addEventListener('scroll', () => {
      closeAllStickyUpMenus();
    });
  }

  document.querySelectorAll<HTMLElement>('#stickyGamedayPagesMenu [data-gameday-page]').forEach(el => {
    el.addEventListener('click', () => {
      const pageKey = el.getAttribute('data-gameday-page') || 'lineup';
      setActiveGamedaySubpage(pageKey);
    });
  });

  const activeGdMenu = document.querySelector('#stickyGamedayPagesMenu .sticky-up-menu-item.active');
  setActiveGamedaySubpage(activeGdMenu?.getAttribute('data-gameday-page') || 'lineup');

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
    if (target && target.closest('#playerAttendanceModal .profile-subtab-btn')) {
      setTimeout(() => opts.updateStickyActionBar(), 0);
    }
    if (
      document.getElementById('stickyBuilderMoreSheet')?.classList.contains('open') &&
      !target?.closest('#sbSessionActionsBar')
    ) {
      closeAllStickyUpMenus();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const openSheet = document.querySelector('.sticky-sheet-backdrop.open, #stickyBuilderMoreSheet.open');
      if (openSheet) {
        e.stopPropagation();
        closeAllStickyUpMenus();
        return;
      }
      if (document.body?.classList.contains('clean-preview-mode') && !document.querySelector('.mpn-dropdown-menu.open')) {
        e.stopPropagation();
        document.body.classList.remove('clean-preview-mode');
      }
    }
  });

  const togglePreviewBtn = document.getElementById('toggleCleanPreviewBtn');
  if (togglePreviewBtn) {
    togglePreviewBtn.addEventListener('click', () => {
      closeAllStickyUpMenus();
      document.body?.classList.toggle('clean-preview-mode');
    });
  }

  const builderPrintBtn = document.getElementById('stickyBuilderPrintBtn');
  if (builderPrintBtn) {
    builderPrintBtn.addEventListener('click', () => {
      closeAllStickyUpMenus();
      setTimeout(() => window.print(), 60);
    });
  }

  const profileSaveBtn = document.getElementById('stickyProfileSaveBtn');
  if (profileSaveBtn) {
    profileSaveBtn.addEventListener('click', () => {
      document.getElementById('savePlayerProfileDetailsBtn')?.click();
    });
  }

  document.getElementById('rosterActionsAddPlayerBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    closeTransientOverlayModals();
    closeAllStickyUpMenus();
    const sheet = document.getElementById('stickyAddPlayerSheet');
    if (sheet) {
      sheet.classList.add('open');
      sheet.setAttribute('aria-hidden', 'false');
      document.getElementById('stickyOpenAddPlayerBtn')?.setAttribute('aria-expanded', 'true');
      setTimeout(() => document.getElementById('masterNewPlayerNameInput')?.focus(), 40);
    }
  });
  document.getElementById('rosterActionsLoadSummaryBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    closeAllStickyUpMenus();
    document.getElementById('openRosterLoadSummaryBtn')?.click();
  });
  document.getElementById('openSeasonManagerModalBtn')?.addEventListener('click', closeTransientOverlayModals);

  const bulkRosterBtn = document.getElementById('toggleBulkRosterPasteBtn');
  if (bulkRosterBtn) {
    bulkRosterBtn.addEventListener('click', () => {
      closeTransientOverlayModals();
      setTimeout(() => {
        const drawer = document.getElementById('bulkRosterPasteDrawer');
        if (drawer && drawer.style.display === 'block' && typeof drawer.scrollIntoView === 'function') {
          drawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }, 20);
    });
  }
  document.getElementById('closeBulkRosterDrawerBtn')?.addEventListener('click', () => {
    const drawer = document.getElementById('bulkRosterPasteDrawer');
    if (drawer) drawer.style.display = 'none';
  });

  const profileModalEl = document.getElementById('playerAttendanceModal');
  if (profileModalEl && typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(() => {
      opts.updateStickyActionBar();
    });
    observer.observe(profileModalEl, { attributes: true, attributeFilter: ['class'] });
  }
}
