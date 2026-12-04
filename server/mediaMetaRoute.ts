import type { Express } from 'express';

export function registerMediaMetaRoutes(app: Express) {
  app.get('/api/youtube-meta', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ ok: false, error: 'Missing YouTube URL.' });
      return;
    }
    const ytMatch = rawUrl.match(
      /(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/i
    );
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
      const data = (await upstream.json()) as { title?: unknown; author_name?: unknown; author_url?: unknown };
      let safeAuthorUrl = '';
      if (typeof data.author_url === 'string') {
        try {
          const parsedAuthor = new URL(data.author_url.trim());
          if (
            (parsedAuthor.protocol === 'http:' || parsedAuthor.protocol === 'https:') &&
            /(?:^|\.)youtube\.com$|^(?:www\.)?youtu\.be$/i.test(parsedAuthor.hostname)
          ) {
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
}
