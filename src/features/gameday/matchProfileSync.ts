import type { FeedbackLogEntry, MatchCoachingNote } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { computeLiveMatchPlayerMinutes, formatPlayingTime } from './playerMinutes.ts';
import { getNoteAssociatedPlayers } from './playerNameMatcher.ts';

export interface MatchProfileSyncStateSlice {
  currentEditingGameId: string | null;
  gameLineups: { 1: any[]; 2: any[] };
  gameSubLogs: any[];
  gameMatchNotes: MatchCoachingNote[];
  gameHalfDurations: Record<number, number>;
  activeHalf: number;
  matchClockSeconds: number;
  matchClockInitialSeconds?: number;
  rosterPlayers?: any[];
  savedGames?: any[];
  currentUser?: any;
}

export interface MatchSyncApprovalItem {
  playerIdx: number;
  playerName: string;
  entryId: string;
  kind: 'minutes' | 'note';
  preview: string;
  visibility: 'private' | 'public';
}

export function isFeedbackVisibleToPlayer(entry: Record<string, any> | null | undefined): boolean {
  return Boolean(entry) && entry?.visibility !== 'private';
}

export function dedupePlayerFeedbackLog<T extends Record<string, any>>(entries: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const fb of entries) {
    if (!fb) continue;
    const cat = String(fb.category || '').trim().toLowerCase();
    const date = String(fb.date || '').trim();
    const noteNorm = String(fb.note || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const isMatchDay = cat === 'match day';
    const key = isMatchDay ? `md|${date}|${noteNorm}` : (fb.id ? `id|${String(fb.id)}` : `raw|${cat}|${date}|${noteNorm}`);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(fb);
  }
  return out;
}

function readInputVal(id: string, fallback = ''): string {
  if (typeof document === 'undefined') return fallback;
  return ((document.getElementById(id) as HTMLInputElement | null)?.value ?? fallback).trim();
}

function slugPart(val: string): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'item';
}

export function buildMatchSourceGameKey(state: MatchProfileSyncStateSlice): string {
  const dateStr = readInputVal('gameDateInput') || new Date().toISOString().slice(0, 10);
  const opponent = readInputVal('gameOpponentInput', 'Opponent');
  return state.currentEditingGameId
    ? String(state.currentEditingGameId)
    : `${dateStr}_${slugPart(opponent)}`;
}

/**
 * Automatically syncs playing time summaries and player-tagged match notes
 * into each player's profile feedbackLog strictly as coach-only (visibility: 'private')
 * unless a coach has already explicitly approved that entry as 'public'.
 */
