import { getLocalTodayIso } from '../shared/utils/index.ts';

export interface SmartBootParams {
  paramMode: string;
  paramEmail: string;
  paramName: string;
  paramToken: string;
  paramCodes: string;
  paramRole: string;
  isSmartInviteLink: boolean;
}

export function parseSmartBootParams(): SmartBootParams {
  const urlParams = new URLSearchParams((typeof window !== 'undefined' ? window.location.search : '') || '');
  const paramMode = (urlParams.get('mode') || '').trim().toLowerCase();
  const paramEmail = (urlParams.get('email') || '').trim();
  const paramName = (urlParams.get('name') || '').trim();
  const paramToken = (urlParams.get('token') || '').trim().toUpperCase();
  const paramCodes = (urlParams.get('codes') || '').trim().toUpperCase();
  const paramRole = (urlParams.get('role') || '').trim();
  const isSmartInviteLink = paramMode === 'register' || Boolean(paramCodes) || Boolean(paramToken);
  return {
    paramMode,
    paramEmail,
    paramName,
    paramToken,
    paramCodes,
    paramRole,
    isSmartInviteLink
  };
}

export function initPwaInstallControls(
  openCustomConfirmModal: (opts: any) => void,
  showToast: (msg: string) => void
): void {
  let swUpdatePromptShown = false;
  let initialServerVersion: string | null = null;
  let lastVersionCheckAt = 0;

  const promptReloadForUpdate = (reasonText: string) => {
    if (swUpdatePromptShown) return;
    swUpdatePromptShown = true;
    openCustomConfirmModal({
      title: 'App Update Available',
      message: reasonText || 'A newer build of Ambassadors FC is connected on the server.',
      detailsHtml: 'Reload this window now to pick up the latest desktop & sideline improvements.',
      confirmLabel: 'Reload App Window',
      confirmBtnClass: 'btn btn-emerald btn-sm',
      onConfirm: () => {
        window.location.reload();
      }
    });
  };

  const checkLiveServerVersion = async (force = false) => {
    if (typeof fetch !== 'function' || window.location.protocol === 'blob:') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const now = Date.now();
    if (!force && now - lastVersionCheckAt < 60000) return;
    lastVersionCheckAt = now;
    try {
      const resp = await fetch('/api/app-version', { cache: 'no-store' });
      if (!resp.ok) return;
      const data = await resp.json();
      const serverVer = String((data && data.version) || '').trim();
      if (!serverVer) return;
      const verBadge = document.getElementById('appVersionBadge');
      if (verBadge && verBadge.textContent !== 'v' + serverVer) {
        verBadge.textContent = 'v' + serverVer;
      }
      if (!initialServerVersion) {
        initialServerVersion = serverVer;
      } else if (serverVer !== initialServerVersion) {
        promptReloadForUpdate('Server updated to v' + serverVer + '.');
      }
    } catch {
      /* offline or sandboxed preview — ignore silently */
    }
  };

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && window.location.protocol !== 'blob:') {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then(reg => {
        if (!reg) return;
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              promptReloadForUpdate('A refreshed Ambassadors FC Training App build is ready.');
            }
          });
        });
        if (typeof reg.update === 'function') {
          reg.update().catch(() => {});
        }
      })
      .catch(() => {});

    navigator.serviceWorker.addEventListener('message', evt => {
      if (evt && evt.data && evt.data.type === 'AFC_SW_UPDATED' && navigator.serviceWorker.controller) {
        void checkLiveServerVersion(true);
      }
    });
  }

  let deferredPwaPrompt: any = null;
  const pwaInstallWrap = document.getElementById('pwaInstallContainer');
  const isStandaloneWindow = () => {
    const navAny = window.navigator as any;
    const dmStandalone = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
    const dmWco = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: window-controls-overlay)').matches;
    return Boolean(dmStandalone || dmWco || (navAny && navAny.standalone));
  };

  const renderPwaInstallUI = () => {
    if (!pwaInstallWrap) return;
    if (isStandaloneWindow()) {
      pwaInstallWrap.style.display = 'inline-flex';
      pwaInstallWrap.innerHTML =
        '<span class="badge badge-navy" style="padding:5px 10px;" title="Running in a dedicated standalone desktop window synced to live cloud &amp; server">&#128187; App Window &bull; Live</span>';
      return;
    }
    const ua = navigator && navigator.userAgent ? navigator.userAgent : '';
    const isIos = /iPad|iPhone|iPod/i.test(ua) && !(window as any).MSStream;
    if (deferredPwaPrompt) {
      pwaInstallWrap.style.display = 'inline-flex';
      pwaInstallWrap.innerHTML = '<button type="button" class="btn btn-emerald btn-sm" id="triggerPwaInstallBtn">&#128187; Launch / Install App</button>';
      const instBtn = document.getElementById('triggerPwaInstallBtn');
      if (instBtn) {
        instBtn.onclick = async () => {
          if (!deferredPwaPrompt) return;
          deferredPwaPrompt.prompt();
          try {
            const choice = await deferredPwaPrompt.userChoice;
            if (choice && choice.outcome === 'accepted') {
              showToast('Installing Ambassadors FC desktop window...');
            }
          } catch {}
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
      pwaInstallWrap.style.display = 'inline-flex';
      pwaInstallWrap.innerHTML = '<button type="button" class="btn btn-outline btn-sm" id="desktopPwaHelpBtn">&#128187; Open App Window</button>';
      const deskBtn = document.getElementById('desktopPwaHelpBtn');
      if (deskBtn) {
        deskBtn.onclick = () => {
          openCustomConfirmModal({
            title: 'Open as Dedicated Desktop App Window',
            message: 'Launch Ambassadors FC in its own window with your custom club icon and live server sync:',
            detailsHtml:
              '<div style="line-height:1.55;">' +
                '<strong>Chrome / Edge (Desktop):</strong> Click the <strong>Install app</strong> icon in the address bar, or open menu (&vellip;) &rarr; <strong>Cast, save, and share</strong> &rarr; <strong>Install Ambassadors FC Training App</strong>.<br>' +
                '<strong>macOS Safari:</strong> File &rarr; <strong>Add to Dock</strong>.<br>' +
                '<div style="margin-top:6px;font-size:0.74rem;opacity:0.85;">Once installed, launching from your Desktop, Dock, or Start Menu opens directly into this server workspace with automatic updates.</div>' +
              '</div>',
            confirmLabel: 'Got It',
            confirmBtnClass: 'btn btn-primary btn-sm',
            onConfirm: () => {}
          });
        };
      }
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
    showToast('Ambassadors FC installed for desktop & sideline launch!');
  });
  window.addEventListener('online', () => {
    void checkLiveServerVersion(true);
  });
  window.addEventListener('focus', () => {
    void checkLiveServerVersion(false);
  });

  renderPwaInstallUI();
  void checkLiveServerVersion(true);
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
  refreshClubDocFromCloud?: () => Promise<void>;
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
        if (ctx.getCurrentUser()) {
          ctx.syncAllClubTeamsFromCloud();
          if (typeof ctx.refreshClubDocFromCloud === 'function') {
            void ctx.refreshClubDocFromCloud();
          }
        }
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
  closePlayerLearningSuiteModal?: () => void;
  closeRoleOnboardingModal?: () => void;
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
    if (document.getElementById('playerLearningSuiteModal')?.classList.contains('open') && typeof cbs.closePlayerLearningSuiteModal === 'function') {
      cbs.closePlayerLearningSuiteModal();
    }
    if (document.getElementById('roleOnboardingModal')?.classList.contains('open') && typeof cbs.closeRoleOnboardingModal === 'function') {
      cbs.closeRoleOnboardingModal();
    }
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
