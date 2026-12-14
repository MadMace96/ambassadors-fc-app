import { SCRIMMAGE_FORMATIONS, SCRIMMAGE_PINNY_PALETTES, type PinnyPaletteOption } from '../../shared/constants.ts';
import type { SessionPart } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { renderDrillExtraLinksHtml } from '../drills/curriculumAnalytics.ts';
import { renderBulletListHtml } from './bulletEditor.ts';
import { normalizeScrimmageTitle, type ScrimmagePoolPlayer } from './scrimmageHelpers.ts';

export type ScrimmageSubTab = 'fields' | 'lineup' | 'details';
export type ScrimmageFieldFocus = 'navy' | 'white';

const activeSubTabByPartKey = new Map<string, ScrimmageSubTab>();
const activeFieldFocusByPartKey = new Map<string, ScrimmageFieldFocus>();

export function getScrimmagePartUiKey(part: Record<string, any> | null | undefined, idx: number): string {
  const id = part && typeof part.id === 'string' && part.id.trim() ? part.id.trim() : '';
  return id || 'scrim_idx_' + idx;
}

export function getScrimmageActiveTab(
  part: Record<string, any> | null | undefined,
  idx: number,
  hasLineupTab: boolean,
  hasDetailsTab: boolean
): ScrimmageSubTab {
  const cur = activeSubTabByPartKey.get(getScrimmagePartUiKey(part, idx)) || 'fields';
  if (cur === 'lineup' && !hasLineupTab) return 'fields';
  if (cur === 'details' && !hasDetailsTab) return 'fields';
  return cur;
}

export function setScrimmageActiveTab(
  part: Record<string, any> | null | undefined,
  idx: number,
  tab: ScrimmageSubTab
): void {
  activeSubTabByPartKey.set(getScrimmagePartUiKey(part, idx), tab);
}

export function getScrimmageFieldFocus(part: Record<string, any> | null | undefined, idx: number): ScrimmageFieldFocus {
  return activeFieldFocusByPartKey.get(getScrimmagePartUiKey(part, idx)) === 'white' ? 'white' : 'navy';
}

export function setScrimmageFieldFocus(
  part: Record<string, any> | null | undefined,
  idx: number,
  focus: ScrimmageFieldFocus
): void {
  activeFieldFocusByPartKey.set(getScrimmagePartUiKey(part, idx), focus);
}

export function hasScrimmageDetailsContent(part: Record<string, any> | null | undefined): boolean {
  if (!part) return false;
  return Boolean(
    String(part.coachingPoints || '').trim() ||
      String(part.notes || '').trim() ||
      String(part.extraLinks || '').trim()
  );
}

