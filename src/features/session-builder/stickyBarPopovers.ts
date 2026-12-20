import { closeTransientOverlayModals } from './topBarContextUi.ts';
import { bindGamedaySwipeNavigation } from './gamedaySwipeNav.ts';
import {
  initGamedayFullscreen,
  registerGamedaySubpageSetter,
  syncGamedayLineupFullscreenForPage
} from '../gameday/gamedayFullscreen.ts';
import { closeProfilePagesDropdown, getActiveProfilePageKey } from '../roster/profilePagesController.ts';

export interface StickyBarPopoverHandlersOptions {
  closeSessionBuilderModal: () => void;
  openInBuilderDrillDrawer?: (opts?: any) => void;
  updateStickyActionBar: () => void;
}

const GAMEDAY_SUBPAGE_LABELS: Record<string, string> = {
  lineup: 'Lineup & Pitch',
  subs: 'Sub Rotation',
  notes: 'Coaching Notes',
  stats: 'Live Stats',
  attendance: 'Attendance'
};

const GAMEDAY_DROPDOWN_LABELS: Record<string, string> = {
  lineup: 'Gameday Lineup',
  stats: 'Live Stats',
  notes: 'Coaching Notes'
};

let gamedaySubpagesRestrictedForTM = false;

export function syncGamedaySubpageRoleAccess(isTeamManager: boolean): void {
  if (typeof document === 'undefined') return;
  const enteringTM = isTeamManager && !gamedaySubpagesRestrictedForTM;
  gamedaySubpagesRestrictedForTM = isTeamManager;
  if (document.body) {
    document.body.classList.toggle('team-manager-gameday-readonly', isTeamManager);
  }

  document.querySelectorAll<HTMLElement>(
    '#stickyGamedayDesktopPages [data-gameday-page="notes"], #stickyGamedayPagesMenu [data-gameday-page="notes"], #gdSubtabDropdownMenu [data-gameday-page="notes"], #gdFullscreenBar [data-gameday-page="notes"]'
  ).forEach(el => {
    el.style.display = isTeamManager ? 'none' : '';
    el.hidden = isTeamManager;
  });

  const notesPanel = document.querySelector<HTMLElement>('.gameday-subpage-panel[data-gameday-panel="notes"]');
  if (notesPanel) {
    notesPanel.style.display = isTeamManager ? 'none' : '';
    if (isTeamManager) notesPanel.classList.remove('active');
  }

  document.querySelectorAll<HTMLElement>(
    '#stickyGamedayDesktopPages [data-gameday-page="stats"], #stickyGamedayPagesMenu [data-gameday-page="stats"]'
  ).forEach(el => {
    el.style.order = isTeamManager ? '-1' : '';
  });

  const sheetSub = document.querySelector('#stickyGamedayPagesSheet .sticky-sheet-sub');
  if (sheetSub) {
    sheetSub.textContent = isTeamManager
      ? 'Switch between live stats, lineup, sub rotation, and attendance.'
      : 'Switch between lineup, sub rotation, notes, live stats, and attendance.';
  }

  const actionsSheetSub = document.querySelector('#stickyGamedayActionsSheet .sticky-sheet-sub');
  if (actionsSheetSub) {
    actionsSheetSub.textContent = isTeamManager
      ? 'Save your tracked live match stats and score.'
      : 'Save your match details and lineups, or delete this game from the schedule.';
  }

  // Keep #gameTeamSelect enabled so Team Managers assigned to multiple squads can switch teams.
  ['gameOpponentInput', 'gameDateInput', 'gameTimeInput', 'gameLocationInput'].forEach(id => {
    const inp = document.getElementById(id) as HTMLInputElement | null;
    if (!inp) return;
    inp.readOnly = isTeamManager;
    inp.disabled = isTeamManager;
  });

  [
    'gameFormationSelect',
    'opponentFormationSelect',
    'toggleOpponentOverlayBtn',
    'subMinuteInput',
    'subOffSelect',
    'subOnSelect',
    'logSubBtn',
    'setPiecePrimaryTakerSelect',
    'setPieceBackupTakerSelect',
    'setPieceTargetPlayersInput',
    'setPieceNotesInput',
    'clearSetPiecePinsBtn'
  ].forEach(id => {
    const el = document.getElementById(id) as HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
    if (el) el.disabled = isTeamManager;
  });

  const lineupActionsMenu = document.getElementById('gdLineupActionsMenu') as HTMLElement | null;
  const attendanceActionsMenu = document.getElementById('gdAttendanceActionsMenu') as HTMLElement | null;
  if (isTeamManager) {
    if (lineupActionsMenu) lineupActionsMenu.hidden = true;
    if (attendanceActionsMenu) attendanceActionsMenu.hidden = true;
    document.getElementById('gdLineupActionsBtn')?.setAttribute('aria-expanded', 'false');
    document.getElementById('gdAttendanceActionsBtn')?.setAttribute('aria-expanded', 'false');
  }

  const delGameBtn = document.getElementById('deleteCurrentGameBtn') as HTMLElement | null;
  if (delGameBtn) {
    delGameBtn.style.display = isTeamManager ? 'none' : 'flex';
  }

  const currentActive =
    document.querySelector('.gameday-subpage-panel.active')?.getAttribute('data-gameday-panel') ||
    document.querySelector('#stickyGamedayPagesMenu .sticky-up-menu-item.active')?.getAttribute('data-gameday-page') ||
    'lineup';

  if (isTeamManager && (enteringTM || currentActive === 'notes')) {
    setActiveGamedaySubpage('stats');
  } else if (!isTeamManager && currentActive === 'notes') {
    setActiveGamedaySubpage('notes');
  }
}

