import { getLocalTodayIso } from '../shared/utils/index.ts';

export interface SmartBootParams {
  paramMode: string;
  paramEmail: string;
  paramName: string;
  paramToken: string;
  paramCodes: string;
  isSmartInviteLink: boolean;
}

export function parseSmartBootParams(): SmartBootParams {
  const urlParams = new URLSearchParams((typeof window !== 'undefined' ? window.location.search : '') || '');
  const paramMode = (urlParams.get('mode') || '').trim().toLowerCase();
  const paramEmail = (urlParams.get('email') || '').trim();
  const paramName = (urlParams.get('name') || '').trim();
  const paramToken = (urlParams.get('token') || '').trim().toUpperCase();
  const paramCodes = (urlParams.get('codes') || '').trim().toUpperCase();
  const isSmartInviteLink = paramMode === 'register' || Boolean(paramCodes) || Boolean(paramToken);
  return {
    paramMode,
    paramEmail,
    paramName,
    paramToken,
    paramCodes,
    isSmartInviteLink
  };
}

export function initPwaInstallControls(
  openCustomConfirmModal: (opts: any) => void,
  showToast: (msg: string) => void
): void {
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && window.location.protocol !== 'blob:') {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then(reg => {
        if (reg && typeof reg.update === 'function') {
          reg.update().catch(() => {});
        }
      })
      .catch(() => {});
  }

  let deferredPwaPrompt: any = null;
  const pwaInstallWrap = document.getElementById('pwaInstallContainer');
  const renderPwaInstallUI = () => {
    if (!pwaInstallWrap) return;
    const navAny = window.navigator as any;
    const isStandalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || Boolean(navAny && navAny.standalone);
    if (isStandalone) {
      pwaInstallWrap.style.display = 'none';
      pwaInstallWrap.innerHTML = '';
      return;
    }
    const ua = (navigator && navigator.userAgent) ? navigator.userAgent : '';
    const isIos = /iPad|iPhone|iPod/i.test(ua) && !(window as any).MSStream;
    if (deferredPwaPrompt) {
      pwaInstallWrap.style.display = 'inline-flex';
      pwaInstallWrap.innerHTML = '<button type="button" class="btn btn-emerald btn-sm" id="triggerPwaInstallBtn">&#128242; Install App</button>';
      const instBtn = document.getElementById('triggerPwaInstallBtn');
      if (instBtn) {
        instBtn.onclick = async () => {
          if (!deferredPwaPrompt) return;
          deferredPwaPrompt.prompt();
          try {
            const choice = await deferredPwaPrompt.userChoice;
            if (choice && choice.outcome === 'accepted') {
              showToast('Installing Ambassadors FC App...');
            }
          } catch (e) {}
          deferredPwaPrompt = null;
          renderPwaInstallUI();
        };
      }
    } else if (isIos) {
      pwaInstallWrap.style.display = 'inline-flex';
      pwaInstallWrap.innerHTML = '<button type="button" class="btn btn-outline btn-sm" id="iosPwaHelpBtn">&#128242; Install on iPhone</button>';
      const iosBtn = document.getElementById('iosPwaHelpBtn');
      if (iosBtn) {
        iosBtn.onclick = () => {
          openCustomConfirmModal({
            title: 'Add Ambassadors FC to Home Screen',
            message: 'Install this app on your iPhone or iPad for full-screen offline sideline access:',
            detailsHtml: '<div>1. Tap the <strong>Share</strong> icon in Safari.<br>2. Scroll down and tap <strong>Add to Home Screen</strong>.<br>3. Tap <strong>Add</strong> in the top right.</div>',
            confirmLabel: 'Got It',
            confirmBtnClass: 'btn btn-primary btn-sm',
            onConfirm: () => {}
          });
        };
      }
    } else {
      pwaInstallWrap.style.display = 'none';
    }
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPwaPrompt = e;
    renderPwaInstallUI();
  });
  window.addEventListener('appinstalled', () => {
    deferredPwaPrompt = null;
    renderPwaInstallUI();
    showToast('Ambassadors FC installed on your device!');
  });
  renderPwaInstallUI();
}

