import { mergeClubNotificationsLists, saveClubNotificationsLocal } from '../features/governance/notificationsController.ts';
import {
  mergeEngagementStores,
  saveClubEngagementLocal,
  type ClubEngagementStore
} from './engagementTracking.ts';
import { fetchAndCacheDriveBlobUrl } from './driveOAuthClient.ts';
import { DEFAULT_CLUB_BRANDING } from '../shared/constants.ts';
import type { ClubActivityNotification } from '../shared/contracts.ts';
import { normalizePlayerAttendanceModel } from '../shared/utils/evaluation.ts';
import { extractGoogleDriveFileId } from '../shared/utils/media.ts';
import { escapeHtml } from '../shared/utils/text.ts';
import {
  getCurrentSeasonId,
  idbDelete,
  idbGet,
  idbGetAll,
  idbPutBatch,
  openAfcDatabase
} from './idb.ts';
import { computeDataSignature, fastClone, sanitizeForFirestore } from './perf.ts';
import { getTeamDocSlug, mergeTeamSnapshots } from './snapshotMerge.ts';

export interface OfflineSyncContext {
  activeTeamName: string;
  currentUser: Record<string, any> | null;
  db: any;
  isCloudNetworkOffline: boolean;
  lastCloudSyncError: string;
  pendingSyncQueueCount: number;
  isFlushingOfflineSyncQueue: boolean;
  setPendingSyncQueueCount: (count: number) => void;
  setIsFlushingOfflineSyncQueue: (flushing: boolean) => void;
  hydratedCloudTeams: Set<string>;
  getDrillsGoogleSheetId: () => string;
  getClubBranding: () => Record<string, any>;
  setClubBranding: (next: Record<string, any>) => void;
  getClubNotifications: () => ClubActivityNotification[];
  setClubNotifications: (next: ClubActivityNotification[]) => void;
  getClubEngagement?: () => ClubEngagementStore;
  setClubEngagement?: (next: ClubEngagementStore) => void;
  getClubTeamsRegistry: () => Array<Record<string, any>>;
  setClubTeamsRegistry: (next: Array<Record<string, any>>) => void;
  getClubSecuritySettings: () => Record<string, any>;
  getCoachInvitesRegistry: () => Array<Record<string, any>>;
  getUserAccessRegistry: () => Record<string, any>;
  getVideoLibrary: () => Array<Record<string, any>>;
  setVideoLibrary: (next: Array<Record<string, any>>) => void;
  getDrillLibrary: () => Array<Record<string, any>>;
  getSeasonsRegistry: () => Record<string, any>;
  setSeasonsRegistry: (next: Record<string, any>) => void;
  getArchivedSeasonSnapshots: () => Record<string, any>;
  setArchivedSeasonSnapshots: (next: Record<string, any>) => void;
  getPermanentPlayersRegistry: () => Record<string, any>;
  setPermanentPlayersRegistry: (next: Record<string, any>) => void;
  getDocCurriculumThemes: () => Record<string, any>;
  getSavedSessions: () => Array<Record<string, any>>;
  onRecoverActiveTeamState: (mergedSnap: Record<string, any>) => void;
  applyClubBrandingTheme: () => void;
  saveGovernanceLocalStores: () => void;
  migrateTechnicalVideosToDrills?: (persistNow?: boolean) => void;
  saveTeamSnapshotLocally: (teamName: string, snapshot: Record<string, any>) => void;
  ensureFirebaseAuthReady: () => Promise<any>;
  getClubDocRefs: () => any[];
  writeMergedTeamSnapshotToCloud: (teamName: string, payload: any, opts?: Record<string, any>) => Promise<boolean>;
  syncMasterRosterToGameDay: () => void;
  renderCalendar: () => void;
  renderRoster: () => void;
  renderSessionParts: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  updateWorkspaceBadges: () => void;
  showToast: (msg: string) => void;
}

export function setCloudSyncBadgeView(
  state: 'syncing' | 'error' | 'synced',
  label: string,
  lastCloudSyncError: string,
  pendingSyncQueueCount: number
): void {
  const badge = document.getElementById('syncIndicatorBadge');
  if (!badge) return;
  if (state === 'syncing') {
    badge.style.background = '#eff6ff';
    badge.style.color = '#1e40af';
    badge.style.borderColor = '#bfdbfe';
    badge.innerHTML = '<span style="width:8px;height:8px;background:#3b82f6;border-radius:50%;"></span> ' + escapeHtml(label || 'Syncing...');
  } else if (state === 'error') {
    badge.style.background = '#fef2f2';
    badge.style.color = '#991b1b';
    badge.style.borderColor = '#fecaca';
    badge.title = lastCloudSyncError || 'Saved locally in IndexedDB';
    badge.innerHTML = '<span style="width:8px;height:8px;background:#ef4444;border-radius:50%;"></span> ' + escapeHtml(label || 'Offline (Saved Locally)');
  } else {
    badge.style.background = '#ecfdf5';
    badge.style.color = '#065f46';
    badge.style.borderColor = '#a7f3d0';
    badge.title = 'Connected to Ambassadors FC Cloud & IndexedDB';
    badge.innerHTML =
      '<span style="width:8px;height:8px;background:#10b981;border-radius:50%;"></span> ' +
      escapeHtml(label || (pendingSyncQueueCount > 0 ? ('Syncing (' + pendingSyncQueueCount + ')') : 'Synced ✓'));
  }
}

