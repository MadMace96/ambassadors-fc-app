import { SCRIMMAGE_FORMATIONS, SCRIMMAGE_PINNY_PALETTES } from '../../shared/constants.ts';
import type { PlayerRecord, SessionPart } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { bindScrimmageDragDropEvents } from './scrimmageDragDrop.ts';
import {
  ensureScrimmagePartState,
  getScrimmagePinnyPalette,
  getScrimmagePoolPlayers,
  normalizeScrimmageTitle,
  renderScrimmageSidePitchHtml
} from './scrimmageHelpers.ts';
import {
  assignScrimmagePlayerToTarget,
  bindScrimmageLineupMutators,
  moveScrimmagePlayerToBench
} from './scrimmageLineupActions.ts';
import {
  getScrimmageActiveTab,
  getScrimmageFieldFocus,
  hasScrimmageDetailsContent,
  renderScrimmageCardTeamPillHtml,
  renderScrimmageCenterLineupHtml,
  renderScrimmageDetailsTabHtml,
  setScrimmageActiveTab,
  setScrimmageFieldFocus,
  type ScrimmageFieldFocus,
  type ScrimmageSubTab
} from './scrimmageTabsUi.ts';
import { getSelectedScrimmagePitchSwap } from './scrimmageSwapHelpers.ts';
import { getSessionPartTypeDisplayLabel } from './templates.ts';

export { assignScrimmagePlayerToTarget, moveScrimmagePlayerToBench };

export interface ScrimmageBoardContext {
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
  scrimmageEditUnlocked?: boolean;
  onToggleScrimmageEditMode?: (unlocked: boolean) => void;
  onSaveScrimmageLineupOnly?: () => void;
  openLargeScrimmageField?: (partIdx: number, side: 'navy' | 'white') => void;
  showToast: (msg: string) => void;
}

