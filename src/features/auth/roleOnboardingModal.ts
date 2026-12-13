import { escapeHtml, normalizeSchoolName, validateAndFormatDob } from '../../shared/utils/text.ts';
import { SIDE_SPECIFIC_POSITIONS } from '../roster/playerAttendance.ts';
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
let currentTargetSelectors: string[] = [];
let repositionRafId = 0;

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
    } catch { /* ignore invalid selector */ }
  }
  return null;
}

function positionTourPopover(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const host = document.getElementById('roleOnboardingModal');
  const pop = document.getElementById('roleOnboardingPopover');
  const arrow = document.getElementById('roleIntroArrow');
  if (!host || !pop || !host.classList.contains('open')) return;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const popRect = pop.getBoundingClientRect();
  const popW = popRect.width || Math.min(400, vw - 24);
  const popH = popRect.height || 260;
  const margin = 12;

  const targetEl = findVisibleTarget(currentTargetSelectors);
  if (!targetEl) {
    // Fallback centered bottom-clean dock if no target visible
    pop.style.left = Math.max(margin, Math.round((vw - popW) / 2)) + 'px';
    pop.style.top = Math.max(margin, Math.round(vh - popH - 28)) + 'px';
    if (arrow) arrow.style.display = 'none';
    return;
  }

  const tRect = targetEl.getBoundingClientRect();
  const spaceBelow = vh - tRect.bottom - margin;
  const spaceAbove = tRect.top - margin;

  let placement: 'below' | 'above' | 'right' | 'center' = 'below';
  if (spaceBelow >= Math.min(popH + 14, 240)) {
    placement = 'below';
  } else if (spaceAbove >= Math.min(popH + 14, 240)) {
    placement = 'above';
  } else if (vw - tRect.right - margin >= popW + 14) {
    placement = 'right';
  } else {
    placement = 'center';
  }

  let left = Math.round(tRect.left + tRect.width / 2 - popW / 2);
  let top = Math.round(tRect.bottom + 12);

  if (placement === 'above') {
    top = Math.round(tRect.top - popH - 12);
  } else if (placement === 'right') {
    left = Math.round(tRect.right + 12);
    top = Math.round(tRect.top + tRect.height / 2 - popH / 2);
  } else if (placement === 'center') {
    left = Math.round((vw - popW) / 2);
    top = Math.round(vh - popH - 18);
  }

  // Clamp cleanly inside viewport bounds
  left = Math.max(margin, Math.min(vw - popW - margin, left));
  top = Math.max(margin, Math.min(vh - popH - margin, top));

  pop.style.left = left + 'px';
  pop.style.top = top + 'px';

  if (arrow) {
    if (placement === 'below' || placement === 'above') {
      const targetCenterX = tRect.left + tRect.width / 2;
      const arrowLeft = Math.max(18, Math.min(popW - 28, Math.round(targetCenterX - left - 6)));
      arrow.style.display = 'block';
      arrow.className = 'afc-tour-arrow ' + (placement === 'below' ? 'arrow-top' : 'arrow-bottom');
      arrow.style.left = arrowLeft + 'px';
      arrow.style.top = '';
    } else if (placement === 'right') {
      const targetCenterY = tRect.top + tRect.height / 2;
      const arrowTop = Math.max(18, Math.min(popH - 28, Math.round(targetCenterY - top - 6)));
      arrow.style.display = 'block';
      arrow.className = 'afc-tour-arrow arrow-left';
      arrow.style.top = arrowTop + 'px';
      arrow.style.left = '';
    } else {
      arrow.style.display = 'none';
    }
  }
}

function schedulePopoverReposition(): void {
  if (typeof window === 'undefined') return;
  if (repositionRafId) window.cancelAnimationFrame(repositionRafId);
  repositionRafId = window.requestAnimationFrame(() => {
    repositionRafId = 0;
    positionTourPopover();
  });
}

