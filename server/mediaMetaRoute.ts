import type { Express } from 'express';
import { requireFirebaseAuth } from './firebaseAuthGuard.ts';
import { decodeXmlEntities } from './bulkImportYoutube.ts';
import { assertSafePublicHttpUrl, safeFetchPublicText } from './urlSafety.ts';

const ALLOWED_MEDIA_META_HOSTS =
  /(?:^|\.)youtube\.com$|^(?:www\.)?youtu\.be$|(?:^|\.)vimeo\.com$|(?:^|\.)instagram\.com$|^instagr\.am$|(?:^|\.)facebook\.com$|^fb\.watch$/i;

function sanitizeReturnedUrl(rawUrl: string, allowedHostPattern?: RegExp): string {
  if (!rawUrl) return '';
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    if (allowedHostPattern && !allowedHostPattern.test(parsed.hostname)) return '';
    return parsed.href;
  } catch {
    return '';
  }
}

function readMetaTagContent(html: string, keyNames: string[]): string {
  const tagRe = /<meta\b([^>]+)>/gi;
  let match: RegExpExecArray | null;
  const targets = new Set(keyNames.map(k => k.toLowerCase()));
  while ((match = tagRe.exec(html)) !== null) {
    const attrs = match[1];
    const propMatch = attrs.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);
    const contentMatch = attrs.match(/\bcontent\s*=\s*["']([^"']*)["']/i);
    if (propMatch && contentMatch && targets.has(propMatch[1].trim().toLowerCase())) {
      const decoded = decodeXmlEntities(contentMatch[1]).replace(/\s+/g, ' ').trim();
      if (decoded) return decoded;
    }
  }
  return '';
}

