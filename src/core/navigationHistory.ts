import type { EscapeCloseCallbacks } from './appLifecycle.ts';

export interface NavCreatorFilter {
  name?: string;
  url?: string;
}

export interface NavHistoryState {
  __afcNav: true;
  seq: number;
  tab: string;
  creatorKey: string;
  creatorFilter: NavCreatorFilter | null;
  modalId: string | null;
  isRoot?: boolean;
}

export interface MobileBackNavCallbacks extends EscapeCloseCallbacks {
  getActiveTabKey: () => string;
  getActiveDrillCreatorFilter: () => NavCreatorFilter | null;
  setActiveDrillCreatorFilter: (val: NavCreatorFilter | null) => void;
  setDrillVisibleLimit?: (limit: number) => void;
  switchTab: (tabKey: string) => void;
}

const NAV_MODAL_IDS = [
  'inBuilderDrillDrawerBackdrop',
  'inBuilderVideoPickerModal',
  'drillEditModal',
  'bulkImportDrillsModal',
  'customModalBackdrop',
  'bulkRosterMergeModal',
  'calendarAddEventModal',
  'calendarExpandedDayModal',
  'calendarBulkSyncModal',
  'deleteCalendarEventModal',
  'embeddedVideoModal',
  'enlargedDiagramModal',
  'trialPlayerModal',
  'seasonManagerModal',
  'clubCallUpModal',
  'aiSynthesizeModal',
  'loadSummaryModal',
  'notificationsModal',
  'scrimmageLargeFieldModal',
  'editTeamDetailsModal',
  'playerLearningSuiteModal',
  'playerAttendanceModal',
  'roleOnboardingModal',
  'googleAccountPickerModal'
] as const;

function buildCreatorKey(filter: NavCreatorFilter | null | undefined): string {
  if (!filter || (!filter.name && !filter.url)) return '';
  return String(filter.name || '').trim() + '|' + String(filter.url || '').trim();
}

function cloneCreatorFilter(filter: NavCreatorFilter | null | undefined): NavCreatorFilter | null {
  if (!filter || (!filter.name && !filter.url)) return null;
  return {
    ...(filter.name ? { name: String(filter.name) } : {}),
    ...(filter.url ? { url: String(filter.url) } : {})
  };
}

function isModalOpenInDom(id: string): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.getElementById(id);
  return Boolean(el && el.classList.contains('open'));
}

function buildNavHash(state: Pick<NavHistoryState, 'tab' | 'modalId' | 'creatorKey'>): string {
  const safeTab = encodeURIComponent(state.tab || 'calendar');
  if (state.modalId) {
    return '#' + safeTab + '~' + encodeURIComponent(state.modalId);
  }
  if (state.tab === 'drills' && state.creatorKey) {
    return '#' + safeTab + '~creator';
  }
  return '#' + safeTab;
}

function safeHistoryReplace(state: NavHistoryState): void {
  if (typeof window === 'undefined' || !window.history || typeof window.history.replaceState !== 'function') return;
  const hash = buildNavHash(state);
  const url = (window.location.pathname || '/') + (window.location.search || '') + hash;
  try {
    window.history.replaceState(state, '', url);
  } catch {
    try {
      window.history.replaceState(state, '');
    } catch {
      /* ignore restricted history environments */
    }
  }
}

function safeHistoryPush(state: NavHistoryState): void {
  if (typeof window === 'undefined' || !window.history || typeof window.history.pushState !== 'function') return;
  const hash = buildNavHash(state);
  const url = (window.location.pathname || '/') + (window.location.search || '') + hash;
  try {
    window.history.pushState(state, '', url);
  } catch {
    try {
      window.history.pushState(state, '');
    } catch {
      /* ignore restricted history environments */
    }
  }
}

export interface MobileBackNavigationController {
  recordTabNavigation: (tabKey: string) => void;
}

let activeNavController: MobileBackNavigationController | null = null;

export function notifyNavigationTabChanged(tabKey: string): void {
  if (activeNavController) {
    activeNavController.recordTabNavigation(tabKey);
  }
}

