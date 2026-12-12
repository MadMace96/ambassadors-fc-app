import { FORMATIONS, SCRIMMAGE_FORMATIONS, SCRIMMAGE_PINNY_PALETTES } from '../../shared/constants.ts';
import type { FormationSlot, PlayerRecord, SessionPart } from '../../shared/contracts.ts';
import {
  assignPlayersToSlotsByPosition,
  doesPosMatchExactChannel,
  getSlotCanonicalRoleGroup,
  normalizePlayerPosToken,
  parseSingleRosterEntry
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { getEligibleGameDayPlayers } from '../gameday/pitchRenderer.ts';
import { assignPlayerToMatchingScrimmageSlot, buildDefaultScrimmageSlots, ensureScrimmagePartState, getScrimmagePinnyPalette, getScrimmagePoolPlayers, renderScrimmageSidePitchHtml } from './scrimmageHelpers.ts';

export type LargeFieldOpenOptions =
  | { mode: 'scrimmage'; partIdx: number; side: 'navy' | 'white' }
  | { mode: 'gameday' };

export interface LargeFieldModalContext {
  getActiveTeamName: () => string;
  getRosterPlayers: () => Array<PlayerRecord & Record<string, any>>;
  getCurrentSessionParts: () => Array<SessionPart & Record<string, any>>;
  getSelectedBenchPlayer: () => string | null;
  setSelectedBenchPlayer: (name: string | null) => void;
  getSelectedBenchPartIdx: () => number;
  setSelectedBenchPartIdx: (idx: number) => void;
  isScrimmageReadOnly: () => boolean;
  isScrimmageLineupSaveOnlyMode: () => boolean;
  onSaveScrimmageLineupOnly: () => Promise<void> | void;
  markSessionDirty: (dirty: boolean) => void;
  renderSessionParts: () => void;
  renderRoster: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  syncMasterRosterToGameDay: (opts?: Record<string, any>) => void;
  persistCurrentTeamState: (opts?: { immediate?: boolean }) => void | Promise<void>;
  openTrialPlayerModal: (partIdx: number) => void;
  openClubCallUpModal: (mode: string, partIdx: number) => void;
  getActiveHalf: () => number;
  setActiveHalf: (half: number) => void;
  getGameLineups: () => Record<number, Array<Record<string, any>>>;
  getGameRosterPlayers: () => Array<Record<string, any>>;
  getIncludeTrainOnlyInGame?: () => boolean;
  getOpponentFormation: () => string;
  getShowOpponentOverlay: () => boolean;
  setShowOpponentOverlay: (show: boolean) => void;
  markGameDirty: (dirty: boolean) => void;
  openCustomPromptModal: (title: string, msg: string, defVal: string, onConfirm: (val: string) => void) => void;
  showToast: (msg: string) => void;
}

const GAME_FORMATION_GROUPS = [
  {
    label: 'Indoor & Small-Sided Formations',
    items: [
      { value: '4-2-2', label: '4-2-2 (9v9 Indoor)' },
      { value: '3-4-1', label: '3-4-1 (9v9 Indoor)' },
      { value: '3-2-1', label: '3-2-1 (7v7)' },
      { value: '2-3-1', label: '2-3-1 (7v7)' },
      { value: '2-2-1', label: '2-2-1 (6v6)' }
    ]
  },
  {
    label: 'Outdoor 11v11 Formations',
    items: [
      { value: '4-4-2 Flat', label: '4-4-2 Flat (11v11)' },
      { value: '4-4-2 Diamond', label: '4-4-2 Diamond (11v11)' },
      { value: '4-3-3', label: '4-3-3 (11v11)' },
      { value: '4-1-2-3', label: '4-1-2-3 (11v11)' },
      { value: '3-5-2', label: '3-5-2 (11v11)' },
      { value: '3-4-3', label: '3-4-3 (11v11)' }
    ]
  }
];

function movePlayerToBenchLocal(part: SessionPart & Record<string, any>, playerName: string): void {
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

function assignPlayerToScrimmageSideLocal(
  part: SessionPart & Record<string, any>,
  side: 'navy' | 'white',
  playerName: string,
  targetSlotIdx: number | null,
  rosterPlayers: PlayerRecord[]
): void {
  if (!part || !playerName) return;
  const isNavy = side === 'navy';
  if (!Array.isArray(part.scrimmageNavy)) part.scrimmageNavy = [];
  if (!Array.isArray(part.scrimmageWhite)) part.scrimmageWhite = [];
  if (!Array.isArray(part.scrimmageNavySlots)) part.scrimmageNavySlots = [];
  if (!Array.isArray(part.scrimmageWhiteSlots)) part.scrimmageWhiteSlots = [];
  const targetSlots: FormationSlot[] = isNavy ? part.scrimmageNavySlots : part.scrimmageWhiteSlots;
  const displaced =
    typeof targetSlotIdx === 'number' &&
    targetSlots[targetSlotIdx] &&
    targetSlots[targetSlotIdx].playerName &&
    targetSlots[targetSlotIdx].playerName !== playerName
      ? targetSlots[targetSlotIdx].playerName!
      : '';

  movePlayerToBenchLocal(part, playerName);
  if (displaced) movePlayerToBenchLocal(part, displaced);

  if (isNavy) part.scrimmageNavy.push(playerName);
  else part.scrimmageWhite.push(playerName);

  if (typeof targetSlotIdx === 'number' && targetSlots[targetSlotIdx]) {
    targetSlots[targetSlotIdx].playerName = playerName;
  } else {
    assignPlayerToMatchingScrimmageSlot(targetSlots, playerName, part, rosterPlayers);
  }
}

export function createLargeFieldModalController(ctx: LargeFieldModalContext) {
  let activeState: LargeFieldOpenOptions | null = null;
  let controlsBound = false;
  let isInternalRender = false;

  const getModalEl = () => document.getElementById('scrimmageLargeFieldModal');

  const isOpen = (): boolean => Boolean(getModalEl()?.classList.contains('open') && activeState);

  function syncFullbleedClasses(active: boolean): void {
    const modal = getModalEl();
    const box = modal ? (modal.querySelector('.scrimmage-large-modal-box') as HTMLElement | null) : null;
    if (box) box.classList.toggle('is-fullbleed', active);
    document.body.classList.toggle('large-field-fullbleed', active);
  }

  function closeLargeFieldModal(): void {
    syncFullbleedClasses(false);
    ctx.setSelectedBenchPlayer(null);
    ctx.setSelectedBenchPartIdx(-1);
    const modal = getModalEl();
    if (modal) modal.classList.remove('open');
    const prevMode = activeState?.mode;
    activeState = null;
    if (prevMode === 'scrimmage') ctx.renderSessionParts();
    else if (prevMode === 'gameday') ctx.renderGamePitch();
  }

  function bindStaticControlsOnce(): void {
    if (controlsBound) return;
    controlsBound = true;
    const modal = getModalEl();
    const closeBtn = document.getElementById('closeLargeFieldModalBtn');
    const doneBtn = document.getElementById('doneLargeFieldModalBtn');
    if (closeBtn) closeBtn.onclick = closeLargeFieldModal;
    if (doneBtn) doneBtn.onclick = closeLargeFieldModal;
    if (modal) {
      modal.addEventListener('click', e => {
        if (e.target === modal) closeLargeFieldModal();
      });
    }
  }

  function syncUnderlyingBoard(): void {
    if (!activeState) return;
    isInternalRender = true;
    try {
      if (activeState.mode === 'scrimmage') ctx.renderSessionParts();
      else ctx.renderGamePitch();
    } finally {
      isInternalRender = false;
    }
  }

  function renderScrimmageModal(opts: { mode: 'scrimmage'; partIdx: number; side: 'navy' | 'white' }): void {
    const parts = ctx.getCurrentSessionParts();
    const part = parts[opts.partIdx];
    if (!part) {
      closeLargeFieldModal();
      return;
    }
    const isReadOnly = ctx.isScrimmageReadOnly();
    const isSaveOnly = ctx.isScrimmageLineupSaveOnlyMode();
    const rosterPlayers = ctx.getRosterPlayers();
    const poolPlayers = getScrimmagePoolPlayers(part, rosterPlayers);
    const availableNamesSet = new Set(poolPlayers.map(p => p.name));
    ensureScrimmagePartState(part, availableNamesSet, rosterPlayers);

    const navyPalette = getScrimmagePinnyPalette(part.scrimmageNavyColor, 'navy');
    const whitePalette = getScrimmagePinnyPalette(part.scrimmageWhiteColor, 'white');
    const navyList: string[] = part.scrimmageNavy || [];
    const whiteList: string[] = part.scrimmageWhite || [];
    const navyFormation = part.scrimmageNavyFormation || '4-2-2';
    const whiteFormation = part.scrimmageWhiteFormation || '4-2-2';
    const navySlots: FormationSlot[] = part.scrimmageNavySlots || [];
    const whiteSlots: FormationSlot[] = part.scrimmageWhiteSlots || [];

    const assignedSet = new Set([...navyList, ...whiteList]);
    const unassignedPool = poolPlayers.filter(p => !assignedSet.has(p.name));
    const selectedPlayer = ctx.getSelectedBenchPlayer();
    const activeBenchPick =
      !isReadOnly &&
      ctx.getSelectedBenchPartIdx() === opts.partIdx &&
      selectedPlayer &&
      unassignedPool.some(p => p.name === selectedPlayer)
        ? selectedPlayer
        : '';

    const modalBodyEl = document.getElementById('largeFieldModalBody');
    const modeBadge = document.getElementById('largeFieldModalModeBadge');
    const titleEl = document.getElementById('largeFieldModalTitle');
    const sideTabsEl = document.getElementById('largeFieldSideTabs');
    const toolbarEl = document.getElementById('largeFieldToolbarControls');
    const pitchStageLeft = document.getElementById('largeFieldPitchStage');
    const sidebarEl = document.getElementById('largeFieldSidebar');
    const pitchStageRight = document.getElementById('largeFieldPitchStageRight');
    const footerStatus = document.getElementById('largeFieldFooterStatus');

    const boxEl = getModalEl()?.querySelector('.scrimmage-large-modal-box') as HTMLElement | null;
    if (boxEl) boxEl.classList.remove('is-gameday-mode');
    const railEl = document.getElementById('largeFieldGameActionsRail');
    if (railEl) { railEl.style.display = 'none'; railEl.innerHTML = ''; }
    if (modalBodyEl) {
      modalBodyEl.className = 'scrimmage-large-body is-dual-scrimmage';
    }
    if (modeBadge) {
      modeBadge.textContent = isReadOnly ? 'SCRIMMAGE (VIEW ONLY)' : 'SCRIMMAGE EDITOR';
      modeBadge.className = 'badge badge-navy';
    }
    if (titleEl) {
      titleEl.textContent = part.title || 'Small-Sided Scrimmage';
    }

    if (sideTabsEl) {
      const isNavyPortrait = opts.side !== 'white';
      sideTabsEl.innerHTML =
        '<button type="button" class="btn btn-sm ' + (isNavyPortrait ? 'btn-primary' : 'btn-outline') + '" id="lfSwitchNavyBtn">' + escapeHtml(navyPalette.label) + ' (' + navyList.length + ')</button>' +
        '<button type="button" class="btn btn-sm ' + (!isNavyPortrait ? 'btn-primary' : 'btn-outline') + '" id="lfSwitchWhiteBtn">' + escapeHtml(whitePalette.label) + ' (' + whiteList.length + ')</button>';
      const navyBtn = document.getElementById('lfSwitchNavyBtn');
      const whiteBtn = document.getElementById('lfSwitchWhiteBtn');
      if (navyBtn) {
        navyBtn.onclick = () => {
          activeState = { mode: 'scrimmage', partIdx: opts.partIdx, side: 'navy' };
          render();
        };
      }
      if (whiteBtn) {
        whiteBtn.onclick = () => {
          activeState = { mode: 'scrimmage', partIdx: opts.partIdx, side: 'white' };
          render();
        };
      }
    }

    if (toolbarEl) {
      toolbarEl.innerHTML = isReadOnly
        ? '<span class="badge badge-navy">' + escapeHtml(navyPalette.shortLabel) + ' (' + navyList.length + ') vs ' + escapeHtml(whitePalette.shortLabel) + ' (' + whiteList.length + ')</span>'
        : '<button type="button" class="btn btn-primary btn-sm" id="lfAutoSplitBtn">Auto-Split Fields</button>' +
          '<button type="button" class="btn btn-outline btn-sm" id="lfClearBothBtn">Clear Both</button>' +
          (isSaveOnly
            ? '<button type="button" class="btn btn-emerald btn-sm" id="lfSaveLineupOnlyBtn">&#10003; Save Lineup</button>'
            : '');

      const autoBtn = document.getElementById('lfAutoSplitBtn');
      if (autoBtn) {
        autoBtn.onclick = () => {
          if (poolPlayers.length === 0) {
            ctx.showToast('Mark at least 2 players Present or add temporary + Guest players first.');
            return;
          }
          const sorted = [...poolPlayers].sort((a, b) => {
            const posA = normalizePlayerPosToken((a.positions && a.positions[0]) || '') || 'ZZ';
            const posB = normalizePlayerPosToken((b.positions && b.positions[0]) || '') || 'ZZ';
            return posA.localeCompare(posB);
          });
          const nList: string[] = [];
          const wList: string[] = [];
          sorted.forEach((pl, i) => {
            if (i % 2 === 0) nList.push(pl.name);
            else wList.push(pl.name);
          });
          part.scrimmageNavy = nList;
          part.scrimmageWhite = wList;
          part.scrimmageNavySlots = buildDefaultScrimmageSlots(part.scrimmageNavyFormation || '4-2-2', 'navy', nList, part, rosterPlayers);
          part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation || '4-2-2', 'white', wList, part, rosterPlayers);
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
          ctx.showToast('Auto-split players onto ' + navyPalette.label + ' (' + nList.length + ') & ' + whitePalette.label + ' (' + wList.length + ')!');
        };
      }
      const clrBothBtn = document.getElementById('lfClearBothBtn');
      if (clrBothBtn) {
        clrBothBtn.onclick = () => {
          part.scrimmageNavy = [];
          part.scrimmageWhite = [];
          part.scrimmageNavySlots = buildDefaultScrimmageSlots(part.scrimmageNavyFormation || '4-2-2', 'navy', [], part, rosterPlayers);
          part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation || '4-2-2', 'white', [], part, rosterPlayers);
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
          ctx.showToast('Cleared both fields back to bench.');
        };
      }
      const saveOnlyBtn = document.getElementById('lfSaveLineupOnlyBtn');
      if (saveOnlyBtn) {
        saveOnlyBtn.onclick = async () => {
          await ctx.onSaveScrimmageLineupOnly();
          render();
        };
      }
    }

    const buildSideStageHtml = (side: 'navy' | 'white') => {
      const isNavy = side === 'navy';
      const pal = isNavy ? navyPalette : whitePalette;
      const list = isNavy ? navyList : whiteList;
      const form = isNavy ? navyFormation : whiteFormation;
      const slots = isNavy ? navySlots : whiteSlots;
      const sideTitle = (pal.key === 'navy' ? 'NAVY BIBS' : pal.key === 'white' ? 'WHITE / PINNIES' : pal.label.toUpperCase()) + ' (' + list.length + ')';
      return (
        '<div class="lf-side-stage-header" style="border-top:3px solid ' + escapeHtml(pal.accentColor) + ';">' +
          '<span class="lf-side-title">' + escapeHtml(sideTitle) + '</span>' +
          '<div class="lf-side-pickers">' +
            (isReadOnly
              ? '<span class="badge badge-navy">' + escapeHtml(pal.shortLabel) + ' • ' + escapeHtml(form) + '</span>'
              : '<div class="team-shape-picker lf-compact-picker">' +
                  '<select class="lf-side-color-select" data-side="' + side + '" aria-label="' + escapeHtml(pal.label) + ' Pinny Color">' +
                    SCRIMMAGE_PINNY_PALETTES.map(c => '<option value="' + escapeHtml(c.key) + '"' + (pal.key === c.key ? ' selected' : '') + '>' + escapeHtml(c.label) + '</option>').join('') +
                  '</select>' +
                '</div>' +
                '<div class="team-shape-picker lf-compact-picker">' +
                  '<select class="lf-side-formation-select" data-side="' + side + '" aria-label="' + escapeHtml(pal.label) + ' Formation">' +
                    SCRIMMAGE_FORMATIONS.map(f => '<option value="' + escapeHtml(f) + '"' + (form === f ? ' selected' : '') + '>' + escapeHtml(f) + '</option>').join('') +
                  '</select>' +
                '</div>' +
                '<button type="button" class="btn btn-outline btn-sm lf-clear-side-btn" data-side="' + side + '" title="Clear ' + escapeHtml(pal.label) + ' back to bench">Clear</button>') +
          '</div>' +
        '</div>' +
        '<div class="lf-pitch-canvas-wrap">' +
          renderScrimmageSidePitchHtml(opts.partIdx, side, form, slots, poolPlayers, isReadOnly, pal.key) +
        '</div>'
      );
    };

    if (pitchStageLeft) {
      pitchStageLeft.style.display = '';
      pitchStageLeft.className = 'scrimmage-large-pitch-stage is-left-stage' + (opts.side !== 'white' ? ' is-active-portrait-side' : '');
      pitchStageLeft.innerHTML = buildSideStageHtml('navy');
    }
    if (pitchStageRight) {
      pitchStageRight.style.display = '';
      pitchStageRight.className = 'scrimmage-large-pitch-stage is-right-stage' + (opts.side === 'white' ? ' is-active-portrait-side' : '');
      pitchStageRight.innerHTML = buildSideStageHtml('white');
    }

    [pitchStageLeft, pitchStageRight].forEach(stageEl => {
      if (!stageEl || isReadOnly) return;
      stageEl.querySelectorAll('.lf-side-color-select').forEach(node => {
        const sel = node as HTMLSelectElement;
        sel.onchange = () => {
          const s = sel.getAttribute('data-side') === 'white' ? 'white' : 'navy';
          if (s === 'navy') part.scrimmageNavyColor = sel.value;
          else part.scrimmageWhiteColor = sel.value;
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
        };
      });
      stageEl.querySelectorAll('.lf-side-formation-select').forEach(node => {
        const sel = node as HTMLSelectElement;
        sel.onchange = () => {
          const s = sel.getAttribute('data-side') === 'white' ? 'white' : 'navy';
          const nextForm = sel.value;
          if (s === 'navy') {
            part.scrimmageNavyFormation = nextForm;
            part.scrimmageNavySlots = buildDefaultScrimmageSlots(nextForm, 'navy', part.scrimmageNavy || [], part, rosterPlayers);
          } else {
            part.scrimmageWhiteFormation = nextForm;
            part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(nextForm, 'white', part.scrimmageWhite || [], part, rosterPlayers);
          }
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
        };
      });
      stageEl.querySelectorAll('.lf-clear-side-btn').forEach(node => {
        (node as HTMLButtonElement).onclick = () => {
          const s = node.getAttribute('data-side') === 'white' ? 'white' : 'navy';
          if (s === 'navy') {
            part.scrimmageNavy = [];
            part.scrimmageNavySlots = buildDefaultScrimmageSlots(part.scrimmageNavyFormation || '4-2-2', 'navy', [], part, rosterPlayers);
          } else {
            part.scrimmageWhite = [];
            part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation || '4-2-2', 'white', [], part, rosterPlayers);
          }
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
          ctx.showToast('Cleared ' + (s === 'navy' ? navyPalette.label : whitePalette.label) + ' back to bench.');
        };
      });
    });

    if (sidebarEl) {
      const renderChip = (p: ReturnType<typeof getScrimmagePoolPlayers>[number]) => {
        const isPicked = activeBenchPick === p.name;
        const chipKindClass = p.isCallUp ? ' guest-chip' : p.isTrial ? ' trial-chip' : p.isGuest ? ' guest-chip' : '';
        const footShort = p.preferredFoot ? (p.preferredFoot === 'Two-Footed' ? '2F' : p.preferredFoot.charAt(0) + 'F') : '';
        return (
          '<div class="scrimmage-bench-chip lf-bench-chip' + chipKindClass + (isPicked ? ' selected-bench-chip' : '') + '"' +
            (isReadOnly ? '' : ' draggable="true"') + ' data-player="' + escapeHtml(p.name) + '" title="' + escapeHtml(p.name) + '">' +
            '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml(formatPlayerShortName(p.name)) + '</span>' +
            '<div style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;">' +
              (p.isCallUp ? '<span class="callup-badge" title="' + escapeHtml(p.homeTeam || 'Club Call-Up') + '">CALL-UP</span>' : p.isTrial ? '<span class="trial-badge">TRIAL</span>' : p.isGuest ? '<span class="badge badge-amber" style="font-size:0.58rem;padding:1px 5px;">GUEST</span>' : '') +
              (footShort ? '<span style="font-size:0.6rem;font-weight:800;background:#e2e8f0;color:#334155;padding:1px 4px;border-radius:4px;">' + escapeHtml(footShort) + '</span>' : '') +
              (p.positions && p.positions.length ? '<span class="pos-pill">' + escapeHtml(p.positions[0]) + '</span>' : '') +
              (!isReadOnly && p.isGuest && !p.isCallUp ? '<button type="button" class="lf-promote-guest-btn" data-guest-name="' + escapeHtml(p.name) + '" title="Promote to Master Roster" style="background:#059669;color:#ffffff;border:none;border-radius:5px;font-weight:800;font-size:0.6rem;cursor:pointer;padding:2px 5px;">+ Roster</button>' : '') +
              (!isReadOnly && p.isGuest ? '<button type="button" class="lf-remove-guest-btn" data-guest-name="' + escapeHtml(p.name) + '" title="Remove from scrimmage" style="background:none;border:none;color:#b45309;font-weight:900;font-size:0.85rem;cursor:pointer;padding:0 2px;">&times;</button>' : '') +
            '</div>' +
          '</div>'
        );
      };

      const renderSideAssignedRows = (side: 'navy' | 'white') => {
        const list = side === 'navy' ? navyList : whiteList;
        const slots = side === 'navy' ? navySlots : whiteSlots;
        const pal = side === 'navy' ? navyPalette : whitePalette;
        const otherPal = side === 'navy' ? whitePalette : navyPalette;
        const otherSide: 'navy' | 'white' = side === 'navy' ? 'white' : 'navy';
        if (!list.length) {
          return '<div style="font-size:0.7rem;color:#94a3b8;padding:3px 0;">None assigned yet.</div>';
        }
        return list
          .map(name => {
            const slot = slots.find(s => s.playerName === name);
            return (
              '<div class="lf-assigned-row">' +
                '<span style="font-weight:700;font-size:0.72rem;color:#0f172a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + escapeHtml(name) + '">' +
                  (slot ? '<span style="opacity:0.65;margin-right:3px;">' + escapeHtml(slot.pos) + '</span>' : '') +
                  escapeHtml(formatPlayerShortName(name)) +
                '</span>' +
                (!isReadOnly
                  ? '<div style="display:flex;gap:3px;flex-shrink:0;">' +
                      '<button type="button" class="btn btn-outline btn-sm lf-swap-side-btn" data-player="' + escapeHtml(name) + '" data-target-side="' + otherSide + '" style="padding:1px 5px;font-size:0.62rem;" title="Move from ' + escapeHtml(pal.label) + ' to ' + escapeHtml(otherPal.label) + '">&harr; ' + escapeHtml(otherPal.shortLabel) + '</button>' +
                      '<button type="button" class="btn btn-outline btn-sm lf-bench-player-btn" data-player="' + escapeHtml(name) + '" style="padding:1px 5px;font-size:0.62rem;" title="Return to Bench">Bench</button>' +
                    '</div>'
                  : '') +
              '</div>'
            );
          })
          .join('');
      };

      sidebarEl.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;border-bottom:2px solid #cbd5e1;padding-bottom:5px;flex-shrink:0;">' +
          '<span style="font-size:0.76rem;font-weight:900;text-transform:uppercase;color:#0A2647;">Bench / Roster</span>' +
          '<span class="badge badge-emerald">' + unassignedPool.length + ' / ' + poolPlayers.length + '</span>' +
        '</div>' +
        (activeBenchPick
          ? '<div style="background:#eff6ff;border:1px solid #93c5fd;border-radius:8px;padding:6px 8px;font-size:0.71rem;font-weight:800;color:#0A2647;display:flex;align-items:center;justify-content:space-between;gap:5px;flex-shrink:0;">' +
              '<span>Picked: <strong>' + escapeHtml(formatPlayerShortName(activeBenchPick)) + '</strong> — tap either field</span>' +
              '<button type="button" class="btn btn-outline btn-sm" id="lfCancelPickBtn" style="padding:2px 6px;font-size:0.64rem;">Cancel</button>' +
            '</div>'
          : '') +
        (!isReadOnly
          ? '<div style="display:flex;flex-direction:column;gap:4px;flex-shrink:0;">' +
              '<div style="display:flex;gap:4px;">' +
                '<button type="button" class="btn btn-primary btn-sm" id="lfOpenTrialBtn" style="flex:1;font-size:0.69rem;padding:4px 6px;background:#b45309;">+ Trial</button>' +
                '<button type="button" class="btn btn-outline btn-sm" id="lfOpenCallUpBtn" style="flex:1;font-size:0.69rem;padding:4px 6px;border-color:#0369a1;color:#0369a1;">+ Call-Up</button>' +
              '</div>' +
              '<div style="display:flex;gap:4px;">' +
                '<input type="text" class="input" id="lfGuestInput" placeholder="Quick guest" style="padding:4px 7px;font-size:0.71rem;">' +
                '<button type="button" class="btn btn-outline btn-sm" id="lfAddGuestBtn" style="white-space:nowrap;padding:4px 7px;font-size:0.69rem;">+ Guest</button>' +
              '</div>' +
            '</div>'
          : '') +
        '<div id="lfBenchChipsList" style="display:flex;flex-direction:column;gap:4px;flex:1;min-height:80px;">' +
          (poolPlayers.length === 0
            ? '<div style="font-size:0.72rem;color:#94a3b8;text-align:center;padding:12px 4px;">Mark players Present in Session Attendance.</div>'
            : unassignedPool.length === 0
              ? '<div style="font-size:0.71rem;color:#64748b;text-align:center;padding:10px 4px;border:1px dashed #cbd5e1;border-radius:8px;">All players on a field.</div>'
              : unassignedPool.map(renderChip).join('')) +
        '</div>' +
        '<div style="border-top:1px solid #e2e8f0;padding-top:6px;display:flex;flex-direction:column;gap:6px;">' +
          '<div>' +
            '<div style="font-size:0.68rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:3px;">On ' + escapeHtml(navyPalette.label) + ' (' + navyList.length + ')</div>' +
            '<div style="display:flex;flex-direction:column;gap:3px;">' + renderSideAssignedRows('navy') + '</div>' +
          '</div>' +
          '<div>' +
            '<div style="font-size:0.68rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:3px;">On ' + escapeHtml(whitePalette.label) + ' (' + whiteList.length + ')</div>' +
            '<div style="display:flex;flex-direction:column;gap:3px;">' + renderSideAssignedRows('white') + '</div>' +
          '</div>' +
        '</div>';

      const cancelPickBtn = document.getElementById('lfCancelPickBtn');
      if (cancelPickBtn) {
        cancelPickBtn.onclick = () => {
          ctx.setSelectedBenchPlayer(null);
          ctx.setSelectedBenchPartIdx(-1);
          syncUnderlyingBoard();
          render();
        };
      }
      const trialBtn = document.getElementById('lfOpenTrialBtn');
      if (trialBtn) trialBtn.onclick = () => ctx.openTrialPlayerModal(opts.partIdx);
      const callUpBtn = document.getElementById('lfOpenCallUpBtn');
      if (callUpBtn) callUpBtn.onclick = () => ctx.openClubCallUpModal('scrimmage', opts.partIdx);

      const guestInp = document.getElementById('lfGuestInput') as HTMLInputElement | null;
      const addGuestBtn = document.getElementById('lfAddGuestBtn');
      const addGuest = () => {
        if (!guestInp) return;
        const parsed = parseSingleRosterEntry(guestInp.value);
        if (!parsed) return;
        if (!Array.isArray(part.scrimmageGuests)) part.scrimmageGuests = [];
        if (getScrimmagePoolPlayers(part, rosterPlayers).some(p => p.name.toLowerCase() === parsed.name.toLowerCase())) {
          ctx.showToast(parsed.name + ' is already on the scrimmage bench or field.');
          return;
        }
        part.scrimmageGuests.push({ id: 'guest_' + Date.now(), name: parsed.name, positions: parsed.positions || [] });
        ctx.markSessionDirty(true);
        syncUnderlyingBoard();
        render();
        ctx.showToast('Added temporary guest "' + parsed.name + '" to scrimmage bench.');
      };
      if (addGuestBtn) addGuestBtn.onclick = addGuest;
      if (guestInp) {
        guestInp.onkeydown = e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            addGuest();
          }
        };
      }

      sidebarEl.querySelectorAll('.lf-promote-guest-btn').forEach(node => {
        (node as HTMLButtonElement).onclick = e => {
          e.stopPropagation();
          const guestName = node.getAttribute('data-guest-name') || '';
          const guestObj = (part.scrimmageGuests || []).find((g: Record<string, any>) => g && g.name === guestName);
          if (!guestObj) return;
          if (!rosterPlayers.some(rp => String(rp.name || '').trim().toLowerCase() === guestName.trim().toLowerCase())) {
            rosterPlayers.push({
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
          ctx.renderGameRoster();
          ctx.renderGamePitch();
          syncUnderlyingBoard();
          render();
          ctx.showToast('Promoted "' + guestName + '" to Master Roster!');
        };
      });

      sidebarEl.querySelectorAll('.lf-remove-guest-btn').forEach(node => {
        (node as HTMLButtonElement).onclick = e => {
          e.stopPropagation();
          const guestName = node.getAttribute('data-guest-name') || '';
          part.scrimmageGuests = (part.scrimmageGuests || []).filter((g: Record<string, any>) => g.name !== guestName);
          movePlayerToBenchLocal(part, guestName);
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
          ctx.showToast('Removed temporary player ' + guestName);
        };
      });

      sidebarEl.querySelectorAll('.lf-bench-player-btn').forEach(node => {
        (node as HTMLButtonElement).onclick = () => {
          const name = node.getAttribute('data-player') || '';
          movePlayerToBenchLocal(part, name);
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
        };
      });

      sidebarEl.querySelectorAll('.lf-swap-side-btn').forEach(node => {
        (node as HTMLButtonElement).onclick = () => {
          const name = node.getAttribute('data-player') || '';
          const targetSide = node.getAttribute('data-target-side') === 'white' ? 'white' : 'navy';
          assignPlayerToScrimmageSideLocal(part, targetSide, name, null, rosterPlayers);
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
          ctx.showToast('Moved ' + formatPlayerShortName(name) + ' to ' + (targetSide === 'navy' ? navyPalette.label : whitePalette.label));
        };
      });
    }

    if (footerStatus) {
      footerStatus.textContent = isReadOnly
        ? 'Read-only view • Both scrimmage lineups with middle roster.'
        : 'Drag bench players onto either field, tap a bench player then tap either field, or drag tokens across fields.';
    }

    if (!isReadOnly && pitchStageLeft && pitchStageRight && sidebarEl) {
      bindLargeScrimmageInteractions([pitchStageLeft, pitchStageRight], sidebarEl, part, opts.partIdx, navySlots, whiteSlots);
    }
  }

  function bindLargeScrimmageInteractions(
    pitchStages: HTMLElement[],
    sidebarEl: HTMLElement,
    part: SessionPart & Record<string, any>,
    partIdx: number,
    navySlots: FormationSlot[],
    whiteSlots: FormationSlot[]
  ): void {
    const rosterPlayers = ctx.getRosterPlayers();
    const getSlotsForSide = (s: 'navy' | 'white') => (s === 'white' ? whiteSlots : navySlots);
    const getSideLabel = (s: 'navy' | 'white') =>
      getScrimmagePinnyPalette(s === 'white' ? part.scrimmageWhiteColor : part.scrimmageNavyColor, s).label;

    const pitchEntries: Array<{ pitchEl: HTMLElement; side: 'navy' | 'white'; slots: FormationSlot[] }> = [];
    pitchStages.forEach(stage => {
      stage.querySelectorAll('.scrimmage-pitch').forEach(node => {
        const pitchEl = node as HTMLElement;
        const side: 'navy' | 'white' = pitchEl.getAttribute('data-side') === 'white' ? 'white' : 'navy';
        if (ctx.getSelectedBenchPartIdx() === partIdx && ctx.getSelectedBenchPlayer()) {
          pitchEl.classList.add('awaiting-bench-tap');
        }
        pitchEntries.push({ pitchEl, side, slots: getSlotsForSide(side) });
      });
    });

    const placeAtCoords = (pitchEl: HTMLElement, side: 'navy' | 'white', playerName: string, clientX: number, clientY: number) => {
      const rect = pitchEl.getBoundingClientRect();
      const pctX = Math.round(Math.max(8, Math.min(92, ((clientX - rect.left) / rect.width) * 100)) * 10) / 10;
      const pctY = Math.round(Math.max(6, Math.min(94, ((clientY - rect.top) / rect.height) * 100)) * 10) / 10;
      const sideSlots = getSlotsForSide(side);
      const openBefore = new Set(sideSlots.filter(s => !s.playerName).map(s => s.id));
      assignPlayerToScrimmageSideLocal(part, side, playerName, null, rosterPlayers);
      const refreshed = side === 'navy' ? part.scrimmageNavySlots : part.scrimmageWhiteSlots;
      const placed =
        (refreshed || []).find((s: FormationSlot) => s.playerName === playerName && openBefore.has(s.id)) ||
        (refreshed || []).find((s: FormationSlot) => s.playerName === playerName);
      if (placed) {
        placed.x = pctX;
        placed.y = pctY;
      }
      ctx.markSessionDirty(true);
    };

    const parsePayload = (dt: DataTransfer | null) => {
      let meta: any = null;
      let name = '';
      try {
        meta = JSON.parse((dt && dt.getData('application/x-afc-scrim')) || 'null');
        if (meta && meta.playerName) name = String(meta.playerName);
      } catch {
        /* ignore */
      }
      if (!name && dt) name = dt.getData('text/plain') || '';
      return { meta, name };
    };

    sidebarEl.ondragover = e => {
      e.preventDefault();
      sidebarEl.classList.add('drag-over-bench');
    };
    sidebarEl.ondragleave = e => {
      if (!sidebarEl.contains(e.relatedTarget as Node | null)) sidebarEl.classList.remove('drag-over-bench');
    };
    sidebarEl.ondrop = e => {
      e.preventDefault();
      sidebarEl.classList.remove('drag-over-bench');
      const { name } = parsePayload(e.dataTransfer);
      if (!name) return;
      movePlayerToBenchLocal(part, name);
      ctx.markSessionDirty(true);
      syncUnderlyingBoard();
      render();
      ctx.showToast('Moved ' + formatPlayerShortName(name) + ' to Bench');
    };

    sidebarEl.querySelectorAll('.lf-bench-chip').forEach(node => {
      const chip = node as HTMLElement;
      const playerName = chip.getAttribute('data-player') || '';

      chip.addEventListener('dragstart', e => {
        const dt = (e as DragEvent).dataTransfer;
        if (dt) {
          dt.effectAllowed = 'move';
          dt.setData('text/plain', playerName);
          dt.setData('application/x-afc-scrim', JSON.stringify({ partIdx, playerName, fromSide: 'bench' }));
        }
      });

      chip.addEventListener('click', e => {
        const target = e.target as HTMLElement | null;
        if (target && (target.closest('.lf-remove-guest-btn') || target.closest('.lf-promote-guest-btn'))) return;
        if (ctx.getSelectedBenchPartIdx() === partIdx && ctx.getSelectedBenchPlayer() === playerName) {
          ctx.setSelectedBenchPlayer(null);
          ctx.setSelectedBenchPartIdx(-1);
        } else {
          ctx.setSelectedBenchPlayer(playerName);
          ctx.setSelectedBenchPartIdx(partIdx);
        }
        syncUnderlyingBoard();
        render();
      });

      let active = false, moved = false, sx = 0, sy = 0;
      let ghost: HTMLDivElement | null = null;
      chip.addEventListener('touchstart', e => {
        const target = e.target as HTMLElement | null;
        if (target && (target.closest('.lf-remove-guest-btn') || target.closest('.lf-promote-guest-btn'))) return;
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
          ghost.textContent = formatPlayerShortName(playerName);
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
        const pt = (e as TouchEvent).changedTouches?.[0];
        if (!pt) return;
        const elUnder = document.elementFromPoint(pt.clientX, pt.clientY);
        const tokUnder = elUnder?.closest('.scrimmage-pitch-token') as HTMLElement | null;
        const pitchUnder = elUnder?.closest('.scrimmage-pitch') as HTMLElement | null;
        if (tokUnder) {
          const targetSide: 'navy' | 'white' = tokUnder.getAttribute('data-side') === 'white' ? 'white' : 'navy';
          const targetSlotIdx = parseInt(tokUnder.getAttribute('data-slot-idx') || '-1', 10);
          assignPlayerToScrimmageSideLocal(part, targetSide, playerName, targetSlotIdx, rosterPlayers);
          ctx.markSessionDirty(true);
          ctx.setSelectedBenchPlayer(null);
          ctx.setSelectedBenchPartIdx(-1);
          syncUnderlyingBoard();
          render();
        } else if (pitchUnder) {
          const targetSide: 'navy' | 'white' = pitchUnder.getAttribute('data-side') === 'white' ? 'white' : 'navy';
          placeAtCoords(pitchUnder, targetSide, playerName, pt.clientX, pt.clientY);
          ctx.setSelectedBenchPlayer(null);
          ctx.setSelectedBenchPartIdx(-1);
          syncUnderlyingBoard();
          render();
        }
      });
    });

    pitchEntries.forEach(({ pitchEl, side, slots }) => {
      pitchEl.onclick = e => {
        const target = e.target as HTMLElement | null;
        if (target && target.closest('.scrimmage-pitch-token')) return;
        const pick = ctx.getSelectedBenchPlayer();
        if (ctx.getSelectedBenchPartIdx() !== partIdx || !pick) return;
        placeAtCoords(pitchEl, side, pick, e.clientX, e.clientY);
        ctx.setSelectedBenchPlayer(null);
        ctx.setSelectedBenchPartIdx(-1);
        syncUnderlyingBoard();
        render();
        ctx.showToast('Placed ' + formatPlayerShortName(pick) + ' on ' + getSideLabel(side));
      };

      pitchEl.ondragover = e => {
        e.preventDefault();
        pitchEl.classList.add('drag-over-pitch');
      };
      pitchEl.ondragleave = e => {
        if (!pitchEl.contains(e.relatedTarget as Node | null)) pitchEl.classList.remove('drag-over-pitch');
      };
      pitchEl.ondrop = e => {
        e.preventDefault();
        pitchEl.classList.remove('drag-over-pitch');
        if (e.target && (e.target as HTMLElement).closest('.scrimmage-pitch-token')) return;
        const { meta, name } = parsePayload(e.dataTransfer);
        const rect = pitchEl.getBoundingClientRect();
        const pctX = Math.round(Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
        const pctY = Math.round(Math.max(6, Math.min(94, ((e.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
        if (meta && meta.fromSide === side && typeof meta.fromSlotIdx === 'number' && slots[meta.fromSlotIdx]) {
          slots[meta.fromSlotIdx].x = pctX;
          slots[meta.fromSlotIdx].y = pctY;
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
          return;
        }
        if (!name) return;
        placeAtCoords(pitchEl, side, name, e.clientX, e.clientY);
        ctx.setSelectedBenchPlayer(null);
        ctx.setSelectedBenchPartIdx(-1);
        syncUnderlyingBoard();
        render();
        ctx.showToast('Placed ' + formatPlayerShortName(name) + ' on ' + getSideLabel(side));
      };

      pitchEl.querySelectorAll('.scrimmage-pitch-token').forEach(node => {
        const tokEl = node as HTMLElement;
        const sIdx = parseInt(tokEl.getAttribute('data-slot-idx') || '-1', 10);
        const slot = slots[sIdx];
        const tokName = slot && slot.playerName ? slot.playerName : '';

        tokEl.onclick = e => {
          const pick = ctx.getSelectedBenchPlayer();
          if (ctx.getSelectedBenchPartIdx() !== partIdx || !pick) return;
          e.stopPropagation();
          assignPlayerToScrimmageSideLocal(part, side, pick, sIdx, rosterPlayers);
          ctx.markSessionDirty(true);
          ctx.setSelectedBenchPlayer(null);
          ctx.setSelectedBenchPartIdx(-1);
          syncUnderlyingBoard();
          render();
          ctx.showToast('Placed ' + formatPlayerShortName(pick) + ' at ' + (slot ? slot.pos : ''));
        };

        tokEl.addEventListener('dragstart', e => {
          const dt = (e as DragEvent).dataTransfer;
          if (dt) {
            dt.effectAllowed = 'move';
            dt.setData('text/plain', tokName);
            dt.setData('application/x-afc-scrim', JSON.stringify({ partIdx, playerName: tokName, fromSide: side, fromSlotIdx: sIdx }));
          }
        });
        tokEl.addEventListener('dragover', e => {
          e.preventDefault();
          e.stopPropagation();
          tokEl.style.transform = 'translate(-50%, -50%) scale(1.12)';
        });
        tokEl.addEventListener('dragleave', () => {
          tokEl.style.transform = 'translate(-50%, -50%)';
        });
        tokEl.addEventListener('drop', e => {
          e.preventDefault();
          e.stopPropagation();
          pitchEl.classList.remove('drag-over-pitch');
          tokEl.style.transform = 'translate(-50%, -50%)';
          const { meta, name } = parsePayload((e as DragEvent).dataTransfer);
          if (meta && meta.fromSide === side && typeof meta.fromSlotIdx === 'number' && slot) {
            if (meta.fromSlotIdx === sIdx) return;
            const prevOccupant = slot.playerName || '';
            slot.playerName = name;
            const fromSlot = slots[meta.fromSlotIdx];
            if (fromSlot) fromSlot.playerName = prevOccupant;
            ctx.markSessionDirty(true);
            syncUnderlyingBoard();
            render();
            return;
          }
          if (!name) return;
          assignPlayerToScrimmageSideLocal(part, side, name, sIdx, rosterPlayers);
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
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
          const pt = (e as TouchEvent).changedTouches?.[0];
          if (!pt) {
            syncUnderlyingBoard();
            return;
          }
          const elUnder = document.elementFromPoint(pt.clientX, pt.clientY);
          const otherPitch = elUnder?.closest('.scrimmage-pitch') as HTMLElement | null;
          const otherSide = otherPitch ? (otherPitch.getAttribute('data-side') === 'white' ? 'white' : 'navy') : null;
          if (elUnder && elUnder.closest('.scrimmage-large-sidebar') && slot.playerName) {
            const removed = slot.playerName;
            movePlayerToBenchLocal(part, removed);
            syncUnderlyingBoard();
            render();
            ctx.showToast('Moved ' + formatPlayerShortName(removed) + ' to Bench');
          } else if (otherPitch && otherSide && otherSide !== side && slot.playerName) {
            const movedPlayer = slot.playerName;
            const tokUnder = elUnder?.closest('.scrimmage-pitch-token') as HTMLElement | null;
            if (tokUnder) {
              const targetSlotIdx = parseInt(tokUnder.getAttribute('data-slot-idx') || '-1', 10);
              assignPlayerToScrimmageSideLocal(part, otherSide, movedPlayer, targetSlotIdx, rosterPlayers);
            } else {
              placeAtCoords(otherPitch, otherSide, movedPlayer, pt.clientX, pt.clientY);
            }
            syncUnderlyingBoard();
            render();
            ctx.showToast('Moved ' + formatPlayerShortName(movedPlayer) + ' to ' + getSideLabel(otherSide));
          } else {
            syncUnderlyingBoard();
          }
        });
      });
    });
  }

  function renderGameDayModal(): void {
    const activeHalf = ctx.getActiveHalf();
    const tokens = ctx.getGameLineups()[activeHalf] || [];
    const includeTrainOnly = typeof ctx.getIncludeTrainOnlyInGame === 'function' ? ctx.getIncludeTrainOnlyInGame() : false;
    const gameRoster = getEligibleGameDayPlayers(ctx.getGameRosterPlayers(), includeTrainOnly);
    const gameFormSel = document.getElementById('gameFormationSelect') as HTMLSelectElement | null;
    const formationName = (gameFormSel && gameFormSel.value) || '4-4-2 Flat';
    const oppFormation = ctx.getOpponentFormation() || '4-3-3';
    const showOverlay = ctx.getShowOpponentOverlay();

    const modalBodyEl = document.getElementById('largeFieldModalBody');
    const modeBadge = document.getElementById('largeFieldModalModeBadge');
    const titleEl = document.getElementById('largeFieldModalTitle');
    const sideTabsEl = document.getElementById('largeFieldSideTabs');
    const toolbarEl = document.getElementById('largeFieldToolbarControls');
    const pitchStage = document.getElementById('largeFieldPitchStage');
    const sidebarEl = document.getElementById('largeFieldSidebar');
    const pitchStageRight = document.getElementById('largeFieldPitchStageRight');
    const footerStatus = document.getElementById('largeFieldFooterStatus');

    const modalBoxEl = getModalEl()?.querySelector('.scrimmage-large-modal-box') as HTMLElement | null;
    if (modalBoxEl) modalBoxEl.classList.add('is-gameday-mode');
    if (modalBodyEl) {
      modalBodyEl.className = 'scrimmage-large-body is-gameday-layout';
    }
    if (pitchStage) { pitchStage.style.display = ''; pitchStage.className = 'scrimmage-large-pitch-stage'; }
    if (pitchStageRight) { pitchStageRight.style.display = 'none'; pitchStageRight.innerHTML = ''; }
    if (modeBadge) { modeBadge.textContent = 'GAME DAY LINEUP'; modeBadge.className = 'badge badge-emerald'; }
    const oppInput = (document.getElementById('gameOpponentInput') as HTMLInputElement | null)?.value || 'Match Day';
    if (titleEl) titleEl.textContent = (ctx.getActiveTeamName() || 'Team') + ' vs ' + oppInput + ' — ' + (activeHalf === 1 ? '1st Half' : '2nd Half');
    if (sideTabsEl) sideTabsEl.innerHTML = '';
    if (toolbarEl) toolbarEl.innerHTML = '';

    const actionsRail = document.getElementById('largeFieldGameActionsRail');
    if (actionsRail) {
      actionsRail.style.display = 'flex';
      actionsRail.innerHTML =
        '<button type="button" class="btn btn-primary btn-sm lf-rail-exit-btn" id="lfCloseGameModalBtn">&#10005; Exit Whole Screen</button>' +
        '<div class="lf-rail-half-row">' +
          '<button type="button" class="btn btn-sm ' + (activeHalf === 1 ? 'btn-primary' : 'btn-outline') + '" id="lfHalf1Btn">1st Half</button>' +
          '<button type="button" class="btn btn-sm ' + (activeHalf === 2 ? 'btn-primary' : 'btn-outline') + '" id="lfHalf2Btn">2nd Half</button>' +
        '</div>' +
        '<div class="lf-rail-field-group">' +
          '<label class="lf-rail-label" for="lfGameFormationSelect">Formation</label>' +
          '<select id="lfGameFormationSelect" class="lf-rail-select">' +
            GAME_FORMATION_GROUPS.map(grp =>
              '<optgroup label="' + escapeHtml(grp.label) + '">' +
                grp.items.map(it => '<option value="' + escapeHtml(it.value) + '"' + (formationName === it.value ? ' selected' : '') + '>' + escapeHtml(it.label) + '</option>').join('') +
              '</optgroup>'
            ).join('') +
          '</select>' +
        '</div>' +
        '<div class="lf-rail-actions-stack">' +
          '<button type="button" class="btn btn-sm lf-rail-btn ' + (showOverlay ? 'btn-danger' : 'btn-outline') + '" id="lfToggleOppOverlayBtn">' + (showOverlay ? 'Opp Overlay: ON' : 'Opp Overlay: OFF') + '</button>' +
          '<button type="button" class="btn btn-primary btn-sm lf-rail-btn" id="lfAutoFillGameBtn">Auto-Fill</button>' +
          '<button type="button" class="btn btn-outline btn-sm lf-rail-btn" id="lfClearGameBtn">Reset</button>' +
        '</div>';

      document.getElementById('lfCloseGameModalBtn')!.onclick = closeLargeFieldModal;
      const selectHalf = (half: 1 | 2) => {
        ctx.setActiveHalf(half);
        const h1 = document.getElementById('selectHalf1Btn');
        const h2 = document.getElementById('selectHalf2Btn');
        if (h1 && h2) { h1.className = 'btn btn-sm ' + (half === 1 ? 'btn-primary' : 'btn-outline'); h2.className = 'btn btn-sm ' + (half === 2 ? 'btn-primary' : 'btn-outline'); }
        syncUnderlyingBoard();
        render();
      };
      document.getElementById('lfHalf1Btn')!.onclick = () => selectHalf(1);
      document.getElementById('lfHalf2Btn')!.onclick = () => selectHalf(2);
      const fSel = document.getElementById('lfGameFormationSelect') as HTMLSelectElement | null;
      if (fSel) {
        fSel.onchange = () => {
          if (gameFormSel) gameFormSel.value = fSel.value;
          const template = FORMATIONS[fSel.value] || FORMATIONS['4-4-2 Flat'];
          const prevNames = (tokens || []).map(t => t.playerName).filter(Boolean);
          const nextSlots = template.map((s, i) => ({ id: 'h' + activeHalf + '_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' }));
          if (prevNames.length > 0) {
            const objs = prevNames.map(n => {
              const found = gameRoster.find(p => p.name === n);
              return found ? { name: String(found.name || n), positions: Array.isArray(found.positions) ? found.positions : [] } : { name: n, positions: [] };
            });
            assignPlayersToSlotsByPosition(nextSlots, objs);
          }
          ctx.getGameLineups()[activeHalf] = nextSlots;
          ctx.markGameDirty(true);
          syncUnderlyingBoard();
          render();
        };
      }
      document.getElementById('lfToggleOppOverlayBtn')!.onclick = () => {
        ctx.setShowOpponentOverlay(!showOverlay);
        ctx.markGameDirty(true);
        syncUnderlyingBoard();
        render();
      };
      document.getElementById('lfAutoFillGameBtn')!.onclick = () => {
        const present = gameRoster.filter(p => (p.attendanceStatus || (p.present ? 'present' : 'unexcused')) === 'present');
        const eligible = present
          .filter(p => p.fitnessStatus !== 'injured' && p.fitnessStatus !== 'out_of_town')
          .sort((a, b) => ((a.fitnessStatus === 'limited' ? 1 : 0) - (b.fitnessStatus === 'limited' ? 1 : 0)))
          .map(p => ({ name: String(p.name || ''), positions: Array.isArray(p.positions) ? p.positions : [] }))
          .filter(p => Boolean(p.name));
        assignPlayersToSlotsByPosition(tokens as FormationSlot[], eligible);
        ctx.markGameDirty(true);
        syncUnderlyingBoard();
        render();
        ctx.showToast('Auto-filled ' + (activeHalf === 1 ? '1st' : '2nd') + ' Half lineup!');
      };
      document.getElementById('lfClearGameBtn')!.onclick = () => {
        const template = FORMATIONS[formationName] || FORMATIONS['4-4-2 Flat'];
        ctx.getGameLineups()[activeHalf] = template.map((s, i) => ({ id: 'h' + activeHalf + '_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' }));
        ctx.markGameDirty(true);
        syncUnderlyingBoard();
        render();
      };
    }

    const playerMetaByName = new Map<string, Record<string, any>>();
    gameRoster.forEach(p => {
      if (p && p.name) playerMetaByName.set(String(p.name).trim().toLowerCase(), p);
    });

    const oppTokensHtml = showOverlay
      ? (FORMATIONS[oppFormation] || FORMATIONS['4-3-3'])
          .map(slot => {
            const mirX = Math.round((100 - Number(slot.x || 50)) * 10) / 10;
            const mirY = Math.round((100 - Number(slot.y || 50)) * 10) / 10;
            return '<div class="opp-pitch-token" style="left:' + mirX + '%;top:' + mirY + '%;">OPP ' + escapeHtml(slot.pos) + '</div>';
          })
          .join('')
      : '';

    if (pitchStage) {
      pitchStage.innerHTML =
        '<div class="tactical-pitch" id="largeGamePitchCanvas">' +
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
          '<div class="pitch-shape-badge">' + escapeHtml(formationName) + (showOverlay ? ' vs ' + escapeHtml(oppFormation) : '') + '</div>' +
          oppTokensHtml +
          tokens
            .map((tok, idx) => {
              const hasPlayer = Boolean(tok.playerName && tok.playerName.trim());
              const meta = hasPlayer ? playerMetaByName.get(tok.playerName.trim().toLowerCase()) : null;
              const jNum = meta && meta.jerseyNumber ? meta.jerseyNumber : '';
              const isCallUpTok = Boolean(meta && meta.isCallUp);
              const isLimitedTok = Boolean(meta && meta.fitnessStatus === 'limited');
              return (
                '<div class="pitch-token ' + (hasPlayer ? 'team-navy' : 'team-white') + '" data-tok-idx="' + idx + '"' + (hasPlayer ? ' title="' + escapeHtml(tok.playerName || '') + '"' : '') + ' style="left:' + tok.x + '%;top:' + tok.y + '%;">' +
                  '<span style="opacity:0.78;font-size:0.66rem;margin-right:4px;">' + escapeHtml(tok.pos) + '</span>' +
                  (hasPlayer ? (jNum ? '#' + escapeHtml(jNum) + ' ' : '') + escapeHtml(formatPlayerShortName(tok.playerName)) : '<span style="font-style:italic;opacity:0.75;">Drop Player</span>') +
                  (isCallUpTok ? ' <span class="callup-badge" style="margin-left:3px;">CALL-UP</span>' : '') +
                  (isLimitedTok ? ' <span class="badge badge-amber" style="font-size:0.52rem;padding:0 4px;margin-left:3px;">LIM</span>' : '') +
                '</div>'
              );
            })
            .join('') +
        '</div>';
    }

    const onPitchNames = new Set(tokens.map(t => t.playerName).filter(Boolean));
    const benchPlayers = gameRoster.filter(
      p => (p.attendanceStatus || (p.present ? 'present' : 'unexcused')) === 'present' && !onPitchNames.has(p.name)
    );

    if (sidebarEl) {
      const assignedTokens = tokens.filter(t => t.playerName);
      sidebarEl.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;border-bottom:2px solid #cbd5e1;padding-bottom:6px;">' +
          '<span style="font-size:0.8rem;font-weight:900;text-transform:uppercase;color:#0A2647;">Bench / Available</span>' +
          '<span class="badge badge-emerald">' + benchPlayers.length + '</span>' +
        '</div>' +
        '<div style="font-size:0.7rem;color:#64748b;">Drag onto any position spot or tap a player to auto-place on the open matching role.</div>' +
        '<div style="display:flex;flex-direction:column;gap:5px;flex:1;overflow-y:auto;min-height:110px;">' +
          (benchPlayers.length
            ? benchPlayers
                .map(p => {
                  const fitBadge =
                    p.fitnessStatus && p.fitnessStatus !== 'fit'
                      ? '<span class="fitness-pill fitness-' + escapeHtml(p.fitnessStatus) + '" style="font-size:0.56rem;padding:1px 5px;">' +
                        (p.fitnessStatus === 'limited' ? 'LIMITED' : p.fitnessStatus === 'injured' ? 'INJURED' : 'OUT') +
                        '</span>'
                      : '';
                  const callUpTag = p.isCallUp ? '<span class="callup-badge">CALL-UP</span>' : '';
                  return (
                    '<span class="bench-chip lf-game-bench-chip" draggable="true" data-player-name="' + escapeHtml(p.name) + '" title="' + escapeHtml(p.name) + '" style="width:100%;justify-content:space-between;">' +
                      '<span style="flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
                        (p.jerseyNumber ? '#' + escapeHtml(p.jerseyNumber) + ' ' : '') + escapeHtml(formatPlayerShortName(p.name)) +
                      '</span>' +
                      '<span style="display:inline-flex;align-items:center;gap:4px;flex-shrink:0;">' +
                        callUpTag + fitBadge +
                        (p.positions && p.positions.length ? '<span class="pos-pill">' + escapeHtml(p.positions.join('/')) + '</span>' : '') +
                      '</span>' +
                    '</span>'
                  );
                })
                .join('')
            : '<div style="font-size:0.74rem;color:#64748b;text-align:center;padding:14px 6px;border:1px dashed #cbd5e1;border-radius:8px;">All available players assigned.</div>') +
        '</div>' +
        '<div style="border-top:1px solid #e2e8f0;padding-top:8px;">' +
          '<div style="font-size:0.72rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:5px;">On Pitch (' + assignedTokens.length + ')</div>' +
          '<div style="display:flex;flex-direction:column;gap:4px;max-height:155px;overflow-y:auto;">' +
            (assignedTokens.length
              ? assignedTokens
                  .map(t =>
                    '<div class="lf-assigned-row">' +
                      '<span style="font-weight:700;font-size:0.75rem;color:#0f172a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="' + escapeHtml(t.playerName) + '">' +
                        '<span style="opacity:0.65;margin-right:4px;">' + escapeHtml(t.pos) + '</span>' + escapeHtml(formatPlayerShortName(t.playerName)) +
                      '</span>' +
                      '<button type="button" class="btn btn-outline btn-sm lf-game-unassign-btn" data-tok-id="' + escapeHtml(t.id) + '" style="padding:1px 6px;font-size:0.64rem;">Bench</button>' +
                    '</div>'
                  )
                  .join('')
              : '<div style="font-size:0.72rem;color:#94a3b8;">No starters assigned yet.</div>') +
          '</div>' +
        '</div>';

      sidebarEl.querySelectorAll('.lf-game-unassign-btn').forEach(node => {
        (node as HTMLButtonElement).onclick = () => {
          const tokId = node.getAttribute('data-tok-id') || '';
          const tok = tokens.find(t => t.id === tokId);
          if (tok) {
            tok.playerName = '';
            ctx.markGameDirty(true);
            syncUnderlyingBoard();
            render();
          }
        };
      });

      sidebarEl.querySelectorAll('.lf-game-bench-chip').forEach(node => {
        const chip = node as HTMLElement;
        chip.addEventListener('dragstart', e => {
          if (e.dataTransfer) e.dataTransfer.setData('text/plain', chip.getAttribute('data-player-name') || '');
        });
        chip.addEventListener('click', () => {
          const pName = chip.getAttribute('data-player-name') || '';
          const pObj = benchPlayers.find(x => x.name === pName);
          const pTags = pObj && Array.isArray(pObj.positions) ? pObj.positions : [];
          const pGroups = pTags.map(normalizePlayerPosToken).filter(Boolean);
          const exactSlot = tokens.find(t => !t.playerName && pTags.some((tag: string) => doesPosMatchExactChannel(tag, t.pos)));
          const roleSlot = exactSlot || tokens.find(t => !t.playerName && pGroups.includes(getSlotCanonicalRoleGroup(t.pos)));
          const openSlot = roleSlot || tokens.find(t => !t.playerName);
            if (openSlot && pName) {
            openSlot.playerName = pName;
            ctx.markGameDirty(true);
            syncUnderlyingBoard();
            render();
            ctx.showToast('Assigned ' + formatPlayerShortName(pName) + ' to ' + openSlot.pos);
          } else if (pName) {
            ctx.showToast('All pitch spots filled — drag onto a position spot to swap.');
          }
        });
      });
    }

    const pitch = document.getElementById('largeGamePitchCanvas');
    if (pitch) {
      pitch.querySelectorAll('.pitch-token').forEach(node => {
        const el = node as HTMLElement;
        const idx = parseInt(el.getAttribute('data-tok-idx') || '0', 10);
        let dragging = false;
        let moved = false;
        let startX = 0;
        let startY = 0;

        el.addEventListener('dragover', e => {
          e.preventDefault();
          el.style.transform = 'translate(-50%, -50%) scale(1.12)';
          el.style.boxShadow = '0 0 0 4px #38bdf8, 0 6px 14px rgba(0,0,0,0.4)';
        });
        el.addEventListener('dragleave', () => {
          el.style.transform = 'translate(-50%, -50%)';
          el.style.boxShadow = '';
        });
        el.addEventListener('drop', e => {
          e.preventDefault();
          el.style.transform = 'translate(-50%, -50%)';
          el.style.boxShadow = '';
          const droppedPlayer = e.dataTransfer ? e.dataTransfer.getData('text/plain') : '';
          if (droppedPlayer) {
            tokens.forEach(t => { if (t.playerName === droppedPlayer) t.playerName = ''; });
            tokens[idx].playerName = droppedPlayer;
            ctx.markGameDirty(true);
            syncUnderlyingBoard();
            render();
            ctx.showToast('Assigned ' + formatPlayerShortName(droppedPlayer) + ' to ' + tokens[idx].pos);
          }
        });

        const onPointerMove = (e: MouseEvent | TouchEvent) => {
          if (!dragging) return;
          const pt = 'touches' in e && e.touches.length ? e.touches[0] : (e as MouseEvent);
          if (Math.hypot(pt.clientX - startX, pt.clientY - startY) > 4) moved = true;
          const rect = pitch.getBoundingClientRect();
          const pctX = Math.max(6, Math.min(94, ((pt.clientX - rect.left) / rect.width) * 100));
          const pctY = Math.max(5, Math.min(95, ((pt.clientY - rect.top) / rect.height) * 100));
          tokens[idx].x = Math.round(pctX * 10) / 10;
          tokens[idx].y = Math.round(pctY * 10) / 10;
          el.style.left = tokens[idx].x + '%';
          el.style.top = tokens[idx].y + '%';
        };

        const finishDrag = () => {
          if (!dragging) return;
          dragging = false;
          el.style.zIndex = '10';
          if (moved) {
            ctx.markGameDirty(true);
            syncUnderlyingBoard();
          } else {
            ctx.openCustomPromptModal(
              'Assign Player to ' + tokens[idx].pos,
              'Enter player name (leave blank to clear back to position placeholder):',
              tokens[idx].playerName || '',
              newName => {
                tokens[idx].playerName = (newName || '').trim();
                ctx.markGameDirty(true);
                syncUnderlyingBoard();
                render();
              }
            );
          }
        };

        const onMouseUp = () => {
          window.removeEventListener('mousemove', onPointerMove);
          window.removeEventListener('mouseup', onMouseUp);
          finishDrag();
        };
        const onTouchEnd = () => {
          window.removeEventListener('touchmove', onPointerMove);
          window.removeEventListener('touchend', onTouchEnd);
          finishDrag();
        };

        el.addEventListener('mousedown', e => {
          dragging = true; moved = false; startX = e.clientX; startY = e.clientY;
          el.style.zIndex = '40';
          window.addEventListener('mousemove', onPointerMove);
          window.addEventListener('mouseup', onMouseUp);
        });
        el.addEventListener('touchstart', e => {
          dragging = true; moved = false;
          const pt = e.touches[0];
          startX = pt.clientX; startY = pt.clientY;
          el.style.zIndex = '40';
          window.addEventListener('touchmove', onPointerMove, { passive: true });
          window.addEventListener('touchend', onTouchEnd);
        }, { passive: true });
      });
    }

    if (footerStatus) {
      footerStatus.textContent = 'Drag or tap available bench players to assign, drag markers to adjust shape, or tap a marker to rename.';
    }
  }

  function render(): void {
    if (!activeState) return;
    if (activeState.mode === 'scrimmage') {
      renderScrimmageModal(activeState);
    } else {
      renderGameDayModal();
    }
  }

  function openLargeFieldModal(opts: LargeFieldOpenOptions): void {
    bindStaticControlsOnce();
    activeState = opts;
    const modal = getModalEl();
    if (modal) modal.classList.add('open');
    syncFullbleedClasses(true);
    render();
  }

  function refreshIfOpen(): void {
    if (isInternalRender || !isOpen()) return;
    render();
  }

  return {
    openLargeFieldModal,
    closeLargeFieldModal,
    refreshIfOpen
  };
}
