import { CLUB_ADMIN_EMAIL } from '../../shared/constants.ts';
import { getLocalTodayIso, isAdminPreviewBypassAllowed, isHostedPreviewEnvironment } from '../../shared/utils/index.ts';
import { getInviteTeamsArray } from './permissions.ts';
import { initMobileNavDrawer } from './mobileNavDrawer.ts';

export interface AuthDomContext {
  getAuth: () => any;
  getCurrentUser: () => any;
  getIsDemoUser: () => boolean;
  getIsRegisterMode: () => boolean;
  setIsRegisterMode: (val: boolean) => void;
  getActiveTabKey: () => string;
  getActiveTeamName: () => string;
  getUserTeams: () => string[];
  getActiveUrlInviteToken: () => string;
  getCoachInvitesRegistry: () => any[];
  getUserAccessRegistry: () => Record<string, any>;
  getClubSecuritySettings: () => any;
  getClubTeamsRegistry: () => any[];
  isInviteTokenRevoked: (token: string) => boolean;
  parseAndRedeemJoinCodes: (raw: string) => { matchedTeams: string[]; invalidCodes: string[] };
  computeUserPermissions: (email: string) => any;
  saveUserAccessProfile: (email: string, updates: any) => any;
  enterWorkspaceAsCoach: (userObj: { email: string; displayName?: string }, isBypass?: boolean) => void;
  signOutCoach: () => void;
  redeemTeamCodeForCurrentUser: (rawCode: string) => any;
  prefetchClubSecurityAndTeamsOnBoot: () => Promise<void>;
  applyAccessControlUI: () => void;
  switchTab: (tabKey: string) => void;
  validateUrlInviteTokenBanner: () => void;
  persistCurrentTeamState: (opts?: any) => void;
  loadTeamStateFromStorage: (teamName: string) => void;
  renderSettingsPanel: () => void;
  showToast: (msg: string) => void;
}

export interface SmartInviteBootParams {
  isSmartInviteLink: boolean;
  paramEmail: string;
  paramName: string;
  paramCodes: string;
  paramRole?: string;
  paramAdminKey?: string;
}

const ALLOWED_INVITE_BOOT_ROLES = ['Head Coach', 'Assistant Coach', 'Team Manager', 'Player'] as const;

function resolveAllowedBootRole(rawRole?: string): string | null {
  const clean = String(rawRole || '').trim().toLowerCase();
  if (!clean) return null;
  const hit = ALLOWED_INVITE_BOOT_ROLES.find(r => r.toLowerCase() === clean);
  return hit || null;
}

