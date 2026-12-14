import { getTeamDocSlug, normalizeTombstoneMap } from '../../core/snapshotMerge.ts';
import { APP_VERSION, DEFAULT_CLUB_BRANDING } from '../../shared/constants.ts';
import { normalizePlayerAttendanceModel } from '../../shared/utils/evaluation.ts';
import { getDrillMediaDriveConfig, setDrillMediaDriveFolderUrl } from '../../core/drillMediaResolver.ts';

export function buildFullClubBackupPayload(params: {
  activeTeamName: string;
  isClubAdmin: boolean;
  userTeams: string[];
  currentUser: Record<string, any> | null;
  savedSessions: Array<Record<string, any>>;
  savedGames: Array<Record<string, any>>;
  rosterPlayers: Array<Record<string, any>>;
  gameRosterPlayers: Array<Record<string, any>>;
  teamFilmLinks?: Array<Record<string, any>>;
  deletedSessionIds: Record<string, number>;
  deletedGameIds: Record<string, number>;
  deletedPlayerIds: Record<string, number>;
  deletedTeamFilmIds?: Record<string, number>;
  clubTeamsRegistry: Array<Record<string, any>>;
  clubSecuritySettings: Record<string, any>;
  seasonsRegistry: Record<string, any>;
  archivedSeasonSnapshots: Record<string, any>;
  permanentPlayersRegistry: Record<string, any>;
  docCurriculumThemes: Record<string, any>;
  clubBranding: Record<string, any>;
  coachInvitesRegistry: Array<Record<string, any>>;
  userAccessRegistry: Record<string, any>;
  drillLibrary: Array<Record<string, any>>;
  videoLibrary: Array<Record<string, any>>;
  drillsGoogleSheetId: string;
  saveTeamSnapshotLocally: (teamName: string, snap: Record<string, any>) => void;
}) {
  const {
    activeTeamName,
    isClubAdmin,
    userTeams,
    currentUser,
    savedSessions,
    savedGames,
    rosterPlayers,
    gameRosterPlayers,
    teamFilmLinks = [],
    deletedSessionIds,
    deletedGameIds,
    deletedPlayerIds,
    deletedTeamFilmIds = {},
    clubTeamsRegistry,
    clubSecuritySettings,
    seasonsRegistry,
    archivedSeasonSnapshots,
    permanentPlayersRegistry,
    docCurriculumThemes,
    clubBranding,
    coachInvitesRegistry,
    userAccessRegistry,
    drillLibrary,
    videoLibrary,
    drillsGoogleSheetId,
    saveTeamSnapshotLocally
  } = params;

  if (activeTeamName) {
    saveTeamSnapshotLocally(activeTeamName, {
      teamName: activeTeamName,
      teamSlug: getTeamDocSlug(activeTeamName),
      sessions: savedSessions,
      games: savedGames,
      roster: rosterPlayers,
      gameRoster: gameRosterPlayers,
      teamFilmLinks,
      deletedSessionIds,
      deletedGameIds,
      deletedPlayerIds,
      deletedTeamFilmIds,
      updatedAt: Date.now()
    });
  }
  const teamSnapshots: Record<string, any> = {};
  const teamsToInclude = isClubAdmin
    ? clubTeamsRegistry.map(t => t.name)
    : userTeams.length > 0
      ? userTeams
      : activeTeamName
        ? [activeTeamName]
        : [];

  teamsToInclude.forEach(tName => {
    if (!tName) return;
    let snap = null;
    try {
      snap = JSON.parse(localStorage.getItem('afc_team_state_' + tName) || 'null');
    } catch {
      // ignore parse errors
    }
    if (tName === activeTeamName) {
      snap = {
        teamName: activeTeamName,
        teamSlug: getTeamDocSlug(activeTeamName),
        sessions: JSON.parse(JSON.stringify(savedSessions)),
        games: JSON.parse(JSON.stringify(savedGames)),
        roster: JSON.parse(JSON.stringify(rosterPlayers)),
        gameRoster: JSON.parse(JSON.stringify(gameRosterPlayers)),
        teamFilmLinks: JSON.parse(JSON.stringify(teamFilmLinks)),
        deletedSessionIds: Object.assign({}, deletedSessionIds),
        deletedGameIds: Object.assign({}, deletedGameIds),
        deletedPlayerIds: Object.assign({}, deletedPlayerIds),
        deletedTeamFilmIds: Object.assign({}, deletedTeamFilmIds),
        updatedAt: Date.now()
      };
    }
    if (snap) {
      teamSnapshots[tName] = snap;
    }
  });

  return {
    app: 'Ambassadors FC Training App',
    formatVersion: '1.1',
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    exportedBy: (currentUser && currentUser.email) || '',
    clubTeamsRegistry: JSON.parse(JSON.stringify(clubTeamsRegistry)),
    clubSecuritySettings: JSON.parse(JSON.stringify(clubSecuritySettings)),
    seasonsRegistry: JSON.parse(JSON.stringify(seasonsRegistry)),
    archivedSeasonSnapshots: JSON.parse(JSON.stringify(archivedSeasonSnapshots)),
    permanentPlayersRegistry: JSON.parse(JSON.stringify(permanentPlayersRegistry)),
    docCurriculumThemes: JSON.parse(JSON.stringify(docCurriculumThemes)),
    clubBranding: JSON.parse(JSON.stringify(clubBranding)),
    coachInvitesRegistry: isClubAdmin ? JSON.parse(JSON.stringify(coachInvitesRegistry)) : [],
    userAccessRegistry: isClubAdmin ? JSON.parse(JSON.stringify(userAccessRegistry)) : {},
    drillLibrary: JSON.parse(JSON.stringify(drillLibrary)),
    videoLibrary: JSON.parse(JSON.stringify(videoLibrary)),
    drillsGoogleSheetId: drillsGoogleSheetId || '',
    drillMediaDriveConfig: getDrillMediaDriveConfig(),
    teamSnapshots
  };
}