let lastSyncedClubMetaIdbSig = '';
const lastSyncedTeamIdbSig: Record<string, string> = {};

export async function syncClubMetaToIndexedDBTask(ctx: OfflineSyncContext): Promise<void> {
  const seasonsRegistry = ctx.getSeasonsRegistry();
  const seasonId = (seasonsRegistry && seasonsRegistry.activeSeasonId) || getCurrentSeasonId();
  const clubBranding = ctx.getClubBranding();
  const clubTeamsRegistry = ctx.getClubTeamsRegistry();
  const drillLibrary = ctx.getDrillLibrary();
  const drillsGoogleSheetId = ctx.getDrillsGoogleSheetId() || '';
  const clubSecuritySettings = ctx.getClubSecuritySettings();
  const coachInvitesRegistry = ctx.getCoachInvitesRegistry();
  const userAccessRegistry = ctx.getUserAccessRegistry();
  const videoLibrary = ctx.getVideoLibrary();
  const archivedSeasonSnapshots = ctx.getArchivedSeasonSnapshots();
  const permanentPlayersRegistry = ctx.getPermanentPlayersRegistry();
  const docCurriculumThemes = ctx.getDocCurriculumThemes();
  const clubNotifications = ctx.getClubNotifications();
  const clubEngagement = ctx.getClubEngagement ? ctx.getClubEngagement() : undefined;

  const metaSig = computeDataSignature([
    drillsGoogleSheetId,
    clubSecuritySettings,
    coachInvitesRegistry,
    userAccessRegistry,
    videoLibrary,
    drillLibrary,
    seasonsRegistry,
    archivedSeasonSnapshots,
    permanentPlayersRegistry,
    docCurriculumThemes,
    clubBranding,
    clubNotifications,
    clubEngagement,
    clubTeamsRegistry
  ]);
  if (metaSig === lastSyncedClubMetaIdbSig) {
    return;
  }

  const seasonRows =
    seasonsRegistry && Array.isArray(seasonsRegistry.seasons) && seasonsRegistry.seasons.length > 0
      ? seasonsRegistry.seasons.map((s: Record<string, any>) => ({
          id: String(s.id),
          label: s.label || (s.id + ' Season'),
          active: s.id === seasonId,
          status: s.status || 'active',
          startDate: s.startDate || '',
          endDate: s.endDate || '',
          updatedAt: Date.now()
        }))
      : [{ id: seasonId, label: seasonId + ' Season', active: true, updatedAt: Date.now() }];

  await Promise.all([
    idbPutBatch(
      'clubs',
      [
        {
          id: 'ambassadors-fc',
          name: (clubBranding && clubBranding.clubName) || 'Ambassadors FC',
          drillsGoogleSheetId,
          clubSecuritySettings: fastClone(clubSecuritySettings),
          coachInvitesRegistry: fastClone(coachInvitesRegistry),
          userAccessRegistry: fastClone(userAccessRegistry),
          videoLibrary: fastClone(videoLibrary),
          seasonsRegistry: fastClone(seasonsRegistry),
          archivedSeasonSnapshots: fastClone(archivedSeasonSnapshots),
          permanentPlayersRegistry: fastClone(permanentPlayersRegistry),
          docCurriculumThemes: fastClone(docCurriculumThemes),
          clubBranding: fastClone(clubBranding),
          clubNotifications: fastClone(clubNotifications),
          clubEngagement: clubEngagement !== undefined ? fastClone(clubEngagement) : undefined,
          updatedAt: Date.now()
        }
      ],
      false
    ),
    idbPutBatch('seasons', seasonRows, true),
    idbPutBatch(
      'teams',
      clubTeamsRegistry.map(t => ({
        id: getTeamDocSlug(t.name) || String(t.name),
        name: t.name,
        code: t.code,
        ageGroup: t.ageGroup || 'Youth',
        gender: t.gender || 'Coed',
        color: t.color || '',
        codeUpdatedAt: t.codeUpdatedAt || 0,
        updatedAt: t.updatedAt || t.codeUpdatedAt || 0
      })),
      true
    ),
    idbPutBatch(
      'drill_library',
      drillLibrary.map((d, idx) => ({
        id: String(d.id || ('drill_' + idx + '_' + (d.title || 'item'))),
        ...fastClone(d)
      })),
      true
    )
  ]);
  lastSyncedClubMetaIdbSig = metaSig;
}

