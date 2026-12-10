import {
  closeRoleOnboardingModal,
  ensureInviteToken,
  getInviteTeamsArray,
  maybePromptRoleOnboardingOnEnter,
  openRoleOnboardingModal,
  type RoleOnboardingModalContext
} from '../../features/auth/index.ts';
import { hasVisibleDrillContent, openEnlargedDiagramModalView } from '../../features/drills/index.ts';
import {
  applyClubBrandingThemeView,
  buildFullClubBackupPayload as buildFullClubBackupPayloadBase,
  computeDefaultSeasonCode,
  ensurePlayerIdentityId,
  markNotificationReadForUser,
  renderDeveloperTaxonomyManagerView,
  renderDocGovernanceSettingsView,
  renderSettingsPanelView,
  restoreFullClubBackupPayload as restoreFullClubBackupPayloadBase,
  saveClubNotificationsLocal,
  saveGovernanceLocalStoresTask,
  syncPlayerToPermanentRegistryTask,
  updateNotificationsBadgeView
} from '../../features/governance/index.ts';
import type { ClubActivityNotification, ClubNotificationKind } from '../../shared/contracts.ts';
import { normalizeHexColor, saveCalendarHiddenTeams } from '../../features/calendar/index.ts';
import {
  closePlayerLearningSuiteModal as closePlayerLearningSuiteModalBase,
  openPlayerLearningSuiteModal,
  openPlayerProfileModalController,
  recordEventAttendanceSnapshot as recordEventAttendanceSnapshotBase,
  renderPlayerLearningSuiteModal,
  renderRosterView,
  type LearningSuiteSubtab,
  type PlayerLearningSuiteContext
} from '../../features/roster/index.ts';
import { getLocalTodayIso, normalizeSchoolName, validateAndFormatDob } from '../../shared/utils/text.ts';
import {
  createBlankEvaluationWindow,
  resolveRubricRoleFromPositions
} from '../../shared/utils/evaluation.ts';
import {
  appendPlayerReflectionEntry,
  getSessionReviewSummary,
  hasUserReviewedSession,
  toggleSessionReviewedForUser
} from '../engagementTracking.ts';
import { getTeamDocSlug } from '../snapshotMerge.ts';
import type { AppState } from '../appState.ts';
import { copyTextToClipboard, openCustomConfirmModal, openCustomPromptModal, showToast } from '../uiFeedback.ts';

export interface RosterAndGovernanceRuntimeDeps {
  canManageMasterRosterDeletes: () => boolean;
  syncLiveSessionAttendanceSnapshot: () => void;
  markSessionDirty: (isDirty: boolean) => void;
  persistCurrentTeamState: (options?: { immediate?: boolean }) => Promise<void>;
  renderSessionParts: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  syncMasterRosterToGameDay: (options?: Record<string, any>) => void;
  matchDrillsForPlayerRubricGaps: (player: any) => any;
  appendDrillToCurrentSession: (d: any, options?: Record<string, any>) => any;
  renderSubLogList: () => void;
  getEffectiveAdminCoachTeams: () => string[];
  saveAdminViewModePrefs: () => void;
  applyAccessControlUI: () => void;
  syncAllClubTeamsFromCloud: () => Promise<void>;
  buildMergedUsersDirectory: () => any[];
  computeUserPermissions: (email: string, options?: { skipAdminPreview?: boolean }) => any;
  saveUserAccessProfile: (email: string, updates: any) => void;
  removeClubAccessRecord: (rawEmail: string) => any;
  isInviteTokenRevoked: (token: string) => boolean;
  revokeInviteToken: (token: string) => void;
  buildSmartRegistrationInviteUrl: (inviteRecord: any) => string;
  getCalendarVisibleTeams: () => string[];
  getCalendarTeamAccent: (teamName: string) => any;
  toggleTeamCalendarVisibility: (teamName: string, showOnCal?: boolean) => any;
  syncClubMetaToIndexedDB: () => Promise<void>;
  populateTeamDropdowns: () => void;
  renderDrillLibrary: () => void;
  renderVideoLibrary: () => void;
  renderCalendar: () => void;
  getDocThemeForMonth: (monthKey: string) => any;
  evaluateTeamDocCompliance: (teamName: string, monthKey: string) => any;
  renderSessionDocThemeBanner: () => void;
  saveTeamSnapshotLocally: (teamName: string, snapshot: Record<string, any>) => void;
  migrateTechnicalVideosToDrills: (persistNow?: boolean) => void;
  ensureFirebaseAuthReady: () => Promise<boolean>;
  getTeamDocRefs: (teamName: string) => any;
  loadTeamStateFromStorage: (teamName: string) => void;
  openDrillVideoInModal?: (part: Record<string, any>, opts?: Record<string, any>) => void;
  syncUserRegistrationToCloud?: (
    email: string,
    profileUpdates?: Record<string, any> | null,
    inviteToken?: string
  ) => Promise<boolean>;
  switchTab?: (tabKey: string) => void;
}

