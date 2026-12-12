import { FORMATIONS } from '../../shared/constants.ts';
import {
  createDefaultSetPieces,
  doesPosMatchExactChannel,
  getFitnessStatusLabel,
  getSlotCanonicalRoleGroup,
  isTrainOnlyPlayer,
  normalizePlayerAttendanceModel,
  normalizePlayerPosToken
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';

export interface GameDayRendererContext {
  activeHalf: number;
  gameLineups: Record<number, Array<Record<string, any>>>;
  gameRosterPlayers: Array<Record<string, any>>;
  opponentFormation: string;
  showOpponentOverlay: boolean;
  activeSetPieceScenario: string;
  gameSetPieces: Record<string, any>;
  includeTrainOnlyInGame?: boolean;
  onUpdateGameSetPieces?: (next: Record<string, any>) => void;
  onUpdateOpponentFormation?: (formation: string) => void;
  markGameDirty: (dirty: boolean) => void;
  persistCurrentTeamState: (opts?: Record<string, any>) => unknown;
  openCustomPromptModal: (title: string, msg: string, defVal: string, onConfirm: (val: string) => void) => void;
  openLargeGamePitchModal?: () => void;
  onRenderMatchStatTagger?: () => void;
  showToast: (msg: string) => void;
}

export function getEligibleGameDayPlayers(
  gameRosterPlayers: Array<Record<string, any>>,
  includeTrainOnly = false
): Array<Record<string, any> & { name: string; positions?: string[] }> {
  return (Array.isArray(gameRosterPlayers) ? gameRosterPlayers : []).filter(
    (p): p is Record<string, any> & { name: string; positions?: string[] } =>
      Boolean(p && typeof p.name === 'string' && p.name.trim() && (includeTrainOnly || !isTrainOnlyPlayer(p)))
  );
}

export function renderFitnessRotationPlannerView(params: {
  tokens: Array<Record<string, any>>;
  benchPlayers: Array<Record<string, any>>;
  playerMetaByName: Map<string, Record<string, any>>;
  gameRosterPlayers: Array<Record<string, any>>;
  showToast: (msg: string) => void;
}): void {
  const { tokens, benchPlayers, playerMetaByName, gameRosterPlayers, showToast } = params;
  const box = document.getElementById('fitnessRotationPlannerBox');
  if (!box) return;

  const limitedOnPitch = (tokens || []).filter(tok => {
    if (!tok || !tok.playerName) return false;
    const meta = playerMetaByName.get(tok.playerName.trim().toLowerCase());
    return meta && meta.fitnessStatus === 'limited';
  });
  const flaggedRoster = gameRosterPlayers.filter(p => p && (p.fitnessStatus === 'injured' || p.fitnessStatus === 'out_of_town'));
  const fitBench = (benchPlayers || []).filter(p => (p.fitnessStatus || 'fit') === 'fit');

  if (limitedOnPitch.length === 0 && flaggedRoster.length === 0) {
    box.innerHTML =
      '<div style="font-size:0.74rem;color:#065f46;font-weight:800;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">' +
        '<span>&#9989; Fitness &amp; Rotation Check: All active lineup starters are Full Go (' + fitBench.length + ' fit bench options ready).</span>' +
      '</div>';
    return;
  }

  const suggestions = limitedOnPitch.map((tok, sIdx) => {
    const slotGroup = getSlotCanonicalRoleGroup(tok.pos);
    const matchSub =
      fitBench.find(bp => (bp.positions || []).some((pos: string) => doesPosMatchExactChannel(pos, tok.pos))) ||
      fitBench.find(bp => (bp.positions || []).map(normalizePlayerPosToken).includes(slotGroup)) ||
      fitBench[0];
    return { offName: tok.playerName, pos: tok.pos, onName: matchSub ? matchSub.name : '', idx: sIdx };
  });

  box.innerHTML =
    '<div style="font-size:0.74rem;font-weight:900;color:#92400e;margin-bottom:4px;">&#9889; Fitness-Aware Rotation Planner</div>' +
    (limitedOnPitch.length > 0
      ? '<div style="display:flex;flex-direction:column;gap:4px;">' +
          suggestions
            .map(
              s =>
                '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px;background:#fffbeb;border:1px solid #fde68a;border-radius:7px;padding:5px 8px;font-size:0.73rem;">' +
                  '<span><strong>' + escapeHtml(formatPlayerShortName(s.offName)) + '</strong> (' + escapeHtml(s.pos) + ' &bull; <span style="color:#b45309;font-weight:800;">LIMITED</span>)' +
                    (s.onName
                      ? ' &rarr; Fresh Fit Sub: <strong style="color:#065f46;">' + escapeHtml(formatPlayerShortName(s.onName)) + '</strong>'
                      : ' &bull; No fit bench sub available') +
                  '</span>' +
                  (s.onName
                    ? '<button type="button" class="btn btn-outline btn-sm prepare-fitness-sub-btn" data-off="' +
                      escapeHtml(s.offName) +
                      '" data-on="' +
                      escapeHtml(s.onName) +
                      '" style="padding:2px 7px;font-size:0.68rem;">Prepare Sub</button>'
                    : '') +
                '</div>'
            )
            .join('') +
        '</div>'
      : '') +
    (flaggedRoster.length > 0
      ? '<div style="font-size:0.71rem;color:#991b1b;margin-top:4px;"><strong>Auto-Fill Excluded (Injured / Out):</strong> ' +
        flaggedRoster.map(p => escapeHtml(formatPlayerShortName(p.name)) + ' (' + escapeHtml(getFitnessStatusLabel(p.fitnessStatus)) + ')').join(', ') +
        '</div>'
      : '');

  box.querySelectorAll('.prepare-fitness-sub-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const offEl = document.getElementById('subOffSelect') as HTMLSelectElement | null;
      const onEl = document.getElementById('subOnSelect') as HTMLSelectElement | null;
      const minEl = document.getElementById('subMinuteInput') as HTMLInputElement | null;
      const offName = btn.getAttribute('data-off') || '';
      const onName = btn.getAttribute('data-on') || '';
      if (offEl) offEl.value = offName;
      if (onEl) onEl.value = onName;
      if (minEl) minEl.focus();
      showToast('Pre-loaded sub: ' + formatPlayerShortName(onName) + ' for ' + formatPlayerShortName(offName) + '. Tap Log Sub to confirm.');
    };
  });
}