export async function syncTeamSnapshotToIndexedDBTask(teamName: string, snapshot: Record<string, any>): Promise<void> {
  if (!teamName || !snapshot) return;
  const slug = getTeamDocSlug(teamName) || teamName;
  const teamSig = computeDataSignature({
    sessions: snapshot.sessions,
    games: snapshot.games,
    roster: snapshot.roster,
    gameRoster: snapshot.gameRoster,
    deletedSessionIds: snapshot.deletedSessionIds,
    deletedGameIds: snapshot.deletedGameIds,
    deletedPlayerIds: snapshot.deletedPlayerIds
  });
  if (lastSyncedTeamIdbSig[slug] === teamSig) {
    return;
  }

  const seasonId = getCurrentSeasonId();
  const sessions = Array.isArray(snapshot.sessions) ? snapshot.sessions : [];
  const games = Array.isArray(snapshot.games) ? snapshot.games : [];
  const roster = Array.isArray(snapshot.roster) ? snapshot.roster : [];

  await idbPutBatch(
    'app_meta',
    [
      {
        key: 'team_snapshot_' + slug,
        teamName,
        snapshot: fastClone(snapshot),
        updatedAt: Number(snapshot.updatedAt || Date.now())
      }
    ],
    false
  );

  const playerRecs: Array<Record<string, any>> = [];
  const teamRosterRecs: Array<Record<string, any>> = [];
  const evalRecs: Array<Record<string, any>> = [];
  roster.forEach((p: Record<string, any>, idx: number) => {
    if (!p) return;
    const pid = String(p.id || (slug + '_p_' + idx));
    const scopedPlayerId = slug + '::' + pid;
    const playerBase = {
      name: p.name || '',
      email: p.email || '',
      avatarUrl: p.avatarUrl || '',
      dob: p.dob || '',
      school: p.school || '',
      grade: p.grade || '',
      preferredFoot: p.preferredFoot || '',
      fitnessStatus: p.fitnessStatus || 'fit',
      fitnessNote: p.fitnessNote || '',
      rubricRole: p.rubricRole || '',
      playerIdentityId: p.playerIdentityId || '',
      trainOnly: Boolean(p.trainOnly),
      updatedAt: Number(p.updatedAt || Date.now())
    };
    playerRecs.push({
      id: scopedPlayerId,
      playerId: pid,
      ...playerBase,
      teamSlug: slug
    });
    teamRosterRecs.push({
      id: scopedPlayerId,
      seasonId,
      teamSlug: slug,
      teamName,
      playerId: pid,
      ...playerBase,
      jerseyNumber: p.jerseyNumber || '',
      positions: Array.isArray(p.positions) ? p.positions : []
    });
    if (
      p.reviews ||
      (p.evaluations && Object.keys(p.evaluations).length > 0) ||
      (Array.isArray(p.veoClips) && p.veoClips.length > 0) ||
      (Array.isArray(p.feedbackLog) && p.feedbackLog.length > 0) ||
      (Array.isArray(p.developmentGoals) && p.developmentGoals.length > 0) ||
      p.superpowers ||
      p.nextLevelFocus ||
      p.seasonGoal
    ) {
      evalRecs.push({
        id: slug + '::eval::' + pid,
        teamSlug: slug,
        playerId: pid,
        reviews: p.reviews || {},
        evaluations: p.evaluations || {},
        veoClips: p.veoClips || [],
        feedbackLog: p.feedbackLog || [],
        developmentGoals: p.developmentGoals || [],
        superpowers: p.superpowers || '',
        nextLevelFocus: p.nextLevelFocus || '',
        seasonGoal: p.seasonGoal || ''
      });
    }
  });

  const sessionRecs = sessions.map((s: Record<string, any>, idx: number) => ({
    id: String(s.id || (slug + '_s_' + idx)),
    teamSlug: slug,
    teamName,
    ...fastClone(s)
  }));
  const attendanceRecs: Array<Record<string, any>> = [];
  sessions.forEach((s: Record<string, any>, idx: number) => {
    if (Array.isArray(s.attendanceSnapshot) && s.attendanceSnapshot.length > 0) {
      attendanceRecs.push({
        id: String(s.id || (slug + '_s_' + idx)) + '::att',
        teamSlug: slug,
        eventId: s.id,
        date: s.date || '',
        records: s.attendanceSnapshot
      });
    }
  });
  const lineupRecs = games.map((g: Record<string, any>, idx: number) => ({
    id: String(g.id || (slug + '_g_' + idx)),
    teamSlug: slug,
    teamName,
    ...fastClone(g)
  }));

  const pruneStaleForSlug = async (storeName: string, nextRecs: Array<Record<string, any>>) => {
    const keepIds = new Set(nextRecs.map(r => String(r.id)));
    const existing = await idbGetAll(storeName);
    const stale = (existing || []).filter(
      (r: any) => r && r.teamSlug === slug && r.id != null && !keepIds.has(String(r.id))
    );
    await Promise.all(stale.map((r: any) => idbDelete(storeName, r.id)));
    await idbPutBatch(storeName, nextRecs, false);
  };

  await Promise.all([
    pruneStaleForSlug('players', playerRecs),
    pruneStaleForSlug('team_rosters', teamRosterRecs),
    pruneStaleForSlug('player_evaluations', evalRecs),
    pruneStaleForSlug('sessions', sessionRecs),
    pruneStaleForSlug('attendance', attendanceRecs),
    pruneStaleForSlug('lineups', lineupRecs)
  ]);
  lastSyncedTeamIdbSig[slug] = teamSig;
}

