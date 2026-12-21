import type { PlayerRecord } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import type { PlayerLearningSuiteContext } from './playerLearningSuite.ts';
import {
  getActiveProfileSubTab, renderFeedbackPaneListHtml,
  resetProfileNonPlayerPanes, setActiveProfileSubTab, splitProfileFeedbackLogs, syncProfileSubTabsView
} from './profileProgressDropdowns.ts';
import { renderMyProgressViewHtml } from './profileProgressMarkup.ts';

let activeSuiteEvalWindow: 'session_1' | 'session_2' | 'session_3' = 'session_1';
let selectedProgressPlayerIdOrName = '';
let lastAutoScopedTeam = '';

export function resolveMatchedRosterPlayer(
  rosterPlayers: PlayerRecord[],
  currentUser: { email?: string; displayName?: string } | null,
  explicitOverride: string,
  viewerRole = '',
  candidateNames: string[] = []
): PlayerRecord | null {
  const list = Array.isArray(rosterPlayers) ? rosterPlayers : [];
  if (list.length === 0) return null;

  const isPlayerViewer = viewerRole === 'Player';
  if (!isPlayerViewer && explicitOverride) {
    const byExplicit = list.find(
      p => p && (p.id === explicitOverride || String(p.name || '').toLowerCase() === explicitOverride.toLowerCase())
    );
    if (byExplicit) return byExplicit;
  }

  const userEmail = String((currentUser && currentUser.email) || '').trim().toLowerCase();
  if (userEmail) {
    const emailMatch = list.find(p => p && String((p as any).email || '').trim().toLowerCase() === userEmail);
    if (emailMatch) return emailMatch;
  }

  const normNames = Array.from(
    new Set(
      [...(Array.isArray(candidateNames) ? candidateNames : []), (currentUser && currentUser.displayName) || '']
        .map(n => String(n || '').replace(/\s+/g, ' ').trim().toLowerCase())
        .filter(Boolean)
    )
  );
  for (const targetName of normNames) {
    const exactName = list.find(p => {
      if (!p) return false;
      const pEmail = String((p as any).email || '').trim().toLowerCase();
      if (userEmail && pEmail && pEmail !== userEmail) return false;
      return String(p.name || '').replace(/\s+/g, ' ').trim().toLowerCase() === targetName;
    });
    if (exactName) return exactName;
  }
  for (const targetName of normNames) {
    if (targetName.length < 3) continue;
    const partials = list.filter(p => {
      if (!p) return false;
      const pEmail = String((p as any).email || '').trim().toLowerCase();
      if (userEmail && pEmail && pEmail !== userEmail) return false;
      const pn = String(p.name || '').replace(/\s+/g, ' ').trim().toLowerCase();
      return Boolean(pn && (pn.includes(targetName) || targetName.includes(pn)));
    });
    if (partials.length === 1) return partials[0];
  }
  return isPlayerViewer ? null : list[0] || null;
}


export function resetProfileProgressSelection(): void {
  selectedProgressPlayerIdOrName = '';
  lastAutoScopedTeam = '';
}

