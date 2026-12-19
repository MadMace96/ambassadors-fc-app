import {
  EVAL_WINDOW_META,
  GAME_NOTE_STOPWORDS,
  GAME_NOTE_TOPIC_RULES
} from '../../shared/constants.ts';
import type {
  DocCurriculumTheme,
  DrillRecord,
  GameRecord,
  PlayerRecord
} from '../../shared/contracts.ts';
import {
  countEvaluationRatedFields,
  getRubricSectionsForRole,
  getRubricTierKey,
  normalizeRubricScore,
  resolveRubricRoleFromPositions
} from '../../shared/utils/evaluation.ts';
import { hasVisibleDrillContent } from './drillMediaHelpers.ts';
import { richTextToPlainText } from '../session-builder/bulletEditor.ts';

export * from './drillMediaHelpers.ts';

export function extractMonthKeyFromDate(dateStr: unknown): string {
  const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})/);
  return m ? m[1] + '-' + m[2] : '';
}

export function isSessionAlignedWithDocTheme(
  sessionObj: Record<string, any> | null | undefined,
  themeObj: Partial<DocCurriculumTheme> | Record<string, any> | null | undefined
): boolean {
  if (!sessionObj || !themeObj) return false;
  const kws =
    Array.isArray(themeObj.keywords) && themeObj.keywords.length > 0
      ? themeObj.keywords
      : String(themeObj.title || '')
          .toLowerCase()
          .split(/[\s,/&]+/)
          .filter(w => w.length >= 4);
  if (kws.length === 0) return false;
  const parts: Array<Record<string, any>> = Array.isArray(sessionObj.parts) ? sessionObj.parts : [];
  const blob = [
    sessionObj.title || '',
    richTextToPlainText(sessionObj.sessionCoachingPoints || ''),
    ...parts.map(p =>
      [
        p.title || '',
        p.category || '',
        richTextToPlainText(p.coachingPoints || ''),
        richTextToPlainText(p.notes || ''),
        Array.isArray(p.tags) ? p.tags.join(' ') : ''
      ].join(' ')
    )
  ]
    .join(' ')
    .toLowerCase();
  return kws.some(kw => {
    const clean = String(kw || '').trim().toLowerCase();
    return clean && blob.includes(clean);
  });
}

export function evaluateTeamDocCompliance(params: {
  sessions: Array<Record<string, any>>;
  monthKey: string;
  theme: Partial<DocCurriculumTheme> | Record<string, any> | null;
}) {
  const { sessions, monthKey, theme } = params;
  const monthSessions = (Array.isArray(sessions) ? sessions : []).filter(
    s => extractMonthKeyFromDate(s && s.date) === monthKey
  );
  if (!theme || monthSessions.length === 0) {
    return { total: monthSessions.length, aligned: 0, pct: 0, theme };
  }
  const aligned = monthSessions.filter(s => isSessionAlignedWithDocTheme(s, theme)).length;
  return {
    total: monthSessions.length,
    aligned,
    pct: Math.round((aligned / monthSessions.length) * 100),
    theme
  };
}

export function computeSquadRubricGaps(rosterPlayers: PlayerRecord[] = []) {
  const counts = new Map<string, number>();
  const focuses = new Set<string>();
  let belowCount = 0;
  (Array.isArray(rosterPlayers) ? rosterPlayers : []).forEach(p => {
    if (!p) return;
    const focusPlain = richTextToPlainText(p.nextLevelFocus || '').replace(/\s+/g, ' ').trim();
    if (focusPlain) {
      focuses.add(focusPlain);
    }
    const evals = p.evaluations && typeof p.evaluations === 'object' ? p.evaluations : {};
    let latestDoc: Record<string, any> | null = null;
    EVAL_WINDOW_META.forEach(w => {
      if (evals[w.id] && countEvaluationRatedFields(evals[w.id]) > 0) latestDoc = evals[w.id];
    });
    if (!latestDoc) return;
    const role = (latestDoc as Record<string, any>).rubricRole || resolveRubricRoleFromPositions(p.positions);
    getRubricSectionsForRole(role).forEach(sec => {
      const grp = ((latestDoc as Record<string, any>)[sec.sectionKey] || {}) as Record<string, any>;
      sec.fields.forEach(f => {
        const cell = grp[f.key];
        if (cell && getRubricTierKey(cell.rating) === 'below_standard') {
          belowCount++;
          const label = f.label + (cell.criterion ? ' (' + cell.criterion + ')' : '');
          counts.set(label, (counts.get(label) || 0) + 1);
        }
      });
    });
  });
  const gapLabels = Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([lbl, cnt]) => lbl + ' ×' + cnt);
  return { belowStandardCount: belowCount, gapLabels, focusAreas: Array.from(focuses).slice(0, 5) };
}

