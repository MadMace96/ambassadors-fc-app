import type { ClubActivityNotification, PublishNotificationInput } from '../../shared/contracts.ts';
import { getLocalTodayIso } from '../../shared/utils/text.ts';
import { getPreviewedPlayer } from '../../core/playerPreview.ts';

export interface UserNotificationsReadState {
  readIds: Record<string, number>;
  readAllBeforeTs: number;
  deletedIds: Record<string, number>;
}

export function getNotificationsReadStorageKey(email: string): string {
  const clean = String(email || 'guest').trim().toLowerCase() || 'guest';
  return 'afc_notifications_read_' + clean;
}

export function loadReadNotificationsState(email: string): UserNotificationsReadState {
  try {
    const raw = JSON.parse(localStorage.getItem(getNotificationsReadStorageKey(email)) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        readIds: raw.readIds && typeof raw.readIds === 'object' ? raw.readIds : {},
        readAllBeforeTs: Number(raw.readAllBeforeTs || 0),
        deletedIds: raw.deletedIds && typeof raw.deletedIds === 'object' ? raw.deletedIds : {}
      };
    }
  } catch { /* ignore */ }
  return { readIds: {}, readAllBeforeTs: 0, deletedIds: {} };
}

export function saveReadNotificationsState(email: string, stateObj: UserNotificationsReadState): void {
  try { localStorage.setItem(getNotificationsReadStorageKey(email), JSON.stringify(stateObj)); } catch { /* ignore */ }
}

export function isNotificationDeleted(notif: ClubActivityNotification, userEmail: string, readState?: UserNotificationsReadState): boolean {
  if (!notif || !notif.id) return false;
  const rs = readState || loadReadNotificationsState(String(userEmail || '').trim().toLowerCase());
  return Boolean(rs.deletedIds && rs.deletedIds[notif.id]);
}

export function isNotificationUnread(notif: ClubActivityNotification, userEmail: string, readState?: UserNotificationsReadState): boolean {
  const rs = readState || loadReadNotificationsState(String(userEmail || '').trim().toLowerCase());
  if (rs.deletedIds && rs.deletedIds[notif.id]) return false;
  if (rs.readIds && rs.readIds[notif.id]) return false;
  if (rs.readAllBeforeTs > 0 && Number(notif.createdAt || 0) <= rs.readAllBeforeTs) return false;
  return true;
}

export function markNotificationReadForUser(email: string, notificationId: string): void {
  if (!notificationId) return;
  const rs = loadReadNotificationsState(email);
  rs.readIds[notificationId] = Date.now();
  saveReadNotificationsState(email, rs);
}

export function markAllRelevantNotificationsReadForUser(email: string, notifications: ClubActivityNotification[]): void {
  const rs = loadReadNotificationsState(email);
  const nowTs = Date.now();
  notifications.forEach(n => { if (n && n.id) rs.readIds[n.id] = nowTs; });
  rs.readAllBeforeTs = Math.max(rs.readAllBeforeTs || 0, nowTs);
  saveReadNotificationsState(email, rs);
}

export function deleteNotificationsForUser(email: string, notificationIds: string[]): void {
  if (!Array.isArray(notificationIds) || notificationIds.length === 0) return;
  const rs = loadReadNotificationsState(email);
  const nowTs = Date.now();
  notificationIds.forEach(id => { if (id) { rs.deletedIds[id] = nowTs; rs.readIds[id] = nowTs; } });
  saveReadNotificationsState(email, rs);
}

export interface NotificationRecipientContext {
  userTeams: string[];
  isClubAdmin: boolean;
  userRole?: string;
  userEmail?: string;
  userLibraryAccess?: { drills?: boolean; videos?: boolean } | null;
  playerNames?: string[];
}

export function resolveCurrentUserPlayerNames(
  currentUser: Record<string, any> | null | undefined,
  userAccessRegistry: Record<string, any> | null | undefined,
  rosterPlayers: Array<Record<string, any>> | null | undefined
): string[] {
  const previewed = getPreviewedPlayer();
  if (previewed && previewed.name) return [previewed.name];
  const email = String((currentUser && currentUser.email) || '').trim().toLowerCase();
  const displayName = String((currentUser && currentUser.displayName) || '').trim();
  const regProf = email && userAccessRegistry ? userAccessRegistry[email] : null;
  const regName = String((regProf && regProf.name) || '').trim();
  const names = new Set<string>();
  if (displayName) names.add(displayName);
  if (regName) names.add(regName);
  (Array.isArray(rosterPlayers) ? rosterPlayers : []).forEach(p => {
    if (!p) return;
    const pEmail = String(p.email || '').trim().toLowerCase();
    const pName = String(p.name || '').trim();
    if (!pName) return;
    if (email && pEmail && pEmail === email) names.add(pName);
  });
  return Array.from(names);
}

export function resolvePlayerTargetRecipients(
  player: Record<string, any> | null | undefined,
  userAccessRegistry?: Record<string, any> | null
): { targetEmails: string[]; targetPlayerId: string; targetPlayerName: string } {
  const targetPlayerName = String((player && player.name) || '').trim();
  const targetPlayerId = String((player && (player.id || player.name)) || '').trim();
  const emails = new Set<string>();
  const directEmail = String((player && player.email) || '').trim().toLowerCase();
  if (directEmail) emails.add(directEmail);

  if (targetPlayerName && userAccessRegistry && typeof userAccessRegistry === 'object') {
    const lowerName = targetPlayerName.toLowerCase();
    Object.entries(userAccessRegistry).forEach(([key, prof]) => {
      if (!prof || typeof prof !== 'object') return;
      const profName = String(prof.name || '').trim().toLowerCase();
      if (profName && profName === lowerName) {
        const em = String(prof.email || key || '').trim().toLowerCase();
        if (em.includes('@')) emails.add(em);
      }
    });
  }
  return { targetEmails: Array.from(emails), targetPlayerId, targetPlayerName };
}

