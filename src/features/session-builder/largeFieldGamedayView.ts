import { FORMATIONS } from '../../shared/constants.ts';
import type { FormationSlot } from '../../shared/contracts.ts';
import { assignPlayersToSlotsByPosition } from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerFieldDisplayName, formatPlayerShortName } from '../../shared/utils/text.ts';
import {
  clearSelectedGameSwap,
  placeGameDayBenchPlayer,
  toastGamePlacementResult
} from '../gameday/pitchInteractions.ts';
import { isGameDayReadOnly } from '../gameday/gamedayBannerUi.ts';
import { getEligibleGameDayPlayers } from '../gameday/pitchRenderer.ts';
import { renderAndBindLargeGamePitch } from './largeFieldGamedayPitch.ts';
import type { LargeFieldModalContext } from './largeFieldModal.ts';

export interface LargeFieldGamedayViewParams {
  ctx: LargeFieldModalContext;
  syncUnderlyingBoard: () => void;
  render: () => void;
}

const GAME_FORMATION_GROUPS = [
  {
    label: 'Indoor & Small-Sided',
    items: [
      { value: '4-3-2', label: '4-3-2 (10v10)' },
      { value: '4-2-3', label: '4-2-3 (10v10)' },
      { value: '4-4-1', label: '4-4-1 (10v10)' },
      { value: '3-4-2', label: '3-4-2 (10v10)' },
      { value: '4-2-2', label: '4-2-2 (9v9)' },
      { value: '3-4-1', label: '3-4-1 (9v9)' },
      { value: '3-3-1', label: '3-3-1 (8v8)' },
      { value: '3-2-2', label: '3-2-2 (8v8)' },
      { value: '3-2-1', label: '3-2-1 (7v7)' },
      { value: '2-3-1', label: '2-3-1 (7v7)' },
      { value: '2-2-1', label: '2-2-1 (6v6)' }
    ]
  },
  {
    label: 'Outdoor 11v11',
    items: [
      { value: '4-4-2 Flat', label: '4-4-2 Flat' },
      { value: '4-4-2 Diamond', label: '4-4-2 Diamond' },
      { value: '4-3-3', label: '4-3-3' },
      { value: '4-1-2-3', label: '4-1-2-3' },
      { value: '3-5-2', label: '3-5-2' },
      { value: '3-4-3', label: '3-4-3' }
    ]
  }
];

