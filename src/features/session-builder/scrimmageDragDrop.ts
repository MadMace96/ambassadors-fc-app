import type { FormationSlot, PlayerRecord, SessionPart } from '../../shared/contracts.ts';
import { getPositionFullLabel, inferPositionFromPitchCoords } from '../../shared/utils/pitchTacticalZones.ts';
import { formatPlayerShortName } from '../../shared/utils/text.ts';
import {
  clearSelectedScrimmagePitchSwap,
  getScrimmageSideSlots,
  getSelectedScrimmagePitchSwap,
  moveScrimmageSlotToCoords,
  parseScrimmageDragData,
  setSelectedScrimmagePitchSwap,
  swapScrimmagePitchSlots,
  toastScrimmagePlacement
} from './scrimmageSwapHelpers.ts';

export interface ScrimmageDragDropContext {
  rosterPlayers: Array<PlayerRecord & Record<string, any>>;
  getCurrentSessionParts: () => Array<SessionPart & Record<string, any>>;
  getSelectedBenchPlayer: () => string | null;
  setSelectedBenchPlayer: (name: string | null) => void;
  getSelectedBenchPartIdx: () => number;
  setSelectedBenchPartIdx: (idx: number) => void;
  markSessionDirty: (dirty: boolean) => void;
  renderSessionParts: () => void;
  openLargeScrimmageField?: (partIdx: number, side: 'navy' | 'white') => void;
  showToast: (msg: string) => void;
}

export interface ScrimmageDragDropActions {
  moveToBench: (part: (SessionPart & Record<string, any>) | null | undefined, playerName: string) => void;
  assignToTarget: (
    part: (SessionPart & Record<string, any>) | null | undefined,
    targetSide: string,
    playerName: string,
    targetSlotIdx: number | null,
    rosterPlayers: PlayerRecord[],
    markSessionDirty: (dirty: boolean) => void,
    dropCoords?: { x: number; y: number } | null
  ) => { expanded: boolean; nextFormation: string; teamSizeLabel: string; pos: string } | null | void;
}

function placePlayerAtPitchCoords(
  part: SessionPart & Record<string, any>,
  side: string,
  playerName: string,
  clientX: number,
  clientY: number,
  pitchEl: Element,
  ctx: ScrimmageDragDropContext,
  actions: ScrimmageDragDropActions
): { expanded: boolean; nextFormation: string; teamSizeLabel: string; pos: string } | null {
  const rect = pitchEl.getBoundingClientRect();
  const dropPctX = Math.round(Math.max(8, Math.min(92, ((clientX - rect.left) / rect.width) * 100)) * 10) / 10;
  const dropPctY = Math.round(Math.max(6, Math.min(94, ((clientY - rect.top) / rect.height) * 100)) * 10) / 10;
  return actions.assignToTarget(part, side, playerName, null, ctx.rosterPlayers, ctx.markSessionDirty, {
    x: dropPctX,
    y: dropPctY
  }) || null;
}

function notifySidePlacement(
  side: string,
  playerName: string,
  res: { expanded: boolean; nextFormation: string; teamSizeLabel: string; pos: string } | null,
  ctx: ScrimmageDragDropContext
): void {
  toastScrimmagePlacement({
    sideLabel: side === 'navy' ? 'Navy' : 'White',
    playerName,
    res,
    showToast: ctx.showToast
  });
}