export function renderSetPieceLabView(ctx: GameDayRendererContext): void {
  const pitchEl = document.getElementById('setPieceMiniPitch');
  const primarySel = document.getElementById('setPiecePrimaryTakerSelect') as HTMLSelectElement | null;
  const backupSel = document.getElementById('setPieceBackupTakerSelect') as HTMLSelectElement | null;
  const rolesInp = document.getElementById('setPieceTargetPlayersInput') as HTMLInputElement | null;
  const notesInp = document.getElementById('setPieceNotesInput') as HTMLTextAreaElement | null;
  if (!pitchEl) return;

  let setPieces = ctx.gameSetPieces;
  if (!setPieces || typeof setPieces !== 'object') {
    setPieces = createDefaultSetPieces();
    if (ctx.onUpdateGameSetPieces) ctx.onUpdateGameSetPieces(setPieces);
  }
  const sp = setPieces[ctx.activeSetPieceScenario] || setPieces.att_corner;

  document.querySelectorAll('#setPieceScenarioTabs [data-setpiece]').forEach(btn => {
    const isAct = btn.getAttribute('data-setpiece') === ctx.activeSetPieceScenario;
    btn.className = 'btn btn-sm ' + (isAct ? 'btn-primary' : 'btn-outline');
  });

  const availableRoster = getEligibleGameDayPlayers(ctx.gameRosterPlayers, Boolean(ctx.includeTrainOnlyInGame));
  const buildOptions = (selectedVal: string, placeholder: string) =>
    '<option value="">' +
    escapeHtml(placeholder) +
    '</option>' +
    availableRoster
      .map(
        p =>
          '<option value="' +
          escapeHtml(p.name) +
          '"' +
          (p.name === selectedVal ? ' selected' : '') +
          '>' +
          (p.jerseyNumber ? '#' + escapeHtml(p.jerseyNumber) + ' ' : '') +
          escapeHtml(formatPlayerShortName(p.name)) +
          (p.preferredFoot ? ' (' + escapeHtml(p.preferredFoot) + ')' : '') +
          '</option>'
      )
      .join('');

  if (primarySel) primarySel.innerHTML = buildOptions(sp.primaryTaker || '', 'Select Primary Taker...');
  if (backupSel) backupSel.innerHTML = buildOptions(sp.backupTaker || '', 'Select Backup Taker...');
  if (rolesInp && rolesInp !== document.activeElement) rolesInp.value = sp.targetRoles || '';
  if (notesInp) {
    const richHost = notesInp.nextElementSibling;
    const isEditingNotes =
      notesInp === document.activeElement ||
      Boolean(richHost && richHost.classList.contains('rich-textarea-host') && richHost.contains(document.activeElement));
    if (!isEditingNotes) notesInp.value = sp.notes || '';
  }

  const scenarioLabelMap: Record<string, string> = {
    att_corner: 'Attacking Corner Zone',
    def_corner: 'Defending Corner Box',
    free_kick: 'Free Kick Routine',
    throw_in: 'Final-Third Throw-In'
  };
  const pinsHtml = (Array.isArray(sp.pins) ? sp.pins : [])
    .map(
      (pin: Record<string, any>, pIdx: number) =>
        '<div class="set-piece-pin' +
        (pIdx === 0 ? ' taker-pin' : '') +
        '" data-pin-idx="' +
        pIdx +
        '" title="Click to remove pin" style="left:' +
        pin.x +
        '%;top:' +
        pin.y +
        '%;">' +
        escapeHtml(pin.label || 'Z' + (pIdx + 1)) +
        '</div>'
    )
    .join('');

  pitchEl.innerHTML =
    '<div style="position:absolute;inset:8px 8px 0 8px;border:2px solid rgba(255,255,255,0.45);border-bottom:none;pointer-events:none;"></div>' +
    '<div style="position:absolute;top:8px;left:22%;right:22%;height:46%;border:2px solid rgba(255,255,255,0.45);border-top:none;pointer-events:none;"></div>' +
    '<div style="position:absolute;top:8px;left:36%;right:36%;height:18%;border:2px solid rgba(255,255,255,0.45);border-top:none;pointer-events:none;"></div>' +
    '<div style="position:absolute;bottom:6px;left:8px;font-size:0.64rem;font-weight:800;color:rgba(255,255,255,0.88);background:rgba(0,0,0,0.28);padding:2px 7px;border-radius:999px;pointer-events:none;">' +
    escapeHtml(scenarioLabelMap[ctx.activeSetPieceScenario] || 'Set Piece') +
    ' • Tap field to drop zone markers' +
    '</div>' +
    pinsHtml;

  pitchEl.querySelectorAll('.set-piece-pin').forEach(node => {
    const pinEl = node as HTMLElement;
    pinEl.onclick = e => {
      e.stopPropagation();
      const idx = parseInt(pinEl.getAttribute('data-pin-idx') || '-1', 10);
      if (!Number.isNaN(idx) && idx >= 0 && Array.isArray(sp.pins)) {
        sp.pins.splice(idx, 1);
        ctx.markGameDirty(true);
        renderSetPieceLabView(ctx);
      }
    };
  });
}

