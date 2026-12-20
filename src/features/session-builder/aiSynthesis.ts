import { apiAuthFetch } from '../../core/apiAuthFetch.ts';
import { escapeHtml, getLocalTodayIso, isPlaceholderCoachName, resolveLoggedInCoachName } from '../../shared/utils/index.ts';
import { extractMonthKeyFromDate, hasVisibleDrillContent } from '../drills/curriculumAnalytics.ts';
import { getFilmDedupeKey, loadRecentWatchedFilms } from '../videos/videoWatchTracker.ts';
import { getActiveRosterGoalsSummary, getSessionWatchedFilmPool } from './teamTalkPanel.ts';
import { ensureStandardTeamTalkPart, getSessionPartTypeDisplayLabel, isTeamTalkPart } from './templates.ts';

export interface AiGoalsAndFilmContext {
  playerGoals: Array<{ text: string; players: string[]; kind: string }>;
  watchedFilm: Array<{ title: string; category: string; cue: string; sourceLabel: string }>;
}

export function collectGoalsAndFilmForAi(params: {
  activeTeamName: string;
  rosterPlayers: Array<Record<string, any>>;
  currentParts: Array<Record<string, any>>;
}): AiGoalsAndFilmContext {
  const goals = getActiveRosterGoalsSummary(params.rosterPlayers as any[]).slice(0, 8);
  const film = getSessionWatchedFilmPool({
    activeTeamName: params.activeTeamName || 'club',
    rosterPlayers: params.rosterPlayers as any[],
    getCurrentSessionParts: () => params.currentParts as any[],
    getFilmDedupeKey,
    loadRecentWatchedFilms,
    removeWatchedFilmFromHistory: () => {},
    openInBuilderVideoPickerModal: () => {},
    openVideoItemInModal: () => {},
    markSessionDirty: () => {},
    renderSessionParts: () => {},
    showToast: () => {}
  }).slice(0, 6);
  return {
    playerGoals: goals.map(g => ({ text: g.text, players: g.players.slice(0, 4), kind: g.kind })),
    watchedFilm: film.map(f => ({
      title: f.title,
      category: f.category,
      cue: f.cue || '',
      sourceLabel: f.sourceLabel
    }))
  };
}

export function renderAiContextSummaryHtml(params: {
  docTitle?: string;
  gapLabels: string[];
  drillCount: number;
  goalsCount: number;
  filmCount: number;
}): string {
  const badges: string[] = [];
  if (params.goalsCount > 0) badges.push('<span class="badge badge-emerald">Goals (' + params.goalsCount + ')</span>');
  if (params.filmCount > 0) badges.push('<span class="badge badge-navy">Film (' + params.filmCount + ')</span>');
  if (params.docTitle) badges.push('<span class="badge badge-navy">DOC: ' + escapeHtml(params.docTitle) + '</span>');
  if (params.gapLabels.length > 0) {
    badges.push('<span class="badge badge-amber">Squad Gaps: ' + escapeHtml(params.gapLabels.slice(0, 3).join(', ')) + '</span>');
  }
  badges.push('<span>' + params.drillCount + ' Library Drills</span>');
  return '<div><strong>Context Used Automatically:</strong> ' + badges.join(' ') + '</div>';
}

function formatBulletLines(raw: unknown): string {
  const text = Array.isArray(raw) ? raw.join('\n') : String(raw || '');
  return text
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => (line.startsWith('•') ? line : '• ' + line.replace(/^[-*]\s*/, '')))
    .join('\n');
}

