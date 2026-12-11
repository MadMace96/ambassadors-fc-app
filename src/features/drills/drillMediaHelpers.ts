import type { DrillRecord } from '../../shared/contracts.ts';
import {
  deriveChannelLabelFromUrl,
  extractRepoRelativeDrillPath,
  extractYouTubeMeta,
  getDrillVideoMeta,
  getDrillVideoVariations,
  parseReferenceLinks,
  resolveDrillMediaCandidates,
  sanitizeExternalHttpUrl
} from '../../shared/utils/media.ts';
import { escapeHtml } from '../../shared/utils/text.ts';

export const BROAD_SUBCATEGORY_KEYWORDS = [
  'passing', 'dribbling', 'shooting', 'finishing', 'defending', 'defensive',
  'attacking', 'transition', 'possession', 'first touch', 'receiving',
  'crossing', 'goalkeeping', 'conditioning', 'agility', 'speed', 'rondo',
  'activation', 'ball mastery', '1v1', 'build up', 'build-up'
];

export const vimeoThumbCache: Record<string, string> = {};

export function isBroadSubCategoryHeading(headingText: unknown): boolean {
  const clean = String(headingText || '').trim().toLowerCase();
  if (!clean) return false;
  if (/(triangle|3rd person|third person|give and go|give & go|return pass|set pass|wall pass)/i.test(clean)) {
    return false;
  }
  return BROAD_SUBCATEGORY_KEYWORDS.some(
    kw => clean === kw || clean.startsWith(kw + ' ') || clean.endsWith(' ' + kw)
  );
}

export function doesDrillHaveGifMedia(d: DrillRecord | Record<string, any> | null | undefined): boolean {
  if (!d || d.deleted) return false;
  const resolved = resolveDrillMediaCandidates({
    gifUrl: d.gifUrl,
    driveFileId: d.driveFileId,
    driveFileName: d.driveFileName,
    title: d.title
  });
  return resolved.candidates.length > 0 || Boolean(String(d.driveFileId || '').trim());
}

export function hasVisibleDrillContent(d: DrillRecord | Record<string, any> | null | undefined): boolean {
  if (!d || d.deleted) return false;
  return Boolean(
    String(d.gifUrl || '').trim() ||
    String(d.driveFileId || '').trim() ||
    getDrillVideoMeta(d as Record<string, any>) ||
    sanitizeExternalHttpUrl(d.channelUrl) ||
    String(d.extraLinks || '').trim() ||
    String(d.coachingPoints || '').trim() ||
    String(d.notes || '').trim() ||
    (Array.isArray(d.tags) && d.tags.some((t: unknown) => String(t || '').trim().length > 0)) ||
    d.isCustomAdded ||
    (d as Record<string, any>).isMigratedTechnicalVideo
  );
}

export function normalizeCreatorKey(val: unknown): string {
  return String(val || '').trim().replace(/^@+/, '').toLowerCase();
}

export function normalizeChannelUrlKey(rawUrl: unknown): string {
  const safeUrl = sanitizeExternalHttpUrl(String(rawUrl || ''));
  if (!safeUrl) return '';
  try {
    const parsed = new URL(safeUrl);
    return parsed.hostname.replace(/^www\./i, '').toLowerCase() + parsed.pathname.replace(/\/+$/, '').toLowerCase();
  } catch {
    return '';
  }
}

export function doesDrillMatchCreator(
  drill: DrillRecord | Record<string, any> | null | undefined,
  creatorFilter: { name?: string; url?: string } | null | undefined
): boolean {
  if (!drill || !creatorFilter) return false;
  const targetName = normalizeCreatorKey(creatorFilter.name || '');
  const targetUrl = normalizeChannelUrlKey(creatorFilter.url || '');
  const drillName = normalizeCreatorKey(drill.channelName || '');
  const drillDerived = normalizeCreatorKey(deriveChannelLabelFromUrl(drill.channelUrl || ''));
  const drillUrl = normalizeChannelUrlKey(drill.channelUrl || '');
  if (targetName && (drillName === targetName || drillDerived === targetName)) return true;
  if (targetUrl && drillUrl && drillUrl === targetUrl) return true;
  return false;
}