export interface AppLifecycleContext {
  getCurrentUser: () => any;
  getActiveTeamName: () => string;
  getActiveTabKey: () => string;
  getLastResumeSyncAt: () => number;
  setLastResumeSyncAt: (ts: number) => void;
  getDrillsLiveSyncTimer: () => ReturnType<typeof setInterval> | null;
  setDrillsLiveSyncTimer: (t: ReturnType<typeof setInterval> | null) => void;
  persistTeamScheduler: { hasPending: () => boolean; flush: () => Promise<any> | void };
  enterWorkspaceAsCoach: (userObj: { email: string; displayName?: string }, isBypass?: boolean) => void;
  prefetchClubSecurityAndTeamsOnBoot: () => Promise<void>;
  migrateLegacyLocalStateToIndexedDB: () => Promise<any>;
  hydrateStateFromIndexedDB: () => Promise<any>;
  refreshSyncQueueCount: () => Promise<any>;
  flushOfflineSyncQueue: () => Promise<any>;
  cacheOfflineSidelineAssets: () => Promise<any>;
  syncAllClubTeamsFromCloud: () => Promise<any>;
  attachFirestoreTeamSync: (teamName: string) => Promise<any>;
  renderSessionParts: () => void;
  renderGamePitch: () => void;
  renderSubLogList: () => void;
  syncDrillsFromGoogleSheet: () => Promise<any>;
  syncDrillsFromGitHubRepo: () => Promise<any>;
  syncVideosFromGoogleSheet: () => Promise<any>;
  pruneExpiredToasts: () => void;
  applyClubBrandingTheme: () => void;
}

export function bootstrapInitialWorkspaceState(ctx: AppLifecycleContext, isSmartInviteLink: boolean): void {
  if (!isSmartInviteLink) {
    try {
      const cachedCoach = JSON.parse(localStorage.getItem('afc_last_signed_in_coach') || 'null');
      if (cachedCoach && cachedCoach.email) {
        ctx.enterWorkspaceAsCoach(cachedCoach, false);
      }
    } catch (e) {}
  }

  if (!ctx.getCurrentUser()) {
    ctx.prefetchClubSecurityAndTeamsOnBoot();
  }

  ctx.migrateLegacyLocalStateToIndexedDB()
    .then(() => ctx.hydrateStateFromIndexedDB())
    .then(() => ctx.refreshSyncQueueCount())
    .then(() => {
      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        ctx.flushOfflineSyncQueue();
        ctx.cacheOfflineSidelineAssets();
      }
    })
    .catch(() => {});

  const todayIso = getLocalTodayIso();
  const sessDateEl = document.getElementById('sessionDateInput') as HTMLInputElement | null;
  const gameDateEl = document.getElementById('gameDateInput') as HTMLInputElement | null;
  if (sessDateEl && !sessDateEl.value) sessDateEl.value = todayIso;
  if (gameDateEl && !gameDateEl.value) gameDateEl.value = todayIso;

  ctx.renderSessionParts();
  ctx.renderGamePitch();
  ctx.renderSubLogList();
  ctx.syncDrillsFromGoogleSheet();
  ctx.syncDrillsFromGitHubRepo();
  ctx.syncVideosFromGoogleSheet();
  ctx.applyClubBrandingTheme();

  if (!ctx.getDrillsLiveSyncTimer()) {
    const timer = setInterval(() => {
      const anyOpenModal = Boolean(document.querySelector('.modal-backdrop.open'));
      if (document.visibilityState === 'visible' && ctx.getActiveTabKey() === 'drills' && !anyOpenModal) {
        ctx.syncDrillsFromGoogleSheet();
      }
    }, 120000);
    ctx.setDrillsLiveSyncTimer(timer);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (ctx.persistTeamScheduler.hasPending()) {
        void ctx.persistTeamScheduler.flush();
      }
      return;
    }
    if (document.visibilityState === 'visible') {
      ctx.pruneExpiredToasts();
      const nowTs = Date.now();
      if (nowTs - ctx.getLastResumeSyncAt() < 30000) return;
      ctx.setLastResumeSyncAt(nowTs);
      if (ctx.getActiveTabKey() === 'drills') {
        ctx.syncDrillsFromGoogleSheet();
      }
      ctx.flushOfflineSyncQueue().then(() => {
        if (ctx.getCurrentUser()) ctx.syncAllClubTeamsFromCloud();
        const activeTeam = ctx.getActiveTeamName();
        if (ctx.getCurrentUser() && activeTeam) {
          ctx.attachFirestoreTeamSync(activeTeam);
        }
      }).catch(() => {});
    }
  });

  window.addEventListener('pagehide', () => {
    if (ctx.persistTeamScheduler.hasPending()) {
      void ctx.persistTeamScheduler.flush();
    }
  });

  window.addEventListener('focus', () => {
    ctx.pruneExpiredToasts();
    const nowTs = Date.now();
    if (ctx.getActiveTabKey() === 'drills' && nowTs - ctx.getLastResumeSyncAt() >= 30000) {
      ctx.setLastResumeSyncAt(nowTs);
      ctx.syncDrillsFromGoogleSheet();
    }
  });

  window.addEventListener('afterprint', () => {
    document.body.classList.remove('printing-player-profile');
  });
}