export async function requestAiSessionSynthesis(params: {
  teamName?: string;
  theme: string;
  targetDurationMins: number;
  expectedAttendance: number;
  docFocus: string;
  squadGaps: string[];
  playerGoals: Array<{ text: string; players: string[]; kind: string }>;
  watchedFilm: Array<{ title: string; category: string; cue: string; sourceLabel: string }>;
  candidateDrills: Array<Record<string, any>>;
}): Promise<Record<string, any>> {
  const resp = await apiAuthFetch('/api/synthesize-session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'session',
      teamName: params.teamName || 'Ambassadors FC',
      theme: params.theme,
      targetDurationMins: params.targetDurationMins,
      expectedAttendance: params.expectedAttendance,
      docFocus: params.docFocus,
      squadGaps: params.squadGaps,
      playerGoals: params.playerGoals,
      watchedFilm: params.watchedFilm,
      drills: params.candidateDrills
    })
  });
  const raw = await resp.json();
  if (!resp.ok) throw new Error(raw.error || 'AI session synthesis failed');
  const plan = raw && raw.plan && typeof raw.plan === 'object' ? raw.plan : raw;
  const rawParts = Array.isArray(plan.blocks)
    ? plan.blocks
    : Array.isArray(plan.recommendedParts)
      ? plan.recommendedParts
      : [];
  const normalizedBlocks = rawParts.map((b: Record<string, any>) => ({
    partType: b.partType || 'technical',
    drillId: b.drillId || '',
    drillTitle: b.drillTitle || (b.drillId ? b.title || '' : ''),
    title: b.title || '',
    duration: Number(b.duration) || 15,
    coachingPoints: Array.isArray(b.coachingPoints)
      ? b.coachingPoints
      : b.rationale
        ? [String(b.rationale)]
        : [],
    notes: [b.notes, b.attendanceAdaptation].filter(Boolean).join(' • ')
  }));
  const fallbackTeamTalk = [
    ...(Array.isArray(plan.coachingCues) ? plan.coachingCues : []),
    ...params.playerGoals.slice(0, 3).map(g => '[Goal Focus — ' + g.players.slice(0, 3).join(', ') + '] ' + g.text),
    ...params.watchedFilm.slice(0, 2).map(f => '[Film: ' + f.title + '] ' + (f.cue || f.category || 'Connect film concepts to live training reps'))
  ];
  return {
    sessionTitle: plan.sessionTitle || params.theme,
    summary: plan.summary || plan.sessionFocusSummary || '',
    teamTalkFocus: formatBulletLines(plan.teamTalkFocus || fallbackTeamTalk),
    blocks: normalizedBlocks
  };
}

