import { isMobilePreviewFrame } from '../../core/mobilePreview.ts';

const GD_FS_BODY_CLASS = 'gd-fullscreen-mode';
const GD_FS_BAR_VISIBLE_CLASS = 'gd-fs-bar-visible';
const GD_FS_AUTO_HIDE_MS = 2400;

export interface GamedayLineupFsBridge {
  openLineup: () => void;
  closeLineup: () => void;
  isLineupOpen: () => boolean;
}

let gdFsInitialized = false;
let gdFsObservers: MutationObserver[] = [];
let lineupFsBridge: GamedayLineupFsBridge | null = null;
let subpageSetter: ((pageKey: string) => void) | null = null;
let didRequestDocFullscreen = false;
let didRequestParentOrientation = false;
let barAutoHideTimer: ReturnType<typeof setTimeout> | null = null;
let barPointerInside = false;
let lastFsPageKey = '';

export function registerGamedayLineupFsBridge(bridge: GamedayLineupFsBridge): void {
  lineupFsBridge = bridge;
}

export function registerGamedaySubpageSetter(setter: (pageKey: string) => void): void {
  subpageSetter = setter;
}

export function isGamedayFullscreen(): boolean {
  return typeof document !== 'undefined' && Boolean(document.body?.classList.contains(GD_FS_BODY_CLASS));
}

function clearBarAutoHideTimer(): void {
  if (barAutoHideTimer !== null) {
    clearTimeout(barAutoHideTimer);
    barAutoHideTimer = null;
  }
}

export function hideGamedayFullscreenBar(): void {
  if (typeof document === 'undefined') return;
  clearBarAutoHideTimer();
  const fsBar = document.getElementById('gdFullscreenBar');
  const peekBtn = document.getElementById('gdFullscreenPeekBtn');
  document.body?.classList.remove(GD_FS_BAR_VISIBLE_CLASS);
  fsBar?.classList.remove('is-bar-visible');
  if (peekBtn && isGamedayFullscreen()) {
    peekBtn.hidden = false;
  }
}

function scheduleBarAutoHide(delayMs = GD_FS_AUTO_HIDE_MS): void {
  clearBarAutoHideTimer();
  if (!isGamedayFullscreen() || barPointerInside) return;
  barAutoHideTimer = setTimeout(() => {
    barAutoHideTimer = null;
    if (isGamedayFullscreen() && !barPointerInside) {
      const fsBar = document.getElementById('gdFullscreenBar');
      if (fsBar && document.activeElement && fsBar.contains(document.activeElement)) {
        scheduleBarAutoHide(1400);
        return;
      }
      hideGamedayFullscreenBar();
    }
  }, delayMs);
}

export function revealGamedayFullscreenBar(delayMs = GD_FS_AUTO_HIDE_MS): void {
  if (typeof document === 'undefined' || !isGamedayFullscreen()) return;
  const fsBar = document.getElementById('gdFullscreenBar');
  const peekBtn = document.getElementById('gdFullscreenPeekBtn');
  document.body?.classList.add(GD_FS_BAR_VISIBLE_CLASS);
  fsBar?.classList.add('is-bar-visible');
  if (peekBtn) peekBtn.hidden = true;
  scheduleBarAutoHide(delayMs);
}

function getActiveGamedayPageKey(): string {
  if (typeof document === 'undefined') return 'lineup';
  const activePanel = document.querySelector('#tab-gameday .gameday-subpage-panel.active');
  return activePanel?.getAttribute('data-gameday-panel') || 'lineup';
}

function isCompactTouchViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    isMobilePreviewFrame() ||
    window.innerWidth <= 960 ||
    window.innerHeight <= 540 ||
    window.innerHeight > window.innerWidth ||
    Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
  );
}

