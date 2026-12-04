export const CALENDAR_HIDDEN_TEAMS_KEY = 'afc_calendar_hidden_teams';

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

export function getCalendarTeamAccent(
  teamName: string,
  clubTeamsRegistry: Array<Record<string, any>>
): { bg: string; fg: string; border: string } {
  const palette = [
    { bg: '#dbeafe', fg: '#1e3a8a', border: '#2563eb' },
    { bg: '#fef3c7', fg: '#92400e', border: '#d97706' },
    { bg: '#ede9fe', fg: '#5b21b6', border: '#7c3aed' },
    { bg: '#fce7f3', fg: '#9d174d', border: '#db2777' },
    { bg: '#cffafe', fg: '#155e75', border: '#0891b2' },
    { bg: '#fee2e2', fg: '#991b1b', border: '#dc2626' }
  ];
  const idx = clubTeamsRegistry.findIndex(t => t && t.name === teamName);
  if (idx >= 0) return palette[idx % palette.length];
  let hash = 0;
  for (let i = 0; i < String(teamName || '').length; i++) {
    hash = (hash * 31 + String(teamName).charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}
