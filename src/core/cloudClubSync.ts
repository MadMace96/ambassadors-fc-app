import {
  fireBrowserNotificationPopup,
  getRelevantClubNotifications,
  isNotificationUnread,
  mergeClubNotificationsLists,
  saveClubNotificationsLocal,
  updateNotificationsBadgeView
} from '../features/governance/notificationsController.ts';
import { resolveCurrentUserPlayerNames } from '../features/governance/notificationFilter.ts';
import {
  mergeDrillCommentArrays,
  mergeEngagementStores,
  saveClubEngagementLocal,
  type ClubEngagementStore
} from './engagementTracking.ts';
import { DEFAULT_CLUB_BRANDING } from '../shared/constants.ts';
import type { ClubActivityNotification } from '../shared/contracts.ts';
import { sortDrillsByOrder } from '../features/drills/drillOrdering.ts';
import { isClaimedInviteExpired } from '../features/auth/inviteExpiry.ts';
import { getLocalTodayIso, normalizePublicAppUrl } from '../shared/utils/text.ts';
import { computeDataSignature, sanitizeForFirestore } from './perf.ts';
import { getDrillMediaDriveConfig, setDrillMediaDriveFolderUrl } from './drillMediaResolver.ts';
import { applyCloudTeamDataTask, getTeamDocRefs, type CloudTeamSyncContext } from './cloudTeamSync.ts';

export interface CloudClubSyncContext {
  db: any;
  isCloudNetworkOffline: boolean;
  activeTabKey: string;
  currentUser: Record<string, any> | null;
  userTeams: string[];
  dirtyTabTracker: {
    markAllDirty: (tabs: string[]) => void;
    consumeDirty: (tab: string) => void;
  };
  getLastAppliedClubCloudSig: () => string;
  setLastAppliedClubCloudSig: (sig: string) => void;
  getUnsubscribeSharedLibsListener: () => (() => void) | null;
  setUnsubscribeSharedLibsListener: (fn: (() => void) | null) => void;
  setLastCloudSyncError: (msg: string) => void;
  getDrillsGoogleSheetId: () => string;
  setDrillsGoogleSheetId: (id: string) => void;
  getDrillLibrary: () => Array<Record<string, any>>;
  getVideoLibrary: () => Array<Record<string, any>>;
  getClubTeamsRegistry: () => Array<Record<string, any>>;
  setClubTeamsRegistry: (next: Array<Record<string, any>>) => void;
  getClubSecuritySettings: () => Record<string, any>;
  setClubSecuritySettings: (next: Record<string, any>) => void;
  getCoachInvitesRegistry: () => Array<Record<string, any>>;
  setCoachInvitesRegistry: (next: Array<Record<string, any>>) => void;
  getUserAccessRegistry: () => Record<string, any>;
  getSeasonsRegistry: () => Record<string, any>;
  setSeasonsRegistry: (next: Record<string, any>) => void;
  getArchivedSeasonSnapshots: () => Record<string, any>;
  getPermanentPlayersRegistry: () => Record<string, any>;
  getDocCurriculumThemes: () => Record<string, any>;
  getClubBranding: () => Record<string, any>;
  setClubBranding: (next: Record<string, any>) => void;
  getClubNotifications: () => ClubActivityNotification[];
  setClubNotifications: (next: ClubActivityNotification[]) => void;
  getClubEngagement?: () => ClubEngagementStore;
  setClubEngagement?: (next: ClubEngagementStore) => void;
  getIsClubAdmin: () => boolean;
  getCurrentUserRole?: () => string;
  getUserLibraryAccess?: () => { drills: boolean; videos: boolean };
  getRosterPlayers?: () => Array<Record<string, any>>;
  ensureInviteToken: (inv: Record<string, any>) => string;
  getInviteTeamsArray: (inv: Record<string, any>) => string[];
  syncDrillsFromGoogleSheet: () => Promise<void> | void;
  syncDrillsFromDriveFolder?: (folderUrlOrId?: string) => Promise<any> | void;
  migrateTechnicalVideosToDrills?: (persistNow?: boolean) => void;
  syncClubMetaToIndexedDB: () => Promise<void> | void;
  applyClubBrandingTheme: () => void;
  saveGovernanceLocalStores: () => void;
  validateUrlInviteTokenBanner?: () => void;
  applyAccessControlUI: () => void;
  renderActiveTeamTabOnly: (tabKey: string) => void;
  ensureFirebaseAuthReady: () => Promise<any>;
  enqueueOfflineSyncOp?: (opType: string, entityKey: string, payload: unknown) => Promise<void>;
  setCloudSyncBadge: (state: 'syncing' | 'error' | 'synced', label?: string) => void;
  persistCurrentTeamState: (opts?: Record<string, any>) => Promise<void> | void;
  buildTeamSyncContext: () => CloudTeamSyncContext;
  showToast: (msg: string) => void;
}

export function getClubDocRefs(db: any): any[] {
  if (!db) return [];
  return [
    db.collection('afc_club').doc('shared_libraries'),
    db.collection('artifacts').doc('ambassadors-fc').collection('public').doc('data').collection('afc_club').doc('shared_libraries')
  ];
}