export function autoSyncMatchToPlayerProfiles(
  state: MatchProfileSyncStateSlice,
  cb?: {
    persistCurrentTeamState?: (opts?: { immediate?: boolean }) => void | Promise<void>;
    renderRoster?: () => void;
  },
  overrideMinutesRows?: Array<{
    name: string;
    seconds: number;
    pctPlayed: number;
    positions: Array<{ pos: string; seconds: number }>;
  }>
): { updatedCount: number; sourceGameId: string; items: MatchSyncApprovalItem[] } {
  const roster = Array.isArray(state.rosterPlayers) ? state.rosterPlayers : [];
  const sourceGameId = buildMatchSourceGameKey(state);
  if (roster.length === 0) return { updatedCount: 0, sourceGameId, items: [] };

  const dateStr = readInputVal('gameDateInput') || new Date().toISOString().slice(0, 10);
  const opponent = readInputVal('gameOpponentInput', 'Opponent');
  const author = state.currentUser?.displayName || state.currentUser?.email || 'Coach';

  const minutesRows =
    overrideMinutesRows ??
    computeLiveMatchPlayerMinutes({
      gameLineups: state.gameLineups,
      subLogs: Array.isArray(state.gameSubLogs) ? state.gameSubLogs : [],
      activeHalf: state.activeHalf,
      matchClockSeconds: state.matchClockSeconds,
      matchClockInitialSeconds: Number(state.matchClockInitialSeconds || 2400),
      halfDurationsSeconds: state.gameHalfDurations || {}
    }).rows;

  const savedGame = state.currentEditingGameId
    ? (Array.isArray(state.savedGames) ? state.savedGames.find((g: any) => g && g.id === state.currentEditingGameId) : null)
    : null;
  const dismissedKeys = new Set<string>(Array.isArray(savedGame?.deletedSyncEntryIds) ? savedGame.deletedSyncEntryIds : []);

  const fallbackKey = `${dateStr}_${slugPart(opponent)}`;
  const minsPrefix = `vs ${opponent}: Played `.toLowerCase();
  const upsertEntry = (
    p: any,
    playerIdx: number,
    entryId: string,
    kind: 'minutes' | 'note',
    noteText: string,
    previewText: string,
    items: MatchSyncApprovalItem[]
  ): boolean => {
    const dismissKey = `${String(p?.name || '').trim().toLowerCase()}:${entryId}`;
    if (dismissedKeys.has(dismissKey)) return false;
    if (!Array.isArray(p.feedbackLog)) p.feedbackLog = [];
    const normNote = noteText.trim().replace(/\s+/g, ' ').toLowerCase();
    const matchesSame = (f: any): boolean => {
      if (!f) return false;
      if (f.id === entryId) return true;
      if (kind === 'minutes' && (f.id === `match_sync_${sourceGameId}` || f.id === `match_sync_${fallbackKey}` || f.id === `match_sync_mins_${fallbackKey}`)) return true;
      if (String(f.category || '').trim().toLowerCase() !== 'match day') return false;
      if (String(f.date || '').trim() !== dateStr) return false;
      const fn = String(f.note || '').trim().replace(/\s+/g, ' ').toLowerCase();
      return fn === normNote || (kind === 'minutes' && fn.startsWith(minsPrefix));
    };
    const matchIdxs = p.feedbackLog.reduce((acc: number[], f: any, i: number) => (matchesSame(f) ? [...acc, i] : acc), []);
    const existingIdx = matchIdxs.length > 0 ? matchIdxs[0] : -1;
    const existing = existingIdx >= 0 ? (p.feedbackLog[existingIdx] as FeedbackLogEntry) : null;
    const visibility: 'private' | 'public' = matchIdxs.some((i: number) => p.feedbackLog[i]?.visibility === 'public')
      ? 'public'
      : 'private';

    items.push({
      playerIdx,
      playerName: String(p.name || 'Player'),
      entryId,
      kind,
      preview: previewText,
      visibility
    });

    const hasDupes = matchIdxs.length > 1;
    if (
      !hasDupes &&
      existing &&
      existing.id === entryId &&
      existing.note === noteText &&
      existing.visibility === visibility &&
      existing.sourceGameId === sourceGameId
    ) {
      return false;
    }

    const nextEntry: FeedbackLogEntry = {
      id: entryId,
      date: dateStr,
      author,
      category: 'Match Day',
      note: noteText,
      visibility,
      sourceGameId
    };
    if (existingIdx >= 0) {
      p.feedbackLog[existingIdx] = nextEntry;
      for (let k = matchIdxs.length - 1; k >= 1; k--) {
        p.feedbackLog.splice(matchIdxs[k], 1);
      }
    } else {
      p.feedbackLog.unshift(nextEntry);
    }
    p.updatedAt = Date.now();
    return true;
  };

  let updatedCount = 0;
  const items: MatchSyncApprovalItem[] = [];

  roster.forEach((p: any, playerIdx: number) => {
    const key = String(p?.name || '').trim().toLowerCase();
    if (!key) return;
    let touched = false;

    const mins = minutesRows.find(r => r.name.trim().toLowerCase() === key);
    if (mins && mins.seconds > 0) {
      const posSplit = mins.positions.map(ps => `${ps.pos} ${formatPlayingTime(ps.seconds)}`).join(', ');
      const body = `Played ${formatPlayingTime(mins.seconds)} (${mins.pctPlayed}%)${posSplit ? ' [' + posSplit + ']' : ''}`;
      const noteText = `vs ${opponent}: ${body}`;
      const minsEntryId = `match_sync_mins_${sourceGameId}`;
      if (upsertEntry(p, playerIdx, minsEntryId, 'minutes', noteText, body, items)) {
        touched = true;
      }
    }

    const taggedNotes = (state.gameMatchNotes || []).filter(n =>
      getNoteAssociatedPlayers(n).some(nm => nm.toLowerCase() === key)
    );
    taggedNotes.forEach(n => {
      const noteIdSlug = slugPart(n.id || `${n.half || 1}_${n.minute}_${String(n.text || '').slice(0, 12)}`);
      const entryId = `match_sync_note_${sourceGameId}_${noteIdSlug}_${slugPart(key)}`;
      const tagBody = `[H${n.half || 1} ${n.minute}] ${n.text}`;
      const noteText = `vs ${opponent} ${tagBody}`;
      if (upsertEntry(p, playerIdx, entryId, 'note', noteText, tagBody, items)) {
        touched = true;
      }
    });

    if (Array.isArray(p.feedbackLog) && p.feedbackLog.length > 1) {
      const deduped = dedupePlayerFeedbackLog(p.feedbackLog);
      if (deduped.length !== p.feedbackLog.length) {
        p.feedbackLog = deduped;
        p.updatedAt = Date.now();
        touched = true;
      }
    }

    if (touched) updatedCount++;
  });

  if (updatedCount > 0) {
    cb?.renderRoster?.();
    void cb?.persistCurrentTeamState?.({ immediate: true });
  }

  return { updatedCount, sourceGameId, items };
}

