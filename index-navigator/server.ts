import express from 'express';
import fs from 'fs';
import path from 'path';
import dns from 'dns/promises';
import net from 'net';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function isPrivateOrBlockedIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').trim().toLowerCase();
  if (!clean) return true;
  if (clean === '::1' || clean === '::') return true;
  if (net.isIPv6(clean)) {
    if (/^0+(:0+){7}$/.test(clean) || /^0+(:0+){6}:0*1$/.test(clean) || clean.startsWith('::ffff:')) {
      return true;
    }
    const firstPart = clean.split(':')[0] || '';
    if (firstPart) {
      const firstHextet = parseInt(firstPart, 16);
      if (Number.isNaN(firstHextet)) return true;
      // ULA fc00::/7, Link-local fe80::/10, Site-local fec0::/10, Multicast ff00::/8
      if ((firstHextet & 0xfe00) === 0xfc00) return true;
      if ((firstHextet & 0xffc0) === 0xfe80) return true;
      if ((firstHextet & 0xffc0) === 0xfec0) return true;
      if ((firstHextet & 0xff00) === 0xff00) return true;
    }
    return false;
  }
  const parts = clean.split('.').map(n => Number(n));
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

async function assertSafePublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid calendar URL format.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// or https:// calendar URLs are supported.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Local or private network hosts are not allowed.');
  }
  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('Private IP addresses are not allowed.');
    }
    return parsed;
  }
  try {
    const records = await dns.lookup(host, { all: true });
    if (!records.length || records.some(r => isPrivateOrBlockedIp(r.address))) {
      throw new Error('Target host resolves to a restricted network address.');
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('restricted')) throw err;
    throw new Error('Could not resolve target schedule host.');
  }
  return parsed;
}

