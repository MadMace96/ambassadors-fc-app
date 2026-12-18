import type { FormationSlot, PlayerRecord, SessionPart } from '../../shared/contracts.ts';
import { normalizePlayerPosToken, parseSingleRosterEntry } from '../../shared/utils/evaluation.ts';
import { formatPlayerShortName } from '../../shared/utils/text.ts';
import {
  buildDefaultScrimmageSlots,
  getScrimmagePoolPlayers
} from './scrimmageHelpers.ts';
import { expandAndAssignScrimmagePlayer } from './scrimmageSwapHelpers.ts';
import { getPositionFullLabel } from '../../shared/utils/pitchTacticalZones.ts';

export interface ScrimmageLineupActionContext {
  activeTeamName: string;
  rosterPlayers: Array<PlayerRecord & Record<string, any>>;
  getCurrentSessionParts: () => Array<SessionPart & Record<string, any>>;
  getSelectedBenchPlayer: () => string | null;
  setSelectedBenchPlayer: (name: string | null) => void;
  getSelectedBenchPartIdx: () => number;
  setSelectedBenchPartIdx: (idx: number) => void;
  openTrialPlayerModal?: (partIdx: number) => void;
  openClubCallUpModal?: (mode: string, partIdx: number) => void;
  syncMasterRosterToGameDay: () => void;
  markSessionDirty: (dirty: boolean) => void;
  persistCurrentTeamState: (opts?: Record<string, unknown>) => void | Promise<void>;
  renderRoster: () => void;
  renderSessionParts: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  showToast: (msg: string) => void;
}

export function moveScrimmagePlayerToBench(
  part: (SessionPart & Record<string, any>) | null | undefined,
  playerName: string
): void {
  if (!part || !playerName) return;
  part.scrimmageNavy = (part.scrimmageNavy || []).filter((n: string) => n !== playerName);
  part.scrimmageWhite = (part.scrimmageWhite || []).filter((n: string) => n !== playerName);
  (part.scrimmageNavySlots || []).forEach((s: FormationSlot) => {
    if (s.playerName === playerName) s.playerName = '';
  });
  (part.scrimmageWhiteSlots || []).forEach((s: FormationSlot) => {
    if (s.playerName === playerName) s.playerName = '';
  });
}

export function assignScrimmagePlayerToTarget(
  part: (SessionPart & Record<string, any>) | null | undefined,
  targetSide: string,
  playerName: string,
  targetSlotIdx: number | null,
  rosterPlayers: PlayerRecord[],
  markSessionDirty: (dirty: boolean) => void,
  dropCoords?: { x: number; y: number } | null
): { expanded: boolean; nextFormation: string; teamSizeLabel: string; pos: string } | null {
  if (!part || !playerName) return null;
  const sideKey: 'navy' | 'white' = targetSide === 'white' ? 'white' : 'navy';
  const isNavy = sideKey === 'navy';
  if (!Array.isArray(part.scrimmageNavy)) part.scrimmageNavy = [];
  if (!Array.isArray(part.scrimmageWhite)) part.scrimmageWhite = [];
  if (!Array.isArray(part.scrimmageNavySlots)) part.scrimmageNavySlots = [];
  if (!Array.isArray(part.scrimmageWhiteSlots)) part.scrimmageWhiteSlots = [];
  const targetSlots: FormationSlot[] = isNavy ? part.scrimmageNavySlots : part.scrimmageWhiteSlots;

  if (typeof targetSlotIdx === 'number' && targetSlots[targetSlotIdx]) {
    const displacedPlayer =
      targetSlots[targetSlotIdx].playerName && targetSlots[targetSlotIdx].playerName !== playerName
        ? targetSlots[targetSlotIdx].playerName!
        : '';

    moveScrimmagePlayerToBench(part, playerName);
    if (displacedPlayer) moveScrimmagePlayerToBench(part, displacedPlayer);

    if (isNavy) part.scrimmageNavy.push(playerName);
    else part.scrimmageWhite.push(playerName);
    targetSlots[targetSlotIdx].playerName = playerName;
    markSessionDirty(true);
    return {
      expanded: false,
      nextFormation: isNavy ? part.scrimmageNavyFormation || '4-4-2 Flat' : part.scrimmageWhiteFormation || '4-4-2 Diamond',
      teamSizeLabel: targetSlots.length + 'v' + targetSlots.length,
      pos: targetSlots[targetSlotIdx].pos
    };
  }

  const res = expandAndAssignScrimmagePlayer({
    part,
    side: sideKey,
    playerName,
    dropCoords,
    rosterPlayers
  });
  markSessionDirty(true);
  return res
    ? {
        expanded: res.expanded,
        nextFormation: res.nextFormation,
        teamSizeLabel: res.teamSizeLabel,
        pos: res.slot.pos
      }
    : null;
}

