import { escapeHtml } from '../../shared/utils/text.ts';
import type {
  OnboardingActionTarget,
  OnboardingPreviewTab,
  RoleOnboardingKey
} from './roleOnboardingTypes.ts';

export function resolveRoleOnboardingKey(rawRole: unknown): RoleOnboardingKey {
  const clean = String(rawRole || '').trim().toLowerCase();
  if (clean === 'head coach') return 'Head Coach';
  if (clean === 'assistant coach') return 'Assistant Coach';
  if (clean === 'team manager') return 'Team Manager';
  if (clean === 'club admin' || clean === 'director' || clean === 'developer') return 'Club Admin';
  if (clean === 'player') return 'Player';
  return 'Assistant Coach';
}

const SEEN_ROLE_INTROS_STORAGE_KEY = 'afc_seen_role_intros_v1';

export interface PlayerOnboardingProfileDefaults {
  name: string;
  dob: string;
  school: string;
  grade: string;
  preferredFoot: string;
  positions: string[];
  nextLevelFocus: string;
  firstGoal: string;
  alreadyCompleted?: boolean;
}

export interface RoleOnboardingModalContext {
  currentUser: { email?: string; displayName?: string } | null;
  effectiveRole: string;
  isBaseAdmin?: boolean;
  onPreviewPage?: (tab: OnboardingPreviewTab) => void;
  onNavigateTarget?: (target: OnboardingActionTarget) => void;
  getPlayerOnboardingDefaults?: () => PlayerOnboardingProfileDefaults | null;
  onSavePlayerOnboardingProfile?: (
    payload: Omit<PlayerOnboardingProfileDefaults, 'alreadyCompleted'>
  ) => Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string };
  showToast?: (msg: string) => void;
}

interface CompactTourStep {
  tab: OnboardingPreviewTab;
  label: string;
  title: string;
  body: string;
  targetSelectors: string[];
}

