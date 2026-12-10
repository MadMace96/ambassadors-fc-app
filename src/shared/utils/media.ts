import { GITHUB_REPO_NAME, GITHUB_REPO_OWNER } from '../constants.ts';
import { isHostedPreviewEnvironment } from './text.ts';

export interface YouTubeMeta {
  id: string;
  startSeconds: number;
  embedUrl: string;
  watchUrl: string;
}

export interface VimeoMeta {
  id: string;
  hash: string;
}

export interface DrillVideoMeta {
  kind: 'youtube' | 'vimeo' | 'instagram' | 'facebook' | 'file';
  id: string;
  hash?: string;
  url: string;
  embedUrl: string;
  thumbUrl: string;
  badgeText: string;
}

export interface InstagramMeta {
  kind: 'post' | 'reel' | 'tv';
  id: string;
  watchUrl: string;
  embedUrl: string;
  creatorHandle?: string;
  creatorUrl?: string;
}

export interface FacebookMeta {
  kind: 'reel' | 'video' | 'share' | 'watch';
  id: string;
  watchUrl: string;
  embedUrl: string;
  creatorSlug?: string;
  creatorUrl?: string;
}

export interface ReferenceLinkItem {
  label: string;
  url: string;
}

export function formatPlaybackTime(totalSecs: unknown): string {
  const s = Math.max(0, Math.floor(Number(totalSecs) || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return mins + ':' + (secs < 10 ? '0' : '') + secs;
}

export function sanitizeExternalHttpUrl(rawUrl: unknown): string {
  let u = String(rawUrl || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u) && /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(u)) {
    u = 'https://' + u;
  }
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.href;
  } catch {
    return '';
  }
}