function enterNativeFullscreenIfPossible(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (isCompactTouchViewport()) {
    didRequestParentOrientation = true;
    try {
      if (window.parent && window.parent !== window) {
        const targetOrigin =
          window.location.origin && window.location.origin !== 'null' ? window.location.origin : '*';
        window.parent.postMessage({ type: 'afc:mobile-preview-orientation', orientation: 'landscape' }, targetOrigin);
      }
    } catch {
      /* ignore cross-origin */
    }
  }
  const lockLandscape = () => {
    if (!isCompactTouchViewport()) return;
    try {
      const ori = (window.screen as unknown as { orientation?: { lock?: (mode: string) => Promise<void> } })?.orientation;
      if (ori && typeof ori.lock === 'function') {
        void ori.lock('landscape').catch(() => {});
      }
    } catch {
      /* ignore */
    }
  };
  if (!isMobilePreviewFrame()) {
    const root = document.documentElement as HTMLElement & {
      requestFullscreen?: () => Promise<void>;
      webkitRequestFullscreen?: () => Promise<void>;
    };
    const reqFs = root?.requestFullscreen || root?.webkitRequestFullscreen;
    if (!document.fullscreenElement && typeof reqFs === 'function') {
      didRequestDocFullscreen = true;
      try {
        void Promise.resolve(reqFs.call(root))
          .catch(() => {
            didRequestDocFullscreen = false;
          })
          .finally(lockLandscape);
        return;
      } catch {
        didRequestDocFullscreen = false;
      }
    }
  }
  lockLandscape();
}

function exitNativeFullscreenIfOwned(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (didRequestParentOrientation) {
    didRequestParentOrientation = false;
    try {
      if (window.parent && window.parent !== window) {
        const targetOrigin =
          window.location.origin && window.location.origin !== 'null' ? window.location.origin : '*';
        window.parent.postMessage({ type: 'afc:mobile-preview-orientation', orientation: 'restore' }, targetOrigin);
      }
    } catch {
      /* ignore cross-origin */
    }
  }
  try {
    const ori = (window.screen as unknown as { orientation?: { unlock?: () => void } })?.orientation;
    if (ori && typeof ori.unlock === 'function') ori.unlock();
  } catch {
    /* ignore */
  }
  if (didRequestDocFullscreen) {
    didRequestDocFullscreen = false;
    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        void document.exitFullscreen().catch(() => {});
      }
    } catch {
      /* ignore */
    }
  }
}

export function syncGamedayLineupFullscreenForPage(pageKey: string): void {
  if (typeof document === 'undefined') return;
  if (!isGamedayFullscreen()) {
    const lfModal = document.getElementById('scrimmageLargeFieldModal');
    if (lineupFsBridge?.isLineupOpen() && lfModal?.classList.contains('is-gd-unified-fs')) {
      lineupFsBridge.closeLineup();
    }
    return;
  }
  if (pageKey !== lastFsPageKey) {
    lastFsPageKey = pageKey;
  }
  if (pageKey === 'lineup') {
    lineupFsBridge?.openLineup();
  } else if (lineupFsBridge?.isLineupOpen()) {
    lineupFsBridge.closeLineup();
  }
}

export function enterGamedayFullscreenOnLineup(): void {
  if (typeof document === 'undefined') return;
  if (getActiveGamedayPageKey() !== 'lineup' && typeof subpageSetter === 'function') {
    subpageSetter('lineup');
  }
  setGamedayFullscreen(true);
}