export function renderGamePitchView(ctx: GameDayRendererContext): void {
  ctx.gameRosterPlayers.forEach(normalizePlayerAttendanceModel);
  const container = document.getElementById('gamePitchContainer');
  const benchEl = document.getElementById('gameBenchContainer');
  const subOffSel = document.getElementById('subOffSelect');
  const subOnSel = document.getElementById('subOnSelect');
  if (!container) return;

  const tokens = ctx.gameLineups[ctx.activeHalf] || [];
  const formationName = ((document.getElementById('gameFormationSelect') as HTMLSelectElement | null) || {}).value || '4-4-2 Flat';
  const oppFormSel = document.getElementById('opponentFormationSelect') as HTMLSelectElement | null;
  let oppFormation = ctx.opponentFormation;
  if (oppFormSel && oppFormSel.value) {
    oppFormation = oppFormSel.value;
    if (ctx.onUpdateOpponentFormation) ctx.onUpdateOpponentFormation(oppFormation);
  }
  const oppToggleBtn = document.getElementById('toggleOpponentOverlayBtn');
  if (oppToggleBtn) {
    oppToggleBtn.textContent = ctx.showOpponentOverlay ? 'Overlay: ON' : 'Overlay: OFF';
    oppToggleBtn.className = 'btn btn-sm ' + (ctx.showOpponentOverlay ? 'btn-danger' : 'btn-outline');
  }

  const playerMetaByName = new Map<string, Record<string, any>>();
  ctx.gameRosterPlayers.forEach(p => {
    if (p && p.name) playerMetaByName.set(String(p.name).trim().toLowerCase(), p);
  });

  const oppTokensHtml = ctx.showOpponentOverlay
    ? (FORMATIONS[oppFormation] || FORMATIONS['4-3-3'])
        .map(slot => {
          const mirX = Math.round((100 - Number(slot.x || 50)) * 10) / 10;
          const mirY = Math.round((100 - Number(slot.y || 50)) * 10) / 10;
          return (
            '<div class="opp-pitch-token" style="left:' +
            mirX +
            '%;top:' +
            mirY +
            '%;" title="Opponent ' +
            escapeHtml(slot.pos) +
            '">OPP ' +
            escapeHtml(slot.pos) +
            '</div>'
          );
        })
        .join('')
    : '';

  container.innerHTML =
    '<div class="tactical-pitch-wrap">' +
      '<div class="tactical-pitch" id="activeGamePitch">' +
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
        '<div class="pitch-shape-badge">' +
        escapeHtml(formationName) +
        (ctx.showOpponentOverlay ? ' vs ' + escapeHtml(oppFormation) : '') +
        '</div>' +
        oppTokensHtml +
        tokens
          .map((tok, idx) => {
            const hasPlayer = Boolean(tok.playerName && tok.playerName.trim());
            const meta = hasPlayer ? playerMetaByName.get(tok.playerName.trim().toLowerCase()) : null;
            const jNum = meta && meta.jerseyNumber ? meta.jerseyNumber : '';
            const isCallUpTok = Boolean(meta && meta.isCallUp);
            const isLimitedTok = Boolean(meta && meta.fitnessStatus === 'limited');
            return (
              '<div class="pitch-token ' +
              (hasPlayer ? 'team-navy' : 'team-white') +
              '" data-tok-idx="' +
              idx +
              '"' +
              (hasPlayer ? ' title="' + escapeHtml(tok.playerName) + '"' : '') +
              ' style="left:' +
              tok.x +
              '%;top:' +
              tok.y +
              '%;">' +
              '<span style="opacity:0.78;font-size:0.66rem;margin-right:4px;">' +
              escapeHtml(tok.pos) +
              '</span>' +
              (hasPlayer
                ? (jNum ? '#' + escapeHtml(jNum) + ' ' : '') + escapeHtml(formatPlayerShortName(tok.playerName))
                : '<span style="font-style:italic;opacity:0.75;">Drop Player</span>') +
              (isCallUpTok ? ' <span class="callup-badge" style="margin-left:3px;">CALL-UP</span>' : '') +
              (isLimitedTok ? ' <span class="badge badge-amber" style="font-size:0.52rem;padding:0 4px;margin-left:3px;">LIM</span>' : '') +
              '</div>'
            );
          })
          .join('') +
      '</div>' +
    '</div>';

  const pitch = document.getElementById('activeGamePitch');
  if (pitch) {
    pitch.style.cursor = 'pointer';
    pitch.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('.pitch-token')) return;
      if (typeof ctx.openLargeGamePitchModal === 'function') {
        ctx.openLargeGamePitchModal();
      }
    });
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
          tokens.forEach(t => {
            if (t.playerName === droppedPlayer) t.playerName = '';
          });
          tokens[idx].playerName = droppedPlayer;
          ctx.markGameDirty(true);
          renderGamePitchView(ctx);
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
        } else {
          ctx.openCustomPromptModal(
            'Assign Player to ' + tokens[idx].pos,
            'Enter player name (leave blank to clear back to position placeholder):',
            tokens[idx].playerName || '',
            newName => {
              tokens[idx].playerName = (newName || '').trim();
              ctx.markGameDirty(true);
              renderGamePitchView(ctx);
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
        dragging = true;
        moved = false;
        startX = e.clientX;
        startY = e.clientY;
        el.style.zIndex = '40';
        window.addEventListener('mousemove', onPointerMove);
        window.addEventListener('mouseup', onMouseUp);
      });

      el.addEventListener(
        'touchstart',
        e => {
          dragging = true;
          moved = false;
          const pt = e.touches[0];
          startX = pt.clientX;
          startY = pt.clientY;
          el.style.zIndex = '40';
          window.addEventListener('touchmove', onPointerMove, { passive: true });
          window.addEventListener('touchend', onTouchEnd);
        },
        { passive: true }
      );
    });
  }

  const eligibleGameRoster = getEligibleGameDayPlayers(ctx.gameRosterPlayers, Boolean(ctx.includeTrainOnlyInGame));
  const onPitchNames = new Set(tokens.map(t => t.playerName).filter(Boolean));
  const benchPlayers = eligibleGameRoster.filter(
    p => (p.attendanceStatus || (p.present ? 'present' : 'unexcused')) === 'present' && !onPitchNames.has(p.name)
  );

  if (benchEl) {
    benchEl.innerHTML =
      '<div class="bench-dock">' +
        '<div class="bench-label">Bench / Available (' + benchPlayers.length + ')<br><span style="font-weight:600;text-transform:none;color:#64748b;font-size:0.69rem;">Drag or tap to assign to pitch</span></div>' +
        (benchPlayers.length
          ? benchPlayers
              .map(p => {
                const fitBadge =
                  p.fitnessStatus && p.fitnessStatus !== 'fit'
                    ? '<span class="fitness-pill fitness-' + escapeHtml(p.fitnessStatus) + '" style="font-size:0.56rem;padding:1px 5px;">' +
                      (p.fitnessStatus === 'limited' ? 'LIMITED' : p.fitnessStatus === 'injured' ? 'INJURED' : 'OUT') +
                      '</span>'
                    : '';
                const callUpTag = p.isCallUp
                  ? '<span class="callup-badge" title="' + escapeHtml(p.homeTeam || 'Club Call-Up') + '">CALL-UP</span>'
                  : '';
                return (
                  '<span class="bench-chip" draggable="true" data-player-name="' + escapeHtml(p.name) + '" title="' + escapeHtml(p.name) + '">' +
                    '<span style="flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' +
                      (p.jerseyNumber ? '#' + escapeHtml(p.jerseyNumber) + ' ' : '') +
                      escapeHtml(formatPlayerShortName(p.name)) +
                    '</span>' +
                    callUpTag +
                    fitBadge +
                    (p.positions && p.positions.length ? '<span class="pos-pill">' + escapeHtml(p.positions.join('/')) + '</span>' : '') +
                  '</span>'
                );
              })
              .join('')
          : '<span style="font-size:0.75rem;color:#64748b;padding:8px 2px;">All available players assigned (or mark players Available below)</span>') +
      '</div>';

    benchEl.querySelectorAll('.bench-chip').forEach(node => {
      const chip = node as HTMLElement;
      chip.addEventListener('dragstart', e => {
        if (e.dataTransfer) e.dataTransfer.setData('text/plain', chip.getAttribute('data-player-name') || '');
      });
      chip.addEventListener('click', () => {
        const pName = chip.getAttribute('data-player-name');
        const pObj = benchPlayers.find(x => x.name === pName);
        const pTags = pObj && Array.isArray(pObj.positions) ? pObj.positions : [];
        const pGroups = pTags.map(normalizePlayerPosToken).filter(Boolean);
        const exactMatchingSlot = tokens.find(t => !t.playerName && pTags.some((tag: string) => doesPosMatchExactChannel(tag, t.pos)));
        const openMatchingSlot = exactMatchingSlot || tokens.find(t => !t.playerName && pGroups.includes(getSlotCanonicalRoleGroup(t.pos)));
        const openSlot = openMatchingSlot || tokens.find(t => !t.playerName);
        if (openSlot && pName) {
          openSlot.playerName = pName;
          ctx.markGameDirty(true);
          renderGamePitchView(ctx);
          ctx.showToast('Assigned ' + formatPlayerShortName(pName) + ' to ' + openSlot.pos);
        } else if (pName) {
          ctx.showToast('All pitch spots are filled — drag onto a player spot or tap a spot to swap.');
        }
      });
    });
  }

  if (subOffSel) {
    const assignedTokens = tokens.filter(t => t.playerName);
    subOffSel.innerHTML = assignedTokens
      .map(t => {
        const m = playerMetaByName.get(String(t.playerName || '').trim().toLowerCase());
        const fTag = m && m.fitnessStatus === 'limited' ? ' [LIMITED]' : '';
        return '<option value="' + escapeHtml(t.playerName) + '">' + escapeHtml(formatPlayerShortName(t.playerName)) + ' (' + escapeHtml(t.pos) + fTag + ')</option>';
      })
      .join('');
  }
  if (subOnSel) {
    subOnSel.innerHTML = benchPlayers
      .map(p => {
        const fTag = p.fitnessStatus && p.fitnessStatus !== 'fit' ? ' [' + String(p.fitnessStatus).toUpperCase() + ']' : '';
        return '<option value="' + escapeHtml(p.name) + '">' + escapeHtml(formatPlayerShortName(p.name)) + fTag + '</option>';
      })
      .join('');
  }

  renderFitnessRotationPlannerView({
    tokens,
    benchPlayers,
    playerMetaByName,
    gameRosterPlayers: eligibleGameRoster,
    showToast: ctx.showToast
  });
  renderSetPieceLabView(ctx);
  if (typeof ctx.onRenderMatchStatTagger === 'function') ctx.onRenderMatchStatTagger();
}

