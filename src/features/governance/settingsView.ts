import {
  getDrillMediaDriveConfig,
  getDrillMediaDriveIndex,
  getLocalDrillMediaFiles
} from '../../core/drillMediaResolver.ts';
import {
  getConnectedDriveAccountEmail,
  hasConnectedDriveToken
} from '../auth/driveAuthClient.ts';
import { syncThemeControlsUi } from '../../core/themeController.ts';
import { APP_FEATURE_ROADMAP_CATEGORIES } from '../../core/versionLog.ts';
import { APP_VERSION, CLUB_ADMIN_EMAIL } from '../../shared/constants.ts';
import {
  escapeHtml,
  formatPlayerShortName,
  getBaseAppUrl,
  normalizePublicAppUrl,
  normalizeSchoolName,
  savePublicAppUrl,
  validateAndFormatDob
} from '../../shared/utils/text.ts';
import { renderAccessibleTeamsSection, renderCoachInvitesSection } from './settingsInvitesAndTeams.ts';
import { mountRichTextTextarea, sanitizeRichTextHtml } from '../session-builder/bulletEditor.ts';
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

  syncThemeControlsUi();

  // Personal Profile & Photo Editor (strictly isolated in userAccessRegistry[email], never clubBranding.crestUrl)
  const cleanUserEmail = String((ctx.currentUser && ctx.currentUser.email) || '').trim().toLowerCase();
  const userProfileRecord = cleanUserEmail ? (ctx.userAccessRegistry[cleanUserEmail] || {}) : {};
  const avatarPreviewEl = document.getElementById('userProfileAvatarPreview') as HTMLImageElement | null;
  const avatarFallbackEl = document.getElementById('userProfileAvatarFallback') as HTMLElement | null;
  const avatarStatusEl = document.getElementById('userProfileAvatarStatus') as HTMLElement | null;
  const uploadAvatarBtn = document.getElementById('uploadUserAvatarBtn');
  const removeAvatarBtn = document.getElementById('removeUserAvatarBtn');
  const avatarFileInput = document.getElementById('userProfileAvatarFileInput') as HTMLInputElement | null;
  const dobInput = document.getElementById('userProfileDobInput') as HTMLInputElement | null;
  const dobHintEl = document.getElementById('userProfileDobFormattedHint') as HTMLElement | null;
  const schoolWrap = document.getElementById('userProfileSchoolWrap') as HTMLElement | null;
  const schoolInput = document.getElementById('userProfileSchoolInput') as HTMLInputElement | null;
  const schoolHintEl = document.getElementById('userProfileSchoolHint') as HTMLElement | null;
  const gradeWrap = document.getElementById('userProfileGradeWrap') as HTMLElement | null;
  const gradeInput = document.getElementById('userProfileGradeInput') as HTMLInputElement | null;
  const bioInput = document.getElementById('userProfileBioInput') as HTMLTextAreaElement | null;
  const formattedNameEl = document.getElementById('userProfileFormattedNameLine') as HTMLElement | null;
  const openRoleIntroBtn = document.getElementById('openRoleIntroFromSettingsBtn') as HTMLButtonElement | null;
  const saveProfileBtn = document.getElementById('saveUserPersonalProfileBtn');
  const effectivePerms = cleanUserEmail ? ctx.computeUserPermissions(cleanUserEmail) : null;
  const activeEffectiveRole = (effectivePerms && effectivePerms.role) || 'Assistant Coach';
  const isPlayerProfile = Boolean(effectivePerms && effectivePerms.role === 'Player');
  if (schoolWrap) schoolWrap.style.display = isPlayerProfile ? 'block' : 'none';
  if (gradeWrap) gradeWrap.style.display = isPlayerProfile ? 'block' : 'none';

  const shortDisplayName = formatPlayerShortName((ctx.currentUser && ctx.currentUser.displayName) || userProfileRecord.name || '');
  if (formattedNameEl) {
    formattedNameEl.textContent =
      isPlayerProfile && shortDisplayName && shortDisplayName !== String((ctx.currentUser && ctx.currentUser.displayName) || '').trim()
        ? 'Player Card Format: ' + shortDisplayName
        : isPlayerProfile && shortDisplayName
          ? 'Player Display: ' + shortDisplayName
          : '';
  }

  if (openRoleIntroBtn) {
    openRoleIntroBtn.onclick = () => {
      if (typeof ctx.openRoleOnboardingGuide === 'function') {
        ctx.openRoleOnboardingGuide(activeEffectiveRole);
      }
    };
  }

  const currentAvatarUrl = String(userProfileRecord.avatarUrl || '').trim();
  const displayNameForInitials = String((ctx.currentUser && ctx.currentUser.displayName) || userProfileRecord.name || cleanUserEmail || '?').trim();
  const avatarInitials = displayNameForInitials
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w.charAt(0).toUpperCase())
    .join('') || '?';

  if (avatarPreviewEl && avatarFallbackEl) {
    if (currentAvatarUrl) {
      avatarPreviewEl.src = currentAvatarUrl;
      avatarPreviewEl.style.display = 'inline-block';
      avatarFallbackEl.style.display = 'none';
    } else {
      avatarPreviewEl.removeAttribute('src');
      avatarPreviewEl.style.display = 'none';
      avatarFallbackEl.style.display = 'inline-flex';
      avatarFallbackEl.textContent = avatarInitials;
    }
  }
  if (avatarStatusEl) {
    avatarStatusEl.textContent = currentAvatarUrl ? 'Personal photo saved' : 'No personal photo uploaded';
  }
  if (removeAvatarBtn) {
    removeAvatarBtn.style.display = currentAvatarUrl ? 'inline-flex' : 'none';
  }

  const renderDobHint = (rawVal: string) => {
    if (!dobHintEl) return;
    const res = validateAndFormatDob(rawVal);
    if (!res.valid) {
      dobHintEl.className = 'profile-validation-hint is-error';
      dobHintEl.textContent = res.error || 'Invalid Date of Birth';
    } else if (res.formatted) {
      dobHintEl.className = 'profile-validation-hint is-valid';
      dobHintEl.textContent = res.formatted + (res.age !== null ? ' · Age ' + res.age : '');
    } else {
      dobHintEl.className = 'profile-validation-hint';
      dobHintEl.textContent = '';
    }
  };

  const renderSchoolHint = (rawVal: string) => {
    if (!schoolHintEl) return;
    const res = normalizeSchoolName(rawVal);
    if (!res.valid) {
      schoolHintEl.className = 'profile-validation-hint is-error';
      schoolHintEl.textContent = res.error || 'Invalid school name';
    } else if (res.value) {
      schoolHintEl.className = 'profile-validation-hint is-valid';
      schoolHintEl.textContent = 'Formatted: ' + res.value;
    } else {
      schoolHintEl.className = 'profile-validation-hint';
      schoolHintEl.textContent = '';
    }
  };

  const matchedPlayerProf =
    isPlayerProfile && typeof ctx.getMatchedSignedInPlayerProfile === 'function'
      ? ctx.getMatchedSignedInPlayerProfile()
      : null;

  if (dobInput) {
    dobInput.value = String(userProfileRecord.dob || (matchedPlayerProf && matchedPlayerProf.dob) || '');
    renderDobHint(dobInput.value);
    dobInput.oninput = () => renderDobHint(dobInput.value);
  }
  if (schoolInput) {
    schoolInput.value = isPlayerProfile
      ? String(userProfileRecord.school || (matchedPlayerProf && matchedPlayerProf.school) || '')
      : '';
    renderSchoolHint(schoolInput.value);
    schoolInput.oninput = () => renderSchoolHint(schoolInput.value);
  }
  if (gradeInput) {
    gradeInput.value = isPlayerProfile
      ? String(userProfileRecord.grade || (matchedPlayerProf && matchedPlayerProf.grade) || '')
      : '';
  }
  if (bioInput) {
    bioInput.value = String(userProfileRecord.bio || '');
    bioInput.placeholder = isPlayerProfile
      ? 'Playing position, goals, or personal note...'
      : 'Coaching background, licensing, or personal note...';
    mountRichTextTextarea(bioInput, {
      minHeight: 58,
      compact: true,
      placeholder: bioInput.placeholder
    });
  }

  const compressAvatarFile = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read selected photo.'));
      reader.onload = () => {
        const srcUrl = String(reader.result || '');
        if (!srcUrl) return reject(new Error('Empty image file.'));
        const img = new Image();
        img.onerror = () => reject(new Error('Selected file is not a valid image.'));
        img.onload = () => {
          const maxDim = 160;
          const origW = img.naturalWidth || img.width || maxDim;
          const origH = img.naturalHeight || img.height || maxDim;
          const scale = Math.min(1, maxDim / Math.max(origW, origH));
          const targetW = Math.max(1, Math.round(origW * scale));
          const targetH = Math.max(1, Math.round(origH * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const context2d = canvas.getContext('2d');
          if (!context2d) return resolve(srcUrl);
          context2d.clearRect(0, 0, targetW, targetH);
          context2d.drawImage(img, 0, 0, targetW, targetH);
          const webpOut = canvas.toDataURL('image/webp', 0.86);
          const out = webpOut.startsWith('data:image/webp') ? webpOut : canvas.toDataURL('image/jpeg', 0.85);
          resolve(out);
        };
        img.src = srcUrl;
      };
      reader.readAsDataURL(file);
    });

  const persistPersonalProfilePatch = (patch: Record<string, any>, toastMsg: string) => {
    if (!cleanUserEmail) {
      ctx.showToast('Sign in to save personal profile details.');
      return;
    }
    const existingProf = ctx.userAccessRegistry[cleanUserEmail] || {};
    const baseName = String((ctx.currentUser && ctx.currentUser.displayName) || existingProf.name || cleanUserEmail.split('@')[0]);
    const fullUpdates = Object.assign({ name: baseName, profileUpdatedAt: Date.now() }, patch);
    ctx.saveUserAccessProfile(cleanUserEmail, fullUpdates);
    if (isPlayerProfile && typeof ctx.onSyncPersonalProfileToRoster === 'function') {
      ctx.onSyncPersonalProfileToRoster({
        email: cleanUserEmail,
        displayName: baseName,
        dob: 'dob' in fullUpdates ? String(fullUpdates.dob || '') : existingProf.dob,
        school: 'school' in fullUpdates ? String(fullUpdates.school || '') : existingProf.school,
        grade: 'grade' in fullUpdates ? String(fullUpdates.grade || '') : existingProf.grade,
        avatarUrl: 'avatarUrl' in fullUpdates ? String(fullUpdates.avatarUrl || '') : existingProf.avatarUrl
      });
    }
    if (typeof ctx.syncUserRegistrationToCloud === 'function') {
      void ctx.syncUserRegistrationToCloud(cleanUserEmail, fullUpdates, '');
    }
    ctx.applyAccessControlUI();
    ctx.persistCurrentTeamState();
    renderSettingsPanelView(ctx);
    ctx.showToast(toastMsg);
  };

  if (uploadAvatarBtn && avatarFileInput) {
    uploadAvatarBtn.onclick = () => {
      if (!cleanUserEmail) return ctx.showToast('Sign in to upload a personal photo.');
      avatarFileInput.value = '';
      avatarFileInput.click();
    };
    avatarFileInput.onchange = async function () {
      const file = (this as HTMLInputElement).files && (this as HTMLInputElement).files![0];
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        ctx.showToast('Please select an image file (PNG, JPG, WebP, or GIF).');
        return;
      }
      try {
        const compressedAvatar = await compressAvatarFile(file);
        persistPersonalProfilePatch({ avatarUrl: compressedAvatar }, 'Saved personal profile photo!');
      } catch (err: any) {
        ctx.showToast((err && err.message) || 'Could not process selected photo.');
      }
    };
  }

  if (removeAvatarBtn) {
    removeAvatarBtn.onclick = () => {
      persistPersonalProfilePatch({ avatarUrl: '' }, 'Removed personal profile photo.');
    };
  }

  if (saveProfileBtn) {
    saveProfileBtn.onclick = () => {
      const dobCheck = validateAndFormatDob(dobInput ? dobInput.value : '');
      if (!dobCheck.valid) {
        renderDobHint(dobInput ? dobInput.value : '');
        ctx.showToast(dobCheck.error || 'Please enter a valid Date of Birth.');
        return;
      }
      const profilePatch: Record<string, any> = {
        dob: dobCheck.iso,
        bio: bioInput ? sanitizeRichTextHtml(bioInput.value) : ''
      };
      if (isPlayerProfile) {
        const schoolCheck = normalizeSchoolName(schoolInput ? schoolInput.value : '');
        if (!schoolCheck.valid) {
          renderSchoolHint(schoolInput ? schoolInput.value : '');
          ctx.showToast(schoolCheck.error || 'Please enter a valid school name.');
          return;
        }
        profilePatch.school = schoolCheck.value;
        if (schoolInput) schoolInput.value = schoolCheck.value;
        const cleanGrade = (gradeInput ? gradeInput.value : '').replace(/\s+/g, ' ').trim();
        profilePatch.grade = cleanGrade;
        if (gradeInput) gradeInput.value = cleanGrade;
      }
      persistPersonalProfilePatch(profilePatch, 'Saved personal profile & synced roster!');
    };
  }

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

    const shareAppUrlEl = document.getElementById('shareableAppUrlText');
    const shareAppUrlInput = document.getElementById('shareableAppUrlInput') as HTMLInputElement | null;
    const saveShareAppUrlBtn = document.getElementById('saveShareableAppUrlBtn');
    const resetShareAppUrlBtn = document.getElementById('resetShareableAppUrlBtn');
    const shareTeamsBox = document.getElementById('shareableTeamsContainer');
    const shareRoleSel = document.getElementById('shareableRoleSelect') as HTMLSelectElement | null;
    const genShareBtn = document.getElementById('generateShareableLinkBtn');
    const copyShareBtn = document.getElementById('copyShareableLinkBtn');
    const shareResultBox = document.getElementById('shareableLinkResultBox');
    const shareUrlTextEl = document.getElementById('shareableLinkUrlText');
    const getActiveInviteBaseUrl = () => getBaseAppUrl(ctx.clubSecuritySettings?.publicAppUrl);

    if (shareAppUrlEl) shareAppUrlEl.textContent = getActiveInviteBaseUrl();
    if (shareAppUrlInput) {
      shareAppUrlInput.value = normalizePublicAppUrl(ctx.clubSecuritySettings?.publicAppUrl) || '';
    }
    if (saveShareAppUrlBtn && shareAppUrlInput) {
      saveShareAppUrlBtn.onclick = () => {
        const raw = shareAppUrlInput.value.trim();
        const normalized = normalizePublicAppUrl(raw);
        if (raw && !normalized) {
          ctx.showToast('Enter a valid https:// app URL (or click Use Current).');
          return;
        }
        ctx.clubSecuritySettings.publicAppUrl = normalized;
        ctx.clubSecuritySettings.updatedAt = Date.now();
        savePublicAppUrl(normalized);
        try {
          localStorage.setItem('afc_club_security_settings', JSON.stringify(ctx.clubSecuritySettings));
        } catch {
          // ignore storage errors
        }
        ctx.persistCurrentTeamState();
        if (shareAppUrlEl) shareAppUrlEl.textContent = getActiveInviteBaseUrl();
        ctx.showToast(normalized ? 'Saved live onboarding domain!' : 'Cleared custom domain — using active app URL.');
      };
    }
    if (resetShareAppUrlBtn && shareAppUrlInput) {
      resetShareAppUrlBtn.onclick = () => {
        shareAppUrlInput.value = '';
        ctx.clubSecuritySettings.publicAppUrl = '';
        ctx.clubSecuritySettings.updatedAt = Date.now();
        savePublicAppUrl('');
        try {
          localStorage.setItem('afc_club_security_settings', JSON.stringify(ctx.clubSecuritySettings));
        } catch {
          // ignore storage errors
        }
        ctx.persistCurrentTeamState();
        if (shareAppUrlEl) shareAppUrlEl.textContent = getActiveInviteBaseUrl();
        ctx.showToast('Using current live browser URL for invite & registration links.');
      };
    }
    if (shareTeamsBox) {
      const prevChecked = new Set(
        Array.from(shareTeamsBox.querySelectorAll('input.shareable-team-cb:checked')).map(
          cb => (cb as HTMLInputElement).value
        )
      );
      shareTeamsBox.innerHTML = ctx.clubTeamsRegistry
        .map((t, idx) => {
          const isChecked = prevChecked.size > 0 ? prevChecked.has(t.name) : idx === 0;
          return (
            '<label class="team-checkbox-pill">' +
              '<input type="checkbox" class="shareable-team-cb" value="' +
              escapeHtml(t.name) +
              '"' +
              (isChecked ? ' checked' : '') +
              '>' +
              '<span>' +
              escapeHtml(t.name) +
              '</span>' +
              (t.code ? '<span style="font-family:monospace;font-size:0.68rem;color:#64748b;">(' + escapeHtml(t.code) + ')</span>' : '') +
            '</label>'
          );
        })
        .join('');
    }
    if (genShareBtn && shareTeamsBox && shareRoleSel) {
      genShareBtn.onclick = () => {
        const selectedNames = Array.from(shareTeamsBox.querySelectorAll('input.shareable-team-cb:checked')).map(
          cb => (cb as HTMLInputElement).value
        );
        const codes = selectedNames
          .map(name => {
            const match = ctx.clubTeamsRegistry.find(ct => ct.name === name);
            return match && match.code ? String(match.code).trim().toUpperCase() : '';
          })
          .filter(Boolean);
        if (codes.length === 0) {
          ctx.showToast('Select at least one team to include in the onboarding link.');
          return;
        }
        const params = new URLSearchParams();
        params.set('mode', 'register');
        params.set('codes', codes.join(','));
        if (shareRoleSel.value) params.set('role', shareRoleSel.value);
        const generatedUrl = getActiveInviteBaseUrl() + '?' + params.toString();
        if (shareResultBox) shareResultBox.style.display = 'block';
        if (shareUrlTextEl) shareUrlTextEl.textContent = generatedUrl;
        if (copyShareBtn) copyShareBtn.style.display = 'inline-flex';
        ctx.copyTextToClipboard(generatedUrl);
        ctx.showToast('Generated & copied ' + shareRoleSel.value + ' onboarding link!');
      };
    }
    if (copyShareBtn && shareUrlTextEl) {
      copyShareBtn.onclick = () => {
        const val = (shareUrlTextEl.textContent || '').trim();
        if (!val) return;
        ctx.copyTextToClipboard(val);
        ctx.showToast('Copied onboarding link to clipboard!');
      };
    }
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
  if (ctx.isClubAdmin) {
    const driveUrlInput = document.getElementById('driveFolderUrlInput') as HTMLInputElement | null;
    const driveBadge = document.getElementById('driveFolderSyncStatusBadge');
    const localBadge = document.getElementById('localDrillMediaStatusBadge');
    const connectDriveLabelEl = document.getElementById('connectGoogleDriveBtnLabel');
    const cfg = getDrillMediaDriveConfig();
    const localFiles = getLocalDrillMediaFiles();
    const idxState = getDrillMediaDriveIndex();
    const driveConnected = hasConnectedDriveToken();
    const driveEmail = getConnectedDriveAccountEmail();

    if (driveUrlInput && document.activeElement !== driveUrlInput) {
      driveUrlInput.value = cfg.folderUrl;
    }
    if (localBadge) {
      if (localFiles.length > 0) {
        localBadge.className = 'badge badge-emerald';
        localBadge.textContent = localFiles.length + ' Local GIFs Ready';
      } else {
        localBadge.className = 'badge badge-amber';
        localBadge.textContent = '0 Local GIFs';
      }
    }
    if (connectDriveLabelEl) {
      connectDriveLabelEl.textContent = driveConnected
        ? 'Drive Connected' + (driveEmail ? ' (' + driveEmail.split('@')[0] + ')' : '')
        : 'Connect Google Drive';
    }
    if (driveBadge) {
      if (idxState.accessState === 'ok') {
        driveBadge.className = 'badge badge-emerald';
        driveBadge.textContent = idxState.files.length + ' Drive GIFs Cached';
      } else if (idxState.accessState === 'private') {
        driveBadge.className = 'badge badge-red';
        driveBadge.textContent = 'Drive Folder Private';
      } else if (idxState.files.length > 0) {
        driveBadge.className = 'badge badge-navy';
        driveBadge.textContent = idxState.files.length + ' Cached (Offline Ready)';
      } else {
        driveBadge.className = 'badge badge-amber';
        driveBadge.textContent = idxState.accessState === 'unreachable' ? 'Drive Unreachable' : 'Drive Ready';
      }
    }
  }
  ctx.renderDocGovernanceSettings();
}
