import type { MatchCoachingNote, MatchStatTag } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';
import { formatClockSeconds } from './clock.ts';
import { computeLiveMatchPlayerMinutes, formatPlayingTime } from './playerMinutes.ts';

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
  showToast: (msg: string) => void;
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
        '</div>' +
        '<button type="button" class="btn btn-outline btn-sm" id="matchSummaryCloseXBtn" aria-label="Close summary">&times;</button>' +
      '</div>' +
      '<div id="matchSummaryBody" class="gd-summary-body"></div>' +
      '<div class="gd-summary-foot">' +
        '<button type="button" class="btn btn-outline btn-sm" id="matchSummaryCopyBtn">Copy Summary</button>' +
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
  const lines: string[] = [
    (input.teamName || 'Ambassadors FC') + ' vs ' + (input.opponent || 'Opponent'),
    'Score: ' + input.goalsFor + ' - ' + input.goalsAgainst,
    [input.date, input.time, input.location].filter(Boolean).join(' • '),
    'Total Clock: ' + formatClockSeconds(minutes.totalMatchSeconds) +
      ' | Subs/Pos Logs: ' + input.subLogs.length +
      ' | Stats Logged: ' + input.matchStatTags.length
  ];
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
      const who = n.playerName ? formatPlayerShortName(n.playerName) : 'Whole Team';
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
  const copyBtn = document.getElementById('matchSummaryCopyBtn') as HTMLButtonElement;
  const doneBtn = document.getElementById('matchSummaryDoneBtn') as HTMLButtonElement;
  const closeXBtn = document.getElementById('matchSummaryCloseXBtn') as HTMLButtonElement;

  const minutes = computeLiveMatchPlayerMinutes({
    gameLineups: input.gameLineups,
    subLogs: input.subLogs,
    activeHalf: input.activeHalf,
    matchClockSeconds: input.matchClockSeconds,
    matchClockInitialSeconds: input.matchClockInitialSeconds,
    halfDurationsSeconds: input.halfDurationsSeconds
  });

  const halvesDone = Array.isArray(input.completedHalves) ? input.completedHalves : [];
  const statusLabel = halvesDone.includes(2)
    ? 'Full Time Saved'
    : halvesDone.includes(1)
      ? '1st Half Saved'
      : 'Live Match Snapshot';

  kickerEl.textContent = (input.teamName || 'Ambassadors FC') + ' • ' + statusLabel;
  titleEl.textContent = 'vs ' + (input.opponent || 'Opponent');
  metaEl.textContent = [input.date, input.time, input.location].filter(Boolean).join(' • ');

  const sortedRows = minutes.rows.slice().sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
  const playedRows = sortedRows.filter(r => r.seconds > 0);
  const scoreHtml =
    '<div class="gd-summary-score-row">' +
      '<div class="gd-summary-score-box">' +
        '<span class="gd-summary-score-label">Final Score</span>' +
        '<strong class="gd-summary-score-val">' + input.goalsFor + ' – ' + input.goalsAgainst + '</strong>' +
      '</div>' +
      '<div class="gd-summary-kpi-box">' +
        '<span class="gd-summary-score-label">Match Time</span>' +
        '<strong>' + escapeHtml(formatClockSeconds(minutes.totalMatchSeconds)) + '</strong>' +
      '</div>' +
      '<div class="gd-summary-kpi-box">' +
        '<span class="gd-summary-score-label">Subs / Logs</span>' +
        '<strong>' + input.subLogs.length + '</strong>' +
      '</div>' +
      '<div class="gd-summary-kpi-box">' +
        '<span class="gd-summary-score-label">Notes</span>' +
        '<strong>' + input.matchNotes.length + '</strong>' +
      '</div>' +
    '</div>';

  const minsHtml =
    '<div class="gd-summary-section">' +
      '<div class="gd-summary-sec-title">Playing Time &amp; Position Splits (' + playedRows.length + ' played)</div>' +
      (playedRows.length === 0
        ? '<div class="gd-summary-empty">No playing time recorded yet. Start the match timer or end a half to capture splits.</div>'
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
      '<div class="gd-summary-sec-title">Match Notes (' + input.matchNotes.length + ')</div>' +
      (input.matchNotes.length === 0
        ? '<div class="gd-summary-empty">No match notes logged for this game yet.</div>'
        : '<div class="gd-summary-notes-list">' +
            input.matchNotes.map(n =>
              '<div class="gd-summary-note-item">' +
                '<div class="gd-summary-note-meta">' +
                  '<strong>' + escapeHtml(n.playerName ? formatPlayerShortName(n.playerName) : 'Whole Team') + '</strong>' +
                  '<span>H' + (n.half || 1) + ' • ' + escapeHtml(n.minute) + (n.position ? ' • ' + escapeHtml(n.position) : '') + '</span>' +
                '</div>' +
                '<div class="gd-summary-note-text">' + escapeHtml(n.text) + '</div>' +
              '</div>'
            ).join('') +
          '</div>') +
    '</div>';

  bodyEl.innerHTML = scoreHtml + minsHtml + notesHtml;

  const close = () => backdrop.classList.remove('open');
  doneBtn.onclick = close;
  closeXBtn.onclick = close;
  backdrop.onclick = e => {
    if (e.target === backdrop) close();
  };
  copyBtn.onclick = async () => {
    const plain = buildMatchSummaryPlainText(input);
    try {
      await navigator.clipboard.writeText(plain);
      input.showToast('Match summary copied to clipboard!');
    } catch {
      input.showToast('Could not copy automatically. Select the text manually.');
    }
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
