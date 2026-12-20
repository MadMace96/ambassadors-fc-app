import { safeFetchPublicText } from './urlSafety.ts';

export interface ImportedLinkItem {
  title: string;
  url: string;
  thumbUrl: string;
  channelName: string;
  channelUrl: string;
  sourceKind: string;
}

export function decodeXmlEntities(s: string): string {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function parseYoutubeRssFeed(xml: string, fallbackChannelName: string, fallbackChannelUrl: string): ImportedLinkItem[] {
  const results: ImportedLinkItem[] = [];
  const feedAuthorMatch = xml.match(/<author>\s*<name>([\s\S]*?)<\/name>(?:\s*<uri>([\s\S]*?)<\/uri>)?/i);
  const feedChannelName = feedAuthorMatch ? decodeXmlEntities(feedAuthorMatch[1].trim()) : fallbackChannelName;
  const feedChannelUrl = feedAuthorMatch && feedAuthorMatch[2] ? feedAuthorMatch[2].trim() : fallbackChannelUrl;

  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let m: RegExpExecArray | null;
  while ((m = entryRegex.exec(xml)) !== null) {
    const block = m[1];
    const vidMatch = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i);
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link[^>]+href=["']([^"']+)["']/i);
    const thumbMatch = block.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i);
    const videoId = vidMatch ? vidMatch[1].trim() : '';
    if (!videoId || !/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) continue;
    const href = linkMatch ? decodeXmlEntities(linkMatch[1].trim()) : `https://www.youtube.com/watch?v=${videoId}`;
    results.push({
      title: titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : `YouTube Clip (${videoId})`,
      url: href,
      thumbUrl: thumbMatch ? decodeXmlEntities(thumbMatch[1].trim()) : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      channelName: feedChannelName || '',
      channelUrl: feedChannelUrl || '',
      sourceKind: /\/shorts\//i.test(href) ? 'youtube_short' : 'youtube_rss'
    });
  }
  return results;
}

