import { formatPlayerShortName } from '../../shared/utils/text.ts';

const IGNORE_SCROLL_CONTROLS =
  'button, input, select, textarea, a, .lf-promote-guest-btn, .lf-remove-guest-btn, .lf-swap-side-btn, .lf-bench-player-btn';

const VERTICAL_SCROLL_THRESHOLD_PX = 5;
const HORIZONTAL_DRAG_THRESHOLD_PX = 10;
const HOLD_TO_DRAG_MS = 220;

let lastScrimmageGestureAt = 0;

function markGesture(): void {
  lastScrimmageGestureAt = Date.now();
}

function wasRecentGesture(windowMs = 350): boolean {
  return Date.now() - lastScrimmageGestureAt < windowMs;
}

function resolveScrollContainer(el: HTMLElement | null): HTMLElement | null {
  if (!el) return null;
  if (el.scrollHeight > el.clientHeight + 1) return el;
  const parent = el.closest<HTMLElement>('.scrimmage-large-sidebar, .scrimmage-large-body');
  if (parent && parent.scrollHeight > parent.clientHeight + 1) return parent;
  return null;
}

function createDragGhost(label: string, x: number, y: number): HTMLDivElement {
  const ghost = document.createElement('div');
  ghost.textContent = label;
  ghost.style.cssText =
    'position:fixed;z-index:500;pointer-events:none;background:#0A2647;color:#ffffff;' +
    'border:2px solid #38bdf8;border-radius:999px;padding:6px 12px;font-size:0.78rem;' +
    'font-weight:700;box-shadow:0 8px 20px rgba(0,0,0,0.35);transform:translate(-50%,-50%);';
  ghost.style.left = x + 'px';
  ghost.style.top = y + 'px';
  document.body.appendChild(ghost);
  return ghost;
}

function clearSelection(): void {
  try {
    window.getSelection?.()?.removeAllRanges();
  } catch {
    /* ignore */
  }
}

export interface ScrimmageBenchGestureCallbacks {
  scrollEl: HTMLElement | null;
  sidebarEl: HTMLElement;
  onTapChip: (playerName: string) => void;
  onDropOnToken: (playerName: string, side: 'navy' | 'white', slotIdx: number) => void;
  onDropOnPitch: (playerName: string, pitchEl: HTMLElement, side: 'navy' | 'white', clientX: number, clientY: number) => void;
}

/**
 * Enables smooth vertical mouse click-and-drag scrolling anywhere inside the Scrimmage middle
 * Bench / Roster sidebar (empty space or vertically across player chips) while keeping
 * horizontal drags / brief holds dragging players smoothly onto either pitch.
 */
