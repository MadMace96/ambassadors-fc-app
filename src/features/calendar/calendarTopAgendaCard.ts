import { escapeHtml, resolveEffectiveSessionCoachName } from '../../shared/utils/text.ts';

export interface CalendarTopAgendaCardParams {
  isPlayerView: boolean;
  allEvents: Array<Record<string, any>>;
  selectedDateIso: string;
  todayIso: string;
  activeTeamName: string;
  hasActiveTeam: boolean;
  onJumpToToday: () => void;
  onOpenAddEvent: (isoDate: string, kind: 'session' | 'game') => void;
  onOpenEvent: (ev: Record<string, any>, scrollToAttendance: boolean) => void;
}

function formatReadableIsoDate(iso: string): string {
  const d = new Date(iso + 'T12:00:00');
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

function formatShortIsoDate(iso: string): string {
  const d = new Date(iso + 'T12:00:00');
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric'
  });
}

function buildEventMetaText(ev: Record<string, any>): string {
  const isGame = ev.kind === 'game';
  if (isGame) {
    return (
      'Kickoff: ' +
      (ev.time || 'TBD') +
      ' · ' +
      (ev.location || 'Field TBD')
    );
  }
  const coachName = resolveEffectiveSessionCoachName(ev.coach, ev.createdByName);
  const actsCount = Number(ev.partsCount || 0);
  const parts: string[] = [];
  if (ev.time) parts.push('Time: ' + String(ev.time));
  parts.push('Coach: ' + coachName);
  parts.push(actsCount + (actsCount === 1 ? ' Activity' : ' Activities'));
  return parts.join(' · ');
}

function buildAgendaRowHtml(
  ev: Record<string, any>,
  opts: {
    rowIndex: number;
    todayIso: string;
    activeTeamName: string;
    isPlayerView: boolean;
    contextMode: 'selected' | 'nextup';
  }
): string {
  const isGame = ev.kind === 'game';
  const isToday = ev.date === opts.todayIso;
  const isPast = String(ev.date || '') < opts.todayIso;
  const displayTeam = String(ev.team || ev.sourceTeam || opts.activeTeamName || '').trim();
  const kindLabel = isGame ? 'Match Day' : 'Training Session';

  let contextLabel = '';
  if (opts.contextMode === 'nextup') {
    contextLabel = isToday
      ? 'Today · ' + kindLabel
      : isPast
        ? 'Last Event · ' + formatShortIsoDate(String(ev.date || ''))
        : 'Next Up · ' + formatShortIsoDate(String(ev.date || ''));
  } else {
    contextLabel = (isToday ? 'Today · ' : '') + kindLabel;
  }

  const primaryBtnLabel = isGame
    ? opts.isPlayerView
      ? 'Match Info'
      : 'Open Game Day Lineups'
    : opts.isPlayerView
      ? 'Open Learning Suite'
      : ev.isDraft
        ? 'Build Session Plan'
        : 'Open Session Plan';

  const metaLine = buildEventMetaText(ev);
  const keyAttr = escapeHtml(String(ev.evKey || ''));

  return (
    '<div class="cal-top-agenda-row' +
    (isGame ? ' is-game' : '') +
    (opts.contextMode === 'nextup' ? ' is-nextup' : '') +
    '" data-agenda-row-idx="' +
    opts.rowIndex +
    '" data-cal-ev-key="' +
    keyAttr +
    '">' +
      '<div class="cal-top-agenda-row-main" role="button" tabindex="0" data-agenda-open="true" data-agenda-row-idx="' +
      opts.rowIndex +
      '">' +
        '<div class="cal-top-agenda-kicker">' +
          '<span class="cal-top-agenda-kind">' +
          escapeHtml(contextLabel) +
          '</span>' +
          (displayTeam
            ? '<span class="cal-top-agenda-sep" aria-hidden="true">&middot;</span>' +
              '<span class="cal-top-agenda-team">' +
              escapeHtml(displayTeam) +
              '</span>'
            : '') +
          (ev.isDraft ? '<span class="cal-top-agenda-draft">Plan Draft</span>' : '') +
        '</div>' +
        '<div class="cal-top-agenda-title">' +
          escapeHtml(String(ev.title || (isGame ? 'Match' : 'Training Session'))) +
        '</div>' +
        '<div class="cal-top-agenda-meta tabular-nums">' +
          escapeHtml(metaLine) +
        '</div>' +
      '</div>' +
      '<div class="cal-top-agenda-row-actions">' +
        '<button type="button" class="btn btn-emerald btn-sm cal-top-open-btn" data-agenda-open-btn="true" data-agenda-row-idx="' +
        opts.rowIndex +
        '">' +
          escapeHtml(primaryBtnLabel) +
        '</button>' +
        (!opts.isPlayerView
          ? '<button type="button" class="btn btn-outline btn-sm cal-top-att-btn" data-agenda-att-btn="true" data-agenda-row-idx="' +
            opts.rowIndex +
            '">&#10003; Take Attendance</button>'
          : '') +
      '</div>' +
    '</div>'
  );
}

