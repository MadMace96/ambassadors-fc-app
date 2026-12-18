import { escapeHtml } from '../../shared/utils/text.ts';

export interface HomeDashboardContext {
  activeTeamName: string;
  currentUser: Record<string, any> | null;
  currentUserRole: string;
  userTeams: string[];
  userLibraryAccess: { drills: boolean; videos: boolean };
  savedSessions: Array<Record<string, any>>;
  savedGames: Array<Record<string, any>>;
  rosterPlayers: Array<Record<string, any>>;
  drillCount: number;
  videoCount: number;
  onSwitchTab: (tabKey: string) => void;
  onOpenSession?: (session: Record<string, any>) => void;
  onOpenGame?: (game: Record<string, any>) => void;
}

export function renderHomeWorkspaceView(ctx: HomeDashboardContext): void {
  const mount = document.getElementById('homeWorkspaceMount');
  if (!mount) return;

  const isPlayerRole = ctx.currentUserRole === 'Player';
  const isTeamManager = ctx.currentUserRole === 'Team Manager';
  const roleLabel = ctx.currentUserRole || 'Staff';
  const displayName =
    String((ctx.currentUser && (ctx.currentUser.displayName || ctx.currentUser.email)) || 'Coach').trim();
  const teamLabel = ctx.activeTeamName || (ctx.userTeams[0] || 'No Active Team');

  const todayIso = new Date().toISOString().slice(0, 10);
  const upcomingSessions = (Array.isArray(ctx.savedSessions) ? ctx.savedSessions : [])
    .filter(s => s && s.date && String(s.date) >= todayIso)
    .map(s => ({ kind: 'session' as const, date: String(s.date), title: s.title || 'Training Session', ref: s }));
  const upcomingGames = (Array.isArray(ctx.savedGames) ? ctx.savedGames : [])
    .filter(g => g && g.date && String(g.date) >= todayIso)
    .map(g => ({
      kind: 'game' as const,
      date: String(g.date),
      title: 'vs ' + (g.opponent || 'Opponent'),
      ref: g
    }));

  const nextEvents = [...upcomingSessions, ...upcomingGames].sort((a, b) => a.date.localeCompare(b.date));
  const nextUp = nextEvents[0] || null;

  const destinations: Array<{ key: string; title: string; meta: string; hidden?: boolean }> = [
    {
      key: 'calendar',
      title: 'Team Calendar',
      meta: ctx.savedSessions.length + ' sessions · ' + ctx.savedGames.length + ' games scheduled'
    },
    {
      key: 'roster',
      title: 'Team Roster',
      meta: ctx.rosterPlayers.length + ' players · Profiles, Rubrics & Depth Charts',
      hidden: isPlayerRole || isTeamManager
    },
    {
      key: 'gameday',
      title: 'Game Day Lineups',
      meta: 'Formation board, live stats & depth-chart autofill',
      hidden: isPlayerRole
    },
    {
      key: 'drills',
      title: 'Drill Library',
      meta: ctx.userLibraryAccess.drills
        ? ctx.drillCount + ' training drills & diagrams'
        : 'Unlock with coaching access code',
      hidden: isPlayerRole || (ctx.currentUserRole === 'Team Manager' && !ctx.userLibraryAccess.drills)
    },
    {
      key: 'videos',
      title: 'Film',
      meta: ctx.userLibraryAccess.videos
        ? ctx.videoCount + ' club clips · Club & Team libraries'
        : 'Unlock with team access code',
      hidden: ctx.currentUserRole === 'Team Manager' && !ctx.userLibraryAccess.videos
    }
  ];

  const visibleDestinations = destinations.filter(d => !d.hidden);

  mount.innerHTML =
    '<div class="home-hero-card">' +
      '<div>' +
        '<div class="home-hero-kicker">Ambassadors FC · ' + escapeHtml(roleLabel) + '</div>' +
        '<h1 class="home-hero-title">' + escapeHtml(teamLabel) + '</h1>' +
        '<p class="home-hero-sub">Signed in as ' + escapeHtml(displayName) + '</p>' +
      '</div>' +
      '<button type="button" class="btn btn-emerald btn-sm" id="homeOpenCalendarCta">Open Calendar</button>' +
    '</div>' +
    (nextUp
      ? '<div class="home-next-up-card">' +
          '<div>' +
            '<div style="font-size:0.72rem;font-weight:800;text-transform:uppercase;color:#1e4e8c;">Next Scheduled Event</div>' +
            '<div style="font-size:1.05rem;font-weight:900;color:#0A2647;">' +
              escapeHtml(nextUp.kind === 'game' ? 'Match: ' + nextUp.title : 'Session: ' + nextUp.title) +
            '</div>' +
            '<div style="font-size:0.78rem;color:#64748b;">' + escapeHtml(nextUp.date) + '</div>' +
          '</div>' +
          '<button type="button" class="btn btn-primary btn-sm" id="homeOpenNextEventBtn">' +
            (nextUp.kind === 'game' ? 'Open Match' : 'Open Session') +
          '</button>' +
        '</div>'
      : '<div class="home-next-up-card">' +
          '<div>' +
            '<div style="font-size:0.88rem;font-weight:800;color:#0A2647;">No upcoming events scheduled</div>' +
            '<div style="font-size:0.78rem;color:#64748b;">Schedule trainings or matches from Team Calendar.</div>' +
          '</div>' +
          '<button type="button" class="btn btn-outline btn-sm" id="homeScheduleEmptyBtn">Go to Calendar</button>' +
        '</div>') +
    '<div class="home-dest-grid">' +
      visibleDestinations
        .map(
          d =>
            '<button type="button" class="home-dest-card" data-home-tab="' + escapeHtml(d.key) + '">' +
              '<span class="home-dest-title">' + escapeHtml(d.title) + '</span>' +
              '<span class="home-dest-meta">' + escapeHtml(d.meta) + '</span>' +
            '</button>'
        )
        .join('') +
    '</div>';

  document.getElementById('homeOpenCalendarCta')?.addEventListener('click', () => ctx.onSwitchTab('calendar'));
  document.getElementById('homeScheduleEmptyBtn')?.addEventListener('click', () => ctx.onSwitchTab('calendar'));

  document.getElementById('homeOpenNextEventBtn')?.addEventListener('click', () => {
    if (!nextUp) return;
    if (nextUp.kind === 'session' && ctx.onOpenSession) ctx.onOpenSession(nextUp.ref);
    else if (nextUp.kind === 'game' && !isPlayerRole && ctx.onOpenGame) ctx.onOpenGame(nextUp.ref);
    else ctx.onSwitchTab('calendar');
  });

  mount.querySelectorAll<HTMLButtonElement>('[data-home-tab]').forEach(btn => {
    btn.onclick = () => {
      const target = btn.getAttribute('data-home-tab') || 'calendar';
      ctx.onSwitchTab(target);
    };
  });
}