export function renderScrimmagePanelHtml(
  part: SessionPart & Record<string, any>,
  idx: number,
  isReadOnly: boolean,
  ctx: ScrimmageBoardContext,
  canSaveScrimmageOnly = false,
  isCardReadOnly = isReadOnly
): string {
  const partsCount = ctx.getCurrentSessionParts().length;
  const poolPlayers = getScrimmagePoolPlayers(part, ctx.rosterPlayers);
  const availableNamesSet = new Set(poolPlayers.map(p => p.name));
  ensureScrimmagePartState(part, availableNamesSet, ctx.rosterPlayers);

  const navyList = part.scrimmageNavy || [];
  const whiteList = part.scrimmageWhite || [];
  const assignedSet = new Set([...navyList, ...whiteList]);
  const unassignedPool = poolPlayers.filter(p => !assignedSet.has(p.name));
  const selectedPlayer = ctx.getSelectedBenchPlayer();
  const activeBenchPick =
    !isReadOnly &&
    ctx.getSelectedBenchPartIdx() === idx &&
    selectedPlayer &&
    unassignedPool.some(p => p.name === selectedPlayer)
      ? selectedPlayer
      : '';

  const navyPalette = getScrimmagePinnyPalette(part.scrimmageNavyColor, 'navy');
  const whitePalette = getScrimmagePinnyPalette(part.scrimmageWhiteColor, 'white');
  const navyTitle = navyPalette.label;
  const whiteTitle = whitePalette.label;
  const navyFormation = part.scrimmageNavyFormation || '4-4-2 Flat';
  const whiteFormation = part.scrimmageWhiteFormation || '4-4-2 Diamond';

  const isPreviewFieldsOnly = isCardReadOnly;
  const hasDetailsTab = !isPreviewFieldsOnly || hasScrimmageDetailsContent(part);
  const activeSubTab = isPreviewFieldsOnly ? 'fields' : getScrimmageActiveTab(part, idx, false, hasDetailsTab);
  const fieldFocus = getScrimmageFieldFocus(part, idx);
  const displayTitle = String(part.title || '').trim() ? normalizeScrimmageTitle(part.title) : getSessionPartTypeDisplayLabel(part.type);
  const durationVal = Number(part.duration || 15);

  const tabs: Array<{ key: ScrimmageSubTab; label: string }> = [{ key: 'fields', label: 'Fields' }];
  if (hasDetailsTab) tabs.push({ key: 'details', label: 'Notes' });

  const tabsBarHtml =
    !isPreviewFieldsOnly && tabs.length > 1
      ? '<div class="scrimmage-tabs-bar lf-portrait-tabs-bar no-clean-preview" role="tablist" aria-label="Scrimmage views">' +
          tabs
            .map(t => {
              const isAct = activeSubTab === t.key;
              return (
                '<button type="button" role="tab" aria-selected="' + (isAct ? 'true' : 'false') + '" ' +
                  'class="scrimmage-tab-btn lf-portrait-tab-btn' + (isAct ? ' active' : '') + '" ' +
                  'data-part-idx="' + idx + '" data-scrim-tab="' + t.key + '">' +
                  escapeHtml(t.label) +
                '</button>'
              );
            })
            .join('') +
        '</div>'
      : '';

  const leftPillHtml = !isPreviewFieldsOnly
    ? renderScrimmageCardTeamPillHtml({
        idx,
        side: 'navy',
        palette: navyPalette,
        count: navyList.length,
        formation: navyFormation,
        isReadOnly
      })
    : '';

  const rightPillHtml = !isPreviewFieldsOnly
    ? renderScrimmageCardTeamPillHtml({
        idx,
        side: 'white',
        palette: whitePalette,
        count: whiteList.length,
        formation: whiteFormation,
        isReadOnly
      })
    : '';

  const headerHtml =
    '<div class="part-header scrimmage-compact-header' + (!isPreviewFieldsOnly ? ' is-edit-unified-header' : '') + '">' +
      '<div class="scrimmage-compact-title-wrap">' +
        '<span class="scrimmage-compact-title">' + escapeHtml(displayTitle) + '</span>' +
        '<span class="scrimmage-compact-meta" aria-hidden="true">&middot;</span>' +
        '<span class="scrimmage-compact-meta">' + durationVal + ' min</span>' +
      '</div>' +
      leftPillHtml +
      tabsBarHtml +
      rightPillHtml +
      '<div class="scrimmage-compact-actions">' +
        '<button type="button" class="btn btn-outline btn-sm open-large-scrimmage-btn" data-part-idx="' + idx + '" data-side="' + (fieldFocus === 'white' ? 'white' : 'navy') + '" title="Open Whole Screen tactical view">&#9974; Full Screen</button>' +
        (!isCardReadOnly
          ? '<button type="button" class="btn btn-danger btn-sm remove-part-btn no-clean-preview" data-part-idx="' + idx + '" aria-label="Remove scrimmage">&times;</button>'
          : '') +
      '</div>' +
    '</div>';

  const selectedSwap = getSelectedScrimmagePitchSwap();
  const activeSwapSlot =
    !isReadOnly && selectedSwap && selectedSwap.partIdx === idx
      ? (selectedSwap.side === 'white' ? part.scrimmageWhiteSlots : part.scrimmageNavySlots)?.[selectedSwap.slotIdx]
      : null;
  const activeSwapLabel = activeSwapSlot
    ? formatPlayerShortName(activeSwapSlot.playerName || 'Open') + ' (' + activeSwapSlot.pos + ')'
    : '';

  const renderMobileSideHeader = (side: 'navy' | 'white') => {
    const pal = side === 'navy' ? navyPalette : whitePalette;
    const listLen = side === 'navy' ? navyList.length : whiteList.length;
    const form = side === 'navy' ? navyFormation : whiteFormation;
    if (isPreviewFieldsOnly || isReadOnly) {
      return (
        '<div class="scrimmage-side-header-slim">' +
          '<span class="scrimmage-side-title">' + escapeHtml(side === 'navy' ? navyTitle : whiteTitle) + '</span>' +
          '<span class="scrimmage-side-meta">' + escapeHtml(form) + ' &middot; ' + listLen + '</span>' +
        '</div>'
      );
    }
    return (
      '<div class="scrimmage-side-header-slim is-mobile-editable">' +
        '<span class="scrimmage-side-title">' + listLen + ' Players</span>' +
        '<div class="lf-side-pickers">' +
          '<div class="team-shape-picker lf-compact-picker">' +
            '<select class="scrimmage-color-select" data-part-idx="' + idx + '" data-side="' + side + '" aria-label="' + escapeHtml(pal.label) + ' Color">' +
              SCRIMMAGE_PINNY_PALETTES.map(c => '<option value="' + escapeHtml(c.key) + '"' + (pal.key === c.key ? ' selected' : '') + '>' + escapeHtml(c.shortLabel) + '</option>').join('') +
            '</select>' +
          '</div>' +
          '<div class="team-shape-picker lf-compact-picker">' +
            '<select class="scrimmage-formation-select" data-part-idx="' + idx + '" data-side="' + side + '" aria-label="' + escapeHtml(pal.label) + ' Formation">' +
              SCRIMMAGE_FORMATIONS.map(f => '<option value="' + escapeHtml(f) + '"' + (form === f ? ' selected' : '') + '>' + escapeHtml(f) + '</option>').join('') +
            '</select>' +
          '</div>' +
          '<button type="button" class="btn btn-outline btn-sm lf-clear-side-btn clear-scrimmage-side-btn" data-part-idx="' + idx + '" data-side="' + side + '">Clear</button>' +
        '</div>' +
      '</div>'
    );
  };

  const centerBenchHtml = !isPreviewFieldsOnly
    ? renderScrimmageCenterLineupHtml({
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
      })
    : '';

  const fieldsHtml =
    '<div class="scrimmage-tab-panel' + (activeSubTab === 'fields' ? ' is-active' : '') + '" data-scrim-panel="fields">' +
      (isPreviewFieldsOnly && activeBenchPick
        ? '<div class="scrimmage-bench-pick-banner no-clean-preview">' +
            '<span>Selected: <strong>' + escapeHtml(formatPlayerShortName(activeBenchPick)) + '</strong> &mdash; Tap a slot or spot on either field</span>' +
            '<button type="button" class="btn btn-outline btn-sm cancel-bench-select-btn">Cancel</button>' +
          '</div>'
        : isPreviewFieldsOnly && activeSwapLabel
          ? '<div class="scrimmage-bench-pick-banner scrimmage-swap-pick-banner no-print">' +
              '<span>Swapping: <strong>' + escapeHtml(activeSwapLabel) + '</strong> &mdash; Tap another player to swap or tap field to move</span>' +
              '<button type="button" class="btn btn-outline btn-sm cancel-swap-select-btn">Cancel</button>' +
            '</div>'
          : '') +
      '<div class="scrimmage-mobile-focus-bar" role="group" aria-label="Team field switcher">' +
        '<button type="button" class="scrimmage-focus-btn' + (fieldFocus === 'navy' ? ' active' : '') + '" data-part-idx="' + idx + '" data-scrim-focus="navy">' + escapeHtml(navyPalette.shortLabel) + ' (' + navyList.length + ')</button>' +
        '<button type="button" class="scrimmage-focus-btn' + (fieldFocus === 'white' ? ' active' : '') + '" data-part-idx="' + idx + '" data-scrim-focus="white">' + escapeHtml(whitePalette.shortLabel) + ' (' + whiteList.length + ')</button>' +
      '</div>' +
      '<div class="scrimmage-fields-stage' + (!isPreviewFieldsOnly ? ' has-center-bench' : '') + ' focus-' + fieldFocus + '">' +
        '<div class="scrimmage-side-box scrimmage-side-navy" style="border-top:3px solid ' + escapeHtml(navyPalette.accentColor) + ';">' +
          renderMobileSideHeader('navy') +
          renderScrimmageSidePitchHtml(idx, 'navy', navyFormation, part.scrimmageNavySlots || [], poolPlayers, isReadOnly, navyPalette.key) +
        '</div>' +
        centerBenchHtml +
        '<div class="scrimmage-side-box scrimmage-side-white" style="border-top:3px solid ' + escapeHtml(whitePalette.accentColor) + ';">' +
          renderMobileSideHeader('white') +
          renderScrimmageSidePitchHtml(idx, 'white', whiteFormation, part.scrimmageWhiteSlots || [], poolPlayers, isReadOnly, whitePalette.key) +
        '</div>' +
      '</div>' +
    '</div>';

  const detailsHtml = hasDetailsTab
    ? '<div class="scrimmage-tab-panel' + (activeSubTab === 'details' || isPreviewFieldsOnly ? ' is-active' : '') + '" data-scrim-panel="details">' +
        renderScrimmageDetailsTabHtml({ part, idx, partsCount, isReadOnly: isCardReadOnly }) +
      '</div>'
    : '';

  return (
    '<div class="scrimmage-builder-panel is-tabbed-scrimmage' + (!isPreviewFieldsOnly ? ' is-edit-unified-scrimmage' : '') + '">' +
      headerHtml + fieldsHtml + detailsHtml +
    '</div>'
  );
}

