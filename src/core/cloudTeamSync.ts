import { ensureStandardTeamTalkPart } from '../features/session-builder/templates.ts';
import type { SessionPart } from '../shared/contracts.ts';
import { normalizePlayerAttendanceModel } from '../shared/utils/evaluation.ts';
import { getLocalTodayIso, isHostedPreviewEnvironment, resolveEffectiveSessionCoachName } from '../shared/utils/text.ts';
import {
  executePersistCurrentTeamStateTask,
  getTeamDocRefs,
  prepareWorkspaceForTeamSwitchTask,
  saveTeamSnapshotLocallyTask,
  writeMergedTeamSnapshotToCloudTask,
  type CloudTeamSyncContext
} from './cloudTeamPersistence.ts';
import { computeDataSignature, fastClone } from './perf.ts';
import { getTeamDocSlug, mergeTeamSnapshots, normalizeTombstoneMap } from './snapshotMerge.ts';
import { getRememberedActiveGameIdForTeam } from '../features/gameday/liveStatsPersistence.ts';

export {
  executePersistCurrentTeamStateTask,
  getTeamDocRefs,
  saveTeamSnapshotLocallyTask,
  writeMergedTeamSnapshotToCloudTask,
  type CloudTeamSyncContext
};

export function applyCloudTeamDataTask(teamName: string, cloud: Record<string, any> | null | undefined, ctx: CloudTeamSyncContext): void {
  if (!cloud || !teamName) return;
  const expectedSlug = getTeamDocSlug(teamName);
  if (cloud.teamName && String(cloud.teamName).trim().toLowerCase() !== String(teamName).trim().toLowerCase()) {
    return;
  }
  if (cloud.teamSlug && expectedSlug && String(cloud.teamSlug) !== expectedSlug) {
    return;
  }

  const incomingSig = computeDataSignature(cloud);
  if (ctx.hydratedCloudTeams.has(teamName) && ctx.lastAppliedTeamCloudSig[teamName] === incomingSig) {
    ctx.setCloudSyncBadge('synced', 'Cloud Synced');
    return;
  }
  ctx.lastAppliedTeamCloudSig[teamName] = incomingSig;
  ctx.hydratedCloudTeams.add(teamName);
  ctx.latestCloudTeamSnapshots[teamName] = fastClone(cloud);

  let localSnap: Record<string, any> | null = null;
  if (ctx.activeTeamName === teamName && ctx.userTeams.includes(teamName)) {
    const hasPending = typeof ctx.hasPendingTeamPersist === 'function' ? ctx.hasPendingTeamPersist() : false;
    let storedTs = 0;
    try {
      storedTs = Number((JSON.parse(localStorage.getItem('afc_team_state_' + teamName) || 'null') || {}).updatedAt || 0);
    } catch {
      storedTs = 0;
    }
    const effectiveLocalTs = hasPending ? Math.max(storedTs, Date.now()) : storedTs;
    const localRosterClone = fastClone(ctx.getRosterPlayers() || []).map((p: any) => {
      if (hasPending && p && !Number(p.updatedAt || 0)) p.updatedAt = effectiveLocalTs;
      return p;
    });
    localSnap = {
      teamName,
      teamSlug: getTeamDocSlug(teamName),
      sessions: fastClone(ctx.getSavedSessions() || []),
      games: fastClone(ctx.getSavedGames() || []),
      roster: localRosterClone,
      gameRoster: fastClone(ctx.getGameRosterPlayers() || []),
      teamFilmLinks: fastClone(ctx.getTeamFilmLinks ? ctx.getTeamFilmLinks() : []),
      deletedSessionIds: Object.assign({}, ctx.getDeletedSessionIds()),
      deletedGameIds: Object.assign({}, ctx.getDeletedGameIds()),
      deletedPlayerIds: Object.assign({}, ctx.getDeletedPlayerIds()),
      deletedTeamFilmIds: Object.assign({}, ctx.getDeletedTeamFilmIds ? ctx.getDeletedTeamFilmIds() : {}),
      updatedAt: effectiveLocalTs
    };
  } else {
    try {
      localSnap = JSON.parse(localStorage.getItem('afc_team_state_' + teamName) || 'null');
    } catch {
      localSnap = null;
    }
  }

  const mergeRes = mergeTeamSnapshots(localSnap, cloud);
  const mergedState = mergeRes.merged;
  saveTeamSnapshotLocallyTask(teamName, mergedState, ctx.syncTeamSnapshotToIndexedDB);

  if (ctx.activeTeamName === teamName && ctx.userTeams.includes(teamName)) {
    const prevEditingSess = ctx.getCurrentEditingSessionId();
    const prevEditingGame = ctx.getCurrentEditingGameId();
    const resolvedSessions = fastClone(mergedState.sessions || []);
    const resolvedGames = fastClone(mergedState.games || []);
    ctx.applyResolvedTeamState({
      sessions: resolvedSessions,
      games: resolvedGames,
      roster: fastClone(mergedState.roster || []).map(normalizePlayerAttendanceModel),
      gameRoster: fastClone(mergedState.gameRoster || mergedState.roster || []).map(normalizePlayerAttendanceModel),
      teamFilmLinks: fastClone(mergedState.teamFilmLinks || []),
      deletedSessionIds: Object.assign({}, mergedState.deletedSessionIds || {}),
      deletedGameIds: Object.assign({}, mergedState.deletedGameIds || {}),
      deletedPlayerIds: Object.assign({}, mergedState.deletedPlayerIds || {}),
      deletedTeamFilmIds: Object.assign({}, mergedState.deletedTeamFilmIds || {})
    });
    if (prevEditingGame && typeof ctx.setGameMatchStatTags === 'function' && !ctx.getHasUnsavedGameChanges?.()) {
      const updatedGame = resolvedGames.find((g: Record<string, any>) => g && g.id === prevEditingGame);
      if (updatedGame) {
        ctx.setGameMatchStatTags(fastClone(Array.isArray(updatedGame.matchStatTags) ? updatedGame.matchStatTags : []));
      }
    }

    if (prevEditingSess) {
      const updatedSess = resolvedSessions.find((s: Record<string, any>) => s.id === prevEditingSess);
      const hasUnsavedSessionChanges = ctx.getHasUnsavedSessionChanges();
      if (!updatedSess) {
        if (!hasUnsavedSessionChanges) {
          ctx.setCurrentEditingSessionId(null);
          ctx.setIsSessionReadOnlyView(false);
          ctx.hideSessionCloudConflictBanner();
          ctx.updateEditingSessionUI();
          ctx.showToast('The open session was removed on another device.');
        } else {
          const titleInp = document.getElementById('sessionTitleInput') as HTMLInputElement | null;
          ctx.showSessionCloudConflictBanner({
            id: prevEditingSess,
            title: ((titleInp && titleInp.value) || 'Open Session') + ' (Removed in Cloud)',
            _deletedInCloud: true
          });
        }
      } else {
        const nextUpdatedTs = Number(updatedSess.updatedAt || 0);
        if (nextUpdatedTs > Number(ctx.getLoadedEditingSessionUpdatedAt() || 0)) {
          if (!hasUnsavedSessionChanges) {
            const titleInp = document.getElementById('sessionTitleInput') as HTMLInputElement | null;
            const dateInp = document.getElementById('sessionDateInput') as HTMLInputElement | null;
            const timeInp = document.getElementById('sessionTimeInput') as HTMLInputElement | null;
            const coachInp = document.getElementById('sessionCoachInput') as HTMLInputElement | null;
            if (titleInp) titleInp.value = updatedSess.title || '';
            if (dateInp) dateInp.value = updatedSess.date || getLocalTodayIso();
            if (timeInp) timeInp.value = updatedSess.time || '';
            if (coachInp) coachInp.value = resolveEffectiveSessionCoachName(updatedSess.coach, updatedSess.createdByName, ctx.currentUser);
            const rawUpdatedParts = Array.isArray(updatedSess.parts) ? fastClone(updatedSess.parts) : [];
            const updatedHiddenTabs = Array.isArray(updatedSess.hiddenPhaseTabs) ? updatedSess.hiddenPhaseTabs : [];
            ctx.setCurrentSessionParts(
              (updatedHiddenTabs.includes('teamtalk')
                ? rawUpdatedParts
                : ensureStandardTeamTalkPart(rawUpdatedParts, updatedSess.sessionCoachingPoints || '')) as SessionPart[]
            );
            ctx.setLoadedEditingSessionUpdatedAt(nextUpdatedTs);
            ctx.hideSessionCloudConflictBanner();
            ctx.updateEditingSessionUI();
            ctx.showToast('Updated open session from latest save.');
          } else {
            ctx.showSessionCloudConflictBanner(updatedSess);
          }
        }
      }
    }

    ctx.syncMasterRosterToGameDay();
    ctx.dirtyTabTracker.markAllDirty(['calendar', 'roster', 'builder', 'gameday', 'videos']);
    ctx.renderActiveTeamTabOnly(ctx.activeTabKey);
    ctx.dirtyTabTracker.consumeDirty(ctx.activeTabKey);
    ctx.updateWorkspaceBadges();
  } else if (ctx.getCalendarVisibleTeams().includes(teamName)) {
    if (ctx.activeTabKey === 'calendar') ctx.renderCalendar();
    else ctx.dirtyTabTracker.markDirty('calendar');
  }

  if (mergeRes.localHasNewerChanges && !ctx.isFlushingOfflineSyncQueue) {
    writeMergedTeamSnapshotToCloudTask(teamName, mergedState, undefined, ctx);
  }
  ctx.setCloudSyncBadge('synced', 'Cloud Synced');
}