export function renderDrillCreatorTagHtml(item: Record<string, any> | null | undefined): string {
  if (!item) return '';
  const cleanName = String(item.channelName || '').trim();
  const safeChannelUrl = sanitizeExternalHttpUrl(item.channelUrl || '');
  if (!cleanName && !safeChannelUrl) return '';
  const displayLabel = cleanName || deriveChannelLabelFromUrl(safeChannelUrl) || 'Creator';
  return (
    '<button type="button" class="creator-tag-chip open-creator-page-btn" data-creator-name="' +
    escapeHtml(displayLabel) +
    '" data-creator-url="' +
    escapeHtml(safeChannelUrl) +
    '" title="View all drills by ' +
    escapeHtml(displayLabel) +
    '">' +
    escapeHtml(displayLabel) +
    '</button>'
  );
}

export function renderDrillExtraLinksHtml(rawLinks: unknown): string {
  const parsed = parseReferenceLinks(String(rawLinks || ''))
    .map(lk => ({ label: lk.label, url: sanitizeExternalHttpUrl(lk.url) }))
    .filter(lk => Boolean(lk.url));
  if (parsed.length === 0) return '';
  return (
    '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">' +
    parsed
      .map(
        lk =>
          '<a href="' +
          escapeHtml(lk.url) +
          '" target="_blank" rel="noopener noreferrer" class="warmup-link-pill" style="font-size:0.72rem;padding:4px 8px;">&#128279; ' +
          escapeHtml(lk.label) +
          ' &rarr;</a>'
      )
      .join('') +
    '</div>'
  );
}

export async function fetchDrillMediaMeta(rawUrl: string): Promise<Record<string, any> | null> {
  const safe = sanitizeExternalHttpUrl(rawUrl);
  if (!safe) return null;
  try {
    const resp = await fetch('/api/media-meta?url=' + encodeURIComponent(safe));
    if (!resp.ok) return null;
    const data = await resp.json();
    if (!data || !data.ok) return null;
    return data;
  } catch {
    return null;
  }
}

export async function fetchYouTubeChannelMeta(rawUrl: string): Promise<Record<string, any> | null> {
  const meta = extractYouTubeMeta(rawUrl);
  if (!meta) return null;
  return fetchDrillMediaMeta(meta.watchUrl);
}

export function hydrateVimeoThumbCards(rootEl: ParentNode | null | undefined): void {
  if (!rootEl) return;
  rootEl.querySelectorAll('.drill-video-thumb-card[data-vimeo-url]').forEach(card => {
    const vUrl = card.getAttribute('data-vimeo-url') || '';
    const posterImg = card.querySelector('img.drill-video-poster') as HTMLImageElement | null;
    if (!vUrl || !posterImg) return;
    const applyPoster = (src: string) => {
      const safeSrc = sanitizeExternalHttpUrl(src);
      if (!safeSrc) return;
      posterImg.src = safeSrc;
      posterImg.style.display = 'block';
    };
    if (vimeoThumbCache[vUrl]) {
      applyPoster(vimeoThumbCache[vUrl]);
      return;
    }
    fetch('https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(vUrl))
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (data && data.thumbnail_url) {
          vimeoThumbCache[vUrl] = data.thumbnail_url;
          applyPoster(data.thumbnail_url);
        }
      })
      .catch(() => {});
  });
}

