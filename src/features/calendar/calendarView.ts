import { sortCalendarEventsChronologically } from '../../shared/utils/calendarParsers.ts';
import { escapeHtml, getLocalTodayIso, resolveEffectiveSessionCoachName, toIsoDate } from '../../shared/utils/text.ts';
import { openSavedGameMatchSummary } from '../gameday/matchSummaryModal.ts';
import { isCoachOnlyRole } from '../gameday/seasonPlayingTimeTracker.ts';
import { renderCalendarTopAgendaCardView } from './calendarTopAgendaCard.ts';
import { openExpandedCalendarDayModalView, type ExpandedDayEventItem } from './expandedDayModal.ts';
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
  openSessionReflections?: (s: Record<string, any>) => void;
  openCalendarAddEventModal: (isoDate: string, defaultKind: string) => void;
  setActiveBuilderPhaseTab?: (tab: string) => void;
  renderSettingsPanel: () => void;
  switchTab?: (tabKey: string) => void;
  getStoredTeamState?: (teamName: string) => { savedSessions: Array<Record<string, any>>; savedGames: Array<Record<string, any>> } | null;
  showToast?: (msg: string) => void;
}

export function resolveCalendarTargetTeam(
  rawTeamName: string | null | undefined,
  userTeams: string[],
  activeTeamName: string,
  getShortTeamTag?: (teamName: string) => string
): string {
  const clean = String(rawTeamName || '').trim();
  const list = Array.isArray(userTeams) ? userTeams.filter(Boolean) : [];
  if (!clean) return activeTeamName || list[0] || '';
  if (list.includes(clean)) return clean;
  const cleanLower = clean.toLowerCase();
  const caseMatch = list.find(t => String(t || '').trim().toLowerCase() === cleanLower);
  if (caseMatch) return caseMatch;
  if (typeof getShortTeamTag === 'function') {
    const tagMatches = list.filter(t => String(getShortTeamTag(t) || '').trim().toLowerCase() === cleanLower);
    if (tagMatches.length === 1) return tagMatches[0];
  }
  return clean || activeTeamName || '';
}

export function findCalendarSourceRecord<T extends Record<string, any>>(
  list: T[] | undefined,
  id: string | number | null | undefined,
  kind: 'session' | 'game',
  matchedEvent?: Record<string, any> | null
): T | null {
  const arr = Array.isArray(list) ? list : [];
  const rec = matchedEvent && matchedEvent.record && typeof matchedEvent.record === 'object' ? (matchedEvent.record as T) : null;
  if (rec) {
    const byRef = arr.find(item => item === rec);
    if (byRef) return byRef;
  }
  const cleanId = id == null ? '' : String(id).trim();
  if (cleanId) {
    const byId = arr.find(item => item && item.id != null && String(item.id).trim() === cleanId);
    if (byId) return byId;
  }
  if (rec && rec.externalUid) {
    const uid = String(rec.externalUid).trim();
    const byUid = arr.find(item => item && String(item.externalUid || '').trim() === uid);
    if (byUid) return byUid;
  }
  const refDate = String((matchedEvent && matchedEvent.date) || (rec && rec.date) || '').trim();
  const refTime = String((matchedEvent && matchedEvent.time) || (rec && rec.time) || '').trim().toLowerCase();
  const refName = String((rec && (kind === 'game' ? rec.opponent : rec.title)) || (matchedEvent && matchedEvent.title) || '')
    .trim()
    .toLowerCase();
  if (refDate && refName) {
    const bySig = arr.find(item => {
      if (!item || String(item.date || '').trim() !== refDate) return false;
      const itemName = String(kind === 'game' ? item.opponent || '' : item.title || '').trim().toLowerCase();
      if (itemName !== refName) return false;
      const itemTime = String(item.time || '').trim().toLowerCase();
      return !refTime || !itemTime || itemTime === refTime;
    });
    if (bySig) return bySig;
  }
  if (rec) {
    if (!rec.id || String(rec.id).trim() === '') {
      (rec as Record<string, any>).id = (kind === 'game' ? 'game_' : 'sess_') + Date.now();
    }
    if (Array.isArray(list) && !list.includes(rec)) {
      list.push(rec);
    }
    return rec;
  }
  return null;
}

// Top calendar agenda card rendered via calendarTopAgendaCard.ts

let selectedMobileCalendarDateIso = getLocalTodayIso();

