import fs from 'fs';
import path from 'path';

export interface PushSubscriptionPayload {
  endpoint: string;
  expirationTime?: number | null;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface StoredPushSubscriber {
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

const DEFAULT_STORE_PATH = path.resolve(process.cwd(), '.data', 'push-subscriptions.json');
const MAX_SUBSCRIPTIONS = 2500;

export function createPushSubscriptionStore(filePath?: string) {
  const storePath = String(filePath || process.env.PUSH_SUBSCRIPTIONS_PATH || DEFAULT_STORE_PATH).trim();
  const map = new Map<string, StoredPushSubscriber>();
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  const loadFromDisk = (): void => {
    try {
      if (!fs.existsSync(storePath)) return;
      const raw = fs.readFileSync(storePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      for (const entry of parsed.slice(0, MAX_SUBSCRIPTIONS)) {
        if (!entry || typeof entry !== 'object') continue;
        const endpoint = String(entry.endpoint || '').trim();
        if (!endpoint || !entry.subscription?.keys?.p256dh || !entry.subscription?.keys?.auth) continue;
        map.set(endpoint, entry as StoredPushSubscriber);
      }
    } catch {
      // Ignore unreadable or corrupted local store on startup.
    }
  };

  const flushToDisk = (): void => {
    flushTimer = null;
    try {
      const dir = path.dirname(storePath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${storePath}.tmp-${process.pid}`;
      fs.writeFileSync(tmpPath, JSON.stringify(Array.from(map.values())), 'utf8');
      fs.renameSync(tmpPath, storePath);
    } catch {
      // Safe fallback when running on a read-only filesystem.
    }
  };

  const scheduleFlush = (): void => {
    if (flushTimer) return;
    flushTimer = setTimeout(flushToDisk, 400);
    if (typeof flushTimer.unref === 'function') flushTimer.unref();
  };

  loadFromDisk();

  return {
    get: (endpoint: string) => map.get(endpoint),
    set: (endpoint: string, record: StoredPushSubscriber) => {
      if (map.size >= MAX_SUBSCRIPTIONS && !map.has(endpoint)) {
        const oldestKey = map.keys().next().value;
        if (oldestKey) map.delete(oldestKey);
      }
      map.set(endpoint, record);
      scheduleFlush();
    },
    delete: (endpoint: string) => {
      const removed = map.delete(endpoint);
      if (removed) scheduleFlush();
      return removed;
    },
    values: () => Array.from(map.values())
  };
}
