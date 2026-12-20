import {
  getFitnessStatusLabel,
  isTrainOnlyPlayer,
  normalizePlayerAttendanceModel
} from '../../shared/utils/evaluation.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { isGameDayReadOnly, isGamedayBenchCollapsed, setGamedayBenchCollapsed } from './gamedayBannerUi.ts';
import {
  bindBenchClickDragScroll,
  bindBenchInfoPopover,
  renderBenchInfoButtonHtml
} from './benchScrollAndHold.ts';
import { bindPlayerHoldGesture, openGamedayPlayerHoldMenu } from './playerHoldMenu.ts';
import {
  formatPlayingTime,
  renderPlayerMinutesInlineMeta,
  renderPlayerMinutesPctBadge,
  type LivePlayerMinutesSummary
} from './playerMinutes.ts';

export interface UnifiedSquadEntry {
  p: Record<string, any> & { name: string; positions?: string[] };
  idx: number;
  isPresent: boolean;
  onPitchPos: string;
}

export interface UnifiedSquadPanelParams {
  benchEl: HTMLElement | null;
  gameRosterPlayers: Array<Record<string, any>>;
  gameLineups: Record<number, Array<Record<string, any>>>;
  activeHalf: number;
  includeTrainOnlyInGame: boolean;
  liveMins: LivePlayerMinutesSummary | null;
  markGameDirty: (dirty: boolean) => void;
  persistCurrentTeamState: (opts?: Record<string, any>) => unknown;
  onRefresh: () => void;
  showToast: (msg: string) => void;
}

function renderMinsBadgeHtml(rawName: string, liveMins: LivePlayerMinutesSummary | null): string {
  const key = String(rawName || '').trim().toLowerCase();
  if (!key) return '';
  const secs = liveMins?.secondsByKey.get(key) || 0;
  const visStyle = liveMins?.hasClockOrSubs ? '' : ' style="display:none;"';
  return (
    '<span class="player-mins-badge" data-player-mins-badge="' +
    escapeHtml(key) +
    '"' +
    visStyle +
    '>' +
    formatPlayingTime(secs) +
    '</span>'
  );
}

function renderCompactBadges(p: Record<string, any>): string {
  const tags: string[] = [];
  if (p.trainOnly) {
    tags.push(
      '<span class="badge badge-amber gd-squad-mini-tag" title="Train-Only Override active for this game">TRAIN ONLY</span>'
    );
  }
  if (p.isCallUp) {
    tags.push(
      '<span class="callup-badge gd-squad-mini-tag" title="' +
        escapeHtml(p.homeTeam || 'Club Call-Up') +
        '">CALL-UP' +
        (p.homeTeam ? ' • ' + escapeHtml(p.homeTeam) : '') +
        '</span>'
    );
  }
  if (p.fitnessStatus && p.fitnessStatus !== 'fit') {
    const label =
      p.fitnessStatus === 'limited'
        ? 'LIMITED'
        : p.fitnessStatus === 'injured'
          ? 'INJURED'
          : getFitnessStatusLabel(p.fitnessStatus).toUpperCase();
    tags.push(
      '<span class="fitness-pill fitness-' +
        escapeHtml(p.fitnessStatus) +
        ' gd-squad-mini-tag">' +
        escapeHtml(label) +
        '</span>'
    );
  }
  return tags.length ? '<div class="gd-squad-row-tags">' + tags.join('') + '</div>' : '';
}

