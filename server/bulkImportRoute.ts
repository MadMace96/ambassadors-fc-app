import type { Express } from 'express';
import { collectYoutubeLinks, decodeXmlEntities, type ImportedLinkItem } from './bulkImportYoutube.ts';
import { requireFirebaseAuth } from './firebaseAuthGuard.ts';
import { assertSafePublicHttpUrl, detectLoginProtectedResponse, safeFetchPublicText } from './urlSafety.ts';

export function registerBulkImportRoutes(app: Express) {
  app.get('/api/bulk-import-links', requireFirebaseAuth, async (req, res) => {
    const rawParam = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawParam) {
      res.status(400).json({ ok: false, error: 'Missing url parameter.' });
      return;
    }

    try {
      const targetUrl = await assertSafePublicHttpUrl(rawParam);
      const hostLower = targetUrl.hostname.toLowerCase();
      const isYoutubeHost = /(?:^|\.)youtube\.com$|^(?:www\.)?youtu\.be$/i.test(hostLower);

      if (isYoutubeHost) {
        const result = await collectYoutubeLinks(targetUrl);
        res.json(result);
        return;
      }

      const gSheetMatch = targetUrl.href.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
      if (gSheetMatch) {
        const gidMatch = targetUrl.href.match(/[?&#]gid=([0-9]+)/i);
        const csvUrl = `https://docs.google.com/spreadsheets/d/${gSheetMatch[1]}/export?format=csv${gidMatch ? '&gid=' + gidMatch[1] : ''}`;
        const sheetResp = await safeFetchPublicText(csvUrl);
        if (detectLoginProtectedResponse(sheetResp.finalUrl, sheetResp.contentType, sheetResp.text)) {
          res.status(403).json({
            ok: false,
            requiresAuth: true,
            error: 'This Google Sheet is private/login-walled. Set sharing to "Anyone with the link can view" or export as CSV.'
          });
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

      const gDocMatch = targetUrl.href.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i);
      const fetchTarget = gDocMatch
        ? `https://docs.google.com/document/d/${gDocMatch[1]}/export?format=html`
        : targetUrl.toString();
      const pageResp = await safeFetchPublicText(fetchTarget);
      if (detectLoginProtectedResponse(pageResp.finalUrl, pageResp.contentType, pageResp.text)) {
        res.status(403).json({
          ok: false,
          requiresAuth: true,
          error: 'That page requires login. Make the link public (or export as CSV/Sheet) and try again.'
        });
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
          } catch {
            // Keep raw href when redirect wrapper URL cannot be parsed.
          }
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
}