export function extractYouTubeMeta(rawUrl: unknown, defaultMuted?: boolean): YouTubeMeta | null {
  const safe = sanitizeExternalHttpUrl(rawUrl);
  if (!safe) return null;
  const m = safe.match(/(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/i);
  if (!m) return null;
  const vidId = m[1];
  let startSeconds = 0;
  const tMatch = safe.match(/[?&](?:t|start)=([0-9hms]+)/i);
  if (tMatch) {
    const rawT = tMatch[1].toLowerCase();
    if (/^\d+$/.test(rawT)) {
      startSeconds = parseInt(rawT, 10) || 0;
    } else {
      const h = (rawT.match(/(\d+)h/) || [])[1];
      const min = (rawT.match(/(\d+)m/) || [])[1];
      const sec = (rawT.match(/(\d+)s/) || [])[1];
      startSeconds = (parseInt(h || '0', 10) * 3600) + (parseInt(min || '0', 10) * 60) + parseInt(sec || '0', 10);
    }
  }
  const originParam =
    typeof window !== 'undefined' && window.location && /^https?:/i.test(window.location.origin)
      ? '&origin=' + encodeURIComponent(window.location.origin)
      : '';
  const muteParam = typeof defaultMuted === 'boolean' ? (defaultMuted ? '&mute=1' : '&mute=0') : '';
  return {
    id: vidId,
    startSeconds,
    embedUrl:
      'https://www.youtube.com/embed/' +
      encodeURIComponent(vidId) +
      '?rel=0&playsinline=1&modestbranding=1&enablejsapi=1' +
      originParam +
      muteParam +
      (startSeconds > 0 ? '&start=' + startSeconds : ''),
    watchUrl: 'https://www.youtube.com/watch?v=' + encodeURIComponent(vidId) + (startSeconds > 0 ? '&t=' + startSeconds + 's' : '')
  };
}

const INSTAGRAM_RESERVED_SEGMENTS = new Set([
  'p',
  'reel',
  'reels',
  'tv',
  'stories',
  'explore',
  'accounts',
  'direct'
]);

const FACEBOOK_RESERVED_SEGMENTS = new Set([
  'watch',
  'reel',
  'videos',
  'share',
  'events',
  'groups',
  'pages',
  'photo',
  'photos',
  'story.php',
  'permalink.php',
  'plugins'
]);

export function extractInstagramMeta(rawUrl: unknown): InstagramMeta | null {
  const safe = sanitizeExternalHttpUrl(rawUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    if (!/(?:^|\.)instagram\.com$/i.test(host) && !/(?:^|\.)instagr\.am$/i.test(host)) {
      return null;
    }
    const segs = parsed.pathname.split('/').filter(Boolean);
    let creatorHandle = '';
    let idx = 0;
    if (segs[0] && !INSTAGRAM_RESERVED_SEGMENTS.has(segs[0].toLowerCase())) {
      creatorHandle = '@' + segs[0].replace(/^@+/, '');
      idx = 1;
    }
    const typeSeg = (segs[idx] || '').toLowerCase();
    const idSeg = segs[idx + 1] || '';
    if ((typeSeg === 'p' || typeSeg === 'reel' || typeSeg === 'reels' || typeSeg === 'tv') && idSeg) {
      const cleanId = idSeg.replace(/[^A-Za-z0-9_-]/g, '');
      if (!cleanId) return null;
      const canonicalKind = typeSeg === 'tv' ? 'tv' : typeSeg === 'p' ? 'p' : 'reel';
      const watchUrl = 'https://www.instagram.com/' + canonicalKind + '/' + encodeURIComponent(cleanId) + '/';
      return {
        kind: typeSeg === 'tv' ? 'tv' : typeSeg === 'p' ? 'post' : 'reel',
        id: cleanId,
        watchUrl,
        embedUrl: watchUrl + 'embed/',
        ...(creatorHandle
          ? {
              creatorHandle,
              creatorUrl: 'https://www.instagram.com/' + encodeURIComponent(creatorHandle.slice(1)) + '/'
            }
          : {})
      };
    }
    if (creatorHandle) {
      const profileUrl = 'https://www.instagram.com/' + encodeURIComponent(creatorHandle.slice(1)) + '/';
      return {
        kind: 'post',
        id: creatorHandle.slice(1),
        watchUrl: profileUrl,
        embedUrl: '',
        creatorHandle,
        creatorUrl: profileUrl
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function extractFacebookMeta(rawUrl: unknown): FacebookMeta | null {
  const safe = sanitizeExternalHttpUrl(rawUrl);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    if (!/(?:^|\.)(?:facebook\.com|fb\.watch)$/i.test(host)) {
      return null;
    }
    if (/(?:^|\.)fb\.watch$/i.test(host)) {
      const shortId = parsed.pathname.split('/').filter(Boolean)[0] || '';
      if (!shortId) return null;
      return {
        kind: 'watch',
        id: shortId,
        watchUrl: safe,
        embedUrl: 'https://www.facebook.com/plugins/video.php?href=' + encodeURIComponent(safe) + '&show_text=false'
      };
    }
    const segs = parsed.pathname.split('/').filter(Boolean);
    const firstLower = (segs[0] || '').toLowerCase();
    let creatorSlug = '';
    if (segs[0] && !FACEBOOK_RESERVED_SEGMENTS.has(firstLower)) {
      creatorSlug = segs[0];
    }
    const vParam = parsed.searchParams.get('v') || '';
    const reelMatch = parsed.pathname.match(/\/reel\/([^/?#]+)/i);
    const videosMatch = parsed.pathname.match(/\/videos\/(?:[^/]+\/)?(\d+[^/?#]*)/i);
    const shareMatch = parsed.pathname.match(/\/share\/(?:r|v)\/([^/?#]+)/i);
    const id = vParam || (reelMatch && reelMatch[1]) || (videosMatch && videosMatch[1]) || (shareMatch && shareMatch[1]) || '';
    if (!id && firstLower !== 'watch') return null;
    const kind: FacebookMeta['kind'] = reelMatch ? 'reel' : shareMatch ? 'share' : firstLower === 'watch' ? 'watch' : 'video';
    return {
      kind,
      id: id || 'watch',
      watchUrl: safe,
      embedUrl: 'https://www.facebook.com/plugins/video.php?href=' + encodeURIComponent(safe) + '&show_text=false',
      ...(creatorSlug
        ? {
            creatorSlug,
            creatorUrl: 'https://www.facebook.com/' + encodeURIComponent(creatorSlug)
          }
        : {})
    };
  } catch {
    return null;
  }
}

export function deriveChannelLabelFromUrl(rawUrl: unknown): string {
  const safe = sanitizeExternalHttpUrl(rawUrl);
  if (!safe) return '';
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    const handleMatch = parsed.pathname.match(/\/(@[A-Za-z0-9_.-]+)/);
    if (handleMatch) return handleMatch[1];
    const customMatch = parsed.pathname.match(/\/(?:c|user|channel)\/([^/]+)/i);
    if (customMatch) return customMatch[1];
    if (/(?:^|\.)instagram\.com$/i.test(host)) {
      const segs = parsed.pathname.split('/').filter(Boolean);
      if (segs[0] && !INSTAGRAM_RESERVED_SEGMENTS.has(segs[0].toLowerCase())) {
        return '@' + segs[0].replace(/^@+/, '');
      }
    }
    if (/(?:^|\.)facebook\.com$/i.test(host)) {
      const segs = parsed.pathname.split('/').filter(Boolean);
      if (segs[0] && !FACEBOOK_RESERVED_SEGMENTS.has(segs[0].toLowerCase())) {
        return segs[0];
      }
    }
    return host.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function isVimeoSourceUrl(rawUrl: unknown): boolean {
  return /vimeo\.com/i.test(String(rawUrl || '').trim());
}

export function extractVimeoMeta(rawUrl: unknown): VimeoMeta | null {
  const u = String(rawUrl || '').trim();
  if (!u) return null;
  const vimeoMatch = u.match(/vimeo\.com\/(?:manage\/videos\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/|video\/)?(\d+)(?:\/([A-Za-z0-9]+))?/i);
  if (!vimeoMatch) return null;
  const vidId = vimeoMatch[1];
  const privacyHash = vimeoMatch[2];
  const existingH = u.match(/[?&]h=([A-Za-z0-9]+)/i);
  const hashVal = privacyHash || (existingH ? existingH[1] : '');
  return { id: vidId, hash: hashVal };
}

export function isDirectVideoFile(rawUrl: unknown): boolean {
  return /\.(mp4|webm|ogg|mov)(\?.*)?$/i.test(String(rawUrl || '').trim());
}

export function normalizeVideoEmbedUrl(rawUrl: unknown, defaultMuted?: boolean): string {
  const u = String(rawUrl || '').trim();
  if (!u) return '';
  const vimeoMeta = extractVimeoMeta(u);
  if (vimeoMeta) {
    const mutedParam = defaultMuted === true ? '&muted=1' : defaultMuted === false ? '&muted=0' : '';
    return 'https://player.vimeo.com/video/' + vimeoMeta.id +
      (vimeoMeta.hash ? '?h=' + encodeURIComponent(vimeoMeta.hash) + '&' : '?') +
      'api=1&player_id=afcVimeoPlayer&autoplay=1&title=0&byline=0&portrait=0&badge=0&vimeo_logo=0&pip=0&controls=0&dnt=1&playsinline=1&transparent=0' +
      mutedParam;
  }
  const ytMatch = u.match(/(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  if (ytMatch) {
    const originParam =
      typeof window !== 'undefined' && window.location && /^https?:/i.test(window.location.origin)
        ? '&origin=' + encodeURIComponent(window.location.origin)
        : '';
    const muteParam = typeof defaultMuted === 'boolean' ? (defaultMuted ? '&mute=1' : '&mute=0') : '';
    return 'https://www.youtube.com/embed/' + ytMatch[1] + '?autoplay=1&rel=0&playsinline=1&enablejsapi=1' + originParam + muteParam;
  }
  const driveFileMatch = u.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/);
  if (driveFileMatch) {
    return 'https://drive.google.com/file/d/' + driveFileMatch[1] + '/preview';
  }
  const driveIdParam = u.match(/drive\.google\.com\/(?:open|uc)\?.*id=([A-Za-z0-9_-]+)/);
  if (driveIdParam) {
    return 'https://drive.google.com/file/d/' + driveIdParam[1] + '/preview';
  }
  const igMeta = extractInstagramMeta(u);
  if (igMeta) return igMeta.embedUrl;
  const fbMeta = extractFacebookMeta(u);
  if (fbMeta) return fbMeta.embedUrl;
  return u;
}

export function isEmbeddableVideoSource(rawUrl: unknown): boolean {
  const u = String(rawUrl || '').trim();
  if (!u) return false;
  if (isDirectVideoFile(u)) return true;
  if (extractInstagramMeta(u) || extractFacebookMeta(u)) return true;
  return /(?:youtube\.com|youtu\.be|drive\.google\.com\/(?:file\/d\/|(?:open|uc)\?.*id=)|vimeo\.com)/i.test(u);
}

export interface ResolvedDrillVideoVariation {
  id?: string;
  label: string;
  url: string;
  meta: DrillVideoMeta;
  isPrimary: boolean;
  channelName?: string;
  channelUrl?: string;
  defaultMuted?: boolean;
}

export function resolveVideoMetaFromUrl(rawUrl: unknown, thumbUrl = ''): DrillVideoMeta | null {
  const cleanUrl = String(rawUrl || '').trim();
  if (!cleanUrl) return null;
  const ytMeta = extractYouTubeMeta(cleanUrl);
  if (ytMeta) {
    return {
      kind: 'youtube',
      id: ytMeta.id,
      url: ytMeta.watchUrl,
      embedUrl: ytMeta.embedUrl,
      thumbUrl: 'https://i.ytimg.com/vi/' + encodeURIComponent(ytMeta.id) + '/hqdefault.jpg',
      badgeText: '&#9654; YouTube'
    };
  }
  const vimeoMeta = extractVimeoMeta(cleanUrl);
  if (vimeoMeta) {
    const safeVimeo = sanitizeExternalHttpUrl(cleanUrl) || cleanUrl;
    return {
      kind: 'vimeo',
      id: vimeoMeta.id,
      hash: vimeoMeta.hash || '',
      url: safeVimeo,
      embedUrl: normalizeVideoEmbedUrl(safeVimeo),
      thumbUrl: String(thumbUrl || '').trim(),
      badgeText: '&#9654; Video Drill'
    };
  }
  const igMeta = extractInstagramMeta(cleanUrl);
  if (igMeta) {
    return {
      kind: 'instagram',
      id: igMeta.id,
      url: igMeta.watchUrl,
      embedUrl: igMeta.embedUrl,
      thumbUrl: String(thumbUrl || '').trim(),
      badgeText: '&#9654; Instagram'
    };
  }
  const fbMeta = extractFacebookMeta(cleanUrl);
  if (fbMeta) {
    return {
      kind: 'facebook',
      id: fbMeta.id,
      url: fbMeta.watchUrl,
      embedUrl: fbMeta.embedUrl,
      thumbUrl: String(thumbUrl || '').trim(),
      badgeText: '&#9654; Facebook'
    };
  }
  if (isDirectVideoFile(cleanUrl)) {
    const safeFile = sanitizeExternalHttpUrl(cleanUrl);
    if (safeFile) {
      return {
        kind: 'file',
        id: '',
        url: safeFile,
        embedUrl: safeFile,
        thumbUrl: String(thumbUrl || '').trim(),
        badgeText: '&#9654; Video'
      };
    }
  }
  return null;
}

export function getDrillVideoVariations(item: Record<string, unknown> | null | undefined): ResolvedDrillVideoVariation[] {
  if (!item) return [];
  const results: ResolvedDrillVideoVariation[] = [];
  const seenKeys = new Set<string>();
  const thumbUrl = String(item.thumbUrl || '').trim();

  const tryPush = (
    rawUrl: unknown,
    rawLabel: unknown,
    isPrimary: boolean,
    id?: string,
    channelName?: string,
    channelUrl?: string,
    defaultMuted?: boolean
  ) => {
    const clean = String(rawUrl || '').trim();
    if (!clean) return;
    const meta = resolveVideoMetaFromUrl(clean, isPrimary ? thumbUrl : '');
    if (!meta) return;
    const dedupeKey = canonicalDrillMediaId(meta.url || clean);
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    const defaultLabel = isPrimary ? 'Primary Clip' : 'Variation ' + (results.length + 1);
    results.push({
      id: id || undefined,
      label: String(rawLabel || '').trim() || defaultLabel,
      url: meta.url,
      meta,
      isPrimary,
      channelName: String(channelName || '').trim() || undefined,
      channelUrl: String(channelUrl || '').trim() || undefined,
      ...(typeof defaultMuted === 'boolean' ? { defaultMuted } : {})
    });
  };

  const explicit = String(item.videoUrl || item.youtubeUrl || item.vimeoUrl || '').trim();
  const gifFallback = String(item.gifUrl || '').trim();
  const isFallbackVideo =
    extractYouTubeMeta(gifFallback) ||
    extractVimeoMeta(gifFallback) ||
    extractInstagramMeta(gifFallback) ||
    extractFacebookMeta(gifFallback) ||
    isDirectVideoFile(gifFallback);
  const primaryUrl = explicit || (isFallbackVideo ? gifFallback : '');
  if (primaryUrl) {
    tryPush(
      primaryUrl,
      item.primaryVideoLabel || 'Primary Clip',
      true,
      'primary',
      String(item.channelName || ''),
      String(item.channelUrl || ''),
      typeof item.defaultMuted === 'boolean' ? item.defaultMuted : undefined
    );
  }

  const rawVariations = Array.isArray(item.videoVariations) ? item.videoVariations : [];
  rawVariations.forEach((v: unknown, idx: number) => {
    if (!v) return;
    if (typeof v === 'string') {
      tryPush(v, 'Variation ' + (idx + (primaryUrl ? 2 : 1)), results.length === 0);
      return;
    }
    if (typeof v === 'object') {
      const rec = v as Record<string, unknown>;
      tryPush(
        rec.url || rec.videoUrl || rec.youtubeUrl || '',
        rec.label || rec.title || '',
        results.length === 0 && !primaryUrl,
        typeof rec.id === 'string' ? rec.id : undefined,
        typeof rec.channelName === 'string' ? rec.channelName : undefined,
        typeof rec.channelUrl === 'string' ? rec.channelUrl : undefined,
        typeof rec.defaultMuted === 'boolean' ? rec.defaultMuted : undefined
      );
    }
  });

  return results;
}

export function getDrillVideoUrl(item: Record<string, unknown> | null | undefined): string {
  if (!item) return '';
  const explicit = String(item.videoUrl || item.youtubeUrl || item.vimeoUrl || '').trim();
  if (explicit) return explicit;
  const gifFallback = String(item.gifUrl || '').trim();
  if (
    extractYouTubeMeta(gifFallback) ||
    extractVimeoMeta(gifFallback) ||
    extractInstagramMeta(gifFallback) ||
    extractFacebookMeta(gifFallback) ||
    isDirectVideoFile(gifFallback)
  ) {
    return gifFallback;
  }
  const variations = getDrillVideoVariations(item);
  return variations.length > 0 ? variations[0].url : '';
}

export function getDrillVideoMeta(item: Record<string, unknown> | null | undefined): DrillVideoMeta | null {
  const variations = getDrillVideoVariations(item);
  if (variations.length > 0) return variations[0].meta;
  const rawUrl = getDrillVideoUrl(item);
  return resolveVideoMetaFromUrl(rawUrl, String((item && item.thumbUrl) || '').trim());
}

export function canonicalDrillMediaId(rawUrl: unknown): string {
  const vm = extractVimeoMeta(rawUrl);
  if (vm) return 'vimeo:' + vm.id;
  const ym = extractYouTubeMeta(rawUrl);
  if (ym) return 'yt:' + ym.id;
  const ig = extractInstagramMeta(rawUrl);
  if (ig) return 'ig:' + ig.id;
  const fb = extractFacebookMeta(rawUrl);
  if (fb) return 'fb:' + fb.id;
  return String(rawUrl || '').trim().toLowerCase();
}

export function extractGoogleDriveFileId(rawUrl: unknown): string {
  const u = String(rawUrl || '').trim();
  if (!u) return '';
  if (/^[A-Za-z0-9_-]{18,120}$/.test(u) && !u.includes('/') && !u.includes('.')) {
    return u;
  }
  const m =
    u.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i) ||
    u.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?.*id=([A-Za-z0-9_-]+)/i) ||
    u.match(/lh\d*\.googleusercontent\.com\/d\/([A-Za-z0-9_-]+)/i) ||
    u.match(/\/api\/drive-media-proxy\?.*id=([A-Za-z0-9_-]+)/i);
  return m ? m[1] : '';
}

export function extractGoogleDriveFolderId(rawUrlOrId: unknown): string {
  const clean = String(rawUrlOrId || '').trim();
  if (!clean) return '';
  if (/^[A-Za-z0-9_-]{10,120}$/.test(clean) && !clean.includes('/') && !clean.includes('.')) {
    return clean;
  }
  const m =
    clean.match(/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?)?folders\/([A-Za-z0-9_-]{10,120})/i) ||
    clean.match(/drive\.google\.com\/(?:embeddedfolderview|open)\?.*id=([A-Za-z0-9_-]{10,120})/i);
  return m ? m[1] : '';
}

export function normalizeDriveFolderUrl(folderId: string): string {
  const clean = extractGoogleDriveFolderId(folderId) || String(folderId || '').trim();
  return clean ? 'https://drive.google.com/drive/folders/' + encodeURIComponent(clean) : '';
}

export function buildDriveInlineImageCandidates(fileId: unknown): string[] {
  const id = extractGoogleDriveFileId(fileId) || String(fileId || '').trim();
  if (!id || !/^[A-Za-z0-9_-]{10,120}$/.test(id)) return [];
  const enc = encodeURIComponent(id);
  const canUseSameOriginProxy =
    typeof window !== 'undefined' &&
    /^https?:/i.test(window.location.protocol) &&
    !/github\.io$/i.test(String(window.location.hostname || ''));
  const proxyUrl = '/api/drive-media-proxy?id=' + enc;
  const directCandidates = [
    'https://lh3.googleusercontent.com/d/' + enc + '=w1000',
    'https://lh3.googleusercontent.com/d/' + enc,
    'https://drive.google.com/uc?export=view&id=' + enc,
    'https://drive.google.com/thumbnail?id=' + enc + '&sz=w1000'
  ];
  return canUseSameOriginProxy ? [proxyUrl, ...directCandidates] : [...directCandidates, proxyUrl];
}

export function normalizeMediaFilenameKey(raw: unknown): string {
  let s = String(raw || '').trim();
  if (!s) return '';
  try {
    s = decodeURIComponent(s);
  } catch {
    // keep raw string
  }
  const base = (s.split(/[?#]/)[0].split('/').pop() || s).trim().toLowerCase();
  return base.replace(/[\s_]+/g, ' ').trim();
}

export function normalizeMediaStemKey(raw: unknown): string {
  const base = normalizeMediaFilenameKey(raw);
  if (!base) return '';
  return base
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[^a-z0-9]+/g, '');
}

export function tokenizeMediaKey(raw: unknown): string[] {
  const base = normalizeMediaFilenameKey(raw).replace(/\.[a-z0-9]{2,5}$/i, '');
  if (!base) return [];
  const stop = new Set(['the', 'and', 'with', 'for', 'drill', 'drills', 'gif', 'png', 'jpg']);
  return Array.from(
    new Set(
      base
        .split(/[^a-z0-9]+/)
        .map(t => t.trim())
        .filter(t => t.length >= 2 && !stop.has(t))
    )
  );
}

export interface DriveMediaLookupQuery {
  rawPath?: string;
  driveFileId?: string;
  driveFileName?: string;
  title?: string;
}

export type DriveMediaLookupResolver = (
  query: DriveMediaLookupQuery
) => { id: string; name: string; folderId?: string } | null;

export type LocalMediaLookupResolver = (
  query: DriveMediaLookupQuery
) => { relativeUrl: string; name: string } | null;

let registeredDriveMediaLookup: DriveMediaLookupResolver | null = null;
let registeredLocalMediaLookup: LocalMediaLookupResolver | null = null;
let registeredDriveBlobUrlResolver: ((fileId: string) => string) | null = null;

export function registerDriveMediaLookupResolver(fn: DriveMediaLookupResolver): void {
  registeredDriveMediaLookup = fn;
}

export function registerLocalMediaLookupResolver(fn: LocalMediaLookupResolver): void {
  registeredLocalMediaLookup = fn;
}

export function registerDriveBlobUrlResolver(fn: (fileId: string) => string): void {
  registeredDriveBlobUrlResolver = fn;
}

export function extractRepoRelativeDrillPath(rawUrl: unknown): string {
  const u = String(rawUrl || '').trim();
  if (!u) return '';
  const ghMatch = u.match(/^https?:\/\/(?:www\.)?(?:github\.com|raw\.githubusercontent\.com)\/[^/]+\/[^/]+\/(?:(?:blob|raw)\/)?[^/]+\/(.+)$/i);
  if (ghMatch) {
    const rawPath = ghMatch[1].split('?')[0];
    try { return decodeURIComponent(rawPath).replace(/^\.?\//, ''); } catch { return rawPath.replace(/^\.?\//, ''); }
  }
  const pagesMatch = u.match(/^https?:\/\/[^/]+\.github\.io\/[^/]+\/(.+)$/i);
  if (pagesMatch) {
    const rawPath = pagesMatch[1].split('?')[0];
    try { return decodeURIComponent(rawPath).replace(/^\.?\//, ''); } catch { return rawPath.replace(/^\.?\//, ''); }
  }
  if (!/^https?:/i.test(u) && !/^(data:|blob:)/i.test(u)) {
    try { return decodeURIComponent(u).replace(/^\.?\//, ''); } catch { return u.replace(/^\.?\//, ''); }
  }
  return '';
}

export function encodeRelativeAssetPath(relPath: unknown): string {
  return String(relPath || '').replace(/^\.?\//, '').split('/').map(seg => encodeURIComponent(seg)).join('/');
}

export function buildGitHubDrillCandidateUrls(rawStr: unknown): string[] {
  const relPath = extractRepoRelativeDrillPath(rawStr);
  if (!relPath) return [];
  const fileNameOnly = relPath.split('/').pop() || relPath;
  const rootDrillsPath = 'drills/' + fileNameOnly;

  const pathsToTry = Array.from(new Set([
    relPath,
    rootDrillsPath,
    relPath.replace(/^Drills\//, 'drills/'),
    'drills/' + fileNameOnly.replace(/\s+/g, '-'),
    'drills/' + fileNameOnly.replace(/-/g, ' ')
  ]));

  const urls: string[] = [];
  const canUseSameOriginStatic =
    typeof window === 'undefined' ||
    (/^https?:/i.test(window.location.protocol) && !/github\.io$/i.test(String(window.location.hostname || '')));
  const hostedPreview = isHostedPreviewEnvironment();
  pathsToTry.forEach(p => {
    const enc = encodeRelativeAssetPath(p);
    if (canUseSameOriginStatic) {
      urls.push('/' + enc);
    } else if (!hostedPreview) {
      urls.push(enc);
    }
    urls.push('https://' + GITHUB_REPO_OWNER + '.github.io/' + GITHUB_REPO_NAME + '/' + enc);
    urls.push('https://raw.githubusercontent.com/' + GITHUB_REPO_OWNER + '/' + GITHUB_REPO_NAME + '/main/' + enc);
    urls.push('https://raw.githubusercontent.com/' + GITHUB_REPO_OWNER + '/' + GITHUB_REPO_NAME + '/master/' + enc);
  });
  return Array.from(new Set(urls));
}

export function resolveDrillMediaCandidates(input: {
  gifUrl?: unknown;
  driveFileId?: unknown;
  driveFileName?: unknown;
  title?: unknown;
}): { driveFileId: string; candidates: string[] } {
  const rawGif = String(input.gifUrl || '').trim();
  const rawDriveId = String(input.driveFileId || '').trim();
  const rawDriveName = String(input.driveFileName || '').trim();
  const rawTitle = String(input.title || '').trim();

  if (rawGif && /^(data:|blob:)/i.test(rawGif)) {
    return { driveFileId: '', candidates: [rawGif] };
  }

  let matchedLocalUrl = '';
  if (registeredLocalMediaLookup) {
    const localHit = registeredLocalMediaLookup({
      rawPath: rawGif,
      driveFileId: rawDriveId,
      driveFileName: rawDriveName,
      title: rawTitle
    });
    if (localHit && localHit.relativeUrl) {
      matchedLocalUrl = localHit.relativeUrl;
    }
  }

  let matchedDriveId = extractGoogleDriveFileId(rawDriveId) || extractGoogleDriveFileId(rawGif);
  if (!matchedDriveId && registeredDriveMediaLookup) {
    const hit = registeredDriveMediaLookup({
      rawPath: rawGif,
      driveFileId: rawDriveId,
      driveFileName: rawDriveName,
      title: rawTitle
    });
    if (hit && hit.id) {
      matchedDriveId = hit.id;
    }
  }

  const candidates: string[] = [];
  if (matchedLocalUrl) {
    candidates.push(matchedLocalUrl);
  }
  if (matchedDriveId) {
    if (registeredDriveBlobUrlResolver) {
      const blobHit = registeredDriveBlobUrlResolver(matchedDriveId);
      if (blobHit) candidates.push(blobHit);
    }
    candidates.push(...buildDriveInlineImageCandidates(matchedDriveId));
  }

  if (rawGif && !matchedDriveId) {
    const isVideoLink = Boolean(
      extractYouTubeMeta(rawGif) ||
      extractVimeoMeta(rawGif) ||
      extractInstagramMeta(rawGif) ||
      extractFacebookMeta(rawGif) ||
      isDirectVideoFile(rawGif)
    );
    if (!isVideoLink) {
      const ghCandidates = buildGitHubDrillCandidateUrls(rawGif);
      if (ghCandidates.length > 0) {
        candidates.push(...ghCandidates);
      } else if (/^https?:/i.test(rawGif) && !extractGoogleDriveFileId(rawGif)) {
        if (/dropbox\.com/i.test(rawGif)) {
          candidates.push(rawGif.replace(/[?&]dl=0/i, '?raw=1').replace(/www\.dropbox\.com/i, 'dl.dropboxusercontent.com'));
        } else {
          candidates.push(rawGif);
        }
      }
    }
  }

  return {
    driveFileId: matchedDriveId,
    candidates: Array.from(new Set(candidates.filter(Boolean)))
  };
}

export function resolveDrillMediaUrl(
  rawUrl: unknown,
  extra?: { driveFileId?: unknown; driveFileName?: unknown; title?: unknown }
): string {
  const res = resolveDrillMediaCandidates({
    gifUrl: rawUrl,
    driveFileId: extra && extra.driveFileId,
    driveFileName: extra && extra.driveFileName,
    title: extra && extra.title
  });
  if (res.candidates.length > 0) return res.candidates[0];
  return String(rawUrl || '').trim();
}

export function parseReferenceLinks(rawStr: unknown): ReferenceLinkItem[] {
  return String(rawStr || '')
    .split(/[\r\n,;]+/)
    .map(s => s.trim())
    .filter(Boolean)
    .map((item): ReferenceLinkItem | null => {
      const urlMatch = item.match(/(https?:\/\/[^\s]+)/i);
      const url = urlMatch ? urlMatch[1] : (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(item) ? ('https://' + item) : '');
      if (!url) return null;
      let label = item.replace(url, '').replace(/^[-–—:|]+|[-–—:|]+$/g, '').trim();
      if (!label) {
        if (/youtube\.com|youtu\.be/i.test(url)) label = 'YouTube Video';
        else if (/vimeo\.com/i.test(url)) label = 'Vimeo Video';
        else if (/instagram\.com|instagr\.am/i.test(url)) label = 'Instagram Link';
        else if (/facebook\.com|fb\.watch/i.test(url)) label = 'Facebook Link';
        else if (/drive\.google\.com/i.test(url)) label = 'Google Drive Link';
        else {
          try { label = new URL(url).hostname.replace(/^www\./, ''); } catch { label = 'Reference Link'; }
        }
      }
      return { label, url };
    })
    .filter((item): item is ReferenceLinkItem => item !== null);
}

export function removeUrlFromReferenceLinks(rawStr: unknown, targetUrl: unknown): string {
  const targetNorm = String(targetUrl || '').trim();
  if (!targetNorm) return String(rawStr || '');
  const segments = String(rawStr || '').split(/[\r\n,;]+/).map(s => s.trim()).filter(Boolean);
  const kept = segments.filter(seg => {
    const parsed = parseReferenceLinks(seg);
    if (parsed.length > 0) {
      return !parsed.some(p => String(p.url || '').trim() === targetNorm);
    }
    return seg !== targetNorm;
  });
  return kept.join(', ');
}