export function renderDrillVideoThumbHtml(
  item: Record<string, any> | null | undefined,
  attrHtml = '',
  compact = false
): string {
  const variations = getDrillVideoVariations(item);
  const vMeta = getDrillVideoMeta(item);
  if (!vMeta) return '';
  const subLabel =
    item && item.subCategory
      ? escapeHtml(item.subCategory)
      : vMeta.kind === 'vimeo'
        ? 'Technical Video'
        : vMeta.kind === 'instagram'
          ? 'Instagram Clip'
          : vMeta.kind === 'facebook'
            ? 'Facebook Video'
            : 'Video Clip';
  const vimeoAttr = vMeta.kind === 'vimeo' ? ' data-vimeo-url="' + escapeHtml(vMeta.url) + '"' : '';
  const cachedThumb = vMeta.thumbUrl || (vMeta.kind === 'vimeo' ? vimeoThumbCache[vMeta.url] || '' : '');
  const marginBottom = compact ? '8px' : '8px';
  const multiLabel = variations.length > 1 ? '&#9654; ' + variations.length + ' Clips' : '&#9654; Watch Large';
  return (
    '<div class="drill-video-thumb-card" ' + attrHtml + vimeoAttr + ' style="margin-bottom:' + marginBottom + ';" title="Click to open large video player">' +
      (cachedThumb
        ? '<img src="' + escapeHtml(cachedThumb) + '" alt="' + escapeHtml((item && item.title) || 'Drill Video') + '" class="drill-video-poster" loading="lazy">'
        : vMeta.kind === 'vimeo'
          ? '<img src="" alt="' + escapeHtml((item && item.title) || 'Drill Video') + '" class="drill-video-poster" style="display:none;" loading="lazy">'
          : '') +
      '<div class="drill-video-scrim">' +
        '<div class="drill-video-play-btn" aria-label="Play video in large player">' +
          '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" style="margin-left:2px;"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.86-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z"/></svg>' +
        '</div>' +
      '</div>' +
      '<div class="drill-video-bottom-pill">' +
        '<span class="drill-video-watch-badge">' + subLabel + '</span>' +
        '<span class="drill-video-watch-badge">' + multiLabel + '</span>' +
      '</div>' +
    '</div>'
  );
}

export function renderDrillVariationChipsHtml(
  item: Record<string, any> | null | undefined,
  btnClass: string,
  idxAttrName: string,
  idxVal: number
): string {
  const variations = getDrillVideoVariations(item);
  if (variations.length <= 1) return '';
  return (
    '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-bottom:8px;">' +
      '<span style="font-size:0.65rem;font-weight:900;text-transform:uppercase;letter-spacing:0.03em;color:#475569;">Variations:</span>' +
      variations
        .map(
          (v, vIdx) =>
            '<button type="button" class="' +
            escapeHtml(btnClass) +
            '" ' +
            idxAttrName +
            '="' +
            idxVal +
            '" data-var-idx="' +
            vIdx +
            '" style="background:#eff6ff;border:1px solid #bfdbfe;color:#1e3a8a;border-radius:6px;padding:2px 7px;font-size:0.68rem;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:4px;" title="Play variation: ' +
            escapeHtml(v.label) +
            '">&#9654; ' +
            escapeHtml(v.label) +
            '</button>'
        )
        .join('') +
    '</div>'
  );
}

let driveBlobFetcherHook: ((fileId: string) => Promise<string | null>) | null = null;
let hasDriveTokenCheckerHook: (() => boolean) | null = null;

export function registerDriveBlobFetcher(fn: (fileId: string) => Promise<string | null>): void {
  driveBlobFetcherHook = fn;
}

export function registerHasDriveTokenChecker(fn: () => boolean): void {
  hasDriveTokenCheckerHook = fn;
}