export async function attachFirestoreTeamSyncTask(teamName: string, ctx: CloudTeamSyncContext): Promise<void> {
  const prevUnsub = ctx.getUnsubscribeTeamCloudListener();
  if (typeof prevUnsub === 'function') {
    prevUnsub();
    ctx.setUnsubscribeTeamCloudListener(null);
  }
  if (!ctx.db || !teamName || !ctx.userTeams.includes(teamName) || ctx.isCloudNetworkOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return;
  }
  const expectedTeam = teamName;
  const refs = getTeamDocRefs(ctx.db, expectedTeam);
  if (!refs.length) return;

  const authUser = await ctx.ensureFirebaseAuthReady();
  if (!authUser || ctx.activeTeamName !== expectedTeam) return;

  const primaryRef = refs[0];
  const fallbackRef = refs[1];
  const unsub = primaryRef.onSnapshot(
    (snap: any) => {
      if (ctx.activeTeamName !== expectedTeam) return;
      if (snap.exists) {
        applyCloudTeamDataTask(expectedTeam, snap.data(), ctx);
        ctx.setCloudSyncBadge('synced', 'Cloud Synced');
      } else if (fallbackRef) {
        fallbackRef
          .get()
          .then((fbSnap: any) => {
            if (ctx.activeTeamName !== expectedTeam) return;
            if (fbSnap && fbSnap.exists) {
              applyCloudTeamDataTask(expectedTeam, fbSnap.data(), ctx);
              ctx.setCloudSyncBadge('synced', 'Cloud Synced');
            }
          })
          .catch(() => {});
      }
    },
    (err: any) => {
      if (err && err.code === 'unavailable') {
        ctx.setLastCloudSyncError(err.message || 'Cloud backend unavailable');
        ctx.setCloudSyncBadge('error', 'Offline (Local Mode)');
      }
    }
  );
  ctx.setUnsubscribeTeamCloudListener(() => {
    try {
      unsub();
    } catch {
      /* ignore */
    }
  });
}

