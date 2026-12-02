import { EVAL_WINDOW_META, RUBRIC_MATRIX } from '../../shared/constants.ts';
import {
  countEvaluationRatedFields,
  createBlankEvaluationWindow,
  getFitnessStatusLabel,
  normalizePlayerAttendanceModel,
  resolveRubricRoleFromPositions
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';
import { getPlayerAttendanceStats, SIDE_SPECIFIC_POSITIONS } from './playerAttendance.ts';
import { printPlayerFeedbackHandout, renderPlayerEvalWorkspaceBody } from './playerEvalPrint.ts';

export interface PlayerProfileModalContext {
  playerIdx: number;
  initialTab?: string;
  focusFieldId?: string;
  rosterPlayers: Array<Record<string, any>>;
  drillLibrary: Array<Record<string, any>>;
  activeTeamName: string;
  currentUser: Record<string, any> | null;
  clubBranding: Record<string, any> | null;
  seasonsRegistry: Record<string, any> | null;
  archivedSeasonSnapshots: Record<string, any>;
  permanentPlayersRegistry: Record<string, any>;
  hasVisibleDrillContent: (d: Record<string, any>) => boolean;
  matchDrillsForPlayerRubricGaps: (player: Record<string, any>) => { gaps: string[]; drills: Array<Record<string, any>> };
  appendDrillToCurrentSession?: (drill: Record<string, any>, opts?: Record<string, any>) => unknown;
  computeDefaultSeasonCode: () => string;
  ensurePlayerIdentityId: (p: Record<string, any>) => string;
  syncMasterRosterToGameDay: (opts?: Record<string, any>) => void;
  persistCurrentTeamState: (opts?: Record<string, any>) => unknown;
  renderRoster: () => void;
  renderSessionParts: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  renderSubLogList: () => void;
  renderSessionGoalsAndFilmRefPanel?: () => void;
  openCustomPromptModal: (title: string, msg: string, defVal: string, onConfirm: (val: string) => void) => void;
  showToast: (msg: string) => void;
  onStateSync: (playerIdx: number, tabKey: string) => void;
  onTabChange: (tabKey: string) => void;
}

export function openPlayerProfileModalController(ctx: PlayerProfileModalContext): void {
  const {
    playerIdx,
    initialTab,
    focusFieldId,
    rosterPlayers,
    drillLibrary,
    activeTeamName,
    currentUser,
    clubBranding,
    seasonsRegistry,
    archivedSeasonSnapshots,
    permanentPlayersRegistry,
    hasVisibleDrillContent,
    matchDrillsForPlayerRubricGaps,
    appendDrillToCurrentSession,
    computeDefaultSeasonCode,
    ensurePlayerIdentityId,
    syncMasterRosterToGameDay,
    persistCurrentTeamState,
    renderRoster,
    renderSessionParts,
    renderGameRoster,
    renderGamePitch,
    renderSubLogList,
    renderSessionGoalsAndFilmRefPanel,
    openCustomPromptModal,
    showToast,
    onStateSync,
    onTabChange
  } = ctx;

  const player = rosterPlayers[playerIdx];
  const modal = document.getElementById('playerAttendanceModal');
  if (!player || !modal) return;
  normalizePlayerAttendanceModel(player);
  onStateSync(playerIdx, initialTab || 'profile');

  const stats = getPlayerAttendanceStats(player);
  const nameEl = document.getElementById('playerAttModalName');
  const badgeEl = document.getElementById('playerAttModalTeamBadge');
  const posEl = document.getElementById('playerAttModalPositions');
  const fitBadgeEl = document.getElementById('playerProfileFitnessBadge');
  const footBadgeEl = document.getElementById('playerProfileFootBadge');
  const fbCountEl = document.getElementById('playerProfileFeedbackCount');
  const attChipEl = document.getElementById('playerProfileAttRateChip');
  const revCountEl = document.getElementById('playerProfileReviewsCount');
  const veoCountEl = document.getElementById('playerProfileVeoCount');
  const rateEl = document.getElementById('playerAttStatRate');
  const presEl = document.getElementById('playerAttStatPresent');
  const excEl = document.getElementById('playerAttStatExcused');
  const unexcEl = document.getElementById('playerAttStatUnexcused');
  const listEl = document.getElementById('playerAttHistoryList');

  const refreshModalHeader = () => {
    if (badgeEl) badgeEl.textContent = activeTeamName || 'Team Roster';
    if (nameEl) nameEl.textContent = (player.jerseyNumber ? '#' + player.jerseyNumber + ' ' : '') + player.name;
    if (posEl) {
      posEl.textContent =
        'Positions: ' +
        (player.positions && player.positions.length ? player.positions.join(', ') : 'Unassigned') +
        ' • Rubric Role: ' +
        (player.rubricRole || resolveRubricRoleFromPositions(player.positions)) +
        (player.fitnessNote ? ' • ' + player.fitnessNote : '');
    }
    if (fitBadgeEl) {
      fitBadgeEl.className = 'fitness-pill fitness-' + (player.fitnessStatus || 'fit');
      fitBadgeEl.textContent = getFitnessStatusLabel(player.fitnessStatus || 'fit');
    }
    if (footBadgeEl) {
      if (player.preferredFoot) {
        footBadgeEl.style.display = 'inline-block';
        footBadgeEl.textContent = player.preferredFoot === 'Two-Footed' ? 'Two-Footed' : player.preferredFoot + '-Footed';
      } else {
        footBadgeEl.style.display = 'none';
      }
    }
    if (fbCountEl) fbCountEl.textContent = String((player.feedbackLog || []).length);
    if (attChipEl) attChipEl.textContent = stats.total > 0 ? stats.rate + '%' : '—';
    if (revCountEl) {
      const ratedWindows = EVAL_WINDOW_META.filter(
        w => countEvaluationRatedFields(player.evaluations && player.evaluations[w.id]) > 0
      ).length;
      revCountEl.textContent = ratedWindows + '/3';
    }
    if (veoCountEl) {
      veoCountEl.textContent = String((player.veoClips || []).length);
    }
  };
  refreshModalHeader();

  // Populate Edit Profile & # fields
  const jerseyInp = document.getElementById('profileEditJerseyInput') as HTMLInputElement | null;
  const nameInp = document.getElementById('profileEditNameInput') as HTMLInputElement | null;
  const footSel = document.getElementById('profileEditFootSelect') as HTMLSelectElement | null;
  const fitSel = document.getElementById('profileEditFitnessSelect') as HTMLSelectElement | null;
  const fitNoteInp = document.getElementById('profileEditFitnessNoteInput') as HTMLInputElement | null;
  const posInp = document.getElementById('profileEditPositionsInput') as HTMLInputElement | null;
  const posGrid = document.getElementById('profilePositionPickerGrid');

  if (jerseyInp) jerseyInp.value = player.jerseyNumber || '';
  if (nameInp) nameInp.value = player.name || '';
  if (footSel) footSel.value = player.preferredFoot || '';
  if (fitSel) fitSel.value = player.fitnessStatus || 'fit';
  if (fitNoteInp) fitNoteInp.value = player.fitnessNote || '';
  if (posInp) posInp.value = Array.isArray(player.positions) ? player.positions.join(', ') : '';

  const normalizePositionTagList = (rawStr: unknown): string[] =>
    Array.from(
      new Set(
        String(rawStr || '')
          .split(/[,/|&]+/)
          .map(s => {
            const up = s.trim().toUpperCase();
            if (up === 'LWB') return 'LB';
            if (up === 'RWB') return 'RB';
            return up;
          })
          .filter(Boolean)
      )
    );

  const renderProfilePosButtons = () => {
    if (!posGrid || !posInp) return;
    const selected = new Set(normalizePositionTagList(posInp.value));
    posGrid.innerHTML = SIDE_SPECIFIC_POSITIONS.map(
      pos =>
        '<button type="button" class="profile-pos-toggle-btn' +
        (selected.has(pos) ? ' active' : '') +
        '" data-pos="' +
        pos +
        '">' +
        pos +
        '</button>'
    ).join('');
    posGrid.querySelectorAll('.profile-pos-toggle-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const tag = btn.getAttribute('data-pos') || '';
        const arr = normalizePositionTagList(posInp.value);
        const idx = arr.indexOf(tag);
        if (idx >= 0) arr.splice(idx, 1);
        else arr.push(tag);
        posInp.value = arr.join(', ');
        renderProfilePosButtons();
      };
    });
  };
  renderProfilePosButtons();
  if (posInp) posInp.oninput = renderProfilePosButtons;

  // Longitudinal Evaluations & Veo Helpers
  let activeEvalWindowTab = 'session_1';
  if (player.evaluations && countEvaluationRatedFields(player.evaluations.session_3) > 0) activeEvalWindowTab = 'session_3';
  else if (player.evaluations && countEvaluationRatedFields(player.evaluations.session_2) > 0) activeEvalWindowTab = 'session_2';

  const populateVeoSkillSuggestions = () => {
    const dl = document.getElementById('veoSubSkillSuggestions');
    const role = (player.rubricRole || resolveRubricRoleFromPositions(player.positions)) as keyof typeof RUBRIC_MATRIX;
    if (!dl) return;
    const matrix = RUBRIC_MATRIX[role] || RUBRIC_MATRIX.CM;
    const tags = new Set<string>();
    Object.values(matrix).forEach(grp => {
      Object.values(grp).forEach(txt => {
        String(txt || '')
          .split(/[,/]/)
          .map(s => s.trim())
          .filter(Boolean)
          .forEach(t => tags.add(t));
      });
    });
    dl.innerHTML = Array.from(tags)
      .map(t => '<option value="' + escapeHtml(t) + '">')
      .join('');
  };

  const renderEvalWorkspace = () => {
    renderPlayerEvalWorkspaceBody({
      player,
      activeEvalWindowTab,
      activeTeamName,
      currentUser,
      seasonsRegistry,
      archivedSeasonSnapshots,
      permanentPlayersRegistry,
      computeDefaultSeasonCode,
      ensurePlayerIdentityId,
      persistCurrentTeamState,
      refreshModalHeader,
      renderEvalWorkspace,
      populateVeoSkillSuggestions,
      showToast
    });
  };

  const saveProfileBtn = document.getElementById('savePlayerProfileDetailsBtn');
  if (saveProfileBtn) {
    saveProfileBtn.onclick = () => {
      const nextName = (nameInp ? nameInp.value : '').trim();
      if (!nextName) {
        showToast('Player name cannot be blank.');
        return;
      }
      const prevName = player.name;
      const nextJersey = (jerseyInp ? jerseyInp.value : '').replace(/^#/, '').trim();
      const nextPos = normalizePositionTagList(posInp ? posInp.value : '');
      player.name = nextName;
      player.jerseyNumber = nextJersey;
      player.positions = nextPos;
      const resolvedRole = resolveRubricRoleFromPositions(player.positions);
      player.rubricRole = resolvedRole;
      if (player.evaluations && typeof player.evaluations === 'object') {
        EVAL_WINDOW_META.forEach(w => {
          const existing = player.evaluations[w.id];
          if (existing && countEvaluationRatedFields(existing) === 0) {
            player.evaluations[w.id] = createBlankEvaluationWindow(w.id, resolvedRole, {
              seasonYear: existing.seasonYear,
              status: existing.status
            });
          }
        });
      }
      player.preferredFoot = footSel ? footSel.value : '';
      player.fitnessStatus = fitSel ? fitSel.value : 'fit';
      player.fitnessNote = (fitNoteInp ? fitNoteInp.value : '').trim();

      syncMasterRosterToGameDay({ renamedFrom: prevName, renamedTo: nextName });
      persistCurrentTeamState();
      refreshModalHeader();
      renderEvalWorkspace();
      populateVeoSkillSuggestions();
      renderRoster();
      renderSessionParts();
      renderGameRoster();
      renderGamePitch();
      renderSubLogList();
      showToast('Saved profile & #' + (nextJersey || '—') + ' for ' + nextName + ' (synced to Game Day)!');
    };
  }

  document.querySelectorAll('#playerEvalWindowTabs .eval-window-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      activeEvalWindowTab = btn.getAttribute('data-eval-window') || 'session_1';
      renderEvalWorkspace();
    };
  });

  const renderPlayerVeoClips = () => {
    const listContainer = document.getElementById('playerVeoClipsList');
    if (!listContainer) return;
    const catFilter = ((document.getElementById('veoFilterCategorySelect') as HTMLSelectElement | null) || {}).value || 'ALL';
    const typeFilter = ((document.getElementById('veoFilterTypeSelect') as HTMLSelectElement | null) || {}).value || 'ALL';
    const winFilter = ((document.getElementById('veoFilterWindowSelect') as HTMLSelectElement | null) || {}).value || 'ALL';

    const allClips: Array<Record<string, any>> = Array.isArray(player.veoClips) ? player.veoClips : [];
    const filtered = allClips.filter(c => {
      if (catFilter !== 'ALL' && c.category !== catFilter) return false;
      if (typeFilter !== 'ALL' && c.clipType !== typeFilter) return false;
      if (winFilter !== 'ALL' && c.linkedWindowId !== winFilter) return false;
      return true;
    });

    if (filtered.length === 0) {
      listContainer.innerHTML =
        '<div style="font-size:0.78rem;color:#64748b;padding:16px;text-align:center;border:1px dashed #cbd5e1;border-radius:10px;background:#f8fafc;">' +
        (allClips.length === 0
          ? 'No Veo film clips linked for ' + escapeHtml(player.name) + ' yet. Paste an app.veo.co highlight link above to assign visual examples.'
          : 'No Veo clips match the current filters.') +
        '</div>';
      return;
    }

    listContainer.innerHTML = filtered
      .map(c => {
        const typeClass = c.clipType === 'target_benchmark' ? 'veo-type-benchmark' : 'veo-type-baseline';
        const typeLabel = c.clipType === 'target_benchmark' ? 'Target Benchmark' : 'Current Baseline';
        const phaseLabel =
          c.phase === 'attacking' ? 'Attacking' : c.phase === 'transition' ? 'Transition' : 'Defending';
        const winMeta = c.linkedWindowId ? EVAL_WINDOW_META.find(w => w.id === c.linkedWindowId) : null;
        return (
          '<div class="veo-clip-card">' +
            '<div style="display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:8px;">' +
              '<div style="flex:1;min-width:190px;">' +
                '<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:5px;">' +
                  '<span class="badge ' + (c.category === 'tactical' ? 'badge-navy' : 'badge-emerald') + '">' + (c.category === 'tactical' ? 'Tactical' : 'Technical') + '</span>' +
                  '<span class="badge ' + typeClass + '">' + typeLabel + '</span>' +
                  '<span class="badge" style="background:#f1f5f9;color:#334155;">' + escapeHtml(phaseLabel) + '</span>' +
                  (c.subSkillTag ? '<span class="badge" style="background:#eff6ff;color:#1e40af;">' + escapeHtml(c.subSkillTag) + '</span>' : '') +
                  (winMeta ? '<span class="badge" style="background:#f5f3ff;color:#5b21b6;">' + escapeHtml(winMeta.shortLabel) + '</span>' : '') +
                '</div>' +
                '<div style="font-size:0.88rem;font-weight:900;color:#0A2647;">' + escapeHtml(c.title) + '</div>' +
                '<div style="font-size:0.72rem;color:#64748b;margin-top:2px;">' +
                  (c.matchDate ? escapeHtml(c.matchDate) + ' • ' : '') +
                  'Added by ' + escapeHtml(c.addedByName || 'AFC Staff') +
                '</div>' +
              '</div>' +
              '<div style="display:flex;align-items:center;gap:6px;">' +
                '<a href="' + escapeHtml(c.veoUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-emerald btn-sm" style="text-decoration:none;">&#9654; Open in Veo &rarr;</a>' +
                '<button type="button" class="remove-veo-clip-btn" data-clip-id="' + escapeHtml(c.id) + '" style="background:none;border:none;color:#dc2626;font-weight:900;font-size:1rem;cursor:pointer;padding:2px 6px;" title="Remove clip">&times;</button>' +
              '</div>' +
            '</div>' +
            (c.coachingCue ? '<div style="background:#f8fafc;border-left:3px solid #1e4e8c;padding:6px 10px;border-radius:6px;font-size:0.78rem;color:#1e293b;"><strong>Coaching Cue:</strong> ' + escapeHtml(c.coachingCue) + '</div>' : '') +
          '</div>'
        );
      })
      .join('');

    listContainer.querySelectorAll('.remove-veo-clip-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const clipId = btn.getAttribute('data-clip-id');
        player.veoClips = (player.veoClips || []).filter((c: Record<string, any>) => c.id !== clipId);
        persistCurrentTeamState();
        refreshModalHeader();
        renderPlayerVeoClips();
        showToast('Removed Veo clip.');
      };
    });
  };

  const addVeoClipBtn = document.getElementById('addPlayerVeoClipBtn');
  if (addVeoClipBtn) {
    addVeoClipBtn.onclick = () => {
      const titleInp = document.getElementById('veoClipTitleInput') as HTMLInputElement | null;
      const urlInp = document.getElementById('veoClipUrlInput') as HTMLInputElement | null;
      const catSel = document.getElementById('veoClipCategorySelect') as HTMLSelectElement | null;
      const phaseSel = document.getElementById('veoClipPhaseSelect') as HTMLSelectElement | null;
      const typeSel = document.getElementById('veoClipTypeSelect') as HTMLSelectElement | null;
      const winSel = document.getElementById('veoClipWindowSelect') as HTMLSelectElement | null;
      const subInp = document.getElementById('veoClipSubSkillInput') as HTMLInputElement | null;
      const dateInp = document.getElementById('veoClipMatchDateInput') as HTMLInputElement | null;
      const cueInp = document.getElementById('veoClipCueInput') as HTMLInputElement | null;

      const rawUrl = (urlInp ? urlInp.value : '').trim();
      if (!/^https:\/\/app\.veo\.co\/.+/i.test(rawUrl)) {
        showToast('Please enter a valid Veo URL starting with https://app.veo.co/');
        return;
      }
      const titleVal = (titleInp ? titleInp.value : '').trim() || 'Veo Match Clip';
      const authorName = (currentUser && (currentUser.displayName || currentUser.email)) || 'Ambassadors FC Staff';

      if (!Array.isArray(player.veoClips)) player.veoClips = [];
      player.veoClips.unshift({
        id: 'veo_' + Date.now(),
        title: titleVal,
        category: catSel ? catSel.value : 'technical',
        subSkillTag: (subInp ? subInp.value : '').trim(),
        phase: phaseSel ? phaseSel.value : 'defending',
        clipType: typeSel ? typeSel.value : 'current_baseline',
        veoUrl: rawUrl,
        matchDate: (dateInp ? dateInp.value : '').trim(),
        coachingCue: (cueInp ? cueInp.value : '').trim(),
        linkedWindowId: winSel && winSel.value ? winSel.value : null,
        addedByName: authorName,
        createdAt: Date.now()
      });

      if (titleInp) titleInp.value = '';
      if (urlInp) urlInp.value = '';
      if (subInp) subInp.value = '';
      if (cueInp) cueInp.value = '';

      persistCurrentTeamState();
      refreshModalHeader();
      renderPlayerVeoClips();
      showToast("Saved Veo clip to " + player.name + "'s film repository!");
    };
  }

  ['veoFilterCategorySelect', 'veoFilterTypeSelect', 'veoFilterWindowSelect'].forEach(selId => {
    const el = document.getElementById(selId) as HTMLSelectElement | null;
    if (el) {
      el.value = 'ALL';
      el.onchange = renderPlayerVeoClips;
    }
  });

  populateVeoSkillSuggestions();
  renderEvalWorkspace();
  renderPlayerVeoClips();

  // Populate IDP Goals & Summary
  const superpowersInp = document.getElementById('profileSuperpowersInput') as HTMLTextAreaElement | null;
  const focusInp = document.getElementById('profileNextLevelFocusInput') as HTMLTextAreaElement | null;
  const goalsListEl = document.getElementById('playerIdpGoalsList');
  const newGoalInp = document.getElementById('newIdpGoalInput') as HTMLInputElement | null;
  const addGoalBtn = document.getElementById('addIdpGoalBtn');
  const saveIdpBtn = document.getElementById('savePlayerIdpSummaryBtn');

  if (superpowersInp) superpowersInp.value = player.superpowers || '';
  if (focusInp) focusInp.value = player.nextLevelFocus || '';

  const renderGoalsList = () => {
    if (!goalsListEl) return;
    const goals: Array<Record<string, any>> = Array.isArray(player.developmentGoals) ? player.developmentGoals : [];
    if (goals.length === 0) {
      goalsListEl.innerHTML =
        '<div style="font-size:0.76rem;color:#64748b;padding:8px;text-align:center;border:1px dashed #cbd5e1;border-radius:8px;background:#ffffff;">No season development goals added yet. Add 1–3 focus goals above.</div>';
      return;
    }
    goalsListEl.innerHTML = goals
      .map(
        (g, gIdx) =>
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#ffffff;border:1px solid ' +
          (g.achieved ? '#86efac' : '#cbd5e1') +
          ';border-radius:9px;padding:7px 10px;">' +
            '<button type="button" class="toggle-idp-goal-btn" data-gidx="' + gIdx + '" style="background:' +
            (g.achieved ? '#059669' : '#eff6ff') + ';color:' + (g.achieved ? '#ffffff' : '#1e4e8c') +
            ';border:1px solid ' + (g.achieved ? '#059669' : '#bfdbfe') +
            ';border-radius:999px;padding:3px 9px;font-size:0.68rem;font-weight:800;cursor:pointer;white-space:nowrap;">' +
              (g.achieved ? '&#10003; Achieved' : 'In Progress') +
            '</button>' +
            '<span style="flex:1;font-size:0.81rem;font-weight:700;color:#0A2647;' +
            (g.achieved ? 'text-decoration:line-through;opacity:0.75;' : '') + '">' + escapeHtml(g.text) + '</span>' +
            '<button type="button" class="remove-idp-goal-btn" data-gidx="' + gIdx + '" style="background:none;border:none;color:#dc2626;font-weight:900;font-size:1rem;cursor:pointer;padding:0 4px;">&times;</button>' +
          '</div>'
      )
      .join('');

    goalsListEl.querySelectorAll('.toggle-idp-goal-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const gIdx = parseInt(btn.getAttribute('data-gidx') || '0', 10);
        if (player.developmentGoals[gIdx]) {
          player.developmentGoals[gIdx].achieved = !player.developmentGoals[gIdx].achieved;
          persistCurrentTeamState();
          renderGoalsList();
          if (typeof renderSessionGoalsAndFilmRefPanel === 'function') renderSessionGoalsAndFilmRefPanel();
        }
      };
    });
    goalsListEl.querySelectorAll('.remove-idp-goal-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const gIdx = parseInt(btn.getAttribute('data-gidx') || '0', 10);
        player.developmentGoals.splice(gIdx, 1);
        persistCurrentTeamState();
        renderGoalsList();
        if (typeof renderSessionGoalsAndFilmRefPanel === 'function') renderSessionGoalsAndFilmRefPanel();
      };
    });
  };
  renderGoalsList();

  if (addGoalBtn && newGoalInp) {
    const handleAddGoal = () => {
      const text = newGoalInp.value.trim();
      if (!text) {
        showToast('Enter a development goal first.');
        return;
      }
      if (!Array.isArray(player.developmentGoals)) player.developmentGoals = [];
      player.developmentGoals.push({ id: 'goal_' + Date.now(), text, achieved: false });
      newGoalInp.value = '';
      persistCurrentTeamState();
      renderGoalsList();
      if (typeof renderSessionGoalsAndFilmRefPanel === 'function') renderSessionGoalsAndFilmRefPanel();
      showToast('Added season development goal!');
    };
    addGoalBtn.onclick = handleAddGoal;
    newGoalInp.onkeydown = e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddGoal();
      }
    };
  }

  const renderPlayerIdpRecommendations = () => {
    const box = document.getElementById('playerIdpRecommendedDrillsBox');
    const aiBox = document.getElementById('aiPlayerIdpResultBox');
    if (aiBox) {
      aiBox.style.display = 'none';
      aiBox.innerHTML = '';
    }
    if (!box) return;
    const matched = matchDrillsForPlayerRubricGaps(player);
    if (matched.drills.length === 0) {
      box.innerHTML =
        '<div style="font-size:0.75rem;color:#64748b;padding:8px;background:#ffffff;border:1px dashed #cbd5e1;border-radius:8px;">Rate rubric windows or enter Next Level Focus above to surface matching drills from your Drill Library.</div>';
      return;
    }
    const gapTagsHtml = matched.gaps.length
      ? '<div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px;">' +
        matched.gaps.slice(0, 5).map(g => '<span class="badge badge-red" style="font-size:0.62rem;">Gap: ' + escapeHtml(g) + '</span>').join('') +
        '</div>'
      : '';
    box.innerHTML =
      gapTagsHtml +
      matched.drills
        .slice(0, 4)
        .map(
          (item, dIdx) =>
            '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:7px 10px;">' +
              '<div style="flex:1;min-width:190px;">' +
                '<div style="font-size:0.8rem;font-weight:800;color:#0A2647;">' + escapeHtml(item.drill.title) + '</div>' +
                '<div style="font-size:0.69rem;color:#64748b;">' +
                  escapeHtml(item.drill.category || 'Technical') + ' • ' + (item.drill.duration || 15) + ' min' +
                  (item.reasons.length ? ' • Matches: ' + escapeHtml(item.reasons.slice(0, 2).join(', ')) : '') +
                '</div>' +
              '</div>' +
              '<button type="button" class="btn btn-outline btn-sm insert-idp-rec-drill-btn" data-didx="' + dIdx + '" style="font-size:0.7rem;">+ Insert Into Session</button>' +
            '</div>'
        )
        .join('');
    box.querySelectorAll('.insert-idp-rec-drill-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const item = matched.drills[parseInt(btn.getAttribute('data-didx') || '0', 10)];
        if (item && item.drill && typeof appendDrillToCurrentSession === 'function') {
          appendDrillToCurrentSession(item.drill, { targetPartIdx: -1 });
          showToast('Inserted "' + item.drill.title + '" into active session!');
        }
      };
    });
  };

  if (saveIdpBtn) {
    saveIdpBtn.onclick = () => {
      player.superpowers = superpowersInp ? superpowersInp.value.trim() : '';
      player.nextLevelFocus = focusInp ? focusInp.value.trim() : '';
      persistCurrentTeamState();
      renderPlayerIdpRecommendations();
      showToast('Saved Superpowers & Next Level Focus!');
    };
  }
  renderPlayerIdpRecommendations();

  const aiIdpBtn = document.getElementById('aiSynthesizePlayerIdpBtn') as HTMLButtonElement | null;
  if (aiIdpBtn) {
    aiIdpBtn.onclick = async () => {
      const aiBox = document.getElementById('aiPlayerIdpResultBox');
      if (!aiBox) return;
      const matched = matchDrillsForPlayerRubricGaps(player);
      aiIdpBtn.disabled = true;
      aiIdpBtn.textContent = 'Synthesizing...';
      aiBox.style.display = 'block';
      aiBox.innerHTML = '<div style="font-size:0.78rem;color:#1e4e8c;font-weight:700;">Synthesizing personalized IDP drill plan from Club Library...</div>';
      try {
        const candidateDrills = (Array.isArray(drillLibrary) ? drillLibrary : [])
          .filter(hasVisibleDrillContent)
          .slice(0, 60)
          .map(d => ({
            id: d.id,
            title: d.title,
            category: d.category,
            subCategory: d.subCategory,
            duration: d.duration,
            tags: d.tags || [],
            coachingPoints: String(d.coachingPoints || '').slice(0, 220)
          }));
        const resp = await fetch('/api/synthesize-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'idp',
            theme: player.nextLevelFocus || matched.gaps.join(', ') || 'Technical & Tactical Growth',
            player: {
              name: player.name,
              positions: player.positions || [],
              preferredFoot: player.preferredFoot || '',
              superpowers: player.superpowers || '',
              nextLevelFocus: player.nextLevelFocus || '',
              gaps: matched.gaps
            },
            drills: candidateDrills
          })
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'AI synthesis unavailable');
        const recs = Array.isArray(data.recommendedDrills) ? data.recommendedDrills : [];
        aiBox.innerHTML =
          '<div style="font-size:0.78rem;font-weight:900;color:#0A2647;margin-bottom:4px;">&#10024; ' + escapeHtml(data.planTitle || 'AI IDP Plan') + '</div>' +
          '<div style="font-size:0.75rem;color:#334155;margin-bottom:8px;">' + escapeHtml(data.rationale || '') + '</div>' +
          recs
            .map(
              (r: Record<string, any>) =>
                '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:7px 9px;margin-bottom:5px;">' +
                  '<div style="font-size:0.78rem;font-weight:800;color:#0A2647;">' +
                    escapeHtml(r.drillTitle || 'Recommended Drill') +
                    ' <span class="badge badge-navy" style="font-size:0.6rem;">' + (r.durationMins || 15) + ' min</span>' +
                  '</div>' +
                  '<div style="font-size:0.72rem;color:#475569;margin-top:2px;">' + escapeHtml(r.whyItFits || '') + '</div>' +
                  (Array.isArray(r.coachingCues) && r.coachingCues.length
                    ? '<div style="font-size:0.7rem;color:#065f46;margin-top:2px;"><strong>Cues:</strong> ' + escapeHtml(r.coachingCues.join(' • ')) + '</div>'
                    : '') +
                '</div>'
            )
            .join('') +
          (Array.isArray(data.homeTrainingPrompts) && data.homeTrainingPrompts.length
            ? '<div style="font-size:0.72rem;color:#1e4e8c;margin-top:6px;"><strong>Weekly Homework:</strong> ' + escapeHtml(data.homeTrainingPrompts.join(' • ')) + '</div>'
            : '');
      } catch (err: any) {
        aiBox.innerHTML =
          '<div style="font-size:0.76rem;color:#991b1b;font-weight:700;">&#9888; ' +
          escapeHtml((err && err.message) || 'Unable to generate AI IDP plan.') +
          '</div>';
      } finally {
        aiIdpBtn.disabled = false;
        aiIdpBtn.innerHTML = '&#10024; AI IDP Drill Plan';
      }
    };
  }

  // Populate Timestamped Coaching Feedback Log
  const fbCatSel = document.getElementById('newFeedbackCategorySelect') as HTMLSelectElement | null;
  const fbNoteInp = document.getElementById('newFeedbackNoteInput') as HTMLTextAreaElement | null;
  const addFbBtn = document.getElementById('addPlayerFeedbackBtn');
  const fbListEl = document.getElementById('playerFeedbackLogList');

  const renderFeedbackLog = () => {
    if (!fbListEl) return;
    const logs: Array<Record<string, any>> = Array.isArray(player.feedbackLog) ? player.feedbackLog : [];
    if (fbCountEl) fbCountEl.textContent = String(logs.length);
    if (logs.length === 0) {
      fbListEl.innerHTML =
        '<div style="font-size:0.78rem;color:#64748b;padding:16px;text-align:center;border:1px dashed #cbd5e1;border-radius:10px;background:#f8fafc;">No coaching feedback entries logged yet. Add a training note, game evaluation, or 1-on-1 check-in above.</div>';
      return;
    }
    fbListEl.innerHTML = logs
      .map((fb, fIdx) => {
        const catBadge =
          fb.category === 'Game Evaluation'
            ? 'badge-emerald'
            : fb.category === '1-on-1 Check-In'
              ? 'badge-amber'
              : 'badge-navy';
        return (
          '<div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;">' +
              '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' +
                '<span class="badge ' + catBadge + '">' + escapeHtml(fb.category || 'Training Note') + '</span>' +
                '<span style="font-size:0.72rem;font-weight:700;color:#64748b;">' + escapeHtml(fb.date || '') + ' • ' + escapeHtml(fb.author || 'AFC Staff') + '</span>' +
              '</div>' +
              '<button type="button" class="remove-feedback-entry-btn" data-fidx="' + fIdx + '" style="background:none;border:none;color:#dc2626;font-weight:900;font-size:0.95rem;cursor:pointer;padding:0 4px;" title="Delete note">&times;</button>' +
            '</div>' +
            '<div style="font-size:0.82rem;color:#1e293b;line-height:1.45;white-space:pre-line;">' + escapeHtml(fb.note || '') + '</div>' +
          '</div>'
        );
      })
      .join('');

    fbListEl.querySelectorAll('.remove-feedback-entry-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const fIdx = parseInt(btn.getAttribute('data-fidx') || '0', 10);
        player.feedbackLog.splice(fIdx, 1);
        persistCurrentTeamState();
        renderFeedbackLog();
      };
    });
  };
  renderFeedbackLog();

  if (addFbBtn && fbNoteInp) {
    addFbBtn.onclick = () => {
      const noteText = fbNoteInp.value.trim();
      if (!noteText) {
        showToast('Enter a coaching feedback note first.');
        return;
      }
      const authorName =
        (currentUser && (currentUser.displayName || currentUser.email)) ||
        ((document.getElementById('sessionCoachInput') as HTMLInputElement | null) || {}).value ||
        'Ambassadors FC Staff';
      if (!Array.isArray(player.feedbackLog)) player.feedbackLog = [];
      player.feedbackLog.unshift({
        id: 'fb_' + Date.now(),
        date: getLocalTodayIso(),
        author: authorName,
        category: fbCatSel ? fbCatSel.value : 'Training Note',
        note: noteText
      });
      fbNoteInp.value = '';
      persistCurrentTeamState();
      renderFeedbackLog();
      showToast('Logged ' + (fbCatSel ? fbCatSel.value : 'Coaching Feedback') + '!');
    };
  }

  // Populate Attendance stats & history
  if (rateEl) rateEl.textContent = stats.total > 0 ? stats.rate + '%' : '—';
  if (presEl) presEl.textContent = String(stats.present);
  if (excEl) excEl.textContent = String(stats.excused);
  if (unexcEl) unexcEl.textContent = String(stats.unexcused);

  if (listEl) {
    if (stats.history.length === 0) {
      listEl.innerHTML =
        '<div style="background:#f8fafc;border:1px dashed #cbd5e1;border-radius:10px;padding:18px;text-align:center;font-size:0.8rem;color:#64748b;">' +
          'No saved training sessions or games logged for <strong>' + escapeHtml(player.name) + '</strong> yet.<br>' +
          'Mark attendance in the <strong>Session Builder</strong> or <strong>Game Day</strong> tab and click Save to build their history.' +
        '</div>';
    } else {
      listEl.innerHTML = stats.history
        .map((item, hIdx) => {
          const isPres = item.status === 'present';
          const isExc = item.status === 'excused';
          const badgeClass = isPres ? 'badge-emerald' : isExc ? 'badge-amber' : 'badge-red';
          const statusLabel = isPres ? 'Present' : isExc ? 'Excused Absent' : 'Not Present';
          return (
            '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">' +
              '<div style="flex:1;min-width:190px;">' +
                '<div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;">' +
                  '<span class="badge ' + badgeClass + '">' + statusLabel + '</span>' +
                  '<span style="font-size:0.72rem;font-weight:700;color:#64748b;">' +
                    escapeHtml(item.date || '') + ' • ' + (item.eventType === 'game' ? 'Match' : 'Training') +
                  '</span>' +
                '</div>' +
                '<div style="font-size:0.84rem;font-weight:800;color:#0A2647;">' + escapeHtml(item.title || 'Session') + '</div>' +
                (!isPres
                  ? '<div style="font-size:0.75rem;color:#991b1b;margin-top:3px;"><strong>Reason:</strong> ' + escapeHtml(item.reason || 'No reason noted') + '</div>'
                  : '') +
              '</div>' +
              '<button type="button" class="btn btn-outline btn-sm edit-att-history-note-btn" data-hidx="' + hIdx + '" style="font-size:0.7rem;">Edit Note</button>' +
            '</div>'
          );
        })
        .join('');

      listEl.querySelectorAll('.edit-att-history-note-btn').forEach(node => {
        const btn = node as HTMLButtonElement;
        btn.onclick = () => {
          const hIdx = parseInt(btn.getAttribute('data-hidx') || '0', 10);
          const entry = player.attendanceHistory[hIdx];
          if (!entry) return;
          openCustomPromptModal(
            'Update Absence Reason (' + (entry.date || '') + ')',
            'Enter reason why ' + player.name + ' missed ' + (entry.title || 'this event') + ':',
            entry.reason || '',
            newReason => {
              entry.reason = (newReason || '').trim();
              if (entry.status === 'present' && entry.reason) entry.status = 'unexcused';
              persistCurrentTeamState();
              openPlayerProfileModalController({ ...ctx, initialTab: 'attendance', focusFieldId: undefined });
              renderRoster();
              showToast('Updated attendance note for ' + player.name);
            }
          );
        };
      });
    }
  }

  const printBtn = document.getElementById('printPlayerProfileBtn');
  if (printBtn) {
    printBtn.onclick = () => {
      printPlayerFeedbackHandout({
        player,
        stats,
        activeEvalWindowTab,
        activeTeamName,
        clubBranding
      });
    };
  }

  document.querySelectorAll('.profile-subtab-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => onTabChange(btn.getAttribute('data-profile-tab') || 'profile');
  });
  onTabChange(initialTab || 'profile');

  modal.classList.add('open');
  if (focusFieldId) {
    setTimeout(() => {
      const target = document.getElementById(focusFieldId) as HTMLInputElement | null;
      if (target) {
        target.focus();
        if (typeof target.select === 'function') target.select();
      }
    }, 40);
  }
}
