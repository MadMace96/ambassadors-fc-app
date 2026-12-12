import { EVAL_WINDOW_META } from '../../shared/constants.ts';
import type { PlayerRecord, SessionPart, SessionRecord } from '../../shared/contracts.ts';
import { getDrillVideoMeta, resolveDrillMediaCandidates } from '../../shared/utils/media.ts';
import {
  computeEvaluationAverage,
  countEvaluationNotObservedFields,
  countEvaluationRatedFields,
  getFitnessStatusLabel,
  getRubricRoleLabel,
  getRubricSectionsForRole,
  getRubricTierKey,
  getRubricTierLabel,
  isNotObservedRating,
  normalizeRubricScore, readRubricCellFromGroup,
  resolveRubricRoleFromPositions
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerShortName, validateAndFormatDob } from '../../shared/utils/text.ts';
import { getDrillMediaDriveIndex } from '../../core/drillMediaResolver.ts';
import { hasDriveAccessToken, hydrateDriveImagesInContainer } from '../../core/driveOAuthClient.ts';
import type { ClubEngagementStore } from '../../core/engagementTracking.ts';
import { bindDrillCommentsHandlers, renderDrillCommentsPanelHtml } from '../drills/commentsPanel.ts';
import {
  hydrateVimeoThumbCards,
  renderDrillExtraLinksHtml,
  renderDrillVariationChipsHtml,
  renderDrillVideoThumbHtml
} from '../drills/curriculumAnalytics.ts';
import {
  mountRichTextTextarea,
  renderBulletListHtml,
  renderRichTextDisplayHtml,
  richTextToPlainText,
  sanitizeRichTextHtml
} from '../session-builder/bulletEditor.ts';
import { getActiveRosterGoalsSummary } from '../session-builder/teamTalkPanel.ts';

export type LearningSuiteSubtab = 'session' | 'progress';

export interface PlayerLearningSuiteContext {
  currentUser: { email?: string; displayName?: string } | null;
  currentUserRole: string;
  activeTeamName: string;
  userTeams: string[];
  savedSessions: SessionRecord[];
  rosterPlayers: PlayerRecord[];
  clubEngagement?: ClubEngagementStore | null;
  drillLibrary?: Array<Record<string, any>>;
  getClubEngagement?: () => ClubEngagementStore;
  setClubEngagement?: (next: ClubEngagementStore) => void;
  persistCurrentTeamState?: (opts?: { immediate?: boolean }) => Promise<void> | void;
  publishActivityNotification?: (input: {
    kind: 'drill_comment_added';
    teamName: string;
    entityId: string;
    entityType: 'drill';
    title: string;
    eventDate: string;
    targetRoles?: string[];
  }) => void;
  getCurrentEditingSessionId: () => string | null;
  onSelectTeam: (teamName: string) => void;
  onSelectSession: (sess: SessionRecord) => void;
  isSessionReviewed: (sessId: string | null) => boolean;
  getSessionReviewSummary: (sessId: string | null) => { totalCount: number; playerCount: number };
  onToggleSessionReview: (sessId: string) => void;
  openDrillVideoInModal: (part: Record<string, any>, opts?: Record<string, any>) => void;
  openEnlargedDiagramModal: (part: Record<string, any>) => void;
  onSubmitPlayerReflection: (params: {
    player: PlayerRecord | null;
    session: SessionRecord | null;
    confidence: number;
    note: string;
  }) => Promise<void> | void;
  onOpenRoleGuide?: () => void;
  onEditOwnProfile?: (player: PlayerRecord | null) => void;
  onConnectGoogleDrive?: () => Promise<void>;
  showToast: (msg: string) => void;
}

let activeSuiteSubtab: LearningSuiteSubtab = 'session';
let activeSuiteEvalWindow: 'session_1' | 'session_2' | 'session_3' = 'session_1';
let selectedSuiteSessionId: string | null = null;
let selectedProgressPlayerIdOrName: string = '';
let selectedConfidenceRating = 4;

export function closePlayerLearningSuiteModal(): void {
  const modal = document.getElementById('playerLearningSuiteModal');
  if (modal) modal.classList.remove('open');
}

function resolveMatchedRosterPlayer(
  rosterPlayers: PlayerRecord[],
  currentUser: { email?: string; displayName?: string } | null,
  explicitOverride: string
): PlayerRecord | null {
  const list = Array.isArray(rosterPlayers) ? rosterPlayers : [];
  if (list.length === 0) return null;

  if (explicitOverride) {
    const byExplicit = list.find(
      p => p && (p.id === explicitOverride || String(p.name || '').toLowerCase() === explicitOverride.toLowerCase())
    );
    if (byExplicit) return byExplicit;
  }

  const userEmail = String((currentUser && currentUser.email) || '').trim().toLowerCase();
  const userName = String((currentUser && currentUser.displayName) || '').trim().toLowerCase();
  if (userEmail) {
    const emailMatch = list.find(p => p && String((p as any).email || '').trim().toLowerCase() === userEmail);
    if (emailMatch) return emailMatch;
  }
  if (userName) {
    const exactName = list.find(p => p && String(p.name || '').trim().toLowerCase() === userName);
    if (exactName) return exactName;
    const partial = list.find(p => {
      const pn = String((p && p.name) || '').trim().toLowerCase();
      return pn && (pn.includes(userName) || userName.includes(pn));
    });
    if (partial) return partial;
  }
  return list[0] || null;
}

