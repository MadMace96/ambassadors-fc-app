import { EVAL_WINDOW_META } from '../../shared/constants.ts';
import {
  countEvaluationRatedFields,
  createBlankEvaluationWindow,
  getFitnessStatusLabel,
  normalizePlayerAttendanceModel,
  resolveRubricRoleFromPositions
} from '../../shared/utils/evaluation.ts';
import { formatPlayerShortName, normalizeSchoolName, validateAndFormatDob } from '../../shared/utils/text.ts';
import { getPlayerAttendanceStats, SIDE_SPECIFIC_POSITIONS } from './playerAttendance.ts';
import { printPlayerFeedbackHandout, renderPlayerEvalWorkspaceBody } from './playerEvalPrint.ts';
import { bindAndRenderPlayerIdpTab } from './playerProfileIdpTab.ts';
import { bindAndRenderPlayerFeedbackAndAttendanceTabs } from './playerProfileLogsTab.ts';
import { bindAndRenderPlayerVeoClipsTab, populatePlayerVeoSkillSuggestions } from './playerProfileVeoTab.ts';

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

  const refreshModalHeader = () => {
    if (badgeEl) badgeEl.textContent = activeTeamName || 'Team Roster';
    if (nameEl) {
      const shortLbl = formatPlayerShortName(player.name);
      nameEl.textContent =
        (player.jerseyNumber ? '#' + player.jerseyNumber + ' ' : '') +
        player.name +
        (shortLbl && shortLbl !== player.name ? ' (' + shortLbl + ')' : '');
    }
    if (posEl) {
      const dobInfo = validateAndFormatDob(player.dob);
      const dobStr = dobInfo.valid && dobInfo.formatted ? ' • DOB: ' + dobInfo.formatted : '';
      const schoolStr = player.school ? ' • ' + String(player.school) : '';
      const trainOnlyStr = player.trainOnly ? ' • TRAIN ONLY' : '';
      posEl.textContent =
        'Positions: ' +
        (player.positions && player.positions.length ? player.positions.join(', ') : 'Unassigned') +
        ' • Rubric Role: ' +
        (player.rubricRole || resolveRubricRoleFromPositions(player.positions)) +
        trainOnlyStr +
        dobStr +
        schoolStr +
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

  const jerseyInp = document.getElementById('profileEditJerseyInput') as HTMLInputElement | null;
  const nameInp = document.getElementById('profileEditNameInput') as HTMLInputElement | null;
  const dobInp = document.getElementById('profileEditDobInput') as HTMLInputElement | null;
  const dobHintEl = document.getElementById('profileEditDobHint') as HTMLElement | null;
  const schoolInp = document.getElementById('profileEditSchoolInput') as HTMLInputElement | null;
  const footSel = document.getElementById('profileEditFootSelect') as HTMLSelectElement | null;
  const fitSel = document.getElementById('profileEditFitnessSelect') as HTMLSelectElement | null;
  const fitNoteInp = document.getElementById('profileEditFitnessNoteInput') as HTMLInputElement | null;
  const trainOnlyChk = document.getElementById('profileEditTrainOnlyCheckbox') as HTMLInputElement | null;
  const posInp = document.getElementById('profileEditPositionsInput') as HTMLInputElement | null;
  const posGrid = document.getElementById('profilePositionPickerGrid');

  const updateRosterDobHint = (rawDob: string) => {
    if (!dobHintEl) return;
    const res = validateAndFormatDob(rawDob);
    if (!res.valid) {
      dobHintEl.className = 'profile-validation-hint is-error';
      dobHintEl.textContent = res.error || 'Invalid Date of Birth';
    } else if (res.formatted) {
      dobHintEl.className = 'profile-validation-hint is-valid';
      dobHintEl.textContent = res.formatted + (res.age !== null ? ' · Age ' + res.age : '');
    } else {
      dobHintEl.className = 'profile-validation-hint';
      dobHintEl.textContent = '';
    }
  };

  if (jerseyInp) jerseyInp.value = player.jerseyNumber || '';
  if (nameInp) nameInp.value = player.name || '';
  if (dobInp) {
    dobInp.value = player.dob || '';
    updateRosterDobHint(dobInp.value);
    dobInp.oninput = () => updateRosterDobHint(dobInp.value);
  }
  if (schoolInp) schoolInp.value = player.school || '';
  if (footSel) footSel.value = player.preferredFoot || '';
  if (fitSel) fitSel.value = player.fitnessStatus || 'fit';
  if (fitNoteInp) fitNoteInp.value = player.fitnessNote || '';
  if (trainOnlyChk) trainOnlyChk.checked = Boolean(player.trainOnly);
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

  let activeEvalWindowTab = 'session_1';
  if (player.evaluations && countEvaluationRatedFields(player.evaluations.session_3) > 0) activeEvalWindowTab = 'session_3';
  else if (player.evaluations && countEvaluationRatedFields(player.evaluations.session_2) > 0) activeEvalWindowTab = 'session_2';

  const populateVeoSkillSuggestions = () => populatePlayerVeoSkillSuggestions(player);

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
      const nextName = (nameInp ? nameInp.value : '').replace(/\s+/g, ' ').trim();
      if (!nextName) {
        showToast('Player name cannot be blank.');
        return;
      }
      const dobCheck = validateAndFormatDob(dobInp ? dobInp.value : '');
      if (!dobCheck.valid) {
        updateRosterDobHint(dobInp ? dobInp.value : '');
        showToast(dobCheck.error || 'Please enter a valid Date of Birth.');
        return;
      }
      const schoolCheck = normalizeSchoolName(schoolInp ? schoolInp.value : '');
      if (!schoolCheck.valid) {
        showToast(schoolCheck.error || 'Please enter a valid school name.');
        return;
      }
      const prevName = player.name;
      const nextJersey = (jerseyInp ? jerseyInp.value : '').replace(/^#/, '').trim();
      const nextPos = normalizePositionTagList(posInp ? posInp.value : '');
      player.name = nextName;
      player.dob = dobCheck.iso;
      player.school = schoolCheck.value;
      if (schoolInp) schoolInp.value = schoolCheck.value;
      player.jerseyNumber = nextJersey;
      player.positions = nextPos;
      player.updatedAt = Date.now();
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
      player.trainOnly = Boolean(trainOnlyChk ? trainOnlyChk.checked : player.trainOnly);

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
      showToast('Saved profile & #' + (nextJersey || '—') + ' for ' + formatPlayerShortName(nextName) + ' (synced to Game Day)!');
    };
  }

  document.querySelectorAll('#playerEvalWindowTabs .eval-window-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      activeEvalWindowTab = btn.getAttribute('data-eval-window') || 'session_1';
      renderEvalWorkspace();
    };
  });

  populateVeoSkillSuggestions();
  renderEvalWorkspace();
  bindAndRenderPlayerVeoClipsTab({
    player,
    currentUser,
    persistCurrentTeamState,
    refreshModalHeader,
    showToast
  });
  bindAndRenderPlayerIdpTab({
    player,
    drillLibrary,
    hasVisibleDrillContent,
    matchDrillsForPlayerRubricGaps,
    appendDrillToCurrentSession,
    persistCurrentTeamState,
    renderSessionGoalsAndFilmRefPanel,
    showToast
  });
  bindAndRenderPlayerFeedbackAndAttendanceTabs({
    player,
    currentUser,
    stats,
    persistCurrentTeamState,
    renderRoster,
    openCustomPromptModal,
    showToast,
    reopenAttendanceTab: () => openPlayerProfileModalController({ ...ctx, initialTab: 'attendance', focusFieldId: undefined })
  });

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
