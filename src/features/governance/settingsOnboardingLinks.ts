import {
  DEFAULT_PUBLIC_APP_URL,
  escapeHtml,
  getBaseAppUrl
} from '../../shared/utils/text.ts';
import { normalizeHexColor } from '../calendar/teamVisibility.ts';
import { classifyTeamDivision, DIVISION_LABELS, DIVISION_ORDER, type TeamDivisionKey } from './settingsTeamDropdowns.ts';
import type { SettingsViewContext } from './settingsPermissionsTable.ts';

function generateClubAdminToken(): string {
  try {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  } catch {
    return (Date.now().toString(36) + Math.random().toString(36).slice(2, 12)).toUpperCase();
  }
}

function persistSecuritySettings(ctx: SettingsViewContext): void {
  ctx.clubSecuritySettings.updatedAt = Date.now();
  try {
    localStorage.setItem('afc_club_security_settings', JSON.stringify(ctx.clubSecuritySettings));
  } catch {
    // ignore storage errors
  }
  ctx.persistCurrentTeamState();
}

export function ensureClubAdminInviteToken(ctx: SettingsViewContext, forceRotate = false): string {
  const existing = String(ctx.clubSecuritySettings.clubAdminInviteToken || '').trim().toUpperCase();
  if (existing && !forceRotate) return existing;
  const next = generateClubAdminToken();
  ctx.clubSecuritySettings.clubAdminInviteToken = next;
  persistSecuritySettings(ctx);
  return next;
}

export function buildOnboardingUrl(opts: {
  baseUrl: string;
  role: string;
  codes?: string[];
  adminKey?: string;
}): string {
  const params = new URLSearchParams();
  params.set('mode', 'register');
  if (Array.isArray(opts.codes) && opts.codes.length > 0) {
    params.set('codes', opts.codes.join(','));
  }
  if (opts.role) params.set('role', opts.role);
  if (opts.adminKey) params.set('adminKey', opts.adminKey);
  return opts.baseUrl + '?' + params.toString();
}

function flashCopiedButton(btn: HTMLButtonElement, originalLabel: string): void {
  btn.textContent = 'Copied';
  btn.classList.add('is-copied');
  window.setTimeout(() => {
    btn.textContent = originalLabel;
    btn.classList.remove('is-copied');
  }, 1500);
}

