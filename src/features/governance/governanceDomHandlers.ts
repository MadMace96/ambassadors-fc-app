import { APP_VERSION, DEFAULT_CLUB_BRANDING } from '../../shared/constants.ts';
import { escapeHtml, getLocalTodayIso, shadeHexColor } from '../../shared/utils/index.ts';

export interface GovernanceDomContext {
  getIsClubAdmin: () => boolean;
  getClubTeamsRegistry: () => any[];
  getVersionHistoryLog: () => any[];
  getDocCurriculumThemes: () => Record<string, any>;
  getClubBranding: () => any;
  setClubBranding: (branding: any) => void;
  buildFullClubBackupPayload: () => any;
  restoreFullClubBackupPayload: (backupObj: any) => Promise<void>;
  openCustomConfirmModal: (opts: any) => void;
  openCustomPromptModal: (title: string, msg: string, initialVal: string, onSubmit: (val: string) => void) => void;
  redeemTeamCodeForCurrentUser: (rawCode: string) => any;
  persistCurrentTeamState: (opts?: any) => void;
  applyAccessControlUI: () => void;
  loadTeamStateFromStorage: (teamName: string) => void;
  renderSettingsPanel: () => void;
  renderDocGovernanceSettings: () => void;
  renderCalendar: () => void;
  renderSessionDocThemeBanner: () => void;
  applyClubBrandingTheme: () => void;
  saveGovernanceLocalStores: () => void;
  showToast: (msg: string) => void;
}

