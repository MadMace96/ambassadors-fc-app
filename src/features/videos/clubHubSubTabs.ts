import { bindHorizontalSwipeNav, triggerPaneSlideAnimation } from '../../shared/utils/swipeNav.ts';

export type ClubHubSubTab = 'club' | 'team' | 'drills';

const CLUB_HUB_SUBTAB_LABELS: Record<ClubHubSubTab, string> = {
  club: 'Club Library',
  team: 'Team Library',
  drills: 'Drill Library',
};

let dropdownListenersBound = false;

function setFilmDropdownOpen(open: boolean): void {
  const trigger = document.getElementById('filmSubTabDropdownTrigger');
  const menu = document.getElementById('filmSubTabDropdownMenu');
  if (trigger) trigger.setAttribute('aria-expanded', String(open));
  if (menu) menu.hidden = !open;
}

function ensureFilmDropdownListeners(): void {
  if (dropdownListenersBound || typeof document === 'undefined') return;
  dropdownListenersBound = true;

  document.addEventListener('click', e => {
    const target = e.target as Node | null;
    const dropdown = document.querySelector('#filmLibrarySubTabs .film-subtab-dropdown');
    if (dropdown && target && dropdown.contains(target)) return;
    setFilmDropdownOpen(false);
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') setFilmDropdownOpen(false);
  });
}

let latestClubHubNav: {
  activeSub: ClubHubSubTab;
  available: ClubHubSubTab[];
  onSelect: (tab: ClubHubSubTab) => void;
} | null = null;

function animateClubHubPane(tab: ClubHubSubTab, direction: 'next' | 'prev'): void {
  const paneId = tab === 'team' ? 'filmTeamLibraryPane' : tab === 'drills' ? 'filmDrillLibraryPane' : 'filmClubLibraryPane';
  triggerPaneSlideAnimation(document.getElementById(paneId), direction);
}

export function syncFilmSubTabsView(opts: {
  activeSubTab: ClubHubSubTab;
  canAccessDrills?: boolean;
  clubCount: number;
  teamCount: number;
  drillsCount?: number;
  onSelectSubTab: (tab: ClubHubSubTab) => void;
}): void {
  ensureFilmDropdownListeners();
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

  const dropTrigger = document.getElementById('filmSubTabDropdownTrigger');
  const dropMenu = document.getElementById('filmSubTabDropdownMenu');
  const dropLabel = document.getElementById('filmSubTabDropdownLabel');
  const dropCount = document.getElementById('filmSubTabDropdownCount');
  const clubDropCount = document.getElementById('filmClubDropdownCount');
  const teamDropCount = document.getElementById('filmTeamDropdownCount');
  const drillsDropCount = document.getElementById('filmDrillsDropdownCount');

  const countByTab: Record<ClubHubSubTab, number | undefined> = {
    club: opts.clubCount,
    team: opts.teamCount,
    drills: opts.drillsCount,
  };
  if (dropLabel) dropLabel.textContent = CLUB_HUB_SUBTAB_LABELS[effectiveSub];
  if (dropCount) {
    const activeCount = countByTab[effectiveSub];
    if (typeof activeCount === 'number') dropCount.textContent = String(activeCount);
  }
  if (clubDropCount) clubDropCount.textContent = String(opts.clubCount);
  if (teamDropCount) teamDropCount.textContent = String(opts.teamCount);
  if (drillsDropCount && typeof opts.drillsCount === 'number') {
    drillsDropCount.textContent = String(opts.drillsCount);
  }
  if (dropTrigger && dropMenu) {
    dropTrigger.onclick = e => {
      e.stopPropagation();
      setFilmDropdownOpen(Boolean(dropMenu.hidden));
    };
  }
  document.querySelectorAll<HTMLButtonElement>('#filmSubTabDropdownMenu [data-film-subtab-opt]').forEach(optBtn => {
    const optKey = optBtn.getAttribute('data-film-subtab-opt') as ClubHubSubTab;
    const isVisible = optKey !== 'drills' || canDrills;
    const isActive = isVisible && optKey === effectiveSub;
    optBtn.style.display = isVisible ? 'flex' : 'none';
    optBtn.classList.toggle('active', isActive);
    optBtn.setAttribute('aria-selected', String(isActive));
    optBtn.onclick = () => {
      setFilmDropdownOpen(false);
      if (isVisible && effectiveSub !== optKey) opts.onSelectSubTab(optKey);
    };
  });

  if (clubPane) clubPane.style.display = effectiveSub === 'club' ? 'block' : 'none';
  if (teamPane) teamPane.style.display = effectiveSub === 'team' ? 'block' : 'none';
  if (drillsPane) drillsPane.style.display = canDrills && effectiveSub === 'drills' ? 'block' : 'none';

  latestClubHubNav = {
    activeSub: effectiveSub,
    available: canDrills ? ['club', 'team', 'drills'] : ['club', 'team'],
    onSelect: opts.onSelectSubTab
  };

  const section = document.getElementById('tab-videos');
  if (section) {
    bindHorizontalSwipeNav<ClubHubSubTab>({
      rootEl: section,
      getAvailable: () => (latestClubHubNav ? latestClubHubNav.available : []),
      getCurrent: () => (latestClubHubNav ? latestClubHubNav.activeSub : 'club'),
      onStep: (nextTab, direction) => {
        if (!latestClubHubNav) return;
        latestClubHubNav.onSelect(nextTab);
        animateClubHubPane(nextTab, direction);
        window.scrollTo({ top: Math.min(window.scrollY, 140), behavior: 'smooth' });
      }
    });
  }
}

