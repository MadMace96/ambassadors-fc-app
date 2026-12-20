import type { PlayerRecord, PublishNotificationInput, TeamFilmLinkRecord } from '../../shared/contracts.ts';

export const TEAM_FILM_CATEGORIES = ['Team Film', 'Match Review', 'Personal Review'];

export interface TeamFilmLibraryContext {
  activeTeamName: string;
  userTeams: string[];
  currentUser: Record<string, any> | null;
  currentUserRole: string;
  rosterPlayers: PlayerRecord[];
  teamFilmLinks: TeamFilmLinkRecord[];
  deletedTeamFilmIds: Record<string, number>;
  userAccessRegistry?: Record<string, any>;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
  onSelectTeam: (teamName: string) => void;
  onMoveLinkToTeam?: (link: TeamFilmLinkRecord, targetTeamName: string, fromTeamName: string) => Promise<void> | void;
  onPersistTeamState: () => Promise<void> | void;
  onRefreshFilmTab: () => void;
  openVideoItemInModal: (item: Record<string, any>) => void;
  openCustomConfirmModal: (opts: {
    title?: string;
    message?: string;
    confirmBtnClass?: string;
    confirmLabel?: string;
    onConfirm?: () => void;
  }) => void;
  copyTextToClipboard: (text: string) => void;
  showToast: (msg: string, opts?: { kind?: 'error' | 'warning' | 'info' }) => void;
}

export function normalizeTeamFilmCategory(raw?: string): string {
  const clean = String(raw || '').trim();
  const lower = clean.toLowerCase();
  if (!lower || lower === 'team film' || lower === 'training clip') return 'Team Film';
  if (lower === 'match review' || lower === 'match film') return 'Match Review';
  if (lower === 'personal review' || lower === '1-on-1 feedback') return 'Personal Review';
  return clean;
}

export function scopeTeamFilmLinks(links: TeamFilmLinkRecord[] | null | undefined, activeTeamName: string): TeamFilmLinkRecord[] {
  const arr = Array.isArray(links) ? links : [];
  const teamNorm = String(activeTeamName || '').trim().toLowerCase();
  if (!teamNorm) return arr;
  return arr.filter(link => {
    if (!link) return false;
    const linkTeamNorm = String(link.teamName || '').trim().toLowerCase();
    return !linkTeamNorm || linkTeamNorm === teamNorm;
  });
}

export function resolveMatchedRosterName(currentUser: Record<string, any> | null, rosterPlayers: PlayerRecord[]): string {
  if (!currentUser || !Array.isArray(rosterPlayers)) return '';
  const email = String(currentUser.email || '').trim().toLowerCase();
  const display = String(currentUser.displayName || '').trim().toLowerCase();
  if (email) {
    const byEmail = rosterPlayers.find(p => String(p?.email || '').trim().toLowerCase() === email);
    if (byEmail?.name) return String(byEmail.name).trim();
  }
  if (display) {
    const byName = rosterPlayers.find(p => String(p?.name || '').trim().toLowerCase() === display);
    if (byName?.name) return String(byName.name).trim();
  }
  return '';
}