const COMPACT_STEPS_BY_ROLE: Record<RoleOnboardingKey, CompactTourStep[]> = {
  Player: [
    {
      tab: 'profile',
      label: 'Profile',
      title: 'Set up your profile',
      body: 'Add your photo, DOB, and school directly here, then tap Save Profile. Track Progress & Goals right below.',
      targetSelectors: ['#saveUserPersonalProfileBtn', '#userPersonalProfileSection']
    },
    {
      tab: 'calendar',
      label: 'Calendar',
      title: 'Schedule & session plans',
      body: 'Check training times, tap any session to preview the plan, and submit post-session reflections.',
      targetSelectors: ['#calendarNextUpBanner', '#calendarGrid']
    },
    {
      tab: 'videos',
      label: 'Film',
      title: 'Watch assigned clips',
      body: 'Open videos shared by your coach to review cues before practice.',
      targetSelectors: ['#videoLibraryGrid', '#videoSearchInput']
    },
    {
      tab: 'settings',
      label: 'Settings',
      title: 'Teams & preferences',
      body: 'Switch Light/Dark mode, check team access, or reopen this guide anytime.',
      targetSelectors: ['#settingsAppearanceAndAlertsRow', '#settingsAccessibleTeamsList']
    }
  ],
  'Head Coach': [
    {
      tab: 'profile',
      label: 'Profile',
      title: 'Complete your profile',
      body: 'Add your photo, DOB, and bio directly here, then save.',
      targetSelectors: ['#saveUserPersonalProfileBtn', '#userPersonalProfileSection']
    },
    {
      tab: 'calendar',
      label: 'Calendar',
      title: 'Schedule & sessions',
      body: 'Launch sessions, add recurring practices, or sync your calendar feed.',
      targetSelectors: ['#calendarNextUpBanner', '#calendarGrid']
    },
    {
      tab: 'builder',
      label: 'Builder',
      title: 'Build training plans',
      body: 'Search drills, organize blocks, take attendance, and save to Calendar.',
      targetSelectors: ['#openQuickNewSessionBtn', '.nav-tab[data-tab="builder"]']
    },
    {
      tab: 'gameday',
      label: 'Game Day',
      title: 'Lineups & live match clock',
      body: 'Set formations, track rotations and subs, and manage set-piece plans.',
      targetSelectors: ['.nav-tab[data-tab="gameday"]']
    },
    {
      tab: 'drills',
      label: 'Club Hub',
      title: 'Drills & video library',
      body: 'Filter drills and clips by category or tag and add them straight to sessions.',
      targetSelectors: ['.nav-tab[data-tab="drills"]']
    },
    {
      tab: 'roster',
      label: 'Roster',
      title: 'Evaluations & IDPs',
      body: 'Tap any player for 1–9 ratings, attendance load, and development goals.',
      targetSelectors: ['.nav-tab[data-tab="roster"]']
    },
    {
      tab: 'settings',
      label: 'Settings',
      title: 'Preferences & guide',
      body: 'Adjust theme, team codes, and alerts. Reopen this guide here anytime.',
      targetSelectors: ['#settingsAppearanceAndAlertsRow', '.nav-tab[data-tab="settings"]']
    }
  ],
  'Assistant Coach': [
    {
      tab: 'profile',
      label: 'Profile',
      title: 'Complete your profile',
      body: 'Add your photo, DOB, and bio directly here, then save.',
      targetSelectors: ['#saveUserPersonalProfileBtn', '#userPersonalProfileSection']
    },
    {
      tab: 'calendar',
      label: 'Calendar',
      title: 'Preview tonight’s session',
      body: 'Open any event on the calendar to review stations and timing.',
      targetSelectors: ['#calendarNextUpBanner', '#calendarGrid']
    },
    {
      tab: 'builder',
      label: 'Builder',
      title: 'Stations & attendance',
      body: 'Follow drill cues and mark arrivals or trial players on the sideline.',
      targetSelectors: ['.nav-tab[data-tab="builder"]']
    },
    {
      tab: 'gameday',
      label: 'Game Day',
      title: 'Subs & match notes',
      body: 'Track formations, bench rotations, and halftime observations.',
      targetSelectors: ['.nav-tab[data-tab="gameday"]']
    },
    {
      tab: 'drills',
      label: 'Club Hub',
      title: 'Drills & film',
      body: 'Browse club drills and clips to reinforce coaching cues.',
      targetSelectors: ['.nav-tab[data-tab="drills"]']
    },
    {
      tab: 'roster',
      label: 'Roster',
      title: 'Player feedback',
      body: 'Open any player card to review notes, ratings, and workload.',
      targetSelectors: ['.nav-tab[data-tab="roster"]']
    },
    {
      tab: 'settings',
      label: 'Settings',
      title: 'Preferences & guide',
      body: 'Manage theme and notifications. Reopen this guide here anytime.',
      targetSelectors: ['#settingsAppearanceAndAlertsRow', '.nav-tab[data-tab="settings"]']
    }
  ],
  'Team Manager': [
    {
      tab: 'profile',
      label: 'Profile',
      title: 'Complete your profile',
      body: 'Add your photo and contact details directly here, then save.',
      targetSelectors: ['#saveUserPersonalProfileBtn', '#userPersonalProfileSection']
    },
    {
      tab: 'calendar',
      label: 'Calendar',
      title: 'Schedule & feed sync',
      body: 'Manage practice times, fixtures, and imported calendars.',
      targetSelectors: ['#calendarNextUpBanner', '#calendarGrid']
    },
    {
      tab: 'builder',
      label: 'Attendance',
      title: 'Track arrivals & notes',
      body: 'Record attendance, excused absences, and trial player details.',
      targetSelectors: ['.nav-tab[data-tab="builder"]']
    },
    {
      tab: 'gameday',
      label: 'Game Day',
      title: 'Matchday logistics',
      body: 'Check availability pools, jersey numbers, and lineup readiness.',
      targetSelectors: ['.nav-tab[data-tab="gameday"]']
    },
    {
      tab: 'settings',
      label: 'Settings',
      title: 'Preferences & guide',
      body: 'Set theme and alerts. Reopen this guide here anytime.',
      targetSelectors: ['#settingsAppearanceAndAlertsRow', '.nav-tab[data-tab="settings"]']
    }
  ],
  'Club Admin': [
    {
      tab: 'profile',
      label: 'Profile',
      title: 'Complete your profile',
      body: 'Add your photo and details directly here, then save.',
      targetSelectors: ['#saveUserPersonalProfileBtn', '#userPersonalProfileSection']
    },
    {
      tab: 'calendar',
      label: 'Calendar',
      title: 'Club-wide schedule',
      body: 'Oversee every team’s calendar, recurring slots, and imported links.',
      targetSelectors: ['#calendarNextUpBanner', '#calendarGrid']
    },
    {
      tab: 'builder',
      label: 'Builder',
      title: 'Session oversight',
      body: 'Build or review training plans, search drills, and verify attendance.',
      targetSelectors: ['.nav-tab[data-tab="builder"]']
    },
    {
      tab: 'gameday',
      label: 'Game Day',
      title: 'Matchday tools',
      body: 'Review team formations, rotation tracking, and set-piece plans.',
      targetSelectors: ['.nav-tab[data-tab="gameday"]']
    },
    {
      tab: 'drills',
      label: 'Club Hub',
      title: 'Curriculum & film',
      body: 'Manage shared drills, bulk imports, and assigned video clips.',
      targetSelectors: ['.nav-tab[data-tab="drills"]']
    },
    {
      tab: 'roster',
      label: 'Roster',
      title: 'Rubric & player preview',
      body: 'Review 1–9 evaluations, archive seasons, or preview as any player.',
      targetSelectors: ['.nav-tab[data-tab="roster"]']
    },
    {
      tab: 'settings',
      label: 'Settings',
      title: 'Invites, branding & backups',
      body: 'Manage team codes, role invites, role preview, and club backups.',
      targetSelectors: ['#settingsAppearanceAndAlertsRow', '.nav-tab[data-tab="settings"]']
    }
  ]
};