export interface EscapeCloseCallbacks {
  closeInBuilderDrillDrawer: () => void;
  closeInBuilderVideoPickerModal: () => void;
  closeDrillEditor: () => void;
  closeDeleteCalendarEventModal: () => void;
  closeCalendarAddEventModal: () => void;
  closePlayerAttProfile: () => void;
  closeTrialModal: () => void;
  closeSeasonModal: () => void;
  closeCallUpModal: () => void;
  closeAiSynthModal: () => void;
  closeLoadModal: () => void;
  closeDiagramLightbox: () => void;
  closeVideoPlayer: () => void;
  closeNotificationsModal: () => void;
  closeLargeFieldModal: () => void;
}

export function initGlobalEscapeModalCloser(cbs: EscapeCloseCallbacks): void {
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (document.getElementById('inBuilderDrillDrawerBackdrop')?.classList.contains('open')) cbs.closeInBuilderDrillDrawer();
    if (document.getElementById('inBuilderVideoPickerModal')?.classList.contains('open')) cbs.closeInBuilderVideoPickerModal();
    if (document.getElementById('drillEditModal')?.classList.contains('open')) cbs.closeDrillEditor();
    if (document.getElementById('bulkImportDrillsModal')?.classList.contains('open')) {
      document.getElementById('bulkImportDrillsModal')?.classList.remove('open');
    }
    if (document.getElementById('deleteCalendarEventModal')?.classList.contains('open')) cbs.closeDeleteCalendarEventModal();
    if (document.getElementById('calendarAddEventModal')?.classList.contains('open')) cbs.closeCalendarAddEventModal();
    if (document.getElementById('playerAttendanceModal')?.classList.contains('open')) cbs.closePlayerAttProfile();
    if (document.getElementById('trialPlayerModal')?.classList.contains('open')) cbs.closeTrialModal();
    if (document.getElementById('seasonManagerModal')?.classList.contains('open')) cbs.closeSeasonModal();
    if (document.getElementById('clubCallUpModal')?.classList.contains('open')) cbs.closeCallUpModal();
    if (document.getElementById('aiSynthesizeModal')?.classList.contains('open')) cbs.closeAiSynthModal();
    if (document.getElementById('loadSummaryModal')?.classList.contains('open')) cbs.closeLoadModal();
    if (document.getElementById('enlargedDiagramModal')?.classList.contains('open')) cbs.closeDiagramLightbox();
    if (document.getElementById('embeddedVideoModal')?.classList.contains('open')) cbs.closeVideoPlayer();
    if (document.getElementById('notificationsModal')?.classList.contains('open')) cbs.closeNotificationsModal();
    if (document.getElementById('scrimmageLargeFieldModal')?.classList.contains('open')) cbs.closeLargeFieldModal();
    if (document.getElementById('editTeamDetailsModal')?.classList.contains('open')) {
      document.getElementById('editTeamDetailsModal')?.classList.remove('open');
    }
    if (document.getElementById('customModalBackdrop')?.classList.contains('open')) {
      document.getElementById('customModalBackdrop')?.classList.remove('open');
    }
    if (document.getElementById('googleAccountPickerModal')?.classList.contains('open')) {
      document.getElementById('googleAccountPickerModal')?.classList.remove('open');
    }
  });
}
