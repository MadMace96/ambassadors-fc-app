import { isTrainOnlyPlayer, normalizePlayerAttendanceModel } from '../../shared/utils/evaluation.ts';
import { getLocalTodayIso } from '../../shared/utils/text.ts';

export const SIDE_SPECIFIC_POSITIONS = [
  'GK',
  'CB', 'LCB', 'RCB',
  'WB', 'LWB', 'RWB',
  'CM', 'LCM', 'RCM',
  'AM', 'LAM', 'RAM',
  'ST', 'LS', 'RS'
];

export interface AttendanceStatsSummary {
  total: number;
  present: number;
  excused: number;
  unexcused: number;
  rate: number;
  currentStreak: number;
  history: Array<Record<string, any>>;
}

export function getPlayerAttendanceStats(player: Record<string, any>): AttendanceStatsSummary {
  normalizePlayerAttendanceModel(player);
  const history: Array<Record<string, any>> = Array.isArray(player.attendanceHistory) ? player.attendanceHistory : [];
  let present = 0;
  let excused = 0;
  let unexcused = 0;

  history.forEach(entry => {
    if (entry.status === 'present') present++;
    else if (entry.status === 'excused') excused++;
    else unexcused++;
  });

  const sorted = [...history].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  let currentStreak = 0;
  for (const entry of sorted) {
    if (entry.status === 'present') currentStreak++;
    else break;
  }

  const total = present + excused + unexcused;
  const rate = total > 0 ? Math.round((present / total) * 100) : 100;
  return { total, present, excused, unexcused, rate, currentStreak, history };
}

export function recordEventAttendanceSnapshot(
  eventMeta: { eventId?: string; eventType?: string; title?: string; date?: string; includeTrainOnly?: boolean } | null | undefined,
  rosterPlayers: Array<Record<string, any>>,
  gameRosterPlayers: Array<Record<string, any>>
): void {
  if (!eventMeta || !eventMeta.eventId) return;
  const isGame = eventMeta.eventType === 'game';
  const targetList = isGame ? gameRosterPlayers : rosterPlayers;
  const statusByName = new Map<string, { status: string; reason: string }>();
  targetList.forEach(p => {
    normalizePlayerAttendanceModel(p);
    if (isGame && !eventMeta.includeTrainOnly && isTrainOnlyPlayer(p)) return;
    statusByName.set(String(p.name || '').trim().toLowerCase(), {
      status: p.attendanceStatus || (p.present ? 'present' : 'unexcused'),
      reason: p.absenceReason || ''
    });
  });

  rosterPlayers.forEach(masterPlayer => {
    normalizePlayerAttendanceModel(masterPlayer);
    if (isGame && !eventMeta.includeTrainOnly && isTrainOnlyPlayer(masterPlayer)) return;
    const key = String(masterPlayer.name || '').trim().toLowerCase();
    const found = statusByName.get(key);
    if (!found) return;

    const entry = {
      eventId: eventMeta.eventId,
      eventType: eventMeta.eventType,
      title: eventMeta.title || (eventMeta.eventType === 'game' ? 'Match' : 'Training Session'),
      date: eventMeta.date || getLocalTodayIso(),
      status: found.status,
      reason: found.status === 'present' ? '' : (found.reason || '')
    };

    const existingIdx = masterPlayer.attendanceHistory.findIndex((h: Record<string, any>) => h.eventId === eventMeta.eventId);
    if (existingIdx >= 0) {
      masterPlayer.attendanceHistory[existingIdx] = entry;
    } else {
      masterPlayer.attendanceHistory.unshift(entry);
    }
    masterPlayer.attendanceHistory.sort((a: Record<string, any>, b: Record<string, any>) =>
      String(b.date || '').localeCompare(String(a.date || ''))
    );
  });
}
