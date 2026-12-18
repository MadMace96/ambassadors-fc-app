import { escapeHtml } from '../../shared/utils/text.ts';

export interface AttendanceSheetStatsSummary {
  rate: number;
  present: number;
  excused: number;
  unexcused: number;
  total: number;
  history: Array<Record<string, any>>;
}

export function updateTopBarAttendanceTally(params: {
  player: Record<string, any>;
  stats: AttendanceSheetStatsSummary;
  isReadOnlyForPlayer: boolean;
  onEditEntry: (historyIdx: number, entry: Record<string, any>) => void;
}): void {
  const tallyBtn = document.getElementById('topBarAttTallyBtn');
  if (tallyBtn) {
    tallyBtn.innerHTML = '<strong>' + params.stats.present + '/' + params.stats.total + '</strong>';
    const label = 'Attendance: ' + params.stats.present + ' of ' + params.stats.total + (params.stats.total > 0 ? ' (' + params.stats.rate + '%)' : '');
    tallyBtn.setAttribute('title', label);
    tallyBtn.setAttribute('aria-label', label);
  }
  renderPlayerAttendanceCalendarSheet(params);
}

export function renderPlayerAttendanceCalendarSheet(params: {
  player: Record<string, any>;
  stats: AttendanceSheetStatsSummary;
  isReadOnlyForPlayer: boolean;
  onEditEntry: (historyIdx: number, entry: Record<string, any>) => void;
}): void {
  const summaryEl = document.getElementById('playerAttSheetSummary');
  const gridHost = document.getElementById('playerAttCalendarEventsGrid');
  if (!gridHost) return;

  const { player, stats, isReadOnlyForPlayer, onEditEntry } = params;
  if (summaryEl) {
    summaryEl.textContent =
      player.name + ' • ' + stats.present + ' Present / ' + stats.total + ' Events (' + (stats.total > 0 ? stats.rate + '%' : '—') + ')';
  }

  const eventEntries = Array.isArray(stats.history) ? stats.history.filter(item => item && item.date) : [];
  if (eventEntries.length === 0) {
    gridHost.innerHTML =
      '<div style="padding:18px;text-align:center;border:1px dashed #cbd5e1;border-radius:10px;font-size:0.82rem;color:#64748b;">' +
        'No scheduled team or club events logged yet for ' + escapeHtml(player.name) + '.' +
      '</div>';
    return;
  }

  const sorted = [...eventEntries].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  gridHost.innerHTML =
    '<div class="att-cal-event-grid">' +
      sorted
        .map(item => {
          const isPresent = item.status === 'present';
          const hIdx = (Array.isArray(player.attendanceHistory) ? player.attendanceHistory : []).indexOf(item);
          const statusLabel = isPresent ? 'Attended' : item.status === 'excused' ? 'Excused' : 'Absent';
          return (
            '<div class="att-cal-event-box ' + (isPresent ? 'is-present' : 'is-absent') + '">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
                '<span style="font-size:0.76rem;font-weight:900;">' + escapeHtml(item.date || '') + '</span>' +
                '<span style="font-size:0.68rem;font-weight:800;text-transform:uppercase;">' + escapeHtml(statusLabel) + '</span>' +
              '</div>' +
              '<div style="font-size:0.8rem;font-weight:800;">' + escapeHtml(item.title || 'Scheduled Event') + '</div>' +
              (!isPresent && item.reason
                ? '<div style="font-size:0.72rem;opacity:0.9;">' + escapeHtml(item.reason) + '</div>'
                : '') +
              (!isReadOnlyForPlayer && hIdx >= 0
                ? '<button type="button" class="btn btn-outline btn-sm att-sheet-edit-note-btn" data-hidx="' + hIdx + '" style="margin-top:4px;font-size:0.7rem;align-self:flex-start;">Edit Note</button>'
                : '') +
            '</div>'
          );
        })
        .join('') +
    '</div>';

  gridHost.querySelectorAll<HTMLButtonElement>('.att-sheet-edit-note-btn').forEach(btn => {
    btn.onclick = () => {
      const hIdx = parseInt(btn.getAttribute('data-hidx') || '-1', 10);
      const entry = player.attendanceHistory && player.attendanceHistory[hIdx];
      if (entry) onEditEntry(hIdx, entry);
    };
  });
}

export function bindPlayerAttendanceSheetForProfile(params: {
  player: Record<string, any>;
  isReadOnlyForPlayer: boolean;
  computeStats: (p: Record<string, any>) => AttendanceSheetStatsSummary;
  openCustomPromptModal: (title: string, msg: string, defVal: string, onConfirm: (val: string) => void) => void;
  persistCurrentTeamState: (opts?: Record<string, any>) => unknown;
  renderRoster: () => void;
  showToast: (msg: string) => void;
}): void {
  const { player, isReadOnlyForPlayer, computeStats, openCustomPromptModal, persistCurrentTeamState, renderRoster, showToast } = params;
  const syncSheet = () => {
    updateTopBarAttendanceTally({
      player,
      stats: computeStats(player),
      isReadOnlyForPlayer,
      onEditEntry: (_hIdx, entry) => {
        if (isReadOnlyForPlayer) return;
        openCustomPromptModal(
          'Update Absence Reason (' + (entry.date || '') + ')',
          'Enter reason why ' + player.name + ' missed ' + (entry.title || 'this event') + ':',
          entry.reason || '',
          newReason => {
            entry.reason = (newReason || '').trim();
            if (entry.status === 'present' && entry.reason) entry.status = 'unexcused';
            player.updatedAt = Date.now();
            persistCurrentTeamState({ immediate: true });
            syncSheet();
            renderRoster();
            showToast('Updated attendance note for ' + player.name);
          }
        );
      }
    });
  };
  syncSheet();
}

export function applyProfileInitialSectionState(initialTab?: string): void {
  const revAcc = document.getElementById('profileAccordionReviews') as HTMLDetailsElement | null;
  const fbAcc = document.getElementById('profileAccordionFeedback') as HTMLDetailsElement | null;
  const veoAcc = document.getElementById('profileAccordionVeo') as HTMLDetailsElement | null;
  if (revAcc) revAcc.open = initialTab === 'reviews';
  if (fbAcc) fbAcc.open = initialTab === 'feedback';
  if (veoAcc) veoAcc.open = initialTab === 'veo';
  if (initialTab === 'attendance') {
    const attSheet = document.getElementById('playerAttendanceCalendarSheet');
    if (attSheet) {
      attSheet.classList.add('open');
      attSheet.setAttribute('aria-hidden', 'false');
    }
  }
}
