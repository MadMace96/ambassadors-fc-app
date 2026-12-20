import {
  DEFAULT_CLUB_BRANDING,
  DEFAULT_DRILLS,
  DRILLS_GOOGLE_SHEET_ID,
  FORMATIONS
} from '../shared/constants.ts';
import { createDefaultSetPieces, normalizePublicAppUrl } from '../shared/utils/index.ts';
import { ensureInviteToken, loadAdminViewModePrefs, type AdminViewModePrefs } from '../features/auth/index.ts';
import { loadCalendarHiddenTeams } from '../features/calendar/index.ts';
import { loadRecentDrillTagsMemory } from '../features/drills/index.ts';
import { computeDefaultSeasonCode } from '../features/governance/index.ts';
import { migrateTechnicalVideosToDrillsTask } from '../features/videos/index.ts';
import { createDirtyTabTracker } from './perf.ts';
import { initFirebaseClient } from './firebaseClient.ts';
import { loadAndUpgradeVersionHistoryLog, VersionHistoryEntry } from './versionLog.ts';
import { loadClubEngagementLocal, type ClubEngagementStore } from './engagementTracking.ts';
import type { ClubActivityNotification, MatchCoachingNote, MatchStatTag, TeamFilmLinkRecord } from '../shared/contracts.ts';

export interface AppState {
  // Sync / UI tracking flags
  sessionEditBannerDismissed: boolean;
  loadedEditingSessionUpdatedAt: number;
  pendingCloudConflictSession: any;
  hydratedCloudTeams: Set<string>;
  latestCloudTeamSnapshots: Record<string, any>;
  teamSyncWriteLocks: Record<string, any>;
  dirtyTabTracker: ReturnType<typeof createDirtyTabTracker>;
  lastAppliedTeamCloudSig: Record<string, string>;
  lastAppliedClubCloudSig: string;
  lastSavedLibrariesSig: string;
  drillVisibleLimit: number;
  videoVisibleLimit: number;
  lastResumeSyncAt: number;
  deletedSessionIds: Record<string, number>;
  deletedGameIds: Record<string, number>;
  deletedPlayerIds: Record<string, number>;
  deletedTeamFilmIds: Record<string, number>;
  drawerSessionAddedCount: number;
  hasUnsavedSessionChanges: boolean;
  hasUnsavedGameChanges: boolean;
  isSessionReadOnlyView: boolean;
  scrimmageEditUnlocked: boolean;
  hasPendingHeadCoachDrillWrite: boolean;

  // Firebase handles
  app: any;
  auth: any;
  db: any;
  isCloudNetworkOffline: boolean;
  firebaseCloudReadyPromise: Promise<any> | null;
  unsubscribeTeamCloudListener: (() => void) | null;
  unsubscribeSharedLibsListener: (() => void) | null;
  lastCloudSyncError: string;
  pendingSyncQueueCount: number;
  isFlushingOfflineSyncQueue: boolean;

  // User & auth state
  currentUser: any;
  isDemoUser: boolean;
  isClubAdmin: boolean;
  currentUserRole: string;
  isRegisterMode: boolean;
  activeTabKey: string;
  activeDrillCreatorFilter: { name?: string; url?: string } | null;
  latestGeneratedInviteUrl: string;
  activeUrlInviteToken: string;

  // Drills & Videos sheet sync
  drillsGoogleSheetId: string;
  drillsLiveSyncTimer: any;
  isDrillsSyncInFlight: boolean;
  recentDrillTagsMemory: string[];
  drillLibrary: any[];
  videoLibrary: any[];
  activeFilmSubTab: 'club' | 'team' | 'drills';
  teamFilmLinks: TeamFilmLinkRecord[];

  // Governance & registries
  versionHistoryLog: VersionHistoryEntry[];
  clubTeamsRegistry: any[];
  activeTeamName: string;
  userTeams: string[];
  userLibraryAccess: { drills: boolean; videos: boolean };
  coachInvitesRegistry: any[];
  userAccessRegistry: Record<string, any>;
  clubSecuritySettings: {
    requireAdminApproval: boolean;
    revokedTokens: string[];
    removedAccessEmails: Record<string, number>;
    removedTeams?: Record<string, number>;
    publicAppUrl?: string;
    updatedAt: number;
  };
  seasonsRegistry: {
    activeSeasonId: string;
    seasons: any[];
    updatedAt: number;
  };
  archivedSeasonSnapshots: Record<string, any>;
  permanentPlayersRegistry: Record<string, any>;
  docCurriculumThemes: Record<string, any>;
  clubBranding: Record<string, any>;
  clubNotifications: ClubActivityNotification[];
  clubEngagement: ClubEngagementStore;
  adminViewModePrefs: AdminViewModePrefs;
  calendarHiddenTeams: string[];

