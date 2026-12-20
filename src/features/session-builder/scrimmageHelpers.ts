import { FORMATIONS, SCRIMMAGE_PINNY_PALETTES, type PinnyPaletteOption } from '../../shared/constants.ts';
import type { FormationSlot, PlayerRecord } from '../../shared/contracts.ts';
import { assignPlayersToSlotsByPosition } from '../../shared/utils/evaluation.ts';
import {
  getPositionFullLabel,
  placeOrExpandPitchSlot,
  selectExpandedFormationForCount
} from '../../shared/utils/pitchTacticalZones.ts';
import { escapeHtml, formatPlayerFieldDisplayName } from '../../shared/utils/text.ts';
import { getSelectedScrimmagePitchSwap } from './scrimmageSwapHelpers.ts';

export interface ScrimmagePoolPlayer {
  name: string;
  nickname?: string;
  positions: string[];
  preferredFoot: string;
  isGuest: boolean;
  isTrial: boolean;
  isCallUp?: boolean;
  homeTeam?: string;
}

export function getScrimmagePoolPlayers(
  part: Record<string, any> | null | undefined,
  rosterPlayers: PlayerRecord[] = []
): ScrimmagePoolPlayer[] {
  const presentPlayers = (Array.isArray(rosterPlayers) ? rosterPlayers : []).filter(
    p => (p.attendanceStatus || (p.present ? 'present' : 'unexcused')) === 'present'
  );
  const guests: Array<Record<string, any>> =
    part && Array.isArray(part.scrimmageGuests) ? part.scrimmageGuests : [];
  const combined: ScrimmagePoolPlayer[] = presentPlayers.map(p => ({
    name: p.name,
    nickname: String(p.nickname || '').trim(),
    positions: p.positions || [],
    preferredFoot: p.preferredFoot || '',
    isGuest: false,
    isTrial: false
  }));
  guests.forEach(g => {
    if (g && g.name && !combined.some(c => c.name.toLowerCase() === String(g.name).toLowerCase())) {
      combined.push({
        name: String(g.name),
        positions: Array.isArray(g.positions) ? g.positions : [],
        preferredFoot: String(g.preferredFoot || ''),
        isGuest: true,
        isTrial: Boolean(g.isTrial),
        isCallUp: Boolean(g.isCallUp),
        homeTeam: String(g.homeTeam || '')
      });
    }
  });
  return combined;
}

export function buildDefaultScrimmageSlots(
  formationName: string,
  sideKey: string,
  assignedNames: string[],
  part: Record<string, any> | null | undefined,
  rosterPlayers: PlayerRecord[] = []
): FormationSlot[] {
  const names = Array.isArray(assignedNames) ? assignedNames.filter(Boolean) : [];
  const fallbackForm = sideKey === 'white' ? '4-4-2 Diamond' : '4-4-2 Flat';
  let form = FORMATIONS[formationName] ? formationName : fallbackForm;
  if (names.length > FORMATIONS[form].length) {
    const expanded = selectExpandedFormationForCount(names.length, FORMATIONS[form], form);
    if (FORMATIONS[expanded.formationName]) {
      form = expanded.formationName;
      if (part) {
        if (sideKey === 'navy') part.scrimmageNavyFormation = form;
        else part.scrimmageWhiteFormation = form;
      }
    }
  }
  const template = FORMATIONS[form];
  const slots: FormationSlot[] = template.map((slot, idx) => ({
    id: 'scrim_' + sideKey + '_' + idx,
    pos: slot.pos,
    x: slot.x,
    y: slot.y,
    playerName: ''
  }));
  if (names.length > 0) {
    const pool = getScrimmagePoolPlayers(part, rosterPlayers);
    const candidatePlayerObjs = names.map(name => {
      const found = pool.find(p => p.name === name);
      return found || { name, positions: [] };
    });
    assignPlayersToSlotsByPosition(slots, candidatePlayerObjs);
    const placedSet = new Set(slots.map(s => s.playerName).filter(Boolean));
    names.forEach(name => {
      if (!placedSet.has(name)) {
        const pObj = pool.find(p => p.name === name);
        placeOrExpandPitchSlot({
          slots,
          playerName: name,
          playerPositions: pObj?.positions || [],
          currentFormation: form,
          sideIdPrefix: 'scrim_' + sideKey
        });
      }
    });
  }
  return slots;
}

export function assignPlayerToMatchingScrimmageSlot(
  slots: FormationSlot[],
  playerName: string,
  part: Record<string, any> | null | undefined,
  rosterPlayers: PlayerRecord[] = [],
  sideKey: 'navy' | 'white' = 'navy',
  dropCoords?: { x: number; y: number } | null
): void {
  if (!Array.isArray(slots) || !playerName) return;
  const pool = getScrimmagePoolPlayers(part, rosterPlayers);
  const pObj = pool.find(p => p.name === playerName);
  const currentFormation = part
    ? (sideKey === 'navy' ? part.scrimmageNavyFormation : part.scrimmageWhiteFormation) || '4-4-2 Flat'
    : '4-4-2 Flat';
  const result = placeOrExpandPitchSlot({
    slots,
    playerName,
    dropCoords,
    playerPositions: pObj?.positions || [],
    currentFormation,
    sideIdPrefix: 'scrim_' + sideKey
  });
  if (result.expanded && part) {
    if (sideKey === 'navy') part.scrimmageNavyFormation = result.nextFormation;
    else part.scrimmageWhiteFormation = result.nextFormation;
  }
}

