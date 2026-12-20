import { isGameDayReadOnly } from './gamedayBannerUi.ts';

const SWIPE_OPEN_THRESHOLD_PX = 18;
const SWIPE_CLOSE_THRESHOLD_PX = 40;

function isGameDayTabActive(): boolean {
  const tab = document.getElementById('tab-gameday');
  return Boolean(tab && tab.classList.contains('active'));
}

function isFullscreenGameDayOpen(): boolean {
  const modal = document.getElementById('scrimmageLargeFieldModal');
  if (!modal || !modal.classList.contains('open')) return false;
  return Boolean(modal.querySelector('.scrimmage-large-modal-box.is-gameday-mode'));
}

function getActiveGameDaySubpage(): string {
  const active = document.querySelector('#tab-gameday .gameday-subpage-panel.active');
  return (active && active.getAttribute('data-gameday-panel')) || 'lineup';
}

function isLandscapeViewport(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.innerWidth > window.innerHeight) return true;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(orientation: landscape)').matches;
  }
  return false;
}

function shouldUseBottomDock(): boolean {
  return (
    isLandscapeViewport() &&
    (document.body.classList.contains('gd-fullscreen-mode') || isFullscreenGameDayOpen())
  );
}

export function initVoicePopoutDock(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};

  const btn = document.getElementById('gameVoiceHoldBtn') as HTMLButtonElement | null;
  const homeSlot = document.getElementById('gameVoiceHomeSlot');
  const homeWrap = document.getElementById('gameVoiceHomeDock');
  const sheetSlot = document.getElementById('gameVoiceSheetSlot');
  const sheet = document.getElementById('gameVoiceSheet');
  const backdrop = document.getElementById('gameVoiceSheetBackdrop');
  const peekHandle = document.getElementById('gameVoicePeekHandle');
  const closeSheetBtn = document.getElementById('gameVoiceSheetCloseBtn');
  const sheetHint = sheet?.querySelector<HTMLElement>('.gd-voice-sheet-hint') || null;
  if (!btn || !sheet || !sheetSlot || !backdrop || !peekHandle) return () => {};
  if (sheet.dataset.voiceDockBound === '1') return () => {};
  sheet.dataset.voiceDockBound = '1';

  let sheetOpen = false;
  let bottomDocked = false;
  let swipeStartY = 0;
  let swipeStartX = 0;
  let swipeTracking: 'open' | 'close' | null = null;
  let currentDragDeltaY = 0;
  let maxOpenDragPx = 0;
  let lastPointerUpAt = 0;

  const isRecordingNow = () => btn.dataset.voiceRecording === '1' || btn.classList.contains('is-recording');

  const clearInlineDragStyles = () => {
    btn.style.left = '';
    btn.style.top = '';
    btn.style.right = '';
    btn.style.bottom = '';
  };

  const resetSheetTransform = () => {
    sheet.classList.remove('is-dragging-sheet');
    sheet.style.transform = '';
    backdrop.style.opacity = '';
  };

  const setSheetOpen = (open: boolean) => {
    if (!open && isRecordingNow()) return;
    sheetOpen = open;
    resetSheetTransform();
    sheet.classList.toggle('is-open', open);
    sheet.setAttribute('aria-hidden', open ? 'false' : 'true');
    backdrop.classList.toggle('is-open', open);
    backdrop.setAttribute('aria-hidden', open ? 'false' : 'true');
    peekHandle.classList.toggle('is-hidden', open);
    peekHandle.setAttribute('aria-expanded', open ? 'true' : 'false');
    document.body.classList.toggle('gd-voice-sheet-open', open);
  };

  const setDatasetIfChanged = (el: HTMLElement, key: string, val: string) => {
    if (el.dataset[key] !== val) el.dataset[key] = val;
  };

  const syncDockPlacement = () => {
    const readOnly = isGameDayReadOnly();
    setDatasetIfChanged(btn, 'gdReadonly', readOnly ? '1' : '0');

    const gdActive = isGameDayTabActive();
    const fsActive = isFullscreenGameDayOpen();
    const subpage = getActiveGameDaySubpage();
    const showHome = !readOnly && gdActive && !fsActive && subpage === 'notes' && Boolean(homeSlot);
    const showPopoutControls = !readOnly && (gdActive || fsActive) && !showHome;

    if (homeWrap) {
      const nextDisplay = readOnly ? 'none' : '';
      if (homeWrap.style.display !== nextDisplay) homeWrap.style.display = nextDisplay;
    }

    clearInlineDragStyles();

    if (showHome && homeSlot) {
      if (btn.parentElement !== homeSlot) {
        homeSlot.appendChild(btn);
      }
      setDatasetIfChanged(btn, 'voiceDocked', '1');
      setDatasetIfChanged(btn, 'voiceSheet', '0');
      if (btn.getAttribute('aria-label') !== 'Hold to speak a text coaching note') {
        btn.setAttribute('aria-label', 'Hold to speak a text coaching note');
        btn.setAttribute('title', 'Hold to speak a text coaching note');
      }
      if (sheetOpen) setSheetOpen(false);
    } else {
      if (btn.parentElement !== sheetSlot) {
        sheetSlot.appendChild(btn);
      }
      setDatasetIfChanged(btn, 'voiceDocked', '0');
      setDatasetIfChanged(btn, 'voiceSheet', '1');
      if (btn.getAttribute('aria-label') !== 'Hold to speak a text coaching note') {
        btn.setAttribute('aria-label', 'Hold to speak a text coaching note');
        btn.setAttribute('title', 'Hold to speak a text coaching note');
      }
      if (!showPopoutControls && sheetOpen) {
        setSheetOpen(false);
      }
    }

    bottomDocked = showPopoutControls && shouldUseBottomDock();
    if (document.body.classList.contains('gd-voice-bottom-dock') !== bottomDocked) {
      document.body.classList.toggle('gd-voice-bottom-dock', bottomDocked);
    }
    const nextPeekLabel = bottomDocked
      ? 'Pull up or tap for Voice to Text'
      : 'Pull down or tap for Voice to Text';
    if (peekHandle.getAttribute('aria-label') !== nextPeekLabel) {
      peekHandle.setAttribute('aria-label', nextPeekLabel);
    }
    if (sheetHint) {
      const nextHint = bottomDocked
        ? 'Hold to speak \u00b7 Saves as text \u00b7 Swipe down to tuck away'
        : 'Hold to speak \u00b7 Saves as text \u00b7 Swipe up to tuck away';
      if (sheetHint.textContent !== nextHint) sheetHint.textContent = nextHint;
    }

    peekHandle.classList.toggle('is-available', showPopoutControls);
    peekHandle.classList.toggle('is-hidden', !showPopoutControls || sheetOpen);
    sheet.classList.toggle('is-recording', isRecordingNow());
    if (document.body.classList.contains('gd-voice-in-notes-home') !== showHome) {
      document.body.classList.toggle('gd-voice-in-notes-home', showHome);
    }
    if (document.body.classList.contains('gd-voice-popout-ready') !== showPopoutControls) {
      document.body.classList.toggle('gd-voice-popout-ready', showPopoutControls);
    }
  };

  const onPeekPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (!peekHandle.classList.contains('is-available')) return;
    swipeTracking = 'open';
    swipeStartY = e.clientY;
    swipeStartX = e.clientX;
    currentDragDeltaY = 0;
    maxOpenDragPx = 0;
    try { peekHandle.setPointerCapture(e.pointerId); } catch { /* ignore */ }
  };

  const onPeekPointerMove = (e: PointerEvent) => {
    if (swipeTracking !== 'open') return;
    const rawDy = e.clientY - swipeStartY;
    const openDist = bottomDocked ? -rawDy : rawDy;
    const dx = Math.abs(e.clientX - swipeStartX);
    if (openDist > 6 && openDist >= dx) {
      currentDragDeltaY = openDist;
      if (openDist > maxOpenDragPx) maxOpenDragPx = openDist;
      sheet.classList.add('is-dragging-sheet');
      if (e.cancelable) e.preventDefault();
      const clamped = Math.max(0, Math.min(230, openDist));
      const progress = Math.min(1, clamped / 170);
      sheet.style.transform = bottomDocked
        ? 'translate(-50%, calc(100% - ' + clamped + 'px))'
        : 'translate(-50%, calc(-100% + ' + clamped + 'px))';
      backdrop.style.opacity = String((progress * 0.55).toFixed(2));
    } else if (openDist < currentDragDeltaY) {
      currentDragDeltaY = openDist;
    }
  };

  const onPeekPointerUp = (e: PointerEvent) => {
    if (swipeTracking !== 'open') return;
    try { peekHandle.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    const cancelled = e.type === 'pointercancel';
    const draggedBackToCancel = maxOpenDragPx >= 24 && currentDragDeltaY < 14;
    const flickedAway = currentDragDeltaY < -10 && maxOpenDragPx < 16;
    const shouldOpen =
      !cancelled &&
      !draggedBackToCancel &&
      !flickedAway &&
      (maxOpenDragPx < 16 || currentDragDeltaY >= SWIPE_OPEN_THRESHOLD_PX);
    swipeTracking = null;
    currentDragDeltaY = 0;
    maxOpenDragPx = 0;
    lastPointerUpAt = Date.now();
    if (cancelled) {
      resetSheetTransform();
      return;
    }
    setSheetOpen(shouldOpen);
  };

  const onPeekClick = () => {
    if (!peekHandle.classList.contains('is-available')) return;
    if (Date.now() - lastPointerUpAt < 350) return;
    setSheetOpen(!sheetOpen);
  };

  const onSheetPointerDown = (e: PointerEvent) => {
    if (!sheetOpen || isRecordingNow()) return;
    const target = e.target as HTMLElement | null;
    if (target && (target.closest('#gameVoiceHoldBtn') || target.closest('button'))) return;
    swipeTracking = 'close';
    swipeStartY = e.clientY;
    swipeStartX = e.clientX;
    currentDragDeltaY = 0;
    sheet.classList.add('is-dragging-sheet');
  };

  const onSheetPointerMove = (e: PointerEvent) => {
    if (swipeTracking !== 'close') return;
    const rawDy = e.clientY - swipeStartY;
    const closeDist = bottomDocked ? rawDy : -rawDy;
    const dx = Math.abs(e.clientX - swipeStartX);
    if (closeDist > 6 && closeDist > dx) {
      currentDragDeltaY = closeDist;
      if (e.cancelable) e.preventDefault();
      const clamped = Math.max(0, Math.min(260, closeDist));
      const progress = 1 - Math.min(1, clamped / 200);
      sheet.style.transform = bottomDocked
        ? 'translate(-50%, ' + clamped + 'px)'
        : 'translate(-50%, ' + -clamped + 'px)';
      backdrop.style.opacity = String((progress * 0.55).toFixed(2));
    }
  };

  const onSheetPointerUp = () => {
    if (swipeTracking !== 'close') return;
    const shouldClose = currentDragDeltaY >= SWIPE_CLOSE_THRESHOLD_PX;
    swipeTracking = null;
    currentDragDeltaY = 0;
    setSheetOpen(!shouldClose);
  };

  const onBackdropClick = () => setSheetOpen(false);
  const onCloseClick = () => setSheetOpen(false);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && sheetOpen && !isRecordingNow()) {
      setSheetOpen(false);
    }
  };

  const observer = new MutationObserver(() => syncDockPlacement());
  const gdTab = document.getElementById('tab-gameday');
  const fsModal = document.getElementById('scrimmageLargeFieldModal');
  if (gdTab) observer.observe(gdTab, { attributes: true, attributeFilter: ['class'] });
  if (fsModal) observer.observe(fsModal, { attributes: true, attributeFilter: ['class'] });
  observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  document.querySelectorAll('#tab-gameday .gameday-subpage-panel').forEach(panel => {
    observer.observe(panel, { attributes: true, attributeFilter: ['class'] });
  });
  observer.observe(btn, { attributes: true, attributeFilter: ['data-voice-recording', 'data-gd-readonly', 'class'] });

  const onViewportChange = () => syncDockPlacement();
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('orientationchange', onViewportChange);
  peekHandle.addEventListener('pointerdown', onPeekPointerDown);
  peekHandle.addEventListener('click', onPeekClick);
  window.addEventListener('pointermove', onPeekPointerMove, { passive: false });
  window.addEventListener('pointerup', onPeekPointerUp);
  window.addEventListener('pointercancel', onPeekPointerUp);
  sheet.addEventListener('pointerdown', onSheetPointerDown);
  window.addEventListener('pointermove', onSheetPointerMove, { passive: false });
  window.addEventListener('pointerup', onSheetPointerUp);
  window.addEventListener('pointercancel', onSheetPointerUp);
  backdrop.addEventListener('click', onBackdropClick);
  closeSheetBtn?.addEventListener('click', onCloseClick);
  window.addEventListener('keydown', onKeyDown);

  syncDockPlacement();

  return () => {
    observer.disconnect();
    window.removeEventListener('resize', onViewportChange);
    window.removeEventListener('orientationchange', onViewportChange);
    peekHandle.removeEventListener('pointerdown', onPeekPointerDown);
    peekHandle.removeEventListener('click', onPeekClick);
    window.removeEventListener('pointermove', onPeekPointerMove);
    window.removeEventListener('pointerup', onPeekPointerUp);
    window.removeEventListener('pointercancel', onPeekPointerUp);
    sheet.removeEventListener('pointerdown', onSheetPointerDown);
    window.removeEventListener('pointermove', onSheetPointerMove);
    window.removeEventListener('pointerup', onSheetPointerUp);
    window.removeEventListener('pointercancel', onSheetPointerUp);
    backdrop.removeEventListener('click', onBackdropClick);
    closeSheetBtn?.removeEventListener('click', onCloseClick);
    window.removeEventListener('keydown', onKeyDown);
    document.body.classList.remove('gd-voice-bottom-dock');
    delete sheet.dataset.voiceDockBound;
  };
}