function pickDefaultSession(sessions: SessionRecord[], preferredId: string | null): SessionRecord | null {
  if (!Array.isArray(sessions) || sessions.length === 0) return null;
  if (preferredId) {
    const hit = sessions.find(s => s && s.id === preferredId);
    if (hit) return hit;
  }
  const sorted = [...sessions].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  const withParts = sorted.filter(s => Array.isArray(s.parts) && s.parts.length > 0);
  return withParts[0] || sorted[0] || null;
}

function isWindowGatedForViewer(doc: any, viewerRole: string): boolean {
  if (viewerRole !== 'Player') return false;
  if (!doc || typeof doc !== 'object') return false;
  const isMatchday = doc.stream === 'matchday';
  const gateState = doc.scoreGateState || (isMatchday ? 'draft_gated' : 'released_to_player');
  return isMatchday && gateState === 'draft_gated';
}

function renderNumericRubricBadge(rating: unknown): string {
  if (isNotObservedRating(rating)) {
    return '<span class="eval-score-pill rating-pill-not_observed">N/A (Not Obs.)</span>';
  }
  const tier = getRubricTierKey(rating);
  const num = normalizeRubricScore(rating);
  if (tier === 'unrated') {
    return '<span class="eval-score-pill rating-pill-unrated">Unrated</span>';
  }
  const tierShort = tier === 'exceeding' ? 'Exceeding' : tier === 'standard' ? 'Standard' : 'Below Std';
  return (
    '<span class="eval-score-pill rating-pill-' +
    tier +
    '" style="font-variant-numeric:tabular-nums;">' +
    (num !== null ? num + '/9 · ' : '') +
    tierShort +
    '</span>'
  );
}

function renderSessionPartsReadOnlyHtml(
  parts: Array<SessionPart & Record<string, any>>,
  ctx?: PlayerLearningSuiteContext,
  sessionId?: string | null
): string {
  if (!Array.isArray(parts) || parts.length === 0) {
    return (
      '<div style="background:#f8fafc;border:1px dashed #cbd5e1;border-radius:10px;padding:18px;text-align:center;font-size:0.82rem;color:#64748b;">' +
        'No activity blocks have been published for this session yet.' +
      '</div>'
    );
  }
  const roleStr = String((ctx && ctx.currentUserRole) || 'Player');
  const canMod = roleStr === 'Club Admin' || roleStr === 'Head Coach' || roleStr === 'Assistant Coach';
  const sessionScopeTag = String(sessionId || 'session').trim() || 'session';
  return parts
    .map((part, pIdx) => {
      const pType = String(part.type || 'activity');
      const isTeamTalk = pType.toLowerCase() === 'team_talk' || pType.toLowerCase() === 'devotional' || /team\s*talk|devotional/i.test(String(part.title || ''));
      const isScrimmage = pType.toLowerCase() === 'scrimmage' || /scrimmage/i.test(String(part.title || ''));
      const vidMeta = getDrillVideoMeta(part);
      const gifRes = resolveDrillMediaCandidates({
        gifUrl: part.gifUrl,
        driveFileId: part.driveFileId,
        driveFileName: part.driveFileName,
        title: part.title
      });
      const resolvedGif = gifRes.candidates[0] || '';
      const hasGif = Boolean(resolvedGif);
      const thumbHtml = !isTeamTalk ? renderDrillVideoThumbHtml(part, '', false) : '';
      const variationsHtml = !isTeamTalk ? renderDrillVariationChipsHtml(part, 'pls-play-var-btn', 'data-pidx', pIdx) : '';
      const extraLinksHtml = !isTeamTalk ? renderDrillExtraLinksHtml(part.extraLinks || '') : '';
      const badgeLabel = isTeamTalk ? 'Team Talk' : pType.charAt(0).toUpperCase() + pType.slice(1);
      const commentsHtml =
        !isTeamTalk && !isScrimmage
          ? renderDrillCommentsPanelHtml({
              scopeKey: 'pls:' + sessionScopeTag + ':' + (part.id || pIdx),
              sessionId,
              itemIdx: pIdx,
              item: part,
              clubEngagement: typeof ctx?.getClubEngagement === 'function' ? ctx.getClubEngagement() : (ctx?.clubEngagement || null),
              canModerate: canMod,
              canPost: Boolean(ctx?.currentUser) && roleStr === 'Player'
            })
          : '';

      return (
        '<div class="pls-part-card" data-pls-part-idx="' + pIdx + '">' +
          '<div class="pls-part-header">' +
            '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
              '<span class="badge badge-navy">' + escapeHtml(badgeLabel) + '</span>' +
              '<strong style="font-size:0.95rem;color:#0A2647;">' + escapeHtml(part.title || 'Training Activity') + '</strong>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
              '<span class="part-dur-readonly">' + Math.max(1, Number(part.duration || 15)) + ' min</span>' +
              (vidMeta
                ? '<button type="button" class="btn btn-primary btn-sm pls-play-video-btn" data-pidx="' + pIdx + '">&#9654; Watch Film</button>'
                : '') +
              (hasGif
                ? '<button type="button" class="btn btn-outline btn-sm pls-open-diagram-btn" data-pidx="' + pIdx + '">Enlarge Diagram</button>'
                : '') +
            '</div>' +
          '</div>' +
          '<div class="pls-part-body">' +
            (isTeamTalk
              ? '<div class="readonly-bullet-box cp-accent">' + renderBulletListHtml(part.coachingPoints || part.notes || 'Team talk & principles focus.') + '</div>'
              : '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start;">' +
                  (hasGif
                    ? '<div class="pls-media-thumb pls-open-diagram-btn" data-pidx="' + pIdx + '" style="flex:0 0 210px;max-width:100%;cursor:pointer;" title="Click to enlarge diagram">' +
                        '<img src="' + escapeHtml(resolvedGif) + '" decoding="async" referrerpolicy="no-referrer" data-raw-path="' + escapeHtml(part.gifUrl || '') + '" data-drive-id="' + escapeHtml(gifRes.driveFileId || part.driveFileId || '') + '" data-drive-name="' + escapeHtml(part.driveFileName || '') + '" data-drill-title="' + escapeHtml(part.title || '') + '" data-fallback-step="0" onerror="handleDrillGifError(this, this.getAttribute(\'data-raw-path\'))" alt="' + escapeHtml(part.title || 'Diagram') + '" style="width:100%;border-radius:9px;border:1px solid #cbd5e1;display:block;object-fit:cover;max-height:150px;" loading="lazy" />' +
                      '</div>'
                    : '') +
                  (thumbHtml
                    ? '<div class="pls-media-thumb pls-play-video-btn" data-pidx="' + pIdx + '" style="flex:0 0 210px;max-width:100%;cursor:pointer;" title="Click to watch video">' +
                        thumbHtml +
                      '</div>'
                    : '') +
                  '<div style="flex:1;min-width:220px;display:flex;flex-direction:column;gap:8px;">' +
                    (part.coachingPoints
                      ? '<div class="readonly-bullet-box cp-accent"><div style="font-size:0.68rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:4px;">Coaching Points</div>' +
                        renderBulletListHtml(part.coachingPoints) +
                        '</div>'
                      : '') +
                    (part.notes
                      ? '<div class="readonly-bullet-box"><div style="font-size:0.68rem;font-weight:900;text-transform:uppercase;color:#475569;margin-bottom:4px;">Setup &amp; Focus</div>' +
                        renderBulletListHtml(part.notes) +
                        '</div>'
                      : '') +
                    variationsHtml +
                    extraLinksHtml +
                  '</div>' +
                '</div>' +
                commentsHtml) +
          '</div>' +
        '</div>'
      );
    })
    .join('');
}

