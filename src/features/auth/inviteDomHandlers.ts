import { CLUB_ADMIN_EMAIL } from '../../shared/constants.ts';
import {
  escapeHtml,
  generateUniqueInviteToken,
  getLocalTodayIso,
  isHostedPreviewEnvironment
} from '../../shared/utils/index.ts';

export interface InviteDomContext {
  getIsClubAdmin: () => boolean;
  getCurrentUser: () => any;
  getDb: () => any;
  getClubTeamsRegistry: () => any[];
  getCoachInvitesRegistry: () => any[];
  getLatestGeneratedInviteUrl: () => string;
  setLatestGeneratedInviteUrl: (url: string) => void;
  ensureFirebaseAuthReady: () => Promise<any>;
  saveUserAccessProfile: (email: string, updates: any) => any;
  buildSmartRegistrationInviteUrl: (inviteRecord: any) => string;
  copyTextToClipboard: (text: string) => void;
  persistCurrentTeamState: (opts?: any) => void;
  renderSettingsPanel: () => void;
  openCustomConfirmModal: (opts: any) => void;
  showToast: (msg: string) => void;
}

export function initInviteDomHandlers(ctx: InviteDomContext): void {
  const inviteSelectAllBtn = document.getElementById('inviteSelectAllTeamsBtn');
  if (inviteSelectAllBtn) {
    inviteSelectAllBtn.onclick = () => {
      const cbs = Array.from(document.querySelectorAll('#inviteTeamsCheckboxesContainer input.invite-team-cb')) as HTMLInputElement[];
      const allChecked = cbs.length > 0 && cbs.every(cb => cb.checked);
      cbs.forEach(cb => { cb.checked = !allChecked; });
    };
  }

  const copyLatestInviteUrlBtn = document.getElementById('copyLatestInviteUrlBtn');
  if (copyLatestInviteUrlBtn) {
    copyLatestInviteUrlBtn.onclick = () => {
      const url = ctx.getLatestGeneratedInviteUrl();
      if (!url) return;
      ctx.copyTextToClipboard(url);
      ctx.showToast('Copied Direct-to-Registration link!');
    };
  }

  const sendCoachInviteBtn = document.getElementById('sendCoachInviteBtn') as HTMLButtonElement | null;
  if (!sendCoachInviteBtn) return;

  const executeSendCoachInvite = async (
    email: string,
    name: string,
    role: string,
    selectedTeams: string[]
  ) => {
    const isTeamManager = role === 'Team Manager';
    sendCoachInviteBtn.disabled = true;
    const origBtnLabel = sendCoachInviteBtn.innerHTML;
    sendCoachInviteBtn.textContent = 'Sending Invite...';

    const coachInvites = ctx.getCoachInvitesRegistry();
    const clubTeams = ctx.getClubTeamsRegistry();
    const existingIdx = coachInvites.findIndex(c => c.email.toLowerCase() === email && !c.revoked);
    const existingInv = existingIdx >= 0 ? coachInvites[existingIdx] : null;
    const freshToken = (existingInv && !existingInv.accepted && existingInv.inviteToken)
      ? existingInv.inviteToken
      : generateUniqueInviteToken();

    const nowInviteTs = Date.now();
    const currentUser = ctx.getCurrentUser();
    const record = {
      email,
      name,
      team: selectedTeams.length === clubTeams.length ? 'ALL_TEAMS' : selectedTeams[0],
      teams: selectedTeams,
      role,
      inviteToken: freshToken,
      invitedBy: (currentUser && currentUser.email) || CLUB_ADMIN_EMAIL,
      invitedAt: getLocalTodayIso(),
      createdAt: (existingInv && existingInv.createdAt) || nowInviteTs,
      updatedAt: nowInviteTs,
      accepted: Boolean(existingInv && existingInv.accepted),
      acceptedAt: (existingInv && existingInv.acceptedAt) || '',
      acceptedAtMs: (existingInv && existingInv.acceptedAtMs) || 0,
      redeemedAt: (existingInv && existingInv.redeemedAt) || '',
      revoked: false
    };
    if (existingIdx >= 0) coachInvites[existingIdx] = record;
    else coachInvites.unshift(record);

    ctx.saveUserAccessProfile(email, {
      name,
      role,
      teams: selectedTeams,
      approvalStatus: 'approved',
      libraryAccess: isTeamManager ? { drills: false, videos: false } : { drills: true, videos: true }
    });

    const regInviteUrl = ctx.buildSmartRegistrationInviteUrl(record);
    ctx.setLatestGeneratedInviteUrl(regInviteUrl);
    ctx.copyTextToClipboard(regInviteUrl);

    const emailInput = document.getElementById('inviteCoachEmailInput') as HTMLInputElement | null;
    const nameInput = document.getElementById('inviteCoachNameInput') as HTMLInputElement | null;
    if (emailInput) emailInput.value = '';
    if (nameInput) nameInput.value = '';
    ctx.persistCurrentTeamState();
    ctx.renderSettingsPanel();

    const assignedCodes = selectedTeams
      .map(tName => {
        const found = clubTeams.find(t => t.name === tName);
        return found ? found.code : '';
      })
      .filter(Boolean);
    const teamsDisplay = selectedTeams.join(', ');
    const subject = 'Ambassadors FC Training App Invitation (' + teamsDisplay + ')';
    const inviteText =
      'Hi ' + name + ',\n\n' +
      'You have been invited as ' + role + ' for ' + teamsDisplay + ' on the Ambassadors FC Training App.\n' +
      'Your Single-Use Invite Token: ' + record.inviteToken + ' (locked to ' + email + ')\n' +
      (assignedCodes.length ? 'Team Join Code(s): ' + assignedCodes.join(', ') + '\n\n' : '\n') +
      'Click your personal single-use Registration Link below:\n' +
      regInviteUrl;

    const mailtoHref = 'mailto:' + encodeURIComponent(email) +
      '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(inviteText);

    let queuedInCloudMail = false;
    const db = ctx.getDb();
    const fbGlobal = (globalThis as any).firebase;
    if (db) {
      try {
        await ctx.ensureFirebaseAuthReady();
        await db.collection('mail').add({
          to: [email],
          message: {
            subject,
            text: inviteText,
            html: '<div style="font-family:Inter,Arial,sans-serif;color:#0f172a;line-height:1.5;">' +
              '<h2 style="color:#0A2647;margin-bottom:8px;">Ambassadors FC Training App Invitation</h2>' +
              '<p>Hi <strong>' + escapeHtml(name) + '</strong>,</p>' +
              '<p>You have been invited as <strong>' + escapeHtml(role) + '</strong> for <strong>' + escapeHtml(teamsDisplay) + '</strong>.</p>' +
              '<p style="background:#f8fafc;border:1px solid #cbd5e1;padding:8px 12px;border-radius:8px;display:inline-block;"><strong>Single-Use Token:</strong> <code>' + escapeHtml(record.inviteToken) + '</code></p>' +
              '<p><a href="' + escapeHtml(regInviteUrl) + '" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:bold;">Complete Registration &rarr;</a></p>' +
              '<p style="font-size:12px;color:#64748b;">This link is locked to <strong>' + escapeHtml(email) + '</strong> and expires automatically once claimed.</p>' +
            '</div>'
          },
          inviteMeta: record,
          createdAt: fbGlobal?.firestore?.FieldValue?.serverTimestamp?.() || Date.now()
        });
        queuedInCloudMail = true;
      } catch (err) {
        console.warn('[invite] Failed to queue email in Firestore mail collection:', err);
      }
    }

    const shareBanner = document.getElementById('latestInviteShareBanner');
    const shareTextEl = document.getElementById('latestInviteShareText');
    const shareUrlEl = document.getElementById('latestInviteUrlDisplay');
    const mailClientBtn = document.getElementById('openMailClientInviteBtn') as HTMLAnchorElement | null;
    if (mailClientBtn) mailClientBtn.href = mailtoHref;
    if (shareBanner && shareTextEl) {
      shareTextEl.textContent = queuedInCloudMail
        ? '✓ Single-use invite emailed to ' + email + ' (' + role + ' • ' + teamsDisplay + ') & link copied!'
        : '✓ Single-use invite saved & link copied for ' + email + ' (' + role + ' • ' + teamsDisplay + ').';
      if (shareUrlEl) shareUrlEl.textContent = regInviteUrl;
      shareBanner.style.display = 'block';
    }

    if (!queuedInCloudMail && !isHostedPreviewEnvironment()) {
      try { window.location.href = mailtoHref; } catch { /* ignore blocked mailto handler */ }
    }

    sendCoachInviteBtn.disabled = false;
    sendCoachInviteBtn.innerHTML = origBtnLabel;
    ctx.showToast(queuedInCloudMail
      ? 'Single-use invite sent to ' + email + '!'
      : 'Single-use invite ready for ' + email + ' (link copied)!');
  };

  sendCoachInviteBtn.onclick = () => {
    if (!ctx.getIsClubAdmin()) return ctx.showToast('Only Club Admins can send invites.');
    const emailInput = document.getElementById('inviteCoachEmailInput') as HTMLInputElement | null;
    const nameInput = document.getElementById('inviteCoachNameInput') as HTMLInputElement | null;
    const roleSel = document.getElementById('inviteCoachRoleSelect') as HTMLSelectElement | null;

    const email = (emailInput && emailInput.value || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      ctx.showToast('Please enter a valid email address.');
      return;
    }

    const selectedTeams = Array.from(document.querySelectorAll('#inviteTeamsCheckboxesContainer input.invite-team-cb:checked'))
      .map(cb => (cb as HTMLInputElement).value)
      .filter(Boolean);

    if (selectedTeams.length === 0) {
      ctx.showToast('Please check at least one team to assign.');
      return;
    }

    const name = (nameInput && nameInput.value || '').trim() || email.split('@')[0];
    const role = (roleSel && roleSel.value) || 'Assistant Coach';

    ctx.openCustomConfirmModal({
      title: 'Verify Coach Invite Email & Teams',
      message: 'Double-check the recipient email address and team permissions before issuing a single-use invite:',
      detailsHtml:
        '<div><strong>Recipient Email:</strong> <span style="color:#0A2647;">' + escapeHtml(email) + '</span></div>' +
        '<div><strong>Name:</strong> ' + escapeHtml(name) + '</div>' +
        '<div><strong>Role:</strong> ' + escapeHtml(role) + '</div>' +
        '<div><strong>Assigned Team(s):</strong> ' + escapeHtml(selectedTeams.join(', ')) + '</div>' +
        '<div style="margin-top:4px;font-size:0.74rem;color:#065f46;font-weight:700;">&#128274; Generates a unique single-use invite token locked to this email.</div>',
      confirmLabel: 'Verify & Send Invite',
      confirmBtnClass: 'btn btn-emerald btn-sm',
      cancelLabel: 'Go Back & Edit',
      onConfirm: () => {
        executeSendCoachInvite(email, name, role, selectedTeams);
      }
    });
  };
}
