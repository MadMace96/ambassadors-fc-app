import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import * as webPush from 'web-push';
import { assertSafePublicHttpUrl } from './urlSafety.ts';

const FIREBASE_PROJECT_ID = 'ambassadors-fc';
const SECURE_TOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const MAX_SUBSCRIPTIONS = 2500;

interface PushSubscriptionPayload {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

interface StoredPushSubscriber {
  endpoint: string;
  ownerUid: string;
  email: string;
  role: string;
  isClubAdmin: boolean;
  teams: string[];
  libraryAccess: { drills: boolean; videos: boolean };
  playerNames: string[];
  subscription: PushSubscriptionPayload;
  updatedAt: number;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  isAnonymous: boolean;
}

let cachedCerts: Record<string, string> = {};
let cachedCertsExpiresAt = 0;

function resolveVapidConfig(): { publicKey: string; privateKey: string; subject: string } {
  const envPub = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const envPriv = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const envSubject = String(process.env.VAPID_SUBJECT || 'mailto:notifications@ambassadors-fc.local').trim();
  if (envPub && envPriv) {
    return { publicKey: envPub, privateKey: envPriv, subject: envSubject };
  }
  const generated = webPush.generateVAPIDKeys();
  return {
    publicKey: generated.publicKey,
    privateKey: generated.privateKey,
    subject: envSubject
  };
}

const vapidConfig = resolveVapidConfig();
webPush.setVapidDetails(vapidConfig.subject, vapidConfig.publicKey, vapidConfig.privateKey);

const subscribersByEndpoint = new Map<string, StoredPushSubscriber>();

function base64UrlToBuffer(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  return Buffer.from(pad ? normalized + '='.repeat(4 - pad) : normalized, 'base64');
}

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCertsExpiresAt > now && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(SECURE_TOKEN_CERTS_URL, {
    method: 'GET',
    signal: AbortSignal.timeout(8000)
  });
  if (!resp.ok) {
    throw new Error('Unable to fetch token verification certificates.');
  }
  const json = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.max(60, parseInt(maxAgeMatch[1], 10)) : 3600;
  cachedCerts = json;
  cachedCertsExpiresAt = now + ttlSec * 1000;
  return cachedCerts;
}

async function verifyFirebaseBearerToken(req: Request): Promise<VerifiedFirebaseUser> {
  const authHeader = String(req.headers.authorization || '');
  const match = authHeader.match(/^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  if (!match) {
    throw new Error('Missing or malformed Authorization bearer token.');
  }
  const token = match[1];
  const [headerB64, payloadB64, sigB64] = token.split('.');
  const header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8')) as { alg?: string; kid?: string };
  const payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8')) as Record<string, any>;

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm.');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (Number(payload.exp || 0) <= nowSec) {
    throw new Error('Authentication token expired.');
  }
  if (Number(payload.iat || 0) > nowSec + 300) {
    throw new Error('Invalid token issue time.');
  }
  if (payload.aud !== FIREBASE_PROJECT_ID || payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Token project mismatch.');
  }
  const uid = String(payload.sub || '').trim();
  if (!uid || uid.length > 128) {
    throw new Error('Missing token subject.');
  }

  const certs = await getFirebasePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unknown signing key identifier.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  if (!verifier.verify(certPem, base64UrlToBuffer(sigB64))) {
    throw new Error('Invalid token signature.');
  }

  const signInProvider = String(payload.firebase?.sign_in_provider || '');
  const isAnonymous = signInProvider === 'anonymous' || !payload.email;
  const email = String(payload.email || '').trim().toLowerCase();
  return { uid, email, isAnonymous };
}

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

