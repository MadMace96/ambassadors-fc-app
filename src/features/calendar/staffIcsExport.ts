function escapeIcsText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function parseTimeToHm(timeStr: string | undefined): { hh: number; mm: number } {
  const clean = String(timeStr || '').trim();
  const m = clean.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
  if (!m) return { hh: 17, mm: 0 };
  let hh = parseInt(m[1], 10) || 17;
  const mm = parseInt(m[2] || '0', 10) || 0;
  const ap = (m[3] || '').toLowerCase();
  if (ap === 'pm' && hh < 12) hh += 12;
  if (ap === 'am' && hh === 12) hh = 0;
  return { hh: Math.max(0, Math.min(23, hh)), mm: Math.max(0, Math.min(59, mm)) };
}

function formatIcsLocalDateTime(dateIso: string, hh: number, mm: number): string {
  const cleanDate = String(dateIso || '').replace(/[^0-9]/g, '').slice(0, 8);
  if (cleanDate.length !== 8) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${cleanDate}T${pad(hh)}${pad(mm)}00`;
}

export function buildReadOnlyStaffIcs(params: {
  teamName: string;
  sessions: Array<Record<string, any>>;
  games: Array<Record<string, any>>;
}): string {
  const teamLabel = String(params.teamName || 'Ambassadors FC').trim() || 'Ambassadors FC';
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ambassadors FC//Coaching Workspace//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(teamLabel)} Staff Schedule`
  ];

  const pushEvent = (ev: {
    uid: string;
    date: string;
    time?: string;
    durationMins: number;
    summary: string;
    location?: string;
    description?: string;
  }) => {
    const { hh, mm } = parseTimeToHm(ev.time);
    const dtStart = formatIcsLocalDateTime(ev.date, hh, mm);
    if (!dtStart) return;
    const totalEndMins = hh * 60 + mm + Math.max(30, ev.durationMins);
    const endHh = Math.floor(totalEndMins / 60) % 24;
    const endMm = totalEndMins % 60;
    const dtEnd = formatIcsLocalDateTime(ev.date, endHh, endMm);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escapeIcsText(ev.uid)}@ambassadorsfc.local`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `SUMMARY:${escapeIcsText(ev.summary)}`,
      ...(ev.location ? [`LOCATION:${escapeIcsText(ev.location)}`] : []),
      ...(ev.description ? [`DESCRIPTION:${escapeIcsText(ev.description)}`] : []),
      'STATUS:CONFIRMED',
      'TRANSP:OPAQUE',
      'END:VEVENT'
    );
  };

  (Array.isArray(params.sessions) ? params.sessions : []).forEach((s, idx) => {
    if (!s || s.archived || !s.date) return;
    const totalDur = Array.isArray(s.parts)
      ? s.parts.reduce((acc: number, p: any) => acc + (Number(p?.duration) || 0), 0)
      : 75;
    pushEvent({
      uid: String(s.id || `session_${s.date}_${idx}`),
      date: String(s.date),
      time: s.time ? String(s.time) : '',
      durationMins: totalDur > 0 ? totalDur : 75,
      summary: `[Training] ${String(s.title || 'Training Session')}`,
      location: s.location ? String(s.location) : '',
      description: s.coach ? `Coach: ${String(s.coach)}` : ''
    });
  });

  (Array.isArray(params.games) ? params.games : []).forEach((g, idx) => {
    if (!g || g.archived || !g.date) return;
    const halfMins = Number(g.halfDurationMins || 35);
    pushEvent({
      uid: String(g.id || `game_${g.date}_${idx}`),
      date: String(g.date),
      time: g.time ? String(g.time) : '',
      durationMins: Math.max(60, halfMins * 2 + 15),
      summary: `[Match] ${teamLabel} vs ${String(g.opponent || 'Opponent')}`,
      location: g.location ? String(g.location) : '',
      description: g.competition ? String(g.competition) : 'Ambassadors FC Match Day'
    });
  });

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export function downloadReadOnlyStaffIcs(params: {
  teamName: string;
  sessions: Array<Record<string, any>>;
  games: Array<Record<string, any>>;
}): number {
  const activeSessions = (Array.isArray(params.sessions) ? params.sessions : []).filter(s => s && !s.archived && s.date);
  const activeGames = (Array.isArray(params.games) ? params.games : []).filter(g => g && !g.archived && g.date);
  const count = activeSessions.length + activeGames.length;
  if (count === 0) return 0;
  const ics = buildReadOnlyStaffIcs({ teamName: params.teamName, sessions: activeSessions, games: activeGames });
  const slug = String(params.teamName || 'ambassadors-fc')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slug || 'ambassadors-fc'}-staff-schedule.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return count;
}