function renderTeamSetupColumnHtml(opts: {
  idx: number;
  side: 'navy' | 'white';
  otherSideLabel: string;
  palette: PinnyPaletteOption;
  formation: string;
  playerNames: string[];
  poolByName: Map<string, ScrimmagePoolPlayer>;
  isReadOnly: boolean;
}): string {
  const { idx, side, otherSideLabel, palette, formation, playerNames, poolByName, isReadOnly } = opts;
  const teamLabel = palette.key === 'navy' ? 'Navy Bibs' : palette.key === 'white' ? 'White / Pinnies' : palette.label;

  return (
    '<div class="scrimmage-lineup-team-card" style="border-top:3px solid ' + escapeHtml(palette.accentColor) + ';">' +
      '<div class="scrimmage-lineup-team-hdr">' +
        '<span class="scrimmage-lineup-team-name">' + escapeHtml(teamLabel) + '</span>' +
        '<span class="scrimmage-lineup-count">' + playerNames.length + ' on field</span>' +
      '</div>' +
      (!isReadOnly
        ? '<div class="scrimmage-lineup-pickers">' +
            '<label class="scrimmage-picker-field">' +
              '<span>Color</span>' +
              '<select class="select scrimmage-color-select" data-part-idx="' + idx + '" data-side="' + side + '" aria-label="' + escapeHtml(teamLabel) + ' Color">' +
                SCRIMMAGE_PINNY_PALETTES.map(c => '<option value="' + escapeHtml(c.key) + '"' + (palette.key === c.key ? ' selected' : '') + '>' + escapeHtml(c.label) + '</option>').join('') +
              '</select>' +
            '</label>' +
            '<label class="scrimmage-picker-field">' +
              '<span>Shape</span>' +
              '<select class="select scrimmage-formation-select" data-part-idx="' + idx + '" data-side="' + side + '" aria-label="' + escapeHtml(teamLabel) + ' Formation">' +
                SCRIMMAGE_FORMATIONS.map(f => '<option value="' + escapeHtml(f) + '"' + (formation === f ? ' selected' : '') + '>' + escapeHtml(f) + '</option>').join('') +
              '</select>' +
            '</label>' +
          '</div>'
        : '<div class="scrimmage-muted-note">Formation: ' + escapeHtml(formation) + '</div>') +
      '<div class="scrimmage-lineup-roster-list">' +
        (playerNames.length === 0
          ? '<div class="scrimmage-empty-hint">No players assigned yet.</div>'
          : playerNames
              .map(name => {
                const meta = poolByName.get(name.toLowerCase());
                const pos = meta?.positions?.[0] || '';
                return (
                  '<div class="scrimmage-assigned-row">' +
                    '<span class="scrimmage-assigned-name">' +
                      escapeHtml(formatPlayerShortName(name)) +
                      (pos ? ' <span class="scrimmage-muted-inline">' + escapeHtml(pos) + '</span>' : '') +
                    '</span>' +
                    (!isReadOnly
                      ? '<div class="scrimmage-row-actions">' +
                          '<button type="button" class="btn btn-outline btn-sm scrim-quick-move-btn" data-part-idx="' + idx + '" data-player="' + escapeHtml(name) + '" data-target-side="' + (side === 'navy' ? 'white' : 'navy') + '" title="Move to ' + escapeHtml(otherSideLabel) + '">&rarr; ' + escapeHtml(otherSideLabel) + '</button>' +
                          '<button type="button" class="btn btn-outline btn-sm scrim-to-bench-btn" data-part-idx="' + idx + '" data-player="' + escapeHtml(name) + '" title="Send back to Bench">&times;</button>' +
                        '</div>'
                      : '') +
                  '</div>'
                );
              })
              .join('')) +
      '</div>' +
    '</div>'
  );
}

