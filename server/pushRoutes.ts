import type { Express, Request, Response } from 'express';
import * as webPush from 'web-push';
import { requireNonAnonymousAuth, type VerifiedFirebaseUser } from './firebaseAuthGuard.ts';
import { createPushSubscriptionStore, type PushSubscriptionPayload, type StoredPushSubscriber } from './pushSubscriptionStore.ts';
import { assertSafePublicHttpUrl } from './urlSafety.ts';

function resolveVapidConfig(): { publicKey: string; privateKey: string; subject: string } {
  const envPub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const envSubject = String(process.env.VAPID_SUBJECT || 'mailto:notifications@ambassadors-fc.local').trim();
  if (envPub && envPriv) return { publicKey: envPub, privateKey: envPriv, subject: envSubject };
  if (process.env.NODE_ENV === 'production') {
    console.warn('[push] VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY not set; using ephemeral keys for this process.');
  }
  const generated = webPush.generateVAPIDKeys();
  return { publicKey: generated.publicKey, privateKey: generated.privateKey, subject: envSubject };
}

const vapidConfig = resolveVapidConfig();
webPush.setVapidDetails(vapidConfig.subject, vapidConfig.publicKey, vapidConfig.privateKey);

const subscribersByEndpoint = createPushSubscriptionStore();

function normalizeStringArray(raw: unknown, maxLen = 60): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .slice(0, maxLen)
        .map(v => String(v || '').trim())
        .filter(Boolean)
    )
  );
}

