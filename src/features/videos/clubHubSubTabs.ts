export type ClubHubSubTab = 'club' | 'team' | 'drills';

export function syncFilmSubTabsView(opts: {
  activeSubTab: ClubHubSubTab;
  canAccessDrills?: boolean;
  clubCount: number;
  teamCount: number;
  drillsCount?: number;
  onSelectSubTab: (tab: ClubHubSubTab) => void;
}): void {
  const canDrills = Boolean(opts.canAccessDrills);
  let effectiveSub: ClubHubSubTab = opts.activeSubTab;
  if (!canDrills && effectiveSub === 'drills') effectiveSub = 'club';

  const clubBtn = document.getElementById('filmSubTabClubBtn');
  const teamBtn = document.getElementById('filmSubTabTeamBtn');
  const drillsBtn = document.getElementById('filmSubTabDrillsBtn');
  const clubCountEl = document.getElementById('filmClubSubtabCount');
  const teamCountEl = document.getElementById('filmTeamSubtabCount');
  const drillsCountEl = document.getElementById('filmDrillsSubtabCount');
  const clubPane = document.getElementById('filmClubLibraryPane');
  const teamPane = document.getElementById('filmTeamLibraryPane');
  const drillsPane = document.getElementById('filmDrillLibraryPane');

  if (clubCountEl) clubCountEl.textContent = String(opts.clubCount);
  if (teamCountEl) teamCountEl.textContent = String(opts.teamCount);
  if (drillsCountEl && typeof opts.drillsCount === 'number') {
    drillsCountEl.textContent = String(opts.drillsCount);
  }
  if (clubBtn) {
    const isClub = effectiveSub === 'club';
    clubBtn.classList.toggle('active', isClub);
    clubBtn.setAttribute('aria-selected', String(isClub));
    clubBtn.onclick = () => {
      if (effectiveSub !== 'club') opts.onSelectSubTab('club');
    };
  }
  if (teamBtn) {
    const isTeam = effectiveSub === 'team';
    teamBtn.classList.toggle('active', isTeam);
    teamBtn.setAttribute('aria-selected', String(isTeam));
    teamBtn.onclick = () => {
      if (effectiveSub !== 'team') opts.onSelectSubTab('team');
    };
  }
  if (drillsBtn) {
    const isDrills = canDrills && effectiveSub === 'drills';
    drillsBtn.style.display = canDrills ? 'inline-flex' : 'none';
    drillsBtn.classList.toggle('active', isDrills);
    drillsBtn.setAttribute('aria-selected', String(isDrills));
    drillsBtn.onclick = () => {
      if (canDrills && effectiveSub !== 'drills') opts.onSelectSubTab('drills');
    };
  }
  if (clubPane) clubPane.style.display = effectiveSub === 'club' ? 'block' : 'none';
  if (teamPane) teamPane.style.display = effectiveSub === 'team' ? 'block' : 'none';
  if (drillsPane) drillsPane.style.display = canDrills && effectiveSub === 'drills' ? 'block' : 'none';
}
