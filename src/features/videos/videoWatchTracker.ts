import { getTeamDocSlug } from '../../core/snapshotMerge.ts';

export type TrackedVideoKind = 'youtube' | 'vimeo' | 'instagram' | 'facebook' | 'file' | 'unknown';

const watchedSecondBuckets = new Set<number>();
let lastTrackedPlaybackSecond: number | null = null;
let ytLastPlaybackState: number | null = null;
let ytKnownDuration = 0;
let ytKnownCurrentTime = 0;
let activeVideoKind: TrackedVideoKind = 'unknown';
let activeVideoOpenedAt = 0;
let firstWatchScrubLock = false;
let maxReachedPlaybackSecond = 0;
let lastScrubWarnAt = 0;

export function resetWatchedPlaybackBuckets(): void {
  watchedSecondBuckets.clear();
  lastTrackedPlaybackSecond = null;
  ytLastPlaybackState = null;
  ytKnownDuration = 0;
  ytKnownCurrentTime = 0;
  firstWatchScrubLock = false;
  maxReachedPlaybackSecond = 0;
  lastScrubWarnAt = 0;
}

export function setFirstWatchScrubLock(locked: boolean, initialSec = 0): void {
  firstWatchScrubLock = Boolean(locked);
  maxReachedPlaybackSecond = Math.max(0, Number(initialSec) || 0);
  lastScrubWarnAt = 0;
}

export function isForwardScrubLocked(): boolean {
  return firstWatchScrubLock;
}

export function getMaxReachedPlaybackSecond(): number {
  return maxReachedPlaybackSecond;
}

export function updateMaxReachedPlaybackSecond(
  currentSec: number,
  durationSec: number,
  isScrubbing: boolean,
  isPaused: boolean
): void {
  if (isScrubbing || isPaused || !Number.isFinite(currentSec) || currentSec < 0) return;
  const capped = Number.isFinite(durationSec) && durationSec > 0 ? Math.min(durationSec, currentSec) : currentSec;
  if (capped <= maxReachedPlaybackSecond) return;
  if (capped - maxReachedPlaybackSecond <= 3.5) {
    maxReachedPlaybackSecond = capped;
  }
}

export function clampForwardSeek(targetSec: number, toleranceSec = 0.5): { clamped: number; blocked: boolean } {
  const safeTarget = Math.max(0, Number(targetSec) || 0);
  if (!firstWatchScrubLock) return { clamped: safeTarget, blocked: false };
  if (safeTarget > maxReachedPlaybackSecond + toleranceSec) {
    return { clamped: maxReachedPlaybackSecond, blocked: true };
  }
  return { clamped: safeTarget, blocked: false };
}

export function consumeForwardScrubWarning(): string | null {
  const now = Date.now();
  if (now - lastScrubWarnAt < 2500) return null;
  lastScrubWarnAt = now;
  return 'Watch through once before skipping ahead.';
}

export function setTrackedVideoContext(kind: TrackedVideoKind): void {
  activeVideoKind = kind || 'unknown';
  activeVideoOpenedAt = Date.now();
}

export function setTrackedYoutubePlaybackInfo(stateCode: number | null, duration?: number, currentTime?: number): void {
  if (typeof stateCode === 'number') {
    ytLastPlaybackState = stateCode;
  }
  if (typeof duration === 'number' && duration > 0) {
    ytKnownDuration = duration;
  }
  if (typeof currentTime === 'number' && Number.isFinite(currentTime) && currentTime >= 0) {
    ytKnownCurrentTime = currentTime;
  }
}

export function getTrackedYoutubePlaybackState(): number | null {
  return ytLastPlaybackState;
}

export function markScrubOrJumpBreak(): void {
  lastTrackedPlaybackSecond = null;
}

export function recordNaturalPlaybackProgress(
  currentSec: number,
  durationSec: number,
  isScrubbing: boolean,
  isPaused: boolean
): void {
  if (isScrubbing || isPaused || !Number.isFinite(durationSec) || durationSec <= 0) {
    lastTrackedPlaybackSecond = null;
    return;
  }
  updateMaxReachedPlaybackSecond(currentSec, durationSec, isScrubbing, isPaused);
  const secIdx = Math.floor(Math.max(0, Math.min(durationSec, currentSec)));
  const prev = lastTrackedPlaybackSecond;
  if (prev !== null && secIdx >= prev && secIdx - prev <= 3) {
    for (let s = prev; s <= secIdx; s++) {
      watchedSecondBuckets.add(s);
    }
  } else {
    watchedSecondBuckets.add(secIdx);
  }
  lastTrackedPlaybackSecond = secIdx;
}