export async function migrateLegacyLocalStateToIndexedDBTask(ctx: OfflineSyncContext): Promise<boolean> {
  const idb = await openAfcDatabase();
  if (!idb) return false;
  const verMeta = await idbGet('app_meta', 'schema_version');
  if (verMeta && verMeta.value === '3.0') return true;

  const clubTeamsRegistry = ctx.getClubTeamsRegistry();
  const legacyBackup: {
    migratedFromVersion: string;
    migratedAt: string;
    clubTeamsRegistry: Array<Record<string, any>>;
    teamStates: Record<string, any>;
  } = {
    migratedFromVersion: '2.x',
    migratedAt: new Date().toISOString(),
    clubTeamsRegistry: fastClone(clubTeamsRegistry),
    teamStates: {}
  };
  clubTeamsRegistry.forEach(t => {
    try {
      const raw = JSON.parse(localStorage.getItem('afc_team_state_' + t.name) || 'null');
      if (raw) legacyBackup.teamStates[t.name] = raw;
    } catch {
      /* ignore */
    }
  });
  try {
    localStorage.setItem('afc_v2_pre_migration_safety_backup', JSON.stringify(legacyBackup));
  } catch {
    /* ignore */
  }

  await idbPutBatch('clubs', [{ id: 'v2_pre_migration_safety_backup', ...legacyBackup }], false);
  await syncClubMetaToIndexedDBTask(ctx);
  for (const tName of Object.keys(legacyBackup.teamStates)) {
    await syncTeamSnapshotToIndexedDBTask(tName, legacyBackup.teamStates[tName]);
  }
  await idbPutBatch('app_meta', [{ key: 'schema_version', value: '3.0', updatedAt: Date.now() }], false);
  return true;
}