export function applyCloudClubDataTask(data: Record<string, any> | null | undefined, ctx: CloudClubSyncContext): void {
  if (!data) return;
  const incomingClubSig = computeDataSignature(data);
  const prevClubSig = ctx.getLastAppliedClubCloudSig();
  if (prevClubSig === incomingClubSig) return;
  ctx.setLastAppliedClubCloudSig(incomingClubSig);

  if (data.drillsGoogleSheetId && !ctx.getDrillsGoogleSheetId()) {
    const sheetId = String(data.drillsGoogleSheetId).trim();
    ctx.setDrillsGoogleSheetId(sheetId);
    try {
      localStorage.setItem('afc_drills_google_sheet_id', sheetId);
    } catch {
      /* ignore */
    }
    ctx.syncDrillsFromGoogleSheet();
  }

  const incomingDriveFolderRaw = String(data.drillMediaDriveFolderUrl || data.drillMediaDriveFolderId || '').trim();
  if (incomingDriveFolderRaw) {
    const curCfg = getDrillMediaDriveConfig();
    const incUpdatedAt = Number(data.drillMediaDriveUpdatedAt || 0);
    if (incUpdatedAt >= Number(curCfg.updatedAt || 0) || !curCfg.updatedAt) {
      const setRes = setDrillMediaDriveFolderUrl(incomingDriveFolderRaw, { updatedAt: incUpdatedAt || Date.now() });
      if (setRes.ok && typeof ctx.syncDrillsFromDriveFolder === 'function') {
        void ctx.syncDrillsFromDriveFolder();
      }
    }
  }

  const drillLibrary = ctx.getDrillLibrary();
  if (Array.isArray(data.drills) && data.drills.length > 0) {
    const customMap = new Map<string, Record<string, any>>();
    data.drills.forEach((cd: Record<string, any>) => {
      if (!cd) return;
      if (cd.customEdited || cd.isCustomAdded || cd.deleted || typeof cd.sortOrder === 'number') {
        [
          cd.id ? 'id:' + String(cd.id).toLowerCase() : '',
          cd.gifUrl ? 'gif:' + String(cd.gifUrl).toLowerCase() : '',
          cd.youtubeUrl ? 'yt:' + String(cd.youtubeUrl).toLowerCase() : '',
          cd.title ? 'title:' + String(cd.title).toLowerCase() : ''
        ]
          .filter(Boolean)
          .forEach(k => customMap.set(k, cd));
      }
    });
    if (customMap.size > 0) {
      let updatedAny = false;
      const seenLocalKeys = new Set<string>();
      drillLibrary.forEach(localD => {
        if (!localD) return;
        const localKeys = [
          localD.id ? 'id:' + String(localD.id).toLowerCase() : '',
          localD.gifUrl ? 'gif:' + String(localD.gifUrl).toLowerCase() : '',
          localD.youtubeUrl ? 'yt:' + String(localD.youtubeUrl).toLowerCase() : '',
          localD.title ? 'title:' + String(localD.title).toLowerCase() : ''
        ].filter(Boolean);
        localKeys.forEach(k => seenLocalKeys.add(k));
        let match: Record<string, any> | null = null;
        for (const k of localKeys) {
          if (customMap.has(k)) {
            match = customMap.get(k)!;
            break;
          }
        }
        if (match && (!localD.updatedAt || (match.updatedAt || 0) > localD.updatedAt)) {
          const mergedComments = mergeDrillCommentArrays(localD.comments, match.comments);
          Object.assign(localD, match);
          if (mergedComments.length > 0) localD.comments = mergedComments;
          updatedAny = true;
        } else if (match && Array.isArray(match.comments) && match.comments.length > 0) {
          const mergedComments = mergeDrillCommentArrays(localD.comments, match.comments);
          if (mergedComments.length !== (Array.isArray(localD.comments) ? localD.comments.length : 0)) {
            localD.comments = mergedComments;
            updatedAny = true;
          }
        } else if (match && typeof match.sortOrder === 'number' && typeof localD.sortOrder !== 'number') {
          localD.sortOrder = match.sortOrder;
          updatedAny = true;
        }
      });
      data.drills.forEach((cd: Record<string, any>) => {
        if (!cd || (!cd.isCustomAdded && !cd.deleted)) return;
        const kId = cd.id ? 'id:' + String(cd.id).toLowerCase() : '';
        const kTitle = cd.title ? 'title:' + String(cd.title).toLowerCase() : '';
        const kYt = cd.youtubeUrl ? 'yt:' + String(cd.youtubeUrl).toLowerCase() : '';
        if (!((kId && seenLocalKeys.has(kId)) || (kYt && seenLocalKeys.has(kYt)) || (kTitle && seenLocalKeys.has(kTitle)))) {
          drillLibrary.unshift(Object.assign({}, cd));
          updatedAny = true;
        }
      });
      if (updatedAny) {
        const sortedDrills = sortDrillsByOrder(drillLibrary);
        drillLibrary.splice(0, drillLibrary.length, ...sortedDrills);
        try {
          localStorage.setItem('afc_drills_shared', JSON.stringify(drillLibrary));
        } catch {
          /* ignore */
        }
      }
    }
  }

  const videoLibrary = ctx.getVideoLibrary();
  if (Array.isArray(data.videos) && data.videos.length > 0) {
    const customVideoMap = new Map<string, Record<string, any>>();
    data.videos.forEach((cv: Record<string, any>) => {
      if (cv && cv.customEdited) {
        customVideoMap.set(String(cv.url || cv.title || '').toLowerCase(), cv);
      }
    });
    if (customVideoMap.size > 0) {
      let updatedVideos = false;
      videoLibrary.forEach(localV => {
        const k = String(localV.url || localV.title || '').toLowerCase();
        const match = customVideoMap.get(k);
        if (match && (!localV.updatedAt || (match.updatedAt || 0) > localV.updatedAt)) {
          Object.assign(localV, match);
          updatedVideos = true;
        }
      });
      if (updatedVideos) {
        try {
          localStorage.setItem('afc_videos_shared', JSON.stringify(videoLibrary));
        } catch {
          /* ignore */
        }
      }
    }
  }
  if (typeof ctx.migrateTechnicalVideosToDrills === 'function') {
    ctx.migrateTechnicalVideosToDrills(true);
  }

  let clubSecuritySettings = ctx.getClubSecuritySettings();
  if (data.clubSecuritySettings && typeof data.clubSecuritySettings === 'object') {
    const cloudSec = data.clubSecuritySettings;
    const mergedRevoked = Array.from(
      new Set(
        [
          ...(Array.isArray(clubSecuritySettings.revokedTokens) ? clubSecuritySettings.revokedTokens : []),
          ...(Array.isArray(cloudSec.revokedTokens) ? cloudSec.revokedTokens : [])
        ]
          .map(t => String(t || '').trim().toUpperCase())
          .filter(Boolean)
      )
    );
    const mergedRemovedEmails = Object.assign({}, clubSecuritySettings.removedAccessEmails || {});
    if (cloudSec.removedAccessEmails && typeof cloudSec.removedAccessEmails === 'object') {
      Object.keys(cloudSec.removedAccessEmails).forEach(k => {
        const em = String(k || '').trim().toLowerCase();
        const ts = Number(cloudSec.removedAccessEmails[k] || 0);
        if (em && ts > Number(mergedRemovedEmails[em] || 0)) {
          mergedRemovedEmails[em] = ts;
        }
      });
    }
    const mergedRemovedTeams = Object.assign({}, clubSecuritySettings.removedTeams || {});
    if (cloudSec.removedTeams && typeof cloudSec.removedTeams === 'object') {
      Object.keys(cloudSec.removedTeams).forEach(k => {
        const tKey = String(k || '').trim().toLowerCase();
        const ts = Number(cloudSec.removedTeams[k] || 0);
        if (tKey && ts > Number(mergedRemovedTeams[tKey] || 0)) {
          mergedRemovedTeams[tKey] = ts;
        }
      });
    }
    const resolvedPublicAppUrl =
      Number(cloudSec.updatedAt || 0) >= Number(clubSecuritySettings.updatedAt || 0)
        ? normalizePublicAppUrl(cloudSec.publicAppUrl)
        : normalizePublicAppUrl(clubSecuritySettings.publicAppUrl || cloudSec.publicAppUrl);
    const resolvedAdminToken =
      Number(cloudSec.updatedAt || 0) >= Number(clubSecuritySettings.updatedAt || 0)
        ? String(cloudSec.clubAdminInviteToken || clubSecuritySettings.clubAdminInviteToken || '').trim().toUpperCase()
        : String(clubSecuritySettings.clubAdminInviteToken || cloudSec.clubAdminInviteToken || '').trim().toUpperCase();
    clubSecuritySettings = {
      requireAdminApproval: true,
      revokedTokens: mergedRevoked,
      removedAccessEmails: mergedRemovedEmails,
      removedTeams: mergedRemovedTeams,
      publicAppUrl: resolvedPublicAppUrl,
      clubAdminInviteToken: resolvedAdminToken,
      updatedAt: Math.max(Number(clubSecuritySettings.updatedAt || 0), Number(cloudSec.updatedAt || 0))
    };
    ctx.setClubSecuritySettings(clubSecuritySettings);
    try {
      localStorage.setItem('afc_club_security_settings', JSON.stringify(clubSecuritySettings));
    } catch {
      /* ignore */
    }
  }

  const removedTeamTombstones =
    clubSecuritySettings.removedTeams && typeof clubSecuritySettings.removedTeams === 'object'
      ? clubSecuritySettings.removedTeams
      : {};
  const isTeamTombstoned = (ct: Record<string, any> | null | undefined) => {
    if (!ct || !ct.name) return true;
    const tKey = String(ct.name || '').trim().toLowerCase();
    const delTs = Number(removedTeamTombstones[tKey] || 0);
    if (!delTs) return false;
    const teamTs = Number(ct.updatedAt || ct.codeUpdatedAt || 0);
    return teamTs <= delTs;
  };

  if (Array.isArray(data.clubTeams) && data.clubTeams.length > 0) {
    const mergedTeams = ctx.getClubTeamsRegistry().filter(t => !isTeamTombstoned(t));
    data.clubTeams.forEach((ct: Record<string, any>) => {
      if (!ct || !ct.name || isTeamTombstoned(ct)) return;
      const existingIdx = mergedTeams.findIndex(m => m.name.toLowerCase() === ct.name.toLowerCase());
      if (existingIdx < 0) {
        mergedTeams.push(ct);
      } else {
        if (Number(ct.codeUpdatedAt || 0) > Number(mergedTeams[existingIdx].codeUpdatedAt || 0) && ct.code) {
          mergedTeams[existingIdx].code = ct.code;
          mergedTeams[existingIdx].codeUpdatedAt = ct.codeUpdatedAt;
        }
        if (Number(ct.updatedAt || 0) > Number(mergedTeams[existingIdx].updatedAt || 0)) {
          if (ct.ageGroup) mergedTeams[existingIdx].ageGroup = ct.ageGroup;
          if (ct.gender) mergedTeams[existingIdx].gender = ct.gender;
          if (ct.color) mergedTeams[existingIdx].color = ct.color;
          mergedTeams[existingIdx].updatedAt = ct.updatedAt;
        } else if (!mergedTeams[existingIdx].color && ct.color) {
          mergedTeams[existingIdx].color = ct.color;
        }
      }
    });
    if (mergedTeams.length > 0) {
      ctx.setClubTeamsRegistry(mergedTeams);
      try {
        localStorage.setItem('afc_club_teams', JSON.stringify(mergedTeams));
      } catch {
        /* ignore */
      }
      ctx.syncClubMetaToIndexedDB();
    }
  }

  const removedTombstones =
    clubSecuritySettings.removedAccessEmails && typeof clubSecuritySettings.removedAccessEmails === 'object'
      ? clubSecuritySettings.removedAccessEmails
      : {};
  const isInviteTombstoned = (inv: Record<string, any> | null | undefined) => {
    if (!inv || !inv.email) return true;
    const em = String(inv.email || '').trim().toLowerCase();
    if (isClaimedInviteExpired(inv, ctx.getUserAccessRegistry(), Date.now(), data.userAccessRegistry)) return true;
    const delTs = Number(removedTombstones[em] || 0);
    if (!delTs) return false;
    const invTs = Number(inv.updatedAt || inv.createdAt || Date.parse(inv.invitedAt || '') || 0);
    return invTs <= delTs;
  };

  let coachInvitesRegistry = ctx.getCoachInvitesRegistry();
  if (Array.isArray(data.coachInvites)) {
    const mergedInvites = [...data.coachInvites]
      .map(ci => {
        if (ci && typeof ci === 'object') ctx.ensureInviteToken(ci);
        return ci;
      })
      .filter(ci => !isInviteTombstoned(ci));
    coachInvitesRegistry.forEach(localInv => {
      if (!localInv || !localInv.email || isInviteTombstoned(localInv)) return;
      const match = mergedInvites.find(
        ci =>
          (localInv.inviteToken && ci.inviteToken && ci.inviteToken === localInv.inviteToken) ||
          (ci.email.toLowerCase() === localInv.email.toLowerCase() &&
            JSON.stringify(ctx.getInviteTeamsArray(ci)) === JSON.stringify(ctx.getInviteTeamsArray(localInv)))
      );
      if (!match) {
        mergedInvites.unshift(localInv);
      } else {
        if (localInv.accepted && !match.accepted) {
          match.accepted = true;
          match.acceptedAt = localInv.acceptedAt || getLocalTodayIso();
          match.redeemedAt = localInv.redeemedAt || match.acceptedAt;
          match.redeemedByEmail = localInv.redeemedByEmail || match.email;
        }
        if (localInv.revoked && !match.revoked) {
          match.revoked = true;
          match.revokedAt = localInv.revokedAt || getLocalTodayIso();
        }
      }
    });
    coachInvitesRegistry = mergedInvites;
    ctx.setCoachInvitesRegistry(coachInvitesRegistry);
    try {
      localStorage.setItem('afc_coach_invites', JSON.stringify(coachInvitesRegistry));
    } catch {
      /* ignore */
    }
  } else {
    coachInvitesRegistry = coachInvitesRegistry.filter(ci => !isInviteTombstoned(ci));
    ctx.setCoachInvitesRegistry(coachInvitesRegistry);
  }

  const userAccessRegistry = ctx.getUserAccessRegistry();
  if (data.userAccessRegistry && typeof data.userAccessRegistry === 'object') {
    Object.keys(data.userAccessRegistry).forEach(emailKey => {
      const cleanEm = String(emailKey || '').trim().toLowerCase();
      const cloudProf = data.userAccessRegistry[emailKey];
      if (!cleanEm || !cloudProf || typeof cloudProf !== 'object') return;
      const delTs = Number(removedTombstones[cleanEm] || 0);
      if (delTs && Number(cloudProf.updatedAt || 0) <= delTs) {
        delete userAccessRegistry[emailKey];
        delete userAccessRegistry[cleanEm];
        return;
      }
      const localProf = userAccessRegistry[cleanEm] || userAccessRegistry[emailKey];
      if (!localProf || (cloudProf.updatedAt || 0) >= (localProf.updatedAt || 0)) {
        userAccessRegistry[cleanEm] = Object.assign({}, localProf || {}, cloudProf, {
          email: cleanEm,
          acceptedAt: cloudProf.acceptedAt || (localProf && localProf.acceptedAt) || '',
          lastSignedInAt: cloudProf.lastSignedInAt || (localProf && localProf.lastSignedInAt) || ''
        });
      } else if (cloudProf.acceptedAt && !localProf.acceptedAt) {
        localProf.acceptedAt = cloudProf.acceptedAt;
      }
    });
  }
  Object.keys(userAccessRegistry).forEach(emailKey => {
    const cleanEm = String(emailKey || '').trim().toLowerCase();
    const prof = userAccessRegistry[emailKey];
    const delTs = Number(removedTombstones[cleanEm] || 0);
    if (delTs && Number((prof && prof.updatedAt) || 0) <= delTs) {
      delete userAccessRegistry[emailKey];
    }
  });

  const seasonsRegistry = ctx.getSeasonsRegistry();
  if (data.seasonsRegistry && typeof data.seasonsRegistry === 'object' && Array.isArray(data.seasonsRegistry.seasons)) {
    if (Number(data.seasonsRegistry.updatedAt || 0) >= Number(seasonsRegistry.updatedAt || 0)) {
      ctx.setSeasonsRegistry(JSON.parse(JSON.stringify(data.seasonsRegistry)));
    }
  }
  const archivedSeasonSnapshots = ctx.getArchivedSeasonSnapshots();
  if (data.archivedSeasonSnapshots && typeof data.archivedSeasonSnapshots === 'object') {
    Object.keys(data.archivedSeasonSnapshots).forEach(sKey => {
      const incomingArch = data.archivedSeasonSnapshots[sKey];
      const currArch = archivedSeasonSnapshots[sKey];
      if (incomingArch && (!currArch || Number(incomingArch.archivedAt || 0) >= Number(currArch.archivedAt || 0))) {
        archivedSeasonSnapshots[sKey] = JSON.parse(JSON.stringify(incomingArch));
      }
    });
  }
  const permanentPlayersRegistry = ctx.getPermanentPlayersRegistry();
  if (data.permanentPlayersRegistry && typeof data.permanentPlayersRegistry === 'object') {
    Object.keys(data.permanentPlayersRegistry).forEach(pid => {
      const incP = data.permanentPlayersRegistry[pid];
      const locP = permanentPlayersRegistry[pid];
      if (!incP || typeof incP !== 'object') return;
      if (!locP) {
        permanentPlayersRegistry[pid] = JSON.parse(JSON.stringify(incP));
      } else {
        const histMap = new Map<string, any>();
        (Array.isArray(locP.teamHistory) ? locP.teamHistory : []).forEach((h: Record<string, any>) => {
          if (h) histMap.set((h.seasonId || '') + '::' + (h.teamName || ''), h);
        });
        (Array.isArray(incP.teamHistory) ? incP.teamHistory : []).forEach((h: Record<string, any>) => {
          if (!h) return;
          const hk = (h.seasonId || '') + '::' + (h.teamName || '');
          const prevH = histMap.get(hk);
          if (!prevH || Number(h.updatedAt || 0) >= Number(prevH.updatedAt || 0)) {
            histMap.set(hk, h);
          }
        });
        const mergedProfile = Number(incP.updatedAt || 0) >= Number(locP.updatedAt || 0) ? incP : locP;
        permanentPlayersRegistry[pid] = Object.assign({}, mergedProfile, {
          teamHistory: Array.from(histMap.values())
        });
      }
    });
  }
  const docCurriculumThemes = ctx.getDocCurriculumThemes();
  if (data.docCurriculumThemes && typeof data.docCurriculumThemes === 'object') {
    Object.keys(data.docCurriculumThemes).forEach(mk => {
      const incTheme = data.docCurriculumThemes[mk];
      const locTheme = docCurriculumThemes[mk];
      if (incTheme && (!locTheme || Number(incTheme.updatedAt || 0) >= Number(locTheme.updatedAt || 0))) {
        docCurriculumThemes[mk] = JSON.parse(JSON.stringify(incTheme));
      }
    });
  }
  const clubBranding = ctx.getClubBranding();
  if (data.clubBranding && typeof data.clubBranding === 'object') {
    if (Number(data.clubBranding.updatedAt || 0) >= Number(clubBranding.updatedAt || 0)) {
      ctx.setClubBranding(Object.assign({}, DEFAULT_CLUB_BRANDING, data.clubBranding));
      ctx.applyClubBrandingTheme();
    }
  }
  if (Array.isArray(data.clubNotifications)) {
    const { merged, newlyAdded } = mergeClubNotificationsLists(ctx.getClubNotifications(), data.clubNotifications);
    ctx.setClubNotifications(merged);
    saveClubNotificationsLocal(merged);
    if (prevClubSig && newlyAdded.length > 0 && ctx.currentUser) {
      const currentEmail = String(ctx.currentUser.email || '').trim().toLowerCase();
      const userRole = typeof ctx.getCurrentUserRole === 'function' ? ctx.getCurrentUserRole() : '';
      const libAcc = typeof ctx.getUserLibraryAccess === 'function' ? ctx.getUserLibraryAccess() : null;
      const pNames = resolveCurrentUserPlayerNames(ctx.currentUser, userAccessRegistry, ctx.getRosterPlayers?.());
      const relevantNew = getRelevantClubNotifications(newlyAdded, ctx.userTeams, ctx.getIsClubAdmin(), userRole, currentEmail, libAcc, pNames).filter(
        n =>
          String(n.actorEmail || '').trim().toLowerCase() !== currentEmail &&
          isNotificationUnread(n, currentEmail)
      );
      if (relevantNew.length > 0) {
        const latest = relevantNew[0];
        ctx.showToast('🔔 ' + latest.title + (latest.teamName ? ' (' + latest.teamName + ')' : ''));
        fireBrowserNotificationPopup(latest);
      }
    }
  }
  if (data.clubEngagement && typeof data.clubEngagement === 'object' && ctx.getClubEngagement && ctx.setClubEngagement) {
    const mergedEng = mergeEngagementStores(ctx.getClubEngagement(), data.clubEngagement);
    ctx.setClubEngagement(mergedEng);
    saveClubEngagementLocal(mergedEng);
  }

  ctx.saveGovernanceLocalStores();

  try {
    localStorage.setItem('afc_user_access_registry', JSON.stringify(userAccessRegistry));
  } catch {
    /* ignore */
  }
  if (typeof ctx.validateUrlInviteTokenBanner === 'function' && !ctx.currentUser) {
    ctx.validateUrlInviteTokenBanner();
  }
  if (ctx.currentUser) {
    ctx.applyAccessControlUI();
    const uEmail = String(ctx.currentUser.email || '').trim().toLowerCase();
    const uRole = typeof ctx.getCurrentUserRole === 'function' ? ctx.getCurrentUserRole() : '';
    const uLib = typeof ctx.getUserLibraryAccess === 'function' ? ctx.getUserLibraryAccess() : null;
    const pNames = resolveCurrentUserPlayerNames(ctx.currentUser, userAccessRegistry, ctx.getRosterPlayers?.());
    updateNotificationsBadgeView(ctx.getClubNotifications(), ctx.userTeams, ctx.getIsClubAdmin(), uEmail, uRole, uLib, pNames);
    ctx.dirtyTabTracker.markAllDirty(['calendar', 'roster', 'builder', 'gameday', 'drills', 'videos', 'profile', 'settings', 'inbox']);
    ctx.renderActiveTeamTabOnly(ctx.activeTabKey);
    ctx.dirtyTabTracker.consumeDirty(ctx.activeTabKey);
  }
}