export function buildClubNotificationRecord(
  input: PublishNotificationInput,
  currentUser: Record<string, any> | null | undefined
): ClubActivityNotification {
  const actorEmail = String((currentUser && currentUser.email) || '').trim().toLowerCase();
  const actorName = String((currentUser && currentUser.displayName) || (actorEmail ? actorEmail.split('@')[0] : 'Coaching Staff')).trim();
  const nowTs = Date.now();
  const dedupe = input.dedupeId ? String(input.dedupeId).trim() : '';
  return {
    id: dedupe || 'notif_' + nowTs + '_' + Math.random().toString(36).slice(2, 7),
    kind: input.kind,
    teamName: String(input.teamName || '').trim(),
    entityId: String(input.entityId || ''),
    entityType: input.entityType,
    title: String(input.title || 'Team Update').trim(),
    eventDate: String(input.eventDate || ''),
    eventTime: input.eventTime ? String(input.eventTime).trim() : '',
    location: input.location ? String(input.location).trim() : '',
    actorName,
    actorEmail,
    ...(Array.isArray(input.targetRoles) && input.targetRoles.length > 0 ? { targetRoles: input.targetRoles } : {}),
    ...(Array.isArray(input.targetEmails) && input.targetEmails.length > 0 ? { targetEmails: input.targetEmails } : {}),
    ...(input.targetPlayerId ? { targetPlayerId: input.targetPlayerId } : {}),
    ...(input.targetPlayerName ? { targetPlayerName: input.targetPlayerName } : {}),
    ...(input.requiredLibraryAccess ? { requiredLibraryAccess: input.requiredLibraryAccess } : {}),
    createdAt: nowTs
  };
}

export function notifyTargetedPlayer(
  publishFn: ((input: PublishNotificationInput) => void) | undefined,
  opts: {
    kind: 'player_review_added' | 'player_film_posted';
    entityType: 'player' | 'player_film';
    entityId: string;
    title: string;
    teamName: string;
    player: Record<string, any> | null | undefined;
    userAccessRegistry?: Record<string, any> | null;
    requiredLibraryAccess?: 'videos' | 'drills';
    eventDate?: string;
  }
): void {
  if (typeof publishFn !== 'function' || !opts.player) return;
  const targets = resolvePlayerTargetRecipients(opts.player, opts.userAccessRegistry);
  publishFn({
    kind: opts.kind,
    teamName: opts.teamName || '',
    entityId: opts.entityId,
    entityType: opts.entityType,
    title: opts.title,
    eventDate: opts.eventDate || getLocalTodayIso(),
    targetRoles: ['Player'],
    targetEmails: targets.targetEmails,
    targetPlayerId: targets.targetPlayerId,
    targetPlayerName: targets.targetPlayerName,
    ...(opts.requiredLibraryAccess ? { requiredLibraryAccess: opts.requiredLibraryAccess } : {})
  });
}

export function doesNotificationMatchRecipient(
  notif: ClubActivityNotification,
  recipient: NotificationRecipientContext
): boolean {
  if (!notif || !notif.id) return false;
  const allowedTeams = new Set(
    (Array.isArray(recipient.userTeams) ? recipient.userTeams : [])
      .map(t => String(t || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const teamNameLower = String(notif.teamName || '').trim().toLowerCase();
  const teamOk = recipient.isClubAdmin || !teamNameLower || allowedTeams.has(teamNameLower);
  if (!teamOk) return false;

  const effectiveRole = String(recipient.userRole || (recipient.isClubAdmin ? 'Club Admin' : '')).trim();
  if (Array.isArray(notif.targetRoles) && notif.targetRoles.length > 0 && effectiveRole) {
    if (!notif.targetRoles.includes(effectiveRole) && !(recipient.isClubAdmin && notif.targetRoles.includes('Club Admin'))) {
      return false;
    }
  }

  if (notif.requiredLibraryAccess && !recipient.isClubAdmin && recipient.userLibraryAccess) {
    if (notif.requiredLibraryAccess === 'videos' && !recipient.userLibraryAccess.videos) return false;
    if (notif.requiredLibraryAccess === 'drills' && !recipient.userLibraryAccess.drills) return false;
  }

  const targetEmails = Array.isArray(notif.targetEmails)
    ? notif.targetEmails.map(e => String(e || '').trim().toLowerCase()).filter(Boolean)
    : [];
  const targetPlayerName = String(notif.targetPlayerName || '').trim().toLowerCase();
  if (targetEmails.length > 0 || Boolean(targetPlayerName)) {
    const cleanUserEmail = String(recipient.userEmail || '').trim().toLowerCase();
    const matchedNames = new Set(
      (Array.isArray(recipient.playerNames) ? recipient.playerNames : [])
        .map(n => String(n || '').trim().toLowerCase())
        .filter(Boolean)
    );
    const emailMatch = Boolean(cleanUserEmail && targetEmails.includes(cleanUserEmail));
    const nameMatch = Boolean(targetPlayerName && matchedNames.has(targetPlayerName));
    if (!emailMatch && !nameMatch) return false;
  }
  return true;
}

export function deterministicNotificationId(prefix: string, seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return prefix + '_' + (hash >>> 0).toString(36);
}