export function renderAttControls(entry: { p: Record<string, any> & { name: string }; idx: number; isPresent: boolean }, isReadOnly: boolean): string {
  const { p, idx, isPresent } = entry;
  const removeCallUpBtn =
    p.gameOnly && p.isCallUp && !isReadOnly
      ? '<button type="button" class="gd-squad-remove-callup remove-game-callup-btn" data-idx="' +
        idx +
        '" title="Remove temporary call-up" aria-label="Remove temporary call-up">&times;</button>'
      : '';
  return (
    '<div class="gd-squad-att-actions">' +
    removeCallUpBtn +
    '<button type="button" class="att-toggle-btn gd-squad-att-btn game-att-present-btn' +
    (isPresent ? ' present-active' : '') +
    '" data-idx="' +
    idx +
    '" title="Available" aria-label="Mark ' +
    escapeHtml(p.name) +
    ' available"' +
    (isReadOnly ? ' disabled' : '') +
    '>&#10003;</button>' +
    '<button type="button" class="att-toggle-btn gd-squad-att-btn game-att-absent-btn' +
    (!isPresent ? ' absent-active' : '') +
    '" data-idx="' +
    idx +
    '" title="Not Available" aria-label="Mark ' +
    escapeHtml(p.name) +
    ' not available"' +
    (isReadOnly ? ' disabled' : '') +
    '>&#10005;</button>' +
    '</div>'
  );
}

function renderSquadRow(
  entry: UnifiedSquadEntry,
  kind: 'bench' | 'onpitch' | 'absent',
  liveMins: LivePlayerMinutesSummary | null,
  isReadOnly: boolean
): string {
  const { p, idx, onPitchPos } = entry;
  const displayName =
    (p.jerseyNumber ? '#' + escapeHtml(p.jerseyNumber) + ' ' : '') + escapeHtml(formatPlayerShortName(p.name));
  const posText = kind === 'onpitch' && onPitchPos ? onPitchPos : p.positions && p.positions.length ? p.positions.join('/') : '';
  const posPill = posText
    ? '<span class="pos-pill' + (kind === 'onpitch' ? ' is-assigned-pos' : '') + '">' + escapeHtml(posText) + '</span>'
    : '';
  const minsBadge = kind === 'absent' ? '' : renderMinsBadgeHtml(p.name, liveMins);
  const tagsRow = renderCompactBadges(p);
  const extraAttrs =
    kind === 'bench'
      ? ' draggable="false" data-player-name="' + escapeHtml(p.name) + '"'
      : kind === 'onpitch'
        ? ' data-hold-player="' + escapeHtml(p.name) + '" data-hold-pos="' + escapeHtml(onPitchPos) + '"'
        : ' data-hold-player="' + escapeHtml(p.name) + '"';
  const rowCls =
    kind === 'bench'
      ? 'bench-chip gd-squad-row is-bench'
      : kind === 'onpitch'
        ? 'gd-squad-row is-on-pitch'
        : 'gd-squad-row is-absent';
  const dot = kind === 'onpitch' ? '<span class="gd-squad-status-dot" aria-hidden="true"></span>' : '';
  const reasonRow =
    kind === 'absent'
      ? '<input type="text" class="input game-absence-reason-input gd-squad-reason-input" data-idx="' +
        idx +
        '" value="' +
        escapeHtml(p.absenceReason || '') +
        '" placeholder="Absence reason (e.g. Injured, Sick)..."' +
        (isReadOnly ? ' readonly disabled' : '') +
        ' />'
      : '';

  const pctBadge = kind === 'absent' ? '' : renderPlayerMinutesPctBadge(p.name, liveMins);
  const minsMeta = kind === 'absent' ? '' : renderPlayerMinutesInlineMeta(p.name, liveMins, { omitPct: true });

  return (
    '<div class="' +
    rowCls +
    '"' +
    extraAttrs +
    ' title="' +
    escapeHtml(p.name) +
    '">' +
    '<div class="gd-squad-row-main">' +
    dot +
    '<span class="gd-squad-row-name">' +
    displayName +
    '</span>' +
    minsBadge +
    pctBadge +
    posPill +
    renderAttControls(entry, isReadOnly) +
    '</div>' +
    minsMeta +
    tagsRow +
    reasonRow +
    '</div>'
  );
}

