import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';
import { normalizeHexColor, TEAM_COLOR_PRESETS } from '../calendar/teamVisibility.ts';
import type { SettingsViewContext } from './settingsPermissionsTable.ts';
import { classifyTeamDivision, DIVISION_LABELS, DIVISION_ORDER, type TeamDivisionKey } from './settingsTeamDropdowns.ts';
import { formatClaimedInviteExpiryHint, pruneExpiredClaimedInvites } from '../auth/inviteExpiry.ts';

export function renderCoachInvitesSection(
  ctx: SettingsViewContext,
  rerenderSettings: (c: SettingsViewContext) => void
): void {
  const invitesList = document.getElementById('invitedCoachesList');
  const invitesBadge = document.getElementById('invitedCoachesCountBadge');
  const hubInvitesCount = document.getElementById('permHubInvitesCount');
  if (ctx.isClubAdmin) {
    const pruned = pruneExpiredClaimedInvites(ctx.coachInvitesRegistry, ctx.userAccessRegistry, tok => ctx.revokeInviteToken(tok));
    if (pruned > 0) {
      try { localStorage.setItem('afc_coach_invites', JSON.stringify(ctx.coachInvitesRegistry)); } catch { /* ignore */ }
      ctx.persistCurrentTeamState();
    }
  }
  const activeInvites = ctx.coachInvitesRegistry.filter(inv => !inv.revoked);

  if (hubInvitesCount) {
    hubInvitesCount.textContent = String(activeInvites.length);
  }

  if (invitesBadge) {
    const acceptedCount = activeInvites.filter(inv => {
      const em = String(inv.email || '').trim().toLowerCase();
      const prof = ctx.userAccessRegistry[em] || {};
      return Boolean(inv.accepted || inv.acceptedAt || prof.acceptedAt || prof.lastSignedInAt);
    }).length;
    invitesBadge.textContent = activeInvites.length + ' Active (' + acceptedCount + ' Accepted)';
  }

  if (!invitesList || !ctx.isClubAdmin) return;

  invitesList.innerHTML =
    ctx.coachInvitesRegistry.length === 0
      ? '<div style="font-size:0.78rem;color:#64748b;padding:6px 2px;">No active invites. Select teams and enter an email above to send a single-use invite (claimed invites clear after 72 hours).</div>'
      : ctx.coachInvitesRegistry
          .map((inv, idx) => {
            ctx.ensureInviteToken(inv);
            const em = String(inv.email || '').trim().toLowerCase();
            const prof = ctx.userAccessRegistry[em] || {};
            const isRevoked = Boolean(inv.revoked || ctx.isInviteTokenRevoked(inv.inviteToken));
            const isAccepted =
              !isRevoked && Boolean(inv.accepted || inv.acceptedAt || inv.redeemedAt || prof.acceptedAt || prof.lastSignedInAt);
            const acceptedDate = inv.redeemedAt || inv.acceptedAt || prof.acceptedAt || prof.lastSignedInAt || '';
            const shortToken = String(inv.inviteToken || '').slice(0, 11);

            const invTeams = ctx.getInviteTeamsArray(inv);
            const teamBadgesHtml = invTeams.includes('ALL_TEAMS')
              ? '<span class="badge badge-emerald">All Club Teams</span>'
              : invTeams.map(tName => '<span class="badge badge-navy">' + escapeHtml(tName) + '</span>').join('');

            const acceptanceBadgeHtml = isRevoked
              ? '<span class="badge badge-red">&#128683; Revoked' + (inv.revokedAt ? ' (' + escapeHtml(inv.revokedAt) + ')' : '') + '</span>'
              : isAccepted
                ? '<span class="badge badge-emerald">&#10003; Single-Use Claimed' + (acceptedDate ? ' (' + escapeHtml(acceptedDate) + ')' : '') + escapeHtml(formatClaimedInviteExpiryHint(inv, prof)) + '</span>'
                : '<span class="badge badge-amber">&#9203; Pending (Single-Use Token: ' + escapeHtml(shortToken) + '…)</span>';

            return (
              '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:#ffffff;border:1px solid ' +
              (isRevoked ? '#fca5a5' : isAccepted ? '#6ee7b7' : '#fcd34d') +
              ';border-radius:9px;padding:8px 11px;font-size:0.8rem;">' +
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
              '</div>'
            );
          })
          .join('');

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
      rerenderSettings(ctx);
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
        try {
          localStorage.setItem('afc_coach_invites', JSON.stringify(ctx.coachInvitesRegistry));
        } catch {
          // ignore
        }
      }
      ctx.persistCurrentTeamState();
      rerenderSettings(ctx);
      ctx.showToast('Removed invite record for ' + (removed.email || 'staff'));
    };
  });
}

