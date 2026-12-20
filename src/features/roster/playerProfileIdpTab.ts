import { apiAuthFetch } from '../../core/apiAuthFetch.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import {
  mountRichTextTextarea,
  richTextToPlainText,
  sanitizeRichTextHtml
} from '../session-builder/bulletEditor.ts';

export interface PlayerIdpTabDeps {
  player: Record<string, any>;
  drillLibrary: Array<Record<string, any>>;
  isPlayerRole?: boolean;
  isReadOnlyNotes?: boolean;
  isGoalsReadOnly?: boolean;
  hasVisibleDrillContent: (d: Record<string, any>) => boolean;
  matchDrillsForPlayerRubricGaps: (player: Record<string, any>) => { gaps: string[]; drills: Array<Record<string, any>> };
  appendDrillToCurrentSession?: (drill: Record<string, any>, opts?: Record<string, any>) => unknown;
  persistCurrentTeamState: (opts?: Record<string, any>) => unknown;
  syncPlayerToPermanentRegistry?: (p: Record<string, any>) => void;
  onPlayerGoalsUpdated?: (player: Record<string, any>, summaryText: string) => void;
  renderRoster?: () => void;
  renderSessionGoalsAndFilmRefPanel?: () => void;
  showToast: (msg: string) => void;
}