export function syncGamedayFullscreenTelemetry(): void {
  if (typeof document === 'undefined') return;

  const clockTextEl = document.getElementById('gdFsClockText');
  const clockBtn = document.getElementById('gdFsClockToggleBtn');
  const clockActionLabel = document.getElementById('gdFsClockActionLabel');
  const clockResetBtn = document.getElementById('gdFsClockResetBtn') as HTMLButtonElement | null;
  const srcDisplay = document.getElementById('matchClockDisplay');
  const srcToggle = document.getElementById('toggleMatchClockBtn');

  const rawTime = (srcDisplay?.textContent || '').trim() || '00:00';
  const toggleLabel = (srcToggle?.textContent || '').trim().toLowerCase();
  const isRunning = toggleLabel.includes('pause') || toggleLabel.includes('stop');
  const isNonZero = rawTime !== '00:00' && rawTime !== '0:00';

  if (clockTextEl) clockTextEl.textContent = rawTime;
  const peekClockEl = document.getElementById('gdFsPeekClock');
  const peekBtn = document.getElementById('gdFullscreenPeekBtn');
  if (peekClockEl) peekClockEl.textContent = rawTime;
  if (peekBtn) {
    peekBtn.classList.toggle('is-clock-running', isRunning);
    peekBtn.setAttribute('aria-label', 'Show Game Day menu (clock ' + rawTime + (isRunning ? ', running' : '') + ')');
  }
  if (clockActionLabel) clockActionLabel.textContent = isRunning ? 'Pause' : 'Start';
  if (clockBtn) {
    clockBtn.classList.toggle('is-running', isRunning);
    clockBtn.setAttribute('aria-label', isRunning ? 'Pause match clock (' + rawTime + ')' : 'Start match clock (' + rawTime + ')');
    clockBtn.setAttribute('title', isRunning ? 'Pause match clock' : 'Start match clock');
  }
  if (clockResetBtn) {
    clockResetBtn.disabled = !isRunning && !isNonZero;
    clockResetBtn.setAttribute('aria-disabled', String(!isRunning && !isNonZero));
  }

  const scorePill = document.getElementById('gdFsScorePill');
  const gfInput = document.getElementById('gameGoalsForInput') as HTMLInputElement | null;
  const gaInput = document.getElementById('gameGoalsAgainstInput') as HTMLInputElement | null;
  const gf = Math.max(0, parseInt(gfInput?.value || '0', 10) || 0);
  const ga = Math.max(0, parseInt(gaInput?.value || '0', 10) || 0);
  if (scorePill) {
    scorePill.textContent = gf + ' - ' + ga;
    scorePill.setAttribute('aria-label', 'Score AFC ' + gf + ' Opponent ' + ga);
  }
}

export function setGamedayFullscreen(active: boolean): void {
  if (typeof document === 'undefined') return;
  const tabEl = document.getElementById('tab-gameday');
  const fsBar = document.getElementById('gdFullscreenBar');
  const peekBtn = document.getElementById('gdFullscreenPeekBtn');
  const enterBtn = document.getElementById('enterGamedayFullscreenBtn');

  const wasActive = isGamedayFullscreen();
  const next = Boolean(active && tabEl && tabEl.classList.contains('active'));
  document.body?.classList.toggle(GD_FS_BODY_CLASS, next);
  if (fsBar) fsBar.hidden = !next;
  if (enterBtn) {
    enterBtn.setAttribute('aria-pressed', String(next));
    enterBtn.setAttribute('aria-label', next ? 'Exit full screen Game Day' : 'Open full screen Game Day');
  }

  if (next) {
    syncGamedayFullscreenTelemetry();
    const activePage = getActiveGamedayPageKey();
    if (!wasActive) {
      lastFsPageKey = activePage;
      enterNativeFullscreenIfPossible();
    }
    revealGamedayFullscreenBar(GD_FS_AUTO_HIDE_MS);
    syncGamedayLineupFullscreenForPage(activePage);
    if (activePage === 'lineup') {
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }
  } else {
    clearBarAutoHideTimer();
    barPointerInside = false;
    lastFsPageKey = '';
    document.body?.classList.remove(GD_FS_BAR_VISIBLE_CLASS);
    fsBar?.classList.remove('is-bar-visible');
    if (peekBtn) peekBtn.hidden = true;
    if (lineupFsBridge?.isLineupOpen()) {
      lineupFsBridge.closeLineup();
    }
    exitNativeFullscreenIfOwned();
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }
}

export function toggleGamedayFullscreen(): void {
  setGamedayFullscreen(!isGamedayFullscreen());
}

function hasBlockingOverlayOpen(): boolean {
  if (typeof document === 'undefined') return false;
  const lfModal = document.getElementById('scrimmageLargeFieldModal');
  if (lfModal?.classList.contains('open') && !lfModal.classList.contains('is-gd-unified-fs')) return true;
  if (document.getElementById('gameVoiceSheet')?.classList.contains('is-open')) return true;
  if (document.querySelector('.modal-backdrop.open:not(#scrimmageLargeFieldModal), .sticky-sheet-backdrop.open')) return true;
  return false;
}