export function setSelectedMobileCalendarDateIso(iso: string): void {
  if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    selectedMobileCalendarDateIso = iso;
  }
}

export function renderCalendarView(ctx: CalendarRenderContext): void {
  const grid = document.getElementById('calendarGrid');
  const label = document.getElementById('calendarMonthLabel');
  const calTeamLbl = document.getElementById('calendarActiveTeamLabel');
  const mobileNavEl = document.getElementById('calendarMobileMonthNav');
  const mobileFooterEl = document.getElementById('calendarMobileFooterPanel');
  if (!grid) return;

  document.querySelectorAll('.cal-view-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-cal-view') === ctx.calendarViewMode);
  });

  grid.classList.remove('month-view', 'week-view', 'day-view');
  if (ctx.calendarViewMode === 'week') grid.classList.add('week-view');
  else if (ctx.calendarViewMode === 'day') grid.classList.add('day-view');
  else grid.classList.add('month-view');

  const visibleTeams = ctx.getCalendarVisibleTeams();
  const showMultiTeamTags = visibleTeams.length > 1;

  if (calTeamLbl) {
    calTeamLbl.textContent = visibleTeams.length > 1 ? visibleTeams.join(' • ') : visibleTeams[0] || 'No Teams Switched On';
  }

  const year = ctx.calendarCursorDate.getFullYear();
  const month = ctx.calendarCursorDate.getMonth();
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const weekdaysSun = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const weekdaysMon = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const todayIso = getLocalTodayIso();
  const todayDateObj = new Date(todayIso + 'T12:00:00');
  const todayMonColIdx = (todayDateObj.getDay() + 6) % 7;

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
  const eventsByKey = new Map<string, Record<string, any>>();
  const pushCalendarEvent = (ev: Record<string, any>) => {
    const evKey = 'cev_' + allEvents.length;
    ev.evKey = evKey;
    allEvents.push(ev);
    eventsByKey.set(evKey, ev);
  };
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

    (Array.isArray(teamSessions) ? teamSessions : []).forEach(s => {
      if (!s || typeof s !== 'object') return;
      const partsLen = Array.isArray(s.parts) ? s.parts.filter(Boolean).length : 0;
      pushCalendarEvent({
        id: s.id != null ? String(s.id) : '',
        kind: 'session',
        date: s.date,
        time: s.time || '',
        title: s.title || 'Training Session',
        team: s.team || tName,
        sourceTeam: tName,
        record: s,
        coach: resolveEffectiveSessionCoachName(s.coach, s.createdByName),
        createdByName: resolveEffectiveSessionCoachName(s.createdByName, s.coach),
        createdByEmail: s.createdByEmail || '',
        partsCount: partsLen,
        isDraft: Boolean(s.isPlaceholder || partsLen === 0)
      });
    });
    (Array.isArray(teamGames) ? teamGames : []).forEach(g => {
      if (!g || typeof g !== 'object') return;
      const h1Assigned = Array.isArray(g.lineups && g.lineups[1]) ? g.lineups[1].some((sl: any) => sl && sl.playerName) : false;
      const h2Assigned = Array.isArray(g.lineups && g.lineups[2]) ? g.lineups[2].some((sl: any) => sl && sl.playerName) : false;
      pushCalendarEvent({
        id: g.id != null ? String(g.id) : '',
        kind: 'game',
        date: g.date,
        time: g.time || '',
        title:
          'vs ' +
          (g.opponent || 'Opponent FC') +
          (g.goalsFor || g.goalsAgainst ? ' (' + (g.goalsFor || 0) + '-' + (g.goalsAgainst || 0) + ')' : ''),
        team: g.team || tName,
        sourceTeam: tName,
        record: g,
        location: g.location || 'Field 1',
        createdByName: g.createdByName || '',
        isDraft: Boolean(g.isPlaceholder || (!h1Assigned && !h2Assigned))
      });
    });
  });

  const isPlayerView = ctx.currentUserRole === 'Player';
  const sortedEvents = sortCalendarEventsChronologically(allEvents);
  const monthPrefix = year + '-' + String(month + 1).padStart(2, '0') + '-';
  if (ctx.calendarViewMode === 'month') {
    if (!selectedMobileCalendarDateIso || !selectedMobileCalendarDateIso.startsWith(monthPrefix)) {
      selectedMobileCalendarDateIso = todayIso.startsWith(monthPrefix) ? todayIso : monthPrefix + '01';
    }
  } else if (!selectedMobileCalendarDateIso) {
    selectedMobileCalendarDateIso = todayIso;
  }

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
    const creatorName = !isGame && ev.createdByName ? String(ev.createdByName).trim() : '';
    const creatorHtml =
      creatorName && creatorName !== 'Ambassadors FC Staff'
        ? '<span class="cal-event-creator">By ' + escapeHtml(creatorName) + '</span>'
        : '';
    const mergedStyle = shadeVarsStyle + (extraStyle || '');
    return (
      '<div class="calendar-event' +
      (isGame ? ' game-event' : '') +
      (isDraft ? ' draft-event' : '') +
      '"' +
      (mergedStyle ? ' style="' + mergedStyle + '"' : '') +
      ' data-cal-ev-key="' + escapeHtml(ev.evKey || '') + '"' +
      ' data-ev-kind="' + ev.kind + '" data-ev-id="' + escapeHtml(ev.id) + '" data-ev-team="' + escapeHtml(ev.sourceTeam || ev.team) + '">' +
      teamTagHtml +
      timePart +
      escapeHtml(ev.title) +
      draftPart +
      creatorHtml +
      '</div>'
    );
  };

  const renderMobileDotsHtml = (dayEvents: Array<Record<string, any>>): string => {
    if (!dayEvents.length) return '<div class="cal-mobile-dots"></div>';
    const maxDots = 4;
    const shown = dayEvents.slice(0, maxDots);
    const extraCount = dayEvents.length - shown.length;
    return (
      '<div class="cal-mobile-dots">' +
        shown
          .map(ev => {
            const dotClass = ev.kind === 'game' ? 'dot-game' : ev.isDraft ? 'dot-draft' : 'dot-practice';
            return '<span class="cal-mobile-dot ' + dotClass + '"></span>';
          })
          .join('') +
        (extraCount > 0 ? '<span class="cal-mobile-dot-more">+' + extraCount + '</span>' : '') +
      '</div>'
    );
  };

  const openCalendarEventRecord = (
    kind: string | null,
    id: string | null,
    targetTeamName: string,
    evKey?: string | null,
    scrollToAttendance = false
  ) => {
    const cleanKey = evKey ? String(evKey).trim() : '';
    const cleanId = id == null ? '' : String(id).trim();
    const resolvedKind: 'game' | 'session' = kind === 'game' ? 'game' : 'session';
    const matchedEv =
      (cleanKey ? eventsByKey.get(cleanKey) : undefined) ||
      sortedEvents.find(
        x =>
          x.kind === resolvedKind &&
          ((cleanId && String(x.id || '').trim() === cleanId) ||
            String(x.sourceTeam || x.team || '').trim().toLowerCase() === String(targetTeamName || '').trim().toLowerCase())
      );
    const rawTeam = (matchedEv && (matchedEv.sourceTeam || matchedEv.team)) || targetTeamName || ctx.activeTeamName;
    const targetTeam = resolveCalendarTargetTeam(rawTeam, ctx.userTeams, ctx.activeTeamName, ctx.getShortCalendarTeamTag);

    if (isPlayerView && resolvedKind === 'game') {
      const evObj = matchedEv || sortedEvents.find(x => x.kind === 'game' && String(x.id || '') === cleanId);
      if (typeof ctx.showToast === 'function' && evObj) {
        ctx.showToast(
          (evObj.team || targetTeam ? (evObj.team || targetTeam) + ' • ' : '') +
            evObj.title +
            ' on ' +
            evObj.date +
            (evObj.time ? ' at ' + evObj.time : '') +
            (evObj.location ? ' (' + evObj.location + ')' : '')
        );
      }
      return;
    }
    try {
      const canSwitch =
        Boolean(targetTeam) &&
        targetTeam.toLowerCase() !== String(ctx.activeTeamName || '').trim().toLowerCase() &&
        (ctx.userTeams.length === 0 || ctx.userTeams.includes(targetTeam));
      if (canSwitch) {
        ctx.loadTeamStateFromStorage(targetTeam);
      }
      const { savedGames, savedSessions } = ctx.getTeamState(targetTeam);
      if (resolvedKind === 'game') {
        const g = findCalendarSourceRecord(savedGames, cleanId, 'game', matchedEv);
        if (g) {
          ctx.loadGameIntoPlanner(g);
          if (scrollToAttendance) {
            setTimeout(() => {
              const rosterCard = document.getElementById('gameRosterTitle');
              if (rosterCard) rosterCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 80);
          }
        } else if (typeof ctx.showToast === 'function') {
          ctx.showToast('Could not locate that game in team storage.');
        }
      } else {
        const s = findCalendarSourceRecord(savedSessions, cleanId, 'session', matchedEv);
        if (s) {
          ctx.loadSessionIntoBuilder(s);
          if (!isPlayerView && scrollToAttendance) {
            if (typeof ctx.setActiveBuilderPhaseTab === 'function') ctx.setActiveBuilderPhaseTab('attendance');
            setTimeout(() => {
              const rosterCard = document.getElementById('rosterSummaryText');
              if (rosterCard) rosterCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 80);
          }
        } else if (typeof ctx.showToast === 'function') {
          ctx.showToast('Could not locate that session in team storage.');
        }
      }
    } catch {
      if (typeof ctx.showToast === 'function') {
        ctx.showToast('Could not open that calendar item. Try refreshing.');
      }
    }
  };

  const canOpenReflections = !isPlayerView && ctx.currentUserRole !== 'Team Manager' && typeof ctx.openSessionReflections === 'function';

  const openCalendarEventReflections = (id: string | null, targetTeamName: string, evKey?: string | null) => {
    const cleanKey = evKey ? String(evKey).trim() : '';
    const cleanId = id == null ? '' : String(id).trim();
    const matchedEv =
      (cleanKey ? eventsByKey.get(cleanKey) : undefined) ||
      sortedEvents.find(
        x =>
          x.kind === 'session' &&
          ((cleanId && String(x.id || '').trim() === cleanId) ||
            String(x.sourceTeam || x.team || '').trim().toLowerCase() === String(targetTeamName || '').trim().toLowerCase())
      );
    const rawTeam = (matchedEv && (matchedEv.sourceTeam || matchedEv.team)) || targetTeamName || ctx.activeTeamName;
    const targetTeam = resolveCalendarTargetTeam(rawTeam, ctx.userTeams, ctx.activeTeamName, ctx.getShortCalendarTeamTag);
    const canSwitch =
      Boolean(targetTeam) &&
      targetTeam.toLowerCase() !== String(ctx.activeTeamName || '').trim().toLowerCase() &&
      (ctx.userTeams.length === 0 || ctx.userTeams.includes(targetTeam));
    if (canSwitch) ctx.loadTeamStateFromStorage(targetTeam);
    const { savedSessions } = ctx.getTeamState(targetTeam);
    const s = findCalendarSourceRecord(savedSessions, cleanId, 'session', matchedEv);
    if (s) {
      ctx.openSessionReflections?.(s);
    } else if (typeof ctx.showToast === 'function') {
      ctx.showToast('Could not locate that session in team storage.');
    }
  };

  const canOpenMatchSummary = isCoachOnlyRole(ctx.currentUserRole);
  const openCalendarMatchSummary = (ev: Record<string, any>) => {
    const rec = ev && ev.record;
    if (!rec) {
      ctx.showToast?.('Match summary data is not available for this event yet.');
      return;
    }
    openSavedGameMatchSummary(rec, String(ev.sourceTeam || ev.team || ctx.activeTeamName || ''), msg => ctx.showToast?.(msg));
  };

  const renderTopAgenda = () => {
    renderCalendarTopAgendaCardView({
      isPlayerView,
      canOpenMatchSummary,
      canOpenReflections,
      allEvents: sortedEvents,
      selectedDateIso: selectedMobileCalendarDateIso || todayIso,
      todayIso,
      activeTeamName: ctx.activeTeamName,
      onJumpToToday: () => {
        selectedMobileCalendarDateIso = todayIso;
        ctx.calendarCursorDate.setTime(new Date().getTime());
        renderCalendarView(ctx);
      },
      onOpenEvent: (ev, scrollToAttendance) =>
        openCalendarEventRecord(
          ev.kind,
          ev.id != null ? String(ev.id) : '',
          ev.sourceTeam || ev.team || ctx.activeTeamName,
          ev.evKey,
          scrollToAttendance
        ),
      onOpenMatchSummary: openCalendarMatchSummary,
      onOpenReflections: ev =>
        openCalendarEventReflections(
          ev.id != null ? String(ev.id) : '',
          ev.sourceTeam || ev.team || ctx.activeTeamName,
          ev.evKey
        )
    });
  };
  renderTopAgenda();

  const openExpandedDayModal = (isoDate: string) => {
    const dayEvents = sortedEvents.filter(ev => ev.date === isoDate) as ExpandedDayEventItem[];
    openExpandedCalendarDayModalView(isoDate, dayEvents, {
      isPlayerView,
      canOpenMatchSummary,
      canOpenReflections,
      activeTeamName: ctx.activeTeamName,
      getCalendarTeamAccent: ctx.getCalendarTeamAccent,
      onOpenEvent: (kind, id, teamName, evKey) => openCalendarEventRecord(kind, id, teamName, evKey),
      onOpenMatchSummary: openCalendarMatchSummary,
      onOpenReflections: (_kind, id, teamName, evKey) => openCalendarEventReflections(id, teamName, evKey),
      onOpenAddEvent: (iso, kind) => ctx.openCalendarAddEventModal(iso, kind)
    });
  };

  let html = '';
  if (ctx.calendarViewMode === 'month') {
    if (label) label.textContent = monthNames[month] + ' ' + year;
    const isViewingCurrentMonth = todayDateObj.getFullYear() === year && todayDateObj.getMonth() === month;
    html += weekdaysMon
      .map(
        (d, idx) =>
          '<div class="calendar-weekday' +
          (isViewingCurrentMonth && idx === todayMonColIdx ? ' is-today-col' : '') +
          '">' +
          d +
          '</div>'
      )
      .join('');

    const firstDaySun = new Date(year, month, 1).getDay();
    const leadingCount = (firstDaySun + 6) % 7;
    const prevMonthLastDate = new Date(year, month, 0).getDate();
    for (let i = leadingCount - 1; i >= 0; i--) {
      const adjDay = prevMonthLastDate - i;
      html +=
        '<div class="calendar-day empty adjacent-month">' +
          '<div class="calendar-day-top"><span class="calendar-day-num cal-adj-num">' + adjDay + '</span></div>' +
        '</div>';
    }

    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = monthPrefix + String(day).padStart(2, '0');
      const dayEvents = sortedEvents.filter(ev => ev.date === iso);
      const isSelected = iso === selectedMobileCalendarDateIso;
      html +=
        '<div class="calendar-day' +
        (iso === todayIso ? ' today-cell' : '') +
        (isSelected ? ' selected-day-cell' : '') +
        '" data-date-iso="' + iso + '"' +
        ' title="Click date to view full day schedule">' +
          '<div class="calendar-day-top">' +
            '<span class="calendar-day-num">' + day + '</span>' +
          '</div>' +
          dayEvents.map(ev => renderEventChipHtml(ev, '')).join('') +
          renderMobileDotsHtml(dayEvents) +
        '</div>';
    }

    const totalCells = leadingCount + daysInMonth;
    const trailingCount = (7 - (totalCells % 7)) % 7;
    for (let nDay = 1; nDay <= trailingCount; nDay++) {
      html +=
        '<div class="calendar-day empty adjacent-month">' +
          '<div class="calendar-day-top"><span class="calendar-day-num cal-adj-num">' + nDay + '</span></div>' +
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
    html += weekdaysSun.map(d => '<div class="calendar-weekday">' + d + '</div>').join('');
    for (let i = 0; i < 7; i++) {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      const iso = toIsoDate(d);
      const dayEvents = sortedEvents.filter(ev => ev.date === iso);
      const isSelected = iso === selectedMobileCalendarDateIso;
      html +=
        '<div class="calendar-day' + (iso === todayIso ? ' today-cell' : '') + (isSelected ? ' selected-day-cell' : '') + '" data-date-iso="' + iso + '" style="min-height:175px;"' +
        ' title="Click date to view full day schedule">' +
          '<div class="calendar-day-top">' +
            '<span class="calendar-day-num">' + weekdaysSun[d.getDay()] + ' ' + (d.getMonth() + 1) + '/' + d.getDate() + '</span>' +
          '</div>' +
          dayEvents.map(ev => renderEventChipHtml(ev, '')).join('') +
        '</div>';
    }
  } else {
    const iso = toIsoDate(ctx.calendarCursorDate);
    if (label) {
      label.textContent = weekdaysSun[ctx.calendarCursorDate.getDay()] + ', ' + monthNames[month] + ' ' + ctx.calendarCursorDate.getDate() + ', ' + year;
    }
    const dayEvents = sortedEvents.filter(ev => ev.date === iso);
    html +=
      '<div class="calendar-day' + (iso === todayIso ? ' today-cell' : '') + '" data-date-iso="' + iso + '" style="min-height:200px;padding:16px;">' +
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

  if (mobileNavEl) {
    if (ctx.calendarViewMode === 'month') {
      const prevMonthName = monthNames[(month + 11) % 12];
      const nextMonthName = monthNames[(month + 1) % 12];
      const centerShortLabel = monthNames[month].slice(0, 3) + ' ' + year;
      mobileNavEl.innerHTML =
        '<button type="button" class="cal-mobile-nav-link" id="calMobilePrevBtn">&#8249; ' + escapeHtml(prevMonthName) + '</button>' +
        '<button type="button" class="cal-mobile-nav-center" id="calMobileCenterTodayBtn" title="Jump to Today">' +
          escapeHtml(centerShortLabel) +
          ' <span class="cal-mobile-caret">&#9662;</span>' +
        '</button>' +
        '<button type="button" class="cal-mobile-nav-link" id="calMobileNextBtn">' + escapeHtml(nextMonthName) + ' &#8250;</button>';
    } else {
      mobileNavEl.innerHTML =
        '<button type="button" class="cal-mobile-nav-link" id="calMobilePrevBtn">&#8249; Prev</button>' +
        '<button type="button" class="cal-mobile-nav-center" id="calMobileCenterTodayBtn" title="Jump to Today">' +
          escapeHtml((label && label.textContent) || 'Today') +
        '</button>' +
        '<button type="button" class="cal-mobile-nav-link" id="calMobileNextBtn">Next &#8250;</button>';
    }
    const mobPrev = document.getElementById('calMobilePrevBtn');
    const mobToday = document.getElementById('calMobileCenterTodayBtn');
    const mobNext = document.getElementById('calMobileNextBtn');
    if (mobPrev) mobPrev.onclick = () => document.getElementById('prevMonthBtn')?.click();
    if (mobToday) mobToday.onclick = () => document.getElementById('todayCalendarBtn')?.click();
    if (mobNext) mobNext.onclick = () => document.getElementById('nextMonthBtn')?.click();
  }

  if (mobileFooterEl) {
    if (ctx.calendarViewMode !== 'month') {
      mobileFooterEl.innerHTML = '';
      mobileFooterEl.style.display = 'none';
    } else {
      mobileFooterEl.style.display = '';
      mobileFooterEl.innerHTML =
        '<div class="cal-mobile-legend">' +
          '<span class="cal-legend-item"><span class="cal-mobile-dot dot-game"></span>Game</span>' +
          '<span class="cal-legend-item"><span class="cal-mobile-dot dot-practice"></span>Practice</span>' +
          '<span class="cal-legend-item"><span class="cal-mobile-dot dot-draft"></span>Plan / Draft</span>' +
        '</div>';
    }
  }

  grid.querySelectorAll('.calendar-day:not(.empty)').forEach(node => {
    const dayEl = node as HTMLElement;
    dayEl.onclick = () => {
      const iso = dayEl.getAttribute('data-date-iso');
      if (!iso) return;
      selectedMobileCalendarDateIso = iso;
      grid.querySelectorAll('.calendar-day.selected-day-cell').forEach(el => el.classList.remove('selected-day-cell'));
      dayEl.classList.add('selected-day-cell');
      renderTopAgenda();
      openExpandedDayModal(iso);
    };
  });

  if (!isPlayerView) {
    grid.querySelectorAll('.cal-day-add-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = e => {
        e.stopPropagation();
        const iso = btn.getAttribute('data-date-iso');
        if (iso) {
          selectedMobileCalendarDateIso = iso;
          ctx.openCalendarAddEventModal(iso, 'session');
        }
      };
    });
  }

  grid.querySelectorAll('.calendar-event').forEach(node => {
    const evEl = node as HTMLElement;
    evEl.onclick = e => {
      e.stopPropagation();
      openCalendarEventRecord(
        evEl.getAttribute('data-ev-kind'),
        evEl.getAttribute('data-ev-id'),
        evEl.getAttribute('data-ev-team') || ctx.activeTeamName,
        evEl.getAttribute('data-cal-ev-key')
      );
    };
  });
}
