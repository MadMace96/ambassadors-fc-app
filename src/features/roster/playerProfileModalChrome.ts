import { EVAL_WINDOW_META } from '../../shared/constants.ts';
import {
  countEvaluationRatedFields,
  getFitnessStatusLabel,
  isTrainOnlyPlayer,
  isTrainOnlyPositionToken,
  resolveRubricRoleFromPositions
} from '../../shared/utils/evaluation.ts';
import { formatPlayerShortName, validateAndFormatDob } from '../../shared/utils/text.ts';

export function refreshPlayerProfileHeaderDom(
  player: Record<string, any>,
  activeTeamName: string,
  stats: { total: number; rate: number }
): void {
  const nameEl = document.getElementById('playerAttModalName');
  const badgeEl = document.getElementById('playerAttModalTeamBadge');
  const posEl = document.getElementById('playerAttModalPositions');
  const fitBadgeEl = document.getElementById('playerProfileFitnessBadge');
  const footBadgeEl = document.getElementById('playerProfileFootBadge');
  const fbCountEl = document.getElementById('playerProfileFeedbackCount');
  const fbCountBadgeEl = document.getElementById('playerProfileFeedbackCountBadge');
  const attChipEl = document.getElementById('playerProfileAttRateChip');
  const attChipBadgeEl = document.getElementById('playerProfileAttRateChipBadge');
  const revCountEl = document.getElementById('playerProfileReviewsCount');
  const revCountBadgeEl = document.getElementById('playerProfileReviewsCountBadge');
  const veoCountEl = document.getElementById('playerProfileVeoCount');
  const veoCountBadgeEl = document.getElementById('playerProfileVeoCountBadge');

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
  const fbText = String((player.feedbackLog || []).length);
  if (fbCountEl) fbCountEl.textContent = fbText;
  if (fbCountBadgeEl) fbCountBadgeEl.textContent = fbText;
  const attText = stats.total > 0 ? stats.rate + '%' : '—';
  if (attChipEl) attChipEl.textContent = attText;
  if (attChipBadgeEl) attChipBadgeEl.textContent = attText;
  const ratedWindows = EVAL_WINDOW_META.filter(
    w => countEvaluationRatedFields(player.evaluations && player.evaluations[w.id]) > 0
  ).length;
  const revText = ratedWindows + '/3';
  if (revCountEl) revCountEl.textContent = revText;
  if (revCountBadgeEl) revCountBadgeEl.textContent = revText;
  const veoText = String((player.veoClips || []).length);
  if (veoCountEl) veoCountEl.textContent = veoText;
  if (veoCountBadgeEl) veoCountBadgeEl.textContent = veoText;
}

export function applyPlayerProfileRolePermissions(params: {
  player: Record<string, any>;
  isPlayerRole: boolean;
  isTeamManager: boolean;
  isNotesReadOnly: boolean;
  jerseyInp: HTMLInputElement | null;
  nameInp: HTMLInputElement | null;
  dobInp: HTMLInputElement | null;
  schoolInp: HTMLInputElement | null;
  gradeInp: HTMLInputElement | null;
  footSel: HTMLSelectElement | null;
  fitNoteInp: HTMLInputElement | null;
  posInp: HTMLInputElement | null;
  saveProfileBtn: HTMLButtonElement | null;
}): void {
  const {
    player,
    isPlayerRole,
    isTeamManager,
    isNotesReadOnly,
    jerseyInp,
    nameInp,
    dobInp,
    schoolInp,
    gradeInp,
    footSel,
    fitNoteInp,
    posInp,
    saveProfileBtn
  } = params;

  const fitRow = document.getElementById('profileEditFitnessRow');
  const fitNoteRow = document.getElementById('profileEditFitnessNoteRow');
  const trainOnlyRow = document.getElementById('profileEditTrainOnlyRow');
  const veoAddBox = document.getElementById('playerVeoAddClipBox');
  const fbComposerBox = document.getElementById('playerFeedbackComposerBox');
  const aiIdpBtn = document.getElementById('aiSynthesizePlayerIdpBtn');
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
}

export function updatePlayerDobHintEl(dobHintEl: HTMLElement | null, rawDob: string): void {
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
}