async function reconstructTeamSnapshotFromIdbStores(teamName: string): Promise<Record<string, any> | null> {
  const slug = getTeamDocSlug(teamName);
  if (!slug) return null;
  const [teamRosterRows, playerRows, evalRows, sessionRows, lineupRows] = await Promise.all([
    idbGetAll('team_rosters'),
    idbGetAll('players'),
    idbGetAll('player_evaluations'),
    idbGetAll('sessions'),
    idbGetAll('lineups')
  ]);
  const playerById = new Map<string, Record<string, any>>();
  (playerRows || []).forEach((p: any) => {
    if (p && p.teamSlug === slug) {
      const lookupId = String(p.playerId || p.id || '');
      if (lookupId) playerById.set(lookupId, p);
    }
  });
  const evalByPlayerId = new Map<string, Record<string, any>>();
  (evalRows || []).forEach((ev: any) => {
    if (ev && ev.teamSlug === slug && ev.playerId) {
      evalByPlayerId.set(String(ev.playerId), ev);
    }
  });

  const matchingRosters = (teamRosterRows || []).filter((tr: any) => tr && tr.teamSlug === slug);
  const roster = matchingRosters.map((tr: any) => {
    const pid = String(tr.playerId || '');
    const baseP = playerById.get(pid) || {};
    const evalDoc = evalByPlayerId.get(pid) || {};
    return normalizePlayerAttendanceModel({
      id: pid,
      name: baseP.name || tr.name || '',
      email: baseP.email || tr.email || '',
      avatarUrl: baseP.avatarUrl || tr.avatarUrl || '',
      dob: baseP.dob || tr.dob || '',
      school: baseP.school || tr.school || '',
      grade: baseP.grade || tr.grade || '',
      preferredFoot: baseP.preferredFoot || tr.preferredFoot || '',
      fitnessStatus: baseP.fitnessStatus || tr.fitnessStatus || 'fit',
      fitnessNote: baseP.fitnessNote || tr.fitnessNote || '',
      rubricRole: baseP.rubricRole || tr.rubricRole || '',
      playerIdentityId: baseP.playerIdentityId || tr.playerIdentityId || '',
      trainOnly: Boolean(baseP.trainOnly ?? tr.trainOnly),
      updatedAt: Number(baseP.updatedAt || tr.updatedAt || 0),
      jerseyNumber: tr.jerseyNumber || '',
      positions: Array.isArray(tr.positions) ? [...tr.positions] : [],
      reviews: evalDoc.reviews || {},
      evaluations: evalDoc.evaluations || {},
      veoClips: evalDoc.veoClips || [],
      feedbackLog: evalDoc.feedbackLog || [],
      developmentGoals: evalDoc.developmentGoals || [],
      superpowers: evalDoc.superpowers || '',
      nextLevelFocus: evalDoc.nextLevelFocus || '',
      seasonGoal: evalDoc.seasonGoal || '',
      present: true,
      attendanceStatus: 'present',
      absenceReason: '',
      attendanceHistory: []
    });
  }).filter(p => p.name);

  const sessions = (sessionRows || [])
    .filter((s: any) => s && s.teamSlug === slug)
    .map((s: any) => {
      const clone = fastClone(s);
      delete clone.teamSlug;
      delete clone.teamName;
      return clone;
    });
  const games = (lineupRows || [])
    .filter((g: any) => g && g.teamSlug === slug)
    .map((g: any) => {
      const clone = fastClone(g);
      delete clone.teamSlug;
      delete clone.teamName;
      return clone;
    });

  if (roster.length === 0 && sessions.length === 0 && games.length === 0) {
    return null;
  }
  return {
    teamName,
    teamSlug: slug,
    sessions,
    games,
    roster,
    gameRoster: fastClone(roster),
    deletedSessionIds: {},
    deletedGameIds: {},
    deletedPlayerIds: {},
    updatedAt: Math.max(0, ...roster.map(p => Number(p.updatedAt || 0)), ...sessions.map(s => Number(s.updatedAt || 0)), ...games.map(g => Number(g.updatedAt || 0)))
  };
}

export async function hydrateTeamFromIndexedDBTask(teamName: string, ctx: OfflineSyncContext): Promise<boolean> {
  if (!teamName) return false;
  const slug = getTeamDocSlug(teamName);
  if (!slug) return false;
  const idb = await openAfcDatabase();
  if (!idb) return false;

  const metaEntry = await idbGet('app_meta', 'team_snapshot_' + slug);
  let idbSnap: Record<string, any> | null = null;
  const expectedTeamNorm = teamName.trim().toLowerCase();
  if (metaEntry && metaEntry.snapshot && typeof metaEntry.snapshot === 'object') {
    const snapTeamNorm = String(metaEntry.snapshot.teamName || metaEntry.teamName || '').trim().toLowerCase();
    const snapSlug = String(metaEntry.snapshot.teamSlug || '');
    if ((snapTeamNorm && snapTeamNorm === expectedTeamNorm) || (snapSlug && snapSlug === slug)) {
      idbSnap = metaEntry.snapshot;
    }
  }
  if (!idbSnap) {
    const reconstructed = await reconstructTeamSnapshotFromIdbStores(teamName);
    if (reconstructed) {
      idbSnap = reconstructed;
    }
  }
  if (!idbSnap) return false;

  let localSnap: Record<string, any> | null = null;
  try {
    const parsed = JSON.parse(localStorage.getItem('afc_team_state_' + teamName) || 'null');
    const parsedTeamNorm = parsed && parsed.teamName ? String(parsed.teamName).trim().toLowerCase() : '';
    const parsedSlug = parsed && parsed.teamSlug ? String(parsed.teamSlug) : '';
    if (parsed && ((parsedTeamNorm && parsedTeamNorm === expectedTeamNorm) || (parsedSlug && parsedSlug === slug))) {
      localSnap = parsed;
    }
  } catch {
    localSnap = null;
  }

  const mergedRes = mergeTeamSnapshots(localSnap, { ...idbSnap, teamName }, {
    preferCloudHydrated: ctx.hydratedCloudTeams.has(teamName)
  });
  const mergedSnap = mergedRes.merged;
  const shouldApply =
    !localSnap ||
    mergedRes.cloudAddedOrUpdated ||
    Number(mergedSnap.updatedAt || 0) > Number((localSnap && localSnap.updatedAt) || 0) ||
    (Array.isArray(mergedSnap.roster) && mergedSnap.roster.length > 0 && (!localSnap.roster || localSnap.roster.length === 0));

  if (!shouldApply) return false;
  ctx.saveTeamSnapshotLocally(teamName, mergedSnap);

  if (ctx.activeTeamName === teamName) {
    const normalizedSnap = {
      ...mergedSnap,
      sessions: fastClone(mergedSnap.sessions || []),
      games: fastClone(mergedSnap.games || []),
      roster: fastClone(mergedSnap.roster || []).map(normalizePlayerAttendanceModel),
      gameRoster: fastClone(mergedSnap.gameRoster || mergedSnap.roster || []).map(normalizePlayerAttendanceModel)
    };
    ctx.onRecoverActiveTeamState(normalizedSnap);
    if (ctx.currentUser) {
      ctx.syncMasterRosterToGameDay();
      ctx.renderCalendar();
      ctx.renderRoster();
      ctx.renderSessionParts();
      ctx.renderGameRoster();
      ctx.renderGamePitch();
      ctx.updateWorkspaceBadges();
    }
  }
  return true;
}

