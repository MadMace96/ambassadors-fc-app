import { bindHorizontalSwipeNav, triggerPaneSlideAnimation } from '../../shared/utils/swipeNav.ts';
import { syncTopBarBottomCssVar } from '../session-builder/topBarContextUi.ts';

export type ProfilePageKey = 'profile' | 'reviews' | 'feedback' | 'veo';

export const PROFILE_PAGE_ORDER: ProfilePageKey[] = ['profile', 'reviews', 'feedback', 'veo'];

const PROFILE_PAGE_LABELS: Record<ProfilePageKey, string> = {
  profile: 'Player Profile',
  reviews: 'Reviews & Rubrics',
  feedback: 'Coaching Feedback',
  veo: 'Film'
};

const PROFILE_COUNT_BADGE_IDS: Partial<Record<ProfilePageKey, string>> = {
  reviews: 'playerProfileReviewsCountBadge',
  feedback: 'playerProfileFeedbackCountBadge',
  veo: 'playerProfileVeoCountBadge'
};

const PROFILE_SWIPE_IGNORE_SELECTOR =
  '.film-subtab-dropdown-menu, .eval-window-tabs, .profile-scheduled-att-btn, .bench-toggle-btn, .profile-preview-inline-btn, .rich-text-toolbar, [contenteditable="true"], .pos-multiselect-menu, .pos-multiselect-wrap, .veo-clip-card iframe, video';

let activeProfilePage: ProfilePageKey = 'profile';
let profilePagesBound = false;
let profilePageChangeHandler: ((page: ProfilePageKey) => void) | undefined;

export function normalizeProfilePageKey(raw?: string): ProfilePageKey {
  if (raw === 'reviews' || raw === 'feedback' || raw === 'veo') return raw;
  return 'profile';
}

export function getVisibleProfilePagesForRole(role?: string): ProfilePageKey[] {
  // All 4 pages remain viewable across roles; edit/composer controls inside each page enforce read-only state.
  void role;
  return [...PROFILE_PAGE_ORDER];
}

export function getActiveProfilePageKey(): ProfilePageKey {
  return activeProfilePage;
}

function readPageCountText(pageKey: ProfilePageKey): string {
  const badgeId = PROFILE_COUNT_BADGE_IDS[pageKey];
  if (!badgeId) return '';
  return (document.getElementById(badgeId)?.textContent || '').trim();
}

const PROFILE_TAB_COUNT_IDS: Partial<Record<ProfilePageKey, string>> = {
  reviews: 'playerProfileReviewsTabCount',
  feedback: 'playerProfileFeedbackTabCount',
  veo: 'playerProfileVeoTabCount'
};

export function syncProfileDropdownLabels(): void {
  if (typeof document === 'undefined') return;
  const labelEl = document.getElementById('profileSubtabDropdownLabel');
  const countEl = document.getElementById('profileSubtabDropdownCount');
  const activeCount = readPageCountText(activeProfilePage);

  if (labelEl) labelEl.textContent = PROFILE_PAGE_LABELS[activeProfilePage] || 'Player Profile';
  if (countEl) {
    countEl.textContent = activeCount;
    countEl.hidden = !activeCount;
  }

  document.querySelectorAll<HTMLElement>('#profileSubtabDropdownMenu [data-profile-dropdown-opt]').forEach(btn => {
    const key = normalizeProfilePageKey(btn.getAttribute('data-profile-dropdown-opt') || 'profile');
    const isMatch = key === activeProfilePage;
    btn.classList.toggle('active', isMatch);
    btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
  });

  document.querySelectorAll<HTMLElement>('#profileDesktopPagesTabs [data-profile-tab-opt]').forEach(btn => {
    const key = normalizeProfilePageKey(btn.getAttribute('data-profile-tab-opt') || 'profile');
    const isMatch = key === activeProfilePage;
    btn.classList.toggle('active', isMatch);
    btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
  });

  (Object.keys(PROFILE_TAB_COUNT_IDS) as ProfilePageKey[]).forEach(key => {
    const targetId = PROFILE_TAB_COUNT_IDS[key];
    if (!targetId) return;
    const targetEl = document.getElementById(targetId);
    if (!targetEl) return;
    const text = readPageCountText(key);
    targetEl.textContent = text;
    targetEl.hidden = !text;
  });
}

