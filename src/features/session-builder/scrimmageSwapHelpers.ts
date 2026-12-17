import type { FormationSlot, PlayerRecord, SessionPart } from '../../shared/contracts.ts';
import {
  getPositionFullLabel,
  inferPositionFromPitchCoords,
  placeOrExpandPitchSlot,
  type PlaceOrExpandSlotResult
} from '../../shared/utils/pitchTacticalZones.ts';

export interface ScrimmagePitchSwapSelection {
  partIdx: number;
  side: 'navy' | 'white';
  slotIdx: number;
}

let activeScrimmageSwapSelection: ScrimmagePitchSwapSelection | null = null;

export function getSelectedScrimmagePitchSwap(): ScrimmagePitchSwapSelection | null {
  return activeScrimmageSwapSelection;
}

export function setSelectedScrimmagePitchSwap(sel: ScrimmagePitchSwapSelection | null): void {
  activeScrimmageSwapSelection = sel;
}

export function clearSelectedScrimmagePitchSwap(): void {
  activeScrimmageSwapSelection = null;
}

function getSideArrays(part: SessionPart & Record<string, any>, side: 'navy' | 'white') {
  if (!Array.isArray(part.scrimmageNavy)) part.scrimmageNavy = [];
  if (!Array.isArray(part.scrimmageWhite)) part.scrimmageWhite = [];
  if (!Array.isArray(part.scrimmageNavySlots)) part.scrimmageNavySlots = [];
  if (!Array.isArray(part.scrimmageWhiteSlots)) part.scrimmageWhiteSlots = [];
  return {
    list: side === 'navy' ? (part.scrimmageNavy as string[]) : (part.scrimmageWhite as string[]),
    slots: side === 'navy' ? (part.scrimmageNavySlots as FormationSlot[]) : (part.scrimmageWhiteSlots as FormationSlot[])
  };
}

export function syncScrimmageSideMembershipArrays(part: SessionPart & Record<string, any>): void {
  if (!part) return;
  const navySlots: FormationSlot[] = Array.isArray(part.scrimmageNavySlots) ? part.scrimmageNavySlots : [];
  const whiteSlots: FormationSlot[] = Array.isArray(part.scrimmageWhiteSlots) ? part.scrimmageWhiteSlots : [];
  const navyOnSlots = navySlots.map(s => s.playerName || '').filter(Boolean);
  const whiteOnSlots = whiteSlots.map(s => s.playerName || '').filter(Boolean);
  const prevNavyOnly = (Array.isArray(part.scrimmageNavy) ? part.scrimmageNavy : []).filter(
    (n: string) => n && !navyOnSlots.includes(n) && !whiteOnSlots.includes(n)
  );
  const prevWhiteOnly = (Array.isArray(part.scrimmageWhite) ? part.scrimmageWhite : []).filter(
    (n: string) => n && !whiteOnSlots.includes(n) && !navyOnSlots.includes(n)
  );
  part.scrimmageNavy = Array.from(new Set([...navyOnSlots, ...prevNavyOnly]));
  part.scrimmageWhite = Array.from(new Set([...whiteOnSlots, ...prevWhiteOnly]));
}

export function swapScrimmagePitchSlots(opts: {
  part: SessionPart & Record<string, any>;
  fromSide: 'navy' | 'white';
  fromSlotIdx: number;
  toSide: 'navy' | 'white';
  toSlotIdx: number;
}): { playerA: string; playerB: string; fromPos: string; toPos: string } | null {
  const { part, fromSide, fromSlotIdx, toSide, toSlotIdx } = opts;
  if (!part) return null;
  if (fromSide === toSide && fromSlotIdx === toSlotIdx) return null;

  const fromData = getSideArrays(part, fromSide);
  const toData = getSideArrays(part, toSide);
  const fromSlot = fromData.slots[fromSlotIdx];
  const toSlot = toData.slots[toSlotIdx];
  if (!fromSlot || !toSlot) return null;

  const playerA = (fromSlot.playerName || '').trim();
  const playerB = (toSlot.playerName || '').trim();
  if (!playerA && !playerB) return null;

  fromSlot.playerName = playerB;
  toSlot.playerName = playerA;
  syncScrimmageSideMembershipArrays(part);

  return {
    playerA,
    playerB,
    fromPos: fromSlot.pos,
    toPos: toSlot.pos
  };
}

