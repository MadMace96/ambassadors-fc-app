import { sortCalendarEventsChronologically } from '../../shared/utils/calendarParsers.ts';
import { escapeHtml, getLocalTodayIso, toIsoDate } from '../../shared/utils/text.ts';
import type { CalendarTeamAccent } from './teamVisibility.ts';

export interface CalendarRenderContext {
  currentUserRole?: string;
  calendarCursorDate: Date;
  calendarViewMode: string;
  activeTabKey: string;
  activeTeamName: string;
  userTeams: string[];
  savedSessions: Array<Record<string, any>>;
  savedGames: Array<Record<string, any>>;
  getCalendarVisibleTeams: () => string[];
  getCalendarTeamAccent: (teamName: string) => CalendarTeamAccent;
  getShortCalendarTeamTag: (teamName: string) => string;
  toggleTeamCalendarVisibility: (teamName: string, showOnCal: boolean) => boolean;
  getDocThemeForMonth: (monthKey: string) => Record<string, any> | null;
  evaluateTeamDocCompliance: (teamName: string, monthKey: string) => { total: number; aligned: number; pct: number };
  persistCurrentTeamState: (opts?: Record<string, any>) => unknown;
  loadTeamStateFromStorage: (teamName: string) => void;
  getTeamState: (teamName: string) => { savedSessions: Array<Record<string, any>>; savedGames: Array<Record<string, any>> };
  loadGameIntoPlanner: (g: Record<string, any>) => void;
  loadSessionIntoBuilder: (s: Record<string, any>) => void;
  openCalendarAddEventModal: (isoDate: string, defaultKind: string) => void;
  renderSettingsPanel: () => void;
  switchTab?: (tabKey: string) => void;
  getStoredTeamState?: (teamName: string) => { savedSessions: Array<Record<string, any>>; savedGames: Array<Record<string, any>> } | null;
  showToast?: (msg: string) => void;
}

