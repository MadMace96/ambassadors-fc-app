import type { PublishNotificationInput } from '../../shared/contracts.ts';
import { EVAL_WINDOW_META } from '../../shared/constants.ts';
import {
  countEvaluationRatedFields,
  createBlankEvaluationWindow,
  getFitnessStatusLabel,
  isTrainOnlyPlayer,
  isTrainOnlyPositionToken,
  normalizePlayerAttendanceModel,
  resolveRubricRoleFromPositions
} from '../../shared/utils/evaluation.ts';
import { formatPlayerShortName, normalizeSchoolName, validateAndFormatDob } from '../../shared/utils/text.ts';
import { sanitizeRichTextHtml } from '../session-builder/bulletEditor.ts';
import { canManageDepthChart, normalizePositionTagList, readDepthRankingsFromDom, renderPlayerDepthChartEditor } from './depthChart.ts';
import { getPlayerAttendanceStats } from './playerAttendance.ts';
import { mountPositionMultiSelectDropdown } from './positionMultiSelect.ts';
import { applyProfileInitialSectionState, bindPlayerAttendanceSheetForProfile } from './playerAttendanceSheet.ts';
import { renderPlayerEvalWorkspaceBody } from './playerEvalPrint.ts';
import { bindAndRenderPlayerIdpTab } from './playerProfileIdpTab.ts';
import { bindAndRenderPlayerFeedbackAndAttendanceTabs } from './playerProfileLogsTab.ts';
import { bindAndRenderPlayerVeoClipsTab, populatePlayerVeoSkillSuggestions } from './playerProfileVeoTab.ts';

export interface PlayerProfileModalContext {
  playerIdx: number;
  initialTab?: string;
  focusFieldId?: string;
  returnTab?: string;
  rosterPlayers: Array<Record<string, any>>;
  savedGames?: Array<Record<string, any>>;
  drillLibrary: Array<Record<string, any>>;
  activeTeamName: string;
  currentUser: Record<string, any> | null;
  currentUserRole?: string;
  clubBranding: Record<string, any> | null;
  seasonsRegistry: Record<string, any> | null;
  archivedSeasonSnapshots: Record<string, any>;
  permanentPlayersRegistry: Record<string, any>;
  hasVisibleDrillContent: (d: Record<string, any>) => boolean;
  matchDrillsForPlayerRubricGaps: (player: Record<string, any>) => { gaps: string[]; drills: Array<Record<string, any>> };
  appendDrillToCurrentSession?: (drill: Record<string, any>, opts?: Record<string, any>) => unknown;
  computeDefaultSeasonCode: () => string;
  ensurePlayerIdentityId: (p: Record<string, any>) => string;
  syncPlayerToPermanentRegistry?: (p: Record<string, any>) => void;
  syncMasterRosterToGameDay: (opts?: Record<string, any>) => void;
  persistCurrentTeamState: (opts?: Record<string, any>) => unknown;
  onPlayerSelfProfileSaved?: (player: Record<string, any>) => void;
  onPlayerGoalsUpdated?: (player: Record<string, any>, summaryText: string) => void;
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
  onCloseProfile?: () => void;
  userAccessRegistry?: Record<string, any>;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
}

