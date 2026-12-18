import type { FormationSlot } from '../../shared/contracts.ts';
import {
  getPositionFullLabel,
  inferPositionFromPitchCoords,
  placeOrExpandPitchSlot,
  type PlaceOrExpandSlotResult
} from '../../shared/utils/pitchTacticalZones.ts';
import { formatPlayerShortName } from '../../shared/utils/text.ts';
import { isGameDayReadOnly } from './gamedayBannerUi.ts';
import type { LiveSubEventInput } from './playerMinutes.ts';

let selectedGameSwap: { half: number; idx: number } | null = null;

export function getSelectedGameSwapIdx(half: number): number | null {
  return selectedGameSwap && selectedGameSwap.half === half ? selectedGameSwap.idx : null;
}

export function clearSelectedGameSwap(): void {
  selectedGameSwap = null;
}

export function setSelectedGameSwap(half: number, idx: number | null): void {
  selectedGameSwap = idx === null ? null : { half, idx };
}

export function syncGameFormationDropdowns(formationName: string): void {
  if (typeof document === 'undefined' || !formationName) return;
  ['gameFormationSelect', 'lfGameFormationSelect'].forEach(id => {
    const sel = document.getElementById(id) as HTMLSelectElement | null;
    if (!sel) return;
    const hasOption = Array.from(sel.options).some(o => o.value === formationName);
    if (hasOption) sel.value = formationName;
  });
}

export function placeGameDayBenchPlayer(opts: {
  tokens: Array<Record<string, any>>;
  playerName: string;
  dropCoords?: { x: number; y: number } | null;
  playerPositions?: string[];
  formationName: string;
  activeHalf: number;
}): PlaceOrExpandSlotResult | null {
  const { tokens, playerName, dropCoords, playerPositions = [], formationName, activeHalf } = opts;
  if (!Array.isArray(tokens) || !playerName) return null;
  const res = placeOrExpandPitchSlot({
    slots: tokens as FormationSlot[],
    playerName,
    dropCoords,
    playerPositions,
    currentFormation: formationName,
    sideIdPrefix: 'h' + activeHalf
  });
  if (res.expanded) {
    syncGameFormationDropdowns(res.nextFormation);
  }
  return res;
}

export function toastGamePlacementResult(
  playerName: string,
  res: PlaceOrExpandSlotResult | null,
  showToast: (msg: string) => void
): void {
  const short = formatPlayerShortName(playerName);
  if (res && res.expanded) {
    showToast(
      'Expanded to ' +
        res.nextFormation +
        ' (' +
        res.teamSizeLabel +
        ') — placed ' +
        short +
        ' at ' +
        res.zoneInfo.label +
        ' (' +
        res.zoneInfo.pos +
        ')'
    );
  } else if (res) {
    showToast('Assigned ' + short + ' to ' + res.zoneInfo.label + ' (' + res.zoneInfo.pos + ')');
  }
}