export function bindScrimmageDragDropEvents(
  container: HTMLElement,
  ctx: ScrimmageDragDropContext,
  actions: ScrimmageDragDropActions
): void {
  const parts = ctx.getCurrentSessionParts();

  container.querySelectorAll('.cancel-bench-select-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      ctx.setSelectedBenchPlayer(null);
      ctx.setSelectedBenchPartIdx(-1);
      ctx.renderSessionParts();
    };
  });

  container.querySelectorAll('.cancel-swap-select-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      clearSelectedScrimmagePitchSwap();
      ctx.renderSessionParts();
    };
  });

  container.querySelectorAll('.scrimmage-bench-chip').forEach(node => {
    const chip = node as HTMLElement;
    const chipPartIdx = parseInt(chip.getAttribute('data-part-idx') || '-1', 10);
    const chipPlayerName = chip.getAttribute('data-player') || '';

    chip.addEventListener('dragstart', e => {
      const dt = (e as DragEvent).dataTransfer;
      if (dt) {
        dt.effectAllowed = 'move';
        dt.setData('text/plain', chipPlayerName);
        dt.setData('application/x-afc-scrim', JSON.stringify({ partIdx: chipPartIdx, playerName: chipPlayerName, fromSide: 'bench' }));
      }
    });

    chip.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (target && (target.closest('.remove-scrimmage-guest-btn') || target.closest('.promote-scrimmage-trial-btn'))) return;
      clearSelectedScrimmagePitchSwap();
      if (ctx.getSelectedBenchPartIdx() === chipPartIdx && ctx.getSelectedBenchPlayer() === chipPlayerName) {
        ctx.setSelectedBenchPlayer(null);
        ctx.setSelectedBenchPartIdx(-1);
      } else {
        ctx.setSelectedBenchPlayer(chipPlayerName);
        ctx.setSelectedBenchPartIdx(chipPartIdx);
      }
      ctx.renderSessionParts();
    });

    let active = false, moved = false, sx = 0, sy = 0;
    let ghost: HTMLDivElement | null = null;
    chip.addEventListener('touchstart', e => {
      const target = e.target as HTMLElement | null;
      if (target && (target.closest('.remove-scrimmage-guest-btn') || target.closest('.promote-scrimmage-trial-btn'))) return;
      const pt = (e as TouchEvent).touches[0];
      if (!pt) return;
      active = true; moved = false; sx = pt.clientX; sy = pt.clientY;
    }, { passive: true });
    chip.addEventListener('touchmove', e => {
      if (!active) return;
      const pt = (e as TouchEvent).touches[0];
      if (!pt) return;
      if (!moved && Math.hypot(pt.clientX - sx, pt.clientY - sy) > 8) {
        moved = true;
        ghost = document.createElement('div');
        ghost.textContent = chipPlayerName;
        ghost.style.cssText = 'position:fixed;z-index:500;pointer-events:none;background:#0A2647;color:#ffffff;border:2px solid #38bdf8;border-radius:999px;padding:6px 12px;font-size:0.78rem;font-weight:800;box-shadow:0 8px 20px rgba(0,0,0,0.35);transform:translate(-50%,-50%);';
        document.body.appendChild(ghost);
      }
      if (moved) {
        e.preventDefault();
        if (ghost) { ghost.style.left = pt.clientX + 'px'; ghost.style.top = pt.clientY + 'px'; }
      }
    }, { passive: false });
    chip.addEventListener('touchend', e => {
      if (!active) return;
      active = false;
      if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
      ghost = null;
      if (!moved) return;
      const pt = (e as TouchEvent).changedTouches && (e as TouchEvent).changedTouches[0];
      const part = parts[chipPartIdx];
      if (!pt || !part) return;
      clearSelectedScrimmagePitchSwap();
      const elUnder = document.elementFromPoint(pt.clientX, pt.clientY);
      const tokUnder = elUnder && elUnder.closest('.scrimmage-pitch-token');
      const pitchUnder = elUnder && elUnder.closest('.scrimmage-pitch');
      if (tokUnder && parseInt(tokUnder.getAttribute('data-part-idx') || '-1', 10) === chipPartIdx) {
        const targetSide = tokUnder.getAttribute('data-side') || 'navy';
        const targetSlotIdx = parseInt(tokUnder.getAttribute('data-slot-idx') || '-1', 10);
        const targetSlots = getScrimmageSideSlots(part, targetSide);
        actions.assignToTarget(part, targetSide, chipPlayerName, targetSlotIdx, ctx.rosterPlayers, ctx.markSessionDirty);
        ctx.setSelectedBenchPlayer(null);
        ctx.setSelectedBenchPartIdx(-1);
        ctx.renderSessionParts();
        const slotPos = targetSlots[targetSlotIdx] ? targetSlots[targetSlotIdx].pos : '';
        ctx.showToast('Placed ' + formatPlayerShortName(chipPlayerName) + ' at ' + getPositionFullLabel(slotPos) + ' (' + slotPos + ')');
      } else if (pitchUnder && parseInt(pitchUnder.getAttribute('data-part-idx') || '-1', 10) === chipPartIdx) {
        const targetSide = pitchUnder.getAttribute('data-side') || 'navy';
        const res = placePlayerAtPitchCoords(part, targetSide, chipPlayerName, pt.clientX, pt.clientY, pitchUnder, ctx, actions);
        ctx.setSelectedBenchPlayer(null);
        ctx.setSelectedBenchPartIdx(-1);
        ctx.renderSessionParts();
        notifySidePlacement(targetSide, chipPlayerName, res, ctx);
      }
    });
  });

  container.querySelectorAll('.scrimmage-center-bench').forEach(benchBox => {
    const pIdx = parseInt(benchBox.getAttribute('data-part-idx') || '-1', 10);
    const part = parts[pIdx];
    if (!part) return;
    benchBox.addEventListener('dragover', e => {
      e.preventDefault();
      benchBox.classList.add('drag-over-bench');
    });
    benchBox.addEventListener('dragleave', e => {
      if (!benchBox.contains((e as DragEvent).relatedTarget as Node | null)) benchBox.classList.remove('drag-over-bench');
    });
    benchBox.addEventListener('drop', e => {
      e.preventDefault();
      benchBox.classList.remove('drag-over-bench');
      const { name: droppedName } = parseScrimmageDragData((e as DragEvent).dataTransfer);
      if (!droppedName) return;
      clearSelectedScrimmagePitchSwap();
      actions.moveToBench(part, droppedName);
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Moved ' + formatPlayerShortName(droppedName) + ' to Bench');
    });
  });

  container.querySelectorAll('.scrimmage-pitch').forEach(pitchEl => {
    const pIdx = parseInt(pitchEl.getAttribute('data-part-idx') || '-1', 10);
    const side: 'navy' | 'white' = pitchEl.getAttribute('data-side') === 'white' ? 'white' : 'navy';
    const part = parts[pIdx];
    if (!part) return;
    const slots = getScrimmageSideSlots(part, side);
    if (ctx.getSelectedBenchPartIdx() === pIdx && ctx.getSelectedBenchPlayer()) pitchEl.classList.add('awaiting-bench-tap');

    pitchEl.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('.scrimmage-pitch-token')) return;
      const playerName = ctx.getSelectedBenchPlayer();
      if (ctx.getSelectedBenchPartIdx() === pIdx && playerName) {
        const res = placePlayerAtPitchCoords(part, side, playerName, (e as MouseEvent).clientX, (e as MouseEvent).clientY, pitchEl, ctx, actions);
        ctx.setSelectedBenchPlayer(null);
        ctx.setSelectedBenchPartIdx(-1);
        ctx.renderSessionParts();
        notifySidePlacement(side, playerName, res, ctx);
        return;
      }
      const swapSel = getSelectedScrimmagePitchSwap();
      if (swapSel && swapSel.partIdx === pIdx) {
        const rect = pitchEl.getBoundingClientRect();
        const pctX = Math.round(Math.max(8, Math.min(92, (((e as MouseEvent).clientX - rect.left) / rect.width) * 100)) * 10) / 10;
        const pctY = Math.round(Math.max(6, Math.min(94, (((e as MouseEvent).clientY - rect.top) / rect.height) * 100)) * 10) / 10;
        if (swapSel.side === side) {
          const movedRes = moveScrimmageSlotToCoords({ part, side, slotIdx: swapSel.slotIdx, x: pctX, y: pctY });
          clearSelectedScrimmagePitchSwap();
          ctx.markSessionDirty(true);
          ctx.renderSessionParts();
          if (movedRes) {
            ctx.showToast(
              'Moved ' +
                (movedRes.playerName ? formatPlayerShortName(movedRes.playerName) : 'slot') +
                ' to ' +
                movedRes.label +
                ' (' +
                movedRes.pos +
                ')'
            );
          }
          return;
        }
        const fromSlots = getScrimmageSideSlots(part, swapSel.side);
        const fromPlayer = fromSlots[swapSel.slotIdx]?.playerName || '';
        clearSelectedScrimmagePitchSwap();
        if (fromPlayer) {
          const res = placePlayerAtPitchCoords(part, side, fromPlayer, (e as MouseEvent).clientX, (e as MouseEvent).clientY, pitchEl, ctx, actions);
          ctx.renderSessionParts();
          notifySidePlacement(side, fromPlayer, res, ctx);
          return;
        }
      }
      if (typeof ctx.openLargeScrimmageField === 'function') {
        ctx.openLargeScrimmageField(pIdx, side);
      }
    });

    pitchEl.addEventListener('dragover', e => {
      e.preventDefault();
      pitchEl.classList.add('drag-over-pitch');
    });
    pitchEl.addEventListener('dragleave', e => {
      if (!pitchEl.contains((e as DragEvent).relatedTarget as Node | null)) pitchEl.classList.remove('drag-over-pitch');
    });
    pitchEl.addEventListener('drop', e => {
      e.preventDefault();
      pitchEl.classList.remove('drag-over-pitch');
      const de = e as DragEvent;
      if (de.target && (de.target as HTMLElement).closest('.scrimmage-pitch-token')) return;
      clearSelectedScrimmagePitchSwap();
      const { meta, name: droppedName } = parseScrimmageDragData(de.dataTransfer);
      const rect = pitchEl.getBoundingClientRect();
      const dropPctX = Math.round(Math.max(8, Math.min(92, ((de.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
      const dropPctY = Math.round(Math.max(6, Math.min(94, ((de.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
      if (meta && meta.partIdx === pIdx && meta.fromSide === side && typeof meta.fromSlotIdx === 'number' && slots[meta.fromSlotIdx]) {
        const movedRes = moveScrimmageSlotToCoords({ part, side, slotIdx: meta.fromSlotIdx, x: dropPctX, y: dropPctY });
        ctx.markSessionDirty(true);
        ctx.renderSessionParts();
        if (movedRes && movedRes.playerName) {
          ctx.showToast('Moved ' + formatPlayerShortName(movedRes.playerName) + ' to ' + movedRes.label + ' (' + movedRes.pos + ')');
        }
        return;
      }
      if (!droppedName) return;
      const res = placePlayerAtPitchCoords(part, side, droppedName, de.clientX, de.clientY, pitchEl, ctx, actions);
      ctx.renderSessionParts();
      notifySidePlacement(side, droppedName, res, ctx);
    });

    pitchEl.querySelectorAll('.scrimmage-pitch-token').forEach(node => {
      const tokEl = node as HTMLElement;
      const sIdx = parseInt(tokEl.getAttribute('data-slot-idx') || '-1', 10);
      const slot = slots[sIdx];
      const tokenPlayerName = slot && slot.playerName ? slot.playerName : '';

      tokEl.addEventListener('click', e => {
        e.stopPropagation();
        const benchPick = ctx.getSelectedBenchPlayer();
        if (ctx.getSelectedBenchPartIdx() === pIdx && benchPick) {
          clearSelectedScrimmagePitchSwap();
          actions.assignToTarget(part, side, benchPick, sIdx, ctx.rosterPlayers, ctx.markSessionDirty);
          ctx.setSelectedBenchPlayer(null);
          ctx.setSelectedBenchPartIdx(-1);
          ctx.renderSessionParts();
          const slotPos = slot ? slot.pos : '';
          ctx.showToast('Placed ' + formatPlayerShortName(benchPick) + ' at ' + getPositionFullLabel(slotPos) + ' (' + slotPos + ')');
          return;
        }
        const swapSel = getSelectedScrimmagePitchSwap();
        if (!swapSel || swapSel.partIdx !== pIdx) {
          if (!tokenPlayerName) return;
          setSelectedScrimmagePitchSwap({ partIdx: pIdx, side, slotIdx: sIdx });
          ctx.renderSessionParts();
          return;
        }
        if (swapSel.side === side && swapSel.slotIdx === sIdx) {
          clearSelectedScrimmagePitchSwap();
          ctx.renderSessionParts();
          return;
        }
        const swapRes = swapScrimmagePitchSlots({
          part,
          fromSide: swapSel.side,
          fromSlotIdx: swapSel.slotIdx,
          toSide: side,
          toSlotIdx: sIdx
        });
        clearSelectedScrimmagePitchSwap();
        if (swapRes) {
          ctx.markSessionDirty(true);
          ctx.renderSessionParts();
          if (swapRes.playerA && swapRes.playerB) {
            ctx.showToast('Swapped ' + formatPlayerShortName(swapRes.playerA) + ' & ' + formatPlayerShortName(swapRes.playerB));
          } else {
            const movedName = swapRes.playerA || swapRes.playerB;
            ctx.showToast('Moved ' + formatPlayerShortName(movedName) + ' to ' + getPositionFullLabel(swapRes.toPos) + ' (' + swapRes.toPos + ')');
          }
        }
      });

      tokEl.addEventListener('dragstart', e => {
        const dt = (e as DragEvent).dataTransfer;
        if (dt) {
          dt.effectAllowed = 'move';
          dt.setData('text/plain', tokenPlayerName);
          dt.setData('application/x-afc-scrim', JSON.stringify({ partIdx: pIdx, playerName: tokenPlayerName, fromSide: side, fromSlotIdx: sIdx }));
        }
      });

      tokEl.addEventListener('dragover', e => {
        e.preventDefault();
        e.stopPropagation();
        tokEl.style.transform = 'translate(-50%, -50%) scale(1.12)';
        tokEl.style.boxShadow = '0 0 0 3px #38bdf8, 0 5px 12px rgba(0,0,0,0.4)';
      });
      tokEl.addEventListener('dragleave', () => {
        tokEl.style.transform = 'translate(-50%, -50%)';
        tokEl.style.boxShadow = '';
      });

      tokEl.addEventListener('drop', e => {
        e.preventDefault();
        e.stopPropagation();
        pitchEl.classList.remove('drag-over-pitch');
        tokEl.style.transform = 'translate(-50%, -50%)';
        tokEl.style.boxShadow = '';
        clearSelectedScrimmagePitchSwap();
        const { meta, name: droppedName } = parseScrimmageDragData((e as DragEvent).dataTransfer);
        if (
          meta &&
          meta.partIdx === pIdx &&
          (meta.fromSide === 'navy' || meta.fromSide === 'white') &&
          typeof meta.fromSlotIdx === 'number'
        ) {
          if (meta.fromSide === side && meta.fromSlotIdx === sIdx) return;
          const swapRes = swapScrimmagePitchSlots({
            part,
            fromSide: meta.fromSide,
            fromSlotIdx: meta.fromSlotIdx,
            toSide: side,
            toSlotIdx: sIdx
          });
          if (swapRes) {
            ctx.markSessionDirty(true);
            ctx.renderSessionParts();
            if (swapRes.playerA && swapRes.playerB) {
              ctx.showToast('Swapped ' + formatPlayerShortName(swapRes.playerA) + ' & ' + formatPlayerShortName(swapRes.playerB));
            } else {
              const movedName = swapRes.playerA || swapRes.playerB;
              ctx.showToast('Moved ' + formatPlayerShortName(movedName) + ' to ' + getPositionFullLabel(swapRes.toPos) + ' (' + swapRes.toPos + ')');
            }
          }
          return;
        }
        if (!droppedName) return;
        actions.assignToTarget(part, side, droppedName, sIdx, ctx.rosterPlayers, ctx.markSessionDirty);
        ctx.renderSessionParts();
        const slotPos = slot ? slot.pos : '';
        ctx.showToast('Placed ' + formatPlayerShortName(droppedName) + ' at ' + getPositionFullLabel(slotPos) + ' (' + slotPos + ')');
      });

      let td = false, tm = false, tx = 0, ty = 0;
      tokEl.addEventListener('touchstart', e => {
        const pt = (e as TouchEvent).touches[0];
        td = true; tm = false; tx = pt.clientX; ty = pt.clientY;
        tokEl.style.zIndex = '40';
      }, { passive: true });

      tokEl.addEventListener('touchmove', e => {
        if (!td || !slot) return;
        const pt = (e as TouchEvent).touches[0];
        if (Math.hypot(pt.clientX - tx, pt.clientY - ty) > 4) tm = true;
        const rect = pitchEl.getBoundingClientRect();
        const pctX = ((pt.clientX - rect.left) / rect.width) * 100;
        const pctY = ((pt.clientY - rect.top) / rect.height) * 100;
        if (pctX >= 0 && pctX <= 100 && pctY >= 0 && pctY <= 100) {
          slot.x = Math.round(Math.max(8, Math.min(92, pctX)) * 10) / 10;
          slot.y = Math.round(Math.max(6, Math.min(94, pctY)) * 10) / 10;
          const zone = inferPositionFromPitchCoords(slot.x, slot.y);
          slot.pos = zone.pos;
          tokEl.style.left = slot.x + '%';
          tokEl.style.top = slot.y + '%';
        }
      }, { passive: true });

      tokEl.addEventListener('touchend', e => {
        if (!td) return;
        td = false;
        tokEl.style.zIndex = '10';
        if (!tm || !slot) return;
        clearSelectedScrimmagePitchSwap();
        ctx.markSessionDirty(true);
        const pt = (e as TouchEvent).changedTouches && (e as TouchEvent).changedTouches[0];
        if (!pt) {
          ctx.renderSessionParts();
          return;
        }
        const elUnder = document.elementFromPoint(pt.clientX, pt.clientY);
        const benchUnder = elUnder && elUnder.closest('.scrimmage-center-bench');
        const pitchUnder = elUnder && elUnder.closest('.scrimmage-pitch');
        if (benchUnder && slot.playerName) {
          const removed = slot.playerName;
          actions.moveToBench(part, removed);
          ctx.renderSessionParts();
          ctx.showToast('Moved ' + formatPlayerShortName(removed) + ' to Bench');
        } else if (pitchUnder && pitchUnder !== pitchEl && slot.playerName) {
          const targetSide = pitchUnder.getAttribute('data-side') || 'navy';
          const movedName = slot.playerName;
          const res = placePlayerAtPitchCoords(part, targetSide, movedName, pt.clientX, pt.clientY, pitchUnder, ctx, actions);
          ctx.renderSessionParts();
          notifySidePlacement(targetSide, movedName, res, ctx);
        } else {
          ctx.renderSessionParts();
          if (slot.playerName) {
            ctx.showToast('Moved ' + formatPlayerShortName(slot.playerName) + ' to ' + getPositionFullLabel(slot.pos) + ' (' + slot.pos + ')');
          }
        }
      });
    });
  });
}
