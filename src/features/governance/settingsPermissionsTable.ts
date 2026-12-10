import { CLUB_ADMIN_EMAIL } from '../../shared/constants.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';

export interface SettingsViewContext {
  currentUser: { email?: string; displayName?: string } | null;
  isClubAdmin: boolean;
  userTeams: string[];
  adminViewModePrefs: {
    adminModeEnabled?: boolean;
    previewRole?: 'Club Admin' | 'Head Coach' | 'Assistant Coach' | 'Team Manager' | 'Player';
    coachTeams?: string[] | null;
  };
  clubSecuritySettings: Record<string, any>;
  userAccessRegistry: Record<string, Record<string, any>>;
  coachInvitesRegistry: Array<Record<string, any>>;
  clubTeamsRegistry: Array<{ name: string; code?: string; ageGroup?: string; gender?: string; color?: string; codeUpdatedAt?: number; updatedAt?: number }>;
  versionHistoryLog: Array<{ version: string; date: string; note: string }>;
  getEffectiveAdminCoachTeams: () => string[];
  saveAdminViewModePrefs: () => void;
  applyAccessControlUI: () => void;
  syncAllClubTeamsFromCloud: () => void;
  buildMergedUsersDirectory: () => Array<Record<string, any>>;
  computeUserPermissions: (
    email: string,
    options?: { skipAdminPreview?: boolean }
  ) => {
    isAdmin?: boolean;
    isBaseAdmin?: boolean;
    role: string;
    teams: string[];
    requestedTeams?: string[];
    libraryAccess: { drills: boolean; videos: boolean };
  };
  saveUserAccessProfile: (email: string, profile: Record<string, any>) => void;
  syncUserRegistrationToCloud?: (
    email: string,
    profileUpdates?: Record<string, any> | null,
    inviteToken?: string
  ) => Promise<boolean> | void;
  removeClubAccessRecord: (email: string) => void;
  ensureInviteToken: (inviteRecord: Record<string, any>) => string;
  isInviteTokenRevoked: (token: string) => boolean;
  revokeInviteToken: (token: string) => void;
  getInviteTeamsArray: (invite: Record<string, any>) => string[];
  buildSmartRegistrationInviteUrl: (inviteRecord: Record<string, any>) => string;
  getCalendarVisibleTeams: () => string[];
  getCalendarTeamAccent: (teamName: string) => { border: string; baseHex?: string };
  toggleTeamCalendarVisibility: (teamName: string, visible: boolean) => boolean;
  syncClubMetaToIndexedDB: () => void;
  populateTeamDropdowns: () => void;
  persistCurrentTeamState: () => unknown;
  renderDrillLibrary: () => void;
  renderVideoLibrary: () => void;
  renderRoster: () => void;
  renderCalendar: () => void;
  renderDocGovernanceSettings: () => void;
  getTeamWorkspaceSummary?: (teamName: string) => { sessions: number; games: number; roster: number };
  updateTeamDetails?: (
    oldName: string,
    updates: { name: string; code: string; ageGroup: string; gender: string; color?: string }
  ) => { ok: boolean; error?: string };
  updateTeamColor?: (teamName: string, colorHex: string) => { ok: boolean; error?: string };
  deleteTeamFromClub?: (teamName: string) => { ok: boolean; error?: string };
  openCustomConfirmModal?: (opts: any) => void;
  openRoleOnboardingGuide?: (initialRole?: string) => void;
  getMatchedSignedInPlayerProfile?: () => {
    dob?: string;
    school?: string;
    grade?: string;
    name?: string;
    preferredFoot?: string;
    positions?: string[];
    nextLevelFocus?: string;
    developmentGoals?: Array<{ id?: string; text?: string; achieved?: boolean }>;
  } | null;
  onSyncPersonalProfileToRoster?: (profilePatch: {
    email: string;
    displayName: string;
    dob?: string;
    school?: string;
    grade?: string;
    preferredFoot?: string;
    positions?: string[];
    goalsText?: string;
    avatarUrl?: string;
  }) => void;
  copyTextToClipboard: (text: string) => void;
  showToast: (msg: string) => void;
}