export function renderCalendarNextUpBannerView(params: {
  isPlayerView?: boolean;
  allEvents: Array<Record<string, any>>;
  todayIso: string;
  activeTeamName: string;
  userTeams: string[];
  persistCurrentTeamState: () => unknown;
  loadTeamStateFromStorage: (teamName: string) => void;
  getTeamState: (teamName: string) => { savedSessions: Array<Record<string, any>>; savedGames: Array<Record<string, any>> };
  loadGameIntoPlanner: (g: Record<string, any>) => void;
  loadSessionIntoBuilder: (s: Record<string, any>) => void;
  showToast?: (msg: string) => void;
}): void {
  const {
    isPlayerView,
    allEvents,
    todayIso,
    activeTeamName,
    userTeams,
    persistCurrentTeamState,
    loadTeamStateFromStorage,
    getTeamState,
    loadGameIntoPlanner,
    loadSessionIntoBuilder,
    showToast
  } = params;
  const bannerEl = document.getElementById('calendarNextUpBanner');
  if (!bannerEl) return;

  if (!Array.isArray(allEvents) || allEvents.length === 0) {
    bannerEl.style.display = 'none';
    bannerEl.innerHTML = '';
    return;
  }

  const sorted = sortCalendarEventsChronologically(allEvents.filter(ev => ev && ev.date));
  if (sorted.length === 0) {
    bannerEl.style.display = 'none';
    return;
  }

  const todayEvent = sorted.find(ev => ev.date === todayIso);
  const upcomingEvent = sorted.find(ev => (ev.date || '') > todayIso);
  const targetEv = todayEvent || upcomingEvent || sorted[sorted.length - 1];
  const targetTeam = targetEv.team || activeTeamName;
  const isToday = targetEv.date === todayIso;
  const isPast = (targetEv.date || '') < todayIso;
  const isGame = targetEv.kind === 'game';

  const pillLabel = isToday
    ? 'TODAY • ' + (isGame ? 'MATCH DAY' : 'TRAINING SESSION')
    : isPast
      ? 'LAST EVENT • ' + targetEv.date
      : 'NEXT UP • ' + targetEv.date;

  const metaSub = isGame
    ? 'Kickoff: ' + (targetEv.time || 'TBD') + ' • ' + (targetEv.location || 'Field TBD')
    : (targetEv.time ? 'Time: ' + targetEv.time + ' • ' : '') +
      'Coach: ' + (targetEv.coach || 'Ambassadors FC Staff') +
      ' • ' + (targetEv.partsCount || 0) + ' Activities';

  bannerEl.style.display = 'block';
  bannerEl.innerHTML =
    '<div class="next-up-banner' + (isGame ? ' game-next-up' : '') + '">' +
      '<div style="display:flex;flex-direction:column;gap:4px;">' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">' +
          '<span class="badge ' + (isToday ? 'badge-amber' : 'badge-navy') + ' next-up-pill">' + escapeHtml(pillLabel) + '</span>' +
          '<span style="font-size:0.74rem;font-weight:700;color:#bae6fd;">' + escapeHtml(targetTeam) + '</span>' +
        '</div>' +
        '<div style="font-size:1.05rem;font-weight:900;line-height:1.25;">' + escapeHtml(targetEv.title) + '</div>' +
        '<div style="font-size:0.76rem;color:#e0f2fe;font-weight:600;">' + escapeHtml(metaSub) + '</div>' +
      '</div>' +
      '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">' +
        '<button type="button" class="btn btn-emerald btn-sm" id="nextUpOpenEventBtn">' +
          (isGame
            ? isPlayerView ? 'Match Info' : 'Open Lineup & Subbing'
            : isPlayerView
              ? 'Open Learning Suite'
              : targetEv.isDraft ? 'Build Session Plan' : 'Open Session Plan') +
        '</button>' +
        (!isPlayerView
          ? '<button type="button" class="btn btn-outline btn-sm next-up-att-btn" id="nextUpTakeAttendanceBtn">&#10003; Take Attendance</button>'
          : '') +
      '</div>' +
    '</div>';

  const openTargetEvent = (scrollToAttendance: boolean) => {
    if (isGame && isPlayerView) {
      if (typeof showToast === 'function') {
        showToast(
          (targetTeam ? targetTeam + ' • ' : '') +
            targetEv.title +
            ' on ' +
            targetEv.date +
            (targetEv.time ? ' at ' + targetEv.time : '') +
            (targetEv.location ? ' (' + targetEv.location + ')' : '')
        );
      }
      return;
    }
    if (targetTeam && targetTeam !== activeTeamName && userTeams.includes(targetTeam)) {
      loadTeamStateFromStorage(targetTeam);
    }
    const { savedGames, savedSessions } = getTeamState(targetTeam);
    if (isGame) {
      const g = savedGames.find(item => item.id === targetEv.id);
      if (g) {
        loadGameIntoPlanner(g);
        if (scrollToAttendance) {
          setTimeout(() => {
            const rosterCard = document.getElementById('gameRosterTitle');
            if (rosterCard) rosterCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        }
      }
    } else {
      const s = savedSessions.find(item => item.id === targetEv.id);
      if (s) {
        loadSessionIntoBuilder(s);
        if (!isPlayerView && scrollToAttendance) {
          setTimeout(() => {
            const rosterCard = document.getElementById('rosterSummaryText');
            if (rosterCard) rosterCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        }
      }
    }
  };

  const openBtn = document.getElementById('nextUpOpenEventBtn');
  const attBtn = document.getElementById('nextUpTakeAttendanceBtn');
  if (openBtn) openBtn.onclick = () => openTargetEvent(false);
  if (attBtn) attBtn.onclick = () => openTargetEvent(true);
}

export function renderCalendarView(ctx: CalendarRenderContext): void {
  const grid = document.getElementById('calendarGrid');
  const label = document.getElementById('calendarMonthLabel');
  const calTeamLbl = document.getElementById('calendarActiveTeamLabel');
  const teamVisBar = document.getElementById('calendarTeamVisibilityBar');
  if (!grid) return;

  document.querySelectorAll('.cal-view-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-cal-view') === ctx.calendarViewMode);
  });

  grid.classList.remove('week-view', 'day-view');
  if (ctx.calendarViewMode === 'week') grid.classList.add('week-view');
  if (ctx.calendarViewMode === 'day') grid.classList.add('day-view');

  const accessibleTeams = ctx.userTeams.length ? ctx.userTeams : ctx.activeTeamName ? [ctx.activeTeamName] : [];
  const visibleTeams = ctx.getCalendarVisibleTeams();
  const showMultiTeamTags = visibleTeams.length > 1;

  if (calTeamLbl) {
    calTeamLbl.textContent = visibleTeams.length > 1 ? visibleTeams.join(' • ') : visibleTeams[0] || 'No Teams Switched On';
  }

  if (teamVisBar) {
    if (accessibleTeams.length === 0) {
      teamVisBar.style.display = 'none';
      teamVisBar.innerHTML = '';
    } else {
      teamVisBar.style.display = 'flex';
      teamVisBar.innerHTML =
        '<span style="font-size:0.72rem;font-weight:800;color:#475569;margin-right:4px;">Teams on Calendar:</span>' +
        visibleTeams
          .map(tName => {
            const accent = ctx.getCalendarTeamAccent(tName);
            return (
              '<span class="team-checkbox-pill" style="padding:4px 9px;font-size:0.74rem;border-left:4px solid ' +
              accent.border +
              ';cursor:default;">' +
              '<span style="display:inline-block;width:8px;height:8px;border-radius:999px;background:' +
              accent.border +
              ';flex-shrink:0;"></span>' +
              '<span>' +
              escapeHtml(tName) +
              '</span>' +
              '</span>'
            );
          })
          .join('');
    }
  }

  const year = ctx.calendarCursorDate.getFullYear();
  const month = ctx.calendarCursorDate.getMonth();
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const todayIso = getLocalTodayIso();

  const calDocBanner = document.getElementById('calendarDocThemeBanner');
  if (calDocBanner) {
    const calMonthKey = year + '-' + String(month + 1).padStart(2, '0');
    const monthTheme = ctx.getDocThemeForMonth(calMonthKey);
    if (!monthTheme) {
      calDocBanner.style.display = 'none';
      calDocBanner.innerHTML = '';
    } else {
      const comp = ctx.activeTeamName ? ctx.evaluateTeamDocCompliance(ctx.activeTeamName, calMonthKey) : { total: 0, aligned: 0, pct: 0 };
      calDocBanner.style.display = 'flex';
      calDocBanner.innerHTML =
        '<div style="flex:1;min-width:220px;">' +
          '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">' +
            '<span class="badge badge-navy">Club Monthly DOC Focus</span>' +
            '<strong style="font-size:0.88rem;color:#0A2647;">' + escapeHtml(monthTheme.title) + '</strong>' +
          '</div>' +
          (monthTheme.guidance ? '<div style="font-size:0.74rem;color:#334155;margin-top:3px;">' + escapeHtml(monthTheme.guidance) + '</div>' : '') +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px;">' +
          '<span class="badge ' + (comp.pct >= 70 ? 'badge-emerald' : 'badge-amber') + '">' +
            (comp.total > 0 ? comp.aligned + '/' + comp.total + ' Team Sessions Aligned (' + comp.pct + '%)' : 'No Team Sessions Yet') +
          '</span>' +
        '</div>';
    }
  }

  const allEvents: Array<Record<string, any>> = [];
  visibleTeams.forEach(tName => {
    let teamSessions: Array<Record<string, any>> = [];
    let teamGames: Array<Record<string, any>> = [];
    if (tName === ctx.activeTeamName) {
      teamSessions = ctx.savedSessions;
      teamGames = ctx.savedGames;
    } else {
      const stored = typeof ctx.getStoredTeamState === 'function' ? ctx.getStoredTeamState(tName) : null;
      if (stored) {
        teamSessions = stored.savedSessions;
        teamGames = stored.savedGames;
      } else {
        try {
          const snap = JSON.parse(localStorage.getItem('afc_team_state_' + tName) || 'null');
          if (snap && typeof snap === 'object') {
            teamSessions = Array.isArray(snap.sessions) ? snap.sessions : [];
            teamGames = Array.isArray(snap.games) ? snap.games : [];
          }
        } catch {
          // ignore parse errors
        }
      }
    }

    teamSessions.forEach(s => {
      const partsLen = Array.isArray(s.parts) ? s.parts.length : 0;
      allEvents.push({
        id: s.id,
        kind: 'session',
        date: s.date,
        time: s.time || '',
        title: s.title || 'Training Session',
        team: s.team || tName,
        coach: s.coach || 'Ambassadors FC Staff',
        partsCount: partsLen,
        isDraft: Boolean(s.isPlaceholder || partsLen === 0)
      });
    });
    teamGames.forEach(g => {
      const h1Assigned = Array.isArray(g.lineups && g.lineups[1]) ? g.lineups[1].some((sl: any) => sl && sl.playerName) : false;
      const h2Assigned = Array.isArray(g.lineups && g.lineups[2]) ? g.lineups[2].some((sl: any) => sl && sl.playerName) : false;
      allEvents.push({
        id: g.id,
        kind: 'game',
        date: g.date,
        time: g.time || '',
        title:
          'vs ' +
          (g.opponent || 'Opponent FC') +
          (g.goalsFor || g.goalsAgainst ? ' (' + (g.goalsFor || 0) + '-' + (g.goalsAgainst || 0) + ')' : ''),
        team: g.team || tName,
        location: g.location || 'Field 1',
        isDraft: Boolean(g.isPlaceholder || (!h1Assigned && !h2Assigned))
      });
    });
  });

  const isPlayerView = ctx.currentUserRole === 'Player';
  const sortedEvents = sortCalendarEventsChronologically(allEvents);
  renderCalendarNextUpBannerView({
    isPlayerView,
    allEvents: sortedEvents,
    todayIso,
    activeTeamName: ctx.activeTeamName,
    userTeams: ctx.userTeams,
    persistCurrentTeamState: ctx.persistCurrentTeamState,
    loadTeamStateFromStorage: ctx.loadTeamStateFromStorage,
    getTeamState: ctx.getTeamState,
    loadGameIntoPlanner: ctx.loadGameIntoPlanner,
    loadSessionIntoBuilder: ctx.loadSessionIntoBuilder,
    showToast: ctx.showToast
  });

  const renderEventChipHtml = (ev: Record<string, any>, extraStyle: string) => {
    const accent = ctx.getCalendarTeamAccent(ev.team);
    const sh = accent.shades;
    const isGame = ev.kind === 'game';
    const isDraft = Boolean(ev.isDraft);
    const shadeVarsStyle = sh
      ? (isDraft
          ? isGame
            ? `--ev-bg:${sh.gameDraftBg};--ev-fg:${sh.gameDraftFg};--ev-border:${sh.gameDraftBorder};--ev-hover:${sh.gameDraftHover};` +
              `--ev-dark-bg:${sh.darkGameDraftBg};--ev-dark-fg:${sh.darkGameDraftFg};--ev-dark-border:${sh.darkGameDraftBorder};--ev-dark-hover:${sh.darkGameDraftHover};`
            : `--ev-bg:${sh.draftBg};--ev-fg:${sh.draftFg};--ev-border:${sh.draftBorder};--ev-hover:${sh.draftHover};` +
              `--ev-dark-bg:${sh.darkDraftBg};--ev-dark-fg:${sh.darkDraftFg};--ev-dark-border:${sh.darkDraftBorder};--ev-dark-hover:${sh.darkDraftHover};`
          : isGame
            ? `--ev-bg:${sh.gameBg};--ev-fg:${sh.gameFg};--ev-border:${sh.gameBorder};--ev-hover:${sh.gameHover};` +
              `--ev-dark-bg:${sh.darkGameBg};--ev-dark-fg:${sh.darkGameFg};--ev-dark-border:${sh.darkGameBorder};--ev-dark-hover:${sh.darkGameHover};`
            : `--ev-bg:${sh.sessionBg};--ev-fg:${sh.sessionFg};--ev-border:${sh.sessionBorder};--ev-hover:${sh.sessionHover};` +
              `--ev-dark-bg:${sh.darkSessionBg};--ev-dark-fg:${sh.darkSessionFg};--ev-dark-border:${sh.darkSessionBorder};--ev-dark-hover:${sh.darkSessionHover};`) +
        `--ev-pill-bg:${sh.pillBg};--ev-pill-fg:${sh.pillFg};--ev-dark-pill-bg:${sh.darkPillBg};--ev-dark-pill-fg:${sh.darkPillFg};`
      : '';
    const teamTagHtml = showMultiTeamTags
      ? '<span class="cal-event-team-tag">' + escapeHtml(ctx.getShortCalendarTeamTag(ev.team)) + '</span>'
      : '';
    const timePart = ev.time ? '<span class="cal-event-time">' + escapeHtml(ev.time) + '</span>' : '';
    const draftPart = isDraft ? ' <span style="font-size:0.58rem;font-weight:900;opacity:0.85;">• Plan</span>' : '';
    const mergedStyle = shadeVarsStyle + (extraStyle || '');
    return (
      '<div class="calendar-event' +
      (isGame ? ' game-event' : '') +
      (isDraft ? ' draft-event' : '') +
      '"' +
      (mergedStyle ? ' style="' + mergedStyle + '"' : '') +
      ' data-ev-kind="' + ev.kind + '" data-ev-id="' + escapeHtml(ev.id) + '" data-ev-team="' + escapeHtml(ev.team) + '">' +
      teamTagHtml +
      timePart +
      escapeHtml(ev.title) +
      draftPart +
      '</div>'
    );
  };

  let html = '';
  if (ctx.calendarViewMode === 'month') {
    if (label) label.textContent = monthNames[month] + ' ' + year;
    html += weekdays.map(d => '<div class="calendar-weekday">' + d + '</div>').join('');
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (let i = 0; i < firstDay; i++) html += '<div class="calendar-day empty"></div>';
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = year + '-' + String(month + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      const dayEvents = sortedEvents.filter(ev => ev.date === iso);
      html +=
        '<div class="calendar-day' + (iso === todayIso ? ' today-cell' : '') + '" data-date-iso="' + iso + '"' +
        (!isPlayerView ? ' title="Click date to add a session or game"' : '') + '>' +
          '<div class="calendar-day-top">' +
            '<span class="calendar-day-num">' + day + '</span>' +
            (!isPlayerView ? '<button type="button" class="cal-day-add-btn" data-date-iso="' + iso + '" title="Add new session or game on ' + iso + '">+</button>' : '') +
          '</div>' +
          dayEvents.map(ev => renderEventChipHtml(ev, '')).join('') +
        '</div>';
    }
  } else if (ctx.calendarViewMode === 'week') {
    const startOfWeek = new Date(ctx.calendarCursorDate);
    startOfWeek.setDate(ctx.calendarCursorDate.getDate() - ctx.calendarCursorDate.getDay());
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);
    if (label) {
      label.textContent =
        monthNames[startOfWeek.getMonth()].slice(0, 3) +
        ' ' +
        startOfWeek.getDate() +
        ' – ' +
        monthNames[endOfWeek.getMonth()].slice(0, 3) +
        ' ' +
        endOfWeek.getDate() +
        ', ' +
        endOfWeek.getFullYear();
    }
    html += weekdays.map(d => '<div class="calendar-weekday">' + d + '</div>').join('');
    for (let i = 0; i < 7; i++) {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      const iso = toIsoDate(d);
      const dayEvents = sortedEvents.filter(ev => ev.date === iso);
      html +=
        '<div class="calendar-day' + (iso === todayIso ? ' today-cell' : '') + '" data-date-iso="' + iso + '" style="min-height:150px;"' +
        (!isPlayerView ? ' title="Click date to add a session or game"' : '') + '>' +
          '<div class="calendar-day-top">' +
            '<span class="calendar-day-num">' + weekdays[d.getDay()] + ' ' + (d.getMonth() + 1) + '/' + d.getDate() + '</span>' +
            (!isPlayerView ? '<button type="button" class="cal-day-add-btn" data-date-iso="' + iso + '" title="Add new session or game on ' + iso + '">+</button>' : '') +
          '</div>' +
          dayEvents.map(ev => renderEventChipHtml(ev, '')).join('') +
        '</div>';
    }
  } else {
    const iso = toIsoDate(ctx.calendarCursorDate);
    if (label) {
      label.textContent = weekdays[ctx.calendarCursorDate.getDay()] + ', ' + monthNames[month] + ' ' + ctx.calendarCursorDate.getDate() + ', ' + year;
    }
    const dayEvents = sortedEvents.filter(ev => ev.date === iso);
    html +=
      '<div class="calendar-day' + (iso === todayIso ? ' today-cell' : '') + '" data-date-iso="' + iso + '" style="min-height:180px;padding:14px;">' +
        '<div class="calendar-day-top" style="margin-bottom:8px;">' +
          '<span class="calendar-day-num" style="font-size:0.95rem;">Schedule for ' + escapeHtml(label ? label.textContent : iso) + '</span>' +
          (!isPlayerView ? '<button type="button" class="btn btn-primary btn-sm cal-day-add-btn" data-date-iso="' + iso + '" style="width:auto;height:auto;padding:4px 10px;opacity:1;">+ Add Session / Game</button>' : '') +
        '</div>' +
        (dayEvents.length === 0
          ? '<div style="font-size:0.82rem;color:#64748b;">No training sessions or games scheduled on this day.</div>'
          : dayEvents.map(ev => renderEventChipHtml(ev, 'padding:10px 12px;font-size:0.84rem;')).join('')) +
      '</div>';
  }

  grid.innerHTML = html;

  if (!isPlayerView) {
    grid.querySelectorAll('.calendar-day:not(.empty)').forEach(node => {
      const dayEl = node as HTMLElement;
      dayEl.onclick = () => {
        const iso = dayEl.getAttribute('data-date-iso');
        if (iso) ctx.openCalendarAddEventModal(iso, 'session');
      };
    });

    grid.querySelectorAll('.cal-day-add-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = e => {
        e.stopPropagation();
        const iso = btn.getAttribute('data-date-iso');
        if (iso) ctx.openCalendarAddEventModal(iso, 'session');
      };
    });
  }

  grid.querySelectorAll('.calendar-event').forEach(node => {
    const evEl = node as HTMLElement;
    evEl.onclick = e => {
      e.stopPropagation();
      const kind = evEl.getAttribute('data-ev-kind');
      const id = evEl.getAttribute('data-ev-id');
      const targetTeam = evEl.getAttribute('data-ev-team') || ctx.activeTeamName;
      if (isPlayerView && kind === 'game') {
        const evObj = sortedEvents.find(x => x.kind === 'game' && x.id === id);
        if (typeof ctx.showToast === 'function' && evObj) {
          ctx.showToast(
            (targetTeam ? targetTeam + ' • ' : '') +
              evObj.title +
              ' on ' +
              evObj.date +
              (evObj.time ? ' at ' + evObj.time : '') +
              (evObj.location ? ' (' + evObj.location + ')' : '')
          );
        }
        return;
      }
      if (targetTeam && targetTeam !== ctx.activeTeamName && ctx.userTeams.includes(targetTeam)) {
        ctx.loadTeamStateFromStorage(targetTeam);
      }
      const { savedGames, savedSessions } = ctx.getTeamState(targetTeam);
      if (kind === 'game') {
        const g = savedGames.find(item => item.id === id);
        if (g) ctx.loadGameIntoPlanner(g);
      } else {
        const s = savedSessions.find(item => item.id === id);
        if (s) ctx.loadSessionIntoBuilder(s);
      }
    };
  });
}
