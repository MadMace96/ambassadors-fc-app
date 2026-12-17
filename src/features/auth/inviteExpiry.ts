export const CLAIMED_INVITE_TTL_MS = 72 * 60 * 60 * 1000;

type AnyRecord = Record<string, any>;
type AccessRegistry = Record<string, AnyRecord> | null | undefined;

function toLocalIsoDate(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function lookupProfile(email: string, primary: AccessRegistry, secondary?: AccessRegistry): AnyRecord | null {
  if (!email) return null;
  const fromPrimary = primary && typeof primary === 'object' ? primary[email] : null;
  const fromSecondary = secondary && typeof secondary === 'object' ? secondary[email] : null;
  if (fromPrimary && fromSecondary) return { ...fromSecondary, ...fromPrimary };
  return (fromPrimary || fromSecondary || null) as AnyRecord | null;
}

export function isInviteClaimed(inv: AnyRecord | null | undefined, prof?: AnyRecord | null): boolean {
  if (!inv || inv.revoked) return false;
  return Boolean(
    inv.accepted ||
      inv.acceptedAt ||
      inv.redeemedAt ||
      inv.acceptedAtMs ||
      inv.redeemedAtMs ||
      (prof && (prof.acceptedAt || prof.lastSignedInAt))
  );
}

export function isUserProfileConfirmed(prof?: AnyRecord | null): boolean {
  if (!prof || typeof prof !== 'object') return false;
  return Boolean((prof.acceptedAt || prof.lastSignedInAt) && prof.approvalStatus !== 'pending');
}

export function getInviteConfirmedAtMs(inv: AnyRecord | null | undefined, prof?: AnyRecord | null): number | null {
  if (!inv || typeof inv !== 'object') return null;
  const exact = Number(inv.acceptedAtMs || inv.redeemedAtMs || (prof && (prof.acceptedAtMs || prof.redeemedAtMs)) || 0);
  if (Number.isFinite(exact) && exact > 0) return exact;

  const dateStr = String(
    inv.redeemedAt || inv.acceptedAt || (prof && (prof.acceptedAt || prof.lastSignedInAt)) || ''
  ).trim();
  if (!dateStr) return null;

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (dateMatch) {
    const updatedAt = Number(inv.updatedAt || 0);
    if (inv.accepted && Number.isFinite(updatedAt) && updatedAt > 0 && toLocalIsoDate(updatedAt) === dateStr) {
      return updatedAt;
    }
    const y = parseInt(dateMatch[1], 10);
    const m = parseInt(dateMatch[2], 10);
    const d = parseInt(dateMatch[3], 10);
    return new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
  }

  const parsed = Date.parse(dateStr);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function isClaimedInviteExpired(
  inv: AnyRecord | null | undefined,
  userAccessRegistry: AccessRegistry,
  nowMs = Date.now(),
  secondaryRegistry?: AccessRegistry
): boolean {
  if (!inv || inv.revoked) return false;
  const em = String(inv.email || '').trim().toLowerCase();
  const prof = lookupProfile(em, userAccessRegistry, secondaryRegistry);
  if (!isInviteClaimed(inv, prof) || !isUserProfileConfirmed(prof)) return false;
  const confirmedAt = getInviteConfirmedAtMs(inv, prof);
  if (!confirmedAt) return false;
  return nowMs - confirmedAt >= CLAIMED_INVITE_TTL_MS;
}

export function formatClaimedInviteExpiryHint(
  inv: AnyRecord | null | undefined,
  prof?: AnyRecord | null,
  nowMs = Date.now()
): string {
  const confirmedAt = getInviteConfirmedAtMs(inv, prof);
  if (!confirmedAt) return '';
  const remainingMs = CLAIMED_INVITE_TTL_MS - (nowMs - confirmedAt);
  if (remainingMs <= 0) return '';
  const hours = Math.ceil(remainingMs / (60 * 60 * 1000));
  return hours <= 1 ? ' · clears in <1h' : ` · clears in ${hours}h`;
}

export function pruneExpiredClaimedInvites(
  invites: AnyRecord[],
  userAccessRegistry: AccessRegistry,
  onRevokeToken?: (token: string) => void,
  nowMs = Date.now()
): number {
  let removed = 0;
  for (let i = invites.length - 1; i >= 0; i--) {
    const inv = invites[i];
    if (!isClaimedInviteExpired(inv, userAccessRegistry, nowMs)) continue;
    invites.splice(i, 1);
    if (inv && inv.inviteToken && onRevokeToken) onRevokeToken(String(inv.inviteToken));
    removed++;
  }
  return removed;
}