export async function restoreFullClubBackupPayload(
  backupObj: Record<string, any> | null | undefined,
  ctx: {
    isClubAdmin: boolean;
    userTeams: string[];
    activeTeamName: string;
    db: any;
    ensureInviteToken: (inv: Record<string, any>) => void;
    applyClubBrandingTheme: () => void;
    saveGovernanceLocalStores: () => void;
    migrateTechnicalVideosToDrills?: (persistNow?: boolean) => void;
    ensureFirebaseAuthReady: () => Promise<any>;
    saveTeamSnapshotLocally: (teamName: string, snap: Record<string, any>) => void;
    syncMasterRosterToGameDay: () => void;
    getTeamDocRefs: (teamName: string) => Array<{ set: (data: any, opts: any) => Promise<any> }>;
    applyAccessControlUI: () => void;
    loadTeamStateFromStorage: (teamName: string) => void;
    persistCurrentTeamState: (opts?: Record<string, any>) => Promise<any>;
    renderDrillLibrary: () => void;
    renderVideoLibrary: () => void;
    renderRoster: () => void;
    renderCalendar: () => void;
    renderSettingsPanel: () => void;
    showToast: (msg: string) => void;
    onApplyGovernance?: (patch: Record<string, any>) => void;
    onApplyLibraries?: (patch: Record<string, any>) => void;
    onApplyActiveTeamData?: (patch: Record<string, any>) => void;
  }
): Promise<void> {
  if (!backupObj || typeof backupObj !== 'object') {
    ctx.showToast('Invalid backup file format.');
    return;
  }

  if (ctx.isClubAdmin) {
    const govPatch: Record<string, any> = {};
    if (Array.isArray(backupObj.clubTeamsRegistry) && backupObj.clubTeamsRegistry.length > 0) {
      govPatch.clubTeamsRegistry = JSON.parse(JSON.stringify(backupObj.clubTeamsRegistry));
      try {
        localStorage.setItem('afc_club_teams', JSON.stringify(govPatch.clubTeamsRegistry));
      } catch {
        // ignore storage errors
      }
    }
    if (backupObj.clubSecuritySettings && typeof backupObj.clubSecuritySettings === 'object') {
      govPatch.clubSecuritySettings = {
        requireAdminApproval: backupObj.clubSecuritySettings.requireAdminApproval !== false,
        revokedTokens: Array.isArray(backupObj.clubSecuritySettings.revokedTokens)
          ? backupObj.clubSecuritySettings.revokedTokens
          : [],
        removedAccessEmails:
          backupObj.clubSecuritySettings.removedAccessEmails &&
          typeof backupObj.clubSecuritySettings.removedAccessEmails === 'object'
            ? backupObj.clubSecuritySettings.removedAccessEmails
            : {},
        removedTeams:
          backupObj.clubSecuritySettings.removedTeams &&
          typeof backupObj.clubSecuritySettings.removedTeams === 'object'
            ? backupObj.clubSecuritySettings.removedTeams
            : {},
        publicAppUrl:
          typeof backupObj.clubSecuritySettings.publicAppUrl === 'string'
            ? backupObj.clubSecuritySettings.publicAppUrl
            : '',
        updatedAt: Date.now()
      };
      try {
        localStorage.setItem('afc_club_security_settings', JSON.stringify(govPatch.clubSecuritySettings));
      } catch {
        // ignore storage errors
      }
    }
    if (backupObj.seasonsRegistry && typeof backupObj.seasonsRegistry === 'object') {
      govPatch.seasonsRegistry = JSON.parse(JSON.stringify(backupObj.seasonsRegistry));
    }
    if (backupObj.archivedSeasonSnapshots && typeof backupObj.archivedSeasonSnapshots === 'object') {
      govPatch.archivedSeasonSnapshots = JSON.parse(JSON.stringify(backupObj.archivedSeasonSnapshots));
    }
    if (backupObj.permanentPlayersRegistry && typeof backupObj.permanentPlayersRegistry === 'object') {
      govPatch.permanentPlayersRegistry = JSON.parse(JSON.stringify(backupObj.permanentPlayersRegistry));
    }
    if (backupObj.docCurriculumThemes && typeof backupObj.docCurriculumThemes === 'object') {
      govPatch.docCurriculumThemes = JSON.parse(JSON.stringify(backupObj.docCurriculumThemes));
    }
    if (backupObj.clubBranding && typeof backupObj.clubBranding === 'object') {
      govPatch.clubBranding = Object.assign({}, DEFAULT_CLUB_BRANDING, backupObj.clubBranding);
    }
    if (Array.isArray(backupObj.coachInvitesRegistry)) {
      govPatch.coachInvitesRegistry = JSON.parse(JSON.stringify(backupObj.coachInvitesRegistry)).map(
        (inv: Record<string, any>) => {
          if (inv && typeof inv === 'object') ctx.ensureInviteToken(inv);
          return inv;
        }
      );
      try {
        localStorage.setItem('afc_coach_invites', JSON.stringify(govPatch.coachInvitesRegistry));
      } catch {
        // ignore storage errors
      }
    }
    if (backupObj.userAccessRegistry && typeof backupObj.userAccessRegistry === 'object') {
      govPatch.userAccessRegistry = JSON.parse(JSON.stringify(backupObj.userAccessRegistry));
      try {
        localStorage.setItem('afc_user_access_registry', JSON.stringify(govPatch.userAccessRegistry));
      } catch {
        // ignore storage errors
      }
    }
    if (ctx.onApplyGovernance) ctx.onApplyGovernance(govPatch);
    if (govPatch.clubBranding) ctx.applyClubBrandingTheme();
    if (backupObj.drillMediaDriveConfig && typeof backupObj.drillMediaDriveConfig === 'object') {
      setDrillMediaDriveFolderUrl(
        backupObj.drillMediaDriveConfig.folderUrl || backupObj.drillMediaDriveConfig.folderId,
        {
          updatedAt: Number(backupObj.drillMediaDriveConfig.updatedAt || Date.now()),
          persistIdb: true
        }
      );
    }
    ctx.saveGovernanceLocalStores();
  }

  const libPatch: Record<string, any> = {};
  if (Array.isArray(backupObj.drillLibrary) && backupObj.drillLibrary.length > 0) {
    libPatch.drillLibrary = JSON.parse(JSON.stringify(backupObj.drillLibrary));
    try {
      localStorage.setItem('afc_drills_shared', JSON.stringify(libPatch.drillLibrary));
    } catch {
      // ignore storage errors
    }
  }
  if (Array.isArray(backupObj.videoLibrary) && backupObj.videoLibrary.length > 0) {
    libPatch.videoLibrary = JSON.parse(JSON.stringify(backupObj.videoLibrary));
    try {
      localStorage.setItem('afc_videos_shared', JSON.stringify(libPatch.videoLibrary));
    } catch {
      // ignore storage errors
    }
  }
  if (ctx.onApplyLibraries && Object.keys(libPatch).length > 0) {
    ctx.onApplyLibraries(libPatch);
  }
  if (typeof ctx.migrateTechnicalVideosToDrills === 'function') {
    ctx.migrateTechnicalVideosToDrills(true);
  }

  const snapshots =
    backupObj.teamSnapshots && typeof backupObj.teamSnapshots === 'object' ? backupObj.teamSnapshots : {};
  const restoredTeamNames = Object.keys(snapshots);
  const allowedTeams = ctx.isClubAdmin
    ? restoredTeamNames
    : restoredTeamNames.filter(t => ctx.userTeams.includes(t));
  const nowTs = Date.now();
  const cloudWrites: Array<Promise<any>> = [];

  if (ctx.db) {
    await ctx.ensureFirebaseAuthReady();
  }

  allowedTeams.forEach(tName => {
    const snap = snapshots[tName];
    if (!snap || typeof snap !== 'object') return;
    const normalizedSnap = {
      teamName: tName,
      teamSlug: getTeamDocSlug(tName),
      sessions: JSON.parse(JSON.stringify(Array.isArray(snap.sessions) ? snap.sessions : [])),
      games: JSON.parse(JSON.stringify(Array.isArray(snap.games) ? snap.games : [])),
      roster: JSON.parse(JSON.stringify(Array.isArray(snap.roster) ? snap.roster : [])).map(
        normalizePlayerAttendanceModel
      ),
      gameRoster: JSON.parse(
        JSON.stringify(Array.isArray(snap.gameRoster) ? snap.gameRoster : Array.isArray(snap.roster) ? snap.roster : [])
      ).map(normalizePlayerAttendanceModel),
      teamFilmLinks: JSON.parse(JSON.stringify(Array.isArray(snap.teamFilmLinks) ? snap.teamFilmLinks : [])),
      deletedSessionIds: normalizeTombstoneMap(snap.deletedSessionIds),
      deletedGameIds: normalizeTombstoneMap(snap.deletedGameIds),
      deletedPlayerIds: normalizeTombstoneMap(snap.deletedPlayerIds),
      deletedTeamFilmIds: normalizeTombstoneMap(snap.deletedTeamFilmIds),
      updatedAt: nowTs
    };
    ctx.saveTeamSnapshotLocally(tName, normalizedSnap);

    if (tName === ctx.activeTeamName) {
      if (ctx.onApplyActiveTeamData) ctx.onApplyActiveTeamData(normalizedSnap);
      ctx.syncMasterRosterToGameDay();
    }
    if (ctx.db) {
      ctx.getTeamDocRefs(tName).forEach(ref => {
        cloudWrites.push(ref.set(JSON.parse(JSON.stringify(normalizedSnap)), { merge: false }));
      });
    }
  });

  if (cloudWrites.length > 0) {
    await Promise.allSettled(cloudWrites);
  }
  ctx.applyAccessControlUI();
  if (ctx.activeTeamName) {
    ctx.loadTeamStateFromStorage(ctx.activeTeamName);
  }
  await ctx.persistCurrentTeamState({ immediate: true });
  ctx.renderDrillLibrary();
  ctx.renderVideoLibrary();
  ctx.renderRoster();
  ctx.renderCalendar();
  ctx.renderSettingsPanel();
  ctx.showToast('Restored backup across ' + allowedTeams.length + ' team' + (allowedTeams.length === 1 ? '' : 's') + '!');
}
