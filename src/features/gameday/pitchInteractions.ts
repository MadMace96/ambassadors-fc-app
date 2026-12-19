import type { FormationSlot, MatchCoachingNote } from '../../shared/contracts.ts';
import {
  getPositionFullLabel,
  inferPositionFromPitchCoords,
  placeOrExpandPitchSlot,
  type PlaceOrExpandSlotResult
} from '../../shared/utils/pitchTacticalZones.ts';
import { formatPlayerShortName } from '../../shared/utils/text.ts';
import { bindTieredBenchRosterGestures, clearArmedBenchPlayer, getArmedBenchPlayer } from './benchScrollAndHold.ts';
import { createBenchReturnGhost, isPointInDropZone } from './benchDragScroll.ts';
import { isGameDayReadOnly } from './gamedayBannerUi.ts';
import { countNotesForPlayer } from './matchNotes.ts';
import { attachTieredTokenHold, openPlayerHoldActionMenu } from './playerHoldMenu.ts';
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
  gameMatchNotes?: MatchCoachingNote[];
  onOpenMatchNote?: (playerName: string, position?: string) => void;
  onOpenPlayerProfile?: (playerName: string) => void;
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
    gameMatchNotes = [],
    onOpenMatchNote,
    onOpenPlayerProfile,
    showToast
  } = params;
  const openHoldMenu = (playerName: string, position = '') =>
    openPlayerHoldActionMenu({
      playerName,
      position,
      noteCount: countNotesForPlayer(playerName, gameMatchNotes),
      onMakeNote: () => onOpenMatchNote?.(playerName, position),
      onOpenProfile: () => onOpenPlayerProfile?.(playerName)
    });
  const isReadOnly = readOnly ?? isGameDayReadOnly();
  const isPointInBench = (x: number, y: number): boolean => {
    if (!benchEl) return false;
    const target = (benchEl.querySelector('.bench-dock') as HTMLElement | null) || benchEl;
    return isPointInDropZone(target, x, y, 12);
  };

  if (pitchEl) {
    pitchEl.style.cursor = typeof openLargeGamePitchModal === 'function' ? 'pointer' : 'default';
    pitchEl.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('.pitch-token')) return;
      if (!isReadOnly) {
        const rect = pitchEl.getBoundingClientRect();
        const pctX = Math.round(Math.max(6, Math.min(94, (((e as MouseEvent).clientX - rect.left) / rect.width) * 100)) * 10) / 10;
        const pctY = Math.round(Math.max(5, Math.min(95, (((e as MouseEvent).clientY - rect.top) / rect.height) * 100)) * 10) / 10;
        const armed = getArmedBenchPlayer();
        if (armed) {
          clearArmedBenchPlayer();
          clearSelectedGameSwap();
          const wasOnPitch = tokens.some(t => (t.playerName || '').trim().toLowerCase() === armed.trim().toLowerCase());
          const pObj = benchPlayers.find(x => x.name === armed) || playerMetaByName.get(armed.trim().toLowerCase());
          const res = placeGameDayBenchPlayer({ tokens, playerName: armed, dropCoords: { x: pctX, y: pctY }, playerPositions: Array.isArray(pObj?.positions) ? pObj.positions : [], formationName, activeHalf });
          const subLogged = !wasOnPitch && typeof onLiveSubEvent === 'function' ? onLiveSubEvent({ on: armed, onPos: res?.zoneInfo?.pos }) : false;
          markGameDirty(true);
          render();
          if (!subLogged) toastGamePlacementResult(armed, res, showToast);
          return;
        }
        const swapIdx = getSelectedGameSwapIdx(activeHalf);
        if (swapIdx !== null && tokens[swapIdx]) {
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

    if (isReadOnly) {
      pitchEl.querySelectorAll<HTMLElement>('.pitch-token[data-tok-idx]').forEach(el => {
        const idx = parseInt(el.getAttribute('data-tok-idx') || '-1', 10);
        const tok = tokens[idx];
        if (!tok?.playerName) return;
        attachTieredTokenHold({ el, allowMove: false, hasPlayer: true, onDragMove: () => {}, onDragEnd: () => {}, onQuickTap: () => {}, onOpenMenu: () => openHoldMenu(tok.playerName, tok.pos) });
      });
    } else {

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

      const assignArmedToSlot = (armed: string) => {
        if (!tokens[idx]) return;
        clearArmedBenchPlayer();
        clearSelectedGameSwap();
        const prevOff = (tokens[idx].playerName || '').trim();
        const wasOnPitch = tokens.some(t => (t.playerName || '').trim().toLowerCase() === armed.trim().toLowerCase());
        tokens.forEach(t => { if (t.playerName === armed) t.playerName = ''; });
        tokens[idx].playerName = armed;
        const subLogged = !wasOnPitch && typeof onLiveSubEvent === 'function' ? onLiveSubEvent({ off: prevOff && prevOff !== armed ? prevOff : undefined, offPos: tokens[idx].pos, on: armed, onPos: tokens[idx].pos }) : false;
        markGameDirty(true);
        render();
        if (!subLogged) showToast('Assigned ' + formatPlayerShortName(armed) + ' to ' + getPositionFullLabel(tokens[idx].pos) + ' (' + tokens[idx].pos + ')');
      };

      const handleSlotSelectOrSwap = () => {
        const curTok = tokens[idx];
        if (!curTok) return;
        const armed = getArmedBenchPlayer();
        if (armed) { assignArmedToSlot(armed); return; }
        const swapIdx = getSelectedGameSwapIdx(activeHalf);
        if (swapIdx === null) {
          if (curTok.playerName) { setSelectedGameSwap(activeHalf, idx); render(); return; }
          openCustomPromptModal('Assign Player to ' + curTok.pos, 'Enter player name (leave blank to clear back to position placeholder):', curTok.playerName || '', newName => {
            curTok.playerName = (newName || '').trim();
            markGameDirty(true);
            render();
          });
          return;
        }
        if (swapIdx === idx) { clearSelectedGameSwap(); render(); return; }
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

      let returnGhost: HTMLDivElement | null = null;
      const clearReturnGhost = () => {
        if (returnGhost?.parentNode) returnGhost.parentNode.removeChild(returnGhost);
        returnGhost = null;
        el.style.opacity = '';
        benchEl?.classList.remove('drag-over-bench');
      };

      attachTieredTokenHold({
        el,
        allowMove: true,
        hasPlayer: Boolean(tokens[idx]?.playerName),
        onDragMove: pt => {
          if (!tokens[idx]) return;
          lastX = pt.x;
          lastY = pt.y;
          const pName = (tokens[idx].playerName || '').trim();
          const overBench = Boolean(benchEl && pName && isPointInBench(pt.x, pt.y));
          benchEl?.classList.toggle('drag-over-bench', overBench);
          if (overBench) {
            el.style.left = origX + '%';
            el.style.top = origY + '%';
            el.style.opacity = '0.45';
            if (!returnGhost) {
              returnGhost = createBenchReturnGhost(formatPlayerShortName(pName) + ' → Bench', pt.x, pt.y);
            } else {
              returnGhost.style.left = pt.x + 'px';
              returnGhost.style.top = pt.y + 'px';
            }
            return;
          }
          if (returnGhost?.parentNode) returnGhost.parentNode.removeChild(returnGhost);
          returnGhost = null;
          el.style.opacity = '';
          const rect = pitchEl.getBoundingClientRect();
          tokens[idx].x = Math.round(Math.max(6, Math.min(94, ((pt.x - rect.left) / rect.width) * 100)) * 10) / 10;
          tokens[idx].y = Math.round(Math.max(5, Math.min(95, ((pt.y - rect.top) / rect.height) * 100)) * 10) / 10;
          el.style.left = tokens[idx].x + '%';
          el.style.top = tokens[idx].y + '%';
        },
        onDragEnd: (dropPt, moved, wasMoveReady) => {
          const endX = dropPt ? dropPt.x : lastX;
          const endY = dropPt ? dropPt.y : lastY;
          clearReturnGhost();
          const curTok = tokens[idx];
          if (!curTok) return;
          if (!moved) { if (wasMoveReady) handleSlotSelectOrSwap(); return; }
          if (curTok.playerName && isPointInBench(endX, endY)) {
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
          clearSelectedGameSwap();
          let swapTargetIdx = -1;
          let closestDist = 6.2;
          tokens.forEach((other, oIdx) => {
            if (oIdx === idx) return;
            const d = Math.hypot(Number(other.x) - Number(curTok.x), Number(other.y) - Number(curTok.y));
            if (d < closestDist) { closestDist = d; swapTargetIdx = oIdx; }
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
          if (curTok.playerName && !loggedPos) showToast('Moved ' + formatPlayerShortName(curTok.playerName) + ' to ' + zone.label + ' (' + zone.pos + ')');
        },
        onQuickTap: () => {
          const armed = getArmedBenchPlayer();
          if (armed) { assignArmedToSlot(armed); return; }
          if (getSelectedGameSwapIdx(activeHalf) !== null || !tokens[idx]?.playerName) handleSlotSelectOrSwap();
        },
        onOpenMenu: () => {
          const tok = tokens[idx];
          if (tok?.playerName) openHoldMenu(tok.playerName, tok.pos);
        }
      });
      });
    }
  }

  if (benchEl) {
    bindTieredBenchRosterGestures({
      containerEl: benchEl,
      scrollEl: benchEl.querySelector('.gd-squad-list-wrap') as HTMLElement | null,
      benchSelector: '.bench-chip',
      holdOnlySelector: '.gd-squad-row.is-on-pitch, .gd-squad-row.is-absent',
      pitchCanvasSelector: '#activeGamePitch',
      readOnly: isReadOnly,
      resolveHoldMeta: el => {
        const pName = el.getAttribute('data-hold-player') || el.getAttribute('data-player-name') || '';
        return pName ? { playerName: pName, position: el.getAttribute('data-hold-pos') || '' } : null;
      },
      onOpenHoldMenu: meta => openHoldMenu(meta.playerName, meta.position),
      onDropOnPitch: (pName, dropCoords, tokIdx) => {
        if (isReadOnly || !pName) return;
        clearSelectedGameSwap();
        clearArmedBenchPlayer();
        if (tokIdx !== null && tokens[tokIdx]) {
          const prevOff = (tokens[tokIdx].playerName || '').trim();
          const wasOnPitch = tokens.some(t => (t.playerName || '').trim().toLowerCase() === pName.trim().toLowerCase());
          tokens.forEach(t => { if (t.playerName === pName) t.playerName = ''; });
          tokens[tokIdx].playerName = pName;
          const subLogged = !wasOnPitch && typeof onLiveSubEvent === 'function' ? onLiveSubEvent({ off: prevOff && prevOff !== pName ? prevOff : undefined, offPos: tokens[tokIdx].pos, on: pName, onPos: tokens[tokIdx].pos }) : false;
          markGameDirty(true);
          render();
          if (!subLogged) showToast('Assigned ' + formatPlayerShortName(pName) + ' to ' + getPositionFullLabel(tokens[tokIdx].pos) + ' (' + tokens[tokIdx].pos + ')');
          return;
        }
        const wasOnPitch = tokens.some(t => (t.playerName || '').trim().toLowerCase() === pName.trim().toLowerCase());
        const pObj = benchPlayers.find(x => x.name === pName) || playerMetaByName.get(pName.trim().toLowerCase());
        const res = placeGameDayBenchPlayer({ tokens, playerName: pName, dropCoords, playerPositions: Array.isArray(pObj?.positions) ? pObj.positions : [], formationName, activeHalf });
        const subLogged = !wasOnPitch && typeof onLiveSubEvent === 'function' ? onLiveSubEvent({ on: pName, onPos: res?.zoneInfo?.pos }) : false;
        markGameDirty(true);
        render();
        if (!subLogged) toastGamePlacementResult(pName, res, showToast);
      },
      showToast
    });
  }
}