export function bindScrimmageBenchGestures(opts: ScrimmageBenchGestureCallbacks): void {
  const { scrollEl, sidebarEl, onTapChip, onDropOnToken, onDropOnPitch } = opts;

  if (scrollEl && scrollEl.dataset.lfDragScrollBound !== '1') {
    scrollEl.dataset.lfDragScrollBound = '1';

    let dragging = false;
    let didScroll = false;
    let startY = 0;
    let startScrollTop = 0;
    let target: HTMLElement | null = null;
    let lastTouchAt = 0;

    scrollEl.addEventListener('touchstart', () => { lastTouchAt = Date.now(); }, { passive: true });
    scrollEl.addEventListener('dragstart', e => e.preventDefault());
    scrollEl.addEventListener('click', e => {
      if (wasRecentGesture(350)) {
        e.stopPropagation();
        e.preventDefault();
      }
    }, true);

    const stop = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', stop);
      window.removeEventListener('blur', stop);
      scrollEl.classList.remove('gd-drag-scroll-active');
      if (target && target !== scrollEl) target.classList.remove('gd-drag-scroll-active');
      if (didScroll) markGesture();
      dragging = false;
      didScroll = false;
      target = null;
    };

    const onMove = (e: MouseEvent) => {
      if (!dragging) return;
      if (e.isTrusted && typeof e.buttons === 'number' && e.buttons === 0) {
        stop();
        return;
      }
      if (!target) target = resolveScrollContainer(scrollEl);
      if (!target) return;
      const dy = e.clientY - startY;
      if (!didScroll && Math.abs(dy) >= VERTICAL_SCROLL_THRESHOLD_PX) {
        didScroll = true;
        scrollEl.classList.add('gd-drag-scroll-active');
        if (target !== scrollEl) target.classList.add('gd-drag-scroll-active');
        clearSelection();
      }
      if (didScroll) {
        target.scrollTop = startScrollTop - dy;
        if (e.cancelable) e.preventDefault();
      }
    };

    scrollEl.addEventListener('mousedown', e => {
      if (e.button !== 0 || Date.now() - lastTouchAt < 350) return;
      const el = e.target as HTMLElement | null;
      // Player chips handle their own vertical-scroll vs horizontal/hold-drag arbitration.
      if (!el || el.closest('.lf-bench-chip') || el.closest(IGNORE_SCROLL_CONTROLS)) return;
      target = resolveScrollContainer(scrollEl);
      if (!target) return;
      dragging = true;
      didScroll = false;
      startY = e.clientY;
      startScrollTop = target.scrollTop;
      window.addEventListener('mousemove', onMove, { passive: false });
      window.addEventListener('mouseup', stop);
      window.addEventListener('blur', stop);
    }, true);
  }

  sidebarEl.querySelectorAll<HTMLElement>('.lf-bench-chip').forEach(chip => {
    if (chip.dataset.lfChipBound === '1') return;
    chip.dataset.lfChipBound = '1';
    const playerName = chip.getAttribute('data-player') || '';
    if (!playerName) return;

    const handleDropAt = (x: number, y: number) => {
      const elUnder = document.elementFromPoint(x, y);
      const tokUnder = elUnder?.closest<HTMLElement>('.scrimmage-pitch-token') || null;
      const pitchUnder = elUnder?.closest<HTMLElement>('.scrimmage-pitch') || null;
      if (tokUnder) {
        const targetSide: 'navy' | 'white' = tokUnder.getAttribute('data-side') === 'white' ? 'white' : 'navy';
        const targetSlotIdx = parseInt(tokUnder.getAttribute('data-slot-idx') || '-1', 10);
        onDropOnToken(playerName, targetSide, targetSlotIdx);
      } else if (pitchUnder) {
        const targetSide: 'navy' | 'white' = pitchUnder.getAttribute('data-side') === 'white' ? 'white' : 'navy';
        onDropOnPitch(playerName, pitchUnder, targetSide, x, y);
      }
    };

    chip.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.lf-remove-guest-btn, .lf-promote-guest-btn')) return;
      if (wasRecentGesture(350)) {
        e.preventDefault();
        return;
      }
      onTapChip(playerName);
    });

    // Touch: vertical swipe scrolls smoothly; horizontal swipe or brief hold drags to pitch.
    let tActive = false;
    let tMode: 'pending' | 'scroll' | 'drag' = 'pending';
    let tX = 0;
    let tY = 0;
    let tHoldTimer: ReturnType<typeof setTimeout> | null = null;
    let tGhost: HTMLDivElement | null = null;

    const clearTouch = () => {
      if (tHoldTimer) { clearTimeout(tHoldTimer); tHoldTimer = null; }
      tGhost?.remove();
      tGhost = null;
      tActive = false;
      tMode = 'pending';
    };

    chip.addEventListener('touchstart', e => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.lf-remove-guest-btn, .lf-promote-guest-btn')) return;
      const pt = e.touches[0];
      if (!pt) return;
      clearTouch();
      tActive = true;
      tMode = 'pending';
      tX = pt.clientX;
      tY = pt.clientY;
      tHoldTimer = setTimeout(() => {
        if (!tActive || tMode !== 'pending') return;
        tMode = 'drag';
        tGhost = createDragGhost(formatPlayerShortName(playerName), tX, tY);
      }, HOLD_TO_DRAG_MS);
    }, { passive: true });

    chip.addEventListener('touchmove', e => {
      if (!tActive) return;
      const pt = e.touches[0];
      if (!pt) return;
      const dx = pt.clientX - tX;
      const dy = pt.clientY - tY;
      if (tMode === 'pending') {
        if (Math.abs(dy) >= 8 && Math.abs(dy) >= Math.abs(dx)) {
          if (tHoldTimer) { clearTimeout(tHoldTimer); tHoldTimer = null; }
          tMode = 'scroll';
          return;
        }
        if (Math.abs(dx) >= HORIZONTAL_DRAG_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.2) {
          if (tHoldTimer) { clearTimeout(tHoldTimer); tHoldTimer = null; }
          tMode = 'drag';
          tGhost = createDragGhost(formatPlayerShortName(playerName), pt.clientX, pt.clientY);
        }
      }
      if (tMode === 'drag') {
        if (e.cancelable) e.preventDefault();
        if (tGhost) {
          tGhost.style.left = pt.clientX + 'px';
          tGhost.style.top = pt.clientY + 'px';
        }
      }
    }, { passive: false });

    const finishTouch = (e: TouchEvent) => {
      if (!tActive) return;
      const wasDrag = tMode === 'drag';
      const pt = e.changedTouches?.[0];
      clearTouch();
      if (wasDrag && pt) {
        markGesture();
        handleDropAt(pt.clientX, pt.clientY);
      }
    };
    chip.addEventListener('touchend', finishTouch);
    chip.addEventListener('touchcancel', clearTouch);

    // Desktop mouse: vertical drag scrolls the bench smoothly; horizontal drag or hold drags to pitch.
    let lastTouchEnd = 0;
    chip.addEventListener('touchend', () => { lastTouchEnd = Date.now(); }, { passive: true });

    chip.addEventListener('mousedown', e => {
      if (e.button !== 0 || Date.now() - lastTouchEnd < 350) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.lf-remove-guest-btn, .lf-promote-guest-btn')) return;
      const scrollTarget = resolveScrollContainer(scrollEl);
      let mode: 'pending' | 'scroll' | 'drag' = 'pending';
      const sx = e.clientX;
      const sy = e.clientY;
      const startScrollTop = scrollTarget ? scrollTarget.scrollTop : 0;
      let ghost: HTMLDivElement | null = null;
      let holdTimer: ReturnType<typeof setTimeout> | null = setTimeout(() => {
        if (mode !== 'pending') return;
        mode = 'drag';
        clearSelection();
        ghost = createDragGhost(formatPlayerShortName(playerName), sx, sy);
      }, HOLD_TO_DRAG_MS);

      const cleanup = () => {
        if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        window.removeEventListener('blur', cleanup);
        scrollEl?.classList.remove('gd-drag-scroll-active');
        if (scrollTarget && scrollTarget !== scrollEl) scrollTarget.classList.remove('gd-drag-scroll-active');
        ghost?.remove();
        ghost = null;
      };

      const onMouseMove = (ev: MouseEvent) => {
        if (ev.isTrusted && typeof ev.buttons === 'number' && ev.buttons === 0) {
          cleanup();
          return;
        }
        const dx = ev.clientX - sx;
        const dy = ev.clientY - sy;
        if (mode === 'pending') {
          if (scrollTarget && Math.abs(dy) >= VERTICAL_SCROLL_THRESHOLD_PX && Math.abs(dy) >= Math.abs(dx) * 1.1) {
            if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
            mode = 'scroll';
            scrollEl?.classList.add('gd-drag-scroll-active');
            scrollTarget.classList.add('gd-drag-scroll-active');
            clearSelection();
          } else if (Math.abs(dx) >= HORIZONTAL_DRAG_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.1) {
            if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
            mode = 'drag';
            clearSelection();
            ghost = createDragGhost(formatPlayerShortName(playerName), ev.clientX, ev.clientY);
          }
        }
        if (mode === 'scroll' && scrollTarget) {
          scrollTarget.scrollTop = startScrollTop - dy;
          if (ev.cancelable) ev.preventDefault();
        } else if (mode === 'drag' && ghost) {
          ghost.style.left = ev.clientX + 'px';
          ghost.style.top = ev.clientY + 'px';
          if (ev.cancelable) ev.preventDefault();
        }
      };

      const onMouseUp = (ev: MouseEvent) => {
        const finalMode = mode;
        cleanup();
        if (finalMode === 'scroll') {
          markGesture();
        } else if (finalMode === 'drag') {
          markGesture();
          handleDropAt(ev.clientX, ev.clientY);
        }
      };

      window.addEventListener('mousemove', onMouseMove, { passive: false });
      window.addEventListener('mouseup', onMouseUp);
      window.addEventListener('blur', cleanup);
    });
  });
}