export function hasEarnedAutoCompletion(currentSec: number, durationSec: number, ended: boolean): boolean {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return ended && watchedSecondBuckets.size >= 2;
  }
  if (durationSec <= 2) {
    return ended || currentSec >= durationSec * 0.9;
  }
  const requiredBuckets = Math.max(2, Math.floor(durationSec * 0.85));
  const atEndThreshold = ended || currentSec / durationSec >= 0.9;
  return atEndThreshold && watchedSecondBuckets.size >= requiredBuckets;
}

export function evaluateManualWatchEligibility(
  alreadyCompleted: boolean,
  metrics: { dur: number; cur: number }
): { allowed: boolean; message?: string } {
  if (alreadyCompleted) return { allowed: true };
  if (activeVideoKind === 'instagram' || activeVideoKind === 'facebook' || activeVideoKind === 'unknown') {
    const elapsedMs = Date.now() - (activeVideoOpenedAt || 0);
    if (elapsedMs < 4000) {
      return {
        allowed: false,
        message: 'Watch the clip briefly before marking it watched.'
      };
    }
    return { allowed: true };
  }
  const { dur } = metrics;
  if (!Number.isFinite(dur) || dur <= 0) {
    if (watchedSecondBuckets.size >= 3) return { allowed: true };
    return {
      allowed: false,
      message: 'Press play and watch the video through without skipping ahead to mark watched.'
    };
  }
  if (dur <= 2) {
    if (watchedSecondBuckets.size >= 1) return { allowed: true };
    return {
      allowed: false,
      message: 'Play the video before marking it watched.'
    };
  }
  const requiredBuckets = Math.max(2, Math.floor(dur * 0.7));
  if (watchedSecondBuckets.size >= requiredBuckets) {
    return { allowed: true };
  }
  const pctWatched = Math.min(99, Math.round((watchedSecondBuckets.size / dur) * 100));
  return {
    allowed: false,
    message:
      'Watch at least 70% of the clip without skipping ahead to mark watched (' +
      pctWatched +
      '% watched).'
  };
}

export function getTrackedYoutubeMetrics(): { dur: number; cur: number } {
  return { dur: ytKnownDuration || 0, cur: ytKnownCurrentTime || 0 };
}

export function getWatchedFilmHistoryKey(teamName: string): string {
  return 'afc_recent_watched_films_' + getTeamDocSlug(teamName || 'club');
}

export function loadRecentWatchedFilms(teamName: string): Array<Record<string, any>> {
  try {
    const raw = JSON.parse(localStorage.getItem(getWatchedFilmHistoryKey(teamName)) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function saveWatchedFilmInHistory(teamName: string, item: Record<string, any> | null | undefined): boolean {
  if (!item || (!item.title && !item.url)) return false;
  const key = getWatchedFilmHistoryKey(teamName);
  const list = loadRecentWatchedFilms(teamName);
  const entryTitle = String(item.title || 'Film Clip').trim();
  const entryUrl = String(item.url || '').trim();
  const filtered = list.filter(x => {
    if (!x) return false;
    if (entryUrl && x.url) return String(x.url).trim() !== entryUrl;
    return String(x.title || '').trim().toLowerCase() !== entryTitle.toLowerCase();
  });
  filtered.unshift({
    title: entryTitle,
    category: item.category || 'Team Talk Film',
    subCategory: item.subCategory || '',
    cue: item.cue || '',
    url: entryUrl,
    tags: Array.isArray(item.tags) ? item.tags.slice(0, 6) : [],
    watchedAt: Date.now()
  });
  try {
    localStorage.setItem(key, JSON.stringify(filtered.slice(0, 14)));
  } catch {
    // ignore storage errors
  }
  return true;
}

export function getFilmDedupeKey(item: Record<string, any> | null | undefined): string {
  if (!item) return '';
  const u = String(item.url || '').trim();
  const t = String(item.title || '').trim().toLowerCase();
  return u || t;
}

export function removeWatchedFilmFromHistory(teamName: string, item: Record<string, any> | null | undefined): boolean {
  if (!item) return false;
  const targetUrl = String(item.url || '').trim();
  const targetTitle = String(item.title || '').trim().toLowerCase();
  const key = getWatchedFilmHistoryKey(teamName);
  const list = loadRecentWatchedFilms(teamName);
  let removed = false;
  const next = list.filter(x => {
    if (!x) return false;
    const xUrl = String(x.url || '').trim();
    const xTitle = String(x.title || '').trim().toLowerCase();
    const isMatch = targetUrl && xUrl ? xUrl === targetUrl : xTitle === targetTitle;
    if (isMatch) {
      removed = true;
      return false;
    }
    return true;
  });
  if (removed) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  return removed;
}
