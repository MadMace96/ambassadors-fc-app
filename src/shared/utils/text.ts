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

export function isAdminPreviewBypassAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  const host = String(window.location.hostname || '').toLowerCase();
  const params = new URLSearchParams(window.location.search || '');
  if (params.get('preview') === '0') return false;
  // Never expose instant Admin bypass on Shared public URLs (ais-pre-*), Vercel, GitHub Pages, or custom public domains.
  if (/^ais-pre-/i.test(host)) return false;
  if (/^ais-dev-/i.test(host) || host.includes('googleusercontent') || host.includes('scf.usercontent')) {
    return true;
  }
  const isLocalHost = host === 'localhost' || host === '127.0.0.1';
  const isViteDev = Boolean((import.meta as any).env && (import.meta as any).env.DEV);
  return isViteDev && isLocalHost;
}

export const PUBLIC_APP_URL_STORAGE_KEY = 'afc_public_app_url';

export function normalizePublicAppUrl(rawUrl: unknown): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin + (parsed.pathname || '/');
  } catch {
    return '';
  }
}

export function getStoredPublicAppUrl(): string {
  if (typeof localStorage === 'undefined') return '';
  try {
    return normalizePublicAppUrl(localStorage.getItem(PUBLIC_APP_URL_STORAGE_KEY) || '');
  } catch {
    return '';
  }
}

export function savePublicAppUrl(rawUrl: unknown): string {
  const normalized = normalizePublicAppUrl(rawUrl);
  try {
    if (typeof localStorage !== 'undefined') {
      if (normalized) localStorage.setItem(PUBLIC_APP_URL_STORAGE_KEY, normalized);
      else localStorage.removeItem(PUBLIC_APP_URL_STORAGE_KEY);
    }
  } catch {
    /* ignore */
  }
  return normalized;
}

function isLocalOrSandboxHost(hostRaw: string): boolean {
  const h = String(hostRaw || '').toLowerCase();
  return (
    !h ||
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    /^ais-dev-/i.test(h) ||
    h.includes('googleusercontent') ||
    h.includes('scf.usercontent')
  );
}

export function getBaseAppUrl(configuredPublicUrl?: string): string {
  const explicitUrl = normalizePublicAppUrl(configuredPublicUrl);
  if (explicitUrl) {
    return explicitUrl;
  }

  if (typeof window !== 'undefined' && (window.location.protocol === 'http:' || window.location.protocol === 'https:')) {
    const host = String(window.location.hostname || '');
    const pathname = window.location.pathname || '/';

    if (/^ais-dev-/i.test(host)) {
      const storedUrl = getStoredPublicAppUrl();
      if (storedUrl && !isLocalOrSandboxHost(new URL(storedUrl).hostname)) {
        return storedUrl;
      }
      const sharedHost = host.replace(/^ais-dev-/i, 'ais-pre-');
      return window.location.protocol + '//' + sharedHost + (window.location.port ? ':' + window.location.port : '') + pathname;
    }

    if (!isLocalOrSandboxHost(host)) {
      const liveUrl = window.location.origin + pathname;
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(PUBLIC_APP_URL_STORAGE_KEY, liveUrl);
        }
      } catch {
        /* ignore */
      }
      return liveUrl;
    }

    const storedUrl = getStoredPublicAppUrl();
    if (storedUrl) return storedUrl;
    return window.location.origin + pathname;
  }

  return getStoredPublicAppUrl() || ('https://' + GITHUB_REPO_OWNER + '.github.io/' + GITHUB_REPO_NAME + '/');
}

