export const CALENDAR_HIDDEN_TEAMS_KEY = 'afc_calendar_hidden_teams';

export const TEAM_COLOR_PRESETS: ReadonlyArray<{ hex: string; label: string }> = [
  { hex: '#2563eb', label: 'Cobalt Blue' },
  { hex: '#059669', label: 'Emerald Green' },
  { hex: '#d97706', label: 'Amber Gold' },
  { hex: '#7c3aed', label: 'Royal Purple' },
  { hex: '#db2777', label: 'Crimson Rose' },
  { hex: '#0891b2', label: 'Teal Cyan' },
  { hex: '#dc2626', label: 'Cardinal Red' },
  { hex: '#0a2647', label: 'AFC Navy' }
];

const DEFAULT_FALLBACK_HEXES = ['#2563eb', '#d97706', '#7c3aed', '#db2777', '#0891b2', '#dc2626'];

export interface TeamCalendarShades {
  sessionBg: string;
  sessionFg: string;
  sessionHover: string;
  sessionBorder: string;
  gameBg: string;
  gameFg: string;
  gameHover: string;
  gameBorder: string;
  draftBg: string;
  draftFg: string;
  draftBorder: string;
  draftHover: string;
  gameDraftBg: string;
  gameDraftFg: string;
  gameDraftBorder: string;
  gameDraftHover: string;
  pillBg: string;
  pillFg: string;
  darkSessionBg: string;
  darkSessionFg: string;
  darkSessionHover: string;
  darkSessionBorder: string;
  darkGameBg: string;
  darkGameFg: string;
  darkGameHover: string;
  darkGameBorder: string;
  darkDraftBg: string;
  darkDraftFg: string;
  darkDraftBorder: string;
  darkDraftHover: string;
  darkGameDraftBg: string;
  darkGameDraftFg: string;
  darkGameDraftBorder: string;
  darkGameDraftHover: string;
  darkPillBg: string;
  darkPillFg: string;
}

export interface CalendarTeamAccent {
  bg: string;
  fg: string;
  border: string;
  baseHex: string;
  shades: TeamCalendarShades;
}

export function normalizeHexColor(raw?: string | null): string | null {
  const clean = String(raw || '').trim();
  if (!clean) return null;
  const fullMatch = /^#?([0-9a-f]{6})$/i.exec(clean);
  if (fullMatch) return '#' + fullMatch[1].toLowerCase();
  const shortMatch = /^#?([0-9a-f]{3})$/i.exec(clean);
  if (shortMatch) {
    const s = shortMatch[1].toLowerCase();
    return '#' + s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  }
  return null;
}

function clampNum(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = normalizeHexColor(hex) || '#2563eb';
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16)
  };
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100)
  };
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = clampNum(s, 0, 100) / 100;
  const lig = clampNum(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return '#' + toHex(r) + toHex(g) + toHex(b);
}

function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function getContrastInk(bgHex: string): string {
  return getRelativeLuminance(bgHex) > 0.36 ? '#0f172a' : '#ffffff';
}

export function buildTeamColorShades(rawHex: string): TeamCalendarShades {
  const baseHex = normalizeHexColor(rawHex) || '#2563eb';
  const { h, s, l } = hexToHsl(baseHex);

  const sessionL = l < 26 ? 34 : l > 64 ? 52 : l;
  const gameL = clampNum(sessionL - 15, 16, 39);
  const gameSat = s > 8 ? clampNum(s + 6, 12, 95) : s;

  const sessionBg = hslToHex(h, s, sessionL);
  const sessionHover = hslToHex(h, s, clampNum(sessionL - 7, 14, 60));
  const sessionBorder = hslToHex(h, s, clampNum(sessionL - 10, 12, 55));
  const sessionFg = getContrastInk(sessionBg);

  const gameBg = hslToHex(h, gameSat, gameL);
  const gameHover = hslToHex(h, gameSat, clampNum(gameL - 6, 10, 48));
  const gameBorder = hslToHex(h, gameSat, clampNum(gameL - 9, 8, 42));
  const gameFg = getContrastInk(gameBg);

  const tintSat = s > 8 ? clampNum(Math.min(s, 78), 22, 78) : s;
  const draftBg = hslToHex(h, tintSat, 94);
  const draftHover = hslToHex(h, tintSat, 89);
  const draftFg = hslToHex(h, clampNum(s, 10, 86), 22);
  const draftBorder = sessionBg;

  const gameDraftBg = hslToHex(h, clampNum(tintSat + 6, 8, 84), 86);
  const gameDraftHover = hslToHex(h, clampNum(tintSat + 6, 8, 84), 80);
  const gameDraftFg = hslToHex(h, clampNum(s, 10, 90), 17);
  const gameDraftBorder = gameBg;

  const pillBg = hslToHex(h, tintSat, 91);
  const pillFg = hslToHex(h, clampNum(s, 10, 86), 23);

  const darkSessionL = clampNum(sessionL, 35, 48);
  const darkSessionSat = s > 8 ? clampNum(s, 36, 80) : s;
  const darkSessionBg = hslToHex(h, darkSessionSat, darkSessionL);
  const darkSessionHover = hslToHex(h, darkSessionSat, clampNum(darkSessionL + 7, 40, 56));
  const darkSessionBorder = hslToHex(h, darkSessionSat, clampNum(darkSessionL + 12, 46, 66));
  const darkSessionFg = getContrastInk(darkSessionBg);

  const darkGameL = clampNum(darkSessionL - 14, 21, 34);
  const darkGameSat = s > 8 ? clampNum(s + 4, 38, 86) : s;
  const darkGameBg = hslToHex(h, darkGameSat, darkGameL);
  const darkGameHover = hslToHex(h, darkGameSat, clampNum(darkGameL + 6, 26, 40));
  const darkGameBorder = hslToHex(h, darkGameSat, clampNum(darkGameL + 10, 30, 48));
  const darkGameFg = getContrastInk(darkGameBg);

  const darkTintSat = s > 8 ? clampNum(Math.min(s, 52), 24, 52) : s;
  const darkDraftBg = hslToHex(h, darkTintSat, 21);
  const darkDraftHover = hslToHex(h, darkTintSat, 26);
  const darkDraftFg = hslToHex(h, s > 8 ? clampNum(s, 34, 78) : s, 88);
  const darkDraftBorder = hslToHex(h, s > 8 ? clampNum(s, 38, 82) : s, 60);

  const darkGameDraftBg = hslToHex(h, clampNum(darkTintSat + 8, 8, 60), 27);
  const darkGameDraftHover = hslToHex(h, clampNum(darkTintSat + 8, 8, 60), 32);
  const darkGameDraftFg = hslToHex(h, s > 8 ? clampNum(s, 38, 82) : s, 92);
  const darkGameDraftBorder = hslToHex(h, s > 8 ? clampNum(s, 42, 86) : s, 54);

  const darkPillBg = hslToHex(h, clampNum(darkTintSat + 6, 8, 62), 26);
  const darkPillFg = hslToHex(h, s > 8 ? clampNum(s, 38, 82) : s, 88);

  return {
    sessionBg,
    sessionFg,
    sessionHover,
    sessionBorder,
    gameBg,
    gameFg,
    gameHover,
    gameBorder,
    draftBg,
    draftFg,
    draftBorder,
    draftHover,
    gameDraftBg,
    gameDraftFg,
    gameDraftBorder,
    gameDraftHover,
    pillBg,
    pillFg,
    darkSessionBg,
    darkSessionFg,
    darkSessionHover,
    darkSessionBorder,
    darkGameBg,
    darkGameFg,
    darkGameHover,
    darkGameBorder,
    darkDraftBg,
    darkDraftFg,
    darkDraftBorder,
    darkDraftHover,
    darkGameDraftBg,
    darkGameDraftFg,
    darkGameDraftBorder,
    darkGameDraftHover,
    darkPillBg,
    darkPillFg
  };
}