export function matchDrillsForPlayerRubricGaps(
  player: PlayerRecord | null | undefined,
  drillLibrary: DrillRecord[] = []
) {
  if (!player) return { gaps: [] as string[], drills: [] as Array<{ drill: DrillRecord; score: number; reasons: string[] }> };
  const gaps: string[] = [];
  const evals = player.evaluations && typeof player.evaluations === 'object' ? player.evaluations : {};
  let latestDoc: Record<string, any> | null = null;
  EVAL_WINDOW_META.forEach(w => {
    if (evals[w.id] && countEvaluationRatedFields(evals[w.id]) > 0) latestDoc = evals[w.id];
  });
  if (latestDoc) {
    const role = (latestDoc as Record<string, any>).rubricRole || resolveRubricRoleFromPositions(player.positions);
    const gapEntries: Array<{ text: string; score: number }> = [];
    getRubricSectionsForRole(role).forEach(sec => {
      const grp = ((latestDoc as Record<string, any>)[sec.sectionKey] || {}) as Record<string, any>;
      sec.fields.forEach(f => {
        const cell = grp[f.key];
        if (cell && getRubricTierKey(cell.rating) === 'below_standard') {
          const numScore = normalizeRubricScore(cell.rating) || 2;
          gapEntries.push({
            text: f.label + (cell.criterion ? ': ' + cell.criterion : '') + ' (' + numScore + '/9)',
            score: numScore
          });
        }
      });
    });
    gapEntries.sort((a, b) => a.score - b.score).forEach(g => gaps.push(g.text));
  }
  const playerFocusPlain = richTextToPlainText(player.nextLevelFocus || '').replace(/\s+/g, ' ').trim();
  if (playerFocusPlain) {
    gaps.push(playerFocusPlain);
  }
  (Array.isArray(player.developmentGoals) ? player.developmentGoals : []).forEach(g => {
    if (g && !g.achieved && g.text) gaps.push(String(g.text).trim());
  });

  const tokens = new Set<string>();
  gaps.forEach(txt => {
    String(txt)
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .forEach(tok => {
        if (tok.length >= 3 && !GAME_NOTE_STOPWORDS.has(tok)) tokens.add(tok);
      });
  });

  const validDrills = (Array.isArray(drillLibrary) ? drillLibrary : []).filter(hasVisibleDrillContent);
  if (tokens.size === 0) return { gaps, drills: [] };

  const scored = validDrills
    .map(d => {
      const hayTitle = String(d.title || '').toLowerCase();
      const hayTags = (Array.isArray(d.tags) ? d.tags.join(' ') : '').toLowerCase() + ' ' + String(d.subCategory || '').toLowerCase();
      const hayBody = (richTextToPlainText(d.coachingPoints || '') + ' ' + richTextToPlainText(d.notes || '')).toLowerCase();
      let score = 0;
      const reasons: string[] = [];
      GAME_NOTE_TOPIC_RULES.forEach(rule => {
        if (gaps.some(g => rule.regex.test(g))) {
          if (rule.drillKeywords.some(kw => hayTitle.includes(kw) || hayTags.includes(kw))) {
            score += 32;
            reasons.push(rule.label);
          }
        }
      });
      tokens.forEach(tok => {
        if (hayTitle.includes(tok)) {
          score += 18;
          reasons.push(tok);
        } else if (hayTags.includes(tok)) {
          score += 14;
          reasons.push(tok);
        } else if (hayBody.includes(tok)) {
          score += 6;
        }
      });
      return { drill: d, score, reasons: Array.from(new Set(reasons)) };
    })
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score);

  return { gaps: Array.from(new Set(gaps)), drills: scored.slice(0, 6) };
}