export function initAuthDomHandlers(
  ctx: AuthDomContext,
  inviteBoot: SmartInviteBootParams
): void {
  const requestedBootRole = resolveAllowedBootRole(inviteBoot.paramRole);
  const bootAdminKey = String(inviteBoot.paramAdminKey || '').trim().toUpperCase();
  const isClubAdminBootRequested = String(inviteBoot.paramRole || '').trim().toLowerCase() === 'club admin' && Boolean(bootAdminKey);
  const previewBypassWrap = document.getElementById('previewBypassWrap');
  const previewBypassBtn = document.getElementById('previewBypassLoginBtn');
  const allowPreviewBypass = isAdminPreviewBypassAllowed();
  if (previewBypassWrap) {
    if (allowPreviewBypass) {
      previewBypassWrap.style.display = 'block';
    } else {
      previewBypassWrap.remove();
    }
  }
  const triggerPreviewBypass = () => {
    if (!isAdminPreviewBypassAllowed()) return;
    try {
      if (previewBypassBtn) {
        previewBypassBtn.textContent = 'Skip Sign-In & Open App Preview (Admin Mode)';
      }
      ctx.enterWorkspaceAsCoach({ email: CLUB_ADMIN_EMAIL, displayName: 'Mason Maddox' }, true);
      ctx.showToast('Entered App Preview (Admin Mode)');
    } catch (err) {
      const statusEl = document.getElementById('authStatusText');
      if (statusEl) {
        statusEl.textContent = 'Preview could not start automatically. Please tap Preview again.';
      }
      if (typeof console !== 'undefined' && console.error) {
        console.error('Preview bypass failed:', err);
      }
    }
  };
  if (previewBypassBtn && allowPreviewBypass) {
    previewBypassBtn.onclick = triggerPreviewBypass;
  }
  if (typeof window !== 'undefined') {
    (window as any).__afcAuthHandlersReady = true;
    if ((window as any).__afcPreviewBypassQueued && allowPreviewBypass) {
      (window as any).__afcPreviewBypassQueued = false;
      queueMicrotask(() => {
        triggerPreviewBypass();
      });
    } else {
      (window as any).__afcPreviewBypassQueued = false;
    }
  }

  const pendingUnlockBtn = document.getElementById('pendingGateUnlockBtn');
  const pendingCodeInput = document.getElementById('pendingGateCodeInput') as HTMLInputElement | null;
  const pendingStatusMsg = document.getElementById('pendingGateStatusMsg');
  if (pendingUnlockBtn && pendingCodeInput) {
    pendingUnlockBtn.onclick = () => {
      const res = ctx.redeemTeamCodeForCurrentUser(pendingCodeInput.value);
      if (!res.ok) {
        if (pendingStatusMsg) pendingStatusMsg.textContent = res.msg;
      } else {
        if (pendingStatusMsg) pendingStatusMsg.textContent = '';
        pendingCodeInput.value = '';
        ctx.switchTab(ctx.getActiveTabKey());
        ctx.showToast(res.pendingApproval ? 'Access request submitted — awaiting Club Admin approval.' : ('Unlocked ' + res.teams.join(', ') + '!'));
      }
    };
    pendingCodeInput.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        pendingUnlockBtn.click();
      }
    };
  }

  const drillLockUnlockBtn = document.getElementById('drillLockUnlockBtn');
  const drillLockCodeInput = document.getElementById('drillLockCodeInput') as HTMLInputElement | null;
  const drillLockPreviewSwitchWrap = document.getElementById('drillLockPreviewSwitchWrap');
  const drillLockPreviewAdminBtn = document.getElementById('drillLockPreviewAdminBtn');
  if (drillLockPreviewSwitchWrap) {
    if (allowPreviewBypass) {
      drillLockPreviewSwitchWrap.style.display = 'block';
    } else {
      drillLockPreviewSwitchWrap.remove();
    }
  }
  if (drillLockPreviewAdminBtn && allowPreviewBypass) {
    drillLockPreviewAdminBtn.onclick = () => {
      if (!isAdminPreviewBypassAllowed()) return;
      ctx.enterWorkspaceAsCoach({ email: CLUB_ADMIN_EMAIL, displayName: 'Mason Maddox' }, true);
      ctx.showToast('Switched to Preview Admin Mode — Drill Library Unlocked.');
    };
  }
  if (drillLockUnlockBtn && drillLockCodeInput) {
    drillLockUnlockBtn.onclick = () => {
      const res = ctx.redeemTeamCodeForCurrentUser(drillLockCodeInput.value);
      if (!res.ok) ctx.showToast(res.msg);
      else {
        drillLockCodeInput.value = '';
        ctx.switchTab(ctx.getActiveTabKey());
        ctx.showToast(res.pendingApproval ? 'Access request submitted — awaiting Club Admin approval.' : 'Unlocked Drill & Video Libraries!');
      }
    };
    drillLockCodeInput.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        drillLockUnlockBtn.click();
      }
    };
  }

  const videoLockUnlockBtn = document.getElementById('videoLockUnlockBtn');
  const videoLockCodeInput = document.getElementById('videoLockCodeInput') as HTMLInputElement | null;
  if (videoLockUnlockBtn && videoLockCodeInput) {
    videoLockUnlockBtn.onclick = () => {
      const res = ctx.redeemTeamCodeForCurrentUser(videoLockCodeInput.value);
      if (!res.ok) ctx.showToast(res.msg);
      else {
        videoLockCodeInput.value = '';
        ctx.switchTab(ctx.getActiveTabKey());
        ctx.showToast(res.pendingApproval ? 'Access request submitted — awaiting Club Admin approval.' : 'Unlocked Drill & Video Libraries!');
      }
    };
    videoLockCodeInput.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        videoLockUnlockBtn.click();
      }
    };
  }

  const refreshApprovalBtn = document.getElementById('refreshApprovalStatusBtn');
  if (refreshApprovalBtn) {
    refreshApprovalBtn.onclick = async () => {
      await ctx.prefetchClubSecurityAndTeamsOnBoot();
      const user = ctx.getCurrentUser();
      if (user) {
        ctx.applyAccessControlUI();
        ctx.switchTab(ctx.getActiveTabKey());
        const perms = ctx.computeUserPermissions(user.email);
        if (perms.approvalStatus === 'approved') {
          ctx.showToast('Your account has been approved! Welcome to Ambassadors FC.');
        } else {
          ctx.showToast('Still waiting on Club Admin approval.');
        }
      }
    };
  }

  const pendingApprovalSignOutBtn = document.getElementById('pendingApprovalSignOutBtn');
  if (pendingApprovalSignOutBtn) {
    pendingApprovalSignOutBtn.onclick = () => ctx.signOutCoach();
  }

  let isAuthFormSubmitting = false;
  let authListenerBound = false;
  const bindFirebaseAuthListener = () => {
    const auth = ctx.getAuth();
    if (!auth || authListenerBound) return;
    authListenerBound = true;
    auth.onAuthStateChanged((user: any) => {
      if (isAuthFormSubmitting) return;
      if (user && !user.isAnonymous && user.email) {
        if (inviteBoot.isSmartInviteLink) {
          const invitedEmail = String(inviteBoot.paramEmail || '').trim().toLowerCase();
          if (!invitedEmail || user.email.trim().toLowerCase() !== invitedEmail) {
            return;
          }
        }
        const cur = ctx.getCurrentUser();
        if (cur && !ctx.getIsDemoUser() && String(cur.email || '').toLowerCase() === user.email.toLowerCase()) {
          return;
        }
        ctx.enterWorkspaceAsCoach({ email: user.email, displayName: user.displayName || user.email.split('@')[0] }, false);
      }
    });
  };
  bindFirebaseAuthListener();
  if (typeof window !== 'undefined') {
    window.addEventListener('afc:firebase-ready', bindFirebaseAuthListener);
  }

  const googleBtn = document.getElementById('googleSignInBtn');
  const authStatusEl = document.getElementById('authStatusText');
  const openGoogleSignIn = async (forcePopup = false) => {
    if (authStatusEl) authStatusEl.textContent = '';
    const prefillEl = document.getElementById('authTeamCodeInput') as HTMLInputElement | null;
    const prefillCodes = (prefillEl ? prefillEl.value : '').trim();
    const inIframe = (() => {
      try {
        return typeof window !== 'undefined' && window.self !== window.top;
      } catch {
        return true;
      }
    })();

    if (!forcePopup && isHostedPreviewEnvironment() && inIframe) {
      const picker = document.getElementById('googleAccountPickerModal');
      if (picker) picker.classList.add('open');
      return;
    }

    const auth = ctx.getAuth();
    const fbGlobal = (globalThis as any).firebase;
    if (auth && typeof fbGlobal !== 'undefined') {
      isAuthFormSubmitting = true;
      try {
        const provider = new fbGlobal.auth.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        const res = await Promise.race([
          auth.signInWithPopup(provider),
          new Promise((_, reject) =>
            setTimeout(() => reject({ code: 'auth/popup-timeout', message: 'Popup timed out' }), 8000)
          )
        ]);
        if (res && res.user && res.user.email) {
          const gEmail = res.user.email.toLowerCase();
          const token = ctx.getActiveUrlInviteToken();
          let invites = ctx.getCoachInvitesRegistry();
          const preCheck = prefillCodes ? ctx.parseAndRedeemJoinCodes(prefillCodes) : { matchedTeams: [], invalidCodes: [] };
          if (
            invites.length === 0 ||
            (token && !invites.some(inv => String(inv.inviteToken || '').trim().toUpperCase() === token)) ||
            (prefillCodes && preCheck.invalidCodes.length > 0)
          ) {
            await ctx.prefetchClubSecurityAndTeamsOnBoot();
            invites = ctx.getCoachInvitesRegistry();
          }
            let matchedGoogleTokenInvite: any = null;
            if (token) {
              if (ctx.isInviteTokenRevoked(token)) {
                if (authStatusEl) authStatusEl.textContent = 'This single-use invite token has been revoked by your Club Admin.';
                return;
              }
              matchedGoogleTokenInvite = invites.find(inv => String(inv.inviteToken || '').trim().toUpperCase() === token) || null;
              if (matchedGoogleTokenInvite) {
                if (matchedGoogleTokenInvite.accepted || matchedGoogleTokenInvite.redeemedAt) {
                  if (authStatusEl) authStatusEl.textContent = 'This single-use invite token has already been redeemed.';
                  return;
                }
                if (String(matchedGoogleTokenInvite.email || '').trim().toLowerCase() !== gEmail) {
                  if (authStatusEl) authStatusEl.textContent = 'This invite link is locked to ' + matchedGoogleTokenInvite.email + '. Sign in with that Google account instead.';
                  return;
                }
              }
            }
            if (gEmail !== CLUB_ADMIN_EMAIL.toLowerCase()) {
              const accessReg = ctx.getUserAccessRegistry();
              const existingProf = accessReg[gEmail] || {};
              const alreadyApproved = existingProf.approvalStatus === 'approved' && (Array.isArray(existingProf.teams) && existingProf.teams.length > 0);
              const currentAdminToken = String(ctx.getClubSecuritySettings()?.clubAdminInviteToken || '').trim().toUpperCase();
              const hasValidGoogleAdminKey = Boolean(bootAdminKey && currentAdminToken && bootAdminKey === currentAdminToken && !ctx.isInviteTokenRevoked(bootAdminKey));
              if (hasValidGoogleAdminKey && !alreadyApproved) {
                ctx.saveUserAccessProfile(gEmail, {
                  name: res.user.displayName || gEmail.split('@')[0],
                  role: 'Club Admin',
                  teams: [],
                  requestedTeams: ['ALL_TEAMS'],
                  approvalStatus: 'pending',
                  requestedAt: getLocalTodayIso(),
                  libraryAccess: { drills: false, videos: false }
                });
              } else if (prefillCodes) {
                const { matchedTeams } = ctx.parseAndRedeemJoinCodes(prefillCodes);
                if (matchedTeams.length > 0 && !alreadyApproved) {
                  const seedPerms = ctx.computeUserPermissions(gEmail);
                  const effRole = (matchedGoogleTokenInvite && matchedGoogleTokenInvite.role) || existingProf.role || requestedBootRole || seedPerms.role || 'Assistant Coach';
                  ctx.saveUserAccessProfile(gEmail, {
                    name: res.user.displayName || gEmail.split('@')[0],
                    role: effRole,
                    teams: [],
                    requestedTeams: matchedTeams,
                    approvalStatus: 'pending',
                    requestedAt: getLocalTodayIso(),
                    libraryAccess: { drills: false, videos: false }
                  });
                }
              }
            }
            ctx.enterWorkspaceAsCoach({ email: res.user.email, displayName: res.user.displayName || res.user.email.split('@')[0] }, false);
            ctx.showToast('Signed in with Google!');
            return;
          }
        } catch (err: any) {
          const code = (err && err.code) || '';
          if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return;
          if (!isHostedPreviewEnvironment()) {
            if (authStatusEl) {
              authStatusEl.textContent = 'Google Sign-In could not complete (' + (err && err.message ? err.message : code) + '). Please allow popups or complete registration with Email & Password below.';
            }
            return;
          }
      } finally {
        isAuthFormSubmitting = false;
      }
    }
    if (isHostedPreviewEnvironment()) {
      const picker = document.getElementById('googleAccountPickerModal');
      if (picker) picker.classList.add('open');
    } else if (authStatusEl) {
      authStatusEl.textContent = 'Google Sign-In is unavailable in this browser. Please sign in with Email & Password.';
    }
  };
  if (googleBtn) {
    googleBtn.onclick = () => void openGoogleSignIn(false);
  }

  const pickerModal = document.getElementById('googleAccountPickerModal');
  if (pickerModal) {
    const closeBtn = document.getElementById('pickerCloseBtn');
    const retryBtn = document.getElementById('pickerRetryPopupBtn');
    const customBtn = document.getElementById('pickerSubmitCustomBtn');
    pickerModal.onclick = (e) => {
      if (e.target === pickerModal) pickerModal.classList.remove('open');
    };
    if (closeBtn) closeBtn.onclick = () => pickerModal.classList.remove('open');
    if (retryBtn) {
      retryBtn.onclick = () => {
        pickerModal.classList.remove('open');
        void openGoogleSignIn(true);
      };
    }
    if (customBtn) {
      customBtn.onclick = () => {
        if (!isHostedPreviewEnvironment()) {
          pickerModal.classList.remove('open');
          return;
        }
        const emailVal = ((document.getElementById('pickerCustomEmail') as HTMLInputElement | null)?.value || '').trim().toLowerCase();
        const nameVal = ((document.getElementById('pickerCustomName') as HTMLInputElement | null)?.value || '').trim();
        if (!emailVal || !emailVal.includes('@')) {
          ctx.showToast('Please enter a valid email address.');
          return;
        }
        pickerModal.classList.remove('open');
        ctx.enterWorkspaceAsCoach({ email: emailVal, displayName: nameVal || emailVal.split('@')[0] }, true);
        ctx.showToast('Signed in as ' + emailVal);
      };
    }
  }

  const emailForm = document.getElementById('emailPasswordForm') as HTMLFormElement | null;
  const toggleModeBtn = document.getElementById('toggleAuthModeBtn');
  const nameFieldWrap = document.getElementById('authNameFieldWrap');
  const teamCodeFieldWrap = document.getElementById('authTeamCodeFieldWrap');
  const teamCodeInput = document.getElementById('authTeamCodeInput') as HTMLInputElement | null;
  const submitBtn = document.getElementById('authSubmitBtn');
  const togglePwdBtn = document.getElementById('togglePasswordVisBtn');
  const pwdInput = document.getElementById('authPasswordInput') as HTMLInputElement | null;
  const forgotPwdBtn = document.getElementById('forgotPasswordBtn');

  if (togglePwdBtn && pwdInput) {
    togglePwdBtn.onclick = () => {
      const isPwd = pwdInput.type === 'password';
      pwdInput.type = isPwd ? 'text' : 'password';
      togglePwdBtn.textContent = isPwd ? 'Hide' : 'Show';
    };
  }

  const setRegistrationMode = (enableReg: boolean) => {
    const nextReg = Boolean(enableReg);
    ctx.setIsRegisterMode(nextReg);
    if (nameFieldWrap) nameFieldWrap.style.display = nextReg ? 'block' : 'none';
    if (teamCodeFieldWrap) teamCodeFieldWrap.style.display = nextReg ? 'block' : 'none';
    if (teamCodeInput) teamCodeInput.required = nextReg && !ctx.getActiveUrlInviteToken() && !isClubAdminBootRequested;
    if (submitBtn) submitBtn.innerHTML = nextReg ? 'Create Account &amp; Unlock Teams &rarr;' : 'Sign In &amp; Sync Cloud Workspace &rarr;';
    if (toggleModeBtn) toggleModeBtn.textContent = nextReg ? 'Already have an account? Sign In' : 'Need an account? Register';
    if (authStatusEl) authStatusEl.textContent = '';
  };

  if (toggleModeBtn) {
    toggleModeBtn.onclick = () => setRegistrationMode(!ctx.getIsRegisterMode());
  }

  if (inviteBoot.isSmartInviteLink) {
    setRegistrationMode(true);
    const inviteBanner = document.getElementById('invitePrefillBanner');
    const emailField = document.getElementById('authEmailInput') as HTMLInputElement | null;
    const nameField = document.getElementById('authNameInput') as HTMLInputElement | null;
    if (inviteBanner) {
      inviteBanner.style.display = 'block';
      if (!ctx.getActiveUrlInviteToken() && isClubAdminBootRequested) {
        inviteBanner.textContent = '✓ Club Admin Onboarding Link Ready — Complete registration below for full access to all teams.';
      } else if (!ctx.getActiveUrlInviteToken() && (inviteBoot.paramCodes || requestedBootRole)) {
        inviteBanner.textContent =
          '✓ Onboarding Link Ready' +
          (requestedBootRole ? ' (' + requestedBootRole + ')' : '') +
          (inviteBoot.paramCodes ? ' — Team Code(s) pre-filled below.' : ' — Complete registration below.');
      }
    }
    if (emailField && inviteBoot.paramEmail) emailField.value = inviteBoot.paramEmail;
    if (nameField && inviteBoot.paramName) nameField.value = inviteBoot.paramName;
    if (teamCodeInput && inviteBoot.paramCodes) teamCodeInput.value = inviteBoot.paramCodes;
    ctx.validateUrlInviteTokenBanner();
    if (pwdInput) setTimeout(() => pwdInput.focus(), 80);
  }

  if (forgotPwdBtn) {
    forgotPwdBtn.onclick = async () => {
      const emailVal = ((document.getElementById('authEmailInput') as HTMLInputElement | null)?.value || '').trim();
      if (!emailVal || !emailVal.includes('@')) {
        if (authStatusEl) authStatusEl.textContent = 'Enter your Email above first, then click Forgot Password.';
        return;
      }
      const auth = ctx.getAuth();
      if (auth) {
        try {
          await auth.sendPasswordResetEmail(emailVal);
          if (authStatusEl) {
            authStatusEl.style.color = '#059669';
            authStatusEl.textContent = 'Password reset link sent to ' + emailVal + '!';
          }
        } catch (err: any) {
          if (authStatusEl) {
            authStatusEl.style.color = '#dc2626';
            authStatusEl.textContent = err && err.message ? err.message : 'Unable to send reset email.';
          }
        }
      } else if (authStatusEl) {
        authStatusEl.style.color = '#b45309';
        authStatusEl.textContent = 'Sign-in service is still connecting. Please try again in a moment.';
      }
    };
  }

  if (emailForm) {
    emailForm.onsubmit = async (e) => {
      e.preventDefault();
      if (authStatusEl) {
        authStatusEl.style.color = '#dc2626';
        authStatusEl.textContent = '';
      }
      const emailVal = ((document.getElementById('authEmailInput') as HTMLInputElement | null)?.value || '').trim().toLowerCase();
      const pwdVal = ((document.getElementById('authPasswordInput') as HTMLInputElement | null)?.value || '').trim();
      const nameVal = ((document.getElementById('authNameInput') as HTMLInputElement | null)?.value || '').trim();
      const rawCodeVal = (teamCodeInput ? teamCodeInput.value : '').trim();

      if (!emailVal || !pwdVal) return;

      const isRegister = ctx.getIsRegisterMode();
      let validatedRegTeams: string[] = [];
      let hasValidInviteAccess = false;
      let hasValidAdminKey = false;
      let matchedTokenInvite: any = null;
      let invites = ctx.getCoachInvitesRegistry();
      let clubTeams = ctx.getClubTeamsRegistry();
      const token = ctx.getActiveUrlInviteToken();

      if (isRegister) {
        const hasTokenMatch = !token || invites.some(inv => String(inv.inviteToken || '').trim().toUpperCase() === token);
        const preCodeCheck = rawCodeVal ? ctx.parseAndRedeemJoinCodes(rawCodeVal) : { matchedTeams: [], invalidCodes: [] };
        const storedAdminToken = String(ctx.getClubSecuritySettings()?.clubAdminInviteToken || '').trim().toUpperCase();
        const needsAdminPrefetch = isClubAdminBootRequested && (!storedAdminToken || storedAdminToken !== bootAdminKey);
        if (invites.length === 0 || !hasTokenMatch || needsAdminPrefetch || (rawCodeVal && preCodeCheck.invalidCodes.length > 0)) {
          await ctx.prefetchClubSecurityAndTeamsOnBoot();
          invites = ctx.getCoachInvitesRegistry();
          clubTeams = ctx.getClubTeamsRegistry();
        }
        const isPrimaryAdmin = emailVal === CLUB_ADMIN_EMAIL.toLowerCase();
        const currentAdminToken = String(ctx.getClubSecuritySettings()?.clubAdminInviteToken || '').trim().toUpperCase();
        if (bootAdminKey && currentAdminToken && bootAdminKey === currentAdminToken && !ctx.isInviteTokenRevoked(bootAdminKey)) {
          hasValidAdminKey = true;
          hasValidInviteAccess = true;
        } else if (isClubAdminBootRequested && !isPrimaryAdmin) {
          if (authStatusEl) authStatusEl.textContent = 'This Club Admin onboarding link is invalid or has been rotated. Request a fresh link.';
          return;
        }

        if (token) {
          if (ctx.isInviteTokenRevoked(token)) {
            if (authStatusEl) authStatusEl.textContent = 'This invitation token has been revoked by your Club Admin. Request a new invite.';
            return;
          }
          matchedTokenInvite = invites.find(inv => String(inv.inviteToken || '').trim().toUpperCase() === token) || null;
          if (matchedTokenInvite) {
            if (matchedTokenInvite.revoked) {
              if (authStatusEl) authStatusEl.textContent = 'This invitation token has been revoked by your Club Admin.';
              return;
            }
            if (matchedTokenInvite.accepted || matchedTokenInvite.redeemedAt) {
              if (authStatusEl) authStatusEl.textContent = 'This single-use invite token has already been used. Please sign in instead.';
              return;
            }
            if (String(matchedTokenInvite.email || '').trim().toLowerCase() !== emailVal) {
              if (authStatusEl) authStatusEl.textContent = 'This personal invite link is locked to ' + matchedTokenInvite.email + '. Enter that invited email address to register.';
              return;
            }
            hasValidInviteAccess = true;
          }
        }

        const preInvited = invites.filter(inv => !inv.revoked && String(inv.email || '').trim().toLowerCase() === emailVal);
        if (isPrimaryAdmin || preInvited.length > 0) hasValidInviteAccess = true;

        const { matchedTeams, invalidCodes } = ctx.parseAndRedeemJoinCodes(rawCodeVal);
        const inviteTeamNames: string[] = [];
        const srcInvites = matchedTokenInvite ? [matchedTokenInvite] : preInvited;
        srcInvites.forEach(inv => {
          getInviteTeamsArray(inv).forEach(tn => {
            if (tn === 'ALL_TEAMS') {
              clubTeams.forEach(ct => {
                if (!inviteTeamNames.includes(ct.name)) inviteTeamNames.push(ct.name);
              });
            } else if (clubTeams.some(ct => ct.name === tn) && !inviteTeamNames.includes(tn)) {
              inviteTeamNames.push(tn);
            }
          });
        });

        if (!isPrimaryAdmin && !hasValidAdminKey && matchedTeams.length === 0 && inviteTeamNames.length === 0) {
          if (authStatusEl) {
            authStatusEl.textContent = invalidCodes.length > 0
              ? 'Invalid Team Join Code: ' + invalidCodes.join(', ') + '. Please enter a valid code from your Head Coach.'
              : 'A valid Team Join Code or personal invite token is required to register.';
          }
          return;
        }
        if (invalidCodes.length > 0 && matchedTeams.length > 0) {
          if (authStatusEl) {
            authStatusEl.textContent = 'Unrecognized code(s): ' + invalidCodes.join(', ') + '. Remove invalid codes to continue.';
          }
          return;
        }
        validatedRegTeams = Array.from(new Set([...matchedTeams, ...inviteTeamNames]));
        if (hasValidAdminKey && validatedRegTeams.length === 0) {
          validatedRegTeams = clubTeams.map(ct => ct.name).filter(Boolean);
        }
      }

      const auth = ctx.getAuth();
      if (auth) {
        isAuthFormSubmitting = true;
        try {
          let cred: any;
          if (isRegister) {
            cred = await auth.createUserWithEmailAndPassword(emailVal, pwdVal);
            if (cred && cred.user && nameVal) {
              await cred.user.updateProfile({ displayName: nameVal });
            }
          } else {
            cred = await auth.signInWithEmailAndPassword(emailVal, pwdVal);
          }
          const u = cred && cred.user;
          const finalEmail = (u && u.email) || emailVal;

          let pendingApprovalCreated = false;
          if (isRegister && finalEmail.toLowerCase() !== CLUB_ADMIN_EMAIL.toLowerCase()) {
            const existingProf = ctx.getUserAccessRegistry()[finalEmail.toLowerCase()] || {};
            const seedPerms = ctx.computeUserPermissions(finalEmail);
            const effRole = hasValidAdminKey
              ? 'Club Admin'
              : (matchedTokenInvite && matchedTokenInvite.role) || existingProf.role || requestedBootRole || seedPerms.role || 'Assistant Coach';
            const requestedTeamList = hasValidAdminKey ? ['ALL_TEAMS'] : validatedRegTeams;
            const alreadyApproved = existingProf.approvalStatus === 'approved' && (hasValidInviteAccess || (Array.isArray(existingProf.teams) && existingProf.teams.length > 0));
            if (!alreadyApproved) {
              pendingApprovalCreated = true;
              ctx.saveUserAccessProfile(finalEmail, {
                name: nameVal || (u && u.displayName) || finalEmail.split('@')[0],
                role: effRole,
                teams: [],
                requestedTeams: requestedTeamList,
                approvalStatus: 'pending',
                requestedAt: getLocalTodayIso(),
                libraryAccess: { drills: false, videos: false }
              });
            }
          }

          if (inviteBoot.isSmartInviteLink && window.history && window.history.replaceState) {
            try {
              window.history.replaceState(
                window.history.state || {},
                document.title,
                window.location.pathname + (window.location.hash || '')
              );
            } catch { /* ignore restricted history API in sandboxed frames */ }
          }

          ctx.enterWorkspaceAsCoach({ email: finalEmail, displayName: (u && u.displayName) || nameVal || finalEmail.split('@')[0] }, false);
          if (pendingApprovalCreated) {
            ctx.showToast('Account created — awaiting Club Admin approval.');
          } else if (isRegister && validatedRegTeams.length > 0) {
            ctx.showToast('Registered & unlocked ' + validatedRegTeams.join(', ') + '!');
          } else {
            ctx.showToast(isRegister ? 'Account created & signed in!' : 'Signed in!');
          }
          return;
        } catch (err: any) {
          const errCode = String((err && err.code) || '');
          const canPreviewFallback =
            isHostedPreviewEnvironment() &&
            (errCode === 'auth/unauthorized-domain' ||
              errCode === 'auth/operation-not-allowed' ||
              errCode === 'auth/network-request-failed' ||
              errCode === 'auth/internal-error');
          if (!canPreviewFallback) {
            if (authStatusEl) {
              if (err && err.code === 'auth/email-already-in-use') {
                authStatusEl.textContent = 'An account already exists for ' + emailVal + '. Click "Already have an account? Sign In" below (or use Forgot Password) to sign in.';
              } else {
                authStatusEl.textContent = (err && err.message) ? err.message.replace(/^Firebase:\s*/i, '') : 'Authentication failed.';
              }
              if (typeof authStatusEl.scrollIntoView === 'function') {
                authStatusEl.scrollIntoView({ block: 'nearest' });
              }
            }
            return;
          }
        } finally {
          isAuthFormSubmitting = false;
        }
      }

      if (isHostedPreviewEnvironment()) {
        let pendingPreviewCreated = false;
        if (isRegister && (validatedRegTeams.length > 0 || hasValidAdminKey) && emailVal !== CLUB_ADMIN_EMAIL.toLowerCase()) {
          const seedPerms = ctx.computeUserPermissions(emailVal);
          const effRole = hasValidAdminKey ? 'Club Admin' : (requestedBootRole || seedPerms.role || 'Assistant Coach');
          pendingPreviewCreated = true;
          ctx.saveUserAccessProfile(emailVal, {
            name: nameVal || emailVal.split('@')[0],
            role: effRole,
            teams: [],
            requestedTeams: hasValidAdminKey ? ['ALL_TEAMS'] : validatedRegTeams,
            approvalStatus: 'pending',
            requestedAt: getLocalTodayIso(),
            libraryAccess: { drills: false, videos: false }
          });
        }
        ctx.enterWorkspaceAsCoach({ email: emailVal, displayName: nameVal || emailVal.split('@')[0] }, false);
        if (pendingPreviewCreated) ctx.showToast('Account created — awaiting Club Admin approval.');
      } else if (!auth && authStatusEl) {
        authStatusEl.style.color = '#b45309';
        authStatusEl.textContent = 'Sign-in service is still connecting or offline. Please retry or use App Preview.';
      }
    };
  }

  document.querySelectorAll('.nav-tab[data-tab]').forEach(btn => { (btn as HTMLElement).onclick = () => ctx.switchTab(btn.getAttribute('data-tab') || 'calendar'); });
  initMobileNavDrawer(tabKey => ctx.switchTab(tabKey));

  const handleTeamChange = (newTeam: string) => {
    if (newTeam && newTeam !== ctx.getActiveTeamName() && ctx.getUserTeams().includes(newTeam)) {
      ctx.loadTeamStateFromStorage(newTeam);
      if (ctx.getActiveTabKey() === 'profile' || ctx.getActiveTabKey() === 'settings') ctx.renderSettingsPanel();
      ctx.showToast('Switched active team to ' + newTeam);
    }
  };
  ['globalTopTeamSelect', 'desktopTopBarTeamSelect', 'sessionTeamSelect', 'gameTeamSelect'].forEach(selId => {
    const sel = document.getElementById(selId) as HTMLSelectElement | null;
    if (sel) sel.onchange = function() { handleTeamChange((this as HTMLSelectElement).value); };
  });
}
