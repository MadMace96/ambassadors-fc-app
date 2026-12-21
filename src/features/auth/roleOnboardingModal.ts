import { escapeHtml, normalizeSchoolName, validateAndFormatDob } from '../../shared/utils/text.ts';
import { mountPositionMultiSelectDropdown } from '../roster/positionMultiSelect.ts';
import type {
  OnboardingActionTarget,
  OnboardingPreviewTab,
  RoleOnboardingKey
} from './roleOnboardingTypes.ts';

type LoadedGuideModule = typeof import('./roleOnboardingData.ts');
let loadedGuideModule: LoadedGuideModule | null = null;
let guideLoadPromise: Promise<LoadedGuideModule> | null = null;

export function resolveRoleOnboardingKey(rawRole: unknown): RoleOnboardingKey {
  const clean = String(rawRole || '').trim().toLowerCase();
  if (clean === 'head coach') return 'Head Coach';
  if (clean === 'assistant coach') return 'Assistant Coach';
  if (clean === 'team manager') return 'Team Manager';
  if (clean === 'club admin' || clean === 'director' || clean === 'developer') return 'Club Admin';
  if (clean === 'player') return 'Player';
  return 'Assistant Coach';
}

async function ensureRoleOnboardingDataLoaded(): Promise<LoadedGuideModule> {
  if (loadedGuideModule) return loadedGuideModule;
  if (!guideLoadPromise) {
    guideLoadPromise = import('./roleOnboardingData.ts').then(mod => {
      loadedGuideModule = mod;
      return mod;
    });
  }
  return guideLoadPromise;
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

let activeModalRoleKey: RoleOnboardingKey = 'Head Coach';
let activeStageIndex = 0;
let detailsExpanded = false;
let lastOnboardingContext: RoleOnboardingModalContext | null = null;
let listenersBound = false;
let currentHighlightedEl: HTMLElement | null = null;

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
  if (currentHighlightedEl) {
    currentHighlightedEl.classList.remove('afc-tour-target-highlight');
    currentHighlightedEl = null;
  }
  if (typeof document !== 'undefined') {
    document.querySelectorAll('.afc-tour-target-highlight, .nav-tab.tour-spotlight-tab').forEach(el => {
      el.classList.remove('afc-tour-target-highlight', 'tour-spotlight-tab');
    });
  }
}

function findVisibleTarget(selectors: string[]): HTMLElement | null {
  if (typeof document === 'undefined' || !Array.isArray(selectors)) return null;
  for (const sel of selectors) {
    try {
      let el = document.querySelector(sel) as HTMLElement | null;
      if (!el) continue;
      if (el.dataset.richEnhanced === 'true' && el.nextElementSibling?.classList.contains('rich-textarea-host')) {
        el = el.nextElementSibling as HTMLElement;
      }
      const closedDetails = el.closest('details:not([open])') as HTMLDetailsElement | null;
      if (closedDetails && window.getComputedStyle(closedDetails).display !== 'none') closedDetails.open = true;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) return el;
    } catch {
      // ignore invalid selector
    }
  }
  return null;
}

function focusAndHighlightStageTarget(tabKey: OnboardingPreviewTab, selectors: string[]): void {
  clearTargetHighlight();
  if (typeof document === 'undefined') return;

  const navTabEl = document.querySelector(`.nav-tab[data-tab="${tabKey}"]`) as HTMLElement | null;
  if (navTabEl && navTabEl.style.display !== 'none') {
    navTabEl.classList.add('tour-spotlight-tab');
  }

  const fallbackNav =
    tabKey === 'builder'
      ? '#openQuickNewSessionBtn, .nav-tab[data-tab="calendar"]'
      : `.nav-tab[data-tab="${tabKey}"]`;
  const resolved = findVisibleTarget([...selectors, fallbackNav]);
  if (!resolved) return;

  currentHighlightedEl = resolved;
  resolved.classList.add('afc-tour-target-highlight');
  const rect = resolved.getBoundingClientRect();
  const dockHeight = document.getElementById('roleOnboardingPopover')?.getBoundingClientRect().height || 168;
  const safeBottom = window.innerHeight - dockHeight - 24;
  if (rect.top < 64 || rect.bottom > safeBottom) {
    resolved.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  }
}

