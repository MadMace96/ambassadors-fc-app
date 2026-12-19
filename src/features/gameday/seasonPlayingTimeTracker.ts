import type { GameRecord } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { computeLiveMatchPlayerMinutes, formatPlayingTime } from './playerMinutes.ts';

export interface SeasonPositionSplit {
  pos: string;
  seconds: number;
  pct: number;
}

export interface PlayerSeasonGameRow {
  gameId: string;
  date: string;
  opponent: string;
  score: string;
  seconds: number;
  pct: number;
  positions: SeasonPositionSplit[];
}

export interface PlayerSeasonMinutesBreakdown {
  playerName: string;
  gamesPlayed: number;
  totalTeamGamesWithClock: number;
  totalSeconds: number;
  totalTeamSeconds: number;
  avgSecondsPerGame: number;
  seasonPct: number;
  positions: SeasonPositionSplit[];
  games: PlayerSeasonGameRow[];
}

export function isCoachOnlyRole(role?: string): boolean {
  const clean = String(role || '').trim();
  return clean === 'Club Admin' || clean === 'Head Coach' || clean === 'Assistant Coach';
}

function normalizeNameKey(name?: string): string {
  return String(name || '').trim().toLowerCase();
}

function getGameMinutesSummary(g: Partial<GameRecord>) {
  const halfMins = Number(g.halfDurationMins || 25);
  const savedH2Secs = Number(g.halfDurationsSeconds?.[2] || 0);
  const savedH1Secs = Number(g.halfDurationsSeconds?.[1] || 0);
  const hasH2 = savedH2Secs > 0 || (Array.isArray(g.completedHalves) && g.completedHalves.includes(2));
  return computeLiveMatchPlayerMinutes({
    gameLineups: g.lineups || {},
    subLogs: Array.isArray(g.subLogs) ? g.subLogs : [],
    activeHalf: hasH2 ? 2 : 1,
    matchClockSeconds: hasH2 ? (savedH2Secs > 0 ? savedH2Secs : halfMins * 60) : (savedH1Secs > 0 ? savedH1Secs : halfMins * 60),
    matchClockInitialSeconds: halfMins * 60,
    halfDurationsSeconds: g.halfDurationsSeconds
  });
}

function toSortedPositionSplits(posMap: Map<string, number>, totalSeconds: number): SeasonPositionSplit[] {
  return Array.from(posMap.entries())
    .filter(([, secs]) => secs > 0)
    .map(([pos, secs]) => ({
      pos,
      seconds: secs,
      pct: totalSeconds > 0 ? Math.round((secs / totalSeconds) * 100) : 0
    }))
    .sort((a, b) => b.seconds - a.seconds || a.pos.localeCompare(b.pos));
}

export function computePlayerSeasonMinutesBreakdown(
  playerName: string,
  savedGames: Array<Record<string, any>> = []
): PlayerSeasonMinutesBreakdown {
  const targetKey = normalizeNameKey(playerName);
  const posTotals = new Map<string, number>();
  const games: PlayerSeasonGameRow[] = [];
  let totalSeconds = 0;
  let totalTeamSeconds = 0;
  let totalTeamGamesWithClock = 0;

  const sortedGames = (Array.isArray(savedGames) ? savedGames : [])
    .filter(g => g && typeof g === 'object')
    .slice()
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  sortedGames.forEach(g => {
    const summary = getGameMinutesSummary(g as Partial<GameRecord>);
    if (!summary.hasClockOrSubs && summary.totalMatchSeconds <= 0) return;
    const matchSecs = Math.max(0, summary.totalMatchSeconds);
    if (matchSecs <= 0) return;

    totalTeamGamesWithClock++;
    totalTeamSeconds += matchSecs;

    const pSecs = summary.secondsByKey.get(targetKey) || 0;
    if (pSecs <= 0) return;

    totalSeconds += pSecs;
    const pPosMap = summary.posSecondsByKey.get(targetKey);
    const gamePosMap = new Map<string, number>();
    if (pPosMap) {
      pPosMap.forEach((secs, pos) => {
        if (secs <= 0) return;
        gamePosMap.set(pos, (gamePosMap.get(pos) || 0) + secs);
        posTotals.set(pos, (posTotals.get(pos) || 0) + secs);
      });
    }

    const gf = Number(g.goalsFor || 0);
    const ga = Number(g.goalsAgainst || 0);
    const hasScore = gf > 0 || ga > 0 || (Array.isArray(g.completedHalves) && g.completedHalves.length > 0);

    games.push({
      gameId: String(g.id || ''),
      date: String(g.date || ''),
      opponent: String(g.opponent || 'Opponent'),
      score: hasScore ? gf + '–' + ga : '',
      seconds: pSecs,
      pct: matchSecs > 0 ? Math.min(100, Math.round((pSecs / matchSecs) * 100)) : 0,
      positions: toSortedPositionSplits(gamePosMap, pSecs)
    });
  });

  const gamesPlayed = games.length;
  return {
    playerName,
    gamesPlayed,
    totalTeamGamesWithClock,
    totalSeconds,
    totalTeamSeconds,
    avgSecondsPerGame: gamesPlayed > 0 ? Math.round(totalSeconds / gamesPlayed) : 0,
    seasonPct: totalTeamSeconds > 0 ? Math.min(100, Math.round((totalSeconds / totalTeamSeconds) * 100)) : 0,
    positions: toSortedPositionSplits(posTotals, totalSeconds),
    games
  };
}

