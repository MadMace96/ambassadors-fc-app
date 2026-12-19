import type { MatchCoachingNote, MatchStatTag } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { formatClockSeconds } from './clock.ts';
import { computeLiveMatchPlayerMinutes, formatPlayingTime } from './playerMinutes.ts';
import { getNoteAssociatedPlayers, renderNoteAudioAndTagsHtml } from './playerNameMatcher.ts';

export interface MatchSummaryModalInput {
  teamName: string;
  opponent: string;
  date: string;
  time?: string;
  location?: string;
  goalsFor: number;
  goalsAgainst: number;
  gameLineups: Record<number, any[]>;
  subLogs: any[];
  matchStatTags: MatchStatTag[];
  matchNotes: MatchCoachingNote[];
  activeHalf: number;
  matchClockSeconds: number;
  matchClockInitialSeconds: number;
  halfDurationsSeconds: Record<number, number>;
  completedHalves: number[];
  focusHalf?: 'all' | 1 | 2;
  privateSyncCount?: number;
  onReviewApprovals?: () => void;
  onSyncToProfiles?: (minutesRows: Array<{ name: string; seconds: number; pctPlayed: number; positions: Array<{ pos: string; seconds: number }> }>) => number;
  showToast: (msg: string) => void;
}

function summarizeMatchStats(tags: MatchStatTag[]): Array<{ label: string; count: number; tone?: string }> {
  const list = Array.isArray(tags) ? tags : [];
  const count = (pred: (t: MatchStatTag) => boolean) => list.filter(pred).length;
  return [
    { label: 'Shots on Target', count: count(t => t.category === 'Shot on Target'), tone: 'good' },
    { label: 'Turnovers', count: count(t => /^Turnover/i.test(String(t.category || ''))) },
    { label: 'Corners', count: count(t => t.category === 'Corner Kick') },
    { label: 'Goal Kicks', count: count(t => t.category === 'Goal Kick') },
    { label: 'Fouls Committed', count: count(t => t.category === 'Foul Committed'), tone: 'warn' },
    { label: 'Fouls Won', count: count(t => t.category === 'Foul Won'), tone: 'good' }
  ];
}

function ensureSummaryModalEl(): HTMLElement {
  let backdrop = document.getElementById('matchSummaryModalBackdrop');
  if (backdrop) return backdrop;
  backdrop = document.createElement('div');
  backdrop.id = 'matchSummaryModalBackdrop';
  backdrop.className = 'gd-summary-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'matchSummaryModalTitle');
  backdrop.innerHTML =
    '<div class="gd-summary-card">' +
      '<div class="gd-summary-head">' +
        '<div>' +
          '<div id="matchSummaryKicker" class="gd-summary-kicker"></div>' +
          '<h3 id="matchSummaryModalTitle" class="gd-summary-title">Match Summary</h3>' +
          '<div id="matchSummaryMeta" class="gd-summary-meta"></div>' +
          '<div id="matchSummaryHalfTabs" class="gd-summary-half-tabs gd-summary-no-print"></div>' +
        '</div>' +
        '<button type="button" class="btn btn-outline btn-sm gd-summary-no-print" id="matchSummaryCloseXBtn" aria-label="Close summary">&times;</button>' +
      '</div>' +
      '<div id="matchSummaryBody" class="gd-summary-body"></div>' +
      '<div class="gd-summary-foot gd-summary-no-print">' +
        '<button type="button" class="btn btn-outline btn-sm" id="matchSummaryApprovalsBtn" style="display:none;">Review Approvals</button>' +
        '<button type="button" class="btn btn-primary btn-sm" id="matchSummaryAiSessionBtn">&#10024; AI Next Session</button>' +
        '<button type="button" class="btn btn-outline btn-sm" id="matchSummaryPrintPdfBtn">Export PDF</button>' +
        '<button type="button" class="btn btn-emerald btn-sm" id="matchSummaryDoneBtn">Done</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(backdrop);
  return backdrop;
}