export function approvePendingUserAction(
  targetEmail: string,
  ctx: SettingsViewContext,
  rerenderSettings: (c: SettingsViewContext) => void
): void {
  const clean = String(targetEmail || '').trim().toLowerCase();
  if (!clean || !ctx.isClubAdmin) return;
  const prof = ctx.userAccessRegistry[clean] || { email: clean, teams: [] };
  const reqTeams =
    Array.isArray(prof.requestedTeams) && prof.requestedTeams.length > 0
      ? prof.requestedTeams
      : Array.isArray(prof.teams)
        ? prof.teams
        : [];
  const effRole = prof.role && prof.role !== 'Suspended / No Access' ? prof.role : 'Assistant Coach';
  const isTM = effRole === 'Team Manager';
  ctx.saveUserAccessProfile(clean, {
    name: prof.name || clean.split('@')[0],
    role: effRole,
    teams: reqTeams,
    requestedTeams: [],
    approvalStatus: 'approved',
    approvedBy: (ctx.currentUser && ctx.currentUser.email) || CLUB_ADMIN_EMAIL,
    approvedAt: getLocalTodayIso(),
    acceptedAt: prof.acceptedAt || getLocalTodayIso(),
    libraryAccess: isTM ? { drills: false, videos: false } : { drills: true, videos: true }
  });
  ctx.persistCurrentTeamState();
  ctx.applyAccessControlUI();
  rerenderSettings(ctx);
  ctx.showToast('Approved access for ' + clean + '!');
}

export function denyPendingUserAction(
  targetEmail: string,
  ctx: SettingsViewContext,
  rerenderSettings: (c: SettingsViewContext) => void
): void {
  const clean = String(targetEmail || '').trim().toLowerCase();
  if (!clean || !ctx.isClubAdmin) return;
  const prof = ctx.userAccessRegistry[clean] || { email: clean, teams: [] };
  ctx.saveUserAccessProfile(clean, {
    name: prof.name || clean.split('@')[0],
    role: 'Suspended / No Access',
    teams: [],
    approvalStatus: 'denied',
    libraryAccess: { drills: false, videos: false }
  });
  ctx.persistCurrentTeamState();
  ctx.applyAccessControlUI();
  rerenderSettings(ctx);
  ctx.showToast('Declined access request for ' + clean + '.');
}

