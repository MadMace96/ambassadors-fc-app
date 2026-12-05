import dns from 'dns/promises';
import net from 'net';

export function isPrivateOrBlockedIp(ip: string): boolean {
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

export async function assertSafePublicHttpUrl(rawUrl: string): Promise<URL> {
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

export function detectLoginProtectedResponse(finalUrl: string, contentType: string, bodyText: string): boolean {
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

export interface SafeFetchTextOptions {
  maxBytes?: number;
  headers?: Record<string, string>;
}

export async function safeFetchPublicText(targetUrl: string, options: SafeFetchTextOptions = {}) {
  const maxBytes = options.maxBytes ?? 3 * 1024 * 1024;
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
        ...(options.headers || {})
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
  if (!upstream) {
    throw new Error('Empty upstream response.');
  }
  const rawText = await upstream.text();
  return {
    ok: upstream.ok,
    status: upstream.status,
    finalUrl: currentUrl.toString(),
    contentType: upstream.headers.get('content-type') || 'text/plain',
    text: rawText.length > maxBytes ? rawText.slice(0, maxBytes) : rawText
  };
}