export function createRosterAndGovernanceRuntime(state: AppState, deps: RosterAndGovernanceRuntimeDeps) {
  function applyClubBrandingTheme() {
    applyClubBrandingThemeView(state.clubBranding);
  }

  function saveGovernanceLocalStores() {
    saveGovernanceLocalStoresTask({
      seasonsRegistry: state.seasonsRegistry,
      archivedSeasonSnapshots: state.archivedSeasonSnapshots,
      permanentPlayersRegistry: state.permanentPlayersRegistry,
      docCurriculumThemes: state.docCurriculumThemes,
      clubBranding: state.clubBranding,
      clubTaxonomy: state.clubTaxonomy
    });
  }

  function syncPlayerToPermanentRegistry(p: any, teamName?: string) {
    syncPlayerToPermanentRegistryTask(p, teamName || state.activeTeamName, {
      activeTeamName: state.activeTeamName,
      seasonsRegistry: state.seasonsRegistry,
      permanentPlayersRegistry: state.permanentPlayersRegistry
    });
  }

  function recordEventAttendanceSnapshot(eventMeta: any) {
    return recordEventAttendanceSnapshotBase(eventMeta, state.rosterPlayers, state.gameRosterPlayers);
  }

  function refreshNotificationsBadge() {
    const email = String((state.currentUser && state.currentUser.email) || '').trim().toLowerCase();
    updateNotificationsBadgeView(
      state.clubNotifications,
      state.userTeams,
      state.isClubAdmin,
      email,
      state.currentUserRole
    );
  }

  function publishActivityNotification(input: {
    kind: ClubNotificationKind;
    teamName: string;
    entityId: string;
    entityType: 'session' | 'game' | 'drill' | 'player';
    title: string;
    eventDate: string;
    eventTime?: string;
    location?: string;
    targetRoles?: string[];
  }) {
    if (!input || !input.title) return;
    const actorEmail = String((state.currentUser && state.currentUser.email) || '').trim().toLowerCase();
    const actorName = String((state.currentUser && state.currentUser.displayName) || (actorEmail ? actorEmail.split('@')[0] : 'Coaching Staff')).trim();
    const nowTs = Date.now();
    const notif: ClubActivityNotification = {
      id: 'notif_' + nowTs + '_' + Math.random().toString(36).slice(2, 7),
      kind: input.kind,
      teamName: String(input.teamName || state.activeTeamName || '').trim(),
      entityId: String(input.entityId || ''),
      entityType: input.entityType,
      title: String(input.title || 'Team Update').trim(),
      eventDate: String(input.eventDate || ''),
      eventTime: input.eventTime ? String(input.eventTime).trim() : '',
      location: input.location ? String(input.location).trim() : '',
      actorName,
      actorEmail,
      targetRoles: Array.isArray(input.targetRoles) && input.targetRoles.length > 0 ? input.targetRoles : undefined,
      createdAt: nowTs
    };
    state.clubNotifications = [notif, ...(Array.isArray(state.clubNotifications) ? state.clubNotifications : [])].slice(0, 60);
    saveClubNotificationsLocal(state.clubNotifications);
    if (actorEmail) {
      markNotificationReadForUser(actorEmail, notif.id);
    }
    refreshNotificationsBadge();
    void deps.persistCurrentTeamState();
  }

  function switchPlayerProfileTab(tabKey?: string) {
    state.activePlayerProfileTabKey = tabKey || 'profile';
    document.querySelectorAll('.profile-subtab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-profile-tab') === state.activePlayerProfileTabKey);
    });
    document.querySelectorAll<HTMLElement>('.player-profile-tabpanel').forEach(panel => {
      panel.style.display = panel.id === 'playerProfileTab-' + state.activePlayerProfileTabKey ? 'flex' : 'none';
    });
  }

  function openPlayerAttendanceModal(playerIdx: number, initialTab = 'profile', focusFieldId?: string, returnTab?: string) {
    const resolvedReturnTab = returnTab || (state.currentUserRole === 'Player' ? 'calendar' : 'roster');
    state.playerProfileReturnTab = resolvedReturnTab;
    openPlayerProfileModalController({
      playerIdx,
      initialTab,
      focusFieldId,
      returnTab: resolvedReturnTab,
      rosterPlayers: state.rosterPlayers,
      drillLibrary: state.drillLibrary,
      activeTeamName: state.activeTeamName,
      currentUser: state.currentUser,
      currentUserRole: state.currentUserRole,
      clubBranding: state.clubBranding,
      seasonsRegistry: state.seasonsRegistry,
      archivedSeasonSnapshots: state.archivedSeasonSnapshots,
      permanentPlayersRegistry: state.permanentPlayersRegistry,
      hasVisibleDrillContent,
      matchDrillsForPlayerRubricGaps: player => deps.matchDrillsForPlayerRubricGaps(player),
      appendDrillToCurrentSession: (d, opts) => deps.appendDrillToCurrentSession(d, opts),
      computeDefaultSeasonCode,
      ensurePlayerIdentityId,
      syncPlayerToPermanentRegistry: p => syncPlayerToPermanentRegistry(p, state.activeTeamName),
      syncMasterRosterToGameDay: opts => deps.syncMasterRosterToGameDay(opts),
      persistCurrentTeamState: opts => deps.persistCurrentTeamState(opts),
      onPlayerSelfProfileSaved: savedPlayer => {
        const cleanUserEmail = String((state.currentUser && state.currentUser.email) || '').trim().toLowerCase();
        const savedFields = {
          name: String(savedPlayer.name || '').trim(),
          dob: String(savedPlayer.dob || ''),
          school: String(savedPlayer.school || ''),
          grade: String(savedPlayer.grade || ''),
          preferredFoot: String(savedPlayer.preferredFoot || '')
        };
        if (cleanUserEmail) {
          syncSelfProfileToAccessRegistry(cleanUserEmail, savedFields);
          propagatePlayerSelfFieldsAcrossTeams(
            cleanUserEmail,
            [savedFields.name],
            {
              ...savedFields,
              positions: Array.isArray(savedPlayer.positions) ? savedPlayer.positions : undefined,
              rubricRole: savedPlayer.rubricRole
            },
            state.activeTeamName
          );
        }
      },
      onPlayerGoalsUpdated: (p, summaryText) => {
        publishActivityNotification({
          kind: 'player_goals_updated',
          teamName: state.activeTeamName || '',
          entityId: String(p.id || p.name || ''),
          entityType: 'player',
          title: (p.name || 'Player') + ' — ' + summaryText,
          eventDate: getLocalTodayIso(),
          targetRoles: ['Club Admin', 'Head Coach', 'Assistant Coach']
        });
      },
      renderRoster,
      renderSessionParts: () => deps.renderSessionParts(),
      renderGameRoster: () => deps.renderGameRoster(),
      renderGamePitch: () => deps.renderGamePitch(),
      renderSubLogList: () => deps.renderSubLogList(),
      openCustomPromptModal,
      showToast,
      onStateSync: (idx, tabKey) => {
        state.activeAttendanceProfilePlayerIdx = idx;
        state.activePlayerProfileTabKey = tabKey || 'profile';
      },
      onTabChange: switchPlayerProfileTab,
      onCloseProfile: () => {
        const playerAttModal = document.getElementById('playerAttendanceModal');
        if (playerAttModal) {
          playerAttModal.classList.remove('open', 'active');
        }
        const targetTab = state.playerProfileReturnTab || 'roster';
        if (typeof deps.switchTab === 'function') deps.switchTab(targetTab);
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      }
    });
  }

  function openMatchedPlayerOwnProfile(initialTab = 'idp', explicitPlayer?: Record<string, any> | null) {
    const email = String((state.currentUser && state.currentUser.email) || '').trim().toLowerCase();
    const dispName = String((state.currentUser && state.currentUser.displayName) || '').trim();
    const regProf = email && state.userAccessRegistry ? state.userAccessRegistry[email] : null;
    const regName = regProf && regProf.name ? String(regProf.name).trim() : '';

    let players = Array.isArray(state.rosterPlayers) ? state.rosterPlayers : [];
    let idx = -1;
    if (explicitPlayer) {
      idx = players.findIndex(
        p =>
          p === explicitPlayer ||
          (p && explicitPlayer.id && p.id === explicitPlayer.id) ||
          (p && explicitPlayer.name && String(p.name || '').toLowerCase() === String(explicitPlayer.name || '').toLowerCase())
      );
    }
    if (idx < 0) {
      idx = findMatchingRosterPlayer([dispName, regName]).index;
    }
    if (idx < 0) {
      const basePerms = email ? deps.computeUserPermissions(email, { skipAdminPreview: true }) : null;
      const isRealPlayerAccount = Boolean(
        basePerms && basePerms.role === 'Player' && !basePerms.isAdmin && !state.isClubAdmin
      );
      if (isRealPlayerAccount && state.activeTeamName) {
        const newRec = buildPlayerCardFromProfile({
          name: regName || dispName || (email ? email.split('@')[0] : 'Player'),
          email,
          dob: String((regProf && regProf.dob) || ''),
          school: String((regProf && regProf.school) || ''),
          grade: String((regProf && regProf.grade) || ''),
          preferredFoot: String((regProf && regProf.preferredFoot) || ''),
          avatarUrl: String((regProf && regProf.avatarUrl) || '')
        });
        state.rosterPlayers.push(newRec as any);
        players = state.rosterPlayers;
        idx = players.length - 1;
        syncPlayerToPermanentRegistry(newRec, state.activeTeamName);
        deps.syncMasterRosterToGameDay();
        void deps.persistCurrentTeamState({ immediate: true });
      } else if (players.length > 0) {
        idx = 0;
      }
    }
    if (idx < 0 || !players[idx]) {
      showToast('No roster players are loaded on this team yet.');
      return;
    }
    openPlayerAttendanceModal(idx, initialTab, undefined, 'calendar');
  }

  function buildPlayerLearningSuiteContext(): PlayerLearningSuiteContext {
    const email = String((state.currentUser && state.currentUser.email) || '').trim().toLowerCase();
    const displayName = String((state.currentUser && state.currentUser.displayName) || (email ? email.split('@')[0] : 'Player')).trim();
    return {
      currentUser: state.currentUser,
      currentUserRole: state.currentUserRole,
      activeTeamName: state.activeTeamName,
      userTeams: state.userTeams,
      savedSessions: state.savedSessions as any[],
      rosterPlayers: state.rosterPlayers as any[],
      clubEngagement: state.clubEngagement,
      drillLibrary: state.drillLibrary,
      getClubEngagement: () => state.clubEngagement,
      setClubEngagement: next => {
        state.clubEngagement = next;
      },
      persistCurrentTeamState: opts => deps.persistCurrentTeamState(opts),
      publishActivityNotification,
      getCurrentEditingSessionId: () => state.currentEditingSessionId,
      onSelectTeam: teamName => {
        deps.loadTeamStateFromStorage(teamName);
        renderPlayerLearningSuiteModal(buildPlayerLearningSuiteContext());
      },
      onSelectSession: sess => {
        if (sess && sess.id) state.currentEditingSessionId = sess.id;
      },
      isSessionReviewed: sessId => hasUserReviewedSession(state.clubEngagement, sessId, email),
      getSessionReviewSummary: sessId => getSessionReviewSummary(state.clubEngagement, sessId),
      onToggleSessionReview: sessId => {
        if (!email) {
          showToast('Sign in to mark sessions reviewed.');
          return;
        }
        const res = toggleSessionReviewedForUser(state.clubEngagement, {
          sessionId: sessId,
          teamName: state.activeTeamName || '',
          email,
          name: displayName,
          role: state.currentUserRole || 'Player'
        });
        state.clubEngagement = res.store;
        void deps.persistCurrentTeamState();
        showToast(res.reviewed ? 'Marked session as reviewed!' : 'Removed session review mark.');
      },
      openDrillVideoInModal: (part, opts) => {
        if (typeof deps.openDrillVideoInModal === 'function') {
          deps.openDrillVideoInModal(part, opts);
        }
      },
      openEnlargedDiagramModal: part => {
        openEnlargedDiagramModalView(part);
      },
      onSubmitPlayerReflection: async ({ player, session, confidence, note }) => {
        const todayIso = getLocalTodayIso();
        const nowTs = Date.now();
        const playerLabel = (player && player.name) || displayName;
        if (player) {
          if (!Array.isArray((player as any).feedbackLog)) (player as any).feedbackLog = [];
          (player as any).feedbackLog.unshift({
            id: 'fb_' + nowTs,
            date: todayIso,
            author: playerLabel,
            category: 'Player Reflection',
            note:
              '[Confidence ' +
              confidence +
              '/5]' +
              (session && session.title ? ' [' + session.title + ']' : '') +
              ' ' +
              note
          });
        }
        state.clubEngagement = appendPlayerReflectionEntry(state.clubEngagement, {
          id: 'refl_' + nowTs,
          teamName: state.activeTeamName || 'Club',
          sessionId: (session && session.id) || '',
          sessionTitle: (session && session.title) || 'Training Session',
          playerName: playerLabel,
          playerEmail: email,
          confidence,
          note,
          createdAt: nowTs
        });
        await deps.persistCurrentTeamState({ immediate: true });
        renderRoster();
        showToast('Reflection sent to your coach and added to your 360° log!');
      },
      onOpenRoleGuide: () => openRoleOnboardingGuide('Player'),
      onEditOwnProfile: matched => openMatchedPlayerOwnProfile('idp', matched as any),
      showToast
    };
  }

  function openPlayerLearningSuite(initialSession?: any, initialTab: LearningSuiteSubtab = 'session') {
    openPlayerLearningSuiteModal(buildPlayerLearningSuiteContext(), initialSession || null, initialTab);
  }

  function closePlayerLearningSuiteModal() {
    closePlayerLearningSuiteModalBase();
  }

  let lastReconciledProfilesSig = '';

  function normalizeRosterMatchName(raw: unknown): string {
    return String(raw || '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  function findMatchingRosterPlayer(candidateNames?: string[]): { player: Record<string, any> | null; index: number } {
    const email = String((state.currentUser && state.currentUser.email) || '').trim().toLowerCase();
    const dispName = String((state.currentUser && state.currentUser.displayName) || '').trim();
    const regProf = email && state.userAccessRegistry ? state.userAccessRegistry[email] : null;
    const regName = regProf && regProf.name ? String(regProf.name).trim() : '';

    const normalizedNames = Array.from(
      new Set(
        [...(Array.isArray(candidateNames) ? candidateNames : []), regName, dispName]
          .map(normalizeRosterMatchName)
          .filter(Boolean)
      )
    );

    const players = Array.isArray(state.rosterPlayers) ? state.rosterPlayers : [];
    if (email) {
      const idx = players.findIndex(p => p && String((p as any).email || '').trim().toLowerCase() === email);
      if (idx >= 0) return { player: players[idx] as Record<string, any>, index: idx };
    }
    for (const targetName of normalizedNames) {
      const idx = players.findIndex(p => p && normalizeRosterMatchName(p.name) === targetName);
      if (idx >= 0) return { player: players[idx] as Record<string, any>, index: idx };
    }
    for (const targetName of normalizedNames) {
      if (targetName.length < 3) continue;
      const matches: number[] = [];
      players.forEach((p, i) => {
        if (!p) return;
        const pEmail = String((p as any).email || '').trim().toLowerCase();
        if (email && pEmail && pEmail !== email) return;
        const pn = normalizeRosterMatchName(p.name);
        if (pn && (pn.includes(targetName) || targetName.includes(pn))) {
          matches.push(i);
        }
      });
      if (matches.length === 1) {
        const idx = matches[0];
        return { player: players[idx] as Record<string, any>, index: idx };
      }
    }
    return { player: null, index: -1 };
  }

  function findSignedInPlayerRecord(candidateNames?: string[]): Record<string, any> | null {
    return findMatchingRosterPlayer(candidateNames).player;
  }

  function buildPlayerCardFromProfile(fields: {
    name: string;
    email?: string;
    dob?: string;
    school?: string;
    grade?: string;
    preferredFoot?: string;
    avatarUrl?: string;
    positions?: string[];
    nextLevelFocus?: string;
  }): Record<string, any> {
    const cleanPositions = Array.isArray(fields.positions)
      ? Array.from(new Set(fields.positions.map(s => String(s || '').trim().toUpperCase()).filter(Boolean)))
      : [];
    const rubricRole = resolveRubricRoleFromPositions(cleanPositions);
    const rec: Record<string, any> = {
      id: 'plr_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      name: String(fields.name || 'Player').replace(/\s+/g, ' ').trim(),
      email: String(fields.email || '').trim().toLowerCase(),
      jerseyNumber: '',
      positions: cleanPositions,
      rubricRole,
      dob: String(fields.dob || ''),
      school: String(fields.school || ''),
      grade: String(fields.grade || '').trim(),
      preferredFoot: String(fields.preferredFoot || '').trim(),
      avatarUrl: String(fields.avatarUrl || ''),
      fitnessStatus: 'fit',
      fitnessNote: '',
      attendanceStatus: 'present',
      present: true,
      developmentGoals: [],
      nextLevelFocus: String(fields.nextLevelFocus || '').trim(),
      evaluations: {
        session_1: createBlankEvaluationWindow('session_1', rubricRole),
        session_2: createBlankEvaluationWindow('session_2', rubricRole),
        session_3: createBlankEvaluationWindow('session_3', rubricRole)
      },
      updatedAt: Date.now()
    };
    ensurePlayerIdentityId(rec);
    return rec;
  }

  function syncSelfProfileToAccessRegistry(email: string, updates: Record<string, any>) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) return;
    const stamped = Object.assign({}, updates, { profileUpdatedAt: Date.now() });
    deps.saveUserAccessProfile(cleanEmail, stamped);
    if (typeof deps.syncUserRegistrationToCloud === 'function') {
      void deps.syncUserRegistrationToCloud(cleanEmail, stamped, '');
    }
  }

  function propagatePlayerSelfFieldsAcrossTeams(
    email: string,
    candidateNames: string[],
    fields: Record<string, any>,
    excludeTeamName?: string
  ) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const normNames = Array.from(new Set(candidateNames.map(normalizeRosterMatchName).filter(Boolean)));
    const teamPool = Array.from(new Set([...(Array.isArray(state.userTeams) ? state.userTeams : [])]));
    const nowTs = Date.now();
    teamPool.forEach(teamName => {
      if (!teamName || teamName === excludeTeamName) return;
      try {
        const raw = localStorage.getItem('afc_team_state_' + teamName);
        if (!raw) return;
        const snap = JSON.parse(raw);
        if (!snap || typeof snap !== 'object' || !Array.isArray(snap.roster)) return;
        const matchIdx = snap.roster.findIndex((p: any) => {
          if (!p) return false;
          const pEmail = String(p.email || '').trim().toLowerCase();
          if (cleanEmail && pEmail && pEmail === cleanEmail) return true;
          const pn = normalizeRosterMatchName(p.name);
          return Boolean(pn && normNames.includes(pn));
        });
        if (matchIdx < 0) return;
        const target = snap.roster[matchIdx];
        if (cleanEmail && !target.email) target.email = cleanEmail;
        if (typeof fields.dob === 'string') target.dob = fields.dob;
        if (typeof fields.school === 'string') target.school = fields.school;
        if (typeof fields.grade === 'string') target.grade = fields.grade;
        if (typeof fields.preferredFoot === 'string' && fields.preferredFoot) target.preferredFoot = fields.preferredFoot;
        if (typeof fields.avatarUrl === 'string' && fields.avatarUrl) target.avatarUrl = fields.avatarUrl;
        if (Array.isArray(fields.positions) && fields.positions.length > 0) {
          target.positions = fields.positions;
          target.rubricRole = fields.rubricRole || resolveRubricRoleFromPositions(fields.positions);
        }
        target.updatedAt = nowTs;
        if (Array.isArray(snap.gameRoster)) {
          const gMatch = snap.gameRoster.find(
            (gp: any) => gp && ((target.id && gp.id === target.id) || normalizeRosterMatchName(gp.name) === normalizeRosterMatchName(target.name))
          );
          if (gMatch) {
            if (cleanEmail && !gMatch.email) gMatch.email = cleanEmail;
            if (typeof fields.dob === 'string') gMatch.dob = fields.dob;
            if (typeof fields.school === 'string') gMatch.school = fields.school;
            if (typeof fields.grade === 'string') gMatch.grade = fields.grade;
            if (typeof fields.preferredFoot === 'string' && fields.preferredFoot) gMatch.preferredFoot = fields.preferredFoot;
            if (typeof fields.avatarUrl === 'string' && fields.avatarUrl) gMatch.avatarUrl = fields.avatarUrl;
            gMatch.updatedAt = nowTs;
          }
        }
        snap.updatedAt = Math.max(Number(snap.updatedAt || 0), nowTs);
        deps.saveTeamSnapshotLocally(teamName, snap);
      } catch {
        /* ignore malformed snapshot */
      }
    });
  }

  function reconcileUserAccessProfilesToActiveRoster() {
    const activeTeam = String(state.activeTeamName || '').trim();
    const players = Array.isArray(state.rosterPlayers) ? state.rosterPlayers : [];
    const registry = state.userAccessRegistry && typeof state.userAccessRegistry === 'object' ? state.userAccessRegistry : {};
    if (!activeTeam || players.length === 0) return;

    const relevantEntries = Object.entries(registry)
      .map(([rawEmail, prof]) => {
        const cleanEmail = String(rawEmail || '').trim().toLowerCase();
        const rec = (prof || {}) as Record<string, any>;
        return { cleanEmail, rec };
      })
      .filter(({ cleanEmail, rec }) => {
        if (!cleanEmail || !rec || rec.role !== 'Player') return false;
        if (rec.approvalStatus === 'pending' || rec.approvalStatus === 'denied') return false;
        const hasSelfData = Boolean(
          rec.dob ||
            rec.school ||
            rec.grade ||
            rec.avatarUrl ||
            rec.preferredFoot ||
            rec.goalsText ||
            rec.nextLevelFocus ||
            (Array.isArray(rec.positions) && rec.positions.length > 0)
        );
        if (!hasSelfData) return false;
        const assignedTeams = Array.isArray(rec.teams) ? rec.teams : [];
        if (assignedTeams.length > 0 && !assignedTeams.includes(activeTeam)) {
          const emailMatched = players.some(p => p && String((p as any).email || '').trim().toLowerCase() === cleanEmail);
          if (!emailMatched) return false;
        }
        return true;
      });

    if (relevantEntries.length === 0) return;

    const sig =
      activeTeam +
      '|' +
      players.length +
      '|' +
      relevantEntries
        .map(
          ({ cleanEmail, rec }) =>
            cleanEmail +
            ':' +
            String(rec.name || '') +
            ':' +
            String(rec.dob || '') +
            ':' +
            String(rec.school || '') +
            ':' +
            String(rec.grade || '') +
            ':' +
            String(rec.preferredFoot || '') +
            ':' +
            (Array.isArray(rec.positions) ? rec.positions.join(',') : '') +
            ':' +
            String(rec.goalsText || rec.nextLevelFocus || '') +
            ':' +
            String(rec.avatarUrl ? '1' : '0') +
            ':' +
            String(rec.profileUpdatedAt || rec.updatedAt || 0)
        )
        .join(';');

    if (sig === lastReconciledProfilesSig) return;

    let anyRosterChanged = false;
    relevantEntries.forEach(({ cleanEmail, rec }) => {
      const normProfName = normalizeRosterMatchName(rec.name);
      let matched = players.find(p => p && String((p as any).email || '').trim().toLowerCase() === cleanEmail) as
        | Record<string, any>
        | undefined;
      if (!matched && normProfName) {
        const candidates = players.filter(p => {
          if (!p) return false;
          const pEmail = String((p as any).email || '').trim().toLowerCase();
          if (pEmail && pEmail !== cleanEmail) return false;
          return normalizeRosterMatchName(p.name) === normProfName;
        });
        if (candidates.length === 1) {
          matched = candidates[0] as Record<string, any>;
        }
      }
      if (!matched) return;

      const profTs = Number(rec.profileUpdatedAt || rec.updatedAt || 0);
      const playerTs = Number(matched.updatedAt || 0);
      let rowChanged = false;

      if (cleanEmail && !matched.email) {
        matched.email = cleanEmail;
        rowChanged = true;
      }

      const selfKeys: Array<'dob' | 'school' | 'grade' | 'preferredFoot' | 'avatarUrl' | 'nextLevelFocus'> = [
        'dob',
        'school',
        'grade',
        'preferredFoot',
        'avatarUrl',
        'nextLevelFocus'
      ];
      selfKeys.forEach(k => {
        const incoming = typeof rec[k] === 'string' ? rec[k].trim() : '';
        if (!incoming) return;
        const existing = typeof matched![k] === 'string' ? matched![k].trim() : '';
        if (!existing || (profTs > playerTs && existing !== incoming)) {
          matched![k] = incoming;
          rowChanged = true;
        }
      });

      const incomingPositions = Array.isArray(rec.positions)
        ? Array.from(new Set(rec.positions.map((s: unknown) => String(s || '').trim().toUpperCase()).filter(Boolean)))
        : [];
      if (incomingPositions.length > 0) {
        const existingPos = Array.isArray(matched.positions) ? matched.positions.map(String) : [];
        if (existingPos.length === 0 || (profTs > playerTs && existingPos.join(',') !== incomingPositions.join(','))) {
          matched.positions = incomingPositions;
          matched.rubricRole = resolveRubricRoleFromPositions(incomingPositions);
          rowChanged = true;
        }
      }

      if (rowChanged) {
        matched.updatedAt = Math.max(playerTs, profTs, Date.now());
        syncPlayerToPermanentRegistry(matched, activeTeam);
        anyRosterChanged = true;
      }
    });

    lastReconciledProfilesSig = sig;
    if (anyRosterChanged) {
      deps.syncMasterRosterToGameDay();
      if (state.currentUser && state.currentUserRole !== 'Player') {
        void deps.persistCurrentTeamState();
      }
    }
  }

  function buildRoleOnboardingContext(): RoleOnboardingModalContext {
    const email = String((state.currentUser && state.currentUser.email) || '').trim().toLowerCase();
    const basePerms = email ? deps.computeUserPermissions(email, { skipAdminPreview: true }) : null;
    const isBaseAdmin = Boolean(
      state.isClubAdmin || (basePerms && (basePerms.isAdmin || basePerms.role === 'Club Admin'))
    );
    return {
      currentUser: state.currentUser,
      effectiveRole: state.currentUserRole || 'Head Coach',
      isBaseAdmin,
      onPreviewPage: tab => {
        if (typeof deps.switchTab === 'function') {
          deps.switchTab(tab);
        }
      },
      onNavigateTarget: target => {
        if (target === 'learning-suite') {
          openPlayerLearningSuite(null, 'session');
          return;
        }
        if (typeof deps.switchTab === 'function') {
          deps.switchTab(target);
        }
      },
      getPlayerOnboardingDefaults: () => {
        const regProf = email && state.userAccessRegistry ? state.userAccessRegistry[email] : null;
        const regName = regProf && regProf.name ? String(regProf.name).trim() : '';
        const matched = findSignedInPlayerRecord(regName ? [regName] : undefined);
        const fallbackName = String(
          regName || (state.currentUser && state.currentUser.displayName) || (email ? email.split('@')[0] : '')
        ).trim();
        if (!matched) {
          const regDob = String((regProf && regProf.dob) || '');
          const regSchool = String((regProf && regProf.school) || '');
          const regGrade = String((regProf && regProf.grade) || '');
          const regFoot = String((regProf && regProf.preferredFoot) || '');
          const regPositions = Array.isArray(regProf && regProf.positions) ? regProf!.positions.map(String) : [];
          return {
            name: fallbackName,
            dob: regDob,
            school: regSchool,
            grade: regGrade,
            preferredFoot: regFoot,
            positions: regPositions,
            nextLevelFocus: String((regProf && (regProf.nextLevelFocus || regProf.goalsText)) || ''),
            firstGoal: String((regProf && regProf.goalsText) || ''),
            alreadyCompleted: Boolean(regDob && (regSchool || regGrade) && (regFoot || regPositions.length > 0))
          };
        }
        const goals = Array.isArray(matched.developmentGoals) ? matched.developmentGoals : [];
        const resolvedDob = String(matched.dob || (regProf && regProf.dob) || '');
        const resolvedSchool = String(matched.school || (regProf && regProf.school) || '');
        const resolvedGrade = String(matched.grade || (regProf && regProf.grade) || '');
        const resolvedFoot = String(matched.preferredFoot || (regProf && regProf.preferredFoot) || '');
        const resolvedPositions = Array.isArray(matched.positions) && matched.positions.length > 0
          ? matched.positions.map(String)
          : Array.isArray(regProf && regProf.positions)
            ? regProf!.positions.map(String)
            : [];
        return {
          name: String(matched.name || fallbackName),
          dob: resolvedDob,
          school: resolvedSchool,
          grade: resolvedGrade,
          preferredFoot: resolvedFoot,
          positions: resolvedPositions,
          nextLevelFocus: String(matched.nextLevelFocus || (regProf && (regProf.nextLevelFocus || regProf.goalsText)) || ''),
          firstGoal: goals[0] && goals[0].text ? String(goals[0].text) : '',
          alreadyCompleted: Boolean(resolvedDob && (resolvedSchool || resolvedGrade) && (resolvedFoot || resolvedPositions.length > 0))
        };
      },
      onSavePlayerOnboardingProfile: async payload => {
        const cleanName = String(payload.name || '').replace(/\s+/g, ' ').trim();
        if (!cleanName) return { ok: false, error: 'Name is required.' };
        const dobCheck = validateAndFormatDob(payload.dob);
        if (!dobCheck.valid) return { ok: false, error: dobCheck.error || 'Enter a valid Date of Birth.' };
        const schoolCheck = normalizeSchoolName(payload.school);
        if (!schoolCheck.valid) return { ok: false, error: schoolCheck.error || 'Enter a valid school name.' };

        const cleanGrade = String(payload.grade || '').trim();
        const cleanFoot = String(payload.preferredFoot || '').trim();
        const regProf = email && state.userAccessRegistry ? state.userAccessRegistry[email] : null;
        const regAvatar = String((regProf && regProf.avatarUrl) || '');

        let playerRec = findSignedInPlayerRecord([cleanName]);
        const prevName = playerRec ? String(playerRec.name || '') : '';
        const cleanPositions = Array.isArray(payload.positions)
          ? Array.from(new Set(payload.positions.map(s => String(s || '').trim().toUpperCase()).filter(Boolean)))
          : [];
        const rubricRole = resolveRubricRoleFromPositions(cleanPositions);

        if (!playerRec) {
          playerRec = buildPlayerCardFromProfile({
            name: cleanName,
            email,
            dob: dobCheck.iso,
            school: schoolCheck.value,
            grade: cleanGrade,
            preferredFoot: cleanFoot,
            avatarUrl: regAvatar,
            positions: cleanPositions,
            nextLevelFocus: payload.nextLevelFocus
          });
          state.rosterPlayers.push(playerRec as any);
        } else {
          playerRec.name = cleanName;
          if (email && !playerRec.email) playerRec.email = email;
          playerRec.dob = dobCheck.iso;
          playerRec.school = schoolCheck.value;
          playerRec.grade = cleanGrade;
          playerRec.preferredFoot = cleanFoot;
          if (regAvatar && !playerRec.avatarUrl) playerRec.avatarUrl = regAvatar;
          if (cleanPositions.length > 0) {
            playerRec.positions = cleanPositions;
            playerRec.rubricRole = rubricRole;
          }
          if (payload.nextLevelFocus) {
            playerRec.nextLevelFocus = String(payload.nextLevelFocus).trim();
          }
          playerRec.updatedAt = Date.now();
        }

        const cleanGoal = String(payload.firstGoal || '').trim();
        let addedOrUpdatedGoal = false;
        if (cleanGoal) {
          if (!Array.isArray(playerRec.developmentGoals)) playerRec.developmentGoals = [];
          const hasSame = playerRec.developmentGoals.some(
            (g: any) => g && String(g.text || '').trim().toLowerCase() === cleanGoal.toLowerCase()
          );
          if (!hasSame) {
            playerRec.developmentGoals.unshift({
              id: 'goal_' + Date.now(),
              text: cleanGoal,
              achieved: false
            });
            addedOrUpdatedGoal = true;
          }
        }

        if (email) {
          syncSelfProfileToAccessRegistry(email, {
            name: cleanName,
            dob: dobCheck.iso,
            school: schoolCheck.value,
            grade: cleanGrade,
            preferredFoot: cleanFoot
          });
          propagatePlayerSelfFieldsAcrossTeams(
            email,
            [prevName, cleanName].filter(Boolean),
            {
              dob: dobCheck.iso,
              school: schoolCheck.value,
              grade: cleanGrade,
              preferredFoot: cleanFoot,
              avatarUrl: regAvatar,
              positions: cleanPositions,
              rubricRole
            },
            state.activeTeamName
          );
        }

        syncPlayerToPermanentRegistry(playerRec, state.activeTeamName);
        deps.syncMasterRosterToGameDay(
          prevName && prevName !== cleanName ? { renamedFrom: prevName, renamedTo: cleanName } : undefined
        );
        renderRoster();
        await deps.persistCurrentTeamState({ immediate: true });
        if (addedOrUpdatedGoal || payload.nextLevelFocus) {
          publishActivityNotification({
            kind: 'player_goals_updated',
            teamName: state.activeTeamName || '',
            entityId: String(playerRec.id || playerRec.name || ''),
            entityType: 'player',
            title: cleanName + ' — ' + (addedOrUpdatedGoal ? 'Added season goal: ' + cleanGoal : 'Completed player onboarding profile'),
            eventDate: getLocalTodayIso(),
            targetRoles: ['Club Admin', 'Head Coach', 'Assistant Coach']
          });
        }
        showToast('Saved your player profile & goal!');
        return { ok: true };
      },
      showToast
    };
  }

  function openRoleOnboardingGuide(initialRole?: string) {
    openRoleOnboardingModal(buildRoleOnboardingContext(), {
      initialRole: initialRole || state.currentUserRole || 'Head Coach',
      initialStageIndex: 0
    });
  }

  function closeRoleOnboarding() {
    closeRoleOnboardingModal();
  }

  function maybePromptRoleOnboarding() {
    const email = String((state.currentUser && state.currentUser.email) || '').trim().toLowerCase();
    if (!email) return;
    const perms = deps.computeUserPermissions(email);
    if (!perms || perms.approvalStatus === 'pending' || perms.approvalStatus === 'denied') return;
    maybePromptRoleOnboardingOnEnter(buildRoleOnboardingContext());
  }

  function syncPersonalProfileToRoster(patch: {
    email: string;
    displayName: string;
    dob?: string;
    school?: string;
    grade?: string;
    preferredFoot?: string;
    positions?: string[];
    goalsText?: string;
    avatarUrl?: string;
  }) {
    const cleanEmail = String(patch.email || '').trim().toLowerCase();
    const displayName = String(patch.displayName || '').replace(/\s+/g, ' ').trim();
    const cleanPositions = Array.isArray(patch.positions)
      ? Array.from(new Set(patch.positions.map(s => String(s || '').trim().toUpperCase()).filter(Boolean)))
      : [];
    const rubricRole = cleanPositions.length > 0 ? resolveRubricRoleFromPositions(cleanPositions) : undefined;
    const cleanGoalsText = typeof patch.goalsText === 'string' ? patch.goalsText.trim() : '';
    let matched = findMatchingRosterPlayer(displayName ? [displayName] : undefined).player;
    const basePerms = cleanEmail ? deps.computeUserPermissions(cleanEmail, { skipAdminPreview: true }) : null;
    const isRealPlayerAccount = Boolean(
      basePerms && basePerms.role === 'Player' && !basePerms.isAdmin && !state.isClubAdmin
    );

    if (!matched) {
      if (isRealPlayerAccount && state.activeTeamName) {
        matched = buildPlayerCardFromProfile({
          name: displayName || (cleanEmail ? cleanEmail.split('@')[0] : 'Player'),
          email: cleanEmail,
          dob: typeof patch.dob === 'string' ? patch.dob : '',
          school: typeof patch.school === 'string' ? patch.school : '',
          grade: typeof patch.grade === 'string' ? patch.grade : '',
          preferredFoot: typeof patch.preferredFoot === 'string' ? patch.preferredFoot : '',
          positions: cleanPositions,
          nextLevelFocus: cleanGoalsText,
          avatarUrl: typeof patch.avatarUrl === 'string' ? patch.avatarUrl : ''
        });
        state.rosterPlayers.push(matched as any);
      } else {
        propagatePlayerSelfFieldsAcrossTeams(
          cleanEmail,
          displayName ? [displayName] : [],
          Object.assign({}, patch, rubricRole ? { rubricRole } : {}),
          state.activeTeamName
        );
        return;
      }
    } else {
      if (cleanEmail && !matched.email) matched.email = cleanEmail;
      if (typeof patch.dob === 'string') matched.dob = patch.dob;
      if (typeof patch.school === 'string') matched.school = patch.school;
      if (typeof patch.grade === 'string') matched.grade = patch.grade.trim();
      if (typeof patch.preferredFoot === 'string') matched.preferredFoot = patch.preferredFoot.trim();
      if (cleanPositions.length > 0 && rubricRole) {
        matched.positions = cleanPositions;
        matched.rubricRole = rubricRole;
      }
      if (typeof patch.goalsText === 'string') {
        matched.nextLevelFocus = cleanGoalsText;
      }
      if (typeof patch.avatarUrl === 'string') matched.avatarUrl = patch.avatarUrl;
      matched.updatedAt = Date.now();
    }

    let addedGoal = false;
    if (cleanGoalsText) {
      if (!Array.isArray(matched.developmentGoals)) matched.developmentGoals = [];
      const existsSame = matched.developmentGoals.some(
        (g: any) => g && String(g.text || '').trim().toLowerCase() === cleanGoalsText.toLowerCase()
      );
      if (!existsSame) {
        matched.developmentGoals.unshift({
          id: 'goal_' + Date.now(),
          text: cleanGoalsText,
          achieved: false
        });
        addedGoal = true;
      }
    }

    syncPlayerToPermanentRegistry(matched, state.activeTeamName);
    deps.syncMasterRosterToGameDay();
    propagatePlayerSelfFieldsAcrossTeams(
      cleanEmail,
      [String(matched.name || ''), displayName].filter(Boolean),
      Object.assign({}, patch, rubricRole ? { rubricRole } : {}),
      state.activeTeamName
    );
    renderRoster();
    void deps.persistCurrentTeamState({ immediate: true });
    if (addedGoal) {
      publishActivityNotification({
        kind: 'player_goals_updated',
        teamName: state.activeTeamName || '',
        entityId: String(matched.id || matched.name || ''),
        entityType: 'player',
        title: (displayName || String(matched.name || 'Player')) + ' — Updated Goal: ' + cleanGoalsText,
        eventDate: getLocalTodayIso(),
        targetRoles: ['Club Admin', 'Head Coach', 'Assistant Coach']
      });
    }
  }

  function renderRoster() {
    reconcileUserAccessProfilesToActiveRoster();
    renderRosterView({
      rosterPlayers: state.rosterPlayers,
      activeTeamName: state.activeTeamName,
      masterRosterStatusFilter: state.masterRosterStatusFilter,
      masterRosterPosFilter: state.masterRosterPosFilter,
      masterRosterSortBy: state.masterRosterSortBy,
      masterRosterSortDir: state.masterRosterSortDir,
      currentUserRole: state.currentUserRole,
      isSessionReadOnlyView: state.isSessionReadOnlyView,
      deletedPlayerIds: state.deletedPlayerIds,
      canManageMasterRosterDeletes: () => deps.canManageMasterRosterDeletes(),
      onSortChange: sortKey => {
        if (state.masterRosterSortBy === sortKey) {
          state.masterRosterSortDir = state.masterRosterSortDir === 'asc' ? 'desc' : 'asc';
        } else {
          state.masterRosterSortBy = sortKey;
          state.masterRosterSortDir = 'asc';
        }
        renderRoster();
      },
      syncLiveSessionAttendanceSnapshot: () => deps.syncLiveSessionAttendanceSnapshot(),
      markSessionDirty: isDirty => deps.markSessionDirty(isDirty),
      persistCurrentTeamState: opts => deps.persistCurrentTeamState(opts),
      renderRoster,
      renderSessionParts: () => deps.renderSessionParts(),
      renderGameRoster: () => deps.renderGameRoster(),
      renderGamePitch: () => deps.renderGamePitch(),
      syncMasterRosterToGameDay: opts => deps.syncMasterRosterToGameDay(opts),
      openPlayerAttendanceModal,
      showToast
    });
  }

  function getTeamWorkspaceSummary(teamName: string): { sessions: number; games: number; roster: number } {
    if (teamName === state.activeTeamName) {
      return {
        sessions: Array.isArray(state.savedSessions) ? state.savedSessions.length : 0,
        games: Array.isArray(state.savedGames) ? state.savedGames.length : 0,
        roster: Array.isArray(state.rosterPlayers) ? state.rosterPlayers.length : 0
      };
    }
    try {
      const snap = JSON.parse(localStorage.getItem('afc_team_state_' + teamName) || 'null');
      if (snap && typeof snap === 'object') {
        return {
          sessions: Array.isArray(snap.sessions) ? snap.sessions.length : 0,
          games: Array.isArray(snap.games) ? snap.games.length : 0,
          roster: Array.isArray(snap.roster) ? snap.roster.length : 0
        };
      }
    } catch {
      /* ignore */
    }
    return { sessions: 0, games: 0, roster: 0 };
  }

  function updateTeamDetails(
    oldTeamName: string,
    updates: { name: string; code: string; ageGroup: string; gender: string; color?: string }
  ): { ok: boolean; error?: string } {
    if (!state.isClubAdmin) {
      return { ok: false, error: 'Only Club Admins can edit team details.' };
    }
    const targetObj = state.clubTeamsRegistry.find(ct => ct && ct.name === oldTeamName);
    if (!targetObj) {
      return { ok: false, error: 'Team not found.' };
    }
    const nextName = String(updates.name || '').trim();
    const nextCode = String(updates.code || '').trim().toUpperCase();
    const nextAgeGroup = String(updates.ageGroup || '').trim() || 'Youth';
    const nextGender = String(updates.gender || '').trim() || 'Coed';
    const nextColor = normalizeHexColor(updates.color);

    if (!nextName) {
      return { ok: false, error: 'Please enter a team name.' };
    }
    if (!nextCode || nextCode.length < 3) {
      return { ok: false, error: 'Team code must be at least 3 characters.' };
    }
    const duplicateName = state.clubTeamsRegistry.find(
      ct => ct && ct.name !== oldTeamName && String(ct.name || '').trim().toLowerCase() === nextName.toLowerCase()
    );
    if (duplicateName) {
      return { ok: false, error: 'A team named "' + nextName + '" already exists.' };
    }
    const duplicateCode = state.clubTeamsRegistry.find(
      ct => ct && ct.name !== oldTeamName && String(ct.code || '').trim().toUpperCase() === nextCode
    );
    if (duplicateCode) {
      return { ok: false, error: 'Code "' + nextCode + '" is already used by ' + duplicateCode.name + '.' };
    }

    const nowTs = Date.now();
    const isRenamed = nextName !== oldTeamName;

    targetObj.name = nextName;
    targetObj.code = nextCode;
    targetObj.ageGroup = nextAgeGroup;
    targetObj.gender = nextGender;
    if (nextColor) targetObj.color = nextColor;
    targetObj.codeUpdatedAt = nowTs;
    targetObj.updatedAt = nowTs;

    if (isRenamed) {
      if (!state.clubSecuritySettings.removedTeams || typeof state.clubSecuritySettings.removedTeams !== 'object') {
        state.clubSecuritySettings.removedTeams = {};
      }
      state.clubSecuritySettings.removedTeams[oldTeamName.toLowerCase()] = nowTs;
      delete state.clubSecuritySettings.removedTeams[nextName.toLowerCase()];
      state.clubSecuritySettings.updatedAt = nowTs;

      state.userTeams = state.userTeams.map(t => (t === oldTeamName ? nextName : t));
      state.calendarHiddenTeams = state.calendarHiddenTeams.map(t => (t === oldTeamName ? nextName : t));
      saveCalendarHiddenTeams(state.calendarHiddenTeams);

      if (Array.isArray(state.adminViewModePrefs.coachTeams)) {
        state.adminViewModePrefs.coachTeams = state.adminViewModePrefs.coachTeams.map(t =>
          t === oldTeamName ? nextName : t
        );
        deps.saveAdminViewModePrefs();
      }

      Object.keys(state.userAccessRegistry || {}).forEach(em => {
        const prof = state.userAccessRegistry[em];
        if (!prof || typeof prof !== 'object') return;
        let touched = false;
        if (Array.isArray(prof.teams) && prof.teams.includes(oldTeamName)) {
          prof.teams = Array.from(new Set(prof.teams.map((t: string) => (t === oldTeamName ? nextName : t))));
          touched = true;
        }
        if (Array.isArray(prof.requestedTeams) && prof.requestedTeams.includes(oldTeamName)) {
          prof.requestedTeams = Array.from(
            new Set(prof.requestedTeams.map((t: string) => (t === oldTeamName ? nextName : t)))
          );
          touched = true;
        }
        if (touched) prof.updatedAt = nowTs;
      });

      (state.coachInvitesRegistry || []).forEach(inv => {
        if (!inv || typeof inv !== 'object') return;
        if (Array.isArray(inv.teams) && inv.teams.includes(oldTeamName)) {
          inv.teams = Array.from(new Set(inv.teams.map((t: string) => (t === oldTeamName ? nextName : t))));
          inv.updatedAt = nowTs;
        }
        if (inv.teamName === oldTeamName) {
          inv.teamName = nextName;
          inv.updatedAt = nowTs;
        }
      });

      Object.keys(state.permanentPlayersRegistry || {}).forEach(pid => {
        const rec = state.permanentPlayersRegistry[pid];
        if (!rec || typeof rec !== 'object') return;
        if (rec.homeTeam === oldTeamName) rec.homeTeam = nextName;
        if (Array.isArray(rec.teamHistory)) {
          rec.teamHistory = rec.teamHistory.map((h: any) =>
            h && h.teamName === oldTeamName ? Object.assign({}, h, { teamName: nextName }) : h
          );
        }
      });

      (state.clubNotifications || []).forEach(n => {
        if (n && n.teamName === oldTeamName) n.teamName = nextName;
      });

      try {
        const existingSnap = JSON.parse(localStorage.getItem('afc_team_state_' + oldTeamName) || 'null');
        if (existingSnap && typeof existingSnap === 'object') {
          existingSnap.teamName = nextName;
          existingSnap.teamSlug = getTeamDocSlug(nextName);
          existingSnap.updatedAt = nowTs;
          deps.saveTeamSnapshotLocally(nextName, existingSnap);
        }
        localStorage.removeItem('afc_team_state_' + oldTeamName);
      } catch {
        /* ignore */
      }

      if (state.activeTeamName === oldTeamName) {
        state.activeTeamName = nextName;
      }
    }

    try {
      localStorage.setItem('afc_club_teams', JSON.stringify(state.clubTeamsRegistry));
      localStorage.setItem('afc_club_security_settings', JSON.stringify(state.clubSecuritySettings));
    } catch {
      /* ignore */
    }
    void deps.syncClubMetaToIndexedDB();
    deps.applyAccessControlUI();
    deps.populateTeamDropdowns();
    void deps.persistCurrentTeamState({ immediate: true });
    deps.renderCalendar();
    renderRoster();
    renderSettingsPanel();
    return { ok: true };
  }

  function updateTeamColor(teamName: string, colorHex: string): { ok: boolean; error?: string } {
    if (!state.isClubAdmin) {
      return { ok: false, error: 'Only Club Admins can change team colors.' };
    }
    const targetObj = state.clubTeamsRegistry.find(ct => ct && ct.name === teamName);
    if (!targetObj) {
      return { ok: false, error: 'Team not found.' };
    }
    const cleanHex = normalizeHexColor(colorHex);
    if (!cleanHex) {
      return { ok: false, error: 'Please choose a valid hex color.' };
    }
    if (normalizeHexColor(targetObj.color) === cleanHex) {
      return { ok: true };
    }
    targetObj.color = cleanHex;
    targetObj.updatedAt = Date.now();
    try {
      localStorage.setItem('afc_club_teams', JSON.stringify(state.clubTeamsRegistry));
    } catch {
      /* ignore */
    }
    void deps.syncClubMetaToIndexedDB();
    void deps.persistCurrentTeamState({ immediate: true });
    deps.renderCalendar();
    renderSettingsPanel();
    return { ok: true };
  }

  function deleteTeamFromClub(teamName: string): { ok: boolean; error?: string } {
    if (!state.isClubAdmin) {
      return { ok: false, error: 'Only Club Admins can delete teams.' };
    }
    if (state.clubTeamsRegistry.length <= 1) {
      return { ok: false, error: 'Keep at least one team in the club.' };
    }
    const idx = state.clubTeamsRegistry.findIndex(ct => ct && ct.name === teamName);
    if (idx < 0) {
      return { ok: false, error: 'Team not found.' };
    }

    const nowTs = Date.now();
    state.clubTeamsRegistry.splice(idx, 1);
    if (!state.clubSecuritySettings.removedTeams || typeof state.clubSecuritySettings.removedTeams !== 'object') {
      state.clubSecuritySettings.removedTeams = {};
    }
    state.clubSecuritySettings.removedTeams[teamName.toLowerCase()] = nowTs;
    state.clubSecuritySettings.updatedAt = nowTs;

    state.userTeams = state.userTeams.filter(t => t !== teamName);
    if (state.userTeams.length === 0 && state.clubTeamsRegistry.length > 0) {
      state.userTeams = [state.clubTeamsRegistry[0].name];
    }
    state.calendarHiddenTeams = state.calendarHiddenTeams.filter(t => t !== teamName);
    saveCalendarHiddenTeams(state.calendarHiddenTeams);

    if (Array.isArray(state.adminViewModePrefs.coachTeams)) {
      const nextCoachTeams = state.adminViewModePrefs.coachTeams.filter(t => t !== teamName);
      state.adminViewModePrefs.coachTeams =
        nextCoachTeams.length > 0
          ? nextCoachTeams
          : state.clubTeamsRegistry[0]
            ? [state.clubTeamsRegistry[0].name]
            : [];
      deps.saveAdminViewModePrefs();
    }

    Object.keys(state.userAccessRegistry || {}).forEach(em => {
      const prof = state.userAccessRegistry[em];
      if (!prof || typeof prof !== 'object') return;
      if (Array.isArray(prof.teams)) {
        prof.teams = prof.teams.filter((t: string) => t !== teamName);
        prof.updatedAt = nowTs;
      }
      if (Array.isArray(prof.requestedTeams)) {
        prof.requestedTeams = prof.requestedTeams.filter((t: string) => t !== teamName);
      }
    });

    (state.coachInvitesRegistry || []).forEach(inv => {
      if (!inv || typeof inv !== 'object') return;
      if (Array.isArray(inv.teams)) {
        inv.teams = inv.teams.filter((t: string) => t !== teamName);
        inv.updatedAt = nowTs;
      }
    });

    try {
      localStorage.removeItem('afc_team_state_' + teamName);
      localStorage.setItem('afc_club_teams', JSON.stringify(state.clubTeamsRegistry));
      localStorage.setItem('afc_club_security_settings', JSON.stringify(state.clubSecuritySettings));
    } catch {
      /* ignore */
    }

    if (state.activeTeamName === teamName) {
      const nextActive = state.userTeams[0] || (state.clubTeamsRegistry[0] && state.clubTeamsRegistry[0].name) || '';
      if (nextActive) {
        deps.loadTeamStateFromStorage(nextActive);
      } else {
        state.activeTeamName = '';
      }
    }

    void deps.syncClubMetaToIndexedDB();
    deps.applyAccessControlUI();
    deps.populateTeamDropdowns();
    void deps.persistCurrentTeamState({ immediate: true });
    deps.renderCalendar();
    renderRoster();
    renderSettingsPanel();
    return { ok: true };
  }

  function renderSettingsPanel() {
    renderSettingsPanelView({
      currentUser: state.currentUser,
      isClubAdmin: state.isClubAdmin,
      userTeams: state.userTeams,
      adminViewModePrefs: state.adminViewModePrefs,
      clubSecuritySettings: state.clubSecuritySettings,
      userAccessRegistry: state.userAccessRegistry,
      coachInvitesRegistry: state.coachInvitesRegistry,
      clubTeamsRegistry: state.clubTeamsRegistry,
      versionHistoryLog: state.versionHistoryLog,
      getEffectiveAdminCoachTeams: () => deps.getEffectiveAdminCoachTeams(),
      saveAdminViewModePrefs: () => deps.saveAdminViewModePrefs(),
      applyAccessControlUI: () => deps.applyAccessControlUI(),
      syncAllClubTeamsFromCloud: () => deps.syncAllClubTeamsFromCloud(),
      buildMergedUsersDirectory: () => deps.buildMergedUsersDirectory(),
      computeUserPermissions: (email, options) => deps.computeUserPermissions(email, options),
      saveUserAccessProfile: (email, updates) => deps.saveUserAccessProfile(email, updates),
      syncUserRegistrationToCloud: (email, profileUpdates, inviteToken) =>
        typeof deps.syncUserRegistrationToCloud === 'function'
          ? deps.syncUserRegistrationToCloud(email, profileUpdates, inviteToken)
          : Promise.resolve(false),
      removeClubAccessRecord: rawEmail => deps.removeClubAccessRecord(rawEmail),
      ensureInviteToken,
      isInviteTokenRevoked: token => deps.isInviteTokenRevoked(token),
      revokeInviteToken: token => deps.revokeInviteToken(token),
      getInviteTeamsArray,
      buildSmartRegistrationInviteUrl: inv => deps.buildSmartRegistrationInviteUrl(inv),
      getCalendarVisibleTeams: () => deps.getCalendarVisibleTeams(),
      getCalendarTeamAccent: t => deps.getCalendarTeamAccent(t),
      toggleTeamCalendarVisibility: (t, show) => deps.toggleTeamCalendarVisibility(t, show),
      syncClubMetaToIndexedDB: () => deps.syncClubMetaToIndexedDB(),
      populateTeamDropdowns: () => deps.populateTeamDropdowns(),
      persistCurrentTeamState: () => deps.persistCurrentTeamState(),
      renderDrillLibrary: () => deps.renderDrillLibrary(),
      renderVideoLibrary: () => deps.renderVideoLibrary(),
      renderRoster,
      renderCalendar: () => deps.renderCalendar(),
      renderDocGovernanceSettings,
      getTeamWorkspaceSummary,
      updateTeamDetails,
      updateTeamColor,
      deleteTeamFromClub,
      openCustomConfirmModal,
      openRoleOnboardingGuide,
      getMatchedSignedInPlayerProfile: () => findSignedInPlayerRecord(),
      onSyncPersonalProfileToRoster: syncPersonalProfileToRoster,
      copyTextToClipboard,
      showToast
    });
    renderDeveloperTaxonomyManagerView({
      isClubAdmin: state.isClubAdmin,
      clubTaxonomy: state.clubTaxonomy,
      drillLibrary: state.drillLibrary,
      videoLibrary: state.videoLibrary,
      recentDrillTags: state.recentDrillTagsMemory,
      saveGovernanceLocalStores,
      persistCurrentTeamState: opts => deps.persistCurrentTeamState(opts),
      renderDrillLibrary: () => deps.renderDrillLibrary(),
      renderVideoLibrary: () => deps.renderVideoLibrary(),
      renderSessionParts: () => deps.renderSessionParts(),
      openCustomConfirmModal,
      showToast
    });
  }

  function renderDocGovernanceSettings() {
    renderDocGovernanceSettingsView({
      isClubAdmin: state.isClubAdmin,
      seasonsRegistry: state.seasonsRegistry,
      archivedSeasonSnapshots: state.archivedSeasonSnapshots,
      clubBranding: state.clubBranding,
      docCurriculumThemes: state.docCurriculumThemes,
      clubTeamsRegistry: state.clubTeamsRegistry,
      computeDefaultSeasonCode,
      getDocThemeForMonth: monthKey => deps.getDocThemeForMonth(monthKey),
      evaluateTeamDocCompliance: (t, m) => deps.evaluateTeamDocCompliance(t, m),
      saveGovernanceLocalStores,
      persistCurrentTeamState: () => {
        void deps.persistCurrentTeamState();
      },
      renderCalendar: () => deps.renderCalendar(),
      renderSessionDocThemeBanner: () => deps.renderSessionDocThemeBanner(),
      showToast
    });
  }

  function buildFullClubBackupPayload() {
    return buildFullClubBackupPayloadBase({
      activeTeamName: state.activeTeamName,
      isClubAdmin: state.isClubAdmin,
      userTeams: state.userTeams,
      currentUser: state.currentUser,
      savedSessions: state.savedSessions,
      savedGames: state.savedGames,
      rosterPlayers: state.rosterPlayers,
      gameRosterPlayers: state.gameRosterPlayers,
      deletedSessionIds: state.deletedSessionIds,
      deletedGameIds: state.deletedGameIds,
      deletedPlayerIds: state.deletedPlayerIds,
      clubTeamsRegistry: state.clubTeamsRegistry,
      clubSecuritySettings: state.clubSecuritySettings,
      seasonsRegistry: state.seasonsRegistry,
      archivedSeasonSnapshots: state.archivedSeasonSnapshots,
      permanentPlayersRegistry: state.permanentPlayersRegistry,
      docCurriculumThemes: state.docCurriculumThemes,
      clubBranding: state.clubBranding,
      clubTaxonomy: state.clubTaxonomy,
      coachInvitesRegistry: state.coachInvitesRegistry,
      userAccessRegistry: state.userAccessRegistry,
      drillLibrary: state.drillLibrary,
      videoLibrary: state.videoLibrary,
      drillsGoogleSheetId: state.drillsGoogleSheetId,
      saveTeamSnapshotLocally: (t, s) => deps.saveTeamSnapshotLocally(t, s)
    });
  }

  async function restoreFullClubBackupPayload(backupObj: any) {
    return restoreFullClubBackupPayloadBase(backupObj, {
      isClubAdmin: state.isClubAdmin,
      userTeams: state.userTeams,
      activeTeamName: state.activeTeamName,
      db: state.db,
      ensureInviteToken,
      applyClubBrandingTheme,
      saveGovernanceLocalStores,
      migrateTechnicalVideosToDrills: persistNow => deps.migrateTechnicalVideosToDrills(persistNow),
      ensureFirebaseAuthReady: () => deps.ensureFirebaseAuthReady(),
      saveTeamSnapshotLocally: (t, s) => deps.saveTeamSnapshotLocally(t, s),
      syncMasterRosterToGameDay: () => deps.syncMasterRosterToGameDay(),
      getTeamDocRefs: t => deps.getTeamDocRefs(t),
      applyAccessControlUI: () => deps.applyAccessControlUI(),
      loadTeamStateFromStorage: t => deps.loadTeamStateFromStorage(t),
      persistCurrentTeamState: opts => deps.persistCurrentTeamState(opts),
      renderDrillLibrary: () => deps.renderDrillLibrary(),
      renderVideoLibrary: () => deps.renderVideoLibrary(),
      renderRoster,
      renderCalendar: () => deps.renderCalendar(),
      renderSettingsPanel,
      showToast,
      onApplyGovernance: govPatch => {
        if ('clubTeamsRegistry' in govPatch) state.clubTeamsRegistry = govPatch.clubTeamsRegistry;
        if ('clubSecuritySettings' in govPatch) state.clubSecuritySettings = govPatch.clubSecuritySettings;
        if ('seasonsRegistry' in govPatch) state.seasonsRegistry = govPatch.seasonsRegistry;
        if ('archivedSeasonSnapshots' in govPatch) state.archivedSeasonSnapshots = govPatch.archivedSeasonSnapshots;
        if ('permanentPlayersRegistry' in govPatch) state.permanentPlayersRegistry = govPatch.permanentPlayersRegistry;
        if ('docCurriculumThemes' in govPatch) state.docCurriculumThemes = govPatch.docCurriculumThemes;
        if ('clubBranding' in govPatch) state.clubBranding = govPatch.clubBranding;
        if ('clubTaxonomy' in govPatch) state.clubTaxonomy = govPatch.clubTaxonomy;
        if ('coachInvitesRegistry' in govPatch) state.coachInvitesRegistry = govPatch.coachInvitesRegistry;
        if ('userAccessRegistry' in govPatch) state.userAccessRegistry = govPatch.userAccessRegistry;
      },
      onApplyLibraries: libPatch => {
        if ('drillLibrary' in libPatch) state.drillLibrary = libPatch.drillLibrary;
        if ('videoLibrary' in libPatch) state.videoLibrary = libPatch.videoLibrary;
      },
      onApplyActiveTeamData: normalizedSnap => {
        state.savedSessions = JSON.parse(JSON.stringify(normalizedSnap.sessions));
        state.savedGames = JSON.parse(JSON.stringify(normalizedSnap.games));
        state.rosterPlayers = JSON.parse(JSON.stringify(normalizedSnap.roster));
        state.gameRosterPlayers = JSON.parse(JSON.stringify(normalizedSnap.gameRoster));
        state.deletedSessionIds = Object.assign({}, normalizedSnap.deletedSessionIds);
        state.deletedGameIds = Object.assign({}, normalizedSnap.deletedGameIds);
        state.deletedPlayerIds = Object.assign({}, normalizedSnap.deletedPlayerIds);
      }
    });
  }

  return {
    applyClubBrandingTheme,
    saveGovernanceLocalStores,
    syncPlayerToPermanentRegistry,
    recordEventAttendanceSnapshot,
    renderRoster,
    renderSettingsPanel,
    renderDocGovernanceSettings,
    buildFullClubBackupPayload,
    restoreFullClubBackupPayload,
    openPlayerLearningSuite,
    closePlayerLearningSuiteModal,
    openMatchedPlayerOwnProfile,
    openPlayerAttendanceModal,
    openRoleOnboardingGuide,
    closeRoleOnboarding,
    maybePromptRoleOnboarding,
    refreshNotificationsBadge,
    publishActivityNotification
  };
}
