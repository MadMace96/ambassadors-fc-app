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
  resolveRubricRoleFromPositions
} from '../../shared/utils/evaluation.ts';
import {
  buildGitHubDrillCandidateUrls,
  deriveChannelLabelFromUrl,
  extractGoogleDriveFileId,
  extractRepoRelativeDrillPath,
  extractYouTubeMeta,
  getDrillVideoMeta,
  parseReferenceLinks,
  sanitizeExternalHttpUrl
} from '../../shared/utils/media.ts';
import { escapeHtml } from '../../shared/utils/text.ts';

export const BROAD_SUBCATEGORY_KEYWORDS = [
  'passing', 'dribbling', 'shooting', 'finishing', 'defending', 'defensive',
  'attacking', 'transition', 'possession', 'first touch', 'receiving',
  'crossing', 'goalkeeping', 'conditioning', 'agility', 'speed', 'rondo',
  'activation', 'ball mastery', '1v1', 'build up', 'build-up'
];

export const vimeoThumbCache: Record<string, string> = {};

export function isBroadSubCategoryHeading(headingText: unknown): boolean {
  const clean = String(headingText || '').trim().toLowerCase();
  if (!clean) return false;
  if (/(triangle|3rd person|third person|give and go|give & go|return pass|set pass|wall pass)/i.test(clean)) {
    return false;
  }
  return BROAD_SUBCATEGORY_KEYWORDS.some(
    kw => clean === kw || clean.startsWith(kw + ' ') || clean.endsWith(' ' + kw)
  );
}

export function hasVisibleDrillContent(d: DrillRecord | Record<string, any> | null | undefined): boolean {
  if (!d || d.deleted) return false;
  return Boolean(
    String(d.gifUrl || '').trim() ||
    getDrillVideoMeta(d as Record<string, any>) ||
    sanitizeExternalHttpUrl(d.channelUrl) ||
    String(d.extraLinks || '').trim() ||
    d.isCustomAdded ||
    (d as Record<string, any>).isMigratedTechnicalVideo
  );
}

export function normalizeCreatorKey(val: unknown): string {
  return String(val || '').trim().replace(/^@+/, '').toLowerCase();
}

export function normalizeChannelUrlKey(rawUrl: unknown): string {
  const safeUrl = sanitizeExternalHttpUrl(String(rawUrl || ''));
  if (!safeUrl) return '';
  try {
    const parsed = new URL(safeUrl);
    return parsed.hostname.replace(/^www\./i, '').toLowerCase() + parsed.pathname.replace(/\/+$/, '').toLowerCase();
  } catch {
    return '';
  }
}

export function doesDrillMatchCreator(
  drill: DrillRecord | Record<string, any> | null | undefined,
  creatorFilter: { name?: string; url?: string } | null | undefined
): boolean {
  if (!drill || !creatorFilter) return false;
  const targetName = normalizeCreatorKey(creatorFilter.name || '');
  const targetUrl = normalizeChannelUrlKey(creatorFilter.url || '');
  const drillName = normalizeCreatorKey(drill.channelName || '');
  const drillDerived = normalizeCreatorKey(deriveChannelLabelFromUrl(drill.channelUrl || ''));
  const drillUrl = normalizeChannelUrlKey(drill.channelUrl || '');
  if (targetName && (drillName === targetName || drillDerived === targetName)) return true;
  if (targetUrl && drillUrl && drillUrl === targetUrl) return true;
  return false;
}

export function renderDrillCreatorTagHtml(item: Record<string, any> | null | undefined): string {
  if (!item) return '';
  const cleanName = String(item.channelName || '').trim();
  const safeChannelUrl = sanitizeExternalHttpUrl(item.channelUrl || '');
  if (!cleanName && !safeChannelUrl) return '';
  const displayLabel = cleanName || deriveChannelLabelFromUrl(safeChannelUrl) || 'Creator';
  return (
    '<button type="button" class="creator-tag-chip open-creator-page-btn" data-creator-name="' +
    escapeHtml(displayLabel) +
    '" data-creator-url="' +
    escapeHtml(safeChannelUrl) +
    '" title="View all drills by ' +
    escapeHtml(displayLabel) +
    '">' +
    escapeHtml(displayLabel) +
    '</button>'
  );
}

export function renderDrillExtraLinksHtml(rawLinks: unknown): string {
  const parsed = parseReferenceLinks(String(rawLinks || ''))
    .map(lk => ({ label: lk.label, url: sanitizeExternalHttpUrl(lk.url) }))
    .filter(lk => Boolean(lk.url));
  if (parsed.length === 0) return '';
  return (
    '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">' +
    parsed
      .map(
        lk =>
          '<a href="' +
          escapeHtml(lk.url) +
          '" target="_blank" rel="noopener noreferrer" class="warmup-link-pill" style="font-size:0.72rem;padding:4px 8px;">&#128279; ' +
          escapeHtml(lk.label) +
          ' &rarr;</a>'
      )
      .join('') +
    '</div>'
  );
}