export function renderScrimmageLineupTabHtml(opts: {
  part: SessionPart & Record<string, any>;
  idx: number;
  isReadOnly: boolean;
  canSaveScrimmageOnly: boolean;
  navyList: string[];
  whiteList: string[];
  unassignedPool: ScrimmagePoolPlayer[];
  poolPlayers: ScrimmagePoolPlayer[];
  navyPalette: PinnyPaletteOption;
  whitePalette: PinnyPaletteOption;
  activeBenchPick: string;
}): string {
  const {
    part,
    idx,
    isReadOnly,
    canSaveScrimmageOnly,
    navyList,
    whiteList,
    unassignedPool,
    poolPlayers,
    navyPalette,
    whitePalette,
    activeBenchPick
  } = opts;

  const poolByName = new Map<string, ScrimmagePoolPlayer>();
  poolPlayers.forEach(p => {
    if (p?.name) poolByName.set(p.name.toLowerCase(), p);
  });

  const actionBarHtml = canSaveScrimmageOnly
    ? isReadOnly
      ? '<div class="scrimmage-lineup-toolbar">' +
          '<span class="scrimmage-muted-note">Lineup is locked in preview mode.</span>' +
          '<button type="button" class="btn btn-primary btn-sm toggle-scrimmage-edit-btn" data-part-idx="' + idx + '">&#9998; Rearrange Lineups</button>' +
        '</div>'
      : '<div class="scrimmage-lineup-toolbar">' +
          '<button type="button" class="btn btn-primary btn-sm auto-split-scrimmage-btn" data-part-idx="' + idx + '">Auto-Split &amp; Fill</button>' +
          '<button type="button" class="btn btn-outline btn-sm clear-scrimmage-btn" data-part-idx="' + idx + '">Clear to Bench</button>' +
          '<button type="button" class="btn btn-emerald btn-sm save-scrimmage-lineup-only-btn" data-part-idx="' + idx + '">&#10003; Save Lineup</button>' +
          '<button type="button" class="btn btn-outline btn-sm cancel-scrimmage-edit-btn" data-part-idx="' + idx + '">Done</button>' +
        '</div>'
    : !isReadOnly
      ? '<div class="scrimmage-lineup-toolbar">' +
          '<button type="button" class="btn btn-primary btn-sm auto-split-scrimmage-btn" data-part-idx="' + idx + '">Auto-Split &amp; Fill</button>' +
          '<button type="button" class="btn btn-outline btn-sm clear-scrimmage-btn" data-part-idx="' + idx + '">Clear to Bench</button>' +
        '</div>'
      : '';

  const benchCardsHtml =
    poolPlayers.length === 0
      ? '<div class="scrimmage-empty-hint">Mark players Present on the Attendance tab first.</div>'
      : unassignedPool.length === 0
        ? '<div class="scrimmage-empty-hint">All available players are assigned to a field.</div>'
        : unassignedPool
            .map(p => {
              const isPicked = activeBenchPick === p.name;
              const chipKindClass = p.isCallUp ? ' guest-chip' : p.isTrial ? ' trial-chip' : p.isGuest ? ' guest-chip' : '';
              const footShort = p.preferredFoot ? (p.preferredFoot === 'Two-Footed' ? '2F' : p.preferredFoot.charAt(0) + 'F') : '';
              const posShort = p.positions?.length ? p.positions[0] : '';
              const metaParts = [
                p.isCallUp ? 'Call-Up' : p.isTrial ? 'Trial' : p.isGuest ? 'Guest' : '',
                posShort,
                footShort
              ].filter(Boolean);
              return (
                '<div class="scrimmage-bench-row' + chipKindClass + (isPicked ? ' selected-bench-chip' : '') + '">' +
                  '<button type="button" class="scrimmage-bench-pick-btn" data-part-idx="' + idx + '" data-player="' + escapeHtml(p.name) + '" title="Tap to place on field">' +
                    '<span class="scrimmage-bench-player-name">' + escapeHtml(formatPlayerShortName(p.name)) + '</span>' +
                    (metaParts.length ? '<span class="scrimmage-muted-inline">' + escapeHtml(metaParts.join(' · ')) + '</span>' : '') +
                  '</button>' +
                  (!isReadOnly
                    ? '<div class="scrimmage-row-actions">' +
                        '<button type="button" class="btn btn-outline btn-sm scrim-quick-move-btn" data-part-idx="' + idx + '" data-player="' + escapeHtml(p.name) + '" data-target-side="navy">+ ' + escapeHtml(navyPalette.shortLabel) + '</button>' +
                        '<button type="button" class="btn btn-outline btn-sm scrim-quick-move-btn" data-part-idx="' + idx + '" data-player="' + escapeHtml(p.name) + '" data-target-side="white">+ ' + escapeHtml(whitePalette.shortLabel) + '</button>' +
                        (p.isGuest && !p.isCallUp ? '<button type="button" class="btn btn-emerald btn-sm promote-scrimmage-trial-btn" data-part-idx="' + idx + '" data-guest-name="' + escapeHtml(p.name) + '" title="Promote to permanent Team Master Roster">+ Roster</button>' : '') +
                        (p.isGuest ? '<button type="button" class="btn btn-outline btn-sm remove-scrimmage-guest-btn" data-part-idx="' + idx + '" data-guest-name="' + escapeHtml(p.name) + '" title="Remove temporary player">&times;</button>' : '') +
                      '</div>'
                    : '') +
                '</div>'
              );
            })
            .join('');

  return (
    '<div class="scrimmage-lineup-panel">' +
      actionBarHtml +
      '<div class="scrimmage-lineup-teams-grid">' +
        renderTeamSetupColumnHtml({
          idx,
          side: 'navy',
          otherSideLabel: whitePalette.shortLabel,
          palette: navyPalette,
          formation: part.scrimmageNavyFormation || '4-4-2 Flat',
          playerNames: navyList,
          poolByName,
          isReadOnly
        }) +
        renderTeamSetupColumnHtml({
          idx,
          side: 'white',
          otherSideLabel: navyPalette.shortLabel,
          palette: whitePalette,
          formation: part.scrimmageWhiteFormation || '4-4-2 Diamond',
          playerNames: whiteList,
          poolByName,
          isReadOnly
        }) +
      '</div>' +
      '<div class="scrimmage-lineup-bench-section">' +
        '<div class="scrimmage-lineup-team-hdr">' +
          '<span class="scrimmage-lineup-team-name">Bench &amp; Guests</span>' +
          '<span class="scrimmage-lineup-count">' + unassignedPool.length + ' / ' + poolPlayers.length + ' available</span>' +
        '</div>' +
        (!isReadOnly
          ? '<div class="scrimmage-bench-add-controls">' +
              '<div class="scrimmage-bench-modal-btns">' +
                '<button type="button" class="btn btn-primary btn-sm open-trial-player-modal-btn" data-part-idx="' + idx + '" style="background:#b45309;">+ Trial</button>' +
                '<button type="button" class="btn btn-outline btn-sm open-scrimmage-callup-btn" data-part-idx="' + idx + '">+ Call-Up</button>' +
              '</div>' +
              '<div class="scrimmage-guest-input-row">' +
                '<input type="text" class="input scrimmage-guest-input" data-part-idx="' + idx + '" placeholder="Quick guest (e.g. Coach Mason)">' +
                '<button type="button" class="btn btn-outline btn-sm add-scrimmage-guest-btn" data-part-idx="' + idx + '">+ Guest</button>' +
              '</div>' +
              '<div class="scrimmage-muted-note">Trial, guest &amp; call-up players stay in this session only. Tap a bench player to place directly on a field.</div>' +
            '</div>'
          : '') +
        '<div class="scrimmage-bench-list">' + benchCardsHtml + '</div>' +
      '</div>' +
    '</div>'
  );
}