function ensureApprovalModalEl(): HTMLElement {
  let backdrop = document.getElementById('matchApprovalPromptBackdrop');
  if (backdrop) return backdrop;
  backdrop = document.createElement('div');
  backdrop.id = 'matchApprovalPromptBackdrop';
  backdrop.className = 'gd-summary-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'matchApprovalModalTitle');
  backdrop.innerHTML =
    '<div class="gd-summary-card gd-approval-card">' +
      '<div class="gd-summary-head">' +
        '<div>' +
          '<div class="gd-summary-kicker">Synced to Profiles • Coach-Only by Default</div>' +
          '<h3 id="matchApprovalModalTitle" class="gd-summary-title">Approve Match Items</h3>' +
          '<div id="matchApprovalMeta" class="gd-summary-meta"></div>' +
        '</div>' +
        '<button type="button" class="btn btn-outline btn-sm" id="matchApprovalCloseXBtn" aria-label="Close approval prompt">&times;</button>' +
      '</div>' +
      '<div class="gd-approval-bulk-row">' +
        '<span class="gd-approval-bulk-hint">Set each item as <strong>Private</strong> (coaches only) or <strong>Public</strong> (visible to player):</span>' +
        '<div class="gd-approval-bulk-btns">' +
          '<button type="button" class="btn btn-outline btn-sm" id="matchApprovalAllPrivateBtn">All Private</button>' +
          '<button type="button" class="btn btn-outline btn-sm" id="matchApprovalAllPublicBtn">All Public</button>' +
        '</div>' +
      '</div>' +
      '<div id="matchApprovalBody" class="gd-summary-body gd-approval-body"></div>' +
      '<div class="gd-summary-foot">' +
        '<button type="button" class="btn btn-outline btn-sm" id="matchApprovalSkipBtn">Keep Private</button>' +
        '<button type="button" class="btn btn-emerald btn-sm" id="matchApprovalSaveBtn">Save Visibility</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(backdrop);
  return backdrop;
}

