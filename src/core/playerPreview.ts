import type { AdminPreviewRole, AdminViewModePrefs } from '../features/auth/permissions.ts';
import { escapeHtml } from '../shared/utils/text.ts';

export interface PreviewedPlayerTarget {
  id?: string;
  name: string;
  email?: string;
  teamName: string;
  prevTab?: string;
  prevPreviewRole?: AdminPreviewRole;
  prevAdminModeEnabled?: boolean;
  prevCoachTeams?: string[] | null;
}

const STORAGE_KEY = 'afc_club_admin_player_preview';
let cachedTarget: PreviewedPlayerTarget | null | undefined;
let activeExitHandler: (() => void) | null = null;

function readStoredTarget(): PreviewedPlayerTarget | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && String(parsed.name || '').trim()) {
      return parsed as PreviewedPlayerTarget;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function getPreviewedPlayer(): PreviewedPlayerTarget | null {
  if (cachedTarget === undefined) {
    cachedTarget = typeof sessionStorage !== 'undefined' ? readStoredTarget() : null;
  }
  return cachedTarget;
}

export function setPreviewedPlayer(target: PreviewedPlayerTarget | null): void {
  cachedTarget = target;
  try {
    if (target) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(target));
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function clearPreviewedPlayer(): void {
  setPreviewedPlayer(null);
  removePlayerPreviewBanner();
}

export function findPreviewedPlayerInRoster<T extends Record<string, any>>(
  rosterPlayers: T[] | null | undefined
): { player: T | null; index: number } {
  const target = getPreviewedPlayer();
  const list = Array.isArray(rosterPlayers) ? rosterPlayers : [];
  if (!target || list.length === 0) return { player: null, index: -1 };

  const tid = String(target.id || '').trim();
  if (tid) {
    const idx = list.findIndex(p => p && String(p.id || '').trim() === tid);
    if (idx >= 0) return { player: list[idx], index: idx };
  }
  const tEmail = String(target.email || '').trim().toLowerCase();
  if (tEmail) {
    const idx = list.findIndex(p => p && String(p.email || '').trim().toLowerCase() === tEmail);
    if (idx >= 0) return { player: list[idx], index: idx };
  }
  const tName = String(target.name || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (tName) {
    const idx = list.findIndex(p => p && String(p.name || '').replace(/\s+/g, ' ').trim().toLowerCase() === tName);
    if (idx >= 0) return { player: list[idx], index: idx };
  }
  return { player: null, index: -1 };
}

export function applyPreviewTargetToAdminPrefs(
  prefs: AdminViewModePrefs,
  player: Record<string, any>,
  teamName: string,
  prevTab = 'roster'
): PreviewedPlayerTarget {
  const target: PreviewedPlayerTarget = {
    id: player.id ? String(player.id) : '',
    name: String(player.name || 'Player').trim(),
    email: String(player.email || '').trim().toLowerCase(),
    teamName: String(teamName || '').trim(),
    prevTab,
    prevPreviewRole: prefs.previewRole || 'Club Admin',
    prevAdminModeEnabled: prefs.adminModeEnabled !== false,
    prevCoachTeams: Array.isArray(prefs.coachTeams) ? [...prefs.coachTeams] : null
  };
  setPreviewedPlayer(target);
  prefs.previewRole = 'Player';
  prefs.adminModeEnabled = false;
  prefs.coachTeams = target.teamName ? [target.teamName] : null;
  return target;
}

export function restoreAdminPrefsFromPlayerPreview(prefs: AdminViewModePrefs): PreviewedPlayerTarget | null {
  const prev = getPreviewedPlayer();
  clearPreviewedPlayer();
  prefs.previewRole = 'Club Admin';
  prefs.adminModeEnabled = true;
  prefs.coachTeams = prev && Array.isArray(prev.prevCoachTeams) ? [...prev.prevCoachTeams] : null;
  return prev;
}

export function removePlayerPreviewBanner(): void {
  const existing = document.getElementById('clubAdminPlayerPreviewBanner');
  if (existing && existing.isConnected) existing.remove();
  document.body.classList.remove('is-previewing-player');
}

export function registerPlayerPreviewExitHandler(handler: () => void): void {
  activeExitHandler = handler;
}

export function syncPlayerPreviewBannerUi(onExit?: () => void): void {
  if (typeof onExit === 'function') activeExitHandler = onExit;
  const target = getPreviewedPlayer();
  if (!target) {
    removePlayerPreviewBanner();
    return;
  }

  let banner = document.getElementById('clubAdminPlayerPreviewBanner');
  const host = document.querySelector<HTMLElement>('.top-bar') || document.body;
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'clubAdminPlayerPreviewBanner';
    banner.className = 'player-preview-banner';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
  }
  if (banner.parentElement !== host || (host !== document.body && host.firstElementChild !== banner)) {
    host.insertBefore(banner, host.firstChild);
  }
  document.body.classList.add('is-previewing-player');

  const teamSuffix = target.teamName
    ? ' <span class="player-preview-banner-team">(' + escapeHtml(target.teamName) + ')</span>'
    : '';
  banner.innerHTML =
    '<div class="player-preview-banner-inner">' +
      '<div class="player-preview-banner-copy">' +
        '<span class="player-preview-banner-dot" aria-hidden="true"></span>' +
        '<span class="player-preview-banner-text">Testing as <strong>' + escapeHtml(target.name) + '</strong>' +
          teamSuffix +
          '<span class="player-preview-banner-suffix"> &bull; Player View</span>' +
        '</span>' +
      '</div>' +
      '<button type="button" id="exitPlayerPreviewBtn" class="btn btn-sm player-preview-exit-btn">Exit Player View</button>' +
    '</div>';

  const exitBtn = banner.querySelector('#exitPlayerPreviewBtn') as HTMLButtonElement | null;
  if (exitBtn) {
    exitBtn.onclick = () => {
      if (typeof activeExitHandler === 'function') activeExitHandler();
    };
  }
}