export function loadCalendarHiddenTeams(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CALENDAR_HIDDEN_TEAMS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function saveCalendarHiddenTeams(hiddenTeams: string[]): void {
  try {
    localStorage.setItem(CALENDAR_HIDDEN_TEAMS_KEY, JSON.stringify(hiddenTeams));
  } catch {
    /* ignore */
  }
}

export function getCalendarVisibleTeamsList(
  userTeams: string[],
  activeTeamName: string,
  calendarHiddenTeams: string[]
): string[] {
  const baseTeams = userTeams.length ? userTeams : activeTeamName ? [activeTeamName] : [];
  return baseTeams.filter(t => !calendarHiddenTeams.includes(t));
}

export function toggleTeamCalendarVisibilityTask(
  teamName: string,
  showOnCal: boolean,
  userTeams: string[],
  activeTeamName: string,
  calendarHiddenTeams: string[],
  setCalendarHiddenTeams: (next: string[]) => void,
  showToast: (msg: string) => void
): boolean {
  if (!teamName) return false;
  const baseTeams = userTeams.length ? userTeams : activeTeamName ? [activeTeamName] : [];
  if (!showOnCal) {
    const nextVisible = baseTeams.filter(t => t !== teamName && !calendarHiddenTeams.includes(t));
    if (nextVisible.length === 0) {
      showToast('Keep at least one team switched on to view on the Calendar.');
      return false;
    }
    if (!calendarHiddenTeams.includes(teamName)) {
      const next = [...calendarHiddenTeams, teamName];
      setCalendarHiddenTeams(next);
      saveCalendarHiddenTeams(next);
    }
  } else {
    const next = calendarHiddenTeams.filter(t => t !== teamName);
    setCalendarHiddenTeams(next);
    saveCalendarHiddenTeams(next);
  }
  return true;
}

export function getShortCalendarTeamTag(teamName: string): string {
  const clean = String(teamName || '').trim();
  if (!clean) return '';
  return clean.replace(/\bAFC\s+/i, '').trim() || clean;
}

export function getTeamColorHex(
  teamName: string,
  clubTeamsRegistry: Array<Record<string, any>>
): string {
  const idx = clubTeamsRegistry.findIndex(t => t && t.name === teamName);
  if (idx >= 0) {
    const custom = normalizeHexColor(clubTeamsRegistry[idx].color);
    if (custom) return custom;
    return DEFAULT_FALLBACK_HEXES[idx % DEFAULT_FALLBACK_HEXES.length];
  }
  let hash = 0;
  for (let i = 0; i < String(teamName || '').length; i++) {
    hash = (hash * 31 + String(teamName).charCodeAt(i)) >>> 0;
  }
  return DEFAULT_FALLBACK_HEXES[hash % DEFAULT_FALLBACK_HEXES.length];
}

export function getCalendarTeamAccent(
  teamName: string,
  clubTeamsRegistry: Array<Record<string, any>>
): CalendarTeamAccent {
  const baseHex = getTeamColorHex(teamName, clubTeamsRegistry);
  const shades = buildTeamColorShades(baseHex);
  return {
    bg: shades.pillBg,
    fg: shades.pillFg,
    border: baseHex,
    baseHex,
    shades
  };
}