export function setActiveGamedaySubpage(rawPageKey: string): void {
  if (typeof document === 'undefined') return;
  let pageKey = GAMEDAY_SUBPAGE_LABELS[rawPageKey] ? rawPageKey : gamedaySubpagesRestrictedForTM ? 'stats' : 'lineup';
  if (gamedaySubpagesRestrictedForTM && pageKey === 'notes') {
    pageKey = 'stats';
  }

  document.querySelectorAll<HTMLElement>('.gameday-subpage-panel').forEach(panel => {
    panel.classList.toggle('active', panel.getAttribute('data-gameday-panel') === pageKey);
  });

  document.querySelectorAll<HTMLElement>('#stickyGamedayPagesMenu .sticky-up-menu-item').forEach(item => {
    item.classList.toggle('active', item.getAttribute('data-gameday-page') === pageKey);
  });
  document.querySelectorAll<HTMLElement>('#stickyGamedayDesktopPages [data-gameday-page], #gdFullscreenBar [data-gameday-page]').forEach(btn => {
    const isMatch = btn.getAttribute('data-gameday-page') === pageKey;
    btn.classList.toggle('active', isMatch);
    btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
  });

  const pagesTrigger = document.getElementById('stickyGamedayPagesBtn');
  if (pagesTrigger) {
    pagesTrigger.innerHTML =
      '<span class="sticky-hide-mobile">Page: </span>' + (GAMEDAY_SUBPAGE_LABELS[pageKey] || 'Lineup & Pitch') + ' &#9662;';
  }

  document.querySelectorAll<HTMLElement>('#gdSubtabDropdownMenu [data-gameday-page]').forEach(btn => {
    const isMatch = btn.getAttribute('data-gameday-page') === pageKey;
    btn.classList.toggle('active', isMatch);
    btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
  });
  const dropdownLabel = document.getElementById('gdSubtabDropdownLabel');
  if (dropdownLabel) {
    dropdownLabel.textContent = GAMEDAY_DROPDOWN_LABELS[pageKey] || GAMEDAY_SUBPAGE_LABELS[pageKey] || 'Gameday Lineup';
  }
  syncGamedayLineupFullscreenForPage(pageKey);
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
  closeProfilePagesDropdown();
}

export function isPlayerProfileViewOpen(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.getElementById('playerAttendanceModal');
  return Boolean(el && (el.classList.contains('open') || el.classList.contains('active')));
}

export function getActivePlayerProfileSubtab(): string {
  if (typeof document === 'undefined') return 'profile';
  const activePanel = document.querySelector('#playerAttendanceModal .profile-page-panel.is-active');
  return activePanel?.getAttribute('data-profile-page') || getActiveProfilePageKey() || 'profile';
}

