import { FORMATIONS } from '../../shared/constants.ts';
import type {
  FormationSlot,
  GameRecord,
  MatchStatTag,
  PlayerRecord,
  SessionPart,
  SessionRecord,
  SetPieceMap,
  TeamSnapshot
} from '../../shared/contracts.ts';
import { normalizeGameSetPieces } from '../../shared/utils/evaluation.ts';
import { getLocalTodayIso, resolveEffectiveSessionCoachName } from '../../shared/utils/text.ts';
import { ensureStandardTeamTalkPart } from '../session-builder/templates.ts';
import { rememberActiveGameIdForTeam } from '../gameday/liveStatsPersistence.ts';
import { syncGamedayBannerSummary } from '../gameday/gamedayBannerUi.ts';
import { closeSessionBuilderModalView, isSessionBuilderModalOpen } from '../session-builder/sessionStatusUi.ts';
import type { DeleteCalendarModalState } from './eventModals.ts';
import { closeDeleteCalendarEventModalView } from './eventModals.ts';

export interface SaveCalendarBatchContext {
  activeTeamName: string;
  savedSessions: Array<SessionRecord & { externalUid?: string }>;
  savedGames: Array<GameRecord & { externalUid?: string }>;
  persistCurrentTeamState: (opts?: Record<string, unknown>) => Promise<void>;
  renderCalendar: () => void;
  updateWorkspaceBadges: () => void;
  getTeamDocSlug: (teamName: string) => string;
  saveTeamSnapshotLocally: (teamName: string, snap: TeamSnapshot) => void;
  getCalendarVisibleTeams: () => string[];
  writeMergedTeamSnapshotToCloud: (teamName: string, snap: TeamSnapshot) => Promise<void>;
}

