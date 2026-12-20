import {
  saveTeamSnapshotLocallyTask,
  writeMergedTeamSnapshotToCloudTask,
  type CloudTeamSyncContext
} from './cloudTeamPersistence.ts';
import { fastClone } from './perf.ts';
import { getTeamDocSlug } from './snapshotMerge.ts';

export function resolveCanonicalTeamName(rawTeamName: string, userTeams: string[]): string {
  const clean = String(rawTeamName || '').trim();
  if (!clean) return '';
  if (Array.isArray(userTeams) && userTeams.includes(clean)) return clean;
  const cleanLower = clean.toLowerCase();
  const matched = Array.isArray(userTeams)
    ? userTeams.find(t => String(t || '').trim().toLowerCase() === cleanLower)
    : undefined;
  return matched || clean;
}

export function findCloudSnapshotForTeam(
  snapshots: Record<string, any> | undefined,
  teamName: string
): Record<string, any> | null {
  if (!snapshots || typeof snapshots !== 'object' || !teamName) return null;
  const expectedNorm = teamName.trim().toLowerCase();
  const matchesTeam = (val: any): boolean => {
    if (!val || typeof val !== 'object') return false;
    const valNorm = val.teamName ? String(val.teamName).trim().toLowerCase() : '';
    return !valNorm || valNorm === expectedNorm;
  };
  if (matchesTeam(snapshots[teamName])) return snapshots[teamName];
  const expectedSlug = getTeamDocSlug(teamName);
  for (const key of Object.keys(snapshots)) {
    const val = snapshots[key];
    if (!matchesTeam(val)) continue;
    if (String(key).trim().toLowerCase() === expectedNorm) return val;
    if (expectedSlug && getTeamDocSlug(key) === expectedSlug) return val;
  }
  return null;
}

export function savePreviousTeamBeforeSwitch(
  prevTeam: string,
  nextTeam: string,
  hadPendingPersist: boolean,
  ctx: CloudTeamSyncContext
): void {
  if (!prevTeam || prevTeam === nextTeam || (ctx.currentUser && !ctx.userTeams.includes(prevTeam))) {
    return;
  }
  const prevRoster = ctx.getRosterPlayers() || [];
  const prevSessions = ctx.getSavedSessions() || [];
  const prevGames = ctx.getSavedGames() || [];
  const prevGameRoster = ctx.getGameRosterPlayers() || [];
  const prevTeamFilms = ctx.getTeamFilmLinks ? ctx.getTeamFilmLinks() : [];
  const prevDeletedFilms = ctx.getDeletedTeamFilmIds ? ctx.getDeletedTeamFilmIds() : {};
  const hasPrevSavedKey = Boolean(localStorage.getItem('afc_team_state_' + prevTeam));
  const hasPrevContent =
    hadPendingPersist ||
    hasPrevSavedKey ||
    prevRoster.length > 0 ||
    prevSessions.length > 0 ||
    prevGames.length > 0 ||
    prevTeamFilms.length > 0 ||
    Object.keys(ctx.getDeletedSessionIds() || {}).length > 0 ||
    Object.keys(ctx.getDeletedGameIds() || {}).length > 0 ||
    Object.keys(ctx.getDeletedPlayerIds() || {}).length > 0 ||
    Object.keys(prevDeletedFilms || {}).length > 0;
  if (!hasPrevContent) return;

  let prevStoredTs = 0;
  try {
    prevStoredTs = Number((JSON.parse(localStorage.getItem('afc_team_state_' + prevTeam) || 'null') || {}).updatedAt || 0);
  } catch {
    prevStoredTs = 0;
  }
  const prevSlug = getTeamDocSlug(prevTeam);
  const scopedPrevFilms = Array.isArray(prevTeamFilms)
    ? prevTeamFilms.filter((item: any) => {
        if (!item || typeof item !== 'object') return false;
        const itemTeam = String(item.teamName || '').trim();
        if (!itemTeam || !prevSlug) return true;
        return getTeamDocSlug(itemTeam) === prevSlug;
      })
    : [];
  const prevSnap = {
    teamName: prevTeam,
    teamSlug: prevSlug,
    sessions: fastClone(prevSessions),
    games: fastClone(prevGames),
    roster: fastClone(prevRoster),
    gameRoster: fastClone(prevGameRoster),
    teamFilmLinks: fastClone(scopedPrevFilms),
    deletedSessionIds: Object.assign({}, ctx.getDeletedSessionIds() || {}),
    deletedGameIds: Object.assign({}, ctx.getDeletedGameIds() || {}),
    deletedPlayerIds: Object.assign({}, ctx.getDeletedPlayerIds() || {}),
    deletedTeamFilmIds: Object.assign({}, prevDeletedFilms || {}),
    updatedAt: hadPendingPersist ? Date.now() : prevStoredTs || Date.now()
  };
  saveTeamSnapshotLocallyTask(prevTeam, prevSnap, ctx.syncTeamSnapshotToIndexedDB);
  if (hadPendingPersist) {
    void writeMergedTeamSnapshotToCloudTask(prevTeam, prevSnap, undefined, ctx);
  }
}

export function hasAnySavedTeamInLocalStorage(): boolean {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || '';
      if (k.startsWith('afc_team_state_') && localStorage.getItem(k)) {
        return true;
      }
    }
  } catch {
    /* localStorage may be blocked in restricted contexts */
  }
  return false;
}