  // Team domain arrays & active editing entities
  savedSessions: any[];
  savedGames: any[];
  rosterPlayers: any[];
  gameRosterPlayers: any[];
  currentEditingGameId: string | null;
  gameLineups: { 1: any[]; 2: any[] };
  gameSubLogs: any[];
  gameMatchStatTags: MatchStatTag[];
  gameMatchNotes: MatchCoachingNote[];
  gameHalfDurations: Record<number, number>;
  gameCompletedHalves: number[];
  includeTrainOnlyInGame: boolean;
  currentEditingSessionId: string | null;
  currentSessionParts: any[];
  masterRosterStatusFilter: string;
  masterRosterPosFilter: string;
  masterRosterSortBy: 'name' | 'jersey' | 'position' | 'school' | 'dob' | 'grade';
  masterRosterSortDir: 'asc' | 'desc';
  playerProfileReturnTab: string;
  activeHalf: number;
  opponentFormation: string;
  showOpponentOverlay: boolean;
  activeSetPieceScenario: string;
  gameSetPieces: any;
  matchClockSeconds: number;
  matchClockInitialSeconds: number;
  matchClockInterval: any;
  calendarCursorDate: Date;
  calendarViewMode: string;
  pendingDeleteCalEvent: any;
  seriesDeleteArmedTimer: any;
  selectedScrimmageBenchPlayer: string | null;
  selectedScrimmageBenchPartIdx: number;
  draggedSessionPartIdx: number | null;
  activeAttendanceProfilePlayerIdx: number;
  activePlayerProfileTabKey: string;
  activeBuilderPhaseTab: string;
  hiddenBuilderPhases: Array<'devotional' | 'teamtalk' | 'warmup' | 'technical' | 'tactical' | 'scrimmage' | 'fitness'>;
  builderTabOrder: string[];
  sessionReturnTab: string;
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || 'null');
    return parsed === null ? fallback : (parsed as T);
  } catch (e) {
    return fallback;
  }
}