export function renderGameRosterView(ctx: GameDayRendererContext): void {
  ctx.gameRosterPlayers.forEach(normalizePlayerAttendanceModel);
  const grid = document.getElementById('gameRosterGrid');
  const summaryEl = document.getElementById('gameRosterSummaryText');
  const includeChk = document.getElementById('includeTrainOnlyGameCheckbox') as HTMLInputElement | null;
  if (includeChk) includeChk.checked = Boolean(ctx.includeTrainOnlyInGame);
  if (!grid) return;

  const visibleEntries = ctx.gameRosterPlayers
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => Boolean(p) && (Boolean(ctx.includeTrainOnlyInGame) || !isTrainOnlyPlayer(p)));
  const hiddenTrainOnlyCount = ctx.gameRosterPlayers.filter(p => isTrainOnlyPlayer(p)).length;
  const availCount = visibleEntries.filter(({ p }) => (p.attendanceStatus || 'present') === 'present').length;
  const unavailCount = visibleEntries.filter(({ p }) => (p.attendanceStatus || 'present') !== 'present').length;
  if (summaryEl) {
    summaryEl.textContent =
      availCount +
      ' Available • ' +
      unavailCount +
      ' Not Available' +
      (!ctx.includeTrainOnlyInGame && hiddenTrainOnlyCount > 0
        ? ' • ' + hiddenTrainOnlyCount + ' Train-Only excluded'
        : '') +
      ' (Missed games & reasons sync to Roster Attendance Profiles)';
  }

  grid.innerHTML = visibleEntries
    .map(({ p, idx }) => {
      const isPresent = (p.attendanceStatus || 'present') === 'present';
      const bg = isPresent ? '#f0fdf4' : '#fef2f2';
      const border = isPresent ? '#86efac' : '#fca5a5';
      const trainOnlyTag = p.trainOnly
        ? '<span class="badge badge-amber" style="font-size:0.56rem;padding:1px 5px;" title="Train-Only Override active for this game">TRAIN ONLY</span>'
        : '';
      const fitTag =
        p.fitnessStatus && p.fitnessStatus !== 'fit'
          ? '<span class="fitness-pill fitness-' + escapeHtml(p.fitnessStatus) + '" style="font-size:0.58rem;padding:1px 6px;">' +
            escapeHtml(getFitnessStatusLabel(p.fitnessStatus)) +
            '</span>'
          : '';
      const callUpTag = p.isCallUp
        ? '<span class="callup-badge">CALL-UP' + (p.homeTeam ? ' • ' + escapeHtml(p.homeTeam) : '') + '</span>'
        : '';
      const removeCallUpBtn =
        p.gameOnly && p.isCallUp
          ? '<button type="button" class="btn btn-outline btn-sm remove-game-callup-btn" data-idx="' +
            idx +
            '" style="padding:2px 6px;font-size:0.65rem;color:#dc2626;border-color:#fecaca;" title="Remove temporary call-up">&times;</button>'
          : '';
      return (
        '<div style="background:' + bg + ';border:1px solid ' + border + ';border-radius:11px;padding:9px 11px;display:flex;flex-direction:column;gap:6px;">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              '<span style="font-weight:800;font-size:0.84rem;color:#0A2647;" title="' + escapeHtml(p.name) + '">' +
                (p.jerseyNumber ? '#' + escapeHtml(p.jerseyNumber) + ' ' : '') +
                escapeHtml(formatPlayerShortName(p.name)) +
              '</span>' +
              trainOnlyTag +
              callUpTag +
              fitTag +
              (p.positions && p.positions.length ? '<span class="pos-pill">' + escapeHtml(p.positions.join('/')) + '</span>' : '') +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:5px;">' +
              removeCallUpBtn +
              '<button type="button" class="att-toggle-btn game-att-present-btn' + (isPresent ? ' present-active' : '') + '" data-idx="' + idx + '" title="Available">&#10003;</button>' +
              '<button type="button" class="att-toggle-btn game-att-absent-btn' + (!isPresent ? ' absent-active' : '') + '" data-idx="' + idx + '" title="Not Available">&#10005;</button>' +
            '</div>' +
          '</div>' +
          (!isPresent
            ? '<input type="text" class="input game-absence-reason-input" data-idx="' +
              idx +
              '" value="' +
              escapeHtml(p.absenceReason || '') +
              '" placeholder="Absence reason (e.g. Injured, Sick, Family Trip)..." style="padding:5px 8px;font-size:0.75rem;background:#ffffff;" />'
            : '') +
        '</div>'
      );
    })
    .join('');

  grid.querySelectorAll('.remove-game-callup-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const i = parseInt(btn.dataset.idx || '0', 10);
      const removed = ctx.gameRosterPlayers.splice(i, 1)[0];
      if (removed && removed.name) {
        [1, 2].forEach(h => {
          (ctx.gameLineups[h] || []).forEach(slot => {
            if (slot.playerName === removed.name) slot.playerName = '';
          });
        });
      }
      ctx.markGameDirty(true);
      ctx.persistCurrentTeamState();
      renderGameRosterView(ctx);
      renderGamePitchView(ctx);
      if (removed) ctx.showToast('Removed call-up ' + formatPlayerShortName(removed.name) + ' from matchday sheet.');
    };
  });

  grid.querySelectorAll('.game-att-present-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const i = parseInt(btn.dataset.idx || '0', 10);
      const p = ctx.gameRosterPlayers[i];
      if (!p) return;
      p.attendanceStatus = 'present';
      p.present = true;
      p.absenceReason = '';
      ctx.markGameDirty(true);
      ctx.persistCurrentTeamState();
      renderGameRosterView(ctx);
      renderGamePitchView(ctx);
    };
  });

  grid.querySelectorAll('.game-att-absent-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const i = parseInt(btn.dataset.idx || '0', 10);
      const p = ctx.gameRosterPlayers[i];
      if (!p) return;
      p.attendanceStatus = 'unexcused';
      p.present = false;
      [1, 2].forEach(h => {
        (ctx.gameLineups[h] || []).forEach(slot => {
          if (slot.playerName === p.name) slot.playerName = '';
        });
      });
      ctx.markGameDirty(true);
      ctx.persistCurrentTeamState();
      renderGameRosterView(ctx);
      renderGamePitchView(ctx);
      const reasonInput = document.querySelector('.game-absence-reason-input[data-idx="' + i + '"]') as HTMLInputElement | null;
      if (reasonInput) reasonInput.focus();
    };
  });

  grid.querySelectorAll('.game-absence-reason-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.onchange = () => {
      const i = parseInt(inp.dataset.idx || '0', 10);
      if (ctx.gameRosterPlayers[i]) {
        ctx.gameRosterPlayers[i].absenceReason = inp.value.trim();
        ctx.markGameDirty(true);
        ctx.persistCurrentTeamState();
      }
    };
  });
}