export function ensureScrimmagePartState(
  part: Record<string, any>,
  availableNamesSet: Set<string>,
  rosterPlayers: PlayerRecord[] = []
): void {
  if (!Array.isArray(part.scrimmageGuests)) part.scrimmageGuests = [];
  const rosterList = Array.isArray(rosterPlayers) ? rosterPlayers : [];
  const rosterStatusByLower = new Map<string, string>();
  rosterList.forEach(p => {
    if (!p || !p.name) return;
    const status = String(p.attendanceStatus || (p.present ? 'present' : 'unexcused'));
    rosterStatusByLower.set(String(p.name).trim().toLowerCase(), status);
  });
  const guestLowerSet = new Set(
    (part.scrimmageGuests as Array<Record<string, any>>)
      .map(g => String(g?.name || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const shouldKeepAssignedPlayer = (rawName: unknown): boolean => {
    const name = String(rawName || '').trim();
    if (!name) return false;
    if (availableNamesSet.has(name)) return true;
    if (rosterList.length === 0) return true;
    const lower = name.toLowerCase();
    if (guestLowerSet.has(lower)) return true;
    if (rosterStatusByLower.has(lower)) {
      return rosterStatusByLower.get(lower) === 'present';
    }
    return true;
  };

  part.scrimmageNavy = Array.from(
    new Set((Array.isArray(part.scrimmageNavy) ? part.scrimmageNavy : []).filter(shouldKeepAssignedPlayer))
  );
  part.scrimmageWhite = Array.from(
    new Set((Array.isArray(part.scrimmageWhite) ? part.scrimmageWhite : []).filter(shouldKeepAssignedPlayer))
  );

  if (!part.scrimmageNavyFormation || !FORMATIONS[part.scrimmageNavyFormation]) {
    part.scrimmageNavyFormation = '4-4-2 Flat';
  }
  if (!part.scrimmageWhiteFormation || !FORMATIONS[part.scrimmageWhiteFormation]) {
    part.scrimmageWhiteFormation = '4-4-2 Diamond';
  }
  if (!part.scrimmageNavyColor || !SCRIMMAGE_PINNY_PALETTES.some(p => p.key === part.scrimmageNavyColor)) {
    part.scrimmageNavyColor = 'navy';
  }
  if (!part.scrimmageWhiteColor || !SCRIMMAGE_PINNY_PALETTES.some(p => p.key === part.scrimmageWhiteColor)) {
    part.scrimmageWhiteColor = 'white';
  }

  if (!Array.isArray(part.scrimmageNavySlots) || part.scrimmageNavySlots.length === 0) {
    part.scrimmageNavySlots = buildDefaultScrimmageSlots(part.scrimmageNavyFormation, 'navy', part.scrimmageNavy, part, rosterPlayers);
  } else {
    part.scrimmageNavySlots.forEach((s: FormationSlot) => {
      if (s.playerName && !shouldKeepAssignedPlayer(s.playerName)) {
        s.playerName = '';
      } else if (s.playerName && !part.scrimmageNavy.includes(s.playerName) && !part.scrimmageWhite.includes(s.playerName)) {
        part.scrimmageNavy.push(s.playerName);
      }
    });
    const onNavyPitch = new Set(part.scrimmageNavySlots.map((s: FormationSlot) => s.playerName).filter(Boolean));
    part.scrimmageNavy.forEach((n: string) => {
      if (!onNavyPitch.has(n)) {
        assignPlayerToMatchingScrimmageSlot(part.scrimmageNavySlots, n, part, rosterPlayers, 'navy');
      }
    });
  }

  if (!Array.isArray(part.scrimmageWhiteSlots) || part.scrimmageWhiteSlots.length === 0) {
    part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation, 'white', part.scrimmageWhite, part, rosterPlayers);
  } else {
    part.scrimmageWhiteSlots.forEach((s: FormationSlot) => {
      if (s.playerName && !shouldKeepAssignedPlayer(s.playerName)) {
        s.playerName = '';
      } else if (s.playerName && !part.scrimmageWhite.includes(s.playerName) && !part.scrimmageNavy.includes(s.playerName)) {
        part.scrimmageWhite.push(s.playerName);
      }
    });
    const onWhitePitch = new Set(part.scrimmageWhiteSlots.map((s: FormationSlot) => s.playerName).filter(Boolean));
    part.scrimmageWhite.forEach((n: string) => {
      if (!onWhitePitch.has(n)) {
        assignPlayerToMatchingScrimmageSlot(part.scrimmageWhiteSlots, n, part, rosterPlayers, 'white');
      }
    });
  }
}

export function getScrimmagePinnyPalette(rawKey: unknown, defaultSide: 'navy' | 'white'): PinnyPaletteOption {
  const key = String(rawKey || defaultSide).trim().toLowerCase();
  const found = SCRIMMAGE_PINNY_PALETTES.find(p => p.key === key);
  if (found) return found;
  return SCRIMMAGE_PINNY_PALETTES.find(p => p.key === defaultSide) || SCRIMMAGE_PINNY_PALETTES[0];
}

export function normalizeScrimmageTitle(rawTitle: unknown): string {
  const t = String(rawTitle || '').trim();
  return !t || /^small[-\s]*sided\s+scrimmage$/i.test(t) ? 'Scrimmage' : t;
}

export function renderScrimmageSidePitchHtml(
  partIdx: number,
  sideKey: string,
  formationName: string,
  slots: FormationSlot[],
  poolPlayers: ScrimmagePoolPlayer[],
  isReadOnly = false,
  pinnyColor?: string
): string {
  const isNavy = sideKey === 'navy';
  const palette = getScrimmagePinnyPalette(pinnyColor, isNavy ? 'navy' : 'white');
  const playerByName = new Map<string, ScrimmagePoolPlayer>();
  (Array.isArray(poolPlayers) ? poolPlayers : []).forEach(p => {
    if (p && p.name) playerByName.set(p.name.toLowerCase(), p);
  });
  return (
    '<div class="scrimmage-pitch" data-part-idx="' + partIdx + '" data-side="' + sideKey + '">' +
      '<div class="pitch-border"></div>' +
      '<div class="pitch-halfway"></div>' +
      '<div class="pitch-center-circle"></div>' +
      '<div class="pitch-center-spot"></div>' +
      '<div class="pitch-box-top"></div>' +
      '<div class="pitch-six-top"></div>' +
      '<div class="pitch-goal-top"></div>' +
      '<div class="pitch-box-bottom"></div>' +
      '<div class="pitch-six-bottom"></div>' +
      '<div class="pitch-goal-bottom"></div>' +
      slots
        .map((tok, sIdx) => {
          const hasPlayer = Boolean(tok.playerName && tok.playerName.trim());
          const meta = hasPlayer ? playerByName.get(tok.playerName!.trim().toLowerCase()) : null;
          const isCallUpTok = Boolean(meta && meta.isCallUp);
          const isTrialTok = Boolean(meta && meta.isTrial && !isCallUpTok);
          const isGuestTok = Boolean(meta && meta.isGuest && !isTrialTok && !isCallUpTok);
          const selectedSwap = getSelectedScrimmagePitchSwap();
          const isSwapSelected = Boolean(
            !isReadOnly &&
              selectedSwap &&
              selectedSwap.partIdx === partIdx &&
              selectedSwap.side === sideKey &&
              selectedSwap.slotIdx === sIdx
          );
          const tokenClass = (hasPlayer ? palette.tokenClass : 'team-white open-slot-token') + (isSwapSelected ? ' is-swap-selected' : '');
          const emptyStyle = !hasPlayer ? 'opacity:0.86;border-style:dashed;' : '';
          const roStyle = isReadOnly ? 'cursor:default;' : '';
          const posFullLabel = getPositionFullLabel(tok.pos);
          const tokTitle = hasPlayer
            ? tok.playerName + ' — ' + posFullLabel + ' (' + tok.pos + ')'
            : 'Open ' + posFullLabel + ' (' + tok.pos + ')';
          return (
            '<div class="pitch-token scrimmage-pitch-token ' + tokenClass + '"' +
              (!isReadOnly && hasPlayer ? ' draggable="true"' : '') +
              ' data-part-idx="' + partIdx + '" data-side="' + sideKey + '" data-slot-idx="' + sIdx + '" data-player="' + escapeHtml(tok.playerName || '') + '"' +
              ' title="' + escapeHtml(tokTitle) + '"' +
              ' style="left:' + tok.x + '%;top:' + tok.y + '%;' + emptyStyle + roStyle + '">' +
              '<span style="opacity:0.78;font-size:0.62rem;margin-right:3px;">' + escapeHtml(tok.pos) + '</span>' +
              (hasPlayer ? escapeHtml(formatPlayerFieldDisplayName(tok.playerName, meta?.nickname)) : '<span style="font-style:italic;opacity:0.72;">Open</span>') +
              (isCallUpTok
                ? ' <span class="callup-badge" style="margin-left:3px;">CALL-UP</span>'
                : isTrialTok
                  ? ' <span class="trial-badge" style="margin-left:3px;">TRIAL</span>'
                  : isGuestTok
                    ? ' <span class="badge badge-amber" style="font-size:0.54rem;padding:0 4px;margin-left:3px;">GUEST</span>'
                    : '') +
            '</div>'
          );
        })
        .join('') +
    '</div>'
  );
}