export async function saveCalendarEventsBatchToTeamTask(
  targetTeam: string,
  sessionsToAdd: Array<SessionRecord & Record<string, any>>,
  gamesToAdd: Array<GameRecord & Record<string, any>>,
  ctx: SaveCalendarBatchContext
): Promise<{ addedSessions: number; addedGames: number }> {
  const newSessions = Array.isArray(sessionsToAdd) ? sessionsToAdd : [];
  const newGames = Array.isArray(gamesToAdd) ? gamesToAdd : [];
  if (!targetTeam || (newSessions.length === 0 && newGames.length === 0)) {
    return { addedSessions: 0, addedGames: 0 };
  }

  const nowTs = Date.now();
  const stampItems = <T extends Record<string, any>>(arr: T[]) =>
    arr.map(item => Object.assign({}, item, { updatedAt: Number(item.updatedAt || nowTs) }));
  const stampedNewSessions = stampItems(newSessions);
  const stampedNewGames = stampItems(newGames);

  const dedupeAndAppend = (
    existingSess: Array<SessionRecord & { externalUid?: string }>,
    existingGames: Array<GameRecord & { externalUid?: string }>
  ) => {
    const sessKey = (s: Record<string, any>) =>
      s.externalUid
        ? 'uid::' + s.externalUid
        : 's::' + String(s.date || '') + '::' + String(s.time || '').trim().toLowerCase() + '::' + String(s.title || '').trim().toLowerCase();
    const gameKey = (g: Record<string, any>) =>
      g.externalUid
        ? 'uid::' + g.externalUid
        : 'g::' + String(g.date || '') + '::' + String(g.time || '').trim().toLowerCase() + '::' + String(g.opponent || '').trim().toLowerCase();

    const sIndexById = new Map<string, number>();
    const sIndexByKey = new Map<string, number>();
    existingSess.forEach((s, idx) => {
      if (s.id) sIndexById.set(String(s.id), idx);
      sIndexByKey.set(sessKey(s), idx);
    });

    const gIndexById = new Map<string, number>();
    const gIndexByKey = new Map<string, number>();
    existingGames.forEach((g, idx) => {
      if (g.id) gIndexById.set(String(g.id), idx);
      gIndexByKey.set(gameKey(g), idx);
    });

    let addedSessions = 0;
    let addedGames = 0;

    stampedNewSessions.forEach(s => {
      const k = sessKey(s);
      const matchIdx =
        (s.id && sIndexById.has(String(s.id)) ? sIndexById.get(String(s.id))! : undefined) ??
        sIndexByKey.get(k);
      if (matchIdx === undefined) {
        const nextIdx = existingSess.push(s) - 1;
        if (s.id) sIndexById.set(String(s.id), nextIdx);
        sIndexByKey.set(k, nextIdx);
        addedSessions += 1;
      } else {
        const cur = existingSess[matchIdx] as Record<string, any>;
        const inc = s as Record<string, any>;
        const curParts = Array.isArray(cur.parts) ? cur.parts.length : 0;
        const incParts = Array.isArray(s.parts) ? s.parts.length : 0;
        if ((cur.isPlaceholder && !inc.isPlaceholder) || incParts > curParts || Number(s.updatedAt || 0) > Number(cur.updatedAt || 0)) {
          existingSess[matchIdx] = Object.assign({}, cur, s, { id: cur.id || s.id });
          addedSessions += 1;
        }
      }
    });
    stampedNewGames.forEach(g => {
      const k = gameKey(g);
      const matchIdx =
        (g.id && gIndexById.has(String(g.id)) ? gIndexById.get(String(g.id))! : undefined) ??
        gIndexByKey.get(k);
      if (matchIdx === undefined) {
        const nextIdx = existingGames.push(g) - 1;
        if (g.id) gIndexById.set(String(g.id), nextIdx);
        gIndexByKey.set(k, nextIdx);
        addedGames += 1;
      } else {
        const cur = existingGames[matchIdx] as Record<string, any>;
        const inc = g as Record<string, any>;
        if ((cur.isPlaceholder && !inc.isPlaceholder) || Number(g.updatedAt || 0) > Number(cur.updatedAt || 0)) {
          existingGames[matchIdx] = Object.assign({}, cur, g, { id: cur.id || g.id });
          addedGames += 1;
        }
      }
    });
    return { addedSessions, addedGames };
  };

  if (targetTeam === ctx.activeTeamName) {
    const counts = dedupeAndAppend(ctx.savedSessions, ctx.savedGames);
    if (counts.addedSessions > 0 || counts.addedGames > 0) {
      await ctx.persistCurrentTeamState({ immediate: true });
      ctx.renderCalendar();
      ctx.updateWorkspaceBadges();
    }
    return counts;
  }

  let snap: TeamSnapshot | null = null;
  try {
    snap = JSON.parse(localStorage.getItem('afc_team_state_' + targetTeam) || 'null');
  } catch {
    snap = null;
  }
  if (!snap || typeof snap !== 'object') {
    snap = {
      teamName: targetTeam,
      teamSlug: ctx.getTeamDocSlug(targetTeam),
      sessions: [],
      games: [],
      roster: [],
      gameRoster: [],
      deletedSessionIds: {},
      deletedGameIds: {},
      deletedPlayerIds: {},
      updatedAt: nowTs
    };
  }
  if (!Array.isArray(snap.sessions)) snap.sessions = [];
  if (!Array.isArray(snap.games)) snap.games = [];
  const counts = dedupeAndAppend(snap.sessions, snap.games);
  if (counts.addedSessions === 0 && counts.addedGames === 0) return counts;
  snap.updatedAt = nowTs;
  ctx.saveTeamSnapshotLocally(targetTeam, snap);
  if (ctx.getCalendarVisibleTeams().includes(targetTeam)) {
    ctx.renderCalendar();
  }

  await ctx.writeMergedTeamSnapshotToCloud(targetTeam, snap);
  return counts;
}

export async function saveCalendarEventToTeamTask(
  targetTeam: string,
  kind: string,
  record: Record<string, any>,
  ctx: SaveCalendarBatchContext
): Promise<void> {
  if (!targetTeam || !record) return;
  await saveCalendarEventsBatchToTeamTask(
    targetTeam,
    kind === 'game' ? [] : [record as SessionRecord],
    kind === 'game' ? [record as GameRecord] : [],
    ctx
  );
}

