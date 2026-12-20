import { FORMATIONS } from '../constants.ts';
import type { FormationSlot } from '../contracts.ts';
import {
  doesPosMatchExactChannel,
  getSlotCanonicalRoleGroup,
  normalizePlayerPosToken
} from './evaluation.ts';

export interface PitchZoneInfo {
  pos: string;
  label: string;
}

const POSITION_FULL_LABELS: Record<string, string> = {
  GK: 'Goalkeeper',
  LB: 'Left Back',
  LCB: 'Left Center-Back',
  CB: 'Center-Back',
  RCB: 'Right Center-Back',
  RB: 'Right Back',
  WB: 'Wing-Back',
  LWB: 'Left Wing-Back',
  RWB: 'Right Wing-Back',
  CDM: 'Defensive Midfielder',
  LCM: 'Left Center Mid',
  CM: 'Center Mid',
  RCM: 'Right Center Mid',
  AM: 'Attacking Mid',
  LAM: 'Left Attacking Mid',
  RAM: 'Right Attacking Mid',
  LM: 'Left Midfielder',
  RM: 'Right Midfielder',
  CAM: 'Attacking Midfielder',
  LW: 'Left Wing',
  RW: 'Right Wing',
  LS: 'Left Striker',
  RS: 'Right Striker',
  ST: 'Striker'
};

export function getPositionFullLabel(pos: string | null | undefined): string {
  const key = String(pos || '').trim().toUpperCase();
  return POSITION_FULL_LABELS[key] || key || 'Position';
}

export function inferPositionFromPitchCoords(x: number, y: number): PitchZoneInfo {
  const clampedX = Math.max(0, Math.min(100, Number(x) || 50));
  const clampedY = Math.max(0, Math.min(100, Number(y) || 50));

  if (clampedY >= 85 && clampedX >= 28 && clampedX <= 72) {
    return { pos: 'GK', label: 'Goalkeeper' };
  }
  if (clampedY >= 67) {
    if (clampedX < 23) return { pos: 'LB', label: 'Left Back' };
    if (clampedX > 77) return { pos: 'RB', label: 'Right Back' };
    return { pos: 'CB', label: 'Center-Back' };
  }
  if (clampedY >= 57) {
    if (clampedX < 22) return { pos: 'LWB', label: 'Left Wing-Back' };
    if (clampedX > 78) return { pos: 'RWB', label: 'Right Wing-Back' };
    return { pos: 'CDM', label: 'Defensive Midfielder' };
  }
  if (clampedY >= 42) {
    if (clampedX < 22) return { pos: 'LM', label: 'Left Midfielder' };
    if (clampedX > 78) return { pos: 'RM', label: 'Right Midfielder' };
    return { pos: 'CM', label: 'Center Midfielder' };
  }
  if (clampedY >= 32) {
    if (clampedX < 24) return { pos: 'LW', label: 'Left Wing' };
    if (clampedX > 76) return { pos: 'RW', label: 'Right Wing' };
    return { pos: 'CAM', label: 'Attacking Midfielder' };
  }
  if (clampedX < 25) return { pos: 'LW', label: 'Left Wing' };
  if (clampedX > 75) return { pos: 'RW', label: 'Right Wing' };
  return { pos: 'ST', label: 'Striker' };
}

function measureBandCounts(slots: Array<{ pos?: string; x?: number; y?: number }>): {
  def: number;
  mid: number;
  fwd: number;
} {
  let def = 0;
  let mid = 0;
  let fwd = 0;
  slots.forEach(s => {
    const posUp = String(s.pos || '').trim().toUpperCase();
    const y = Number(s.y ?? 50);
    if (posUp === 'GK' || (y >= 85 && Number(s.x ?? 50) >= 28 && Number(s.x ?? 50) <= 72)) {
      return;
    }
    if (['LB', 'LCB', 'CB', 'RCB', 'RB', 'WB', 'LWB', 'RWB'].includes(posUp) || y >= 67) {
      def += 1;
    } else if (['LS', 'RS', 'ST', 'LW', 'RW'].includes(posUp) || y < 32) {
      fwd += 1;
    } else {
      mid += 1;
    }
  });
  return { def, mid, fwd };
}