async function readPrimaryOrMirrorDoc(refs: any[]): Promise<any | null> {
  for (const ref of refs) {
    try {
      const snap = await ref.get();
      if (snap && snap.exists) return snap;
    } catch (err: any) {
      if (err && err.code === 'unavailable') throw err;
    }
  }
  return null;
}

export async function syncAllClubTeamsFromCloudTask(ctx: CloudClubSyncContext): Promise<void> {
  if (!ctx.db || !ctx.userTeams.length || ctx.isCloudNetworkOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return;
  }
  const authUser = await ctx.ensureFirebaseAuthReady();
  if (!authUser) return;
  const teamCtx = ctx.buildTeamSyncContext();
  for (const tName of ctx.userTeams) {
    try {
      const snap = await readPrimaryOrMirrorDoc(getTeamDocRefs(ctx.db, tName));
      if (snap && snap.exists) applyCloudTeamDataTask(tName, snap.data(), teamCtx);
    } catch {
      /* continue remaining teams */
    }
  }
}

export async function attachFirestoreClubSyncTask(ctx: CloudClubSyncContext): Promise<void> {
  if (!ctx.db || ctx.isCloudNetworkOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  const authUser = await ctx.ensureFirebaseAuthReady();
  if (!authUser) return;
  const refs = getClubDocRefs(ctx.db);
  if (!refs.length) return;

  const prevUnsub = ctx.getUnsubscribeSharedLibsListener();
  if (typeof prevUnsub === 'function') {
    prevUnsub();
    ctx.setUnsubscribeSharedLibsListener(null);
  }
  let initialResolved = false;
  const primaryRef = refs[0];
  const fallbackRef = refs[1];
  const unsub = primaryRef.onSnapshot(
    (snap: any) => {
      const isFirst = !initialResolved;
      initialResolved = true;
      if (snap.exists) {
        applyCloudClubDataTask(snap.data(), ctx);
        ctx.setCloudSyncBadge('synced', 'Cloud Synced');
      } else if (fallbackRef) {
        fallbackRef
          .get()
          .then((fbSnap: any) => {
            if (fbSnap && fbSnap.exists) {
              applyCloudClubDataTask(fbSnap.data(), ctx);
              ctx.setCloudSyncBadge('synced', 'Cloud Synced');
            } else if (ctx.getCoachInvitesRegistry().length > 0 || Object.keys(ctx.getUserAccessRegistry()).length > 0) {
              ctx.persistCurrentTeamState();
            }
          })
          .catch(() => {});
      }
      if (isFirst) void syncAllClubTeamsFromCloudTask(ctx);
    },
    (err: any) => {
      if (err && err.code === 'unavailable') {
        ctx.setLastCloudSyncError(err.message || 'Cloud backend unavailable');
        ctx.setCloudSyncBadge('error', 'Offline (Local Mode)');
      }
    }
  );
  ctx.setUnsubscribeSharedLibsListener(() => {
    try {
      unsub();
    } catch {
      /* ignore */
    }
  });
}

export async function prefetchClubSecurityAndTeamsOnBootTask(ctx: CloudClubSyncContext): Promise<void> {
  if (!ctx.db || ctx.isCloudNetworkOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  try {
    const authUser = await ctx.ensureFirebaseAuthReady();
    if (!authUser) return;
    const snap = await readPrimaryOrMirrorDoc(getClubDocRefs(ctx.db));
    if (snap && snap.exists) applyCloudClubDataTask(snap.data(), ctx);
  } catch {
    /* ignore */
  }
}

export async function refreshClubDocFromCloudTask(ctx: CloudClubSyncContext): Promise<void> {
  if (!ctx.db || ctx.isCloudNetworkOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
  try {
    const authUser = await ctx.ensureFirebaseAuthReady();
    if (!authUser) return;
    const snap = await readPrimaryOrMirrorDoc(getClubDocRefs(ctx.db));
    if (snap && snap.exists) applyCloudClubDataTask(snap.data(), ctx);
  } catch {
    /* ignore */
  }
}

export async function syncUserRegistrationToCloudTask(
  email: string,
  profileUpdates: Record<string, any> | null | undefined,
  inviteToken: string,
  ctx: CloudClubSyncContext
): Promise<boolean> {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return false;
  const cleanToken = String(inviteToken || '').trim().toUpperCase();
  const todayIso = getLocalTodayIso();
  const nowTs = Date.now();
  const accessReg = ctx.getUserAccessRegistry();
  const existingLocal = accessReg[cleanEmail] || {};

  const draftProfile = Object.assign(
    {
      email: cleanEmail,
      name: (profileUpdates && profileUpdates.name) || existingLocal.name || cleanEmail.split('@')[0],
      role: (profileUpdates && profileUpdates.role) || existingLocal.role || 'Assistant Coach',
      teams: Array.isArray(existingLocal.teams) ? [...existingLocal.teams] : [],
      libraryAccess: existingLocal.libraryAccess || { drills: false, videos: false },
      approvalStatus: existingLocal.approvalStatus || 'approved'
    },
    existingLocal,
    profileUpdates || {},
    {
      email: cleanEmail,
      acceptedAt: (profileUpdates && profileUpdates.acceptedAt) || existingLocal.acceptedAt || todayIso,
      lastSignedInAt: todayIso,
      updatedAt: Math.max(nowTs, Number((profileUpdates && profileUpdates.updatedAt) || 0))
    }
  );
  accessReg[cleanEmail] = draftProfile;
  try {
    localStorage.setItem('afc_user_access_registry', JSON.stringify(accessReg));
  } catch {
    /* ignore */
  }

  const enqueueScopedProfile = async () => {
    if (typeof ctx.enqueueOfflineSyncOp === 'function') {
      await ctx.enqueueOfflineSyncOp('club_update', 'shared_libraries', sanitizeForFirestore({ userAccessRegistry: { [cleanEmail]: draftProfile }, invitesUpdatedAt: nowTs }));
    }
  };

  if (!ctx.db || ctx.isCloudNetworkOffline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    await enqueueScopedProfile();
    return false;
  }
  const authUser = await ctx.ensureFirebaseAuthReady();
  if (!authUser) {
    await enqueueScopedProfile();
    return false;
  }

  const refs = getClubDocRefs(ctx.db);
  if (!refs.length) return false;

  // Read server club doc first so we merge server invites cleanly without ever clobbering existing invites
  let freshestDoc: Record<string, any> | null = null;
  let freshestTs = -1;
  const regReads = await Promise.allSettled(refs.map(ref => ref.get()));
  regReads.forEach(res => {
    if (res.status === 'fulfilled' && res.value && res.value.exists && res.value.data()) {
      const d = res.value.data();
      const ts = Number(d.invitesUpdatedAt || 0);
      if (!freshestDoc || ts >= freshestTs) {
        freshestDoc = d;
        freshestTs = ts;
      }
    }
  });

  const resolvedDoc = freshestDoc as Record<string, any> | null;
  if (resolvedDoc) {
    applyCloudClubDataTask(resolvedDoc, ctx);
  }

  const serverInvites: Array<Record<string, any>> = Array.isArray(resolvedDoc?.coachInvites)
    ? JSON.parse(JSON.stringify(resolvedDoc.coachInvites))
    : [];
  const mergedInvites: Array<Record<string, any>> = [...serverInvites];
  (ctx.getCoachInvitesRegistry() || []).forEach(localInv => {
    if (!localInv || !localInv.email) return;
    ctx.ensureInviteToken(localInv);
    const hit = mergedInvites.find(
      ci =>
        (localInv.inviteToken && ci.inviteToken && String(ci.inviteToken).toUpperCase() === String(localInv.inviteToken).toUpperCase()) ||
        (String(ci.email || '').trim().toLowerCase() === String(localInv.email || '').trim().toLowerCase() &&
          JSON.stringify(ctx.getInviteTeamsArray(ci)) === JSON.stringify(ctx.getInviteTeamsArray(localInv)))
    );
    if (!hit) {
      mergedInvites.push(JSON.parse(JSON.stringify(localInv)));
    } else if (localInv.accepted && !hit.accepted) {
      hit.accepted = true;
      hit.acceptedAt = localInv.acceptedAt || todayIso; hit.acceptedAtMs = hit.acceptedAtMs || localInv.acceptedAtMs || nowTs;
      hit.redeemedAt = localInv.redeemedAt || hit.acceptedAt;
      hit.redeemedByEmail = localInv.redeemedByEmail || cleanEmail;
    }
  });

  let inviteMatched = false;
  let serverInviteTeams: string[] = [];
  let serverInviteRole = '';
  mergedInvites.forEach(inv => {
    if (!inv || inv.revoked) return;
    const tokMatch = Boolean(cleanToken && inv.inviteToken && String(inv.inviteToken).trim().toUpperCase() === cleanToken);
    const emMatch = String(inv.email || '').trim().toLowerCase() === cleanEmail;
    if (tokMatch || emMatch) {
      inviteMatched = true;
      inv.accepted = true;
      inv.acceptedAt = inv.acceptedAt || todayIso; inv.acceptedAtMs = inv.acceptedAtMs || nowTs;
      inv.redeemedAt = inv.redeemedAt || inv.acceptedAt;
      inv.redeemedByEmail = inv.redeemedByEmail || cleanEmail;
      inv.updatedAt = nowTs;
      if (draftProfile.name) inv.name = inv.name || draftProfile.name;
      if (inv.role && !serverInviteRole) serverInviteRole = String(inv.role);
      ctx.getInviteTeamsArray(inv).forEach(tn => {
        if (tn === 'ALL_TEAMS') {
          ctx.getClubTeamsRegistry().forEach(ct => {
            if (ct?.name && !serverInviteTeams.includes(ct.name)) serverInviteTeams.push(ct.name);
          });
        } else if (tn && !serverInviteTeams.includes(tn)) {
          serverInviteTeams.push(tn);
        }
      });
    }
  });

  if (mergedInvites.length > 0) {
    ctx.setCoachInvitesRegistry(mergedInvites);
    try {
      localStorage.setItem('afc_coach_invites', JSON.stringify(mergedInvites));
    } catch {
      /* ignore */
    }
  }

  const serverUserProf =
    resolvedDoc?.userAccessRegistry && typeof resolvedDoc.userAccessRegistry === 'object'
      ? resolvedDoc.userAccessRegistry[cleanEmail] || {}
      : {};
  const mergedTeams = Array.from(
    new Set([
      ...(Array.isArray(serverUserProf.teams) ? serverUserProf.teams : []),
      ...(Array.isArray(draftProfile.teams) ? draftProfile.teams : []),
      ...serverInviteTeams
    ])
  ).filter(Boolean);
  const mergedRole =
    (profileUpdates && profileUpdates.role) ||
    serverUserProf.role ||
    serverInviteRole ||
    draftProfile.role ||
    'Assistant Coach';
  const isTM = mergedRole === 'Team Manager';
  const isPlayerRole = mergedRole === 'Player';
  const resolvedApproval =
    draftProfile.approvalStatus === 'denied'
      ? 'denied'
      : draftProfile.approvalStatus === 'approved' || serverUserProf.approvalStatus === 'approved'
        ? 'approved'
        : 'pending';
  const mergedRequestedTeams =
    resolvedApproval === 'approved'
      ? []
      : Array.from(
          new Set([
            ...(Array.isArray(serverUserProf.requestedTeams) ? serverUserProf.requestedTeams : []),
            ...(Array.isArray(draftProfile.requestedTeams) ? draftProfile.requestedTeams : []),
            ...serverInviteTeams
          ])
        ).filter(Boolean);

  const finalProf = Object.assign({}, serverUserProf, draftProfile, {
    email: cleanEmail,
    role: mergedRole,
    teams: resolvedApproval === 'approved' ? mergedTeams : [],
    requestedTeams: mergedRequestedTeams,
    approvalStatus: resolvedApproval,
    libraryAccess:
      resolvedApproval !== 'approved'
        ? { drills: false, videos: false }
        : draftProfile.libraryAccess ||
          serverUserProf.libraryAccess ||
          (isTM
            ? { drills: false, videos: false }
            : isPlayerRole
              ? { drills: false, videos: mergedTeams.length > 0 }
              : { drills: mergedTeams.length > 0, videos: mergedTeams.length > 0 }),
    acceptedAt: draftProfile.acceptedAt || serverUserProf.acceptedAt || (resolvedApproval === 'approved' ? todayIso : ''),
    lastSignedInAt: serverUserProf.lastSignedInAt || draftProfile.lastSignedInAt || todayIso,
    updatedAt: Math.max(Date.now(), Number(serverUserProf.updatedAt || 0))
  });

  accessReg[cleanEmail] = finalProf;
  try {
    localStorage.setItem('afc_user_access_registry', JSON.stringify(accessReg));
  } catch {
    /* ignore */
  }
  ctx.applyAccessControlUI();

  const fb = (globalThis as any).firebase;
  const scopedPayload: Record<string, any> = sanitizeForFirestore({
    userAccessRegistry: { [cleanEmail]: finalProf },
    invitesUpdatedAt: Date.now(),
    updatedAt: fb?.firestore?.FieldValue ? fb.firestore.FieldValue.serverTimestamp() : Date.now()
  });
  if (mergedInvites.length > 0) {
    scopedPayload.coachInvites = sanitizeForFirestore(mergedInvites);
  }

  const results = await Promise.allSettled(refs.map(ref => Promise.resolve().then(() => ref.set(scopedPayload, { merge: true }))));
  const anySuccess = results.some(r => r.status === 'fulfilled');
  if (!anySuccess) {
    await enqueueScopedProfile();
  }
  return anySuccess;
}
