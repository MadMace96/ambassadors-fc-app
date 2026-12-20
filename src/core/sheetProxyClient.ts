import { apiAuthFetch, getApiBearerToken } from './apiAuthFetch.ts';

export type SheetProxyMode = 'pubhtml' | 'htmlview' | 'edit' | 'pubhtml_sheet' | 'gviz_csv' | 'gviz_json';

export interface SheetProxyResult {
  ok: boolean;
  reason: string;
  content: string;
}

const CLIENT_BACKOFF_MS = 10 * 60 * 1000;
const clientBackoffUntil = new Map<string, number>();

export async function fetchGoogleSheetViaProxy(params: {
  sheetId: string;
  mode: SheetProxyMode;
  gid?: string;
  sheet?: string;
  force?: boolean;
}): Promise<SheetProxyResult> {
  const sheetId = String(params.sheetId || '').trim();
  if (!sheetId) return { ok: false, reason: 'missing_sheet_id', content: '' };

  if (!params.force) {
    const until = clientBackoffUntil.get(sheetId) || 0;
    if (until > Date.now()) {
      return { ok: false, reason: 'auth_required', content: '' };
    }
  }

  const token = await getApiBearerToken();
  if (!token) {
    return { ok: false, reason: 'signed_out', content: '' };
  }

  const qs = new URLSearchParams({ sheetId, mode: params.mode });
  if (params.gid) qs.set('gid', params.gid);
  if (params.sheet) qs.set('sheet', params.sheet);

  try {
    const resp = await apiAuthFetch('/api/sheet-proxy?' + qs.toString(), { cache: 'no-store' });
    if (!resp.ok) {
      return { ok: false, reason: 'http_' + resp.status, content: '' };
    }
    const payload = (await resp.json()) as Partial<SheetProxyResult>;
    const ok = Boolean(payload && payload.ok && typeof payload.content === 'string');
    const reason = String((payload && payload.reason) || (ok ? 'ok' : 'unavailable'));
    if (reason === 'auth_required') {
      clientBackoffUntil.set(sheetId, Date.now() + CLIENT_BACKOFF_MS);
    } else if (ok) {
      clientBackoffUntil.delete(sheetId);
    }
    return { ok, reason, content: ok ? String(payload.content) : '' };
  } catch {
    return { ok: false, reason: 'network_error', content: '' };
  }
}