function buildPushTitleAndBody(notif: Record<string, any>): { title: string; body: string } {
  const kind = String(notif.kind || '');
  const labelMap: Record<string, string> = {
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
  const prefix = labelMap[kind] || 'Team Update';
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

  app.post('/api/push/subscribe', async (req: Request, res: Response) => {
    let authUser: VerifiedFirebaseUser;
    try {
      authUser = await verifyFirebaseBearerToken(req);
    } catch (err: any) {
      res.status(401).json({ ok: false, error: (err && err.message) || 'Unauthorized' });
      return;
    }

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

    const claimedEmail = sanitizeEmail(body.email);
    const resolvedEmail = !authUser.isAnonymous && authUser.email ? authUser.email : claimedEmail;
    if (!resolvedEmail) {
      res.status(400).json({ ok: false, error: 'Valid account email is required for push alerts.' });
      return;
    }

    if (subscribersByEndpoint.size >= MAX_SUBSCRIPTIONS && !subscribersByEndpoint.has(rawEndpoint)) {
      const oldestKey = subscribersByEndpoint.keys().next().value;
      if (oldestKey) subscribersByEndpoint.delete(oldestKey);
    }

    subscribersByEndpoint.set(rawEndpoint, {
      endpoint: rawEndpoint,
      ownerUid: authUser.uid,
      email: resolvedEmail,
      role: String(body.role || '').trim().slice(0, 64),
      isClubAdmin: Boolean(body.isClubAdmin),
      teams: normalizeStringArray(body.teams, 30),
      libraryAccess: {
        drills: Boolean(body.libraryAccess?.drills),
        videos: Boolean(body.libraryAccess?.videos)
      },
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

  app.post('/api/push/unsubscribe', async (req: Request, res: Response) => {
    let authUser: VerifiedFirebaseUser;
    try {
      authUser = await verifyFirebaseBearerToken(req);
    } catch (err: any) {
      res.status(401).json({ ok: false, error: (err && err.message) || 'Unauthorized' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
    const endpoint = String(body.endpoint || '').trim();
    if (!endpoint) {
      res.status(400).json({ ok: false, error: 'Endpoint is required.' });
      return;
    }
    const existing = subscribersByEndpoint.get(endpoint);
    if (existing) {
      const emailCheck = sanitizeEmail(body.email);
      const sameOwner =
        existing.ownerUid === authUser.uid ||
        (!authUser.isAnonymous && authUser.email && existing.email === authUser.email) ||
        (authUser.isAnonymous && emailCheck && existing.email === emailCheck);
      if (!sameOwner) {
        res.status(403).json({ ok: false, error: 'Forbidden subscription modification.' });
        return;
      }
      subscribersByEndpoint.delete(endpoint);
    }
    res.json({ ok: true });
  });

  app.post('/api/push/dispatch', async (req: Request, res: Response) => {
    let authUser: VerifiedFirebaseUser;
    try {
      authUser = await verifyFirebaseBearerToken(req);
    } catch (err: any) {
      res.status(401).json({ ok: false, error: (err && err.message) || 'Unauthorized' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
    const notif = body.notification;
    if (!notif || typeof notif !== 'object' || !notif.id || !notif.kind || !notif.title) {
      res.status(400).json({ ok: false, error: 'Invalid notification payload.' });
      return;
    }

    const sanitizedActorEmail = !authUser.isAnonymous && authUser.email ? authUser.email : sanitizeEmail(notif.actorEmail);
    const normalizedNotif = {
      id: String(notif.id).slice(0, 120),
      kind: String(notif.kind).slice(0, 64),
      teamName: String(notif.teamName || '').slice(0, 120),
      entityId: String(notif.entityId || '').slice(0, 160),
      entityType: String(notif.entityType || '').slice(0, 48),
      title: String(notif.title || '').slice(0, 220),
      eventDate: String(notif.eventDate || '').slice(0, 40),
      eventTime: String(notif.eventTime || '').slice(0, 40),
      targetRoles: normalizeStringArray(notif.targetRoles, 15),
      targetEmails: normalizeStringArray(notif.targetEmails, 25).map(e => e.toLowerCase()),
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

    const targets = Array.from(subscribersByEndpoint.values()).filter(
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
