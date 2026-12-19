import {
  applyAccessControlUIView,
  buildMergedUsersDirectory as buildMergedUsersDirectoryBase,
  buildSmartRegistrationInviteUrl as buildSmartRegistrationInviteUrlBase,
  computeUserPermissions as computeUserPermissionsBase,
  ensureInviteToken,
  enterWorkspaceAsCoachTask,
  getDefaultAdminCoachTeams as getDefaultAdminCoachTeamsBase,
  getEffectiveAdminCoachTeams as getEffectiveAdminCoachTeamsBase,
  getInviteTeamsArray,
  isInviteTokenRevoked as isInviteTokenRevokedBase,
  markCoachInviteAccepted as markCoachInviteAcceptedBase,
  parseAndRedeemJoinCodes as parseAndRedeemJoinCodesBase,
  populateTeamDropdownsView,
  redeemTeamCodeForCurrentUserTask,
  removeClubAccessRecord as removeClubAccessRecordBase,
  revokeInviteToken as revokeInviteTokenBase,
  saveAdminViewModePrefs as saveAdminViewModePrefsBase,
  saveUserAccessProfile as saveUserAccessProfileBase,
  signOutCoachTask,
  switchTabView,
  updateWorkspaceBadgesView,
  validateUrlInviteTokenBannerView
} from '../../features/auth/index.ts';
import { hasVisibleDrillContent } from '../../features/drills/index.ts';
import { renderHomeWorkspaceView } from '../../features/home/index.ts';
import { getPositionScopedVideosForPlayer, resolveMatchedRosterPlayerForVideos } from '../../features/videos/index.ts';
import type { AppState } from '../appState.ts';
import { saveLastFilmSubTab } from '../routePersistence.ts';
import { showToast } from '../uiFeedback.ts';

export interface AuthRuntimeDeps {
  loadTeamStateFromStorage: (teamName: string) => void;
  persistCurrentTeamState: (options?: { immediate?: boolean }) => Promise<void>;
  syncUserRegistrationToCloud?: (
    email: string,
    profileUpdates?: Record<string, any> | null,
    inviteToken?: string
  ) => Promise<boolean>;
  refreshClubDocFromCloud?: () => Promise<void>;
  attachFirestoreClubSync: () => Promise<void>;
  syncDrillsFromGoogleSheet: () => Promise<any>;
  syncLocalDrillMediaFiles?: () => Promise<any>;
  syncDrillsFromDriveFolder?: (folderUrlOrId?: string) => Promise<any>;
  renderCalendar: () => void;
  renderRoster: () => void;
  renderSessionGameNotesBanner: () => void;
  renderSessionParts: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  renderDrillLibrary: () => void;
  renderVideoLibrary: () => void;
  renderSettingsPanel: () => void;
  updateStickyActionBar: () => void;
  refreshNotificationsBadge: () => void;
  loadSessionIntoBuilder?: (s: any) => void;
  loadGameIntoPlanner?: (g: any) => void;
  syncAllClubTeamsFromCloud?: () => Promise<any>;
  maybePromptRoleOnboarding?: () => void;
  openRoleOnboardingGuide?: (initialRole?: string) => void;
}

