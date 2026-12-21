import { escapeHtml } from '../../shared/utils/text.ts';
import { bindHorizontalSwipeNav, triggerPaneSlideAnimation } from '../../shared/utils/swipeNav.ts';
import { renderRichTextDisplayHtml } from '../session-builder/bulletEditor.ts';

export type ProfileProgressSubTab = 'profile' | 'progress' | 'feedback' | 'reflections';

const PROFILE_SUBTAB_STORAGE_KEY = 'afc_last_profile_subtab';
const PROFILE_SUBTAB_ORDER: ProfileProgressSubTab[] = ['profile', 'progress', 'feedback', 'reflections'];

let activeProfileSubTab: ProfileProgressSubTab = readInitialProfileSubTab();
let profileDropdownListenersBound = false;
let latestProfileNav: {
  activeSub: ProfileProgressSubTab;
  enabled: boolean;
  onSelect: (tab: ProfileProgressSubTab) => void;
} | null = null;

function readInitialProfileSubTab(): ProfileProgressSubTab {
  try {
    const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(PROFILE_SUBTAB_STORAGE_KEY) : '';
    if (raw === 'profile' || raw === 'progress' || raw === 'feedback' || raw === 'reflections') return raw;
  } catch {
    // ignore storage errors
  }
  return 'profile';
}

export function getActiveProfileSubTab(): ProfileProgressSubTab {
  return activeProfileSubTab;
}

export function setActiveProfileSubTab(tab: ProfileProgressSubTab): void {
  activeProfileSubTab = tab;
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(PROFILE_SUBTAB_STORAGE_KEY, tab);
    }
  } catch {
    // ignore storage errors
  }
}

function setProfileDropdownOpen(open: boolean): void {
  const trigger = document.getElementById('profileSubTabDropdownTrigger');
  const menu = document.getElementById('profileSubTabDropdownMenu');
  if (trigger) trigger.setAttribute('aria-expanded', String(open));
  if (menu) menu.hidden = !open;
}

function ensureProfileDropdownListeners(): void {
  if (profileDropdownListenersBound || typeof document === 'undefined') return;
  profileDropdownListenersBound = true;

  document.addEventListener('click', e => {
    const target = e.target as Node | null;
    const dropdown = document.getElementById('profileSubTabDropdown');
    if (dropdown && target && dropdown.contains(target)) return;
    setProfileDropdownOpen(false);
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') setProfileDropdownOpen(false);
  });
}

function animateProfilePane(tab: ProfileProgressSubTab, direction: 'next' | 'prev'): void {
  const paneId =
    tab === 'profile'
      ? 'profilePaneAccount'
      : tab === 'feedback'
        ? 'profilePaneFeedback'
        : tab === 'reflections'
          ? 'profilePaneReflections'
          : 'profilePaneProgress';
  triggerPaneSlideAnimation(document.getElementById(paneId), direction);
}

export function resetProfileNonPlayerPanes(): void {
  const tabsBar = document.getElementById('profileProgressSubTabs');
  const accountPane = document.getElementById('profilePaneAccount');
  const progressPane = document.getElementById('profilePaneProgress');
  const feedbackPane = document.getElementById('profilePaneFeedback');
  const reflectionsPane = document.getElementById('profilePaneReflections');
  if (tabsBar) tabsBar.style.display = 'none';
  if (accountPane) accountPane.style.display = 'block';
  if (progressPane) progressPane.style.display = 'none';
  if (feedbackPane) feedbackPane.style.display = 'none';
  if (reflectionsPane) reflectionsPane.style.display = 'none';
  if (latestProfileNav) latestProfileNav.enabled = false;
}