export function buildMatchSummaryPlainText(input: MatchSummaryModalInput): string {
  const minutes = computeLiveMatchPlayerMinutes({
    gameLineups: input.gameLineups,
    subLogs: input.subLogs,
    activeHalf: input.activeHalf,
    matchClockSeconds: input.matchClockSeconds,
    matchClockInitialSeconds: input.matchClockInitialSeconds,
    halfDurationsSeconds: input.halfDurationsSeconds
  });
  const statLine = summarizeMatchStats(input.matchStatTags)
    .filter(s => s.count > 0)
    .map(s => `${s.label}: ${s.count}`)
    .join(' | ');
  const lines: string[] = [
    (input.teamName || 'Ambassadors FC') + ' vs ' + (input.opponent || 'Opponent'),
    'Score: ' + input.goalsFor + ' - ' + input.goalsAgainst,
    [input.date, input.time, input.location].filter(Boolean).join(' • '),
    'Total Clock: ' + formatClockSeconds(minutes.totalMatchSeconds) +
      ' | Subs/Pos Logs: ' + input.subLogs.length +
      ' | Stats Logged: ' + input.matchStatTags.length
  ];
  if (statLine) lines.push(statLine);
  const playedRows = minutes.rows.filter(r => r.seconds > 0).sort((a, b) => b.seconds - a.seconds);
  if (playedRows.length > 0) {
    lines.push('', 'Playing Time & Positions:');
    playedRows.forEach(r => {
      const splits = r.positions.map(p => p.pos + ' ' + formatPlayingTime(p.seconds)).join(', ');
      lines.push('- ' + formatPlayerShortName(r.name) + ': ' + formatPlayingTime(r.seconds) + ' (' + r.pctPlayed + '%)' + (splits ? ' [' + splits + ']' : ''));
    });
  }
  if (input.matchNotes.length > 0) {
    lines.push('', 'Match Notes:');
    input.matchNotes.forEach(n => {
      const associated = getNoteAssociatedPlayers(n).map(formatPlayerShortName);
      const who = associated.length ? associated.join(', ') : 'Whole Team';
      lines.push('- [H' + (n.half || 1) + ' ' + n.minute + '] ' + who + ': ' + n.text);
    });
  }
  return lines.join('\n');
}

