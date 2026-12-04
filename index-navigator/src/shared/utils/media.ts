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
  kind: 'youtube' | 'vimeo' | 'file';
  id: string;
  hash?: string;
  url: string;
  embedUrl: string;
  thumbUrl: string;
  badgeText: string;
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

export function extractYouTubeMeta(rawUrl: unknown): YouTubeMeta | null {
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
  return {
    id: vidId,
    startSeconds,
    embedUrl:
      'https://www.youtube.com/embed/' +
      encodeURIComponent(vidId) +
      '?rel=0&playsinline=1&modestbranding=1&enablejsapi=1' +
      originParam +
      (startSeconds > 0 ? '&start=' + startSeconds : ''),
    watchUrl: 'https://www.youtube.com/watch?v=' + encodeURIComponent(vidId) + (startSeconds > 0 ? '&t=' + startSeconds + 's' : '')
  };
}

export function deriveChannelLabelFromUrl(rawUrl: unknown): string {
  const safe = sanitizeExternalHttpUrl(rawUrl);
  if (!safe) return '';
  try {
    const parsed = new URL(safe);
    const handleMatch = parsed.pathname.match(/\/(@[A-Za-z0-9_.-]+)/);
    if (handleMatch) return handleMatch[1];
    const customMatch = parsed.pathname.match(/\/(?:c|user|channel)\/([^/]+)/i);
    if (customMatch) return customMatch[1];
    return parsed.hostname.replace(/^www\./, '');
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

export function normalizeVideoEmbedUrl(rawUrl: unknown): string {
  const u = String(rawUrl || '').trim();
  if (!u) return '';
  const vimeoMeta = extractVimeoMeta(u);
  if (vimeoMeta) {
    return 'https://player.vimeo.com/video/' + vimeoMeta.id +
      (vimeoMeta.hash ? '?h=' + encodeURIComponent(vimeoMeta.hash) + '&' : '?') +
      'api=1&player_id=afcVimeoPlayer&autoplay=1&title=0&byline=0&portrait=0&badge=0&vimeo_logo=0&pip=0&controls=0&dnt=1&playsinline=1&transparent=0';
  }
  const ytMatch = u.match(/(?:youtube\.com\/(?:watch\?.*v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
  if (ytMatch) {
    const originParam =
      typeof window !== 'undefined' && window.location && /^https?:/i.test(window.location.origin)
        ? '&origin=' + encodeURIComponent(window.location.origin)
        : '';
    return 'https://www.youtube.com/embed/' + ytMatch[1] + '?autoplay=1&rel=0&playsinline=1&enablejsapi=1' + originParam;
  }
  const driveFileMatch = u.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/);
  if (driveFileMatch) {
    return 'https://drive.google.com/file/d/' + driveFileMatch[1] + '/preview';
  }
  const driveIdParam = u.match(/drive\.google\.com\/(?:open|uc)\?.*id=([A-Za-z0-9_-]+)/);
  if (driveIdParam) {
    return 'https://drive.google.com/file/d/' + driveIdParam[1] + '/preview';
  }
  return u;
}

export function isEmbeddableVideoSource(rawUrl: unknown): boolean {
  const u = String(rawUrl || '').trim();
  if (!u) return false;
  if (isDirectVideoFile(u)) return true;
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

  const tryPush = (rawUrl: unknown, rawLabel: unknown, isPrimary: boolean, id?: string, channelName?: string, channelUrl?: string) => {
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
      channelUrl: String(channelUrl || '').trim() || undefined
    });
  };

  const explicit = String(item.videoUrl || item.youtubeUrl || item.vimeoUrl || '').trim();
  const gifFallback = String(item.gifUrl || '').trim();
  const primaryUrl = explicit || (extractYouTubeMeta(gifFallback) || extractVimeoMeta(gifFallback) || isDirectVideoFile(gifFallback) ? gifFallback : '');
  if (primaryUrl) {
    tryPush(primaryUrl, item.primaryVideoLabel || 'Primary Clip', true, 'primary', String(item.channelName || ''), String(item.channelUrl || ''));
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
        typeof rec.channelUrl === 'string' ? rec.channelUrl : undefined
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
  if (extractYouTubeMeta(gifFallback) || extractVimeoMeta(gifFallback) || isDirectVideoFile(gifFallback)) {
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
  return String(rawUrl || '').trim().toLowerCase();
}

export function extractGoogleDriveFileId(rawUrl: unknown): string {
  const u = String(rawUrl || '').trim();
  if (!u) return '';
  const m = u.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i) ||
    u.match(/drive\.google\.com\/(?:open|uc|thumbnail)\?.*id=([A-Za-z0-9_-]+)/i) ||
    u.match(/lh3\.googleusercontent\.com\/d\/([A-Za-z0-9_-]+)/i);
  return m ? m[1] : '';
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
  const hostedPreview = isHostedPreviewEnvironment();
  pathsToTry.forEach(p => {
    const enc = encodeRelativeAssetPath(p);
    if (!hostedPreview) {
      urls.push(enc);
    }
    urls.push('https://' + GITHUB_REPO_OWNER + '.github.io/' + GITHUB_REPO_NAME + '/' + enc);
    urls.push('https://raw.githubusercontent.com/' + GITHUB_REPO_OWNER + '/' + GITHUB_REPO_NAME + '/main/' + enc);
    urls.push('https://raw.githubusercontent.com/' + GITHUB_REPO_OWNER + '/' + GITHUB_REPO_NAME + '/master/' + enc);
  });
  return Array.from(new Set(urls));
}

export function resolveDrillMediaUrl(rawUrl: unknown): string {
  const u = String(rawUrl || '').trim();
  if (!u) return '';
  if (/^(data:|blob:)/i.test(u)) return u;

  const driveId = extractGoogleDriveFileId(u);
  if (driveId) {
    return 'https://lh3.googleusercontent.com/d/' + driveId;
  }

  const ghCandidates = buildGitHubDrillCandidateUrls(u);
  if (ghCandidates.length > 0) {
    return ghCandidates[0];
  }

  if (/^https?:/i.test(u)) {
    if (/dropbox\.com/i.test(u)) {
      return u.replace(/[?&]dl=0/i, '?raw=1').replace(/www\.dropbox\.com/i, 'dl.dropboxusercontent.com');
    }
    return u;
  }

  return u;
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
        if (/youtube\.com|youtu\.be/i.test(url)) label = 'YouTube Warm-Up Video';
        else if (/vimeo\.com/i.test(url)) label = 'Vimeo Warm-Up Video';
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