function renderMyProgressViewHtml(
  player: PlayerRecord | null,
  rosterPlayers: PlayerRecord[],
  ctx: PlayerLearningSuiteContext
): string {
  if (!player) {
    return (
      '<div style="background:#f8fafc;border:1px dashed #cbd5e1;border-radius:12px;padding:24px;text-align:center;color:#64748b;font-size:0.84rem;">' +
        'No roster players have been added for <strong>' + escapeHtml(ctx.activeTeamName || 'this team') + '</strong> yet.' +
      '</div>'
    );
  }

  const matchedUserEmail = String((ctx.currentUser && ctx.currentUser.email) || '').trim().toLowerCase();
  const isAdminPreview = ctx.currentUserRole !== 'Player' || !matchedUserEmail || String((player as any).email || '').trim().toLowerCase() !== matchedUserEmail;
  const rubricRole = player.rubricRole || resolveRubricRoleFromPositions(player.positions);
  const evals = (player.evaluations || {}) as Record<string, any>;
  const activeDoc = evals[activeSuiteEvalWindow] || {};
  const isActiveGated = isWindowGatedForViewer(activeDoc, ctx.currentUserRole);
  const sections = getRubricSectionsForRole(activeDoc.rubricRole || rubricRole);
  const activeAvg = isActiveGated ? null : computeEvaluationAverage(activeDoc);

  const s1 = evals.session_1 || {};
  const s2 = evals.session_2 || {};
  const s3 = evals.session_3 || {};
  const a1 = isWindowGatedForViewer(s1, ctx.currentUserRole) ? null : computeEvaluationAverage(s1);
  const a2 = isWindowGatedForViewer(s2, ctx.currentUserRole) ? null : computeEvaluationAverage(s2);
  const a3 = isWindowGatedForViewer(s3, ctx.currentUserRole) ? null : computeEvaluationAverage(s3);
  const visibleAvgs = [a1, a2, a3].filter(Boolean) as Array<{ avg: number }>;
  const overallDelta = visibleAvgs.length >= 2 ? visibleAvgs[visibleAvgs.length - 1].avg - visibleAvgs[0].avg : null;

  const goals = Array.isArray(player.developmentGoals) ? player.developmentGoals : [];
  const feedbackLogs = Array.isArray(player.feedbackLog) ? player.feedbackLog : [];

  return (
    '<div style="display:flex;flex-direction:column;gap:14px;">' +
      (rosterPlayers.length > 1 && isAdminPreview
        ? '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:10px;padding:9px 12px;">' +
            '<span style="font-size:0.75rem;font-weight:800;color:#475569;">Viewing Player Progress:</span>' +
            '<select id="plsProgressPlayerSelect" class="select" style="max-width:260px;padding:5px 10px;font-size:0.8rem;font-weight:700;">' +
              rosterPlayers
                .map(
                  rp =>
                    '<option value="' +
                    escapeHtml(rp.id || rp.name) +
                    '"' +
                    ((rp.id || rp.name) === (player.id || player.name) ? ' selected' : '') +
                    '>' +
                    escapeHtml((rp.jerseyNumber ? '#' + rp.jerseyNumber + ' ' : '') + rp.name) +
                    '</option>'
                )
                .join('') +
            '</select>' +
          '</div>'
        : '') +

      '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:14px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;align-items:center;">' +
        '<div>' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:7px;">' +
            '<strong style="font-size:1.05rem;color:#0A2647;">' +
              escapeHtml((player.jerseyNumber ? '#' + player.jerseyNumber + ' ' : '') + formatPlayerShortName(player.name)) +
            '</strong>' +
            '<span class="badge badge-navy">' + escapeHtml(getRubricRoleLabel(rubricRole)) + '</span>' +
            '<span class="fitness-pill fitness-' + escapeHtml(player.fitnessStatus || 'fit') + '">' + escapeHtml(getFitnessStatusLabel(player.fitnessStatus || 'fit')) + '</span>' +
          '</div>' +
          '<div style="font-size:0.76rem;color:#64748b;margin-top:4px;">' +
            'Positions: <strong>' + escapeHtml(Array.isArray(player.positions) && player.positions.length ? player.positions.join(', ') : 'Unassigned') + '</strong>' +
            (player.preferredFoot ? ' • ' + escapeHtml(player.preferredFoot) + '-Footed' : '') +
            (player.dob && validateAndFormatDob(player.dob).formatted ? ' • DOB: ' + escapeHtml(validateAndFormatDob(player.dob).formatted) : '') +
            (player.school ? ' • School: ' + escapeHtml(player.school) : '') +
            ((player as any).grade ? ' • Grade ' + escapeHtml((player as any).grade) : '') +
          '</div>' +
        '</div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">' +
          (typeof ctx.onEditOwnProfile === 'function'
            ? '<button type="button" id="plsOpenOwnProfileBtn" class="btn btn-primary btn-sm">&#9998; Edit My Goals &amp; Profile</button>'
            : '') +
          '<div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:9px;padding:6px 11px;text-align:center;">' +
            '<div style="font-size:0.62rem;font-weight:800;color:#64748b;text-transform:uppercase;">Window Avg</div>' +
            '<div style="font-size:0.95rem;font-weight:900;color:#0A2647;font-variant-numeric:tabular-nums;">' +
              (isActiveGated ? 'Gated' : activeAvg ? activeAvg.avg.toFixed(1) + ' / 9' : '—') +
            '</div>' +
          '</div>' +
          (overallDelta !== null
            ? '<div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:9px;padding:6px 11px;text-align:center;">' +
                '<div style="font-size:0.62rem;font-weight:800;color:#64748b;text-transform:uppercase;">Season Trend</div>' +
                '<div style="font-size:0.95rem;font-weight:900;font-variant-numeric:tabular-nums;color:' +
                (overallDelta >= 0 ? '#059669' : '#dc2626') +
                ';">' +
                  (overallDelta >= 0 ? '+' : '') + overallDelta.toFixed(1) +
                '</div>' +
              '</div>'
            : '') +
        '</div>' +
      '</div>' +

      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;">' +
        '<div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:11px;padding:12px;">' +
          '<div style="font-size:0.72rem;font-weight:900;text-transform:uppercase;color:#059669;margin-bottom:5px;">Superpowers</div>' +
          '<div style="font-size:0.8rem;color:#1e293b;line-height:1.45;">' + renderRichTextDisplayHtml(player.superpowers || '', 'No superpowers recorded yet.') + '</div>' +
          '<div style="font-size:0.72rem;font-weight:900;text-transform:uppercase;color:#1e4e8c;margin:10px 0 5px;">Next-Level Focus</div>' +
          '<div style="font-size:0.8rem;color:#1e293b;line-height:1.45;">' + renderRichTextDisplayHtml(player.nextLevelFocus || '', 'No next-level focus set yet.') + '</div>' +
        '</div>' +
        '<div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:11px;padding:12px;">' +
          '<div style="font-size:0.72rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:6px;">Season Development Goals (' + goals.length + ')</div>' +
          (goals.length === 0
            ? '<div style="font-size:0.78rem;color:#64748b;">No individual goals assigned yet.</div>'
            : '<div style="display:flex;flex-direction:column;gap:6px;">' +
              goals
                .map(
                  g =>
                    '<div style="display:flex;align-items:center;gap:7px;font-size:0.79rem;padding:6px 8px;border:1px solid ' +
                    (g.achieved ? '#86efac' : '#e2e8f0') +
                    ';border-radius:8px;background:' +
                    (g.achieved ? '#ecfdf5' : '#f8fafc') +
                    ';">' +
                      '<span class="badge ' + (g.achieved ? 'badge-emerald' : 'badge-navy') + '" style="font-size:0.62rem;">' + (g.achieved ? 'Achieved' : 'In Progress') + '</span>' +
                      '<span style="font-weight:700;color:#0f172a;">' + escapeHtml(g.text) + '</span>' +
                    '</div>'
                )
                .join('') +
              '</div>') +
        '</div>' +
      '</div>' +

      '<div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;padding:13px;">' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px;">' +
          '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">' +
            '<strong style="font-size:0.88rem;color:#0A2647;">1–9 Seasonal Rubric Scorecard</strong>' +
            (activeDoc.stream === 'matchday'
              ? '<span class="badge badge-amber" style="font-size:0.66rem;">Matchday</span>'
              : '<span class="badge badge-navy" style="font-size:0.66rem;">Training</span>') +
            (!isActiveGated && countEvaluationNotObservedFields(activeDoc) > 0
              ? '<span style="font-size:0.7rem;color:#64748b;font-weight:700;">' + countEvaluationNotObservedFields(activeDoc) + ' N/A excluded</span>'
              : '') +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
            EVAL_WINDOW_META.map(w => {
              const winDoc = evals[w.id];
              const isWinGated = isWindowGatedForViewer(winDoc, ctx.currentUserRole);
              const ratedCount = countEvaluationRatedFields(winDoc);
              const isAct = activeSuiteEvalWindow === w.id;
              return (
                '<button type="button" class="eval-window-btn pls-eval-win-btn' +
                (isAct ? ' active' : '') +
                '" data-win="' +
                w.id +
                '">' +
                escapeHtml(w.label) +
                ' (' +
                (isWinGated ? 'Gated' : ratedCount) +
                ')</button>'
              );
            }).join('') +
          '</div>' +
        '</div>' +
        (isActiveGated
          ? '<div class="eval-gated-card" style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:18px;text-align:center;">' +
              '<div style="font-size:0.9rem;font-weight:900;color:#92400e;margin-bottom:4px;">Matchday Review Gated — Pending Coach 1-on-1 Release</div>' +
              '<div style="font-size:0.78rem;color:#78350f;max-width:480px;margin:0 auto;line-height:1.45;">' +
                'Matchday rubric ratings and observation notes stay locked while in coach moderation and will appear automatically once your coach releases them after your 1-on-1 feedback meeting.' +
              '</div>' +
            '</div>'
          : sections
              .map(sec => {
                const secData = activeDoc[sec.sectionKey] || {};
                return (
                  '<div class="eval-phase-card" style="margin-bottom:10px;">' +
                    '<div style="font-size:0.74rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:6px;">' + escapeHtml(sec.title) + '</div>' +
                    '<div style="display:flex;flex-direction:column;gap:6px;">' +
                      sec.fields
                        .map(f => {
                          const cell = readRubricCellFromGroup(secData, f) || {};
                          const r1 = !isWindowGatedForViewer(s1, ctx.currentUserRole) ? normalizeRubricScore(readRubricCellFromGroup(s1?.[sec.sectionKey], f)?.rating) : null;
                          const r2 = !isWindowGatedForViewer(s2, ctx.currentUserRole) ? normalizeRubricScore(readRubricCellFromGroup(s2?.[sec.sectionKey], f)?.rating) : null;
                          const prev = activeSuiteEvalWindow === 'session_3' ? (r2 ?? r1) : activeSuiteEvalWindow === 'session_2' ? r1 : null;
                          const curr = normalizeRubricScore(cell.rating);
                          const delta = curr !== null && prev !== null ? curr - prev : null;
                          return (
                            '<div class="eval-criterion-row" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">' +
                              '<div style="flex:1;min-width:190px;">' +
                                '<div style="font-size:0.8rem;font-weight:800;color:#0A2647;">' + escapeHtml(f.label) + '</div>' +
                                (cell.note
                                  ? '<div style="font-size:0.72rem;color:#475569;margin-top:2px;">' + escapeHtml(cell.note) + '</div>'
                                  : '') +
                              '</div>' +
                              '<div style="display:flex;align-items:center;gap:6px;">' +
                                (delta !== null && delta !== 0
                                  ? '<span style="font-size:0.7rem;font-weight:900;font-variant-numeric:tabular-nums;color:' +
                                    (delta > 0 ? '#059669' : '#dc2626') +
                                    ';">' +
                                    (delta > 0 ? '+' : '') + delta +
                                    '</span>'
                                  : '') +
                                renderNumericRubricBadge(cell.rating) +
                              '</div>' +
                            '</div>'
                          );
                        })
                        .join('') +
                    '</div>' +
                  '</div>'
                );
              })
              .join('')) +
      '</div>' +

      '<div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:12px;padding:13px;">' +
        '<strong style="font-size:0.86rem;color:#0A2647;display:block;margin-bottom:8px;">Recent Coaching Feedback &amp; My Reflections (' + feedbackLogs.length + ')</strong>' +
        (feedbackLogs.length === 0
          ? '<div style="font-size:0.78rem;color:#64748b;">No coaching notes or reflections logged yet.</div>'
          : '<div style="display:flex;flex-direction:column;gap:6px;">' +
            feedbackLogs
              .slice(0, 8)
              .map(
                fb =>
                  '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:9px;padding:8px 10px;">' +
                    '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:3px;">' +
                      '<span class="badge ' +
                      (fb.category === 'Player Reflection' ? 'badge-amber' : fb.category === 'Game Evaluation' ? 'badge-emerald' : 'badge-navy') +
                      '">' + escapeHtml(fb.category || 'Note') + '</span>' +
                      '<span style="font-size:0.7rem;color:#64748b;font-weight:700;">' + escapeHtml(fb.date || '') + ' • ' + escapeHtml(fb.author || 'AFC Staff') + '</span>' +
                    '</div>' +
                    '<div style="font-size:0.79rem;color:#1e293b;line-height:1.4;">' + renderRichTextDisplayHtml(fb.note || '') + '</div>' +
                  '</div>'
              )
              .join('') +
            '</div>') +
      '</div>' +
    '</div>'
  );
}