export function openMatchSummaryModal(input: MatchSummaryModalInput): void {
  if (typeof document === 'undefined') return;
  const backdrop = ensureSummaryModalEl();
  const kickerEl = document.getElementById('matchSummaryKicker') as HTMLElement;
  const titleEl = document.getElementById('matchSummaryModalTitle') as HTMLElement;
  const metaEl = document.getElementById('matchSummaryMeta') as HTMLElement;
  const bodyEl = document.getElementById('matchSummaryBody') as HTMLElement;
  const printBtn = document.getElementById('matchSummaryPrintPdfBtn') as HTMLButtonElement;
  const aiBtn = document.getElementById('matchSummaryAiSessionBtn') as HTMLButtonElement;
  const approvalsBtn = document.getElementById('matchSummaryApprovalsBtn') as HTMLButtonElement | null;
  const doneBtn = document.getElementById('matchSummaryDoneBtn') as HTMLButtonElement;
  const closeXBtn = document.getElementById('matchSummaryCloseXBtn') as HTMLButtonElement;

  const halfTabsEl = document.getElementById('matchSummaryHalfTabs') as HTMLElement | null;
  let currentScope: 'all' | 1 | 2 = input.focusHalf === 1 || input.focusHalf === 2 ? input.focusHalf : 'all';

  const getScopedInput = (scope: 'all' | 1 | 2): MatchSummaryModalInput => {
    if (scope === 'all') return input;
    const matchHalf = (h: unknown) => Number(h || 1) === scope;
    const scopedTags = (input.matchStatTags || []).filter(t => matchHalf(t?.half));
    const scopedNotes = (input.matchNotes || []).filter(n => matchHalf(n?.half));
    const scopedSubs = (input.subLogs || []).filter(s => matchHalf(s?.half));
    const hDur = Number(input.halfDurationsSeconds?.[scope] || 0);
    const halfGoalsFor = scopedTags.filter(t => t.category === 'Goal For').length;
    const halfGoalsAgainst = scopedTags.filter(t => t.category === 'Goal Against').length;
    const hasGoalTags = halfGoalsFor > 0 || halfGoalsAgainst > 0;
    return {
      ...input,
      goalsFor: hasGoalTags ? halfGoalsFor : scope === 1 ? input.goalsFor : 0,
      goalsAgainst: hasGoalTags ? halfGoalsAgainst : scope === 1 ? input.goalsAgainst : 0,
      gameLineups: { 1: scope === 1 ? input.gameLineups[1] || [] : [], 2: scope === 2 ? input.gameLineups[2] || [] : [] },
      subLogs: scopedSubs,
      matchStatTags: scopedTags,
      matchNotes: scopedNotes,
      activeHalf: scope,
      matchClockSeconds: hDur > 0 ? hDur : input.activeHalf === scope ? input.matchClockSeconds : 0,
      halfDurationsSeconds: hDur > 0 ? { [scope]: hDur } : {}
    };
  };

  let latestPlayedRows: Array<{ name: string; seconds: number; pctPlayed: number; positions: Array<{ pos: string; seconds: number }> }> = [];
  let latestScopedInput: MatchSummaryModalInput = input;
  let latestStatBreakdown: Array<{ label: string; count: number; tone?: string }> = [];

  const renderScope = (scope: 'all' | 1 | 2) => {
    currentScope = scope;
    const scoped = getScopedInput(scope);
    latestScopedInput = scoped;

    const minutes = computeLiveMatchPlayerMinutes({
      gameLineups: scoped.gameLineups,
      subLogs: scoped.subLogs,
      activeHalf: scoped.activeHalf,
      matchClockSeconds: scoped.matchClockSeconds,
      matchClockInitialSeconds: scoped.matchClockInitialSeconds,
      halfDurationsSeconds: scoped.halfDurationsSeconds
    });

    const halvesDone = Array.isArray(input.completedHalves) ? input.completedHalves : [];
    const statusLabel =
      scope === 1
        ? 'Halftime Stats & Notes (1st Half)'
        : scope === 2
          ? '2nd Half Stats & Notes'
          : halvesDone.includes(2)
            ? 'Full Time Saved'
            : halvesDone.includes(1)
              ? '1st Half Saved'
              : 'Live Match Snapshot';

    kickerEl.textContent = (input.teamName || 'Ambassadors FC') + ' • ' + statusLabel;
    titleEl.textContent = scope === 1 ? 'Halftime Stats and Notes' : 'vs ' + (input.opponent || 'Opponent');
    metaEl.textContent = [scope === 1 ? 'vs ' + (input.opponent || 'Opponent') : '', input.date, input.time, input.location].filter(Boolean).join(' • ');
    if (aiBtn) aiBtn.style.display = scope === 1 ? 'none' : 'inline-flex';

    if (halfTabsEl) {
      const tabs: Array<{ key: 'all' | 1 | 2; label: string }> = [
        { key: 'all', label: 'Full Match' },
        { key: 1, label: '1st Half' },
        { key: 2, label: '2nd Half' }
      ];
      halfTabsEl.innerHTML = tabs
        .map(
          t =>
            '<button type="button" class="gd-summary-half-tab' + (scope === t.key ? ' active' : '') + '" data-summary-scope="' + t.key + '">' +
            t.label +
            '</button>'
        )
        .join('');
      halfTabsEl.querySelectorAll<HTMLButtonElement>('[data-summary-scope]').forEach(btn => {
        btn.onclick = () => {
          const raw = btn.getAttribute('data-summary-scope');
          renderScope(raw === '1' ? 1 : raw === '2' ? 2 : 'all');
        };
      });
    }

    const sortedRows = minutes.rows.slice().sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
    const playedRows = sortedRows.filter(r => r.seconds > 0);
    latestPlayedRows = playedRows;
    const statBreakdown = summarizeMatchStats(scoped.matchStatTags);
    latestStatBreakdown = statBreakdown;

    const scoreLbl = scope === 1 ? '1H Score' : scope === 2 ? '2H Score' : 'Final Score';
    const scoreHtml =
      '<div class="gd-summary-score-row">' +
        '<div class="gd-summary-score-box">' +
          '<span class="gd-summary-score-label">' + scoreLbl + '</span>' +
          '<strong class="gd-summary-score-val">' + scoped.goalsFor + ' – ' + scoped.goalsAgainst + '</strong>' +
        '</div>' +
        '<div class="gd-summary-kpi-box">' +
          '<span class="gd-summary-score-label">' + (scope === 1 ? '1H Time' : scope === 2 ? '2H Time' : 'Match Time') + '</span>' +
          '<strong>' + escapeHtml(formatClockSeconds(minutes.totalMatchSeconds)) + '</strong>' +
        '</div>' +
        '<div class="gd-summary-kpi-box">' +
          '<span class="gd-summary-score-label">Subs / Logs</span>' +
          '<strong>' + scoped.subLogs.length + '</strong>' +
        '</div>' +
        '<div class="gd-summary-kpi-box">' +
          '<span class="gd-summary-score-label">Notes</span>' +
          '<strong>' + scoped.matchNotes.length + '</strong>' +
        '</div>' +
      '</div>';

    const statsHtml =
      '<div class="gd-summary-section">' +
        '<div class="gd-summary-sec-title">' + (scope === 1 ? '1st Half Stats &amp; Fouls' : scope === 2 ? '2nd Half Stats &amp; Fouls' : 'Match Stats &amp; Fouls') + '</div>' +
        '<div class="gd-summary-stats-grid">' +
          statBreakdown.map(s =>
            '<div class="gd-summary-stat-chip' + (s.tone ? ' is-' + s.tone : '') + '">' +
              '<span class="gd-summary-stat-num">' + s.count + '</span>' +
              '<span class="gd-summary-stat-lbl">' + escapeHtml(s.label) + '</span>' +
            '</div>'
          ).join('') +
        '</div>' +
      '</div>';

    const minsHtml =
      '<div class="gd-summary-section">' +
        '<div class="gd-summary-sec-title">Playing Time &amp; Position Splits (' + playedRows.length + ' played)</div>' +
        (playedRows.length === 0
          ? '<div class="gd-summary-empty">No playing time recorded for this window yet.</div>'
          : '<div class="gd-summary-table-wrap"><table class="gd-summary-table"><thead><tr><th>Player</th><th>Time</th><th>%</th><th>Positions</th></tr></thead><tbody>' +
              playedRows.map(r =>
                '<tr>' +
                  '<td class="gd-summary-td-name">' + escapeHtml(formatPlayerShortName(r.name)) + '</td>' +
                  '<td class="gd-summary-td-num">' + escapeHtml(formatPlayingTime(r.seconds)) + '</td>' +
                  '<td class="gd-summary-td-pct">' + r.pctPlayed + '%</td>' +
                  '<td class="gd-summary-td-pos">' +
                    (r.positions.length
                      ? r.positions.map(p => '<span class="gd-summary-pos-chip">' + escapeHtml(p.pos) + ' ' + escapeHtml(formatPlayingTime(p.seconds)) + '</span>').join('')
                      : '—') +
                  '</td>' +
                '</tr>'
              ).join('') +
            '</tbody></table></div>') +
      '</div>';

    const notesHtml =
      '<div class="gd-summary-section">' +
        '<div class="gd-summary-sec-title">' + (scope === 1 ? '1st Half Notes (' : scope === 2 ? '2nd Half Notes (' : 'Match Notes (') + scoped.matchNotes.length + ')</div>' +
        (scoped.matchNotes.length === 0
          ? '<div class="gd-summary-empty">No notes logged for this period yet.</div>'
          : '<div class="gd-summary-notes-list">' +
              scoped.matchNotes.map(n =>
                '<div class="gd-summary-note-item">' +
                  '<div class="gd-summary-note-meta">' +
                    '<strong>' + escapeHtml(n.playerName ? formatPlayerShortName(n.playerName) : 'Whole Team') + '</strong>' +
                    '<span>H' + (n.half || 1) + ' • ' + escapeHtml(n.minute) + (n.position ? ' • ' + escapeHtml(n.position) : '') + '</span>' +
                  '</div>' +
                  '<div class="gd-summary-note-text">' + escapeHtml(n.text) + '</div>' +
                  renderNoteAudioAndTagsHtml(n) +
                '</div>'
              ).join('') +
            '</div>') +
      '</div>';

    bodyEl.innerHTML = scoreHtml + statsHtml + minsHtml + notesHtml;
  };

  renderScope(currentScope);

  const close = () => {
    document.body.classList.remove('printing-match-summary');
    backdrop.classList.remove('open');
  };
  doneBtn.onclick = close;
  closeXBtn.onclick = close;
  backdrop.onclick = e => {
    if (e.target === backdrop) close();
  };

  if (approvalsBtn) {
    if (input.onReviewApprovals) {
      const privCount = Number(input.privateSyncCount || 0);
      approvalsBtn.textContent = privCount > 0 ? `Review Approvals (${privCount})` : 'Review Approvals';
      approvalsBtn.style.display = 'inline-flex';
      approvalsBtn.onclick = () => {
        input.onReviewApprovals?.();
      };
    } else {
      approvalsBtn.style.display = 'none';
    }
  }

  aiBtn.onclick = () => {
    const statText =
      'vs ' + (input.opponent || 'Opponent') +
      ' (Score ' + latestScopedInput.goalsFor + '-' + latestScopedInput.goalsAgainst + '), ' +
      latestStatBreakdown.filter(s => s.count > 0).map(s => s.count + ' ' + s.label).join(', ');
    const hint = latestScopedInput.matchNotes[0]?.text?.slice(0, 68) || ('Post-match focus vs ' + (input.opponent || 'Opponent'));
    close();
    window.dispatchEvent(
      new CustomEvent('afc:build-ai-from-match', {
        detail: {
          themeHint: hint,
          matchStatsSummary: statText,
          matchNotes: latestScopedInput.matchNotes.slice(0, 14).map(n => ({
            text: n.text,
            playerName: getNoteAssociatedPlayers(n).join(', ') || 'Whole Team',
            half: n.half,
            minute: n.minute
          }))
        }
      })
    );
  };

  printBtn.onclick = () => {
    document.body.classList.add('printing-match-summary');
    const cleanup = () => {
      document.body.classList.remove('printing-match-summary');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      try { window.print(); } catch { cleanup(); }
    }, 60);
  };

  backdrop.classList.add('open');
}