function readCanonicalHref(html: string): string {
  const linkMatch = html.match(/<link\b[^>]*rel\s*=\s*["']canonical["'][^>]*href\s*=\s*["']([^"']+)["']/i) ||
    html.match(/<link\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*rel\s*=\s*["']canonical["']/i);
  return linkMatch ? decodeXmlEntities(linkMatch[1].trim()) : '';
}

function isGenericPlatformBoilerplate(text: string): boolean {
  const clean = String(text || '').trim().toLowerCase();
  if (!clean) return true;
  return /^(instagram|facebook|watch|reels?|log\s*in.*|sign\s*up.*|see posts.*|create an account.*)$/i.test(clean);
}

function summarizeCaptionAsTitle(rawCaption: string): string {
  const clean = String(rawCaption || '')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || isGenericPlatformBoilerplate(clean)) return '';
  const withoutHashtags = clean.replace(/(^|\s)#[^\s#]+/g, ' ').replace(/\s+/g, ' ').trim();
  const base = withoutHashtags.length >= 6 ? withoutHashtags : clean;
  const firstLine = base.split(/[.\n!?]/)[0].trim() || base;
  const picked = firstLine.length >= 6 ? firstLine : base;
  if (picked.length <= 84) return picked;
  return picked.slice(0, 81).replace(/\s+\S*$/, '').trim() + '…';
}

function extractUrlFallbackCreator(targetUrl: URL, kind: 'instagram' | 'facebook'): { authorName: string; authorUrl: string } {
  const segs = targetUrl.pathname.split('/').filter(Boolean);
  if (kind === 'instagram') {
    const reserved = new Set(['reel', 'reels', 'p', 'tv', 'explore', 'stories', 'accounts', 'direct']);
    if (segs[0] && !reserved.has(segs[0].toLowerCase())) {
      const handle = segs[0].replace(/^@+/, '');
      return {
        authorName: '@' + handle,
        authorUrl: `https://www.instagram.com/${encodeURIComponent(handle)}/`
      };
    }
  } else {
    const reserved = new Set(['watch', 'reel', 'reels', 'share', 'video.php', 'plugins', 'groups', 'events', 'login']);
    if (segs[0] && !reserved.has(segs[0].toLowerCase())) {
      return {
        authorName: segs[0],
        authorUrl: `https://www.facebook.com/${encodeURIComponent(segs[0])}`
      };
    }
  }
  return { authorName: '', authorUrl: '' };
}

function parseInstagramMetaFromHtml(html: string, finalUrl: URL) {
  const ogTitle = readMetaTagContent(html, ['og:title', 'twitter:title']);
  const ogDesc = readMetaTagContent(html, ['og:description', 'description']);
  const rawImage = readMetaTagContent(html, ['og:image', 'twitter:image']);
  const canonical = sanitizeReturnedUrl(readCanonicalHref(html));

  let authorName = '';
  let authorUrl = '';
  let title = '';

  const igTitleMatch = ogTitle.match(/^(.+?)\s+on\s+Instagram:\s*["'“]?([\s\S]*?)["'”]?$/i);
  if (igTitleMatch) {
    authorName = igTitleMatch[1].replace(/\(@([^)]+)\)/, '').trim();
    const handleInTitle = igTitleMatch[1].match(/@([A-Za-z0-9_.]+)/);
    if (handleInTitle) {
      authorUrl = `https://www.instagram.com/${encodeURIComponent(handleInTitle[1])}/`;
    }
    title = summarizeCaptionAsTitle(igTitleMatch[2]);
  } else {
    const handleTitleMatch = ogTitle.match(/^(.+?)\s*\(@([A-Za-z0-9_.]+)\)\s*[•|-]/);
    if (handleTitleMatch) {
      authorName = handleTitleMatch[1].trim() || '@' + handleTitleMatch[2];
      authorUrl = `https://www.instagram.com/${encodeURIComponent(handleTitleMatch[2])}/`;
    }
  }

  if ((!authorName || !title) && ogDesc) {
    const descMatch = ogDesc.match(/(?:^|\-\s*)([^:-]+?)\s*(?:\(@([A-Za-z0-9_.]+)\))?\s+on\s+Instagram:\s*["'“]?([\s\S]*?)["'”]?$/i);
    if (descMatch) {
      if (!authorName) authorName = descMatch[1].trim();
      if (!authorUrl && descMatch[2]) {
        authorUrl = `https://www.instagram.com/${encodeURIComponent(descMatch[2])}/`;
      }
      if (!title) title = summarizeCaptionAsTitle(descMatch[3]);
    }
  }

  if (!authorUrl || !authorName) {
    const jsonOwnerMatch = html.match(/"owner"\s*:\s*\{[^}]*"username"\s*:\s*"([A-Za-z0-9_.]+)"/);
    const jsonUserMatch = jsonOwnerMatch || html.match(/"username"\s*:\s*"([A-Za-z0-9_.]+)"/);
    if (jsonUserMatch && jsonUserMatch[1]) {
      const handle = jsonUserMatch[1];
      if (!authorName) authorName = '@' + handle;
      if (!authorUrl) authorUrl = `https://www.instagram.com/${encodeURIComponent(handle)}/`;
    }
  }

  if (!authorName || !authorUrl) {
    const fromUrl = extractUrlFallbackCreator(canonical ? new URL(canonical) : finalUrl, 'instagram');
    if (!authorName) authorName = fromUrl.authorName;
    if (!authorUrl) authorUrl = fromUrl.authorUrl;
  }

  if (!title && ogTitle && !isGenericPlatformBoilerplate(ogTitle)) {
    const cleaned = ogTitle.replace(/\s*[•|-]\s*Instagram.*$/i, '').trim();
    if (!isGenericPlatformBoilerplate(cleaned)) {
      title = summarizeCaptionAsTitle(cleaned);
    }
  }

  return {
    title,
    authorName,
    authorUrl: sanitizeReturnedUrl(authorUrl),
    thumbnailUrl: sanitizeReturnedUrl(rawImage)
  };
}

function parseFacebookMetaFromHtml(html: string, finalUrl: URL) {
  const ogTitle = readMetaTagContent(html, ['og:title', 'twitter:title']);
  const ogDesc = readMetaTagContent(html, ['og:description', 'description']);
  const pageAuthor = readMetaTagContent(html, ['author']);
  const rawImage = readMetaTagContent(html, ['og:image', 'twitter:image']);
  const canonical = sanitizeReturnedUrl(readCanonicalHref(html));

  let authorName = pageAuthor && !isGenericPlatformBoilerplate(pageAuthor) ? pageAuthor : '';
  let authorUrl = '';
  let title = '';

  const cleanedTitle = ogTitle.replace(/\s*\|\s*Facebook\s*$/i, '').trim();
  const byMatch = cleanedTitle.match(/^([\s\S]+?)\s*\|\s*By\s+([^|]+)$/i);
  if (byMatch) {
    title = summarizeCaptionAsTitle(byMatch[1]);
    if (!authorName) authorName = byMatch[2].trim();
  } else {
    const parts = cleanedTitle.split(/\s*\|\s*/).map(p => p.trim()).filter(p => p && !isGenericPlatformBoilerplate(p));
    if (parts.length >= 2) {
      title = summarizeCaptionAsTitle(parts[0]);
      if (!authorName) authorName = parts[parts.length - 1];
    } else if (parts.length === 1) {
      const dashParts = parts[0].split(/\s+[-–—]\s+/);
      if (dashParts.length >= 2) {
        if (!authorName) authorName = dashParts[0].trim();
        title = summarizeCaptionAsTitle(dashParts.slice(1).join(' - '));
      } else {
        title = summarizeCaptionAsTitle(parts[0]);
      }
    }
  }

  if (!title && ogDesc && !isGenericPlatformBoilerplate(ogDesc)) {
    title = summarizeCaptionAsTitle(ogDesc);
  }

  const fromUrl = extractUrlFallbackCreator(canonical ? new URL(canonical) : finalUrl, 'facebook');
  if (!authorName) authorName = fromUrl.authorName;
  if (!authorUrl) authorUrl = fromUrl.authorUrl;

  return {
    title,
    authorName,
    authorUrl: sanitizeReturnedUrl(authorUrl),
    thumbnailUrl: sanitizeReturnedUrl(rawImage)
  };
}

async function resolveMediaMetaPayload(rawUrl: string) {
  const parsed = await assertSafePublicHttpUrl(rawUrl);
  const hostLower = parsed.hostname.toLowerCase();
  if (!ALLOWED_MEDIA_META_HOSTS.test(hostLower)) {
    throw new Error('Only YouTube, Vimeo, Instagram, and Facebook URLs are supported.');
  }

  const ytMatch = parsed.href.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/i
  );
  if (ytMatch && /^[A-Za-z0-9_-]{6,20}$/.test(ytMatch[1])) {
    const videoId = ytMatch[1];
    const canonicalWatch = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    const oembedEndpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonicalWatch)}&format=json`;
    const upstream = await fetch(oembedEndpoint, {
      method: 'GET',
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AmbassadorsFC-MediaMeta/1.0)',
        'Accept': 'application/json'
      }
    });
    if (!upstream.ok) {
      return { ok: false, status: upstream.status === 404 ? 404 : 502, error: 'YouTube video details not available.' };
    }
    const data = (await upstream.json()) as { title?: unknown; author_name?: unknown; author_url?: unknown; thumbnail_url?: unknown };
    return {
      ok: true,
      kind: 'youtube',
      videoId,
      title: typeof data.title === 'string' ? decodeXmlEntities(data.title).trim() : '',
      authorName: typeof data.author_name === 'string' ? decodeXmlEntities(data.author_name).trim() : '',
      authorUrl: sanitizeReturnedUrl(typeof data.author_url === 'string' ? data.author_url : '', /(?:^|\.)youtube\.com$|^(?:www\.)?youtu\.be$/i),
      thumbnailUrl: sanitizeReturnedUrl(typeof data.thumbnail_url === 'string' ? data.thumbnail_url : '')
    };
  }

  const vimeoMatch = parsed.href.match(/vimeo\.com\/(?:manage\/videos\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/|video\/)?(\d+)/i);
  if (vimeoMatch && vimeoMatch[1]) {
    const oembedEndpoint = `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(parsed.href)}`;
    const upstream = await fetch(oembedEndpoint, {
      method: 'GET',
      signal: AbortSignal.timeout(8000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; AmbassadorsFC-MediaMeta/1.0)',
        'Accept': 'application/json'
      }
    });
    if (!upstream.ok) {
      return { ok: false, status: upstream.status === 404 ? 404 : 502, error: 'Vimeo video details not available.' };
    }
    const data = (await upstream.json()) as { title?: unknown; author_name?: unknown; author_url?: unknown; thumbnail_url?: unknown };
    return {
      ok: true,
      kind: 'vimeo',
      videoId: vimeoMatch[1],
      title: typeof data.title === 'string' ? decodeXmlEntities(data.title).trim() : '',
      authorName: typeof data.author_name === 'string' ? decodeXmlEntities(data.author_name).trim() : '',
      authorUrl: sanitizeReturnedUrl(typeof data.author_url === 'string' ? data.author_url : '', /(?:^|\.)vimeo\.com$/i),
      thumbnailUrl: sanitizeReturnedUrl(typeof data.thumbnail_url === 'string' ? data.thumbnail_url : '')
    };
  }

  const isInstagram = /(?:^|\.)instagram\.com$|^instagr\.am$/i.test(hostLower);
  const kind: 'instagram' | 'facebook' = isInstagram ? 'instagram' : 'facebook';
  const fallbackCreator = extractUrlFallbackCreator(parsed, kind);

  try {
    const pageResp = await safeFetchPublicText(parsed.href, {
      maxBytes: 1024 * 1024,
      headers: {
        'User-Agent': 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)'
      }
    });
    const finalParsed = new URL(pageResp.finalUrl);
    const parsedMeta = isInstagram
      ? parseInstagramMetaFromHtml(pageResp.text, finalParsed)
      : parseFacebookMetaFromHtml(pageResp.text, finalParsed);

    return {
      ok: true,
      kind,
      title: parsedMeta.title || '',
      authorName: parsedMeta.authorName || fallbackCreator.authorName || '',
      authorUrl: parsedMeta.authorUrl || fallbackCreator.authorUrl || '',
      thumbnailUrl: parsedMeta.thumbnailUrl || ''
    };
  } catch {
    return {
      ok: true,
      kind,
      title: '',
      authorName: fallbackCreator.authorName || '',
      authorUrl: fallbackCreator.authorUrl || '',
      thumbnailUrl: ''
    };
  }
}

export function registerMediaMetaRoutes(app: Express) {
  app.get('/api/youtube-meta', requireFirebaseAuth, async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ ok: false, error: 'Missing YouTube URL.' });
      return;
    }
    try {
      const payload = await resolveMediaMetaPayload(rawUrl);
      if (!payload.ok) {
        res.status((payload as { status?: number }).status || 502).json(payload);
        return;
      }
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to look up YouTube channel metadata.';
      res.status(400).json({ ok: false, error: message });
    }
  });

  app.get('/api/media-meta', requireFirebaseAuth, async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ ok: false, error: 'Missing media URL.' });
      return;
    }
    try {
      const payload = await resolveMediaMetaPayload(rawUrl);
      if (!payload.ok) {
        res.status((payload as { status?: number }).status || 502).json(payload);
        return;
      }
      res.json(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to look up media metadata.';
      res.status(400).json({ ok: false, error: message });
    }
  });
}