export function moveScrimmageSlotToCoords(opts: {
  part: SessionPart & Record<string, any>;
  side: 'navy' | 'white';
  slotIdx: number;
  x: number;
  y: number;
}): { playerName: string; pos: string; label: string } | null {
  const { part, side, slotIdx, x, y } = opts;
  if (!part) return null;
  const { slots } = getSideArrays(part, side);
  const slot = slots[slotIdx];
  if (!slot) return null;
  const clampedX = Math.round(Math.max(8, Math.min(92, x)) * 10) / 10;
  const clampedY = Math.round(Math.max(6, Math.min(94, y)) * 10) / 10;
  const zone = inferPositionFromPitchCoords(clampedX, clampedY);
  slot.x = clampedX;
  slot.y = clampedY;
  slot.pos = zone.pos;
  return {
    playerName: slot.playerName || '',
    pos: zone.pos,
    label: zone.label
  };
}

export function expandAndAssignScrimmagePlayer(opts: {
  part: SessionPart & Record<string, any>;
  side: 'navy' | 'white';
  playerName: string;
  dropCoords?: { x: number; y: number } | null;
  rosterPlayers: PlayerRecord[];
}): PlaceOrExpandSlotResult | null {
  const { part, side, playerName, dropCoords, rosterPlayers } = opts;
  if (!part || !playerName) return null;
  const isNavy = side === 'navy';
  if (!Array.isArray(part.scrimmageNavy)) part.scrimmageNavy = [];
  if (!Array.isArray(part.scrimmageWhite)) part.scrimmageWhite = [];
  if (!Array.isArray(part.scrimmageNavySlots)) part.scrimmageNavySlots = [];
  if (!Array.isArray(part.scrimmageWhiteSlots)) part.scrimmageWhiteSlots = [];

  // Remove from both sides first so player is never duplicated across pitches
  part.scrimmageNavy = part.scrimmageNavy.filter((n: string) => n !== playerName);
  part.scrimmageWhite = part.scrimmageWhite.filter((n: string) => n !== playerName);
  part.scrimmageNavySlots.forEach((s: FormationSlot) => {
    if (s.playerName === playerName) s.playerName = '';
  });
  part.scrimmageWhiteSlots.forEach((s: FormationSlot) => {
    if (s.playerName === playerName) s.playerName = '';
  });

  if (isNavy) part.scrimmageNavy.push(playerName);
  else part.scrimmageWhite.push(playerName);

  const targetSlots: FormationSlot[] = isNavy ? part.scrimmageNavySlots : part.scrimmageWhiteSlots;
  const currentFormation = isNavy
    ? part.scrimmageNavyFormation || '4-4-2 Flat'
    : part.scrimmageWhiteFormation || '4-4-2 Diamond';

  const rosterEntry = (Array.isArray(rosterPlayers) ? rosterPlayers : []).find(
    p => p && String(p.name || '').toLowerCase() === playerName.toLowerCase()
  );
  const guestEntry = (Array.isArray(part.scrimmageGuests) ? part.scrimmageGuests : []).find(
    (g: Record<string, any>) => g && String(g.name || '').toLowerCase() === playerName.toLowerCase()
  );
  const playerPositions = (rosterEntry?.positions || guestEntry?.positions || []) as string[];

  const result = placeOrExpandPitchSlot({
    slots: targetSlots,
    playerName,
    dropCoords,
    playerPositions,
    currentFormation,
    sideIdPrefix: 'scrim_' + side
  });

  if (result.expanded) {
    if (isNavy) part.scrimmageNavyFormation = result.nextFormation;
    else part.scrimmageWhiteFormation = result.nextFormation;
  }
  return result;
}