export function bindScrimmageBoardEvents(
  container: HTMLElement,
  isReadOnly: boolean,
  ctx: ScrimmageBoardContext
): void {
  const parts = ctx.getCurrentSessionParts();

  container.querySelectorAll('.scrimmage-tab-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const tab = btn.getAttribute('data-scrim-tab') as ScrimmageSubTab | null;
      const part = parts[pIdx];
      if (!part || !tab) return;
      setScrimmageActiveTab(part, pIdx, tab);
      ctx.renderSessionParts();
    };
  });

  container.querySelectorAll('.scrimmage-focus-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const focus: ScrimmageFieldFocus = btn.getAttribute('data-scrim-focus') === 'white' ? 'white' : 'navy';
      const part = parts[pIdx];
      if (!part) return;
      setScrimmageFieldFocus(part, pIdx, focus);
      ctx.renderSessionParts();
    };
  });

  container.querySelectorAll('.toggle-scrimmage-edit-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => ctx.onToggleScrimmageEditMode?.(true);
  });
  container.querySelectorAll('.cancel-scrimmage-edit-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => ctx.onToggleScrimmageEditMode?.(false);
  });
  container.querySelectorAll('.save-scrimmage-lineup-only-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => ctx.onSaveScrimmageLineupOnly?.();
  });

  container.querySelectorAll('.open-large-scrimmage-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = e => {
      e.stopPropagation();
      const pIdx = parseInt(node.getAttribute('data-part-idx') || '-1', 10);
      const side = (node.getAttribute('data-side') === 'white' ? 'white' : 'navy') as 'navy' | 'white';
      ctx.openLargeScrimmageField?.(pIdx, side);
    };
  });

  bindScrimmageLineupMutators(container, parts, isReadOnly, ctx);

  if (isReadOnly) {
    container.querySelectorAll('.scrimmage-pitch').forEach(node => {
      const pitchEl = node as HTMLElement;
      pitchEl.style.cursor = 'pointer';
      pitchEl.onclick = e => {
        const target = e.target as HTMLElement | null;
        if (target && target.closest('.scrimmage-pitch-token')) return;
        const pIdx = parseInt(pitchEl.getAttribute('data-part-idx') || '-1', 10);
        const side = (pitchEl.getAttribute('data-side') === 'white' ? 'white' : 'navy') as 'navy' | 'white';
        ctx.openLargeScrimmageField?.(pIdx, side);
      };
    });
    return;
  }

  container.querySelectorAll('.scrimmage-bench-pick-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => {
      const pIdx = parseInt(node.getAttribute('data-part-idx') || '-1', 10);
      const player = node.getAttribute('data-player') || '';
      const part = parts[pIdx];
      if (!part || !player) return;
      ctx.setSelectedBenchPlayer(player);
      ctx.setSelectedBenchPartIdx(pIdx);
      setScrimmageActiveTab(part, pIdx, 'fields');
      ctx.renderSessionParts();
    };
  });

  bindScrimmageDragDropEvents(container, ctx, {
    moveToBench: moveScrimmagePlayerToBench,
    assignToTarget: assignScrimmagePlayerToTarget
  });
}
