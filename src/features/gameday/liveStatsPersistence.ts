import { FORMATIONS } from '../../shared/constants.ts';
import type { MatchCoachingNote, MatchStatTag } from '../../shared/contracts.ts';
import { createDefaultSetPieces, getLocalTodayIso, normalizePlayerAttendanceModel } from '../../shared/utils/index.ts';
import { getTeamDocSlug } from '../../core/snapshotMerge.ts';
import { getEligibleGameDayPlayers } from './pitchRenderer.ts';

export interface LiveGameSyncContext {
  activeTeamName: string;
  currentEditingGameId: string | null;
  setCurrentEditingGameId: (id: string | null) => void;
  savedGames: Array<Record<string, any>>;
  gameRosterPlayers: Array<Record<string, any>>;
  includeTrainOnlyInGame: boolean;
  opponentFormation: string;
  showOpponentOverlay: boolean;
  gameSetPieces: any;
  gameLineups: Record<number, any[]>;
  gameSubLogs: any[];
  gameMatchStatTags: MatchStatTag[];
  gameMatchNotes?: MatchCoachingNote[];
  gameHalfDurations?: Record<number, number>;
  gameCompletedHalves?: number[];
  recordEventAttendanceSnapshot?: (meta: any) => void;
  markGameDirty?: (dirty: boolean) => void;
}

function getActiveGameSessionKey(teamName: string): string {
  const slug = getTeamDocSlug(teamName || '');
  return slug ? 'afc_active_game_id_' + slug : '';
}

