import { APP_FEATURE_ROADMAP_CATEGORIES } from '../../core/versionLog.ts';
import { APP_VERSION, CLUB_ADMIN_EMAIL } from '../../shared/constants.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import { renderAccessibleTeamsSection, renderCoachInvitesSection } from './settingsInvitesAndTeams.ts';
import {
  approvePendingUserAction as approvePendingUserBase,
  denyPendingUserAction as denyPendingUserBase,
  renderLivePermissionsTableSection,
  type SettingsViewContext
} from './settingsPermissionsTable.ts';

export type { SettingsViewContext };

export function approvePendingUserAction(targetEmail: string, ctx: SettingsViewContext): void {
  approvePendingUserBase(targetEmail, ctx, renderSettingsPanelView);
}

export function denyPendingUserAction(targetEmail: string, ctx: SettingsViewContext): void {
  denyPendingUserBase(targetEmail, ctx, renderSettingsPanelView);
}

export function renderLivePermissionsTableView(ctx: SettingsViewContext): void {
  renderLivePermissionsTableSection(ctx, renderSettingsPanelView);
}

export function renderSettingsPanelView(ctx: SettingsViewContext): void {
  const nameEl = document.getElementById('settingsCoachNameText');
  const emailEl = document.getElementById('settingsCoachEmailText');
  const verBadge = document.getElementById('appVersionBadge');
  const verCurr = document.getElementById('adminVersionCurrentText');
  const verList = document.getElementById('adminVersionHistoryList');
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

  const basePerms =
    ctx.currentUser && ctx.currentUser.email
      ? ctx.computeUserPermissions(ctx.currentUser.email, { skipAdminPreview: true })
      : null;
  const isBaseAdminAccount = Boolean(
    ctx.currentUser &&
      (String(ctx.currentUser.email || '').trim().toLowerCase() === CLUB_ADMIN_EMAIL.toLowerCase() ||
        (basePerms && (basePerms.isAdmin || basePerms.role === 'Club Admin')))
  );
  if (isBaseAdminAccount) {
    const modeBadge = document.getElementById('adminModeStatusBadge');
    const toggleBtn = document.getElementById('toggleAdminModeBtn');
    const rolePillsWrap = document.getElementById('adminPreviewRolePills');
    const teamsBox = document.getElementById('adminCoachTeamsCheckboxes');
    const activePreviewRole =
      ctx.adminViewModePrefs.previewRole || (ctx.adminViewModePrefs.adminModeEnabled === false ? 'Head Coach' : 'Club Admin');
    const isAdminOn = activePreviewRole === 'Club Admin';

    const switchPreviewRole = (nextRole: 'Club Admin' | 'Head Coach' | 'Assistant Coach' | 'Team Manager' | 'Player') => {
      ctx.adminViewModePrefs.previewRole = nextRole;
      ctx.adminViewModePrefs.adminModeEnabled = nextRole === 'Club Admin';
      ctx.saveAdminViewModePrefs();
      ctx.applyAccessControlUI();
      ctx.syncAllClubTeamsFromCloud();
      renderSettingsPanelView(ctx);
      ctx.renderDrillLibrary();
      ctx.renderVideoLibrary();
      ctx.renderRoster();
      ctx.renderCalendar();
      ctx.showToast(
        nextRole === 'Club Admin'
          ? 'Club Admin Mode ON — full club admin controls & all teams unlocked.'
          : 'Previewing workspace as ' + nextRole + ' (scoped to selected teams).'
      );
    };

    if (modeBadge) {
      modeBadge.textContent = isAdminOn ? 'Admin Mode: ON' : 'Previewing: ' + activePreviewRole;
      modeBadge.className = 'badge ' + (isAdminOn ? 'badge-navy' : activePreviewRole === 'Player' ? 'badge-amber' : 'badge-emerald');
    }
    if (toggleBtn) {
      toggleBtn.style.display = isAdminOn ? 'none' : 'inline-flex';
      toggleBtn.textContent = 'Return to Club Admin Mode';
      toggleBtn.className = 'btn btn-primary btn-sm';
      toggleBtn.onclick = () => switchPreviewRole('Club Admin');
    }
    if (rolePillsWrap) {
      const rolesOrder: Array<'Club Admin' | 'Head Coach' | 'Assistant Coach' | 'Team Manager' | 'Player'> = [
        'Club Admin',
        'Head Coach',
        'Assistant Coach',
        'Team Manager',
        'Player'
      ];
      rolePillsWrap.innerHTML = rolesOrder
        .map(roleOpt => {
          const isActive = activePreviewRole === roleOpt;
          return (
            '<button type="button" class="btn btn-sm ' +
            (isActive ? 'btn-primary' : 'btn-outline') +
            ' admin-preview-role-btn" data-preview-role="' +
            escapeHtml(roleOpt) +
            '">' +
            (isActive ? '&#10003; ' : '') +
            escapeHtml(roleOpt) +
            '</button>'
          );
        })
        .join('');
      rolePillsWrap.querySelectorAll('.admin-preview-role-btn').forEach(node => {
        const btn = node as HTMLButtonElement;
        btn.onclick = () => {
          const nextRole = (btn.getAttribute('data-preview-role') || 'Club Admin') as
            | 'Club Admin'
            | 'Head Coach'
            | 'Assistant Coach'
            | 'Team Manager'
            | 'Player';
          switchPreviewRole(nextRole);
        };
      });
    }
    const teamsWrap = document.getElementById('adminCoachTeamsWrap');
    if (teamsWrap) {
      teamsWrap.style.display = isAdminOn ? 'none' : 'block';
    }
    if (teamsBox) {
      const selectedCoachTeams = ctx.getEffectiveAdminCoachTeams();
      teamsBox.innerHTML = ctx.clubTeamsRegistry
        .map(t => {
          const checked = selectedCoachTeams.includes(t.name);
          return (
            '<label class="team-checkbox-pill">' +
              '<input type="checkbox" class="admin-coach-team-cb" value="' +
              escapeHtml(t.name) +
              '"' +
              (checked ? ' checked' : '') +
              '>' +
              '<span>' +
              escapeHtml(t.name) +
              '</span>' +
            '</label>'
          );
        })
        .join('');
      teamsBox.querySelectorAll('.admin-coach-team-cb').forEach(el => {
        const cb = el as HTMLInputElement;
        cb.onchange = () => {
          const checkedNames = Array.from(teamsBox.querySelectorAll('.admin-coach-team-cb:checked')).map(
            node => (node as HTMLInputElement).value
          );
          if (checkedNames.length === 0) {
            cb.checked = true;
            ctx.showToast('Keep at least one team selected for non-admin preview.');
            return;
          }
          ctx.adminViewModePrefs.coachTeams = checkedNames;
          ctx.saveAdminViewModePrefs();
          ctx.applyAccessControlUI();
          ctx.syncAllClubTeamsFromCloud();
          renderSettingsPanelView(ctx);
          ctx.renderCalendar();
          ctx.showToast('Updated scoped team access.');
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
      ctx.showToast(
        ctx.clubSecuritySettings.requireAdminApproval
          ? 'Club Admin approval is now required for uninvited self-registrations.'
          : 'Team Join Code auto-approval enabled.'
      );
    };
  }

  if (pendingQueueEl && pendingBadgeEl && ctx.isClubAdmin) {
    const pendingUsers = Object.keys(ctx.userAccessRegistry)
      .map(k => ctx.userAccessRegistry[k])
      .filter(prof => prof && prof.approvalStatus === 'pending');
    pendingBadgeEl.textContent = pendingUsers.length + ' Pending Approval';
    pendingBadgeEl.className = 'badge ' + (pendingUsers.length > 0 ? 'badge-red' : 'badge-emerald');
    pendingQueueEl.innerHTML =
      pendingUsers.length === 0
        ? '<div style="font-size:0.75rem;color:#78350f;">No uninvited registrations waiting for approval right now.</div>'
        : pendingUsers
            .map(pu => {
              const reqTeams =
                Array.isArray(pu.requestedTeams) && pu.requestedTeams.length ? pu.requestedTeams.join(', ') : 'No team selected';
              return (
                '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:#ffffff;border:1px solid #fbbf24;border-radius:9px;padding:8px 11px;font-size:0.78rem;">' +
                  '<div>' +
                    '<strong style="color:#0A2647;">' + escapeHtml(pu.name || pu.email) + '</strong> ' +
                    '<span style="color:#64748b;">(' + escapeHtml(pu.email) + ')</span>' +
                    '<div style="font-size:0.72rem;color:#92400e;margin-top:2px;">Requested: <strong>' +
                      escapeHtml(reqTeams) +
                      '</strong>' +
                      (pu.requestedAt ? ' • ' + escapeHtml(pu.requestedAt) : '') +
                    '</div>' +
                  '</div>' +
                  '<div style="display:flex;gap:6px;">' +
                    '<button type="button" class="btn btn-emerald btn-sm queue-approve-btn" data-email="' + escapeHtml(pu.email) + '">&#10003; Approve</button>' +
                    '<button type="button" class="btn btn-danger btn-sm queue-deny-btn" data-email="' + escapeHtml(pu.email) + '">Deny</button>' +
                  '</div>' +
                '</div>'
              );
            })
            .join('');
    pendingQueueEl.querySelectorAll('.queue-approve-btn').forEach(btn => {
      (btn as HTMLElement).onclick = () => approvePendingUserAction(btn.getAttribute('data-email') || '', ctx);
    });
    pendingQueueEl.querySelectorAll('.queue-deny-btn').forEach(btn => {
      (btn as HTMLElement).onclick = () => denyPendingUserAction(btn.getAttribute('data-email') || '', ctx);
    });
  }

  renderCoachInvitesSection(ctx, renderSettingsPanelView);
  if (ctx.isClubAdmin) {
    renderLivePermissionsTableView(ctx);
  }
  renderAccessibleTeamsSection(ctx, renderSettingsPanelView);

  const featureGridEl = document.getElementById('adminFeatureCategoryGrid');
  const featureCountBadgeEl = document.getElementById('adminFeatureCountBadge');
  if (featureCountBadgeEl) {
    const totalDone = APP_FEATURE_ROADMAP_CATEGORIES.reduce((sum, cat) => sum + cat.features.length, 0);
    featureCountBadgeEl.textContent = APP_FEATURE_ROADMAP_CATEGORIES.length + ' Categories • ' + totalDone + ' Done';
  }
  if (featureGridEl && ctx.isClubAdmin) {
    featureGridEl.innerHTML = APP_FEATURE_ROADMAP_CATEGORIES.map(
      cat =>
        '<div class="feature-category-card">' +
          '<div class="feature-category-header">' +
            '<span class="feature-category-name">' + escapeHtml(cat.category) + '</span>' +
            '<span class="badge badge-emerald">' + escapeHtml(cat.badge) + '</span>' +
          '</div>' +
          '<ul class="feature-category-list">' +
            cat.features.map(f => '<li>&#10003; ' + escapeHtml(f) + '</li>').join('') +
          '</ul>' +
        '</div>'
    ).join('');
  }

  if (verList && ctx.isClubAdmin) {
    verList.innerHTML = ctx.versionHistoryLog
      .map(
        v =>
          '<div class="version-log-entry">' +
            '<strong class="version-log-ver">v' + escapeHtml(v.version) + '</strong> ' +
            '<span class="version-log-date">(' + escapeHtml(v.date) + ')</span> — ' +
            escapeHtml(v.note) +
          '</div>'
      )
      .join('');
  }
  ctx.renderDocGovernanceSettings();
}