export function selectExpandedFormationForCount(
  targetCount: number,
  slots: Array<{ pos?: string; x?: number; y?: number }>,
  currentFormation: string
): { formationName: string; teamSizeLabel: string } {
  const safeCount = Math.max(1, targetCount);
  const teamSizeLabel = safeCount + 'v' + safeCount;
  const currentLen = Array.isArray(FORMATIONS[currentFormation]) ? FORMATIONS[currentFormation].length : 0;
  if (currentLen === safeCount && FORMATIONS[currentFormation]) {
    return { formationName: currentFormation, teamSizeLabel };
  }

  const allEntries = Object.entries(FORMATIONS);
  const exactCountEntries = allEntries.filter(([, tmpl]) => tmpl.length === safeCount);
  if (exactCountEntries.length > 0) {
    const actualBands = measureBandCounts(slots);
    let bestName = exactCountEntries[0][0];
    let bestScore = Infinity;
    exactCountEntries.forEach(([name, tmpl]) => {
      const candBands = measureBandCounts(tmpl);
      const diff =
        Math.abs(candBands.def - actualBands.def) * 3 +
        Math.abs(candBands.mid - actualBands.mid) * 2 +
        Math.abs(candBands.fwd - actualBands.fwd) * 3;
      if (diff < bestScore) {
        bestScore = diff;
        bestName = name;
      }
    });
    return { formationName: bestName, teamSizeLabel };
  }

  // Fallback when count exceeds 11 or falls below 6: keep nearest valid preset.
  let fallbackName = FORMATIONS[currentFormation] ? currentFormation : '4-4-2 Flat';
  let bestDelta = Infinity;
  allEntries.forEach(([name, tmpl]) => {
    const delta = Math.abs(tmpl.length - safeCount);
    if (delta < bestDelta) {
      bestDelta = delta;
      fallbackName = name;
    }
  });
  return { formationName: fallbackName, teamSizeLabel };
}

function findSmartCoordsForOverflowSlot(
  slots: FormationSlot[],
  playerPositions: string[],
  currentFormation: string
): { x: number; y: number; pos: string } {
  const nextCount = slots.length + 1;
  const { formationName } = selectExpandedFormationForCount(nextCount, slots, currentFormation);
  const template = FORMATIONS[formationName] || FORMATIONS['4-4-2 Flat'] || [];
  const pTags = Array.isArray(playerPositions) ? playerPositions : [];
  const pGroups = pTags.map(normalizePlayerPosToken).filter(Boolean);

  let bestCand: { x: number; y: number; pos: string; score: number } | null = null;
  template.forEach(cand => {
    const minDist = slots.reduce((best, existing) => {
      const d = Math.hypot(Number(existing.x) - cand.x, Number(existing.y) - cand.y);
      return Math.min(best, d);
    }, Infinity);
    let posBonus = 0;
    if (pTags.some(tag => doesPosMatchExactChannel(tag, cand.pos))) posBonus = 30;
    else if (pGroups.includes(getSlotCanonicalRoleGroup(cand.pos))) posBonus = 15;
    const score = minDist + posBonus;
    if (!bestCand || score > bestCand.score) {
      bestCand = { x: cand.x, y: cand.y, pos: cand.pos, score };
    }
  });

  if (bestCand) {
    const chosen = bestCand as { x: number; y: number; pos: string; score: number };
    const inferred = inferPositionFromPitchCoords(chosen.x, chosen.y);
    return { x: chosen.x, y: chosen.y, pos: inferred.pos };
  }

  const fallbackPositions = [
    { x: 50, y: 36 },
    { x: 32, y: 46 },
    { x: 68, y: 46 },
    { x: 50, y: 24 },
    { x: 24, y: 28 },
    { x: 76, y: 28 }
  ];
  let bestSpot = { x: 50, y: 40 };
  let bestSpotDist = -1;
  fallbackPositions.forEach(pt => {
    const minDist = slots.reduce((best, s) => Math.min(best, Math.hypot(s.x - pt.x, s.y - pt.y)), Infinity);
    if (minDist > bestSpotDist) {
      bestSpotDist = minDist;
      bestSpot = pt;
    }
  });
  const inferred = inferPositionFromPitchCoords(bestSpot.x, bestSpot.y);
  return { x: bestSpot.x, y: bestSpot.y, pos: inferred.pos };
}

