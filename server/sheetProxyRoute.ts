import type { Express } from 'express';
import { requireFirebaseAuth } from './firebaseAuthGuard.ts';

type AllowedSheetMode = 'pubhtml' | 'htmlview' | 'edit' | 'pubhtml_sheet' | 'gviz_csv' | 'gviz_json';

const SHEET_ID_RE = /^[A-Za-z0-9_-]{10,120}$/;
const GID_RE = /^\d{1,20}$/;
const AUTH_BACKOFF_MS = 10 * 60 * 1000;

const authRequiredBackoffUntil = new Map<string, number>();

function buildGoogleSheetUrl(
  sheetId: string,
  mode: AllowedSheetMode,
  gid: string,
  sheetName: string
): string | null {
  const safeId = encodeURIComponent(sheetId);
  const base = `https://docs.google.com/spreadsheets/d/${safeId}`;
  switch (mode) {
    case 'pubhtml':
      return `${base}/pubhtml`;
    case 'htmlview':
      return `${base}/htmlview`;
    case 'edit':
      return `${base}/edit`;
    case 'pubhtml_sheet':
      if (!GID_RE.test(gid)) return null;
      return `${base}/pubhtml/sheet?headers=false&gid=${encodeURIComponent(gid)}`;
    case 'gviz_csv': {
      const target = GID_RE.test(gid)
        ? `gid=${encodeURIComponent(gid)}`
        : sheetName
          ? `sheet=${encodeURIComponent(sheetName.slice(0, 80))}`
          : '';
      if (!target) return null;
      return `${base}/gviz/tq?tqx=out:csv&${target}`;
    }
    case 'gviz_json': {
      const target = GID_RE.test(gid)
        ? `gid=${encodeURIComponent(gid)}`
        : sheetName
          ? `sheet=${encodeURIComponent(sheetName.slice(0, 80))}`
          : '';
      if (!target) return null;
      return `${base}/gviz/tq?tqx=out:json&${target}`;
    }
    default:
      return null;
  }
}

function isLoginRedirectOrHtml(urlStr: string, status: number, body: string): boolean {
  if (status === 401 || status === 403) return true;
  if (/accounts\.google\.com|ServiceLogin/i.test(urlStr)) return true;
  if (/accounts\.google\.com\/ServiceLogin|Sign in - Google Accounts/i.test(body.slice(0, 1500))) return true;
  return false;
}

export function registerSheetProxyRoutes(app: Express): void {
  app.get('/api/sheet-proxy', requireFirebaseAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const sheetId = typeof req.query.sheetId === 'string' ? req.query.sheetId.trim() : '';
    const modeRaw = typeof req.query.mode === 'string' ? req.query.mode.trim() : '';
    const gid = typeof req.query.gid === 'string' ? req.query.gid.trim() : '';
    const sheetName = typeof req.query.sheet === 'string' ? req.query.sheet.trim() : '';

    if (!SHEET_ID_RE.test(sheetId)) {
      res.status(400).json({ ok: false, reason: 'invalid_sheet_id', content: '' });
      return;
    }

    const until = authRequiredBackoffUntil.get(sheetId) || 0;
    if (until > Date.now()) {
      res.json({ ok: false, reason: 'auth_required', content: '' });
      return;
    }

    const targetUrl = buildGoogleSheetUrl(sheetId, modeRaw as AllowedSheetMode, gid, sheetName);
    if (!targetUrl) {
      res.status(400).json({ ok: false, reason: 'invalid_params', content: '' });
      return;
    }

    try {
      const resp = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(8000),
        headers: {
          'User-Agent': 'AmbassadorsFC-Sync/1.0'
        }
      });

      if (resp.status >= 300 && resp.status < 400) {
        const location = resp.headers.get('location') || '';
        if (/accounts\.google\.com|ServiceLogin/i.test(location)) {
          authRequiredBackoffUntil.set(sheetId, Date.now() + AUTH_BACKOFF_MS);
          res.json({ ok: false, reason: 'auth_required', content: '' });
          return;
        }
        // Only follow same-host Google Docs redirects (e.g., pubhtml canonicalization)
        let redirectOk = false;
        try {
          const parsed = new URL(location, targetUrl);
          redirectOk = parsed.protocol === 'https:' && parsed.hostname === 'docs.google.com';
        } catch {
          redirectOk = false;
        }
        if (!redirectOk) {
          authRequiredBackoffUntil.set(sheetId, Date.now() + AUTH_BACKOFF_MS);
          res.json({ ok: false, reason: 'auth_required', content: '' });
          return;
        }
        const followResp = await fetch(new URL(location, targetUrl).toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(8000),
          headers: { 'User-Agent': 'AmbassadorsFC-Sync/1.0' }
        });
        if (!followResp.ok) {
          if (followResp.status >= 300 && followResp.status < 400) {
            authRequiredBackoffUntil.set(sheetId, Date.now() + AUTH_BACKOFF_MS);
            res.json({ ok: false, reason: 'auth_required', content: '' });
            return;
          }
          res.json({ ok: false, reason: 'upstream_error', content: '' });
          return;
        }
        const followText = await followResp.text();
        if (isLoginRedirectOrHtml(followResp.url, followResp.status, followText)) {
          authRequiredBackoffUntil.set(sheetId, Date.now() + AUTH_BACKOFF_MS);
          res.json({ ok: false, reason: 'auth_required', content: '' });
          return;
        }
        authRequiredBackoffUntil.delete(sheetId);
        res.json({ ok: true, reason: 'ok', content: followText.slice(0, 2_000_000) });
        return;
      }

      if (!resp.ok) {
        if (resp.status === 401 || resp.status === 403) {
          authRequiredBackoffUntil.set(sheetId, Date.now() + AUTH_BACKOFF_MS);
          res.json({ ok: false, reason: 'auth_required', content: '' });
          return;
        }
        res.json({ ok: false, reason: 'upstream_error', content: '' });
        return;
      }

      const text = await resp.text();
      if (isLoginRedirectOrHtml(resp.url, resp.status, text)) {
        authRequiredBackoffUntil.set(sheetId, Date.now() + AUTH_BACKOFF_MS);
        res.json({ ok: false, reason: 'auth_required', content: '' });
        return;
      }

      authRequiredBackoffUntil.delete(sheetId);
      res.json({ ok: true, reason: 'ok', content: text.slice(0, 2_000_000) });
    } catch {
      res.json({ ok: false, reason: 'network_error', content: '' });
    }
  });
}