export async function fetchYouTubeChannelMeta(rawUrl: string): Promise<Record<string, any> | null> {
  const meta = extractYouTubeMeta(rawUrl);
  if (!meta) return null;
  try {
    const resp = await fetch('/api/youtube-meta?url=' + encodeURIComponent(meta.watchUrl));
    if (!resp.ok) return null;
    const data = await resp.json();
    if (!data || !data.ok) return null;
    return data;
  } catch {
    return null;
  }
}

export function hydrateVimeoThumbCards(rootEl: ParentNode | null | undefined): void {
  if (!rootEl) return;
  rootEl.querySelectorAll('.drill-video-thumb-card[data-vimeo-url]').forEach(card => {
    const vUrl = card.getAttribute('data-vimeo-url') || '';
    const posterImg = card.querySelector('img.drill-video-poster') as HTMLImageElement | null;
    if (!vUrl || !posterImg) return;
    const applyPoster = (src: string) => {
      const safeSrc = sanitizeExternalHttpUrl(src);
      if (!safeSrc) return;
      posterImg.src = safeSrc;
      posterImg.style.display = 'block';
    };
    if (vimeoThumbCache[vUrl]) {
      applyPoster(vimeoThumbCache[vUrl]);
      return;
    }
    fetch('https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(vUrl))
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (data && data.thumbnail_url) {
          vimeoThumbCache[vUrl] = data.thumbnail_url;
          applyPoster(data.thumbnail_url);
        }
      })
      .catch(() => {});
  });
}

export function renderDrillVideoThumbHtml(
  item: Record<string, any> | null | undefined,
  attrHtml = '',
  compact = false
): string {
  const vMeta = getDrillVideoMeta(item);
  if (!vMeta) return '';
  const subLabel =
    item && item.subCategory
      ? escapeHtml(item.subCategory)
      : vMeta.kind === 'vimeo'
        ? 'Technical Video'
        : 'Video Clip';
  const vimeoAttr = vMeta.kind === 'vimeo' ? ' data-vimeo-url="' + escapeHtml(vMeta.url) + '"' : '';
  const cachedThumb = vMeta.thumbUrl || (vMeta.kind === 'vimeo' ? vimeoThumbCache[vMeta.url] || '' : '');
  const marginBottom = compact ? '8px' : '8px';
  return (
    '<div class="drill-video-thumb-card" ' + attrHtml + vimeoAttr + ' style="margin-bottom:' + marginBottom + ';" title="Click to open large video player">' +
      (cachedThumb
        ? '<img src="' + escapeHtml(cachedThumb) + '" alt="' + escapeHtml((item && item.title) || 'Drill Video') + '" class="drill-video-poster" loading="lazy">'
        : vMeta.kind === 'vimeo'
          ? '<img src="" alt="' + escapeHtml((item && item.title) || 'Drill Video') + '" class="drill-video-poster" style="display:none;" loading="lazy">'
          : '') +
      '<div class="drill-video-scrim">' +
        '<div class="drill-video-play-btn" aria-label="Play video in large player">' +
          '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" style="margin-left:2px;"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.86-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z"/></svg>' +
        '</div>' +
      '</div>' +
      '<div class="drill-video-bottom-pill">' +
        '<span class="drill-video-watch-badge">' + subLabel + '</span>' +
        '<span class="drill-video-watch-badge">&#9654; Watch Large</span>' +
      '</div>' +
    '</div>'
  );
}

export function handleDrillGifError(imgEl: HTMLImageElement | null | undefined, rawPath: unknown): void {
  if (!imgEl) return;
  const attempt = parseInt(imgEl.getAttribute('data-fallback-step') || '0', 10);
  const rawStr = String(rawPath || '').trim();

  const driveId = extractGoogleDriveFileId(rawStr);
  if (driveId) {
    if (attempt === 0) {
      imgEl.setAttribute('data-fallback-step', '1');
      imgEl.src = 'https://drive.google.com/thumbnail?id=' + driveId + '&sz=w1000';
      return;
    }
    if (attempt === 1) {
      imgEl.setAttribute('data-fallback-step', '2');
      imgEl.src = 'https://drive.google.com/uc?export=view&id=' + driveId;
      return;
    }
    const wrap = imgEl.closest('.gif-preview-wrap');
    if (wrap) {
      imgEl.style.display = 'none';
      if (!wrap.querySelector('iframe.gif-drive-frame')) {
        const iframe = document.createElement('iframe');
        iframe.className = 'gif-drive-frame';
        iframe.src = 'https://drive.google.com/file/d/' + driveId + '/preview';
        iframe.setAttribute('allow', 'autoplay; fullscreen');
        wrap.insertBefore(iframe, wrap.firstChild);
      }
    }
    return;
  }

  const candidates = buildGitHubDrillCandidateUrls(rawStr);
  if (candidates.length > 0) {
    const nextIdx = attempt + 1;
    if (nextIdx < candidates.length) {
      imgEl.setAttribute('data-fallback-step', String(nextIdx));
      imgEl.src = candidates[nextIdx];
      return;
    }
  }

  const wrap = imgEl.closest('.gif-preview-wrap');
  if (wrap) {
    imgEl.style.display = 'none';
    if (!wrap.querySelector('.drill-media-unavailable')) {
      const placeholder = document.createElement('div');
      placeholder.className = 'drill-media-unavailable';
      placeholder.style.cssText = 'padding:18px 12px;color:#64748b;font-size:0.76rem;font-weight:700;text-align:center;';
      placeholder.innerHTML =
        '&#127916; Drill Animation<br>' +
        '<span style="display:block;font-size:0.67rem;font-weight:600;color:#94a3b8;margin-top:3px;word-break:break-all;">' +
          escapeHtml(extractRepoRelativeDrillPath(rawStr) || rawStr) +
        '</span>';
      wrap.insertBefore(placeholder, wrap.firstChild);
    }
  }
}