export function computeRecommendedDrillsFromSignals(params: {
  liveHalftimeTalk?: string;
  livePostGameNotes?: string;
  liveMatchNotes?: Array<{ playerName?: string; category?: string; text?: string }>;
  liveOpponent?: string;
  currentEditingGameId?: string | null;
  savedGames: GameRecord[];
  rosterPlayers: PlayerRecord[];
  drillLibrary: DrillRecord[];
}) {
  const {
    liveHalftimeTalk = '',
    livePostGameNotes = '',
    liveMatchNotes = [],
    liveOpponent = '',
    currentEditingGameId = null,
    savedGames = [],
    rosterPlayers = [],
    drillLibrary = []
  } = params;

  const formatNoteList = (list: Array<{ playerName?: string; category?: string; text?: string }> | undefined) => {
    const arr = Array.isArray(list) ? list : [];
    const workOn = arr.filter(n => n && n.category === 'work_on' && n.text).map(n => (n.playerName ? n.playerName + ': ' : 'Team: ') + n.text);
    const other = arr.filter(n => n && n.category !== 'work_on' && n.text).map(n => (n.playerName ? n.playerName + ': ' : 'Team: ') + n.text);
    return {
      workOnText: workOn.join(' • '),
      otherText: other.join(' • '),
      snippet: (workOn.length ? workOn : arr.filter(n => n && n.text).map(n => (n.playerName ? n.playerName + ': ' : 'Team: ') + n.text)).slice(0, 2).join(' • ')
    };
  };

  const liveNotesFmt = formatNoteList(liveMatchNotes);
  const liveTalk = richTextToPlainText(liveHalftimeTalk || '').replace(/\s+/g, ' ').trim();
  const livePost = richTextToPlainText(livePostGameNotes || '').replace(/\s+/g, ' ').trim();
  const liveCombined = [livePost, liveTalk, liveNotesFmt.otherText].filter(Boolean).join(' • ');

  const sortedGames = (Array.isArray(savedGames) ? savedGames : [])
    .filter(g => g && (richTextToPlainText(g.postGameNotes || '') || richTextToPlainText(g.halftimeTalk || '') || (Array.isArray(g.matchNotes) && g.matchNotes.length > 0)))
    .slice()
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || Number(b.updatedAt || 0) - Number(a.updatedAt || 0));

  const textBuckets: Array<{ text: string; weight: number }> = [];
  let sourceLabel = '';
  let noteSnippet = '';
  let briefNotes: Array<{ who: string; text: string; half?: number; minute?: string }> = [];
  const toBriefList = (list: Array<{ playerName?: string; text?: string; half?: number; minute?: string }> | undefined) =>
    (Array.isArray(list) ? list : [])
      .filter(n => n && String(n.text || '').trim())
      .slice(0, 4)
      .map(n => ({
        who: String(n.playerName || '').trim() || 'Whole Team',
        text: String(n.text || '').trim(),
        half: n.half ? Number(n.half) : undefined,
        minute: n.minute ? String(n.minute) : undefined
      }));
  if (Array.isArray(liveMatchNotes) && liveMatchNotes.length > 0) {
    briefNotes = toBriefList(liveMatchNotes);
  }

  if (liveNotesFmt.workOnText) {
    const oppName = String(liveOpponent || '').trim();
    sourceLabel = oppName ? 'Live Match Notes (vs ' + oppName + ')' : 'Live Match Player Notes';
    noteSnippet = liveNotesFmt.snippet;
    textBuckets.push({ text: liveNotesFmt.workOnText, weight: 1.8 });
  }
  if (liveCombined) {
    const oppName = String(liveOpponent || '').trim();
    if (!sourceLabel) sourceLabel = oppName ? 'Live Game Day Notes (vs ' + oppName + ')' : 'Current Game Day Notes';
    if (!noteSnippet) noteSnippet = livePost || liveTalk || liveNotesFmt.snippet;
    textBuckets.push({ text: liveCombined, weight: 1.5 });
  }

  sortedGames.slice(0, 3).forEach((g, gIdx) => {
    const gPostPlain = richTextToPlainText(g.postGameNotes || '').replace(/\s+/g, ' ').trim();
    const gTalkPlain = richTextToPlainText(g.halftimeTalk || '').replace(/\s+/g, ' ').trim();
    const gNotesFmt = formatNoteList(g.matchNotes);
    const gText = [gPostPlain, gTalkPlain, gNotesFmt.otherText].filter(Boolean).join(' • ');
    if (!gText && !gNotesFmt.workOnText) return;
    if (!sourceLabel) {
      sourceLabel = 'Recent Game Notes' + (g.opponent ? ' (vs ' + g.opponent + (g.date ? ', ' + g.date : '') + ')' : '');
      noteSnippet = gNotesFmt.snippet || gPostPlain || gTalkPlain;
    }
    if (briefNotes.length === 0 && Array.isArray(g.matchNotes) && g.matchNotes.length > 0) {
      briefNotes = toBriefList(g.matchNotes);
    }
    if (currentEditingGameId && g.id === currentEditingGameId && (liveCombined || liveNotesFmt.workOnText)) return;
    if (gNotesFmt.workOnText) textBuckets.push({ text: gNotesFmt.workOnText, weight: gIdx === 0 ? 1.5 : 0.9 });
    if (gText) textBuckets.push({ text: gText, weight: gIdx === 0 ? 1.25 : 0.75 });
  });

  const evalTrendCounts: Record<string, number> = {};
  (Array.isArray(rosterPlayers) ? rosterPlayers : []).forEach(p => {
    const evals = p && p.evaluations && typeof p.evaluations === 'object' ? p.evaluations : {};
    let latestDoc: Record<string, any> | null = null;
    EVAL_WINDOW_META.forEach(w => {
      if (evals[w.id] && countEvaluationRatedFields(evals[w.id]) > 0) latestDoc = evals[w.id];
    });
    if (latestDoc) {
      const role = (latestDoc as Record<string, any>).rubricRole || resolveRubricRoleFromPositions(p.positions);
      getRubricSectionsForRole(role).forEach(sec => {
        const grp = ((latestDoc as Record<string, any>)[sec.sectionKey] || {}) as Record<string, any>;
        sec.fields.forEach(f => {
          if (grp[f.key] && getRubricTierKey(grp[f.key].rating) === 'below_standard') {
            const numScore = normalizeRubricScore(grp[f.key].rating) || 2;
            const weight = numScore <= 1 ? 1.5 : numScore <= 2 ? 1.25 : 1;
            let topicId = '';
            if (role === 'GK') topicId = 'goalkeeping';
            else if (f.key.startsWith('finalThirdTechnique')) topicId = 'finishing';
            else if (f.key.startsWith('firstTouch')) topicId = 'first_touch';
            else if (f.key.startsWith('moves') || f.key.startsWith('improviz')) topicId = 'dribbling';
            else if (f.key.startsWith('passing') || f.key.startsWith('passes')) topicId = 'passing';
            else if (f.key.startsWith('tackling') || f.key.startsWith('defensiveStructure') || f.key.startsWith('pressure')) topicId = 'pressing';
            else if (f.key.startsWith('movement')) topicId = 'possession';
            if (topicId) evalTrendCounts[topicId] = (evalTrendCounts[topicId] || 0) + weight;
          }
        });
      });
    }
    if (Array.isArray(p.feedbackLog)) {
      p.feedbackLog.slice(0, 2).forEach(fb => {
        const fbAny = fb as unknown as Record<string, any>;
        if (fbAny && fbAny.type === 'Game Evaluation' && fbAny.comment) {
          textBuckets.push({ text: String(fbAny.comment), weight: 0.45 });
        }
      });
    }
  });

  const activeTopicsMap = new Map<string, { rule: (typeof GAME_NOTE_TOPIC_RULES)[number]; strength: number; fromNotes: boolean }>();
  const rawCustomTerms = new Set<string>();

  textBuckets.forEach(bucket => {
    const txt = bucket.text;
    GAME_NOTE_TOPIC_RULES.forEach(rule => {
      if (rule.regex.test(txt)) {
        const prev = activeTopicsMap.get(rule.id) || { rule, strength: 0, fromNotes: false };
        prev.strength += bucket.weight;
        prev.fromNotes = true;
        activeTopicsMap.set(rule.id, prev);
      }
    });
    txt
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .forEach(tok => {
        if (tok.length >= 4 && !GAME_NOTE_STOPWORDS.has(tok)) {
          rawCustomTerms.add(tok);
        }
      });
  });

  Object.keys(evalTrendCounts).forEach(topicId => {
    const cnt = evalTrendCounts[topicId];
    if (cnt >= 1) {
      const rule = GAME_NOTE_TOPIC_RULES.find(r => r.id === topicId);
      if (rule) {
        const prev = activeTopicsMap.get(rule.id) || { rule, strength: 0, fromNotes: false };
        prev.strength += Math.min(0.9, cnt * 0.28);
        activeTopicsMap.set(rule.id, prev);
      }
    }
  });

  const activeTopics = Array.from(activeTopicsMap.values()).sort(
    (a, b) => Number(b.fromNotes) - Number(a.fromNotes) || b.strength - a.strength
  );

  if (!sourceLabel && activeTopics.length > 0) {
    sourceLabel = 'Team Rubric Review Trends';
    noteSnippet = 'Based on Below Standard ratings across current squad reviews';
  }

  const scoreDrill = (d: DrillRecord | Record<string, any> | null | undefined) => {
    if (!d) return { score: 0, matchedTopics: [] as string[] };
    const titleL = String(d.title || '').toLowerCase();
    const catL = String(d.category || '').toLowerCase();
    const subL = String(d.subCategory || '').toLowerCase();
    const tagsArr = Array.isArray(d.tags) ? d.tags.map(t => String(t).toLowerCase()) : [];
    const tagsL = tagsArr.join(' ');
    const bodyL = (richTextToPlainText(d.coachingPoints || '') + ' ' + richTextToPlainText(d.notes || '')).toLowerCase();

    let score = 0;
    const matchedTopics: string[] = [];

    activeTopics.forEach(({ rule, strength }) => {
      let topicHitScore = 0;
      rule.drillKeywords.forEach(kw => {
        if (titleL.includes(kw)) topicHitScore += 36;
        if (subL.includes(kw)) topicHitScore += 28;
        if (tagsArr.some(t => t.includes(kw))) topicHitScore += 26;
        if (catL.includes(kw)) topicHitScore += 18;
        if (bodyL.includes(kw)) topicHitScore += 8;
      });
      if (topicHitScore > 0) {
        score += topicHitScore * Math.max(0.5, strength);
        matchedTopics.push(rule.label);
      }
    });

    rawCustomTerms.forEach(term => {
      if (titleL.includes(term)) score += 24;
      else if (tagsL.includes(term) || subL.includes(term)) score += 18;
      else if (bodyL.includes(term)) score += 5;
    });

    return {
      score: Math.round(score),
      matchedTopics: Array.from(new Set(matchedTopics))
    };
  };

  const validDrills = (Array.isArray(drillLibrary) ? drillLibrary : []).filter(hasVisibleDrillContent);
  const topDrills =
    activeTopics.length === 0 && rawCustomTerms.size === 0
      ? []
      : validDrills
          .map(d => ({ drill: d, evalRes: scoreDrill(d) }))
          .filter(item => item.evalRes.score > 0)
          .sort((a, b) => b.evalRes.score - a.evalRes.score)
          .slice(0, 4);

  return {
    hasSignals: activeTopics.length > 0 || rawCustomTerms.size > 0,
    sourceLabel,
    noteSnippet,
    briefNotes,
    activeTopics: activeTopics.map(t => t.rule.label),
    scoreDrill,
    topDrills
  };
}