export function renderProfileProgressAndGoalsSection(ctx: PlayerLearningSuiteContext): void {
  const card = document.getElementById('profileProgressAndGoalsCard');
  const bodyEl = document.getElementById('profileProgressBody');
  if (!card || !bodyEl) return;

  const role = String(ctx.currentUserRole || '');
  const isPlayer = role === 'Player';
  const allowedRole = isPlayer || role === 'Head Coach' || role === 'Assistant Coach';
  const assignedTeams = Array.from(new Set((Array.isArray(ctx.userTeams) ? ctx.userTeams : []).filter(Boolean)));
  const teams = assignedTeams.length > 0 ? assignedTeams : !isPlayer && ctx.activeTeamName ? [ctx.activeTeamName] : [];
  if (!ctx.currentUser || !allowedRole || teams.length === 0) {
    card.style.display = 'none';
    bodyEl.innerHTML = '';
    resetProfileNonPlayerPanes();
    return;
  }

  const scopedTeam = teams.includes(ctx.activeTeamName) ? ctx.activeTeamName : teams[0];
  if (isPlayer && ctx.activeTeamName !== scopedTeam) {
    bodyEl.innerHTML = '';
    if (lastAutoScopedTeam !== scopedTeam) { lastAutoScopedTeam = scopedTeam; ctx.onSelectTeam(scopedTeam); }
    return;
  }
  lastAutoScopedTeam = '';

  card.style.display = 'block';
  const subtitleEl = document.getElementById('profileProgressSubtitle');
  const teamSelectEl = document.getElementById('profileProgressTeamSelect') as HTMLSelectElement | null;
  if (teamSelectEl) {
    const showTeamSelect = !isPlayer && teams.length > 1;
    teamSelectEl.style.display = showTeamSelect ? 'inline-block' : 'none';
    teamSelectEl.innerHTML = showTeamSelect
      ? teams.map(t => '<option value="' + escapeHtml(t) + '"' + (t === scopedTeam ? ' selected' : '') + '>' + escapeHtml(t) + '</option>').join('')
      : '';
    teamSelectEl.onchange = showTeamSelect
      ? () => { if (teamSelectEl.value && teamSelectEl.value !== ctx.activeTeamName) { selectedProgressPlayerIdOrName = ''; ctx.onSelectTeam(teamSelectEl.value); } }
      : null;
  }

  const matchedPlayer = resolveMatchedRosterPlayer(ctx.rosterPlayers, ctx.currentUser, selectedProgressPlayerIdOrName, ctx.currentUserRole, ctx.candidatePlayerNames);
  if (subtitleEl) {
    subtitleEl.textContent = (scopedTeam || 'Ambassadors FC') +
      (matchedPlayer ? ' • ' + formatPlayerShortName(matchedPlayer.name) : isPlayer && ctx.currentUser.displayName ? ' • ' + ctx.currentUser.displayName : '');
  }

  bodyEl.innerHTML = renderMyProgressViewHtml(matchedPlayer, ctx.rosterPlayers, ctx, activeSuiteEvalWindow);
  const rawFeedback = matchedPlayer && Array.isArray(matchedPlayer.feedbackLog) ? matchedPlayer.feedbackLog : [];
  const { coachFeedback, reflections } = splitProfileFeedbackLogs(rawFeedback);
  const fbBody = document.getElementById('profileFeedbackPaneBody');
  const refBody = document.getElementById('profileReflectionsPaneBody');
  if (fbBody) fbBody.innerHTML = renderFeedbackPaneListHtml(coachFeedback, 'No coaching feedback notes logged yet.');
  if (refBody) refBody.innerHTML = renderFeedbackPaneListHtml(reflections, isPlayer ? 'No reflections logged yet.' : 'No player reflections logged yet.');
  const progressGoalsCount = matchedPlayer
    ? (Array.isArray(matchedPlayer.developmentGoals) ? matchedPlayer.developmentGoals.length : 0)
    : (Array.isArray(ctx.personalGoals) ? ctx.personalGoals.length : 0);
  syncProfileSubTabsView({
    activeSubTab: getActiveProfileSubTab(),
    isPlayerViewer: isPlayer,
    progressCount: progressGoalsCount,
    feedbackCount: coachFeedback.length,
    reflectionsCount: reflections.length,
    onSelectSubTab: nextTab => {
      setActiveProfileSubTab(nextTab);
      renderProfileProgressAndGoalsSection(ctx);
    }
  });
  const playerSel = document.getElementById('plsProgressPlayerSelect') as HTMLSelectElement | null;
  if (playerSel && role !== 'Player') {
    playerSel.onchange = () => {
      selectedProgressPlayerIdOrName = playerSel.value;
      renderProfileProgressAndGoalsSection(ctx);
    };
  }
  const bindFeedbackItemClicks = (container: HTMLElement | null) => {
    if (!container || !matchedPlayer || typeof ctx.onEditOwnProfile !== 'function') return;
    container.querySelectorAll<HTMLElement>('.profile-pane-item-btn').forEach(btn => {
      btn.onclick = () => {
        const targetDomId = btn.getAttribute('data-fb-dom-id') || '';
        ctx.onEditOwnProfile!(matchedPlayer, 'feedback', targetDomId || undefined);
      };
    });
  };
  bindFeedbackItemClicks(fbBody);
  bindFeedbackItemClicks(refBody);
  bindFeedbackItemClicks(bodyEl);

  const openProfileBtn = document.getElementById('plsOpenOwnProfileBtn');
  if (openProfileBtn && typeof ctx.onEditOwnProfile === 'function') {
    openProfileBtn.onclick = () => {
      ctx.onEditOwnProfile!(matchedPlayer);
    };
  }
  bodyEl.querySelectorAll('.pls-eval-win-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      activeSuiteEvalWindow = (btn.getAttribute('data-win') || 'session_1') as 'session_1' | 'session_2' | 'session_3';
      renderProfileProgressAndGoalsSection(ctx);
    };
  });

  if (role === 'Player' && typeof ctx.onUpdateOwnGoals === 'function') {
    const activeGoals = (
      matchedPlayer
        ? Array.isArray(matchedPlayer.developmentGoals) ? matchedPlayer.developmentGoals : []
        : Array.isArray(ctx.personalGoals) ? ctx.personalGoals : []
    ).map(g => ({ ...g }));

    const addGoalBtn = document.getElementById('plsInlineAddGoalBtn');
    const newGoalInp = document.getElementById('plsInlineNewGoalInput') as HTMLInputElement | null;
    const submitNewGoal = () => {
      const text = (newGoalInp ? newGoalInp.value : '').trim();
      if (!text) {
        ctx.showToast('Enter a development goal first.');
        return;
      }
      const next = [...activeGoals, { id: 'goal_' + Date.now(), text, achieved: false }];
      ctx.onUpdateOwnGoals!({ player: matchedPlayer, goals: next, notifySummary: 'Added season goal: ' + text });
      ctx.showToast('Added season development goal!');
    };
    if (addGoalBtn) addGoalBtn.onclick = submitNewGoal;
    if (newGoalInp) {
      newGoalInp.onkeydown = e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          submitNewGoal();
        }
      };
    }
    bodyEl.querySelectorAll('.pls-inline-toggle-goal-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const gIdx = parseInt(btn.getAttribute('data-gidx') || '-1', 10);
        if (gIdx < 0 || !activeGoals[gIdx]) return;
        const next = activeGoals.map((g, idx) => (idx === gIdx ? { ...g, achieved: !g.achieved } : g));
        const toggled = next[gIdx];
        ctx.onUpdateOwnGoals!({
          player: matchedPlayer,
          goals: next,
          notifySummary: (toggled.achieved ? 'Achieved goal: ' : 'Reopened goal: ') + toggled.text
        });
      };
    });
    bodyEl.querySelectorAll('.pls-inline-remove-goal-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const gIdx = parseInt(btn.getAttribute('data-gidx') || '-1', 10);
        if (gIdx < 0 || !activeGoals[gIdx]) return;
        const next = activeGoals.filter((_, idx) => idx !== gIdx);
        ctx.onUpdateOwnGoals!({ player: matchedPlayer, goals: next, notifySummary: null });
      };
    });
  }
}
