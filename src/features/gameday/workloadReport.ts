import { computeTeamEngagementStats, type ClubEngagementStore } from '../../core/engagementTracking.ts';
import type { GameRecord, PlayerRecord, SessionRecord } from '../../shared/contracts.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';
import { computeLiveMatchPlayerMinutes } from './playerMinutes.ts';
import {
  computeTeamSeasonPositionSplits,
  formatPositionSplitsCompact,
  type SeasonPositionSplit
} from './seasonPlayingTimeTracker.ts';

export interface PlayerWorkloadRow {
  playerIdx: number;
  name: string;
  jerseyNumber: string;
  positions: string[];
  sessionsAttended: number;
  sessionsScheduled: number;
  trainingMins: number;
  matchMins: number;
  gamesPlayed: number;
  attendancePct: number;
  totalLoadMins: number;
  sessionsReviewed: number;
  videosWatchedFully: number;
  positionSplits?: SeasonPositionSplit[];
}

export interface TeamWorkloadSummary {
  sessionCount: number;
  gameCount: number;
  avgAttendanceRate: number;
  totalSessionReviews: number;
  totalFullVideoWatches: number;
  players: PlayerWorkloadRow[];
}

export function computeTeamWorkloadSummary(params: {
  rangeDaysOrAll: string | number;
  savedSessions: SessionRecord[];
  savedGames: GameRecord[];
  rosterPlayers: PlayerRecord[];
  clubEngagement?: ClubEngagementStore;
  teamName?: string;
}): TeamWorkloadSummary {
  const { rangeDaysOrAll, savedSessions = [], savedGames = [], rosterPlayers = [], clubEngagement, teamName = '' } = params;
  const todayMs = new Date(getLocalTodayIso() + 'T23:59:59').getTime();
  const daysNum = rangeDaysOrAll === 'all' ? null : parseInt(String(rangeDaysOrAll), 10) || 30;
  const cutoffMs = daysNum ? todayMs - daysNum * 86400000 : 0;
  const inRange = (dateStr?: string) => {
    if (!daysNum) return true;
    if (!dateStr) return false;
    const ts = Date.parse(String(dateStr) + 'T12:00:00');
    return !Number.isNaN(ts) && ts >= cutoffMs && ts <= todayMs;
  };

  const rangeSessions = (Array.isArray(savedSessions) ? savedSessions : []).filter(s => s && inRange(s.date));
  const rangeGames = (Array.isArray(savedGames) ? savedGames : []).filter(g => g && inRange(g.date));

  const playerStats = new Map<
    string,
    {
      playerIdx: number;
      name: string;
      jerseyNumber: string;
      positions: string[];
      sessionsAttended: number;
      sessionsScheduled: number;
      trainingMins: number;
      matchMins: number;
      gamesPlayed: number;
    }
  >();

  const ensureStat = (name: string, meta?: PlayerRecord, playerIdx = -1) => {
    const key = String(name || '').trim().toLowerCase();
    if (!key) return null;
    if (!playerStats.has(key)) {
      playerStats.set(key, {
        playerIdx,
        name: String(name).trim(),
        jerseyNumber: (meta && meta.jerseyNumber) || '',
        positions: meta && Array.isArray(meta.positions) ? [...meta.positions] : [],
        sessionsAttended: 0,
        sessionsScheduled: 0,
        trainingMins: 0,
        matchMins: 0,
        gamesPlayed: 0
      });
    }
    return playerStats.get(key) || null;
  };

  rosterPlayers.forEach((p, idx) => {
    if (p && p.name) ensureStat(p.name, p, idx);
  });

  rangeSessions.forEach(sess => {
    const sessDur = Array.isArray(sess.parts)
      ? sess.parts.reduce((acc, pt) => acc + (Number(pt && pt.duration) || 0), 0)
      : 0;
    const attList = Array.isArray(sess.attendanceSnapshot) ? sess.attendanceSnapshot : [];
    if (attList.length > 0) {
      attList.forEach(a => {
        const key = String((a && a.name) || '').trim().toLowerCase();
        const st = key ? playerStats.get(key) : null;
        if (!st) return;
        st.sessionsScheduled++;
        if (a.status === 'present') {
          st.sessionsAttended++;
          st.trainingMins += sessDur;
        }
      });
    }
  });

  rangeGames.forEach(g => {
    const halfMins = Number(g.halfDurationMins || 25);
    const savedH2Secs = Number(g.halfDurationsSeconds?.[2] || 0);
    const live = computeLiveMatchPlayerMinutes({
      gameLineups: g.lineups || {},
      subLogs: Array.isArray(g.subLogs) ? g.subLogs : [],
      activeHalf: 2,
      matchClockSeconds: savedH2Secs > 0 ? savedH2Secs : halfMins * 60,
      matchClockInitialSeconds: halfMins * 60,
      halfDurationsSeconds: g.halfDurationsSeconds
    });
    live.rows.forEach(row => {
      if (row.seconds <= 0) return;
      const key = String(row.name || '').trim().toLowerCase();
      const st = key ? playerStats.get(key) : null;
      if (st) {
        st.matchMins += Math.max(1, Math.round(row.seconds / 60));
        st.gamesPlayed++;
      }
    });
  });

  const engStats = computeTeamEngagementStats(clubEngagement, teamName, rangeSessions, rosterPlayers);
  const posSplitsByKey = computeTeamSeasonPositionSplits(rangeGames);

  const players: PlayerWorkloadRow[] = Array.from(playerStats.values())
    .map(st => {
      const pKey = String(st.name || '').trim().toLowerCase();
      const eng = engStats.byPlayerKey[pKey] || { sessionsReviewed: 0, videosWatchedFully: 0 };
      return {
        ...st,
        attendancePct: st.sessionsScheduled > 0 ? Math.round((st.sessionsAttended / st.sessionsScheduled) * 100) : 0,
        totalLoadMins: st.trainingMins + st.matchMins,
        sessionsReviewed: eng.sessionsReviewed,
        videosWatchedFully: eng.videosWatchedFully,
        positionSplits: posSplitsByKey.get(pKey) || []
      };
    })
    .sort((a, b) => b.totalLoadMins - a.totalLoadMins || b.sessionsAttended - a.sessionsAttended);

  const totalAttRateSum = players.filter(p => p.sessionsScheduled > 0).reduce((sum, p) => sum + p.attendancePct, 0);
  const attParticipants = players.filter(p => p.sessionsScheduled > 0).length;
  return {
    sessionCount: rangeSessions.length,
    gameCount: rangeGames.length,
    avgAttendanceRate: attParticipants > 0 ? Math.round(totalAttRateSum / attParticipants) : 0,
    totalSessionReviews: engStats.totalSessionReviews,
    totalFullVideoWatches: engStats.totalFullVideoWatches,
    players
  };
}

