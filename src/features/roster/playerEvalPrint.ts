import { DEFAULT_CLUB_BRANDING, EVAL_WINDOW_META, RUBRIC_MATRIX } from '../../shared/constants.ts';
import type { PublishNotificationInput } from '../../shared/contracts.ts';
import { notifyTargetedPlayer } from '../governance/notificationFilter.ts';
import {
  computeEvaluationAverage,
  countEvaluationNotObservedFields,
  countEvaluationRatedFields,
  createBlankEvaluationWindow,
  formatRubricRatingLabel,
  getFitnessStatusLabel,
  getRubricRoleLabel,
  getRubricSectionsForRole,
  getRubricTierKey,
  isNotObservedRating,
  normalizeRubricScore,
  resolveRubricRoleFromPositions
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';
import { renderRichTextDisplayHtml } from '../session-builder/bulletEditor.ts';
import type { AttendanceStatsSummary } from './playerAttendance.ts';

export function ratingLabel(r: unknown): string {
  return formatRubricRatingLabel(r);
}

export function ratingRank(r: unknown): number {
  return normalizeRubricScore(r) || 0;
}

export interface EvalWorkspaceRenderContext {
  player: Record<string, any>;
  activeEvalWindowTab: string;
  activeTeamName: string;
  currentUser: Record<string, any> | null;
  currentUserRole?: string;
  seasonsRegistry: Record<string, any> | null;
  archivedSeasonSnapshots: Record<string, any>;
  permanentPlayersRegistry: Record<string, any>;
  computeDefaultSeasonCode: () => string;
  ensurePlayerIdentityId: (p: Record<string, any>) => string;
  persistCurrentTeamState: (opts?: Record<string, any>) => unknown;
  refreshModalHeader: () => void;
  renderEvalWorkspace: () => void;
  populateVeoSkillSuggestions: () => void;
  showToast: (msg: string) => void;
  userAccessRegistry?: Record<string, any>;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
}

export function renderPlayerEvalWorkspaceBody(ctx: EvalWorkspaceRenderContext): void {
  const {
    player, activeEvalWindowTab, activeTeamName, currentUser, currentUserRole = '', seasonsRegistry,
    archivedSeasonSnapshots, permanentPlayersRegistry, computeDefaultSeasonCode, ensurePlayerIdentityId,
    persistCurrentTeamState, refreshModalHeader, renderEvalWorkspace, populateVeoSkillSuggestions, showToast,
    userAccessRegistry, publishActivityNotification
  } = ctx;

  const isPlayerViewOnly = currentUserRole === 'Player';
  const isEvalReadOnly = isPlayerViewOnly || currentUserRole === 'Team Manager';

  const bodyEl = document.getElementById('playerEvalWorkspaceBody');
  document.querySelectorAll('#playerEvalWindowTabs .eval-window-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-eval-window') === activeEvalWindowTab);
  });
  if (!bodyEl) return;

  if (activeEvalWindowTab === 'multiyear') {
    const pid = ensurePlayerIdentityId(player);
    const permRec = permanentPlayersRegistry[pid];
    const historyEntries: Array<Record<string, any>> = [];
    const seenKeys = new Set<string>();

    const activeSeasonId = (seasonsRegistry && seasonsRegistry.activeSeasonId) || computeDefaultSeasonCode();
    seenKeys.add(activeSeasonId + '::' + (activeTeamName || ''));
    historyEntries.push({
      seasonId: activeSeasonId,
      teamName: activeTeamName || 'Current Team',
      jerseyNumber: player.jerseyNumber || '',
      rubricRole: player.rubricRole || resolveRubricRoleFromPositions(player.positions),
      superpowers: player.superpowers || '',
      nextLevelFocus: player.nextLevelFocus || '',
      evaluations: player.evaluations || {},
      isCurrent: true
    });

    if (permRec && Array.isArray(permRec.teamHistory)) {
      permRec.teamHistory.forEach((h: Record<string, any>) => {
        if (!h || !h.seasonId) return;
        const k = h.seasonId + '::' + (h.teamName || '');
        if (seenKeys.has(k)) return;
        seenKeys.add(k);
        historyEntries.push({
          seasonId: h.seasonId,
          teamName: h.teamName || 'Club Squad',
          jerseyNumber: h.jerseyNumber || '',
          rubricRole: h.rubricRole || '',
          superpowers: h.superpowers || '',
          nextLevelFocus: h.nextLevelFocus || '',
          evaluations: h.evaluations || {},
          isCurrent: false
        });
      });
    }

    Object.keys(archivedSeasonSnapshots || {}).forEach(sKey => {
      const snapSeason = archivedSeasonSnapshots[sKey];
      if (!snapSeason || !snapSeason.teams) return;
      Object.keys(snapSeason.teams).forEach(tName => {
        const tData = snapSeason.teams[tName];
        const archivedPl = (Array.isArray(tData && tData.roster) ? tData.roster : []).find(
          (ap: Record<string, any>) =>
            ap &&
            ((ap.playerIdentityId && ap.playerIdentityId === pid) ||
              String(ap.name || '').trim().toLowerCase() === String(player.name || '').trim().toLowerCase())
        );
        if (archivedPl) {
          const k = sKey + '::' + tName;
          if (!seenKeys.has(k)) {
            seenKeys.add(k);
            historyEntries.push({
              seasonId: sKey,
              teamName: tName,
              jerseyNumber: archivedPl.jerseyNumber || '',
              rubricRole: archivedPl.rubricRole || '',
              superpowers: archivedPl.superpowers || '',
              nextLevelFocus: archivedPl.nextLevelFocus || '',
              evaluations: archivedPl.evaluations || {},
              isCurrent: false
            });
          }
        }
      });
    });

    historyEntries.sort((a, b) => String(b.seasonId || '').localeCompare(String(a.seasonId || '')));

    bodyEl.innerHTML =
      '<div style="font-size:0.74rem;font-weight:800;color:#0A2647;background:#eff6ff;border:1px solid #bfdbfe;border-radius:9px;padding:7px 11px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;">' +
        '<span>Permanent Player ID: <code style="font-size:0.7rem;">' + escapeHtml(pid) + '</code></span>' +
        '<span>' + historyEntries.length + ' Season Record' + (historyEntries.length === 1 ? '' : 's') + ' Tracked</span>' +
      '</div>' +
      historyEntries
        .map(entry => {
          const winSummaries = EVAL_WINDOW_META.map(w => {
            const doc = entry.evaluations && entry.evaluations[w.id];
            if (!doc || (countEvaluationRatedFields(doc) === 0 && countEvaluationNotObservedFields(doc) === 0)) {
              return (
                '<div style="background:#f8fafc;border:1px dashed #cbd5e1;border-radius:8px;padding:7px;"><div style="font-size:0.7rem;font-weight:800;color:#64748b;">' +
                escapeHtml(w.label) +
                '</div><div style="font-size:0.72rem;color:#94a3b8;">Unrated</div></div>'
              );
            }
            const role = doc.rubricRole || entry.rubricRole || 'CM';
            const secs = getRubricSectionsForRole(role);
            let exc = 0;
            let std = 0;
            let bel = 0;
            let naCnt = 0;
            const weakTags: string[] = [];
            secs.forEach(s => {
              const g = doc[s.sectionKey] || {};
              s.fields.forEach(f => {
                const r = g[f.key] && g[f.key].rating;
                const tier = getRubricTierKey(r);
                if (tier === 'exceeding') exc++;
                else if (tier === 'standard') std++;
                else if (tier === 'not_observed') naCnt++;
                else if (tier === 'below_standard') {
                  bel++;
                  const num = normalizeRubricScore(r);
                  weakTags.push(f.label + (num ? ' (' + num + ')' : ''));
                }
              });
            });
            const avgInfo = computeEvaluationAverage(doc);
            const streamLbl = doc.stream === 'matchday' ? 'Matchday' : 'Training';
            return (
              '<div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:8px;padding:7px;">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:4px;">' +
                  '<strong style="font-size:0.72rem;color:#0A2647;">' + escapeHtml(w.label) + ' · ' + escapeHtml(streamLbl) + '</strong>' +
                  '<span class="badge ' + (doc.status === 'completed' ? 'badge-emerald' : 'badge-amber') + '" style="font-size:0.6rem;font-variant-numeric:tabular-nums;">' +
                    escapeHtml(role) + (avgInfo ? ' · ' + avgInfo.avg.toFixed(1) + '/9' : '') +
                  '</span>' +
                '</div>' +
                '<div style="font-size:0.7rem;color:#334155;">' +
                  '<span style="color:#059669;font-weight:800;">' + exc + ' Exceed</span> &bull; ' +
                  '<span style="color:#1e4e8c;font-weight:800;">' + std + ' Std</span> &bull; ' +
                  '<span style="color:#dc2626;font-weight:800;">' + bel + ' Focus</span>' +
                  (naCnt > 0 ? ' &bull; <span style="color:#64748b;font-weight:800;">' + naCnt + ' N/A</span>' : '') +
                '</div>' +
                (weakTags.length ? '<div style="font-size:0.66rem;color:#991b1b;margin-top:3px;">Work on: ' + escapeHtml(weakTags.slice(0, 3).join(', ')) + '</div>' : '') +
              '</div>'
            );
          }).join('');

          return (
            '<div class="eval-phase-card">' +
              '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">' +
                '<div>' +
                  '<span class="badge ' + (entry.isCurrent ? 'badge-emerald' : 'badge-navy') + '">' +
                    escapeHtml(entry.seasonId) + (entry.isCurrent ? ' • Current' : ' • Archived') +
                  '</span> ' +
                  '<strong style="font-size:0.86rem;color:#0A2647;margin-left:4px;">' +
                    escapeHtml(entry.teamName) + (entry.jerseyNumber ? ' #' + escapeHtml(entry.jerseyNumber) : '') +
                  '</strong>' +
                '</div>' +
              '</div>' +
              '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;">' + winSummaries + '</div>' +
              (entry.superpowers || entry.nextLevelFocus
                ? '<div style="margin-top:6px;font-size:0.73rem;color:#334155;background:#f8fafc;border-radius:7px;padding:6px 8px;">' +
                    (entry.superpowers ? '<div><strong>Strengths:</strong> ' + renderRichTextDisplayHtml(entry.superpowers) + '</div>' : '') +
                    (entry.nextLevelFocus ? '<div><strong>Focus:</strong> ' + renderRichTextDisplayHtml(entry.nextLevelFocus) + '</div>' : '') +
                  '</div>'
                : '') +
            '</div>'
          );
        })
        .join('');
    return;
  }

  if (activeEvalWindowTab === 'compare') {
    const activeCompareRole = player.rubricRole || resolveRubricRoleFromPositions(player.positions);
    const compareSections = getRubricSectionsForRole(activeCompareRole);
    const docs: Record<string, any> = {
      session_1: createBlankEvaluationWindow('session_1', activeCompareRole, player.evaluations && player.evaluations.session_1),
      session_2: createBlankEvaluationWindow('session_2', activeCompareRole, player.evaluations && player.evaluations.session_2),
      session_3: createBlankEvaluationWindow('session_3', activeCompareRole, player.evaluations && player.evaluations.session_3)
    };
    const rowsHtml: string[] = [];
    compareSections.forEach(sec => {
      rowsHtml.push('<tr class="eval-phase-divider"><td colspan="5">' + escapeHtml(sec.title) + '</td></tr>');
      sec.fields.forEach(f => {
        const r1 = docs.session_1[sec.sectionKey][f.key].rating;
        const r2 = docs.session_2[sec.sectionKey][f.key].rating;
        const r3 = docs.session_3[sec.sectionKey][f.key].rating;
        const critText =
          docs.session_3[sec.sectionKey][f.key].criterion ||
          docs.session_2[sec.sectionKey][f.key].criterion ||
          docs.session_1[sec.sectionKey][f.key].criterion;
        const ratedSeq = [r1, r2, r3].map(ratingRank).filter(v => v > 0);
        let deltaBadge = '<span style="font-size:0.7rem;color:#94a3b8;font-weight:700;">—</span>';
        if (ratedSeq.length >= 2) {
          const diff = ratedSeq[ratedSeq.length - 1] - ratedSeq[0];
          if (diff > 0) deltaBadge = '<span class="badge badge-emerald" style="font-variant-numeric:tabular-nums;">&#9650; +' + diff + '</span>';
          else if (diff < 0) deltaBadge = '<span class="badge badge-red" style="font-variant-numeric:tabular-nums;">&#9660; ' + diff + '</span>';
          else deltaBadge = '<span class="badge badge-navy" style="font-variant-numeric:tabular-nums;">&#9679; Steady (' + ratedSeq[0] + '/9)</span>';
        } else if (ratedSeq.length === 1) {
          deltaBadge = '<span style="font-size:0.7rem;color:#64748b;font-weight:700;font-variant-numeric:tabular-nums;">Baseline (' + ratedSeq[0] + '/9)</span>';
        }
        const pill = (r: unknown) => {
          if (isNotObservedRating(r)) {
            return '<span class="rating-pill-chip rating-pill-not_observed">N/A (Not Obs.)</span>';
          }
          const tier = getRubricTierKey(r);
          const s = normalizeRubricScore(r);
          const shortTxt = s !== null ? s + '/9 · ' + (tier === 'below_standard' ? 'Below' : tier === 'standard' ? 'Std' : 'Exceed') : 'Unrated';
          return '<span class="rating-pill-chip rating-pill-' + tier + '" style="font-variant-numeric:tabular-nums;">' + escapeHtml(shortTxt) + '</span>';
        };
        rowsHtml.push(
          '<tr>' +
            '<td><div style="font-weight:800;color:#0A2647;">' + escapeHtml(f.label) + '</div>' + (critText && !f.label.includes(critText) ? '<div style="font-size:0.68rem;color:#64748b;">' + escapeHtml(critText) + '</div>' : '') + '</td>' +
            '<td>' + pill(r1) + '</td>' +
            '<td>' + pill(r2) + '</td>' +
            '<td>' + pill(r3) + '</td>' +
            '<td>' + deltaBadge + '</td>' +
          '</tr>'
        );
      });
    });
    const avg1 = computeEvaluationAverage(docs.session_1);
    const avg2 = computeEvaluationAverage(docs.session_2);
    const avg3 = computeEvaluationAverage(docs.session_3);
    const winList = [
      { id: 'S1', doc: docs.session_1, avg: avg1 },
      { id: 'S2', doc: docs.session_2, avg: avg2 },
      { id: 'S3', doc: docs.session_3, avg: avg3 }
    ];
    const trainingAvgs = winList.filter(w => w.doc.stream !== 'matchday' && w.avg).map(w => w.avg!.avg);
    const matchdayAvgs = winList.filter(w => w.doc.stream === 'matchday' && w.avg).map(w => w.avg!.avg);
    const mean = (arr: number[]) => (arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1) : '');
    const avgParts = [
      avg1 ? 'S1: ' + avg1.avg.toFixed(1) + '/9' + (avg1.notObservedCount ? ' (' + avg1.notObservedCount + ' N/A)' : '') : '',
      avg2 ? 'S2: ' + avg2.avg.toFixed(1) + '/9' + (avg2.notObservedCount ? ' (' + avg2.notObservedCount + ' N/A)' : '') : '',
      avg3 ? 'S3: ' + avg3.avg.toFixed(1) + '/9' + (avg3.notObservedCount ? ' (' + avg3.notObservedCount + ' N/A)' : '') : ''
    ].filter(Boolean);
    const colHdr = (label: string, doc: any) => {
      const streamLbl = doc.stream === 'matchday' ? 'Matchday' : 'Training';
      const gatedTag = doc.stream === 'matchday' && doc.scoreGateState === 'draft_gated' ? ' · Gated' : '';
      return escapeHtml(label) + '<div style="font-size:0.62rem;font-weight:700;opacity:0.78;">' + escapeHtml(streamLbl + gatedTag) + '</div>';
    };
    bodyEl.innerHTML =
      '<div style="font-size:0.74rem;font-weight:800;color:#1e4e8c;background:#eff6ff;border:1px solid #bfdbfe;border-radius:9px;padding:8px 11px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;">' +
        '<span>Comparing 1–9 Progression for <strong>' + escapeHtml(getRubricRoleLabel(activeCompareRole)) + '</strong>' +
          (trainingAvgs.length && matchdayAvgs.length
            ? ' · Training Avg ' + mean(trainingAvgs) + '/9 vs Matchday Avg ' + mean(matchdayAvgs) + '/9'
            : '') +
        '</span>' +
        (avgParts.length ? '<span style="font-variant-numeric:tabular-nums;">' + escapeHtml(avgParts.join(' · ')) + '</span>' : '') +
      '</div>' +
      '<div style="overflow-x:auto;">' +
        '<table class="eval-compare-table">' +
          '<thead><tr><th>Rubric Criterion</th><th>' + colHdr('Session 1', docs.session_1) + '</th><th>' + colHdr('Session 2', docs.session_2) + '</th><th>' + colHdr('Session 3', docs.session_3) + '</th><th>Progression</th></tr></thead>' +
          '<tbody>' + rowsHtml.join('') + '</tbody>' +
        '</table>' +
      '</div>';
    return;
  }

  const existingWin = player.evaluations && player.evaluations[activeEvalWindowTab];
  const positionMappedRole = resolveRubricRoleFromPositions(player.positions);
  const draftRole =
    existingWin &&
    existingWin.rubricRole &&
    RUBRIC_MATRIX[existingWin.rubricRole as keyof typeof RUBRIC_MATRIX] &&
    (countEvaluationRatedFields(existingWin) > 0 || countEvaluationNotObservedFields(existingWin) > 0)
      ? existingWin.rubricRole
      : player.rubricRole && RUBRIC_MATRIX[player.rubricRole as keyof typeof RUBRIC_MATRIX]
        ? player.rubricRole
        : positionMappedRole;
  const workingEval: Record<string, any> = createBlankEvaluationWindow(activeEvalWindowTab, draftRole, existingWin);
  const activeStream = workingEval.stream === 'matchday' ? 'matchday' : 'training';
  const activeGate = workingEval.scoreGateState === 'draft_gated' ? 'draft_gated' : 'released_to_player';
  if (isPlayerViewOnly && activeStream === 'matchday' && activeGate === 'draft_gated') {
    bodyEl.innerHTML =
      '<div class="eval-gated-card" style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:18px;text-align:center;">' +
        '<div style="font-size:0.9rem;font-weight:900;color:#92400e;margin-bottom:4px;">Matchday Review Gated — Pending Coach 1-on-1 Release</div>' +
        '<div style="font-size:0.78rem;color:#78350f;max-width:480px;margin:0 auto;line-height:1.45;">' +
          'Matchday rubric ratings and observation notes stay locked while in coach moderation and will appear automatically once your coach releases them after your 1-on-1 feedback meeting.' +
        '</div>' +
      '</div>';
    return;
  }
  const activeRoleSections = getRubricSectionsForRole(workingEval.rubricRole);

  const sectionsHtml = activeRoleSections
    .map(sec => {
      const itemsHtml = sec.fields
        .map(f => {
          const cell = workingEval[sec.sectionKey][f.key];
          const isGk = workingEval.rubricRole === 'GK';
          const headline = isGk || !cell.criterion || f.label.includes(cell.criterion) ? f.label : f.label + ' — ' + cell.criterion;
          const subline = isGk
            ? 'GK Focus: ' + (cell.criterion || '—')
            : workingEval.rubricRole + ' Rubric Specification: ' + (cell.criterion || '—');
          const activeScore = normalizeRubricScore(cell.rating);
          const isNa = isNotObservedRating(cell.rating);
          const tierGroups: Array<{ tier: 'below_standard' | 'standard' | 'exceeding'; label: string; scores: number[] }> = [
            { tier: 'below_standard', label: '1–3 Below', scores: [1, 2, 3] },
            { tier: 'standard', label: '4–6 Std', scores: [4, 5, 6] },
            { tier: 'exceeding', label: '7–9 Exceed', scores: [7, 8, 9] }
          ];
          const buttonsGroupHtml =
            '<div class="eval-rating-tiered-wrap">' +
              tierGroups
                .map(
                  grp =>
                    '<div class="eval-tier-group tier-' + grp.tier + '">' +
                      '<span class="eval-tier-label">' + grp.label + '</span>' +
                      '<div class="eval-tier-nums">' +
                        grp.scores
                          .map(
                            num =>
                              '<button type="button" class="eval-rate-btn eval-rate-num-btn' +
                              (activeScore === num ? ' active-' + grp.tier : '') +
                              '" data-sec="' + sec.sectionKey +
                              '" data-field="' + f.key +
                              '" data-val="' + num +
                              '" title="' + escapeHtml(num + '/9 (' + grp.label + ')') + '">' +
                              num +
                              '</button>'
                          )
                          .join('') +
                      '</div>' +
                    '</div>'
                )
                .join('') +
              '<div class="eval-tier-group tier-not_observed">' +
                '<span class="eval-tier-label">Not Obs.</span>' +
                '<div class="eval-tier-nums">' +
                  '<button type="button" class="eval-rate-btn eval-rate-na-btn' +
                  (isNa ? ' active-not_observed' : '') +
                  '" data-sec="' + sec.sectionKey +
                  '" data-field="' + f.key +
                  '" data-val="not_observed" title="Skill could not be observed — excluded from average">' +
                  'N/A' +
                  '</button>' +
                '</div>' +
              '</div>' +
            '</div>';
          return (
            '<div class="eval-criterion-row">' +
              '<div style="display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:8px;">' +
                '<div style="flex:1;min-width:190px;">' +
                  '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
                    '<span style="font-size:0.84rem;font-weight:900;color:#0A2647;">' + escapeHtml(headline) + '</span>' +
                    (isNa
                      ? '<span class="rating-pill-chip rating-pill-not_observed">N/A (Not Obs.)</span>'
                      : activeScore !== null
                        ? '<span class="rating-pill-chip rating-pill-' + getRubricTierKey(activeScore) + '" style="font-variant-numeric:tabular-nums;">' + activeScore + '/9</span>'
                        : '') +
                  '</div>' +
                  '<div style="font-size:0.72rem;font-weight:700;color:#1e4e8c;">' + escapeHtml(subline) + '</div>' +
                '</div>' +
                buttonsGroupHtml +
              '</div>' +
              '<input type="text" class="input eval-criterion-note-input" data-sec="' +
              sec.sectionKey + '" data-field="' + f.key + '" value="' + escapeHtml(cell.note || '') +
              '" placeholder="' + escapeHtml(isEvalReadOnly ? 'No observation note recorded.' : 'Optional observation note for ' + f.label + '...') +
              '" style="padding:5px 9px;font-size:0.74rem;"' + (isEvalReadOnly ? ' disabled readonly' : '') + '>' +
            '</div>'
          );
        })
        .join('');
      return (
        '<div class="eval-phase-card">' +
          '<div style="font-size:0.76rem;font-weight:900;text-transform:uppercase;letter-spacing:0.04em;color:#0A2647;">' +
            escapeHtml(sec.title) +
          '</div>' +
          itemsHtml +
        '</div>'
      );
    })
    .join('');

  const stampText = workingEval.evaluatedByName
    ? 'Last saved by ' + workingEval.evaluatedByName + (workingEval.evaluatedAt ? ' on ' + workingEval.evaluatedAt : '')
    : isEvalReadOnly
      ? 'Not saved yet — read-only view (coaches manage ratings & observation notes).'
      : 'Not saved yet — click a 1–9 score below and click Save Review Window.';
  const winAvgInfo = computeEvaluationAverage(workingEval);
  const winNaCount = countEvaluationNotObservedFields(workingEval);

  bodyEl.innerHTML =
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:8px;background:#ffffff;border:1px solid #cbd5e1;border-radius:11px;padding:10px 12px;">' +
      '<div>' +
        '<label class="label" for="evalRubricRoleSelect">Rubric Role Matrix</label>' +
        '<select id="evalRubricRoleSelect" class="select" style="font-weight:800;"' + (isEvalReadOnly ? ' disabled' : '') + '>' +
          ['CB', 'FB', 'CM', 'AM', 'ST', 'GK']
            .map(
              r =>
                '<option value="' +
                r +
                '"' +
                (workingEval.rubricRole === r ? ' selected' : '') +
                '>' +
                escapeHtml(getRubricRoleLabel(r)) +
                '</option>'
            )
            .join('') +
        '</select>' +
      '</div>' +
      '<div>' +
        '<label class="label" for="evalWindowStreamSelect">Evaluation Stream</label>' +
        '<select id="evalWindowStreamSelect" class="select" style="font-weight:800;"' + (isEvalReadOnly ? ' disabled' : '') + '>' +
          '<option value="training"' + (activeStream === 'training' ? ' selected' : '') + '>Training Evaluation</option>' +
          '<option value="matchday"' + (activeStream === 'matchday' ? ' selected' : '') + '>Matchday Evaluation</option>' +
        '</select>' +
      '</div>' +
      (!isEvalReadOnly
        ? '<div>' +
            '<label class="label" for="evalScoreGateSelect">Player Score Visibility</label>' +
            '<select id="evalScoreGateSelect" class="select" style="font-weight:800;">' +
              '<option value="draft_gated"' + (activeGate === 'draft_gated' ? ' selected' : '') + '>Gated Draft — Hidden Until 1-on-1 Review</option>' +
              '<option value="released_to_player"' + (activeGate === 'released_to_player' ? ' selected' : '') + '>Released to Player</option>' +
            '</select>' +
          '</div>'
        : '') +
      '<div>' +
        '<label class="label" for="evalSeasonYearInput">Season Year</label>' +
        '<input type="text" id="evalSeasonYearInput" class="input" value="' + escapeHtml(workingEval.seasonYear || '2026-2027') + '" placeholder="2026-2027"' + (isEvalReadOnly ? ' disabled' : '') + '>' +
      '</div>' +
      '<div>' +
        '<label class="label" for="evalWindowStatusSelect">Window Status</label>' +
        '<select id="evalWindowStatusSelect" class="select" style="font-weight:800;"' + (isEvalReadOnly ? ' disabled' : '') + '>' +
          '<option value="draft"' + (workingEval.status === 'draft' ? ' selected' : '') + '>Draft (In Progress)</option>' +
          '<option value="completed"' + (workingEval.status === 'completed' ? ' selected' : '') + '>Completed</option>' +
        '</select>' +
      '</div>' +
      '<div style="display:flex;flex-direction:column;justify-content:center;">' +
        '<span class="label" style="margin-bottom:4px;">Window Average (1–9)</span>' +
        '<span class="rating-pill-chip rating-pill-' + (winAvgInfo ? winAvgInfo.tier : winNaCount > 0 ? 'not_observed' : 'unrated') + '" style="font-size:0.78rem;padding:4px 10px;width:fit-content;font-variant-numeric:tabular-nums;">' +
          (winAvgInfo
            ? 'Avg: ' + winAvgInfo.avg.toFixed(1) + ' / 9 (' + winAvgInfo.count + ' rated' + (winAvgInfo.notObservedCount ? ' · ' + winAvgInfo.notObservedCount + ' N/A' : '') + ')'
            : winNaCount > 0
              ? 'All N/A (' + winNaCount + ' not obs.)'
              : 'No scores yet') +
        '</span>' +
      '</div>' +
    '</div>' +
    (!isEvalReadOnly && activeStream === 'matchday' && activeGate === 'draft_gated'
      ? '<div style="font-size:0.74rem;font-weight:700;color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-radius:9px;padding:7px 11px;">Matchday numeric ratings are currently <strong>Gated</strong> — hidden from Player View until you switch visibility to Released to Player after your 1-on-1 review.</div>'
      : '') +
    sectionsHtml +
    '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;padding-top:4px;">' +
      '<span style="font-size:0.72rem;color:#64748b;font-weight:700;">' + escapeHtml(stampText) + '</span>' +
      (!isEvalReadOnly
        ? '<button type="button" class="btn btn-emerald btn-sm" id="savePlayerEvalWindowBtn">&#10003; Save Review Window</button>'
        : '<span style="font-size:0.72rem;font-weight:700;color:#64748b;">Read-only view</span>') +
    '</div>';

  if (isEvalReadOnly) {
    bodyEl.querySelectorAll<HTMLButtonElement | HTMLInputElement>('.eval-rate-btn, .eval-criterion-note-input').forEach(el => {
      el.disabled = true;
      if ('readOnly' in el) el.readOnly = true;
    });
    return;
  }

  const roleSel = document.getElementById('evalRubricRoleSelect') as HTMLSelectElement | null;
  if (roleSel) {
    roleSel.onchange = () => {
      const nextRole = roleSel.value as keyof typeof RUBRIC_MATRIX;
      const refreshed = createBlankEvaluationWindow(activeEvalWindowTab, nextRole, workingEval);
      Object.assign(workingEval, refreshed);
      player.rubricRole = nextRole;
      if (!player.evaluations) player.evaluations = {};
      player.evaluations[activeEvalWindowTab] = workingEval;
      refreshModalHeader();
      renderEvalWorkspace();
      populateVeoSkillSuggestions();
    };
  }

  const streamSel = document.getElementById('evalWindowStreamSelect') as HTMLSelectElement | null;
  if (streamSel) {
    streamSel.onchange = () => {
      const nextStream = streamSel.value === 'matchday' ? 'matchday' : 'training';
      workingEval.stream = nextStream;
      workingEval.scoreGateState = nextStream === 'matchday' ? 'draft_gated' : 'released_to_player';
      if (!player.evaluations || typeof player.evaluations !== 'object') player.evaluations = {};
      player.evaluations[activeEvalWindowTab] = workingEval;
      renderEvalWorkspace();
    };
  }

  const gateSel = document.getElementById('evalScoreGateSelect') as HTMLSelectElement | null;
  if (gateSel) {
    gateSel.onchange = () => {
      workingEval.scoreGateState = gateSel.value === 'draft_gated' ? 'draft_gated' : 'released_to_player';
      if (!player.evaluations || typeof player.evaluations !== 'object') player.evaluations = {};
      player.evaluations[activeEvalWindowTab] = workingEval;
      renderEvalWorkspace();
    };
  }

  bodyEl.querySelectorAll('.eval-rate-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const sec = btn.getAttribute('data-sec') || '';
      const field = btn.getAttribute('data-field') || '';
      const valAttr = btn.getAttribute('data-val') || '';
      if (valAttr === 'not_observed') {
        const wasNa = isNotObservedRating(workingEval[sec][field].rating);
        workingEval[sec][field].rating = wasNa ? null : 'not_observed';
      } else {
        const parsedScore = parseInt(valAttr, 10);
        if (!Number.isFinite(parsedScore) || parsedScore < 1 || parsedScore > 9) return;
        const curr = normalizeRubricScore(workingEval[sec][field].rating);
        workingEval[sec][field].rating = curr === parsedScore ? null : parsedScore;
      }
      if (!player.evaluations) player.evaluations = {};
      player.evaluations[activeEvalWindowTab] = workingEval;
      renderEvalWorkspace();
    };
  });

  bodyEl.querySelectorAll('.eval-criterion-note-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.oninput = () => {
      const sec = inp.getAttribute('data-sec') || '';
      const field = inp.getAttribute('data-field') || '';
      workingEval[sec][field].note = inp.value;
      if (!player.evaluations || typeof player.evaluations !== 'object') player.evaluations = {};
      player.evaluations[activeEvalWindowTab] = workingEval;
    };
  });

  const yearInpDraft = document.getElementById('evalSeasonYearInput') as HTMLInputElement | null;
  if (yearInpDraft) {
    yearInpDraft.oninput = () => {
      workingEval.seasonYear = yearInpDraft.value;
      if (!player.evaluations || typeof player.evaluations !== 'object') player.evaluations = {};
      player.evaluations[activeEvalWindowTab] = workingEval;
    };
  }
  const statusSelDraft = document.getElementById('evalWindowStatusSelect') as HTMLSelectElement | null;
  if (statusSelDraft) {
    statusSelDraft.onchange = () => {
      workingEval.status = statusSelDraft.value === 'completed' ? 'completed' : 'draft';
      if (!player.evaluations || typeof player.evaluations !== 'object') player.evaluations = {};
      player.evaluations[activeEvalWindowTab] = workingEval;
    };
  }

  const saveEvalBtn = document.getElementById('savePlayerEvalWindowBtn');
  if (saveEvalBtn) {
    saveEvalBtn.onclick = () => {
      const yearInp = document.getElementById('evalSeasonYearInput') as HTMLInputElement | null;
      const statusSel = document.getElementById('evalWindowStatusSelect') as HTMLSelectElement | null;
      const streamEl = document.getElementById('evalWindowStreamSelect') as HTMLSelectElement | null;
      const gateEl = document.getElementById('evalScoreGateSelect') as HTMLSelectElement | null;
      workingEval.seasonYear = (yearInp ? yearInp.value.trim() : '') || '2026-2027';
      workingEval.status = statusSel ? statusSel.value : 'draft';
      workingEval.stream = streamEl && streamEl.value === 'matchday' ? 'matchday' : 'training';
      workingEval.scoreGateState = gateEl && gateEl.value === 'draft_gated' ? 'draft_gated' : 'released_to_player';
      workingEval.evaluatedByName = (currentUser && (currentUser.displayName || (currentUser.email ? String(currentUser.email).split('@')[0] : ''))) || 'Coach';
      workingEval.evaluatedAt = getLocalTodayIso();
      workingEval.updatedAt = Date.now();
      if (!player.evaluations || typeof player.evaluations !== 'object') player.evaluations = {};
      player.evaluations[activeEvalWindowTab] = JSON.parse(JSON.stringify(workingEval));
      player.rubricRole = workingEval.rubricRole; player.updatedAt = workingEval.updatedAt;
      persistCurrentTeamState({ immediate: true });
      refreshModalHeader(); renderEvalWorkspace();
      const winMeta = EVAL_WINDOW_META.find(w => w.id === activeEvalWindowTab);
      if (workingEval.scoreGateState !== 'draft_gated' && (countEvaluationRatedFields(workingEval) > 0 || countEvaluationNotObservedFields(workingEval) > 0)) {
        notifyTargetedPlayer(publishActivityNotification, { kind: 'player_review_added', entityType: 'player', entityId: 'reviews', title: 'New Profile Review Posted: ' + (winMeta ? winMeta.label : 'Evaluation'), teamName: activeTeamName, player, userAccessRegistry });
      }
      showToast('Saved ' + (winMeta ? winMeta.label : 'Review Window') + ' for ' + player.name + '!');
    };
  }
}

