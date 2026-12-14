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
  renderScrimmageDetailsTabHtml,
  renderScrimmageLineupTabHtml,
  setScrimmageActiveTab,
  setScrimmageFieldFocus,
  type ScrimmageFieldFocus,
  type ScrimmageSubTab
} from './scrimmageTabsUi.ts';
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
  const navyTitle = navyPalette.key === 'navy' ? 'Navy Bibs' : navyPalette.label;
  const whiteTitle = whitePalette.key === 'white' ? 'White / Pinnies' : whitePalette.label;

  const hasLineupTab = !isCardReadOnly || canSaveScrimmageOnly;
  const hasDetailsTab = !isCardReadOnly || hasScrimmageDetailsContent(part);
  const activeSubTab = getScrimmageActiveTab(part, idx, hasLineupTab, hasDetailsTab);
  const fieldFocus = getScrimmageFieldFocus(part, idx);
  const displayTitle = String(part.title || '').trim() ? normalizeScrimmageTitle(part.title) : getSessionPartTypeDisplayLabel(part.type);
  const durationVal = Number(part.duration || 15);

  const headerHtml =
    '<div class="part-header scrimmage-compact-header"' +
      (isCardReadOnly ? '' : ' draggable="true" data-part-idx="' + idx + '" title="Drag header to reorder"') + '>' +
      '<div class="scrimmage-compact-title-wrap">' +
        (!isCardReadOnly && partsCount > 1
          ? '<span class="part-drag-handle" data-part-idx="' + idx + '"><span class="part-drag-grip" aria-hidden="true">&#8942;&#8942;</span></span>'
          : '') +
        '<span class="scrimmage-compact-title">' + escapeHtml(displayTitle) + '</span>' +
        '<span class="scrimmage-compact-meta" aria-hidden="true">&middot;</span>' +
        '<span class="scrimmage-compact-meta">' + durationVal + ' min</span>' +
      '</div>' +
      '<div class="scrimmage-compact-actions">' +
        '<button type="button" class="btn btn-outline btn-sm open-large-scrimmage-btn" data-part-idx="' + idx + '" data-side="' + (fieldFocus === 'white' ? 'white' : 'navy') + '" title="Open Whole Screen tactical view">&#9974; Full Screen</button>' +
        (!isCardReadOnly
          ? '<button type="button" class="btn btn-danger btn-sm remove-part-btn no-clean-preview" data-part-idx="' + idx + '" aria-label="Remove scrimmage">&times;</button>'
          : '') +
      '</div>' +
    '</div>';

  const tabs: Array<{ key: ScrimmageSubTab; label: string }> = [{ key: 'fields', label: 'Fields' }];
  if (hasLineupTab) tabs.push({ key: 'lineup', label: 'Lineup' });
  if (hasDetailsTab) tabs.push({ key: 'details', label: isCardReadOnly ? 'Notes' : 'Details' });

  const tabsBarHtml =
    tabs.length > 1
      ? '<div class="scrimmage-tabs-bar no-clean-preview" role="tablist" aria-label="Scrimmage views">' +
          tabs
            .map(t => {
              const isAct = activeSubTab === t.key;
              return (
                '<button type="button" role="tab" aria-selected="' + (isAct ? 'true' : 'false') + '" ' +
                  'class="scrimmage-tab-btn' + (isAct ? ' active' : '') + '" ' +
                  'data-part-idx="' + idx + '" data-scrim-tab="' + t.key + '">' +
                  escapeHtml(t.label) +
                '</button>'
              );
            })
            .join('') +
        '</div>'
      : '';

  const fieldsHtml =
    '<div class="scrimmage-tab-panel' + (activeSubTab === 'fields' ? ' is-active' : '') + '" data-scrim-panel="fields">' +
      (activeBenchPick
        ? '<div class="scrimmage-bench-pick-banner no-clean-preview">' +
            '<span>Selected: <strong>' + escapeHtml(formatPlayerShortName(activeBenchPick)) + '</strong> &mdash; Tap a slot or spot on either field</span>' +
            '<button type="button" class="btn btn-outline btn-sm cancel-bench-select-btn">Cancel</button>' +
          '</div>'
        : '') +
      '<div class="scrimmage-mobile-focus-bar" role="group" aria-label="Team field switcher">' +
        '<button type="button" class="scrimmage-focus-btn' + (fieldFocus === 'navy' ? ' active' : '') + '" data-part-idx="' + idx + '" data-scrim-focus="navy">' + escapeHtml(navyPalette.shortLabel) + ' (' + navyList.length + ')</button>' +
        '<button type="button" class="scrimmage-focus-btn' + (fieldFocus === 'white' ? ' active' : '') + '" data-part-idx="' + idx + '" data-scrim-focus="white">' + escapeHtml(whitePalette.shortLabel) + ' (' + whiteList.length + ')</button>' +
      '</div>' +
      '<div class="scrimmage-fields-stage focus-' + fieldFocus + '">' +
        '<div class="scrimmage-side-box scrimmage-side-navy" style="border-top:3px solid ' + escapeHtml(navyPalette.accentColor) + ';">' +
          '<div class="scrimmage-side-header-slim">' +
            '<span class="scrimmage-side-title">' + escapeHtml(navyTitle) + '</span>' +
            '<span class="scrimmage-side-meta">' + escapeHtml(part.scrimmageNavyFormation || '4-4-2 Flat') + ' &middot; ' + navyList.length + '</span>' +
          '</div>' +
          renderScrimmageSidePitchHtml(idx, 'navy', part.scrimmageNavyFormation || '4-4-2 Flat', part.scrimmageNavySlots || [], poolPlayers, isReadOnly, navyPalette.key) +
        '</div>' +
        '<div class="scrimmage-side-box scrimmage-side-white" style="border-top:3px solid ' + escapeHtml(whitePalette.accentColor) + ';">' +
          '<div class="scrimmage-side-header-slim">' +
            '<span class="scrimmage-side-title">' + escapeHtml(whiteTitle) + '</span>' +
            '<span class="scrimmage-side-meta">' + escapeHtml(part.scrimmageWhiteFormation || '4-4-2 Diamond') + ' &middot; ' + whiteList.length + '</span>' +
          '</div>' +
          renderScrimmageSidePitchHtml(idx, 'white', part.scrimmageWhiteFormation || '4-4-2 Diamond', part.scrimmageWhiteSlots || [], poolPlayers, isReadOnly, whitePalette.key) +
        '</div>' +
      '</div>' +
    '</div>';

  const lineupHtml = hasLineupTab
    ? '<div class="scrimmage-tab-panel no-clean-preview' + (activeSubTab === 'lineup' ? ' is-active' : '') + '" data-scrim-panel="lineup">' +
        renderScrimmageLineupTabHtml({
          part, idx, isReadOnly, canSaveScrimmageOnly, navyList, whiteList,
          unassignedPool, poolPlayers, navyPalette, whitePalette, activeBenchPick
        }) +
      '</div>'
    : '';

  const detailsHtml = hasDetailsTab
    ? '<div class="scrimmage-tab-panel' + (activeSubTab === 'details' ? ' is-active' : '') + '" data-scrim-panel="details">' +
        renderScrimmageDetailsTabHtml({ part, idx, partsCount, isReadOnly: isCardReadOnly }) +
      '</div>'
    : '';

  return (
    '<div class="scrimmage-builder-panel is-tabbed-scrimmage">' +
      headerHtml + tabsBarHtml + fieldsHtml + lineupHtml + detailsHtml +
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
