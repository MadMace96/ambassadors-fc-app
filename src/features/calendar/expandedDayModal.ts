import { escapeHtml, getLocalTodayIso, resolveEffectiveSessionCoachName } from '../../shared/utils/text.ts';
import type { CalendarTeamAccent } from './teamVisibility.ts';

export interface ExpandedDayEventItem {
  evKey?: string;
  id: string;
  kind: 'session' | 'game';
  date: string;
  time?: string;
  title: string;
  team: string;
  sourceTeam?: string;
  coach?: string;
  createdByName?: string;
  createdByEmail?: string;
  location?: string;
  partsCount?: number;
  isDraft?: boolean;
}

export interface ExpandedDayModalContext {
  isPlayerView: boolean;
  canOpenReflections?: boolean;
  activeTeamName: string;
  getCalendarTeamAccent: (teamName: string) => CalendarTeamAccent;
  onOpenEvent: (kind: 'session' | 'game', id: string, teamName: string, evKey?: string) => void;
  onOpenReflections?: (kind: 'session' | 'game', id: string, teamName: string, evKey?: string) => void;
  onOpenAddEvent: (isoDate: string, kind: 'session' | 'game') => void;
}

export function closeExpandedCalendarDayModalView(): void {
  const modal = document.getElementById('calendarExpandedDayModal');
  if (modal) modal.classList.remove('open');
}