export function handleDrillGifError(imgEl: HTMLImageElement | null | undefined, rawPath: unknown): void {
  if (!imgEl) return;
  const attempt = parseInt(imgEl.getAttribute('data-fallback-step') || '0', 10);
  const rawStr = String(rawPath || imgEl.getAttribute('data-raw-path') || '').trim();
  const explicitDriveId = String(imgEl.getAttribute('data-drive-id') || '').trim();
  const explicitDriveName = String(imgEl.getAttribute('data-drive-name') || '').trim();
  const drillTitle = String(imgEl.getAttribute('data-drill-title') || imgEl.alt || '').trim();

  const resolved = resolveDrillMediaCandidates({
    gifUrl: rawStr,
    driveFileId: explicitDriveId,
    driveFileName: explicitDriveName,
    title: drillTitle
  });
  const effectiveDriveId = resolved.driveFileId || explicitDriveId;
  const hasToken = Boolean(hasDriveTokenCheckerHook && hasDriveTokenCheckerHook());

  if (
    effectiveDriveId &&
    hasToken &&
    driveBlobFetcherHook &&
    imgEl.getAttribute('data-drive-blob-tried') !== '1'
  ) {
    imgEl.setAttribute('data-drive-blob-tried', '1');
    void driveBlobFetcherHook(effectiveDriveId).then(blobUrl => {
      if (blobUrl) {
        clearUnavailableDrillPlaceholder(imgEl);
        imgEl.style.display = '';
        imgEl.src = blobUrl;
      } else {
        showUnavailableDrillPlaceholder(imgEl, rawStr, drillTitle);
      }
    });
    return;
  }

  const candidates = resolved.candidates;
  if (candidates.length > 0) {
    const nextIdx = attempt + 1;
    if (nextIdx < candidates.length) {
      imgEl.setAttribute('data-fallback-step', String(nextIdx));
      imgEl.src = candidates[nextIdx];
      return;
    }
  }

  if (effectiveDriveId && driveBlobFetcherHook && imgEl.getAttribute('data-drive-blob-tried') !== '1') {
    imgEl.setAttribute('data-drive-blob-tried', '1');
    void driveBlobFetcherHook(effectiveDriveId).then(blobUrl => {
      if (blobUrl) {
        clearUnavailableDrillPlaceholder(imgEl);
        imgEl.style.display = '';
        imgEl.src = blobUrl;
      } else {
        showUnavailableDrillPlaceholder(imgEl, rawStr, drillTitle);
      }
    });
    return;
  }

  showUnavailableDrillPlaceholder(imgEl, rawStr, drillTitle);
}

function clearUnavailableDrillPlaceholder(imgEl: HTMLImageElement): void {
  const wrap = imgEl.closest('.gif-preview-wrap');
  if (!wrap) return;
  wrap.querySelectorAll('.drill-media-unavailable').forEach(el => el.remove());
  const enlargeHint = wrap.querySelector('.gif-enlarge-hint') as HTMLElement | null;
  if (enlargeHint) enlargeHint.style.display = '';
}

function showUnavailableDrillPlaceholder(imgEl: HTMLImageElement, rawStr: string, drillTitle: string): void {
  const wrap = imgEl.closest('.gif-preview-wrap');
  if (wrap) {
    imgEl.style.display = 'none';
    const enlargeHint = wrap.querySelector('.gif-enlarge-hint') as HTMLElement | null;
    if (enlargeHint) enlargeHint.style.display = 'none';
    if (!wrap.querySelector('.drill-media-unavailable')) {
      const placeholder = document.createElement('div');
      placeholder.className = 'drill-media-unavailable';
      placeholder.style.cssText = 'padding:16px 12px;color:#64748b;font-size:0.76rem;font-weight:700;text-align:center;';
      const resolved = resolveDrillMediaCandidates({
        gifUrl: rawStr,
        driveFileId: String(imgEl.getAttribute('data-drive-id') || '').trim(),
        driveFileName: String(imgEl.getAttribute('data-drive-name') || '').trim(),
        title: drillTitle
      });
      const labelHint = extractRepoRelativeDrillPath(rawStr) || rawStr || drillTitle || 'Animation unavailable';
      placeholder.innerHTML =
        '&#127916; Drill Animation Unavailable<br>' +
        '<span style="display:block;font-size:0.67rem;font-weight:600;color:#94a3b8;margin-top:3px;word-break:break-all;">' +
          escapeHtml(labelHint) +
        '</span>' +
        (resolved.candidates.length > 0
          ? '<button type="button" class="btn btn-outline btn-sm drill-gif-retry-btn" style="margin-top:8px;font-size:0.69rem;padding:3px 9px;">Retry Preview</button>'
          : '');
      const retryBtn = placeholder.querySelector('.drill-gif-retry-btn') as HTMLButtonElement | null;
      if (retryBtn && resolved.candidates.length > 0) {
        retryBtn.onclick = e => {
          e.stopPropagation();
          placeholder.remove();
          imgEl.setAttribute('data-fallback-step', '0');
          imgEl.removeAttribute('data-drive-blob-tried');
          imgEl.style.display = '';
          const firstUrl = resolved.candidates[0];
          const sep = firstUrl.includes('?') ? '&' : '?';
          imgEl.src = firstUrl + sep + '_retry=' + Date.now();
        };
      }
      wrap.insertBefore(placeholder, wrap.firstChild);
    }
  }
}

if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).handleDrillGifError = handleDrillGifError;
}
