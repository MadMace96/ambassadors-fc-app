import { APP_VERSION, CLUB_ADMIN_EMAIL } from '../../shared/constants.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';

export interface SettingsViewContext {
  currentUser: { email?: string; displayName?: string } | null;
  isClubAdmin: boolean;
  userTeams: string[];
  adminViewModePrefs: { adminModeEnabled?: boolean; coachTeams?: string[] };
  clubSecuritySettings: Record<string, any>;
  userAccessRegistry: Record<string, Record<string, any>>;
  coachInvitesRegistry: Array<Record<string, any>>;
  clubTeamsRegistry: Array<{ name: string; code?: string; codeUpdatedAt?: number }>;
  versionHistoryLog: Array<{ version: string; date: string; note: string }>;
  getEffectiveAdminCoachTeams: () => string[];
  saveAdminViewModePrefs: () => void;
  applyAccessControlUI: () => void;
  syncAllClubTeamsFromCloud: () => void;
  buildMergedUsersDirectory: () => Array<Record<string, any>>;
  computeUserPermissions: (email: string) => {
    role: string;
    teams: string[];
    requestedTeams?: string[];
    libraryAccess: { drills: boolean; videos: boolean };
  };
  saveUserAccessProfile: (email: string, profile: Record<string, any>) => void;
  removeClubAccessRecord: (email: string) => void;
  ensureInviteToken: (inviteRecord: Record<string, any>) => string;
  isInviteTokenRevoked: (token: string) => boolean;
  revokeInviteToken: (token: string) => void;
  getInviteTeamsArray: (invite: Record<string, any>) => string[];
  buildSmartRegistrationInviteUrl: (inviteRecord: Record<string, any>) => string;
  getCalendarVisibleTeams: () => string[];
  getCalendarTeamAccent: (teamName: string) => { border: string };
  toggleTeamCalendarVisibility: (teamName: string, visible: boolean) => boolean;
  syncClubMetaToIndexedDB: () => void;
  populateTeamDropdowns: () => void;
  persistCurrentTeamState: () => unknown;
  renderDrillLibrary: () => void;
  renderVideoLibrary: () => void;
  renderRoster: () => void;
  renderCalendar: () => void;
  renderDocGovernanceSettings: () => void;
  copyTextToClipboard: (text: string) => void;
  showToast: (msg: string) => void;
}

export function approvePendingUserAction(targetEmail: string, ctx: SettingsViewContext): void {
  const clean = String(targetEmail || '').trim().toLowerCase();
  if (!clean || !ctx.isClubAdmin) return;
  const prof = ctx.userAccessRegistry[clean] || { email: clean, teams: [] };
  const reqTeams = Array.isArray(prof.requestedTeams) && prof.requestedTeams.length > 0
    ? prof.requestedTeams
    : (Array.isArray(prof.teams) ? prof.teams : []);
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
  renderSettingsPanelView(ctx);
  ctx.showToast('Approved access for ' + clean + '!');
}

export function denyPendingUserAction(targetEmail: string, ctx: SettingsViewContext): void {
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
  renderSettingsPanelView(ctx);
  ctx.showToast('Declined access request for ' + clean + '.');
}

