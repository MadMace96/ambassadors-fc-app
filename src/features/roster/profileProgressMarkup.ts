import { EVAL_WINDOW_META } from '../../shared/constants.ts';
import type { PlayerRecord } from '../../shared/contracts.ts';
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
  normalizeRubricScore,
  readRubricCellFromGroup,
  resolveRubricRoleFromPositions
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerShortName, validateAndFormatDob } from '../../shared/utils/text.ts';
import { renderRichTextDisplayHtml } from '../session-builder/bulletEditor.ts';
import type { PlayerLearningSuiteContext } from './playerLearningSuite.ts';
import { feedbackItemDomId, renderSeasonGoalsCardHtml } from './profileProgressDropdowns.ts';

export function isWindowGatedForViewer(doc: any, viewerRole: string): boolean {
  if (viewerRole !== 'Player') return false;
  if (!doc || typeof doc !== 'object') return false;
  const isMatchday = doc.stream === 'matchday';
  const gateState = doc.scoreGateState || (isMatchday ? 'draft_gated' : 'released_to_player');
  return isMatchday && gateState === 'draft_gated';
}

export function renderNumericRubricBadge(rating: unknown): string {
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
    '" style="font-variant-numeric:tabular-nums;" title="' +
    escapeHtml(getRubricTierLabel(tier)) +
    '">' +
    (num !== null ? num + '/9 · ' : '') +
    tierShort +
    '</span>'
  );
}

export function renderMyProgressViewHtml(
  player: PlayerRecord | null,
  rosterPlayers: PlayerRecord[],
  ctx: PlayerLearningSuiteContext,
  activeSuiteEvalWindow: 'session_1' | 'session_2' | 'session_3'
): string {
  const isPlayerViewer = ctx.currentUserRole === 'Player';
  const personalGoals = Array.isArray(ctx.personalGoals) ? ctx.personalGoals : [];
  if (!player) {
    if (isPlayerViewer) {
      const accountLabel = String(
        (ctx.currentUser && (ctx.currentUser.displayName || ctx.currentUser.email)) || 'Player'
      ).trim();
      return (
        '<div style="display:flex;flex-direction:column;gap:14px;">' +
          '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;padding:14px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center;">' +
            '<div>' +
              '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:7px;">' +
                '<strong style="font-size:1.02rem;color:#0A2647;">' + escapeHtml(accountLabel) + '</strong>' +
                '<span class="badge badge-navy">Player</span>' +
              '</div>' +
              '<div style="font-size:0.76rem;color:#64748b;margin-top:4px;">' +
                'Your account is not linked to a player card on <strong>' + escapeHtml(ctx.activeTeamName || 'this team') + '</strong> yet. Coach 1–9 scorecards and feedback will appear here once linked.' +
              '</div>' +
            '</div>' +
          '</div>' +
          renderSeasonGoalsCardHtml(personalGoals, true) +
        '</div>'
      );
    }
    return (
      '<div style="background:#f8fafc;border:1px dashed #cbd5e1;border-radius:12px;padding:24px;text-align:center;color:#64748b;font-size:0.84rem;">' +
        'No roster players have been added for <strong>' + escapeHtml(ctx.activeTeamName || 'this team') + '</strong> yet.' +
      '</div>'
    );
  }

  const canSelectOtherPlayers = !isPlayerViewer;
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
      (rosterPlayers.length > 1 && canSelectOtherPlayers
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
            ? '<button type="button" id="plsOpenOwnProfileBtn" class="btn ' +
              (isPlayerViewer ? 'btn-outline' : 'btn-primary') +
              ' btn-sm">' +
              (isPlayerViewer ? 'Film &amp; Attendance' : 'Open Full Player Profile') +
              '</button>'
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
        renderSeasonGoalsCardHtml(goals, isPlayerViewer) +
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
        '<strong style="font-size:0.86rem;color:#0A2647;display:block;margin-bottom:8px;">' +
          (ctx.currentUserRole === 'Player' ? 'Recent Coaching Feedback &amp; My Reflections' : 'Recent Coaching Feedback &amp; Reflections') +
          ' (' + feedbackLogs.length + ')</strong>' +
        (feedbackLogs.length === 0
          ? '<div style="font-size:0.78rem;color:#64748b;">No coaching notes or reflections logged yet.</div>'
          : '<div class="profile-pane-list">' +
            feedbackLogs
              .slice(0, 8)
              .map(
                (fb, idx) =>
                  '<button type="button" class="profile-pane-item profile-pane-item-btn" data-fb-dom-id="' + escapeHtml(feedbackItemDomId(fb, idx)) + '" data-fb-id="' + escapeHtml(String(fb.id || '')) + '">' +
                    '<div class="profile-pane-item-meta">' +
                      '<span class="badge ' +
                      (fb.category === 'Player Reflection' ? 'badge-amber' : fb.category === 'Game Evaluation' ? 'badge-emerald' : 'badge-navy') +
                      '">' + escapeHtml(fb.category || 'Note') + '</span>' +
                      '<span class="profile-pane-item-date">' + escapeHtml(fb.date || '') + ' • ' + escapeHtml(fb.author || 'Coach') + '</span>' +
                      '<span class="profile-pane-item-open" aria-hidden="true">View &rarr;</span>' +
                    '</div>' +
                    '<div class="profile-pane-item-note">' + renderRichTextDisplayHtml(fb.note || '') + '</div>' +
                  '</button>'
              )
              .join('') +
            '</div>') +
      '</div>' +
    '</div>'
  );
}
