import { syncThemeControlsUi } from '../../core/themeController.ts';
import { getPreviewedPlayer } from '../../core/playerPreview.ts';
import { APP_FEATURE_ROADMAP_CATEGORIES } from '../../core/versionLog.ts';
import { APP_VERSION } from '../../shared/constants.ts';
import {
  escapeHtml,
  formatPlayerShortName,
  normalizeSchoolName,
  validateAndFormatDob
} from '../../shared/utils/text.ts';
import { renderAccessibleTeamsSection } from './settingsInvitesAndTeams.ts';
import { renderOnboardingLinksSection } from './settingsOnboardingLinks.ts';
import { renderPendingApprovalsSections } from './pendingApprovals.ts';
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
  const saveProfileBtn = document.getElementById('saveUserPersonalProfileBtn') as HTMLButtonElement | null;
  const effectivePerms = cleanUserEmail ? ctx.computeUserPermissions(cleanUserEmail) : null;
  const basePerms = cleanUserEmail ? ctx.computeUserPermissions(cleanUserEmail, { skipAdminPreview: true }) : null;
  const isPlayerProfile = Boolean(effectivePerms && effectivePerms.role === 'Player');
  const previewTarget = isPlayerProfile ? getPreviewedPlayer() : null;
  const isPreviewingPlayer = Boolean(previewTarget);
  const canEditPreviewedPlayer = Boolean(isPreviewingPlayer && basePerms && basePerms.isAdmin);
  const isProfileReadOnly = isPreviewingPlayer && !canEditPreviewedPlayer;
  const matchedPlayerProf =
    isPlayerProfile && typeof ctx.getMatchedSignedInPlayerProfile === 'function'
      ? ctx.getMatchedSignedInPlayerProfile()
      : null;

  const previewPlayerEmail = isPreviewingPlayer
    ? String((matchedPlayerProf && matchedPlayerProf.email) || (previewTarget && previewTarget.email) || '').trim().toLowerCase()
    : '';
  const activeProfileRecord = isPreviewingPlayer
    ? (previewPlayerEmail ? (ctx.userAccessRegistry[previewPlayerEmail] || {}) : {})
    : userProfileRecord;
  const shownDisplayName = isPreviewingPlayer
    ? String((matchedPlayerProf && matchedPlayerProf.name) || (previewTarget && previewTarget.name) || 'Player').trim()
    : String((ctx.currentUser && ctx.currentUser.displayName) || 'Staff').trim();
  const shownEmailText = isPreviewingPlayer
    ? (previewPlayerEmail || (previewTarget && previewTarget.teamName ? previewTarget.teamName + ' · No email linked' : 'No email linked'))
    : String((ctx.currentUser && ctx.currentUser.email) || 'Signed-In Staff');

  if (nameEl) nameEl.textContent = shownDisplayName || 'Staff';
  if (emailEl) emailEl.textContent = shownEmailText;
  if (schoolWrap) schoolWrap.style.display = isPlayerProfile ? 'block' : 'none';
  if (gradeWrap) gradeWrap.style.display = isPlayerProfile ? 'block' : 'none';

  const shortDisplayName = formatPlayerShortName(shownDisplayName || activeProfileRecord.name || '');
  if (formattedNameEl) {
    formattedNameEl.textContent =
      isPlayerProfile && shortDisplayName && shortDisplayName !== shownDisplayName
        ? 'Player Card Format: ' + shortDisplayName
        : isPlayerProfile && shortDisplayName
          ? 'Player Display: ' + shortDisplayName
          : '';
  }

  const currentAvatarUrl = isPreviewingPlayer
    ? String((matchedPlayerProf && matchedPlayerProf.avatarUrl) || activeProfileRecord.avatarUrl || '').trim()
    : String(userProfileRecord.avatarUrl || '').trim();
  const displayNameForInitials = String(
    shownDisplayName || activeProfileRecord.name || (isPreviewingPlayer ? previewPlayerEmail : cleanUserEmail) || '?'
  ).trim();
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
    avatarStatusEl.textContent = isPreviewingPlayer
      ? (currentAvatarUrl ? 'Player profile photo' : 'No player photo uploaded')
      : (currentAvatarUrl ? 'Personal photo saved' : 'No personal photo uploaded');
  }
  if (uploadAvatarBtn) uploadAvatarBtn.style.display = isProfileReadOnly ? 'none' : 'inline-flex';
  if (removeAvatarBtn) {
    removeAvatarBtn.style.display = !isProfileReadOnly && currentAvatarUrl ? 'inline-flex' : 'none';
  }
  if (saveProfileBtn) saveProfileBtn.style.display = isProfileReadOnly ? 'none' : 'inline-flex';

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
    } else {
      schoolHintEl.className = 'profile-validation-hint';
      schoolHintEl.textContent = '';
    }
  };

  const isEditingEl = (el: Element | null) => Boolean(el && document.activeElement === el);

  if (dobInput) {
    if (!isEditingEl(dobInput)) {
      dobInput.value = String((matchedPlayerProf && matchedPlayerProf.dob) || activeProfileRecord.dob || '');
    }
    dobInput.readOnly = isProfileReadOnly;
    dobInput.disabled = isProfileReadOnly;
    renderDobHint(dobInput.value);
    dobInput.oninput = isProfileReadOnly ? null : () => renderDobHint(dobInput.value);
  }
  if (schoolInput) {
    if (!isEditingEl(schoolInput)) {
      schoolInput.value = isPlayerProfile
        ? String((matchedPlayerProf && matchedPlayerProf.school) || activeProfileRecord.school || '')
        : '';
    }
    schoolInput.readOnly = isProfileReadOnly;
    schoolInput.disabled = isProfileReadOnly;
    renderSchoolHint(schoolInput.value);
    schoolInput.oninput = isProfileReadOnly ? null : () => renderSchoolHint(schoolInput.value);
  }
  if (gradeInput) {
    if (!isEditingEl(gradeInput)) {
      gradeInput.value = isPlayerProfile
        ? String((matchedPlayerProf && matchedPlayerProf.grade) || activeProfileRecord.grade || '')
        : '';
    }
    gradeInput.readOnly = isProfileReadOnly;
    gradeInput.disabled = isProfileReadOnly;
  }
  if (bioInput) {
    const bioHostFocused = Boolean(
      isEditingEl(bioInput) || (bioInput.nextElementSibling && bioInput.nextElementSibling.contains(document.activeElement))
    );
    if (!bioHostFocused) {
      bioInput.value = isPreviewingPlayer
        ? String(activeProfileRecord.bio || (matchedPlayerProf && matchedPlayerProf.bio) || '')
        : String(userProfileRecord.bio || '');
    }
    bioInput.placeholder = isPlayerProfile
      ? 'Playing position, goals, or personal note...'
      : 'Coaching background, licensing, or personal note...';
    if (!bioHostFocused) {
      mountRichTextTextarea(bioInput, {
        minHeight: 58,
        compact: true,
        readOnly: isProfileReadOnly,
        placeholder: bioInput.placeholder
      });
    }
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
    if (isProfileReadOnly) {
      ctx.showToast('Exit Player View to edit your personal profile.');
      return;
    }
    if (canEditPreviewedPlayer) {
      const targetEmail = previewPlayerEmail;
      const existingProf = targetEmail ? (ctx.userAccessRegistry[targetEmail] || {}) : {};
      const fullUpdates = Object.assign({ name: shownDisplayName, profileUpdatedAt: Date.now() }, patch);
      if (targetEmail) {
        ctx.saveUserAccessProfile(targetEmail, fullUpdates);
        if (typeof ctx.syncUserRegistrationToCloud === 'function') {
          void ctx.syncUserRegistrationToCloud(targetEmail, fullUpdates, '');
        }
      }
      if (typeof ctx.onSyncPersonalProfileToRoster === 'function') {
        ctx.onSyncPersonalProfileToRoster({
          email: targetEmail,
          displayName: shownDisplayName,
          dob: 'dob' in fullUpdates ? String(fullUpdates.dob || '') : String((matchedPlayerProf && matchedPlayerProf.dob) || existingProf.dob || ''),
          school: 'school' in fullUpdates ? String(fullUpdates.school || '') : String((matchedPlayerProf && matchedPlayerProf.school) || existingProf.school || ''),
          grade: 'grade' in fullUpdates ? String(fullUpdates.grade || '') : String((matchedPlayerProf && matchedPlayerProf.grade) || existingProf.grade || ''),
          avatarUrl: 'avatarUrl' in fullUpdates ? String(fullUpdates.avatarUrl || '') : String((matchedPlayerProf && matchedPlayerProf.avatarUrl) || existingProf.avatarUrl || ''),
          bio: 'bio' in fullUpdates ? String(fullUpdates.bio || '') : String(existingProf.bio || (matchedPlayerProf && matchedPlayerProf.bio) || '')
        });
      }
      ctx.applyAccessControlUI();
      ctx.persistCurrentTeamState();
      renderSettingsPanelView(ctx);
      ctx.showToast("Saved " + shownDisplayName + "'s profile!");
      return;
    }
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
        avatarUrl: 'avatarUrl' in fullUpdates ? String(fullUpdates.avatarUrl || '') : existingProf.avatarUrl,
        bio: 'bio' in fullUpdates ? String(fullUpdates.bio || '') : existingProf.bio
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
        const rawSchool = String(schoolInput ? schoolInput.value : '').trim();
        const schoolCheck = normalizeSchoolName(rawSchool);
        if (!schoolCheck.valid) {
          renderSchoolHint(rawSchool);
          ctx.showToast(schoolCheck.error || 'Please enter a valid school name.');
          return;
        }
        profilePatch.school = rawSchool;
        const cleanGrade = String(gradeInput ? gradeInput.value : '').trim();
        profilePatch.grade = cleanGrade;
      }
      persistPersonalProfilePatch(profilePatch, 'Saved personal profile & synced roster!');
    };
  }
  renderPendingApprovalsSections(ctx, renderSettingsPanelView);
  if (ctx.isClubAdmin) {
    renderLivePermissionsTableView(ctx);
    renderOnboardingLinksSection(ctx);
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
