import type { PlayerRecord } from '../../shared/contracts.ts';
import {
  getFitnessStatusLabel,
  getPlayerReviewReadiness,
  isTrainOnlyPlayer,
  isTrainOnlyPositionToken
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerShortName, validateAndFormatDob } from '../../shared/utils/text.ts';
import { getPlayerAttendanceStats } from './playerAttendance.ts';

export type RosterSortKey = 'name' | 'jersey' | 'position' | 'school' | 'dob' | 'grade';

export interface RosterRowRenderEntry {
  player: PlayerRecord & Record<string, any>;
  idx: number;
  readiness: ReturnType<typeof getPlayerReviewReadiness>;
  colKey: string;
}

export function renderMasterRosterTableHtml(params: {
  rows: RosterRowRenderEntry[];
  sortBy: RosterSortKey;
  sortDir: 'asc' | 'desc';
  isPlayerRole: boolean;
  isTeamManager?: boolean;
  canDeleteMasterPlayers: boolean;
}): string {
  const { rows, sortBy, sortDir, isPlayerRole, isTeamManager = false, canDeleteMasterPlayers } = params;

  const arrow = (key: RosterSortKey) => {
    if (sortBy !== key) return '';
    return sortDir === 'desc' ? ' &darr;' : ' &uarr;';
  };

  const headerHtml =
    '<div class="roster-bar-header">' +
      '<div class="roster-hdr-name-wrap">' +
        '<button type="button" class="roster-sort-hdr-btn' + (sortBy === 'name' ? ' active' : '') + '" data-sort-by="name">Name' + arrow('name') + '</button>' +
        '<button type="button" class="roster-sort-hdr-btn roster-sort-jersey-btn' + (sortBy === 'jersey' ? ' active' : '') + '" data-sort-by="jersey" title="Sort by Jersey #">#' + arrow('jersey') + '</button>' +
      '</div>' +
      '<div><button type="button" class="roster-sort-hdr-btn' + (sortBy === 'position' ? ' active' : '') + '" data-sort-by="position">Position' + arrow('position') + '</button></div>' +
      '<div><button type="button" class="roster-sort-hdr-btn' + (sortBy === 'school' ? ' active' : '') + '" data-sort-by="school">School' + arrow('school') + '</button></div>' +
      '<div><button type="button" class="roster-sort-hdr-btn' + (sortBy === 'grade' ? ' active' : '') + '" data-sort-by="grade">Grade' + arrow('grade') + '</button></div>' +
      '<div><button type="button" class="roster-sort-hdr-btn' + (sortBy === 'dob' ? ' active' : '') + '" data-sort-by="dob">Date of Birth' + arrow('dob') + '</button></div>' +
      '<div style="text-align:right;">Reviews &amp; Actions</div>' +
    '</div>';

  const rowsHtml =
    rows.length === 0
      ? '<div class="roster-empty-state">No roster players match your current filter.</div>'
      : rows
          .map(({ player, idx, readiness }) => {
            const footShort = player.preferredFoot
              ? player.preferredFoot === 'Two-Footed'
                ? '2F'
                : player.preferredFoot.charAt(0) + 'F'
              : '';
            const fitStatus = player.fitnessStatus || 'fit';
            const dobInfo = player.dob ? validateAndFormatDob(player.dob) : { valid: true, formatted: '' };
            const dobDisplay = dobInfo.valid && dobInfo.formatted ? dobInfo.formatted : player.dob || '—';
            const rawPositions = Array.isArray(player.positions) ? player.positions : [];
            const isTrainOnly = isTrainOnlyPlayer(player);
            const cleanPositions = rawPositions.filter(p => !isTrainOnlyPositionToken(p));
            const primaryPos = cleanPositions[0] || '';
            const secondaryPos = cleanPositions.slice(1);
            const posLabel = primaryPos || (isTrainOnly ? 'Train Only' : 'Unassigned');
            const posTooltip = primaryPos
              ? 'Primary: ' + primaryPos + (secondaryPos.length ? ' • Secondary: ' + secondaryPos.join(', ') : '') + ' — Secondary positions in profile'
              : 'Select primary position (secondary positions in profile)';
            const shortName = formatPlayerShortName(player.name);
            const attStats = getPlayerAttendanceStats(player);

            return (
              '<div class="roster-bar-row" data-player-idx="' + idx + '" role="button" tabindex="0">' +
                '<div class="roster-bar-cell roster-bar-cell-name">' +
                  '<div class="roster-name-inline">' +
                    '<button type="button" class="jersey-num-pill edit-roster-jersey-btn' + (player.jerseyNumber ? '' : ' unassigned') + '" data-idx="' + idx + '" title="Edit Jersey # &amp; Profile">' +
                      (player.jerseyNumber ? '#' + escapeHtml(player.jerseyNumber) : '+#') +
                    '</button>' +
                    '<button type="button" class="open-player-att-profile-btn roster-player-name-btn" data-idx="' + idx + '" title="' + escapeHtml(player.name) + ' — Open 360° Player Profile &amp; IDP">' +
                      '<span class="roster-desktop-full-name">' + escapeHtml(player.name) + '</span>' +
                      '<span class="roster-mobile-short-name">' + escapeHtml(shortName) + '</span>' +
                    '</button>' +
                    (footShort
                      ? '<span class="roster-foot-chip" title="Preferred Foot: ' + escapeHtml(player.preferredFoot) + '">' + escapeHtml(footShort) + '</span>'
                      : '') +
                    (fitStatus !== 'fit'
                      ? '<span class="fitness-pill fitness-' + fitStatus + '" title="' + escapeHtml(player.fitnessNote || getFitnessStatusLabel(fitStatus)) + '">' + escapeHtml(getFitnessStatusLabel(fitStatus)) + '</span>'
                      : '') +
                    (attStats.currentStreak >= 2
                      ? '<span class="attendance-streak-pill" title="' + attStats.currentStreak + ' consecutive trainings/matches attended (' + attStats.rate + '% overall)">' + attStats.currentStreak + ' streak</span>'
                      : '') +
                  '</div>' +
                '</div>' +
                '<div class="roster-bar-cell roster-bar-cell-pos">' +
                  '<div class="roster-pos-inline">' +
                    (!isPlayerRole
                      ? '<button type="button" class="pos-dd-inline-btn edit-roster-pos-btn' +
                          (!primaryPos ? ' is-empty' : '') +
                          '" data-idx="' + idx + '" aria-haspopup="dialog" aria-expanded="false" title="' + escapeHtml(posTooltip) + '">' +
                          '<span class="pos-dd-inline-label">' + escapeHtml(posLabel) + '</span>' +
                          '<svg class="pos-dd-chevron" viewBox="0 0 16 16" width="13" height="13" fill="none" aria-hidden="true">' +
                            '<path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
                          '</svg>' +
                        '</button>'
                      : '<span class="pos-pill" title="' + escapeHtml(posTooltip) + '">' + escapeHtml(posLabel) + '</span>') +
                    (isTrainOnly
                      ? '<span class="badge badge-amber roster-train-only-pill">TRAIN ONLY</span>'
                      : '') +
                  '</div>' +
                '</div>' +
                '<div class="roster-bar-cell roster-bar-cell-school" title="' + escapeHtml(player.school || '') + '">' +
                  '<span class="roster-field-val ' + (player.school ? '' : 'is-empty') + '">' + escapeHtml(player.school || '—') + '</span>' +
                '</div>' +
                '<div class="roster-bar-cell roster-bar-cell-grade">' +
                  '<span class="roster-field-val ' + (player.grade ? 'is-strong' : 'is-empty') + '">' + escapeHtml(player.grade || '—') + '</span>' +
                '</div>' +
                '<div class="roster-bar-cell roster-bar-cell-dob">' +
                  '<span class="roster-field-val ' + (player.dob ? '' : 'is-empty') + '">' + escapeHtml(dobDisplay) + '</span>' +
                '</div>' +
                '<div class="roster-bar-cell roster-bar-cell-actions">' +
                  (readiness.belowStandardCount > 0
                    ? '<span class="rating-pill-chip rating-pill-below_standard" title="' + readiness.belowStandardCount + ' criterion rated Below Standard in latest review">' + readiness.belowStandardCount + ' Below</span>'
                    : '') +
                  '<button type="button" class="roster-review-pill ' + readiness.pillClass + ' open-player-review-badge-btn" data-idx="' + idx + '" title="' + (isTeamManager ? 'View 360° Evaluation Windows (Read-Only)' : 'Open 360° Evaluation Windows') + '">' +
                    (readiness.completedCount > 0 ? '&#10003; ' : isTeamManager ? '' : '&#9998; ') + escapeHtml(readiness.label) +
                  '</button>' +
                  (canDeleteMasterPlayers
                    ? '<button type="button" class="btn btn-danger btn-sm remove-roster-player-btn" data-idx="' + idx + '" title="Remove player from Master Roster" style="padding:2px 7px;">&times;</button>'
                    : '') +
                '</div>' +
              '</div>'
            );
          })
          .join('');

  return '<div class="roster-horizontal-scroll"><div class="roster-horizontal-table">' + headerHtml + rowsHtml + '</div></div>';
}
