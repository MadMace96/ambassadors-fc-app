import type { MatchCoachingNote } from '../../shared/contracts.ts';
import { getLocalTodayIso } from '../../shared/utils/text.ts';
import { getNoteAssociatedPlayers } from './playerNameMatcher.ts';

export interface MatchFeedbackLinkContext {
  opponent?: string;
  date?: string;
  author?: string;
}

export interface FeedbackLogEntry {
  id: string;
  date: string;
  author: string;
  category: string;
  note: string;
  sourceMatchNoteId?: string;
}

function normalizeNameKey(raw: unknown): string {
  return String(raw || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

export function isMatchNoteLinkedToPlayer(
  player: Record<string, any> | null | undefined,
  noteId: string | undefined
): boolean {
  if (!player || !noteId) return false;
  const logs = Array.isArray(player.feedbackLog) ? player.feedbackLog : [];
  return logs.some((entry: any) => entry && entry.sourceMatchNoteId === noteId);
}

export function buildFeedbackEntryFromMatchNote(
  note: MatchCoachingNote,
  ctx: MatchFeedbackLinkContext = {}
): FeedbackLogEntry {
  const opp = String(ctx.opponent || '').trim();
  const dateStr = String(ctx.date || '').trim() || getLocalTodayIso();
  const halfLabel = 'H' + (Number(note.half) === 2 ? 2 : 1);
  const minuteLabel = String(note.minute || '00:00').trim();
  const posPart = note.position ? ' • ' + String(note.position).toUpperCase() : '';
  const matchPrefix = opp
    ? 'vs ' + opp + ' (' + halfLabel + ' ' + minuteLabel + posPart + '): '
    : '(' + halfLabel + ' ' + minuteLabel + posPart + '): ';

  return {
    id: 'fb_mn_' + (note.id || Date.now()),
    date: dateStr,
    author: String(ctx.author || note.authorName || 'Coach').trim() || 'Coach',
    category: 'Game Evaluation',
    note: matchPrefix + String(note.text || '').trim(),
    sourceMatchNoteId: note.id || undefined
  };
}

export function linkMatchNoteToPlayerFeedback(params: {
  player: Record<string, any>;
  note: MatchCoachingNote;
  ctx?: MatchFeedbackLinkContext;
}): { added: boolean; entry?: FeedbackLogEntry } {
  const { player, note, ctx } = params;
  if (!player || !note || !String(note.text || '').trim()) return { added: false };
  if (note.id && isMatchNoteLinkedToPlayer(player, note.id)) {
    return { added: false };
  }
  if (!Array.isArray(player.feedbackLog)) player.feedbackLog = [];
  const entry = buildFeedbackEntryFromMatchNote(note, ctx);
  player.feedbackLog.unshift(entry);
  player.updatedAt = Date.now();
  return { added: true, entry };
}

export function linkMatchNoteToPlayersByName(params: {
  rosterPlayers: Array<Record<string, any>>;
  note: MatchCoachingNote;
  targetPlayerName?: string;
  ctx?: MatchFeedbackLinkContext;
}): { addedNames: string[]; alreadyLinkedNames: string[]; missingNames: string[] } {
  const { rosterPlayers, note, targetPlayerName, ctx } = params;
  const requested = targetPlayerName
    ? [targetPlayerName]
    : getNoteAssociatedPlayers(note);

  const addedNames: string[] = [];
  const alreadyLinkedNames: string[] = [];
  const missingNames: string[] = [];

  for (const name of requested) {
    const key = normalizeNameKey(name);
    if (!key) continue;
    const player = rosterPlayers.find(p => p && normalizeNameKey(p.name) === key);
    if (!player) {
      missingNames.push(name);
      continue;
    }
    const res = linkMatchNoteToPlayerFeedback({ player, note, ctx });
    if (res.added) addedNames.push(String(player.name || name));
    else alreadyLinkedNames.push(String(player.name || name));
  }

  return { addedNames, alreadyLinkedNames, missingNames };
}