function resolveCanonicalTeamName(rawTeamName: string, userTeams: string[]): string {
  const clean = String(rawTeamName || '').trim();
  if (!clean) return '';
  if (Array.isArray(userTeams) && userTeams.includes(clean)) return clean;
  const cleanLower = clean.toLowerCase();
  const matched = Array.isArray(userTeams)
    ? userTeams.find(t => String(t || '').trim().toLowerCase() === cleanLower)
    : undefined;
  return matched || clean;
}

function findCloudSnapshotForTeam(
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

export function loadTeamStateFromStorageTask(
  rawTeamName: string,
  ctx: CloudTeamSyncContext & {
    setActiveTeamName: (name: string) => void;
    buildPreviewDemoRosterAndSessions: (teamName: string) => { roster: any[]; sessions: any[] };
  }
): void {
  const teamName = resolveCanonicalTeamName(rawTeamName, ctx.userTeams);
  if (!teamName || (ctx.currentUser && !ctx.userTeams.includes(teamName))) {
    return;
  }
  const prevUnsub = ctx.getUnsubscribeTeamCloudListener();
  if (typeof prevUnsub === 'function') {
    prevUnsub();
    ctx.setUnsubscribeTeamCloudListener(null);
  }

  const prevTeam = ctx.activeTeamName;
  const hadPendingPersist = typeof ctx.hasPendingTeamPersist === 'function' ? ctx.hasPendingTeamPersist() : false;
  if (typeof ctx.cancelPendingTeamPersist === 'function') {
    ctx.cancelPendingTeamPersist();
  }
  if (prevTeam && prevTeam !== teamName && (!ctx.currentUser || ctx.userTeams.includes(prevTeam))) {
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
    if (hasPrevContent) {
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
  }

  ctx.setActiveTeamName(teamName);
  prepareWorkspaceForTeamSwitchTask(prevTeam, teamName, ctx);
  ctx.setCurrentEditingSessionId(null);
  ctx.setCurrentEditingGameId(null);
  ctx.setLoadedEditingSessionUpdatedAt(0);
  ctx.setSessionEditBannerDismissed(false);
  ctx.hideSessionCloudConflictBanner();
  ctx.setActiveHalf(1);
  ctx.setHasUnsavedSessionChanges(false);
  ctx.setHasUnsavedGameChanges(false);

  const talkResetEl = document.getElementById('halftimeTalkInput') as HTMLTextAreaElement | null;
  const postGameResetEl = document.getElementById('postGameNotesInput') as HTMLTextAreaElement | null;
  if (talkResetEl) talkResetEl.value = '';
  if (postGameResetEl) postGameResetEl.value = '';

  const h1Btn = document.getElementById('selectHalf1Btn');
  const h2Btn = document.getElementById('selectHalf2Btn');
  if (h1Btn && h2Btn) {
    h1Btn.className = 'btn btn-primary btn-sm';
    h2Btn.className = 'btn btn-outline btn-sm';
  }
  const subEl = document.getElementById('topBarActiveTeamSub');
  const masterTitleEl = document.getElementById('masterRosterTitle');
  const calTeamLbl = document.getElementById('calendarActiveTeamLabel');
  const gameRosterTitleEl = document.getElementById('gameRosterTitle');
  if (subEl) subEl.textContent = teamName;
  if (masterTitleEl) masterTitleEl.textContent = 'Roster';
  if (calTeamLbl) calTeamLbl.textContent = teamName;
  if (gameRosterTitleEl) gameRosterTitleEl.textContent = teamName + ' Game Day Attendance & Availability';

  const expectedTeamNorm = teamName.trim().toLowerCase();
  const expectedSlug = getTeamDocSlug(teamName);
  const rosterBackupKey = 'afc_roster_backup_' + expectedSlug;
  let foundSavedState = false;
  let validLocalSnap: Record<string, any> | null = null;
  let nextSessions: any[] = [];
  let nextGames: any[] = [];
  let nextRoster: any[] = [];
  let nextGameRoster: any[] = [];
  let nextTeamFilmLinks: any[] = [];
  let nextDeletedSessions: Record<string, number> = {};
  let nextDeletedGames: Record<string, number> = {};
  let nextDeletedPlayers: Record<string, number> = {};
  let nextDeletedTeamFilms: Record<string, number> = {};

  try {
    const raw = JSON.parse(localStorage.getItem('afc_team_state_' + teamName) || 'null');
    const rawTeamNorm = raw && raw.teamName ? String(raw.teamName).trim().toLowerCase() : '';
    const rawSlugOk = !raw?.teamSlug || raw.teamSlug === expectedSlug;
    if (raw && typeof raw === 'object' && (!rawTeamNorm || rawTeamNorm === expectedTeamNorm) && rawSlugOk) {
      validLocalSnap = raw;
    }
  } catch {
    /* ignore */
  }

  const cloudSnap = findCloudSnapshotForTeam(ctx.latestCloudTeamSnapshots, teamName);
  if (cloudSnap) {
    const mergeRes = mergeTeamSnapshots(validLocalSnap, cloudSnap);
    const mergedState = mergeRes.merged;
    foundSavedState = true;
    nextSessions = fastClone(Array.isArray(mergedState.sessions) ? mergedState.sessions : []);
    nextGames = fastClone(Array.isArray(mergedState.games) ? mergedState.games : []);
    nextRoster = fastClone(Array.isArray(mergedState.roster) ? mergedState.roster : []).map(normalizePlayerAttendanceModel);
    nextGameRoster = fastClone(Array.isArray(mergedState.gameRoster) ? mergedState.gameRoster : nextRoster).map(
      normalizePlayerAttendanceModel
    );
    nextTeamFilmLinks = fastClone(Array.isArray(mergedState.teamFilmLinks) ? mergedState.teamFilmLinks : []);
    nextDeletedSessions = normalizeTombstoneMap(mergedState.deletedSessionIds);
    nextDeletedGames = normalizeTombstoneMap(mergedState.deletedGameIds);
    nextDeletedPlayers = normalizeTombstoneMap(mergedState.deletedPlayerIds);
    nextDeletedTeamFilms = normalizeTombstoneMap(mergedState.deletedTeamFilmIds);
    saveTeamSnapshotLocallyTask(teamName, mergedState, ctx.syncTeamSnapshotToIndexedDB);
  } else if (validLocalSnap) {
    foundSavedState = true;
    nextSessions = fastClone(Array.isArray(validLocalSnap.sessions) ? validLocalSnap.sessions : []);
    nextGames = fastClone(Array.isArray(validLocalSnap.games) ? validLocalSnap.games : []);
    nextRoster = fastClone(Array.isArray(validLocalSnap.roster) ? validLocalSnap.roster : []).map(normalizePlayerAttendanceModel);
    nextGameRoster = fastClone(
      Array.isArray(validLocalSnap.gameRoster) ? validLocalSnap.gameRoster : nextRoster
    ).map(normalizePlayerAttendanceModel);
    nextTeamFilmLinks = fastClone(Array.isArray(validLocalSnap.teamFilmLinks) ? validLocalSnap.teamFilmLinks : []);
    nextDeletedSessions = normalizeTombstoneMap(validLocalSnap.deletedSessionIds);
    nextDeletedGames = normalizeTombstoneMap(validLocalSnap.deletedGameIds);
    nextDeletedPlayers = normalizeTombstoneMap(validLocalSnap.deletedPlayerIds);
    nextDeletedTeamFilms = normalizeTombstoneMap(validLocalSnap.deletedTeamFilmIds);
  }

  if (!cloudSnap && nextRoster.length === 0 && Object.keys(nextDeletedPlayers).length === 0) {
    try {
      const backupRaw = JSON.parse(localStorage.getItem(rosterBackupKey) || 'null');
      if (Array.isArray(backupRaw) && backupRaw.length > 0) {
        nextRoster = JSON.parse(JSON.stringify(backupRaw)).map(normalizePlayerAttendanceModel);
        if (nextGameRoster.length === 0) nextGameRoster = JSON.parse(JSON.stringify(nextRoster));
      }
    } catch {
      /* ignore */
    }
  }
  if (!foundSavedState) {
    const isOfflineNow = ctx.isCloudNetworkOffline || (typeof navigator !== 'undefined' && navigator.onLine === false);
    let anyTeamSavedLocally = false;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || '';
        if (k.startsWith('afc_team_state_') && localStorage.getItem(k)) {
          anyTeamSavedLocally = true;
          break;
        }
      }
    } catch {
      /* ignore */
    }
    const isFirstPreviewBoot =
      !prevTeam &&
      !anyTeamSavedLocally &&
      ctx.hydratedCloudTeams.size === 0;
    if (
      (isHostedPreviewEnvironment() || Boolean(ctx.isDemoUser)) &&
      isFirstPreviewBoot &&
      !isOfflineNow &&
      !ctx.hydratedCloudTeams.has(teamName) &&
      nextRoster.length === 0 &&
      nextSessions.length === 0 &&
      nextGames.length === 0
    ) {
      const demo = ctx.buildPreviewDemoRosterAndSessions(teamName);
      nextRoster = demo.roster;
      nextGameRoster = JSON.parse(JSON.stringify(demo.roster));
      nextSessions = demo.sessions;
    }
  }

  ctx.applyResolvedTeamState({
    sessions: nextSessions,
    games: nextGames,
    roster: nextRoster,
    gameRoster: nextGameRoster,
    teamFilmLinks: nextTeamFilmLinks,
    deletedSessionIds: nextDeletedSessions,
    deletedGameIds: nextDeletedGames,
    deletedPlayerIds: nextDeletedPlayers,
    deletedTeamFilmIds: nextDeletedTeamFilms
  });
  ctx.updateEditingSessionUI();

  ctx.syncMasterRosterToGameDay();
  ctx.populateTeamDropdowns();
  ctx.renderCalendar();
  ctx.renderRoster();
  ctx.renderSessionParts();
  ctx.renderGameRoster();
  ctx.renderGamePitch();
  if (!prevTeam && typeof ctx.onRestoreActiveGameOnBoot === 'function') {
    const rememberedId = getRememberedActiveGameIdForTeam(teamName);
    const bootGame = rememberedId ? nextGames.find((g: any) => g && g.id === rememberedId) : null;
    if (bootGame) ctx.onRestoreActiveGameOnBoot(bootGame);
  }
  if (ctx.activeTabKey === 'videos') ctx.renderActiveTeamTabOnly('videos');
  ctx.updateWorkspaceBadges();
  ctx.updateStickyActionBar();
  if (typeof ctx.hydrateTeamFromIndexedDB === 'function') {
    void ctx.hydrateTeamFromIndexedDB(teamName);
  }
  attachFirestoreTeamSyncTask(teamName, ctx);
}
