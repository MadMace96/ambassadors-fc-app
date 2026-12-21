import type { Express, NextFunction, Request, Response } from 'express';

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix?: string;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 5000;
const buckets = new Map<string, BucketEntry>();
let lastPruneAt = Date.now();

function pruneExpiredBuckets(now: number, force = false): void {
  if (!force && now - lastPruneAt < 60_000) return;
  lastPruneAt = now;
  for (const [key, entry] of buckets.entries()) {
    if (entry.resetAt <= now) {
      buckets.delete(key);
    }
  }
}

function setBucketEntry(key: string, entry: BucketEntry, now: number): void {
  if (!buckets.has(key) && buckets.size >= MAX_BUCKETS) {
    pruneExpiredBuckets(now, true);
    while (buckets.size >= MAX_BUCKETS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
  }
  buckets.set(key, entry);
}

export function createRateLimiter(options: RateLimitOptions) {
  const windowMs = Math.max(1000, options.windowMs);
  const max = Math.max(1, options.max);
  const prefix = options.keyPrefix || 'api';

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    pruneExpiredBuckets(now);

    const verifiedUid = (req as Request & { firebaseUser?: { uid?: string } }).firebaseUser?.uid;
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const clientKey = verifiedUid || forwarded || req.ip || 'unknown';
    const bucketKey = `${prefix}:${clientKey}`;

    const existing = buckets.get(bucketKey);
    if (!existing || existing.resetAt <= now) {
      setBucketEntry(bucketKey, { count: 1, resetAt: now + windowMs }, now);
      next();
      return;
    }

    existing.count += 1;
    if (existing.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        ok: false,
        error: 'Too many requests. Please wait a moment and try again.'
      });
      return;
    }

    next();
  };
}

export function applySecurityHeaders(app: Express): void {
  app.disable('x-powered-by');
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=()');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    }
    next();
  });
}