function detectLoginProtectedResponse(finalUrl: string, contentType: string, bodyText: string): boolean {
  if (/BEGIN:VCALENDAR|BEGIN:VEVENT/i.test(bodyText)) return false;
  if (/SportsEvent/i.test(bodyText)) return false;
  const lowerUrl = finalUrl.toLowerCase();
  const isHtml = /html/i.test(contentType) || /<!doctype html|<html/i.test(bodyText.slice(0, 500));
  if (!isHtml) return false;
  if (/\/(login|signin|sign-in|auth)(\b|\/|\?)/i.test(lowerUrl)) return true;
  if (/<link[^>]+rel=["']canonical["'][^>]+href=["'][^"']*\/login/i.test(bodyText)) return true;
  if (/type=["']password["']|initlogin|National 1 - Experience the thrill/i.test(bodyText) && !/BEGIN:VEVENT/i.test(bodyText)) {
    return true;
  }
  return false;
}

interface DrillCatalogPromptItem {
  id: string;
  title: string;
  category: string;
  subCategory: string;
  duration: number;
  tags: string[];
  coachingPoints: string;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/synthesize-session', async (req, res) => {
    const body = (req.body && typeof req.body === 'object') ? req.body as Record<string, unknown> : {};
    const mode = body.mode === 'idp' ? 'idp' : 'session';
    const rawCatalog = Array.isArray(body.drillCatalog) ? body.drillCatalog : [];
    const drillCatalog: DrillCatalogPromptItem[] = rawCatalog.slice(0, 80).map((d) => {
      const obj = (d && typeof d === 'object') ? d as Record<string, unknown> : {};
      return {
        id: String(obj.id || '').slice(0, 80),
        title: String(obj.title || '').slice(0, 120),
        category: String(obj.category || '').slice(0, 60),
        subCategory: String(obj.subCategory || '').slice(0, 60),
        duration: Number(obj.duration) > 0 ? Math.min(90, Number(obj.duration)) : 15,
        tags: Array.isArray(obj.tags) ? obj.tags.slice(0, 8).map(t => String(t).slice(0, 40)) : [],
        coachingPoints: String(obj.coachingPoints || '').slice(0, 220)
      };
    }).filter(d => d.id && d.title);

    if (mode === 'session' && !String(body.tacticalTheme || '').trim() && !String(body.docMonthlyFocus || '').trim()) {
      res.status(400).json({ ok: false, error: 'Please provide a Tactical Theme or DOC Monthly Focus to synthesize a session.' });
      return;
    }
    if (mode === 'idp' && !String(body.playerName || '').trim()) {
      res.status(400).json({ ok: false, error: 'Player name is required to synthesize an IDP drill plan.' });
      return;
    }

    const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        error: 'Server GEMINI_API_KEY is not configured. Configure GEMINI_API_KEY on the backend to enable AI session synthesis.'
      });
      return;
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });

    const generateWithRetry = async (params: {
      contents: string;
      systemInstruction: string;
      responseSchema: Record<string, unknown>;
    }) => {
      const modelsToTry = ['gemini-4-hydrogen', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < modelsToTry.length; attempt++) {
        const model = modelsToTry[attempt];
        try {
          return await ai.models.generateContent({
            model,
            contents: params.contents,
            config: {
              systemInstruction: params.systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: params.responseSchema
            }
          });
        } catch (err) {
          lastErr = err;
          const rawMsg = err instanceof Error ? err.message : String(err || '');
          const isTransient = /503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|timeout|ECONNRESET/i.test(rawMsg);
          if (!isTransient || attempt === modelsToTry.length - 1) {
            throw err;
          }
          await new Promise(resolve => setTimeout(resolve, 600 * (attempt + 1)));
        }
      }
      throw lastErr;
    };

    try {
      if (mode === 'idp') {
        const playerName = String(body.playerName || '').slice(0, 80);
        const rubricRole = String(body.rubricRole || 'CM').slice(0, 20);
        const positions = Array.isArray(body.positions) ? body.positions.slice(0, 6).map(String).join(', ') : '';
        const nextLevelFocus = String(body.nextLevelFocus || '').slice(0, 400);
        const belowStandardCriteria = Array.isArray(body.belowStandardCriteria)
          ? body.belowStandardCriteria.slice(0, 12).map(String)
          : [];

        const promptText = [
          `Player: ${playerName}`,
          `Positions: ${positions || 'Unspecified'} (Rubric Role: ${rubricRole})`,
          `Below-Standard Rubric Criteria: ${belowStandardCriteria.length ? belowStandardCriteria.join('; ') : 'None flagged yet'}`,
          `Coach Next-Level Focus: ${nextLevelFocus || 'General technical consistency & awareness'}`,
          `Available Drill Library (${drillCatalog.length} drills):`,
          JSON.stringify(drillCatalog)
        ].join('\n');

        const response = await generateWithRetry({
          contents: promptText,
          systemInstruction: 'You are an expert youth soccer Director of Coaching. Recommend up to 4 specific drills from the provided Available Drill Library (using their exact drillId and title) that directly address the player evaluation rubric gaps and next-level focus. Keep coaching cues concise and actionable.',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              playerPlanSummary: { type: Type.STRING },
              weeklyMicroFocus: { type: Type.STRING },
              recommendedDrills: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    drillId: { type: Type.STRING },
                    title: { type: Type.STRING },
                    whyItHelps: { type: Type.STRING },
                    soloOrTeamCue: { type: Type.STRING }
                  },
                  required: ['drillId', 'title', 'whyItHelps', 'soloOrTeamCue']
                }
              }
            },
            required: ['playerPlanSummary', 'weeklyMicroFocus', 'recommendedDrills']
          }
        });

        const parsed = JSON.parse(response.text || '{}');
        res.json({ ok: true, mode: 'idp', plan: parsed });
        return;
      }

      const teamName = String(body.teamName || 'Ambassadors FC').slice(0, 80);
      const tacticalTheme = String(body.tacticalTheme || '').slice(0, 200);
      const expectedAttendance = Math.max(1, Math.min(40, Number(body.expectedAttendance) || 12));
      const totalDurationMins = Math.max(30, Math.min(150, Number(body.totalDurationMins) || 75));
      const docMonthlyFocus = String(body.docMonthlyFocus || '').slice(0, 200);
      const rubricGaps = Array.isArray(body.rubricGaps)
        ? body.rubricGaps.slice(0, 12).map(String)
        : [];

      const promptText = [
        `Team: ${teamName}`,
        `Tactical Theme: ${tacticalTheme}`,
        `DOC Monthly Curriculum Focus: ${docMonthlyFocus || 'None specified'}`,
        `Expected Attendance: ${expectedAttendance} players`,
        `Target Session Duration: ${totalDurationMins} minutes`,
        `Squad Rubric Gaps & Active IDP Goals: ${rubricGaps.length ? rubricGaps.join('; ') : 'General ball mastery & decision speed'}`,
        `Available Master Drill Library (${drillCatalog.length} drills):`,
        JSON.stringify(drillCatalog)
      ].join('\n');

      const response = await generateWithRetry({
        contents: promptText,
        systemInstruction: 'You are an expert Ambassadors FC coaching director assembling a structured training session. Select drills from Available Master Drill Library using their exact drillId when choosing technical, tactical, warmup, or fitness parts (use empty drillId only for teamtalk, scrimmage, or devotional). Tailor organization & group sizing to the exact expectedAttendance count and hit close to totalDurationMins.',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sessionTitle: { type: Type.STRING },
            sessionFocusSummary: { type: Type.STRING },
            coachingCues: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            },
            recommendedParts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  partType: { type: Type.STRING },
                  drillId: { type: Type.STRING },
                  title: { type: Type.STRING },
                  duration: { type: Type.NUMBER },
                  rationale: { type: Type.STRING },
                  attendanceAdaptation: { type: Type.STRING }
                },
                required: ['partType', 'drillId', 'title', 'duration', 'rationale', 'attendanceAdaptation']
              }
            }
          },
          required: ['sessionTitle', 'sessionFocusSummary', 'coachingCues', 'recommendedParts']
        }
      });

      const parsed = JSON.parse(response.text || '{}');
      res.json({ ok: true, mode: 'session', plan: parsed });
    } catch (err) {
      let message = err instanceof Error ? err.message : 'Unable to synthesize training session.';
      try {
        const inner = JSON.parse(message);
        if (inner?.error?.message) message = inner.error.message;
      } catch {}
      res.status(502).json({ ok: false, error: message });
    }
  });

  app.get('/api/fetch-calendar', async (req, res) => {
    const rawParam = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawParam) {
      res.status(400).json({ ok: false, error: 'Missing url parameter.' });
      return;
    }
    const normalizedUrl = rawParam.replace(/^webcal:\/\//i, 'https://');
    try {
      let currentUrl = await assertSafePublicHttpUrl(normalizedUrl);
      let upstream: Response | null = null;
      for (let hops = 0; hops < 5; hops++) {
        upstream = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(12000),
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; AmbassadorsFC-CalendarSync/3.0)',
            'Accept': 'text/calendar, text/csv, text/plain, text/html, application/xhtml+xml, */*;q=0.8'
          }
        });
        if (upstream.status >= 300 && upstream.status < 400) {
          const loc = upstream.headers.get('location');
          if (!loc) break;
          const nextUrl = new URL(loc, currentUrl).toString();
          currentUrl = await assertSafePublicHttpUrl(nextUrl);
          continue;
        }
        break;
      }

      if (!upstream) {
        throw new Error('Empty upstream response.');
      }

      const contentType = upstream.headers.get('content-type') || 'text/plain';
      const rawText = await upstream.text();
      const maxLen = 2 * 1024 * 1024;
      const text = rawText.length > maxLen ? rawText.slice(0, maxLen) : rawText;
      const finalUrl = currentUrl.toString();
      const requiresAuth = detectLoginProtectedResponse(finalUrl, contentType, text);

      res.json({
        ok: upstream.ok || requiresAuth,
        status: upstream.status,
        finalUrl,
        contentType,
        requiresAuth,
        text
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch remote calendar feed.';
      res.status(502).json({ ok: false, error: message });
    }
  });

  app.get('/api/youtube-meta', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ ok: false, error: 'Missing YouTube URL.' });
      return;
    }
    const ytMatch = rawUrl.match(/(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/i);
    if (!ytMatch || !/^[A-Za-z0-9_-]{6,20}$/.test(ytMatch[1])) {
      res.status(400).json({ ok: false, error: 'Invalid YouTube video URL.' });
      return;
    }
    const videoId = ytMatch[1];
    try {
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
        res.status(upstream.status === 404 ? 404 : 502).json({ ok: false, error: 'YouTube video details not available.' });
        return;
      }
      const data = await upstream.json() as { title?: unknown; author_name?: unknown; author_url?: unknown };
      let safeAuthorUrl = '';
      if (typeof data.author_url === 'string') {
        try {
          const parsedAuthor = new URL(data.author_url.trim());
          if ((parsedAuthor.protocol === 'http:' || parsedAuthor.protocol === 'https:') &&
              /(?:^|\.)youtube\.com$|^(?:www\.)?youtu\.be$/i.test(parsedAuthor.hostname)) {
            safeAuthorUrl = parsedAuthor.href;
          }
        } catch {
          safeAuthorUrl = '';
        }
      }
      res.json({
        ok: true,
        videoId,
        title: typeof data.title === 'string' ? data.title.trim() : '',
        authorName: typeof data.author_name === 'string' ? data.author_name.trim() : '',
        authorUrl: safeAuthorUrl
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to look up YouTube channel metadata.';
      res.status(502).json({ ok: false, error: message });
    }
  });

  app.get('/api/bulk-import-links', async (req, res) => {
    const rawParam = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawParam) {
      res.status(400).json({ ok: false, error: 'Missing url parameter.' });
      return;
    }

    interface ImportedLinkItem {
      title: string;
      url: string;
      thumbUrl: string;
      channelName: string;
      channelUrl: string;
      sourceKind: string;
    }

    const decodeXmlEntities = (s: string): string =>
      String(s || '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'");

    const safeFetchText = async (targetUrl: string, extraHeaders: Record<string, string> = {}) => {
      let currentUrl = await assertSafePublicHttpUrl(targetUrl);
      let upstream: Response | null = null;
      for (let hops = 0; hops < 5; hops++) {
        upstream = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(12000),
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept-Language': 'en-US,en;q=0.9',
            'Accept': 'text/html,application/xhtml+xml,application/xml,text/csv,text/plain;q=0.9,*/*;q=0.8',
            ...extraHeaders
          }
        });
        if (upstream.status >= 300 && upstream.status < 400) {
          const loc = upstream.headers.get('location');
          if (!loc) break;
          currentUrl = await assertSafePublicHttpUrl(new URL(loc, currentUrl).toString());
          continue;
        }
        break;
      }
      if (!upstream) throw new Error('Empty upstream response.');
      const text = await upstream.text();
      return {
        ok: upstream.ok,
        status: upstream.status,
        finalUrl: currentUrl.toString(),
        contentType: upstream.headers.get('content-type') || 'text/plain',
        text: text.length > 3 * 1024 * 1024 ? text.slice(0, 3 * 1024 * 1024) : text
      };
    };

    const parseYoutubeRssFeed = (xml: string, fallbackChannelName: string, fallbackChannelUrl: string): ImportedLinkItem[] => {
      const results: ImportedLinkItem[] = [];
      const feedAuthorMatch = xml.match(/<author>\s*<name>([\s\S]*?)<\/name>(?:\s*<uri>([\s\S]*?)<\/uri>)?/i);
      const feedChannelName = feedAuthorMatch ? decodeXmlEntities(feedAuthorMatch[1].trim()) : fallbackChannelName;
      const feedChannelUrl = (feedAuthorMatch && feedAuthorMatch[2]) ? feedAuthorMatch[2].trim() : fallbackChannelUrl;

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
    };

    const extractYtInitialDataItems = (html: string, preferShortsUrl: boolean, fallbackChannelName: string, fallbackChannelUrl: string) => {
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
      const altIdx = initIdx >= 0 ? initIdx : html.indexOf('ytInitialData"');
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

              // Shorts Lockup ViewModel (modern YouTube Shorts grid)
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

              // Legacy / Standard videoRenderer / reelItemRenderer / gridVideoRenderer / playlistVideoRenderer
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
                      else if (Array.isArray(tObj.runs)) title = tObj.runs.map(r => (r && typeof r === 'object' && typeof (r as Record<string, unknown>).text === 'string' ? (r as Record<string, unknown>).text : '')).join('');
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
      } else if (altIdx >= 0) {
        // Ignore unused branch warning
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
    };

    try {
      const targetUrl = await assertSafePublicHttpUrl(rawParam);
      const hostLower = targetUrl.hostname.toLowerCase();
      const pathLower = targetUrl.pathname.toLowerCase();
      const isYoutubeHost = /(?:^|\.)youtube\.com$|^(?:www\.)?youtu\.be$/i.test(hostLower);

      // 1. YouTube Channel or Playlist
      if (isYoutubeHost) {
        const playlistId = targetUrl.searchParams.get('list') || '';
        const preferShorts = /\/shorts\b/i.test(pathLower);
        const handleMatch = targetUrl.pathname.match(/\/(@[^/]+)/);
        const fallbackCreator = handleMatch ? handleMatch[1].replace(/^@/, '') : '';
        const fallbackChannelUrl = handleMatch ? `https://www.youtube.com/${handleMatch[1]}` : targetUrl.origin + targetUrl.pathname.replace(/\/(shorts|videos|streams|playlists)\/?$/i, '');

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

        // Optional server-side YouTube Data API v3 back-catalog support
        const ytApiKey = String(process.env.YOUTUBE_API_KEY || '').trim();
        let usedApi = false;
        if (ytApiKey && playlistId) {
          try {
            let pageToken = '';
            for (let page = 0; page < 4 && collected.length < 150; page++) {
              const apiUrl = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${encodeURIComponent(playlistId)}&key=${encodeURIComponent(ytApiKey)}${pageToken ? ('&pageToken=' + encodeURIComponent(pageToken)) : ''}`;
              const resp = await fetch(apiUrl, { signal: AbortSignal.timeout(8000) });
              if (!resp.ok) break;
              const data = await resp.json() as {
                nextPageToken?: string;
                items?: Array<{ snippet?: { title?: string; channelTitle?: string; videoOwnerChannelTitle?: string; resourceId?: { videoId?: string }; thumbnails?: { high?: { url?: string }; medium?: { url?: string } } } }>;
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
              const rssResp = await safeFetchText(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`);
              if (rssResp.ok) {
                parseYoutubeRssFeed(rssResp.text, resolvedChannelName, resolvedChannelUrl).forEach(pushUnique);
              }
            } catch {}
          }

          // Fetch the YouTube channel/playlist HTML page for ytInitialData (captures Shorts grid + channelId!)
          try {
            const pageResp = await safeFetchText(targetUrl.toString(), {
              'Cookie': 'CONSENT=YES+cb.20210328-17-p0.en+FX+100'
            });
            if (pageResp.ok || pageResp.text.includes('ytInitialData')) {
              const extracted = extractYtInitialDataItems(pageResp.text, preferShorts, resolvedChannelName, resolvedChannelUrl);
              if (extracted.channelId) resolvedChannelId = extracted.channelId;
              if (extracted.channelName) resolvedChannelName = extracted.channelName;
              if (extracted.channelUrl) resolvedChannelUrl = extracted.channelUrl;
              extracted.items.forEach(pushUnique);
            }
          } catch {}

          // Also merge YouTube channel RSS feed when channelId was resolved (yields clean official titles)
          if (resolvedChannelId) {
            try {
              const chRss = await safeFetchText(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(resolvedChannelId)}`);
              if (chRss.ok) {
                const rssItems = parseYoutubeRssFeed(chRss.text, resolvedChannelName, resolvedChannelUrl);
                // If preferShorts and Shorts grid already found titles/URLs, enrich any placeholder titles from RSS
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
            } catch {}
          }
        }

        res.json({
          ok: true,
          sourceType: playlistId ? 'youtube_playlist' : 'youtube_channel',
          channelName: resolvedChannelName,
          channelUrl: resolvedChannelUrl,
          note: usedApi
            ? 'Imported using YouTube Data API.'
            : 'Public YouTube feeds & channel pages expose ~15-30 recent items without a server YouTube API key.',
          items: collected
        });
        return;
      }

      // 2. Google Sheets CSV Export
      const gSheetMatch = targetUrl.href.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
      if (gSheetMatch) {
        const gidMatch = targetUrl.href.match(/[?&#]gid=([0-9]+)/i);
        const csvUrl = `https://docs.google.com/spreadsheets/d/${gSheetMatch[1]}/export?format=csv${gidMatch ? ('&gid=' + gidMatch[1]) : ''}`;
        const sheetResp = await safeFetchText(csvUrl);
        if (detectLoginProtectedResponse(sheetResp.finalUrl, sheetResp.contentType, sheetResp.text)) {
          res.status(403).json({ ok: false, requiresAuth: true, error: 'This Google Sheet is private/login-walled. Set sharing to "Anyone with the link can view" or export as CSV.' });
          return;
        }
        const items: ImportedLinkItem[] = [];
        const lines = sheetResp.text.split(/\r?\n/).filter(Boolean);
        const seen = new Set<string>();
        for (const line of lines) {
          const urlMatches = line.match(/https?:\/\/[^\s,"'<>]+/gi) || [];
          for (const rawLink of urlMatches) {
            const cleanUrl = rawLink.replace(/[),.;]+$/, '');
            if (seen.has(cleanUrl)) continue;
            seen.add(cleanUrl);
            const parts = line.split(',').map(c => c.replace(/^"|"$/g, '').trim()).filter(Boolean);
            const titleGuess = parts.find(c => c && !/^https?:\/\//i.test(c)) || 'Imported Drill Link';
            items.push({
              title: titleGuess.slice(0, 110),
              url: cleanUrl,
              thumbUrl: '',
              channelName: '',
              channelUrl: '',
              sourceKind: 'google_sheet'
            });
          }
        }
        res.json({ ok: true, sourceType: 'google_sheet', channelName: '', channelUrl: '', items });
        return;
      }

      // 3. Google Docs or Public Website HTML
      const gDocMatch = targetUrl.href.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i);
      const fetchTarget = gDocMatch
        ? `https://docs.google.com/document/d/${gDocMatch[1]}/export?format=html`
        : targetUrl.toString();
      const pageResp = await safeFetchText(fetchTarget);
      if (detectLoginProtectedResponse(pageResp.finalUrl, pageResp.contentType, pageResp.text)) {
        res.status(403).json({ ok: false, requiresAuth: true, error: 'That page requires login. Make the link public (or export as CSV/Sheet) and try again.' });
        return;
      }

      const items: ImportedLinkItem[] = [];
      const seenUrls = new Set<string>();
      const addWebLink = (urlStr: string, rawTitle: string) => {
        const cleanUrl = decodeXmlEntities(urlStr.trim());
        if (!/^https?:\/\//i.test(cleanUrl) || seenUrls.has(cleanUrl)) return;
        const isVideo = /(?:youtube\.com\/(?:watch|shorts|embed)|youtu\.be\/|vimeo\.com\/|\.mp4(?:$|\?)|\.gif(?:$|\?))/i.test(cleanUrl);
        if (!isVideo) return;
        seenUrls.add(cleanUrl);
        const ytM = cleanUrl.match(/(?:v=|\/shorts\/|\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{6,20})/);
        items.push({
          title: decodeXmlEntities(rawTitle.replace(/<[^>]+>/g, '').trim()) || (ytM ? `YouTube Clip (${ytM[1]})` : 'Drill Video Link'),
          url: cleanUrl,
          thumbUrl: ytM ? `https://i.ytimg.com/vi/${ytM[1]}/hqdefault.jpg` : '',
          channelName: '',
          channelUrl: '',
          sourceKind: gDocMatch ? 'google_doc' : 'webpage'
        });
      };

      const aRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
      let am: RegExpExecArray | null;
      while ((am = aRe.exec(pageResp.text)) !== null && items.length < 100) {
        let href = am[1];
        if (/google\.com\/url\?q=/i.test(href)) {
          try {
            const u = new URL(href);
            const q = u.searchParams.get('q');
            if (q) href = q;
          } catch {}
        }
        addWebLink(href, am[2]);
      }
      const iframeRe = /<iframe\b[^>]*src=["']([^"']+)["'][^>]*>/gi;
      let im: RegExpExecArray | null;
      while ((im = iframeRe.exec(pageResp.text)) !== null && items.length < 100) {
        addWebLink(im[1], '');
      }

      res.json({
        ok: true,
        sourceType: gDocMatch ? 'google_doc' : 'webpage',
        channelName: '',
        channelUrl: '',
        items
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to import links from that URL.';
      res.status(502).json({ ok: false, error: message });
    }
  });

  app.get('/firebase-applet-config.json', (_req, res) => {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      res.type('application/json').sendFile(cfgPath);
    } else {
      res.status(404).json({ error: 'Workspace config not provisioned.' });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ambassadors FC server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
