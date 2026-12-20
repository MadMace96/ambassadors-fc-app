import { formatPlayerShortName } from '../../shared/utils/text.ts';
import { bindBenchClickDragScroll, markGestureHandled, wasGestureRecentlyHandled } from '../gameday/benchDragScroll.ts';
import { clearSelectedGameSwap } from '../gameday/pitchInteractions.ts';
import {
  bindPlayerHoldGesture,
  HOLD_MENU_MS,
  HOLD_MOVE_MS,
  openGamedayPlayerHoldMenu
} from '../gameday/playerHoldMenu.ts';

export interface LargeFieldBenchDragParams {
  sidebarEl: HTMLElement;
  tokens: Array<Record<string, any>>;
  isReadOnly: boolean;
  autoPlacePlayer: (playerName: string, dropCoords?: { x: number; y: number } | null) => void;
  markGameDirty: (dirty: boolean) => void;
  syncUnderlyingBoard: () => void;
  render: () => void;
  showToast: (msg: string) => void;
}

/**
 * Binds smooth vertical bench scrolling (wheel, touch swipe, and mouse click-and-drag anywhere on the bench),
 * press-and-hold / right-click player menu (Match Note & Player Profile),
 * and drag-to-field placement on full-screen Game Day bench cards.
 */
export function bindLargeFieldGamedayBench(params: LargeFieldBenchDragParams): void {
  const { sidebarEl, tokens, isReadOnly, autoPlacePlayer, markGameDirty, syncUnderlyingBoard, render, showToast } = params;
  const scrollEl = sidebarEl.querySelector<HTMLElement>('.lf-gd-sidebar-scroll');
  bindBenchClickDragScroll(scrollEl);

  bindPlayerHoldGesture(
    sidebarEl,
    '.lf-assigned-row',
    el => {
      const playerName = (el.getAttribute('data-hold-player') || '').trim();
      const position = (el.getAttribute('data-hold-pos') || '').trim() || undefined;
      return playerName ? { playerName, position } : null;
    },
    meta => openGamedayPlayerHoldMenu(meta.playerName, meta.position)
  );

  if (isReadOnly) {
    bindPlayerHoldGesture(
      sidebarEl,
      '.lf-game-bench-chip',
      el => {
        const playerName = (el.getAttribute('data-player-name') || '').trim();
        return playerName ? { playerName } : null;
      },
      meta => openGamedayPlayerHoldMenu(meta.playerName)
    );
    return;
  }

  sidebarEl.querySelectorAll('.lf-game-unassign-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = e => {
      e.stopPropagation();
      const tokId = node.getAttribute('data-tok-id') || '';
      const tok = tokens.find(t => t.id === tokId);
      if (tok) {
        tok.playerName = '';
        markGameDirty(true);
        syncUnderlyingBoard();
        render();
      }
    };
  });

  sidebarEl.querySelectorAll<HTMLElement>('.lf-game-bench-chip').forEach(chip => {
    const pName = chip.getAttribute('data-player-name') || '';
    if (!pName) return;

    let active = false;
    let isMouse = false;
    let moveReady = false;
    let draggingGhost = false;
    let scrollingBench = false;
    let menuFired = false;
    let startX = 0;
    let startY = 0;
    let startScrollTop = 0;
    let lastTouchAt = 0;
    let holdTimer: ReturnType<typeof setTimeout> | null = null;
    let menuTimer: ReturnType<typeof setTimeout> | null = null;
    let ghost: HTMLDivElement | null = null;
    let hoveredTok: HTMLElement | null = null;

    const clearHover = () => {
      document.getElementById('largeGamePitchCanvas')?.classList.remove('drag-over-pitch');
      hoveredTok?.classList.remove('is-swap-drop-hover');
      hoveredTok = null;
    };

    const clearTimers = () => {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (menuTimer) { clearTimeout(menuTimer); menuTimer = null; }
    };

    const cleanup = () => {
      clearTimers();
      if (ghost?.parentNode) ghost.parentNode.removeChild(ghost);
      ghost = null;
      clearHover();
      chip.classList.remove('is-hold-pressing', 'is-hold-move-ready');
      scrollEl?.classList.remove('gd-drag-scroll-active');
      if (scrollEl) delete scrollEl.dataset.gdMoveActive;
      active = false;
      moveReady = false;
      draggingGhost = false;
      scrollingBench = false;
      isMouse = false;
    };

    const updateGhostAndHover = (x: number, y: number) => {
      if (!ghost) {
        ghost = document.createElement('div');
        ghost.className = 'gd-floating-drag-ghost';
        ghost.textContent = formatPlayerShortName(pName);
        document.body.appendChild(ghost);
      }
      ghost.style.left = x + 'px';
      ghost.style.top = y + 'px';
      const elUnder = document.elementFromPoint(x, y);
      const pitchEl = document.getElementById('largeGamePitchCanvas');
      const tokUnder = elUnder?.closest('#largeGamePitchCanvas .pitch-token') as HTMLElement | null;
      if (tokUnder !== hoveredTok) {
        hoveredTok?.classList.remove('is-swap-drop-hover');
        tokUnder?.classList.add('is-swap-drop-hover');
        hoveredTok = tokUnder;
      }
      pitchEl?.classList.toggle('drag-over-pitch', Boolean(!tokUnder && elUnder?.closest('#largeGamePitchCanvas')));
    };

    const startHoldTimers = () => {
      chip.classList.add('is-hold-pressing');
      holdTimer = setTimeout(() => {
        holdTimer = null;
        if (!active || scrollingBench) return;
        moveReady = true;
        if (scrollEl) scrollEl.dataset.gdMoveActive = '1';
        chip.classList.add('is-hold-move-ready');
      }, HOLD_MOVE_MS);
      menuTimer = setTimeout(() => {
        menuTimer = null;
        if (!active || draggingGhost || scrollingBench) return;
        menuFired = true;
        markGestureHandled();
        detach();
        cleanup();
        try { navigator.vibrate?.(24); } catch { /* ignore */ }
        openGamedayPlayerHoldMenu(pName);
      }, HOLD_MENU_MS);
    };

    const onMove = (e: MouseEvent | TouchEvent) => {
      if (!active) return;
      if (!('touches' in e) && e.buttons === 0) {
        detach();
        cleanup();
        return;
      }
      const pt = 'touches' in e ? e.touches[0] : e;
      if (!pt) return;
      const dx = pt.clientX - startX;
      const dy = pt.clientY - startY;
      const dist = Math.hypot(dx, dy);

      if (scrollingBench) {
        if (scrollEl) scrollEl.scrollTop = startScrollTop - dy;
        if (e.cancelable) e.preventDefault();
        return;
      }

      if (!moveReady) {
        // Horizontal pull toward pitch immediately grabs the player.
        if (dx < -8 && Math.abs(dx) >= Math.abs(dy) * 0.85) {
          clearTimers();
          moveReady = true;
          if (scrollEl) scrollEl.dataset.gdMoveActive = '1';
          chip.classList.add('is-hold-move-ready');
        } else if (Math.abs(dy) > 6 && Math.abs(dy) > Math.abs(dx) * 0.85) {
          // Vertical drag scrolls the bench list (mouse manually, touch natively).
          clearTimers();
          if (isMouse && scrollEl && scrollEl.scrollHeight > scrollEl.clientHeight + 1) {
            scrollingBench = true;
            scrollEl.classList.add('gd-drag-scroll-active');
            scrollEl.scrollTop = startScrollTop - dy;
            if (e.cancelable) e.preventDefault();
            return;
          }
          detach();
          cleanup();
          return;
        } else if (dist > 8) {
          clearTimers();
          detach();
          cleanup();
          return;
        }
      }

      if (moveReady && !draggingGhost && dist > (isMouse ? 4 : 6)) {
        if (menuTimer) { clearTimeout(menuTimer); menuTimer = null; }
        draggingGhost = true;
      }
      if (draggingGhost) {
        if (e.cancelable) e.preventDefault();
        updateGhostAndHover(pt.clientX, pt.clientY);
      }
    };

    const onEnd = (e: MouseEvent | TouchEvent, cancelled = false) => {
      if (!active) return;
      const wasDragging = draggingGhost;
      const wasScrolling = scrollingBench;
      const wasMenu = menuFired;
      const pt = 'changedTouches' in e ? e.changedTouches?.[0] : (e as MouseEvent);
      detach();
      cleanup();
      if (wasMenu || cancelled) return;
      if (wasScrolling) {
        markGestureHandled();
        return;
      }
      if (!wasDragging || !pt) return;

      markGestureHandled();
      const elUnder = document.elementFromPoint(pt.clientX, pt.clientY);
      const tokUnder = elUnder?.closest('#largeGamePitchCanvas .pitch-token') as HTMLElement | null;
      if (tokUnder) {
        const idx = parseInt(tokUnder.getAttribute('data-tok-idx') || '-1', 10);
        if (tokens[idx]) {
          clearSelectedGameSwap();
          tokens.forEach(t => { if (t.playerName === pName) t.playerName = ''; });
          tokens[idx].playerName = pName;
          markGameDirty(true);
          syncUnderlyingBoard();
          render();
          showToast('Assigned ' + formatPlayerShortName(pName) + ' to ' + tokens[idx].pos);
        }
        return;
      }
      const pitchUnder = elUnder?.closest('#largeGamePitchCanvas') as HTMLElement | null;
      if (pitchUnder) {
        const rect = pitchUnder.getBoundingClientRect();
        const pctX = Math.round(Math.max(6, Math.min(94, ((pt.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
        const pctY = Math.round(Math.max(5, Math.min(95, ((pt.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
        autoPlacePlayer(pName, { x: pctX, y: pctY });
      }
    };

    const onCancel = (e: Event) => onEnd(e as MouseEvent, true);
    const detach = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onCancel);
      window.removeEventListener('blur', onCancel);
    };

    chip.addEventListener('dragstart', e => e.preventDefault());
    chip.addEventListener('contextmenu', e => {
      e.preventDefault();
      detach();
      cleanup();
      markGestureHandled();
      openGamedayPlayerHoldMenu(pName);
    });
    chip.addEventListener('click', () => {
      if (wasGestureRecentlyHandled(450)) return;
      autoPlacePlayer(pName);
    });

    chip.addEventListener('mousedown', e => {
      if (e.button !== 0 || Date.now() - lastTouchAt < 500) return;
      e.preventDefault();
      cleanup();
      active = true;
      isMouse = true;
      menuFired = false;
      startX = e.clientX;
      startY = e.clientY;
      startScrollTop = scrollEl ? scrollEl.scrollTop : 0;
      startHoldTimers();
      window.addEventListener('mousemove', onMove, { passive: false });
      window.addEventListener('mouseup', onEnd);
      window.addEventListener('blur', onCancel);
    });

    chip.addEventListener(
      'touchstart',
      e => {
        const pt = e.touches[0];
        if (!pt) return;
        lastTouchAt = Date.now();
        cleanup();
        active = true;
        isMouse = false;
        menuFired = false;
        startX = pt.clientX;
        startY = pt.clientY;
        startScrollTop = scrollEl ? scrollEl.scrollTop : 0;
        startHoldTimers();
        window.addEventListener('touchmove', onMove, { passive: false });
        window.addEventListener('touchend', onEnd);
        window.addEventListener('touchcancel', onCancel);
      },
      { passive: true }
    );
  });
}