function focusAndHighlightStageTarget(tabKey: OnboardingPreviewTab, selectors: string[]): void {
  clearTargetHighlight();
  if (typeof document === 'undefined') return;

  const navTabEl = document.querySelector(`.nav-tab[data-tab="${tabKey}"]`) as HTMLElement | null;
  if (navTabEl && navTabEl.style.display !== 'none') {
    navTabEl.classList.add('tour-spotlight-tab');
  }

  const fallbackNav = tabKey === 'builder' ? '#openQuickNewSessionBtn, .nav-tab[data-tab="calendar"]' : `.nav-tab[data-tab="${tabKey}"]`;
  currentTargetSelectors = [...selectors, fallbackNav];

  const resolved = findVisibleTarget(currentTargetSelectors);
  if (resolved) {
    currentHighlightedEl = resolved;
    resolved.classList.add('afc-tour-target-highlight');
    const r = resolved.getBoundingClientRect();
    const outOfView = r.top < 56 || r.bottom > window.innerHeight - 160;
    if (outOfView) {
      resolved.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      setTimeout(schedulePopoverReposition, 220);
      setTimeout(schedulePopoverReposition, 420);
    }
  }
  schedulePopoverReposition();
}

export function closeRoleOnboardingModal(): void {
  clearTargetHighlight();
  currentTargetSelectors = [];
  const modal = document.getElementById('roleOnboardingModal');
  if (modal) modal.classList.remove('open');
}

function bindTourListeners(): void {
  if (listenersBound || typeof document === 'undefined' || typeof window === 'undefined') return;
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
    }
  });

  window.addEventListener('resize', schedulePopoverReposition, { passive: true });
  window.addEventListener('scroll', schedulePopoverReposition, { passive: true, capture: true });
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
    renderRoleOnboardingPopover(lastOnboardingContext, true, loadedGuideModule);
  }
}