export function initMobileBackNavigation(cbs: MobileBackNavCallbacks): MobileBackNavigationController {
  let nextSeq = 1;
  let isApplyingPopstate = false;
  let suppressPopstateCount = 0;
  let pendingModalCleanupTimer: ReturnType<typeof setTimeout> | null = null;
  const openModalOrder: string[] = [];

  NAV_MODAL_IDS.forEach(id => {
    if (isModalOpenInDom(id)) openModalOrder.push(id);
  });

  const initialTab = cbs.getActiveTabKey() || 'calendar';
  const initialCreator = cloneCreatorFilter(cbs.getActiveDrillCreatorFilter());
  const initialTopModal = openModalOrder.length > 0 ? openModalOrder[openModalOrder.length - 1] : null;
  const rootState: NavHistoryState = {
    __afcNav: true,
    seq: 0,
    tab: initialTab,
    creatorKey: buildCreatorKey(initialCreator),
    creatorFilter: initialCreator,
    modalId: initialTopModal,
    isRoot: true
  };

  const navStack: NavHistoryState[] = [rootState];
  safeHistoryReplace(rootState);

  const cancelPendingModalCleanup = () => {
    if (pendingModalCleanupTimer !== null) {
      clearTimeout(pendingModalCleanupTimer);
      pendingModalCleanupTimer = null;
    }
  };

  const closeModalCleanlyById = (id: string) => {
    switch (id) {
      case 'inBuilderDrillDrawerBackdrop':
        cbs.closeInBuilderDrillDrawer();
        break;
      case 'inBuilderVideoPickerModal':
        cbs.closeInBuilderVideoPickerModal();
        break;
      case 'drillEditModal':
        cbs.closeDrillEditor();
        break;
      case 'bulkImportDrillsModal':
        document.getElementById('bulkImportDrillsModal')?.classList.remove('open');
        break;
      case 'deleteCalendarEventModal':
        cbs.closeDeleteCalendarEventModal();
        break;
      case 'calendarAddEventModal':
        cbs.closeCalendarAddEventModal();
        break;
      case 'calendarExpandedDayModal':
        if (typeof cbs.closeExpandedCalendarDayModal === 'function') {
          cbs.closeExpandedCalendarDayModal();
        } else {
          document.getElementById('calendarExpandedDayModal')?.classList.remove('open');
        }
        break;
      case 'calendarBulkSyncModal':
        document.getElementById('calendarBulkSyncModal')?.classList.remove('open');
        break;
      case 'bulkRosterMergeModal':
        document.getElementById('bulkRosterMergeModal')?.classList.remove('open');
        break;
      case 'playerAttendanceModal':
        cbs.closePlayerAttProfile();
        break;
      case 'playerLearningSuiteModal':
        if (typeof cbs.closePlayerLearningSuiteModal === 'function') {
          cbs.closePlayerLearningSuiteModal();
        } else {
          document.getElementById('playerLearningSuiteModal')?.classList.remove('open');
        }
        break;
      case 'roleOnboardingModal':
        if (typeof cbs.closeRoleOnboardingModal === 'function') {
          cbs.closeRoleOnboardingModal();
        } else {
          document.getElementById('roleOnboardingModal')?.classList.remove('open');
        }
        break;
      case 'trialPlayerModal':
        cbs.closeTrialModal();
        break;
      case 'seasonManagerModal':
        cbs.closeSeasonModal();
        break;
      case 'clubCallUpModal':
        cbs.closeCallUpModal();
        break;
      case 'aiSynthesizeModal':
        cbs.closeAiSynthModal();
        break;
      case 'loadSummaryModal':
        cbs.closeLoadModal();
        break;
      case 'enlargedDiagramModal':
        cbs.closeDiagramLightbox();
        break;
      case 'embeddedVideoModal':
        cbs.closeVideoPlayer();
        break;
      case 'notificationsModal':
        cbs.closeNotificationsModal();
        break;
      case 'scrimmageLargeFieldModal':
        cbs.closeLargeFieldModal();
        break;
      case 'editTeamDetailsModal':
        document.getElementById('editTeamDetailsModal')?.classList.remove('open');
        break;
      case 'customModalBackdrop': {
        const videoWrap = document.getElementById('modalVideoEditWrap');
        if (videoWrap) videoWrap.style.display = 'none';
        document.getElementById('customModalBackdrop')?.classList.remove('open');
        break;
      }
      case 'googleAccountPickerModal':
        document.getElementById('googleAccountPickerModal')?.classList.remove('open');
        break;
      default:
        document.getElementById(id)?.classList.remove('open');
        break;
    }
  };

  const scheduleModalHistoryCleanup = () => {
    cancelPendingModalCleanup();
    pendingModalCleanupTimer = setTimeout(() => {
      pendingModalCleanupTimer = null;
      if (isApplyingPopstate) return;

      let popCount = 0;
      while (navStack.length > 1) {
        const top = navStack[navStack.length - 1];
        if (!top.modalId || isModalOpenInDom(top.modalId)) break;
        navStack.pop();
        popCount++;
      }

      if (popCount > 0 && typeof window !== 'undefined' && window.history) {
        suppressPopstateCount += 1;
        try {
          if (popCount === 1) {
            window.history.back();
          } else {
            window.history.go(-popCount);
          }
        } catch {
          suppressPopstateCount = Math.max(0, suppressPopstateCount - 1);
        }
      }
    }, 0);
  };

  const recordTabNavigation = (rawTabKey: string) => {
    if (isApplyingPopstate) return;
    const tab = String(rawTabKey || cbs.getActiveTabKey() || 'calendar');
    const creatorFilter = tab === 'drills' ? cloneCreatorFilter(cbs.getActiveDrillCreatorFilter()) : null;
    const creatorKey = buildCreatorKey(creatorFilter);
    const top = navStack[navStack.length - 1];

    if (top && top.modalId && !isModalOpenInDom(top.modalId)) {
      cancelPendingModalCleanup();
      const idxInOrder = openModalOrder.indexOf(top.modalId);
      if (idxInOrder >= 0) openModalOrder.splice(idxInOrder, 1);

      const underlying = navStack.length >= 2 ? navStack[navStack.length - 2] : null;
      if (
        underlying &&
        underlying.tab === tab &&
        underlying.creatorKey === creatorKey &&
        (!underlying.modalId || isModalOpenInDom(underlying.modalId))
      ) {
        navStack.pop();
        if (typeof window !== 'undefined' && window.history) {
          suppressPopstateCount += 1;
          try {
            window.history.back();
          } catch {
            suppressPopstateCount = Math.max(0, suppressPopstateCount - 1);
          }
        }
        return;
      }

      const replaced: NavHistoryState = {
        ...top,
        tab,
        creatorKey,
        creatorFilter,
        modalId: null
      };
      navStack[navStack.length - 1] = replaced;
      safeHistoryReplace(replaced);
      return;
    }

    if (top && !top.modalId && top.tab === tab && top.creatorKey === creatorKey) {
      return;
    }

    if (top && !top.modalId && top.tab === 'drills' && top.creatorKey && tab === 'drills' && !creatorKey) {
      const underlying = navStack.length >= 2 ? navStack[navStack.length - 2] : null;
      if (underlying && underlying.tab === 'drills' && !underlying.creatorKey && !underlying.modalId) {
        navStack.pop();
        if (typeof window !== 'undefined' && window.history) {
          suppressPopstateCount += 1;
          try {
            window.history.back();
          } catch {
            suppressPopstateCount = Math.max(0, suppressPopstateCount - 1);
          }
        }
        return;
      }
    }

    const nextState: NavHistoryState = {
      __afcNav: true,
      seq: nextSeq++,
      tab,
      creatorKey,
      creatorFilter,
      modalId: null
    };
    navStack.push(nextState);
    safeHistoryPush(nextState);
  };

  if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    const observer = new MutationObserver(mutations => {
      if (isApplyingPopstate) return;

      const changedIds = new Set<string>();
      for (const m of mutations) {
        if (m.type === 'attributes' && m.target instanceof HTMLElement && m.target.id) {
          changedIds.add(m.target.id);
        }
      }

      let closedAny = false;
      changedIds.forEach(id => {
        const nowOpen = isModalOpenInDom(id);
        const existingIdx = openModalOrder.indexOf(id);
        if (nowOpen && existingIdx < 0) {
          openModalOrder.push(id);
          cancelPendingModalCleanup();
          const curTab = cbs.getActiveTabKey() || 'calendar';
          const curCreator = curTab === 'drills' ? cloneCreatorFilter(cbs.getActiveDrillCreatorFilter()) : null;
          const modalState: NavHistoryState = {
            __afcNav: true,
            seq: nextSeq++,
            tab: curTab,
            creatorKey: buildCreatorKey(curCreator),
            creatorFilter: curCreator,
            modalId: id
          };
          navStack.push(modalState);
          safeHistoryPush(modalState);
        } else if (!nowOpen && existingIdx >= 0) {
          openModalOrder.splice(existingIdx, 1);
          closedAny = true;
        }
      });

      if (closedAny) {
        scheduleModalHistoryCleanup();
      }
    });

    NAV_MODAL_IDS.forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        observer.observe(el, { attributes: true, attributeFilter: ['class'] });
      }
    });
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('popstate', event => {
      if (suppressPopstateCount > 0) {
        suppressPopstateCount -= 1;
        return;
      }

      cancelPendingModalCleanup();
      const raw = event.state as Partial<NavHistoryState> | null;
      const targetState: NavHistoryState =
        raw && raw.__afcNav
          ? {
              __afcNav: true,
              seq: typeof raw.seq === 'number' ? raw.seq : 0,
              tab: String(raw.tab || 'calendar'),
              creatorKey: String(raw.creatorKey || ''),
              creatorFilter: cloneCreatorFilter(raw.creatorFilter),
              modalId: raw.modalId ? String(raw.modalId) : null,
              isRoot: Boolean(raw.isRoot)
            }
          : {
              __afcNav: true,
              seq: 0,
              tab: 'calendar',
              creatorKey: '',
              creatorFilter: null,
              modalId: null,
              isRoot: true
            };

      isApplyingPopstate = true;
      try {
        const stackIdx = navStack.findIndex(entry => entry.seq === targetState.seq);
        if (stackIdx >= 0) {
          navStack.splice(stackIdx + 1);
        } else {
          navStack.push(targetState);
        }

        const modalsToClose: string[] = [];
        for (let i = openModalOrder.length - 1; i >= 0; i--) {
          const openId = openModalOrder[i];
          if (openId === targetState.modalId) break;
          modalsToClose.push(openId);
        }
        // Also close any un-tracked open modals not matching targetState.modalId
        NAV_MODAL_IDS.forEach(id => {
          if (id !== targetState.modalId && isModalOpenInDom(id) && !modalsToClose.includes(id)) {
            modalsToClose.push(id);
          }
        });

        const wasFullpageProfileOpen = isModalOpenInDom('playerAttendanceModal');
        modalsToClose.forEach(id => {
          const idx = openModalOrder.indexOf(id);
          if (idx >= 0) openModalOrder.splice(idx, 1);
          if (isModalOpenInDom(id)) {
            closeModalCleanlyById(id);
          }
        });

        const curTab = cbs.getActiveTabKey() || 'calendar';
        const curCreatorKey = buildCreatorKey(cbs.getActiveDrillCreatorFilter());
        const profileKeptOpen = targetState.modalId === 'playerAttendanceModal' && isModalOpenInDom('playerAttendanceModal');
        const targetSectionActive = Boolean(document.getElementById('tab-' + targetState.tab)?.classList.contains('active'));
        const needTabRestore =
          !profileKeptOpen &&
          (curTab !== targetState.tab ||
            curCreatorKey !== targetState.creatorKey ||
            (wasFullpageProfileOpen && !isModalOpenInDom('playerAttendanceModal') && !targetSectionActive));

        if (needTabRestore) {
          cbs.setActiveDrillCreatorFilter(cloneCreatorFilter(targetState.creatorFilter));
          if (typeof cbs.setDrillVisibleLimit === 'function') {
            cbs.setDrillVisibleLimit(24);
          }
          cbs.switchTab(targetState.tab);
        }
      } finally {
        isApplyingPopstate = false;
      }
    });
  }

  const controller: MobileBackNavigationController = {
    recordTabNavigation
  };
  activeNavController = controller;
  return controller;
}