export function openPlayerProfileModalController(ctx: PlayerProfileModalContext): void {
  const {
    playerIdx,
    initialTab,
    focusFieldId,
    returnTab = 'roster',
    rosterPlayers,
    drillLibrary,
    activeTeamName,
    currentUser,
    currentUserRole = '',
    clubBranding,
    seasonsRegistry,
    archivedSeasonSnapshots,
    permanentPlayersRegistry,
    hasVisibleDrillContent,
    matchDrillsForPlayerRubricGaps,
    appendDrillToCurrentSession,
    computeDefaultSeasonCode,
    ensurePlayerIdentityId,
    syncPlayerToPermanentRegistry,
    syncMasterRosterToGameDay,
    persistCurrentTeamState,
    onPlayerSelfProfileSaved,
    onPlayerGoalsUpdated,
    renderRoster,
    renderSessionParts,
    renderGameRoster,
    renderGamePitch,
    renderSubLogList,
    renderSessionGoalsAndFilmRefPanel,
    openCustomPromptModal,
    showToast,
    onStateSync,
    onTabChange,
    onCloseProfile, userAccessRegistry, publishActivityNotification
  } = ctx;

  const player = rosterPlayers[playerIdx];
  const modal = document.getElementById('playerAttendanceModal');
  if (!player || !modal) return;
  normalizePlayerAttendanceModel(player);
  const isPlayerRole = currentUserRole === 'Player';
  const isTeamManager = currentUserRole === 'Team Manager';
  const isNotesReadOnly = isPlayerRole || isTeamManager;
  onStateSync(playerIdx, initialTab || (isPlayerRole ? 'idp' : 'profile'));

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
      const gradeStr = player.grade ? ' • Grade ' + String(player.grade) : '';
      const trainOnlyStr = isTrainOnlyPlayer(player) ? ' • TRAIN ONLY' : '';
      const cleanPos = Array.isArray(player.positions)
        ? player.positions.filter((pos: string) => !isTrainOnlyPositionToken(pos))
        : [];
      posEl.textContent =
        'Positions: ' +
        (cleanPos.length ? cleanPos.join(', ') : 'Unassigned') +
        ' • Rubric Role: ' +
        (player.rubricRole || resolveRubricRoleFromPositions(cleanPos)) +
        trainOnlyStr +
        dobStr +
        schoolStr +
        gradeStr +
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
    if (fbCountEl) {
      const fbAll = Array.isArray(player.feedbackLog) ? player.feedbackLog : [];
      const fbVisible = isPlayerRole ? fbAll.filter((f: any) => f?.visibility !== 'private') : fbAll;
      fbCountEl.textContent = String(fbVisible.length);
    }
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
  const gradeInp = document.getElementById('profileEditGradeInput') as HTMLInputElement | null;
  const footSel = document.getElementById('profileEditFootSelect') as HTMLSelectElement | null;
  const fitSel = document.getElementById('profileEditFitnessSelect') as HTMLSelectElement | null;
  const fitNoteInp = document.getElementById('profileEditFitnessNoteInput') as HTMLInputElement | null;
  const trainOnlyChk = document.getElementById('profileEditTrainOnlyCheckbox') as HTMLInputElement | null;
  const posInp = document.getElementById('profileEditPositionsInput') as HTMLInputElement | null;
  const posGrid = document.getElementById('profilePositionPickerGrid');

  // Coach-only vs Player self-service profile permissions
  const fitRow = document.getElementById('profileEditFitnessRow');
  const fitNoteRow = document.getElementById('profileEditFitnessNoteRow');
  const trainOnlyRow = document.getElementById('profileEditTrainOnlyRow');
  const veoAddBox = document.getElementById('playerVeoAddClipBox');
  const fbComposerBox = document.getElementById('playerFeedbackComposerBox');
  const aiIdpBtn = document.getElementById('aiSynthesizePlayerIdpBtn');

  const saveProfileBtn = document.getElementById('savePlayerProfileDetailsBtn') as HTMLButtonElement | null;
  const profileEditTabBtn = document.querySelector('#playerAttendanceModal .profile-subtab-btn[data-profile-tab="profile"]') as HTMLElement | null;

  if (jerseyInp) {
    jerseyInp.disabled = isPlayerRole;
    jerseyInp.title = isPlayerRole ? 'Jersey # is assigned by your coach' : '';
  }
  if (nameInp) nameInp.disabled = isPlayerRole;
  if (dobInp) dobInp.disabled = isPlayerRole;
  if (schoolInp) schoolInp.disabled = isPlayerRole;
  if (gradeInp) gradeInp.disabled = isPlayerRole;
  if (footSel) footSel.disabled = isPlayerRole;
  if (posInp) posInp.disabled = isPlayerRole;
  if (saveProfileBtn) saveProfileBtn.style.display = isPlayerRole ? 'none' : 'inline-flex';
  if (profileEditTabBtn) profileEditTabBtn.style.display = isPlayerRole ? 'none' : '';
  if (fitRow) fitRow.style.display = isPlayerRole ? 'none' : 'block';
  if (fitNoteRow) {
    fitNoteRow.style.display =
      isPlayerRole || (isTeamManager && !String(player.fitnessNote || '').trim()) ? 'none' : 'block';
  }
  if (fitNoteInp) {
    fitNoteInp.disabled = isTeamManager;
    fitNoteInp.readOnly = isTeamManager;
    fitNoteInp.placeholder = isTeamManager
      ? 'View only — coaches manage status notes'
      : 'e.g. Ankle sprain — light non-contact, expected full go Oct 15';
  }
  if (trainOnlyRow) trainOnlyRow.style.display = isPlayerRole ? 'none' : 'flex';
  if (veoAddBox) veoAddBox.style.display = isNotesReadOnly ? 'none' : 'flex';
  if (fbComposerBox) fbComposerBox.style.display = isNotesReadOnly ? 'none' : 'flex';
  if (aiIdpBtn) aiIdpBtn.style.display = isNotesReadOnly ? 'none' : 'inline-flex';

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
    dobInp.value = /^\d{4}-\d{2}-\d{2}$/.test(player.dob || '') ? player.dob : '';
    updateRosterDobHint(player.dob || '');
    dobInp.oninput = () => updateRosterDobHint(dobInp.value || (/^\d{4}$/.test(player.dob || '') ? player.dob : ''));
  }
  if (schoolInp) schoolInp.value = player.school || '';
  if (gradeInp) gradeInp.value = player.grade || '';
  if (footSel) footSel.value = player.preferredFoot || '';
  if (fitSel) fitSel.value = player.fitnessStatus || 'fit';
  if (fitNoteInp) fitNoteInp.value = player.fitnessNote || '';
  if (trainOnlyChk) trainOnlyChk.checked = isTrainOnlyPlayer(player);
  if (posInp) {
    posInp.value = Array.isArray(player.positions)
      ? player.positions.filter((pos: string) => !isTrainOnlyPositionToken(pos)).join(', ')
      : '';
  }

  const getParsedPositions = () => normalizePositionTagList(posInp ? posInp.value : '', isTrainOnlyPositionToken);
  const initialPositions = getParsedPositions();
  mountPositionMultiSelectDropdown(posGrid, {
    id: 'profilePositionMultiSelectBtn',
    selected: initialPositions,
    disabled: isPlayerRole,
    placeholder: 'Select primary & secondary positions...',
    title: 'Primary & Secondary Positions',
    onChange: nextPos => {
      if (posInp) posInp.value = nextPos.join(', ');
      renderPlayerDepthChartEditor({ player, positions: nextPos, currentUserRole });
    },
    onDone: finalPos => {
      if (isPlayerRole) return;
      const stamp = Date.now();
      Object.assign(player, { positions: [...finalPos], positionsUpdatedAt: stamp, rubricRole: resolveRubricRoleFromPositions(finalPos), updatedAt: stamp });
      if (posInp) posInp.value = finalPos.join(', ');
      renderPlayerDepthChartEditor({ player, positions: finalPos, currentUserRole });
      if (typeof syncPlayerToPermanentRegistry === 'function') syncPlayerToPermanentRegistry(player);
      syncMasterRosterToGameDay(); persistCurrentTeamState({ immediate: true });
      refreshModalHeader(); renderRoster(); renderGameRoster(); renderGamePitch();
      showToast('Saved positions for ' + formatPlayerShortName(player.name) + (finalPos.length ? ': ' + finalPos.join(', ') : ' (Cleared)'));
    }
  });
  renderPlayerDepthChartEditor({ player, positions: initialPositions, currentUserRole });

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
      currentUserRole,
      seasonsRegistry,
      archivedSeasonSnapshots,
      permanentPlayersRegistry,
      computeDefaultSeasonCode,
      ensurePlayerIdentityId,
      persistCurrentTeamState,
      refreshModalHeader,
      renderEvalWorkspace,
      populateVeoSkillSuggestions,
      showToast, userAccessRegistry, publishActivityNotification
    });
  };

  if (saveProfileBtn) {
    saveProfileBtn.onclick = () => {
      if (isPlayerRole) return;
      const nextName = (nameInp ? nameInp.value : '').replace(/\s+/g, ' ').trim();
      if (!nextName) {
        showToast('Player name cannot be blank.');
        return;
      }
      const rawDobInput = dobInp ? dobInp.value : '';
      const effectiveDobInput = rawDobInput || (/^\d{4}$/.test(player.dob || '') ? player.dob : '');
      const dobCheck = validateAndFormatDob(effectiveDobInput);
      if (!dobCheck.valid) {
        updateRosterDobHint(effectiveDobInput);
        showToast(dobCheck.error || 'Please enter a valid Date of Birth.');
        return;
      }
      const schoolCheck = normalizeSchoolName(schoolInp ? schoolInp.value : '');
      if (!schoolCheck.valid) {
        showToast(schoolCheck.error || 'Please enter a valid school name.');
        return;
      }
      const prevName = player.name;
      const nextJersey = isPlayerRole
        ? String(player.jerseyNumber || '').trim()
        : (jerseyInp ? jerseyInp.value : '').replace(/^#/, '').trim();
      const rawPosTokens = String(posInp ? posInp.value : '')
        .split(/[,/|&]+/)
        .map(s => s.trim())
        .filter(Boolean);
      const typedTrainOnly = rawPosTokens.some(isTrainOnlyPositionToken);
      const nextPos = getParsedPositions();
      player.name = nextName;
      player.dob = dobCheck.iso;
      player.school = String(schoolInp ? schoolInp.value : '').trim();
      player.grade = String(gradeInp ? gradeInp.value : '').trim();
      player.jerseyNumber = nextJersey;
      player.positions = nextPos;
      if (posInp) posInp.value = nextPos.join(', ');
      player.positionsUpdatedAt = player.updatedAt = Date.now();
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
      if (!isPlayerRole) {
        player.fitnessStatus = fitSel ? fitSel.value : 'fit';
        if (!isTeamManager) {
          player.fitnessNote = (fitNoteInp ? fitNoteInp.value : '').trim();
        }
        player.trainOnly = Boolean(trainOnlyChk ? trainOnlyChk.checked : player.trainOnly) || typedTrainOnly;
        if (trainOnlyChk) trainOnlyChk.checked = Boolean(player.trainOnly);
      }
      if (canManageDepthChart(currentUserRole)) {
        player.depthRankings = readDepthRankingsFromDom();
      }
      if (!isTeamManager && !isPlayerRole) {
        const superpowersInp = document.getElementById('profileSuperpowersInput') as HTMLTextAreaElement | null;
        const focusInp = document.getElementById('profileNextLevelFocusInput') as HTMLTextAreaElement | null;
        if (superpowersInp) player.superpowers = sanitizeRichTextHtml(superpowersInp.value);
        if (focusInp) player.nextLevelFocus = sanitizeRichTextHtml(focusInp.value);
      }

      if (isPlayerRole) {
        const cleanUserEmail = String((currentUser && currentUser.email) || '').trim().toLowerCase();
        if (cleanUserEmail && !player.email) {
          player.email = cleanUserEmail;
        }
      }

      if (typeof syncPlayerToPermanentRegistry === 'function') syncPlayerToPermanentRegistry(player);
      syncMasterRosterToGameDay({ renamedFrom: prevName, renamedTo: nextName });
      if (isPlayerRole && typeof onPlayerSelfProfileSaved === 'function') {
        onPlayerSelfProfileSaved(player);
      }
      persistCurrentTeamState({ immediate: true });
      refreshModalHeader();
      renderEvalWorkspace();
      populateVeoSkillSuggestions();
      renderRoster();
      renderSessionParts();
      renderGameRoster();
      renderGamePitch();
      renderSubLogList();
      showToast('Saved profile for ' + formatPlayerShortName(nextName) + '!');
      if (typeof onCloseProfile === 'function') {
        onCloseProfile();
      }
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
    player, currentUser, activeTeamName, userAccessRegistry, publishActivityNotification,
    isReadOnlyForPlayer: isNotesReadOnly, persistCurrentTeamState, refreshModalHeader, showToast
  });
  bindAndRenderPlayerIdpTab({
    player,
    drillLibrary,
    isPlayerRole,
    isReadOnlyNotes: isNotesReadOnly,
    isGoalsReadOnly: isTeamManager,
    hasVisibleDrillContent,
    matchDrillsForPlayerRubricGaps,
    appendDrillToCurrentSession,
    persistCurrentTeamState,
    syncPlayerToPermanentRegistry,
    onPlayerGoalsUpdated,
    renderRoster,
    renderSessionGoalsAndFilmRefPanel,
    showToast
  });
  bindAndRenderPlayerFeedbackAndAttendanceTabs({
    player, savedGames: ctx.savedGames, currentUser, currentUserRole, activeTeamName, userAccessRegistry, publishActivityNotification,
    isReadOnlyForPlayer: isNotesReadOnly, stats, persistCurrentTeamState, renderRoster, openCustomPromptModal, showToast,
    reopenAttendanceTab: () => openPlayerProfileModalController({ ...ctx, initialTab: 'attendance', focusFieldId: undefined })
  });

  bindPlayerAttendanceSheetForProfile({
    player,
    isReadOnlyForPlayer: isNotesReadOnly,
    computeStats: getPlayerAttendanceStats,
    openCustomPromptModal,
    persistCurrentTeamState,
    renderRoster,
    showToast
  });
  applyProfileInitialSectionState(initialTab);
  onTabChange(initialTab || (isPlayerRole ? 'idp' : 'profile'));

  document.querySelectorAll('.workspace-section').forEach(sec => sec.classList.remove('active'));
  modal.classList.add('active', 'open');

  const doneBtn = document.getElementById('donePlayerAttModalBtn');
  if (doneBtn) {
    doneBtn.innerHTML =
      returnTab === 'profile' ? '&larr; Back to Profile' : returnTab === 'calendar' ? '&larr; Back to Calendar' : '&larr; Back to Roster';
  }

  const resetTopScroll = () => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };
  resetTopScroll();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(resetTopScroll);

  if (focusFieldId) {
    setTimeout(() => {
      const target = document.getElementById(focusFieldId) as HTMLInputElement | null;
      if (target && !target.disabled) {
        try { target.focus({ preventScroll: true }); } catch { target.focus(); }
        if (typeof target.select === 'function') target.select();
      }
      resetTopScroll();
    }, 60);
  }
}
