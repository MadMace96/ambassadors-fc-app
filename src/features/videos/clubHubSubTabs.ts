import { bindHorizontalSwipeNav, triggerPaneSlideAnimation } from '../../shared/utils/swipeNav.ts';

export type ClubHubSubTab = 'club' | 'team' | 'drills';

const CLUB_HUB_LABELS: Record<ClubHubSubTab, string> = {
  club: 'Club Library',
  team: 'Team Library',
  drills: 'Drill Library',
};

const CLUB_HUB_PANE_IDS: Record<ClubHubSubTab, string> = {
  club: 'filmClubLibraryPane',
  team: 'filmTeamLibraryPane',
  drills: 'filmDrillLibraryPane',
};

const CLUB_HUB_SWIPE_IGNORE_SELECTOR = '.film-subtab-dropdown-menu, .video-card iframe, video';

let clubHubDropdownListenersBound = false;
let latestClubHubNav: {
  activeSub: ClubHubSubTab;
  canDrills: boolean;
  onSelect: (tab: ClubHubSubTab) => void;
} | null = null;

function getAvailableClubHubTabs(canDrills: boolean): ClubHubSubTab[] {
  return canDrills ? ['club', 'team', 'drills'] : ['club', 'team'];
}

function setClubHubDropdownOpen(open: boolean): void {
  const trigger = document.getElementById('filmSubTabDropdownTrigger');
  const menu = document.getElementById('filmSubTabDropdownMenu');
  if (trigger) trigger.setAttribute('aria-expanded', String(open));
  if (menu) menu.hidden = !open;
}

function ensureClubHubDropdownListeners(): void {
  if (clubHubDropdownListenersBound || typeof document === 'undefined') return;
  clubHubDropdownListenersBound = true;

  document.addEventListener('click', e => {
    const target = e.target as Node | null;
    const dropdown = document.querySelector('#filmLibrarySubTabs .film-subtab-dropdown');
    if (dropdown && target && dropdown.contains(target)) return;
    setClubHubDropdownOpen(false);
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') setClubHubDropdownOpen(false);
  });
}

function animateClubHubPane(tab: ClubHubSubTab, direction: 'next' | 'prev'): void {
  triggerPaneSlideAnimation(document.getElementById(CLUB_HUB_PANE_IDS[tab]), direction);
}

export function syncFilmDrillsRoleVisibility(canAccessDrills: boolean): void {
  if (typeof document === 'undefined') return;
  const drillsSubBtn = document.getElementById('filmSubTabDrillsBtn');
  const drillsSubOpt = document.querySelector<HTMLElement>('#filmSubTabDropdownMenu [data-film-subtab-opt="drills"]');
  if (drillsSubBtn) drillsSubBtn.style.display = canAccessDrills ? 'inline-flex' : 'none';
  if (drillsSubOpt) {
    drillsSubOpt.style.display = canAccessDrills ? '' : 'none';
    drillsSubOpt.hidden = !canAccessDrills;
  }
}

export function syncFilmSubTabsView(opts: {
  activeSubTab: ClubHubSubTab;
  canAccessDrills?: boolean;
  clubCount: number;
  teamCount: number;
  drillsCount?: number;
  onSelectSubTab: (tab: ClubHubSubTab) => void;
}): void {
  ensureClubHubDropdownListeners();
  const canDrills = Boolean(opts.canAccessDrills);
  let effectiveSub: ClubHubSubTab = opts.activeSubTab;
  if (!canDrills && effectiveSub === 'drills') effectiveSub = 'club';

  const counts: Record<ClubHubSubTab, number | undefined> = {
    club: opts.clubCount,
    team: opts.teamCount,
    drills: opts.drillsCount,
  };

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

  if (dropLabel) dropLabel.textContent = CLUB_HUB_LABELS[effectiveSub];
  if (dropCount) {
    const activeCount = counts[effectiveSub];
    if (typeof activeCount === 'number') {
      dropCount.style.display = '';
      dropCount.textContent = String(activeCount);
    } else {
      dropCount.style.display = 'none';
    }
  }
  if (clubDropCount) clubDropCount.textContent = String(opts.clubCount);
  if (teamDropCount) teamDropCount.textContent = String(opts.teamCount);
  if (drillsDropCount && typeof opts.drillsCount === 'number') {
    drillsDropCount.textContent = String(opts.drillsCount);
  }

  if (dropTrigger && dropMenu) {
    dropTrigger.onclick = e => {
      e.stopPropagation();
      setClubHubDropdownOpen(Boolean(dropMenu.hidden));
    };
  }

  const available = getAvailableClubHubTabs(canDrills);
  document
    .querySelectorAll<HTMLButtonElement>('#filmSubTabDropdownMenu [data-film-subtab-opt]')
    .forEach(optBtn => {
      const optKey = optBtn.getAttribute('data-film-subtab-opt') as ClubHubSubTab;
      const isVisible = optKey !== 'drills' || canDrills;
      optBtn.style.display = isVisible ? '' : 'none';
      optBtn.hidden = !isVisible;
      const isAct = isVisible && optKey === effectiveSub;
      optBtn.classList.toggle('active', isAct);
      optBtn.setAttribute('aria-selected', String(isAct));
      optBtn.onclick = () => {
        setClubHubDropdownOpen(false);
        if (!isVisible || effectiveSub === optKey) return;
        const prevIdx = available.indexOf(effectiveSub);
        const nextIdx = available.indexOf(optKey);
        const direction: 'next' | 'prev' = nextIdx >= prevIdx ? 'next' : 'prev';
        opts.onSelectSubTab(optKey);
        animateClubHubPane(optKey, direction);
      };
    });

  if (clubPane) clubPane.style.display = effectiveSub === 'club' ? 'block' : 'none';
  if (teamPane) teamPane.style.display = effectiveSub === 'team' ? 'block' : 'none';
  if (drillsPane) drillsPane.style.display = canDrills && effectiveSub === 'drills' ? 'block' : 'none';

  latestClubHubNav = { activeSub: effectiveSub, canDrills, onSelect: opts.onSelectSubTab };

  const videosSection = document.getElementById('tab-videos');
  if (videosSection) {
    bindHorizontalSwipeNav<ClubHubSubTab>({
      rootEl: videosSection,
      extraIgnoreSelector: CLUB_HUB_SWIPE_IGNORE_SELECTOR,
      isEnabled: () => Boolean(latestClubHubNav && videosSection.classList.contains('active')),
      getAvailable: () => getAvailableClubHubTabs(Boolean(latestClubHubNav?.canDrills)),
      getCurrent: () => (latestClubHubNav ? latestClubHubNav.activeSub : 'club'),
      onStep: (nextTab, direction) => {
        if (!latestClubHubNav) return;
        setClubHubDropdownOpen(false);
        latestClubHubNav.onSelect(nextTab);
        animateClubHubPane(nextTab, direction);
        window.scrollTo({ top: Math.min(window.scrollY, 100), behavior: 'smooth' });
      },
    });
  }
}