export function bindScrimmageLineupMutators(
  container: HTMLElement,
  parts: Array<SessionPart & Record<string, any>>,
  isReadOnly: boolean,
  ctx: ScrimmageLineupActionContext
): void {
  const handleAddScrimmageGuest = (pIdx: number, rawInputVal: string) => {
    const part = parts[pIdx];
    if (!part) return;
    const parsed = parseSingleRosterEntry(rawInputVal);
    if (!parsed) return;
    if (!Array.isArray(part.scrimmageGuests)) part.scrimmageGuests = [];
    const pool = getScrimmagePoolPlayers(part, ctx.rosterPlayers);
    if (pool.some(p => p.name.toLowerCase() === parsed.name.toLowerCase())) {
      ctx.showToast(formatPlayerShortName(parsed.name) + ' is already on the scrimmage bench or field.');
      return;
    }
    part.scrimmageGuests.push({ id: 'guest_' + Date.now(), name: parsed.name, positions: parsed.positions || [] });
    ctx.markSessionDirty(true);
    ctx.renderSessionParts();
    ctx.showToast('Added temporary guest "' + formatPlayerShortName(parsed.name) + '" to scrimmage bench.');
  };

  container.querySelectorAll('.add-scrimmage-guest-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => {
      const pIdx = parseInt(node.getAttribute('data-part-idx') || '-1', 10);
      const inp = container.querySelector('.scrimmage-guest-input[data-part-idx="' + pIdx + '"]') as HTMLInputElement | null;
      if (inp) handleAddScrimmageGuest(pIdx, inp.value);
    };
  });

  container.querySelectorAll('.scrimmage-guest-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddScrimmageGuest(parseInt(inp.getAttribute('data-part-idx') || '-1', 10), inp.value);
      }
    };
  });

  container.querySelectorAll('.open-trial-player-modal-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => {
      const pIdx = parseInt(node.getAttribute('data-part-idx') || '-1', 10);
      if (typeof ctx.openTrialPlayerModal === 'function') ctx.openTrialPlayerModal(pIdx);
    };
  });

  container.querySelectorAll('.open-scrimmage-callup-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => {
      const pIdx = parseInt(node.getAttribute('data-part-idx') || '-1', 10);
      if (typeof ctx.openClubCallUpModal === 'function') ctx.openClubCallUpModal('scrimmage', pIdx);
    };
  });

  container.querySelectorAll('.promote-scrimmage-trial-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = e => {
      e.stopPropagation();
      const pIdx = parseInt(node.getAttribute('data-part-idx') || '-1', 10);
      const guestName = node.getAttribute('data-guest-name') || '';
      const part = parts[pIdx];
      if (!part || !guestName) return;
      const guestObj = (part.scrimmageGuests || []).find((g: Record<string, any>) => g && g.name === guestName);
      if (!guestObj) return;
      if (!ctx.rosterPlayers.some(rp => String(rp.name || '').trim().toLowerCase() === guestName.trim().toLowerCase())) {
        ctx.rosterPlayers.push({
          id: 'p_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          name: String(guestObj.name),
          positions: Array.isArray(guestObj.positions) ? [...guestObj.positions] : [],
          preferredFoot: String(guestObj.preferredFoot || ''),
          present: true,
          attendanceStatus: 'present',
          absenceReason: '',
          attendanceHistory: []
        });
        ctx.syncMasterRosterToGameDay();
      }
      part.scrimmageGuests = (part.scrimmageGuests || []).filter((g: Record<string, any>) => g.name !== guestName);
      ctx.markSessionDirty(true);
      ctx.persistCurrentTeamState();
      ctx.renderRoster();
      ctx.renderSessionParts();
      ctx.renderGameRoster();
      ctx.renderGamePitch();
      ctx.showToast('Promoted "' + formatPlayerShortName(guestName) + '" to ' + (ctx.activeTeamName || 'Team') + ' Master Roster!');
    };
  });

  container.querySelectorAll('.remove-scrimmage-guest-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = e => {
      e.stopPropagation();
      const pIdx = parseInt(node.getAttribute('data-part-idx') || '-1', 10);
      const guestName = node.getAttribute('data-guest-name') || '';
      const part = parts[pIdx];
      if (!part || !guestName) return;
      part.scrimmageGuests = (part.scrimmageGuests || []).filter((g: Record<string, any>) => g.name !== guestName);
      moveScrimmagePlayerToBench(part, guestName);
      if (ctx.getSelectedBenchPartIdx() === pIdx && ctx.getSelectedBenchPlayer() === guestName) {
        ctx.setSelectedBenchPlayer(null);
        ctx.setSelectedBenchPartIdx(-1);
      }
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Removed temporary player ' + formatPlayerShortName(guestName));
    };
  });

  container.querySelectorAll('.scrimmage-color-select').forEach(node => {
    const sel = node as HTMLSelectElement;
    sel.onchange = () => {
      const pIdx = parseInt(sel.dataset.partIdx || '-1', 10);
      const side = sel.dataset.side === 'white' ? 'white' : 'navy';
      const part = parts[pIdx];
      if (!part) return;
      if (side === 'navy') part.scrimmageNavyColor = sel.value;
      else part.scrimmageWhiteColor = sel.value;
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });

  container.querySelectorAll('.scrimmage-formation-select').forEach(node => {
    const sel = node as HTMLSelectElement;
    sel.onchange = () => {
      const pIdx = parseInt(sel.dataset.partIdx || '-1', 10);
      const side = sel.dataset.side;
      const part = parts[pIdx];
      if (!part) return;
      const nextForm = sel.value;
      if (side === 'navy') {
        part.scrimmageNavyFormation = nextForm;
        part.scrimmageNavySlots = buildDefaultScrimmageSlots(nextForm, 'navy', part.scrimmageNavy || [], part, ctx.rosterPlayers);
      } else {
        part.scrimmageWhiteFormation = nextForm;
        part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(nextForm, 'white', part.scrimmageWhite || [], part, ctx.rosterPlayers);
      }
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });

  if (isReadOnly) return;

  container.querySelectorAll('.scrim-quick-move-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => {
      const pIdx = parseInt(node.getAttribute('data-part-idx') || '-1', 10);
      const player = node.getAttribute('data-player') || '';
      const side = node.getAttribute('data-target-side') === 'white' ? 'white' : 'navy';
      const part = parts[pIdx];
      if (!part || !player) return;
      const res = assignScrimmagePlayerToTarget(part, side, player, null, ctx.rosterPlayers, ctx.markSessionDirty);
      ctx.renderSessionParts();
      if (res && res.expanded) {
        ctx.showToast(
          'Expanded ' +
            (side === 'navy' ? 'Navy' : 'White') +
            ' to ' +
            res.nextFormation +
            ' (' +
            res.teamSizeLabel +
            ') — placed ' +
            formatPlayerShortName(player) +
            ' at ' +
            getPositionFullLabel(res.pos)
        );
      }
    };
  });

  container.querySelectorAll('.scrim-to-bench-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => {
      const pIdx = parseInt(node.getAttribute('data-part-idx') || '-1', 10);
      const player = node.getAttribute('data-player') || '';
      const part = parts[pIdx];
      if (!part || !player) return;
      moveScrimmagePlayerToBench(part, player);
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });

  container.querySelectorAll('.auto-split-scrimmage-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.dataset.partIdx || '-1', 10);
      const part = parts[pIdx];
      if (!part) return;
      const poolPlayers = getScrimmagePoolPlayers(part, ctx.rosterPlayers);
      if (poolPlayers.length === 0) {
        ctx.showToast('Mark at least 2 players Present on Attendance or add temporary + Guest players first.');
        return;
      }
      const sortedByPrimaryPos = [...poolPlayers].sort((a, b) => {
        const posA = normalizePlayerPosToken((a.positions && a.positions[0]) || '') || 'ZZ';
        const posB = normalizePlayerPosToken((b.positions && b.positions[0]) || '') || 'ZZ';
        return posA.localeCompare(posB);
      });
      const navy: string[] = [];
      const white: string[] = [];
      sortedByPrimaryPos.forEach((pl, i) => {
        if (i % 2 === 0) navy.push(pl.name);
        else white.push(pl.name);
      });
      part.scrimmageNavy = navy;
      part.scrimmageWhite = white;
      part.scrimmageNavySlots = buildDefaultScrimmageSlots(part.scrimmageNavyFormation || '4-4-2 Flat', 'navy', navy, part, ctx.rosterPlayers);
      part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation || '4-4-2 Diamond', 'white', white, part, ctx.rosterPlayers);
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Auto-split players onto Navy (' + navy.length + ') & White (' + white.length + ')!');
    };
  });

  container.querySelectorAll('.clear-scrimmage-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.dataset.partIdx || '-1', 10);
      const part = parts[pIdx];
      if (!part) return;
      part.scrimmageNavy = [];
      part.scrimmageWhite = [];
      part.scrimmageNavySlots = buildDefaultScrimmageSlots(part.scrimmageNavyFormation || '4-4-2 Flat', 'navy', [], part, ctx.rosterPlayers);
      part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation || '4-4-2 Diamond', 'white', [], part, ctx.rosterPlayers);
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Cleared both fields back to bench.');
    };
  });

  container.querySelectorAll('.clear-scrimmage-side-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.dataset.partIdx || '-1', 10);
      const side = btn.dataset.side === 'white' ? 'white' : 'navy';
      const part = parts[pIdx];
      if (!part) return;
      if (side === 'navy') {
        part.scrimmageNavy = [];
        part.scrimmageNavySlots = buildDefaultScrimmageSlots(part.scrimmageNavyFormation || '4-4-2 Flat', 'navy', [], part, ctx.rosterPlayers);
      } else {
        part.scrimmageWhite = [];
        part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation || '4-4-2 Diamond', 'white', [], part, ctx.rosterPlayers);
      }
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Cleared ' + (side === 'navy' ? 'left field' : 'right field') + ' back to bench.');
    };
  });
}