export interface DeleteCalendarEventContext {
  state: DeleteCalendarModalState;
  activeTeamName?: string;
  getSavedGames: () => GameRecord[];
  setSavedGames: (next: GameRecord[]) => void;
  getSavedSessions: () => SessionRecord[];
  setSavedSessions: (next: SessionRecord[]) => void;
  deletedGameIds: Record<string, number>;
  deletedSessionIds: Record<string, number>;
  getCurrentEditingGameId: () => string | null;
  setCurrentEditingGameId: (next: string | null) => void;
  getCurrentEditingSessionId: () => string | null;
  setCurrentEditingSessionId: (next: string | null) => void;
  setLoadedEditingSessionUpdatedAt: (ts: number) => void;
  getActiveTabKey: () => string;
  markSessionDirty: (dirty: boolean) => void;
  markGameDirty: (dirty: boolean) => void;
  persistCurrentTeamState: (opts?: Record<string, unknown>) => Promise<void>;
  renderCalendar: () => void;
  updateWorkspaceBadges: () => void;
  switchTab: (tabKey: string) => void;
  showToast: (msg: string) => void;
}

export async function executeDeleteCalendarEventTask(
  deleteAllMatching: boolean,
  ctx: DeleteCalendarEventContext
): Promise<void> {
  const pending = ctx.state.getPending();
  if (!pending) return;
  const { kind, id, matchKey } = pending;
  let removedCount = 0;
  const delTs = Date.now();

  if (kind === 'game') {
    const toKeep: GameRecord[] = [];
    ctx.getSavedGames().forEach(g => {
      const matches =
        deleteAllMatching && matchKey
          ? String(g.opponent || '').trim().toLowerCase() === matchKey
          : g.id === id;
      if (matches) {
        if (g.id) ctx.deletedGameIds[g.id] = delTs;
        removedCount++;
      } else {
        toKeep.push(g);
      }
    });
    ctx.setSavedGames(toKeep);
    const editGid = ctx.getCurrentEditingGameId();
    if (editGid && !toKeep.some(g => g.id === editGid)) {
      ctx.setCurrentEditingGameId(null);
      if (ctx.activeTeamName) rememberActiveGameIdForTeam(ctx.activeTeamName, null);
    }
  } else {
    const toKeep: SessionRecord[] = [];
    ctx.getSavedSessions().forEach(s => {
      const matches =
        deleteAllMatching && matchKey
          ? String(s.title || '').trim().toLowerCase() === matchKey
          : s.id === id;
      if (matches) {
        if (s.id) ctx.deletedSessionIds[s.id] = delTs;
        removedCount++;
      } else {
        toKeep.push(s);
      }
    });
    ctx.setSavedSessions(toKeep);
    const editSid = ctx.getCurrentEditingSessionId();
    if (editSid && !toKeep.some(s => s.id === editSid)) {
      ctx.setCurrentEditingSessionId(null);
      ctx.setLoadedEditingSessionUpdatedAt(0);
    }
  }

  const wasBuilderOpen = isSessionBuilderModalOpen();
  const activeTab = ctx.getActiveTabKey();
  closeDeleteCalendarEventModalView(ctx.state);
  ctx.markSessionDirty(false);
  ctx.markGameDirty(false);
  ctx.renderCalendar();
  ctx.updateWorkspaceBadges();
  const shouldGoHome =
    (kind === 'session' && wasBuilderOpen && !ctx.getCurrentEditingSessionId()) ||
    (kind === 'game' && activeTab === 'gameday' && !ctx.getCurrentEditingGameId());
  if (shouldGoHome) {
    if (wasBuilderOpen) closeSessionBuilderModalView();
    ctx.switchTab('calendar');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
  }
  await ctx.persistCurrentTeamState({ immediate: true });
  ctx.renderCalendar();
  ctx.updateWorkspaceBadges();
  ctx.showToast(
    'Deleted ' + removedCount + ' ' + (kind === 'game' ? 'game' : 'session') + (removedCount === 1 ? '' : 's') + ' from calendar.'
  );
}