export function formatPlayerShortName(fullName: unknown): string {
  const clean = String(fullName || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  const parts = clean.split(' ').filter(Boolean);
  if (parts.length === 1) return parts[0];
  const last = parts[parts.length - 1].replace(/\.$/, '');
  const initial = last ? last.charAt(0).toUpperCase() : '';
  return initial ? `${parts[0]} ${initial}.` : parts[0];
}

export function validateAndFormatDob(rawDob: unknown): {
  valid: boolean;
  iso: string;
  formatted: string;
  age: number | null;
  error?: string;
} {
  const iso = String(rawDob || '').trim();
  if (!iso) {
    return { valid: true, iso: '', formatted: '', age: null };
  }
  const now = new Date();
  if (/^\d{4}$/.test(iso)) {
    const year = parseInt(iso, 10);
    if (year < 1920) {
      return { valid: false, iso, formatted: '', age: null, error: 'Birth year must be 1920 or later.' };
    }
    if (year > now.getFullYear()) {
      return { valid: false, iso, formatted: '', age: null, error: 'Birth year cannot be in the future.' };
    }
    return { valid: true, iso, formatted: iso, age: Math.max(0, now.getFullYear() - year) };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return { valid: false, iso, formatted: '', age: null, error: 'Enter a valid Date of Birth (YYYY-MM-DD).' };
  }
  const [yStr, mStr, dStr] = iso.split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10);
  const day = parseInt(dStr, 10);
  const dt = new Date(year, month - 1, day, 12, 0, 0);
  if (
    isNaN(dt.getTime()) ||
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return { valid: false, iso, formatted: '', age: null, error: 'Date of Birth is not a valid calendar date.' };
  }
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  if (year < 1920) {
    return { valid: false, iso, formatted: '', age: null, error: 'Date of Birth year must be 1920 or later.' };
  }
  if (dt.getTime() > todayMid.getTime()) {
    return { valid: false, iso, formatted: '', age: null, error: 'Date of Birth cannot be in the future.' };
  }
  let age = now.getFullYear() - year;
  const mDiff = now.getMonth() + 1 - month;
  if (mDiff < 0 || (mDiff === 0 && now.getDate() < day)) {
    age -= 1;
  }
  const formatted = dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
  return { valid: true, iso, formatted, age: Math.max(0, age) };
}

export function parseFlexibleDobInput(rawDob: unknown): string | null {
  const s = String(rawDob || '').trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return validateAndFormatDob(s).valid ? s : null;
  }
  if (/^\d{4}$/.test(s)) {
    return validateAndFormatDob(s).valid ? s : null;
  }
  const slashMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
  if (slashMatch) {
    const m = parseInt(slashMatch[1], 10);
    const d = parseInt(slashMatch[2], 10);
    let y = parseInt(slashMatch[3], 10);
    if (slashMatch[3].length === 2) {
      const curTwo = new Date().getFullYear() % 100;
      y = y <= curTwo + 1 ? 2000 + y : 1900 + y;
    }
    const iso = y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    return validateAndFormatDob(iso).valid ? iso : null;
  }
  const isoSlashMatch = s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (isoSlashMatch) {
    const iso =
      isoSlashMatch[1] +
      '-' +
      String(parseInt(isoSlashMatch[2], 10)).padStart(2, '0') +
      '-' +
      String(parseInt(isoSlashMatch[3], 10)).padStart(2, '0');
    return validateAndFormatDob(iso).valid ? iso : null;
  }
  return null;
}

export function normalizeSchoolName(rawSchool: unknown): {
  valid: boolean;
  value: string;
  error?: string;
} {
  const collapsed = String(rawSchool || '').replace(/\s+/g, ' ').trim();
  if (!collapsed) return { valid: true, value: '' };
  if (collapsed.length > 80) {
    return { valid: false, value: collapsed.slice(0, 80), error: 'School name must be 80 characters or fewer.' };
  }
  if (!/[A-Za-z0-9]/.test(collapsed)) {
    return { valid: false, value: collapsed, error: 'Enter a valid school name.' };
  }
  return { valid: true, value: collapsed };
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

export function isPlaceholderCoachName(rawName: unknown): boolean {
  const clean = String(rawName || '').trim().toLowerCase();
  return !clean || clean === 'ambassadors fc staff' || clean === 'staff';
}

export function resolveLoggedInCoachName(
  user?: Record<string, any> | null,
  fallbackName = ''
): string {
  let targetUser = user;
  if (!targetUser && typeof localStorage !== 'undefined') {
    try {
      targetUser = JSON.parse(localStorage.getItem('afc_last_signed_in_coach') || 'null');
    } catch {
      targetUser = null;
    }
  }
  const displayName = String((targetUser && targetUser.displayName) || '').trim();
  if (displayName && !isPlaceholderCoachName(displayName)) return displayName;
  const email = String((targetUser && targetUser.email) || '').trim();
  if (email) {
    const localPart = email.split('@')[0].trim();
    if (localPart) return localPart;
  }
  return displayName || fallbackName;
}

export function resolveEffectiveSessionCoachName(
  sessionCoach: unknown,
  createdByName?: unknown,
  user?: Record<string, any> | null
): string {
  const coachStr = String(sessionCoach || '').trim();
  if (coachStr && !isPlaceholderCoachName(coachStr)) return coachStr;
  const creatorStr = String(createdByName || '').trim();
  if (creatorStr && !isPlaceholderCoachName(creatorStr)) return creatorStr;
  return resolveLoggedInCoachName(user, 'Ambassadors FC Staff');
}