export function openEditTeamDetailsModal(
  teamName: string,
  ctx: SettingsViewContext,
  onSaved?: (nextTeamName: string) => void
): void {
  if (!ctx.isClubAdmin) return;
  const teamObj = ctx.clubTeamsRegistry.find(ct => ct && ct.name === teamName);
  const modal = document.getElementById('editTeamDetailsModal');
  const headingEl = document.getElementById('editTeamModalHeading');
  const nameInput = document.getElementById('editTeamNameInput') as HTMLInputElement | null;
  const codeInput = document.getElementById('editTeamCodeInput') as HTMLInputElement | null;
  const ageInput = document.getElementById('editTeamAgeGroupInput') as HTMLInputElement | null;
  const genderSel = document.getElementById('editTeamGenderSelect') as HTMLSelectElement | null;
  const colorInput = document.getElementById('editTeamColorInput') as HTMLInputElement | null;
  const colorHexLabel = document.getElementById('editTeamColorHexLabel');
  const colorPresetsWrap = document.getElementById('editTeamColorPresets');
  const statsEl = document.getElementById('editTeamStatsSummary');
  const saveBtn = document.getElementById('saveEditTeamDetailsBtn') as HTMLButtonElement | null;
  const deleteBtn = document.getElementById('deleteTeamInModalBtn') as HTMLButtonElement | null;
  const closeBtn = document.getElementById('closeEditTeamModalBtn');
  const cancelBtn = document.getElementById('cancelEditTeamModalBtn');
  if (!teamObj || !modal || !nameInput || !codeInput || !saveBtn) return;

  if (headingEl) headingEl.textContent = 'Edit ' + teamObj.name;
  nameInput.value = teamObj.name || '';
  codeInput.value = (teamObj.code || '').toUpperCase();
  if (ageInput) ageInput.value = teamObj.ageGroup || 'Youth';
  if (genderSel) {
    const gVal = teamObj.gender || 'Coed';
    const hasOption = Array.from(genderSel.options).some(opt => opt.value === gVal);
    genderSel.value = hasOption ? gVal : 'Coed';
  }
  const initialAccent = ctx.getCalendarTeamAccent(teamObj.name);
  const initialColor = normalizeHexColor(teamObj.color) || normalizeHexColor(initialAccent.border) || '#2563eb';
  const syncColorSelection = (nextHex: string) => {
    const cleanHex = normalizeHexColor(nextHex) || '#2563eb';
    if (colorInput) colorInput.value = cleanHex;
    if (colorHexLabel) colorHexLabel.textContent = cleanHex.toUpperCase();
    if (colorPresetsWrap) {
      colorPresetsWrap.querySelectorAll('.team-color-preset-btn').forEach(btn => {
        btn.classList.toggle('active', (btn.getAttribute('data-color') || '').toLowerCase() === cleanHex);
      });
    }
  };
  if (colorPresetsWrap) {
    colorPresetsWrap.innerHTML = TEAM_COLOR_PRESETS.map(
      p =>
        '<button type="button" class="team-color-preset-btn" data-color="' + p.hex +
        '" title="' + escapeHtml(p.label) + '" aria-label="' + escapeHtml(p.label) +
        '" style="background:' + p.hex + ';"></button>'
    ).join('');
    colorPresetsWrap.querySelectorAll('.team-color-preset-btn').forEach(btn => {
      (btn as HTMLButtonElement).onclick = () => syncColorSelection(btn.getAttribute('data-color') || initialColor);
    });
  }
  if (colorInput) colorInput.oninput = () => syncColorSelection(colorInput.value);
  syncColorSelection(initialColor);

  const counts = ctx.getTeamWorkspaceSummary ? ctx.getTeamWorkspaceSummary(teamObj.name) : { sessions: 0, games: 0, roster: 0 };
  if (statsEl) {
    statsEl.textContent =
      counts.roster + ' roster player' + (counts.roster === 1 ? '' : 's') +
      ' • ' + counts.sessions + ' training session' + (counts.sessions === 1 ? '' : 's') +
      ' • ' + counts.games + ' game' + (counts.games === 1 ? '' : 's');
  }

  const closeModal = () => modal.classList.remove('open');
  if (closeBtn) (closeBtn as HTMLElement).onclick = closeModal;
  if (cancelBtn) (cancelBtn as HTMLElement).onclick = closeModal;

  const handleSaveTeam = () => {
    if (!ctx.updateTeamDetails) return;
    const res = ctx.updateTeamDetails(teamObj.name, {
      name: nameInput.value,
      code: codeInput.value,
      ageGroup: ageInput ? ageInput.value : 'Youth',
      gender: genderSel ? genderSel.value : 'Coed',
      color: colorInput ? colorInput.value : initialColor
    });
    if (!res.ok) {
      ctx.showToast(res.error || 'Could not update team details.');
      return;
    }
    const nextName = String(nameInput.value || teamObj.name).trim();
    closeModal();
    if (onSaved && nextName) onSaved(nextName);
    ctx.showToast('Saved team details for ' + nextName + '!');
  };

  saveBtn.onclick = handleSaveTeam;
  const onEnterSave = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSaveTeam();
    }
  };
  nameInput.onkeydown = onEnterSave;
  codeInput.onkeydown = onEnterSave;
  if (ageInput) ageInput.onkeydown = onEnterSave;

  if (deleteBtn) {
    const canDelete = ctx.clubTeamsRegistry.length > 1;
    deleteBtn.disabled = false;
    deleteBtn.onclick = () => {
      if (!canDelete) {
        ctx.showToast('Keep at least one team in the club.');
        return;
      }
      const confirmAction = () => {
        if (!ctx.deleteTeamFromClub) return;
        const delRes = ctx.deleteTeamFromClub(teamObj.name);
        if (!delRes.ok) {
          ctx.showToast(delRes.error || 'Could not delete team.');
          return;
        }
        closeModal();
      };
      if (ctx.openCustomConfirmModal) {
        closeModal();
        ctx.openCustomConfirmModal({
          title: 'Delete Team "' + teamObj.name + '"?',
          message:
            'This permanently removes "' + teamObj.name + '" (' +
            counts.roster + ' players, ' + counts.sessions + ' sessions, ' + counts.games +
            ' games) from the club workspace and revokes team calendar access.',
          confirmBtnClass: 'btn btn-danger btn-sm',
          confirmLabel: 'Delete Team',
          cancelLabel: 'Cancel',
          onConfirm: confirmAction,
          onCancel: () => modal.classList.add('open')
        });
      } else {
        confirmAction();
      }
    };
  }

  modal.classList.add('open');
  setTimeout(() => nameInput.focus(), 30);
}

