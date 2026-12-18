import { fastClone } from './perf.ts';
import { normalizePlayerAttendanceModel } from '../shared/utils/evaluation.ts';

export function getTeamDocSlug(teamName: unknown): string {
  return String(teamName || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function normalizeTombstoneMap(rawMap: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!rawMap || typeof rawMap !== 'object') return out;
  const src = rawMap as Record<string, unknown>;
  Object.keys(src).forEach(k => {
    const key = String(k || '').trim();
    const ts = Number(src[k] || 0);
    if (key && ts > 0) out[key] = ts;
  });
  return out;
}

export function unionTombstoneMaps(mapA: unknown, mapB: unknown): Record<string, number> {
  const a = normalizeTombstoneMap(mapA);
  const b = normalizeTombstoneMap(mapB);
  const out: Record<string, number> = Object.assign({}, a);
  Object.keys(b).forEach(k => {
    if (!out[k] || b[k] > out[k]) out[k] = b[k];
  });
  return out;
}

export function isDemoPlaceholderSession(sess: any): boolean {
  return Boolean(sess && (sess.id === 'demo_sess_1' || sess.isDemoSeed));
}

export function scoreSessionRichness(sess: any): number {
  if (!sess) return -1;
  const partsLen = Array.isArray(sess.parts) ? sess.parts.length : 0;
  const nonPlaceholder = sess.isPlaceholder ? 0 : 1000;
  const titleLen = String(sess.title || '').trim().length;
  const attLen = Array.isArray(sess.attendanceSnapshot) ? sess.attendanceSnapshot.length : 0;
  return nonPlaceholder + (partsLen * 10) + attLen + Math.min(titleLen, 40) * 0.01;
}

export function scoreGameRichness(game: any): number {
  if (!game) return -1;
  const h1 = Array.isArray(game.lineups && game.lineups[1]) ? game.lineups[1].filter((s: any) => s && s.playerName).length : 0;
  const h2 = Array.isArray(game.lineups && game.lineups[2]) ? game.lineups[2].filter((s: any) => s && s.playerName).length : 0;
  const nonPlaceholder = game.isPlaceholder ? 0 : 1000;
  const tagsLen = Array.isArray(game.matchStatTags) ? game.matchStatTags.length : 0;
  return nonPlaceholder + ((h1 + h2) * 10) + (Array.isArray(game.subLogs) ? game.subLogs.length : 0) + tagsLen;
}

export function scoreTeamFilmRichness(link: any): number {
  if (!link) return -1;
  return (
    (String(link.url || '').trim() ? 100 : 0) +
    (String(link.title || '').trim() ? 10 : 0) +
    (String(link.playerName || '').trim() ? 5 : 0) +
    (String(link.notes || '').trim().length > 0 ? 3 : 0)
  );
}

export function buildNormalizedTeamSnapshot(snap: Record<string, any>): Record<string, any> {
  const roster = fastClone(Array.isArray(snap.roster) ? snap.roster : []).map(normalizePlayerAttendanceModel);
  const gameRoster = fastClone(Array.isArray(snap.gameRoster) ? snap.gameRoster : roster).map(normalizePlayerAttendanceModel);
  return {
    ...snap,
    sessions: fastClone(Array.isArray(snap.sessions) ? snap.sessions : []),
    games: fastClone(Array.isArray(snap.games) ? snap.games : []),
    roster,
    gameRoster,
    teamFilmLinks: fastClone(Array.isArray(snap.teamFilmLinks) ? snap.teamFilmLinks : []),
    deletedSessionIds: normalizeTombstoneMap(snap.deletedSessionIds),
    deletedGameIds: normalizeTombstoneMap(snap.deletedGameIds),
    deletedPlayerIds: normalizeTombstoneMap(snap.deletedPlayerIds),
    deletedTeamFilmIds: normalizeTombstoneMap(snap.deletedTeamFilmIds)
  };
}

export function mergeEntityArraysById<T extends Record<string, any>>(
  localArr: T[] | undefined,
  cloudArr: T[] | undefined,
  deletedMap: Record<string, number>,
  parentLocalTs: number,
  parentCloudTs: number,
  scorerFn: (item: T) => number,
  idPrefix: string
) {
  const byId = new Map<string, T>();
  const cloudLookup = new Map<string, T>();

  const normalizeArr = (arr: T[] | undefined, parentTs: number, source: 'cloud' | 'local') => {
    const list = Array.isArray(arr) ? arr : [];
    list.forEach((rawItem, idx) => {
      if (!rawItem || typeof rawItem !== 'object') return;
      const item = fastClone(rawItem) as any;
      if (!item.id) {
        item.id = (idPrefix || 'item') + '_' + String(item.date || 'undated') + '_' + String(item.title || item.opponent || idx).toLowerCase().replace(/[^a-z0-9]+/g, '_');
      }
      const itemTs = Number(item.updatedAt || (isDemoPlaceholderSession(item) ? 0 : parentTs) || 0);
      item.updatedAt = itemTs;
      const delTs = Number((deletedMap && deletedMap[item.id]) || 0);
      if (delTs && delTs >= itemTs) return;
      if (source === 'cloud') cloudLookup.set(item.id, item);

      const prev = byId.get(item.id);
      if (!prev) {
        byId.set(item.id, item);
      } else {
        const prevTs = Number(prev.updatedAt || 0);
        if (itemTs > prevTs) {
          byId.set(item.id, item);
        } else if (itemTs === prevTs && scorerFn(item) > scorerFn(prev)) {
          byId.set(item.id, item);
        }
      }
    });
  };

  normalizeArr(cloudArr, parentCloudTs, 'cloud');
  normalizeArr(localArr, parentLocalTs, 'local');

  let mergedList = Array.from(byId.values());
  const hasAnyRealSession = mergedList.some(item => !isDemoPlaceholderSession(item));
  if (hasAnyRealSession || (Array.isArray(cloudArr) && cloudArr.length === 0 && Number(parentCloudTs || 0) > 0)) {
    mergedList = mergedList.filter(item => !isDemoPlaceholderSession(item));
  }

  // Secondary anti-duplication pass: collapse auto-generated placeholders/duplicates on same (date, time, title/opponent)
  const bySignature = new Map<string, T>();
  mergedList.forEach(item => {
    const labelStr = String(item.title || item.opponent || '').trim().toLowerCase();
    const dateStr = String(item.date || '').trim();
    const timeStr = String(item.time || '').trim().toLowerCase();
    if (!dateStr || !labelStr) {
      bySignature.set('id::' + String(item.id), item);
      return;
    }
    const sig = dateStr + '::' + timeStr + '::' + labelStr;
    const prev = bySignature.get(sig);
    if (!prev) {
      bySignature.set(sig, item);
      return;
    }
    const curScore = scorerFn(item);
    const prevScore = scorerFn(prev);
    const curTs = Number(item.updatedAt || 0);
    const prevTs = Number(prev.updatedAt || 0);
    const winner =
      curScore > prevScore || (curScore === prevScore && curTs > prevTs) ? item : prev;
    bySignature.set(sig, winner);
  });
  mergedList = Array.from(bySignature.values());

  let localHasNewer = false;
  let cloudAddedOrUpdated = false;
  mergedList.forEach(item => {
    if (isDemoPlaceholderSession(item)) return;
    const cMatch = cloudLookup.get(item.id);
    if (!cMatch || Number(item.updatedAt || 0) > Number(cMatch.updatedAt || 0)) {
      localHasNewer = true;
    }
  });
  if (cloudLookup.size > 0) {
    cloudLookup.forEach((cItem, cid) => {
      if (mergedList.some(m => m.id === cid && JSON.stringify(m) === JSON.stringify(cItem))) {
        cloudAddedOrUpdated = true;
      }
    });
  }
  if (Array.isArray(cloudArr)) {
    cloudArr.forEach(cRaw => {
      if (cRaw && cRaw.id && deletedMap[cRaw.id] && Number(deletedMap[cRaw.id]) >= Number(cRaw.updatedAt || parentCloudTs || 0)) {
        localHasNewer = true;
      }
    });
  }
  return { list: mergedList, localHasNewer, cloudAddedOrUpdated };
}

export function mergeRosterArrays<T extends Record<string, any>>(
  localRoster: T[] | undefined,
  cloudRoster: T[] | undefined,
  deletedPlayerMap: Record<string, number>,
  parentLocalTs: number,
  parentCloudTs: number
) {
  const localList = Array.isArray(localRoster) ? localRoster : [];
  const cloudList = Array.isArray(cloudRoster) ? cloudRoster : [];
  const isDeletedPlayer = (p: any, pTs: number) => {
    if (!p) return true;
    const pid = String(p.id || '').trim();
    const pnameKey = String(p.name || '').trim().toLowerCase();
    const delTs = Math.max(
      Number((pid && deletedPlayerMap[pid]) || 0),
      Number((pnameKey && deletedPlayerMap['name:' + pnameKey]) || 0)
    );
    return delTs > 0 && delTs >= Number(pTs || 0);
  };

  const mergeTwoPlayers = (older: any, newer: any) => {
    const merged = fastClone(newer);
    if ((!merged.evaluations || Object.keys(merged.evaluations || {}).length === 0) && older.evaluations) {
      merged.evaluations = fastClone(older.evaluations);
    }
    if ((!Array.isArray(merged.veoClips) || merged.veoClips.length === 0) && Array.isArray(older.veoClips) && older.veoClips.length > 0) {
      merged.veoClips = fastClone(older.veoClips);
    }
    if ((!Array.isArray(merged.feedbackLog) || merged.feedbackLog.length === 0) && Array.isArray(older.feedbackLog) && older.feedbackLog.length > 0) {
      merged.feedbackLog = fastClone(older.feedbackLog);
    }
    if ((!Array.isArray(merged.attendanceHistory) || merged.attendanceHistory.length === 0) && Array.isArray(older.attendanceHistory) && older.attendanceHistory.length > 0) {
      merged.attendanceHistory = fastClone(older.attendanceHistory);
    }
    if ((!Array.isArray(merged.developmentGoals) || merged.developmentGoals.length === 0) && Array.isArray(older.developmentGoals) && older.developmentGoals.length > 0) {
      merged.developmentGoals = fastClone(older.developmentGoals);
    }
    if (!merged.jerseyNumber && older.jerseyNumber) merged.jerseyNumber = older.jerseyNumber;
    if (!merged.dob && older.dob) merged.dob = older.dob;
    if (!merged.school && older.school) merged.school = older.school;
    if (!merged.grade && older.grade) merged.grade = older.grade;
    if (!merged.email && older.email) merged.email = older.email;
    if (!merged.avatarUrl && older.avatarUrl) merged.avatarUrl = older.avatarUrl;
    if (!merged.preferredFoot && older.preferredFoot) merged.preferredFoot = older.preferredFoot;
    if (!merged.fitnessNote && older.fitnessNote) merged.fitnessNote = older.fitnessNote;
    if (!merged.rubricRole && older.rubricRole) merged.rubricRole = older.rubricRole;
    if (!merged.playerIdentityId && older.playerIdentityId) merged.playerIdentityId = older.playerIdentityId;
    if (!merged.superpowers && older.superpowers) merged.superpowers = older.superpowers;
    if (!merged.nextLevelFocus && older.nextLevelFocus) merged.nextLevelFocus = older.nextLevelFocus;
    const hasNewerPositionsEdit = Number(merged.positionsUpdatedAt || 0) > Number(older.positionsUpdatedAt || 0);
    if ((!Array.isArray(merged.positions) || (merged.positions.length === 0 && !hasNewerPositionsEdit)) && Array.isArray(older.positions)) {
      merged.positions = [...older.positions];
    }
    merged.positionsUpdatedAt = Math.max(Number(older.positionsUpdatedAt || 0), Number(merged.positionsUpdatedAt || 0));
    merged.updatedAt = Math.max(Number(older.updatedAt || 0), Number(newer.updatedAt || 0));
    return normalizePlayerAttendanceModel(merged);
  };

  const byKey = new Map<string, any>();
  const cloudKeyMap = new Map<string, any>();
  const cloudByNormName = new Map<string, any>();
  const upsert = (rawP: any, pTsDefault: number, source: 'cloud' | 'local') => {
    if (!rawP || typeof rawP !== 'object' || !String(rawP.name || '').trim()) return;
    const p = fastClone(rawP);
    const pTs = Number(p.updatedAt || pTsDefault || 0);
    p.updatedAt = pTs;
    if (isDeletedPlayer(p, pTs)) return;
    const normName = String(p.name || '').trim().toLowerCase();
    const key = p.id ? String(p.id) : ('name:' + normName);
    if (source === 'cloud') {
      cloudKeyMap.set(key, p);
      if (normName && !cloudByNormName.has(normName)) cloudByNormName.set(normName, p);
    }

    const existingKey = byKey.has(key)
      ? key
      : (Array.from(byKey.keys()).find(k => String(byKey.get(k).name || '').trim().toLowerCase() === normName) || '');
    if (!existingKey) {
      byKey.set(key, normalizePlayerAttendanceModel(p));
    } else {
      const prev = byKey.get(existingKey);
      const prevTs = Number(prev.updatedAt || 0);
      byKey.set(existingKey, pTs >= prevTs ? mergeTwoPlayers(prev, p) : mergeTwoPlayers(p, prev));
    }
  };

  cloudList.forEach(p => upsert(p, parentCloudTs, 'cloud'));
  localList.forEach(p => upsert(p, parentLocalTs, 'local'));

  const merged = Array.from(byKey.values());
  let localHasNewer = false;
  merged.forEach(p => {
    const normName = String(p.name || '').trim().toLowerCase();
    const key = p.id ? String(p.id) : ('name:' + normName);
    const cMatch = cloudKeyMap.get(key) || (normName ? cloudByNormName.get(normName) : undefined);
    if (localList.length > 0 && (!cMatch || Number(p.updatedAt || 0) > Number(cMatch.updatedAt || 0))) {
      localHasNewer = true;
    }
  });
  cloudList.forEach(cRaw => {
    const cTs = Number((cRaw && cRaw.updatedAt) || parentCloudTs || 0);
    if (cRaw && isDeletedPlayer(cRaw, cTs)) localHasNewer = true;
  });
  return { list: merged, localHasNewer };
}

export function mergeTeamSnapshots(localSnap: any, cloudSnap: any, _options?: Record<string, unknown>) {
  let localObj = (localSnap && typeof localSnap === 'object') ? localSnap : {};
  let cloudObj = (cloudSnap && typeof cloudSnap === 'object') ? cloudSnap : {};
  const localTeamNorm = String(localObj.teamName || '').trim().toLowerCase();
  const cloudTeamNorm = String(cloudObj.teamName || '').trim().toLowerCase();
  if (localTeamNorm && cloudTeamNorm && localTeamNorm !== cloudTeamNorm) {
    // Never merge snapshots belonging to two distinct teams; prefer the target cloudObj if present or keep separate.
    localObj = {};
  }
  const teamName = cloudObj.teamName || localObj.teamName || '';
  const parentLocalTs = Number(localObj.updatedAt || 0);
  const parentCloudTs = Number(cloudObj.updatedAt || 0);

  const mergedDeletedSessions = unionTombstoneMaps(localObj.deletedSessionIds, cloudObj.deletedSessionIds);
  const mergedDeletedGames = unionTombstoneMaps(localObj.deletedGameIds, cloudObj.deletedGameIds);
  const mergedDeletedPlayers = unionTombstoneMaps(localObj.deletedPlayerIds, cloudObj.deletedPlayerIds);
  const mergedDeletedTeamFilms = unionTombstoneMaps(localObj.deletedTeamFilmIds, cloudObj.deletedTeamFilmIds);

  const sessMerge = mergeEntityArraysById(
    localObj.sessions,
    cloudObj.sessions,
    mergedDeletedSessions,
    parentLocalTs,
    parentCloudTs,
    scoreSessionRichness,
    'sess'
  );
  const gameMerge = mergeEntityArraysById(
    localObj.games,
    cloudObj.games,
    mergedDeletedGames,
    parentLocalTs,
    parentCloudTs,
    scoreGameRichness,
    'game'
  );
  const rosterMerge = mergeRosterArrays(
    localObj.roster,
    cloudObj.roster,
    mergedDeletedPlayers,
    parentLocalTs,
    parentCloudTs
  );
  const gameRosterMerge = mergeRosterArrays(
    localObj.gameRoster || localObj.roster,
    cloudObj.gameRoster || cloudObj.roster,
    mergedDeletedPlayers,
    parentLocalTs,
    parentCloudTs
  );
  const expectedTeamSlug = getTeamDocSlug(teamName);
  const filterFilmForTeam = (arr: any) =>
    Array.isArray(arr)
      ? arr.filter((item: any) => {
          if (!item || typeof item !== 'object') return false;
          const itemTeam = String(item.teamName || '').trim();
          if (!itemTeam || !expectedTeamSlug) return true;
          return getTeamDocSlug(itemTeam) === expectedTeamSlug;
        })
      : [];
  const filmMerge = mergeEntityArraysById(
    filterFilmForTeam(localObj.teamFilmLinks),
    filterFilmForTeam(cloudObj.teamFilmLinks),
    mergedDeletedTeamFilms,
    parentLocalTs,
    parentCloudTs,
    scoreTeamFilmRichness,
    'tfilm'
  );

  const hasLocalOverrides =
    sessMerge.localHasNewer || gameMerge.localHasNewer || rosterMerge.localHasNewer || filmMerge.localHasNewer;
  const mergedUpdatedAt = Math.max(parentLocalTs, parentCloudTs, hasLocalOverrides ? Math.max(parentLocalTs, Date.now()) : 0);
  const merged = {
    teamName,
    teamSlug: getTeamDocSlug(teamName),
    sessions: sessMerge.list,
    games: gameMerge.list,
    roster: rosterMerge.list,
    gameRoster: gameRosterMerge.list.length ? gameRosterMerge.list : fastClone(rosterMerge.list),
    teamFilmLinks: filmMerge.list,
    deletedSessionIds: mergedDeletedSessions,
    deletedGameIds: mergedDeletedGames,
    deletedPlayerIds: mergedDeletedPlayers,
    deletedTeamFilmIds: mergedDeletedTeamFilms,
    updatedAt: mergedUpdatedAt || Date.now()
  };

  const tombstonesDifferFromCloud =
    JSON.stringify(mergedDeletedSessions) !== JSON.stringify(normalizeTombstoneMap(cloudObj.deletedSessionIds)) ||
    JSON.stringify(mergedDeletedGames) !== JSON.stringify(normalizeTombstoneMap(cloudObj.deletedGameIds)) ||
    JSON.stringify(mergedDeletedPlayers) !== JSON.stringify(normalizeTombstoneMap(cloudObj.deletedPlayerIds)) ||
    JSON.stringify(mergedDeletedTeamFilms) !== JSON.stringify(normalizeTombstoneMap(cloudObj.deletedTeamFilmIds));

  const localHasNewerChanges = Boolean(
    sessMerge.localHasNewer ||
    gameMerge.localHasNewer ||
    rosterMerge.localHasNewer ||
    filmMerge.localHasNewer ||
    tombstonesDifferFromCloud
  );

  const cloudAddedOrUpdated = Boolean(
    !localSnap ||
    sessMerge.list.length !== (Array.isArray(localObj.sessions) ? localObj.sessions.length : 0) ||
    gameMerge.list.length !== (Array.isArray(localObj.games) ? localObj.games.length : 0) ||
    rosterMerge.list.length !== (Array.isArray(localObj.roster) ? localObj.roster.length : 0) ||
    filmMerge.list.length !== (Array.isArray(localObj.teamFilmLinks) ? localObj.teamFilmLinks.length : 0) ||
    parentCloudTs > parentLocalTs
  );

  return { merged, localHasNewerChanges, cloudAddedOrUpdated };
}