export async function hydrateStateFromIndexedDBTask(ctx: OfflineSyncContext): Promise<void> {
  const idb = await openAfcDatabase();
  if (!idb) return;
  const [clubRec, idbTeams, idbMeta] = await Promise.all([
    idbGet('clubs', 'ambassadors-fc'),
    idbGetAll('teams'),
    idbGetAll('app_meta')
  ]);

  if (Array.isArray(idbTeams) && idbTeams.length > 0) {
    const sec = ctx.getClubSecuritySettings();
    const removedTeamsMap =
      sec && sec.removedTeams && typeof sec.removedTeams === 'object' ? sec.removedTeams : {};
    const merged = [...ctx.getClubTeamsRegistry()];
    idbTeams.forEach(it => {
      if (!it || !it.name) return;
      const tKey = String(it.name || '').trim().toLowerCase();
      const delTs = Number(removedTeamsMap[tKey] || 0);
      const itTs = Number(it.updatedAt || it.codeUpdatedAt || 0);
      if (delTs && itTs <= delTs) return;
      const idx = merged.findIndex(m => m.name.toLowerCase() === it.name.toLowerCase());
      if (idx < 0) {
        merged.push({
          name: it.name,
          code: it.code,
          ageGroup: it.ageGroup || 'Youth',
          gender: it.gender || 'Coed',
          color: it.color || '',
          codeUpdatedAt: it.codeUpdatedAt || 0,
          updatedAt: it.updatedAt || it.codeUpdatedAt || 0
        });
      } else {
        if (Number(it.codeUpdatedAt || 0) > Number(merged[idx].codeUpdatedAt || 0)) {
          merged[idx].code = it.code;
          merged[idx].codeUpdatedAt = it.codeUpdatedAt;
        }
        if (it.color && !merged[idx].color) {
          merged[idx].color = it.color;
        }
      }
    });
    ctx.setClubTeamsRegistry(merged);
    try {
      localStorage.setItem('afc_club_teams', JSON.stringify(merged));
    } catch {
      /* ignore */
    }
  }

  if (clubRec) {
    const currVideos = ctx.getVideoLibrary();
    if (Array.isArray(clubRec.videoLibrary) && clubRec.videoLibrary.length > currVideos.length) {
      ctx.setVideoLibrary(clubRec.videoLibrary);
      if (typeof ctx.migrateTechnicalVideosToDrills === 'function') {
        ctx.migrateTechnicalVideosToDrills(true);
      }
    }
    const currSeasons = ctx.getSeasonsRegistry();
    if (clubRec.seasonsRegistry && Number(clubRec.seasonsRegistry.updatedAt || 0) > Number(currSeasons.updatedAt || 0)) {
      ctx.setSeasonsRegistry(clubRec.seasonsRegistry);
    }
    if (clubRec.archivedSeasonSnapshots && typeof clubRec.archivedSeasonSnapshots === 'object') {
      ctx.setArchivedSeasonSnapshots(Object.assign({}, ctx.getArchivedSeasonSnapshots(), clubRec.archivedSeasonSnapshots));
    }
    if (clubRec.permanentPlayersRegistry && typeof clubRec.permanentPlayersRegistry === 'object') {
      ctx.setPermanentPlayersRegistry(Object.assign({}, clubRec.permanentPlayersRegistry, ctx.getPermanentPlayersRegistry()));
    }
    const docCurriculumThemes = ctx.getDocCurriculumThemes();
    if (clubRec.docCurriculumThemes && typeof clubRec.docCurriculumThemes === 'object') {
      Object.keys(clubRec.docCurriculumThemes).forEach(mk => {
        const incoming = clubRec.docCurriculumThemes[mk];
        const curr = docCurriculumThemes[mk];
        if (incoming && (!curr || Number(incoming.updatedAt || 0) > Number(curr.updatedAt || 0))) {
          docCurriculumThemes[mk] = incoming;
        }
      });
    }
    const currBranding = ctx.getClubBranding();
    if (clubRec.clubBranding && Number(clubRec.clubBranding.updatedAt || 0) > Number(currBranding.updatedAt || 0)) {
      ctx.setClubBranding(Object.assign({}, DEFAULT_CLUB_BRANDING, clubRec.clubBranding));
      ctx.applyClubBrandingTheme();
    }
    if (Array.isArray(clubRec.clubNotifications) && clubRec.clubNotifications.length > 0) {
      const { merged } = mergeClubNotificationsLists(ctx.getClubNotifications(), clubRec.clubNotifications);
      ctx.setClubNotifications(merged);
      saveClubNotificationsLocal(merged);
    }
    if (clubRec.clubEngagement && typeof clubRec.clubEngagement === 'object' && ctx.getClubEngagement && ctx.setClubEngagement) {
      const mergedEng = mergeEngagementStores(ctx.getClubEngagement(), clubRec.clubEngagement);
      ctx.setClubEngagement(mergedEng);
      saveClubEngagementLocal(mergedEng);
    }
    ctx.saveGovernanceLocalStores();
  }

  let recoveredActiveTeam = false;
  const recoveredSlugs = new Set<string>();
  (idbMeta || []).forEach(entry => {
    if (!entry || !String(entry.key || '').startsWith('team_snapshot_') || !entry.teamName || !entry.snapshot) return;
    const expectedSlug = getTeamDocSlug(entry.teamName);
    if (!expectedSlug || entry.key !== 'team_snapshot_' + expectedSlug) return;
    const snapTeamNorm = String(entry.snapshot.teamName || entry.teamName || '').trim().toLowerCase();
    if (snapTeamNorm !== String(entry.teamName).trim().toLowerCase()) return;
    recoveredSlugs.add(expectedSlug);

    let localSnap = null;
    try {
      const parsed = JSON.parse(localStorage.getItem('afc_team_state_' + entry.teamName) || 'null');
      if (parsed && (!parsed.teamName || String(parsed.teamName).trim().toLowerCase() === snapTeamNorm)) {
        localSnap = parsed;
      }
    } catch {
      /* ignore */
    }
    const mergedRes = mergeTeamSnapshots(localSnap, entry.snapshot, {
      preferCloudHydrated: ctx.hydratedCloudTeams.has(entry.teamName)
    });
    const mergedSnap = mergedRes.merged;
    if (!localSnap || mergedRes.cloudAddedOrUpdated || Number(mergedSnap.updatedAt || 0) > Number((localSnap && localSnap.updatedAt) || 0)) {
      ctx.saveTeamSnapshotLocally(entry.teamName, mergedSnap);
      if (entry.teamName === ctx.activeTeamName) {
        const normalizedSnap = {
          ...mergedSnap,
          sessions: fastClone(mergedSnap.sessions || []),
          games: fastClone(mergedSnap.games || []),
          roster: fastClone(mergedSnap.roster || []).map(normalizePlayerAttendanceModel),
          gameRoster: fastClone(mergedSnap.gameRoster || mergedSnap.roster || []).map(normalizePlayerAttendanceModel)
        };
        ctx.onRecoverActiveTeamState(normalizedSnap);
        recoveredActiveTeam = true;
      }
    }
  });

  // Also ensure any team missing team_snapshot_<slug> recovers from normalized IDB stores when offline
  for (const t of ctx.getClubTeamsRegistry()) {
    if (!t || !t.name) continue;
    const slug = getTeamDocSlug(t.name);
    if (!slug || recoveredSlugs.has(slug)) continue;
    const didRecover = await hydrateTeamFromIndexedDBTask(t.name, ctx);
    if (didRecover && t.name === ctx.activeTeamName) recoveredActiveTeam = true;
  }

  if (recoveredActiveTeam && ctx.currentUser) {
    ctx.syncMasterRosterToGameDay();
    ctx.renderCalendar();
    ctx.renderRoster();
    ctx.renderSessionParts();
    ctx.renderGameRoster();
    ctx.renderGamePitch();
    ctx.updateWorkspaceBadges();
  }
}

