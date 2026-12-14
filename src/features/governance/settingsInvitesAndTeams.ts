import { escapeHtml, getLocalTodayIso } from '../../shared/utils/text.ts';
import { normalizeHexColor, TEAM_COLOR_PRESETS } from '../calendar/teamVisibility.ts';
import type { SettingsViewContext } from './settingsPermissionsTable.ts';

export function renderCoachInvitesSection(
  ctx: SettingsViewContext,
  rerenderSettings: (c: SettingsViewContext) => void
): void {
  const invitesList = document.getElementById('invitedCoachesList');
  const invitesBadge = document.getElementById('invitedCoachesCountBadge');

  if (invitesBadge) {
    const activeInvites = ctx.coachInvitesRegistry.filter(inv => !inv.revoked);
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
      ? '<div style="font-size:0.78rem;color:#64748b;padding:6px 2px;">No coaches or team managers invited yet. Select teams and enter an email above to send a single-use invite.</div>'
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
                ? '<span class="badge badge-emerald">&#10003; Single-Use Claimed' + (acceptedDate ? ' (' + escapeHtml(acceptedDate) + ')' : '') + '</span>'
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

export function renderAccessibleTeamsSection(
  ctx: SettingsViewContext,
  rerenderSettings: (c: SettingsViewContext) => void
): void {
  const teamsList = document.getElementById('settingsAccessibleTeamsList');
  if (!teamsList) return;

  const accessibleTeamObjs = ctx.clubTeamsRegistry.filter(t => ctx.userTeams.includes(t.name));
  const visibleCalTeams = ctx.getCalendarVisibleTeams();
  teamsList.innerHTML =
    accessibleTeamObjs.length === 0
      ? '<div style="font-size:0.78rem;color:#64748b;padding:6px 2px;">No teams unlocked yet. Click <strong>+ Join with Code</strong> above and enter your Team Join Code.</div>'
      : accessibleTeamObjs
          .map(t => {
            const isVisible = visibleCalTeams.includes(t.name);
            const accent = ctx.getCalendarTeamAccent(t.name);
            const metaText = [t.ageGroup, t.gender].filter(Boolean).join(' • ');
            const teamTitleHtml = ctx.isClubAdmin
              ? '<button type="button" class="team-edit-trigger" data-team="' +
                escapeHtml(t.name) +
                '" title="Click to edit team details or delete team">' +
                  '<span>' + escapeHtml(t.name) + '</span>' +
                  (metaText ? '<span class="team-edit-trigger-meta">(' + escapeHtml(metaText) + ')</span>' : '') +
                  '<span class="team-edit-trigger-icon" aria-hidden="true">&#9998;</span>' +
                '</button>'
              : '<strong>' + escapeHtml(t.name) + '</strong>';
            const colorControlHtml = ctx.isClubAdmin
              ? '<input type="color" class="team-color-swatch-input" data-team="' +
                escapeHtml(t.name) +
                '" value="' +
                escapeHtml(normalizeHexColor(t.color) || accent.border) +
                '" title="Change team calendar color" aria-label="Calendar color for ' +
                escapeHtml(t.name) +
                '">'
              : '<span style="display:inline-block;width:12px;height:12px;border-radius:4px;background:' +
                escapeHtml(accent.border) +
                ';flex-shrink:0;" aria-hidden="true"></span>';
            const codeEditorHtml = ctx.isClubAdmin
              ? '<div style="display:inline-flex;align-items:center;gap:4px;margin-left:6px;">' +
                  '<span style="font-size:0.7rem;color:#64748b;font-weight:700;">Code:</span>' +
                  '<input type="text" class="input inline-team-code-input" data-team="' +
                  escapeHtml(t.name) +
                  '" value="' +
                  escapeHtml(t.code || '') +
                  '" maxlength="20" aria-label="Team Code for ' +
                  escapeHtml(t.name) +
                  '">' +
                  '<button type="button" class="btn btn-outline btn-sm save-team-code-btn" data-team="' +
                  escapeHtml(t.name) +
                  '" style="padding:3px 7px;font-size:0.7rem;">Save</button>' +
                '</div>'
              : '';
            return (
              '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;background:#ffffff;border:1px solid #cbd5e1;border-left:4px solid ' +
              accent.border +
              ';border-radius:8px;padding:7px 10px;font-size:0.8rem;">' +
                '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' +
                  colorControlHtml +
                  teamTitleHtml +
                  codeEditorHtml +
                '</div>' +
                '<label class="team-checkbox-pill" style="margin:0;padding:4px 10px;font-size:0.74rem;">' +
                  '<input type="checkbox" class="toggle-cal-team-cb" data-team="' +
                  escapeHtml(t.name) +
                  '"' +
                  (isVisible ? ' checked' : '') +
                  '>' +
                  '<span>' +
                  (isVisible ? 'On Calendar' : 'Hidden') +
                  '</span>' +
                '</label>' +
              '</div>'
            );
          })
          .join('');

  teamsList.querySelectorAll('.team-color-swatch-input').forEach(el => {
    const colorInp = el as HTMLInputElement;
    colorInp.onchange = () => {
      const targetTeam = colorInp.getAttribute('data-team') || '';
      if (!targetTeam || !ctx.updateTeamColor) return;
      const res = ctx.updateTeamColor(targetTeam, colorInp.value);
      if (!res.ok && res.error) ctx.showToast(res.error);
    };
  });

  teamsList.querySelectorAll('.toggle-cal-team-cb').forEach(el => {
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

  const openEditTeamModal = (teamName: string) => {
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
          '<button type="button" class="team-color-preset-btn" data-color="' +
          p.hex +
          '" title="' +
          escapeHtml(p.label) +
          '" aria-label="' +
          escapeHtml(p.label) +
          '" style="background:' +
          p.hex +
          ';"></button>'
      ).join('');
      colorPresetsWrap.querySelectorAll('.team-color-preset-btn').forEach(btn => {
        (btn as HTMLButtonElement).onclick = () => {
          syncColorSelection(btn.getAttribute('data-color') || initialColor);
        };
      });
    }
    if (colorInput) {
      colorInput.oninput = () => syncColorSelection(colorInput.value);
    }
    syncColorSelection(initialColor);

    const counts = ctx.getTeamWorkspaceSummary ? ctx.getTeamWorkspaceSummary(teamObj.name) : { sessions: 0, games: 0, roster: 0 };
    if (statsEl) {
      statsEl.textContent =
        counts.roster +
        ' roster player' +
        (counts.roster === 1 ? '' : 's') +
        ' • ' +
        counts.sessions +
        ' training session' +
        (counts.sessions === 1 ? '' : 's') +
        ' • ' +
        counts.games +
        ' game' +
        (counts.games === 1 ? '' : 's');
    }

    const closeModal = () => {
      modal.classList.remove('open');
    };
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
      closeModal();
      ctx.showToast('Saved team details for ' + String(nameInput.value || teamObj.name).trim() + '!');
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
              'This permanently removes "' +
              teamObj.name +
              '" (' +
              counts.roster +
              ' players, ' +
              counts.sessions +
              ' sessions, ' +
              counts.games +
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
  };

  teamsList.querySelectorAll('.team-edit-trigger').forEach(btn => {
    (btn as HTMLElement).onclick = () => {
      const teamName = btn.getAttribute('data-team') || '';
      if (teamName) openEditTeamModal(teamName);
    };
  });

  const handleInlineCodeSave = (teamName: string, rawVal: string) => {
    if (!ctx.isClubAdmin || !teamName) return;
    const cleanCode = String(rawVal || '').trim().toUpperCase();
    if (!cleanCode || cleanCode.length < 3) {
      ctx.showToast('Team code must be at least 3 characters.');
      return;
    }
    const duplicate = ctx.clubTeamsRegistry.find(
      ct => ct.name !== teamName && String(ct.code || '').trim().toUpperCase() === cleanCode
    );
    if (duplicate) {
      ctx.showToast('Code "' + cleanCode + '" is already used by ' + duplicate.name + '.');
      return;
    }
    const targetObj = ctx.clubTeamsRegistry.find(ct => ct.name === teamName);
    if (!targetObj) return;
    if (String(targetObj.code || '').trim().toUpperCase() === cleanCode) {
      return;
    }
    targetObj.code = cleanCode;
    targetObj.codeUpdatedAt = Date.now();
    targetObj.updatedAt = Date.now();
    try {
      localStorage.setItem('afc_club_teams', JSON.stringify(ctx.clubTeamsRegistry));
    } catch {
      // ignore
    }
    ctx.syncClubMetaToIndexedDB();
    ctx.populateTeamDropdowns();
    ctx.persistCurrentTeamState();
    rerenderSettings(ctx);
    ctx.showToast('Saved team code "' + cleanCode + '" for ' + teamName + '!');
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