export interface PlaceOrExpandSlotResult {
  slot: FormationSlot;
  expanded: boolean;
  nextFormation: string;
  teamSizeLabel: string;
  zoneInfo: PitchZoneInfo;
}

export function placeOrExpandPitchSlot(opts: {
  slots: FormationSlot[];
  playerName: string;
  dropCoords?: { x: number; y: number } | null;
  playerPositions?: string[];
  currentFormation: string;
  sideIdPrefix: string;
}): PlaceOrExpandSlotResult {
  const { slots, playerName, dropCoords, playerPositions = [], currentFormation, sideIdPrefix } = opts;

  slots.forEach(s => {
    if (s.playerName === playerName) s.playerName = '';
  });

  const openSlots = slots.filter(s => !s.playerName || !String(s.playerName).trim());

  if (openSlots.length > 0) {
    let chosen: FormationSlot | null = null;
    if (dropCoords) {
      let minDist = Infinity;
      openSlots.forEach(s => {
        const d = Math.hypot(Number(s.x) - dropCoords.x, Number(s.y) - dropCoords.y);
        if (d < minDist) {
          minDist = d;
          chosen = s;
        }
      });
      if (chosen) {
        const zoneInfo = inferPositionFromPitchCoords(dropCoords.x, dropCoords.y);
        (chosen as FormationSlot).x = dropCoords.x;
        (chosen as FormationSlot).y = dropCoords.y;
        (chosen as FormationSlot).pos = zoneInfo.pos;
        (chosen as FormationSlot).playerName = playerName;
        return {
          slot: chosen,
          expanded: false,
          nextFormation: currentFormation,
          teamSizeLabel: slots.length + 'v' + slots.length,
          zoneInfo
        };
      }
    }

    const pTags = Array.isArray(playerPositions) ? playerPositions : [];
    const pGroups = pTags.map(normalizePlayerPosToken).filter(Boolean);
    const primaryTag = pTags[0] || '';
    const primaryGroup = pGroups[0] || '';

    chosen =
      (primaryTag ? openSlots.find(s => doesPosMatchExactChannel(primaryTag, s.pos)) : null) ||
      (pTags.length > 0 ? openSlots.find(s => pTags.some(t => doesPosMatchExactChannel(t, s.pos))) : null) ||
      (primaryGroup ? openSlots.find(s => getSlotCanonicalRoleGroup(s.pos) === primaryGroup) : null) ||
      (pGroups.length > 0 ? openSlots.find(s => pGroups.includes(getSlotCanonicalRoleGroup(s.pos))) : null) ||
      openSlots[0];

    chosen.playerName = playerName;
    const zoneInfo = { pos: chosen.pos, label: getPositionFullLabel(chosen.pos) };
    return {
      slot: chosen,
      expanded: false,
      nextFormation: currentFormation,
      teamSizeLabel: slots.length + 'v' + slots.length,
      zoneInfo
    };
  }

  // No open slot on the field: append a new slot and auto-expand the formation shape!
  const coords = dropCoords
    ? {
        x: Math.round(Math.max(8, Math.min(92, dropCoords.x)) * 10) / 10,
        y: Math.round(Math.max(6, Math.min(94, dropCoords.y)) * 10) / 10,
        pos: inferPositionFromPitchCoords(dropCoords.x, dropCoords.y).pos
      }
    : findSmartCoordsForOverflowSlot(slots, playerPositions, currentFormation);

  const zoneInfo = inferPositionFromPitchCoords(coords.x, coords.y);
  const newSlot: FormationSlot = {
    id: sideIdPrefix + '_' + Date.now().toString(36) + '_' + slots.length,
    pos: zoneInfo.pos,
    x: coords.x,
    y: coords.y,
    playerName
  };
  slots.push(newSlot);

  const { formationName, teamSizeLabel } = selectExpandedFormationForCount(slots.length, slots, currentFormation);
  return {
    slot: newSlot,
    expanded: true,
    nextFormation: formationName,
    teamSizeLabel,
    zoneInfo
  };
}