function extractYtInitialDataItems(
  html: string,
  preferShortsUrl: boolean,
  fallbackChannelName: string,
  fallbackChannelUrl: string
) {
  const items: ImportedLinkItem[] = [];
  let detectedChannelId = '';
  let detectedChannelName = fallbackChannelName;
  let detectedChannelUrl = fallbackChannelUrl;

  const cidMatch =
    html.match(/"externalId"\s*:\s*"(UC[A-Za-z0-9_-]{10,40})"/) ||
    html.match(/"channelId"\s*:\s*"(UC[A-Za-z0-9_-]{10,40})"/) ||
    html.match(/youtube\.com\/channel\/(UC[A-Za-z0-9_-]{10,40})/);
  if (cidMatch) detectedChannelId = cidMatch[1];

  const ogTitleMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  if (ogTitleMatch && !detectedChannelName) {
    detectedChannelName = decodeXmlEntities(ogTitleMatch[1].trim());
  }
  const canonicalMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
  if (canonicalMatch && /youtube\.com\//i.test(canonicalMatch[1])) {
    detectedChannelUrl = canonicalMatch[1].replace(/\/(shorts|videos|streams|playlists)\/?$/i, '');
  }

  const initIdx = html.indexOf('var ytInitialData = ');
  if (initIdx >= 0) {
    const jsonStart = html.indexOf('{', initIdx);
    const scriptEnd = html.indexOf('</script>', jsonStart);
    if (jsonStart > 0 && scriptEnd > jsonStart) {
      let rawJson = html.slice(jsonStart, scriptEnd).trim();
      if (rawJson.endsWith(';')) rawJson = rawJson.slice(0, -1);
      try {
        const parsed = JSON.parse(rawJson);
        const seen = new Set<string>();
        const walk = (node: unknown) => {
          if (!node || typeof node !== 'object') return;
          if (Array.isArray(node)) {
            for (const child of node) walk(child);
            return;
          }
          const obj = node as Record<string, unknown>;

          if (obj.shortsLockupViewModel && typeof obj.shortsLockupViewModel === 'object') {
            const sm = obj.shortsLockupViewModel as Record<string, unknown>;
            const onTap = sm.onTap as Record<string, unknown> | undefined;
            const innertube = onTap && (onTap.innertubeCommand as Record<string, unknown> | undefined);
            const reelEndpoint = innertube && (innertube.reelWatchEndpoint as Record<string, unknown> | undefined);
            const watchEndpoint = innertube && (innertube.watchEndpoint as Record<string, unknown> | undefined);
            const vidId = String((reelEndpoint && reelEndpoint.videoId) || (watchEndpoint && watchEndpoint.videoId) || '').trim();
            const overlayMeta = sm.overlayMetadata as Record<string, unknown> | undefined;
            const primaryText = overlayMeta && (overlayMeta.primaryText as Record<string, unknown> | undefined);
            const accText = typeof sm.accessibilityText === 'string' ? sm.accessibilityText : '';
            const rawTitle = String((primaryText && primaryText.content) || accText.split(',')[0] || '').trim();
            if (vidId && /^[A-Za-z0-9_-]{6,20}$/.test(vidId) && !seen.has(vidId)) {
              seen.add(vidId);
              items.push({
                title: rawTitle || `YouTube Short (${vidId})`,
                url: `https://www.youtube.com/shorts/${vidId}`,
                thumbUrl: `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
                channelName: detectedChannelName,
                channelUrl: detectedChannelUrl,
                sourceKind: 'youtube_short'
              });
            }
          }

          for (const rendererKey of ['reelItemRenderer', 'videoRenderer', 'gridVideoRenderer', 'playlistVideoRenderer']) {
            const rend = obj[rendererKey] as Record<string, unknown> | undefined;
            if (rend && typeof rend === 'object') {
              const vidId = String(rend.videoId || '').trim();
              if (vidId && /^[A-Za-z0-9_-]{6,20}$/.test(vidId) && !seen.has(vidId)) {
                seen.add(vidId);
                let title = '';
                if (rend.title && typeof rend.title === 'object') {
                  const tObj = rend.title as Record<string, unknown>;
                  if (typeof tObj.simpleText === 'string') title = tObj.simpleText;
                  else if (Array.isArray(tObj.runs)) {
                    title = tObj.runs
                      .map(r => (r && typeof r === 'object' && typeof (r as Record<string, unknown>).text === 'string' ? (r as Record<string, unknown>).text : ''))
                      .join('');
                  }
                } else if (rend.headline && typeof rend.headline === 'object') {
                  const hObj = rend.headline as Record<string, unknown>;
                  if (typeof hObj.simpleText === 'string') title = hObj.simpleText;
                }
                const isShort = rendererKey === 'reelItemRenderer' || preferShortsUrl;
                items.push({
                  title: title.trim() || `YouTube Clip (${vidId})`,
                  url: isShort ? `https://www.youtube.com/shorts/${vidId}` : `https://www.youtube.com/watch?v=${vidId}`,
                  thumbUrl: `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
                  channelName: detectedChannelName,
                  channelUrl: detectedChannelUrl,
                  sourceKind: isShort ? 'youtube_short' : 'youtube_video'
                });
              }
            }
          }

          for (const key of Object.keys(obj)) {
            walk(obj[key]);
          }
        };
        walk(parsed);
      } catch {
        // Fall through to RSS / regex fallback
      }
    }
  }

  if (items.length === 0) {
    const regexSet = new Set<string>();
    const shortRe = /\/shorts\/([A-Za-z0-9_-]{6,20})/g;
    let sm: RegExpExecArray | null;
    while ((sm = shortRe.exec(html)) !== null && items.length < 40) {
      if (!regexSet.has(sm[1])) {
        regexSet.add(sm[1]);
        items.push({
          title: `YouTube Short (${sm[1]})`,
          url: `https://www.youtube.com/shorts/${sm[1]}`,
          thumbUrl: `https://i.ytimg.com/vi/${sm[1]}/hqdefault.jpg`,
          channelName: detectedChannelName,
          channelUrl: detectedChannelUrl,
          sourceKind: 'youtube_short'
        });
      }
    }
  }

  return { items, channelId: detectedChannelId, channelName: detectedChannelName, channelUrl: detectedChannelUrl };
}

export async function collectYoutubeLinks(targetUrl: URL) {
  const pathLower = targetUrl.pathname.toLowerCase();
  const playlistId = targetUrl.searchParams.get('list') || '';
  const preferShorts = /\/shorts\b/i.test(pathLower);
  const handleMatch = targetUrl.pathname.match(/\/(@[^/]+)/);
  const fallbackCreator = handleMatch ? handleMatch[1].replace(/^@/, '') : '';
  const fallbackChannelUrl = handleMatch
    ? `https://www.youtube.com/${handleMatch[1]}`
    : targetUrl.origin + targetUrl.pathname.replace(/\/(shorts|videos|streams|playlists)\/?$/i, '');

  const collected: ImportedLinkItem[] = [];
  const seenIds = new Set<string>();
  const pushUnique = (item: ImportedLinkItem) => {
    const m = item.url.match(/(?:v=|\/shorts\/|youtu\.be\/)([A-Za-z0-9_-]{6,20})/);
    const key = m ? m[1] : item.url;
    if (!key || seenIds.has(key)) return;
    seenIds.add(key);
    collected.push(item);
  };

  let resolvedChannelName = fallbackCreator;
  let resolvedChannelUrl = fallbackChannelUrl;
  let resolvedChannelId = '';
  const directCidMatch = targetUrl.pathname.match(/\/channel\/(UC[A-Za-z0-9_-]{10,40})/);
  if (directCidMatch) resolvedChannelId = directCidMatch[1];

  const ytApiKey = String(process.env.YOUTUBE_API_KEY || '').trim();
  let usedApi = false;
  if (ytApiKey && playlistId) {
    try {
      let pageToken = '';
      for (let page = 0; page < 4 && collected.length < 150; page++) {
        const apiUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${encodeURIComponent(playlistId)}&key=${encodeURIComponent(ytApiKey)}${pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''}`;
        const resp = await fetch(apiUrl, { signal: AbortSignal.timeout(8000) });
        if (!resp.ok) break;
        const data = (await resp.json()) as {
          nextPageToken?: string;
          items?: Array<{
            snippet?: {
              title?: string;
              channelTitle?: string;
              videoOwnerChannelTitle?: string;
              resourceId?: { videoId?: string };
              thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
            };
          }>;
        };
        usedApi = true;
        (data.items || []).forEach(it => {
          const sn = it.snippet;
          const vidId = sn?.resourceId?.videoId || '';
          if (!vidId) return;
          pushUnique({
            title: sn?.title || `YouTube Video (${vidId})`,
            url: `https://www.youtube.com/watch?v=${vidId}`,
            thumbUrl: sn?.thumbnails?.high?.url || sn?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${vidId}/hqdefault.jpg`,
            channelName: sn?.videoOwnerChannelTitle || sn?.channelTitle || resolvedChannelName,
            channelUrl: resolvedChannelUrl,
            sourceKind: 'youtube_api'
          });
        });
        if (!data.nextPageToken) break;
        pageToken = data.nextPageToken;
      }
    } catch {
      // Fall back to RSS + HTML extraction
    }
  }

  if (!usedApi) {
    if (playlistId) {
      try {
        const rssResp = await safeFetchPublicText(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`);
        if (rssResp.ok) {
          parseYoutubeRssFeed(rssResp.text, resolvedChannelName, resolvedChannelUrl).forEach(pushUnique);
        }
      } catch (err) {
        // Optional RSS fallback failed; continue with HTML scrape below.
        void err;
      }
    }

    try {
      const pageResp = await safeFetchPublicText(targetUrl.toString(), {
        headers: { Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+100' }
      });
      if (pageResp.ok || pageResp.text.includes('ytInitialData')) {
        const extracted = extractYtInitialDataItems(pageResp.text, preferShorts, resolvedChannelName, resolvedChannelUrl);
        if (extracted.channelId) resolvedChannelId = extracted.channelId;
        if (extracted.channelName) resolvedChannelName = extracted.channelName;
        if (extracted.channelUrl) resolvedChannelUrl = extracted.channelUrl;
        extracted.items.forEach(pushUnique);
      }
    } catch (err) {
      // Optional page scrape failed; continue with channel RSS if resolved.
      void err;
    }

    if (resolvedChannelId) {
      try {
        const chRss = await safeFetchPublicText(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(resolvedChannelId)}`);
        if (chRss.ok) {
          const rssItems = parseYoutubeRssFeed(chRss.text, resolvedChannelName, resolvedChannelUrl);
          const rssTitleById = new Map<string, ImportedLinkItem>();
          rssItems.forEach(ri => {
            const m = ri.url.match(/(?:v=|\/shorts\/)([A-Za-z0-9_-]{6,20})/);
            if (m) rssTitleById.set(m[1], ri);
          });
          collected.forEach(existing => {
            const m = existing.url.match(/(?:v=|\/shorts\/)([A-Za-z0-9_-]{6,20})/);
            const rssMatch = m ? rssTitleById.get(m[1]) : undefined;
            if (rssMatch) {
              if (/^YouTube Short \(/i.test(existing.title) && rssMatch.title) existing.title = rssMatch.title;
              if (!existing.channelName && rssMatch.channelName) existing.channelName = rssMatch.channelName;
              if (!existing.channelUrl && rssMatch.channelUrl) existing.channelUrl = rssMatch.channelUrl;
            }
          });
          rssItems.forEach(pushUnique);
        }
      } catch (err) {
        // Optional channel RSS enrichment failed; return items gathered so far.
        void err;
      }
    }
  }

  return {
    ok: true,
    sourceType: playlistId ? 'youtube_playlist' : 'youtube_channel',
    channelName: resolvedChannelName,
    channelUrl: resolvedChannelUrl,
    note: usedApi
      ? 'Imported using YouTube Data API.'
      : 'Public YouTube feeds & channel pages expose ~15-30 recent items without a server YouTube API key.',
    items: collected
  };
}
