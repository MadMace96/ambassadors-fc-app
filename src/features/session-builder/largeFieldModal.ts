import { isMobilePreviewFrame } from '../../core/mobilePreview.ts';
import { FORMATIONS, SCRIMMAGE_FORMATIONS, SCRIMMAGE_PINNY_PALETTES } from '../../shared/constants.ts';
import type { FormationSlot, PlayerRecord, SessionPart } from '../../shared/contracts.ts';
import {
  normalizePlayerPosToken,
  parseSingleRosterEntry
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerFieldDisplayName, formatPlayerShortName } from '../../shared/utils/text.ts';
import { renderLargeFieldGamedayView } from './largeFieldGamedayView.ts';
import {
  clearLargeFieldPortraitUi,
  ensureLargeFieldPortraitTabsBar,
  renderLargeFieldDetailsPanel,
  renderLargeFieldHeaderTeamSlots,
  type LargeFieldPortraitTab
} from './largeFieldPortraitUi.ts';
import { getPositionFullLabel, inferPositionFromPitchCoords } from '../../shared/utils/pitchTacticalZones.ts';
import { assignPlayerToMatchingScrimmageSlot, buildDefaultScrimmageSlots, ensureScrimmagePartState, getScrimmagePinnyPalette, getScrimmagePoolPlayers, normalizeScrimmageTitle, renderScrimmageSidePitchHtml } from './scrimmageHelpers.ts';
import {
  assignPlayerToScrimmageSlotOrExpand,
  clearSelectedScrimmagePitchSwap,
  getSelectedScrimmagePitchSwap,
  movePlayerToBenchOnScrimmage,
  moveScrimmageSlotToCoords,
  parseScrimmageDragData,
  setSelectedScrimmagePitchSwap,
  swapScrimmagePitchSlots,
  toastScrimmagePlacement
} from './scrimmageSwapHelpers.ts';

import {
  enterGamedayFullscreenOnLineup,
  isGamedayFullscreen,
  registerGamedayLineupFsBridge,
  setGamedayFullscreen
} from '../gameday/gamedayFullscreen.ts';

export type LargeFieldOpenOptions =
  | { mode: 'scrimmage'; partIdx: number; side: 'navy' | 'white' }
  | { mode: 'gameday'; fromUnifiedFullscreen?: boolean };