function ensureDefaultDrillsPresent(drillLibrary: any[]): void {
  const existingNorm = new Set(
    drillLibrary.map(d =>
      String((d && d.gifUrl) || '')
        .toLowerCase()
        .replace(/^https?:\/\/(?:raw\.githubusercontent\.com|github\.com)\/[^/]+\/[^/]+\/(?:blob\/)?[^/]+\//i, '')
        .replace(/^\.?\//, '')
    )
  );
  DEFAULT_DRILLS.forEach(def => {
    const key = String(def.gifUrl || '').toLowerCase().replace(/^\.?\//, '');
    if (!existingNorm.has(key)) {
      existingNorm.add(key);
      drillLibrary.push(Object.assign({}, def));
    }
  });
}

export function createInitialAppState(): AppState {
  const initialOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const { app, auth, db } = initFirebaseClient(initialOffline);
  const allowedBootTabs = new Set(['home', 'calendar', 'gameday', 'drills', 'videos', 'roster', 'profile', 'settings']);
  const rawTabParam = typeof window !== 'undefined' ? (new URLSearchParams(window.location.search || '').get('tab') || '').trim().toLowerCase() : '';
  const initialFilmSubTab: 'club' | 'team' | 'drills' = rawTabParam === 'drills' ? 'drills' : 'club';
  const resolvedTabParam = rawTabParam === 'home' ? 'calendar' : rawTabParam === 'drills' ? 'videos' : rawTabParam;
  const initialBootTab = allowedBootTabs.has(resolvedTabParam) ? resolvedTabParam : 'calendar';

  try {
    localStorage.setItem('afc_drills_google_sheet_id', DRILLS_GOOGLE_SHEET_ID);
  } catch { /* ignore storage quota or private-mode restrictions */ }

  const storedTeams = readLocalJson<any[] | null>('afc_club_teams', null);
  const clubTeamsRegistry =
    Array.isArray(storedTeams) && storedTeams.length > 0
      ? storedTeams
      : [
          { name: '11/12 AFC Boys', code: 'AFC-1112', ageGroup: 'U14/U15', gender: 'Boys' },
          { name: '09/10 AFC Boys', code: 'AFC-0910', ageGroup: 'U16/U17', gender: 'Boys' }
        ];

  const storedInvites = readLocalJson<any[]>('afc_coach_invites', []);
  const coachInvitesRegistry = Array.isArray(storedInvites)
    ? storedInvites.map(inv => {
        if (inv && typeof inv === 'object') ensureInviteToken(inv);
        return inv;
      })
    : [];

  const storedAccess = readLocalJson<Record<string, any>>('afc_user_access_registry', {});
  const userAccessRegistry = storedAccess && typeof storedAccess === 'object' ? storedAccess : {};

  const storedSec = readLocalJson<any>('afc_club_security_settings', null);
  const clubSecuritySettings =
    storedSec && typeof storedSec === 'object'
      ? {
          requireAdminApproval: storedSec.requireAdminApproval !== false,
          revokedTokens: Array.isArray(storedSec.revokedTokens) ? storedSec.revokedTokens : [],
          removedAccessEmails:
            storedSec.removedAccessEmails && typeof storedSec.removedAccessEmails === 'object'
              ? storedSec.removedAccessEmails
              : {},
          removedTeams:
            storedSec.removedTeams && typeof storedSec.removedTeams === 'object'
              ? storedSec.removedTeams
              : {},
          publicAppUrl: typeof storedSec.publicAppUrl === 'string' ? normalizePublicAppUrl(storedSec.publicAppUrl) : '',
          clubAdminInviteToken: typeof storedSec.clubAdminInviteToken === 'string' ? storedSec.clubAdminInviteToken : '',
          updatedAt: Number(storedSec.updatedAt || 0)
        }
      : {
          requireAdminApproval: true,
          revokedTokens: [],
          removedAccessEmails: {},
          removedTeams: {},
          publicAppUrl: '',
          clubAdminInviteToken: '',
          updatedAt: 0
        };

  const defaultSeason = computeDefaultSeasonCode();
  const storedSeasons = readLocalJson<any>('afc_seasons_registry', null);
  const seasonsRegistry =
    storedSeasons &&
    typeof storedSeasons === 'object' &&
    Array.isArray(storedSeasons.seasons) &&
    storedSeasons.seasons.length > 0
      ? storedSeasons
      : {
          activeSeasonId: defaultSeason,
          seasons: [
            {
              id: defaultSeason,
              label: defaultSeason + ' Season',
              startDate: '',
              endDate: '',
              status: 'active',
              createdAt: Date.now()
            }
          ],
          updatedAt: 0
        };

  const storedArch = readLocalJson<Record<string, any> | null>('afc_archived_season_snapshots', null);
  const archivedSeasonSnapshots = storedArch && typeof storedArch === 'object' ? storedArch : {};

  const storedPerm = readLocalJson<Record<string, any> | null>('afc_permanent_players_registry', null);
  const permanentPlayersRegistry = storedPerm && typeof storedPerm === 'object' ? storedPerm : {};

  const storedDocThemes = readLocalJson<Record<string, any> | null>('afc_doc_curriculum_themes', null);
  const docCurriculumThemes = storedDocThemes && typeof storedDocThemes === 'object' ? storedDocThemes : {};

  const storedBrand = readLocalJson<Record<string, any> | null>('afc_club_branding', null);
  const clubBranding =
    storedBrand && typeof storedBrand === 'object'
      ? Object.assign({}, DEFAULT_CLUB_BRANDING, storedBrand)
      : Object.assign({}, DEFAULT_CLUB_BRANDING);

  const storedNotifs = readLocalJson<ClubActivityNotification[] | null>('afc_club_notifications', null);
  const clubNotifications = Array.isArray(storedNotifs) ? storedNotifs : [];

  const cachedDrills = readLocalJson<any[] | null>('afc_drills_shared', null);
  const drillLibrary =
    Array.isArray(cachedDrills) && cachedDrills.length > 0 ? cachedDrills : DEFAULT_DRILLS.slice();
  ensureDefaultDrillsPresent(drillLibrary);

  const cachedVideos = readLocalJson<any[] | null>('afc_videos_shared', null);
  let videoLibrary = Array.isArray(cachedVideos) && cachedVideos.length > 0 ? cachedVideos : [];
  migrateTechnicalVideosToDrillsTask({
    getVideoLibrary: () => videoLibrary,
    setVideoLibrary: next => {
      videoLibrary = next;
    },
    drillLibrary,
    persistNow: true
  });

  const defaultSlots = FORMATIONS['4-4-2 Flat'] || [];
  const gameLineups = {
    1: defaultSlots.map((s: any, i: number) => ({ id: 'h1_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' })),
    2: defaultSlots.map((s: any, i: number) => ({ id: 'h2_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' }))
  };

  return {
    sessionEditBannerDismissed: false,
    loadedEditingSessionUpdatedAt: 0,
    pendingCloudConflictSession: null,
    hydratedCloudTeams: new Set<string>(),
    latestCloudTeamSnapshots: {},
    teamSyncWriteLocks: {},
    dirtyTabTracker: createDirtyTabTracker(initialBootTab),
    lastAppliedTeamCloudSig: {},
    lastAppliedClubCloudSig: '',
    lastSavedLibrariesSig: '',
    drillVisibleLimit: 24,
    videoVisibleLimit: 24,
    lastResumeSyncAt: 0,
    deletedSessionIds: {},
    deletedGameIds: {},
    deletedPlayerIds: {},
    deletedTeamFilmIds: {},
    drawerSessionAddedCount: 0,
    hasUnsavedSessionChanges: false,
    hasUnsavedGameChanges: false,
    isSessionReadOnlyView: false,
    scrimmageEditUnlocked: false,
    hasPendingHeadCoachDrillWrite: false,

    app,
    auth,
    db,
    isCloudNetworkOffline: initialOffline,
    firebaseCloudReadyPromise: null,
    unsubscribeTeamCloudListener: null,
    unsubscribeSharedLibsListener: null,
    lastCloudSyncError: '',
    pendingSyncQueueCount: 0,
    isFlushingOfflineSyncQueue: false,

    currentUser: null,
    isDemoUser: false,
    isClubAdmin: false,
    currentUserRole: 'Assistant Coach',
    isRegisterMode: false,
    activeTabKey: initialBootTab,
    activeDrillCreatorFilter: null,
    latestGeneratedInviteUrl: '',
    activeUrlInviteToken: '',

    drillsGoogleSheetId: DRILLS_GOOGLE_SHEET_ID,
    drillsLiveSyncTimer: null,
    isDrillsSyncInFlight: false,
    recentDrillTagsMemory: loadRecentDrillTagsMemory(),
    drillLibrary,
    videoLibrary,
    activeFilmSubTab: initialFilmSubTab,
    teamFilmLinks: [],

    versionHistoryLog: loadAndUpgradeVersionHistoryLog(),
    clubTeamsRegistry,
    activeTeamName: '',
    userTeams: [],
    userLibraryAccess: { drills: false, videos: false },
    coachInvitesRegistry,
    userAccessRegistry,
    clubSecuritySettings,
    seasonsRegistry,
    archivedSeasonSnapshots,
    permanentPlayersRegistry,
    docCurriculumThemes,
    clubBranding,
    clubNotifications,
    clubEngagement: loadClubEngagementLocal(),
    adminViewModePrefs: loadAdminViewModePrefs(),
    calendarHiddenTeams: loadCalendarHiddenTeams(),

    savedSessions: [],
    savedGames: [],
    rosterPlayers: [],
    gameRosterPlayers: [],
    currentEditingGameId: null,
    gameLineups,
    gameSubLogs: [],
    gameMatchStatTags: [],
    gameMatchNotes: [],
    gameHalfDurations: {},
    gameCompletedHalves: [],
    includeTrainOnlyInGame: false,
    currentEditingSessionId: null,
    currentSessionParts: [],
    masterRosterStatusFilter: 'ALL',
    masterRosterPosFilter: 'ALL',
    masterRosterSortBy: 'name',
    masterRosterSortDir: 'asc',
    playerProfileReturnTab: 'roster',
    activeHalf: 1,
    opponentFormation: '4-3-3',
    showOpponentOverlay: false,
    activeSetPieceScenario: 'att_corner',
    gameSetPieces: createDefaultSetPieces(),
    matchClockSeconds: 0,
    matchClockInitialSeconds: 40 * 60,
    matchClockInterval: null,
    calendarCursorDate: new Date(),
    calendarViewMode: 'month',
    pendingDeleteCalEvent: null,
    seriesDeleteArmedTimer: null,
    selectedScrimmageBenchPlayer: null,
    selectedScrimmageBenchPartIdx: -1,
    draggedSessionPartIdx: null,
    activeAttendanceProfilePlayerIdx: -1,
    activePlayerProfileTabKey: 'profile',
    activeBuilderPhaseTab: 'teamtalk',
    hiddenBuilderPhases: [],
    builderTabOrder: [],
    sessionReturnTab: 'calendar'
  };
}