export function bindAndRenderPlayerIdpTab(deps: PlayerIdpTabDeps): void {
  const {
    player,
    drillLibrary,
    isPlayerRole = false,
    isReadOnlyNotes = false,
    isGoalsReadOnly = false,
    hasVisibleDrillContent,
    matchDrillsForPlayerRubricGaps,
    appendDrillToCurrentSession,
    persistCurrentTeamState,
    syncPlayerToPermanentRegistry,
    onPlayerGoalsUpdated,
    renderRoster,
    renderSessionGoalsAndFilmRefPanel,
    showToast
  } = deps;

  const superpowersInp = document.getElementById('profileSuperpowersInput') as HTMLTextAreaElement | null;
  const focusInp = document.getElementById('profileNextLevelFocusInput') as HTMLTextAreaElement | null;
  const goalsListEl = document.getElementById('playerIdpGoalsList');
  const goalComposerEl = document.getElementById('playerIdpGoalComposer');
  const newGoalInp = document.getElementById('newIdpGoalInput') as HTMLInputElement | null;
  const addGoalBtn = document.getElementById('addIdpGoalBtn');
  const saveIdpBtn = document.getElementById('savePlayerIdpSummaryBtn') as HTMLButtonElement | null;

  const goalsReadOnly = isReadOnlyNotes || isGoalsReadOnly;
  if (goalComposerEl) goalComposerEl.style.display = goalsReadOnly ? 'none' : 'flex';
  if (superpowersInp) superpowersInp.value = player.superpowers || '';
  if (focusInp) focusInp.value = player.nextLevelFocus || '';
  mountRichTextTextarea(superpowersInp, { minHeight: 88, readOnly: isReadOnlyNotes });
  mountRichTextTextarea(focusInp, { minHeight: 88, readOnly: isReadOnlyNotes });

  const commitGoalOrFocusUpdate = (notifySummary: string | null) => {
    player.updatedAt = Date.now();
    if (typeof syncPlayerToPermanentRegistry === 'function') syncPlayerToPermanentRegistry(player);
    persistCurrentTeamState({ immediate: true });
    if (typeof renderRoster === 'function') renderRoster();
    if (typeof renderSessionGoalsAndFilmRefPanel === 'function') renderSessionGoalsAndFilmRefPanel();
    if (notifySummary && typeof onPlayerGoalsUpdated === 'function') {
      onPlayerGoalsUpdated(player, notifySummary);
    }
  };

  const renderGoalsList = () => {
    if (!goalsListEl) return;
    const goals: Array<Record<string, any>> = Array.isArray(player.developmentGoals) ? player.developmentGoals : [];
    if (goals.length === 0) {
      goalsListEl.innerHTML =
        '<div style="font-size:0.76rem;color:#64748b;padding:8px;text-align:center;border:1px dashed #cbd5e1;border-radius:8px;background:#ffffff;">' +
        (goalsReadOnly ? 'No season development goals added yet.' : 'No season development goals added yet. Add 1–3 focus goals above.') +
        '</div>';
      return;
    }
    goalsListEl.innerHTML = goals
      .map(
        (g, gIdx) =>
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#ffffff;border:1px solid ' +
          (g.achieved ? '#86efac' : '#cbd5e1') +
          ';border-radius:9px;padding:7px 10px;">' +
            '<button type="button" class="toggle-idp-goal-btn" data-gidx="' + gIdx + '"' + (goalsReadOnly ? ' disabled' : '') + ' style="background:' +
            (g.achieved ? '#059669' : '#eff6ff') + ';color:' + (g.achieved ? '#ffffff' : '#1e4e8c') +
            ';border:1px solid ' + (g.achieved ? '#059669' : '#bfdbfe') +
            ';border-radius:999px;padding:3px 9px;font-size:0.68rem;font-weight:800;cursor:' + (goalsReadOnly ? 'default' : 'pointer') + ';white-space:nowrap;">' +
              (g.achieved ? '&#10003; Achieved' : 'In Progress') +
            '</button>' +
            '<span style="flex:1;font-size:0.81rem;font-weight:700;color:#0A2647;' +
            (g.achieved ? 'text-decoration:line-through;opacity:0.75;' : '') + '">' + escapeHtml(g.text) + '</span>' +
            (!goalsReadOnly
              ? '<button type="button" class="remove-idp-goal-btn" data-gidx="' + gIdx + '" style="background:none;border:none;color:#dc2626;font-weight:900;font-size:1rem;cursor:pointer;padding:0 4px;">&times;</button>'
              : '') +
          '</div>'
      )
      .join('');

    goalsListEl.querySelectorAll('.toggle-idp-goal-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        if (goalsReadOnly) return;
        const gIdx = parseInt(btn.getAttribute('data-gidx') || '0', 10);
        if (player.developmentGoals[gIdx]) {
          player.developmentGoals[gIdx].achieved = !player.developmentGoals[gIdx].achieved;
          commitGoalOrFocusUpdate(
            player.developmentGoals[gIdx].achieved
              ? 'Achieved goal: ' + player.developmentGoals[gIdx].text
              : 'Reopened goal: ' + player.developmentGoals[gIdx].text
          );
          renderGoalsList();
        }
      };
    });
    goalsListEl.querySelectorAll('.remove-idp-goal-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        if (goalsReadOnly) return;
        const gIdx = parseInt(btn.getAttribute('data-gidx') || '0', 10);
        player.developmentGoals.splice(gIdx, 1);
        commitGoalOrFocusUpdate(null);
        renderGoalsList();
      };
    });
  };
  renderGoalsList();

  if (addGoalBtn && newGoalInp) {
    const handleAddGoal = () => {
      if (goalsReadOnly) return;
      const text = newGoalInp.value.trim();
      if (!text) {
        showToast('Enter a development goal first.');
        return;
      }
      if (!Array.isArray(player.developmentGoals)) player.developmentGoals = [];
      player.developmentGoals.push({ id: 'goal_' + Date.now(), text, achieved: false });
      newGoalInp.value = '';
      commitGoalOrFocusUpdate('Added season goal: ' + text);
      renderGoalsList();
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
              (!isPlayerRole && !isReadOnlyNotes
                ? '<button type="button" class="btn btn-outline btn-sm insert-idp-rec-drill-btn" data-didx="' + dIdx + '" style="font-size:0.7rem;">+ Insert Into Session</button>'
                : '') +
            '</div>'
        )
        .join('');
    box.querySelectorAll('.insert-idp-rec-drill-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        if (isPlayerRole || isReadOnlyNotes) return;
        const item = matched.drills[parseInt(btn.getAttribute('data-didx') || '0', 10)];
        if (item && item.drill && typeof appendDrillToCurrentSession === 'function') {
          appendDrillToCurrentSession(item.drill, { targetPartIdx: -1 });
          showToast('Inserted "' + item.drill.title + '" into active session!');
        }
      };
    });
  };

  if (saveIdpBtn) {
    saveIdpBtn.disabled = isReadOnlyNotes;
    saveIdpBtn.onclick = () => {
      if (isReadOnlyNotes) return;
      player.superpowers = superpowersInp ? sanitizeRichTextHtml(superpowersInp.value) : '';
      player.nextLevelFocus = focusInp ? sanitizeRichTextHtml(focusInp.value) : '';
      const focusPlain = richTextToPlainText(player.nextLevelFocus || '').slice(0, 100);
      commitGoalOrFocusUpdate(
        focusPlain ? 'Updated Next Level Focus: ' + focusPlain : 'Updated Superpowers & Goals'
      );
      renderPlayerIdpRecommendations();
      showToast('Saved Superpowers & Next Level Focus!');
    };
  }
  renderPlayerIdpRecommendations();

  const aiIdpBtn = document.getElementById('aiSynthesizePlayerIdpBtn') as HTMLButtonElement | null;
  if (aiIdpBtn) {
    aiIdpBtn.onclick = async () => {
      if (isPlayerRole || isReadOnlyNotes) return;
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
            coachingPoints: richTextToPlainText(d.coachingPoints || '').slice(0, 220)
          }));
        const resp = await apiAuthFetch('/api/synthesize-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'idp',
            playerName: player.name,
            rubricRole: player.rubricRole || 'CM',
            positions: player.positions || [],
            nextLevelFocus: richTextToPlainText(player.nextLevelFocus || '') || matched.gaps.join(', ') || 'Technical & Tactical Growth',
            belowStandardCriteria: matched.gaps,
            drillCatalog: candidateDrills
          })
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'AI synthesis unavailable');
        const plan = data.plan || data;
        const recs = Array.isArray(plan.recommendedDrills) ? plan.recommendedDrills : [];
        aiBox.innerHTML =
          '<div style="font-size:0.78rem;font-weight:900;color:#0A2647;margin-bottom:4px;">&#10024; AI IDP Plan</div>' +
          '<div style="font-size:0.75rem;color:#334155;margin-bottom:8px;">' + escapeHtml(plan.playerPlanSummary || plan.rationale || '') + '</div>' +
          recs
            .map(
              (r: Record<string, any>) =>
                '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:7px 9px;margin-bottom:5px;">' +
                  '<div style="font-size:0.78rem;font-weight:800;color:#0A2647;">' +
                    escapeHtml(r.title || r.drillTitle || 'Recommended Drill') +
                  '</div>' +
                  '<div style="font-size:0.72rem;color:#475569;margin-top:2px;">' + escapeHtml(r.whyItHelps || r.whyItFits || '') + '</div>' +
                  (r.soloOrTeamCue
                    ? '<div style="font-size:0.7rem;color:#065f46;margin-top:2px;"><strong>Cue:</strong> ' + escapeHtml(r.soloOrTeamCue) + '</div>'
                    : '') +
                '</div>'
            )
            .join('') +
          (plan.weeklyMicroFocus
            ? '<div style="font-size:0.72rem;color:#1e4e8c;margin-top:6px;"><strong>Weekly Micro-Focus:</strong> ' + escapeHtml(plan.weeklyMicroFocus) + '</div>'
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
}