export function bindGamePitchInteractions(params: {
  pitchEl: HTMLElement | null;
  benchEl: HTMLElement | null;
  tokens: Array<Record<string, any>>;
  benchPlayers: Array<Record<string, any>>;
  playerMetaByName: Map<string, Record<string, any>>;
  formationName: string;
  activeHalf: number;
  markGameDirty: (dirty: boolean) => void;
  render: () => void;
  openCustomPromptModal: (title: string, msg: string, defVal: string, onConfirm: (val: string) => void) => void;
  openLargeGamePitchModal?: () => void;
  onLiveSubEvent?: (ev: LiveSubEventInput) => boolean;
  readOnly?: boolean;
  showToast: (msg: string) => void;
}): void {
  const {
    pitchEl,
    benchEl,
    tokens,
    benchPlayers,
    playerMetaByName,
    formationName,
    activeHalf,
    markGameDirty,
    render,
    openCustomPromptModal,
    openLargeGamePitchModal,
    onLiveSubEvent,
    readOnly,
    showToast
  } = params;
  const isReadOnly = readOnly ?? isGameDayReadOnly();
  const isPointInBench = (x: number, y: number): boolean => {
    if (!benchEl) return false;
    const target = benchEl.querySelector('.bench-dock') || benchEl;
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const pad = 10;
    return x >= rect.left - pad && x <= rect.right + pad && y >= rect.top - pad && y <= rect.bottom + pad;
  };

  if (pitchEl) {
    pitchEl.style.cursor = typeof openLargeGamePitchModal === 'function' ? 'pointer' : 'default';
    pitchEl.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('.pitch-token')) return;
      if (!isReadOnly) {
        const swapIdx = getSelectedGameSwapIdx(activeHalf);
        if (swapIdx !== null && tokens[swapIdx]) {
          const rect = pitchEl.getBoundingClientRect();
          const pctX = Math.round(Math.max(6, Math.min(94, (((e as MouseEvent).clientX - rect.left) / rect.width) * 100)) * 10) / 10;
          const pctY = Math.round(Math.max(5, Math.min(95, (((e as MouseEvent).clientY - rect.top) / rect.height) * 100)) * 10) / 10;
          const zone = inferPositionFromPitchCoords(pctX, pctY);
          const prevPos = tokens[swapIdx].pos;
          tokens[swapIdx].x = pctX;
          tokens[swapIdx].y = pctY;
          tokens[swapIdx].pos = zone.pos;
          const movedName = tokens[swapIdx].playerName || '';
          clearSelectedGameSwap();
          const loggedPos = movedName && prevPos !== zone.pos && typeof onLiveSubEvent === 'function' ? onLiveSubEvent({ kind: 'pos', off: movedName, offPos: prevPos, on: movedName, onPos: zone.pos }) : false;
          markGameDirty(true);
          render();
          if (movedName && !loggedPos) showToast('Moved ' + formatPlayerShortName(movedName) + ' to ' + zone.label + ' (' + zone.pos + ')');
          return;
        }
      }
      if (typeof openLargeGamePitchModal === 'function') {
        openLargeGamePitchModal();
      }
    });

    if (isReadOnly) return;

    pitchEl.addEventListener('dragover', e => {
      e.preventDefault();
      pitchEl.classList.add('drag-over-pitch');
    });
    pitchEl.addEventListener('dragleave', e => {
      if (!pitchEl.contains((e as DragEvent).relatedTarget as Node | null)) {
        pitchEl.classList.remove('drag-over-pitch');
      }
    });
    pitchEl.addEventListener('drop', e => {
      e.preventDefault();
      pitchEl.classList.remove('drag-over-pitch');
      const de = e as DragEvent;
      if (de.target && (de.target as HTMLElement).closest('.pitch-token')) return;
      const droppedPlayer = de.dataTransfer ? de.dataTransfer.getData('text/plain') : '';
      if (!droppedPlayer) return;
      clearSelectedGameSwap();
      const wasOnPitch = tokens.some(t => (t.playerName || '').trim().toLowerCase() === droppedPlayer.trim().toLowerCase());
      const rect = pitchEl.getBoundingClientRect();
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
      const subLogged = !wasOnPitch && typeof onLiveSubEvent === 'function' ? onLiveSubEvent({ on: droppedPlayer, onPos: res?.zoneInfo?.pos }) : false;
      markGameDirty(true);
      render();
      if (!subLogged) toastGamePlacementResult(droppedPlayer, res, showToast);
    });

    pitchEl.querySelectorAll('.pitch-token').forEach(node => {
      const el = node as HTMLElement;
      const idx = parseInt(el.getAttribute('data-tok-idx') || '0', 10);
      let dragging = false;
      let moved = false;
      let startX = 0;
      let startY = 0;
      let lastX = 0;
      let lastY = 0;
      let origX = Number(tokens[idx]?.x ?? 50);
      let origY = Number(tokens[idx]?.y ?? 50);

      el.addEventListener('dragover', e => {
        e.preventDefault();
        e.stopPropagation();
        el.style.transform = 'translate(-50%, -50%) scale(1.12)';
        el.style.boxShadow = '0 0 0 4px #38bdf8, 0 6px 14px rgba(0,0,0,0.4)';
      });
      el.addEventListener('dragleave', () => {
        el.style.transform = 'translate(-50%, -50%)';
        el.style.boxShadow = '';
      });
      el.addEventListener('drop', e => {
        e.preventDefault();
        e.stopPropagation();
        pitchEl.classList.remove('drag-over-pitch');
        el.style.transform = 'translate(-50%, -50%)';
        el.style.boxShadow = '';
        const droppedPlayer = (e as DragEvent).dataTransfer ? (e as DragEvent).dataTransfer!.getData('text/plain') : '';
        if (!droppedPlayer || !tokens[idx]) return;
        clearSelectedGameSwap();
        const prevOff = (tokens[idx].playerName || '').trim();
        const wasOnPitch = tokens.some(t => (t.playerName || '').trim().toLowerCase() === droppedPlayer.trim().toLowerCase());
        tokens.forEach(t => {
          if (t.playerName === droppedPlayer) t.playerName = '';
        });
        tokens[idx].playerName = droppedPlayer;
        const subLogged =
          !wasOnPitch && typeof onLiveSubEvent === 'function'
            ? onLiveSubEvent({ off: prevOff && prevOff !== droppedPlayer ? prevOff : undefined, offPos: tokens[idx].pos, on: droppedPlayer, onPos: tokens[idx].pos })
            : false;
        markGameDirty(true);
        render();
        if (!subLogged) {
          showToast('Assigned ' + formatPlayerShortName(droppedPlayer) + ' to ' + getPositionFullLabel(tokens[idx].pos) + ' (' + tokens[idx].pos + ')');
        }
      });

      const onPointerMove = (e: MouseEvent | TouchEvent) => {
        if (!dragging || !tokens[idx]) return;
        const pt = 'touches' in e && e.touches.length ? e.touches[0] : (e as MouseEvent);
        lastX = pt.clientX;
        lastY = pt.clientY;
        if (Math.hypot(pt.clientX - startX, pt.clientY - startY) > 4) moved = true;
        if (benchEl && moved && tokens[idx].playerName) {
          benchEl.classList.toggle('drag-over-bench', isPointInBench(pt.clientX, pt.clientY));
        }
        const rect = pitchEl.getBoundingClientRect();
        const pctX = Math.max(6, Math.min(94, ((pt.clientX - rect.left) / rect.width) * 100));
        const pctY = Math.max(5, Math.min(95, ((pt.clientY - rect.top) / rect.height) * 100));
        tokens[idx].x = Math.round(pctX * 10) / 10;
        tokens[idx].y = Math.round(pctY * 10) / 10;
        el.style.left = tokens[idx].x + '%';
        el.style.top = tokens[idx].y + '%';
      };

      const finishDrag = () => {
        if (!dragging) return;
        dragging = false;
        el.style.zIndex = '10';
        benchEl?.classList.remove('drag-over-bench');
        const curTok = tokens[idx];
        if (!curTok) return;

        if (moved && curTok.playerName && isPointInBench(lastX, lastY)) {
          const removedName = curTok.playerName.trim();
          curTok.playerName = '';
          curTok.x = origX;
          curTok.y = origY;
          clearSelectedGameSwap();
          const subLogged = typeof onLiveSubEvent === 'function' ? onLiveSubEvent({ off: removedName, offPos: curTok.pos }) : false;
          markGameDirty(true);
          render();
          if (!subLogged) showToast('Moved ' + formatPlayerShortName(removedName) + ' to bench');
          return;
        }

        if (moved) {
          clearSelectedGameSwap();
          // Check proximity to another slot token for instant swap
          let swapTargetIdx = -1;
          let closestDist = 6.2;
          tokens.forEach((other, oIdx) => {
            if (oIdx === idx) return;
            const d = Math.hypot(Number(other.x) - Number(curTok.x), Number(other.y) - Number(curTok.y));
            if (d < closestDist) {
              closestDist = d;
              swapTargetIdx = oIdx;
            }
          });
          if (swapTargetIdx >= 0 && tokens[swapTargetIdx]) {
            curTok.x = origX;
            curTok.y = origY;
            const pA = (curTok.playerName || '').trim();
            const pB = (tokens[swapTargetIdx].playerName || '').trim();
            if (pA || pB) {
              const posA = curTok.pos;
              const posB = tokens[swapTargetIdx].pos;
              curTok.playerName = pB;
              tokens[swapTargetIdx].playerName = pA;
              if (posA !== posB && typeof onLiveSubEvent === 'function') {
                if (pA) onLiveSubEvent({ kind: 'pos', off: pA, offPos: posA, on: pA, onPos: posB });
                if (pB) onLiveSubEvent({ kind: 'pos', off: pB, offPos: posB, on: pB, onPos: posA });
              }
              markGameDirty(true);
              render();
              if (pA && pB) showToast('Swapped ' + formatPlayerShortName(pA) + ' & ' + formatPlayerShortName(pB));
              else showToast('Moved ' + formatPlayerShortName(pA || pB) + ' to ' + getPositionFullLabel(posB));
              return;
            }
          }

          const prevPos = curTok.pos;
          const zone = inferPositionFromPitchCoords(curTok.x, curTok.y);
          curTok.pos = zone.pos;
          const loggedPos = curTok.playerName && prevPos !== zone.pos && typeof onLiveSubEvent === 'function' ? onLiveSubEvent({ kind: 'pos', off: curTok.playerName, offPos: prevPos, on: curTok.playerName, onPos: zone.pos }) : false;
          markGameDirty(true);
          render();
          if (curTok.playerName && !loggedPos) {
            showToast('Moved ' + formatPlayerShortName(curTok.playerName) + ' to ' + zone.label + ' (' + zone.pos + ')');
          }
          return;
        }

        // Click / Tap without drag -> tap-to-swap or open prompt for empty slot
        const swapIdx = getSelectedGameSwapIdx(activeHalf);
        if (swapIdx === null) {
          if (curTok.playerName) {
            setSelectedGameSwap(activeHalf, idx);
            render();
            return;
          }
          openCustomPromptModal(
            'Assign Player to ' + curTok.pos,
            'Enter player name (leave blank to clear back to position placeholder):',
            curTok.playerName || '',
            newName => {
              curTok.playerName = (newName || '').trim();
              markGameDirty(true);
              render();
            }
          );
          return;
        }
        if (swapIdx === idx) {
          clearSelectedGameSwap();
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
          if (fromTok.pos !== curTok.pos && typeof onLiveSubEvent === 'function') {
            if (pA) onLiveSubEvent({ kind: 'pos', off: pA, offPos: fromTok.pos, on: pA, onPos: curTok.pos });
            if (pB) onLiveSubEvent({ kind: 'pos', off: pB, offPos: curTok.pos, on: pB, onPos: fromTok.pos });
          }
          markGameDirty(true);
          render();
          if (pA && pB) showToast('Swapped ' + formatPlayerShortName(pA) + ' & ' + formatPlayerShortName(pB));
          else showToast('Moved ' + formatPlayerShortName(pA || pB) + ' to ' + getPositionFullLabel(curTok.pos) + ' (' + curTok.pos + ')');
        }
      };

      const onMouseUp = () => {
        window.removeEventListener('mousemove', onPointerMove);
        window.removeEventListener('mouseup', onMouseUp);
        finishDrag();
      };

      const onTouchEnd = () => {
        window.removeEventListener('touchmove', onPointerMove);
        window.removeEventListener('touchend', onTouchEnd);
        finishDrag();
      };

      el.addEventListener('mousedown', e => {
        dragging = true;
        moved = false;
        startX = e.clientX;
        startY = e.clientY;
        lastX = e.clientX;
        lastY = e.clientY;
        origX = Number(tokens[idx]?.x ?? 50);
        origY = Number(tokens[idx]?.y ?? 50);
        el.style.zIndex = '40';
        window.addEventListener('mousemove', onPointerMove);
        window.addEventListener('mouseup', onMouseUp);
      });

      el.addEventListener(
        'touchstart',
        e => {
          dragging = true;
          moved = false;
          const pt = e.touches[0];
          startX = pt.clientX;
          startY = pt.clientY;
          lastX = pt.clientX;
          lastY = pt.clientY;
          origX = Number(tokens[idx]?.x ?? 50);
          origY = Number(tokens[idx]?.y ?? 50);
          el.style.zIndex = '40';
          window.addEventListener('touchmove', onPointerMove, { passive: true });
          window.addEventListener('touchend', onTouchEnd);
        },
        { passive: true }
      );
    });
  }

  if (benchEl) {
    benchEl.querySelectorAll('.bench-chip').forEach(node => {
      const chip = node as HTMLElement;
      chip.addEventListener('dragstart', e => {
        if (e.dataTransfer) e.dataTransfer.setData('text/plain', chip.getAttribute('data-player-name') || '');
      });
      chip.addEventListener('click', e => {
        if ((e.target as HTMLElement | null)?.closest('.att-toggle-btn, .remove-game-callup-btn, .game-absence-reason-input, [data-note-player]')) return;
        const pName = chip.getAttribute('data-player-name');
        if (!pName) return;
        clearSelectedGameSwap();
        const wasOnPitch = tokens.some(t => (t.playerName || '').trim().toLowerCase() === pName.trim().toLowerCase());
        const pObj = benchPlayers.find(x => x.name === pName);
        const res = placeGameDayBenchPlayer({
          tokens,
          playerName: pName,
          playerPositions: Array.isArray(pObj?.positions) ? pObj.positions : [],
          formationName,
          activeHalf
        });
        const subLogged = !wasOnPitch && typeof onLiveSubEvent === 'function' ? onLiveSubEvent({ on: pName, onPos: res?.zoneInfo?.pos }) : false;
        markGameDirty(true);
        render();
        if (!subLogged) toastGamePlacementResult(pName, res, showToast);
      });
    });
  }
}
