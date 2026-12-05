import type { FormationSlot, PlayerRecord, SessionPart } from '../../shared/contracts.ts';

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
    markSessionDirty: (dirty: boolean) => void
  ) => void;
}

function getSideSlots(part: SessionPart & Record<string, any>, side: string): FormationSlot[] {
  if (side === 'navy') {
    if (!Array.isArray(part.scrimmageNavySlots)) part.scrimmageNavySlots = [];
    return part.scrimmageNavySlots;
  }
  if (!Array.isArray(part.scrimmageWhiteSlots)) part.scrimmageWhiteSlots = [];
  return part.scrimmageWhiteSlots;
}

function parseScrimmageDragPayload(dt: DataTransfer | null): { meta: Record<string, any> | null; name: string } {
  let meta: Record<string, any> | null = null;
  let name = '';
  try {
    meta = JSON.parse((dt && dt.getData('application/x-afc-scrim')) || 'null');
    if (meta && meta.playerName) name = String(meta.playerName);
  } catch {
    /* ignore */
  }
  if (!name && dt) name = dt.getData('text/plain') || '';
  return { meta, name };
}

function placePlayerAtPitchCoords(
  part: SessionPart & Record<string, any>,
  side: string,
  slots: FormationSlot[],
  playerName: string,
  clientX: number,
  clientY: number,
  pitchEl: Element,
  ctx: ScrimmageDragDropContext,
  actions: ScrimmageDragDropActions
): void {
  const rect = pitchEl.getBoundingClientRect();
  const dropPctX = Math.round(Math.max(8, Math.min(92, ((clientX - rect.left) / rect.width) * 100)) * 10) / 10;
  const dropPctY = Math.round(Math.max(6, Math.min(94, ((clientY - rect.top) / rect.height) * 100)) * 10) / 10;
  const openBefore = new Set(slots.filter(s => !s.playerName).map(s => s.id));
  actions.assignToTarget(part, side, playerName, null, ctx.rosterPlayers, ctx.markSessionDirty);
  const refreshedSlots = getSideSlots(part, side);
  const placedSlot =
    refreshedSlots.find(s => s.playerName === playerName && openBefore.has(s.id)) ||
    refreshedSlots.find(s => s.playerName === playerName);
  if (placedSlot) {
    placedSlot.x = dropPctX;
    placedSlot.y = dropPctY;
  }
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
      const elUnder = document.elementFromPoint(pt.clientX, pt.clientY);
      const tokUnder = elUnder && elUnder.closest('.scrimmage-pitch-token');
      const pitchUnder = elUnder && elUnder.closest('.scrimmage-pitch');
      if (tokUnder && parseInt(tokUnder.getAttribute('data-part-idx') || '-1', 10) === chipPartIdx) {
        const targetSide = tokUnder.getAttribute('data-side') || 'navy';
        const targetSlotIdx = parseInt(tokUnder.getAttribute('data-slot-idx') || '-1', 10);
        const targetSlots = getSideSlots(part, targetSide);
        actions.assignToTarget(part, targetSide, chipPlayerName, targetSlotIdx, ctx.rosterPlayers, ctx.markSessionDirty);
        ctx.setSelectedBenchPlayer(null);
        ctx.setSelectedBenchPartIdx(-1);
        ctx.renderSessionParts();
        const slotLabel = targetSlots[targetSlotIdx] ? targetSlots[targetSlotIdx].pos : '';
        ctx.showToast('Placed ' + chipPlayerName + ' at ' + slotLabel + ' (' + (targetSide === 'navy' ? 'Navy' : 'White') + ')');
      } else if (pitchUnder && parseInt(pitchUnder.getAttribute('data-part-idx') || '-1', 10) === chipPartIdx) {
        const targetSide = pitchUnder.getAttribute('data-side') || 'navy';
        const targetSlots = getSideSlots(part, targetSide);
        placePlayerAtPitchCoords(part, targetSide, targetSlots, chipPlayerName, pt.clientX, pt.clientY, pitchUnder, ctx, actions);
        ctx.setSelectedBenchPlayer(null);
        ctx.setSelectedBenchPartIdx(-1);
        ctx.renderSessionParts();
        ctx.showToast('Placed ' + chipPlayerName + ' on ' + (targetSide === 'navy' ? 'Navy Bibs' : 'White / Pinnies'));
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
      const { name: droppedName } = parseScrimmageDragPayload((e as DragEvent).dataTransfer);
      if (!droppedName) return;
      actions.moveToBench(part, droppedName);
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Moved ' + droppedName + ' to Bench');
    });
  });

  container.querySelectorAll('.scrimmage-pitch').forEach(pitchEl => {
    const pIdx = parseInt(pitchEl.getAttribute('data-part-idx') || '-1', 10);
    const side = pitchEl.getAttribute('data-side') || 'navy';
    const part = parts[pIdx];
    if (!part) return;
    const slots = getSideSlots(part, side);
    if (ctx.getSelectedBenchPartIdx() === pIdx && ctx.getSelectedBenchPlayer()) pitchEl.classList.add('awaiting-bench-tap');

    pitchEl.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('.scrimmage-pitch-token')) return;
      const playerName = ctx.getSelectedBenchPlayer();
      if (ctx.getSelectedBenchPartIdx() !== pIdx || !playerName) {
        if (typeof ctx.openLargeScrimmageField === 'function') {
          ctx.openLargeScrimmageField(pIdx, side === 'white' ? 'white' : 'navy');
        }
        return;
      }
      placePlayerAtPitchCoords(part, side, slots, playerName, (e as MouseEvent).clientX, (e as MouseEvent).clientY, pitchEl, ctx, actions);
      ctx.setSelectedBenchPlayer(null);
      ctx.setSelectedBenchPartIdx(-1);
      ctx.renderSessionParts();
      ctx.showToast('Placed ' + playerName + ' on ' + (side === 'navy' ? 'Navy Bibs' : 'White / Pinnies'));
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
      const { meta, name: droppedName } = parseScrimmageDragPayload(de.dataTransfer);
      const rect = pitchEl.getBoundingClientRect();
      const dropPctX = Math.round(Math.max(8, Math.min(92, ((de.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
      const dropPctY = Math.round(Math.max(6, Math.min(94, ((de.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
      if (meta && meta.partIdx === pIdx && meta.fromSide === side && typeof meta.fromSlotIdx === 'number' && slots[meta.fromSlotIdx]) {
        slots[meta.fromSlotIdx].x = dropPctX;
        slots[meta.fromSlotIdx].y = dropPctY;
        ctx.markSessionDirty(true);
        ctx.renderSessionParts();
        return;
      }
      if (!droppedName) return;
      placePlayerAtPitchCoords(part, side, slots, droppedName, de.clientX, de.clientY, pitchEl, ctx, actions);
      ctx.renderSessionParts();
      ctx.showToast('Placed ' + droppedName + ' on ' + (side === 'navy' ? 'Navy Bibs' : 'White / Pinnies'));
    });

    pitchEl.querySelectorAll('.scrimmage-pitch-token').forEach(node => {
      const tokEl = node as HTMLElement;
      const sIdx = parseInt(tokEl.getAttribute('data-slot-idx') || '-1', 10);
      const slot = slots[sIdx];
      const tokenPlayerName = slot && slot.playerName ? slot.playerName : '';

      tokEl.addEventListener('click', e => {
        const playerName = ctx.getSelectedBenchPlayer();
        if (ctx.getSelectedBenchPartIdx() !== pIdx || !playerName) return;
        e.stopPropagation();
        actions.assignToTarget(part, side, playerName, sIdx, ctx.rosterPlayers, ctx.markSessionDirty);
        ctx.setSelectedBenchPlayer(null);
        ctx.setSelectedBenchPartIdx(-1);
        ctx.renderSessionParts();
        ctx.showToast('Placed ' + playerName + ' at ' + (slot ? slot.pos : '') + ' (' + (side === 'navy' ? 'Navy' : 'White') + ')');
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
        const { meta, name: droppedName } = parseScrimmageDragPayload((e as DragEvent).dataTransfer);
        if (meta && meta.partIdx === pIdx && meta.fromSide === side && typeof meta.fromSlotIdx === 'number') {
          if (meta.fromSlotIdx === sIdx || !slot) return;
          const prevOccupant = slot.playerName || '';
          slot.playerName = droppedName;
          const fromSlot = slots[meta.fromSlotIdx];
          if (fromSlot) fromSlot.playerName = prevOccupant;
          ctx.markSessionDirty(true);
          ctx.renderSessionParts();
          if (droppedName || prevOccupant) ctx.showToast('Swapped ' + (fromSlot ? fromSlot.pos : '') + ' and ' + slot.pos);
          return;
        }
        if (!droppedName) return;
        actions.assignToTarget(part, side, droppedName, sIdx, ctx.rosterPlayers, ctx.markSessionDirty);
        ctx.renderSessionParts();
        ctx.showToast('Placed ' + droppedName + ' at ' + (slot ? slot.pos : '') + ' (' + (side === 'navy' ? 'Navy' : 'White') + ')');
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
          tokEl.style.left = slot.x + '%';
          tokEl.style.top = slot.y + '%';
        }
      }, { passive: true });

      tokEl.addEventListener('touchend', e => {
        if (!td) return;
        td = false;
        tokEl.style.zIndex = '10';
        if (!tm || !slot) return;
        ctx.markSessionDirty(true);
        const pt = (e as TouchEvent).changedTouches && (e as TouchEvent).changedTouches[0];
        if (!pt) return;
        const elUnder = document.elementFromPoint(pt.clientX, pt.clientY);
        const benchUnder = elUnder && elUnder.closest('.scrimmage-center-bench');
        const pitchUnder = elUnder && elUnder.closest('.scrimmage-pitch');
        if (benchUnder && slot.playerName) {
          const removed = slot.playerName;
          actions.moveToBench(part, removed);
          ctx.renderSessionParts();
          ctx.showToast('Moved ' + removed + ' to Bench');
        } else if (pitchUnder && pitchUnder !== pitchEl && slot.playerName) {
          const targetSide = pitchUnder.getAttribute('data-side') || 'navy';
          const movedName = slot.playerName;
          actions.assignToTarget(part, targetSide, movedName, null, ctx.rosterPlayers, ctx.markSessionDirty);
          ctx.renderSessionParts();
          ctx.showToast('Moved ' + movedName + ' to ' + (targetSide === 'navy' ? 'Navy' : 'White'));
        }
      });
    });
  });
}