export function openExpandedCalendarDayModalView(
  isoDate: string,
  dayEvents: ExpandedDayEventItem[],
  ctx: ExpandedDayModalContext
): void {
  const modal = document.getElementById('calendarExpandedDayModal');
  const headingEl = document.getElementById('calExpandedDayHeading');
  const subEl = document.getElementById('calExpandedDaySubtitle');
  const listEl = document.getElementById('calExpandedDayEventsList');
  const coachActionsEl = document.getElementById('calExpandedDayCoachActions');
  const closeBtn = document.getElementById('closeCalExpandedDayBtn');
  const doneBtn = document.getElementById('doneCalExpandedDayBtn');
  const addSessBtn = document.getElementById('calExpandedAddSessionBtn');
  const addGameBtn = document.getElementById('calExpandedAddGameBtn');
  if (!modal || !listEl) return;

  const todayIso = getLocalTodayIso();
  const dateObj = new Date(isoDate + 'T12:00:00');
  const readableDate = !isNaN(dateObj.getTime())
    ? dateObj.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
    : isoDate;

  if (headingEl) {
    headingEl.innerHTML =
      escapeHtml(readableDate) +
      (isoDate === todayIso ? ' <span class="badge badge-amber" style="margin-left:6px;">Today</span>' : '');
  }
  if (subEl) {
    const count = dayEvents.length;
    subEl.textContent =
      count === 0
        ? 'No sessions or games scheduled on this day.'
        : count + (count === 1 ? ' scheduled event' : ' scheduled events');
  }

  if (coachActionsEl) {
    coachActionsEl.style.display = ctx.isPlayerView ? 'none' : 'flex';
  }

  if (dayEvents.length === 0) {
    listEl.innerHTML =
      '<div style="padding:26px 16px;text-align:center;border:1px dashed #cbd5e1;border-radius:12px;color:#64748b;font-size:0.84rem;font-weight:600;">' +
        'No practices or games on this date yet.' +
        (!ctx.isPlayerView ? ' Use the buttons below to schedule a Session or Game.' : '') +
      '</div>';
  } else {
    listEl.innerHTML = dayEvents
      .map(ev => {
        const isGame = ev.kind === 'game';
        const displayTeam = ev.team || ev.sourceTeam || ctx.activeTeamName;
        const targetTeam = ev.sourceTeam || ev.team || ctx.activeTeamName;
        const accent = ctx.getCalendarTeamAccent(displayTeam);
        const creator = resolveEffectiveSessionCoachName(ev.createdByName, ev.coach);
        const kindBadge = isGame
          ? '<span class="badge badge-emerald">Match Day</span>'
          : '<span class="badge badge-navy">Training Session</span>';
        const draftBadge = ev.isDraft
          ? '<span class="badge badge-amber">Plan / Draft</span>'
          : '';
        const metaLine = isGame
          ? (ev.time ? ev.time + ' • ' : '') + (ev.location || 'Field 1')
          : (ev.time ? ev.time + ' • ' : '') +
            (ev.partsCount || 0) + ' Activities' +
            ' • Created by ' + creator;

        const openLabel = isGame
          ? ctx.isPlayerView ? 'Match Info' : 'Open Lineup'
          : ctx.isPlayerView
            ? 'Open Session Plan'
            : ev.isDraft ? 'Build Session' : 'Open / Edit';

        return (
          '<div class="cal-expanded-day-card" style="border-color:' + escapeHtml(accent.border) + ';">' +
            '<div style="flex:1;min-width:220px;">' +
              '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-bottom:4px;">' +
                '<span class="badge" style="background:' + escapeHtml(accent.shades.pillBg) + ';color:' + escapeHtml(accent.shades.pillFg) + ';">' +
                  escapeHtml(displayTeam) +
                '</span>' +
                kindBadge +
                draftBadge +
              '</div>' +
              '<div style="font-size:0.96rem;font-weight:900;color:#0A2647;">' + escapeHtml(ev.title) + '</div>' +
              '<div class="cal-expanded-day-meta">' + escapeHtml(metaLine) + '</div>' +
            '</div>' +
            '<div class="cal-expanded-day-actions">' +
              (!ctx.isPlayerView && !isGame && ctx.canOpenReflections && !ev.isDraft
                ? '<button type="button" class="btn btn-outline btn-sm cal-expanded-refl-btn"' +
                    ' data-cal-ev-key="' + escapeHtml(ev.evKey || '') + '"' +
                    ' data-ev-kind="' + ev.kind + '"' +
                    ' data-ev-id="' + escapeHtml(ev.id) + '"' +
                    ' data-ev-team="' + escapeHtml(targetTeam) + '">Reflections</button>'
                : '') +
              '<button type="button" class="btn ' + (isGame ? 'btn-emerald' : 'btn-primary') + ' btn-sm cal-expanded-open-btn"' +
                ' data-cal-ev-key="' + escapeHtml(ev.evKey || '') + '"' +
                ' data-ev-kind="' + ev.kind + '"' +
                ' data-ev-id="' + escapeHtml(ev.id) + '"' +
                ' data-ev-team="' + escapeHtml(targetTeam) + '">' +
                openLabel +
              '</button>' +
            '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  listEl.querySelectorAll('.cal-expanded-open-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = e => {
      e.stopPropagation();
      const k = btn.getAttribute('data-ev-kind') === 'game' ? 'game' : 'session';
      const id = btn.getAttribute('data-ev-id') || '';
      const t = btn.getAttribute('data-ev-team') || ctx.activeTeamName;
      const evKey = btn.getAttribute('data-cal-ev-key') || undefined;
      closeExpandedCalendarDayModalView();
      ctx.onOpenEvent(k, id, t, evKey);
    };
  });

  listEl.querySelectorAll('.cal-expanded-refl-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = e => {
      e.stopPropagation();
      const k = btn.getAttribute('data-ev-kind') === 'game' ? 'game' : 'session';
      const id = btn.getAttribute('data-ev-id') || '';
      const t = btn.getAttribute('data-ev-team') || ctx.activeTeamName;
      const evKey = btn.getAttribute('data-cal-ev-key') || undefined;
      closeExpandedCalendarDayModalView();
      if (typeof ctx.onOpenReflections === 'function') ctx.onOpenReflections(k, id, t, evKey);
    };
  });

  if (closeBtn) closeBtn.onclick = closeExpandedCalendarDayModalView;
  if (doneBtn) doneBtn.onclick = closeExpandedCalendarDayModalView;
  modal.onclick = e => {
    if (e.target === modal) closeExpandedCalendarDayModalView();
  };

  if (addSessBtn) {
    addSessBtn.onclick = () => {
      closeExpandedCalendarDayModalView();
      ctx.onOpenAddEvent(isoDate, 'session');
    };
  }
  if (addGameBtn) {
    addGameBtn.onclick = () => {
      closeExpandedCalendarDayModalView();
      ctx.onOpenAddEvent(isoDate, 'game');
    };
  }

  modal.classList.add('open');
}