import { formatPlayerShortName } from '../../shared/utils/text.ts';

export function formatSlotPositionToast(playerName: string, pos: string, shortNameFn: (n: string) => string): string {
  return 'Moved ' + shortNameFn(playerName) + ' to ' + getPositionFullLabel(pos) + ' (' + pos + ')';
}

export function getScrimmageSideSlots(part: SessionPart & Record<string, any>, side: string): FormationSlot[] {
  if (side === 'white') {
    if (!Array.isArray(part.scrimmageWhiteSlots)) part.scrimmageWhiteSlots = [];
    return part.scrimmageWhiteSlots;
  }
  if (!Array.isArray(part.scrimmageNavySlots)) part.scrimmageNavySlots = [];
  return part.scrimmageNavySlots;
}

export function movePlayerToBenchOnScrimmage(part: SessionPart & Record<string, any>, playerName: string): void {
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

export function assignPlayerToScrimmageSlotOrExpand(
  part: SessionPart & Record<string, any>,
  side: 'navy' | 'white',
  playerName: string,
  targetSlotIdx: number | null,
  rosterPlayers: PlayerRecord[],
  dropCoords?: { x: number; y: number } | null
) {
  if (!part || !playerName) return null;
  const isNavy = side === 'navy';
  if (!Array.isArray(part.scrimmageNavy)) part.scrimmageNavy = [];
  if (!Array.isArray(part.scrimmageWhite)) part.scrimmageWhite = [];
  const targetSlots = getScrimmageSideSlots(part, side);
  if (typeof targetSlotIdx === 'number' && targetSlots[targetSlotIdx]) {
    const displaced =
      targetSlots[targetSlotIdx].playerName && targetSlots[targetSlotIdx].playerName !== playerName
        ? targetSlots[targetSlotIdx].playerName!
        : '';
    movePlayerToBenchOnScrimmage(part, playerName);
    if (displaced) movePlayerToBenchOnScrimmage(part, displaced);
    if (isNavy) part.scrimmageNavy.push(playerName);
    else part.scrimmageWhite.push(playerName);
    targetSlots[targetSlotIdx].playerName = playerName;
    return {
      expanded: false,
      nextFormation: '',
      teamSizeLabel: '',
      pos: targetSlots[targetSlotIdx].pos,
      slot: targetSlots[targetSlotIdx]
    };
  }
  const res = expandAndAssignScrimmagePlayer({ part, side, playerName, dropCoords, rosterPlayers });
  return res ? { ...res, pos: res.slot.pos } : null;
}

export function parseScrimmageDragData(dt: DataTransfer | null): { meta: Record<string, any> | null; name: string } {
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

export function toastScrimmagePlacement(opts: {
  sideLabel: string;
  playerName: string;
  res: { expanded: boolean; nextFormation: string; teamSizeLabel: string; pos: string } | null | void;
  showToast: (msg: string) => void;
}): void {
  const short = formatPlayerShortName(opts.playerName);
  if (opts.res && opts.res.expanded) {
    opts.showToast(
      'Expanded ' +
        opts.sideLabel +
        ' to ' +
        opts.res.nextFormation +
        ' (' +
        opts.res.teamSizeLabel +
        ') — ' +
        short +
        ' at ' +
        getPositionFullLabel(opts.res.pos) +
        ' (' +
        opts.res.pos +
        ')'
    );
  } else if (opts.res) {
    opts.showToast('Placed ' + short + ' at ' + getPositionFullLabel(opts.res.pos) + ' (' + opts.res.pos + ')');
  } else {
    opts.showToast('Placed ' + short + ' on ' + opts.sideLabel);
  }
}