function sanitizeEmail(raw: unknown): string {
  const s = String(raw || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 160 ? s : '';
}

function doesSubscriberMatchNotification(sub: StoredPushSubscriber, notif: Record<string, any>): boolean {
  const actorEmail = String(notif.actorEmail || '').trim().toLowerCase();
  if (actorEmail && sub.email && sub.email === actorEmail) {
    return false;
  }

  const teamName = String(notif.teamName || '').trim().toLowerCase();
  const allowedTeams = new Set(sub.teams.map(t => t.toLowerCase()));
  const teamOk = sub.isClubAdmin || !teamName || allowedTeams.has(teamName);
  if (!teamOk) return false;

  const targetRoles = Array.isArray(notif.targetRoles) ? notif.targetRoles.map((r: unknown) => String(r || '').trim()).filter(Boolean) : [];
  if (targetRoles.length > 0 && sub.role) {
    if (!targetRoles.includes(sub.role)) {
      if (!(sub.isClubAdmin && targetRoles.includes('Club Admin'))) {
        return false;
      }
    }
  }

  const reqLib = notif.requiredLibraryAccess;
  if (reqLib === 'videos' && !sub.isClubAdmin && !sub.libraryAccess.videos) {
    return false;
  }
  if (reqLib === 'drills' && !sub.isClubAdmin && !sub.libraryAccess.drills) {
    return false;
  }

  const targetEmails = normalizeStringArray(notif.targetEmails).map(e => e.toLowerCase());
  const targetPlayerName = String(notif.targetPlayerName || '').trim().toLowerCase();
  const isPlayerSpecific = targetEmails.length > 0 || Boolean(targetPlayerName);
  if (isPlayerSpecific) {
    const matchesEmail = Boolean(sub.email && targetEmails.includes(sub.email));
    const matchesName = Boolean(
      targetPlayerName && sub.playerNames.some(pn => pn.toLowerCase() === targetPlayerName)
    );
    if (!matchesEmail && !matchesName) {
      return false;
    }
  }

  return true;
}

const PUSH_KIND_LABELS: Record<string, string> = {
  training_scheduled: 'New Training',
  session_plan_posted: 'Session Plan',
  game_scheduled: 'Game Scheduled',
  drill_comment_added: 'Player / Drill Note',
  player_goals_updated: 'Player Goals',
  video_posted: 'New Video',
  drill_posted: 'New Drill',
  player_review_added: 'Profile Review',
  player_film_posted: 'New Player Film'
};

function buildPushTitleAndBody(notif: Record<string, any>): { title: string; body: string } {
  const kind = String(notif.kind || '');
  const prefix = PUSH_KIND_LABELS[kind] || 'Team Update';
  const teamSuffix = notif.teamName ? ` • ${String(notif.teamName).trim()}` : '';
  const bodyParts = [String(notif.title || 'New update in Ambassadors FC').trim()];
  if (notif.eventDate) bodyParts.push(String(notif.eventDate).trim());
  if (notif.eventTime) bodyParts.push(String(notif.eventTime).trim());
  return {
    title: `${prefix}${teamSuffix}`,
    body: bodyParts.filter(Boolean).join(' — ')
  };
}

export function registerPushRoutes(app: Express): void {
  app.get('/api/push/vapid-public-key', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, publicKey: vapidConfig.publicKey });
  });

  app.post('/api/push/subscribe', requireNonAnonymousAuth, async (req: Request, res: Response) => {
    const authUser = (req as Request & { firebaseUser: VerifiedFirebaseUser }).firebaseUser;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
    const sub = body.subscription as PushSubscriptionPayload | undefined;
    const rawEndpoint = String(sub?.endpoint || '').trim();
    const p256dh = String(sub?.keys?.p256dh || '').trim();
    const authKey = String(sub?.keys?.auth || '').trim();

    if (!rawEndpoint || !p256dh || !authKey || rawEndpoint.length > 2048 || p256dh.length > 512 || authKey.length > 256) {
      res.status(400).json({ ok: false, error: 'Invalid push subscription payload.' });
      return;
    }

    try {
      const parsed = await assertSafePublicHttpUrl(rawEndpoint);
      if (parsed.protocol !== 'https:') {
        res.status(400).json({ ok: false, error: 'Push endpoint must use HTTPS.' });
        return;
      }
    } catch (err: any) {
      res.status(400).json({ ok: false, error: (err && err.message) || 'Unsafe push endpoint.' });
      return;
    }

    const resolvedEmail = sanitizeEmail(authUser.email);
    if (!resolvedEmail) {
      res.status(400).json({ ok: false, error: 'Valid account email is required for push alerts.' });
      return;
    }

    const verifiedRole = authUser.role || String(body.role || '').trim().slice(0, 64);
    const verifiedAdmin = Boolean(authUser.isClubAdmin);
    const safeRole = verifiedAdmin ? verifiedRole : (verifiedRole === 'Club Admin' ? '' : verifiedRole);
    const verifiedTeams = Array.isArray(authUser.teams) && authUser.teams.length > 0
      ? authUser.teams
      : normalizeStringArray(body.teams, 30);

    subscribersByEndpoint.set(rawEndpoint, {
      endpoint: rawEndpoint,
      ownerUid: authUser.uid,
      email: resolvedEmail,
      role: safeRole,
      isClubAdmin: verifiedAdmin,
      teams: verifiedTeams,
      libraryAccess: { drills: Boolean(body.libraryAccess?.drills), videos: Boolean(body.libraryAccess?.videos) },
      playerNames: normalizeStringArray(body.playerNames, 10),
      subscription: {
        endpoint: rawEndpoint,
        expirationTime: typeof sub?.expirationTime === 'number' ? sub.expirationTime : null,
        keys: { p256dh, auth: authKey }
      },
      updatedAt: Date.now()
    });

    res.json({ ok: true });
  });

  app.post('/api/push/unsubscribe', requireNonAnonymousAuth, async (req: Request, res: Response) => {
    const authUser = (req as Request & { firebaseUser: VerifiedFirebaseUser }).firebaseUser;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
    const endpoint = String(body.endpoint || '').trim();
    if (!endpoint) {
      res.status(400).json({ ok: false, error: 'Endpoint is required.' });
      return;
    }
    const existing = subscribersByEndpoint.get(endpoint);
    if (existing) {
      const sameOwner = existing.ownerUid === authUser.uid || (authUser.email && existing.email === authUser.email);
      if (!sameOwner) {
        res.status(403).json({ ok: false, error: 'Forbidden subscription modification.' });
        return;
      }
      subscribersByEndpoint.delete(endpoint);
    }
    res.json({ ok: true });
  });

  app.post('/api/push/dispatch', requireNonAnonymousAuth, async (req: Request, res: Response) => {
    const authUser = (req as Request & { firebaseUser: VerifiedFirebaseUser }).firebaseUser;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
    const notif = body.notification;
    const notifKind = String(notif?.kind || '').trim();
    const notifTitle = String(notif?.title || '').trim();
    if (!notif || typeof notif !== 'object' || !notif.id || !notifKind || !notifTitle) {
      res.status(400).json({ ok: false, error: 'Invalid notification payload.' });
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(PUSH_KIND_LABELS, notifKind)) {
      res.status(400).json({ ok: false, error: 'Unsupported notification kind.' });
      return;
    }

    const sanitizedActorEmail = sanitizeEmail(authUser.email);
    const normalizedNotif = {
      id: String(notif.id).slice(0, 120),
      kind: notifKind,
      teamName: String(notif.teamName || '').slice(0, 120),
      entityId: String(notif.entityId || '').slice(0, 160),
      entityType: String(notif.entityType || '').slice(0, 48),
      title: notifTitle.slice(0, 220),
      eventDate: String(notif.eventDate || '').slice(0, 40),
      eventTime: String(notif.eventTime || '').slice(0, 40),
      targetRoles: normalizeStringArray(notif.targetRoles, 15),
      targetEmails: normalizeStringArray(notif.targetEmails, 25).map(sanitizeEmail).filter(Boolean),
      targetPlayerName: String(notif.targetPlayerName || '').slice(0, 120),
      requiredLibraryAccess: notif.requiredLibraryAccess === 'videos' || notif.requiredLibraryAccess === 'drills'
        ? notif.requiredLibraryAccess
        : undefined,
      actorEmail: sanitizedActorEmail
    };

    const { title, body: bodyText } = buildPushTitleAndBody(normalizedNotif);
    const payloadStr = JSON.stringify({
      title,
      body: bodyText,
      tag: normalizedNotif.id,
      data: {
        id: normalizedNotif.id,
        kind: normalizedNotif.kind,
        entityType: normalizedNotif.entityType,
        entityId: normalizedNotif.entityId,
        teamName: normalizedNotif.teamName,
        title: normalizedNotif.title
      }
    });

    const targets = subscribersByEndpoint.values().filter(
      sub => sub.ownerUid !== authUser.uid && doesSubscriberMatchNotification(sub, normalizedNotif)
    );

    let sent = 0;
    await Promise.allSettled(
      targets.map(async sub => {
        try {
          await webPush.sendNotification(sub.subscription, payloadStr, { TTL: 86400 });
          sent++;
        } catch (err: any) {
          const status = Number(err?.statusCode || 0);
          if (status === 404 || status === 410) {
            subscribersByEndpoint.delete(sub.endpoint);
          }
        }
      })
    );

    res.json({ ok: true, matched: targets.length, sent });
  });
}