function bindCalendarToggleInputs(
  root: HTMLElement,
  selector: string,
  ctx: SettingsViewContext,
  rerenderSettings: (c: SettingsViewContext) => void
): void {
  root.querySelectorAll(selector).forEach(el => {
    const cb = el as HTMLInputElement;
    cb.onchange = () => {
      const targetTeam = cb.getAttribute('data-team') || '';
      const ok = ctx.toggleTeamCalendarVisibility(targetTeam, cb.checked);
      if (!ok) {
        cb.checked = true;
        return;
      }
      ctx.populateTeamDropdowns();
      rerenderSettings(ctx);
      ctx.renderCalendar();
    };
  });
}

export function bindTeamPanelHeaderActions(
  container: HTMLElement,
  ctx: SettingsViewContext,
  rerenderSettings: (c: SettingsViewContext) => void,
  onTeamRenamed: (nextName: string) => void
): void {
  bindCalendarToggleInputs(container, '.perm-panel-cal-cb', ctx, rerenderSettings);
  container.querySelectorAll('.perm-panel-edit-team-btn').forEach(btn => {
    (btn as HTMLElement).onclick = () => {
      const teamName = btn.getAttribute('data-team') || '';
      if (!teamName) return;
      openEditTeamDetailsModal(teamName, ctx, nextName => {
        if (nextName && nextName !== teamName) onTeamRenamed(nextName);
      });
    };
  });
}

function renderCompactTeamRowHtml(
  t: SettingsViewContext['clubTeamsRegistry'][number],
  isAdmin: boolean,
  isVisible: boolean,
  ctx: SettingsViewContext
): string {
  const accent = ctx.getCalendarTeamAccent(t.name);
  const swatchHex = normalizeHexColor(t.color) || normalizeHexColor(accent.border) || '#2563eb';
  const calLabel = isVisible ? 'Calendar' : 'Hidden';
  const calControl =
    '<label class="settings-team-cal-toggle' + (isVisible ? ' is-on' : '') + '" title="Show or hide on Calendar">' +
      '<input type="checkbox" class="toggle-cal-team-cb" data-team="' + escapeHtml(t.name) + '"' + (isVisible ? ' checked' : '') + '>' +
      '<span>' + calLabel + '</span>' +
    '</label>';

  if (!isAdmin) {
    const meta = [t.ageGroup, t.gender].filter(Boolean).join(' · ');
    return (
      '<div class="settings-team-row">' +
        '<div class="settings-team-row-main">' +
          '<span class="settings-team-swatch-dot" style="background:' + escapeHtml(swatchHex) + ';" aria-hidden="true"></span>' +
          '<div class="settings-team-name-wrap">' +
            '<span class="settings-team-name">' + escapeHtml(t.name) + '</span>' +
            (meta ? '<span class="settings-team-meta">' + escapeHtml(meta) + '</span>' : '') +
          '</div>' +
        '</div>' +
        '<div class="settings-team-row-actions">' + calControl + '</div>' +
      '</div>'
    );
  }

  const metaParts: string[] = [];
  if (t.ageGroup) metaParts.push(escapeHtml(t.ageGroup));
  if (t.code) metaParts.push('<span class="settings-team-code">' + escapeHtml(t.code) + '</span>');

  return (
    '<div class="settings-team-row">' +
      '<div class="settings-team-row-main">' +
        '<input type="color" class="team-color-swatch-input settings-team-swatch" data-team="' + escapeHtml(t.name) +
        '" value="' + escapeHtml(swatchHex) + '" title="Change team calendar color" aria-label="Calendar color for ' + escapeHtml(t.name) + '">' +
        '<button type="button" class="settings-team-name-btn" data-team="' + escapeHtml(t.name) + '" title="Edit team details or code">' +
          '<span class="settings-team-name">' + escapeHtml(t.name) + '</span>' +
          (metaParts.length ? '<span class="settings-team-meta">' + metaParts.join(' &middot; ') + '</span>' : '') +
        '</button>' +
      '</div>' +
      '<div class="settings-team-row-actions">' +
        calControl +
        '<button type="button" class="btn btn-outline btn-sm settings-team-edit-btn" data-team="' + escapeHtml(t.name) + '">Edit</button>' +
      '</div>' +
    '</div>'
  );
}

