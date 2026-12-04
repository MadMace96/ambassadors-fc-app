import { GITHUB_REPO_NAME, GITHUB_REPO_OWNER } from '../constants.ts';

export function escapeHtml(str: unknown): string {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getLocalTodayIso(): string {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export function toIsoDate(d: Date): string {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export function addDaysIso(isoStr: string, daysDelta: number): string {
  const d = new Date(isoStr + 'T12:00:00');
  if (isNaN(d.getTime())) return isoStr;
  d.setDate(d.getDate() + daysDelta);
  return toIsoDate(d);
}

export function parseEventTimeMinutes(timeStr: unknown): number {
  const s = String(timeStr || '').trim();
  if (!s) return Number.POSITIVE_INFINITY;
  const m = s.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!m) {
    const embedded = s.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (!embedded) return Number.POSITIVE_INFINITY;
    let eh = parseInt(embedded[1], 10);
    const em = parseInt(embedded[2], 10) || 0;
    const eap = (embedded[3] || '').toUpperCase();
    if (eap === 'PM' && eh < 12) eh += 12;
    if (eap === 'AM' && eh === 12) eh = 0;
    return eh * 60 + em;
  }
  let hr = parseInt(m[1], 10);
  const min = parseInt(m[2] || '0', 10) || 0;
  const ap = (m[3] || '').toUpperCase();
  if (ap === 'PM' && hr < 12) hr += 12;
  if (ap === 'AM' && hr === 12) hr = 0;
  return hr * 60 + min;
}

export function shadeHexColor(hexStr: string, percentFactor: number): string {
  const clean = String(hexStr || '').replace('#', '').trim();
  if (!/^[0-9a-f]{6}$/i.test(clean)) return hexStr;
  const num = parseInt(clean, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const adj = (ch: number): number => {
    const val = percentFactor >= 0
      ? Math.round(ch + (255 - ch) * percentFactor)
      : Math.round(ch * (1 + percentFactor));
    return Math.max(0, Math.min(255, val));
  };
  return '#' + [adj(r), adj(g), adj(b)].map(v => v.toString(16).padStart(2, '0')).join('');
}

export function isHostedPreviewEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  const host = String(window.location.hostname || '').toLowerCase();
  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }
  return window.location.protocol === 'blob:' ||
    host.includes('googleusercontent') ||
    host.includes('scf.usercontent') ||
    /^ais-(dev|pre)-/i.test(host) ||
    host.endsWith('.run.app') ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    (inIframe && !host.endsWith('.github.io'));
}

export function getBaseAppUrl(): string {
  if (typeof window !== 'undefined' && (window.location.protocol === 'http:' || window.location.protocol === 'https:') && !isHostedPreviewEnvironment()) {
    return window.location.origin + window.location.pathname;
  }
  return 'https://' + GITHUB_REPO_OWNER + '.github.io/' + GITHUB_REPO_NAME + '/';
}

export function generateUniqueInviteToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'INV-';
  try {
    if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
      const arr = new Uint8Array(12);
      window.crypto.getRandomValues(arr);
      for (let i = 0; i < arr.length; i++) {
        if (i === 4 || i === 8) out += '-';
        out += chars[arr[i] % chars.length];
      }
      return out;
    }
  } catch {
    // fallback below
  }
  for (let i = 0; i < 12; i++) {
    if (i === 4 || i === 8) out += '-';
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}
