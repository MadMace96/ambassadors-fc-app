import { CLUB_ADMIN_EMAIL } from '../../shared/constants.ts';
import { generateUniqueInviteToken, getBaseAppUrl, getLocalTodayIso } from '../../shared/utils/text.ts';

export const ADMIN_VIEW_MODE_STORAGE_KEY = 'afc_admin_view_mode_prefs';

export const ADMIN_PREVIEW_ROLES = [
  'Club Admin',
  'Head Coach',
  'Assistant Coach',
  'Team Manager',
  'Player'
] as const;

export type AdminPreviewRole = (typeof ADMIN_PREVIEW_ROLES)[number];

export interface AdminViewModePrefs {
  adminModeEnabled: boolean;
  previewRole?: AdminPreviewRole;
  coachTeams: string[] | null;
}

export interface UserPermissionsResult {
  isAdmin: boolean;
  isBaseAdmin?: boolean;
  isPrimaryAdminAccount?: boolean;
  role: string;
  teams: string[];
  libraryAccess: { drills: boolean; videos: boolean };
  approvalStatus: 'approved' | 'pending' | 'denied';
  requestedTeams: string[];
}

export interface PermissionsRegistryContext {
  clubTeamsRegistry: Array<Record<string, any>>;
  coachInvitesRegistry: Array<Record<string, any>>;
  setCoachInvitesRegistry?: (next: Array<Record<string, any>>) => void;
  userAccessRegistry: Record<string, any>;
  clubSecuritySettings: Record<string, any>;
  adminViewModePrefs: AdminViewModePrefs;
  activeUserEmail?: string;
}

export function ensureInviteToken(inviteRecord: Record<string, any> | null | undefined): string {
  if (!inviteRecord || typeof inviteRecord !== 'object') return '';
  if (!inviteRecord.inviteToken) {
    inviteRecord.inviteToken = generateUniqueInviteToken();
  }
  return String(inviteRecord.inviteToken);
}

export function getInviteTeamsArray(inv: Record<string, any> | null | undefined): string[] {
  if (!inv) return [];
  if (Array.isArray(inv.teams) && inv.teams.length > 0) return inv.teams;
  if (inv.team) return [inv.team];
  return [];
}

export function buildSmartRegistrationInviteUrl(
  inviteRecord: Record<string, any>,
  clubTeamsRegistry: Array<Record<string, any>>,
  configuredPublicUrl?: string
): string {
  const baseUrl = getBaseAppUrl(configuredPublicUrl);
  const token = ensureInviteToken(inviteRecord);
  const teamsList =
    Array.isArray(inviteRecord.teams) && inviteRecord.teams.length > 0
      ? inviteRecord.teams
      : inviteRecord.team
        ? [inviteRecord.team]
        : [];

  const resolvedTeamNames = teamsList.includes('ALL_TEAMS')
    ? clubTeamsRegistry.map(t => t.name)
    : teamsList;

  const joinCodes = resolvedTeamNames
    .map((tName: string) => {
      const found = clubTeamsRegistry.find(ct => ct.name === tName);
      return found ? found.code : '';
    })
    .filter(Boolean);

  const params = new URLSearchParams();
  params.set('mode', 'register');
  if (inviteRecord.email) params.set('email', inviteRecord.email);
  if (inviteRecord.name) params.set('name', inviteRecord.name);
  if (inviteRecord.role) params.set('role', inviteRecord.role);
  if (token) params.set('token', token);
  if (joinCodes.length > 0) params.set('codes', joinCodes.join(','));
  return baseUrl + '?' + params.toString();
}

export function isInviteTokenRevoked(
  token: string,
  clubSecuritySettings: Record<string, any>,
  coachInvitesRegistry: Array<Record<string, any>>
): boolean {
  const clean = String(token || '').trim().toUpperCase();
  if (!clean) return false;
  if (Array.isArray(clubSecuritySettings.revokedTokens) && clubSecuritySettings.revokedTokens.includes(clean)) {
    return true;
  }
  return coachInvitesRegistry.some(
    inv => String(inv.inviteToken || '').trim().toUpperCase() === clean && Boolean(inv.revoked)
  );
}