export function renderUnifiedSquadPanel(params: UnifiedSquadPanelParams): void {
  const {
    benchEl,
    gameRosterPlayers,
    gameLineups,
    activeHalf,
    includeTrainOnlyInGame,
    liveMins,
    markGameDirty,
    persistCurrentTeamState,
    onRefresh,
    showToast
  } = params;

  gameRosterPlayers.forEach(normalizePlayerAttendanceModel);
  const isReadOnly = isGameDayReadOnly();
  const summaryEl = document.getElementById('gameRosterSummaryText');
  const includeChk = document.getElementById('includeTrainOnlyGameCheckbox') as HTMLInputElement | null;
  if (includeChk) includeChk.checked = Boolean(includeTrainOnlyInGame);

  const tokens = gameLineups[activeHalf] || [];
  const onPitchPosByName = new Map<string, string>();
  tokens.forEach(t => {
    if (t && t.playerName) {
      const k = String(t.playerName).trim();
      if (k) onPitchPosByName.set(k, String(t.pos || '').toUpperCase());
    }
  });

  const visibleEntries: UnifiedSquadEntry[] = [];
  gameRosterPlayers.forEach((p, idx) => {
    if (!p || typeof p.name !== 'string' || !p.name.trim()) return;
    if (!includeTrainOnlyInGame && isTrainOnlyPlayer(p)) return;
    const isPresent = (p.attendanceStatus || (p.present ? 'present' : 'unexcused')) === 'present';
    const onPitchPos = onPitchPosByName.get(p.name) || '';
    visibleEntries.push({ p: p as UnifiedSquadEntry['p'], idx, isPresent, onPitchPos });
  });

  const hiddenTrainOnlyCount = gameRosterPlayers.filter(p => isTrainOnlyPlayer(p)).length;
  const benchEntries = visibleEntries.filter(e => e.isPresent && !e.onPitchPos);
  const onPitchEntries = visibleEntries.filter(e => e.isPresent && Boolean(e.onPitchPos));
  const absentEntries = visibleEntries.filter(e => !e.isPresent);
  const availCount = benchEntries.length + onPitchEntries.length;

  if (summaryEl) {
    summaryEl.textContent =
      availCount +
      ' Available • ' +
      absentEntries.length +
      ' Out' +
      (!includeTrainOnlyInGame && hiddenTrainOnlyCount > 0 ? ' • ' + hiddenTrainOnlyCount + ' Train-Only hidden' : '');
  }

  if (!benchEl) return;

  const isBenchCollapsed = isGamedayBenchCollapsed();
  const benchToggleLabel = isBenchCollapsed ? 'Show squad & bench' : 'Hide squad & bench';

  const benchHtml = benchEntries.length
    ? benchEntries.map(e => renderSquadRow(e, 'bench', liveMins, isReadOnly)).join('')
    : '<div class="gd-squad-empty">' +
      (availCount > 0 ? 'All available players are on the pitch.' : 'No players marked available yet.') +
      '</div>';

  const onPitchHtml = onPitchEntries.length
    ? '<div class="gd-squad-section-label">On Pitch (' +
      onPitchEntries.length +
      ')</div>' +
      onPitchEntries.map(e => renderSquadRow(e, 'onpitch', liveMins, isReadOnly)).join('')
    : '';

  const absentHtml = absentEntries.length
    ? '<div class="gd-squad-section-label is-absent">Not Available (' +
      absentEntries.length +
      ')</div>' +
      absentEntries.map(e => renderSquadRow(e, 'absent', liveMins, isReadOnly)).join('')
    : '';

  benchEl.innerHTML =
    '<div class="bench-dock gd-unified-squad-dock' +
    (isBenchCollapsed ? ' is-collapsed' : '') +
    '">' +
    '<div id="gdBenchHeader" class="bench-dock-header">' +
    '<div class="bench-label gd-bench-title-with-info"><span>Bench (' +
    benchEntries.length +
    ')</span>' +
    renderBenchInfoButtonHtml(isReadOnly) +
    '</div>' +
    '<button type="button" id="gdBenchToggleBtn" class="bench-toggle-btn" aria-expanded="' +
    (isBenchCollapsed ? 'false' : 'true') +
    '" aria-controls="gdBenchListWrap" aria-label="' +
    benchToggleLabel +
    '" title="' +
    benchToggleLabel +
    '">' +
    '<svg class="bench-chevron" width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M3.5 5.5 8 11l4.5-5.5H3.5z" /></svg>' +
    '</button>' +
    '</div>' +
    '<div id="gdBenchListWrap" class="bench-list-wrap gd-squad-list-wrap">' +
    '<div id="gameRosterGrid" class="gd-squad-list-inner">' +
    benchHtml +
    onPitchHtml +
    absentHtml +
    '</div>' +
    '</div>' +
    '</div>';

  bindBenchInfoPopover(benchEl);
  bindBenchClickDragScroll(benchEl.querySelector<HTMLElement>('#gdBenchListWrap'));
  bindPlayerHoldGesture(
    benchEl,
    '.gd-squad-row',
    el => {
      const playerName = (el.getAttribute('data-player-name') || el.getAttribute('data-hold-player') || '').trim();
      const position = (el.getAttribute('data-hold-pos') || '').trim() || undefined;
      return playerName ? { playerName, position } : null;
    },
    meta => openGamedayPlayerHoldMenu(meta.playerName, meta.position)
  );

  document.getElementById('gdBenchHeader')?.addEventListener('click', () => {
    setGamedayBenchCollapsed(!isGamedayBenchCollapsed(), true);
  });

  if (isReadOnly) return;

  bindSquadAttendanceHandlers({
    containerEl: benchEl,
    gameRosterPlayers,
    gameLineups,
    markGameDirty,
    persistCurrentTeamState,
    onRefresh,
    showToast
  });
}

