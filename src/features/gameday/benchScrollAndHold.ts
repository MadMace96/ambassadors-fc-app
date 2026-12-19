import { formatPlayerShortName } from '../../shared/utils/text.ts';
import { HOLD_MENU_MS, HOLD_MOVE_MS, MOVE_CANCEL_PX } from './playerHoldMenu.ts';
import {
  bindBenchClickDragScroll,
  bindBenchInfoPopover,
  IGNORE_BENCH_CONTROLS_SEL,
  markGestureHandled,
  renderBenchInfoButtonHtml,
  wasGestureRecentlyHandled
} from './benchDragScroll.ts';

export {
  bindBenchClickDragScroll,
  bindBenchInfoPopover,
  markGestureHandled,
  renderBenchInfoButtonHtml,
  wasGestureRecentlyHandled
};

let armedBenchPlayer: string | null = null;

export function getArmedBenchPlayer(): string | null {
  return armedBenchPlayer;
}

export function setArmedBenchPlayer(playerName: string | null): void {
  armedBenchPlayer = playerName && playerName.trim() ? playerName.trim() : null;
  if (typeof document !== 'undefined') {
    document.querySelectorAll<HTMLElement>('[data-player-name]').forEach(el => {
      const name = (el.getAttribute('data-player-name') || '').trim();
      el.classList.toggle('is-bench-armed', Boolean(armedBenchPlayer && name === armedBenchPlayer));
    });
  }
}

export function clearArmedBenchPlayer(): void {
  setArmedBenchPlayer(null);
}

function vibrate(ms: number): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    /* ignore */
  }
}

function createDragGhost(playerName: string, x: number, y: number): HTMLDivElement {
  const ghost = document.createElement('div');
  ghost.className = 'gd-floating-drag-ghost';
  ghost.textContent = formatPlayerShortName(playerName);
  ghost.style.left = x + 'px';
  ghost.style.top = y + 'px';
  document.body.appendChild(ghost);
  return ghost;
}

export interface TieredBenchGesturesParams {
  containerEl: HTMLElement | null;
  scrollEl: HTMLElement | null;
  benchSelector: string;
  holdOnlySelector?: string;
  pitchCanvasSelector: string;
  readOnly: boolean;
  onDropOnPitch: (playerName: string, dropCoords: { x: number; y: number }, tokenIdx: number | null) => void;
  onArmChanged?: (playerName: string | null) => void;
  onOpenHoldMenu: (meta: { playerName: string; position?: string }) => void;
  resolveHoldMeta: (el: HTMLElement) => { playerName: string; position?: string } | null;
  showToast?: (msg: string) => void;
}

/**
 * Binds click-and-drag scrolling plus tiered press-and-hold gestures:
 * - Move >= 4px before 0.25s: scrolls roster normally (mouse drag / touch native)
 * - Hold 0.25s: enters Move/Place mode (drag onto pitch, or release to tap-to-place)
 * - Hold 2s: opens Notes / Player Profile menu
 */