export function initGamedayFullscreen(): void {
  if (typeof document === 'undefined' || gdFsInitialized) return;
  gdFsInitialized = true;

  const fsBar = document.getElementById('gdFullscreenBar');
  const peekBtn = document.getElementById('gdFullscreenPeekBtn');
  if (peekBtn && peekBtn.parentElement !== document.body) {
    document.body.appendChild(peekBtn);
  }
  if (fsBar && fsBar.parentElement !== document.body) {
    document.body.appendChild(fsBar);
  }

  document.getElementById('enterGamedayFullscreenBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    setGamedayFullscreen(true);
  });

  document.getElementById('exitGamedayFullscreenBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    setGamedayFullscreen(false);
  });

  peekBtn?.addEventListener('click', e => {
    e.stopPropagation();
    revealGamedayFullscreenBar(3200);
  });

  if (fsBar) {
    fsBar.addEventListener('pointerenter', () => {
      barPointerInside = true;
      clearBarAutoHideTimer();
    });
    fsBar.addEventListener('pointerleave', () => {
      barPointerInside = false;
      scheduleBarAutoHide(1400);
    });
    fsBar.addEventListener('focusin', () => {
      clearBarAutoHideTimer();
    });
    fsBar.addEventListener('focusout', () => {
      scheduleBarAutoHide(1600);
    });
    fsBar.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-gameday-page]')) {
        scheduleBarAutoHide(1100);
      }
    });
  }

  document.addEventListener('mousemove', e => {
    if (!isGamedayFullscreen()) return;
    if (e.clientY <= 10 && !document.body?.classList.contains(GD_FS_BAR_VISIBLE_CLASS)) {
      revealGamedayFullscreenBar(2600);
    }
  });

  document.getElementById('gdFsClockToggleBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    document.getElementById('toggleMatchClockBtn')?.click();
    setTimeout(syncGamedayFullscreenTelemetry, 40);
    scheduleBarAutoHide(2200);
  });

  document.getElementById('gdFsClockResetBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    document.getElementById('resetMatchClockBtn')?.click();
    setTimeout(syncGamedayFullscreenTelemetry, 40);
    scheduleBarAutoHide(2200);
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && isGamedayFullscreen() && !hasBlockingOverlayOpen()) {
      setGamedayFullscreen(false);
    }
  });

  ['gameGoalsForInput', 'gameGoalsAgainstInput'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', syncGamedayFullscreenTelemetry);
    el.addEventListener('change', syncGamedayFullscreenTelemetry);
  });

  const gdTab = document.getElementById('tab-gameday');
  if (gdTab && typeof MutationObserver !== 'undefined') {
    const tabObs = new MutationObserver(() => {
      if (!gdTab.classList.contains('active') && isGamedayFullscreen()) {
        setGamedayFullscreen(false);
      }
    });
    tabObs.observe(gdTab, { attributes: true, attributeFilter: ['class'] });
    gdFsObservers.push(tabObs);
  }

  ['matchClockDisplay', 'toggleMatchClockBtn'].forEach(id => {
    const el = document.getElementById(id);
    if (!el || typeof MutationObserver === 'undefined') return;
    const obs = new MutationObserver(() => {
      if (isGamedayFullscreen()) syncGamedayFullscreenTelemetry();
    });
    obs.observe(el, { childList: true, characterData: true, subtree: true });
    gdFsObservers.push(obs);
  });

  const statsPanel = document.getElementById('liveMatchStatTaggerPanel');
  if (statsPanel && typeof MutationObserver !== 'undefined') {
    const statsObs = new MutationObserver(() => {
      if (isGamedayFullscreen()) syncGamedayFullscreenTelemetry();
    });
    statsObs.observe(statsPanel, { childList: true, subtree: true });
    gdFsObservers.push(statsObs);
  }

  syncGamedayFullscreenTelemetry();
}