export function bindSquadAttendanceHandlers(opts: {
  containerEl: HTMLElement;
  gameRosterPlayers: Array<Record<string, any>>;
  gameLineups: Record<number, Array<Record<string, any>>>;
  markGameDirty: (dirty: boolean) => void;
  persistCurrentTeamState: (opts?: Record<string, any>) => unknown;
  onRefresh: () => void;
  showToast: (msg: string) => void;
}): void {
  const { containerEl, gameRosterPlayers, gameLineups, markGameDirty, persistCurrentTeamState, onRefresh, showToast } = opts;

  containerEl.querySelectorAll('.remove-game-callup-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = e => {
      e.stopPropagation();
      const i = parseInt(btn.dataset.idx || '0', 10);
      const removed = gameRosterPlayers.splice(i, 1)[0];
      if (removed && removed.name) {
        [1, 2].forEach(h => {
          (gameLineups[h] || []).forEach(slot => {
            if (slot.playerName === removed.name) slot.playerName = '';
          });
        });
      }
      markGameDirty(true);
      persistCurrentTeamState();
      onRefresh();
      if (removed) showToast('Removed call-up ' + formatPlayerShortName(removed.name) + ' from matchday sheet.');
    };
  });

  containerEl.querySelectorAll('.game-att-present-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = e => {
      e.stopPropagation();
      const i = parseInt(btn.dataset.idx || '0', 10);
      const p = gameRosterPlayers[i];
      if (!p) return;
      p.attendanceStatus = 'present';
      p.present = true;
      p.absenceReason = '';
      markGameDirty(true);
      persistCurrentTeamState();
      onRefresh();
    };
  });

  containerEl.querySelectorAll('.game-att-absent-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = e => {
      e.stopPropagation();
      const i = parseInt(btn.dataset.idx || '0', 10);
      const p = gameRosterPlayers[i];
      if (!p) return;
      p.attendanceStatus = 'unexcused';
      p.present = false;
      [1, 2].forEach(h => {
        (gameLineups[h] || []).forEach(slot => {
          if (slot.playerName === p.name) slot.playerName = '';
        });
      });
      markGameDirty(true);
      persistCurrentTeamState();
      onRefresh();
      const reasonInput = containerEl.querySelector('.game-absence-reason-input[data-idx="' + i + '"]') as HTMLInputElement | null;
      if (reasonInput) reasonInput.focus();
    };
  });

  containerEl.querySelectorAll('.game-absence-reason-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.onclick = e => e.stopPropagation();
    inp.onchange = () => {
      const i = parseInt(inp.dataset.idx || '0', 10);
      if (gameRosterPlayers[i]) {
        gameRosterPlayers[i].absenceReason = inp.value.trim();
        markGameDirty(true);
        persistCurrentTeamState();
      }
    };
  });
}