export function renderLargeFieldGamedayView(params: LargeFieldGamedayViewParams): void {
  const { ctx, syncUnderlyingBoard, render } = params;
  const isReadOnly = isGameDayReadOnly();
  const activeHalf = ctx.getActiveHalf();
  const tokens = ctx.getGameLineups()[activeHalf] || [];
  const includeTrainOnly = typeof ctx.getIncludeTrainOnlyInGame === 'function' ? ctx.getIncludeTrainOnlyInGame() : false;
  const gameRoster = getEligibleGameDayPlayers(ctx.getGameRosterPlayers(), includeTrainOnly);
  const gameFormSel = document.getElementById('gameFormationSelect') as HTMLSelectElement | null;
  const oppFormSelMain = document.getElementById('opponentFormationSelect') as HTMLSelectElement | null;
  const formationName = (gameFormSel && gameFormSel.value) || '4-4-2 Flat';
  const oppFormation = ctx.getOpponentFormation() || (oppFormSelMain && oppFormSelMain.value) || '4-3-3';
  const showOverlay = ctx.getShowOpponentOverlay();

  const modalEl = document.getElementById('scrimmageLargeFieldModal');
  const modalBoxEl = modalEl?.querySelector('.scrimmage-large-modal-box') as HTMLElement | null;
  const modalBodyEl = document.getElementById('largeFieldModalBody');
  const modeBadge = document.getElementById('largeFieldModalModeBadge');
  const titleEl = document.getElementById('largeFieldModalTitle');
  const pitchStage = document.getElementById('largeFieldPitchStage');
  const sidebarEl = document.getElementById('largeFieldSidebar');
  const pitchStageRight = document.getElementById('largeFieldPitchStageRight');
  const actionsRail = document.getElementById('largeFieldGameActionsRail');
  const sideTabsEl = document.getElementById('largeFieldSideTabs');
  const toolbarEl = document.getElementById('largeFieldToolbarControls');

  if (modalBoxEl) modalBoxEl.classList.add('is-gameday-mode');
  if (modalBodyEl) modalBodyEl.className = 'scrimmage-large-body is-gameday-layout';
  if (pitchStage) {
    pitchStage.style.display = '';
    pitchStage.className = 'scrimmage-large-pitch-stage';
  }
  if (pitchStageRight) {
    pitchStageRight.style.display = 'none';
    pitchStageRight.innerHTML = '';
  }
  if (actionsRail) {
    actionsRail.style.display = 'none';
    actionsRail.innerHTML = '';
  }

  const teamName = (document.getElementById('gameTeamSelect') as HTMLSelectElement | null)?.value || ctx.getActiveTeamName() || 'Team';
  if (modeBadge) {
    modeBadge.textContent = 'GAME DAY LINEUPS';
    modeBadge.className = 'badge badge-navy';
  }
  if (titleEl) {
    titleEl.textContent = teamName;
  }

  const playerMetaByName = new Map<string, Record<string, any>>();
  ctx.getRosterPlayers().forEach(p => {
    if (p && p.name) playerMetaByName.set(String(p.name).trim().toLowerCase(), p);
  });
  gameRoster.forEach(p => {
    if (p && p.name) {
      const k = String(p.name).trim().toLowerCase();
      playerMetaByName.set(k, { ...(playerMetaByName.get(k) || {}), ...p });
    }
  });

  if (sideTabsEl) {
    sideTabsEl.innerHTML =
      '<div class="lf-gd-half-pills" role="group" aria-label="Active Half">' +
        '<button type="button" class="btn btn-sm ' + (activeHalf === 1 ? 'btn-primary' : 'btn-outline') + '" id="lfHalf1Btn">1st Half</button>' +
        '<button type="button" class="btn btn-sm ' + (activeHalf === 2 ? 'btn-primary' : 'btn-outline') + '" id="lfHalf2Btn">2nd Half</button>' +
      '</div>';

    const selectHalf = (half: 1 | 2) => {
      ctx.setActiveHalf(half);
      const h1 = document.getElementById('selectHalf1Btn');
      const h2 = document.getElementById('selectHalf2Btn');
      if (h1 && h2) {
        h1.className = 'btn btn-sm ' + (half === 1 ? 'btn-primary' : 'btn-outline');
        h2.className = 'btn btn-sm ' + (half === 2 ? 'btn-primary' : 'btn-outline');
      }
      syncUnderlyingBoard();
      render();
    };
    document.getElementById('lfHalf1Btn')?.addEventListener('click', () => selectHalf(1));
    document.getElementById('lfHalf2Btn')?.addEventListener('click', () => selectHalf(2));
  }

  if (toolbarEl) {
    toolbarEl.innerHTML =
      '<select id="lfGameFormationSelect" class="lf-gd-hdr-select" aria-label="Formation"' + (isReadOnly ? ' disabled' : '') + '>' +
        GAME_FORMATION_GROUPS.map(grp =>
          '<optgroup label="' + escapeHtml(grp.label) + '">' +
            grp.items.map(it => '<option value="' + escapeHtml(it.value) + '"' + (formationName === it.value ? ' selected' : '') + '>' + escapeHtml(it.label) + '</option>').join('') +
          '</optgroup>'
        ).join('') +
      '</select>' +
      (isReadOnly
        ? ''
        : '<button type="button" class="btn btn-primary btn-sm" id="lfAutoFillGameBtn">&#9889; Auto-Fill</button>' +
          '<button type="button" class="btn btn-outline btn-sm" id="lfClearGameBtn">Clear</button>');

    if (!isReadOnly) {
      const fSel = document.getElementById('lfGameFormationSelect') as HTMLSelectElement | null;
      if (fSel) {
        fSel.onchange = () => {
          if (gameFormSel) gameFormSel.value = fSel.value;
          const template = FORMATIONS[fSel.value] || FORMATIONS['4-4-2 Flat'];
          const prevNames = (tokens || []).map(t => t.playerName).filter(Boolean);
          const nextSlots = template.map((s, i) => ({ id: 'h' + activeHalf + '_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' }));
          if (prevNames.length > 0) {
            const objs = prevNames.map(n => {
              const found = playerMetaByName.get(String(n).trim().toLowerCase());
              return found ? { ...found, name: String(found.name || n), positions: Array.isArray(found.positions) ? found.positions : [] } : { name: n, positions: [] };
            });
            assignPlayersToSlotsByPosition(nextSlots, objs);
          }
          ctx.getGameLineups()[activeHalf] = nextSlots;
          ctx.markGameDirty(true);
          syncUnderlyingBoard();
          render();
        };
      }

      document.getElementById('lfAutoFillGameBtn')?.addEventListener('click', () => {
        const present = gameRoster.filter(p => (p.attendanceStatus || (p.present ? 'present' : 'unexcused')) === 'present');
        const eligible = present
          .filter(p => p.fitnessStatus !== 'injured' && p.fitnessStatus !== 'out_of_town')
          .sort((a, b) => (a.fitnessStatus === 'limited' ? 1 : 0) - (b.fitnessStatus === 'limited' ? 1 : 0))
          .map(p => {
            const master = playerMetaByName.get(String(p.name || '').trim().toLowerCase());
            return {
              ...p,
              depthRankings: master?.depthRankings || p.depthRankings,
              name: String(p.name || ''),
              positions: Array.isArray(p.positions) ? p.positions : []
            };
          })
          .filter(p => Boolean(p.name));
        assignPlayersToSlotsByPosition(tokens as FormationSlot[], eligible);
        ctx.markGameDirty(true);
        syncUnderlyingBoard();
        render();
        ctx.showToast('Auto-filled ' + (activeHalf === 1 ? '1st' : '2nd') + ' Half lineup!');
      });

      document.getElementById('lfClearGameBtn')?.addEventListener('click', () => {
        const template = FORMATIONS[formationName] || FORMATIONS['4-4-2 Flat'];
        ctx.getGameLineups()[activeHalf] = template.map((s, i) => ({ id: 'h' + activeHalf + '_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' }));
        ctx.markGameDirty(true);
        syncUnderlyingBoard();
        render();
      });
    }
  }

  renderAndBindLargeGamePitch({
    ctx,
    pitchStage,
    tokens,
    formationName,
    oppFormation,
    showOverlay,
    playerMetaByName,
    syncUnderlyingBoard,
    render
  });

  const onPitchNames = new Set(tokens.map(t => t.playerName).filter(Boolean));
  const benchPlayers = gameRoster.filter(
    p => (p.attendanceStatus || (p.present ? 'present' : 'unexcused')) === 'present' && !onPitchNames.has(p.name)
  );
  const assignedTokens = tokens.filter(t => t.playerName);

  if (!sidebarEl) return;

  sidebarEl.innerHTML =
    '<div class="lf-gd-roster-head">' +
      '<span class="lf-sidebar-heading lf-gd-roster-title">Bench / Roster</span>' +
      '<span class="badge badge-emerald">' + benchPlayers.length + ' / ' + gameRoster.length + '</span>' +
    '</div>' +
    '<div class="lf-gd-pane-hint">' + (isReadOnly ? 'View only — coaches manage lineups.' : 'Drag onto a pitch spot or tap to place.') + '</div>' +
    '<div class="lf-gd-sidebar-scroll">' +
      '<div class="lf-gd-roster-cards">' +
        (benchPlayers.length
          ? benchPlayers
              .map(p => {
                const fitBadge =
                  p.fitnessStatus && p.fitnessStatus !== 'fit'
                    ? '<span class="fitness-pill fitness-' + escapeHtml(p.fitnessStatus) + '" style="font-size:0.58rem;padding:1px 5px;">' +
                      (p.fitnessStatus === 'limited' ? 'LIMITED' : p.fitnessStatus === 'injured' ? 'INJURED' : 'OUT') +
                      '</span>'
                    : '';
                const callUpTag = p.isCallUp ? '<span class="callup-badge">CALL-UP</span>' : '';
                const jerseyHtml = p.jerseyNumber
                  ? '<span class="lf-gd-card-num">#' + escapeHtml(p.jerseyNumber) + '</span>'
                  : '';
                return (
                  '<div class="bench-chip lf-game-bench-chip lf-gd-bench-card" draggable="' + (isReadOnly ? 'false' : 'true') + '" data-player-name="' + escapeHtml(p.name) + '" title="' + escapeHtml(p.name) + '">' +
                    '<div class="lf-gd-card-name-wrap">' +
                      jerseyHtml +
                      '<span class="lf-gd-card-name">' + escapeHtml(formatPlayerFieldDisplayName(p.name || '', p.nickname)) + '</span>' +
                    '</div>' +
                    '<div class="lf-gd-card-tags">' +
                      callUpTag +
                      fitBadge +
                      (p.positions && p.positions.length ? '<span class="pos-pill">' + escapeHtml(p.positions[0]) + '</span>' : '') +
                    '</div>' +
                  '</div>'
                );
              })
              .join('')
          : '<div class="lf-gd-empty-box">All available players assigned.</div>') +
      '</div>' +
      '<div class="lf-gd-onpitch-section">' +
        '<div class="lf-gd-section-sub">On Pitch (' + assignedTokens.length + ')</div>' +
        '<div class="lf-gd-onpitch-list">' +
          (assignedTokens.length
            ? assignedTokens
                .map(
                  t =>
                    '<div class="lf-assigned-row">' +
                      '<span class="lf-gd-onpitch-name" title="' + escapeHtml(t.playerName) + '">' +
                        '<span class="lf-gd-slot-pos">' + escapeHtml(t.pos) + '</span> ' + escapeHtml(formatPlayerFieldDisplayName(t.playerName, playerMetaByName.get(String(t.playerName || '').trim().toLowerCase())?.nickname)) +
                      '</span>' +
                      (isReadOnly
                        ? ''
                        : '<button type="button" class="btn btn-outline btn-sm lf-game-unassign-btn" data-tok-id="' + escapeHtml(t.id) + '" style="padding:2px 8px;font-size:0.66rem;">Bench</button>') +
                    '</div>'
                )
                .join('')
            : '<div class="lf-gd-empty-muted">No starters assigned yet.</div>') +
        '</div>' +
      '</div>' +
    '</div>';

  if (isReadOnly) return;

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

  const autoPlacePlayer = (pName: string, dropCoords?: { x: number; y: number } | null) => {
    if (!pName) return;
    clearSelectedGameSwap();
    const pObj = benchPlayers.find(x => x.name === pName);
    const res = placeGameDayBenchPlayer({
      tokens,
      playerName: pName,
      dropCoords,
      playerPositions: Array.isArray(pObj?.positions) ? pObj.positions : [],
      formationName,
      activeHalf
    });
    ctx.markGameDirty(true);
    syncUnderlyingBoard();
    render();
    toastGamePlacementResult(pName, res, ctx.showToast);
  };

  sidebarEl.querySelectorAll('.lf-game-bench-chip').forEach(node => {
    const chip = node as HTMLElement;
    const pName = chip.getAttribute('data-player-name') || '';

    chip.addEventListener('dragstart', e => {
      if (e.dataTransfer) e.dataTransfer.setData('text/plain', pName);
    });
    chip.addEventListener('click', () => autoPlacePlayer(pName));

    let active = false, moved = false, sx = 0, sy = 0;
    let ghost: HTMLDivElement | null = null;
    chip.addEventListener('touchstart', e => {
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
        ghost.textContent = formatPlayerShortName(pName);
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
      const tokUnder = elUnder?.closest('#largeGamePitchCanvas .pitch-token') as HTMLElement | null;
      if (tokUnder) {
        const idx = parseInt(tokUnder.getAttribute('data-tok-idx') || '-1', 10);
        if (tokens[idx] && pName) {
          tokens.forEach(t => { if (t.playerName === pName) t.playerName = ''; });
          tokens[idx].playerName = pName;
          ctx.markGameDirty(true);
          syncUnderlyingBoard();
          render();
          ctx.showToast('Assigned ' + formatPlayerShortName(pName) + ' to ' + tokens[idx].pos);
        }
      } else {
        const pitchUnder = elUnder?.closest('#largeGamePitchCanvas') as HTMLElement | null;
        if (pitchUnder) {
          const rect = pitchUnder.getBoundingClientRect();
          const pctX = Math.round(Math.max(6, Math.min(94, ((pt.clientX - rect.left) / rect.width) * 100)) * 10) / 10;
          const pctY = Math.round(Math.max(5, Math.min(95, ((pt.clientY - rect.top) / rect.height) * 100)) * 10) / 10;
          autoPlacePlayer(pName, { x: pctX, y: pctY });
        }
      }
    });
  });
}
