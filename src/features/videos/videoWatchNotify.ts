import type { PublishNotificationInput } from '../../shared/contracts.ts';
import { getLocalTodayIso } from '../../shared/utils/text.ts';
import { normalizeVideoEngagementKey } from '../../core/engagementTracking.ts';
import { findPreviewedPlayerInRoster, getPreviewedPlayer } from '../../core/playerPreview.ts';
import { deterministicNotificationId } from '../governance/notificationFilter.ts';

export function notifyPlayerVideoWatched(params: {
  role: string;
  email: string;
  displayName: string;
  teamName: string;
  targetItem: Record<string, any> | null | undefined;
  method: 'auto' | 'manual';
  watchCount: number;
  rosterPlayers: Array<Record<string, any>>;
  userAccessRegistry?: Record<string, any>;
  publishActivityNotification?: (input: PublishNotificationInput) => void;
}): void {
  const {
    role,
    email,
    displayName,
    teamName,
    targetItem,
    method,
    rosterPlayers,
    userAccessRegistry,
    publishActivityNotification
  } = params;
  if (role !== 'Player' || typeof publishActivityNotification !== 'function' || !targetItem) return;

  const previewed = getPreviewedPlayer();
  let matchedPlayer: Record<string, any> | null = null;
  if (previewed) {
    matchedPlayer = findPreviewedPlayerInRoster(rosterPlayers).player;
  } else {
    const cleanEm = String(email || '').trim().toLowerCase();
    const list = Array.isArray(rosterPlayers) ? rosterPlayers : [];
    if (cleanEm) {
      matchedPlayer = list.find(p => p && String(p.email || '').trim().toLowerCase() === cleanEm) || null;
    }
    if (!matchedPlayer) {
      const regName = cleanEm && userAccessRegistry && userAccessRegistry[cleanEm]
        ? String(userAccessRegistry[cleanEm].name || '').trim().toLowerCase()
        : '';
      const dispLower = String(displayName || '').trim().toLowerCase();
      const candidates = Array.from(new Set([regName, dispLower].filter(Boolean)));
      for (const c of candidates) {
        matchedPlayer = list.find(p => p && String(p.name || '').trim().toLowerCase() === c) || null;
        if (matchedPlayer) break;
      }
    }
  }

  const playerName = String((previewed && previewed.name) || (matchedPlayer && matchedPlayer.name) || displayName || 'Player').trim();
  const playerId = String((previewed && previewed.id) || (matchedPlayer && matchedPlayer.id) || playerName).trim();
  const videoTitle = String(targetItem.title || 'Training Video').trim();
  const videoKey = normalizeVideoEngagementKey(targetItem) || videoTitle.toLowerCase();
  const todayIso = getLocalTodayIso();
  const verb = method === 'manual' ? 'marked video watched' : 'finished watching';
  const scopedTeam = String((previewed && previewed.teamName) || teamName || '').trim();
  if (!scopedTeam) return;
  const dedupeSeed = [previewed ? 'prev:' + playerName : email, videoKey, todayIso].join('|').toLowerCase();

  publishActivityNotification({
    kind: 'video_watched',
    teamName: scopedTeam,
    entityId: playerId,
    entityType: 'player',
    title: playerName + ' ' + verb + ': ' + videoTitle,
    eventDate: todayIso,
    targetRoles: ['Head Coach', 'Assistant Coach'],
    dedupeId: deterministicNotificationId('vid_watched', dedupeSeed)
  });
}
