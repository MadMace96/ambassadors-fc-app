import type { DrillComment, PlayerRecord, PlayerReflectionEntry, SessionRecord } from '../shared/contracts.ts';
import { canonicalDrillMediaId, getDrillVideoVariations } from '../shared/utils/media.ts';

export const CLUB_ENGAGEMENT_STORAGE_KEY = 'afc_club_engagement';

export interface UserSessionReviewEntry {
  email: string;
  name: string;
  role: string;
  reviewedAt: number;
}

export interface SessionReviewBucket {
  sessionId: string;
  teamName: string;
  reviewsByUser: Record<string, UserSessionReviewEntry>;
  updatedAt: number;
}

export interface UserVideoWatchEntry {
  email: string;
  name: string;
  role: string;
  watchCount: number;
  lastWatchedAt: number;
  completedAt: number;
  method: 'auto' | 'manual';
}

export interface VideoWatchBucket {
  videoKey: string;
  title: string;
  url: string;
  watchesByUser: Record<string, UserVideoWatchEntry>;
  updatedAt: number;
}

export interface ClubEngagementStore {
  reviews: Record<string, SessionReviewBucket>;
  watches: Record<string, VideoWatchBucket>;
  playerReflections?: Record<string, PlayerReflectionEntry[]>;
  drillComments?: Record<string, DrillComment[]>;
  updatedAt: number;
}

export function createEmptyEngagementStore(): ClubEngagementStore {
  return { reviews: {}, watches: {}, playerReflections: {}, drillComments: {}, updatedAt: 0 };
}