export interface LoadGamePlannerContext {
  setCurrentEditingGameId: (id: string) => void;
  setActiveHalf: (half: number) => void;
  setOpponentFormation: (formation: string) => void;
  setShowOpponentOverlay: (show: boolean) => void;
  setGameSetPieces: (pieces: SetPieceMap) => void;
  setActiveSetPieceScenario: (scenario: 'att_corner' | 'def_corner' | 'free_kick' | 'throw_in') => void;
  setGameLineups: (lineups: Record<number, FormationSlot[]>) => void;
  setGameSubLogs: (logs: Array<{ minute: string; off: string; on: string; half?: number }>) => void;
  setGameMatchStatTags?: (tags: MatchStatTag[]) => void;
  setGameMatchNotes?: (notes: any[]) => void;
  setGameHalfDurations?: (durations: Record<number, number>) => void;
  setGameCompletedHalves?: (halves: number[]) => void;
  setIncludeTrainOnlyInGame?: (include: boolean) => void;
  gameRosterPlayers: Array<PlayerRecord & Record<string, any>>;
  markGameDirty: (dirty: boolean) => void;
  renderSubLogList: () => void;
  renderGameRoster: () => void;
  renderGamePitch: () => void;
  renderSessionGameNotesBanner: () => void;
  activeTeamName?: string;
  switchTab: (tabKey: string) => void;
}

export function loadGameIntoPlannerView(
  g: GameRecord & { team?: string; attendanceSnapshot?: Array<{ name: string; status?: string; reason?: string }> },
  ctx: LoadGamePlannerContext,
  opts?: { skipTabSwitch?: boolean }
): void {
  ctx.setCurrentEditingGameId(g.id);
  const teamKey = g.team || ctx.activeTeamName || '';
  if (teamKey) rememberActiveGameIdForTeam(teamKey, g.id);
  ctx.setActiveHalf(1);
  const h1Btn = document.getElementById('selectHalf1Btn');
  const h2Btn = document.getElementById('selectHalf2Btn');
  if (h1Btn && h2Btn) {
    h1Btn.className = 'btn btn-primary btn-sm';
    h2Btn.className = 'btn btn-outline btn-sm';
  }
  const setVal = (id: string, val: string | number) => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
    if (el) el.value = String(val);
  };
  setVal('gameOpponentInput', g.opponent || 'Opponent FC');
  setVal('gameDateInput', g.date || getLocalTodayIso());
  setVal('gameTimeInput', g.time || '10:00 AM');
  setVal('gameLocationInput', g.location || 'Field 1');
  setVal('gameGoalsForInput', g.goalsFor || 0);
  setVal('gameGoalsAgainstInput', g.goalsAgainst || 0);
  setVal('halftimeTalkInput', g.halftimeTalk || '');
  setVal('postGameNotesInput', g.postGameNotes || '');
  const usForm = g.formation || '4-4-2 Flat';
  setVal('gameFormationSelect', usForm);

  const oppForm = g.opponentFormation || '4-3-3';
  ctx.setOpponentFormation(oppForm);
  ctx.setShowOpponentOverlay(Boolean(g.showOpponentOverlay));
  setVal('opponentFormationSelect', oppForm);

  ctx.setGameSetPieces(normalizeGameSetPieces(g.setPieces));
  ctx.setActiveSetPieceScenario('att_corner');
  if (g.lineups) {
    const cloned: Record<number, FormationSlot[]> = JSON.parse(JSON.stringify(g.lineups));
    const formSlots = FORMATIONS[usForm] || FORMATIONS['4-4-2 Flat'];
    if (!Array.isArray(cloned[1])) {
      cloned[1] = formSlots.map((s, i) => ({ id: 'h1_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' }));
    }
    if (!Array.isArray(cloned[2])) {
      cloned[2] = formSlots.map((s, i) => ({ id: 'h2_' + i, pos: s.pos, x: s.x, y: s.y, playerName: '' }));
    }
    ctx.setGameLineups(cloned);
  }
  ctx.setGameSubLogs(Array.isArray(g.subLogs) ? JSON.parse(JSON.stringify(g.subLogs)) : []);
  if (typeof ctx.setGameMatchStatTags === 'function') {
    ctx.setGameMatchStatTags(Array.isArray(g.matchStatTags) ? JSON.parse(JSON.stringify(g.matchStatTags)) : []);
  }
  if (typeof ctx.setGameMatchNotes === 'function') {
    ctx.setGameMatchNotes(Array.isArray(g.matchNotes) ? JSON.parse(JSON.stringify(g.matchNotes)) : []);
  }
  if (typeof ctx.setGameHalfDurations === 'function') {
    ctx.setGameHalfDurations(
      g.halfDurationsSeconds && typeof g.halfDurationsSeconds === 'object'
        ? JSON.parse(JSON.stringify(g.halfDurationsSeconds))
        : {}
    );
  }
  if (typeof ctx.setGameCompletedHalves === 'function') {
    ctx.setGameCompletedHalves(Array.isArray(g.completedHalves) ? g.completedHalves.slice() : []);
  }
  if (typeof ctx.setIncludeTrainOnlyInGame === 'function') {
    ctx.setIncludeTrainOnlyInGame(Boolean(g.includeTrainOnlyOverride));
  }
  const includeChk = document.getElementById('includeTrainOnlyGameCheckbox') as HTMLInputElement | null;
  if (includeChk) includeChk.checked = Boolean(g.includeTrainOnlyOverride);
  if (Array.isArray(g.attendanceSnapshot)) {
    const snapMap = new Map(
      g.attendanceSnapshot
        .filter(item => item && typeof item === 'object')
        .map(item => [String(item.name || '').toLowerCase(), item])
    );
    ctx.gameRosterPlayers.forEach(p => {
      const found = snapMap.get(String(p.name || '').toLowerCase());
      if (found) {
        p.attendanceStatus = (found.status as PlayerRecord['attendanceStatus']) || 'present';
        p.present = p.attendanceStatus === 'present';
        p.absenceReason = found.reason || '';
      }
    });
  }
  ctx.markGameDirty(false);
  ctx.renderSubLogList();
  ctx.renderGameRoster();
  ctx.renderGamePitch();
  ctx.renderSessionGameNotesBanner();
  syncGamedayBannerSummary();
  if (!opts?.skipTabSwitch) ctx.switchTab('gameday');
}

