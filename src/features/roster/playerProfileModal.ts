import type { PublishNotificationInput } from '../../shared/contracts.ts';
import { EVAL_WINDOW_META } from '../../shared/constants.ts';
import {
  countEvaluationRatedFields,
  createBlankEvaluationWindow,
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
import { printPlayerFeedbackHandout, renderPlayerEvalWorkspaceBody } from './playerEvalPrint.ts';
import {
  applyPlayerProfileRolePermissions,
  refreshPlayerProfileHeaderDom,
  updatePlayerDobHintEl
} from './playerProfileModalChrome.ts';
import { bindAndRenderPlayerIdpTab } from './playerProfileIdpTab.ts';
import { bindAndRenderPlayerFeedbackAndAttendanceTabs } from './playerProfileLogsTab.ts';
import { bindAndRenderPlayerVeoClipsTab, populatePlayerVeoSkillSuggestions } from './playerProfileVeoTab.ts';
import { bindProfilePagesDropdownAndSwipe, syncProfileDropdownLabels } from './profilePagesController.ts';
import { mountTextareaVoiceDictation } from '../../shared/utils/voiceDictation.ts';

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
    savedGames = [],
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
  const refreshModalHeader = () => refreshPlayerProfileHeaderDom(player, activeTeamName, stats);
  refreshModalHeader();

  const jerseyInp = document.getElementById('profileEditJerseyInput') as HTMLInputElement | null;
  const nameInp = document.getElementById('profileEditNameInput') as HTMLInputElement | null;
  const nicknameInp = document.getElementById('profileEditNicknameInput') as HTMLInputElement | null;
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

  const saveProfileBtn = document.getElementById('savePlayerProfileDetailsBtn') as HTMLButtonElement | null;
  applyPlayerProfileRolePermissions({
    player,
    isPlayerRole,
    isTeamManager,
    isNotesReadOnly,
    jerseyInp,
    nameInp,
    nicknameInp,
    dobInp,
    schoolInp,
    gradeInp,
    footSel,
    fitNoteInp,
    posInp,
    saveProfileBtn
  });
  const updateRosterDobHint = (rawDob: string) => updatePlayerDobHintEl(dobHintEl, rawDob);

  if (jerseyInp) jerseyInp.value = player.jerseyNumber || '';
  if (nameInp) nameInp.value = player.name || '';
  if (nicknameInp) nicknameInp.value = player.nickname || '';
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
    placeholder: 'Select positions...',
    title: 'Player Positions',
    onChange: nextPos => {
      if (posInp) posInp.value = nextPos.join(', ');
      renderPlayerDepthChartEditor({ player, positions: nextPos, currentUserRole });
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
      player.nickname = (nicknameInp ? nicknameInp.value : '').replace(/\s+/g, ' ').trim();
      player.dob = dobCheck.iso;
      player.school = schoolCheck.value;
      if (schoolInp) schoolInp.value = schoolCheck.value;
      player.grade = (gradeInp ? gradeInp.value : '').replace(/\s+/g, ' ').trim();
      player.jerseyNumber = nextJersey;
      player.positions = nextPos;
      if (posInp) posInp.value = nextPos.join(', ');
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
  mountTextareaVoiceDictation({
    textareaEl: document.getElementById('profileSuperpowersInput') as HTMLTextAreaElement | null,
    buttonEl: document.getElementById('dictateSuperpowersBtn') as HTMLButtonElement | null,
    disabled: isNotesReadOnly,
    getRosterHints: () => rosterPlayers,
    showToast
  });
  mountTextareaVoiceDictation({
    textareaEl: document.getElementById('profileNextLevelFocusInput') as HTMLTextAreaElement | null,
    buttonEl: document.getElementById('dictateNextLevelFocusBtn') as HTMLButtonElement | null,
    disabled: isNotesReadOnly,
    getRosterHints: () => rosterPlayers,
    showToast
  });
  bindAndRenderPlayerFeedbackAndAttendanceTabs({
    player, currentUser, activeTeamName, userAccessRegistry, publishActivityNotification,
    isReadOnlyForPlayer: isNotesReadOnly, savedGames, rosterPlayers, stats, persistCurrentTeamState, renderRoster, openCustomPromptModal, showToast,
    reopenAttendanceTab: () => openPlayerProfileModalController({ ...ctx, initialTab: 'attendance', focusFieldId: undefined })
  });

  const printBtn = document.getElementById('printPlayerProfileBtn');
  if (printBtn) {
    printBtn.onclick = () => printPlayerFeedbackHandout({ player, stats, activeEvalWindowTab, activeTeamName, clubBranding });
  }

  bindPlayerAttendanceSheetForProfile({
    player,
    isReadOnlyForPlayer: isNotesReadOnly,
    computeStats: getPlayerAttendanceStats,
    openCustomPromptModal,
    persistCurrentTeamState,
    renderRoster,
    showToast
  });
  bindProfilePagesDropdownAndSwipe(nextPage => {
    onStateSync(playerIdx, nextPage);
    onTabChange(nextPage);
  });
  applyProfileInitialSectionState(initialTab);
  syncProfileDropdownLabels();
  onTabChange(initialTab || (isPlayerRole ? 'idp' : 'profile'));

  document.querySelectorAll('.workspace-section').forEach(sec => sec.classList.remove('active'));
  modal.classList.add('active', 'open');

  const closeBtn = document.getElementById('closePlayerAttModalBtn');
  const doneBtn = document.getElementById('donePlayerAttModalBtn');
  if (closeBtn) {
    closeBtn.innerHTML =
      returnTab === 'profile' ? '&larr; Back to Profile' : returnTab === 'calendar' ? '&larr; Back to Calendar' : '&larr; Back to Roster';
  }
  if (doneBtn) {
    doneBtn.innerHTML =
      returnTab === 'profile' ? '&larr; Profile' : returnTab === 'calendar' ? '&larr; Calendar' : '&larr; Back';
  }

  const resetTopScroll = () => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  };
  resetTopScroll();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(resetTopScroll);

  const infoCard = document.getElementById('profileInfoCollapsibleCard');
  const infoToggleBtn = document.getElementById('profileInfoToggleBtn') as HTMLButtonElement | null;
  const INFO_COLLAPSE_KEY = 'afc_profile_info_collapsed';
  const applyInfoCollapsed = (collapsed: boolean) => {
    if (infoCard) infoCard.classList.toggle('is-collapsed', collapsed);
    modal.classList.toggle('is-info-collapsed', collapsed);
    if (infoToggleBtn) {
      infoToggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      const lbl = collapsed ? 'Expand player info' : 'Collapse player info';
      infoToggleBtn.setAttribute('aria-label', lbl);
      infoToggleBtn.setAttribute('title', lbl);
    }
  };
  if (infoCard) {
    let savedCollapsed = false;
    try { savedCollapsed = localStorage.getItem(INFO_COLLAPSE_KEY) === '1'; } catch { /* ignore */ }
    if (focusFieldId && infoCard.querySelector('#' + focusFieldId)) savedCollapsed = false;
    applyInfoCollapsed(savedCollapsed);
  }
  if (infoToggleBtn && infoCard) {
    infoToggleBtn.onclick = () => {
      const nextCollapsed = !infoCard.classList.contains('is-collapsed');
      applyInfoCollapsed(nextCollapsed);
      try { localStorage.setItem(INFO_COLLAPSE_KEY, nextCollapsed ? '1' : '0'); } catch { /* ignore */ }
    };
  }

  if (focusFieldId) {
    setTimeout(() => {
      const target = document.getElementById(focusFieldId) as HTMLElement | null;
      if (focusFieldId.startsWith('pfLogItem_') && target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        target.classList.add('is-highlighted-item');
        target.click();
        setTimeout(() => target.classList.remove('is-highlighted-item'), 2200);
        return;
      }
      const inp = target as HTMLInputElement | null;
      if (inp && !inp.disabled) {
        try { inp.focus({ preventScroll: true }); } catch { inp.focus(); }
        if (typeof inp.select === 'function') inp.select();
      }
      resetTopScroll();
    }, 80);
  }
}