export function renderScrimmageDetailsTabHtml(opts: {
  part: SessionPart & Record<string, any>;
  idx: number;
  partsCount: number;
  isReadOnly: boolean;
}): string {
  const { part, idx, partsCount, isReadOnly } = opts;
  const partExtraLinksHtml = renderDrillExtraLinksHtml(part.extraLinks || '');

  if (isReadOnly) {
    const cpReadonlyHtml = renderBulletListHtml(part.coachingPoints, { boxClass: 'readonly-bullet-box cp-accent' });
    const notesReadonlyHtml = renderBulletListHtml(part.notes, { boxClass: 'readonly-bullet-box' });
    return (
      '<div class="scrimmage-details-panel">' +
        (cpReadonlyHtml ? '<div><label class="label">Coaching Points</label>' + cpReadonlyHtml + '</div>' : '') +
        (notesReadonlyHtml ? '<div><label class="label">Setup &amp; Rules</label>' + notesReadonlyHtml + '</div>' : '') +
        partExtraLinksHtml +
        (!cpReadonlyHtml && !notesReadonlyHtml && !partExtraLinksHtml
          ? '<div class="scrimmage-empty-hint">No coaching points or rules added yet.</div>'
          : '') +
      '</div>'
    );
  }

  return (
    '<div class="scrimmage-details-panel">' +
      '<div class="scrimmage-details-meta-grid">' +
        '<div class="scrimmage-details-field-grow">' +
          '<label class="label" for="scrimTitle_' + idx + '">Block Title</label>' +
          '<input id="scrimTitle_' + idx + '" type="text" class="part-title-input" data-part-idx="' + idx + '" value="' + escapeHtml(part.title ? normalizeScrimmageTitle(part.title) : '') + '" placeholder="Scrimmage title">' +
        '</div>' +
        '<div>' +
          '<label class="label" for="scrimDur_' + idx + '">Duration</label>' +
          '<label class="duration-pill part-duration-full"><input id="scrimDur_' + idx + '" type="number" class="part-dur-input" data-part-idx="' + idx + '" value="' + (part.duration || 15) + '" min="1" max="120"> <span>min</span></label>' +
        '</div>' +
      '</div>' +
      '<div>' +
        '<label class="label">Coaching Points</label>' +
        '<div class="part-bullet-mount" data-part-idx="' + idx + '" data-field="coachingPoints"></div>' +
      '</div>' +
      '<div>' +
        '<label class="label">Setup &amp; Rules</label>' +
        '<div class="part-bullet-mount" data-part-idx="' + idx + '" data-field="notes"></div>' +
      '</div>' +
      partExtraLinksHtml +
      '<div class="scrimmage-details-footer-actions">' +
        (partsCount > 1
          ? '<span class="part-order-arrows">' +
              '<button type="button" class="btn btn-outline btn-sm part-move-shift-btn" data-part-idx="' + idx + '" data-part-dir="-1"' + (idx === 0 ? ' disabled' : '') + '>&lsaquo; Move Earlier</button>' +
              '<button type="button" class="btn btn-outline btn-sm part-move-shift-btn" data-part-idx="' + idx + '" data-part-dir="1"' + (idx === partsCount - 1 ? ' disabled' : '') + '>Move Later &rsaquo;</button>' +
            '</span>'
          : '<span></span>') +
        '<button type="button" class="btn btn-danger btn-sm remove-part-btn" data-part-idx="' + idx + '">Remove Scrimmage</button>' +
      '</div>' +
    '</div>'
  );
}
