import type { MatchStatTag } from '../../shared/contracts.ts';
import { escapeHtml } from '../../shared/utils/text.ts';

export const GK_SAVE_CAT = 'GK Save';
export const SHOT_CAT = 'Shot on Target';
export const CORNER_CAT = 'Corner Kick';
export const GOAL_FOR_CAT = 'Goal For';
export const GOAL_AGAINST_CAT = 'Goal Against';

export interface PlayerMatchStatTotals {
  goals: number;
  assists: number;
  saves: number;
  shots: number;
  corners: number;
  matchesWithStats: number;
  recentMatches: Array<{
    date: string;
    opponent: string;
    goals: number;
    assists: number;
    saves: number;
    shots: number;
    corners: number;
  }>;
}

function normName(val: unknown): string {
  return String(val || '').trim().toLowerCase();
}

export function computePlayerSeasonStats(
  playerName: string,
  savedGames: Array<Record<string, any>>
): PlayerMatchStatTotals {
  const key = normName(playerName);
  const totals: PlayerMatchStatTotals = {
    goals: 0,
    assists: 0,
    saves: 0,
    shots: 0,
    corners: 0,
    matchesWithStats: 0,
    recentMatches: []
  };
  if (!key || !Array.isArray(savedGames)) return totals;

  savedGames.forEach(g => {
    if (!g || !Array.isArray(g.matchStatTags)) return;
    let gGoals = 0;
    let gAssists = 0;
    let gSaves = 0;
    let gShots = 0;
    let gCorners = 0;

    (g.matchStatTags as MatchStatTag[]).forEach(t => {
      if (!t || !t.category) return;
      const pKey = normName(t.playerName);
      const aKey = normName(t.assistPlayerName);
      if (t.category === GOAL_FOR_CAT) {
        if (pKey === key) gGoals++;
        if (aKey && aKey === key) gAssists++;
      } else if (t.category === GK_SAVE_CAT && pKey === key) {
        gSaves++;
      } else if (t.category === SHOT_CAT && pKey === key) {
        gShots++;
      } else if (t.category === CORNER_CAT && pKey === key) {
        gCorners++;
      }
    });

    const matchTotal = gGoals + gAssists + gSaves + gShots + gCorners;
    if (matchTotal > 0) {
      totals.goals += gGoals;
      totals.assists += gAssists;
      totals.saves += gSaves;
      totals.shots += gShots;
      totals.corners += gCorners;
      totals.matchesWithStats++;
      totals.recentMatches.push({
        date: String(g.date || ''),
        opponent: String(g.opponent || 'Opponent'),
        goals: gGoals,
        assists: gAssists,
        saves: gSaves,
        shots: gShots,
        corners: gCorners
      });
    }
  });

  totals.recentMatches.sort((a, b) => b.date.localeCompare(a.date));
  return totals;
}

export function renderPlayerSeasonStatsCardIntoDom(
  player: Record<string, any>,
  savedGames: Array<Record<string, any>>
): void {
  const host = document.getElementById('playerSeasonStatsCard');
  if (!host) return;
  const stats = computePlayerSeasonStats(String(player?.name || ''), savedGames);
  const totalLogged = stats.goals + stats.assists + stats.saves + stats.shots + stats.corners;

  const isGk = Array.isArray(player?.positions) && player.positions.some((p: string) => String(p).toUpperCase() === 'GK');
  const recentRowsHtml = stats.recentMatches.slice(0, 4).map(m => {
    const parts: string[] = [];
    if (m.goals) parts.push(m.goals + 'G');
    if (m.assists) parts.push(m.assists + 'A');
    if (m.saves) parts.push(m.saves + 'SV');
    if (m.shots) parts.push(m.shots + 'SH');
    if (m.corners) parts.push(m.corners + 'CK');
    return (
      '<div class="pss-match-row">' +
        '<span class="pss-match-opp">vs ' + escapeHtml(m.opponent) + (m.date ? ' <span class="pss-match-date">' + escapeHtml(m.date) + '</span>' : '') + '</span>' +
        '<span class="pss-match-line">' + escapeHtml(parts.join(' • ')) + '</span>' +
      '</div>'
    );
  }).join('');

  host.innerHTML =
    '<div class="pss-head">' +
      '<span class="pss-title">Season Match Stats</span>' +
      '<span class="pss-sub">' + (stats.matchesWithStats > 0 ? stats.matchesWithStats + (stats.matchesWithStats === 1 ? ' match' : ' matches') + ' logged' : 'Auto-synced from Game Day') + '</span>' +
    '</div>' +
    '<div class="pss-grid">' +
      '<div class="pss-tile' + (stats.goals > 0 ? ' is-accent-emerald' : '') + '"><span class="pss-val">' + stats.goals + '</span><span class="pss-lbl">Goals</span></div>' +
      '<div class="pss-tile' + (stats.assists > 0 ? ' is-accent-blue' : '') + '"><span class="pss-val">' + stats.assists + '</span><span class="pss-lbl">Assists</span></div>' +
      '<div class="pss-tile' + (stats.saves > 0 || isGk ? ' is-accent-navy' : '') + '"><span class="pss-val">' + stats.saves + '</span><span class="pss-lbl">GK Saves</span></div>' +
      '<div class="pss-tile"><span class="pss-val">' + stats.shots + '</span><span class="pss-lbl">Shots</span></div>' +
      '<div class="pss-tile"><span class="pss-val">' + stats.corners + '</span><span class="pss-lbl">Corners</span></div>' +
    '</div>' +
    (totalLogged === 0
      ? '<div class="pss-empty">No individual match stats logged yet. Assign a player when logging goals, assists, saves, shots, or corners in Game Day.</div>'
      : '<div class="pss-recent-list">' + recentRowsHtml + '</div>');
}