const ROLE_ORDER: RoleOnboardingKey[] = [
  'Head Coach',
  'Assistant Coach',
  'Team Manager',
  'Club Admin',
  'Player'
];

let activeModalRoleKey: RoleOnboardingKey = 'Head Coach';
let activeStageIndex = 0;
let isMinimized = false;
let lastOnboardingContext: RoleOnboardingModalContext | null = null;
let listenersBound = false;

function readSeenRoleMap(): Record<string, number> {
  try {
    const parsed = JSON.parse(localStorage.getItem(SEEN_ROLE_INTROS_STORAGE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function markRoleOnboardingSeen(email: string, roleKey: RoleOnboardingKey): void {
  const cleanEmail = String(email || 'guest').trim().toLowerCase() || 'guest';
  const map = readSeenRoleMap();
  map[`${cleanEmail}::${roleKey}`] = Date.now();
  try {
    localStorage.setItem(SEEN_ROLE_INTROS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

export function hasSeenRoleOnboarding(email: string, roleKey: RoleOnboardingKey): boolean {
  const cleanEmail = String(email || 'guest').trim().toLowerCase() || 'guest';
  const map = readSeenRoleMap();
  return Boolean(map[`${cleanEmail}::${roleKey}`]);
}

function clearTargetHighlight(): void {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('.afc-tour-target-highlight, .nav-tab.tour-spotlight-tab').forEach(el => {
    el.classList.remove('afc-tour-target-highlight', 'tour-spotlight-tab');
  });
}

function highlightStepTab(tabKey: OnboardingPreviewTab): void {
  clearTargetHighlight();
  if (typeof document === 'undefined') return;
  const navTabEl = document.querySelector(`.nav-tab[data-tab="${tabKey}"]`) as HTMLElement | null;
  if (navTabEl && navTabEl.style.display !== 'none') {
    navTabEl.classList.add('tour-spotlight-tab');
  }
}

function getStepsForRole(roleKey: RoleOnboardingKey): CompactTourStep[] {
  return COMPACT_STEPS_BY_ROLE[roleKey] || COMPACT_STEPS_BY_ROLE['Assistant Coach'];
}

export function closeRoleOnboardingModal(): void {
  clearTargetHighlight();
  isMinimized = false;
  const modal = document.getElementById('roleOnboardingModal');
  if (modal) modal.classList.remove('open', 'is-minimized');
}

function bindTourListeners(): void {
  if (listenersBound || typeof document === 'undefined') return;
  listenersBound = true;
  document.addEventListener('keydown', e => {
    const modal = document.getElementById('roleOnboardingModal');
    if (!modal || !modal.classList.contains('open') || isMinimized || !lastOnboardingContext) return;
    const tag = String((e.target as HTMLElement | null)?.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepTourStage(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepTourStage(-1);
    }
  });
}

function stepTourStage(delta: number): void {
  if (!lastOnboardingContext) return;
  const steps = getStepsForRole(activeModalRoleKey);
  const nextIdx = activeStageIndex + delta;
  if (nextIdx >= 0 && nextIdx < steps.length) {
    activeStageIndex = nextIdx;
    renderRoleOnboardingCard(lastOnboardingContext, true);
  }
}

function applyMinimizedState(): void {
  const modal = document.getElementById('roleOnboardingModal');
  const pop = document.getElementById('roleOnboardingPopover');
  const miniBtn = document.getElementById('roleOnboardingMinimizedBtn');
  if (modal) modal.classList.toggle('is-minimized', isMinimized);
  if (pop) pop.style.display = isMinimized ? 'none' : 'flex';
  if (miniBtn) miniBtn.style.display = isMinimized ? 'inline-flex' : 'none';
}

function renderRoleOnboardingCard(ctx: RoleOnboardingModalContext, syncTab: boolean): void {
  const modal = document.getElementById('roleOnboardingModal');
  const stepBadgeEl = document.getElementById('roleIntroStepBadge');
  const miniLabelEl = document.getElementById('roleIntroMiniLabel');
  const progressFill = document.getElementById('roleIntroProgressFill');
  const roleSelectEl = document.getElementById('roleIntroRoleSelect') as HTMLSelectElement | null;
  const bodyEl = document.getElementById('roleIntroModalBody');
  const prevBtn = document.getElementById('roleIntroPrevBtn') as HTMLButtonElement | null;
  const nextBtn = document.getElementById('roleIntroNextBtn') as HTMLButtonElement | null;
  const skipBtn = document.getElementById('roleIntroAcknowledgeBtn') as HTMLButtonElement | null;
  const minBtn = document.getElementById('minimizeRoleOnboardingBtn') as HTMLButtonElement | null;
  const miniPillBtn = document.getElementById('roleOnboardingMinimizedBtn') as HTMLButtonElement | null;
  const closeBtn = document.getElementById('closeRoleOnboardingModalBtn') as HTMLButtonElement | null;
  if (!modal || !bodyEl) return;

  const userKey = resolveRoleOnboardingKey(ctx.effectiveRole);
  const canSwitch = Boolean(ctx.isBaseAdmin || userKey !== 'Player');
  if (!canSwitch) activeModalRoleKey = 'Player';

  const steps = getStepsForRole(activeModalRoleKey);
  activeStageIndex = Math.max(0, Math.min(activeStageIndex, steps.length - 1));
  const step = steps[activeStageIndex];
  const isFirst = activeStageIndex === 0;
  const isLast = activeStageIndex >= steps.length - 1;
  const userEmail = String((ctx.currentUser && ctx.currentUser.email) || '');

  if (stepBadgeEl) stepBadgeEl.textContent = `${step.label} · ${activeStageIndex + 1} / ${steps.length}`;
  if (miniLabelEl) miniLabelEl.textContent = `Guide · ${activeStageIndex + 1}/${steps.length}`;
  if (progressFill) progressFill.style.width = `${Math.round(((activeStageIndex + 1) / steps.length) * 100)}%`;

  if (roleSelectEl) {
    if (canSwitch) {
      roleSelectEl.style.display = 'inline-block';
      roleSelectEl.innerHTML = ROLE_ORDER.map(rk =>
        `<option value="${escapeHtml(rk)}"${rk === activeModalRoleKey ? ' selected' : ''}>${escapeHtml(rk)}</option>`
      ).join('');
      roleSelectEl.onchange = () => {
        activeModalRoleKey = resolveRoleOnboardingKey(roleSelectEl.value || 'Head Coach');
        activeStageIndex = 0;
        renderRoleOnboardingCard(ctx, true);
      };
    } else {
      roleSelectEl.style.display = 'none';
    }
  }

  if (syncTab && typeof ctx.onPreviewPage === 'function') {
    ctx.onPreviewPage(step.tab);
  }
  highlightStepTab(step.tab);

  bodyEl.innerHTML =
    `<h3 class="afc-tour-title">${escapeHtml(step.title)}</h3>` +
    `<p class="afc-tour-desc">${escapeHtml(step.body)}</p>`;

  if (prevBtn) {
    prevBtn.style.visibility = isFirst ? 'hidden' : 'visible';
    prevBtn.disabled = isFirst;
    prevBtn.onclick = () => stepTourStage(-1);
  }
  if (nextBtn) {
    nextBtn.textContent = isLast ? 'Done' : 'Next';
    nextBtn.onclick = () => {
      if (!isLast) {
        stepTourStage(1);
        return;
      }
      markRoleOnboardingSeen(userEmail, activeModalRoleKey);
      closeRoleOnboardingModal();
    };
  }
  if (skipBtn) {
    skipBtn.textContent = hasSeenRoleOnboarding(userEmail, activeModalRoleKey) ? 'Close' : 'Skip';
    skipBtn.onclick = () => {
      markRoleOnboardingSeen(userEmail, activeModalRoleKey);
      closeRoleOnboardingModal();
    };
  }
  if (minBtn) {
    minBtn.onclick = () => {
      isMinimized = true;
      applyMinimizedState();
    };
  }
  if (miniPillBtn) {
    miniPillBtn.onclick = () => {
      isMinimized = false;
      applyMinimizedState();
    };
  }
  if (closeBtn) {
    closeBtn.onclick = () => {
      markRoleOnboardingSeen(userEmail, activeModalRoleKey);
      closeRoleOnboardingModal();
    };
  }
  applyMinimizedState();
}

export function openRoleOnboardingModal(
  ctx: RoleOnboardingModalContext,
  options?: { initialRole?: string; initialStageIndex?: number }
): void {
  bindTourListeners();
  lastOnboardingContext = ctx;
  const userKey = resolveRoleOnboardingKey(ctx.effectiveRole);
  const canSwitch = Boolean(ctx.isBaseAdmin || userKey !== 'Player');
  activeModalRoleKey = canSwitch
    ? resolveRoleOnboardingKey(options?.initialRole || ctx.effectiveRole)
    : 'Player';
  activeStageIndex = typeof options?.initialStageIndex === 'number' ? options.initialStageIndex : 0;
  isMinimized = false;

  const modal = document.getElementById('roleOnboardingModal');
  if (modal) modal.classList.add('open');
  renderRoleOnboardingCard(ctx, true);
}

export function maybePromptRoleOnboardingOnEnter(ctx: RoleOnboardingModalContext): void {
  const email = String((ctx.currentUser && ctx.currentUser.email) || '').trim().toLowerCase();
  if (!email) return;
  const roleKey = resolveRoleOnboardingKey(ctx.effectiveRole);
  if (hasSeenRoleOnboarding(email, roleKey)) return;
  markRoleOnboardingSeen(email, roleKey);
  setTimeout(() => {
    openRoleOnboardingModal(ctx, { initialRole: roleKey, initialStageIndex: 0 });
  }, 180);
}