export function renderWorkloadSummaryModalDom(report: TeamWorkloadSummary, opts?: { showCoachPositionSplits?: boolean }): void {
  const showCoachPositions = Boolean(opts?.showCoachPositionSplits);
  const loadKpiStrip = document.getElementById('loadSummaryKpiStrip');
  const loadTableBox = document.getElementById('loadSummaryTableContainer');
  const avgTotalMins = report.players.length
    ? Math.round(report.players.reduce((s, p) => s + p.totalLoadMins, 0) / report.players.length)
    : 0;

  if (loadKpiStrip) {
    loadKpiStrip.innerHTML =
      '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;"><div style="font-size:0.65rem;font-weight:800;color:#64748b;text-transform:uppercase;">Sessions Logged</div><div style="font-size:1.15rem;font-weight:900;color:#0A2647;">' + report.sessionCount + '</div></div>' +
      '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;"><div style="font-size:0.65rem;font-weight:800;color:#64748b;text-transform:uppercase;">Matches Logged</div><div style="font-size:1.15rem;font-weight:900;color:#0A2647;">' + report.gameCount + '</div></div>' +
      '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;"><div style="font-size:0.65rem;font-weight:800;color:#64748b;text-transform:uppercase;">Avg Attendance</div><div style="font-size:1.15rem;font-weight:900;color:#059669;">' + report.avgAttendanceRate + '%</div></div>' +
      '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;"><div style="font-size:0.65rem;font-weight:800;color:#64748b;text-transform:uppercase;">Avg Player Mins</div><div style="font-size:1.15rem;font-weight:900;color:#1e4e8c;">' + avgTotalMins + ' min</div></div>' +
      '<div style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;"><div style="font-size:0.65rem;font-weight:800;color:#64748b;text-transform:uppercase;">Plan Reviews &amp; Film</div><div style="font-size:1.05rem;font-weight:900;color:#0A2647;">' + report.totalSessionReviews + ' rev • ' + report.totalFullVideoWatches + ' vid</div></div>';
  }

  if (loadTableBox) {
    loadTableBox.innerHTML =
      report.players.length === 0
        ? '<div style="padding:18px;text-align:center;font-size:0.78rem;color:#64748b;">No saved sessions or games with attendance/lineups in this window yet.</div>'
        : '<table class="eval-compare-table" style="margin:0;"><thead><tr><th>Player</th><th>Attended</th><th>Train Mins</th><th>Match Mins</th>' + (showCoachPositions ? '<th>Position Splits</th>' : '') + '<th>Total Mins</th><th>Plan / Film</th></tr></thead><tbody>' +
          report.players
            .map(
              p =>
                '<tr' +
                  (p.playerIdx >= 0
                    ? ' class="roster-att-row-clickable" data-player-idx="' + p.playerIdx + '" role="button" tabindex="0" aria-label="Open ' + escapeHtml(p.name) + ' profile"'
                    : '') +
                '>' +
                  '<td><strong>' + (p.jerseyNumber ? '#' + escapeHtml(p.jerseyNumber) + ' ' : '') + escapeHtml(p.name) + '</strong>' + (p.positions.length ? ' <span class="pos-pill">' + escapeHtml(p.positions[0]) + '</span>' : '') + '</td>' +
                  '<td>' + p.sessionsAttended + '/' + p.sessionsScheduled + ' (' + p.attendancePct + '%)</td>' +
                  '<td>' + p.trainingMins + ' min</td>' +
                  '<td>' + p.matchMins + ' min (' + p.gamesPlayed + 'G)</td>' +
                  (showCoachPositions ? '<td style="font-size:0.72rem;white-space:nowrap;">' + escapeHtml(formatPositionSplitsCompact(p.positionSplits || [])) + '</td>' : '') +
                  '<td><strong>' + p.totalLoadMins + ' min</strong></td>' +
                  '<td style="font-size:0.74rem;">' + p.sessionsReviewed + ' rev • ' + p.videosWatchedFully + ' vid</td>' +
                '</tr>'
            )
            .join('') +
          '</tbody></table>';
  }
}

export function buildWorkloadReportCsv(report: TeamWorkloadSummary, opts?: { includeCoachPositions?: boolean }): string {
  const includePos = Boolean(opts?.includeCoachPositions);
  const rows: Array<Array<string | number>> = [
    ['Player', 'Jersey', 'Positions', 'Sessions Attended', 'Sessions Scheduled', 'Attendance %', 'Training Mins', 'Match Mins', ...(includePos ? ['Position Splits'] : []), 'Total Mins', 'Sessions Reviewed', 'Full Video Watches']
  ];
  report.players.forEach(p => {
    rows.push([
      '"' + String(p.name || '').replace(/"/g, '""') + '"',
      p.jerseyNumber || '',
      '"' + (p.positions || []).join('/') + '"',
      p.sessionsAttended,
      p.sessionsScheduled,
      p.attendancePct,
      p.trainingMins,
      p.matchMins,
      ...(includePos ? ['"' + formatPositionSplitsCompact(p.positionSplits || [], 6).replace(/"/g, '""') + '"'] : []),
      p.totalLoadMins,
      p.sessionsReviewed,
      p.videosWatchedFully
    ]);
  });
  return rows.map(r => r.join(',')).join('\n');
}