export function openMatchApprovalPromptModal(opts: {
  opponent: string;
  items: MatchSyncApprovalItem[];
  onSave: (choices: Array<{ playerIdx: number; entryId: string; visibility: 'private' | 'public' }>) => void;
  onDelete?: (item: MatchSyncApprovalItem, remainingItems: MatchSyncApprovalItem[]) => void;
  showToast?: (msg: string) => void;
}): void {
  if (typeof document === 'undefined') return;
  const backdrop = ensureApprovalModalEl();
  const metaEl = document.getElementById('matchApprovalMeta');
  const bodyEl = document.getElementById('matchApprovalBody');
  const closeXBtn = document.getElementById('matchApprovalCloseXBtn') as HTMLButtonElement | null;
  const skipBtn = document.getElementById('matchApprovalSkipBtn') as HTMLButtonElement | null;
  const saveBtn = document.getElementById('matchApprovalSaveBtn') as HTMLButtonElement | null;
  const allPrivBtn = document.getElementById('matchApprovalAllPrivateBtn') as HTMLButtonElement | null;
  const allPubBtn = document.getElementById('matchApprovalAllPublicBtn') as HTMLButtonElement | null;

  const workingItems = opts.items.slice();
  const choices = new Map<string, 'private' | 'public'>();
  workingItems.forEach(item => {
    choices.set(`${item.playerIdx}:${item.entryId}`, item.visibility);
  });

  const updateMeta = () => {
    if (!metaEl) return;
    metaEl.textContent =
      `vs ${opts.opponent || 'Opponent'} • ${workingItems.length} synced item${workingItems.length === 1 ? '' : 's'}`;
  };
  updateMeta();

  const renderRows = () => {
    if (!bodyEl) return;
    updateMeta();
    if (workingItems.length === 0) {
      bodyEl.innerHTML =
        '<div class="gd-summary-empty">No synced match items left to review.</div>';
      return;
    }
    bodyEl.innerHTML = workingItems
      .map(item => {
        const key = `${item.playerIdx}:${item.entryId}`;
        const cur = choices.get(key) || 'private';
        const kindLabel = item.kind === 'note' ? 'Match Note' : 'Playing Time';
        return (
          '<div class="gd-approval-row" data-approval-key="' + escapeHtml(key) + '">' +
            '<div class="gd-approval-row-main">' +
              '<div class="gd-approval-row-head">' +
                '<strong class="gd-approval-player">' + escapeHtml(formatPlayerShortName(item.playerName)) + '</strong>' +
                '<span class="gd-approval-kind">' + kindLabel + '</span>' +
              '</div>' +
              '<div class="gd-approval-preview">' + escapeHtml(item.preview) + '</div>' +
            '</div>' +
            '<div class="gd-approval-row-actions">' +
              '<div class="gd-approval-toggle" role="group" aria-label="Visibility for ' + escapeHtml(item.playerName) + '">' +
                '<button type="button" class="gd-approval-opt' + (cur === 'private' ? ' is-private-active' : '') + '" data-vis-key="' + escapeHtml(key) + '" data-vis-val="private">Private</button>' +
                '<button type="button" class="gd-approval-opt' + (cur === 'public' ? ' is-public-active' : '') + '" data-vis-key="' + escapeHtml(key) + '" data-vis-val="public">Public</button>' +
              '</div>' +
              (opts.onDelete
                ? '<button type="button" class="gd-approval-delete-btn" data-del-key="' + escapeHtml(key) + '" aria-label="Delete item for ' + escapeHtml(item.playerName) + '" title="Delete synced item">Delete</button>'
                : '') +
            '</div>' +
          '</div>'
        );
      })
      .join('');

    bodyEl.querySelectorAll<HTMLButtonElement>('[data-vis-key]').forEach(btn => {
      btn.onclick = () => {
        const key = btn.getAttribute('data-vis-key') || '';
        const val = btn.getAttribute('data-vis-val') === 'public' ? 'public' : 'private';
        if (!key) return;
        choices.set(key, val);
        renderRows();
      };
    });

    bodyEl.querySelectorAll<HTMLButtonElement>('[data-del-key]').forEach(btn => {
      btn.onclick = () => {
        if (!opts.onDelete) return;
        const key = btn.getAttribute('data-del-key') || '';
        const idx = workingItems.findIndex(item => `${item.playerIdx}:${item.entryId}` === key);
        if (idx < 0) return;
        const [removed] = workingItems.splice(idx, 1);
        choices.delete(key);
        opts.onDelete(removed, workingItems.slice());
        renderRows();
      };
    });
  };

  renderRows();

  const close = () => backdrop.classList.remove('open');
  if (closeXBtn) closeXBtn.onclick = close;
  if (skipBtn) skipBtn.onclick = close;
  backdrop.onclick = e => {
    if (e.target === backdrop) close();
  };
  if (allPrivBtn) {
    allPrivBtn.onclick = () => {
      workingItems.forEach(item => choices.set(`${item.playerIdx}:${item.entryId}`, 'private'));
      renderRows();
    };
  }
  if (allPubBtn) {
    allPubBtn.onclick = () => {
      workingItems.forEach(item => choices.set(`${item.playerIdx}:${item.entryId}`, 'public'));
      renderRows();
    };
  }
  if (saveBtn) {
    saveBtn.onclick = () => {
      const payload = workingItems.map(item => ({
        playerIdx: item.playerIdx,
        entryId: item.entryId,
        visibility: choices.get(`${item.playerIdx}:${item.entryId}`) || 'private'
      }));
      opts.onSave(payload);
      close();
    };
  }

  backdrop.classList.add('open');
}

