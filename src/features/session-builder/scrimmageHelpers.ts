import { FORMATIONS, SCRIMMAGE_PINNY_PALETTES, type PinnyPaletteOption } from '../../shared/constants.ts';
import type { FormationSlot, PlayerRecord } from '../../shared/contracts.ts';
import {
  assignPlayersToSlotsByPosition,
  doesPosMatchExactChannel,
  getSlotCanonicalRoleGroup,
  normalizePlayerPosToken
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';

export interface ScrimmagePoolPlayer {
  name: string;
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
  const fallbackForm = sideKey === 'white' ? '4-4-2 Diamond' : '4-4-2 Flat';
  const form = FORMATIONS[formationName] ? formationName : fallbackForm;
  const template = FORMATIONS[form];
  const slots: FormationSlot[] = template.map((slot, idx) => ({
    id: 'scrim_' + sideKey + '_' + idx,
    pos: slot.pos,
    x: slot.x,
    y: slot.y,
    playerName: ''
  }));
  const names = Array.isArray(assignedNames) ? assignedNames.filter(Boolean) : [];
  if (names.length > 0) {
    const pool = getScrimmagePoolPlayers(part, rosterPlayers);
    const candidatePlayerObjs = names.map(name => {
      const found = pool.find(p => p.name === name);
      return found || { name, positions: [] };
    });
    assignPlayersToSlotsByPosition(slots, candidatePlayerObjs);
  }
  return slots;
}

export function assignPlayerToMatchingScrimmageSlot(
  slots: FormationSlot[],
  playerName: string,
  part: Record<string, any> | null | undefined,
  rosterPlayers: PlayerRecord[] = []
): void {
  if (!Array.isArray(slots) || !playerName) return;
  const pool = getScrimmagePoolPlayers(part, rosterPlayers);
  const pObj = pool.find(p => p.name === playerName);
  const pTags = pObj && Array.isArray(pObj.positions) ? pObj.positions : [];
  const pGroups = pTags.map(normalizePlayerPosToken).filter(Boolean);
  const primaryTag = pTags[0] || '';
  const primaryGroup = pGroups[0] || '';

  const exactPrimaryOpen = primaryTag
    ? slots.find(s => !s.playerName && doesPosMatchExactChannel(primaryTag, s.pos))
    : null;
  if (exactPrimaryOpen) {
    exactPrimaryOpen.playerName = playerName;
    return;
  }

  const exactSecondaryOpen =
    pTags.length > 0 ? slots.find(s => !s.playerName && pTags.some(tag => doesPosMatchExactChannel(tag, s.pos))) : null;
  if (exactSecondaryOpen) {
    exactSecondaryOpen.playerName = playerName;
    return;
  }

  const primaryOpen = primaryGroup
    ? slots.find(s => !s.playerName && getSlotCanonicalRoleGroup(s.pos) === primaryGroup)
    : null;
  if (primaryOpen) {
    primaryOpen.playerName = playerName;
    return;
  }

  const secondaryOpen =
    pGroups.length > 0 ? slots.find(s => !s.playerName && pGroups.includes(getSlotCanonicalRoleGroup(s.pos))) : null;
  if (secondaryOpen) {
    secondaryOpen.playerName = playerName;
    return;
  }

  const anyOpen = slots.find(s => !s.playerName);
  if (anyOpen) anyOpen.playerName = playerName;
}

export function ensureScrimmagePartState(
  part: Record<string, any>,
  availableNamesSet: Set<string>,
  rosterPlayers: PlayerRecord[] = []
): void {
  if (!Array.isArray(part.scrimmageGuests)) part.scrimmageGuests = [];
  part.scrimmageNavy = (Array.isArray(part.scrimmageNavy) ? part.scrimmageNavy : []).filter(n => availableNamesSet.has(n));
  part.scrimmageWhite = (Array.isArray(part.scrimmageWhite) ? part.scrimmageWhite : []).filter(n => availableNamesSet.has(n));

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
      if (s.playerName && (!availableNamesSet.has(s.playerName) || !part.scrimmageNavy.includes(s.playerName))) {
        s.playerName = '';
      }
    });
    const onNavyPitch = new Set(part.scrimmageNavySlots.map((s: FormationSlot) => s.playerName).filter(Boolean));
    part.scrimmageNavy.forEach((n: string) => {
      if (!onNavyPitch.has(n)) {
        assignPlayerToMatchingScrimmageSlot(part.scrimmageNavySlots, n, part, rosterPlayers);
      }
    });
  }

  if (!Array.isArray(part.scrimmageWhiteSlots) || part.scrimmageWhiteSlots.length === 0) {
    part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation, 'white', part.scrimmageWhite, part, rosterPlayers);
  } else {
    part.scrimmageWhiteSlots.forEach((s: FormationSlot) => {
      if (s.playerName && (!availableNamesSet.has(s.playerName) || !part.scrimmageWhite.includes(s.playerName))) {
        s.playerName = '';
      }
    });
    const onWhitePitch = new Set(part.scrimmageWhiteSlots.map((s: FormationSlot) => s.playerName).filter(Boolean));
    part.scrimmageWhite.forEach((n: string) => {
      if (!onWhitePitch.has(n)) {
        assignPlayerToMatchingScrimmageSlot(part.scrimmageWhiteSlots, n, part, rosterPlayers);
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
          const tokenClass = hasPlayer ? palette.tokenClass : 'team-white open-slot-token';
          const emptyStyle = !hasPlayer ? 'opacity:0.86;border-style:dashed;' : '';
          const roStyle = isReadOnly ? 'cursor:default;' : '';
          return (
            '<div class="pitch-token scrimmage-pitch-token ' + tokenClass + '"' +
              (isReadOnly ? '' : ' draggable="true"') +
              ' data-part-idx="' + partIdx + '" data-side="' + sideKey + '" data-slot-idx="' + sIdx + '" data-player="' + escapeHtml(tok.playerName || '') + '"' +
              (hasPlayer ? ' title="' + escapeHtml(tok.playerName || '') + '"' : '') +
              ' style="left:' + tok.x + '%;top:' + tok.y + '%;' + emptyStyle + roStyle + '">' +
              '<span style="opacity:0.78;font-size:0.62rem;margin-right:3px;">' + escapeHtml(tok.pos) + '</span>' +
              (hasPlayer ? escapeHtml(formatPlayerShortName(tok.playerName)) : '<span style="font-style:italic;opacity:0.72;">Open</span>') +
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
