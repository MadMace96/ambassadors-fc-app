import {
  applyPreviewTargetToAdminPrefs,
  getPreviewedPlayer,
  registerPlayerPreviewExitHandler,
  restoreAdminPrefsFromPlayerPreview,
  syncPlayerPreviewBannerUi
} from '../../core/playerPreview.ts';
import type { AdminViewModePrefs } from '../auth/permissions.ts';
import { formatPlayerShortName } from '../../shared/utils/text.ts';

export interface PlayerPreviewControllerDeps {
  getCurrentUser: () => Record<string, any> | null;
  getActiveTeamName: () => string;
  getRosterPlayers: () => Array<Record<string, any>>;
  getPlayerProfileReturnTab: () => string;
  getAdminViewModePrefs: () => AdminViewModePrefs;
  computeUserPermissions: (email: string, opts?: { skipAdminPreview?: boolean }) => any;
  saveAdminViewModePrefs: () => void;
  applyAccessControlUI: () => void;
  renderCalendar: () => void;
  renderDrillLibrary: () => void;
  renderVideoLibrary: () => void;
  renderRoster: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  renderSettingsPanel: () => void;
  refreshNotificationsBadge: () => void;
  switchTab?: (tabKey: string) => void;
  showToast: (msg: string) => void;
}

export function createPlayerPreviewController(deps: PlayerPreviewControllerDeps): {
  bindPreviewButton: (playerIdx: number) => void;
  enterPlayerPreview: (targetPlayer: Record<string, any>) => void;
  exitPlayerPreview: () => void;
} {
  const refreshAllViews = () => {
    deps.applyAccessControlUI();
    deps.renderCalendar();
    deps.renderDrillLibrary();
    deps.renderVideoLibrary();
    deps.renderRoster();
    deps.renderGameRoster();
    deps.renderGamePitch();
    deps.renderSettingsPanel();
    deps.refreshNotificationsBadge();
  };

  const closeProfileModal = () => {
    const playerAttModal = document.getElementById('playerAttendanceModal');
    if (playerAttModal) playerAttModal.classList.remove('open', 'active');
  };

  const exitPlayerPreview = () => {
    const prev = restoreAdminPrefsFromPlayerPreview(deps.getAdminViewModePrefs());
    deps.saveAdminViewModePrefs();
    closeProfileModal();
    refreshAllViews();
    deps.switchTab?.((prev && prev.prevTab) || 'roster');
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    deps.showToast('Exited Player View — back to Club Admin.');
  };

  const enterPlayerPreview = (targetPlayer: Record<string, any>) => {
    if (!targetPlayer) return;
    registerPlayerPreviewExitHandler(exitPlayerPreview);
    const target = applyPreviewTargetToAdminPrefs(
      deps.getAdminViewModePrefs(),
      targetPlayer,
      deps.getActiveTeamName() || '',
      deps.getPlayerProfileReturnTab() || 'roster'
    );
    deps.saveAdminViewModePrefs();
    closeProfileModal();
    refreshAllViews();
    syncPlayerPreviewBannerUi(exitPlayerPreview);
    deps.switchTab?.('profile');
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    deps.showToast('Testing as ' + target.name + ' (Player View).');
  };

  const bindPreviewButton = (playerIdx: number) => {
    const previewBtn = document.getElementById('previewAsPlayerBtn') as HTMLButtonElement | null;
    if (!previewBtn) return;
    const u = deps.getCurrentUser();
    const email = String((u && u.email) || '').trim().toLowerCase();
    const basePerms = email ? deps.computeUserPermissions(email, { skipAdminPreview: true }) : null;
    const targetPlayer = deps.getRosterPlayers()[playerIdx];
    const canPreview = Boolean(basePerms && basePerms.isAdmin && !getPreviewedPlayer() && targetPlayer);
    previewBtn.style.display = canPreview ? 'inline-flex' : 'none';
    if (canPreview && targetPlayer) {
      const shortLbl = formatPlayerShortName(targetPlayer.name || 'Player');
      previewBtn.textContent = 'Preview as ' + (shortLbl.split(' ')[0] || 'Player');
      previewBtn.onclick = () => enterPlayerPreview(targetPlayer);
    }
  };

  registerPlayerPreviewExitHandler(exitPlayerPreview);
  if (getPreviewedPlayer()) syncPlayerPreviewBannerUi(exitPlayerPreview);

  return { bindPreviewButton, enterPlayerPreview, exitPlayerPreview };
}