export function syncProfileSubTabsView(opts: {
  activeSubTab: ProfileProgressSubTab;
  isPlayerViewer: boolean;
  progressCount: number;
  feedbackCount: number;
  reflectionsCount: number;
  onSelectSubTab: (tab: ProfileProgressSubTab) => void;
}): void {
  ensureProfileDropdownListeners();
  const effectiveSub: ProfileProgressSubTab = opts.activeSubTab;
  const reflectionsLabel = opts.isPlayerViewer ? 'My Reflections' : 'Player Reflections';
  const labels: Record<ProfileProgressSubTab, string> = {
    profile: 'Profile',
    progress: 'Progress & Goals',
    feedback: 'Coaching Feedback',
    reflections: reflectionsLabel,
  };
  const counts: Record<ProfileProgressSubTab, number | null> = {
    profile: null,
    progress: opts.progressCount,
    feedback: opts.feedbackCount,
    reflections: opts.reflectionsCount,
  };

  const tabsBar = document.getElementById('profileProgressSubTabs');
  if (tabsBar) tabsBar.style.display = '';

  const accountBtn = document.getElementById('profileSubTabAccountBtn');
  const progressBtn = document.getElementById('profileSubTabProgressBtn');
  const feedbackBtn = document.getElementById('profileSubTabFeedbackBtn');
  const reflectionsBtn = document.getElementById('profileSubTabReflectionsBtn');
  const progressCountEl = document.getElementById('profileProgressSubtabCount');
  const feedbackCountEl = document.getElementById('profileFeedbackSubtabCount');
  const reflectionsCountEl = document.getElementById('profileReflectionsSubtabCount');
  const reflectionsBtnLabel = document.getElementById('profileReflectionsSubtabLabel');
  const reflectionsDropLabel = document.getElementById('profileReflectionsDropdownLabel');
  const reflectionsCardHeading = document.getElementById('profileReflectionsCardHeading');
  const feedbackCardBadge = document.getElementById('profileFeedbackCardCountBadge');
  const reflectionsCardBadge = document.getElementById('profileReflectionsCardCountBadge');

  if (progressCountEl) progressCountEl.textContent = String(opts.progressCount);
  if (feedbackCountEl) feedbackCountEl.textContent = String(opts.feedbackCount);
  if (reflectionsCountEl) reflectionsCountEl.textContent = String(opts.reflectionsCount);
  if (reflectionsBtnLabel) reflectionsBtnLabel.textContent = reflectionsLabel;
  if (reflectionsDropLabel) reflectionsDropLabel.textContent = reflectionsLabel;
  if (reflectionsCardHeading) reflectionsCardHeading.textContent = reflectionsLabel;
  if (feedbackCardBadge) feedbackCardBadge.textContent = String(opts.feedbackCount);
  if (reflectionsCardBadge) reflectionsCardBadge.textContent = String(opts.reflectionsCount);

  const wireTabBtn = (btn: HTMLElement | null, key: ProfileProgressSubTab) => {
    if (!btn) return;
    const isAct = effectiveSub === key;
    btn.classList.toggle('active', isAct);
    btn.setAttribute('aria-selected', String(isAct));
    btn.onclick = () => {
      if (effectiveSub !== key) opts.onSelectSubTab(key);
    };
  };
  wireTabBtn(accountBtn, 'profile');
  wireTabBtn(progressBtn, 'progress');
  wireTabBtn(feedbackBtn, 'feedback');
  wireTabBtn(reflectionsBtn, 'reflections');

  const dropTrigger = document.getElementById('profileSubTabDropdownTrigger');
  const dropMenu = document.getElementById('profileSubTabDropdownMenu');
  const dropLabel = document.getElementById('profileSubTabDropdownLabel');
  const dropCount = document.getElementById('profileSubTabDropdownCount');
  const progressDropCount = document.getElementById('profileProgressDropdownCount');
  const feedbackDropCount = document.getElementById('profileFeedbackDropdownCount');
  const reflectionsDropCount = document.getElementById('profileReflectionsDropdownCount');

  if (dropLabel) dropLabel.textContent = labels[effectiveSub];
  if (dropCount) {
    const val = counts[effectiveSub];
    if (val === null) {
      dropCount.style.display = 'none';
    } else {
      dropCount.style.display = '';
      dropCount.textContent = String(val);
    }
  }
  if (progressDropCount) progressDropCount.textContent = String(opts.progressCount);
  if (feedbackDropCount) feedbackDropCount.textContent = String(opts.feedbackCount);
  if (reflectionsDropCount) reflectionsDropCount.textContent = String(opts.reflectionsCount);

  if (dropTrigger && dropMenu) {
    dropTrigger.onclick = e => {
      e.stopPropagation();
      setProfileDropdownOpen(Boolean(dropMenu.hidden));
    };
  }
  document
    .querySelectorAll<HTMLButtonElement>('#profileSubTabDropdownMenu [data-profile-subtab-opt]')
    .forEach(optBtn => {
      const optKey = optBtn.getAttribute('data-profile-subtab-opt') as ProfileProgressSubTab;
      const isAct = optKey === effectiveSub;
      optBtn.classList.toggle('active', isAct);
      optBtn.setAttribute('aria-selected', String(isAct));
      optBtn.onclick = () => {
        setProfileDropdownOpen(false);
        if (effectiveSub !== optKey) opts.onSelectSubTab(optKey);
      };
    });

  const accountPane = document.getElementById('profilePaneAccount');
  const progressPane = document.getElementById('profilePaneProgress');
  const feedbackPane = document.getElementById('profilePaneFeedback');
  const reflectionsPane = document.getElementById('profilePaneReflections');
  if (accountPane) accountPane.style.display = effectiveSub === 'profile' ? 'block' : 'none';
  if (progressPane) progressPane.style.display = effectiveSub === 'progress' ? 'block' : 'none';
  if (feedbackPane) feedbackPane.style.display = effectiveSub === 'feedback' ? 'block' : 'none';
  if (reflectionsPane) reflectionsPane.style.display = effectiveSub === 'reflections' ? 'block' : 'none';

  latestProfileNav = { activeSub: effectiveSub, enabled: true, onSelect: opts.onSelectSubTab };

  const profileSection = document.getElementById('tab-profile');
  if (profileSection) {
    bindHorizontalSwipeNav<ProfileProgressSubTab>({
      rootEl: profileSection,
      isEnabled: () => Boolean(latestProfileNav && latestProfileNav.enabled),
      getAvailable: () => PROFILE_SUBTAB_ORDER,
      getCurrent: () => (latestProfileNav ? latestProfileNav.activeSub : 'profile'),
      onStep: (nextTab, direction) => {
        if (!latestProfileNav) return;
        latestProfileNav.onSelect(nextTab);
        animateProfilePane(nextTab, direction);
        window.scrollTo({ top: Math.min(window.scrollY, 100), behavior: 'smooth' });
      },
    });
  }
}