if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).handleDrillGifError = handleDrillGifError;
}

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
    sessionObj.sessionCoachingPoints || '',
    ...parts.map(p =>
      [
        p.title || '',
        p.category || '',
        p.coachingPoints || '',
        p.notes || '',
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
    if (p.nextLevelFocus && String(p.nextLevelFocus).trim()) {
      focuses.add(String(p.nextLevelFocus).trim());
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
        if (cell && cell.rating === 'below_standard') {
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
    getRubricSectionsForRole(role).forEach(sec => {
      const grp = ((latestDoc as Record<string, any>)[sec.sectionKey] || {}) as Record<string, any>;
      sec.fields.forEach(f => {
        const cell = grp[f.key];
        if (cell && cell.rating === 'below_standard') {
          gaps.push(f.label + (cell.criterion ? ': ' + cell.criterion : ''));
        }
      });
    });
  }
  if (player.nextLevelFocus && String(player.nextLevelFocus).trim()) {
    gaps.push(String(player.nextLevelFocus).trim());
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
      const hayBody = String(d.coachingPoints || '').toLowerCase() + ' ' + String(d.notes || '').toLowerCase();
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
  liveOpponent?: string;
  currentEditingGameId?: string | null;
  savedGames: GameRecord[];
  rosterPlayers: PlayerRecord[];
  drillLibrary: DrillRecord[];
}) {
  const {
    liveHalftimeTalk = '',
    livePostGameNotes = '',
    liveOpponent = '',
    currentEditingGameId = null,
    savedGames = [],
    rosterPlayers = [],
    drillLibrary = []
  } = params;

  const liveTalk = String(liveHalftimeTalk || '').trim();
  const livePost = String(livePostGameNotes || '').trim();
  const liveCombined = [livePost, liveTalk].filter(Boolean).join(' • ');

  const sortedGames = (Array.isArray(savedGames) ? savedGames : [])
    .filter(g => g && ((g.postGameNotes && String(g.postGameNotes).trim()) || (g.halftimeTalk && String(g.halftimeTalk).trim())))
    .slice()
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || Number(b.updatedAt || 0) - Number(a.updatedAt || 0));

  const textBuckets: Array<{ text: string; weight: number }> = [];
  let sourceLabel = '';
  let noteSnippet = '';

  if (liveCombined) {
    const oppName = String(liveOpponent || '').trim();
    sourceLabel = oppName ? 'Live Game Day Notes (vs ' + oppName + ')' : 'Current Game Day Notes';
    noteSnippet = livePost || liveTalk;
    textBuckets.push({ text: liveCombined, weight: 1.5 });
  }

  sortedGames.slice(0, 3).forEach((g, gIdx) => {
    const gText = [g.postGameNotes || '', g.halftimeTalk || '']
      .map(s => String(s).trim())
      .filter(Boolean)
      .join(' • ');
    if (!gText) return;
    if (!sourceLabel) {
      sourceLabel = 'Recent Game Notes' + (g.opponent ? ' (vs ' + g.opponent + (g.date ? ', ' + g.date : '') + ')' : '');
      noteSnippet = (g.postGameNotes || g.halftimeTalk || '').trim();
    }
    if (currentEditingGameId && g.id === currentEditingGameId && liveCombined) return;
    textBuckets.push({ text: gText, weight: gIdx === 0 ? 1.25 : 0.75 });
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
          if (grp[f.key] && grp[f.key].rating === 'below_standard') {
            let topicId = '';
            if (role === 'GK') topicId = 'goalkeeping';
            else if (f.key === 'finalThirdTechnique') topicId = 'finishing';
            else if (f.key === 'firstTouch') topicId = 'first_touch';
            else if (f.key === 'moves') topicId = 'dribbling';
            else if (f.key === 'passing' || f.key === 'passesAndImprovising') topicId = 'passing';
            else if (f.key === 'tackling' || f.key === 'defensiveStructure' || f.key === 'pressure') topicId = 'pressing';
            else if (f.key === 'movement') topicId = 'possession';
            if (topicId) evalTrendCounts[topicId] = (evalTrendCounts[topicId] || 0) + 1;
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
    const bodyL = (String(d.coachingPoints || '') + ' ' + String(d.notes || '')).toLowerCase();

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
    activeTopics: activeTopics.map(t => t.rule.label),
    scoreDrill,
    topDrills
  };
}
