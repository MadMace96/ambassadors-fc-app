const GD_BANNER_COLLAPSED_STORAGE_KEY = 'afc_gd_banner_collapsed_v1';

export function isGameDayReadOnly(): boolean {
  return typeof document !== 'undefined' && Boolean(document.body?.classList.contains('team-manager-gameday-readonly'));
}

function formatMatchDateShort(iso: string): string {
  const clean = (iso || '').trim();
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return clean;
  return match[2] + '/' + match[3] + '/' + match[1];
}

export function syncGamedayBannerSummary(): void {
  if (typeof document === 'undefined') return;
  const summaryEl = document.getElementById('gdBannerCollapsedSummary');
  if (!summaryEl) return;

  const teamSel = document.getElementById('gameTeamSelect') as HTMLSelectElement | null;
  const oppInput = document.getElementById('gameOpponentInput') as HTMLInputElement | null;
  const dateInput = document.getElementById('gameDateInput') as HTMLInputElement | null;
  const timeInput = document.getElementById('gameTimeInput') as HTMLInputElement | null;
  const locInput = document.getElementById('gameLocationInput') as HTMLInputElement | null;

  const selectedOptText =
    teamSel && teamSel.selectedIndex >= 0 ? teamSel.options[teamSel.selectedIndex]?.textContent || '' : '';
  const teamLabel = (selectedOptText || teamSel?.value || '').trim();
  const opponent = (oppInput?.value || '').trim();
  const matchDate = formatMatchDateShort(dateInput?.value || '');
  const kickoff = (timeInput?.value || '').trim();
  const fieldLoc = (locInput?.value || '').trim();

  const parts = [
    teamLabel,
    opponent ? 'vs ' + opponent : '',
    matchDate,
    kickoff,
    fieldLoc
  ].filter(Boolean);

  const text = parts.join(' • ') || 'Tap to edit team, opponent, date, time & field';
  summaryEl.textContent = text;
  summaryEl.setAttribute('title', text);
}

export function setGamedayBannerCollapsed(collapsed: boolean, persist = true): void {
  if (typeof document === 'undefined') return;
  const banner = document.getElementById('gdMatchInfoBanner');
  const toggleBtn = document.getElementById('gdBannerToggleBtn');
  if (!banner) return;

  banner.classList.toggle('is-collapsed', collapsed);
  if (toggleBtn) {
    const label = collapsed ? 'Show match details' : 'Hide match details';
    toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    toggleBtn.setAttribute('aria-label', label);
    toggleBtn.setAttribute('title', label);
  }
  syncGamedayBannerSummary();

  if (persist) {
    try {
      localStorage.setItem(GD_BANNER_COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }
}

let bannerListenersBound = false;

export function initGamedayBannerUi(): void {
  if (typeof document === 'undefined') return;

  let initialCollapsed = false;
  try {
    initialCollapsed = localStorage.getItem(GD_BANNER_COLLAPSED_STORAGE_KEY) === '1';
  } catch {
    initialCollapsed = false;
  }
  setGamedayBannerCollapsed(initialCollapsed, false);

  if (bannerListenersBound) return;
  bannerListenersBound = true;

  const toggleBtn = document.getElementById('gdBannerToggleBtn');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      const banner = document.getElementById('gdMatchInfoBanner');
      const nextCollapsed = !banner?.classList.contains('is-collapsed');
      setGamedayBannerCollapsed(nextCollapsed, true);
    });
  }

  const summaryEl = document.getElementById('gdBannerCollapsedSummary');
  if (summaryEl) {
    summaryEl.addEventListener('click', () => {
      const banner = document.getElementById('gdMatchInfoBanner');
      if (banner?.classList.contains('is-collapsed')) {
        setGamedayBannerCollapsed(false, true);
      }
    });
  }

  ['gameTeamSelect', 'gameOpponentInput', 'gameDateInput', 'gameTimeInput', 'gameLocationInput'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', syncGamedayBannerSummary);
    el.addEventListener('change', syncGamedayBannerSummary);
  });
}

export function syncGamedayBottomSaveBar(isActiveGameday: boolean, hasUnsavedChanges: boolean): void {
  if (typeof document === 'undefined') return;
  const saveBtn = document.getElementById('saveGameBtn');

  if (isActiveGameday) {
    syncGamedayBannerSummary();
  }
  if (saveBtn) {
    saveBtn.classList.toggle('is-dirty', isActiveGameday && hasUnsavedChanges);
    saveBtn.innerHTML =
      hasUnsavedChanges
        ? '&#10003; Save Game <span class="gd-banner-unsaved-tag">(Unsaved)</span>'
        : '&#10003; Save Game';
  }
}

const GD_BENCH_COLLAPSED_STORAGE_KEY = 'afc_gd_bench_collapsed_v1';

export function isGamedayBenchCollapsed(): boolean {
  try {
    return localStorage.getItem(GD_BENCH_COLLAPSED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setGamedayBenchCollapsed(collapsed: boolean, persist = true): void {
  if (typeof document === 'undefined') return;
  const dock = document.querySelector<HTMLElement>('#gameBenchContainer .bench-dock');
  const toggleBtn = document.getElementById('gdBenchToggleBtn');
  if (dock) {
    dock.classList.toggle('is-collapsed', collapsed);
  }
  if (toggleBtn) {
    const label = collapsed ? 'Show bench players' : 'Hide bench players';
    toggleBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    toggleBtn.setAttribute('aria-label', label);
    toggleBtn.setAttribute('title', label);
  }
  if (persist) {
    try {
      localStorage.setItem(GD_BENCH_COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
    } catch {
      // ignore storage errors
    }
  }
}