export async function refreshSyncQueueCountTask(ctx: OfflineSyncContext): Promise<number> {
  const items = await idbGetAll('sync_queue');
  ctx.setPendingSyncQueueCount(items.length);
  if (ctx.isFlushingOfflineSyncQueue) {
    setCloudSyncBadgeView('syncing', 'Syncing (' + items.length + ')...', ctx.lastCloudSyncError, items.length);
  } else if (items.length > 0 || ctx.isCloudNetworkOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    const msg =
      items.length > 0
        ? 'Offline — ' + items.length + ' change' + (items.length === 1 ? '' : 's') + ' queued'
        : 'Offline (Saved Locally)';
    setCloudSyncBadgeView('error', msg, ctx.lastCloudSyncError, items.length);
  } else {
    setCloudSyncBadgeView('synced', 'Synced ✓', ctx.lastCloudSyncError, items.length);
  }
  return items.length;
}

export async function enqueueOfflineSyncOpTask(
  opType: string,
  entityKey: string,
  payload: unknown,
  ctx: OfflineSyncContext
): Promise<void> {
  const existing = await idbGetAll('sync_queue');
  const dedupeId = opType + '::' + (entityKey || 'club');
  const filtered = existing.filter(item => item && item.dedupeId !== dedupeId);
  filtered.push({
    id: dedupeId,
    dedupeId,
    opType,
    entityKey: entityKey || '',
    payload: sanitizeForFirestore(fastClone(payload)),
    createdAt: Date.now()
  });
  await idbPutBatch('sync_queue', filtered, true);
  await refreshSyncQueueCountTask(ctx);
}