export interface LoadSessionBuilderContext {
  initLoadedSessionState: (session: SessionRecord) => void;
  setCurrentSessionParts: (parts: SessionPart[]) => void;
  rosterPlayers: Array<PlayerRecord & Record<string, any>>;
  markSessionDirty: (dirty: boolean) => void;
  renderRoster: () => void;
  renderSessionParts: () => void;
  switchTab: (tabKey: string) => void;
}

export function loadSessionIntoBuilderView(
  s: SessionRecord,
  ctx: LoadSessionBuilderContext
): void {
  if (!s || typeof s !== 'object') return;
  ctx.initLoadedSessionState(s);
  const setVal = (id: string, val: string) => {
    const el = document.getElementById(id) as HTMLInputElement | null;
    if (el) el.value = val;
  };
  setVal('sessionTitleInput', s.title || '');
  setVal('sessionDateInput', s.date || getLocalTodayIso());
  setVal('sessionTimeInput', s.time || '');
  setVal('sessionCoachInput', resolveEffectiveSessionCoachName(s.coach, s.createdByName));

  const rawParts = Array.isArray(s.parts)
    ? JSON.parse(JSON.stringify(s.parts.filter(p => p && typeof p === 'object')))
    : [];
  const hiddenTabs = Array.isArray(s.hiddenPhaseTabs) ? s.hiddenPhaseTabs : [];
  ctx.setCurrentSessionParts(
    (hiddenTabs.includes('teamtalk')
      ? rawParts
      : ensureStandardTeamTalkPart(rawParts, s.sessionCoachingPoints || '')) as SessionPart[]
  );
  if (Array.isArray(s.attendanceSnapshot)) {
    const snapMap = new Map(
      s.attendanceSnapshot
        .filter(item => item && typeof item === 'object')
        .map(item => [String(item.name || '').toLowerCase(), item])
    );
    ctx.rosterPlayers.forEach(p => {
      const found = snapMap.get(String(p.name || '').toLowerCase());
      if (found) {
        p.attendanceStatus = found.status || 'present';
        p.present = p.attendanceStatus === 'present';
        p.absenceReason = found.reason || '';
      }
    });
  }
  ctx.markSessionDirty(false);
  ctx.renderRoster();
  ctx.renderSessionParts();
  ctx.switchTab('builder');
}