export function printPlayerFeedbackHandout(params: {
  player: Record<string, any>;
  stats: AttendanceStatsSummary;
  activeEvalWindowTab: string;
  activeTeamName: string;
  clubBranding: Record<string, any> | null;
}): void {
  const { player, stats, activeEvalWindowTab, activeTeamName, clubBranding } = params;
  const printSheet = document.getElementById('printablePlayerFeedbackSheet');
  if (!printSheet) return;

  const goalsHtml = (player.developmentGoals || []).length
    ? '<ul style="margin:4px 0 0 16px;padding:0;">' +
      player.developmentGoals
        .map(
          (g: Record<string, any>) =>
            '<li style="margin-bottom:2px;font-size:0.78rem;"><strong>' +
            (g.achieved ? '[Achieved ✓]' : '[In Progress]') +
            '</strong> ' +
            escapeHtml(g.text) +
            '</li>'
        )
        .join('') +
      '</ul>'
    : '<div style="font-size:0.78rem;color:#64748b;">No season development goals set yet.</div>';

  const recentNotes = (player.feedbackLog || [])
    .filter((fb: Record<string, any>) => fb?.visibility !== 'private')
    .slice(0, 4);
  const notesHtml = recentNotes.length
    ? recentNotes
        .map(
          (fb: Record<string, any>) =>
            '<div style="border-left:3px solid #0A2647;padding:3px 8px;margin-bottom:5px;background:#f8fafc;">' +
              '<div style="font-size:0.7rem;font-weight:800;color:#1e4e8c;">' +
                escapeHtml(fb.category) + ' • ' + escapeHtml(fb.date) + ' (' + escapeHtml(fb.author || 'Coach') + ')' +
              '</div>' +
              '<div style="font-size:0.78rem;color:#0f172a;margin-top:1px;">' + renderRichTextDisplayHtml(fb.note) + '</div>' +
            '</div>'
        )
        .join('')
    : '<div style="font-size:0.78rem;color:#64748b;">No coaching feedback entries recorded yet.</div>';

  let printWinId = activeEvalWindowTab !== 'compare' ? activeEvalWindowTab : 'session_1';
  const hasPrintFields = (doc: any) =>
    countEvaluationRatedFields(doc) > 0 || countEvaluationNotObservedFields(doc) > 0;
  if (activeEvalWindowTab === 'compare' || !hasPrintFields(player.evaluations && player.evaluations[printWinId])) {
    for (let i = EVAL_WINDOW_META.length - 1; i >= 0; i--) {
      const cand = EVAL_WINDOW_META[i].id;
      if (hasPrintFields(player.evaluations && player.evaluations[cand])) {
        printWinId = cand;
        break;
      }
    }
  }
  const printWinMeta = EVAL_WINDOW_META.find(w => w.id === printWinId) || EVAL_WINDOW_META[0];
  const printEvalDoc: Record<string, any> = createBlankEvaluationWindow(
    printWinId,
    player.rubricRole || resolveRubricRoleFromPositions(player.positions),
    player.evaluations && player.evaluations[printWinId]
  );
  const printSections = getRubricSectionsForRole(printEvalDoc.rubricRole);
  const printAvgInfo = computeEvaluationAverage(printEvalDoc);
  const printStreamLabel = printEvalDoc.stream === 'matchday' ? 'Matchday' : 'Training';
  const printEvalHtml =
    hasPrintFields(printEvalDoc)
      ? '<div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;margin-bottom:10px;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">' +
            '<h4 style="margin:0;color:#0A2647;font-size:0.84rem;">Rubric Review: ' +
              escapeHtml(printWinMeta.label) + ' · ' + escapeHtml(printStreamLabel) + ' (' + escapeHtml(getRubricRoleLabel(printEvalDoc.rubricRole)) + ')' +
            '</h4>' +
            '<span style="font-size:0.7rem;color:#334155;font-weight:800;font-variant-numeric:tabular-nums;">' +
              escapeHtml(printEvalDoc.seasonYear) +
              (printAvgInfo ? ' &bull; Avg: ' + printAvgInfo.avg.toFixed(1) + ' / 9' + (printAvgInfo.notObservedCount ? ' (' + printAvgInfo.notObservedCount + ' N/A)' : '') : '') +
            '</span>' +
          '</div>' +
          '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">' +
            printSections
              .map(
                sec =>
                  '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:6px 8px;">' +
                    '<div style="font-size:0.68rem;font-weight:900;color:#1e4e8c;text-transform:uppercase;margin-bottom:4px;">' +
                      escapeHtml(sec.shortTitle) +
                    '</div>' +
                    sec.fields
                      .map(f => {
                        const cell = printEvalDoc[sec.sectionKey][f.key];
                        return (
                          '<div style="display:flex;justify-content:space-between;gap:4px;font-size:0.72rem;margin-bottom:2px;">' +
                            '<span style="color:#334155;">' + escapeHtml(f.label) + '</span>' +
                            '<strong style="color:#0A2647;font-variant-numeric:tabular-nums;">' + escapeHtml(ratingLabel(cell.rating)) + '</strong>' +
                          '</div>'
                        );
                      })
                      .join('') +
                  '</div>'
              )
              .join('') +
          '</div>' +
        '</div>'
      : '';

  const assignedVeo = (player.veoClips || []).slice(0, 4);
  const veoPrintHtml = assignedVeo.length
    ? '<div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px 10px;margin-top:10px;">' +
        '<h4 style="margin:0 0 6px;color:#0A2647;font-size:0.84rem;">Assigned Veo Film Clips</h4>' +
        assignedVeo
          .map(
            (c: Record<string, any>) =>
              '<div style="font-size:0.74rem;margin-bottom:4px;padding:4px 6px;background:#f8fafc;border-radius:5px;border:1px solid #e2e8f0;">' +
                '<strong>' + escapeHtml(c.title) + '</strong> [' +
                escapeHtml(c.category === 'tactical' ? 'Tactical' : 'Technical') + ' • ' +
                escapeHtml(c.clipType === 'target_benchmark' ? 'Target Benchmark' : 'Current Baseline') + ']' +
                (c.coachingCue ? ' — <em>' + escapeHtml(c.coachingCue) + '</em>' : '') +
                '<div style="font-size:0.68rem;color:#1e4e8c;word-break:break-all;">' + escapeHtml(c.veoUrl) + '</div>' +
              '</div>'
          )
          .join('') +
      '</div>'
    : '';

  const brandCfg: Record<string, any> = Object.assign({}, DEFAULT_CLUB_BRANDING, clubBranding || {});
  const printPrimary = /^#[0-9a-f]{6}$/i.test(brandCfg.primaryColor) ? brandCfg.primaryColor : '#0A2647';
  printSheet.innerHTML =
    '<div style="border-bottom:3px solid ' + printPrimary + ';padding-bottom:8px;margin-bottom:10px;display:flex;justify-content:space-between;align-items:flex-end;">' +
      '<div>' +
        '<div style="font-size:0.68rem;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#1e4e8c;">' +
          escapeHtml(brandCfg.clubName || 'Ambassadors FC') + ' &bull; ' +
          escapeHtml(brandCfg.printMotto || brandCfg.printHeaderMotto || '360° Player Development Feedback Sheet') +
        '</div>' +
        '<h1 style="margin:2px 0 0;font-size:1.35rem;color:' + printPrimary + ';">' +
          (player.jerseyNumber ? '#' + escapeHtml(player.jerseyNumber) + ' ' : '') + escapeHtml(player.name) +
        '</h1>' +
      '</div>' +
      '<div style="text-align:right;font-size:0.76rem;color:#334155;">' +
        '<div><strong>Team:</strong> ' + escapeHtml(activeTeamName || 'AFC') + '</div>' +
        '<div><strong>Date:</strong> ' + escapeHtml(getLocalTodayIso()) + '</div>' +
      '</div>' +
    '</div>' +
    '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin-bottom:10px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;padding:8px;">' +
      '<div><div style="font-size:0.64rem;font-weight:800;color:#64748b;text-transform:uppercase;">Positions</div><div style="font-size:0.8rem;font-weight:800;">' + escapeHtml((player.positions && player.positions.length) ? player.positions.join(', ') : '—') + '</div></div>' +
      '<div><div style="font-size:0.64rem;font-weight:800;color:#64748b;text-transform:uppercase;">Preferred Foot</div><div style="font-size:0.8rem;font-weight:800;">' + escapeHtml(player.preferredFoot || '—') + '</div></div>' +
      (player.school || player.grade
        ? '<div><div style="font-size:0.64rem;font-weight:800;color:#64748b;text-transform:uppercase;">School &amp; Grade</div><div style="font-size:0.8rem;font-weight:800;">' +
          escapeHtml([player.school, player.grade ? 'Grade ' + player.grade : ''].filter(Boolean).join(' • ') || '—') +
          '</div></div>'
        : '') +
      '<div><div style="font-size:0.64rem;font-weight:800;color:#64748b;text-transform:uppercase;">Status</div><div style="font-size:0.8rem;font-weight:800;">' + escapeHtml(getFitnessStatusLabel(player.fitnessStatus || 'fit')) + '</div></div>' +
      '<div><div style="font-size:0.64rem;font-weight:800;color:#64748b;text-transform:uppercase;">Attendance</div><div style="font-size:0.8rem;font-weight:800;">' + (stats.total > 0 ? stats.rate + '% (' + stats.present + '/' + stats.total + ')' : '—') + '</div></div>' +
    '</div>' +
    printEvalHtml +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:10px;">' +
      '<div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;"><h4 style="margin:0 0 4px;color:#065f46;font-size:0.84rem;">Superpowers / Strengths</h4><div style="font-size:0.78rem;">' + renderRichTextDisplayHtml(player.superpowers || '', '—') + '</div></div>' +
      '<div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;"><h4 style="margin:0 0 4px;color:#1e4e8c;font-size:0.84rem;">Next Level Focus</h4><div style="font-size:0.78rem;">' + renderRichTextDisplayHtml(player.nextLevelFocus || '', '—') + '</div></div>' +
    '</div>' +
    '<div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;margin-bottom:10px;">' +
      '<h4 style="margin:0 0 2px;color:#0A2647;font-size:0.84rem;">Season Development Goals</h4>' +
      goalsHtml +
    '</div>' +
    '<div style="border:1px solid #cbd5e1;border-radius:8px;padding:8px;">' +
      '<h4 style="margin:0 0 6px;color:#0A2647;font-size:0.84rem;">Recent Coaching Feedback Notes</h4>' +
      notesHtml +
    '</div>' +
    veoPrintHtml;

  document.body.classList.add('printing-player-profile');
  window.print();
  setTimeout(() => document.body.classList.remove('printing-player-profile'), 500);
}
