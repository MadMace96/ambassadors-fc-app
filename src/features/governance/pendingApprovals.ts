import { CLUB_ADMIN_EMAIL } from '../../shared/constants.ts';
import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';
import { canRoleApproveTarget } from '../auth/permissions.ts';
import type { SettingsViewContext } from './settingsPermissionsTable.ts';

function resolveViewerRoleAndTeams(ctx: SettingsViewContext): {
  isAdmin: boolean;
  role: string;
  teams: string[];
} {
  if (ctx.isClubAdmin) {
    return {
      isAdmin: true,
      role: 'Club Admin',
      teams: ctx.clubTeamsRegistry.map(t => t.name)
    };
  }
  const role = String(ctx.currentUserRole || '').trim();
  const teams = Array.isArray(ctx.userTeams) ? ctx.userTeams : [];
  return { isAdmin: false, role, teams };
}

function getPendingTargetTeams(prof: Record<string, any>): string[] {
  if (Array.isArray(prof.requestedTeams) && prof.requestedTeams.length > 0) return prof.requestedTeams;
  if (Array.isArray(prof.teams) && prof.teams.length > 0) return prof.teams;
  return [];
}

function getPendingTargetRole(prof: Record<string, any>): string {
  const raw = String(prof.role || '').trim();
  return raw && raw !== 'Suspended / No Access' ? raw : 'Assistant Coach';
}

export function getEligiblePendingApprovals(ctx: SettingsViewContext): Array<Record<string, any>> {
  const viewer = resolveViewerRoleAndTeams(ctx);
  if (!viewer.isAdmin && viewer.role !== 'Head Coach' && viewer.role !== 'Assistant Coach') return [];
  return Object.keys(ctx.userAccessRegistry || {})
    .map(k => ctx.userAccessRegistry[k])
    .filter(prof => {
      if (!prof || prof.approvalStatus !== 'pending') return false;
      const targetRole = getPendingTargetRole(prof);
      const targetTeams = getPendingTargetTeams(prof);
      return canRoleApproveTarget(viewer.role, targetRole, viewer.teams, targetTeams, viewer.isAdmin);
    });
}

function canViewerActOnPending(prof: Record<string, any>, ctx: SettingsViewContext): boolean {
  const viewer = resolveViewerRoleAndTeams(ctx);
  return canRoleApproveTarget(
    viewer.role,
    getPendingTargetRole(prof),
    viewer.teams,
    getPendingTargetTeams(prof),
    viewer.isAdmin
  );
}

export function approvePendingUserAction(
  targetEmail: string,
  ctx: SettingsViewContext,
  rerenderSettings: (c: SettingsViewContext) => void
): void {
  const clean = String(targetEmail || '').trim().toLowerCase();
  if (!clean) return;
  const prof = ctx.userAccessRegistry[clean];
  if (!prof || !canViewerActOnPending(prof, ctx)) {
    ctx.showToast('You do not have permission to approve this role.');
    return;
  }
  const effRole = getPendingTargetRole(prof);
  const reqTeams = getPendingTargetTeams(prof);
  const nextTeams = effRole === 'Club Admin' ? ['ALL_TEAMS'] : reqTeams;
  const isTM = effRole === 'Team Manager';
  const isPlayer = effRole === 'Player';
  const approverEmail = (ctx.currentUser && ctx.currentUser.email) || CLUB_ADMIN_EMAIL;
  const updates = {
    name: prof.name || clean.split('@')[0],
    role: effRole,
    teams: nextTeams,
    requestedTeams: [],
    approvalStatus: 'approved',
    approvedBy: approverEmail,
    approvedAt: getLocalTodayIso(),
    acceptedAt: prof.acceptedAt || getLocalTodayIso(),
    libraryAccess: isTM
      ? { drills: false, videos: false }
      : isPlayer
        ? { drills: false, videos: nextTeams.length > 0 }
        : { drills: true, videos: true }
  };
  ctx.saveUserAccessProfile(clean, updates);
  if (typeof ctx.syncUserRegistrationToCloud === 'function') {
    void ctx.syncUserRegistrationToCloud(clean, updates, '');
  }
  ctx.persistCurrentTeamState();
  ctx.applyAccessControlUI();
  rerenderSettings(ctx);
  ctx.showToast('Approved ' + effRole + ' access for ' + clean + '!');
}

export function denyPendingUserAction(
  targetEmail: string,
  ctx: SettingsViewContext,
  rerenderSettings: (c: SettingsViewContext) => void
): void {
  const clean = String(targetEmail || '').trim().toLowerCase();
  if (!clean) return;
  const prof = ctx.userAccessRegistry[clean];
  if (!prof || !canViewerActOnPending(prof, ctx)) {
    ctx.showToast('You do not have permission to decline this request.');
    return;
  }
  const updates = {
    name: prof.name || clean.split('@')[0],
    role: 'Suspended / No Access',
    teams: [],
    requestedTeams: [],
    approvalStatus: 'denied',
    libraryAccess: { drills: false, videos: false }
  };
  ctx.saveUserAccessProfile(clean, updates);
  if (typeof ctx.syncUserRegistrationToCloud === 'function') {
    void ctx.syncUserRegistrationToCloud(clean, updates, '');
  }
  ctx.persistCurrentTeamState();
  ctx.applyAccessControlUI();
  rerenderSettings(ctx);
  ctx.showToast('Declined access request for ' + clean + '.');
}