export function revokeInviteToken(token: string, clubSecuritySettings: Record<string, any>): void {
  const clean = String(token || '').trim().toUpperCase();
  if (!clean) return;
  if (!Array.isArray(clubSecuritySettings.revokedTokens)) clubSecuritySettings.revokedTokens = [];
  if (!clubSecuritySettings.revokedTokens.includes(clean)) {
    clubSecuritySettings.revokedTokens.push(clean);
  }
  clubSecuritySettings.updatedAt = Date.now();
  try {
    localStorage.setItem('afc_club_security_settings', JSON.stringify(clubSecuritySettings));
  } catch {
    /* ignore */
  }
}

export function removeClubAccessRecord(rawEmail: string, ctx: PermissionsRegistryContext): string[] {
  const targetEmail = String(rawEmail || '').trim().toLowerCase();
  if (!targetEmail) return [];
  const deletedKeys: string[] = [];
  Object.keys(ctx.userAccessRegistry).forEach(k => {
    if (String(k || '').trim().toLowerCase() === targetEmail) {
      deletedKeys.push(k);
      delete ctx.userAccessRegistry[k];
    }
  });
  if (!deletedKeys.includes(targetEmail)) deletedKeys.push(targetEmail);

  ctx.coachInvitesRegistry.forEach(inv => {
    if (inv && String(inv.email || '').trim().toLowerCase() === targetEmail && inv.inviteToken) {
      revokeInviteToken(inv.inviteToken, ctx.clubSecuritySettings);
    }
  });
  const nextInvites = ctx.coachInvitesRegistry.filter(
    inv => String((inv && inv.email) || '').trim().toLowerCase() !== targetEmail
  );
  if (ctx.setCoachInvitesRegistry) ctx.setCoachInvitesRegistry(nextInvites);

  if (!ctx.clubSecuritySettings.removedAccessEmails || typeof ctx.clubSecuritySettings.removedAccessEmails !== 'object') {
    ctx.clubSecuritySettings.removedAccessEmails = {};
  }
  const nowTs = Date.now();
  ctx.clubSecuritySettings.removedAccessEmails[targetEmail] = nowTs;
  ctx.clubSecuritySettings.updatedAt = nowTs;
  try {
    localStorage.setItem('afc_club_security_settings', JSON.stringify(ctx.clubSecuritySettings));
    localStorage.setItem('afc_coach_invites', JSON.stringify(nextInvites));
    localStorage.setItem('afc_user_access_registry', JSON.stringify(ctx.userAccessRegistry));
  } catch {
    /* ignore */
  }
  return deletedKeys;
}

export function canRoleApproveTarget(
  approverRole: string,
  targetRole: string,
  approverTeams: string[] = [],
  targetTeams: string[] = [],
  isApproverAdmin = false
): boolean {
  const normApprover = String(approverRole || '').trim();
  const normTarget = String(targetRole || '').trim();
  if (isApproverAdmin || normApprover === 'Club Admin') {
    return true;
  }
  if (normApprover === 'Head Coach') {
    if (normTarget !== 'Assistant Coach' && normTarget !== 'Team Manager' && normTarget !== 'Player') return false;
  } else if (normApprover === 'Assistant Coach') {
    if (normTarget !== 'Team Manager' && normTarget !== 'Player') return false;
  } else {
    return false;
  }
  if (!Array.isArray(targetTeams) || targetTeams.length === 0 || targetTeams.includes('ALL_TEAMS')) return false;
  const allowedSet = new Set((approverTeams || []).map(t => String(t || '').trim().toLowerCase()));
  return targetTeams.some(t => allowedSet.has(String(t || '').trim().toLowerCase()));
}

export function parseAndRedeemJoinCodes(
  rawCodeString: string,
  clubTeamsRegistry: Array<Record<string, any>>
): { matchedTeams: string[]; invalidCodes: string[] } {
  const codes = String(rawCodeString || '')
    .split(/[,;\s]+/)
    .map(c => c.trim().toUpperCase())
    .filter(Boolean);
  const matchedTeams: string[] = [];
  const invalidCodes: string[] = [];
  codes.forEach(code => {
    const found = clubTeamsRegistry.find(t => String(t.code || '').toUpperCase() === code);
    if (found) {
      if (!matchedTeams.includes(found.name)) matchedTeams.push(found.name);
    } else {
      invalidCodes.push(code);
    }
  });
  return { matchedTeams, invalidCodes };
}