export function renderAiSessionPlanPreviewHtml(plan: Record<string, any>, fallbackTheme: string): string {
  const blocks: Array<Record<string, any>> = Array.isArray(plan.blocks) ? plan.blocks : [];
  const ttLines = String(plan.teamTalkFocus || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  return (
    '<div style="background:#ecfdf5;border:1px solid #86efac;border-radius:10px;padding:10px 12px;margin-bottom:8px;">' +
      '<div style="font-size:0.94rem;font-weight:900;color:#065f46;">' + escapeHtml(plan.sessionTitle || fallbackTheme) + '</div>' +
      '<div style="font-size:0.75rem;color:#334155;margin-top:2px;">' + escapeHtml(plan.summary || '') + '</div>' +
      (ttLines.length
        ? '<div style="margin-top:8px;padding-top:8px;border-top:1px dashed #86efac;font-size:0.73rem;color:#0A2647;">' +
            '<strong>Team Talk Focus (Goals &amp; Film):</strong>' +
            '<div style="margin-top:3px;display:flex;flex-direction:column;gap:2px;">' +
              ttLines.map(line => '<div>' + escapeHtml(line) + '</div>').join('') +
            '</div>' +
          '</div>'
        : '') +
    '</div>' +
    blocks
      .map(
        (b, bIdx) =>
          '<div class="ai-rec-card">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">' +
              '<div><span class="badge badge-navy">' + escapeHtml(b.partType || 'technical') + '</span> <strong style="font-size:0.84rem;color:#0A2647;">' + (bIdx + 1) + '. ' + escapeHtml(b.title || '') + '</strong></div>' +
              '<span class="badge badge-emerald">' + (b.duration || 15) + ' min</span>' +
            '</div>' +
            (b.drillTitle ? '<div style="font-size:0.72rem;color:#1e4e8c;font-weight:700;margin-top:3px;">Library Drill: ' + escapeHtml(b.drillTitle) + '</div>' : '') +
            (Array.isArray(b.coachingPoints) && b.coachingPoints.length
              ? '<div style="font-size:0.73rem;color:#334155;margin-top:4px;"><strong>Coaching Points:</strong> ' + escapeHtml(b.coachingPoints.join(' • ')) + '</div>'
              : '') +
            (b.notes ? '<div style="font-size:0.71rem;color:#64748b;margin-top:2px;">' + escapeHtml(b.notes) + '</div>' : '') +
          '</div>'
      )
      .join('')
  );
}

export function buildSessionPartsFromAiPlan(
  plan: Record<string, any>,
  drillLibrary: Array<Record<string, any>>,
  hasVisibleDrillContent: (d: Record<string, any>) => boolean,
  existingParts: Array<Record<string, any>> = []
): Array<Record<string, any>> {
  const validDrills = (Array.isArray(drillLibrary) ? drillLibrary : []).filter(hasVisibleDrillContent);
  const blocks: Array<Record<string, any>> = Array.isArray(plan.blocks) ? plan.blocks : [];
  const existingTt = existingParts.find(isTeamTalkPart);
  const formattedTeamTalk = formatBulletLines(plan.teamTalkFocus || '');
  const builtParts = blocks.map((b, idx) => {
    const pType = String(b.partType || 'technical').trim().toLowerCase();
    const matchedDrill = validDrills.find(
      d =>
        (b.drillId && String(d.id || '') === String(b.drillId)) ||
        (b.drillTitle && String(d.title || '').trim().toLowerCase() === String(b.drillTitle).trim().toLowerCase())
    );
    const blockCpText =
      Array.isArray(b.coachingPoints) && b.coachingPoints.length
        ? formatBulletLines(b.coachingPoints)
        : matchedDrill
          ? matchedDrill.coachingPoints || ''
          : '';
    const cpText = pType === 'teamtalk' && formattedTeamTalk ? formattedTeamTalk : blockCpText;
    return {
      id: 'part_ai_' + Date.now() + '_' + idx,
      type: pType,
      title: b.title || (matchedDrill ? matchedDrill.title : getSessionPartTypeDisplayLabel(pType)),
      duration: Number(b.duration || (matchedDrill && matchedDrill.duration) || 15),
      gifUrl: matchedDrill ? matchedDrill.gifUrl || '' : '',
      youtubeUrl: matchedDrill ? matchedDrill.youtubeUrl || '' : '',
      videoUrl: matchedDrill ? matchedDrill.videoUrl || '' : '',
      creator: matchedDrill ? matchedDrill.creator || '' : '',
      tags: matchedDrill && Array.isArray(matchedDrill.tags) ? [...matchedDrill.tags] : [],
      coachingPoints: cpText,
      notes: b.notes || (matchedDrill ? matchedDrill.notes || '' : ''),
      extraLinks: matchedDrill && Array.isArray(matchedDrill.extraLinks) ? JSON.parse(JSON.stringify(matchedDrill.extraLinks)) : [],
      referenceLinks: pType === 'teamtalk' && existingTt ? existingTt.referenceLinks || '' : '',
      teamTalkVideos: pType === 'teamtalk' && existingTt && Array.isArray(existingTt.teamTalkVideos) ? [...existingTt.teamTalkVideos] : [],
      scrimmageGuests: [],
      scrimmageNavy: [],
      scrimmageWhite: [],
      scrimmageNavyFormation: '4-4-2 Flat',
      scrimmageWhiteFormation: '4-4-2 Diamond',
      scrimmageNavySlots: [],
      scrimmageWhiteSlots: []
    };
  });
  const finalized = ensureStandardTeamTalkPart(builtParts, formattedTeamTalk);
  if (existingTt && finalized[0] && isTeamTalkPart(finalized[0])) {
    if (!finalized[0].referenceLinks && existingTt.referenceLinks) finalized[0].referenceLinks = existingTt.referenceLinks;
    if ((!finalized[0].teamTalkVideos || finalized[0].teamTalkVideos.length === 0) && Array.isArray(existingTt.teamTalkVideos)) {
      finalized[0].teamTalkVideos = [...existingTt.teamTalkVideos];
    }
  }
  return finalized;
}

export interface AiSynthModalContext {
  getActiveTeamName: () => string;
  getRosterPlayers: () => any[];
  getCurrentSessionParts: () => any[];
  setCurrentSessionParts: (parts: any[]) => void;
  getDrillLibrary: () => any[];
  getDocThemeForMonth: (monthKey: string) => any;
  computeSquadRubricGaps: () => { gapLabels: string[]; [k: string]: any };
  setCurrentEditingSessionId: (id: string | null) => void;
  setIsSessionReadOnlyView: (ro: boolean) => void;
  setScrimmageEditUnlocked?: (unlocked: boolean) => void;
  setHiddenBuilderPhases?: (phases: any[]) => void;
  setBuilderTabOrder?: (order: string[]) => void;
  setActiveBuilderPhaseTab?: (tab: string) => void;
  markSessionDirty: (dirty: boolean) => void;
  renderSessionParts: () => void;
  switchTab: (tabKey: string) => void;
  showToast: (msg: string) => void;
}

export function bindAiSynthModalHandlers(ctx: AiSynthModalContext): () => void {
  const modal = document.getElementById('aiSynthesizeModal');
  const openBtn = document.getElementById('openAiSynthesizeModalBtn');
  const closeBtn = document.getElementById('closeAiSynthesizeModalBtn');
  const cancelBtn = document.getElementById('cancelAiSynthesizeModalBtn');
  const runBtn = document.getElementById('runAiSynthesizeBtn') as HTMLButtonElement | null;
  const applyBtn = document.getElementById('applyAiSynthesizedSessionBtn');
  const resultArea = document.getElementById('aiSynthesizeResultArea');
  let latestPlan: any = null;

  const closeModal = () => {
    if (modal) modal.classList.remove('open');
  };

  const gatherContext = () => {
    const sessDate = (document.getElementById('sessionDateInput') as HTMLInputElement | null)?.value || getLocalTodayIso();
    const docTh = ctx.getDocThemeForMonth(extractMonthKeyFromDate(sessDate));
    const sqGaps = ctx.computeSquadRubricGaps();
    const goalsFilm = collectGoalsAndFilmForAi({
      activeTeamName: ctx.getActiveTeamName(),
      rosterPlayers: ctx.getRosterPlayers(),
      currentParts: ctx.getCurrentSessionParts()
    });
    return { docTh, sqGaps, goalsFilm };
  };

  if (openBtn) {
    openBtn.onclick = () => {
      if (!modal) return;
      latestPlan = null;
      if (applyBtn) applyBtn.style.display = 'none';
      if (resultArea) resultArea.innerHTML = '';

      const presentCnt = ctx.getRosterPlayers().filter(p => (p.attendanceStatus || (p.present ? 'present' : 'unexcused')) === 'present').length;
      const attInp = document.getElementById('aiSynthAttendanceInput') as HTMLInputElement | null;
      if (attInp) attInp.value = String(presentCnt > 0 ? presentCnt : 14);

      const { docTh, sqGaps, goalsFilm } = gatherContext();
      const themeInp = document.getElementById('aiSynthThemeInput') as HTMLInputElement | null;
      if (themeInp && !themeInp.value.trim()) {
        themeInp.value =
          (docTh && docTh.title) ||
          (sqGaps.gapLabels[0] ? sqGaps.gapLabels[0].split(' (')[0] : '') ||
          (goalsFilm.playerGoals[0] ? goalsFilm.playerGoals[0].text.slice(0, 60) : '') ||
          'Passing, First Touch & Finishing';
      }
      const ctxBox = document.getElementById('aiSynthContextSummary');
      if (ctxBox) {
        ctxBox.innerHTML = renderAiContextSummaryHtml({
          docTitle: docTh?.title,
          gapLabels: sqGaps.gapLabels,
          drillCount: ctx.getDrillLibrary().filter(hasVisibleDrillContent).length,
          goalsCount: goalsFilm.playerGoals.length,
          filmCount: goalsFilm.watchedFilm.length
        });
      }
      modal.classList.add('open');
    };
  }

  if (runBtn) {
    runBtn.onclick = async () => {
      const themeVal = ((document.getElementById('aiSynthThemeInput') as HTMLInputElement | null)?.value || '').trim();
      const attVal = parseInt((document.getElementById('aiSynthAttendanceInput') as HTMLInputElement | null)?.value || '14', 10) || 14;
      const durVal = parseInt((document.getElementById('aiSynthDurationInput') as HTMLInputElement | null)?.value || '90', 10) || 90;
      if (!themeVal) return ctx.showToast('Enter a Tactical or Technical Theme first.');

      const { docTh, sqGaps, goalsFilm } = gatherContext();
      const candidateDrills = (Array.isArray(ctx.getDrillLibrary()) ? ctx.getDrillLibrary() : [])
        .filter(hasVisibleDrillContent)
        .slice(0, 75)
        .map(d => ({
          id: d.id,
          title: d.title,
          category: d.category,
          subCategory: d.subCategory,
          duration: d.duration,
          tags: d.tags || [],
          coachingPoints: (d.coachingPoints || '').slice(0, 200)
        }));

      runBtn.disabled = true;
      runBtn.textContent = 'Synthesizing Session...';
      if (applyBtn) applyBtn.style.display = 'none';
      if (resultArea) {
        resultArea.innerHTML = '<div style="padding:18px;text-align:center;color:#1e4e8c;font-weight:700;">Consulting Goals, Film &amp; Ambassadors FC Drill Library...</div>';
      }

      try {
        const plan = await requestAiSessionSynthesis({
          teamName: ctx.getActiveTeamName(),
          theme: themeVal,
          targetDurationMins: durVal,
          expectedAttendance: attVal,
          docFocus: docTh ? docTh.title + (docTh.guidance ? ' — ' + docTh.guidance : '') : '',
          squadGaps: sqGaps.gapLabels,
          playerGoals: goalsFilm.playerGoals,
          watchedFilm: goalsFilm.watchedFilm,
          candidateDrills
        });
        latestPlan = plan;
        const blocks = Array.isArray(plan.blocks) ? plan.blocks : [];
        if (resultArea) resultArea.innerHTML = renderAiSessionPlanPreviewHtml(plan, themeVal);
        if (applyBtn && blocks.length > 0) applyBtn.style.display = 'inline-flex';
      } catch (err: any) {
        if (resultArea) {
          resultArea.innerHTML =
            '<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:10px;padding:12px;font-size:0.78rem;color:#991b1b;font-weight:700;">&#9888; ' +
            escapeHtml(err?.message || 'Unable to reach AI synthesizer.') +
            '</div>';
        }
      } finally {
        runBtn.disabled = false;
        runBtn.innerHTML = '&#10024; Generate Session Plan';
      }
    };
  }

  if (applyBtn) {
    applyBtn.onclick = () => {
      if (!latestPlan || !Array.isArray(latestPlan.blocks)) return;
      ctx.setCurrentEditingSessionId(null);
      ctx.setIsSessionReadOnlyView(false);
      ctx.setScrimmageEditUnlocked?.(false);
      ctx.setHiddenBuilderPhases?.([]);
      ctx.setBuilderTabOrder?.([]);
      const titleInp = document.getElementById('sessionTitleInput') as HTMLInputElement | null;
      if (titleInp && latestPlan.sessionTitle) titleInp.value = latestPlan.sessionTitle;
      const coachInp = document.getElementById('sessionCoachInput') as HTMLInputElement | null;
      const loggedCoach = resolveLoggedInCoachName();
      if (coachInp && loggedCoach && isPlaceholderCoachName(coachInp.value)) {
        coachInp.value = loggedCoach;
      }
      ctx.setCurrentSessionParts(
        buildSessionPartsFromAiPlan(latestPlan, ctx.getDrillLibrary(), hasVisibleDrillContent, ctx.getCurrentSessionParts())
      );
      if (typeof ctx.setActiveBuilderPhaseTab === 'function') ctx.setActiveBuilderPhaseTab('warmup');
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.switchTab('builder');
      closeModal();
      ctx.showToast('Applied AI-synthesized session to Session Builder!');
    };
  }

  if (closeBtn) closeBtn.onclick = closeModal;
  if (cancelBtn) cancelBtn.onclick = closeModal;
  if (modal) modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });

  return closeModal;
}