function renderRoleOnboardingPopover(
  ctx: RoleOnboardingModalContext,
  syncBackgroundTab: boolean,
  guideMod: LoadedGuideModule
): void {
  const { ROLE_ONBOARDING_GUIDES, ROLE_ONBOARDING_ORDER, RUBRIC_TIER_LEGEND, getRoleOnboardingGuide } = guideMod;
  const modal = document.getElementById('roleOnboardingModal');
  const popEl = document.getElementById('roleOnboardingPopover');
  const stepBadgeEl = document.getElementById('roleIntroStepBadge');
  const activeBadgeEl = document.getElementById('roleIntroActiveBadge');
  const roleSelectEl = document.getElementById('roleIntroRoleSelect') as HTMLSelectElement | null;
  const bodyEl = document.getElementById('roleIntroModalBody');
  const prevBtn = document.getElementById('roleIntroPrevBtn') as HTMLButtonElement | null;
  const nextBtn = document.getElementById('roleIntroNextBtn') as HTMLButtonElement | null;
  const jumpPageBtn = document.getElementById('roleIntroJumpPageBtn') as HTMLButtonElement | null;
  const acknowledgeBtn = document.getElementById('roleIntroAcknowledgeBtn') as HTMLButtonElement | null;
  if (!modal || !bodyEl) return;

  const userEffectiveKey = resolveRoleOnboardingKey(ctx.effectiveRole);
  const canSwitchAllRoles = Boolean(ctx.isBaseAdmin || userEffectiveKey !== 'Player');
  if (!canSwitchAllRoles) {
    activeModalRoleKey = 'Player';
  }
  const guide = ROLE_ONBOARDING_GUIDES[activeModalRoleKey] || getRoleOnboardingGuide(ctx.effectiveRole);
  const stages = guide.stages || [];
  if (activeStageIndex < 0) activeStageIndex = 0;
  if (activeStageIndex >= stages.length) activeStageIndex = Math.max(0, stages.length - 1);
  const stage = stages[activeStageIndex] || stages[0];
  const isFirstStage = activeStageIndex === 0;
  const isLastStage = activeStageIndex >= stages.length - 1;

  if (stepBadgeEl) {
    stepBadgeEl.textContent = 'Step ' + (activeStageIndex + 1) + ' of ' + stages.length;
  }
  if (activeBadgeEl) {
    activeBadgeEl.textContent = guide.navLabel + ' · ' + guide.badgeText;
  }

  if (roleSelectEl) {
    if (canSwitchAllRoles) {
      roleSelectEl.style.display = 'inline-block';
      roleSelectEl.innerHTML = ROLE_ONBOARDING_ORDER.map(rk => {
        const g = ROLE_ONBOARDING_GUIDES[rk];
        return (
          '<option value="' +
          escapeHtml(rk) +
          '"' +
          (rk === guide.roleKey ? ' selected' : '') +
          '>' +
          escapeHtml(g.navLabel) +
          (rk === userEffectiveKey ? ' (Active)' : '') +
          '</option>'
        );
      }).join('');
      roleSelectEl.onchange = () => {
        activeModalRoleKey = resolveRoleOnboardingKey(roleSelectEl.value || 'Head Coach');
        activeStageIndex = 0;
        detailsExpanded = false;
        renderRoleOnboardingPopover(ctx, true, guideMod);
      };
    } else {
      roleSelectEl.style.display = 'none';
    }
  }

  const safeTab: OnboardingPreviewTab =
    stage && userEffectiveKey === 'Player' && (stage.previewTab === 'builder' || stage.previewTab === 'gameday' || stage.previewTab === 'drills' || stage.previewTab === 'roster')
      ? 'calendar'
      : (stage && stage.previewTab) || 'calendar';

  if (syncBackgroundTab && stage && typeof ctx.onPreviewPage === 'function') {
    ctx.onPreviewPage(safeTab);
  }

  // Group stages sequentially by tab so users can walk tab-by-tab and big feature by big feature
  const tabGroups: Array<{
    previewTab: OnboardingPreviewTab;
    tabLabel: string;
    firstIndex: number;
    stageIndices: number[];
  }> = [];
  stages.forEach((st, idx) => {
    const lastGroup = tabGroups[tabGroups.length - 1];
    if (lastGroup && lastGroup.previewTab === st.previewTab && lastGroup.tabLabel === st.tabLabel) {
      lastGroup.stageIndices.push(idx);
    } else {
      tabGroups.push({
        previewTab: st.previewTab,
        tabLabel: st.tabLabel,
        firstIndex: idx,
        stageIndices: [idx]
      });
    }
  });

  const activeTabGroup =
    tabGroups.find(grp => grp.stageIndices.includes(activeStageIndex)) || tabGroups[0];
  const featurePosInTab = activeTabGroup
    ? Math.max(0, activeTabGroup.stageIndices.indexOf(activeStageIndex))
    : 0;
  const featureCountInTab = activeTabGroup ? activeTabGroup.stageIndices.length : 1;

  const tabStripHtml =
    '<div class="afc-tour-tab-strip" role="tablist" aria-label="Tour Tabs">' +
      tabGroups
        .map((grp, grpIdx) => {
          const isCurrentTab = activeTabGroup === grp;
          const lastIdxInGroup = grp.stageIndices[grp.stageIndices.length - 1] ?? 0;
          const isDoneTab = !isCurrentTab && lastIdxInGroup < activeStageIndex;
          const cls = isCurrentTab
            ? 'afc-tour-tab-pill is-current'
            : isDoneTab
              ? 'afc-tour-tab-pill is-done'
              : 'afc-tour-tab-pill';
          return (
            '<button type="button" class="' +
            cls +
            '" data-stage-idx="' +
            grp.firstIndex +
            '" title="' +
            escapeHtml('Jump to ' + grp.tabLabel + ' (' + grp.stageIndices.length + ' feature' + (grp.stageIndices.length === 1 ? '' : 's') + ')') +
            '">' +
            (isDoneTab ? '&#10003; ' : (grpIdx + 1) + '. ') +
            escapeHtml(grp.tabLabel) +
            '</button>'
          );
        })
        .join('') +
    '</div>';

  const dotsHtml =
    '<div class="afc-tour-dots" role="tablist" aria-label="Tab Feature Progress">' +
      (activeTabGroup ? activeTabGroup.stageIndices : [])
        .map((idx, localIdx) => {
          const st = stages[idx];
          const cls =
            idx === activeStageIndex
              ? 'afc-tour-dot is-current'
              : idx < activeStageIndex
                ? 'afc-tour-dot is-done'
                : 'afc-tour-dot';
          return (
            '<button type="button" class="' +
            cls +
            '" data-stage-idx="' +
            idx +
            '" title="' +
            escapeHtml((localIdx + 1) + '. ' + (st ? st.stepLabel + ' — ' + st.headline : '')) +
            '"></button>'
          );
        })
        .join('') +
      '<span class="afc-tour-page-chip">' +
        escapeHtml(
          (stage ? stage.tabLabel : '') +
            ' · Feature ' +
            (featurePosInTab + 1) +
            ' of ' +
            featureCountInTab
        ) +
      '</span>' +
    '</div>';

  let searchExamplesHtml = '';
  if (stage && stage.variant === 'search-examples' && Array.isArray(stage.searchExamples) && stage.searchExamples.length > 0) {
    searchExamplesHtml =
      '<div class="afc-tour-sample-panel afc-tour-search-examples">' +
        '<div style="font-size:0.7rem;font-weight:900;text-transform:uppercase;letter-spacing:0.04em;color:#1e4e8c;margin-bottom:6px;">Session Builder Search Examples</div>' +
        '<div class="afc-tour-mini-list">' +
          stage.searchExamples
            .map(
              ex =>
                '<div class="afc-tour-search-ex-row">' +
                  '<strong>' + escapeHtml(ex.title) + '</strong>' +
                  '<code class="afc-tour-filter-pill">' + escapeHtml(ex.filterPath) + '</code>' +
                  '<span>' + escapeHtml(ex.detail) + '</span>' +
                '</div>'
            )
            .join('') +
        '</div>' +
      '</div>';
  }

  let sampleContentHtml = '';
  if (stage && stage.variant === 'timeline') {
    sampleContentHtml =
      '<div class="afc-tour-sample-panel">' +
        '<div class="role-intro-disclaimer" style="margin-bottom:8px;"><strong>Sample (' + escapeHtml(guide.exampleTeamLabel) + '):</strong> ' + escapeHtml(guide.exampleDisclaimer) + '</div>' +
        '<div class="afc-tour-mini-list">' +
          guide.exampleTimeline
            .map(
              blk =>
                '<div class="afc-tour-mini-row"><strong>' +
                escapeHtml(blk.windowLabel + ' · ' + blk.phaseTitle) +
                '</strong><span>' +
                escapeHtml(blk.detail) +
                '</span></div>'
            )
            .join('') +
        '</div>' +
      '</div>';
  } else if (stage && stage.variant === 'rubric-table') {
    sampleContentHtml =
      '<div class="afc-tour-sample-panel">' +
        '<div class="afc-tour-tier-pills">' +
          RUBRIC_TIER_LEGEND.map(
            t =>
              '<span class="afc-tour-tier-tag tier-' +
              t.tone +
              '">' +
              escapeHtml(t.range + ' · ' + t.label) +
              '</span>'
          ).join('') +
        '</div>' +
        '<div class="perm-table-wrap" style="margin-top:6px;">' +
          '<table class="perm-table role-intro-table">' +
            '<thead><tr>' +
              guide.exampleTableHeaders.slice(0, 3).map(h => '<th>' + escapeHtml(h) + '</th>').join('') +
            '</tr></thead>' +
            '<tbody>' +
              guide.exampleTableRows
                .map(
                  row =>
                    '<tr>' +
                      '<td><strong>' + escapeHtml(row.subject) + '</strong></td>' +
                      '<td>' + escapeHtml(row.metricOrStatus) + '</td>' +
                      '<td>' + escapeHtml(row.tierOrScope) + '</td>' +
                    '</tr>'
                )
                .join('') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';
  } else if (stage && stage.variant === 'checkin') {
    sampleContentHtml =
      '<div class="afc-tour-sample-panel">' +
        '<div style="font-size:0.73rem;font-weight:800;margin-bottom:4px;">Quick Check-In Questions:</div>' +
        '<ul class="role-intro-check-list" style="margin:0;">' +
          guide.checkInQuestions.map(q => '<li>' + escapeHtml(q) + '</li>').join('') +
        '</ul>' +
      '</div>';
  }

  const hasExpandableDetails = Boolean(sampleContentHtml);
  const expandToggleLabel =
    stage && stage.variant === 'checkin'
      ? detailsExpanded
        ? 'Hide Check-In Questions'
        : 'Show Check-In Questions'
      : detailsExpanded
        ? 'Hide Sample Preview'
        : 'View Sample & Rubric Tiers';

  const showPlayerProfileSetupCard =
    userEffectiveKey === 'Player' &&
    guide.roleKey === 'Player' &&
    activeStageIndex === 0 &&
    typeof ctx.onSavePlayerOnboardingProfile === 'function';
  if (popEl) {
    popEl.classList.toggle('is-player-setup', showPlayerProfileSetupCard);
  }

  let playerSetupCardHtml = '';
  const playerSetupDefaults = showPlayerProfileSetupCard && typeof ctx.getPlayerOnboardingDefaults === 'function'
    ? ctx.getPlayerOnboardingDefaults()
    : null;
  if (showPlayerProfileSetupCard) {
    const def: PlayerOnboardingProfileDefaults = playerSetupDefaults || {
      name: String((ctx.currentUser && ctx.currentUser.displayName) || '').trim(),
      dob: '',
      school: '',
      grade: '',
      preferredFoot: '',
      positions: [],
      nextLevelFocus: '',
      firstGoal: '',
      alreadyCompleted: false
    };
    const selPosSet = new Set((def.positions || []).map(p => String(p || '').toUpperCase()));
    playerSetupCardHtml =
      '<div id="afcOnboardingPlayerSetupCard" class="onb-player-setup-card">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">' +
          '<span style="font-size:0.74rem;font-weight:900;color:#0A2647;text-transform:uppercase;letter-spacing:0.04em;">Complete Your Player Profile</span>' +
          (def.alreadyCompleted
            ? '<span class="badge badge-emerald" style="font-size:0.62rem;">Profile Linked &#10003;</span>'
            : '<span class="badge badge-amber" style="font-size:0.62rem;">1-Minute Setup</span>') +
        '</div>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;">' +
          '<div>' +
            '<label class="label" for="onbPlayerNameInput" style="font-size:0.67rem;">Full Name *</label>' +
            '<input type="text" id="onbPlayerNameInput" class="input" value="' + escapeHtml(def.name) + '" placeholder="First Last" style="font-size:0.78rem;padding:6px 8px;">' +
          '</div>' +
          '<div>' +
            '<label class="label" for="onbPlayerDobInput" style="font-size:0.67rem;">Date of Birth *</label>' +
            '<input type="date" id="onbPlayerDobInput" class="input" value="' + escapeHtml(def.dob) + '" style="font-size:0.78rem;padding:6px 8px;">' +
          '</div>' +
          '<div>' +
            '<label class="label" for="onbPlayerSchoolInput" style="font-size:0.67rem;">School</label>' +
            '<input type="text" id="onbPlayerSchoolInput" class="input" value="' + escapeHtml(def.school) + '" placeholder="e.g. Oak Creek Middle" style="font-size:0.78rem;padding:6px 8px;">' +
          '</div>' +
          '<div>' +
            '<label class="label" for="onbPlayerGradeInput" style="font-size:0.67rem;">Grade</label>' +
            '<input type="text" id="onbPlayerGradeInput" class="input" value="' + escapeHtml(def.grade) + '" placeholder="e.g. 8th or 2029" style="font-size:0.78rem;padding:6px 8px;">' +
          '</div>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:130px 1fr;gap:7px;margin-top:7px;">' +
          '<div>' +
            '<label class="label" for="onbPlayerFootSelect" style="font-size:0.67rem;">Preferred Foot</label>' +
            '<select id="onbPlayerFootSelect" class="select" style="font-size:0.78rem;padding:6px 8px;">' +
              '<option value=""' + (!def.preferredFoot ? ' selected' : '') + '>Select...</option>' +
              '<option value="Right"' + (def.preferredFoot === 'Right' ? ' selected' : '') + '>Right</option>' +
              '<option value="Left"' + (def.preferredFoot === 'Left' ? ' selected' : '') + '>Left</option>' +
              '<option value="Both"' + (def.preferredFoot === 'Both' ? ' selected' : '') + '>Both</option>' +
            '</select>' +
          '</div>' +
          '<div>' +
            '<label class="label" for="onbPlayerFocusInput" style="font-size:0.67rem;">Next-Level Focus</label>' +
            '<input type="text" id="onbPlayerFocusInput" class="input" value="' + escapeHtml(def.nextLevelFocus) + '" placeholder="e.g. Weak-foot passing &amp; scanning" style="font-size:0.78rem;padding:6px 8px;">' +
          '</div>' +
        '</div>' +
        '<div style="margin-top:7px;">' +
          '<div style="font-size:0.67rem;font-weight:800;color:#475569;margin-bottom:4px;">Positions (Tap 1–3)</div>' +
          '<div id="onbPlayerPosChips" class="onb-pos-chips">' +
            SIDE_SPECIFIC_POSITIONS.map(
              pos =>
                '<button type="button" class="onb-pos-chip' +
                (selPosSet.has(pos) ? ' active' : '') +
                '" data-onb-pos="' +
                escapeHtml(pos) +
                '">' +
                escapeHtml(pos) +
                '</button>'
            ).join('') +
          '</div>' +
        '</div>' +
        '<div style="margin-top:7px;">' +
          '<label class="label" for="onbPlayerGoalInput" style="font-size:0.67rem;">Season Goal #1 (Shared with Coach)</label>' +
          '<input type="text" id="onbPlayerGoalInput" class="input" value="' + escapeHtml(def.firstGoal) + '" placeholder="e.g. Check shoulder before every first touch" style="font-size:0.78rem;padding:6px 8px;">' +
        '</div>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:9px;">' +
          '<span id="onbPlayerSaveStatus" style="font-size:0.71rem;font-weight:700;color:#475569;"></span>' +
          '<button type="button" class="btn btn-emerald btn-sm" id="onbPlayerSaveBtn" style="font-size:0.74rem;padding:5px 12px;">Save Profile &amp; Goal &#10003;</button>' +
        '</div>' +
      '</div>';
  }

  bodyEl.innerHTML =
    tabStripHtml +
    dotsHtml +
    (stage
      ? '<h3 class="afc-tour-title">' + escapeHtml(stage.headline) + '</h3>' +
        '<p class="afc-tour-desc">' + escapeHtml(stage.summary) + '</p>' +
        '<div class="afc-tour-prompt-box">' +
          '<div class="afc-tour-prompt-label">What to do here</div>' +
          '<div class="afc-tour-prompt-text">' + escapeHtml(stage.actionPrompt) + '</div>' +
        '</div>' +
        playerSetupCardHtml +
        searchExamplesHtml +
        (stage.bullets.length
          ? '<ul class="afc-tour-bullets">' +
              stage.bullets.map(b => '<li>' + escapeHtml(b) + '</li>').join('') +
            '</ul>'
          : '') +
        (hasExpandableDetails
          ? '<div style="margin-top:8px;">' +
              '<button type="button" class="btn btn-outline btn-sm" id="roleIntroToggleDetailsBtn" style="font-size:0.71rem;padding:3px 9px;">' +
                escapeHtml(expandToggleLabel) +
              '</button>' +
              (detailsExpanded ? sampleContentHtml : '') +
            '</div>'
          : '')
      : '');

  if (showPlayerProfileSetupCard && typeof ctx.onSavePlayerOnboardingProfile === 'function') {
    const posWrap = document.getElementById('onbPlayerPosChips');
    const selectedPositions = new Set<string>(
      (playerSetupDefaults?.positions || []).map(p => String(p || '').toUpperCase())
    );
    posWrap?.querySelectorAll('.onb-pos-chip').forEach(node => {
      const chip = node as HTMLButtonElement;
      chip.onclick = () => {
        const tag = String(chip.getAttribute('data-onb-pos') || '').toUpperCase();
        if (!tag) return;
        if (selectedPositions.has(tag)) {
          selectedPositions.delete(tag);
          chip.classList.remove('active');
        } else {
          selectedPositions.add(tag);
          chip.classList.add('active');
        }
      };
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

        if (!nameVal) {
          if (statusEl) {
            statusEl.style.color = '#dc2626';
            statusEl.textContent = 'Enter your full name first.';
          }
          return;
        }
        const dobCheck = validateAndFormatDob(dobRaw);
        if (!dobCheck.valid) {
          if (statusEl) {
            statusEl.style.color = '#dc2626';
            statusEl.textContent = dobCheck.error || 'Enter a valid Date of Birth.';
          }
          return;
        }
        const schoolCheck = normalizeSchoolName(schoolRaw);
        if (!schoolCheck.valid) {
          if (statusEl) {
            statusEl.style.color = '#dc2626';
            statusEl.textContent = schoolCheck.error || 'Enter a valid school name.';
          }
          return;
        }

        savePlayerBtn.disabled = true;
        savePlayerBtn.textContent = 'Saving...';
        try {
          const res = await ctx.onSavePlayerOnboardingProfile!({
            name: nameVal,
            dob: dobCheck.iso,
            school: schoolCheck.value,
            grade: gradeVal,
            preferredFoot: footVal,
            positions: Array.from(selectedPositions),
            nextLevelFocus: focusVal,
            firstGoal: goalVal
          });
          if (res && res.ok) {
            if (statusEl) {
              statusEl.style.color = '#047857';
              statusEl.textContent = 'Saved to your roster profile!';
            }
            savePlayerBtn.textContent = 'Saved ✓';
          } else {
            if (statusEl) {
              statusEl.style.color = '#dc2626';
              statusEl.textContent = (res && res.error) || 'Could not save profile right now.';
            }
            savePlayerBtn.textContent = 'Save Profile & Goal ✓';
          }
        } finally {
          savePlayerBtn.disabled = false;
        }
      };
    }
  }

  bodyEl.querySelectorAll('.afc-tour-dot, .afc-tour-tab-pill').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const idx = Number(btn.getAttribute('data-stage-idx'));
      if (!Number.isNaN(idx) && idx >= 0 && idx < stages.length) {
        activeStageIndex = idx;
        detailsExpanded = false;
        renderRoleOnboardingPopover(ctx, true, guideMod);
      }
    };
  });

  const toggleDetailsBtn = document.getElementById('roleIntroToggleDetailsBtn');
  if (toggleDetailsBtn) {
    toggleDetailsBtn.onclick = () => {
      detailsExpanded = !detailsExpanded;
      renderRoleOnboardingPopover(ctx, false, guideMod);
      schedulePopoverReposition();
    };
  }

  const userEmail = String((ctx.currentUser && ctx.currentUser.email) || '');

  if (prevBtn) {
    prevBtn.disabled = isFirstStage;
    prevBtn.onclick = () => stepTourStage(-1);
  }

  if (jumpPageBtn) {
    const safeJumpTarget =
      stage && stage.jumpTarget === 'builder' && userEffectiveKey === 'Player'
        ? 'learning-suite'
        : stage && stage.jumpTarget;
    if (safeJumpTarget) {
      jumpPageBtn.style.display = 'inline-flex';
      jumpPageBtn.textContent =
        stage.jumpTarget === 'builder' && userEffectiveKey === 'Player'
          ? 'Open Learning Suite'
          : stage.jumpLabel || 'Open';
      jumpPageBtn.onclick = () => {
        markRoleOnboardingSeen(userEmail, guide.roleKey);
        closeRoleOnboardingModal();
        if (typeof ctx.onNavigateTarget === 'function') {
          ctx.onNavigateTarget(safeJumpTarget);
        }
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
      if (ctx.showToast) {
        ctx.showToast('Saved ' + guide.navLabel + ' onboarding guide.');
      }
    };
  }

  if (nextBtn) {
    const finalTarget =
      guide.primaryActionTarget === 'builder' && userEffectiveKey === 'Player'
        ? 'learning-suite'
        : guide.primaryActionTarget;
    nextBtn.innerHTML = isLastStage ? 'Finish &#10003;' : 'Next &rarr;';
    nextBtn.onclick = () => {
      if (!isLastStage) {
        stepTourStage(1);
        return;
      }
      markRoleOnboardingSeen(userEmail, guide.roleKey);
      closeRoleOnboardingModal();
      if (typeof ctx.onNavigateTarget === 'function') {
        ctx.onNavigateTarget(finalTarget);
      }
    };
  }

  if (stage) {
    setTimeout(() => {
      focusAndHighlightStageTarget(safeTab, stage.targetSelectors || []);
    }, 30);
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
  if (modal) modal.classList.add('open');

  const bodyEl = document.getElementById('roleIntroModalBody');
  if (!loadedGuideModule && bodyEl) {
    bodyEl.innerHTML = '<div style="padding:18px;font-size:0.8rem;color:#64748b;">Loading role guide...</div>';
  }
  const requestRoleKey = activeModalRoleKey;
  const requestStageIdx = activeStageIndex;
  void ensureRoleOnboardingDataLoaded().then(guideMod => {
    if (!modal || !modal.classList.contains('open')) return;
    activeModalRoleKey = requestRoleKey;
    activeStageIndex = requestStageIdx;
    renderRoleOnboardingPopover(ctx, true, guideMod);
  });

  const closeBtn = document.getElementById('closeRoleOnboardingModalBtn');
  if (closeBtn) {
    closeBtn.onclick = () => {
      const em = String((lastOnboardingContext?.currentUser && lastOnboardingContext.currentUser.email) || '');
      markRoleOnboardingSeen(em, activeModalRoleKey);
      closeRoleOnboardingModal();
    };
  }
}

export function maybePromptRoleOnboardingOnEnter(ctx: RoleOnboardingModalContext): void {
  const email = String((ctx.currentUser && ctx.currentUser.email) || '').trim().toLowerCase();
  if (!email) return;
  const roleKey = resolveRoleOnboardingKey(ctx.effectiveRole);
  if (hasSeenRoleOnboarding(email, roleKey)) return;
  markRoleOnboardingSeen(email, roleKey);
  setTimeout(() => {
    openRoleOnboardingModal(ctx, { initialRole: roleKey, initialStageIndex: 0 });
  }, 150);
}