export function renderLivePermissionsTableView(ctx: SettingsViewContext): void {
  const container = document.getElementById('livePermissionsTableContainer');
  const countBadge = document.getElementById('managedUsersCountBadge');
  if (!container || !ctx.isClubAdmin) return;

  const users = ctx.buildMergedUsersDirectory();
  if (countBadge) {
    countBadge.textContent = users.length + ' User' + (users.length === 1 ? '' : 's');
  }

  const ROLES_LIST = ['Assistant Coach', 'Head Coach', 'Team Manager', 'Club Admin', 'Suspended / No Access'];

  container.innerHTML = '<div class="perm-table-wrap">' +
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
        users.map(u => {
          const isPrimary = u.isPrimaryAdmin;
          const isAdminRow = u.role === 'Club Admin';
          const isSuspendedRow = u.role === 'Suspended / No Access';
          const isTeamManagerRow = u.role === 'Team Manager';

          let inviteStatusHtml = '';
          if (isPrimary) {
            inviteStatusHtml = '<span class="badge badge-navy">DEVELOPER</span>';
          } else if (u.approvalStatus === 'pending') {
            inviteStatusHtml = '<div>' +
              '<span class="badge badge-amber">&#9203; Pending Approval</span>' +
              (Array.isArray(u.requestedTeams) && u.requestedTeams.length
                ? '<div style="font-size:0.67rem;color:#92400e;font-weight:700;margin-top:3px;">Req: ' + escapeHtml(u.requestedTeams.join(', ')) + '</div>'
                : '') +
            '</div>';
          } else if (u.approvalStatus === 'denied') {
            inviteStatusHtml = '<span class="badge badge-red">&#128683; Declined</span>';
          } else if (u.inviteAccepted) {
            inviteStatusHtml = '<div>' +
              '<span class="badge badge-emerald">&#10003; Accepted</span>' +
              (u.acceptedAt ? '<div style="font-size:0.68rem;color:#047857;font-weight:700;margin-top:3px;">Joined ' + escapeHtml(u.acceptedAt) + '</div>' : '') +
            '</div>';
          } else {
            inviteStatusHtml = '<div>' +
              '<span class="badge badge-amber">&#9203; Pending Invite</span>' +
              (u.invitedAt ? '<div style="font-size:0.68rem;color:#92400e;font-weight:700;margin-top:3px;">Sent ' + escapeHtml(u.invitedAt) + '</div>' : '') +
            '</div>';
          }

          const roleCell = isPrimary
            ? '<span class="badge badge-navy">Club Admin</span>'
            : '<select class="select perm-role-select" data-email="' + escapeHtml(u.email) + '" style="padding:4px 8px;font-size:0.75rem;min-width:155px;">' +
                ROLES_LIST.map(r => '<option value="' + escapeHtml(r) + '"' + (u.role === r ? ' selected' : '') + '>' + escapeHtml(r) + '</option>').join('') +
              '</select>';

          const teamsCell = isPrimary || isAdminRow
            ? '<span class="badge badge-emerald">All Club Teams</span>'
            : (isSuspendedRow || u.approvalStatus === 'denied'
                ? '<span style="font-size:0.72rem;color:#dc2626;font-weight:700;">Access Suspended</span>'
                : (u.approvalStatus === 'pending'
                    ? '<span style="font-size:0.72rem;color:#92400e;font-weight:700;">Awaiting Approval (' + escapeHtml((u.requestedTeams || []).join(', ') || 'No team') + ')</span>'
                    : '<div style="display:flex;flex-wrap:wrap;">' +
                        ctx.clubTeamsRegistry.map(t => {
                          const hasTeam = u.teams.includes(t.name);
                          return '<label class="perm-mini-check' + (hasTeam ? ' checked' : '') + '">' +
                            '<input type="checkbox" class="perm-team-cb" data-email="' + escapeHtml(u.email) + '" data-team="' + escapeHtml(t.name) + '"' + (hasTeam ? ' checked' : '') + '>' +
                            '<span>' + escapeHtml(t.name) + '</span>' +
                          '</label>';
                        }).join('') +
                      '</div>'));

          const libCell = isPrimary || isAdminRow
            ? '<span class="badge badge-emerald">Drills + Videos</span>'
            : (isSuspendedRow || u.approvalStatus === 'pending' || u.approvalStatus === 'denied'
                ? '<span style="font-size:0.72rem;color:#dc2626;font-weight:700;">Locked</span>'
                : (isTeamManagerRow && !u.libraryAccess.drills && !u.libraryAccess.videos
                    ? '<span class="badge badge-amber" title="Team Managers only access Calendar, Session Plan attendance, Game Day, and Roster">Hidden (Team Manager)</span>'
                    : '<div style="display:flex;flex-wrap:wrap;">' +
                        '<label class="perm-mini-check' + (u.libraryAccess.drills ? ' checked' : '') + '">' +
                          '<input type="checkbox" class="perm-lib-cb" data-email="' + escapeHtml(u.email) + '" data-lib="drills"' + (u.libraryAccess.drills ? ' checked' : '') + '>' +
                          '<span>Drill Library</span>' +
                        '</label>' +
                        '<label class="perm-mini-check' + (u.libraryAccess.videos ? ' checked' : '') + '">' +
                          '<input type="checkbox" class="perm-lib-cb" data-email="' + escapeHtml(u.email) + '" data-lib="videos"' + (u.libraryAccess.videos ? ' checked' : '') + '>' +
                          '<span>Video Library</span>' +
                        '</label>' +
                      '</div>'));

          const actionsCell = isPrimary
            ? '<span style="font-size:0.7rem;color:#64748b;">Protected</span>'
            : (u.approvalStatus === 'pending'
                ? '<div style="display:flex;flex-wrap:wrap;gap:4px;">' +
                    '<button type="button" class="btn btn-emerald btn-sm approve-pending-user-btn" data-email="' + escapeHtml(u.email) + '" style="padding:3px 8px;font-size:0.7rem;">&#10003; Approve</button>' +
                    '<button type="button" class="btn btn-danger btn-sm deny-pending-user-btn" data-email="' + escapeHtml(u.email) + '" style="padding:3px 8px;font-size:0.7rem;">Deny</button>' +
                  '</div>'
                : '<button type="button" class="btn btn-danger btn-sm perm-remove-user-btn" data-email="' + escapeHtml(u.email) + '" style="padding:3px 8px;font-size:0.7rem;">Remove</button>');

          return '<tr>' +
            '<td>' +
              '<div style="font-weight:800;color:#0A2647;">' + escapeHtml(u.name) + '</div>' +
              '<div style="font-size:0.71rem;color:#64748b;">' + escapeHtml(u.email) + '</div>' +
            '</td>' +
            '<td>' + inviteStatusHtml + '</td>' +
            '<td>' + roleCell + '</td>' +
            '<td>' + teamsCell + '</td>' +
            '<td>' + libCell + '</td>' +
            '<td>' + actionsCell + '</td>' +
          '</tr>';
        }).join('') +
      '</tbody>' +
    '</table>' +
  '</div>';

  container.querySelectorAll('.perm-role-select').forEach(el => {
    const sel = el as HTMLSelectElement;
    sel.onchange = () => {
      const targetEmail = sel.getAttribute('data-email') || '';
      const newRole = sel.value;
      const currentPerms = ctx.computeUserPermissions(targetEmail);
      const uObj = users.find(x => x.email === targetEmail);
      const nextLibAccess = newRole === 'Suspended / No Access'
        ? { drills: false, videos: false }
        : (newRole === 'Team Manager' ? { drills: false, videos: false } : { drills: true, videos: true });

      ctx.saveUserAccessProfile(targetEmail, {
        name: (uObj && uObj.name) || targetEmail.split('@')[0],
        role: newRole,
        approvalStatus: newRole === 'Suspended / No Access' ? 'denied' : 'approved',
        teams: newRole === 'Club Admin'
          ? ctx.clubTeamsRegistry.map(t => t.name)
          : (newRole === 'Suspended / No Access' ? [] : (currentPerms.teams.length ? currentPerms.teams : (currentPerms.requestedTeams || []))),
        libraryAccess: nextLibAccess
      });
      ctx.persistCurrentTeamState();
      ctx.applyAccessControlUI();
      ctx.renderRoster();
      renderSettingsPanelView(ctx);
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
      const teamsArr = Array.from(nextTeams);

      ctx.saveUserAccessProfile(targetEmail, {
        name: (uObj && uObj.name) || targetEmail.split('@')[0],
        role: currentPerms.role,
        teams: teamsArr,
        libraryAccess: currentPerms.libraryAccess
      });
      ctx.persistCurrentTeamState();
      ctx.applyAccessControlUI();
      renderSettingsPanelView(ctx);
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
      renderSettingsPanelView(ctx);
      ctx.showToast((cb.checked ? 'Unlocked ' : 'Locked ') + (libKey === 'drills' ? 'Drill Library' : 'Video Library') + ' for ' + targetEmail);
    };
  });

  container.querySelectorAll('.approve-pending-user-btn').forEach(btn => {
    (btn as HTMLElement).onclick = () => approvePendingUserAction(btn.getAttribute('data-email') || '', ctx);
  });
  container.querySelectorAll('.deny-pending-user-btn').forEach(btn => {
    (btn as HTMLElement).onclick = () => denyPendingUserAction(btn.getAttribute('data-email') || '', ctx);
  });

  container.querySelectorAll('.perm-remove-user-btn').forEach(btn => {
    (btn as HTMLElement).onclick = () => {
      const targetEmail = String(btn.getAttribute('data-email') || '').trim().toLowerCase();
      if (!targetEmail) return;
      ctx.removeClubAccessRecord(targetEmail);
      ctx.persistCurrentTeamState();
      ctx.applyAccessControlUI();
      renderSettingsPanelView(ctx);
      ctx.showToast('Removed access record for ' + targetEmail);
    };
  });
}