export function renderCalendarTopAgendaCardView(params: CalendarTopAgendaCardParams): void {
  const bannerEl = document.getElementById('calendarNextUpBanner');
  if (!bannerEl) return;

  const {
    isPlayerView,
    allEvents,
    selectedDateIso,
    todayIso,
    activeTeamName,
    hasActiveTeam,
    onJumpToToday,
    onOpenAddEvent,
    onOpenEvent
  } = params;

  const safeSelIso = selectedDateIso || todayIso;
  const isSelectedToday = safeSelIso === todayIso;
  const selectedDateLabel = formatReadableIsoDate(safeSelIso);

  const dayEvents = allEvents.filter(ev => ev && ev.date === safeSelIso);
  const upcomingFallback =
    dayEvents.length === 0
      ? allEvents.find(ev => ev && String(ev.date || '') > todayIso) ||
        allEvents.find(ev => ev && String(ev.date || '') === todayIso) ||
        (allEvents.length > 0 ? allEvents[allEvents.length - 1] : null)
      : null;

  const renderedEvents: Array<{ ev: Record<string, any>; mode: 'selected' | 'nextup' }> =
    dayEvents.length > 0
      ? dayEvents.map(ev => ({ ev, mode: 'selected' as const }))
      : upcomingFallback
        ? [{ ev: upcomingFallback, mode: 'nextup' as const }]
        : [];

  const rowsHtml =
    dayEvents.length > 0
      ? renderedEvents
          .map((entry, idx) =>
            buildAgendaRowHtml(entry.ev, {
              rowIndex: idx,
              todayIso,
              activeTeamName,
              isPlayerView,
              contextMode: entry.mode
            })
          )
          .join('')
      : '<div class="cal-top-agenda-empty">' +
          '<span>No training sessions or games scheduled for ' +
          escapeHtml(selectedDateLabel) +
          '.</span>' +
          (!isPlayerView && hasActiveTeam
            ? '<span class="cal-top-agenda-empty-hint">Use + Session or + Game to schedule on this date.</span>'
            : '') +
        '</div>' +
        (upcomingFallback
          ? '<div class="cal-top-agenda-nextup-wrap">' +
              '<div class="cal-top-agenda-nextup-heading">Next Upcoming Event</div>' +
              buildAgendaRowHtml(upcomingFallback, {
                rowIndex: 0,
                todayIso,
                activeTeamName,
                isPlayerView,
                contextMode: 'nextup'
              }) +
            '</div>'
          : '');

  const countText =
    dayEvents.length > 0
      ? dayEvents.length + (dayEvents.length === 1 ? ' Event' : ' Events')
      : '';

  bannerEl.style.display = 'block';
  bannerEl.innerHTML =
    '<section class="cal-top-agenda-card" aria-label="Selected Day Schedule and Actions">' +
      '<div class="cal-top-agenda-header">' +
        '<div class="cal-top-agenda-date-group">' +
          '<h2 class="cal-top-agenda-date">' +
          escapeHtml(selectedDateLabel) +
          '</h2>' +
          (isSelectedToday
            ? '<span class="cal-top-agenda-today-tag">Today</span>'
            : '<button type="button" id="calTopAgendaTodayJumpBtn" class="cal-top-agenda-jump-btn">Jump to Today</button>') +
          (countText
            ? '<span class="cal-top-agenda-count tabular-nums">' + escapeHtml(countText) + '</span>'
            : '') +
        '</div>' +
        (!isPlayerView && hasActiveTeam
          ? '<div class="cal-top-agenda-quick-add">' +
              '<button type="button" class="btn btn-primary btn-sm" id="calTopAddSessionBtn">+ Session</button>' +
              '<button type="button" class="btn btn-emerald btn-sm" id="calTopAddGameBtn">+ Game</button>' +
            '</div>'
          : '') +
      '</div>' +
      '<div class="cal-top-agenda-body">' +
        rowsHtml +
      '</div>' +
    '</section>';

  const jumpBtn = document.getElementById('calTopAgendaTodayJumpBtn');
  if (jumpBtn) jumpBtn.onclick = () => onJumpToToday();

  const addSessBtn = document.getElementById('calTopAddSessionBtn');
  if (addSessBtn) addSessBtn.onclick = () => onOpenAddEvent(safeSelIso, 'session');

  const addGameBtn = document.getElementById('calTopAddGameBtn');
  if (addGameBtn) addGameBtn.onclick = () => onOpenAddEvent(safeSelIso, 'game');

  bannerEl.querySelectorAll('[data-agenda-open-btn="true"]').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = e => {
      e.stopPropagation();
      const idx = Number(btn.getAttribute('data-agenda-row-idx') || -1);
      const entry = renderedEvents[idx];
      if (entry) onOpenEvent(entry.ev, false);
    };
  });

  bannerEl.querySelectorAll('[data-agenda-att-btn="true"]').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = e => {
      e.stopPropagation();
      const idx = Number(btn.getAttribute('data-agenda-row-idx') || -1);
      const entry = renderedEvents[idx];
      if (entry) onOpenEvent(entry.ev, true);
    };
  });

  bannerEl.querySelectorAll('[data-agenda-open="true"]').forEach(node => {
    const mainEl = node as HTMLElement;
    const handleOpen = () => {
      const idx = Number(mainEl.getAttribute('data-agenda-row-idx') || -1);
      const entry = renderedEvents[idx];
      if (entry) onOpenEvent(entry.ev, false);
    };
    mainEl.onclick = handleOpen;
    mainEl.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        handleOpen();
      }
    };
  });
}