export async function flushOfflineSyncQueueTask(ctx: OfflineSyncContext): Promise<void> {
  if (ctx.isFlushingOfflineSyncQueue) return;
  if (!ctx.db || ctx.isCloudNetworkOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    await refreshSyncQueueCountTask(ctx);
    return;
  }
  const queued = await idbGetAll('sync_queue');
  if (!queued.length) {
    await refreshSyncQueueCountTask(ctx);
    return;
  }
  ctx.setIsFlushingOfflineSyncQueue(true);
  setCloudSyncBadgeView('syncing', 'Syncing (' + queued.length + ')...', ctx.lastCloudSyncError, queued.length);
  const authUser = await ctx.ensureFirebaseAuthReady();
  if (!authUser) {
    ctx.setIsFlushingOfflineSyncQueue(false);
    await refreshSyncQueueCountTask(ctx);
    return;
  }

  const fb = (globalThis as any).firebase;
  let flushedCount = 0;
  for (const item of queued.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))) {
    try {
      if (item.opType === 'club_update' && item.payload) {
        const p = sanitizeForFirestore(fastClone(item.payload));
        if (fb && fb.firestore && fb.firestore.FieldValue) {
          p.updatedAt = fb.firestore.FieldValue.serverTimestamp();
        }
        const res = await Promise.allSettled(ctx.getClubDocRefs().map(ref => Promise.resolve().then(() => ref.set(p, { merge: true }))));
        if (res.some(r => r.status === 'fulfilled')) {
          await idbDelete('sync_queue', item.id);
          flushedCount++;
        }
      } else if (item.opType === 'team_update' && item.entityKey && item.payload) {
        const wrote = await ctx.writeMergedTeamSnapshotToCloud(item.entityKey, item.payload, { skipQueueFallback: true });
        if (wrote) {
          await idbDelete('sync_queue', item.id);
          flushedCount++;
        }
      }
    } catch {
      /* ignore individual queue op error */
    }
  }

  ctx.setIsFlushingOfflineSyncQueue(false);
  const remaining = await refreshSyncQueueCountTask(ctx);
  if (flushedCount > 0 && remaining === 0) {
    ctx.showToast('Reconnected — synced ' + flushedCount + ' queued offline update' + (flushedCount === 1 ? '' : 's') + '!');
  }
}

export async function cacheOfflineSidelineAssetsTask(
  savedSessions: Array<Record<string, any>>,
  drillLibrary: Array<Record<string, any>>,
  isCloudNetworkOffline: boolean
): Promise<void> {
  if (typeof caches === 'undefined' || isCloudNetworkOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  try {
    const cache = await caches.open('afc-offline-media-v3');
    const urls = new Set<string>();
    const driveIds = new Set<string>();

    const collectMediaTarget = (item: Record<string, any> | null | undefined) => {
      if (!item) return;
      const driveId = extractGoogleDriveFileId(item.driveFileId || item.gifUrl || '');
      if (driveId) {
        driveIds.add(driveId);
        return;
      }
      if (item.gifUrl && /^https?:\/\//i.test(item.gifUrl)) {
        urls.add(item.gifUrl);
      }
    };

    (savedSessions || []).forEach(s => {
      (s.parts || []).forEach((part: Record<string, any>) => collectMediaTarget(part));
    });
    (drillLibrary || []).slice(0, 40).forEach(d => collectMediaTarget(d));

    const driveIdList = Array.from(driveIds).slice(0, 40);
    for (let i = 0; i < driveIdList.length; i += 4) {
      await Promise.allSettled(driveIdList.slice(i, i + 4).map(fid => fetchAndCacheDriveBlobUrl(fid)));
    }

    await Promise.allSettled(
      Array.from(urls)
        .slice(0, 35)
        .map(async u => {
          const hit = await cache.match(u);
          if (!hit) {
            await cache.add(new Request(u, { mode: 'no-cors' })).catch(() => {});
          }
        })
    );
  } catch {
    /* ignore cache errors */
  }
}