export function renderSettingsPanelView(ctx: SettingsViewContext): void {
  const nameEl = document.getElementById('settingsCoachNameText');
  const emailEl = document.getElementById('settingsCoachEmailText');
  const verBadge = document.getElementById('appVersionBadge');
  const verCurr = document.getElementById('adminVersionCurrentText');
  const verList = document.getElementById('adminVersionHistoryList');
  const teamsList = document.getElementById('settingsAccessibleTeamsList');
  const invitesList = document.getElementById('invitedCoachesList');
  const invitesBadge = document.getElementById('invitedCoachesCountBadge');
  const approvalCheckbox = document.getElementById('requireAdminApprovalCheckbox') as HTMLInputElement | null;
  const pendingQueueEl = document.getElementById('pendingApprovalsQueueContainer');
  const pendingBadgeEl = document.getElementById('pendingApprovalsCountBadge');

  if (nameEl) nameEl.textContent = (ctx.currentUser && ctx.currentUser.displayName) || 'Staff';
  if (emailEl) emailEl.textContent = (ctx.currentUser && ctx.currentUser.email) || 'Signed-In Staff';
  if (verBadge) {
    verBadge.style.display = 'inline-block';
    verBadge.textContent = 'v' + APP_VERSION;
  }
  if (verCurr) verCurr.textContent = 'v' + APP_VERSION;

  const isPrimaryAdminEmail = Boolean(
    ctx.currentUser && String(ctx.currentUser.email || '').trim().toLowerCase() === CLUB_ADMIN_EMAIL.toLowerCase()
  );
  if (isPrimaryAdminEmail) {
    const modeBadge = document.getElementById('adminModeStatusBadge');
    const toggleBtn = document.getElementById('toggleAdminModeBtn');
    const teamsBox = document.getElementById('adminCoachTeamsCheckboxes');
    const isAdminOn = ctx.adminViewModePrefs.adminModeEnabled !== false;

    if (modeBadge) {
      modeBadge.textContent = isAdminOn ? 'Admin Mode: ON' : 'Admin Mode: OFF (Head Coach)';
      modeBadge.className = 'badge ' + (isAdminOn ? 'badge-navy' : 'badge-emerald');
    }
    if (toggleBtn) {
      toggleBtn.textContent = isAdminOn ? 'Switch to Head Coach View' : 'Turn Admin Mode ON';
      toggleBtn.className = 'btn btn-sm ' + (isAdminOn ? 'btn-outline' : 'btn-primary');
      toggleBtn.onclick = () => {
        ctx.adminViewModePrefs.adminModeEnabled = !isAdminOn;
        ctx.saveAdminViewModePrefs();
        ctx.applyAccessControlUI();
        ctx.syncAllClubTeamsFromCloud();
        renderSettingsPanelView(ctx);
        ctx.renderDrillLibrary();
        ctx.renderRoster();
        ctx.renderCalendar();
        ctx.showToast(ctx.adminViewModePrefs.adminModeEnabled
          ? 'Admin Mode ON — full club admin controls & all teams unlocked.'
          : 'Head Coach view ON — scoped to your selected teams.');
      };
    }
    if (teamsBox) {
      const selectedCoachTeams = ctx.getEffectiveAdminCoachTeams();
      teamsBox.innerHTML = ctx.clubTeamsRegistry.map(t => {
        const checked = selectedCoachTeams.includes(t.name);
        return '<label class="team-checkbox-pill">' +
          '<input type="checkbox" class="admin-coach-team-cb" value="' + escapeHtml(t.name) + '"' + (checked ? ' checked' : '') + '>' +
          '<span>' + escapeHtml(t.name) + '</span>' +
        '</label>';
      }).join('');
      teamsBox.querySelectorAll('.admin-coach-team-cb').forEach(el => {
        const cb = el as HTMLInputElement;
        cb.onchange = () => {
          const checkedNames = Array.from(teamsBox.querySelectorAll('.admin-coach-team-cb:checked')).map(
            node => (node as HTMLInputElement).value
          );
          if (checkedNames.length === 0) {
            cb.checked = true;
            ctx.showToast('Keep at least one team selected for Head Coach View.');
            return;
          }
          ctx.adminViewModePrefs.coachTeams = checkedNames;
          ctx.saveAdminViewModePrefs();
          ctx.applyAccessControlUI();
          renderSettingsPanelView(ctx);
          ctx.renderCalendar();
          ctx.showToast('Updated Head Coach team access.');
        };
      });
    }
  }

  if (approvalCheckbox && ctx.isClubAdmin) {
    approvalCheckbox.checked = ctx.clubSecuritySettings.requireAdminApproval !== false;
    approvalCheckbox.onchange = () => {
      ctx.clubSecuritySettings.requireAdminApproval = Boolean(approvalCheckbox.checked);
      ctx.clubSecuritySettings.updatedAt = Date.now();
      try {
        localStorage.setItem('afc_club_security_settings', JSON.stringify(ctx.clubSecuritySettings));
      } catch {
        // ignore storage errors
      }
      ctx.persistCurrentTeamState();
      renderSettingsPanelView(ctx);
      ctx.showToast(ctx.clubSecuritySettings.requireAdminApproval
        ? 'Club Admin approval is now required for uninvited self-registrations.'
        : 'Team Join Code auto-approval enabled.');
    };
  }

  if (pendingQueueEl && pendingBadgeEl && ctx.isClubAdmin) {
    const pendingUsers = Object.keys(ctx.userAccessRegistry)
      .map(k => ctx.userAccessRegistry[k])
      .filter(prof => prof && prof.approvalStatus === 'pending');
    pendingBadgeEl.textContent = pendingUsers.length + ' Pending Approval';
    pendingBadgeEl.className = 'badge ' + (pendingUsers.length > 0 ? 'badge-red' : 'badge-emerald');
    pendingQueueEl.innerHTML = pendingUsers.length === 0
      ? '<div style="font-size:0.75rem;color:#78350f;">No uninvited registrations waiting for approval right now.</div>'
      : pendingUsers.map(pu => {
          const reqTeams = Array.isArray(pu.requestedTeams) && pu.requestedTeams.length ? pu.requestedTeams.join(', ') : 'No team selected';
          return '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:#ffffff;border:1px solid #fbbf24;border-radius:9px;padding:8px 11px;font-size:0.78rem;">' +
            '<div>' +
              '<strong style="color:#0A2647;">' + escapeHtml(pu.name || pu.email) + '</strong> ' +
              '<span style="color:#64748b;">(' + escapeHtml(pu.email) + ')</span>' +
              '<div style="font-size:0.72rem;color:#92400e;margin-top:2px;">Requested: <strong>' + escapeHtml(reqTeams) + '</strong>' + (pu.requestedAt ? ' • ' + escapeHtml(pu.requestedAt) : '') + '</div>' +
            '</div>' +
            '<div style="display:flex;gap:6px;">' +
              '<button type="button" class="btn btn-emerald btn-sm queue-approve-btn" data-email="' + escapeHtml(pu.email) + '">&#10003; Approve</button>' +
              '<button type="button" class="btn btn-danger btn-sm queue-deny-btn" data-email="' + escapeHtml(pu.email) + '">Deny</button>' +
            '</div>' +
          '</div>';
        }).join('');
    pendingQueueEl.querySelectorAll('.queue-approve-btn').forEach(btn => {
      (btn as HTMLElement).onclick = () => approvePendingUserAction(btn.getAttribute('data-email') || '', ctx);
    });
    pendingQueueEl.querySelectorAll('.queue-deny-btn').forEach(btn => {
      (btn as HTMLElement).onclick = () => denyPendingUserAction(btn.getAttribute('data-email') || '', ctx);
    });
  }

  if (invitesBadge) {
    const activeInvites = ctx.coachInvitesRegistry.filter(inv => !inv.revoked);
    const acceptedCount = activeInvites.filter(inv => {
      const em = String(inv.email || '').trim().toLowerCase();
      const prof = ctx.userAccessRegistry[em] || {};
      return Boolean(inv.accepted || inv.acceptedAt || prof.acceptedAt || prof.lastSignedInAt);
    }).length;
    invitesBadge.textContent = activeInvites.length + ' Active (' + acceptedCount + ' Accepted)';
  }

  if (invitesList && ctx.isClubAdmin) {
    invitesList.innerHTML = ctx.coachInvitesRegistry.length === 0
      ? '<div style="font-size:0.78rem;color:#64748b;padding:6px 2px;">No coaches or team managers invited yet. Select teams and enter an email above to send a single-use invite.</div>'
      : ctx.coachInvitesRegistry.map((inv, idx) => {
          ctx.ensureInviteToken(inv);
          const em = String(inv.email || '').trim().toLowerCase();
          const prof = ctx.userAccessRegistry[em] || {};
          const isRevoked = Boolean(inv.revoked || ctx.isInviteTokenRevoked(inv.inviteToken));
          const isAccepted = !isRevoked && Boolean(inv.accepted || inv.acceptedAt || inv.redeemedAt || prof.acceptedAt || prof.lastSignedInAt);
          const acceptedDate = inv.redeemedAt || inv.acceptedAt || prof.acceptedAt || prof.lastSignedInAt || '';
          const shortToken = String(inv.inviteToken || '').slice(0, 11);

          const invTeams = ctx.getInviteTeamsArray(inv);
          const teamBadgesHtml = invTeams.includes('ALL_TEAMS')
            ? '<span class="badge badge-emerald">All Club Teams</span>'
            : invTeams.map(tName => '<span class="badge badge-navy">' + escapeHtml(tName) + '</span>').join('');

          const acceptanceBadgeHtml = isRevoked
            ? '<span class="badge badge-red">&#128683; Revoked' + (inv.revokedAt ? ' (' + escapeHtml(inv.revokedAt) + ')' : '') + '</span>'
            : (isAccepted
                ? '<span class="badge badge-emerald">&#10003; Single-Use Claimed' + (acceptedDate ? ' (' + escapeHtml(acceptedDate) + ')' : '') + '</span>'
                : '<span class="badge badge-amber">&#9203; Pending (Single-Use Token: ' + escapeHtml(shortToken) + '…)</span>');

          return '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:#ffffff;border:1px solid ' + (isRevoked ? '#fca5a5' : (isAccepted ? '#6ee7b7' : '#fcd34d')) + ';border-radius:9px;padding:8px 11px;font-size:0.8rem;">' +
            '<div>' +
              '<strong style="color:#0A2647;">' + escapeHtml(inv.name || inv.email) + '</strong> ' +
              '<span style="color:#64748b;">(' + escapeHtml(inv.email) + ')</span>' +
              '<div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:5px;align-items:center;">' +
                acceptanceBadgeHtml +
                '<span class="badge badge-navy">' + escapeHtml(inv.role || 'Assistant Coach') + '</span>' +
                teamBadgesHtml +
              '</div>' +
            '</div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
              (!isRevoked && !isAccepted
                ? '<button type="button" class="btn btn-outline btn-sm copy-invite-link-btn" data-idx="' + idx + '">Copy Reg Link</button>' +
                  '<button type="button" class="btn btn-danger btn-sm revoke-coach-invite-btn" data-idx="' + idx + '">Revoke Token</button>'
                : '') +
              '<button type="button" class="btn btn-outline btn-sm remove-coach-invite-btn" data-idx="' + idx + '" title="Remove from invite list">&#215; Remove</button>' +
            '</div>' +
          '</div>';
        }).join('');

    invitesList.querySelectorAll('.copy-invite-link-btn').forEach(btn => {
      (btn as HTMLElement).onclick = () => {
        const inv = ctx.coachInvitesRegistry[parseInt(btn.getAttribute('data-idx') || '-1', 10)];
        if (!inv || inv.revoked) return;
        const regUrl = ctx.buildSmartRegistrationInviteUrl(inv);
        ctx.copyTextToClipboard(regUrl);
        ctx.showToast('Copied single-use registration link for ' + inv.email + '!');
      };
    });

    invitesList.querySelectorAll('.revoke-coach-invite-btn').forEach(btn => {
      (btn as HTMLElement).onclick = () => {
        const idx = parseInt(btn.getAttribute('data-idx') || '-1', 10);
        const inv = ctx.coachInvitesRegistry[idx];
        if (!inv) return;
        inv.revoked = true;
        inv.revokedAt = getLocalTodayIso();
        inv.updatedAt = Date.now();
        if (inv.inviteToken) ctx.revokeInviteToken(inv.inviteToken);
        const em = String(inv.email || '').trim().toLowerCase();
        const prof = ctx.userAccessRegistry[em];
        if (prof && !prof.acceptedAt && !prof.lastSignedInAt) {
          delete ctx.userAccessRegistry[em];
          if (!ctx.clubSecuritySettings.removedAccessEmails || typeof ctx.clubSecuritySettings.removedAccessEmails !== 'object') {
            ctx.clubSecuritySettings.removedAccessEmails = {};
          }
          ctx.clubSecuritySettings.removedAccessEmails[em] = Date.now();
          ctx.clubSecuritySettings.updatedAt = Date.now();
          try {
            localStorage.setItem('afc_club_security_settings', JSON.stringify(ctx.clubSecuritySettings));
            localStorage.setItem('afc_user_access_registry', JSON.stringify(ctx.userAccessRegistry));
          } catch {
            // ignore storage errors
          }
        }
        ctx.persistCurrentTeamState();
        renderSettingsPanelView(ctx);
        ctx.showToast('Revoked invite token for ' + inv.email + ' — old registration link is now invalid.');
      };
    });

    invitesList.querySelectorAll('.remove-coach-invite-btn').forEach(btn => {
      (btn as HTMLElement).onclick = () => {
        const idx = parseInt(btn.getAttribute('data-idx') || '-1', 10);
        const removed = ctx.coachInvitesRegistry[idx];
        if (!removed) return;
        const em = String(removed.email || '').trim().toLowerCase();
        const prof = ctx.userAccessRegistry[em];
        const isUnaccepted = !prof || (!prof.acceptedAt && !prof.lastSignedInAt);
        if (em && isUnaccepted) {
          ctx.removeClubAccessRecord(em);
        } else {
          ctx.coachInvitesRegistry.splice(idx, 1);
          if (removed.inviteToken) ctx.revokeInviteToken(removed.inviteToken);
          try { localStorage.setItem('afc_coach_invites', JSON.stringify(ctx.coachInvitesRegistry)); } catch {
            // ignore
          }
        }
        ctx.persistCurrentTeamState();
        renderSettingsPanelView(ctx);
        ctx.showToast('Removed invite record for ' + (removed.email || 'staff'));
      };
    });
  }

  if (ctx.isClubAdmin) {
    renderLivePermissionsTableView(ctx);
  }

  if (teamsList) {
    const accessibleTeamObjs = ctx.clubTeamsRegistry.filter(t => ctx.userTeams.includes(t.name));
    const visibleCalTeams = ctx.getCalendarVisibleTeams();
    teamsList.innerHTML = accessibleTeamObjs.length === 0
      ? '<div style="font-size:0.78rem;color:#64748b;padding:6px 2px;">No teams unlocked yet. Click <strong>+ Join with Code</strong> above and enter your Team Join Code.</div>'
      : accessibleTeamObjs.map(t => {
          const isVisible = visibleCalTeams.includes(t.name);
          const accent = ctx.getCalendarTeamAccent(t.name);
          const codeEditorHtml = ctx.isClubAdmin
            ? '<div style="display:inline-flex;align-items:center;gap:4px;margin-left:6px;">' +
                '<span style="font-size:0.7rem;color:#64748b;font-weight:700;">Code:</span>' +
                '<input type="text" class="input inline-team-code-input" data-team="' + escapeHtml(t.name) + '" value="' + escapeHtml(t.code || '') + '" maxlength="20" aria-label="Team Code for ' + escapeHtml(t.name) + '">' +
                '<button type="button" class="btn btn-outline btn-sm save-team-code-btn" data-team="' + escapeHtml(t.name) + '" style="padding:3px 7px;font-size:0.7rem;">Save</button>' +
              '</div>'
            : '';
          return '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:#ffffff;border:1px solid #cbd5e1;border-left:4px solid ' + accent.border + ';border-radius:8px;padding:7px 10px;font-size:0.8rem;">' +
            '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:4px;"><strong>' + escapeHtml(t.name) + '</strong>' + codeEditorHtml + '</div>' +
            '<label class="team-checkbox-pill" style="margin:0;padding:4px 10px;font-size:0.74rem;">' +
              '<input type="checkbox" class="toggle-cal-team-cb" data-team="' + escapeHtml(t.name) + '"' + (isVisible ? ' checked' : '') + '>' +
              '<span>' + (isVisible ? 'Viewing' : 'Hidden') + '</span>' +
            '</label>' +
          '</div>';
        }).join('');

    teamsList.querySelectorAll('.toggle-cal-team-cb').forEach(el => {
      const cb = el as HTMLInputElement;
      cb.onchange = () => {
        const targetTeam = cb.getAttribute('data-team') || '';
        const ok = ctx.toggleTeamCalendarVisibility(targetTeam, cb.checked);
        if (!ok) {
          cb.checked = true;
          return;
        }
        renderSettingsPanelView(ctx);
        ctx.renderCalendar();
      };
    });

    const handleInlineCodeSave = (teamName: string, rawVal: string) => {
      if (!ctx.isClubAdmin || !teamName) return;
      const cleanCode = String(rawVal || '').trim().toUpperCase();
      if (!cleanCode || cleanCode.length < 3) {
        ctx.showToast('Team code must be at least 3 characters.');
        return;
      }
      const duplicate = ctx.clubTeamsRegistry.find(ct => ct.name !== teamName && String(ct.code || '').trim().toUpperCase() === cleanCode);
      if (duplicate) {
        ctx.showToast('Code "' + cleanCode + '" is already used by ' + duplicate.name + '.');
        return;
      }
      const targetObj = ctx.clubTeamsRegistry.find(ct => ct.name === teamName);
      if (!targetObj) return;
      if (String(targetObj.code || '').trim().toUpperCase() === cleanCode) {
        ctx.showToast('Team code for ' + teamName + ' is already ' + cleanCode + '.');
        return;
      }
      targetObj.code = cleanCode;
      targetObj.codeUpdatedAt = Date.now();
      try { localStorage.setItem('afc_club_teams', JSON.stringify(ctx.clubTeamsRegistry)); } catch {
        // ignore
      }
      ctx.syncClubMetaToIndexedDB();
      ctx.populateTeamDropdowns();
      ctx.persistCurrentTeamState();
      renderSettingsPanelView(ctx);
      ctx.showToast('Updated join code for ' + teamName + ' to ' + cleanCode + '.');
    };

    teamsList.querySelectorAll('.save-team-code-btn').forEach(btn => {
      (btn as HTMLElement).onclick = () => {
        const teamName = btn.getAttribute('data-team') || '';
        const matchingInp = Array.from(teamsList.querySelectorAll('.inline-team-code-input')).find(
          el => el.getAttribute('data-team') === teamName
        ) as HTMLInputElement | undefined;
        handleInlineCodeSave(teamName, matchingInp ? matchingInp.value : '');
      };
    });
    teamsList.querySelectorAll('.inline-team-code-input').forEach(el => {
      const inp = el as HTMLInputElement;
      inp.onkeydown = (e: KeyboardEvent) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleInlineCodeSave(inp.getAttribute('data-team') || '', inp.value);
        }
      };
    });
  }

  if (verList && ctx.isClubAdmin) {
    verList.innerHTML = ctx.versionHistoryLog.map(v =>
      '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;font-size:0.76rem;">' +
        '<strong style="font-family:monospace;color:#0A2647;">v' + escapeHtml(v.version) + '</strong> ' +
        '<span style="color:#64748b;">(' + escapeHtml(v.date) + ')</span> — ' + escapeHtml(v.note) +
      '</div>'
    ).join('');
  }
  ctx.renderDocGovernanceSettings();
}
