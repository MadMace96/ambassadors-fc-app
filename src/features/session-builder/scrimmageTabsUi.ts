import { SCRIMMAGE_FORMATIONS, SCRIMMAGE_PINNY_PALETTES, type PinnyPaletteOption } from '../../shared/constants.ts';
import type { SessionPart } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { renderDrillExtraLinksHtml } from '../drills/curriculumAnalytics.ts';
import { renderBulletListHtml } from './bulletEditor.ts';
import { normalizeScrimmageTitle, type ScrimmagePoolPlayer } from './scrimmageHelpers.ts';

export type ScrimmageSubTab = 'fields' | 'details';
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
  _hasLineupTab: boolean,
  hasDetailsTab: boolean
): ScrimmageSubTab {
  const cur = activeSubTabByPartKey.get(getScrimmagePartUiKey(part, idx)) || 'fields';
  if (cur === 'details' && !hasDetailsTab) return 'fields';
  return cur === 'details' ? 'details' : 'fields';
}

export function setScrimmageActiveTab(
  part: Record<string, any> | null | undefined,
  idx: number,
  tab: ScrimmageSubTab
): void {
  activeSubTabByPartKey.set(getScrimmagePartUiKey(part, idx), tab === 'details' ? 'details' : 'fields');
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

export function renderScrimmageCardTeamPillHtml(opts: {
  idx: number;
  side: 'navy' | 'white';
  palette: PinnyPaletteOption;
  count: number;
  formation: string;
  isReadOnly: boolean;
}): string {
  const { idx, side, palette, count, formation, isReadOnly } = opts;
  const sideCls = side === 'navy' ? 'is-left-team' : 'is-right-team';
  if (isReadOnly) {
    return (
      '<div class="lf-hdr-team-slot ' + sideCls + '">' +
        '<div class="lf-hdr-team-pill is-readonly" style="--lf-team-accent:' + escapeHtml(palette.accentColor) + ';">' +
          '<span class="lf-hdr-team-swatch" aria-hidden="true"></span>' +
          '<span class="lf-hdr-team-name">' + escapeHtml(palette.shortLabel) + ' (' + count + ')</span>' +
          '<span class="lf-hdr-team-sep" aria-hidden="true">&middot;</span>' +
          '<span class="lf-hdr-team-form">' + escapeHtml(formation) + '</span>' +
        '</div>' +
      '</div>'
    );
  }
  return (
    '<div class="lf-hdr-team-slot ' + sideCls + '">' +
      '<div class="lf-hdr-team-pill is-editable" style="--lf-team-accent:' + escapeHtml(palette.accentColor) + ';">' +
        '<span class="lf-hdr-team-swatch" aria-hidden="true"></span>' +
        '<select class="lf-hdr-color-select scrimmage-color-select" data-part-idx="' + idx + '" data-side="' + side + '" aria-label="' + escapeHtml(palette.label) + ' Color">' +
          SCRIMMAGE_PINNY_PALETTES.map(c => '<option value="' + escapeHtml(c.key) + '"' + (palette.key === c.key ? ' selected' : '') + '>' + escapeHtml(c.shortLabel) + '</option>').join('') +
        '</select>' +
        '<span class="lf-hdr-team-count">(' + count + ')</span>' +
        '<select class="lf-hdr-formation-select scrimmage-formation-select" data-part-idx="' + idx + '" data-side="' + side + '" aria-label="' + escapeHtml(palette.label) + ' Formation">' +
          SCRIMMAGE_FORMATIONS.map(f => '<option value="' + escapeHtml(f) + '"' + (formation === f ? ' selected' : '') + '>' + escapeHtml(f) + '</option>').join('') +
        '</select>' +
        '<button type="button" class="lf-hdr-clear-btn clear-scrimmage-side-btn no-clean-preview" data-part-idx="' + idx + '" data-side="' + side + '" title="Clear ' + escapeHtml(palette.label) + ' back to bench">&times;</button>' +
      '</div>' +
    '</div>'
  );
}

export function renderScrimmageCenterLineupHtml(opts: {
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
  activeSwapLabel?: string;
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
    activeBenchPick,
    activeSwapLabel
  } = opts;

  const renderChip = (p: ScrimmagePoolPlayer) => {
    const isPicked = activeBenchPick === p.name;
    const chipKindClass = p.isCallUp ? ' guest-chip' : p.isTrial ? ' trial-chip' : p.isGuest ? ' guest-chip' : '';
    const footShort = p.preferredFoot ? (p.preferredFoot === 'Two-Footed' ? '2F' : p.preferredFoot.charAt(0) + 'F') : '';
    return (
      '<div class="scrimmage-bench-chip lf-bench-chip' + chipKindClass + (isPicked ? ' selected-bench-chip' : '') + '"' +
        (isReadOnly ? '' : ' draggable="true"') + ' data-part-idx="' + idx + '" data-player="' + escapeHtml(p.name) + '" title="' + escapeHtml(p.name) + '">' +
        '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml(formatPlayerShortName(p.name)) + '</span>' +
        '<div style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;">' +
          (p.isCallUp ? '<span class="callup-badge" title="' + escapeHtml(p.homeTeam || 'Club Call-Up') + '">CALL-UP</span>' : p.isTrial ? '<span class="trial-badge">TRIAL</span>' : p.isGuest ? '<span class="badge badge-amber" style="font-size:0.58rem;padding:1px 5px;">GUEST</span>' : '') +
          (footShort ? '<span style="font-size:0.6rem;font-weight:800;background:#e2e8f0;color:#334155;padding:1px 4px;border-radius:4px;">' + escapeHtml(footShort) + '</span>' : '') +
          (p.positions && p.positions.length ? '<span class="pos-pill">' + escapeHtml(p.positions[0]) + '</span>' : '') +
          (!isReadOnly && p.isGuest && !p.isCallUp ? '<button type="button" class="promote-scrimmage-trial-btn" data-part-idx="' + idx + '" data-guest-name="' + escapeHtml(p.name) + '" title="Promote to Master Roster" style="background:#059669;color:#ffffff;border:none;border-radius:5px;font-weight:800;font-size:0.6rem;cursor:pointer;padding:2px 5px;">+ Roster</button>' : '') +
          (!isReadOnly && p.isGuest ? '<button type="button" class="remove-scrimmage-guest-btn" data-part-idx="' + idx + '" data-guest-name="' + escapeHtml(p.name) + '" title="Remove from scrimmage" style="background:none;border:none;color:#b45309;font-weight:900;font-size:0.85rem;cursor:pointer;padding:0 2px;">&times;</button>' : '') +
        '</div>' +
      '</div>'
    );
  };

  const renderSideAssignedRows = (side: 'navy' | 'white') => {
    const list = side === 'navy' ? navyList : whiteList;
    const slots = (side === 'navy' ? part.scrimmageNavySlots : part.scrimmageWhiteSlots) || [];
    const pal = side === 'navy' ? navyPalette : whitePalette;
    const otherPal = side === 'navy' ? whitePalette : navyPalette;
    const otherSide: 'navy' | 'white' = side === 'navy' ? 'white' : 'navy';
    if (!list.length) {
      return '<div style="font-size:0.7rem;color:#94a3b8;padding:3px 0;">None assigned yet.</div>';
    }
    return list
      .map(name => {
        const slot = slots.find((s: Record<string, any>) => s && s.playerName === name);
        return (
          '<div class="lf-assigned-row">' +
            '<span class="sb-assigned-player-label" title="' + escapeHtml(name) + '">' +
              (slot && slot.pos ? '<span style="opacity:0.65;margin-right:3px;">' + escapeHtml(slot.pos) + '</span>' : '') +
              escapeHtml(formatPlayerShortName(name)) +
            '</span>' +
            (!isReadOnly
              ? '<div style="display:flex;gap:3px;flex-shrink:0;">' +
                  '<button type="button" class="btn btn-outline btn-sm scrim-quick-move-btn" data-part-idx="' + idx + '" data-player="' + escapeHtml(name) + '" data-target-side="' + otherSide + '" style="padding:1px 5px;font-size:0.62rem;" title="Move from ' + escapeHtml(pal.label) + ' to ' + escapeHtml(otherPal.label) + '">&harr; ' + escapeHtml(otherPal.shortLabel) + '</button>' +
                  '<button type="button" class="btn btn-outline btn-sm scrim-to-bench-btn" data-part-idx="' + idx + '" data-player="' + escapeHtml(name) + '" style="padding:1px 5px;font-size:0.62rem;" title="Return to Bench">Bench</button>' +
                '</div>'
              : '') +
          '</div>'
        );
      })
      .join('');
  };

  return (
    '<aside class="scrimmage-large-sidebar scrimmage-center-bench no-clean-preview" data-part-idx="' + idx + '">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;border-bottom:2px solid #cbd5e1;padding-bottom:5px;flex-shrink:0;">' +
        '<span class="lf-sidebar-heading" style="font-size:0.76rem;font-weight:900;text-transform:uppercase;color:#0A2647;">Bench / Roster</span>' +
        '<span class="badge badge-emerald">' + unassignedPool.length + ' / ' + poolPlayers.length + '</span>' +
      '</div>' +
      (!isReadOnly
        ? '<div class="lf-portrait-lineup-toolbar">' +
            '<button type="button" class="btn btn-primary btn-sm auto-split-scrimmage-btn" data-part-idx="' + idx + '">Auto-Split</button>' +
            '<button type="button" class="btn btn-outline btn-sm clear-scrimmage-btn" data-part-idx="' + idx + '">Clear Both</button>' +
            (canSaveScrimmageOnly
              ? '<button type="button" class="btn btn-emerald btn-sm save-scrimmage-lineup-only-btn" data-part-idx="' + idx + '" id="sbSaveLineupOnlyBtn_' + idx + '">&#10003; Save Lineup</button>'
              : '') +
          '</div>'
        : '') +
      (activeBenchPick
        ? '<div class="sb-inline-pick-banner">' +
            '<span>Picked: <strong>' + escapeHtml(formatPlayerShortName(activeBenchPick)) + '</strong> &mdash; tap either field</span>' +
            '<button type="button" class="btn btn-outline btn-sm cancel-bench-select-btn" style="padding:2px 6px;font-size:0.64rem;">Cancel</button>' +
          '</div>'
        : activeSwapLabel
          ? '<div class="sb-inline-pick-banner is-swap">' +
              '<span>Swapping: <strong>' + escapeHtml(activeSwapLabel) + '</strong></span>' +
              '<button type="button" class="btn btn-outline btn-sm cancel-swap-select-btn" style="padding:2px 6px;font-size:0.64rem;">Cancel</button>' +
            '</div>'
          : '') +
      (!isReadOnly
        ? '<div style="display:flex;flex-direction:column;gap:4px;flex-shrink:0;">' +
            '<div style="display:flex;gap:4px;">' +
              '<button type="button" class="btn btn-primary btn-sm open-trial-player-modal-btn" data-part-idx="' + idx + '" style="flex:1;font-size:0.69rem;padding:4px 6px;background:#b45309;">+ Trial</button>' +
              '<button type="button" class="btn btn-outline btn-sm open-scrimmage-callup-btn" data-part-idx="' + idx + '" style="flex:1;font-size:0.69rem;padding:4px 6px;border-color:#0369a1;color:#0369a1;">+ Call-Up</button>' +
            '</div>' +
            '<div style="display:flex;gap:4px;">' +
              '<input type="text" class="input scrimmage-guest-input" data-part-idx="' + idx + '" placeholder="Quick guest" style="padding:4px 7px;font-size:0.71rem;">' +
              '<button type="button" class="btn btn-outline btn-sm add-scrimmage-guest-btn" data-part-idx="' + idx + '" style="white-space:nowrap;padding:4px 7px;font-size:0.69rem;">+ Guest</button>' +
            '</div>' +
          '</div>'
        : '') +
      '<div class="lf-bench-chips-list">' +
        (poolPlayers.length === 0
          ? '<div style="font-size:0.72rem;color:#94a3b8;text-align:center;padding:12px 4px;">Mark players Present in Session Attendance.</div>'
          : unassignedPool.length === 0
            ? '<div style="font-size:0.71rem;color:#64748b;text-align:center;padding:10px 4px;border:1px dashed #cbd5e1;border-radius:8px;">All players on a field.</div>'
            : unassignedPool.map(renderChip).join('')) +
      '</div>' +
      '<div class="lf-assigned-sections">' +
        '<div>' +
          '<div class="lf-sidebar-heading" style="font-size:0.68rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:3px;">On ' + escapeHtml(navyPalette.label) + ' (' + navyList.length + ')</div>' +
          '<div style="display:flex;flex-direction:column;gap:3px;">' + renderSideAssignedRows('navy') + '</div>' +
        '</div>' +
        '<div>' +
          '<div class="lf-sidebar-heading" style="font-size:0.68rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:3px;">On ' + escapeHtml(whitePalette.label) + ' (' + whiteList.length + ')</div>' +
          '<div style="display:flex;flex-direction:column;gap:3px;">' + renderSideAssignedRows('white') + '</div>' +
        '</div>' +
      '</div>' +
    '</aside>'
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