export function createAuthRuntime(state: AppState, deps: AuthRuntimeDeps) {
  function buildSmartRegistrationInviteUrl(inviteRecord: any) {
    return buildSmartRegistrationInviteUrlBase(
      inviteRecord,
      state.clubTeamsRegistry,
      state.clubSecuritySettings?.publicAppUrl
    );
  }

  function getPermissionsRegistryContext() {
    return {
      clubTeamsRegistry: state.clubTeamsRegistry,
      coachInvitesRegistry: state.coachInvitesRegistry,
      setCoachInvitesRegistry: (next: any[]) => {
        state.coachInvitesRegistry = next;
      },
      userAccessRegistry: state.userAccessRegistry,
      clubSecuritySettings: state.clubSecuritySettings,
      adminViewModePrefs: state.adminViewModePrefs,
      activeUserEmail: (state.currentUser && state.currentUser.email) || ''
    };
  }

  function isInviteTokenRevoked(token: string) {
    return isInviteTokenRevokedBase(token, state.clubSecuritySettings, state.coachInvitesRegistry);
  }

  function revokeInviteToken(token: string) {
    revokeInviteTokenBase(token, state.clubSecuritySettings);
  }

  function removeClubAccessRecord(rawEmail: string) {
    return removeClubAccessRecordBase(rawEmail, getPermissionsRegistryContext());
  }

  function parseAndRedeemJoinCodes(rawCodeString: string) {
    return parseAndRedeemJoinCodesBase(rawCodeString, state.clubTeamsRegistry);
  }

  function getDefaultAdminCoachTeams() {
    return getDefaultAdminCoachTeamsBase(state.clubTeamsRegistry);
  }

  function saveAdminViewModePrefs() {
    saveAdminViewModePrefsBase(state.adminViewModePrefs);
  }

  function getEffectiveAdminCoachTeams() {
    return getEffectiveAdminCoachTeamsBase(state.clubTeamsRegistry, state.adminViewModePrefs);
  }

  function computeUserPermissions(email: string, options?: { skipAdminPreview?: boolean }) {
    return computeUserPermissionsBase(email, getPermissionsRegistryContext(), options);
  }

  function saveUserAccessProfile(email: string, updates: any) {
    saveUserAccessProfileBase(email, updates, getPermissionsRegistryContext());
  }

  function markCoachInviteAccepted(email: string, displayName: string, redeemedToken: string) {
    markCoachInviteAcceptedBase(email, displayName, redeemedToken, getPermissionsRegistryContext());
  }

  function buildMergedUsersDirectory() {
    return buildMergedUsersDirectoryBase(getPermissionsRegistryContext());
  }

  function canManageMasterRosterDeletes() {
    return Boolean(state.isClubAdmin || state.currentUserRole === 'Club Admin' || state.currentUserRole === 'Head Coach');
  }

  function renderHomeWorkspace() {
    renderHomeWorkspaceView({
      activeTeamName: state.activeTeamName,
      currentUser: state.currentUser,
      currentUserRole: state.currentUserRole,
      userTeams: state.userTeams,
      userLibraryAccess: state.userLibraryAccess,
      savedSessions: state.savedSessions,
      savedGames: state.savedGames,
      rosterPlayers: state.rosterPlayers,
      drillCount: (Array.isArray(state.drillLibrary) ? state.drillLibrary : []).filter(hasVisibleDrillContent).length,
      videoCount:
        state.currentUserRole === 'Player'
          ? (() => {
              const matched = resolveMatchedRosterPlayerForVideos(state.currentUser, state.rosterPlayers, state.userAccessRegistry);
              return getPositionScopedVideosForPlayer({
                videoLibrary: state.videoLibrary,
                drillLibrary: state.drillLibrary,
                teamFilmLinks: state.teamFilmLinks,
                activeTeamName: state.activeTeamName,
                playerPositions: matched.positions,
                playerName: matched.playerName
              }).length;
            })()
          : state.videoLibrary.length,
      onSwitchTab: tabKey => switchTab(tabKey),
      onOpenSession: sess => {
        if (deps.loadSessionIntoBuilder) deps.loadSessionIntoBuilder(sess);
      },
      onOpenGame: game => {
        if (deps.loadGameIntoPlanner) deps.loadGameIntoPlanner(game);
      }
    });
  }

  function getSessionAccessContext() {
    return {
      ...getPermissionsRegistryContext(),
      get auth() {
        return state.auth;
      },
      dirtyTabTracker: state.dirtyTabTracker,
      getCurrentUser: () => state.currentUser,
      setCurrentUser: (u: any) => {
        state.currentUser = u;
      },
      setIsDemoUser: (d: boolean) => {
        state.isDemoUser = d;
      },
      setIsClubAdmin: (a: boolean) => {
        state.isClubAdmin = a;
      },
      getCurrentUserRole: () => state.currentUserRole,
      setCurrentUserRole: (r: string) => {
        state.currentUserRole = r;
      },
      getUserTeams: () => state.userTeams,
      setUserTeams: (t: string[]) => {
        state.userTeams = t;
      },
      getUserLibraryAccess: () => state.userLibraryAccess,
      setUserLibraryAccess: (acc: { drills: boolean; videos: boolean }) => {
        state.userLibraryAccess = acc;
      },
      getActiveTeamName: () => state.activeTeamName,
      setActiveTeamName: (n: string) => {
        state.activeTeamName = n;
      },
      getActiveTabKey: () => state.activeTabKey,
      setActiveTabKey: (k: string) => {
        state.activeTabKey = k;
      },
      getActiveFilmSubTab: () => state.activeFilmSubTab,
      setActiveFilmSubTab: (tab: 'club' | 'team' | 'drills') => {
        state.activeFilmSubTab = tab;
        saveLastFilmSubTab(tab);
      },
      getActiveUrlInviteToken: () => state.activeUrlInviteToken,
      setActiveUrlInviteToken: (tok: string) => {
        state.activeUrlInviteToken = tok;
      },
      canManageMasterRosterDeletes,
      clearActiveTeamMemoryLists: () => {
        state.savedSessions = [];
        state.savedGames = [];
        state.rosterPlayers = [];
        state.gameRosterPlayers = [];
        state.teamFilmLinks = [];
        state.deletedTeamFilmIds = {};
      },
      getBadgeCounts: () => ({
        gamesCount: state.savedGames.length,
        drillsCount: (Array.isArray(state.drillLibrary) ? state.drillLibrary : []).filter(hasVisibleDrillContent).length,
        videosCount:
          state.currentUserRole === 'Player'
            ? (() => {
                const matched = resolveMatchedRosterPlayerForVideos(state.currentUser, state.rosterPlayers, state.userAccessRegistry);
                return getPositionScopedVideosForPlayer({
                  videoLibrary: state.videoLibrary,
                  drillLibrary: state.drillLibrary,
                  teamFilmLinks: state.teamFilmLinks,
                  activeTeamName: state.activeTeamName,
                  playerPositions: matched.positions,
                  playerName: matched.playerName
                }).length;
              })()
            : state.videoLibrary.length,
        rosterCount: state.rosterPlayers.length
      }),
      loadTeamStateFromStorage: (teamName: string) => deps.loadTeamStateFromStorage(teamName),
      persistCurrentTeamState: (opts?: { immediate?: boolean }) => deps.persistCurrentTeamState(opts),
      syncUserRegistrationToCloud: (email: string, profileUpdates?: Record<string, any> | null, inviteToken = '') =>
        deps.syncUserRegistrationToCloud
          ? deps.syncUserRegistrationToCloud(email, profileUpdates, inviteToken)
          : Promise.resolve(false),
      refreshClubDocFromCloud: () => (deps.refreshClubDocFromCloud ? deps.refreshClubDocFromCloud() : Promise.resolve()),
      attachFirestoreClubSync: () => deps.attachFirestoreClubSync(),
      syncDrillsFromGoogleSheet: async () => {
        await deps.syncDrillsFromGoogleSheet();
      },
      syncLocalDrillMediaFiles: async () => {
        if (typeof deps.syncLocalDrillMediaFiles === 'function') {
          await deps.syncLocalDrillMediaFiles();
        }
      },
      syncDrillsFromDriveFolder: async () => {
        if (typeof deps.syncDrillsFromDriveFolder === 'function') {
          await deps.syncDrillsFromDriveFolder();
        }
      },
      saveAdminViewModePrefs: () => saveAdminViewModePrefsBase(state.adminViewModePrefs),
      syncAllClubTeamsFromCloud: () => (deps.syncAllClubTeamsFromCloud ? deps.syncAllClubTeamsFromCloud() : Promise.resolve()),
      loadSessionIntoBuilder: (sess: any) => {
        if (deps.loadSessionIntoBuilder) deps.loadSessionIntoBuilder(sess);
      },
      getSavedSessions: () => state.savedSessions,
      getCurrentEditingSessionId: () => state.currentEditingSessionId,
      getCalendarHiddenTeams: () => state.calendarHiddenTeams,
      renderCalendar: () => deps.renderCalendar(),
      renderRoster: () => deps.renderRoster(),
      renderSessionGameNotesBanner: () => deps.renderSessionGameNotesBanner(),
      renderSessionParts: () => deps.renderSessionParts(),
      renderGameRoster: () => deps.renderGameRoster(),
      renderGamePitch: () => deps.renderGamePitch(),
      renderDrillLibrary: () => deps.renderDrillLibrary(),
      renderVideoLibrary: () => deps.renderVideoLibrary(),
      renderSettingsPanel: () => deps.renderSettingsPanel(),
      updateStickyActionBar: () => deps.updateStickyActionBar(),
      refreshNotificationsBadge: () => deps.refreshNotificationsBadge(),
      maybePromptRoleOnboarding: () => {
        if (typeof deps.maybePromptRoleOnboarding === 'function') deps.maybePromptRoleOnboarding();
      },
      openRoleOnboardingGuide: (initialRole?: string) => {
        if (typeof deps.openRoleOnboardingGuide === 'function') deps.openRoleOnboardingGuide(initialRole);
      },
      renderHomeWorkspace,
      showToast
    };
  }

  function applyAccessControlUI() {
    applyAccessControlUIView(getSessionAccessContext());
  }

  function populateTeamDropdowns() {
    populateTeamDropdownsView(state.clubTeamsRegistry, state.userTeams, state.activeTeamName, state.calendarHiddenTeams);
  }

  function updateWorkspaceBadges() {
    updateWorkspaceBadgesView(getSessionAccessContext());
  }

  function switchTab(tabKey: string) {
    switchTabView(tabKey, getSessionAccessContext());
  }

  function redeemTeamCodeForCurrentUser(rawCodeInput: string) {
    return redeemTeamCodeForCurrentUserTask(rawCodeInput, getSessionAccessContext());
  }

  function enterWorkspaceAsCoach(userObj: any, isBypass = false) {
    enterWorkspaceAsCoachTask(userObj, Boolean(isBypass), getSessionAccessContext());
  }

  function signOutCoach() {
    signOutCoachTask(getSessionAccessContext());
  }

  function validateUrlInviteTokenBanner() {
    validateUrlInviteTokenBannerView(
      state.activeUrlInviteToken,
      state.coachInvitesRegistry,
      state.clubSecuritySettings
    );
  }

  return {
    ensureInviteToken,
    getInviteTeamsArray,
    buildSmartRegistrationInviteUrl,
    isInviteTokenRevoked,
    revokeInviteToken,
    removeClubAccessRecord,
    parseAndRedeemJoinCodes,
    getDefaultAdminCoachTeams,
    saveAdminViewModePrefs,
    getEffectiveAdminCoachTeams,
    computeUserPermissions,
    saveUserAccessProfile,
    markCoachInviteAccepted,
    buildMergedUsersDirectory,
    canManageMasterRosterDeletes,
    applyAccessControlUI,
    populateTeamDropdowns,
    updateWorkspaceBadges,
    switchTab,
    redeemTeamCodeForCurrentUser,
    enterWorkspaceAsCoach,
    signOutCoach,
    validateUrlInviteTokenBanner,
    renderHomeWorkspace
  };
}