export function initGovernanceDomHandlers(ctx: GovernanceDomContext): void {
  const exportBackupBtn = document.getElementById('exportFullClubBackupBtn');
  const triggerRestoreBtn = document.getElementById('triggerRestoreClubBackupBtn');
  const restoreBackupInput = document.getElementById('restoreClubBackupInput') as HTMLInputElement | null;

  if (exportBackupBtn) {
    exportBackupBtn.onclick = () => {
      if (!ctx.getIsClubAdmin()) return ctx.showToast('Only Club Admins can export backups.');
      const payload = ctx.buildFullClubBackupPayload();
      const jsonStr = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'afc-club-backup-' + getLocalTodayIso() + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      ctx.showToast('Downloaded full club backup (.json)!');
    };
  }

  if (triggerRestoreBtn && restoreBackupInput) {
    triggerRestoreBtn.onclick = () => {
      if (!ctx.getIsClubAdmin()) return ctx.showToast('Only Club Admins can restore backups.');
      restoreBackupInput.value = '';
      restoreBackupInput.click();
    };
    restoreBackupInput.onchange = function() {
      const file = (this as HTMLInputElement).files && (this as HTMLInputElement).files![0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ''));
          if (!parsed || typeof parsed !== 'object' || (!parsed.teamSnapshots && !parsed.clubTeamsRegistry)) {
            ctx.showToast('This file does not look like a valid Ambassadors FC club backup.');
            return;
          }
          const snapObj = parsed.teamSnapshots && typeof parsed.teamSnapshots === 'object' ? parsed.teamSnapshots : {};
          const teamNames = Object.keys(snapObj);
          let totalPlayers = 0;
          let totalSessions = 0;
          let totalGames = 0;
          teamNames.forEach(tn => {
            const s = snapObj[tn] || {};
            totalPlayers += Array.isArray(s.roster) ? s.roster.length : 0;
            totalSessions += Array.isArray(s.sessions) ? s.sessions.length : 0;
            totalGames += Array.isArray(s.games) ? s.games.length : 0;
          });
          ctx.openCustomConfirmModal({
            title: 'Confirm Full Club Backup Restore',
            message: 'Restoring this backup will overwrite matching local & cloud team records with the snapshot below. Do you want to proceed?',
            detailsHtml:
              '<div><strong>Backup File:</strong> ' + escapeHtml(file.name) + '</div>' +
              '<div><strong>Exported:</strong> ' + escapeHtml((parsed.exportedAt || '').slice(0, 19).replace('T', ' ')) + (parsed.appVersion ? ' (v' + escapeHtml(parsed.appVersion) + ')' : '') + '</div>' +
              '<div><strong>Teams in Snapshot:</strong> ' + teamNames.length + ' (' + escapeHtml(teamNames.join(', ') || 'None') + ')</div>' +
              '<div><strong>Contents:</strong> ' + totalPlayers + ' players, ' + totalSessions + ' saved sessions, ' + totalGames + ' games</div>',
            confirmLabel: 'Restore Backup Now',
            confirmBtnClass: 'btn btn-primary btn-sm',
            cancelLabel: 'Cancel',
            onConfirm: () => {
              ctx.restoreFullClubBackupPayload(parsed);
            }
          });
        } catch (err) {
          ctx.showToast('Could not read JSON backup file.');
        }
      };
      reader.readAsText(file);
    };
  }

  const joinTeamBtn = document.getElementById('joinTeamWithCodeBtn');
  if (joinTeamBtn) {
    joinTeamBtn.onclick = () => {
      ctx.openCustomPromptModal('Join Team with Code', 'Enter Team Join Code(s) (e.g. AFC-1112 or AFC-1112, AFC-0910):', '', (code) => {
        const res = ctx.redeemTeamCodeForCurrentUser(code);
        if (!res.ok) ctx.showToast(res.msg);
        else ctx.showToast(res.pendingApproval ? 'Request submitted — awaiting Club Admin approval.' : ('Joined ' + res.teams.join(', ') + '!'));
      });
    };
  }

  const createTeamBtn = document.getElementById('createNewTeamFromSettingsBtn');
  if (createTeamBtn) {
    createTeamBtn.onclick = () => {
      if (!ctx.getIsClubAdmin()) return ctx.showToast('Only Club Admins can create new teams.');
      ctx.openCustomPromptModal('Create New Team Workspace', 'Enter new team name (e.g. 13/14 AFC Boys):', '', (name) => {
        const clean = (name || '').trim();
        if (!clean) return;
        const teams = ctx.getClubTeamsRegistry();
        if (teams.some(t => String(t?.name || '').trim().toLowerCase() === clean.toLowerCase())) {
          ctx.showToast('A team named "' + clean + '" already exists.');
          return;
        }
        const nowTs = Date.now();
        const code = 'AFC-' + Math.floor(1000 + Math.random() * 9000);
        const newSlug = clean
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '');
        teams.push({ name: clean, code, ageGroup: 'Youth', gender: 'Coed', codeUpdatedAt: nowTs, updatedAt: nowTs });
        try {
          localStorage.setItem(
            'afc_team_state_' + clean,
            JSON.stringify({
              teamName: clean,
              teamSlug: newSlug,
              sessions: [],
              games: [],
              roster: [],
              gameRoster: [],
              deletedSessionIds: {},
              deletedGameIds: {},
              deletedPlayerIds: {},
              updatedAt: nowTs
            })
          );
          if (newSlug) localStorage.setItem('afc_roster_backup_' + newSlug, '[]');
        } catch {
          /* ignore */
        }
        ctx.persistCurrentTeamState({ immediate: true });
        ctx.applyAccessControlUI();
        ctx.loadTeamStateFromStorage(clean);
        ctx.renderSettingsPanel();
        ctx.showToast('Created ' + clean + ' with a clean roster!');
      });
    };
  }

  const addVerNoteBtn = document.getElementById('addVersionNoteBtn');
  const verNoteInput = document.getElementById('adminVersionNoteInput') as HTMLInputElement | null;
  if (addVerNoteBtn && verNoteInput) {
    addVerNoteBtn.onclick = () => {
      if (!ctx.getIsClubAdmin()) return;
      const note = verNoteInput.value.trim();
      if (!note) return;
      const log = ctx.getVersionHistoryLog();
      log.unshift({ version: APP_VERSION, date: getLocalTodayIso(), note });
      try { localStorage.setItem('afc_admin_version_log', JSON.stringify(log)); } catch { /* ignore storage quota errors */ }
      verNoteInput.value = '';
      ctx.renderSettingsPanel();
      ctx.showToast('Version checkpoint logged!');
    };
  }

  const saveDocThemeBtn = document.getElementById('saveDocThemeBtn');
  if (saveDocThemeBtn) {
    saveDocThemeBtn.onclick = () => {
      if (!ctx.getIsClubAdmin()) return ctx.showToast('Club Admin access required.');
      const monthVal = ((document.getElementById('docThemeMonthInput') as HTMLInputElement | null)?.value || '').trim();
      const titleVal = ((document.getElementById('docThemeTitleInput') as HTMLInputElement | null)?.value || '').trim();
      const kwRaw = ((document.getElementById('docThemeKeywordsInput') as HTMLInputElement | null)?.value || '').trim();
      const guideVal = ((document.getElementById('docThemeGuidanceInput') as HTMLTextAreaElement | null)?.value || '').trim();
      if (!monthVal || !titleVal) return ctx.showToast('Select a month and enter a DOC Theme Title.');
      const keywords = kwRaw.split(',').map(k => k.trim().toLowerCase()).filter(Boolean);
      ctx.getDocCurriculumThemes()[monthVal] = {
        month: monthVal,
        title: titleVal,
        keywords,
        guidance: guideVal,
        updatedAt: Date.now()
      };
      const compSelEl = document.getElementById('complianceMonthSelect') as HTMLSelectElement | null;
      if (compSelEl) compSelEl.value = monthVal;
      ctx.saveGovernanceLocalStores();
      ctx.persistCurrentTeamState();
      ctx.renderDocGovernanceSettings();
      ctx.renderCalendar();
      ctx.renderSessionDocThemeBanner();
      ctx.showToast('Saved DOC Monthly Theme for ' + monthVal + '!');
    };
  }

  const compMonthSelEl = document.getElementById('complianceMonthSelect');
  if (compMonthSelEl) {
    (compMonthSelEl as HTMLSelectElement).onchange = ctx.renderDocGovernanceSettings;
  }

  const saveBrandingBtn = document.getElementById('saveClubBrandingBtn');
  if (saveBrandingBtn) {
    saveBrandingBtn.onclick = () => {
      if (!ctx.getIsClubAdmin()) return ctx.showToast('Club Admin access required.');
      const nameVal = ((document.getElementById('brandingClubNameInput') as HTMLInputElement | null)?.value || '').trim() || 'Ambassadors FC';
      const crestVal = ((document.getElementById('brandingCrestUrlInput') as HTMLInputElement | null)?.value || '').trim() || 'Logo-ambassadors.png';
      const primVal = ((document.getElementById('brandingPrimaryColorInput') as HTMLInputElement | null)?.value || '#0A2647').trim();
      const accVal = ((document.getElementById('brandingAccentColorInput') as HTMLInputElement | null)?.value || '#059669').trim();
      const mottoVal = ((document.getElementById('brandingPrintMottoInput') as HTMLInputElement | null)?.value || '').trim();
      ctx.setClubBranding({
        clubName: nameVal,
        crestUrl: crestVal,
        primaryColor: primVal,
        primaryMidColor: shadeHexColor(primVal, 0.22),
        accentColor: accVal,
        accentDarkColor: shadeHexColor(accVal, -0.2),
        printHeaderMotto: mottoVal || DEFAULT_CLUB_BRANDING.printHeaderMotto,
        printMotto: mottoVal || DEFAULT_CLUB_BRANDING.printHeaderMotto,
        updatedAt: Date.now()
      });
      ctx.applyClubBrandingTheme();
      ctx.saveGovernanceLocalStores();
      ctx.persistCurrentTeamState();
      ctx.renderDocGovernanceSettings();
      ctx.showToast('Saved & applied ' + nameVal + ' branding theme!');
    };
  }

  const resetBrandingBtn = document.getElementById('resetClubBrandingBtn');
  if (resetBrandingBtn) {
    resetBrandingBtn.onclick = () => {
      if (!ctx.getIsClubAdmin()) return ctx.showToast('Club Admin access required.');
      ctx.setClubBranding(Object.assign({}, DEFAULT_CLUB_BRANDING, { updatedAt: Date.now() }));
      ctx.applyClubBrandingTheme();
      ctx.saveGovernanceLocalStores();
      ctx.persistCurrentTeamState();
      ctx.renderDocGovernanceSettings();
      ctx.showToast('Reset branding back to Ambassadors FC default.');
    };
  }

  const compressCrestImageFile = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read selected image.'));
      reader.onload = () => {
        const srcUrl = String(reader.result || '');
        if (!srcUrl) return reject(new Error('Empty image file.'));
        const img = new Image();
        img.onerror = () => reject(new Error('Selected file is not a supported image.'));
        img.onload = () => {
          const maxDim = 220;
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
          let out = canvas.toDataURL('image/png');
          if (out.length > 110000) {
            const webpOut = canvas.toDataURL('image/webp', 0.86);
            out = webpOut.startsWith('data:image/webp') && webpOut.length < out.length ? webpOut : canvas.toDataURL('image/jpeg', 0.85);
          }
          resolve(out);
        };
        img.src = srcUrl;
      };
      reader.readAsDataURL(file);
    });

  const uploadCrestBtn = document.getElementById('uploadBrandingCrestBtn');
  const crestFileInput = document.getElementById('brandingCrestFileInput') as HTMLInputElement | null;
  const clearCrestBtn = document.getElementById('clearBrandingCrestBtn');

  if (uploadCrestBtn && crestFileInput) {
    uploadCrestBtn.onclick = () => {
      if (!ctx.getIsClubAdmin()) return ctx.showToast('Club Admin access required.');
      crestFileInput.value = '';
      crestFileInput.click();
    };
    crestFileInput.onchange = async function () {
      const file = (this as HTMLInputElement).files && (this as HTMLInputElement).files![0];
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        ctx.showToast('Please select an image file (PNG, JPG, WebP, or SVG).');
        return;
      }
      try {
        const compressedUrl = await compressCrestImageFile(file);
        const hiddenUrlEl = document.getElementById('brandingCrestUrlInput') as HTMLInputElement | null;
        if (hiddenUrlEl) hiddenUrlEl.value = compressedUrl;
        const currBrand = Object.assign({}, DEFAULT_CLUB_BRANDING, ctx.getClubBranding() || {});
        ctx.setClubBranding(
          Object.assign(currBrand, {
            crestUrl: compressedUrl,
            updatedAt: Date.now()
          })
        );
        ctx.applyClubBrandingTheme();
        ctx.saveGovernanceLocalStores();
        ctx.persistCurrentTeamState();
        ctx.renderDocGovernanceSettings();
        ctx.showToast('Uploaded custom club crest!');
      } catch (err: any) {
        ctx.showToast((err && err.message) || 'Could not process selected image.');
      }
    };
  }

  if (clearCrestBtn) {
    clearCrestBtn.onclick = () => {
      if (!ctx.getIsClubAdmin()) return ctx.showToast('Club Admin access required.');
      const hiddenUrlEl = document.getElementById('brandingCrestUrlInput') as HTMLInputElement | null;
      if (hiddenUrlEl) hiddenUrlEl.value = 'Logo-ambassadors.png';
      const currBrand = Object.assign({}, DEFAULT_CLUB_BRANDING, ctx.getClubBranding() || {});
      ctx.setClubBranding(
        Object.assign(currBrand, {
          crestUrl: 'Logo-ambassadors.png',
          updatedAt: Date.now()
        })
      );
      ctx.applyClubBrandingTheme();
      ctx.saveGovernanceLocalStores();
      ctx.persistCurrentTeamState();
      ctx.renderDocGovernanceSettings();
      ctx.showToast('Restored default Ambassadors FC crest.');
    };
  }
}