export function renderPlayerLearningSuiteModal(ctx: PlayerLearningSuiteContext): void {
  const modal = document.getElementById('playerLearningSuiteModal');
  const titleEl = document.getElementById('plsModalTitle');
  const subtitleEl = document.getElementById('plsModalSubtitle');
  const teamSelectEl = document.getElementById('plsTeamSelect') as HTMLSelectElement | null;
  const subtabsEl = document.getElementById('plsSubtabButtons');
  const bodyEl = document.getElementById('plsModalBody');
  if (!modal || !bodyEl) return;

  const teams = Array.isArray(ctx.userTeams) && ctx.userTeams.length ? ctx.userTeams : ctx.activeTeamName ? [ctx.activeTeamName] : [];
  if (teamSelectEl) {
    teamSelectEl.style.display = teams.length > 1 ? 'inline-block' : 'none';
    teamSelectEl.innerHTML = teams
      .map(
        t =>
          '<option value="' +
          escapeHtml(t) +
          '"' +
          (t === ctx.activeTeamName ? ' selected' : '') +
          '>' +
          escapeHtml(t) +
          '</option>'
      )
      .join('');
    teamSelectEl.onchange = () => {
      if (teamSelectEl.value && teamSelectEl.value !== ctx.activeTeamName) {
        selectedSuiteSessionId = null;
        selectedProgressPlayerIdOrName = '';
        ctx.onSelectTeam(teamSelectEl.value);
      }
    };
  }

  const sessions = [...(Array.isArray(ctx.savedSessions) ? ctx.savedSessions : [])].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );
  const currentSession = pickDefaultSession(sessions, selectedSuiteSessionId || ctx.getCurrentEditingSessionId());
  if (currentSession) selectedSuiteSessionId = currentSession.id;

  const matchedPlayer = resolveMatchedRosterPlayer(ctx.rosterPlayers, ctx.currentUser, selectedProgressPlayerIdOrName);

  if (titleEl) {
    titleEl.textContent =
      activeSuiteSubtab === 'progress'
        ? 'My 1–9 Progress & Development Goals'
        : currentSession
          ? currentSession.title || 'Training Session Plan'
          : 'Player Learning Suite';
  }
  if (subtitleEl) {
    subtitleEl.textContent =
      (ctx.activeTeamName || 'Ambassadors FC') +
      (activeSuiteSubtab === 'session' && currentSession
        ? ' • ' + (currentSession.date || 'Scheduled') + (currentSession.time ? ' at ' + currentSession.time : '')
        : matchedPlayer
          ? ' • ' + formatPlayerShortName(matchedPlayer.name)
          : '');
  }

  if (subtabsEl) {
    subtabsEl.querySelectorAll('.pls-subtab-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      const tabKey = (btn.getAttribute('data-pls-tab') || 'session') as LearningSuiteSubtab;
      const isAct = tabKey === activeSuiteSubtab;
      btn.className = 'btn btn-sm pls-subtab-btn ' + (isAct ? 'btn-primary' : 'btn-outline');
      btn.onclick = () => {
        activeSuiteSubtab = tabKey;
        renderPlayerLearningSuiteModal(ctx);
      };
    });
  }

  if (activeSuiteSubtab === 'progress') {
    bodyEl.innerHTML = renderMyProgressViewHtml(matchedPlayer, ctx.rosterPlayers, ctx);
    const playerSel = document.getElementById('plsProgressPlayerSelect') as HTMLSelectElement | null;
    if (playerSel) {
      playerSel.onchange = () => {
        selectedProgressPlayerIdOrName = playerSel.value;
        renderPlayerLearningSuiteModal(ctx);
      };
    }
    const openProfileBtn = document.getElementById('plsOpenOwnProfileBtn');
    if (openProfileBtn && typeof ctx.onEditOwnProfile === 'function') {
      openProfileBtn.onclick = () => {
        closePlayerLearningSuiteModal();
        ctx.onEditOwnProfile!(matchedPlayer);
      };
    }
    bodyEl.querySelectorAll('.pls-eval-win-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        activeSuiteEvalWindow = (btn.getAttribute('data-win') || 'session_1') as 'session_1' | 'session_2' | 'session_3';
        renderPlayerLearningSuiteModal(ctx);
      };
    });
    return;
  }

  const goalsList = getActiveRosterGoalsSummary(ctx.rosterPlayers);
  const sessId = currentSession ? currentSession.id : null;
  const isReviewed = Boolean(sessId && ctx.isSessionReviewed(sessId));
  const revSum = ctx.getSessionReviewSummary(sessId);
  const parts: Array<SessionPart & Record<string, any>> =
    currentSession && Array.isArray(currentSession.parts) ? (currentSession.parts as any[]) : [];

  const allReflections = Array.isArray(ctx.clubEngagement?.playerReflections?.[ctx.activeTeamName || ''])
    ? (ctx.clubEngagement!.playerReflections[ctx.activeTeamName || ''] as Array<Record<string, any>>)
    : [];
  const relevantReflections = allReflections
    .filter(r => !sessId || !r.sessionId || r.sessionId === sessId)
    .slice(0, 6);

  bodyEl.innerHTML =
    '<div style="display:flex;flex-direction:column;gap:14px;">' +
      '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:11px;padding:12px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;">' +
        '<div style="flex:1;min-width:220px;">' +
          '<label class="label" for="plsSessionSelect" style="margin-bottom:3px;">Training Session</label>' +
          '<select id="plsSessionSelect" class="select">' +
            (sessions.length === 0
              ? '<option value="">No sessions posted yet</option>'
              : sessions
                  .map(
                    s =>
                      '<option value="' +
                      escapeHtml(s.id) +
                      '"' +
                      (currentSession && s.id === currentSession.id ? ' selected' : '') +
                      '>' +
                      escapeHtml((s.date || 'TBD') + ' • ' + (s.title || 'Training Session')) +
                      '</option>'
                  )
                  .join('')) +
          '</select>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
          (revSum.playerCount > 0
            ? '<span class="badge badge-navy">' + revSum.playerCount + ' player' + (revSum.playerCount === 1 ? '' : 's') + ' reviewed</span>'
            : '') +
          (sessId
            ? '<button type="button" id="plsToggleReviewBtn" class="btn btn-sm ' +
              (isReviewed ? 'btn-emerald' : 'btn-outline') +
              '">' +
              (isReviewed ? '&#10003; Session Reviewed' : '&#10003; Mark Session Reviewed') +
              '</button>'
            : '') +
        '</div>' +
      '</div>' +

      (goalsList.length > 0
        ? '<div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:10px;padding:10px 12px;">' +
            '<div style="font-size:0.7rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:6px;">Active Squad Goals &amp; Focus Areas</div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
              goalsList
                .slice(0, 10)
                .map(g => '<span class="tag-chip" style="font-weight:700;">' + escapeHtml(g.text) + '</span>')
                .join('') +
            '</div>' +
          '</div>'
        : '') +

      (currentSession && (currentSession as any).sessionCoachingPoints
        ? '<div class="readonly-bullet-box cp-accent" style="padding:12px;">' +
            '<div style="font-size:0.72rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:4px;">Session Theme &amp; Coach Notes</div>' +
            renderBulletListHtml(String((currentSession as any).sessionCoachingPoints || '')) +
          '</div>'
        : '') +

      (getDrillMediaDriveIndex().accessState === 'private' && !hasDriveAccessToken() && typeof ctx.onConnectGoogleDrive === 'function' && parts.some(p => p && !(/team\s*talk|devotional/i.test(String(p.title || ''))))
        ? '<div id="plsDriveAuthBanner" style="background:#eff6ff;border:1px solid #93c5fd;border-radius:10px;padding:10px 12px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:0.78rem;color:#1e3a8a;">' +
            '<span>Some drill diagrams are in Google Drive — connect your Google account to view them.</span>' +
            '<button type="button" id="plsConnectDriveBtn" class="btn btn-primary btn-sm" style="white-space:nowrap;">Connect Google Drive</button>' +
          '</div>'
        : '') +

      '<div id="plsPartsListContainer" style="display:flex;flex-direction:column;gap:10px;">' +
        renderSessionPartsReadOnlyHtml(parts, ctx, sessId) +
      '</div>' +

      '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:14px;">' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
          '<div>' +
            '<strong style="font-size:0.9rem;color:#0A2647;">Player Self-Reflection &amp; Check-In</strong>' +
            '<div style="font-size:0.74rem;color:#64748b;">Share a quick note with your coach — synced straight into your 360&#176; Feedback Log.</div>' +
          '</div>' +
          (matchedPlayer ? '<span class="badge badge-navy">' + escapeHtml(formatPlayerShortName(matchedPlayer.name)) + '</span>' : '') +
        '</div>' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:8px;">' +
          '<span style="font-size:0.74rem;font-weight:800;color:#334155;">Confidence Today:</span>' +
          [1, 2, 3, 4, 5]
            .map(
              lvl =>
                '<button type="button" class="btn btn-sm pls-conf-btn ' +
                (selectedConfidenceRating === lvl ? 'btn-primary' : 'btn-outline') +
                '" data-conf="' +
                lvl +
                '" style="padding:3px 10px;">' +
                lvl +
                '/5</button>'
            )
            .join('') +
        '</div>' +
        '<textarea id="plsReflectionNoteInput" class="textarea" rows="3" placeholder="What went well today? What one thing will you focus on next training or match?"></textarea>' +
        '<div style="display:flex;justify-content:flex-end;margin-top:8px;">' +
          '<button type="button" id="plsSubmitReflectionBtn" class="btn btn-emerald btn-sm">&#10003; Submit Reflection to Coach</button>' +
        '</div>' +
        (relevantReflections.length > 0
          ? '<div style="margin-top:12px;border-top:1px solid #e2e8f0;padding-top:10px;display:flex;flex-direction:column;gap:6px;">' +
              '<div style="font-size:0.7rem;font-weight:900;text-transform:uppercase;color:#475569;">Recent Team Reflections</div>' +
              relevantReflections
                .map(
                  r =>
                    '<div style="background:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:7px 10px;font-size:0.76rem;">' +
                      '<div style="display:flex;justify-content:space-between;gap:6px;color:#64748b;font-weight:700;font-size:0.69rem;margin-bottom:2px;">' +
                        '<span>' + escapeHtml(formatPlayerShortName(r.playerName || 'Player')) + (r.confidence ? ' • Confidence ' + r.confidence + '/5' : '') + '</span>' +
                        '<span>' + escapeHtml(r.sessionTitle || '') + '</span>' +
                      '</div>' +
                      '<div style="color:#0f172a;">' + renderRichTextDisplayHtml(r.note || '') + '</div>' +
                    '</div>'
                )
                .join('') +
            '</div>'
          : '') +
      '</div>' +
    '</div>';

  mountRichTextTextarea('plsReflectionNoteInput', { minHeight: 74, compact: true });
  const partsContainer = document.getElementById('plsPartsListContainer');
  if (partsContainer) {
    hydrateVimeoThumbCards(partsContainer);
    void hydrateDriveImagesInContainer(partsContainer);
    const pRole = String(ctx.currentUserRole || 'Player');
    bindDrillCommentsHandlers(partsContainer, {
      sessionId: sessId,
      items: parts,
      savedSessions: ctx.savedSessions,
      getClubEngagement: ctx.getClubEngagement,
      setClubEngagement: ctx.setClubEngagement,
      getCurrentUser: () => ctx.currentUser,
      getCurrentUserRole: () => pRole,
      getActiveTeamName: () => ctx.activeTeamName || '',
      canModerate: pRole === 'Club Admin' || pRole === 'Head Coach' || pRole === 'Assistant Coach',
      persistCurrentTeamState: ctx.persistCurrentTeamState,
      publishActivityNotification: ctx.publishActivityNotification,
      onAfterChange: () => renderPlayerLearningSuiteModal(ctx),
      showToast: ctx.showToast
    });
  }

  const sessSelect = document.getElementById('plsSessionSelect') as HTMLSelectElement | null;
  if (sessSelect) {
    sessSelect.onchange = () => {
      const picked = sessions.find(s => s && s.id === sessSelect.value);
      if (picked) {
        selectedSuiteSessionId = picked.id;
        ctx.onSelectSession(picked);
        renderPlayerLearningSuiteModal(ctx);
      }
    };
  }

  const toggleRevBtn = document.getElementById('plsToggleReviewBtn');
  if (toggleRevBtn && sessId) {
    toggleRevBtn.onclick = () => {
      ctx.onToggleSessionReview(sessId);
      renderPlayerLearningSuiteModal(ctx);
    };
  }

  bodyEl.querySelectorAll('.pls-play-video-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const p = parts[parseInt(btn.getAttribute('data-pidx') || '0', 10)];
      if (p) ctx.openDrillVideoInModal(p);
    };
  });

  const plsConnectDriveBtn = document.getElementById('plsConnectDriveBtn') as HTMLButtonElement | null;
  if (plsConnectDriveBtn && typeof ctx.onConnectGoogleDrive === 'function') {
    plsConnectDriveBtn.onclick = async () => {
      const prev = plsConnectDriveBtn.textContent || 'Connect Google Drive';
      plsConnectDriveBtn.disabled = true;
      plsConnectDriveBtn.textContent = 'Connecting...';
      try {
        await ctx.onConnectGoogleDrive!();
      } finally {
        plsConnectDriveBtn.disabled = false;
        plsConnectDriveBtn.textContent = prev;
        renderPlayerLearningSuiteModal(ctx);
      }
    };
  }

  bodyEl.querySelectorAll('.pls-play-var-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const p = parts[parseInt(btn.getAttribute('data-pidx') || '0', 10)];
      const varIdx = parseInt(btn.getAttribute('data-var-idx') || '0', 10);
      if (p) ctx.openDrillVideoInModal(p, { variationIndex: varIdx });
    };
  });

  bodyEl.querySelectorAll('.pls-open-diagram-btn').forEach(node => {
    const el = node as HTMLElement;
    el.onclick = () => {
      const p = parts[parseInt(el.getAttribute('data-pidx') || '0', 10)];
      if (p) ctx.openEnlargedDiagramModal(p);
    };
  });

  bodyEl.querySelectorAll('.pls-conf-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      selectedConfidenceRating = parseInt(btn.getAttribute('data-conf') || '4', 10) || 4;
      bodyEl.querySelectorAll('.pls-conf-btn').forEach(other => {
        const val = parseInt(other.getAttribute('data-conf') || '0', 10);
        other.className = 'btn btn-sm pls-conf-btn ' + (val === selectedConfidenceRating ? 'btn-primary' : 'btn-outline');
      });
    };
  });

  const submitRefBtn = document.getElementById('plsSubmitReflectionBtn');
  const noteInput = document.getElementById('plsReflectionNoteInput') as HTMLTextAreaElement | null;
  if (submitRefBtn && noteInput) {
    submitRefBtn.onclick = async () => {
      const rawNote = noteInput.value || '';
      if (!richTextToPlainText(rawNote)) {
        ctx.showToast('Write a quick reflection note before submitting.');
        return;
      }
      const noteText = sanitizeRichTextHtml(rawNote);
      await ctx.onSubmitPlayerReflection({
        player: matchedPlayer,
        session: currentSession,
        confidence: selectedConfidenceRating,
        note: noteText
      });
      noteInput.value = '';
      renderPlayerLearningSuiteModal(ctx);
    };
  }
}

export function openPlayerLearningSuiteModal(
  ctx: PlayerLearningSuiteContext,
  initialSession?: SessionRecord | null,
  initialTab: LearningSuiteSubtab = 'session'
): void {
  const modal = document.getElementById('playerLearningSuiteModal');
  if (!modal) return;
  activeSuiteSubtab = initialTab;
  if (initialSession && initialSession.id) {
    selectedSuiteSessionId = initialSession.id;
  }
  renderPlayerLearningSuiteModal(ctx);
  modal.classList.add('open');

  const closeBtn = document.getElementById('closePlayerLearningSuiteBtn');
  const doneBtn = document.getElementById('donePlayerLearningSuiteBtn');
  const guideBtn = document.getElementById('openRoleIntroFromPlsBtn');
  if (closeBtn) closeBtn.onclick = closePlayerLearningSuiteModal;
  if (doneBtn) doneBtn.onclick = closePlayerLearningSuiteModal;
  if (guideBtn) {
    guideBtn.onclick = () => {
      if (typeof ctx.onOpenRoleGuide === 'function') ctx.onOpenRoleGuide();
    };
  }
}
