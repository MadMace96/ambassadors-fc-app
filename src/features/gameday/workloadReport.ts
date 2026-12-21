import { computeTeamEngagementStats, type ClubEngagementStore } from '../../core/engagementTracking.ts';
import type { GameRecord, PlayerRecord, SessionRecord } from '../../shared/contracts.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';

export interface PlayerWorkloadRow {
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
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  corners: number;
}

export interface TeamMatchRecordStats {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  cleanSheets: number;
  points: number;
  winPct: number;
}

export interface TeamWorkloadSummary {
  sessionCount: number;
  gameCount: number;
  scoredGameCount: number;
  leagueGameCount: number;
  overallRecord: TeamMatchRecordStats;
  leagueRecord: TeamMatchRecordStats;
  avgAttendanceRate: number;
  totalSessionReviews: number;
  totalFullVideoWatches: number;
  players: PlayerWorkloadRow[];
}

function emptyMatchRecord(): TeamMatchRecordStats {
  return {
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    goalDiff: 0,
    cleanSheets: 0,
    points: 0,
    winPct: 0
  };
}

function isLeagueGame(g: Record<string, any>): boolean {
  const rawType = String(g.matchType || '').trim().toLowerCase();
  if (rawType === 'league') return true;
  if (rawType && rawType !== 'other') return false;
  const meta = [g.competition, g.title, g.opponent, g.location]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  if (!meta) return false;
  if (/\b(friendly|scrimmage|cup|tournament|exhibition)\b/i.test(meta)) return false;
  return /\b(league|n1l|national\s*1|division|conference|regular\s*season)\b/i.test(meta);
}

function isScoredMatch(g: Record<string, any>): boolean {
  const gf = Number(g.goalsFor || 0);
  const ga = Number(g.goalsAgainst || 0);
  if (gf > 0 || ga > 0) return true;
  if (Array.isArray(g.completedHalves) && g.completedHalves.length > 0) return true;
  if (Array.isArray(g.matchStatTags) && g.matchStatTags.length > 0) return true;
  if (Array.isArray(g.subLogs) && g.subLogs.length > 0) return true;
  return false;
}

function accumulateMatchRecord(acc: TeamMatchRecordStats, g: Record<string, any>): void {
  const gf = Math.max(0, Number(g.goalsFor || 0));
  const ga = Math.max(0, Number(g.goalsAgainst || 0));
  acc.played++;
  acc.goalsFor += gf;
  acc.goalsAgainst += ga;
  if (ga === 0) acc.cleanSheets++;
  if (gf > ga) {
    acc.wins++;
    acc.points += 3;
  } else if (gf === ga) {
    acc.draws++;
    acc.points += 1;
  } else {
    acc.losses++;
  }
}

function finalizeMatchRecord(acc: TeamMatchRecordStats): TeamMatchRecordStats {
  acc.goalDiff = acc.goalsFor - acc.goalsAgainst;
  acc.winPct = acc.played > 0 ? Math.round((acc.wins / acc.played) * 100) : 0;
  return acc;
}