let stickyBarBound = false;

export function bindStickyBarPopoverAndProxyHandlers(opts: StickyBarPopoverHandlersOptions): void {
  if (typeof document === 'undefined' || stickyBarBound) return;
  stickyBarBound = true;

  const wireSheetToggle = (triggerId: string | null, sheetId: string) => {
    const trigger = triggerId ? document.getElementById(triggerId) : null;
    const sheet = document.getElementById(sheetId) as HTMLElement | null;
    if (!sheet) return;
    if (trigger) {
      trigger.addEventListener('click', e => {
        e.stopPropagation();
        const willOpen = !sheet.classList.contains('open');
        closeAllStickyUpMenus();
        if (willOpen) {
          if (sheetId !== 'stickyEditSessionSheet') {
            closeTransientOverlayModals();
          }
          sheet.classList.add('open');
          sheet.setAttribute('aria-hidden', 'false');
          trigger.setAttribute('aria-expanded', 'true');
        }
      });
    }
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
  wireSheetToggle('stickyBuilderEditSessionBtn', 'stickyEditSessionSheet');
  wireSheetToggle('stickyGamedayPagesBtn', 'stickyGamedayPagesSheet');
  wireSheetToggle('gamedayActionsTriggerBtn', 'stickyGamedayActionsSheet');
  wireSheetToggle('stickyRosterActionsBtn', 'stickyRosterActionsSheet');
  wireSheetToggle(null, 'stickyAddPlayerSheet');

  const controlsScroller = document.querySelector('.sticky-action-controls');
  if (controlsScroller) {
    controlsScroller.addEventListener('scroll', () => {
      closeAllStickyUpMenus();
    });
  }
  if (typeof window !== 'undefined') {
    let resizeRaf = 0;
    window.addEventListener('resize', () => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0;
        opts.updateStickyActionBar();
      });
    });
  }

  const gdDropdownTrigger = document.getElementById('gdSubtabDropdownTrigger');
  const gdDropdownMenu = document.getElementById('gdSubtabDropdownMenu') as HTMLElement | null;
  const setGdDropdownOpen = (open: boolean) => {
    if (!gdDropdownTrigger || !gdDropdownMenu) return;
    gdDropdownMenu.hidden = !open;
    gdDropdownTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
  };
  if (gdDropdownTrigger && gdDropdownMenu) {
    gdDropdownTrigger.addEventListener('click', e => {
      e.stopPropagation();
      closeAllStickyUpMenus();
      setGdDropdownOpen(Boolean(gdDropdownMenu.hidden));
    });
  }

  document.querySelectorAll<HTMLElement>('#stickyGamedayPagesMenu [data-gameday-page], #stickyGamedayDesktopPages [data-gameday-page], #gdSubtabDropdownMenu [data-gameday-page], #gdFullscreenBar [data-gameday-page]').forEach(el => {
    el.addEventListener('click', () => {
      const pageKey = el.getAttribute('data-gameday-page') || 'lineup';
      setActiveGamedaySubpage(pageKey);
      setGdDropdownOpen(false);
    });
  });

  bindGamedaySwipeNavigation({
    getAvailablePages: () => (gamedaySubpagesRestrictedForTM ? ['stats', 'lineup'] : ['lineup', 'stats', 'notes']),
    getCurrentPage: () =>
      document.querySelector('.gameday-subpage-panel.active')?.getAttribute('data-gameday-panel') ||
      (gamedaySubpagesRestrictedForTM ? 'stats' : 'lineup'),
    setPage: pageKey => {
      setGdDropdownOpen(false);
      setActiveGamedaySubpage(pageKey);
    }
  });
  registerGamedaySubpageSetter(setActiveGamedaySubpage);
  initGamedayFullscreen();

  const activeGdMenu = document.querySelector('#stickyGamedayPagesMenu .sticky-up-menu-item.active');
  setActiveGamedaySubpage(activeGdMenu?.getAttribute('data-gameday-page') || 'lineup');

  const newBlankGameBtn = document.getElementById('newBlankGameBtn');
  if (newBlankGameBtn) {
    newBlankGameBtn.addEventListener('click', () => {
      setActiveGamedaySubpage(gamedaySubpagesRestrictedForTM ? 'stats' : 'lineup');
    });
  }

  const lineupActionsWrap = document.getElementById('gdLineupActionsWrap');
  const lineupActionsBtn = document.getElementById('gdLineupActionsBtn');
  const lineupActionsMenu = document.getElementById('gdLineupActionsMenu') as HTMLElement | null;
  const setLineupActionsOpen = (open: boolean) => {
    if (!lineupActionsBtn || !lineupActionsMenu) return;
    lineupActionsMenu.hidden = !open;
    lineupActionsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  };
  if (lineupActionsBtn && lineupActionsMenu) {
    lineupActionsBtn.addEventListener('click', e => {
      e.stopPropagation();
      closeAllStickyUpMenus();
      setAttendanceActionsOpen(false);
      setLineupActionsOpen(Boolean(lineupActionsMenu.hidden));
    });
    lineupActionsMenu.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('.gd-lineup-action-item')) {
        setLineupActionsOpen(false);
      }
    });
  }

  const attendanceActionsWrap = document.getElementById('gdAttendanceActionsWrap');
  const attendanceActionsBtn = document.getElementById('gdAttendanceActionsBtn');
  const attendanceActionsMenu = document.getElementById('gdAttendanceActionsMenu') as HTMLElement | null;
  const setAttendanceActionsOpen = (open: boolean) => {
    if (!attendanceActionsBtn || !attendanceActionsMenu) return;
    attendanceActionsMenu.hidden = !open;
    attendanceActionsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  };
  if (attendanceActionsBtn && attendanceActionsMenu) {
    attendanceActionsBtn.addEventListener('click', e => {
      e.stopPropagation();
      closeAllStickyUpMenus();
      setLineupActionsOpen(false);
      setAttendanceActionsOpen(Boolean(attendanceActionsMenu.hidden));
    });
    attendanceActionsMenu.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (target && (target.closest('.gd-lineup-action-item') || target.closest('#addGamePlayerBtn'))) {
        setAttendanceActionsOpen(false);
      }
    });
  }

  document.addEventListener('click', e => {
    const target = e.target as HTMLElement | null;
    if (lineupActionsWrap && lineupActionsMenu && !lineupActionsMenu.hidden && !target?.closest('#gdLineupActionsWrap')) {
      setLineupActionsOpen(false);
    }
    if (
      attendanceActionsWrap &&
      attendanceActionsMenu &&
      !attendanceActionsMenu.hidden &&
      !target?.closest('#gdAttendanceActionsWrap')
    ) {
      setAttendanceActionsOpen(false);
    }
    if (gdDropdownMenu && !gdDropdownMenu.hidden && !target?.closest('#gdMobileSubtabDropdown')) {
      setGdDropdownOpen(false);
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const exampleModal = document.getElementById('addPlayerExampleModal');
      if (exampleModal?.classList.contains('open')) {
        e.stopImmediatePropagation();
        exampleModal.classList.remove('open');
        exampleModal.setAttribute('aria-hidden', 'true');
        return;
      }
      if (gdDropdownMenu && !gdDropdownMenu.hidden) {
        e.stopImmediatePropagation();
        setGdDropdownOpen(false);
        return;
      }
      if (lineupActionsMenu && !lineupActionsMenu.hidden) {
        e.stopImmediatePropagation();
        setLineupActionsOpen(false);
        return;
      }
      if (attendanceActionsMenu && !attendanceActionsMenu.hidden) {
        e.stopImmediatePropagation();
        setAttendanceActionsOpen(false);
        return;
      }
      const openSheet = document.querySelector('.sticky-sheet-backdrop.open, #stickyBuilderMoreSheet.open');
      if (openSheet) {
        e.stopImmediatePropagation();
        closeAllStickyUpMenus();
        return;
      }
      if (document.body?.classList.contains('clean-preview-mode') && !document.querySelector('.mpn-dropdown-menu.open')) {
        e.stopImmediatePropagation();
        document.body.classList.remove('clean-preview-mode');
        document.body.classList.remove('clean-preview-show-lineup');
        opts.updateStickyActionBar();
      }
    }
  });

  const togglePreviewBtn = document.getElementById('toggleCleanPreviewBtn');
  if (togglePreviewBtn) {
    togglePreviewBtn.addEventListener('click', () => {
      closeAllStickyUpMenus();
      const entering = !document.body?.classList.contains('clean-preview-mode');
      document.body?.classList.toggle('clean-preview-mode', entering);
      if (!entering) document.body?.classList.remove('clean-preview-show-lineup');
      opts.updateStickyActionBar();
    });
  }

  const cleanPreviewBenchBtn = document.getElementById('cleanPreviewBenchToggleBtn');
  if (cleanPreviewBenchBtn) {
    cleanPreviewBenchBtn.style.display = 'none';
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

  const setAddPlayerSheetMode = (mode: 'single' | 'bulk') => {
    const isBulk = mode === 'bulk';
    const singleBtn = document.getElementById('addPlayerSingleModeBtn');
    const bulkBtn = document.getElementById('addPlayerBulkModeBtn');
    const singlePanel = document.getElementById('addPlayerSingleModePanel') as HTMLElement | null;
    const bulkPanel = document.getElementById('addPlayerBulkModePanel') as HTMLElement | null;
    const sheetDialog = document.querySelector('#stickyAddPlayerSheet .sticky-popup-sheet');
    if (singleBtn) {
      singleBtn.classList.toggle('active', !isBulk);
      singleBtn.setAttribute('aria-selected', !isBulk ? 'true' : 'false');
    }
    if (bulkBtn) {
      bulkBtn.classList.toggle('active', isBulk);
      bulkBtn.setAttribute('aria-selected', isBulk ? 'true' : 'false');
    }
    if (singlePanel) singlePanel.hidden = isBulk;
    if (bulkPanel) bulkPanel.hidden = !isBulk;
    if (sheetDialog) sheetDialog.classList.toggle('is-bulk-mode', isBulk);
    setTimeout(() => {
      document.getElementById(isBulk ? 'bulkRosterPasteTextarea' : 'masterNewPlayerNameInput')?.focus();
    }, 30);
  };

  document.getElementById('addPlayerSingleModeBtn')?.addEventListener('click', () => setAddPlayerSheetMode('single'));
  document.getElementById('addPlayerBulkModeBtn')?.addEventListener('click', () => setAddPlayerSheetMode('bulk'));

  document.getElementById('closeAddPlayerSheetBtn')?.addEventListener('click', () => closeAllStickyUpMenus());

  const exampleModal = document.getElementById('addPlayerExampleModal');
  const setExampleModalOpen = (open: boolean) => {
    if (!exampleModal) return;
    exampleModal.classList.toggle('open', open);
    exampleModal.setAttribute('aria-hidden', open ? 'false' : 'true');
  };
  document.getElementById('addPlayerSeeExampleBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    setExampleModalOpen(true);
  });
  document.getElementById('closeAddPlayerExampleBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    setExampleModalOpen(false);
  });
  exampleModal?.addEventListener('click', e => {
    if (e.target === exampleModal) setExampleModalOpen(false);
  });

  document.getElementById('rosterActionsAddPlayerBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    closeTransientOverlayModals();
    closeAllStickyUpMenus();
    const sheet = document.getElementById('stickyAddPlayerSheet');
    if (sheet) {
      sheet.classList.add('open');
      sheet.setAttribute('aria-hidden', 'false');
      setAddPlayerSheetMode('single');
    }
  });
  document.getElementById('rosterActionsLoadSummaryBtn')?.addEventListener('click', () => {
    closeAllStickyUpMenus();
  });
  document.getElementById('openSeasonManagerModalBtn')?.addEventListener('click', closeTransientOverlayModals);

  const profileModalEl = document.getElementById('playerAttendanceModal');
  if (profileModalEl && typeof MutationObserver !== 'undefined') {
    const observer = new MutationObserver(() => {
      opts.updateStickyActionBar();
    });
    observer.observe(profileModalEl, { attributes: true, attributeFilter: ['class'] });
  }
}