export function renderAccessibleTeamsSection(
  ctx: SettingsViewContext,
  rerenderSettings: (c: SettingsViewContext) => void
): void {
  const hubTeamsCount = document.getElementById('permHubTeamsCount');
  if (hubTeamsCount) hubTeamsCount.textContent = String(ctx.clubTeamsRegistry.length);

  const visibleCalTeams = new Set(ctx.getCalendarVisibleTeams());
  const adminTeamsList = document.getElementById('permAdminTeamsList');
  if (adminTeamsList && ctx.isClubAdmin) {
    if (ctx.clubTeamsRegistry.length === 0) {
      adminTeamsList.innerHTML = '<div class="perm-role-empty">No teams yet. Click + New Team above to create one.</div>';
    } else {
      const grouped: Record<TeamDivisionKey, typeof ctx.clubTeamsRegistry> = { boys: [], girls: [], coed: [] };
      ctx.clubTeamsRegistry.forEach(t => grouped[classifyTeamDivision(t)].push(t));
      const groupsHtml = DIVISION_ORDER.filter(div => grouped[div].length > 0)
        .map(div => {
          const rows = grouped[div].map(t => renderCompactTeamRowHtml(t, true, visibleCalTeams.has(t.name), ctx)).join('');
          return (
            '<div class="settings-teams-group-hdr">' +
              '<span>' + escapeHtml(DIVISION_LABELS[div]) + '</span>' +
              '<span class="settings-teams-group-count">' + grouped[div].length + '</span>' +
            '</div>' +
            rows
          );
        })
        .join('');
      adminTeamsList.innerHTML = '<div class="settings-teams-sheet">' + groupsHtml + '</div>';
      adminTeamsList.querySelectorAll('.team-color-swatch-input').forEach(el => {
        const colorInp = el as HTMLInputElement;
        colorInp.onchange = () => {
          const targetTeam = colorInp.getAttribute('data-team') || '';
          if (!targetTeam || !ctx.updateTeamColor) return;
          const res = ctx.updateTeamColor(targetTeam, colorInp.value);
          if (!res.ok && res.error) ctx.showToast(res.error);
        };
      });
      bindCalendarToggleInputs(adminTeamsList, '.toggle-cal-team-cb', ctx, rerenderSettings);
      adminTeamsList.querySelectorAll('.settings-team-name-btn, .settings-team-edit-btn').forEach(btn => {
        (btn as HTMLElement).onclick = () => {
          const teamName = btn.getAttribute('data-team') || '';
          if (teamName) openEditTeamDetailsModal(teamName, ctx);
        };
      });
    }
  }

  const teamsList = document.getElementById('settingsAccessibleTeamsList');
  if (!teamsList || ctx.isClubAdmin) return;

  const accessibleTeamObjs = ctx.clubTeamsRegistry.filter(t => ctx.userTeams.includes(t.name));
  if (accessibleTeamObjs.length === 0) {
    teamsList.innerHTML =
      '<div class="settings-teams-empty">No teams unlocked yet. Tap <strong>+ Join Code</strong> above to enter your Team Join Code.</div>';
    return;
  }
  teamsList.innerHTML =
    '<div class="settings-teams-sheet">' +
      accessibleTeamObjs.map(t => renderCompactTeamRowHtml(t, false, visibleCalTeams.has(t.name), ctx)).join('') +
    '</div>';
  bindCalendarToggleInputs(teamsList, '.toggle-cal-team-cb', ctx, rerenderSettings);
}