export function closeProfilePagesDropdown(): void {
  if (typeof document === 'undefined') return;
  const trigger = document.getElementById('profileSubtabDropdownBtn');
  const menu = document.getElementById('profileSubtabDropdownMenu') as HTMLElement | null;
  if (menu) menu.hidden = true;
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
}

export function setActiveProfilePage(
  rawPageKey?: string,
  opts?: { direction?: 'next' | 'prev'; scrollTop?: boolean; onChange?: (page: ProfilePageKey) => void }
): ProfilePageKey {
  const pageKey = normalizeProfilePageKey(rawPageKey);
  activeProfilePage = pageKey;

  if (typeof document === 'undefined') return pageKey;
  const modal = document.getElementById('playerAttendanceModal');
  if (modal) modal.setAttribute('data-active-profile-page', pageKey);

  let activePanel: HTMLElement | null = null;
  document.querySelectorAll<HTMLElement>('#playerAttendanceModal .profile-page-panel[data-profile-page]').forEach(panel => {
    const isMatch = panel.getAttribute('data-profile-page') === pageKey;
    panel.classList.toggle('is-active', isMatch);
    if (isMatch) activePanel = panel;
  });

  if (opts?.direction && activePanel) {
    triggerPaneSlideAnimation(activePanel, opts.direction);
  }

  syncProfileDropdownLabels();
  closeProfilePagesDropdown();
  syncTopBarBottomCssVar();

  if (opts?.scrollTop) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  opts?.onChange?.(pageKey);
  return pageKey;
}

export function bindProfilePagesDropdownAndSwipe(onChange?: (page: ProfilePageKey) => void): void {
  profilePageChangeHandler = onChange;
  if (typeof document === 'undefined' || profilePagesBound) return;
  profilePagesBound = true;

  const trigger = document.getElementById('profileSubtabDropdownBtn');
  const menu = document.getElementById('profileSubtabDropdownMenu') as HTMLElement | null;
  const wrap = document.getElementById('profileSubtabDropdown');

  if (trigger && menu) {
    trigger.addEventListener('click', e => {
      e.stopPropagation();
      const willOpen = Boolean(menu.hidden);
      menu.hidden = !willOpen;
      trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
  }

  document.querySelectorAll<HTMLElement>('#profileSubtabDropdownMenu [data-profile-dropdown-opt]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const key = normalizeProfilePageKey(btn.getAttribute('data-profile-dropdown-opt') || 'profile');
      const prevIdx = PROFILE_PAGE_ORDER.indexOf(activeProfilePage);
      const nextIdx = PROFILE_PAGE_ORDER.indexOf(key);
      const direction = nextIdx === prevIdx ? undefined : nextIdx > prevIdx ? 'next' : 'prev';
      setActiveProfilePage(key, { direction, scrollTop: true, onChange: profilePageChangeHandler });
    });
  });

  document.querySelectorAll<HTMLElement>('#profileDesktopPagesTabs [data-profile-tab-opt]').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const key = normalizeProfilePageKey(btn.getAttribute('data-profile-tab-opt') || 'profile');
      const prevIdx = PROFILE_PAGE_ORDER.indexOf(activeProfilePage);
      const nextIdx = PROFILE_PAGE_ORDER.indexOf(key);
      const direction = nextIdx === prevIdx ? undefined : nextIdx > prevIdx ? 'next' : 'prev';
      setActiveProfilePage(key, { direction, scrollTop: true, onChange: profilePageChangeHandler });
    });
  });

  document.addEventListener('click', e => {
    if (!menu || menu.hidden) return;
    const target = e.target as HTMLElement | null;
    if (!wrap || !target || !wrap.contains(target)) {
      closeProfilePagesDropdown();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu && !menu.hidden) {
      e.stopImmediatePropagation();
      closeProfilePagesDropdown();
    }
  });

  const modal = document.getElementById('playerAttendanceModal');
  if (modal) {
    bindHorizontalSwipeNav<ProfilePageKey>({
      rootEl: modal,
      getAvailable: () => PROFILE_PAGE_ORDER,
      getCurrent: () => activeProfilePage,
      extraIgnoreSelector: PROFILE_SWIPE_IGNORE_SELECTOR,
      isEnabled: () => modal.classList.contains('open') && modal.classList.contains('active'),
      onStep: (nextPage, direction) => {
        setActiveProfilePage(nextPage, { direction, scrollTop: false, onChange: profilePageChangeHandler });
        window.scrollTo({ top: Math.min(window.scrollY, 120), behavior: 'smooth' });
      }
    });
  }

  syncProfileDropdownLabels();
}
