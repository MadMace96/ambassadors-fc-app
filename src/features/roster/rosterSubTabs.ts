import { bindHorizontalSwipeNav, triggerPaneSlideAnimation } from '../../shared/utils/swipeNav.ts';

export type RosterSwipePane = 'roster' | 'summary' | 'attendance';

const ROSTER_PANE_ORDER: RosterSwipePane[] = ['roster', 'summary', 'attendance'];
const ROSTER_PANE_LABELS: Record<RosterSwipePane, string> = {
  roster: 'Roster',
  summary: 'Stats & Summary',
  attendance: 'Attendance'
};

let activePane: RosterSwipePane = 'roster';
let onEnterReportPaneCb: ((pane: 'summary' | 'attendance') => void) | null = null;
let onRefreshReportCb: (() => void) | null = null;
let swipeInitialized = false;

function setRosterDropdownOpen(open: boolean): void {
  const trigger = document.getElementById('rosterSubtabDropdownTrigger');
  const menu = document.getElementById('rosterSubtabDropdownMenu');
  if (trigger) trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (menu) menu.hidden = !open;
}

function getPaneEl(pane: RosterSwipePane): HTMLElement | null {
  if (pane === 'roster') return document.getElementById('rosterPaneList');
  if (pane === 'summary') return document.getElementById('rosterPaneSummary');
  return document.getElementById('rosterPaneAttendance');
}

function getPaneDirection(from: RosterSwipePane, to: RosterSwipePane): 'next' | 'prev' {
  const fromIdx = ROSTER_PANE_ORDER.indexOf(from);
  const toIdx = ROSTER_PANE_ORDER.indexOf(to);
  return toIdx >= fromIdx ? 'next' : 'prev';
}

export function getActiveRosterPane(): RosterSwipePane {
  return activePane;
}

export function setRosterSubTabCallbacks(cbs: {
  onEnterReportPane?: (pane: 'summary' | 'attendance') => void;
  onRefreshReport?: () => void;
}): void {
  if (cbs.onEnterReportPane) onEnterReportPaneCb = cbs.onEnterReportPane;
  if (cbs.onRefreshReport) onRefreshReportCb = cbs.onRefreshReport;
}

export function refreshRosterReportIfActive(): void {
  if (activePane === 'summary' || activePane === 'attendance') {
    onRefreshReportCb?.();
  }
}