export function loadClubEngagementLocal(): ClubEngagementStore {
  try {
    const raw = JSON.parse(localStorage.getItem(CLUB_ENGAGEMENT_STORAGE_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      return {
        reviews: raw.reviews && typeof raw.reviews === 'object' ? raw.reviews : {},
        watches: raw.watches && typeof raw.watches === 'object' ? raw.watches : {},
        playerReflections: raw.playerReflections && typeof raw.playerReflections === 'object' ? raw.playerReflections : {},
        drillComments: raw.drillComments && typeof raw.drillComments === 'object' ? raw.drillComments : {},
        updatedAt: Number(raw.updatedAt || 0)
      };
    }
  } catch {
    /* ignore */
  }
  return createEmptyEngagementStore();
}

export function saveClubEngagementLocal(store: ClubEngagementStore): void {
  try {
    localStorage.setItem(CLUB_ENGAGEMENT_STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* ignore */
  }
}

export function mergeEngagementStores(
  localStore: ClubEngagementStore | null | undefined,
  incomingRaw: any
): ClubEngagementStore {
  const base = createEmptyEngagementStore();
  const sources = [localStore, incomingRaw].filter(s => s && typeof s === 'object');
  sources.forEach(src => {
    base.updatedAt = Math.max(base.updatedAt, Number(src.updatedAt || 0));
    const revs = src.reviews && typeof src.reviews === 'object' ? src.reviews : {};
    Object.keys(revs).forEach(sessId => {
      const incB = revs[sessId];
      if (!incB || typeof incB !== 'object') return;
      if (!base.reviews[sessId]) {
        base.reviews[sessId] = {
          sessionId: String(incB.sessionId || sessId),
          teamName: String(incB.teamName || ''),
          reviewsByUser: {},
          updatedAt: Number(incB.updatedAt || 0)
        };
      }
      const targetB = base.reviews[sessId];
      targetB.updatedAt = Math.max(targetB.updatedAt, Number(incB.updatedAt || 0));
      if (!targetB.teamName && incB.teamName) targetB.teamName = String(incB.teamName);
      const rMap = incB.reviewsByUser && typeof incB.reviewsByUser === 'object' ? incB.reviewsByUser : {};
      Object.keys(rMap).forEach(emKey => {
        const cleanEm = String(emKey || '').trim().toLowerCase();
        const incEntry = rMap[emKey];
        if (!cleanEm || !incEntry || typeof incEntry !== 'object') return;
        const currEntry = targetB.reviewsByUser[cleanEm];
        if (!currEntry || Number(incEntry.reviewedAt || 0) >= Number(currEntry.reviewedAt || 0)) {
          targetB.reviewsByUser[cleanEm] = {
            email: cleanEm,
            name: String(incEntry.name || cleanEm.split('@')[0]),
            role: String(incEntry.role || 'Player'),
            reviewedAt: Number(incEntry.reviewedAt || 0)
          };
        }
      });
    });

    const watches = src.watches && typeof src.watches === 'object' ? src.watches : {};
    Object.keys(watches).forEach(vKey => {
      const incW = watches[vKey];
      if (!incW || typeof incW !== 'object') return;
      if (!base.watches[vKey]) {
        base.watches[vKey] = {
          videoKey: String(incW.videoKey || vKey),
          title: String(incW.title || ''),
          url: String(incW.url || ''),
          watchesByUser: {},
          updatedAt: Number(incW.updatedAt || 0)
        };
      }
      const targetW = base.watches[vKey];
      targetW.updatedAt = Math.max(targetW.updatedAt, Number(incW.updatedAt || 0));
      if (!targetW.title && incW.title) targetW.title = String(incW.title);
      if (!targetW.url && incW.url) targetW.url = String(incW.url);
      const wMap = incW.watchesByUser && typeof incW.watchesByUser === 'object' ? incW.watchesByUser : {};
      Object.keys(wMap).forEach(emKey => {
        const cleanEm = String(emKey || '').trim().toLowerCase();
        const incEntry = wMap[emKey];
        if (!cleanEm || !incEntry || typeof incEntry !== 'object') return;
        const currEntry = targetW.watchesByUser[cleanEm];
        if (!currEntry) {
          targetW.watchesByUser[cleanEm] = {
            email: cleanEm,
            name: String(incEntry.name || cleanEm.split('@')[0]),
            role: String(incEntry.role || 'Player'),
            watchCount: Math.max(1, Number(incEntry.watchCount || 1)),
            lastWatchedAt: Number(incEntry.lastWatchedAt || 0),
            completedAt: Number(incEntry.completedAt || 0),
            method: incEntry.method === 'manual' ? 'manual' : 'auto'
          };
        } else {
          targetW.watchesByUser[cleanEm] = {
            email: cleanEm,
            name: String(incEntry.name || currEntry.name || cleanEm.split('@')[0]),
            role: String(incEntry.role || currEntry.role || 'Player'),
            watchCount: Math.max(Number(currEntry.watchCount || 0), Number(incEntry.watchCount || 0)),
            lastWatchedAt: Math.max(Number(currEntry.lastWatchedAt || 0), Number(incEntry.lastWatchedAt || 0)),
            completedAt: Math.max(Number(currEntry.completedAt || 0), Number(incEntry.completedAt || 0)),
            method: Number(incEntry.lastWatchedAt || 0) >= Number(currEntry.lastWatchedAt || 0)
              ? (incEntry.method === 'manual' ? 'manual' : 'auto')
              : currEntry.method
          };
        }
      });
    });

    const refls = src.playerReflections && typeof src.playerReflections === 'object' ? src.playerReflections : {};
    if (!base.playerReflections) base.playerReflections = {};
    Object.keys(refls).forEach(teamKey => {
      const list = Array.isArray(refls[teamKey]) ? refls[teamKey] : [];
      if (!base.playerReflections![teamKey]) base.playerReflections![teamKey] = [];
      const seen = new Set(base.playerReflections![teamKey].map(r => r && r.id).filter(Boolean));
      list.forEach((entry: any) => {
        if (!entry || !entry.id || seen.has(entry.id)) return;
        seen.add(entry.id);
        base.playerReflections![teamKey].push(entry);
      });
      base.playerReflections![teamKey].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      base.playerReflections![teamKey] = base.playerReflections![teamKey].slice(0, 60);
    });

    const dComments = src.drillComments && typeof src.drillComments === 'object' ? src.drillComments : {};
    if (!base.drillComments) base.drillComments = {};
    Object.keys(dComments).forEach(dKey => {
      const list = Array.isArray(dComments[dKey]) ? dComments[dKey] : [];
      base.drillComments![dKey] = mergeDrillCommentArrays(base.drillComments![dKey] || [], list);
    });
  });
  return base;
}

export function mergeDrillCommentArrays(
  localList: DrillComment[] | undefined,
  incomingList: DrillComment[] | undefined
): DrillComment[] {
  const byId = new Map<string, DrillComment>();
  const scoreComment = (c: DrillComment): number =>
    Number(c.replyAt || 0) +
    Number(c.addressedAt || 0) +
    (c.replyText ? 10 : 0) +
    (c.addressed ? 5 : 0) +
    Number(c.createdAt || 0) * 0.0001;
  [...(Array.isArray(localList) ? localList : []), ...(Array.isArray(incomingList) ? incomingList : [])].forEach(c => {
    if (!c || !c.id || !String(c.text || '').trim()) return;
    const prev = byId.get(c.id);
    if (!prev || scoreComment(c) >= scoreComment(prev)) {
      byId.set(c.id, Object.assign({}, prev || {}, c));
    }
  });
  return Array.from(byId.values())
    .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
    .slice(0, 50);
}

export function normalizeDrillCommentKey(item: Record<string, any> | null | undefined): string {
  if (!item) return '';
  const id = String(item.drillId || item.id || '').trim().toLowerCase();
  if (id && !id.startsWith('part_')) return 'id:' + id;
  const title = String(item.title || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return title ? 'title:' + title : id ? 'id:' + id : '';
}

export function normalizeSessionPartCommentKey(
  sessionId: string | null | undefined,
  item: Record<string, any> | null | undefined,
  itemIdx?: number
): string {
  const sId = String(sessionId || '').trim();
  if (!sId || !item) return '';
  const partId = String(item.id || '').trim();
  if (partId) return 'sess:' + sId + ':part:' + partId;
  const idxPart = typeof itemIdx === 'number' && itemIdx >= 0 ? 'idx_' + itemIdx : '';
  const titleSlug = String(item.title || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
  const partSig = [idxPart, titleSlug].filter(Boolean).join(':');
  return partSig ? 'sess:' + sId + ':' + partSig : '';
}

export function upsertDrillCommentInStore(
  store: ClubEngagementStore,
  drillKey: string,
  comment: DrillComment
): ClubEngagementStore {
  if (!drillKey || !comment || !comment.id) return store;
  const prevMap = { ...(store.drillComments || {}) };
  prevMap[drillKey] = mergeDrillCommentArrays(prevMap[drillKey] || [], [comment]);
  const nextStore: ClubEngagementStore = {
    ...store,
    drillComments: prevMap,
    updatedAt: Date.now()
  };
  saveClubEngagementLocal(nextStore);
  return nextStore;
}

export function appendPlayerReflectionEntry(
  store: ClubEngagementStore,
  entry: PlayerReflectionEntry
): ClubEngagementStore {
  const teamKey = String(entry.teamName || 'Club').trim();
  const prevMap = { ...(store.playerReflections || {}) };
  const prevList = Array.isArray(prevMap[teamKey]) ? prevMap[teamKey] : [];
  prevMap[teamKey] = [entry, ...prevList].slice(0, 60);
  const nextStore: ClubEngagementStore = {
    ...store,
    playerReflections: prevMap,
    updatedAt: Date.now()
  };
  saveClubEngagementLocal(nextStore);
  return nextStore;
}

export function normalizeVideoEngagementKey(item: Record<string, any> | null | undefined): string {
  if (!item) return '';
  const rawUrl = String(item.url || item.youtubeUrl || item.videoUrl || item.vimeoUrl || '').trim();
  if (rawUrl) {
    const canon = canonicalDrillMediaId(rawUrl);
    if (canon) return canon;
  }
  const variations = getDrillVideoVariations(item);
  if (variations.length > 0 && variations[0].url) {
    const canon = canonicalDrillMediaId(variations[0].url);
    if (canon) return canon;
  }
  const title = String(item.title || '').trim().toLowerCase();
  return title ? 'title:' + title : '';
}

export function hasUserReviewedSession(
  store: ClubEngagementStore | null | undefined,
  sessionId: string | null | undefined,
  email: string | null | undefined
): boolean {
  if (!store || !sessionId || !email) return false;
  const cleanEm = String(email).trim().toLowerCase();
  const bucket = store.reviews && store.reviews[sessionId];
  return Boolean(bucket && bucket.reviewsByUser && bucket.reviewsByUser[cleanEm]);
}

export function toggleSessionReviewedForUser(
  store: ClubEngagementStore,
  params: { sessionId: string; teamName: string; email: string; name: string; role: string }
): { store: ClubEngagementStore; reviewed: boolean } {
  const { sessionId, teamName, email, name, role } = params;
  const cleanEm = String(email || '').trim().toLowerCase();
  if (!sessionId || !cleanEm) return { store, reviewed: false };
  const now = Date.now();
  const nextReviews = { ...(store.reviews || {}) };
  const existingBucket = nextReviews[sessionId]
    ? {
        ...nextReviews[sessionId],
        reviewsByUser: { ...(nextReviews[sessionId].reviewsByUser || {}) }
      }
    : {
        sessionId,
        teamName: String(teamName || ''),
        reviewsByUser: {},
        updatedAt: now
      };

  let reviewed = false;
  if (existingBucket.reviewsByUser[cleanEm]) {
    delete existingBucket.reviewsByUser[cleanEm];
    reviewed = false;
  } else {
    existingBucket.reviewsByUser[cleanEm] = {
      email: cleanEm,
      name: String(name || cleanEm.split('@')[0]),
      role: String(role || 'Player'),
      reviewedAt: now
    };
    reviewed = true;
  }
  existingBucket.updatedAt = now;
  if (teamName) existingBucket.teamName = teamName;
  nextReviews[sessionId] = existingBucket;
  const nextStore: ClubEngagementStore = {
    ...store,
    reviews: nextReviews,
    updatedAt: now
  };
  saveClubEngagementLocal(nextStore);
  return { store: nextStore, reviewed };
}

export function getSessionReviewSummary(
  store: ClubEngagementStore | null | undefined,
  sessionId: string | null | undefined
): { reviewers: UserSessionReviewEntry[]; totalCount: number; playerCount: number } {
  if (!store || !sessionId || !store.reviews || !store.reviews[sessionId]) {
    return { reviewers: [], totalCount: 0, playerCount: 0 };
  }
  const bucket = store.reviews[sessionId];
  const reviewers = Object.values(bucket.reviewsByUser || {}).sort(
    (a, b) => Number(b.reviewedAt || 0) - Number(a.reviewedAt || 0)
  );
  const playerCount = reviewers.filter(r => String(r.role || '').toLowerCase() === 'player').length;
  return { reviewers, totalCount: reviewers.length, playerCount };
}

export function hasUserWatchedVideo(
  store: ClubEngagementStore | null | undefined,
  item: Record<string, any> | null | undefined,
  email: string | null | undefined
): { watched: boolean; watchCount: number; lastWatchedAt: number } {
  const key = normalizeVideoEngagementKey(item);
  const cleanEm = String(email || '').trim().toLowerCase();
  if (!store || !key || !cleanEm || !store.watches || !store.watches[key]) {
    return { watched: false, watchCount: 0, lastWatchedAt: 0 };
  }
  const entry = store.watches[key].watchesByUser && store.watches[key].watchesByUser[cleanEm];
  if (!entry) return { watched: false, watchCount: 0, lastWatchedAt: 0 };
  return {
    watched: Number(entry.watchCount || 0) > 0,
    watchCount: Number(entry.watchCount || 0),
    lastWatchedAt: Number(entry.lastWatchedAt || 0)
  };
}

export function recordVideoWatchedFullyForUser(
  store: ClubEngagementStore,
  params: { item: Record<string, any>; email: string; name: string; role: string; method: 'auto' | 'manual' }
): { store: ClubEngagementStore; watchCount: number; totalClubWatches: number } {
  const { item, email, name, role, method } = params;
  const key = normalizeVideoEngagementKey(item);
  const cleanEm = String(email || '').trim().toLowerCase();
  if (!key || !cleanEm) return { store, watchCount: 0, totalClubWatches: 0 };

  const now = Date.now();
  const nextWatches = { ...(store.watches || {}) };
  const existing = nextWatches[key]
    ? {
        ...nextWatches[key],
        watchesByUser: { ...(nextWatches[key].watchesByUser || {}) }
      }
    : {
        videoKey: key,
        title: String(item.title || 'Training Video'),
        url: String(item.url || item.youtubeUrl || item.videoUrl || item.vimeoUrl || ''),
        watchesByUser: {},
        updatedAt: now
      };

  const prevUser = existing.watchesByUser[cleanEm];
  const nextCount = (prevUser ? Number(prevUser.watchCount || 0) : 0) + 1;
  existing.watchesByUser[cleanEm] = {
    email: cleanEm,
    name: String(name || (prevUser && prevUser.name) || cleanEm.split('@')[0]),
    role: String(role || (prevUser && prevUser.role) || 'Player'),
    watchCount: nextCount,
    lastWatchedAt: now,
    completedAt: (prevUser && prevUser.completedAt) || now,
    method
  };
  if (item.title) existing.title = String(item.title);
  if (item.url || item.youtubeUrl || item.videoUrl) {
    existing.url = String(item.url || item.youtubeUrl || item.videoUrl);
  }
  existing.updatedAt = now;
  nextWatches[key] = existing;

  const nextStore: ClubEngagementStore = {
    ...store,
    watches: nextWatches,
    updatedAt: now
  };
  saveClubEngagementLocal(nextStore);

  const totalClubWatches = Object.values(existing.watchesByUser).reduce(
    (sum, w) => sum + Math.max(0, Number(w.watchCount || 0)),
    0
  );
  return { store: nextStore, watchCount: nextCount, totalClubWatches };
}

export function getVideoWatchSummary(
  store: ClubEngagementStore | null | undefined,
  item: Record<string, any> | null | undefined
): { totalWatches: number; uniqueWatchers: number; watchers: UserVideoWatchEntry[] } {
  const key = normalizeVideoEngagementKey(item);
  if (!store || !key || !store.watches || !store.watches[key]) {
    return { totalWatches: 0, uniqueWatchers: 0, watchers: [] };
  }
  const bucket = store.watches[key];
  const watchers = Object.values(bucket.watchesByUser || {}).sort(
    (a, b) => Number(b.lastWatchedAt || 0) - Number(a.lastWatchedAt || 0)
  );
  const totalWatches = watchers.reduce((sum, w) => sum + Math.max(0, Number(w.watchCount || 0)), 0);
  return { totalWatches, uniqueWatchers: watchers.length, watchers };
}

export function computeTeamEngagementStats(
  store: ClubEngagementStore | null | undefined,
  teamName: string,
  savedSessions: SessionRecord[],
  rosterPlayers: PlayerRecord[]
): {
  byPlayerKey: Record<string, { sessionsReviewed: number; videosWatchedFully: number }>;
  totalSessionReviews: number;
  totalFullVideoWatches: number;
} {
  const byPlayerKey: Record<string, { sessionsReviewed: number; videosWatchedFully: number }> = {};
  if (!store) return { byPlayerKey, totalSessionReviews: 0, totalFullVideoWatches: 0 };

  const normNameToKey = new Map<string, string>();
  (Array.isArray(rosterPlayers) ? rosterPlayers : []).forEach(p => {
    if (!p || !p.name) return;
    const key = String(p.name).trim().toLowerCase();
    normNameToKey.set(key, key);
    byPlayerKey[key] = { sessionsReviewed: 0, videosWatchedFully: 0 };
  });

  const resolveRosterKey = (email: string, name: string): string | null => {
    const cleanName = String(name || '').trim().toLowerCase();
    if (cleanName && normNameToKey.has(cleanName)) return normNameToKey.get(cleanName)!;
    const cleanEm = String(email || '').trim().toLowerCase();
    if (cleanEm) {
      const localPart = cleanEm.split('@')[0];
      for (const [rKey] of normNameToKey.entries()) {
        if (rKey === localPart || rKey.includes(localPart) || cleanName.includes(rKey)) {
          return rKey;
        }
      }
    }
    return null;
  };

  let totalSessionReviews = 0;
  const teamSessIds = new Set((Array.isArray(savedSessions) ? savedSessions : []).map(s => s && s.id).filter(Boolean));
  Object.keys(store.reviews || {}).forEach(sessId => {
    const bucket = store.reviews[sessId];
    if (!bucket) return;
    const matchesTeam =
      teamSessIds.has(sessId) ||
      (teamName && bucket.teamName && bucket.teamName.toLowerCase() === teamName.toLowerCase());
    if (!matchesTeam) return;
    Object.values(bucket.reviewsByUser || {}).forEach(rev => {
      totalSessionReviews++;
      const matched = resolveRosterKey(rev.email, rev.name);
      if (matched && byPlayerKey[matched]) {
        byPlayerKey[matched].sessionsReviewed++;
      }
    });
  });

  let totalFullVideoWatches = 0;
  Object.values(store.watches || {}).forEach(bucket => {
    if (!bucket || !bucket.watchesByUser) return;
    Object.values(bucket.watchesByUser).forEach(w => {
      const cnt = Math.max(0, Number(w.watchCount || 0));
      if (cnt <= 0) return;
      const matched = resolveRosterKey(w.email, w.name);
      if (matched && byPlayerKey[matched]) {
        byPlayerKey[matched].videosWatchedFully += cnt;
        totalFullVideoWatches += cnt;
      } else if (String(w.role || '').toLowerCase() === 'player') {
        totalFullVideoWatches += cnt;
      }
    });
  });

  return { byPlayerKey, totalSessionReviews, totalFullVideoWatches };
}
