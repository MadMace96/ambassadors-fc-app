import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { NextFunction, Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SECURE_TOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  isAnonymous: boolean;
  isClubAdmin?: boolean;
  role?: string;
  teams?: string[];
}

let cachedCerts: Record<string, string> = {};
let cachedCertsExpiresAt = 0;

function resolveAllowedFirebaseProjectIds(): Set<string> {
  const fromEnv = String(process.env.FIREBASE_PROJECT_ID || '').trim();
  if (fromEnv) return new Set([fromEnv]);
  const allowed = new Set<string>(['ambassadors-fc']);
  try {
    const cfgPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      const pid = String(parsed.projectId || '').trim();
      if (pid) allowed.add(pid);
    }
  } catch {
    // fall through
  }
  return allowed;
}

const ALLOWED_FIREBASE_PROJECT_IDS = resolveAllowedFirebaseProjectIds();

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

async function verifyFirebaseIdTokenString(rawToken: string): Promise<VerifiedFirebaseUser> {
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(rawToken)) {
    throw new Error('Missing or malformed authentication token.');
  }
  const [headerB64, payloadB64, sigB64] = rawToken.split('.');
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
  const aud = String(payload.aud || '').trim();
  if (!ALLOWED_FIREBASE_PROJECT_IDS.has(aud) || payload.iss !== `https://securetoken.google.com/${aud}`) {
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
  const isClubAdmin = payload.isClubAdmin === true || payload.admin === true;
  const role = typeof payload.role === 'string' ? payload.role.trim().slice(0, 64) : undefined;
  const teams = Array.isArray(payload.teams)
    ? payload.teams.slice(0, 30).map((t: unknown) => String(t || '').trim()).filter(Boolean)
    : undefined;
  return { uid, email, isAnonymous, isClubAdmin, role, teams };
}

export async function verifyFirebaseBearerToken(req: Request): Promise<VerifiedFirebaseUser> {
  const authHeader = String(req.headers.authorization || '');
  const match = authHeader.match(/^Bearer\s+([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  if (!match) {
    throw new Error('Missing or malformed Authorization bearer token.');
  }
  return verifyFirebaseIdTokenString(match[1]);
}

export async function requireFirebaseAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await verifyFirebaseBearerToken(req);
    (req as Request & { firebaseUser?: VerifiedFirebaseUser }).firebaseUser = user;
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Authentication required.';
    res.status(401).json({ ok: false, error: message });
  }
}

export async function requireFirebaseHeaderToken(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawHeader = req.headers['x-firebase-id-token'];
    const token = Array.isArray(rawHeader) ? String(rawHeader[0] || '').trim() : String(rawHeader || '').trim();
    const user = await verifyFirebaseIdTokenString(token);
    (req as Request & { firebaseUser?: VerifiedFirebaseUser }).firebaseUser = user;
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Authentication required.';
    res.status(401).json({ ok: false, error: message });
  }
}

export async function requireNonAnonymousAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await verifyFirebaseBearerToken(req);
    if (user.isAnonymous || !user.email) {
      res.status(403).json({ ok: false, error: 'Please sign in with a verified account to perform this action.' });
      return;
    }
    (req as Request & { firebaseUser?: VerifiedFirebaseUser }).firebaseUser = user;
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Authentication required.';
    res.status(401).json({ ok: false, error: message });
  }
}
