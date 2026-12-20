const GD_FS_BODY_CLASS = 'gd-fullscreen-mode';

let gdFsInitialized = false;
let gdFsObservers: MutationObserver[] = [];

export function isGamedayFullscreen(): boolean {
  return typeof document !== 'undefined' && Boolean(document.body?.classList.contains(GD_FS_BODY_CLASS));
}

export function syncGamedayFullscreenTelemetry(): void {
  if (typeof document === 'undefined') return;

  const clockTextEl = document.getElementById('gdFsClockText');
  const clockBtn = document.getElementById('gdFsClockToggleBtn');
  const srcDisplay = document.getElementById('matchClockDisplay');
  const srcToggle = document.getElementById('toggleMatchClockBtn');

  const rawTime = (srcDisplay?.textContent || '').trim() || '00:00';
  const toggleLabel = (srcToggle?.textContent || '').trim().toLowerCase();
  const isRunning = toggleLabel.includes('pause') || toggleLabel.includes('stop');

  if (clockTextEl) clockTextEl.textContent = rawTime;
  if (clockBtn) {
    clockBtn.classList.toggle('is-running', isRunning);
    clockBtn.setAttribute('aria-label', isRunning ? 'Pause match clock (' + rawTime + ')' : 'Start match clock (' + rawTime + ')');
    clockBtn.setAttribute('title', isRunning ? 'Pause match clock' : 'Start match clock');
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
  const enterBtn = document.getElementById('enterGamedayFullscreenBtn');

  const next = Boolean(active && tabEl && tabEl.classList.contains('active'));
  document.body?.classList.toggle(GD_FS_BODY_CLASS, next);
  if (fsBar) fsBar.hidden = !next;
  if (enterBtn) {
    enterBtn.setAttribute('aria-pressed', String(next));
    enterBtn.setAttribute('aria-label', next ? 'Exit full screen Game Day' : 'Open full screen Game Day');
  }

  if (next) {
    syncGamedayFullscreenTelemetry();
    const activePanel = tabEl?.querySelector<HTMLElement>('.gameday-subpage-panel.active');
    if (activePanel && activePanel.getAttribute('data-gameday-panel') === 'lineup') {
      // Allow CSS layout transition to settle before any pitch measurements
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    }
  } else {
    requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
  }
}

export function toggleGamedayFullscreen(): void {
  setGamedayFullscreen(!isGamedayFullscreen());
}

function hasBlockingOverlayOpen(): boolean {
  if (typeof document === 'undefined') return false;
  if (document.getElementById('scrimmageLargeFieldModal')?.classList.contains('open')) return true;
  if (document.getElementById('gameVoiceSheet')?.classList.contains('is-open')) return true;
  if (document.querySelector('.modal-backdrop.open, .sticky-sheet-backdrop.open')) return true;
  return false;
}

export function initGamedayFullscreen(): void {
  if (typeof document === 'undefined' || gdFsInitialized) return;
  gdFsInitialized = true;

  document.getElementById('enterGamedayFullscreenBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    setGamedayFullscreen(true);
  });

  document.getElementById('exitGamedayFullscreenBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    setGamedayFullscreen(false);
  });

  document.getElementById('gdFsClockToggleBtn')?.addEventListener('click', e => {
    e.stopPropagation();
    document.getElementById('toggleMatchClockBtn')?.click();
    setTimeout(syncGamedayFullscreenTelemetry, 40);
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