export function computeTeamSeasonPositionSplits(
  savedGames: Array<Record<string, any>> = []
): Map<string, SeasonPositionSplit[]> {
  const byPlayerPos = new Map<string, Map<string, number>>();
  const byPlayerTotal = new Map<string, number>();

  (Array.isArray(savedGames) ? savedGames : []).forEach(g => {
    if (!g || typeof g !== 'object') return;
    const summary = getGameMinutesSummary(g as Partial<GameRecord>);
    summary.posSecondsByKey.forEach((posMap, pKey) => {
      if (!byPlayerPos.has(pKey)) byPlayerPos.set(pKey, new Map());
      const acc = byPlayerPos.get(pKey)!;
      posMap.forEach((secs, pos) => {
        if (secs <= 0) return;
        acc.set(pos, (acc.get(pos) || 0) + secs);
        byPlayerTotal.set(pKey, (byPlayerTotal.get(pKey) || 0) + secs);
      });
    });
  });

  const out = new Map<string, SeasonPositionSplit[]>();
  byPlayerPos.forEach((posMap, pKey) => {
    out.set(pKey, toSortedPositionSplits(posMap, byPlayerTotal.get(pKey) || 0));
  });
  return out;
}

export function formatPositionSplitsCompact(splits: SeasonPositionSplit[], maxItems = 3): string {
  if (!splits || splits.length === 0) return '—';
  return splits
    .slice(0, maxItems)
    .map(s => s.pos + ' ' + Math.max(1, Math.round(s.seconds / 60)) + 'm (' + s.pct + '%)')
    .join(' • ');
}

export function renderPlayerSeasonMinutesTrackerHtml(
  playerName: string,
  savedGames: Array<Record<string, any>> = []
): string {
  const data = computePlayerSeasonMinutesBreakdown(playerName, savedGames);
  const shortName = formatPlayerShortName(playerName);

  const kpiHtml =
    '<div class="gd-season-kpi-grid">' +
      '<div class="gd-season-kpi"><span class="gd-season-kpi-label">Matches</span><strong>' + data.gamesPlayed + (data.totalTeamGamesWithClock > 0 ? '<span class="gd-season-kpi-sub">/' + data.totalTeamGamesWithClock + '</span>' : '') + '</strong></div>' +
      '<div class="gd-season-kpi"><span class="gd-season-kpi-label">Total Time</span><strong>' + escapeHtml(formatPlayingTime(data.totalSeconds)) + '</strong></div>' +
      '<div class="gd-season-kpi"><span class="gd-season-kpi-label">Avg / Match</span><strong>' + escapeHtml(formatPlayingTime(data.avgSecondsPerGame)) + '</strong></div>' +
      '<div class="gd-season-kpi"><span class="gd-season-kpi-label">Season Share</span><strong>' + data.seasonPct + '%</strong></div>' +
    '</div>';

  const bodyHtml =
    data.gamesPlayed === 0
      ? '<div class="gd-season-empty">No recorded match minutes for ' + escapeHtml(shortName) + ' yet. Start the Game Day timer or save a half to track season totals.</div>'
      : '<div class="gd-season-pos-section">' +
          '<div class="gd-season-sub">Position Distribution</div>' +
          '<div class="gd-season-pos-list">' +
            data.positions.map(p =>
              '<div class="gd-season-pos-row">' +
                '<span class="gd-season-pos-pill">' + escapeHtml(p.pos) + '</span>' +
                '<span class="gd-season-pos-bar"><span class="gd-season-pos-fill" style="width:' + Math.max(4, p.pct) + '%;"></span></span>' +
                '<span class="gd-season-pos-val tabular-nums">' + escapeHtml(formatPlayingTime(p.seconds)) + ' (' + p.pct + '%)</span>' +
              '</div>'
            ).join('') +
          '</div>' +
        '</div>' +
        '<div class="gd-season-games-section">' +
          '<div class="gd-season-sub">Match-by-Match Breakdown</div>' +
          '<div class="gd-season-games-list">' +
            data.games.slice(0, 8).map(g =>
              '<div class="gd-season-game-row">' +
                '<div class="gd-season-game-left">' +
                  '<strong>vs ' + escapeHtml(g.opponent) + (g.score ? ' (' + escapeHtml(g.score) + ')' : '') + '</strong>' +
                  '<span>' + escapeHtml(g.date || 'Date TBD') + '</span>' +
                '</div>' +
                '<div class="gd-season-game-right tabular-nums">' +
                  '<strong>' + escapeHtml(formatPlayingTime(g.seconds)) + ' (' + g.pct + '%)</strong>' +
                  '<span>' + escapeHtml(g.positions.map(p => p.pos + ' ' + Math.max(1, Math.round(p.seconds / 60)) + 'm').join(', ') || '—') + '</span>' +
                '</div>' +
              '</div>'
            ).join('') +
          '</div>' +
        '</div>';

  return (
    '<section class="gd-season-tracker-card" aria-label="Season Playing Time and Position Tracker">' +
      '<div class="gd-season-tracker-head">' +
        '<div>' +
          '<div class="gd-season-kicker">Coaches Only</div>' +
          '<h4 class="gd-season-title">Season Playing Time &amp; Positions</h4>' +
        '</div>' +
        '<span class="badge badge-navy">' + data.gamesPlayed + 'G</span>' +
      '</div>' +
      kpiHtml +
      bodyHtml +
    '</section>'
  );
}
