export type PersistedFilmSubTab = 'club' | 'team' | 'drills';
export type PersistedGamedaySubpage = 'lineup' | 'stats' | 'notes';

const KEY_LAST_TAB = 'afc_last_active_tab';
const KEY_LAST_FILM_SUBTAB = 'afc_last_film_subtab';
const KEY_LAST_GD_SUBPAGE = 'afc_last_gameday_subpage';
const KEY_LAST_TEAM = 'afc_last_active_team';

const ALLOWED_BOOT_TABS = new Set([
  'home',
  'calendar',
  'gameday',
  'drills',
  'videos',
  'roster',
  'inbox',
  'profile',
  'settings'
]);

const ALLOWED_FILM_SUBTABS = new Set<PersistedFilmSubTab>(['club', 'team', 'drills']);
const ALLOWED_GD_SUBPAGES = new Set<PersistedGamedaySubpage>(['lineup', 'stats', 'notes']);

function safeGet(key: string): string {
  try {
    const sVal = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(key) : null;
    if (sVal) return sVal.trim();
  } catch {
    /* ignore restricted storage */
  }
  try {
    const lVal = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    if (lVal) return lVal.trim();
  } catch {
    /* ignore restricted storage */
  }
  return '';
}

function safeSet(key: string, value: string): void {
  const clean = String(value || '').trim();
  if (!clean) return;
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, clean);
  } catch {
    /* ignore restricted storage */
  }
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, clean);
  } catch {
    /* ignore restricted storage */
  }
}

function safeRemove(key: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key);
  } catch {
    /* ignore restricted storage */
  }
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(key);
  } catch {
    /* ignore restricted storage */
  }
}

function parseHashTab(): string {
  if (typeof window === 'undefined') return '';
  const rawHash = String(window.location.hash || '').replace(/^#/, '').trim();
  if (!rawHash) return '';
  const primary = rawHash.split('~')[0] || '';
  try {
    return decodeURIComponent(primary).trim().toLowerCase();
  } catch {
    return primary.trim().toLowerCase();
  }
}

export function loadLastFilmSubTab(): PersistedFilmSubTab {
  const stored = safeGet(KEY_LAST_FILM_SUBTAB).toLowerCase() as PersistedFilmSubTab;
  return ALLOWED_FILM_SUBTABS.has(stored) ? stored : 'club';
}

export function saveLastFilmSubTab(subTab: string): void {
  const clean = String(subTab || '').trim().toLowerCase() as PersistedFilmSubTab;
  if (ALLOWED_FILM_SUBTABS.has(clean)) {
    safeSet(KEY_LAST_FILM_SUBTAB, clean);
  }
}

export function loadLastGamedaySubpage(): PersistedGamedaySubpage {
  const stored = safeGet(KEY_LAST_GD_SUBPAGE).toLowerCase() as PersistedGamedaySubpage;
  return ALLOWED_GD_SUBPAGES.has(stored) ? stored : 'lineup';
}

export function saveLastGamedaySubpage(pageKey: string): void {
  const clean = String(pageKey || '').trim().toLowerCase() as PersistedGamedaySubpage;
  if (ALLOWED_GD_SUBPAGES.has(clean)) {
    safeSet(KEY_LAST_GD_SUBPAGE, clean);
  }
}

export function loadLastActiveTeam(): string {
  return safeGet(KEY_LAST_TEAM);
}

export function saveLastActiveTeam(teamName: string): void {
  const clean = String(teamName || '').trim();
  if (clean) {
    safeSet(KEY_LAST_TEAM, clean);
  }
}

export function saveLastActiveTab(tabKey: string): void {
  const clean = String(tabKey || '').trim().toLowerCase();
  if (!ALLOWED_BOOT_TABS.has(clean) || clean === 'home') return;
  if (clean === 'drills') {
    safeSet(KEY_LAST_TAB, 'videos');
    safeSet(KEY_LAST_FILM_SUBTAB, 'drills');
    return;
  }
  safeSet(KEY_LAST_TAB, clean);
}

export function resolveInitialBootRoute(): { tab: string; filmSubTab: PersistedFilmSubTab } {
  const queryTab =
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search || '').get('tab') || '').trim().toLowerCase()
      : '';
  const hashTab = parseHashTab();
  const storedTab = safeGet(KEY_LAST_TAB).toLowerCase();

  const candidate = [queryTab, hashTab, storedTab].find(t => t && ALLOWED_BOOT_TABS.has(t)) || '';
  let filmSubTab: PersistedFilmSubTab = loadLastFilmSubTab();

  if (queryTab === 'drills' || hashTab === 'drills') {
    filmSubTab = 'drills';
  }
  const tab =
    candidate === 'home'
      ? 'calendar'
      : candidate === 'drills'
        ? 'videos'
        : candidate && ALLOWED_BOOT_TABS.has(candidate)
          ? candidate
          : 'calendar';

  return { tab, filmSubTab };
}

export function resolvePreferredTeam(userTeams: string[]): string {
  const paramTeam =
    typeof window !== 'undefined' ? (new URLSearchParams(window.location.search || '').get('team') || '').trim() : '';
  if (paramTeam && userTeams.includes(paramTeam)) return paramTeam;
  const savedTeam = loadLastActiveTeam();
  if (savedTeam && userTeams.includes(savedTeam)) return savedTeam;
  return userTeams[0] || '';
}

export function clearSavedRouteState(): void {
  safeRemove(KEY_LAST_TAB);
  safeRemove(KEY_LAST_FILM_SUBTAB);
  safeRemove(KEY_LAST_GD_SUBPAGE);
  safeRemove(KEY_LAST_TEAM);
}