function formatGd(gd: number): string {
  return gd > 0 ? '+' + gd : String(gd);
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

  const overallRecord = emptyMatchRecord();
  const leagueRecord = emptyMatchRecord();
  let leagueGameCount = 0;

  rangeGames.forEach(g => {
    const raw = g as Record<string, any>;
    const league = isLeagueGame(raw);
    if (league) leagueGameCount++;
    if (!isScoredMatch(raw)) return;
    accumulateMatchRecord(overallRecord, raw);
    if (league) accumulateMatchRecord(leagueRecord, raw);
  });
  finalizeMatchRecord(overallRecord);
  finalizeMatchRecord(leagueRecord);

  const playerStats = new Map<
    string,
    {
      name: string;
      jerseyNumber: string;
      positions: string[];
      sessionsAttended: number;
      sessionsScheduled: number;
      trainingMins: number;
      matchMins: number;
      gamesPlayed: number;
      goals: number;
      assists: number;
      saves: number;
      shots: number;
      corners: number;
    }
  >();

  const ensureStat = (name: string, meta?: PlayerRecord) => {
    const key = String(name || '').trim().toLowerCase();
    if (!key) return null;
    if (!playerStats.has(key)) {
      playerStats.set(key, {
        name: String(name).trim(),
        jerseyNumber: (meta && meta.jerseyNumber) || '',
        positions: meta && Array.isArray(meta.positions) ? [...meta.positions] : [],
        sessionsAttended: 0,
        sessionsScheduled: 0,
        trainingMins: 0,
        matchMins: 0,
        gamesPlayed: 0,
        goals: 0,
        assists: 0,
        saves: 0,
        shots: 0,
        corners: 0
      });
    }
    return playerStats.get(key) || null;
  };

  rosterPlayers.forEach(p => {
    if (p && p.name) ensureStat(p.name, p);
  });

  rangeSessions.forEach(sess => {
    const sessDur = Array.isArray(sess.parts)
      ? sess.parts.reduce((acc, pt) => acc + (Number(pt && pt.duration) || 0), 0)
      : 0;
    const attList = Array.isArray(sess.attendanceSnapshot) ? sess.attendanceSnapshot : [];
    if (attList.length > 0) {
      attList.forEach(a => {
        const st = ensureStat(a.name);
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
    const gameMinsByName = new Map<string, number>();
    [1, 2].forEach(h => {
      const slots = g.lineups && Array.isArray(g.lineups[h]) ? g.lineups[h] : [];
      const subs = (Array.isArray(g.subLogs) ? g.subLogs : []).filter(sb => sb.half == null || Number(sb.half) === h);
      const hMap = new Map<string, number>();
      slots.forEach(sl => {
        if (sl && sl.playerName) hMap.set(sl.playerName.trim(), halfMins);
      });
      subs.forEach(sb => {
        const minVal = Math.max(1, Math.min(halfMins, parseInt(String(sb.minute || '15').replace(/\D+/g, ''), 10) || 15));
        if (sb.off) hMap.set(sb.off.trim(), Math.min(hMap.get(sb.off.trim()) || halfMins, minVal));
        if (sb.on) hMap.set(sb.on.trim(), (hMap.get(sb.on.trim()) || 0) + Math.max(1, halfMins - minVal));
      });
      hMap.forEach((mins, pName) => {
        gameMinsByName.set(pName, (gameMinsByName.get(pName) || 0) + mins);
      });
    });
    gameMinsByName.forEach((mins, pName) => {
      const st = ensureStat(pName);
      if (st) {
        st.matchMins += mins;
        st.gamesPlayed++;
      }
    });
    if (Array.isArray(g.matchStatTags)) {
      g.matchStatTags.forEach((t: any) => {
        if (!t || !t.category) return;
        const pStat = t.playerName ? ensureStat(t.playerName) : null;
        if (t.category === 'Goal For') {
          if (pStat) pStat.goals++;
          if (t.assistPlayerName) {
            const aStat = ensureStat(t.assistPlayerName);
            if (aStat) aStat.assists++;
          }
        } else if (t.category === 'GK Save' && pStat) {
          pStat.saves++;
        } else if (t.category === 'Shot on Target' && pStat) {
          pStat.shots++;
        } else if (t.category === 'Corner Kick' && pStat) {
          pStat.corners++;
        }
      });
    }
  });

  const engStats = computeTeamEngagementStats(clubEngagement, teamName, rangeSessions, rosterPlayers);

  const players: PlayerWorkloadRow[] = Array.from(playerStats.values())
    .map(st => {
      const pKey = String(st.name || '').trim().toLowerCase();
      const eng = engStats.byPlayerKey[pKey] || { sessionsReviewed: 0, videosWatchedFully: 0 };
      return {
        ...st,
        attendancePct: st.sessionsScheduled > 0 ? Math.round((st.sessionsAttended / st.sessionsScheduled) * 100) : 0,
        totalLoadMins: st.trainingMins + st.matchMins,
        sessionsReviewed: eng.sessionsReviewed,
        videosWatchedFully: eng.videosWatchedFully
      };
    })
    .sort((a, b) => b.totalLoadMins - a.totalLoadMins || b.sessionsAttended - a.sessionsAttended);

  const totalAttRateSum = players.filter(p => p.sessionsScheduled > 0).reduce((sum, p) => sum + p.attendancePct, 0);
  const attParticipants = players.filter(p => p.sessionsScheduled > 0).length;
  return {
    sessionCount: rangeSessions.length,
    gameCount: rangeGames.length,
    scoredGameCount: overallRecord.played,
    leagueGameCount,
    overallRecord,
    leagueRecord,
    avgAttendanceRate: attParticipants > 0 ? Math.round(totalAttRateSum / attParticipants) : 0,
    totalSessionReviews: engStats.totalSessionReviews,
    totalFullVideoWatches: engStats.totalFullVideoWatches,
    players
  };
}

function renderRecordBlockHtml(title: string, badge: string, rec: TeamMatchRecordStats, emptyHint: string): string {
  const gdClass = rec.goalDiff > 0 ? 'is-pos' : rec.goalDiff < 0 ? 'is-neg' : '';
  return (
    '<div class="roster-record-card">' +
      '<div class="roster-record-card-head">' +
        '<span class="roster-record-card-title">' + escapeHtml(title) + '</span>' +
        '<span class="roster-record-badge">' + escapeHtml(badge) + '</span>' +
      '</div>' +
      '<div class="roster-record-metrics">' +
        '<div class="roster-record-stat"><span class="roster-record-lbl">Record (W–D–L)</span><span class="roster-record-val">' + rec.wins + '–' + rec.draws + '–' + rec.losses + '</span></div>' +
        '<div class="roster-record-stat"><span class="roster-record-lbl">GF</span><span class="roster-record-val is-pos">' + rec.goalsFor + '</span></div>' +
        '<div class="roster-record-stat"><span class="roster-record-lbl">GA</span><span class="roster-record-val">' + rec.goalsAgainst + '</span></div>' +
        '<div class="roster-record-stat"><span class="roster-record-lbl">GD</span><span class="roster-record-val ' + gdClass + '">' + formatGd(rec.goalDiff) + '</span></div>' +
        '<div class="roster-record-stat"><span class="roster-record-lbl">Points</span><span class="roster-record-val">' + rec.points + '</span></div>' +
        '<div class="roster-record-stat"><span class="roster-record-lbl">Clean Sheets</span><span class="roster-record-val">' + rec.cleanSheets + '</span></div>' +
      '</div>' +
      (rec.played === 0 ? '<div class="roster-record-empty">' + escapeHtml(emptyHint) + '</div>' : '') +
    '</div>'
  );
}

export function renderWorkloadSummaryModalDom(report: TeamWorkloadSummary): void {
  const recordStrip = document.getElementById('loadSummaryRecordStrip');
  const loadKpiStrip = document.getElementById('loadSummaryKpiStrip');
  const loadTableBox = document.getElementById('loadSummaryTableContainer');
  const avgTotalMins = report.players.length
    ? Math.round(report.players.reduce((s, p) => s + p.totalLoadMins, 0) / report.players.length)
    : 0;

  if (recordStrip) {
    const lr = report.leagueRecord;
    const or = report.overallRecord;
    recordStrip.innerHTML =
      renderRecordBlockHtml(
        'League Record',
        lr.played + (lr.played === 1 ? ' Game' : ' Games'),
        lr,
        report.leagueGameCount > 0
          ? 'League fixtures found — save match scores to populate W–D–L, GF, and GA.'
          : 'No league games tagged in this window yet.'
      ) +
      renderRecordBlockHtml(
        'All Matches Record',
        or.played + (or.played === 1 ? ' Game' : ' Games'),
        or,
        report.gameCount > 0
          ? 'Save scores or end halves in Game Day to track W–D–L, GF, and GA.'
          : 'No completed matches logged in this date range.'
      );
  }

  if (loadKpiStrip) {
    loadKpiStrip.innerHTML =
      '<div class="roster-kpi-card"><div class="roster-kpi-lbl">Sessions Logged</div><div class="roster-kpi-val">' + report.sessionCount + '</div></div>' +
      '<div class="roster-kpi-card"><div class="roster-kpi-lbl">Matches Logged</div><div class="roster-kpi-val">' + report.gameCount + '</div></div>' +
      '<div class="roster-kpi-card"><div class="roster-kpi-lbl">Avg Attendance</div><div class="roster-kpi-val is-emerald">' + report.avgAttendanceRate + '%</div></div>' +
      '<div class="roster-kpi-card"><div class="roster-kpi-lbl">Avg Player Mins</div><div class="roster-kpi-val is-blue">' + avgTotalMins + ' min</div></div>' +
      '<div class="roster-kpi-card"><div class="roster-kpi-lbl">Plan Reviews &amp; Film</div><div class="roster-kpi-val is-sm">' + report.totalSessionReviews + ' rev • ' + report.totalFullVideoWatches + ' vid</div></div>';
  }

  if (loadTableBox) {
    loadTableBox.innerHTML =
      report.players.length === 0
        ? '<div class="roster-record-empty" style="padding:18px;text-align:center;">No saved sessions or games with attendance/lineups in this window yet.</div>'
        : '<table class="eval-compare-table workload-summary-table" style="margin:0;"><thead><tr>' +
            '<th>Player</th>' +
            '<th class="ws-num-col"><span class="ws-desk-lbl">Attended</span><span class="ws-mob-lbl">Att.</span></th>' +
            '<th class="ws-num-col"><span class="ws-desk-lbl">Train Mins</span><span class="ws-mob-lbl">Train</span></th>' +
            '<th class="ws-num-col"><span class="ws-desk-lbl">Match Mins</span><span class="ws-mob-lbl">Match</span></th>' +
            '<th class="ws-num-col"><span class="ws-desk-lbl">Total Mins</span><span class="ws-mob-lbl">Total</span></th>' +
            '<th class="ws-plan-col">Plan / Film</th>' +
          '</tr></thead><tbody>' +
          report.players
            .map(
              p =>
                '<tr>' +
                  '<td class="ws-player-cell">' +
                    '<div class="ws-player-top"><strong>' + (p.jerseyNumber ? '#' + escapeHtml(p.jerseyNumber) + ' ' : '') + escapeHtml(p.name) + '</strong>' + (p.positions.length ? ' <span class="pos-pill">' + escapeHtml(p.positions[0]) + '</span>' : '') + '</div>' +
                    '<div class="ws-mob-plan-meta">' + p.sessionsReviewed + ' rev &bull; ' + p.videosWatchedFully + ' vid</div>' +
                  '</td>' +
                  '<td class="ws-num-col">' +
                    '<span class="ws-desk-lbl">' + p.sessionsAttended + '/' + p.sessionsScheduled + ' (' + p.attendancePct + '%)</span>' +
                    '<span class="ws-mob-val"><span class="ws-val-main">' + p.sessionsAttended + '/' + p.sessionsScheduled + '</span><span class="ws-val-sub">' + p.attendancePct + '%</span></span>' +
                  '</td>' +
                  '<td class="ws-num-col">' +
                    '<span class="ws-desk-lbl">' + p.trainingMins + ' min</span>' +
                    '<span class="ws-mob-val"><span class="ws-val-main">' + p.trainingMins + 'm</span></span>' +
                  '</td>' +
                  '<td class="ws-num-col">' +
                    '<span class="ws-desk-lbl">' + p.matchMins + ' min (' + p.gamesPlayed + 'G)</span>' +
                    '<span class="ws-mob-val"><span class="ws-val-main">' + p.matchMins + 'm</span><span class="ws-val-sub">' + p.gamesPlayed + 'G</span></span>' +
                  '</td>' +
                  '<td class="ws-num-col">' +
                    '<strong class="ws-desk-lbl">' + p.totalLoadMins + ' min</strong>' +
                    '<span class="ws-mob-val"><strong class="ws-val-main">' + p.totalLoadMins + 'm</strong></span>' +
                  '</td>' +
                  '<td class="ws-plan-col" style="font-size:0.74rem;">' + p.sessionsReviewed + ' rev &bull; ' + p.videosWatchedFully + ' vid</td>' +
                '</tr>'
            )
            .join('') +
          '</tbody></table>';
  }
}

export function buildWorkloadReportCsv(report: TeamWorkloadSummary): string {
  const lr = report.leagueRecord;
  const or = report.overallRecord;
  const rows: Array<Array<string | number>> = [
    ['Summary Metric', 'Played', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Points', 'Clean Sheets'],
    ['League Record', lr.played, lr.wins, lr.draws, lr.losses, lr.goalsFor, lr.goalsAgainst, lr.goalDiff, lr.points, lr.cleanSheets],
    ['All Matches Record', or.played, or.wins, or.draws, or.losses, or.goalsFor, or.goalsAgainst, or.goalDiff, or.points, or.cleanSheets],
    [],
    ['Player', 'Jersey', 'Positions', 'Sessions Attended', 'Sessions Scheduled', 'Attendance %', 'Training Mins', 'Match Mins', 'Total Mins', 'Goals', 'Assists', 'GK Saves', 'Shots', 'Corners', 'Sessions Reviewed', 'Full Video Watches']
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
      p.totalLoadMins,
      p.goals,
      p.assists,
      p.saves,
      p.shots,
      p.corners,
      p.sessionsReviewed,
      p.videosWatchedFully
    ]);
  });
  return rows.map(r => r.join(',')).join('\n');
}