export function renderLivePermissionsTableSection(
  ctx: SettingsViewContext,
  rerenderSettings: (c: SettingsViewContext) => void
): void {
  const container = document.getElementById('livePermissionsTableContainer');
  const countBadge = document.getElementById('managedUsersCountBadge');
  if (!container || !ctx.isClubAdmin) return;

  const users = ctx.buildMergedUsersDirectory();
  if (countBadge) {
    countBadge.textContent = users.length + ' User' + (users.length === 1 ? '' : 's');
  }

  const ROLES_LIST = [
    'Assistant Coach',
    'Head Coach',
    'Team Manager',
    'Player',
    'Club Admin',
    'Suspended / No Access'
  ];

  const renderUserRowHtml = (u: Record<string, any>): string => {
    const isPrimary = Boolean(u.isPrimaryAdmin);
    const isAdminRow = u.role === 'Club Admin';
    const isSuspendedRow = u.role === 'Suspended / No Access';
    const isTeamManagerRow = u.role === 'Team Manager';
    const isPlayerRow = u.role === 'Player';

    let inviteStatusHtml = '';
    if (isPrimary) {
      inviteStatusHtml = '<span class="badge badge-navy">DEVELOPER</span>';
    } else if (u.approvalStatus === 'pending') {
      inviteStatusHtml =
        '<div>' +
          '<span class="badge badge-amber">&#9203; Pending Approval</span>' +
          (Array.isArray(u.requestedTeams) && u.requestedTeams.length
            ? '<div style="font-size:0.67rem;color:#92400e;font-weight:700;margin-top:3px;">Req: ' +
              escapeHtml(u.requestedTeams.join(', ')) +
              '</div>'
            : '') +
        '</div>';
    } else if (u.approvalStatus === 'denied') {
      inviteStatusHtml = '<span class="badge badge-red">&#128683; Declined</span>';
    } else if (u.inviteAccepted) {
      inviteStatusHtml =
        '<div>' +
          '<span class="badge badge-emerald">&#10003; Accepted</span>' +
          (u.acceptedAt
            ? '<div style="font-size:0.68rem;color:#047857;font-weight:700;margin-top:3px;">Joined ' +
              escapeHtml(u.acceptedAt) +
              '</div>'
            : '') +
        '</div>';
    } else {
      inviteStatusHtml =
        '<div>' +
          '<span class="badge badge-amber">&#9203; Pending Invite</span>' +
          (u.invitedAt
            ? '<div style="font-size:0.68rem;color:#92400e;font-weight:700;margin-top:3px;">Sent ' +
              escapeHtml(u.invitedAt) +
              '</div>'
            : '') +
        '</div>';
    }

    const roleCell = isPrimary
      ? '<span class="badge badge-navy">Club Admin</span>'
      : '<select class="select perm-role-select" data-email="' +
        escapeHtml(u.email) +
        '" style="padding:4px 8px;font-size:0.75rem;min-width:155px;">' +
        ROLES_LIST.map(
          r => '<option value="' + escapeHtml(r) + '"' + (u.role === r ? ' selected' : '') + '>' + escapeHtml(r) + '</option>'
        ).join('') +
        '</select>';

    const userTeamsList = Array.isArray(u.teams) ? u.teams : [];
    const teamsCell =
      isPrimary || isAdminRow
        ? '<span class="badge badge-emerald">All Club Teams</span>'
        : isSuspendedRow || u.approvalStatus === 'denied'
          ? '<span style="font-size:0.72rem;color:#dc2626;font-weight:700;">Access Suspended</span>'
          : u.approvalStatus === 'pending'
            ? '<span style="font-size:0.72rem;color:#92400e;font-weight:700;">Awaiting Approval (' +
              escapeHtml((u.requestedTeams || []).join(', ') || 'No team') +
              ')</span>'
            : '<div style="display:flex;flex-wrap:wrap;">' +
              ctx.clubTeamsRegistry
                .map(t => {
                  const hasTeam = userTeamsList.includes(t.name);
                  return (
                    '<label class="perm-mini-check' +
                    (hasTeam ? ' checked' : '') +
                    '">' +
                      '<input type="checkbox" class="perm-team-cb" data-email="' +
                      escapeHtml(u.email) +
                      '" data-team="' +
                      escapeHtml(t.name) +
                      '"' +
                      (hasTeam ? ' checked' : '') +
                      '>' +
                      '<span>' +
                      escapeHtml(t.name) +
                      '</span>' +
                    '</label>'
                  );
                })
                .join('') +
              '</div>';

    const libCell =
      isPrimary || isAdminRow
        ? '<span class="badge badge-emerald">Drills + Videos</span>'
        : isSuspendedRow || u.approvalStatus === 'pending' || u.approvalStatus === 'denied'
          ? '<span style="font-size:0.72rem;color:#dc2626;font-weight:700;">Locked</span>'
          : isPlayerRow
            ? '<span class="badge badge-navy" title="Players receive read-only Calendar, Session Plan, Goals & YouTube tactical/technical videos">YouTube Tactical Videos (Read-Only)</span>'
            : isTeamManagerRow && !u.libraryAccess.drills && !u.libraryAccess.videos
              ? '<span class="badge badge-amber" title="Team Managers only access Calendar, Session Plan attendance, Game Day, and Roster">Hidden (Team Manager)</span>'
              : '<div style="display:flex;flex-wrap:wrap;">' +
                '<label class="perm-mini-check' +
                (u.libraryAccess.drills ? ' checked' : '') +
                '">' +
                  '<input type="checkbox" class="perm-lib-cb" data-email="' +
                  escapeHtml(u.email) +
                  '" data-lib="drills"' +
                  (u.libraryAccess.drills ? ' checked' : '') +
                  '>' +
                  '<span>Drill Library</span>' +
                '</label>' +
                '<label class="perm-mini-check' +
                (u.libraryAccess.videos ? ' checked' : '') +
                '">' +
                  '<input type="checkbox" class="perm-lib-cb" data-email="' +
                  escapeHtml(u.email) +
                  '" data-lib="videos"' +
                  (u.libraryAccess.videos ? ' checked' : '') +
                  '>' +
                  '<span>Video Library</span>' +
                '</label>' +
                '</div>';

    const actionsCell = isPrimary
      ? '<span style="font-size:0.7rem;color:#64748b;">Protected</span>'
      : u.approvalStatus === 'pending'
        ? '<div style="display:flex;flex-wrap:wrap;gap:4px;">' +
          '<button type="button" class="btn btn-emerald btn-sm approve-pending-user-btn" data-email="' +
          escapeHtml(u.email) +
          '" style="padding:3px 8px;font-size:0.7rem;">&#10003; Approve</button>' +
          '<button type="button" class="btn btn-danger btn-sm deny-pending-user-btn" data-email="' +
          escapeHtml(u.email) +
          '" style="padding:3px 8px;font-size:0.7rem;">Deny</button>' +
          '</div>'
        : '<button type="button" class="btn btn-danger btn-sm perm-remove-user-btn" data-email="' +
          escapeHtml(u.email) +
          '" style="padding:3px 8px;font-size:0.7rem;">Remove</button>';

    return (
      '<tr>' +
        '<td>' +
          '<div style="font-weight:800;color:#0A2647;">' + escapeHtml(u.name) + '</div>' +
          '<div style="font-size:0.71rem;color:#64748b;">' + escapeHtml(u.email) + '</div>' +
        '</td>' +
        '<td>' + inviteStatusHtml + '</td>' +
        '<td>' + roleCell + '</td>' +
        '<td>' + teamsCell + '</td>' +
        '<td>' + libCell + '</td>' +
        '<td>' + actionsCell + '</td>' +
      '</tr>'
    );
  };

  const renderGroupTableHtml = (groupUsers: Array<Record<string, any>>): string =>
    '<div class="perm-table-wrap">' +
      '<table class="perm-table">' +
        '<thead>' +
          '<tr>' +
            '<th>Staff / User</th>' +
            '<th>Invite Status</th>' +
            '<th>Role</th>' +
            '<th>Team Access</th>' +
            '<th>Library Access</th>' +
            '<th>Actions</th>' +
          '</tr>' +
        '</thead>' +
        '<tbody>' +
          groupUsers.map(renderUserRowHtml).join('') +
        '</tbody>' +
      '</table>' +
    '</div>';

  const isPendingUser = (u: Record<string, any>): boolean =>
    !u.isPrimaryAdmin &&
    u.approvalStatus !== 'denied' &&
    u.role !== 'Suspended / No Access' &&
    (u.approvalStatus === 'pending' || !u.inviteAccepted);

  const isClubAdminOrDev = (u: Record<string, any>): boolean =>
    Boolean(u.isPrimaryAdmin || u.role === 'Club Admin');

  const assignedEmails = new Set<string>();
  const clubWideAdmins = users.filter(u => isClubAdminOrDev(u));
  clubWideAdmins.forEach(u => assignedEmails.add(String(u.email || '').toLowerCase()));

  const teamCardsHtml = ctx.clubTeamsRegistry
    .map(team => {
      const teamName = String(team.name || '').trim();
      const teamCode = String(team.code || '').trim();
      const teamColor = String(team.color || '#0A2647').trim();

      const activeMembers = users.filter(u => {
        if (isClubAdminOrDev(u)) return false;
        if (u.approvalStatus === 'denied' || u.role === 'Suspended / No Access') return false;
        if (isPendingUser(u)) return false;
        const uTeams = Array.isArray(u.teams) ? u.teams : [];
        return uTeams.includes(teamName);
      });

      const pendingMembers = users.filter(u => {
        if (isClubAdminOrDev(u)) return false;
        if (!isPendingUser(u)) return false;
        const reqTeams = Array.isArray(u.requestedTeams) ? u.requestedTeams : [];
        const uTeams = Array.isArray(u.teams) ? u.teams : [];
        return reqTeams.includes(teamName) || uTeams.includes(teamName);
      });

      activeMembers.forEach(u => assignedEmails.add(String(u.email || '').toLowerCase()));
      pendingMembers.forEach(u => assignedEmails.add(String(u.email || '').toLowerCase()));

      return (
        '<div class="perm-team-group-card">' +
          '<div class="perm-team-group-header">' +
            '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">' +
              '<span style="width:10px;height:10px;border-radius:50%;background:' + escapeHtml(teamColor) + ';display:inline-block;flex-shrink:0;"></span>' +
              '<strong style="font-size:0.88rem;color:#0A2647;">' + escapeHtml(teamName) + '</strong>' +
              '<span class="badge badge-navy" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">Code: ' +
                escapeHtml(teamCode || 'Unset') +
              '</span>' +
            '</div>' +
            '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-variant-numeric:tabular-nums;">' +
              '<span class="badge badge-emerald">' + activeMembers.length + ' Active</span>' +
              (pendingMembers.length > 0
                ? '<span class="badge badge-amber">' + pendingMembers.length + ' Pending</span>'
                : '<span class="badge" style="background:#f1f5f9;color:#64748b;">0 Pending</span>') +
            '</div>' +
          '</div>' +
          '<div style="padding:10px 12px;display:flex;flex-direction:column;gap:10px;">' +
            '<div>' +
              '<div class="perm-subgroup-hdr">Active Team Members (' + activeMembers.length + ')</div>' +
              (activeMembers.length > 0
                ? renderGroupTableHtml(activeMembers)
                : '<div style="font-size:0.75rem;color:#64748b;padding:6px 2px;">No active team members assigned to ' + escapeHtml(teamName) + ' yet.</div>') +
            '</div>' +
            '<div>' +
              '<div class="perm-subgroup-hdr">Pending Approvals &amp; Invites (' + pendingMembers.length + ')</div>' +
              (pendingMembers.length > 0
                ? renderGroupTableHtml(pendingMembers)
                : '<div style="font-size:0.74rem;color:#64748b;padding:4px 2px;">No pending approvals or open invites for ' + escapeHtml(teamName) + '.</div>') +
            '</div>' +
          '</div>' +
        '</div>'
      );
    })
    .join('');

  const unassignedUsers = users.filter(u => !assignedEmails.has(String(u.email || '').toLowerCase()));
  const unassignedActive = unassignedUsers.filter(u => !isPendingUser(u));
  const unassignedPending = unassignedUsers.filter(u => isPendingUser(u));

  const clubWideCardHtml =
    '<div class="perm-team-group-card">' +
      '<div class="perm-team-group-header">' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">' +
          '<strong style="font-size:0.88rem;color:#0A2647;">Club-Wide Directors &amp; Unassigned Accounts</strong>' +
          '<span class="badge badge-navy">ALL CLUB TEAMS</span>' +
        '</div>' +
        '<span class="badge badge-emerald" style="font-variant-numeric:tabular-nums;">' +
          (clubWideAdmins.length + unassignedUsers.length) +
          ' Account' +
          (clubWideAdmins.length + unassignedUsers.length === 1 ? '' : 's') +
        '</span>' +
      '</div>' +
      '<div style="padding:10px 12px;display:flex;flex-direction:column;gap:10px;">' +
        (clubWideAdmins.length > 0 || unassignedActive.length > 0
          ? '<div>' +
              '<div class="perm-subgroup-hdr">Club Admins / Developers &amp; Suspended / Unassigned (' + (clubWideAdmins.length + unassignedActive.length) + ')</div>' +
              renderGroupTableHtml([...clubWideAdmins, ...unassignedActive]) +
            '</div>'
          : '') +
        (unassignedPending.length > 0
          ? '<div>' +
              '<div class="perm-subgroup-hdr">Unassigned Pending Approvals &amp; Invites (' + unassignedPending.length + ')</div>' +
              renderGroupTableHtml(unassignedPending) +
            '</div>'
          : '') +
      '</div>' +
    '</div>';

  container.innerHTML =
    '<div style="display:flex;flex-direction:column;gap:12px;">' +
      clubWideCardHtml +
      teamCardsHtml +
    '</div>';

  container.querySelectorAll('.perm-role-select').forEach(el => {
    const sel = el as HTMLSelectElement;
    sel.onchange = () => {
      const targetEmail = sel.getAttribute('data-email') || '';
      const newRole = sel.value;
      const currentPerms = ctx.computeUserPermissions(targetEmail);
      const uObj = users.find(x => x.email === targetEmail);
      const nextLibAccess =
        newRole === 'Suspended / No Access'
          ? { drills: false, videos: false }
          : newRole === 'Team Manager'
            ? { drills: false, videos: false }
            : newRole === 'Player'
              ? { drills: false, videos: true }
              : { drills: true, videos: true };

      ctx.saveUserAccessProfile(targetEmail, {
        name: (uObj && uObj.name) || targetEmail.split('@')[0],
        role: newRole,
        approvalStatus: newRole === 'Suspended / No Access' ? 'denied' : 'approved',
        teams:
          newRole === 'Club Admin'
            ? ctx.clubTeamsRegistry.map(t => t.name)
            : newRole === 'Suspended / No Access'
              ? []
              : currentPerms.teams.length
                ? currentPerms.teams
                : currentPerms.requestedTeams || [],
        libraryAccess: nextLibAccess
      });
      ctx.persistCurrentTeamState();
      ctx.applyAccessControlUI();
      ctx.renderRoster();
      rerenderSettings(ctx);
      ctx.showToast('Updated role for ' + targetEmail + ' to ' + newRole);
    };
  });

  container.querySelectorAll('.perm-team-cb').forEach(el => {
    const cb = el as HTMLInputElement;
    cb.onchange = () => {
      const targetEmail = cb.getAttribute('data-email') || '';
      const teamName = cb.getAttribute('data-team') || '';
      const currentPerms = ctx.computeUserPermissions(targetEmail);
      const uObj = users.find(x => x.email === targetEmail);
      const nextTeams = new Set(currentPerms.teams);
      if (cb.checked) nextTeams.add(teamName);
      else nextTeams.delete(teamName);

      ctx.saveUserAccessProfile(targetEmail, {
        name: (uObj && uObj.name) || targetEmail.split('@')[0],
        role: currentPerms.role,
        teams: Array.from(nextTeams),
        libraryAccess: currentPerms.libraryAccess
      });
      ctx.persistCurrentTeamState();
      ctx.applyAccessControlUI();
      rerenderSettings(ctx);
      ctx.showToast((cb.checked ? 'Granted ' : 'Removed ') + teamName + ' for ' + targetEmail);
    };
  });

  container.querySelectorAll('.perm-lib-cb').forEach(el => {
    const cb = el as HTMLInputElement;
    cb.onchange = () => {
      const targetEmail = cb.getAttribute('data-email') || '';
      const libKey = cb.getAttribute('data-lib') || 'drills';
      const currentPerms = ctx.computeUserPermissions(targetEmail);
      const uObj = users.find(x => x.email === targetEmail);
      const nextLib = Object.assign({}, currentPerms.libraryAccess, { [libKey]: cb.checked });

      ctx.saveUserAccessProfile(targetEmail, {
        name: (uObj && uObj.name) || targetEmail.split('@')[0],
        role: currentPerms.role,
        teams: currentPerms.teams,
        libraryAccess: nextLib
      });
      ctx.persistCurrentTeamState();
      ctx.applyAccessControlUI();
      ctx.renderDrillLibrary();
      ctx.renderVideoLibrary();
      rerenderSettings(ctx);
      ctx.showToast((cb.checked ? 'Unlocked ' : 'Locked ') + (libKey === 'drills' ? 'Drill Library' : 'Video Library') + ' for ' + targetEmail);
    };
  });

  container.querySelectorAll('.approve-pending-user-btn').forEach(btn => {
    (btn as HTMLElement).onclick = () => approvePendingUserAction(btn.getAttribute('data-email') || '', ctx, rerenderSettings);
  });
  container.querySelectorAll('.deny-pending-user-btn').forEach(btn => {
    (btn as HTMLElement).onclick = () => denyPendingUserAction(btn.getAttribute('data-email') || '', ctx, rerenderSettings);
  });

  container.querySelectorAll('.perm-remove-user-btn').forEach(btn => {
    (btn as HTMLElement).onclick = () => {
      const targetEmail = String(btn.getAttribute('data-email') || '').trim().toLowerCase();
      if (!targetEmail) return;
      ctx.removeClubAccessRecord(targetEmail);
      ctx.persistCurrentTeamState();
      ctx.applyAccessControlUI();
      rerenderSettings(ctx);
      ctx.showToast('Removed access record for ' + targetEmail);
    };
  });
}