export function applyMatchApprovalChoices(
  state: MatchProfileSyncStateSlice,
  choices: Array<{ playerIdx: number; entryId: string; visibility: 'private' | 'public' }>,
  cb?: {
    persistCurrentTeamState?: (opts?: { immediate?: boolean }) => void | Promise<void>;
    renderRoster?: () => void;
    showToast?: (msg: string) => void;
  }
): void {
  const roster = Array.isArray(state.rosterPlayers) ? state.rosterPlayers : [];
  let publicCount = 0;
  let privateCount = 0;
  let changed = 0;

  choices.forEach(choice => {
    const p = roster[choice.playerIdx];
    if (!p || !Array.isArray(p.feedbackLog)) return;
    const entry = p.feedbackLog.find((f: any) => f && f.id === choice.entryId);
    if (!entry) return;
    if (choice.visibility === 'public') publicCount++;
    else privateCount++;
    if (entry.visibility !== choice.visibility) {
      entry.visibility = choice.visibility;
      p.updatedAt = Date.now();
      changed++;
    }
  });

  if (changed > 0) {
    cb?.renderRoster?.();
    void cb?.persistCurrentTeamState?.({ immediate: true });
  }
  cb?.showToast?.(`Saved visibility: ${publicCount} public, ${privateCount} coach-only.`);
}

export function deleteMatchApprovalItem(
  state: MatchProfileSyncStateSlice,
  item: MatchSyncApprovalItem,
  cb?: {
    persistCurrentTeamState?: (opts?: { immediate?: boolean }) => void | Promise<void>;
    renderRoster?: () => void;
    showToast?: (msg: string) => void;
  }
): void {
  const roster = Array.isArray(state.rosterPlayers) ? state.rosterPlayers : [];
  const p = roster[item.playerIdx];
  if (p && Array.isArray(p.feedbackLog)) {
    const idx = p.feedbackLog.findIndex((f: any) => f && f.id === item.entryId);
    if (idx >= 0) {
      p.feedbackLog.splice(idx, 1);
      p.updatedAt = Date.now();
    }
  }
  const savedGame = state.currentEditingGameId
    ? (Array.isArray(state.savedGames) ? state.savedGames.find((g: any) => g && g.id === state.currentEditingGameId) : null)
    : null;
  if (savedGame) {
    if (!Array.isArray(savedGame.deletedSyncEntryIds)) savedGame.deletedSyncEntryIds = [];
    const dismissKey = `${String(item.playerName || '').trim().toLowerCase()}:${item.entryId}`;
    if (!savedGame.deletedSyncEntryIds.includes(dismissKey)) {
      savedGame.deletedSyncEntryIds.push(dismissKey);
    }
  }
  cb?.renderRoster?.();
  void cb?.persistCurrentTeamState?.({ immediate: true });
  cb?.showToast?.(`Deleted synced item for ${formatPlayerShortName(item.playerName)}.`);
}