export function splitProfileFeedbackLogs(feedbackLogs: Array<Record<string, any>>): {
  coachFeedback: Array<Record<string, any>>;
  reflections: Array<Record<string, any>>;
} {
  const isReflection = (fb: Record<string, any>) =>
    String(fb?.category || '').trim().toLowerCase() === 'player reflection';
  return {
    coachFeedback: feedbackLogs.filter(fb => !isReflection(fb)),
    reflections: feedbackLogs.filter(isReflection),
  };
}

export function feedbackItemDomId(fb: Record<string, any> | null | undefined, fallbackIdx: number): string {
  const raw = String(fb?.id || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return raw ? 'pfLogItem_' + raw : 'pfLogItem_idx_' + fallbackIdx;
}

export function renderFeedbackPaneListHtml(
  items: Array<Record<string, any>>,
  emptyCopy: string
): string {
  if (items.length === 0) {
    return '<div class="profile-pane-empty">' + escapeHtml(emptyCopy) + '</div>';
  }
  return (
    '<div class="profile-pane-list">' +
    items
      .slice(0, 24)
      .map((fb, idx) => {
        const catBadge =
          fb.category === 'Player Reflection'
            ? 'badge-amber'
            : fb.category === 'Game Evaluation'
              ? 'badge-emerald'
              : 'badge-navy';
        const targetDomId = feedbackItemDomId(fb, idx);
        return (
          '<button type="button" class="profile-pane-item profile-pane-item-btn" data-fb-dom-id="' + escapeHtml(targetDomId) + '" data-fb-id="' + escapeHtml(String(fb.id || '')) + '">' +
            '<div class="profile-pane-item-meta">' +
              '<span class="badge ' + catBadge + '">' + escapeHtml(fb.category || 'Note') + '</span>' +
              '<span class="profile-pane-item-date">' +
                escapeHtml(fb.date || '') + ' • ' + escapeHtml(fb.author || 'Coach') +
              '</span>' +
              '<span class="profile-pane-item-open" aria-hidden="true">View &rarr;</span>' +
            '</div>' +
            '<div class="profile-pane-item-note">' + renderRichTextDisplayHtml(fb.note || '') + '</div>' +
          '</button>'
        );
      })
      .join('') +
    '</div>'
  );
}

export function renderSeasonGoalsCardHtml(
  goals: Array<{ id?: string; text: string; achieved?: boolean }>,
  canEditGoals: boolean
): string {
  return (
    '<div style="background:#ffffff;border:1px solid #cbd5e1;border-radius:11px;padding:12px;">' +
      '<div style="font-size:0.72rem;font-weight:900;text-transform:uppercase;color:#0A2647;margin-bottom:8px;">' +
        (canEditGoals ? 'My Season Development Goals' : 'Season Development Goals') +
        ' (' + goals.length + ')' +
      '</div>' +
      (canEditGoals
        ? '<div style="display:flex;gap:6px;margin-bottom:10px;">' +
            '<input type="text" id="plsInlineNewGoalInput" class="input" placeholder="Add a personal goal (e.g. Scan before receiving under pressure)" style="padding:6px 10px;font-size:0.8rem;" />' +
            '<button type="button" id="plsInlineAddGoalBtn" class="btn btn-primary btn-sm" style="white-space:nowrap;">+ Add Goal</button>' +
          '</div>'
        : '') +
      (goals.length === 0
        ? '<div style="font-size:0.78rem;color:#64748b;">' +
            (canEditGoals ? 'No personal goals set yet. Add 1–3 focus goals above.' : 'No individual goals assigned yet.') +
          '</div>'
        : '<div style="display:flex;flex-direction:column;gap:6px;">' +
          goals
            .map(
              (g, gIdx) =>
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:0.79rem;padding:6px 9px;border:1px solid ' +
                (g.achieved ? '#86efac' : '#e2e8f0') +
                ';border-radius:8px;background:' +
                (g.achieved ? '#ecfdf5' : '#f8fafc') +
                ';">' +
                  (canEditGoals
                    ? '<button type="button" class="pls-inline-toggle-goal-btn" data-gidx="' + gIdx + '" style="background:' +
                      (g.achieved ? '#059669' : '#eff6ff') + ';color:' + (g.achieved ? '#ffffff' : '#1e4e8c') +
                      ';border:1px solid ' + (g.achieved ? '#059669' : '#bfdbfe') +
                      ';border-radius:999px;padding:2px 9px;font-size:0.65rem;font-weight:800;cursor:pointer;white-space:nowrap;">' +
                        (g.achieved ? '&#10003; Achieved' : 'In Progress') +
                      '</button>'
                    : '<span class="badge ' + (g.achieved ? 'badge-emerald' : 'badge-navy') + '" style="font-size:0.62rem;">' +
                        (g.achieved ? 'Achieved' : 'In Progress') +
                      '</span>') +
                  '<span style="flex:1;font-weight:700;color:#0f172a;' +
                  (g.achieved ? 'text-decoration:line-through;opacity:0.75;' : '') + '">' + escapeHtml(g.text) + '</span>' +
                  (canEditGoals
                    ? '<button type="button" class="pls-inline-remove-goal-btn" data-gidx="' + gIdx + '" aria-label="Remove goal" style="background:none;border:none;color:#dc2626;font-weight:900;font-size:1rem;cursor:pointer;padding:0 4px;">&times;</button>'
                    : '') +
                '</div>'
            )
            .join('') +
          '</div>') +
    '</div>'
  );
}