export function bindTieredBenchRosterGestures(params: TieredBenchGesturesParams): void {
  const {
    containerEl,
    scrollEl,
    benchSelector,
    holdOnlySelector,
    pitchCanvasSelector,
    readOnly,
    onDropOnPitch,
    onArmChanged,
    onOpenHoldMenu,
    resolveHoldMeta,
    showToast
  } = params;
  if (!containerEl) return;
  bindBenchClickDragScroll(scrollEl);

  const attachHoldListeners = (el: HTMLElement, allowMove: boolean) => {
    const initMeta = resolveHoldMeta(el);
    if (!initMeta?.playerName) return;
    el.classList.add('is-hold-target');
    if (allowMove) {
      el.setAttribute('draggable', 'false');
      el.dataset.gdAllowMove = '1';
    } else {
      delete el.dataset.gdAllowMove;
    }
    if (allowMove && armedBenchPlayer && initMeta.playerName === armedBenchPlayer) {
      el.classList.add('is-bench-armed');
    }

    let moveTimer: ReturnType<typeof setTimeout> | null = null;
    let menuTimer: ReturnType<typeof setTimeout> | null = null;
    let startX = 0;
    let startY = 0;
    let active = false;
    let moveReady = false;
    let draggingGhost = false;
    let menuFired = false;
    let isMousePress = false;
    let lastTouchAt = 0;
    let ghost: HTMLDivElement | null = null;

    const cleanupGhost = () => {
      if (ghost?.parentNode) ghost.parentNode.removeChild(ghost);
      ghost = null;
      if (scrollEl) delete scrollEl.dataset.gdMoveActive;
    };

    const clearTimers = () => {
      if (moveTimer) { clearTimeout(moveTimer); moveTimer = null; }
      if (menuTimer) { clearTimeout(menuTimer); menuTimer = null; }
    };

    const clearVisuals = () => {
      el.classList.remove('is-hold-pressing', 'is-hold-move-ready');
    };

    const resetAll = () => {
      clearTimers();
      clearVisuals();
      cleanupGhost();
      active = false;
      moveReady = false;
      draggingGhost = false;
      isMousePress = false;
    };

    const startPress = (target: EventTarget | null, x: number, y: number, fromMouse: boolean) => {
      if ((target as HTMLElement | null)?.closest(IGNORE_BENCH_CONTROLS_SEL)) return;
      const meta = resolveHoldMeta(el);
      if (!meta?.playerName) return;
      resetAll();
      active = true;
      menuFired = false;
      isMousePress = fromMouse;
      startX = x;
      startY = y;
      el.classList.add('is-hold-pressing');

      if (allowMove) {
        if (fromMouse) {
          // Immediate click-and-drag on mouse press with no 0.25s delay.
          moveReady = true;
          if (scrollEl) scrollEl.dataset.gdMoveActive = '1';
          el.classList.add('is-hold-move-ready');
        } else {
          moveTimer = setTimeout(() => {
            moveTimer = null;
            if (!active) return;
            moveReady = true;
            if (scrollEl) scrollEl.dataset.gdMoveActive = '1';
            el.classList.add('is-hold-move-ready');
            vibrate(18);
          }, HOLD_MOVE_MS);
        }
      }

      menuTimer = setTimeout(() => {
        menuTimer = null;
        if (!active || draggingGhost) return;
        menuFired = true;
        markGestureHandled();
        resetAll();
        vibrate(28);
        onOpenHoldMenu(meta);
      }, HOLD_MENU_MS);
    };

    const onMove = (e: MouseEvent | TouchEvent) => {
      if (!active) return;
      if (!('touches' in e) && e.buttons === 0) {
        detachWindowListeners();
        resetAll();
        return;
      }
      const pt = 'touches' in e ? e.touches[0] : e;
      if (!pt) return;
      const dist = Math.hypot(pt.clientX - startX, pt.clientY - startY);

      if (!moveReady) {
        if (dist > MOVE_CANCEL_PX) {
          detachWindowListeners();
          resetAll();
        }
        return;
      }

      const dragThreshold = isMousePress ? 4 : MOVE_CANCEL_PX;
      if (allowMove && !draggingGhost && dist > dragThreshold) {
        draggingGhost = true;
        if (menuTimer) { clearTimeout(menuTimer); menuTimer = null; }
        const meta = resolveHoldMeta(el);
        if (meta?.playerName) {
          ghost = createDragGhost(meta.playerName, pt.clientX, pt.clientY);
        }
      }

      if (draggingGhost) {
        if (e.cancelable) e.preventDefault();
        if (ghost) {
          ghost.style.left = pt.clientX + 'px';
          ghost.style.top = pt.clientY + 'px';
        }
      }
    };

    const onEnd = (e: MouseEvent | TouchEvent) => {
      if (!active) return;
      const wasMoveReady = moveReady;
      const wasDragging = draggingGhost;
      const wasMenu = menuFired;
      const wasMouse = isMousePress;
      const meta = resolveHoldMeta(el);
      const pt = 'changedTouches' in e ? e.changedTouches?.[0] : (e as MouseEvent);
      detachWindowListeners();
      resetAll();

      if (wasMenu || !meta?.playerName) return;

      if (wasDragging && pt) {
        markGestureHandled();
        clearArmedBenchPlayer();
        onArmChanged?.(null);
        const elUnder = document.elementFromPoint(pt.clientX, pt.clientY);
        const tokUnder = elUnder?.closest(pitchCanvasSelector + ' .pitch-token') as HTMLElement | null;
        const pitchUnder = elUnder?.closest(pitchCanvasSelector) as HTMLElement | null;
        if (tokUnder) {
          const idx = parseInt(tokUnder.getAttribute('data-tok-idx') || '-1', 10);
          onDropOnPitch(meta.playerName, { x: 50, y: 50 }, idx >= 0 ? idx : null);
        } else if (pitchUnder) {
          const rect = pitchUnder.getBoundingClientRect();
          const pctX = Math.round(Math.max(6, Math.min(94, ((pt.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
          const pctY = Math.round(Math.max(5, Math.min(95, ((pt.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
          onDropOnPitch(meta.playerName, { x: pctX, y: pctY }, null);
        }
        return;
      }

      // Single tap/click on a moveable player arms them to tap-to-place on the field.
      if (allowMove && (wasMoveReady || wasMouse)) {
        markGestureHandled();
        const nextArmed = armedBenchPlayer === meta.playerName ? null : meta.playerName;
        setArmedBenchPlayer(nextArmed);
        onArmChanged?.(nextArmed);
        if (nextArmed && showToast) {
          showToast('Tap the field to place ' + formatPlayerShortName(nextArmed) + ' (or hold 2s for note/profile)');
        }
      }
    };

    const detachWindowListeners = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('blur', onBlurCancel);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
      scrollEl?.removeEventListener('gd:bench-scroll-start', onBlurCancel);
    };

    const onBlurCancel = () => {
      detachWindowListeners();
      resetAll();
    };

    el.addEventListener('dragstart', e => e.preventDefault());

    el.addEventListener('mousedown', e => {
      if (e.button !== 0 || Date.now() - lastTouchAt < 500) return;
      if ((e.target as HTMLElement | null)?.closest(IGNORE_BENCH_CONTROLS_SEL)) return;
      e.preventDefault();
      startPress(e.target, e.clientX, e.clientY, true);
      if (active) {
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onEnd);
        window.addEventListener('blur', onBlurCancel);
        scrollEl?.addEventListener('gd:bench-scroll-start', onBlurCancel);
      }
    });

    el.addEventListener(
      'touchstart',
      e => {
        const pt = e.touches[0];
        if (!pt) return;
        lastTouchAt = Date.now();
        startPress(e.target, pt.clientX, pt.clientY, false);
        if (active) {
          window.addEventListener('touchmove', onMove, { passive: false });
          window.addEventListener('touchend', onEnd, { passive: true });
          window.addEventListener('touchcancel', onEnd, { passive: true });
        }
      },
      { passive: true }
    );

    el.addEventListener('contextmenu', e => {
      if ((e.target as HTMLElement | null)?.closest(IGNORE_BENCH_CONTROLS_SEL)) return;
      const meta = resolveHoldMeta(el);
      if (!meta?.playerName) return;
      e.preventDefault();
      detachWindowListeners();
      resetAll();
      markGestureHandled();
      onOpenHoldMenu(meta);
    });
  };

  containerEl.querySelectorAll<HTMLElement>(benchSelector).forEach(el => attachHoldListeners(el, !readOnly));
  if (holdOnlySelector) {
    containerEl.querySelectorAll<HTMLElement>(holdOnlySelector).forEach(el => attachHoldListeners(el, false));
  }
}
