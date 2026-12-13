import { FORMATIONS } from '../../shared/constants.ts';
import type { FormationSlot } from '../../shared/contracts.ts';
import {
  assignPlayersToSlotsByPosition,
  doesPosMatchExactChannel,
  getSlotCanonicalRoleGroup,
  normalizePlayerPosToken
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { getEligibleGameDayPlayers } from '../gameday/pitchRenderer.ts';
import { renderAndBindLargeGamePitch } from './largeFieldGamedayPitch.ts';
import type { LargeFieldModalContext } from './largeFieldModal.ts';

export type GamedayLargeFieldRightTab = 'roster' | 'info';

export interface LargeFieldGamedayViewParams {
  ctx: LargeFieldModalContext;
  activeRightTab: GamedayLargeFieldRightTab;
  setActiveRightTab: (tab: GamedayLargeFieldRightTab) => void;
  closeLargeFieldModal: () => void;
  syncUnderlyingBoard: () => void;
  render: () => void;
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

const OPP_FORMATION_OPTIONS = [
  '4-2-2',
  '3-4-1',
  '3-2-1',
  '2-3-1',
  '4-4-2 Flat',
  '4-3-3',
  '3-5-2',
  '3-4-3'
];

export function renderLargeFieldGamedayView(params: LargeFieldGamedayViewParams): void {
  const { ctx, activeRightTab, setActiveRightTab, closeLargeFieldModal, syncUnderlyingBoard, render } = params;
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
  if (sideTabsEl) sideTabsEl.innerHTML = '';
  if (toolbarEl) toolbarEl.innerHTML = '';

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

  const oppName = ((document.getElementById('gameOpponentInput') as HTMLInputElement | null)?.value || 'Opponent FC').trim();
  const matchDate = ((document.getElementById('gameDateInput') as HTMLInputElement | null)?.value || '').trim();
  const matchTime = ((document.getElementById('gameTimeInput') as HTMLInputElement | null)?.value || '').trim();
  const matchField = ((document.getElementById('gameLocationInput') as HTMLInputElement | null)?.value || '').trim();
  const scoreFor = (document.getElementById('gameGoalsForInput') as HTMLInputElement | null)?.value || '0';
  const scoreOpp = (document.getElementById('gameGoalsAgainstInput') as HTMLInputElement | null)?.value || '0';
  const teamName = (document.getElementById('gameTeamSelect') as HTMLSelectElement | null)?.value || ctx.getActiveTeamName() || 'Team';

  const rosterPaneHtml =
    '<div class="lf-gd-roster-pane">' +
      '<div class="lf-gd-pane-hint">Drag a player onto a pitch spot or tap to auto-place on an open matching role.</div>' +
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
                  '<div class="bench-chip lf-game-bench-chip lf-gd-bench-card" draggable="true" data-player-name="' + escapeHtml(p.name) + '" title="' + escapeHtml(p.name) + '">' +
                    '<div class="lf-gd-card-name-wrap">' +
                      jerseyHtml +
                      '<span class="lf-gd-card-name">' + escapeHtml(p.name || '') + '</span>' +
                    '</div>' +
                    '<div class="lf-gd-card-tags">' +
                      callUpTag +
                      fitBadge +
                      (p.positions && p.positions.length ? '<span class="pos-pill">' + escapeHtml(p.positions.join('/')) + '</span>' : '') +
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
                        '<span class="lf-gd-slot-pos">' + escapeHtml(t.pos) + '</span> ' + escapeHtml(t.playerName) +
                      '</span>' +
                      '<button type="button" class="btn btn-outline btn-sm lf-game-unassign-btn" data-tok-id="' + escapeHtml(t.id) + '" style="padding:2px 8px;font-size:0.68rem;">Bench</button>' +
                    '</div>'
                )
                .join('')
            : '<div class="lf-gd-empty-muted">No starters assigned yet.</div>') +
        '</div>' +
      '</div>' +
    '</div>';

  const infoPaneHtml =
    '<div class="lf-gd-info-pane">' +
      '<div class="lf-gd-match-card">' +
        '<div class="lf-gd-match-teams">' + escapeHtml(teamName) + ' vs ' + escapeHtml(oppName) + '</div>' +
        '<div class="lf-gd-match-meta">' +
          '<span>' + (activeHalf === 1 ? '1st Half' : '2nd Half') + '</span>' +
          '<span>Score: ' + escapeHtml(scoreFor) + ' - ' + escapeHtml(scoreOpp) + '</span>' +
          (matchDate ? '<span>' + escapeHtml(matchDate) + '</span>' : '') +
          (matchTime ? '<span>' + escapeHtml(matchTime) + '</span>' : '') +
          (matchField ? '<span>' + escapeHtml(matchField) + '</span>' : '') +
        '</div>' +
      '</div>' +
      '<div class="lf-rail-field-group">' +
        '<span class="lf-rail-label">Active Half</span>' +
        '<div class="lf-rail-half-row">' +
          '<button type="button" class="btn btn-sm ' + (activeHalf === 1 ? 'btn-primary' : 'btn-outline') + '" id="lfHalf1Btn">1st Half</button>' +
          '<button type="button" class="btn btn-sm ' + (activeHalf === 2 ? 'btn-primary' : 'btn-outline') + '" id="lfHalf2Btn">2nd Half</button>' +
        '</div>' +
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
      '<div class="lf-rail-field-group">' +
        '<label class="lf-rail-label" for="lfOppFormationSelect">Opponent Shape</label>' +
        '<select id="lfOppFormationSelect" class="lf-rail-select">' +
          OPP_FORMATION_OPTIONS.map(opt => '<option value="' + escapeHtml(opt) + '"' + (oppFormation === opt ? ' selected' : '') + '>' + escapeHtml(opt) + '</option>').join('') +
        '</select>' +
      '</div>' +
      '<div class="lf-rail-actions-stack">' +
        '<button type="button" class="btn btn-sm lf-rail-btn ' + (showOverlay ? 'btn-danger' : 'btn-outline') + '" id="lfToggleOppOverlayBtn">' + (showOverlay ? 'Opp Overlay: ON' : 'Opp Overlay: OFF') + '</button>' +
        '<button type="button" class="btn btn-primary btn-sm lf-rail-btn" id="lfAutoFillGameBtn">&#9889; Auto-Fill Lineup</button>' +
        '<button type="button" class="btn btn-outline btn-sm lf-rail-btn" id="lfClearGameBtn">&#8634; Reset Lineup</button>' +
      '</div>' +
    '</div>';

  if (sidebarEl) {
    sidebarEl.innerHTML =
      '<div class="lf-gd-sidebar-topbar">' +
        '<div class="lf-gd-tab-bar" role="tablist" aria-label="Whole Screen Panel View">' +
          '<button type="button" class="lf-gd-tab-btn' + (activeRightTab === 'roster' ? ' active' : '') + '" id="lfGdTabRosterBtn" role="tab" aria-selected="' + (activeRightTab === 'roster' ? 'true' : 'false') + '">Roster (' + benchPlayers.length + ')</button>' +
          '<button type="button" class="lf-gd-tab-btn' + (activeRightTab === 'info' ? ' active' : '') + '" id="lfGdTabInfoBtn" role="tab" aria-selected="' + (activeRightTab === 'info' ? 'true' : 'false') + '">Formation &amp; Info</button>' +
        '</div>' +
        '<button type="button" class="btn btn-outline btn-sm lf-gd-exit-chip" id="lfCloseGameModalBtn" title="Exit Whole Screen" aria-label="Exit Whole Screen">&times; Exit</button>' +
      '</div>' +
      '<div class="lf-gd-sidebar-scroll">' +
        (activeRightTab === 'roster' ? rosterPaneHtml : infoPaneHtml) +
      '</div>';

    document.getElementById('lfCloseGameModalBtn')?.addEventListener('click', closeLargeFieldModal);
    document.getElementById('lfGdTabRosterBtn')?.addEventListener('click', () => {
      if (activeRightTab !== 'roster') setActiveRightTab('roster');
    });
    document.getElementById('lfGdTabInfoBtn')?.addEventListener('click', () => {
      if (activeRightTab !== 'info') setActiveRightTab('info');
    });

    if (activeRightTab === 'info') {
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

      const oppSel = document.getElementById('lfOppFormationSelect') as HTMLSelectElement | null;
      if (oppSel) {
        oppSel.onchange = () => {
          if (oppFormSelMain) oppFormSelMain.value = oppSel.value;
          ctx.markGameDirty(true);
          syncUnderlyingBoard();
          render();
        };
      }

      document.getElementById('lfToggleOppOverlayBtn')?.addEventListener('click', () => {
        ctx.setShowOpponentOverlay(!showOverlay);
        ctx.markGameDirty(true);
        syncUnderlyingBoard();
        render();
      });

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
    } else {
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
  }
}