export function renderOnboardingLinksSection(ctx: SettingsViewContext): void {
  if (!ctx.isClubAdmin) return;

  const adminUrlPreviewEl = document.getElementById('clubAdminLinkPreviewText');
  const copyAdminBtn = document.getElementById('copyClubAdminOnboardingLinkBtn') as HTMLButtonElement | null;
  const rotateAdminBtn = document.getElementById('rotateClubAdminOnboardingLinkBtn') as HTMLButtonElement | null;

  const presetContainer = document.getElementById('presetTeamOnboardingLinksContainer');

  const shareTeamsBox = document.getElementById('shareableTeamsContainer');
  const shareRoleSel = document.getElementById('shareableRoleSelect') as HTMLSelectElement | null;
  const genShareBtn = document.getElementById('generateShareableLinkBtn');
  const copyShareBtn = document.getElementById('copyShareableLinkBtn');
  const shareResultBox = document.getElementById('shareableLinkResultBox');
  const shareUrlTextEl = document.getElementById('shareableLinkUrlText');

  const getActiveInviteBaseUrl = () => getBaseAppUrl(DEFAULT_PUBLIC_APP_URL);

  const renderAdminPreview = () => {
    const token = ensureClubAdminInviteToken(ctx);
    const url = buildOnboardingUrl({
      baseUrl: getActiveInviteBaseUrl(),
      role: 'Club Admin',
      adminKey: token
    });
    if (adminUrlPreviewEl) adminUrlPreviewEl.textContent = url;
    return url;
  };

  // 1. Club Admin Set Onboarding Link (automatically grants all club teams)
  renderAdminPreview();

  if (copyAdminBtn) {
    copyAdminBtn.onclick = () => {
      const url = renderAdminPreview();
      ctx.copyTextToClipboard(url);
      flashCopiedButton(copyAdminBtn, 'Copy Admin Link');
      ctx.showToast('Copied Club Admin onboarding link (all teams)!');
    };
  }

  if (rotateAdminBtn) {
    const doRotate = () => {
      ensureClubAdminInviteToken(ctx, true);
      renderAdminPreview();
      ctx.showToast('Rotated Club Admin link — previous admin link is now invalid.');
    };
    rotateAdminBtn.onclick = () => {
      if (ctx.openCustomConfirmModal) {
        ctx.openCustomConfirmModal({
          title: 'Rotate Club Admin Onboarding Link?',
          message: 'Any previously shared Club Admin onboarding link will stop working immediately. A new link will be ready to copy.',
          confirmLabel: 'Rotate Link',
          confirmBtnClass: 'btn btn-danger btn-sm',
          cancelLabel: 'Cancel',
          onConfirm: doRotate
        });
      } else {
        doRotate();
      }
    };
  }

  // 2. Preset Per-Team Links (Head Coach, Asst. Coach, Team Manager)
  if (presetContainer) {
    if (ctx.clubTeamsRegistry.length === 0) {
      presetContainer.innerHTML = '<div class="perm-role-empty">Add a team in Club Management to generate team onboarding links.</div>';
    } else {
      const grouped: Record<TeamDivisionKey, typeof ctx.clubTeamsRegistry> = { boys: [], girls: [], coed: [] };
      ctx.clubTeamsRegistry.forEach(t => grouped[classifyTeamDivision(t)].push(t));
      const groupsHtml = DIVISION_ORDER.filter(div => grouped[div].length > 0)
        .map(div => {
          const rows = grouped[div]
            .map(t => {
              const accent = ctx.getCalendarTeamAccent(t.name);
              const swatchHex = normalizeHexColor(t.color) || normalizeHexColor(accent.border) || '#2563eb';
              const cleanCode = String(t.code || '').trim().toUpperCase();
              const disabledAttr = cleanCode ? '' : ' disabled';
              const titleSuffix = cleanCode ? '' : ' (set a Team Code first)';
              return (
                '<div class="onboarding-team-row">' +
                  '<div class="onboarding-team-info">' +
                    '<span class="settings-team-swatch-dot" style="background:' + escapeHtml(swatchHex) + ';" aria-hidden="true"></span>' +
                    '<span class="onboarding-team-name">' + escapeHtml(t.name) + '</span>' +
                    (cleanCode
                      ? '<span class="settings-team-code">' + escapeHtml(cleanCode) + '</span>'
                      : '<span class="onboarding-missing-code">No code</span>') +
                  '</div>' +
                  '<div class="onboarding-team-actions">' +
                    '<button type="button" class="btn btn-outline btn-sm onboarding-copy-btn" data-team="' + escapeHtml(t.name) + '" data-code="' + escapeHtml(cleanCode) + '" data-role="Head Coach" title="Copy Head Coach link for ' + escapeHtml(t.name + titleSuffix) + '"' + disabledAttr + '>Head Coach</button>' +
                    '<button type="button" class="btn btn-outline btn-sm onboarding-copy-btn" data-team="' + escapeHtml(t.name) + '" data-code="' + escapeHtml(cleanCode) + '" data-role="Assistant Coach" title="Copy Assistant Coach link for ' + escapeHtml(t.name + titleSuffix) + '"' + disabledAttr + '>Asst. Coach</button>' +
                    '<button type="button" class="btn btn-outline btn-sm onboarding-copy-btn" data-team="' + escapeHtml(t.name) + '" data-code="' + escapeHtml(cleanCode) + '" data-role="Team Manager" title="Copy Team Manager link for ' + escapeHtml(t.name + titleSuffix) + '"' + disabledAttr + '>Team Manager</button>' +
                  '</div>' +
                '</div>'
              );
            })
            .join('');
          return (
            '<div class="settings-teams-group-hdr">' +
              '<span>' + escapeHtml(DIVISION_LABELS[div]) + '</span>' +
              '<span class="settings-teams-group-count">' + grouped[div].length + '</span>' +
            '</div>' +
            rows
          );
        })
        .join('');
      presetContainer.innerHTML = '<div class="settings-teams-sheet">' + groupsHtml + '</div>';
      presetContainer.querySelectorAll('.onboarding-copy-btn').forEach(node => {
        const btn = node as HTMLButtonElement;
        const origLabel = btn.textContent || 'Copy';
        btn.onclick = () => {
          const teamName = btn.getAttribute('data-team') || '';
          const code = btn.getAttribute('data-code') || '';
          const role = btn.getAttribute('data-role') || 'Assistant Coach';
          if (!code) {
            ctx.showToast('Set a Team Code for ' + teamName + ' in Edit Team Details first.');
            return;
          }
          const url = buildOnboardingUrl({
            baseUrl: getActiveInviteBaseUrl(),
            role,
            codes: [code]
          });
          ctx.copyTextToClipboard(url);
          flashCopiedButton(btn, origLabel);
          ctx.showToast('Copied ' + role + ' link for ' + teamName + '!');
        };
      });
    }
  }

  // 3. Custom Multi-Team / Player Link Builder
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
  const syncCustomTeamPickerVisibility = () => {
    if (!shareTeamsBox || !shareRoleSel) return;
    const isAdminRole = shareRoleSel.value === 'Club Admin';
    const wrapper = shareTeamsBox.parentElement;
    if (wrapper) wrapper.style.display = isAdminRole ? 'none' : '';
  };
  if (shareRoleSel) {
    shareRoleSel.onchange = syncCustomTeamPickerVisibility;
  }
  syncCustomTeamPickerVisibility();

  if (genShareBtn && shareTeamsBox && shareRoleSel) {
    genShareBtn.onclick = () => {
      const selectedRole = shareRoleSel.value;
      const isClubAdminLink = selectedRole === 'Club Admin';
      const selectedNames = isClubAdminLink
        ? []
        : Array.from(shareTeamsBox.querySelectorAll('input.shareable-team-cb:checked')).map(
            cb => (cb as HTMLInputElement).value
          );
      const codes = selectedNames
        .map(name => {
          const match = ctx.clubTeamsRegistry.find(ct => ct.name === name);
          return match && match.code ? String(match.code).trim().toUpperCase() : '';
        })
        .filter(Boolean);
      if (!isClubAdminLink && codes.length === 0) {
        ctx.showToast('Select at least one team to include in the onboarding link.');
        return;
      }
      const generatedUrl = buildOnboardingUrl({
        baseUrl: getActiveInviteBaseUrl(),
        role: selectedRole,
        codes: isClubAdminLink ? undefined : codes,
        adminKey: isClubAdminLink ? ensureClubAdminInviteToken(ctx) : undefined
      });
      if (shareResultBox) shareResultBox.style.display = 'block';
      if (shareUrlTextEl) shareUrlTextEl.textContent = generatedUrl;
      if (copyShareBtn) copyShareBtn.style.display = 'inline-flex';
      ctx.copyTextToClipboard(generatedUrl);
      ctx.showToast('Generated & copied ' + selectedRole + ' onboarding link!');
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