export interface LargeFieldModalContext {
  getActiveTeamName: () => string;
  getRosterPlayers: () => Array<PlayerRecord & Record<string, any>>;
  getCurrentSessionParts: () => Array<SessionPart & Record<string, any>>;
  getSelectedBenchPlayer: () => string | null;
  setSelectedBenchPlayer: (name: string | null) => void;
  getSelectedBenchPartIdx: () => number;
  setSelectedBenchPartIdx: (idx: number) => void;
  isScrimmageReadOnly: () => boolean;
  canUnlockScrimmageEdit?: () => boolean;
  onToggleScrimmageEditMode?: (unlocked: boolean) => void;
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

export function createLargeFieldModalController(ctx: LargeFieldModalContext) {
  let activeState: LargeFieldOpenOptions | null = null;
  let controlsBound = false;
  let isInternalRender = false;
  let activePortraitTab: LargeFieldPortraitTab = 'fields';
  let isPortraitView = false;
  let didAutoRotateLandscape = false;

  const getModalEl = () => document.getElementById('scrimmageLargeFieldModal');

  const isOpen = (): boolean => Boolean(getModalEl()?.classList.contains('open') && activeState);

  function syncFullbleedClasses(active: boolean): void {
    const modal = getModalEl();
    const box = modal ? (modal.querySelector('.scrimmage-large-modal-box') as HTMLElement | null) : null;
    if (box) {
      box.classList.toggle('is-fullbleed', active);
      box.classList.toggle('is-portrait-mode', active && isPortraitView);
      if (active) box.setAttribute('data-lf-orientation', isPortraitView ? 'portrait' : 'landscape');
      else box.removeAttribute('data-lf-orientation');
    }
    document.body.classList.toggle('large-field-fullbleed', active);
  }

  function isCompactTouchViewport(): boolean {
    if (typeof window === 'undefined') return false;
    return (
      isMobilePreviewFrame() ||
      window.innerWidth <= 960 ||
      window.innerHeight <= 540 ||
      window.innerHeight > window.innerWidth ||
      Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    );
  }

  function requestLandscapeOrientation(): void {
    if (typeof window === 'undefined') return;
    didAutoRotateLandscape = true;
    try {
      if (window.parent && window.parent !== window) {
        const targetOrigin =
          window.location.origin && window.location.origin !== 'null' ? window.location.origin : '*';
        window.parent.postMessage({ type: 'afc:mobile-preview-orientation', orientation: 'landscape' }, targetOrigin);
      }
    } catch {
      /* ignore cross-origin */
    }
    const lockLandscape = () => {
      try {
        const ori = (window.screen as unknown as { orientation?: { lock?: (mode: string) => Promise<void> } })?.orientation;
        if (ori && typeof ori.lock === 'function') {
          void ori.lock('landscape').catch(() => {});
        }
      } catch {
        /* ignore */
      }
    };
    if (!isMobilePreviewFrame() && typeof document !== 'undefined') {
      const targetEl = (getModalEl() || document.documentElement) as HTMLElement & {
        requestFullscreen?: () => Promise<void>;
        webkitRequestFullscreen?: () => Promise<void>;
      };
      const reqFs = targetEl?.requestFullscreen || targetEl?.webkitRequestFullscreen;
      if (!document.fullscreenElement && typeof reqFs === 'function') {
        try {
          void Promise.resolve(reqFs.call(targetEl))
            .catch(() => {})
            .finally(lockLandscape);
          return;
        } catch {
          /* fall through */
        }
      }
    }
    lockLandscape();
  }

  function restoreOrientationOnClose(): void {
    if (typeof window === 'undefined') return;
    if (didAutoRotateLandscape) {
      didAutoRotateLandscape = false;
      try {
        if (window.parent && window.parent !== window) {
          const targetOrigin =
            window.location.origin && window.location.origin !== 'null' ? window.location.origin : '*';
          window.parent.postMessage({ type: 'afc:mobile-preview-orientation', orientation: 'restore' }, targetOrigin);
        }
      } catch {
        /* ignore cross-origin */
      }
    }
    try {
      const ori = (window.screen as unknown as { orientation?: { unlock?: () => void } })?.orientation;
      if (ori && typeof ori.unlock === 'function') ori.unlock();
    } catch {
      /* ignore */
    }
    try {
      if (typeof document !== 'undefined' && document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        void document.exitFullscreen().catch(() => {});
      }
    } catch {
      /* ignore */
    }
  }

  function syncSideTabsPlacement(placeBelowPortraitTabs: boolean): void {
    const sideTabsEl = document.getElementById('largeFieldSideTabs');
    if (!sideTabsEl) return;
    const boxEl = getModalEl()?.querySelector('.scrimmage-large-modal-box') as HTMLElement | null;
    const portraitBar = document.getElementById('largeFieldPortraitTabsBar');
    const bodyEl = document.getElementById('largeFieldModalBody');
    const hdrControls = boxEl?.querySelector('.scrimmage-large-header-controls') as HTMLElement | null;
    const toolbarEl = document.getElementById('largeFieldToolbarControls');

    if (placeBelowPortraitTabs && boxEl && bodyEl && bodyEl.parentElement === boxEl) {
      if (portraitBar && portraitBar.parentElement === boxEl) {
        if (sideTabsEl.previousElementSibling !== portraitBar) {
          boxEl.insertBefore(sideTabsEl, portraitBar.nextSibling);
        }
      } else if (sideTabsEl.parentElement !== boxEl) {
        boxEl.insertBefore(sideTabsEl, bodyEl);
      }
      return;
    }

    if (hdrControls && sideTabsEl.parentElement !== hdrControls) {
      if (toolbarEl && toolbarEl.parentElement === hdrControls) {
        hdrControls.insertBefore(sideTabsEl, toolbarEl);
      } else {
        hdrControls.insertBefore(sideTabsEl, hdrControls.firstChild);
      }
    }
  }

  function closeLargeFieldModal(closeOpts?: { keepUnifiedFullscreen?: boolean }): void {
    const modal = getModalEl();
    const wasUnifiedGd = Boolean(modal?.classList.contains('is-gd-unified-fs'));
    const keepUnified = Boolean(closeOpts?.keepUnifiedFullscreen);
    if (modal) modal.classList.remove('is-gd-unified-fs');
    syncFullbleedClasses(false);
    if (!keepUnified) {
      restoreOrientationOnClose();
    }
    const box = modal?.querySelector('.scrimmage-large-modal-box') as HTMLElement | null;
    if (box) box.removeAttribute('data-lf-side-mode');
    syncSideTabsPlacement(false);
    clearLargeFieldPortraitUi(box);
    ctx.setSelectedBenchPlayer(null);
    ctx.setSelectedBenchPartIdx(-1);
    clearSelectedScrimmagePitchSwap();
    if (modal) modal.classList.remove('open');
    const prevMode = activeState?.mode;
    activeState = null;
    if (prevMode === 'scrimmage') ctx.renderSessionParts();
    else if (prevMode === 'gameday') ctx.renderGamePitch();
    if (!keepUnified && wasUnifiedGd && isGamedayFullscreen()) {
      setGamedayFullscreen(false);
    }
  }

  function bindStaticControlsOnce(): void {
    if (controlsBound) return;
    controlsBound = true;
    const modal = getModalEl();
    const closeBtn = document.getElementById('closeLargeFieldModalBtn');
    const doneBtn = document.getElementById('doneLargeFieldModalBtn');
    if (closeBtn) closeBtn.onclick = () => closeLargeFieldModal();
    if (doneBtn) doneBtn.onclick = () => closeLargeFieldModal();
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
    const navyFormation = part.scrimmageNavyFormation || '4-4-2 Flat';
    const whiteFormation = part.scrimmageWhiteFormation || '4-4-2 Diamond';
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

    isPortraitView = true;
    const boxEl = getModalEl()?.querySelector('.scrimmage-large-modal-box') as HTMLElement | null;
    if (boxEl) {
      boxEl.classList.remove('is-gameday-mode');
      boxEl.classList.add('is-portrait-mode');
      boxEl.setAttribute('data-lf-orientation', 'portrait');
      boxEl.setAttribute('data-lf-side-mode', 'both');
    }
    const hdrControls = boxEl?.querySelector('.scrimmage-large-header-controls') as HTMLElement | null;
    const closeHeaderBtn = document.getElementById('closeLargeFieldModalBtn');
    document.getElementById('lfToggleLayoutOrientationBtn')?.remove();
    const canUnlockEdit = Boolean(isReadOnly && ctx.canUnlockScrimmageEdit?.() && ctx.onToggleScrimmageEditMode);
    let hdrEditBtn = document.getElementById('lfHeaderEditBtn') as HTMLButtonElement | null;
    if (hdrControls && (canUnlockEdit || (!isReadOnly && isSaveOnly))) {
      if (!hdrEditBtn) {
        hdrEditBtn = document.createElement('button');
        hdrEditBtn.type = 'button';
        hdrEditBtn.id = 'lfHeaderEditBtn';
      }
      if (closeHeaderBtn && closeHeaderBtn.parentElement === hdrControls) {
        if (hdrEditBtn.parentElement !== hdrControls || hdrEditBtn.nextElementSibling !== closeHeaderBtn) {
          hdrControls.insertBefore(hdrEditBtn, closeHeaderBtn);
        }
      } else if (hdrEditBtn.parentElement !== hdrControls) {
        hdrControls.appendChild(hdrEditBtn);
      }
      if (isReadOnly) {
        hdrEditBtn.className = 'btn btn-outline btn-sm lf-hdr-edit-btn';
        hdrEditBtn.innerHTML = '&#9998; Edit';
        hdrEditBtn.title = 'Unlock scrimmage lineup & field editing';
        hdrEditBtn.onclick = () => {
          ctx.onToggleScrimmageEditMode?.(true);
          render();
        };
      } else {
        hdrEditBtn.className = 'btn btn-emerald btn-sm lf-hdr-edit-btn';
        hdrEditBtn.innerHTML = '&#10003; Save';
        hdrEditBtn.title = 'Save scrimmage lineup changes';
        hdrEditBtn.onclick = async () => {
          await ctx.onSaveScrimmageLineupOnly();
          render();
        };
      }
    } else if (hdrEditBtn) {
      hdrEditBtn.remove();
    }
    const railEl = document.getElementById('largeFieldGameActionsRail');
    if (railEl) { railEl.style.display = 'none'; railEl.innerHTML = ''; }
    if (modalBodyEl) {
      modalBodyEl.className = 'scrimmage-large-body is-dual-scrimmage';
    }
    ensureLargeFieldPortraitTabsBar({
      modalBoxEl: boxEl,
      activeTab: activePortraitTab,
      isReadOnly,
      onSelectTab: tab => {
        activePortraitTab = tab;
        render();
      }
    });
    const updateSideColor = (side: 'navy' | 'white', nextColor: string) => {
      if (side === 'navy') part.scrimmageNavyColor = nextColor;
      else part.scrimmageWhiteColor = nextColor;
      ctx.markSessionDirty(true);
      syncUnderlyingBoard();
      render();
    };
    const updateSideFormation = (side: 'navy' | 'white', nextForm: string) => {
      if (side === 'navy') {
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
    const clearSingleSide = (side: 'navy' | 'white') => {
      if (side === 'navy') {
        part.scrimmageNavy = [];
        part.scrimmageNavySlots = buildDefaultScrimmageSlots(part.scrimmageNavyFormation || '4-4-2 Flat', 'navy', [], part, rosterPlayers);
      } else {
        part.scrimmageWhite = [];
        part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation || '4-4-2 Diamond', 'white', [], part, rosterPlayers);
      }
      ctx.markSessionDirty(true);
      syncUnderlyingBoard();
      render();
      ctx.showToast('Cleared ' + (side === 'navy' ? navyPalette.label : whitePalette.label) + ' back to bench.');
    };
    renderLargeFieldHeaderTeamSlots(
      boxEl,
      {
        side: 'navy',
        palette: navyPalette,
        count: navyList.length,
        formation: navyFormation,
        isReadOnly,
        onChangeColor: c => updateSideColor('navy', c),
        onChangeFormation: f => updateSideFormation('navy', f),
        onClearSide: () => clearSingleSide('navy')
      },
      {
        side: 'white',
        palette: whitePalette,
        count: whiteList.length,
        formation: whiteFormation,
        isReadOnly,
        onChangeColor: c => updateSideColor('white', c),
        onChangeFormation: f => updateSideFormation('white', f),
        onClearSide: () => clearSingleSide('white')
      }
    );
    syncSideTabsPlacement(false);
    if (modeBadge) {
      modeBadge.textContent = isReadOnly ? 'SCRIMMAGE (VIEW ONLY)' : 'SCRIMMAGE EDITOR';
      modeBadge.className = 'badge badge-navy';
    }
    if (titleEl) {
      titleEl.textContent = normalizeScrimmageTitle(part.title);
    }

    if (sideTabsEl) {
      sideTabsEl.innerHTML = '';
    }

    const triggerAutoSplit = () => {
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
      part.scrimmageNavySlots = buildDefaultScrimmageSlots(part.scrimmageNavyFormation || '4-4-2 Flat', 'navy', nList, part, rosterPlayers);
      part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation || '4-4-2 Diamond', 'white', wList, part, rosterPlayers);
      ctx.markSessionDirty(true);
      syncUnderlyingBoard();
      render();
      ctx.showToast('Auto-split players onto ' + navyPalette.label + ' (' + nList.length + ') & ' + whitePalette.label + ' (' + wList.length + ')!');
    };

    const triggerClearBoth = () => {
      part.scrimmageNavy = [];
      part.scrimmageWhite = [];
      part.scrimmageNavySlots = buildDefaultScrimmageSlots(part.scrimmageNavyFormation || '4-4-2 Flat', 'navy', [], part, rosterPlayers);
      part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation || '4-4-2 Diamond', 'white', [], part, rosterPlayers);
      ctx.markSessionDirty(true);
      syncUnderlyingBoard();
      render();
      ctx.showToast('Cleared both fields back to bench.');
    };

    if (toolbarEl) {
      toolbarEl.innerHTML = isReadOnly
        ? '<span class="badge badge-navy">' + escapeHtml(navyPalette.shortLabel) + ' (' + navyList.length + ') vs ' + escapeHtml(whitePalette.shortLabel) + ' (' + whiteList.length + ')</span>'
        : '<button type="button" class="btn btn-primary btn-sm" id="lfAutoSplitBtn">Auto-Split Fields</button>' +
          '<button type="button" class="btn btn-outline btn-sm" id="lfClearBothBtn">Clear Both</button>';

      const autoBtn = document.getElementById('lfAutoSplitBtn');
      if (autoBtn) autoBtn.onclick = triggerAutoSplit;
      const clrBothBtn = document.getElementById('lfClearBothBtn');
      if (clrBothBtn) clrBothBtn.onclick = triggerClearBoth;
    }

    const buildSideStageHtml = (side: 'navy' | 'white') => {
      const isNavy = side === 'navy';
      const pal = isNavy ? navyPalette : whitePalette;
      const list = isNavy ? navyList : whiteList;
      const form = isNavy ? navyFormation : whiteFormation;
      const slots = isNavy ? navySlots : whiteSlots;
      return (
        '<div class="lf-side-stage-header" style="border-top:3px solid ' + escapeHtml(pal.accentColor) + ';">' +
          '<span class="lf-side-title">' + (isReadOnly ? escapeHtml(pal.shortLabel) + ' (' + list.length + ')' : list.length + ' Players') + '</span>' +
          '<div class="lf-side-pickers">' +
            (isReadOnly
              ? '<span class="badge badge-navy">' + escapeHtml(form) + '</span>'
              : '<div class="team-shape-picker lf-compact-picker">' +
                  '<select class="lf-side-color-select" data-side="' + side + '" aria-label="' + escapeHtml(pal.label) + ' Color">' +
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

    document.getElementById('lfPortraitPickBanner')?.remove();

    if (pitchStageLeft) {
      pitchStageLeft.style.display = '';
      pitchStageLeft.style.setProperty('--lf-team-accent', navyPalette.accentColor);
      pitchStageLeft.className = 'scrimmage-large-pitch-stage is-left-stage is-active-portrait-side';
      pitchStageLeft.innerHTML = buildSideStageHtml('navy');
    }
    if (pitchStageRight) {
      pitchStageRight.style.display = '';
      pitchStageRight.style.setProperty('--lf-team-accent', whitePalette.accentColor);
      pitchStageRight.className = 'scrimmage-large-pitch-stage is-right-stage is-active-portrait-side';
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
            part.scrimmageNavySlots = buildDefaultScrimmageSlots(part.scrimmageNavyFormation || '4-4-2 Flat', 'navy', [], part, rosterPlayers);
          } else {
            part.scrimmageWhite = [];
            part.scrimmageWhiteSlots = buildDefaultScrimmageSlots(part.scrimmageWhiteFormation || '4-4-2 Diamond', 'white', [], part, rosterPlayers);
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
            '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escapeHtml(formatPlayerFieldDisplayName(p.name, p.nickname)) + '</span>' +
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
                  escapeHtml(formatPlayerFieldDisplayName(name, poolPlayers.find(pl => pl.name === name)?.nickname)) +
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
          '<span class="lf-sidebar-heading" style="font-size:0.76rem;font-weight:900;text-transform:uppercase;color:#0A2647;">Bench / Roster</span>' +
          '<span class="badge badge-emerald">' + unassignedPool.length + ' / ' + poolPlayers.length + '</span>' +
        '</div>' +
        (!isReadOnly
          ? '<div class="lf-portrait-lineup-toolbar lf-portrait-only">' +
              '<button type="button" class="btn btn-primary btn-sm" id="lfPortraitAutoSplitBtn">Auto-Split</button>' +
              '<button type="button" class="btn btn-outline btn-sm" id="lfPortraitClearBothBtn">Clear Both</button>' +
              (isSaveOnly
                ? '<button type="button" class="btn btn-emerald btn-sm" id="lfPortraitSaveLineupBtn">&#10003; Save Lineup</button>'
                : '') +
            '</div>'
          : '') +
        (activeBenchPick
          ? '<div style="background:#eff6ff;border:1px solid #93c5fd;border-radius:8px;padding:6px 8px;font-size:0.71rem;font-weight:800;color:#0A2647;display:flex;align-items:center;justify-content:space-between;gap:5px;flex-shrink:0;">' +
              '<span>Picked: <strong>' + escapeHtml(formatPlayerShortName(activeBenchPick)) + '</strong> — tap either field</span>' +
              '<button type="button" class="btn btn-outline btn-sm" id="lfCancelPickBtn" style="padding:2px 6px;font-size:0.64rem;">Cancel</button>' +
            '</div>'
          : (() => {
              const sw = getSelectedScrimmagePitchSwap();
              const swSlot = !isReadOnly && sw && sw.partIdx === opts.partIdx ? (sw.side === 'white' ? whiteSlots : navySlots)[sw.slotIdx] : null;
              return swSlot
                ? '<div style="background:#eff6ff;border:1px solid #38bdf8;border-radius:8px;padding:6px 8px;font-size:0.71rem;font-weight:800;color:#0A2647;display:flex;align-items:center;justify-content:space-between;gap:5px;flex-shrink:0;">' +
                    '<span>Swapping: <strong>' + escapeHtml(formatPlayerShortName(swSlot.playerName || 'Open')) + ' (' + escapeHtml(swSlot.pos) + ')</strong></span>' +
                    '<button type="button" class="btn btn-outline btn-sm" id="lfCancelSwapBtn" style="padding:2px 6px;font-size:0.64rem;">Cancel</button>' +
                  '</div>'
                : '';
            })()) +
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
        '<div id="lfBenchChipsList" class="lf-bench-chips-list">' +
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
        '</div>';

      const portraitAutoBtn = document.getElementById('lfPortraitAutoSplitBtn');
      if (portraitAutoBtn) portraitAutoBtn.onclick = triggerAutoSplit;
      const portraitClrBtn = document.getElementById('lfPortraitClearBothBtn');
      if (portraitClrBtn) portraitClrBtn.onclick = triggerClearBoth;
      const portraitSaveBtn = document.getElementById('lfPortraitSaveLineupBtn');
      if (portraitSaveBtn) {
        portraitSaveBtn.onclick = async () => {
          await ctx.onSaveScrimmageLineupOnly();
          render();
        };
      }

      const cancelPickBtn = document.getElementById('lfCancelPickBtn');
      if (cancelPickBtn) {
        cancelPickBtn.onclick = () => {
          ctx.setSelectedBenchPlayer(null);
          ctx.setSelectedBenchPartIdx(-1);
          syncUnderlyingBoard();
          render();
        };
      }
      const cancelSwapBtn = document.getElementById('lfCancelSwapBtn');
      if (cancelSwapBtn) {
        cancelSwapBtn.onclick = () => {
          clearSelectedScrimmagePitchSwap();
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
          movePlayerToBenchOnScrimmage(part, guestName);
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
          ctx.showToast('Removed temporary player ' + guestName);
        };
      });

      sidebarEl.querySelectorAll('.lf-bench-player-btn').forEach(node => {
        (node as HTMLButtonElement).onclick = () => {
          const name = node.getAttribute('data-player') || '';
          movePlayerToBenchOnScrimmage(part, name);
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
        };
      });

      sidebarEl.querySelectorAll('.lf-swap-side-btn').forEach(node => {
        (node as HTMLButtonElement).onclick = () => {
          const name = node.getAttribute('data-player') || '';
          const targetSide = node.getAttribute('data-target-side') === 'white' ? 'white' : 'navy';
          assignPlayerToScrimmageSlotOrExpand(part, targetSide, name, null, rosterPlayers);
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

    const detailsEl = document.getElementById('largeFieldDetailsPanel');
    if (!detailsEl || !detailsEl.contains(document.activeElement)) {
      renderLargeFieldDetailsPanel({
        modalBodyEl,
        part,
        partIdx: opts.partIdx,
        isReadOnly,
        onChangeMeta: () => {
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
        },
        onChangeRichField: () => {
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
        }
      });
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
      const res = assignPlayerToScrimmageSlotOrExpand(part, side, playerName, null, rosterPlayers, { x: pctX, y: pctY });
      ctx.markSessionDirty(true);
      return res;
    };

    const toastLfPlacement = (side: 'navy' | 'white', name: string, res: ReturnType<typeof placeAtCoords>) => {
      toastScrimmagePlacement({ sideLabel: getSideLabel(side), playerName: name, res, showToast: ctx.showToast });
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
      const { name } = parseScrimmageDragData(e.dataTransfer);
      if (!name) return;
      movePlayerToBenchOnScrimmage(part, name);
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
          assignPlayerToScrimmageSlotOrExpand(part, targetSide, playerName, targetSlotIdx, rosterPlayers);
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
        if (ctx.getSelectedBenchPartIdx() === partIdx && pick) {
          const res = placeAtCoords(pitchEl, side, pick, e.clientX, e.clientY);
          ctx.setSelectedBenchPlayer(null);
          ctx.setSelectedBenchPartIdx(-1);
          syncUnderlyingBoard();
          render();
          toastLfPlacement(side, pick, res);
          return;
        }
        const sw = getSelectedScrimmagePitchSwap();
        if (sw && sw.partIdx === partIdx) {
          const rect = pitchEl.getBoundingClientRect();
          const pctX = Math.round(Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
          const pctY = Math.round(Math.max(6, Math.min(94, ((e.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
          if (sw.side === side) {
            const movedRes = moveScrimmageSlotToCoords({ part, side, slotIdx: sw.slotIdx, x: pctX, y: pctY });
            clearSelectedScrimmagePitchSwap();
            ctx.markSessionDirty(true);
            syncUnderlyingBoard();
            render();
            if (movedRes) ctx.showToast('Moved ' + formatPlayerShortName(movedRes.playerName || 'slot') + ' to ' + movedRes.label + ' (' + movedRes.pos + ')');
          } else {
            const fromName = getSlotsForSide(sw.side)[sw.slotIdx]?.playerName || '';
            clearSelectedScrimmagePitchSwap();
            if (fromName) {
              const res = placeAtCoords(pitchEl, side, fromName, e.clientX, e.clientY);
              syncUnderlyingBoard();
              render();
              toastLfPlacement(side, fromName, res);
            }
          }
        }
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
        clearSelectedScrimmagePitchSwap();
        const { meta, name } = parseScrimmageDragData(e.dataTransfer);
        const rect = pitchEl.getBoundingClientRect();
        const pctX = Math.round(Math.max(8, Math.min(92, ((e.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
        const pctY = Math.round(Math.max(6, Math.min(94, ((e.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
        if (meta && meta.fromSide === side && typeof meta.fromSlotIdx === 'number' && slots[meta.fromSlotIdx]) {
          const movedRes = moveScrimmageSlotToCoords({ part, side, slotIdx: meta.fromSlotIdx, x: pctX, y: pctY });
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
          if (movedRes?.playerName) ctx.showToast('Moved ' + formatPlayerShortName(movedRes.playerName) + ' to ' + movedRes.label + ' (' + movedRes.pos + ')');
          return;
        }
        if (!name) return;
        const res = placeAtCoords(pitchEl, side, name, e.clientX, e.clientY);
        ctx.setSelectedBenchPlayer(null);
        ctx.setSelectedBenchPartIdx(-1);
        syncUnderlyingBoard();
        render();
        toastLfPlacement(side, name, res);
      };

      pitchEl.querySelectorAll('.scrimmage-pitch-token').forEach(node => {
        const tokEl = node as HTMLElement;
        const sIdx = parseInt(tokEl.getAttribute('data-slot-idx') || '-1', 10);
        const slot = slots[sIdx];
        const tokName = slot && slot.playerName ? slot.playerName : '';

        tokEl.onclick = e => {
          e.stopPropagation();
          const pick = ctx.getSelectedBenchPlayer();
          if (ctx.getSelectedBenchPartIdx() === partIdx && pick) {
            clearSelectedScrimmagePitchSwap();
            assignPlayerToScrimmageSlotOrExpand(part, side, pick, sIdx, rosterPlayers);
            ctx.markSessionDirty(true);
            ctx.setSelectedBenchPlayer(null);
            ctx.setSelectedBenchPartIdx(-1);
            syncUnderlyingBoard();
            render();
            ctx.showToast('Placed ' + formatPlayerShortName(pick) + ' at ' + getPositionFullLabel(slot?.pos) + ' (' + (slot?.pos || '') + ')');
            return;
          }
          const sw = getSelectedScrimmagePitchSwap();
          if (!sw || sw.partIdx !== partIdx) {
            if (!tokName) return;
            setSelectedScrimmagePitchSwap({ partIdx, side, slotIdx: sIdx });
            syncUnderlyingBoard();
            render();
            return;
          }
          if (sw.side === side && sw.slotIdx === sIdx) {
            clearSelectedScrimmagePitchSwap();
            syncUnderlyingBoard();
            render();
            return;
          }
          const swapRes = swapScrimmagePitchSlots({ part, fromSide: sw.side, fromSlotIdx: sw.slotIdx, toSide: side, toSlotIdx: sIdx });
          clearSelectedScrimmagePitchSwap();
          if (swapRes) {
            ctx.markSessionDirty(true);
            syncUnderlyingBoard();
            render();
            ctx.showToast(
              swapRes.playerA && swapRes.playerB
                ? 'Swapped ' + formatPlayerShortName(swapRes.playerA) + ' & ' + formatPlayerShortName(swapRes.playerB)
                : 'Moved ' + formatPlayerShortName(swapRes.playerA || swapRes.playerB) + ' to ' + getPositionFullLabel(swapRes.toPos)
            );
          }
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
          clearSelectedScrimmagePitchSwap();
          const { meta, name } = parseScrimmageDragData((e as DragEvent).dataTransfer);
          if (meta && (meta.fromSide === 'navy' || meta.fromSide === 'white') && typeof meta.fromSlotIdx === 'number' && slot) {
            if (meta.fromSide === side && meta.fromSlotIdx === sIdx) return;
            const swapRes = swapScrimmagePitchSlots({ part, fromSide: meta.fromSide, fromSlotIdx: meta.fromSlotIdx, toSide: side, toSlotIdx: sIdx });
            if (swapRes) {
              ctx.markSessionDirty(true);
              syncUnderlyingBoard();
              render();
              ctx.showToast(
                swapRes.playerA && swapRes.playerB
                  ? 'Swapped ' + formatPlayerShortName(swapRes.playerA) + ' & ' + formatPlayerShortName(swapRes.playerB)
                  : 'Moved ' + formatPlayerShortName(swapRes.playerA || swapRes.playerB) + ' to ' + getPositionFullLabel(swapRes.toPos)
              );
            }
            return;
          }
          if (!name) return;
          assignPlayerToScrimmageSlotOrExpand(part, side, name, sIdx, rosterPlayers);
          ctx.markSessionDirty(true);
          syncUnderlyingBoard();
          render();
          ctx.showToast('Placed ' + formatPlayerShortName(name) + ' at ' + getPositionFullLabel(slot?.pos));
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
            slot.pos = inferPositionFromPitchCoords(slot.x, slot.y).pos;
            tokEl.style.left = slot.x + '%';
            tokEl.style.top = slot.y + '%';
          }
        }, { passive: true });
        tokEl.addEventListener('touchend', e => {
          if (!td) return;
          td = false;
          tokEl.style.zIndex = '10';
          if (!tm || !slot) return;
          clearSelectedScrimmagePitchSwap();
          ctx.markSessionDirty(true);
          const pt = (e as TouchEvent).changedTouches?.[0];
          if (!pt) { syncUnderlyingBoard(); render(); return; }
          const elUnder = document.elementFromPoint(pt.clientX, pt.clientY);
          const otherPitch = elUnder?.closest('.scrimmage-pitch') as HTMLElement | null;
          const otherSide = otherPitch ? (otherPitch.getAttribute('data-side') === 'white' ? 'white' : 'navy') : null;
          if (elUnder && elUnder.closest('.scrimmage-large-sidebar') && slot.playerName) {
            const removed = slot.playerName;
            movePlayerToBenchOnScrimmage(part, removed);
            syncUnderlyingBoard();
            render();
            ctx.showToast('Moved ' + formatPlayerShortName(removed) + ' to Bench');
          } else if (otherPitch && otherSide && otherSide !== side && slot.playerName) {
            const movedPlayer = slot.playerName;
            const res = placeAtCoords(otherPitch, otherSide, movedPlayer, pt.clientX, pt.clientY);
            syncUnderlyingBoard();
            render();
            toastLfPlacement(otherSide, movedPlayer, res);
          } else {
            syncUnderlyingBoard();
            render();
            if (slot.playerName) ctx.showToast('Moved ' + formatPlayerShortName(slot.playerName) + ' to ' + getPositionFullLabel(slot.pos) + ' (' + slot.pos + ')');
          }
        });
      });
    });
  }

  function renderGameDayModal(): void {
    const boxEl = getModalEl()?.querySelector('.scrimmage-large-modal-box') as HTMLElement | null;
    if (boxEl) {
      boxEl.removeAttribute('data-lf-side-mode');
      boxEl.classList.toggle('is-portrait-mode', false);
      boxEl.setAttribute('data-lf-orientation', 'landscape');
    }
    const pitchStageLeft = document.getElementById('largeFieldPitchStage');
    const pitchStageRight = document.getElementById('largeFieldPitchStageRight');
    pitchStageLeft?.style.removeProperty('--lf-team-accent');
    pitchStageRight?.style.removeProperty('--lf-team-accent');
    document.getElementById('lfHeaderEditBtn')?.remove();
    document.getElementById('lfToggleLayoutOrientationBtn')?.remove();
    syncSideTabsPlacement(false);
    clearLargeFieldPortraitUi(boxEl);
    renderLargeFieldGamedayView({
      ctx,
      syncUnderlyingBoard,
      render
    });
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
    if (opts.mode === 'gameday' && !opts.fromUnifiedFullscreen) {
      enterGamedayFullscreenOnLineup();
      return;
    }
    const modal = getModalEl();
    activeState = opts;
    if (opts.mode === 'gameday') {
      isPortraitView = false;
      if (modal) modal.classList.add('is-gd-unified-fs');
    } else {
      isPortraitView = true;
      activePortraitTab = 'fields';
      if (modal) modal.classList.remove('is-gd-unified-fs');
      if (isCompactTouchViewport()) {
        requestLandscapeOrientation();
      }
    }
    if (modal) modal.classList.add('open');
    syncFullbleedClasses(true);
    render();
  }

  function refreshIfOpen(): void {
    if (isInternalRender || !isOpen()) return;
    render();
  }

  registerGamedayLineupFsBridge({
    openLineup: () => openLargeFieldModal({ mode: 'gameday', fromUnifiedFullscreen: true }),
    closeLineup: () => closeLargeFieldModal({ keepUnifiedFullscreen: true }),
    isLineupOpen: () => Boolean(isOpen() && activeState?.mode === 'gameday')
  });

  return {
    openLargeFieldModal,
    closeLargeFieldModal,
    refreshIfOpen
  };
}