export function getDefaultAdminCoachTeams(clubTeamsRegistry: Array<Record<string, any>>): string[] {
  const matched = clubTeamsRegistry
    .filter(t => /(11\s*\/\s*12|09\s*\/\s*10)/i.test(String((t && t.name) || '')))
    .map(t => t.name);
  if (matched.length > 0) return matched;
  return clubTeamsRegistry.slice(0, 2).map(t => t.name);
}

export function getEffectiveAdminPreviewRole(prefs: AdminViewModePrefs | null | undefined): AdminPreviewRole {
  if (prefs && prefs.previewRole && (ADMIN_PREVIEW_ROLES as readonly string[]).includes(prefs.previewRole)) {
    return prefs.previewRole;
  }
  return prefs && prefs.adminModeEnabled === false ? 'Head Coach' : 'Club Admin';
}

export function loadAdminViewModePrefs(): AdminViewModePrefs {
  const defaults: AdminViewModePrefs = { adminModeEnabled: true, previewRole: 'Club Admin', coachTeams: null };
  try {
    const raw = JSON.parse(localStorage.getItem(ADMIN_VIEW_MODE_STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      const adminModeEnabled = raw.adminModeEnabled !== false;
      const previewRole = getEffectiveAdminPreviewRole({
        adminModeEnabled,
        previewRole: raw.previewRole,
        coachTeams: Array.isArray(raw.coachTeams) ? raw.coachTeams : null
      });
      return {
        adminModeEnabled: previewRole === 'Club Admin',
        previewRole,
        coachTeams: Array.isArray(raw.coachTeams) ? raw.coachTeams : null
      };
    }
  } catch {
    /* ignore */
  }
  return defaults;
}

export function saveAdminViewModePrefs(prefs: AdminViewModePrefs): void {
  try {
    const resolvedRole = getEffectiveAdminPreviewRole(prefs);
    prefs.previewRole = resolvedRole;
    prefs.adminModeEnabled = resolvedRole === 'Club Admin';
    localStorage.setItem(ADMIN_VIEW_MODE_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

export function getEffectiveAdminCoachTeams(
  clubTeamsRegistry: Array<Record<string, any>>,
  adminViewModePrefs: AdminViewModePrefs
): string[] {
  const validNames = new Set(clubTeamsRegistry.map(t => t.name));
  const configured = Array.isArray(adminViewModePrefs.coachTeams)
    ? adminViewModePrefs.coachTeams.filter(n => validNames.has(n))
    : [];
  return configured.length > 0 ? configured : getDefaultAdminCoachTeams(clubTeamsRegistry);
}

export function computeUserPermissions(
  email: string,
  ctx: PermissionsRegistryContext,
  options?: { skipAdminPreview?: boolean }
): UserPermissionsResult {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) {
    return {
      isAdmin: false,
      isBaseAdmin: false,
      role: 'Assistant Coach',
      teams: [],
      libraryAccess: { drills: false, videos: false },
      approvalStatus: 'approved',
      requestedTeams: []
    };
  }

  const isPrimaryAdminEmail = cleanEmail === CLUB_ADMIN_EMAIL.toLowerCase();
  const profile = ctx.userAccessRegistry[cleanEmail] || null;
  const matchingInvites = ctx.coachInvitesRegistry.filter(
    inv => String(inv.email || '').trim().toLowerCase() === cleanEmail && !inv.revoked
  );
  const rawRole = (profile && profile.role) || (matchingInvites[0] && matchingInvites[0].role) || 'Assistant Coach';
  const isBaseAdmin = isPrimaryAdminEmail || rawRole === 'Club Admin';

  const applyAdminPreview =
    isPrimaryAdminEmail &&
    !options?.skipAdminPreview &&
    (!ctx.activeUserEmail || ctx.activeUserEmail.trim().toLowerCase() === cleanEmail);

  if (isPrimaryAdminEmail) {
    const previewRole = applyAdminPreview ? getEffectiveAdminPreviewRole(ctx.adminViewModePrefs) : 'Club Admin';
    if (previewRole === 'Club Admin') {
      return {
        isAdmin: true,
        isBaseAdmin: true,
        isPrimaryAdminAccount: true,
        role: 'Club Admin',
        teams: ctx.clubTeamsRegistry.map(t => t.name),
        libraryAccess: { drills: true, videos: true },
        approvalStatus: 'approved',
        requestedTeams: []
      };
    }
    const scopedTeams = getEffectiveAdminCoachTeams(ctx.clubTeamsRegistry, ctx.adminViewModePrefs);
    const previewLib =
      previewRole === 'Team Manager'
        ? { drills: false, videos: false }
        : previewRole === 'Player'
          ? { drills: false, videos: true }
          : { drills: true, videos: true };
    return {
      isAdmin: false,
      isBaseAdmin: true,
      isPrimaryAdminAccount: true,
      role: previewRole,
      teams: scopedTeams,
      libraryAccess: previewLib,
      approvalStatus: 'approved',
      requestedTeams: []
    };
  }

  const role = rawRole;
  const isExplicitAdmin = role === 'Club Admin';
  const isSuspended = role === 'Suspended / No Access';
  const isTeamManager = role === 'Team Manager';
  const isPlayerRole = role === 'Player';
  const rawApproval = ((profile && profile.approvalStatus) || 'approved') as 'approved' | 'pending' | 'denied';

  if (isSuspended || rawApproval === 'denied') {
    return {
      isAdmin: false,
      isBaseAdmin: false,
      role: 'Suspended / No Access',
      teams: [],
      libraryAccess: { drills: false, videos: false },
      approvalStatus: rawApproval === 'denied' ? 'denied' : 'approved',
      requestedTeams: []
    };
  }

  if (rawApproval === 'pending') {
    return {
      isAdmin: false,
      isBaseAdmin: false,
      role,
      teams: [],
      requestedTeams: Array.isArray(profile && profile.requestedTeams)
        ? profile.requestedTeams
        : Array.isArray(profile && profile.teams)
          ? profile.teams
          : [],
      libraryAccess: { drills: false, videos: false },
      approvalStatus: 'pending'
    };
  }

  if (isExplicitAdmin) {
    const previewRole = applyAdminPreview ? getEffectiveAdminPreviewRole(ctx.adminViewModePrefs) : 'Club Admin';
    if (previewRole === 'Club Admin') {
      return {
        isAdmin: true,
        isBaseAdmin: true,
        role: 'Club Admin',
        teams: ctx.clubTeamsRegistry.map(t => t.name),
        libraryAccess: { drills: true, videos: true },
        approvalStatus: 'approved',
        requestedTeams: []
      };
    }
    const scopedTeams = getEffectiveAdminCoachTeams(ctx.clubTeamsRegistry, ctx.adminViewModePrefs);
    const previewLib =
      previewRole === 'Team Manager'
        ? { drills: false, videos: false }
        : previewRole === 'Player'
          ? { drills: false, videos: true }
          : { drills: true, videos: true };
    return {
      isAdmin: false,
      isBaseAdmin: true,
      role: previewRole,
      teams: scopedTeams,
      libraryAccess: previewLib,
      approvalStatus: 'approved',
      requestedTeams: []
    };
  }

  const teamSet = new Set<string>();
  let hasAllTeams = false;

  if (profile && Array.isArray(profile.teams)) {
    profile.teams.forEach((tName: string) => {
      if (tName === 'ALL_TEAMS') hasAllTeams = true;
      else if (ctx.clubTeamsRegistry.some(ct => ct.name === tName)) teamSet.add(tName);
    });
  }

  if (!profile || (matchingInvites.length > 0 && teamSet.size === 0)) {
    matchingInvites.forEach(inv => {
      const invTeams = getInviteTeamsArray(inv);
      invTeams.forEach(tName => {
        if (tName === 'ALL_TEAMS') hasAllTeams = true;
        else if (tName && ctx.clubTeamsRegistry.some(ct => ct.name === tName)) teamSet.add(tName);
      });
    });
  }

  const resolvedTeams = hasAllTeams ? ctx.clubTeamsRegistry.map(t => t.name) : Array.from(teamSet);
  const hasValidAccess = resolvedTeams.length > 0;
  const defaultLibAccess = isTeamManager ? false : hasValidAccess;

  const drillsUnlocked =
    isPlayerRole || isTeamManager
      ? false
      : profile && profile.libraryAccess && typeof profile.libraryAccess.drills === 'boolean'
        ? profile.libraryAccess.drills
        : defaultLibAccess;

  const videosUnlocked = isPlayerRole
    ? hasValidAccess && (!profile || !profile.libraryAccess || profile.libraryAccess.videos !== false)
    : isTeamManager
      ? Boolean(profile && profile.libraryAccess && profile.libraryAccess.videos === true)
      : profile && profile.libraryAccess && typeof profile.libraryAccess.videos === 'boolean'
        ? profile.libraryAccess.videos
        : defaultLibAccess;

  return {
    isAdmin: false,
    isBaseAdmin: false,
    role,
    teams: resolvedTeams,
    requestedTeams: Array.isArray(profile && profile.requestedTeams) ? profile.requestedTeams : [],
    approvalStatus: 'approved',
    libraryAccess: { drills: drillsUnlocked, videos: videosUnlocked }
  };
}

export function saveUserAccessProfile(
  email: string,
  updates: Record<string, any>,
  ctx: Pick<PermissionsRegistryContext, 'userAccessRegistry' | 'clubSecuritySettings'>
): void {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return;
  if (ctx.clubSecuritySettings.removedAccessEmails && ctx.clubSecuritySettings.removedAccessEmails[cleanEmail]) {
    delete ctx.clubSecuritySettings.removedAccessEmails[cleanEmail];
    ctx.clubSecuritySettings.updatedAt = Date.now();
    try {
      localStorage.setItem('afc_club_security_settings', JSON.stringify(ctx.clubSecuritySettings));
    } catch {
      /* ignore */
    }
  }
  const existing = ctx.userAccessRegistry[cleanEmail] || { email: cleanEmail, teams: [] };
  ctx.userAccessRegistry[cleanEmail] = Object.assign({}, existing, updates, { email: cleanEmail, updatedAt: Date.now() });
  try {
    localStorage.setItem('afc_user_access_registry', JSON.stringify(ctx.userAccessRegistry));
  } catch {
    /* ignore */
  }
}

export function markCoachInviteAccepted(
  email: string,
  displayName: string | undefined,
  redeemedToken: string | undefined,
  ctx: PermissionsRegistryContext
): void {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return;
  const todayStr = getLocalTodayIso();
  let changed = false;

  ctx.coachInvitesRegistry.forEach(inv => {
    if (inv.revoked) return;
    const tokenMatches =
      redeemedToken &&
      String(inv.inviteToken || '').trim().toUpperCase() === String(redeemedToken).trim().toUpperCase();
    if (String(inv.email || '').trim().toLowerCase() === cleanEmail || tokenMatches) {
      if (!inv.accepted || !inv.redeemedAt) {
        inv.accepted = true;
        inv.acceptedAt = inv.acceptedAt || todayStr; inv.acceptedAtMs = inv.acceptedAtMs || Date.now();
        inv.redeemedAt = inv.redeemedAt || todayStr;
        inv.redeemedByEmail = cleanEmail;
        if (displayName && (!inv.name || inv.name === cleanEmail.split('@')[0])) {
          inv.name = displayName;
        }
        changed = true;
      }
    }
  });

  const existingProf = ctx.userAccessRegistry[cleanEmail] || { email: cleanEmail, teams: [] };
  if (!existingProf.acceptedAt) {
    const seedPerms = computeUserPermissions(cleanEmail, ctx, { skipAdminPreview: true });
    saveUserAccessProfile(
      cleanEmail,
      {
        name: displayName || existingProf.name || cleanEmail.split('@')[0],
        role: existingProf.role || seedPerms.role,
        teams: Array.isArray(existingProf.teams) && existingProf.teams.length > 0 ? existingProf.teams : seedPerms.teams,
        libraryAccess: existingProf.libraryAccess || seedPerms.libraryAccess,
        approvalStatus: existingProf.approvalStatus || 'approved',
        acceptedAt: todayStr,
        lastSignedInAt: todayStr
      },
      ctx
    );
    changed = true;
  } else if (existingProf.lastSignedInAt !== todayStr) {
    saveUserAccessProfile(
      cleanEmail,
      {
        name: displayName || existingProf.name,
        lastSignedInAt: todayStr
      },
      ctx
    );
    changed = true;
  }

  if (changed) {
    try {
      localStorage.setItem('afc_coach_invites', JSON.stringify(ctx.coachInvitesRegistry));
    } catch {
      /* ignore */
    }
  }
}

export function buildMergedUsersDirectory(ctx: PermissionsRegistryContext): Array<Record<string, any>> {
  const map = new Map<string, Record<string, any>>();
  const adminLower = CLUB_ADMIN_EMAIL.toLowerCase();
  map.set(adminLower, {
    email: adminLower,
    name: 'Mason Maddox',
    role: 'Club Admin',
    teams: ctx.clubTeamsRegistry.map(t => t.name),
    libraryAccess: { drills: true, videos: true },
    inviteAccepted: true,
    approvalStatus: 'approved',
    requestedTeams: [],
    acceptedAt: '',
    invitedAt: '',
    isPrimaryAdmin: true
  });

  ctx.coachInvitesRegistry.forEach(inv => {
    const em = String(inv.email || '').trim().toLowerCase();
    if (!em || map.has(em) || inv.revoked) return;
    const perms = computeUserPermissions(em, ctx, { skipAdminPreview: true });
    const prof = ctx.userAccessRegistry[em] || {};
    const isAccepted = Boolean(inv.accepted || inv.acceptedAt || prof.acceptedAt || prof.lastSignedInAt);
    const accDate = inv.acceptedAt || prof.acceptedAt || prof.lastSignedInAt || '';
    map.set(em, {
      email: em,
      name: prof.name || inv.name || em.split('@')[0],
      role: perms.role,
      teams: perms.teams,
      libraryAccess: perms.libraryAccess,
      inviteAccepted: isAccepted,
      approvalStatus: perms.approvalStatus || 'approved',
      requestedTeams: perms.requestedTeams || [],
      acceptedAt: accDate,
      invitedAt: inv.invitedAt || '',
      isPrimaryAdmin: false
    });
  });

  Object.keys(ctx.userAccessRegistry).forEach(emKey => {
    const em = String(emKey || '').trim().toLowerCase();
    if (!em) return;
    const prof = ctx.userAccessRegistry[em] || {};
    const inv = ctx.coachInvitesRegistry.find(i => String(i.email || '').trim().toLowerCase() === em && !i.revoked);
    const perms = computeUserPermissions(em, ctx, { skipAdminPreview: true });
    const existing = map.get(em);
    const isAccepted =
      em === adminLower ||
      Boolean(
        (existing && existing.inviteAccepted) ||
          (inv && (inv.accepted || inv.acceptedAt)) ||
          prof.acceptedAt ||
          prof.lastSignedInAt
      );
    const accDate = (existing && existing.acceptedAt) || (inv && inv.acceptedAt) || prof.acceptedAt || prof.lastSignedInAt || '';

    map.set(em, {
      email: em,
      name: prof.name || (existing && existing.name) || em.split('@')[0],
      role: perms.role,
      teams: perms.teams,
      libraryAccess: perms.libraryAccess,
      inviteAccepted: isAccepted,
      approvalStatus: perms.approvalStatus || prof.approvalStatus || 'approved',
      requestedTeams: perms.requestedTeams || prof.requestedTeams || [],
      acceptedAt: accDate,
      invitedAt: (inv && inv.invitedAt) || (existing && existing.invitedAt) || '',
      isPrimaryAdmin: em === adminLower
    });
  });

  return Array.from(map.values());
}