export function rememberActiveGameIdForTeam(teamName: string, gameId: string | null): void {
  if (typeof sessionStorage === 'undefined') return;
  const key = getActiveGameSessionKey(teamName);
  if (!key) return;
  try {
    if (gameId) sessionStorage.setItem(key, gameId);
    else sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function getRememberedActiveGameIdForTeam(teamName: string): string | null {
  if (typeof sessionStorage === 'undefined') return null;
  const key = getActiveGameSessionKey(teamName);
  if (!key) return null;
  try {
    return sessionStorage.getItem(key) || null;
  } catch {
    return null;
  }
}

export function readCurrentGameRecordFromDom(
  ctx: LiveGameSyncContext,
  targetGameId: string,
  prevGame: Record<string, any> | null,
  markNotified = false
): Record<string, any> {
  const includeTrainOnly = Boolean(ctx.includeTrainOnlyInGame);
  const attendanceSnapshot = getEligibleGameDayPlayers(ctx.gameRosterPlayers, includeTrainOnly).map(p => {
    normalizePlayerAttendanceModel(p);
    return {
      name: p.name,
      status: p.attendanceStatus,
      reason: p.attendanceStatus === 'present' ? '' : (p.absenceReason || '')
    };
  });

  const val = (id: string, fallback: string) => {
    if (typeof document === 'undefined') return fallback;
    const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
    return el ? el.value : fallback;
  };

  const oppDefault = (prevGame && prevGame.opponent) || 'Opponent FC';
  const dateDefault = (prevGame && prevGame.date) || getLocalTodayIso();
  const timeDefault = (prevGame && prevGame.time) || '10:00 AM';
  const locDefault = (prevGame && prevGame.location) || 'Field 1';
  const formDefault = (prevGame && prevGame.formation) || Object.keys(FORMATIONS)[0] || '4-4-2 Flat';

  const shouldNotify = markNotified && (!prevGame || !prevGame.notifiedScheduledAt);

  return {
    ...(prevGame || {}),
    id: targetGameId,
    team: ctx.activeTeamName,
    opponent: (val('gameOpponentInput', oppDefault) || 'Opponent FC').trim(),
    date: val('gameDateInput', dateDefault) || getLocalTodayIso(),
    time: val('gameTimeInput', timeDefault) || '10:00 AM',
    location: val('gameLocationInput', locDefault) || 'Field 1',
    goalsFor: parseInt(val('gameGoalsForInput', String((prevGame && prevGame.goalsFor) || 0)), 10) || 0,
    goalsAgainst: parseInt(val('gameGoalsAgainstInput', String((prevGame && prevGame.goalsAgainst) || 0)), 10) || 0,
    formation: val('gameFormationSelect', formDefault) || '4-4-2 Flat',
    opponentFormation: ctx.opponentFormation || (prevGame && prevGame.opponentFormation) || '4-3-3',
    showOpponentOverlay: Boolean(ctx.showOpponentOverlay),
    setPieces: JSON.parse(JSON.stringify(ctx.gameSetPieces || createDefaultSetPieces())),
    lineups: JSON.parse(JSON.stringify(ctx.gameLineups)),
    subLogs: JSON.parse(JSON.stringify(ctx.gameSubLogs || [])),
    matchStatTags: JSON.parse(JSON.stringify(ctx.gameMatchStatTags || [])),
    matchNotes: JSON.parse(JSON.stringify(ctx.gameMatchNotes || (prevGame && prevGame.matchNotes) || [])),
    halfDurationsSeconds: JSON.parse(JSON.stringify(ctx.gameHalfDurations || (prevGame && prevGame.halfDurationsSeconds) || {})),
    completedHalves: Array.isArray(ctx.gameCompletedHalves)
      ? ctx.gameCompletedHalves.slice()
      : Array.isArray(prevGame?.completedHalves)
        ? prevGame.completedHalves.slice()
        : [],
    includeTrainOnlyOverride: includeTrainOnly,
    halftimeTalk: val('halftimeTalkInput', (prevGame && prevGame.halftimeTalk) || ''),
    postGameNotes: val('postGameNotesInput', (prevGame && prevGame.postGameNotes) || ''),
    notifiedScheduledAt: shouldNotify
      ? Date.now()
      : (prevGame && prevGame.notifiedScheduledAt ? prevGame.notifiedScheduledAt : 0),
    updatedAt: Date.now(),
    attendanceSnapshot
  };
}

export function syncLiveGameStatsToSavedGamesTask(
  ctx: LiveGameSyncContext,
  opts?: { createIfMissing?: boolean; forceSave?: boolean; markClean?: boolean }
): { saved: boolean; gameRecord: Record<string, any> | null } {
  if (!ctx.activeTeamName) return { saved: false, gameRecord: null };
  const curId = ctx.currentEditingGameId;
  const existingIdx = curId ? ctx.savedGames.findIndex(g => g && g.id === curId) : -1;
  const gfVal = typeof document !== 'undefined'
    ? (parseInt((document.getElementById('gameGoalsForInput') as HTMLInputElement | null)?.value || '0', 10) || 0)
    : 0;
  const gaVal = typeof document !== 'undefined'
    ? (parseInt((document.getElementById('gameGoalsAgainstInput') as HTMLInputElement | null)?.value || '0', 10) || 0)
    : 0;
  const hasSavedHalfData =
    Object.values(ctx.gameHalfDurations || {}).some(v => Number(v) > 0) ||
    (Array.isArray(ctx.gameCompletedHalves) && ctx.gameCompletedHalves.length > 0);
  const hasAnyLiveStats =
    (Array.isArray(ctx.gameMatchStatTags) && ctx.gameMatchStatTags.length > 0) ||
    (Array.isArray(ctx.gameMatchNotes) && ctx.gameMatchNotes.length > 0) ||
    gfVal > 0 ||
    gaVal > 0 ||
    (Array.isArray(ctx.gameSubLogs) && ctx.gameSubLogs.length > 0) ||
    hasSavedHalfData;

  if (existingIdx < 0 && !opts?.forceSave && (!opts?.createIfMissing || !hasAnyLiveStats)) {
    return { saved: false, gameRecord: null };
  }

  const targetGameId = existingIdx >= 0 ? curId! : ('game_' + Date.now());
  const prevGame = existingIdx >= 0 ? ctx.savedGames[existingIdx] : null;
  const gameRecord = readCurrentGameRecordFromDom(ctx, targetGameId, prevGame, false);

  if (existingIdx >= 0) ctx.savedGames[existingIdx] = gameRecord;
  else ctx.savedGames.push(gameRecord);

  ctx.setCurrentEditingGameId(gameRecord.id);
  rememberActiveGameIdForTeam(ctx.activeTeamName, gameRecord.id);

  if (typeof ctx.recordEventAttendanceSnapshot === 'function') {
    ctx.recordEventAttendanceSnapshot({
      eventId: gameRecord.id,
      eventType: 'game',
      title: 'Match vs ' + gameRecord.opponent,
      date: gameRecord.date,
      includeTrainOnly: Boolean(ctx.includeTrainOnlyInGame)
    });
  }
  if (opts?.markClean && typeof ctx.markGameDirty === 'function') {
    ctx.markGameDirty(false);
  }
  return { saved: true, gameRecord };
}