function buildPendingRowsHtml(pendingUsers: Array<Record<string, any>>): string {
  if (pendingUsers.length === 0) {
    return '<div class="pending-approvals-empty">No registrations waiting for approval right now.</div>';
  }
  return pendingUsers
    .map(pu => {
      const roleLabel = getPendingTargetRole(pu);
      const rawTeams = getPendingTargetTeams(pu);
      const reqTeams =
        roleLabel === 'Club Admin' || rawTeams.includes('ALL_TEAMS')
          ? 'All Club Teams'
          : rawTeams.length > 0
            ? rawTeams.join(', ')
            : 'No team selected';
      const emailAttr = escapeHtml(pu.email || '');
      return (
        '<div class="pending-approval-row">' +
          '<div class="pending-approval-info">' +
            '<div class="pending-approval-name-line">' +
              '<strong class="pending-approval-name">' + escapeHtml(pu.name || pu.email) + '</strong> ' +
              '<span class="pending-approval-email">(' + emailAttr + ')</span>' +
            '</div>' +
            '<div class="pending-approval-meta">' +
              '<span class="badge badge-navy">' + escapeHtml(roleLabel) + '</span> ' +
              '<span>' + escapeHtml(reqTeams) + (pu.requestedAt ? ' &middot; ' + escapeHtml(pu.requestedAt) : '') + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="pending-approval-actions">' +
            '<button type="button" class="btn btn-emerald btn-sm queue-approve-btn" data-email="' + emailAttr + '">&#10003; Approve</button>' +
            '<button type="button" class="btn btn-danger btn-sm queue-deny-btn" data-email="' + emailAttr + '">Deny</button>' +
          '</div>' +
        '</div>'
      );
    })
    .join('');
}

function bindPendingRowActions(
  container: HTMLElement,
  ctx: SettingsViewContext,
  rerenderSettings: (c: SettingsViewContext) => void
): void {
  container.querySelectorAll('.queue-approve-btn').forEach(btn => {
    (btn as HTMLElement).onclick = () => approvePendingUserAction(btn.getAttribute('data-email') || '', ctx, rerenderSettings);
  });
  container.querySelectorAll('.queue-deny-btn').forEach(btn => {
    (btn as HTMLElement).onclick = () => denyPendingUserAction(btn.getAttribute('data-email') || '', ctx, rerenderSettings);
  });
}

export function renderPendingApprovalsSections(
  ctx: SettingsViewContext,
  rerenderSettings: (c: SettingsViewContext) => void
): void {
  const viewer = resolveViewerRoleAndTeams(ctx);
  const eligible = getEligiblePendingApprovals(ctx);

  // Admin queue inside Staff Invites & Permissions
  const adminQueueEl = document.getElementById('pendingApprovalsQueueContainer');
  const adminBadgeEl = document.getElementById('pendingApprovalsCountBadge');
  const hubApprovalsCount = document.getElementById('permHubApprovalsCount');

  if (adminBadgeEl && ctx.isClubAdmin) {
    adminBadgeEl.textContent = eligible.length + ' Pending';
    adminBadgeEl.className = 'badge ' + (eligible.length > 0 ? 'badge-red' : 'badge-emerald');
  }
  if (hubApprovalsCount && ctx.isClubAdmin) {
    hubApprovalsCount.textContent = String(eligible.length);
    hubApprovalsCount.classList.toggle('has-pending', eligible.length > 0);
  }
  if (adminQueueEl && ctx.isClubAdmin) {
    adminQueueEl.innerHTML = buildPendingRowsHtml(eligible);
    bindPendingRowActions(adminQueueEl, ctx, rerenderSettings);
  }

  // Head Coach & Assistant Coach card in Settings
  const coachCardEl = document.getElementById('coachPendingApprovalsCard');
  const coachQueueEl = document.getElementById('coachPendingApprovalsQueueContainer');
  const coachBadgeEl = document.getElementById('coachPendingApprovalsCountBadge');
  const coachHintEl = document.getElementById('coachPendingApprovalsHint');
  const isCoachApprover = !viewer.isAdmin && (viewer.role === 'Head Coach' || viewer.role === 'Assistant Coach');

  if (coachCardEl) {
    coachCardEl.style.display = isCoachApprover ? '' : 'none';
  }
  if (isCoachApprover && coachQueueEl) {
    if (coachBadgeEl) {
      coachBadgeEl.textContent = eligible.length + ' Pending';
      coachBadgeEl.className = 'badge ' + (eligible.length > 0 ? 'badge-red' : 'badge-emerald');
    }
    if (coachHintEl) {
      coachHintEl.textContent =
        viewer.role === 'Head Coach'
          ? 'Approve Assistant Coaches, Team Managers, and Players for your team(s).'
          : 'Approve Team Managers and Players for your team(s).';
    }
    coachQueueEl.innerHTML = buildPendingRowsHtml(eligible);
    bindPendingRowActions(coachQueueEl, ctx, rerenderSettings);
  }
}
