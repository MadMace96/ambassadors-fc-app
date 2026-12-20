import type { Express } from 'express';
import { requireFirebaseAuth } from './firebaseAuthGuard.ts';
import { detectLoginProtectedResponse, safeFetchPublicText } from './urlSafety.ts';

export function registerCalendarProxyRoutes(app: Express) {
  app.get('/api/fetch-calendar', requireFirebaseAuth, async (req, res) => {
    const rawParam = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawParam) {
      res.status(400).json({ ok: false, error: 'Missing url parameter.' });
      return;
    }
    const normalizedUrl = rawParam.replace(/^webcal:\/\//i, 'https://');
    try {
      const result = await safeFetchPublicText(normalizedUrl, {
        maxBytes: 2 * 1024 * 1024,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AmbassadorsFC-CalendarSync/3.0)',
          'Accept': 'text/calendar, text/csv, text/plain, text/html, application/xhtml+xml, */*;q=0.8'
        }
      });

      const requiresAuth = detectLoginProtectedResponse(result.finalUrl, result.contentType, result.text);
      res.json({
        ok: result.ok || requiresAuth,
        status: result.status,
        finalUrl: result.finalUrl,
        contentType: result.contentType,
        requiresAuth,
        text: result.text
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch remote calendar feed.';
      res.status(502).json({ ok: false, error: message });
    }
  });
}