export function hasSavedGameSummaryData(g: Record<string, any> | null | undefined, todayIso?: string): boolean {
  if (!g || typeof g !== 'object') return false;
  const dateStr = String(g.date || '').trim();
  const isPast = Boolean(todayIso && dateStr && dateStr < todayIso);
  const completedHalves = Array.isArray(g.completedHalves) ? g.completedHalves : [];
  const hasScore = Number(g.goalsFor || 0) > 0 || Number(g.goalsAgainst || 0) > 0;
  const hasLogs = Array.isArray(g.subLogs) && g.subLogs.length > 0;
  const hasNotes = Array.isArray(g.matchNotes) && g.matchNotes.length > 0;
  const hasStats = Array.isArray(g.matchStatTags) && g.matchStatTags.length > 0;
  return isPast || completedHalves.length > 0 || hasScore || hasLogs || hasNotes || hasStats;
}

export function openSavedGameMatchSummary(
  game: Record<string, any>,
  teamName: string,
  showToast: (msg: string) => void
): void {
  const halfMins = Number(game.halfDurationMins || 25);
  const initSecs = halfMins * 60;
  const completedHalves = Array.isArray(game.completedHalves) ? game.completedHalves.map(Number) : [];
  const savedH1 = Number(game.halfDurationsSeconds?.[1] || 0);
  const savedH2 = Number(game.halfDurationsSeconds?.[2] || 0);
  const hasH2 = savedH2 > 0 || completedHalves.includes(2);
  openMatchSummaryModal({
    teamName: String(game.team || teamName || 'Ambassadors FC'),
    opponent: String(game.opponent || 'Opponent'),
    date: String(game.date || ''),
    time: game.time ? String(game.time) : '',
    location: game.location ? String(game.location) : '',
    goalsFor: Number(game.goalsFor || 0),
    goalsAgainst: Number(game.goalsAgainst || 0),
    gameLineups: game.lineups || {},
    subLogs: Array.isArray(game.subLogs) ? game.subLogs : [],
    matchStatTags: Array.isArray(game.matchStatTags) ? game.matchStatTags : [],
    matchNotes: Array.isArray(game.matchNotes) ? game.matchNotes : [],
    activeHalf: hasH2 ? 2 : 1,
    matchClockSeconds: hasH2 ? (savedH2 > 0 ? savedH2 : initSecs) : (savedH1 > 0 ? savedH1 : initSecs),
    matchClockInitialSeconds: initSecs,
    halfDurationsSeconds: game.halfDurationsSeconds || {},
    completedHalves,
    showToast
  });
}