export function syncRosterSubTabsDom(direction?: 'next' | 'prev'): void {
  if (typeof document === 'undefined') return;

  const rosterTopBtn = document.getElementById('rosterTopTabRosterBtn');
  const attSummaryTopBtn = document.getElementById('rosterTopTabAttSummaryBtn');
  const isRoster = activePane === 'roster';
  const isReport = activePane === 'summary' || activePane === 'attendance';

  if (rosterTopBtn) {
    rosterTopBtn.classList.toggle('active', isRoster);
    rosterTopBtn.setAttribute('aria-selected', String(isRoster));
  }
  if (attSummaryTopBtn) {
    attSummaryTopBtn.classList.toggle('active', isReport);
    attSummaryTopBtn.setAttribute('aria-selected', String(isReport));
  }

  document.querySelectorAll<HTMLElement>('.roster-subpane-switch-btn[data-roster-pane-target]').forEach(btn => {
    const target = btn.getAttribute('data-roster-pane-target') as RosterSwipePane | null;
    const isActive = target === activePane;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  const dropLabel = document.getElementById('rosterSubtabDropdownLabel');
  if (dropLabel) dropLabel.textContent = ROSTER_PANE_LABELS[activePane];
  document.querySelectorAll<HTMLElement>('#rosterSubtabDropdownMenu [data-roster-dropdown-opt]').forEach(optBtn => {
    const target = optBtn.getAttribute('data-roster-dropdown-opt') as RosterSwipePane | null;
    const isActive = target === activePane;
    optBtn.classList.toggle('active', isActive);
    optBtn.setAttribute('aria-selected', String(isActive));
  });

  ROSTER_PANE_ORDER.forEach(pane => {
    const el = getPaneEl(pane);
    if (!el) return;
    const show = pane === activePane;
    el.hidden = !show;
    el.classList.toggle('active', show);
    if (!show) {
      el.classList.remove('gd-panel-enter-next', 'gd-panel-enter-prev');
    } else if (direction) {
      triggerPaneSlideAnimation(el, direction);
    }
  });
}

export function setActiveRosterPane(
  nextPane: RosterSwipePane,
  opts?: { direction?: 'next' | 'prev'; animate?: boolean; scrollTop?: boolean }
): void {
  const prevPane = activePane;
  const changed = nextPane !== prevPane;
  const direction = opts?.direction || getPaneDirection(prevPane, nextPane);
  activePane = nextPane;

  if (nextPane === 'summary' || nextPane === 'attendance') {
    onEnterReportPaneCb?.(nextPane);
  }

  const shouldAnimate = opts?.animate !== false && changed;
  syncRosterSubTabsDom(shouldAnimate ? direction : undefined);

  if (opts?.scrollTop && typeof window !== 'undefined') {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }
}

export function initRosterSubTabs(): void {
  if (typeof document === 'undefined' || swipeInitialized) return;
  const rosterSection = document.getElementById('tab-roster');
  if (!rosterSection) return;
  swipeInitialized = true;

  const rosterTopBtn = document.getElementById('rosterTopTabRosterBtn');
  const attSummaryTopBtn = document.getElementById('rosterTopTabAttSummaryBtn');

  if (rosterTopBtn) {
    rosterTopBtn.addEventListener('click', () => {
      if (activePane !== 'roster') {
        setActiveRosterPane('roster', { direction: 'prev', animate: true, scrollTop: true });
      }
    });
  }

  if (attSummaryTopBtn) {
    attSummaryTopBtn.addEventListener('click', () => {
      if (activePane === 'roster') {
        setActiveRosterPane('summary', { direction: 'next', animate: true, scrollTop: true });
      }
    });
  }

  rosterSection.querySelectorAll<HTMLElement>('.roster-subpane-switch-btn[data-roster-pane-target]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-roster-pane-target') as RosterSwipePane | null;
      if (target && target !== activePane) {
        setActiveRosterPane(target, { animate: true, scrollTop: false });
      }
    });
  });

  const dropTrigger = document.getElementById('rosterSubtabDropdownTrigger');
  const dropMenu = document.getElementById('rosterSubtabDropdownMenu');
  if (dropTrigger && dropMenu) {
    dropTrigger.addEventListener('click', e => {
      e.stopPropagation();
      setRosterDropdownOpen(Boolean(dropMenu.hidden));
    });
    dropMenu.querySelectorAll<HTMLElement>('[data-roster-dropdown-opt]').forEach(optBtn => {
      optBtn.addEventListener('click', () => {
        const target = optBtn.getAttribute('data-roster-dropdown-opt') as RosterSwipePane | null;
        setRosterDropdownOpen(false);
        if (target && target !== activePane) {
          setActiveRosterPane(target, { animate: true, scrollTop: true });
        }
      });
    });
    document.addEventListener('click', e => {
      const target = e.target as Node | null;
      const wrap = document.getElementById('rosterMobileSubtabDropdown');
      if (wrap && target && wrap.contains(target)) return;
      setRosterDropdownOpen(false);
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') setRosterDropdownOpen(false);
    });
  }

  bindHorizontalSwipeNav<RosterSwipePane>({
    rootEl: rosterSection,
    getAvailable: () => ROSTER_PANE_ORDER,
    getCurrent: () => activePane,
    isEnabled: () => {
      if (!rosterSection.classList.contains('active')) return false;
      if (document.body?.classList.contains('player-readonly-mode')) return false;
      return true;
    },
    extraIgnoreSelector: '.pos-multiselect-menu, .rich-textarea-host, .rich-editor-toolbar, #loadSummaryTableContainer',
    onStep: (nextPane, direction) => {
      setActiveRosterPane(nextPane, { direction, animate: true, scrollTop: false });
    }
  });

  syncRosterSubTabsDom();
}