export function closeRoleOnboardingModal(): void {
  clearTargetHighlight();
  document.getElementById('roleOnboardingModal')?.classList.remove('open');
  const dock = document.getElementById('roleOnboardingPopover');
  const miniBtn = document.getElementById('roleOnboardingMinimizedBtn');
  if (dock) dock.style.display = '';
  if (miniBtn) miniBtn.style.display = 'none';
}

function bindTourListeners(): void {
  if (listenersBound || typeof document === 'undefined') return;
  listenersBound = true;

  document.addEventListener('keydown', e => {
    const modal = document.getElementById('roleOnboardingModal');
    if (!modal || !modal.classList.contains('open') || !lastOnboardingContext) return;
    const tag = String((e.target as HTMLElement | null)?.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepTourStage(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepTourStage(-1);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      markRoleOnboardingSeen(String(lastOnboardingContext?.currentUser?.email || ''), activeModalRoleKey);
      closeRoleOnboardingModal();
    }
  });
}

function stepTourStage(delta: number): void {
  if (!lastOnboardingContext || !loadedGuideModule) return;
  const { ROLE_ONBOARDING_GUIDES, getRoleOnboardingGuide } = loadedGuideModule;
  const guide = ROLE_ONBOARDING_GUIDES[activeModalRoleKey] || getRoleOnboardingGuide(lastOnboardingContext.effectiveRole);
  const stages = guide.stages || [];
  if (!stages.length) return;
  const nextIdx = activeStageIndex + delta;
  if (nextIdx >= 0 && nextIdx < stages.length) {
    activeStageIndex = nextIdx;
    detailsExpanded = false;
    renderRoleOnboardingDock(lastOnboardingContext, true, loadedGuideModule);
  }
}

function renderRoleOnboardingDock(
  ctx: RoleOnboardingModalContext,
  syncBackgroundTab: boolean,
  guideMod: LoadedGuideModule
): void {
  const { ROLE_ONBOARDING_GUIDES, ROLE_ONBOARDING_ORDER, RUBRIC_TIER_LEGEND, getRoleOnboardingGuide } = guideMod;
  const modal = document.getElementById('roleOnboardingModal');
  const dockEl = document.getElementById('roleOnboardingPopover');
  const sectionSelectEl = document.getElementById('roleIntroSectionSelect') as HTMLSelectElement | null;
  const stepBadgeEl = document.getElementById('roleIntroStepBadge');
  const miniLabelEl = document.getElementById('roleIntroMiniLabel');
  const progressFillEl = document.getElementById('roleIntroProgressFill');
  const roleSelectEl = document.getElementById('roleIntroRoleSelect') as HTMLSelectElement | null;
  const detailsBtn = document.getElementById('roleIntroDetailsBtn') as HTMLButtonElement | null;
  const bodyEl = document.getElementById('roleIntroModalBody');
  const prevBtn = document.getElementById('roleIntroPrevBtn') as HTMLButtonElement | null;
  const nextBtn = document.getElementById('roleIntroNextBtn') as HTMLButtonElement | null;
  const jumpPageBtn = document.getElementById('roleIntroJumpPageBtn') as HTMLButtonElement | null;
  const acknowledgeBtn = document.getElementById('roleIntroAcknowledgeBtn') as HTMLButtonElement | null;
  if (!modal || !bodyEl) return;

  const userEffectiveKey = resolveRoleOnboardingKey(ctx.effectiveRole);
  const canSwitchAllRoles = Boolean(ctx.isBaseAdmin || userEffectiveKey !== 'Player');
  if (!canSwitchAllRoles) activeModalRoleKey = 'Player';

  const guide = ROLE_ONBOARDING_GUIDES[activeModalRoleKey] || getRoleOnboardingGuide(ctx.effectiveRole);
  const stages = guide.stages || [];
  if (activeStageIndex < 0) activeStageIndex = 0;
  if (activeStageIndex >= stages.length) activeStageIndex = Math.max(0, stages.length - 1);
  const stage = stages[activeStageIndex] || stages[0];
  const isFirstStage = activeStageIndex === 0;
  const isLastStage = activeStageIndex >= stages.length - 1;

  const stepText = `${activeStageIndex + 1} / ${Math.max(1, stages.length)}`;
  if (stepBadgeEl) stepBadgeEl.textContent = stepText;
  if (miniLabelEl) miniLabelEl.textContent = `Guide · ${stepText}`;
  if (progressFillEl) {
    const pct = stages.length > 0 ? Math.max(0.05, (activeStageIndex + 1) / stages.length) : 1;
    progressFillEl.style.transform = `scaleX(${pct.toFixed(4)})`;
  }

  if (sectionSelectEl) {
    sectionSelectEl.innerHTML = stages
      .map((st, idx) => {
        const label = `${idx + 1}. ${st.tabLabel} — ${st.stepLabel}`;
        return `<option value="${idx}"${idx === activeStageIndex ? ' selected' : ''}>${escapeHtml(label)}</option>`;
      })
      .join('');
    sectionSelectEl.onchange = () => {
      const idx = Number(sectionSelectEl.value);
      if (!Number.isNaN(idx) && idx >= 0 && idx < stages.length) {
        activeStageIndex = idx;
        detailsExpanded = false;
        renderRoleOnboardingDock(ctx, true, guideMod);
      }
    };
  }

  if (roleSelectEl) {
    if (canSwitchAllRoles) {
      roleSelectEl.style.display = 'inline-block';
      roleSelectEl.innerHTML = ROLE_ONBOARDING_ORDER.map(rk => {
        const g = ROLE_ONBOARDING_GUIDES[rk];
        return `<option value="${escapeHtml(rk)}"${rk === guide.roleKey ? ' selected' : ''}>${escapeHtml(g.navLabel)}${rk === userEffectiveKey ? ' (You)' : ''}</option>`;
      }).join('');
      roleSelectEl.onchange = () => {
        activeModalRoleKey = resolveRoleOnboardingKey(roleSelectEl.value || 'Head Coach');
        activeStageIndex = 0;
        detailsExpanded = false;
        renderRoleOnboardingDock(ctx, true, guideMod);
      };
    } else {
      roleSelectEl.style.display = 'none';
    }
  }

  const safeTab: OnboardingPreviewTab =
    stage && userEffectiveKey === 'Player' &&
    (stage.previewTab === 'builder' || stage.previewTab === 'gameday' || stage.previewTab === 'drills' || stage.previewTab === 'roster')
      ? 'calendar'
      : (stage && stage.previewTab) || 'calendar';

  if (syncBackgroundTab && stage && typeof ctx.onPreviewPage === 'function') {
    ctx.onPreviewPage(safeTab);
  }

  const showPlayerProfileSetupCard =
    userEffectiveKey === 'Player' &&
    guide.roleKey === 'Player' &&
    activeStageIndex === 0 &&
    typeof ctx.onSavePlayerOnboardingProfile === 'function';

  let extraDetailsHtml = '';
  if (stage?.variant === 'search-examples' && Array.isArray(stage.searchExamples) && stage.searchExamples.length > 0) {
    extraDetailsHtml +=
      '<div class="afc-tour-sample-panel">' +
        '<div class="afc-tour-section-label">Search examples</div>' +
        '<div class="afc-tour-mini-list">' +
          stage.searchExamples.map(ex =>
            '<div class="afc-tour-search-ex-row">' +
              '<strong>' + escapeHtml(ex.title) + '</strong>' +
              '<code class="afc-tour-filter-code">' + escapeHtml(ex.filterPath) + '</code>' +
              '<span>' + escapeHtml(ex.detail) + '</span>' +
            '</div>'
          ).join('') +
        '</div>' +
      '</div>';
  }
  if (stage?.variant === 'timeline') {
    extraDetailsHtml +=
      '<div class="afc-tour-sample-panel">' +
        '<div class="afc-tour-muted-note">' + escapeHtml(guide.exampleTeamLabel + ' — ' + guide.exampleDisclaimer) + '</div>' +
        '<div class="afc-tour-mini-list">' +
          guide.exampleTimeline.map(blk =>
            '<div class="afc-tour-mini-row"><strong>' + escapeHtml(blk.windowLabel + ' · ' + blk.phaseTitle) + '</strong><span>' + escapeHtml(blk.detail) + '</span></div>'
          ).join('') +
        '</div>' +
      '</div>';
  } else if (stage?.variant === 'rubric-table') {
    extraDetailsHtml +=
      '<div class="afc-tour-sample-panel">' +
        '<div class="afc-tour-muted-note">' +
          RUBRIC_TIER_LEGEND.map(t => escapeHtml(t.range + ' ' + t.label)).join(' · ') +
        '</div>' +
        '<div class="perm-table-wrap" style="margin-top:6px;">' +
          '<table class="perm-table role-intro-table"><thead><tr>' +
            guide.exampleTableHeaders.slice(0, 3).map(h => '<th>' + escapeHtml(h) + '</th>').join('') +
          '</tr></thead><tbody>' +
            guide.exampleTableRows.map(row =>
              '<tr><td><strong>' + escapeHtml(row.subject) + '</strong></td><td>' + escapeHtml(row.metricOrStatus) + '</td><td>' + escapeHtml(row.tierOrScope) + '</td></tr>'
            ).join('') +
          '</tbody></table>' +
        '</div>' +
      '</div>';
  } else if (stage?.variant === 'checkin') {
    extraDetailsHtml +=
      '<div class="afc-tour-sample-panel">' +
        '<div class="afc-tour-section-label">Check-in prompts</div>' +
        '<ul class="afc-tour-bullets">' + guide.checkInQuestions.map(q => '<li>' + escapeHtml(q) + '</li>').join('') + '</ul>' +
      '</div>';
  }
  if (stage?.bullets?.length) {
    extraDetailsHtml +=
      '<ul class="afc-tour-bullets">' + stage.bullets.map(b => '<li>' + escapeHtml(b) + '</li>').join('') + '</ul>';
  }

  const hasExtra = Boolean(extraDetailsHtml);
  if (detailsBtn) {
    detailsBtn.style.display = hasExtra ? 'inline-flex' : 'none';
    detailsBtn.textContent = detailsExpanded ? 'Hide details' : 'Details';
    detailsBtn.setAttribute('aria-expanded', String(detailsExpanded));
    detailsBtn.onclick = () => {
      detailsExpanded = !detailsExpanded;
      renderRoleOnboardingDock(ctx, false, guideMod);
    };
  }

  if (dockEl) {
    dockEl.classList.toggle('is-expanded', showPlayerProfileSetupCard || (hasExtra && detailsExpanded));
    dockEl.classList.toggle('is-player-setup', showPlayerProfileSetupCard);
  }

  const playerSetupDefaults =
    showPlayerProfileSetupCard && typeof ctx.getPlayerOnboardingDefaults === 'function'
      ? ctx.getPlayerOnboardingDefaults()
      : null;

  let playerSetupCardHtml = '';
  if (showPlayerProfileSetupCard) {
    const def: PlayerOnboardingProfileDefaults = playerSetupDefaults || {
      name: String(ctx.currentUser?.displayName || '').trim(),
      dob: '', school: '', grade: '', preferredFoot: '', positions: [],
      nextLevelFocus: '', firstGoal: '', alreadyCompleted: false
    };
    playerSetupCardHtml =
      '<div id="afcOnboardingPlayerSetupCard" class="onb-player-setup-card">' +
        '<div class="onb-player-setup-head">' +
          '<span class="afc-tour-section-label">Complete your player profile</span>' +
          '<span class="onb-setup-meta">' + (def.alreadyCompleted ? 'Profile linked' : 'Quick setup') + '</span>' +
        '</div>' +
        '<div class="onb-setup-grid-2">' +
          '<div><label class="label" for="onbPlayerNameInput">Full Name *</label><input type="text" id="onbPlayerNameInput" class="input" value="' + escapeHtml(def.name) + '" placeholder="First Last"></div>' +
          '<div><label class="label" for="onbPlayerDobInput">Date of Birth *</label><input type="date" id="onbPlayerDobInput" class="input" value="' + escapeHtml(def.dob) + '"></div>' +
          '<div><label class="label" for="onbPlayerSchoolInput">School</label><input type="text" id="onbPlayerSchoolInput" class="input" value="' + escapeHtml(def.school) + '" placeholder="School name"></div>' +
          '<div><label class="label" for="onbPlayerGradeInput">Grade</label><input type="text" id="onbPlayerGradeInput" class="input" value="' + escapeHtml(def.grade) + '" placeholder="e.g. 8th or 2029"></div>' +
        '</div>' +
        '<div class="onb-setup-grid-foot">' +
          '<div><label class="label" for="onbPlayerFootSelect">Preferred Foot</label><select id="onbPlayerFootSelect" class="select">' +
            '<option value=""' + (!def.preferredFoot ? ' selected' : '') + '>Select...</option>' +
            '<option value="Right"' + (def.preferredFoot === 'Right' ? ' selected' : '') + '>Right</option>' +
            '<option value="Left"' + (def.preferredFoot === 'Left' ? ' selected' : '') + '>Left</option>' +
            '<option value="Both"' + (def.preferredFoot === 'Both' ? ' selected' : '') + '>Both</option>' +
          '</select></div>' +
          '<div><label class="label" for="onbPlayerFocusInput">Next-Level Focus</label><input type="text" id="onbPlayerFocusInput" class="input" value="' + escapeHtml(def.nextLevelFocus) + '" placeholder="Weak-foot passing &amp; scanning"></div>' +
        '</div>' +
        '<div class="onb-setup-row"><label class="label" for="onbPlayerPosDropdownBtn">Positions</label><div id="onbPlayerPosChips"></div></div>' +
        '<div class="onb-setup-row"><label class="label" for="onbPlayerGoalInput">Season Goal #1</label><input type="text" id="onbPlayerGoalInput" class="input" value="' + escapeHtml(def.firstGoal) + '" placeholder="Check shoulder before every first touch"></div>' +
        '<div class="onb-setup-actions">' +
          '<span id="onbPlayerSaveStatus" class="onb-save-status"></span>' +
          '<button type="button" class="btn btn-emerald btn-sm" id="onbPlayerSaveBtn">Save Profile &amp; Goal</button>' +
        '</div>' +
      '</div>';
  }

  bodyEl.innerHTML = stage
    ? '<div class="afc-tour-summary-row">' +
        '<h3 class="afc-tour-title">' + escapeHtml(stage.headline) + '</h3>' +
        '<p class="afc-tour-desc">' + escapeHtml(stage.actionPrompt || stage.summary) + '</p>' +
      '</div>' +
      (showPlayerProfileSetupCard ? playerSetupCardHtml : '') +
      (hasExtra && detailsExpanded
        ? '<div class="afc-tour-details-tray">' +
            (stage.summary && stage.actionPrompt && stage.summary !== stage.actionPrompt
              ? '<p class="afc-tour-extra-summary">' + escapeHtml(stage.summary) + '</p>'
              : '') +
            extraDetailsHtml +
          '</div>'
        : '')
    : '';

  if (showPlayerProfileSetupCard && typeof ctx.onSavePlayerOnboardingProfile === 'function') {
    const posWrap = document.getElementById('onbPlayerPosChips');
    let selectedPositions = Array.from(
      new Set((playerSetupDefaults?.positions || []).map(p => String(p || '').toUpperCase()).filter(Boolean))
    );
    mountPositionMultiSelectDropdown(posWrap, {
      id: 'onbPlayerPosDropdownBtn',
      selected: selectedPositions,
      compact: true,
      placeholder: 'Select positions...',
      title: 'Select Your Positions',
      onChange: nextPos => { selectedPositions = nextPos; }
    });

    const savePlayerBtn = document.getElementById('onbPlayerSaveBtn') as HTMLButtonElement | null;
    const statusEl = document.getElementById('onbPlayerSaveStatus');
    if (savePlayerBtn) {
      savePlayerBtn.onclick = async () => {
        const nameVal = ((document.getElementById('onbPlayerNameInput') as HTMLInputElement | null)?.value || '').replace(/\s+/g, ' ').trim();
        const dobRaw = ((document.getElementById('onbPlayerDobInput') as HTMLInputElement | null)?.value || '').trim();
        const schoolRaw = ((document.getElementById('onbPlayerSchoolInput') as HTMLInputElement | null)?.value || '').trim();
        const gradeVal = ((document.getElementById('onbPlayerGradeInput') as HTMLInputElement | null)?.value || '').replace(/\s+/g, ' ').trim();
        const footVal = ((document.getElementById('onbPlayerFootSelect') as HTMLSelectElement | null)?.value || '').trim();
        const focusVal = ((document.getElementById('onbPlayerFocusInput') as HTMLInputElement | null)?.value || '').trim();
        const goalVal = ((document.getElementById('onbPlayerGoalInput') as HTMLInputElement | null)?.value || '').trim();

        const showErr = (msg: string) => {
          if (statusEl) { statusEl.style.color = '#dc2626'; statusEl.textContent = msg; }
        };
        if (!nameVal) { showErr('Enter your full name first.'); return; }
        const dobCheck = validateAndFormatDob(dobRaw);
        if (!dobCheck.valid) { showErr(dobCheck.error || 'Enter a valid Date of Birth.'); return; }
        const schoolCheck = normalizeSchoolName(schoolRaw);
        if (!schoolCheck.valid) { showErr(schoolCheck.error || 'Enter a valid school name.'); return; }

        savePlayerBtn.disabled = true;
        savePlayerBtn.textContent = 'Saving...';
        try {
          const res = await ctx.onSavePlayerOnboardingProfile!({
            name: nameVal, dob: dobCheck.iso, school: schoolCheck.value,
            grade: gradeVal, preferredFoot: footVal, positions: Array.from(selectedPositions),
            nextLevelFocus: focusVal, firstGoal: goalVal
          });
          if (res?.ok) {
            if (statusEl) { statusEl.style.color = '#047857'; statusEl.textContent = 'Saved to your roster profile!'; }
            savePlayerBtn.textContent = 'Saved';
          } else {
            showErr(res?.error || 'Could not save profile right now.');
            savePlayerBtn.textContent = 'Save Profile & Goal';
          }
        } finally {
          savePlayerBtn.disabled = false;
        }
      };
    }
  }

  const userEmail = String(ctx.currentUser?.email || '');
  if (prevBtn) {
    prevBtn.disabled = isFirstStage;
    prevBtn.onclick = () => stepTourStage(-1);
  }
  if (jumpPageBtn) {
    const safeJumpTarget =
      stage?.jumpTarget === 'builder' && userEffectiveKey === 'Player' ? 'learning-suite' : stage?.jumpTarget;
    if (safeJumpTarget) {
      jumpPageBtn.style.display = 'inline-flex';
      jumpPageBtn.textContent =
        stage.jumpTarget === 'builder' && userEffectiveKey === 'Player'
          ? 'Open Learning Suite'
          : stage.jumpLabel || 'Open';
      jumpPageBtn.onclick = () => {
        markRoleOnboardingSeen(userEmail, guide.roleKey);
        closeRoleOnboardingModal();
        ctx.onNavigateTarget?.(safeJumpTarget);
      };
    } else {
      jumpPageBtn.style.display = 'none';
      jumpPageBtn.onclick = null;
    }
  }
  if (acknowledgeBtn) {
    acknowledgeBtn.textContent = hasSeenRoleOnboarding(userEmail, guide.roleKey) ? 'Close' : 'Skip';
    acknowledgeBtn.onclick = () => {
      markRoleOnboardingSeen(userEmail, guide.roleKey);
      closeRoleOnboardingModal();
      ctx.showToast?.(`Saved ${guide.navLabel} guide.`);
    };
  }
  if (nextBtn) {
    const finalTarget =
      guide.primaryActionTarget === 'builder' && userEffectiveKey === 'Player'
        ? 'learning-suite'
        : guide.primaryActionTarget;
    nextBtn.textContent = isLastStage ? 'Finish' : 'Next';
    nextBtn.onclick = () => {
      if (!isLastStage) { stepTourStage(1); return; }
      markRoleOnboardingSeen(userEmail, guide.roleKey);
      closeRoleOnboardingModal();
      ctx.onNavigateTarget?.(finalTarget);
    };
  }

  if (stage) {
    setTimeout(() => focusAndHighlightStageTarget(safeTab, stage.targetSelectors || []), 30);
  }
}

export function openRoleOnboardingModal(
  ctx: RoleOnboardingModalContext,
  options?: { initialRole?: string; initialStageIndex?: number }
): void {
  bindTourListeners();
  lastOnboardingContext = ctx;
  const userEffectiveKey = resolveRoleOnboardingKey(ctx.effectiveRole);
  const canSwitch = Boolean(ctx.isBaseAdmin || userEffectiveKey !== 'Player');
  activeModalRoleKey = canSwitch
    ? resolveRoleOnboardingKey(options?.initialRole || ctx.effectiveRole)
    : 'Player';
  activeStageIndex = typeof options?.initialStageIndex === 'number' ? options.initialStageIndex : 0;
  detailsExpanded = false;

  const modal = document.getElementById('roleOnboardingModal');
  const dock = document.getElementById('roleOnboardingPopover');
  const miniBtn = document.getElementById('roleOnboardingMinimizedBtn');
  modal?.classList.add('open');
  if (dock) dock.style.display = '';
  if (miniBtn) miniBtn.style.display = 'none';

  const bodyEl = document.getElementById('roleIntroModalBody');
  if (!loadedGuideModule && bodyEl) {
    bodyEl.innerHTML = '<p class="afc-tour-desc">Loading guide...</p>';
  }
  const reqRole = activeModalRoleKey;
  const reqIdx = activeStageIndex;
  void ensureRoleOnboardingDataLoaded().then(guideMod => {
    if (!modal || !modal.classList.contains('open')) return;
    activeModalRoleKey = reqRole;
    activeStageIndex = reqIdx;
    renderRoleOnboardingDock(ctx, true, guideMod);
  });

  const closeBtn = document.getElementById('closeRoleOnboardingModalBtn');
  if (closeBtn) {
    closeBtn.onclick = () => {
      markRoleOnboardingSeen(String(lastOnboardingContext?.currentUser?.email || ''), activeModalRoleKey);
      closeRoleOnboardingModal();
    };
  }
  const minimizeBtn = document.getElementById('minimizeRoleOnboardingBtn');
  if (minimizeBtn) {
    minimizeBtn.onclick = () => {
      if (dock) dock.style.display = 'none';
      if (miniBtn) miniBtn.style.display = 'inline-flex';
      clearTargetHighlight();
    };
  }
  if (miniBtn) {
    miniBtn.onclick = () => {
      miniBtn.style.display = 'none';
      if (dock) dock.style.display = '';
    };
  }
}

export function maybePromptRoleOnboardingOnEnter(ctx: RoleOnboardingModalContext): void {
  const email = String(ctx.currentUser?.email || '').trim().toLowerCase();
  if (!email) return;
  const roleKey = resolveRoleOnboardingKey(ctx.effectiveRole);
  if (hasSeenRoleOnboarding(email, roleKey)) return;
  markRoleOnboardingSeen(email, roleKey);
  setTimeout(() => {
    openRoleOnboardingModal(ctx, { initialRole: roleKey, initialStageIndex: 0 });
  }, 150);
}
