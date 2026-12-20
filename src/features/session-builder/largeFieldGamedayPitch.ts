import { getPositionFullLabel, inferPositionFromPitchCoords } from '../../shared/utils/pitchTacticalZones.ts';
import { formatPlayerShortName } from '../../shared/utils/text.ts';
import { createBenchReturnGhost, isPointInDropZone, markGestureHandled } from '../gameday/benchDragScroll.ts';
import {
  bindPlayerHoldGesture,
  HOLD_MENU_MS,
  openGamedayPlayerHoldMenu
} from '../gameday/playerHoldMenu.ts';
import {
  clearSelectedGameSwap,
  getSelectedGameSwapIdx,
  placeGameDayBenchPlayer,
  setSelectedGameSwap,
  toastGamePlacementResult
} from '../gameday/pitchInteractions.ts';
import { isGameDayReadOnly } from '../gameday/gamedayBannerUi.ts';
import { buildLargeGamePitchHtml } from './largeFieldGamePitchHtml.ts';
import type { LargeFieldModalContext } from './largeFieldModal.ts';

export function renderAndBindLargeGamePitch(params: {
  ctx: LargeFieldModalContext;
  pitchStage: HTMLElement | null;
  tokens: Array<Record<string, any>>;
  formationName: string;
  oppFormation: string;
  showOverlay: boolean;
  playerMetaByName: Map<string, Record<string, any>>;
  syncUnderlyingBoard: () => void;
  render: () => void;
}): void {
  const { ctx, pitchStage, tokens, formationName, oppFormation, showOverlay, playerMetaByName, syncUnderlyingBoard, render } = params;
  const isReadOnly = isGameDayReadOnly();
  const activeHalf = ctx.getActiveHalf();

  if (pitchStage) {
    pitchStage.innerHTML = buildLargeGamePitchHtml({
      tokens,
      formationName,
      oppFormation,
      showOverlay,
      playerMetaByName,
      activeHalf,
      isReadOnly
    });
  }

  const pitch = document.getElementById('largeGamePitchCanvas');
  if (!pitch) return;
  if (isReadOnly) {
    bindPlayerHoldGesture(
      pitch,
      '.pitch-token',
      el => {
        const tok = tokens[parseInt(el.getAttribute('data-tok-idx') || '-1', 10)];
        return tok?.playerName ? { playerName: tok.playerName, position: tok.pos } : null;
      },
      meta => openGamedayPlayerHoldMenu(meta.playerName, meta.position)
    );
    return;
  }

  pitch.addEventListener('click', e => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('.pitch-token')) return;
    const swapIdx = getSelectedGameSwapIdx(activeHalf);
    if (swapIdx === null || !tokens[swapIdx]) return;
    const rect = pitch.getBoundingClientRect();
    const pctX = Math.round(Math.max(6, Math.min(94, (((e as MouseEvent).clientX - rect.left) / rect.width) * 100)) * 10) / 10;
    const pctY = Math.round(Math.max(5, Math.min(95, (((e as MouseEvent).clientY - rect.top) / rect.height) * 100)) * 10) / 10;
    const zone = inferPositionFromPitchCoords(pctX, pctY);
    tokens[swapIdx].x = pctX;
    tokens[swapIdx].y = pctY;
    tokens[swapIdx].pos = zone.pos;
    const movedName = tokens[swapIdx].playerName || '';
    clearSelectedGameSwap();
    ctx.markGameDirty(true);
    syncUnderlyingBoard();
    render();
    if (movedName) ctx.showToast('Moved ' + formatPlayerShortName(movedName) + ' to ' + zone.label + ' (' + zone.pos + ')');
  });

  pitch.addEventListener('dragover', e => {
    e.preventDefault();
    pitch.classList.add('drag-over-pitch');
  });
  pitch.addEventListener('dragleave', e => {
    if (!pitch.contains((e as DragEvent).relatedTarget as Node | null)) pitch.classList.remove('drag-over-pitch');
  });
  pitch.addEventListener('drop', e => {
    e.preventDefault();
    pitch.classList.remove('drag-over-pitch');
    const de = e as DragEvent;
    if (de.target && (de.target as HTMLElement).closest('.pitch-token')) return;
    const droppedPlayer = de.dataTransfer ? de.dataTransfer.getData('text/plain') : '';
    if (!droppedPlayer) return;
    clearSelectedGameSwap();
    const rect = pitch.getBoundingClientRect();
    const pctX = Math.round(Math.max(6, Math.min(94, ((de.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
    const pctY = Math.round(Math.max(5, Math.min(95, ((de.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
    const meta = playerMetaByName.get(droppedPlayer.trim().toLowerCase());
    const res = placeGameDayBenchPlayer({
      tokens,
      playerName: droppedPlayer,
      dropCoords: { x: pctX, y: pctY },
      playerPositions: Array.isArray(meta?.positions) ? meta.positions : [],
      formationName,
      activeHalf
    });
    ctx.markGameDirty(true);
    syncUnderlyingBoard();
    render();
    toastGamePlacementResult(droppedPlayer, res, ctx.showToast);
  });

  const getElementUnderIgnoringToken = (el: HTMLElement, x: number, y: number): Element | null => {
    const prevPe = el.style.pointerEvents;
    el.style.pointerEvents = 'none';
    const under = document.elementFromPoint(x, y);
    el.style.pointerEvents = prevPe;
    return under;
  };

  const clearSwapHover = () => {
    pitch.querySelectorAll('.pitch-token.is-swap-drop-hover').forEach(tokEl => {
      tokEl.classList.remove('is-swap-drop-hover');
    });
  };

  pitch.querySelectorAll('.pitch-token').forEach(node => {
    const el = node as HTMLElement;
    const idx = parseInt(el.getAttribute('data-tok-idx') || '0', 10);
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let origX = Number(tokens[idx]?.x ?? 50);
    let origY = Number(tokens[idx]?.y ?? 50);
    let lastTouchAt = 0;
    let menuFired = false;
    let menuTimer: ReturnType<typeof setTimeout> | null = null;
    let returnGhost: HTMLDivElement | null = null;
    let hoveredSwapEl: HTMLElement | null = null;

    const getSidebar = () => document.getElementById('largeFieldSidebar');

    const cleanupVisuals = () => {
      if (menuTimer) { clearTimeout(menuTimer); menuTimer = null; }
      if (returnGhost?.parentNode) returnGhost.parentNode.removeChild(returnGhost);
      returnGhost = null;
      getSidebar()?.classList.remove('drag-over-bench');
      if (hoveredSwapEl) {
        hoveredSwapEl.classList.remove('is-swap-drop-hover');
        hoveredSwapEl = null;
      }
      clearSwapHover();
      el.classList.remove('is-hold-pressing', 'is-hold-move-ready');
      el.style.zIndex = '10';
      el.style.opacity = '';
      el.style.pointerEvents = '';
    };

    const startHoldMenuTimer = () => {
      const pName = (tokens[idx]?.playerName || '').trim();
      if (!pName) return;
      el.classList.add('is-hold-pressing');
      menuTimer = setTimeout(() => {
        menuTimer = null;
        if (!dragging || moved) return;
        menuFired = true;
        dragging = false;
        markGestureHandled();
        detachWindowListeners();
        cleanupVisuals();
        try { navigator.vibrate?.(24); } catch { /* ignore */ }
        openGamedayPlayerHoldMenu(pName, tokens[idx]?.pos);
      }, HOLD_MENU_MS);
    };

    const findSwapTargetIdx = (curTok: Record<string, any>, dropClient?: { x: number; y: number }): number => {
      if (dropClient) {
        const elUnder = getElementUnderIgnoringToken(el, dropClient.x, dropClient.y);
        const tokUnder = elUnder?.closest('#largeGamePitchCanvas .pitch-token') as HTMLElement | null;
        if (tokUnder && tokUnder !== el) {
          const hitIdx = parseInt(tokUnder.getAttribute('data-tok-idx') || '-1', 10);
          if (hitIdx >= 0 && hitIdx !== idx && tokens[hitIdx]) return hitIdx;
        }
      }
      let swapTargetIdx = -1;
      let closestDist = 8.0;
      tokens.forEach((other, oIdx) => {
        if (oIdx === idx) return;
        const d = Math.hypot(Number(other.x) - Number(curTok.x), Number(other.y) - Number(curTok.y));
        if (d < closestDist) {
          closestDist = d;
          swapTargetIdx = oIdx;
        }
      });
      return swapTargetIdx;
    };

    el.addEventListener('dragover', e => {
      e.preventDefault();
      e.stopPropagation();
      el.classList.add('is-swap-drop-hover');
    });
    el.addEventListener('dragleave', () => {
      el.classList.remove('is-swap-drop-hover');
    });
    el.addEventListener('drop', e => {
      e.preventDefault();
      e.stopPropagation();
      pitch.classList.remove('drag-over-pitch');
      el.classList.remove('is-swap-drop-hover');
      const droppedPlayer = e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
      if (droppedPlayer && tokens[idx]) {
        clearSelectedGameSwap();
        tokens.forEach(t => {
          if (t.playerName === droppedPlayer) t.playerName = '';
        });
        tokens[idx].playerName = droppedPlayer;
        ctx.markGameDirty(true);
        syncUnderlyingBoard();
        render();
        ctx.showToast('Assigned ' + formatPlayerShortName(droppedPlayer) + ' to ' + getPositionFullLabel(tokens[idx].pos) + ' (' + tokens[idx].pos + ')');
      }
    });

    const onPointerMove = (e: MouseEvent | TouchEvent) => {
      if (!dragging || !tokens[idx]) return;
      if (!('touches' in e) && e.buttons === 0) {
        detachWindowListeners();
        dragging = false;
        tokens[idx].x = origX;
        tokens[idx].y = origY;
        el.style.left = origX + '%';
        el.style.top = origY + '%';
        cleanupVisuals();
        return;
      }
      const pt = 'touches' in e && e.touches.length ? e.touches[0] : (e as MouseEvent);
      if (Math.hypot(pt.clientX - startX, pt.clientY - startY) > 4) {
        moved = true;
        if (menuTimer) { clearTimeout(menuTimer); menuTimer = null; }
        el.classList.remove('is-hold-pressing');
        el.classList.add('is-hold-move-ready');
      }
      if (!moved) return;
      if (e.cancelable) e.preventDefault();

      const sidebar = getSidebar();
      const overBench = Boolean(tokens[idx].playerName && sidebar && isPointInDropZone(sidebar, pt.clientX, pt.clientY, 4));
      if (overBench && sidebar) {
        sidebar.classList.add('drag-over-bench');
        if (hoveredSwapEl) {
          hoveredSwapEl.classList.remove('is-swap-drop-hover');
          hoveredSwapEl = null;
        }
        el.style.opacity = '0.35';
        if (!returnGhost) {
          returnGhost = createBenchReturnGhost(
            'Bench: ' + formatPlayerShortName(tokens[idx].playerName),
            pt.clientX,
            pt.clientY
          );
        } else {
          returnGhost.style.left = pt.clientX + 'px';
          returnGhost.style.top = pt.clientY + 'px';
        }
        return;
      }

      sidebar?.classList.remove('drag-over-bench');
      if (returnGhost?.parentNode) returnGhost.parentNode.removeChild(returnGhost);
      returnGhost = null;
      el.style.opacity = '';

      const rect = pitch.getBoundingClientRect();
      const pctX = Math.max(6, Math.min(94, ((pt.clientX - rect.left) / rect.width) * 100));
      const pctY = Math.max(5, Math.min(95, ((pt.clientY - rect.top) / rect.height) * 100));
      tokens[idx].x = Math.round(pctX * 10) / 10;
      tokens[idx].y = Math.round(pctY * 10) / 10;
      el.style.left = tokens[idx].x + '%';
      el.style.top = tokens[idx].y + '%';

      const elUnder = getElementUnderIgnoringToken(el, pt.clientX, pt.clientY);
      const tokUnder = elUnder?.closest('#largeGamePitchCanvas .pitch-token') as HTMLElement | null;
      const nextHover = tokUnder && tokUnder !== el ? tokUnder : null;
      if (nextHover !== hoveredSwapEl) {
        hoveredSwapEl?.classList.remove('is-swap-drop-hover');
        nextHover?.classList.add('is-swap-drop-hover');
        hoveredSwapEl = nextHover;
      }
    };

    const finishDrag = (dropClient?: { x: number; y: number }, cancelled = false) => {
      if (!dragging) return;
      dragging = false;
      const sidebar = getSidebar();
      const curTok = tokens[idx];
      cleanupVisuals();
      if (!curTok || menuFired) return;
      if (cancelled) {
        curTok.x = origX;
        curTok.y = origY;
        el.style.left = origX + '%';
        el.style.top = origY + '%';
        return;
      }

      if (moved) {
        markGestureHandled();
        clearSelectedGameSwap();
        const elUnder = dropClient ? getElementUnderIgnoringToken(el, dropClient.x, dropClient.y) : null;
        const droppedOnBench = Boolean(
          dropClient &&
            curTok.playerName &&
            (elUnder?.closest('.scrimmage-large-sidebar') || isPointInDropZone(sidebar, dropClient.x, dropClient.y, 6))
        );
        if (droppedOnBench) {
          const removed = curTok.playerName;
          curTok.x = origX;
          curTok.y = origY;
          curTok.playerName = '';
          ctx.markGameDirty(true);
          syncUnderlyingBoard();
          render();
          ctx.showToast('Moved ' + formatPlayerShortName(removed) + ' to Bench');
          return;
        }

        const swapTargetIdx = findSwapTargetIdx(curTok, dropClient);
        if (swapTargetIdx >= 0 && tokens[swapTargetIdx]) {
          curTok.x = origX;
          curTok.y = origY;
          const pA = (curTok.playerName || '').trim();
          const pB = (tokens[swapTargetIdx].playerName || '').trim();
          if (pA || pB) {
            curTok.playerName = pB;
            tokens[swapTargetIdx].playerName = pA;
            ctx.markGameDirty(true);
            syncUnderlyingBoard();
            render();
            if (pA && pB) ctx.showToast('Swapped ' + formatPlayerShortName(pA) + ' & ' + formatPlayerShortName(pB));
            else ctx.showToast('Moved ' + formatPlayerShortName(pA || pB) + ' to ' + getPositionFullLabel(tokens[swapTargetIdx].pos));
            return;
          }
        }

        const zone = inferPositionFromPitchCoords(curTok.x, curTok.y);
        curTok.pos = zone.pos;
        ctx.markGameDirty(true);
        syncUnderlyingBoard();
        render();
        if (curTok.playerName) {
          ctx.showToast('Moved ' + formatPlayerShortName(curTok.playerName) + ' to ' + zone.label + ' (' + zone.pos + ')');
        }
        return;
      }

      const swapIdx = getSelectedGameSwapIdx(activeHalf);
      if (swapIdx === null) {
        if (curTok.playerName) {
          setSelectedGameSwap(activeHalf, idx);
          syncUnderlyingBoard();
          render();
          return;
        }
        ctx.openCustomPromptModal(
          'Assign Player to ' + curTok.pos,
          'Enter player name (leave blank to clear back to position placeholder):',
          curTok.playerName || '',
          newName => {
            curTok.playerName = (newName || '').trim();
            ctx.markGameDirty(true);
            syncUnderlyingBoard();
            render();
          }
        );
        return;
      }
      if (swapIdx === idx) {
        clearSelectedGameSwap();
        syncUnderlyingBoard();
        render();
        return;
      }
      const fromTok = tokens[swapIdx];
      clearSelectedGameSwap();
      if (fromTok) {
        const pA = (fromTok.playerName || '').trim();
        const pB = (curTok.playerName || '').trim();
        fromTok.playerName = pB;
        curTok.playerName = pA;
        ctx.markGameDirty(true);
        syncUnderlyingBoard();
        render();
        if (pA && pB) ctx.showToast('Swapped ' + formatPlayerShortName(pA) + ' & ' + formatPlayerShortName(pB));
        else ctx.showToast('Moved ' + formatPlayerShortName(pA || pB) + ' to ' + getPositionFullLabel(curTok.pos) + ' (' + curTok.pos + ')');
      }
    };

    const detachWindowListeners = () => {
      window.removeEventListener('mousemove', onPointerMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('touchmove', onPointerMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
      window.removeEventListener('blur', onWindowBlur);
    };

    const onMouseUp = (e: MouseEvent) => {
      detachWindowListeners();
      finishDrag({ x: e.clientX, y: e.clientY });
    };
    const onTouchEnd = (e: TouchEvent) => {
      detachWindowListeners();
      const pt = e.changedTouches?.[0];
      finishDrag(pt ? { x: pt.clientX, y: pt.clientY } : undefined);
    };
    const onTouchCancel = () => {
      detachWindowListeners();
      finishDrag(undefined, true);
    };
    const onWindowBlur = () => {
      detachWindowListeners();
      finishDrag(undefined, true);
    };

    el.addEventListener('dragstart', e => e.preventDefault());
    el.addEventListener('contextmenu', e => {
      const pName = (tokens[idx]?.playerName || '').trim();
      if (!pName) return;
      e.preventDefault();
      dragging = false;
      detachWindowListeners();
      cleanupVisuals();
      markGestureHandled();
      openGamedayPlayerHoldMenu(pName, tokens[idx]?.pos);
    });

    el.addEventListener('mousedown', e => {
      if (e.button !== 0 || Date.now() - lastTouchAt < 500) return;
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      moved = false;
      menuFired = false;
      startX = e.clientX;
      startY = e.clientY;
      origX = Number(tokens[idx]?.x ?? 50);
      origY = Number(tokens[idx]?.y ?? 50);
      el.style.zIndex = '40';
      startHoldMenuTimer();
      window.addEventListener('mousemove', onPointerMove, { passive: false });
      window.addEventListener('mouseup', onMouseUp);
      window.addEventListener('blur', onWindowBlur);
    });
    el.addEventListener(
      'touchstart',
      e => {
        const pt = e.touches[0];
        if (!pt) return;
        lastTouchAt = Date.now();
        dragging = true;
        moved = false;
        menuFired = false;
        startX = pt.clientX;
        startY = pt.clientY;
        origX = Number(tokens[idx]?.x ?? 50);
        origY = Number(tokens[idx]?.y ?? 50);
        el.style.zIndex = '40';
        startHoldMenuTimer();
        window.addEventListener('touchmove', onPointerMove, { passive: false });
        window.addEventListener('touchend', onTouchEnd);
        window.addEventListener('touchcancel', onTouchCancel);
      },
      { passive: true }
    );
  });
}
