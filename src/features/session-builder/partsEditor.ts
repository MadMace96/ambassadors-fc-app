import type { SessionPart, SessionRecord } from '../../shared/contracts.ts';
import { enhanceBuilderPhaseTabsForMobile } from './mobilePhaseNav.ts';
import { getDrillVideoMeta, resolveDrillMediaCandidates } from '../../shared/utils/media.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import type { ClubEngagementStore } from '../../core/engagementTracking.ts';
import { hydrateDriveImagesInContainer } from '../../core/driveOAuthClient.ts';
import { bindDrillCommentsHandlers, renderDrillCommentsPanelHtml } from '../drills/commentsPanel.ts';
import { hydrateVimeoThumbCards, renderDrillCreatorTagHtml, renderDrillExtraLinksHtml, renderDrillVariationChipsHtml, renderDrillVideoThumbHtml } from '../drills/curriculumAnalytics.ts';
import { mountBulletEditor, renderBulletListHtml } from './bulletEditor.ts';
import type { ScrimmageBoardContext } from './scrimmageBoard.ts';
import { bindScrimmageBoardEvents, renderScrimmagePanelHtml } from './scrimmageBoard.ts';
import type { TeamTalkContext } from './teamTalkPanel.ts';
import { bindTeamTalkPanelEvents, getActiveRosterGoalsSummary, renderTeamTalkBodyHtml } from './teamTalkPanel.ts';
import { openCustomPromptModal } from '../../core/uiFeedback.ts';
import { deleteWarmupPresetTemplate, getAllWarmupTemplates, getSessionPartTypeDisplayLabel, isTeamTalkPart, loadHiddenBuiltinWarmupIds, restoreHiddenBuiltinWarmups, saveCustomWarmupTemplate } from './templates.ts';
import { detectActiveStructureTemplateId } from './sessionStructureTemplates.ts';

export type BuilderPhaseTabKey =
  | 'attendance' | 'devotional' | 'teamtalk' | 'warmup' | 'technical' | 'tactical' | 'scrimmage' | 'fitness';

export type MovableBuilderPhaseKey = Exclude<BuilderPhaseTabKey, 'attendance'>;

export interface SessionPartsEditorContext extends TeamTalkContext, ScrimmageBoardContext {
  currentUserRole?: string;
  userTeams?: string[];
  isSessionReadOnlyView: boolean;
  currentEditingSessionId: string | null;
  savedSessions: SessionRecord[];
  getActiveBuilderPhaseTab?: () => string;
  setActiveBuilderPhaseTab?: (tab: string) => void;
  getHiddenBuilderPhases?: () => MovableBuilderPhaseKey[];
  setHiddenBuilderPhases?: (phases: MovableBuilderPhaseKey[]) => void;
  getBuilderTabOrder?: () => string[];
  setBuilderTabOrder?: (order: string[]) => void;
  onAddPartFromPlusMenu?: (partType: string) => void;
  updateEditingSessionUI?: () => void;
  buildDefaultScrimmageSlots?: (formationName: string, sideKey: string, assignedNames: string[], part: any) => any[];
  getDraggedPartIdx: () => number | null;
  setDraggedPartIdx: (idx: number | null) => void;
  renderSessionGameNotesBanner: () => void;
  openInBuilderDrillDrawer: (opts: { targetPartIdx: number; presetCategory: string }) => void;
  openDrillVideoInModal: (part: Record<string, any>, opts?: Record<string, any>) => void;
  openEnlargedDiagramModal: (part: Record<string, any>) => void;
  onSelectPlayerTeam?: (teamName: string) => void;
  onSelectPlayerSessionId?: (sessId: string) => void;
  isCurrentSessionReviewed?: (sessId: string | null) => boolean;
  onTogglePlayerSessionReview?: (sessId: string) => void;
  getSessionReviewSummary?: (sessId: string | null) => {
    reviewers: Array<{ email: string; name: string; role: string; reviewedAt: number }>;
    totalCount: number;
    playerCount: number;
  };
  getVideoWatchSummaryForItem?: (item: Record<string, any>) => {
    totalWatches: number;
    uniqueWatchers: number;
  };
  drillLibrary?: Array<Record<string, any>>;
  getClubEngagement?: () => ClubEngagementStore;
  setClubEngagement?: (next: ClubEngagementStore) => void;
  getCurrentUser?: () => Record<string, any> | null;
  publishActivityNotification?: (input: {
    kind: 'drill_comment_added';
    teamName: string;
    entityId: string;
    entityType: 'drill';
    title: string;
    eventDate: string;
    targetRoles?: string[];
  }) => void;
}

export function resolvePartPhaseKey(part: Record<string, any> | null | undefined): BuilderPhaseTabKey {
  if (!part) return 'technical';
  if (isTeamTalkPart(part)) return 'teamtalk';
  const typeLower = String(part.type || '').trim().toLowerCase();
  const titleStr = String(part.title || '');
  if (typeLower === 'warmup' || /warm[\s-]?up/i.test(typeLower) || /warm[\s-]?up/i.test(titleStr)) return 'warmup';
  if (typeLower === 'devotional' || /devotional/i.test(typeLower)) return 'devotional';
  if (typeLower === 'fitness' || /fitness|conditioning/i.test(typeLower)) return 'fitness';
  if (typeLower === 'scrimmage') return 'scrimmage';
  if (typeLower === 'tactical') return 'tactical';
  if (/scrimmage/i.test(titleStr)) return 'scrimmage';
  return 'technical';
}

export function resolvePartTabKey(part: Record<string, any> | null | undefined): string {
  if (part && typeof part.builderTabId === 'string' && part.builderTabId.trim()) {
    return part.builderTabId.trim();
  }
  return resolvePartPhaseKey(part);
}

const BUILDER_PHASE_ORDER_STORAGE_KEY = 'afc_builder_phase_order_v1';
export const DEFAULT_MOVABLE_PHASE_KEYS: MovableBuilderPhaseKey[] = [
  'devotional', 'teamtalk', 'warmup', 'technical', 'tactical', 'scrimmage', 'fitness'
];
const BUILTIN_MOVABLE_PHASE_SET = new Set<string>(DEFAULT_MOVABLE_PHASE_KEYS);

export function isCustomPartTabKey(key: string): boolean {
  return Boolean(key) && key !== 'attendance' && !BUILTIN_MOVABLE_PHASE_SET.has(key);
}

export const BUILDER_PHASE_LABELS: Record<BuilderPhaseTabKey, string> = {
  attendance: 'Attendance',
  devotional: 'Devotional',
  teamtalk: 'Team Talk',
  warmup: 'Warm-Up',
  technical: 'Technical',
  tactical: 'Tactical',
  scrimmage: 'Scrimmage',
  fitness: 'Fitness'
};

export function getBuilderTabDisplayLabel(tabKey: string, parts: Array<Record<string, any>> = []): string {
  const matchedPart = Array.isArray(parts) ? parts.find(p => p && resolvePartTabKey(p) === tabKey) : null;
  if (matchedPart?.builderTabLabel && String(matchedPart.builderTabLabel).trim()) {
    return String(matchedPart.builderTabLabel).trim();
  }
  if (tabKey in BUILDER_PHASE_LABELS) return BUILDER_PHASE_LABELS[tabKey as BuilderPhaseTabKey];
  if (matchedPart) return getSessionPartTypeDisplayLabel(matchedPart.type);
  return 'Session Part';
}

let draggedPhaseTabKey: string | null = null;
let builderAddDropdownOutsideBound = false;
let latestPlusMenuPartHandler: ((partType: string) => void) | null = null;

const BUILDER_PLUS_MENU_ITEMS: Array<
  | { action: 'template'; templateId: string; label: string; hint: string }
  | { action: 'part'; partType: string; label: string }
> = [
  { action: 'template', templateId: 'standard', label: 'Template', hint: 'Standard' },
  { action: 'template', templateId: 'groups', label: 'Template', hint: 'Groups' },
  { action: 'template', templateId: 'stations', label: 'Template', hint: 'Stations' },
  { action: 'template', templateId: 'playing_session', label: 'Template', hint: 'Playing' },
  { action: 'part', partType: 'devotional', label: 'Devotional' },
  { action: 'part', partType: 'teamtalk', label: 'Team Talk' },
  { action: 'part', partType: 'warmup', label: 'Warm-Up' },
  { action: 'part', partType: 'technical', label: 'Technical' },
  { action: 'part', partType: 'tactical', label: 'Tactical' },
  { action: 'part', partType: 'scrimmage', label: 'Scrimmage' },
  { action: 'part', partType: 'fitness', label: 'Fitness' }
];

const MOBILE_SECTION_ADD_ITEMS: Array<{ action: 'part'; partType: string; label: string }> = [
  { action: 'part', partType: 'teamtalk', label: 'Team Talk' },
  { action: 'part', partType: 'warmup', label: 'Warm-Up' },
  { action: 'part', partType: 'technical', label: 'Technical' },
  { action: 'part', partType: 'tactical', label: 'Tactical' },
  { action: 'part', partType: 'scrimmage', label: 'Scrimmage' },
  { action: 'part', partType: 'devotional', label: 'Devotional' },
  { action: 'part', partType: 'fitness', label: 'Fitness' }
];

function closeBuilderPhaseAddDropdown(): void {
  const menu = document.getElementById('builderPhaseAddDropdown');
  if (menu) menu.classList.remove('open');
  const btn = document.getElementById('builderPhaseAddMenuBtn');
  if (btn) {
    btn.classList.remove('open');
    btn.setAttribute('aria-expanded', 'false');
  }
}

function positionBuilderPhaseAddDropdown(anchorBtn: HTMLElement, menuEl: HTMLElement): void {
  const rect = anchorBtn.getBoundingClientRect();
  const menuWidth = menuEl.offsetWidth || 190;
  const rightAlignedLeft = rect.right - menuWidth;
  const clampedLeft = Math.max(8, Math.min(rightAlignedLeft, window.innerWidth - menuWidth - 8));
  const menuHeight = menuEl.offsetHeight || 260;
  const spaceBelow = window.innerHeight - rect.bottom - 8;
  const topPos =
    spaceBelow >= menuHeight || spaceBelow >= rect.top
      ? rect.bottom + 6
      : Math.max(8, rect.top - menuHeight - 6);
  menuEl.style.left = Math.round(clampedLeft) + 'px';
  menuEl.style.top = Math.round(topPos) + 'px';
}

function executePlusMenuSelection(action: string, templateId: string, partType: string, onSelectPartType?: (partType: string) => void): void {
  if (action === 'template') {
    const tplBtn = document.querySelector('[data-structure-template="' + (templateId || 'standard') + '"]') as HTMLButtonElement | null;
    if (tplBtn) tplBtn.click();
    return;
  }
  if (action === 'part' && partType) {
    const handler = onSelectPartType || latestPlusMenuPartHandler;
    if (typeof handler === 'function') { handler(partType); return; }
    (document.querySelector('.quick-add-part-btn[data-part-type="' + partType + '"]') as HTMLButtonElement | null)?.click();
  }
}

function ensureBuilderPhaseAddDropdown(onSelectPartType?: (partType: string) => void): HTMLElement {
  if (typeof onSelectPartType === 'function') {
    latestPlusMenuPartHandler = onSelectPartType;
  }
  let menu = document.getElementById('builderPhaseAddDropdown');
  if (!menu) {
    menu = document.createElement('div');
    menu.id = 'builderPhaseAddDropdown';
    menu.className = 'builder-phase-add-dropdown no-clean-preview';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Add session item');
    menu.innerHTML = BUILDER_PLUS_MENU_ITEMS.map(item => {
      if (item.action === 'template') {
        return (
          '<button type="button" class="builder-phase-add-option" role="menuitem" data-add-action="template" data-template-id="' + escapeHtml(item.templateId) + '">' +
            '<span>' + escapeHtml(item.label) + '</span>' +
            '<span class="builder-phase-add-hint">' + escapeHtml(item.hint) + '</span>' +
          '</button>'
        );
      }
      return (
        '<button type="button" class="builder-phase-add-option" role="menuitem" data-add-action="part" data-part-type="' +
        escapeHtml(item.partType) +
        '">' +
          '<span>' + escapeHtml(item.label) + '</span>' +
        '</button>'
      );
    }).join('');
    document.body.appendChild(menu);

    menu.querySelectorAll('.builder-phase-add-option').forEach(node => {
      const optBtn = node as HTMLButtonElement;
      optBtn.onclick = e => {
        e.stopPropagation();
        closeBuilderPhaseAddDropdown();
        executePlusMenuSelection(optBtn.getAttribute('data-add-action') || '', optBtn.getAttribute('data-template-id') || 'standard', optBtn.getAttribute('data-part-type') || '');
      };
    });
  }

  if (!builderAddDropdownOutsideBound) {
    builderAddDropdownOutsideBound = true;
    document.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('#builderPhaseAddMenuBtn') || target.closest('#builderPhaseAddDropdown')) return;
      closeBuilderPhaseAddDropdown();
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeBuilderPhaseAddDropdown();
    });
  }

  return menu;
}

export function loadMovablePhaseOrder(): MovableBuilderPhaseKey[] {
  let raw: unknown = null;
  try {
    raw = JSON.parse(localStorage.getItem(BUILDER_PHASE_ORDER_STORAGE_KEY) || 'null');
  } catch {
    raw = null;
  }
  const seen = new Set<MovableBuilderPhaseKey>();
  const validSet = new Set<MovableBuilderPhaseKey>(DEFAULT_MOVABLE_PHASE_KEYS);
  const out: MovableBuilderPhaseKey[] = [];
  if (Array.isArray(raw)) {
    raw.forEach(item => {
      const k = String(item || '').trim() as MovableBuilderPhaseKey;
      if (validSet.has(k) && !seen.has(k)) {
        seen.add(k);
        out.push(k);
      }
    });
  }
  DEFAULT_MOVABLE_PHASE_KEYS.forEach(k => {
    if (!seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  });
  return out;
}

function saveMovablePhaseOrder(order: string[]): void {
  const validSet = new Set<MovableBuilderPhaseKey>(DEFAULT_MOVABLE_PHASE_KEYS);
  const seen = new Set<MovableBuilderPhaseKey>();
  const clean: MovableBuilderPhaseKey[] = [];
  order.forEach(k => {
    const typed = k as MovableBuilderPhaseKey;
    if (validSet.has(typed) && !seen.has(typed)) {
      seen.add(typed);
      clean.push(typed);
    }
  });
  DEFAULT_MOVABLE_PHASE_KEYS.forEach(k => {
    if (!seen.has(k)) clean.push(k);
  });
  try {
    localStorage.setItem(BUILDER_PHASE_ORDER_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
}

function getReconciledSessionTabOrder(parts: Array<Record<string, any>>, ctx: SessionPartsEditorContext): string[] {
  const customKeysInParts = new Set<string>();
  parts.forEach(p => {
    const tk = resolvePartTabKey(p);
    if (isCustomPartTabKey(tk)) customKeysInParts.add(tk);
  });

  const sessionOrder = typeof ctx.getBuilderTabOrder === 'function' ? ctx.getBuilderTabOrder() : [];
  const baseOrder = Array.isArray(sessionOrder) && sessionOrder.length > 0 ? sessionOrder : loadMovablePhaseOrder();

  const seen = new Set<string>();
  const out: string[] = [];
  baseOrder.forEach(rawKey => {
    const k = String(rawKey || '').trim();
    if (!k || k === 'attendance' || seen.has(k)) return;
    if (BUILTIN_MOVABLE_PHASE_SET.has(k) || customKeysInParts.has(k)) {
      seen.add(k);
      out.push(k);
    }
  });

  DEFAULT_MOVABLE_PHASE_KEYS.forEach(k => {
    if (!seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  });
  customKeysInParts.forEach(k => {
    if (!seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  });

  if (
    typeof ctx.setBuilderTabOrder === 'function' &&
    Array.isArray(sessionOrder) &&
    sessionOrder.length > 0 &&
    (out.length !== sessionOrder.length || out.some((k, idx) => sessionOrder[idx] !== k))
  ) {
    ctx.setBuilderTabOrder(out);
  }
  return out;
}

function isCustomMovablePhaseOrder(order: string[]): boolean {
  const builtInOnly = order.filter(k => BUILTIN_MOVABLE_PHASE_SET.has(k));
  const hasCustomFront = order.some(k => isCustomPartTabKey(k));
  return hasCustomFront || builtInOnly.some((k, idx) => DEFAULT_MOVABLE_PHASE_KEYS[idx] !== k);
}

function shiftMovablePhaseKey(
  key: string,
  delta: -1 | 1,
  ctx: SessionPartsEditorContext
): void {
  if (key === 'attendance') return;
  const parts = ctx.getCurrentSessionParts();
  const hiddenSet = new Set<string>(typeof ctx.getHiddenBuilderPhases === 'function' ? ctx.getHiddenBuilderPhases() : []);
  const order = getReconciledSessionTabOrder(parts, ctx);
  const visibleOrder = order.filter(k => !hiddenSet.has(k));
  const visIdx = visibleOrder.indexOf(key);
  if (visIdx < 0) return;
  const targetVisIdx = visIdx + delta;
  if (targetVisIdx < 0 || targetVisIdx >= visibleOrder.length) return;
  const neighborKey = visibleOrder[targetVisIdx];
  const fromIdx = order.indexOf(key);
  const toIdx = order.indexOf(neighborKey);
  if (fromIdx < 0 || toIdx < 0) return;
  order[fromIdx] = neighborKey;
  order[toIdx] = key;
  if (typeof ctx.setBuilderTabOrder === 'function') ctx.setBuilderTabOrder(order);
  saveMovablePhaseOrder(order);
  ctx.markSessionDirty(true);
  renderSessionPartsView(ctx);
  ctx.showToast(
    'Moved "' + getBuilderTabDisplayLabel(key, parts) + '" tab ' + (delta < 0 ? 'left' : 'right') + '.'
  );
}

function reorderMovablePhaseKey(
  fromKey: string,
  toKey: string,
  insertAfter: boolean,
  ctx: SessionPartsEditorContext
): void {
  if (fromKey === 'attendance' || toKey === 'attendance' || fromKey === toKey) return;
  const parts = ctx.getCurrentSessionParts();
  const order = getReconciledSessionTabOrder(parts, ctx);
  const fromIdx = order.indexOf(fromKey);
  const toIdx = order.indexOf(toKey);
  if (fromIdx < 0 || toIdx < 0) return;
  let targetIdx = insertAfter ? toIdx + 1 : toIdx;
  if (fromIdx < targetIdx) targetIdx -= 1;
  if (targetIdx === fromIdx || targetIdx < 0 || targetIdx >= order.length) return;
  const [moved] = order.splice(fromIdx, 1);
  order.splice(targetIdx, 0, moved);
  if (typeof ctx.setBuilderTabOrder === 'function') ctx.setBuilderTabOrder(order);
  saveMovablePhaseOrder(order);
  ctx.markSessionDirty(true);
  renderSessionPartsView(ctx);
  ctx.showToast('Moved "' + getBuilderTabDisplayLabel(fromKey, parts) + '" tab.');
}

export function shiftSessionPartByDeltaTask(
  partIdx: number,
  delta: -1 | 1,
  ctx: Pick<SessionPartsEditorContext, 'getCurrentSessionParts' | 'markSessionDirty' | 'renderSessionParts' | 'showToast'>
): void {
  const parts = ctx.getCurrentSessionParts();
  if (partIdx < 0 || partIdx >= parts.length) return;
  const targetIdx = partIdx + delta;
  if (targetIdx < 0 || targetIdx >= parts.length) return;
  const [movedPart] = parts.splice(partIdx, 1);
  parts.splice(targetIdx, 0, movedPart);
  ctx.markSessionDirty(true);
  ctx.renderSessionParts();
  ctx.showToast(
    'Moved "' +
      (movedPart.title || getSessionPartTypeDisplayLabel(movedPart.type)) +
      '" ' +
      (delta < 0 ? 'left' : 'right') +
      ' to position ' +
      (targetIdx + 1)
  );
}

export function reorderSessionPartsTask(
  fromIdx: number | null | undefined,
  toIdx: number | null | undefined,
  insertAfter: boolean,
  ctx: Pick<SessionPartsEditorContext, 'getCurrentSessionParts' | 'markSessionDirty' | 'renderSessionParts' | 'showToast'>
): void {
  const parts = ctx.getCurrentSessionParts();
  if (fromIdx === null || fromIdx === undefined || isNaN(fromIdx)) return;
  if (toIdx === null || toIdx === undefined || isNaN(toIdx)) return;
  if (fromIdx < 0 || fromIdx >= parts.length) return;
  let targetIdx = insertAfter ? toIdx + 1 : toIdx;
  if (fromIdx < targetIdx) targetIdx -= 1;
  if (targetIdx === fromIdx || targetIdx < 0 || targetIdx >= parts.length) return;
  const [movedPart] = parts.splice(fromIdx, 1);
  parts.splice(targetIdx, 0, movedPart);
  ctx.markSessionDirty(true);
  ctx.renderSessionParts();
  ctx.showToast(
    'Moved "' + (movedPart.title || getSessionPartTypeDisplayLabel(movedPart.type)) + '" to position ' + (targetIdx + 1)
  );
}

export function renderPlayerSessionOverviewCard(
  ctx: SessionPartsEditorContext,
  goalsList: ReturnType<typeof getActiveRosterGoalsSummary>
): void {
  const overviewEl = document.getElementById('playerSessionReadOnlyOverview');
  if (!overviewEl) return;
  const isPlayerView = ctx.currentUserRole === 'Player';
  if (!isPlayerView) {
    overviewEl.style.display = 'none';
    overviewEl.innerHTML = '';
    return;
  }

  const teams = Array.isArray(ctx.userTeams) && ctx.userTeams.length ? ctx.userTeams : ctx.activeTeamName ? [ctx.activeTeamName] : [];
  const sessions = [...(Array.isArray(ctx.savedSessions) ? ctx.savedSessions : [])].sort((a, b) =>
    String(b.date || '').localeCompare(String(a.date || ''))
  );
  const goalsChipsHtml =
    goalsList.length === 0
      ? '<span style="font-size:0.78rem;color:#64748b;">No active player goals posted for this squad yet.</span>'
      : goalsList
          .slice(0, 12)
          .map(
            g =>
              '<span class="tag-chip" style="background:#eff6ff;border-color:#bfdbfe;color:#0A2647;font-weight:700;">' +
              escapeHtml(g.text) +
              '</span>'
          )
          .join('');

  overviewEl.style.display = 'block';
  overviewEl.innerHTML =
    '<div class="card" style="border-left:5px solid #0A2647;">' +
      '<div class="card-header">' +
        '<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">' +
          '<span class="badge badge-navy">Player Read-Only View</span>' +
          '<strong style="font-size:0.95rem;color:#0A2647;">Session Plan, Team Focus &amp; Goals</strong>' +
        '</div>' +
        '<div id="playerSessionReviewSlot" style="display:flex;align-items:center;gap:8px;"></div>' +
      '</div>' +
      '<div class="card-body" style="display:flex;flex-direction:column;gap:12px;padding:14px 18px;">' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px;align-items:end;">' +
          '<div>' +
            '<label class="label">Your Assigned Team(s)</label>' +
            '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
              (teams.length === 0
                ? '<span style="font-size:0.78rem;color:#64748b;">No teams assigned</span>'
                : teams
                    .map(t => {
                      const active = t === ctx.activeTeamName;
                      return (
                        '<button type="button" class="btn btn-sm ' +
                        (active ? 'btn-primary' : 'btn-outline') +
                        ' player-switch-team-btn" data-team="' +
                        escapeHtml(t) +
                        '">' +
                        escapeHtml(t) +
                        '</button>'
                      );
                    })
                    .join('')) +
            '</div>' +
          '</div>' +
          '<div>' +
            '<label class="label" for="playerSessionPickerSelect">Select Training Session</label>' +
            '<select id="playerSessionPickerSelect" class="select">' +
              (sessions.length === 0
                ? '<option value="">No saved sessions posted yet</option>'
                : sessions
                    .map(
                      s =>
                        '<option value="' +
                        escapeHtml(s.id) +
                        '"' +
                        (s.id === ctx.currentEditingSessionId ? ' selected' : '') +
                        '>' +
                        escapeHtml((s.date || 'TBD') + ' • ' + (s.title || 'Training Session')) +
                        '</option>'
                    )
                    .join('')) +
            '</select>' +
          '</div>' +
        '</div>' +
        '<div style="border-top:1px solid #e2e8f0;padding-top:10px;">' +
          '<div style="font-size:0.72rem;font-weight:900;text-transform:uppercase;letter-spacing:0.04em;color:#0A2647;margin-bottom:6px;">Squad Session Goals &amp; Focus Areas</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:6px;">' + goalsChipsHtml + '</div>' +
        '</div>' +
      '</div>' +
    '</div>';

  overviewEl.querySelectorAll('.player-switch-team-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const nextTeam = btn.getAttribute('data-team') || '';
      if (nextTeam && typeof ctx.onSelectPlayerTeam === 'function') {
        ctx.onSelectPlayerTeam(nextTeam);
      }
    };
  });
  const sessSelect = document.getElementById('playerSessionPickerSelect') as HTMLSelectElement | null;
  if (sessSelect) {
    sessSelect.onchange = () => {
      if (sessSelect.value && typeof ctx.onSelectPlayerSessionId === 'function') {
        ctx.onSelectPlayerSessionId(sessSelect.value);
      }
    };
  }

  const reviewSlot = document.getElementById('playerSessionReviewSlot');
  if (reviewSlot) {
    const activeSessId = ctx.currentEditingSessionId && sessions.some(s => s.id === ctx.currentEditingSessionId)
      ? ctx.currentEditingSessionId
      : (sessions[0] && sessions[0].id) || null;
    if (activeSessId && typeof ctx.onTogglePlayerSessionReview === 'function') {
      const reviewed = Boolean(ctx.isCurrentSessionReviewed && ctx.isCurrentSessionReviewed(activeSessId));
      const revSum = ctx.getSessionReviewSummary ? ctx.getSessionReviewSummary(activeSessId) : null;
      reviewSlot.innerHTML =
        (revSum && revSum.playerCount > 0
          ? '<span style="font-size:0.72rem;font-weight:700;color:#64748b;">' + revSum.playerCount + ' player' + (revSum.playerCount === 1 ? '' : 's') + ' reviewed</span>'
          : '') +
        '<button type="button" id="playerToggleSessionReviewedBtn" class="btn btn-sm ' +
        (reviewed ? 'btn-emerald' : 'btn-outline') +
        '">' +
        (reviewed ? '&#10003; Session Reviewed' : '&#10003; Mark Session Reviewed') +
        '</button>';
      const revBtn = document.getElementById('playerToggleSessionReviewedBtn') as HTMLButtonElement | null;
      if (revBtn) {
        revBtn.onclick = () => ctx.onTogglePlayerSessionReview!(activeSessId);
      }
    } else {
      reviewSlot.innerHTML = '';
    }
  }
}

export function renderCoachSessionEngagementSummaryCard(
  ctx: SessionPartsEditorContext,
  parts: Array<SessionPart & Record<string, any>>
): void {
  const cardEl = document.getElementById('sessionEngagementSummaryCard');
  if (!cardEl) return;
  const isPlayerView = ctx.currentUserRole === 'Player';
  const savedSess =
    ctx.currentEditingSessionId && ctx.savedSessions.find(s => s.id === ctx.currentEditingSessionId);
  if (isPlayerView || !savedSess) {
    cardEl.style.display = 'none';
    cardEl.innerHTML = '';
    return;
  }

  const revSum = ctx.getSessionReviewSummary
    ? ctx.getSessionReviewSummary(savedSess.id)
    : { reviewers: [], totalCount: 0, playerCount: 0 };

  const videoItems: Array<{ title: string; totalWatches: number; uniqueWatchers: number }> = [];
  const seenVidTitles = new Set<string>();
  parts.forEach(part => {
    const hasVid = getDrillVideoMeta(part);
    if (hasVid) {
      const key = String(part.title || hasVid.url || '').trim().toLowerCase();
      if (key && !seenVidTitles.has(key)) {
        seenVidTitles.add(key);
        const w = ctx.getVideoWatchSummaryForItem ? ctx.getVideoWatchSummaryForItem(part) : { totalWatches: 0, uniqueWatchers: 0 };
        videoItems.push({
          title: String(part.title || 'Session Drill Clip'),
          totalWatches: w.totalWatches,
          uniqueWatchers: w.uniqueWatchers
        });
      }
    }
  });

  cardEl.style.display = 'block';
  cardEl.innerHTML =
    '<div class="card-header">' +
      '<div>' +
        '<h3 style="margin:0;font-size:0.95rem;font-weight:800;color:#0A2647;">Player Session Reviews &amp; Video Watch Tally</h3>' +
        '<p style="margin:2px 0 0;font-size:0.75rem;color:#64748b;">' +
          revSum.totalCount + ' session review' + (revSum.totalCount === 1 ? '' : 's') +
          (videoItems.length ? ' • ' + videoItems.reduce((s, v) => s + v.totalWatches, 0) + ' full video watch(es)' : '') +
        '</p>' +
      '</div>' +
      '<span class="badge ' + (revSum.totalCount > 0 ? 'badge-emerald' : 'badge-navy') + '">' +
        revSum.totalCount + ' Reviewed' +
      '</span>' +
    '</div>' +
    '<div class="card-body" style="display:flex;flex-direction:column;gap:10px;">' +
      (revSum.reviewers.length === 0
        ? '<div style="font-size:0.78rem;color:#64748b;">No players have marked this session plan reviewed yet.</div>'
        : '<div style="display:flex;flex-wrap:wrap;gap:6px;">' +
            revSum.reviewers
              .map(
                r =>
                  '<span class="tag-chip" style="background:#ecfdf5;border-color:#a7f3d0;color:#065f46;font-weight:700;">&#10003; ' +
                  escapeHtml(r.name || r.email) +
                  '</span>'
              )
              .join('') +
          '</div>') +
      (videoItems.length > 0
        ? '<div style="border-top:1px solid #e2e8f0;padding-top:8px;display:flex;flex-wrap:wrap;gap:8px;">' +
            videoItems
              .map(
                v =>
                  '<span class="badge badge-navy">' +
                  escapeHtml(v.title) +
                  ': ' +
                  v.totalWatches +
                  ' full watch' +
                  (v.totalWatches === 1 ? '' : 'es') +
                  (v.uniqueWatchers > 0 ? ' (' + v.uniqueWatchers + ' viewer' + (v.uniqueWatchers === 1 ? '' : 's') + ')' : '') +
                  '</span>'
              )
              .join('') +
          '</div>'
        : '') +
    '</div>';
}

export function renderSessionPartsView(ctx: SessionPartsEditorContext): void {
  ctx.renderSessionGameNotesBanner();
  const container = document.getElementById('sessionPartsContainer');
  const totalEl = document.getElementById('totalSessionMinutes');
  if (!container) return;
  const parts = ctx.getCurrentSessionParts();
  const isPlayerView = ctx.currentUserRole === 'Player';
  const goalsList = getActiveRosterGoalsSummary(ctx.rosterPlayers);
  renderPlayerSessionOverviewCard(ctx, goalsList);
  renderCoachSessionEngagementSummaryCard(ctx, parts);

  const isSavedReadOnly = Boolean(
    ctx.isSessionReadOnlyView &&
      ctx.currentEditingSessionId &&
      ctx.savedSessions.some(s => s.id === ctx.currentEditingSessionId)
  );
  const isReadOnly = isPlayerView || isSavedReadOnly;

  const hiddenPhasesList: MovableBuilderPhaseKey[] =
    typeof ctx.getHiddenBuilderPhases === 'function' ? ctx.getHiddenBuilderPhases() : [];
  const hiddenSet = new Set<string>(hiddenPhasesList);
  const orderedMovableKeys = getReconciledSessionTabOrder(parts, ctx);
  const visibleMovableKeys = orderedMovableKeys.filter(k => !hiddenSet.has(k));

  const phaseDefs: Array<{ key: string; label: string; locked?: boolean }> = isPlayerView
    ? visibleMovableKeys.map(k => ({ key: k, label: getBuilderTabDisplayLabel(k, parts) }))
    : [
        { key: 'attendance', label: BUILDER_PHASE_LABELS.attendance, locked: true },
        ...visibleMovableKeys.map(k => ({ key: k, label: getBuilderTabDisplayLabel(k, parts) }))
      ];

  let activePhase: string =
    typeof ctx.getActiveBuilderPhaseTab === 'function' ? ctx.getActiveBuilderPhaseTab() : 'teamtalk';
  if (isPlayerView && activePhase === 'attendance') {
    activePhase = visibleMovableKeys[0] || 'teamtalk';
    if (typeof ctx.setActiveBuilderPhaseTab === 'function') ctx.setActiveBuilderPhaseTab(activePhase);
  } else if (!phaseDefs.some(def => def.key === activePhase)) {
    activePhase = visibleMovableKeys[0] || (isPlayerView ? 'teamtalk' : 'attendance');
    if (typeof ctx.setActiveBuilderPhaseTab === 'function') ctx.setActiveBuilderPhaseTab(activePhase);
  }

  const countByPhase: Record<string, number> = {};
  parts.forEach(p => {
    const pk = resolvePartTabKey(p);
    countByPhase[pk] = (countByPhase[pk] || 0) + 1;
  });

  closeBuilderPhaseAddDropdown();
  const phaseTabsEl = document.getElementById('builderPhaseTabsBar');
  if (phaseTabsEl) {
    const movableIdxByKey = new Map<string, number>();
    visibleMovableKeys.forEach((k, i) => movableIdxByKey.set(k, i));
    const hasCustomTabsOrder = !isPlayerView && isCustomMovablePhaseOrder(orderedMovableKeys);
    const canShowPlusMenu = !isReadOnly;

    phaseTabsEl.innerHTML =
      phaseDefs
        .map(def => {
          const isActive = def.key === activePhase;
          const isLocked = Boolean(def.locked);
          const canMoveTabs = !isPlayerView && !isLocked;
          const movableIdx = movableIdxByKey.get(def.key) ?? -1;
          const canMoveLeft = canMoveTabs && movableIdx > 0;
          const canMoveRight = canMoveTabs && movableIdx >= 0 && movableIdx < visibleMovableKeys.length - 1;
          let badgeHtml = '';
          if (def.key === 'attendance') {
            const presentCnt = Array.isArray(ctx.rosterPlayers)
              ? ctx.rosterPlayers.filter(p => (p.attendanceStatus || (p.present ? 'present' : 'absent')) === 'present').length
              : 0;
            badgeHtml = '<span class="builder-phase-count-dot">' + presentCnt + '</span>';
          }
          return (
            '<div class="builder-phase-tab-item' +
            (isActive ? ' active' : '') +
            (isLocked ? ' is-locked' : '') +
            '" data-builder-phase="' +
            escapeHtml(def.key) +
            '"' +
            (canMoveTabs
              ? ' draggable="true" title="Drag left/right or use arrows to reorder tab"'
              : isLocked
                ? ' title="Attendance tab stays pinned first"'
                : '') +
            '>' +
              '<button type="button" class="builder-phase-tab-btn' +
              (isActive ? ' active' : '') +
              '" role="tab" aria-selected="' +
              (isActive ? 'true' : 'false') +
              '" data-builder-phase="' +
              escapeHtml(def.key) +
              '">' +
              escapeHtml(def.label) +
              badgeHtml +
              '</button>' +
              (canMoveTabs
                ? '<span class="builder-phase-tab-arrows">' +
                    '<button type="button" class="builder-tab-shift-btn" data-tab-key="' +
                    escapeHtml(def.key) +
                    '" data-tab-dir="-1" title="Move ' +
                    escapeHtml(def.label) +
                    ' tab left"' +
                    (canMoveLeft ? '' : ' disabled') +
                    '>&lsaquo;</button>' +
                    '<button type="button" class="builder-tab-shift-btn" data-tab-key="' +
                    escapeHtml(def.key) +
                    '" data-tab-dir="1" title="Move ' +
                    escapeHtml(def.label) +
                    ' tab right"' +
                    (canMoveRight ? '' : ' disabled') +
                    '>&rsaquo;</button>' +
                  '</span>'
                : '') +
            '</div>'
          );
        })
        .join('') +
      (hasCustomTabsOrder || canShowPlusMenu
        ? '<div class="builder-phase-tabs-right">' +
            (hasCustomTabsOrder
              ? '<button type="button" id="resetBuilderPhaseOrderBtn" class="builder-tab-reset-btn" title="Restore default tab order">Reset Tabs</button>'
              : '') +
            (canShowPlusMenu
              ? '<button type="button" id="builderPhaseAddMenuBtn" class="builder-phase-add-btn" aria-haspopup="menu" aria-expanded="false" title="Add session template or activity block">+</button>'
              : '') +
          '</div>'
        : '');

    phaseTabsEl.querySelectorAll('.builder-phase-tab-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const nextTab = btn.getAttribute('data-builder-phase');
        if (!nextTab) return;
        if (typeof ctx.setActiveBuilderPhaseTab === 'function') ctx.setActiveBuilderPhaseTab(nextTab);
        if (typeof ctx.updateEditingSessionUI === 'function') ctx.updateEditingSessionUI();
        renderSessionPartsView(ctx);
      };
    });

    phaseTabsEl.querySelectorAll('.builder-tab-shift-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = e => {
        e.stopPropagation();
        const key = btn.getAttribute('data-tab-key');
        const dir = parseInt(btn.getAttribute('data-tab-dir') || '0', 10);
        if (!key || (dir !== -1 && dir !== 1)) return;
        shiftMovablePhaseKey(key, dir, ctx);
      };
    });

    const resetTabsOrder = () => {
      saveMovablePhaseOrder([...DEFAULT_MOVABLE_PHASE_KEYS]);
      if (typeof ctx.setBuilderTabOrder === 'function') {
        ctx.setBuilderTabOrder([...DEFAULT_MOVABLE_PHASE_KEYS, ...orderedMovableKeys.filter(k => isCustomPartTabKey(k))]);
      }
      renderSessionPartsView(ctx);
      ctx.showToast('Restored default Session Builder tab order.');
    };
    const resetTabsBtn = document.getElementById('resetBuilderPhaseOrderBtn');
    if (resetTabsBtn) resetTabsBtn.onclick = resetTabsOrder;

    const addMenuBtn = document.getElementById('builderPhaseAddMenuBtn') as HTMLButtonElement | null;
    if (addMenuBtn) {
      addMenuBtn.onclick = e => {
        e.stopPropagation();
        const menuEl = ensureBuilderPhaseAddDropdown(ctx.onAddPartFromPlusMenu);
        const isCurrentlyOpen = menuEl.classList.contains('open');
        if (isCurrentlyOpen) {
          closeBuilderPhaseAddDropdown();
          return;
        }
        menuEl.classList.add('open');
        addMenuBtn.classList.add('open');
        addMenuBtn.setAttribute('aria-expanded', 'true');
        positionBuilderPhaseAddDropdown(addMenuBtn, menuEl);
      };
    }

    if (!isPlayerView) {
      phaseTabsEl.querySelectorAll('.builder-phase-tab-item:not(.is-locked)').forEach(node => {
        const itemEl = node as HTMLElement;
        const tabKey = itemEl.getAttribute('data-builder-phase');
        if (!tabKey || tabKey === 'attendance') return;
        itemEl.addEventListener('dragstart', e => {
          draggedPhaseTabKey = tabKey;
          const dt = (e as DragEvent).dataTransfer;
          if (dt) {
            dt.effectAllowed = 'move';
            dt.setData('application/x-afc-builder-tab', tabKey);
          }
          requestAnimationFrame(() => itemEl.classList.add('tab-dragging'));
        });
        itemEl.addEventListener('dragend', () => {
          draggedPhaseTabKey = null;
          phaseTabsEl.querySelectorAll('.builder-phase-tab-item').forEach(el =>
            el.classList.remove('tab-dragging', 'drag-over-left', 'drag-over-right')
          );
        });
        itemEl.addEventListener('dragover', e => {
          if (!draggedPhaseTabKey || draggedPhaseTabKey === tabKey) return;
          e.preventDefault();
          const rect = itemEl.getBoundingClientRect();
          const insertAfter = (e as DragEvent).clientX >= rect.left + rect.width / 2;
          itemEl.classList.toggle('drag-over-right', insertAfter);
          itemEl.classList.toggle('drag-over-left', !insertAfter);
        });
        itemEl.addEventListener('dragleave', () => {
          itemEl.classList.remove('drag-over-left', 'drag-over-right');
        });
        itemEl.addEventListener('drop', e => {
          if (!draggedPhaseTabKey || draggedPhaseTabKey === tabKey) return;
          e.preventDefault();
          e.stopPropagation();
          const fromKey = draggedPhaseTabKey;
          draggedPhaseTabKey = null;
          const rect = itemEl.getBoundingClientRect();
          const insertAfter = (e as DragEvent).clientX >= rect.left + rect.width / 2;
          phaseTabsEl.querySelectorAll('.builder-phase-tab-item').forEach(el =>
            el.classList.remove('tab-dragging', 'drag-over-left', 'drag-over-right')
          );
          reorderMovablePhaseKey(fromKey, tabKey, insertAfter, ctx);
        });
      });
    }

    const presentCnt = Array.isArray(ctx.rosterPlayers) ? ctx.rosterPlayers.filter(p => (p.attendanceStatus || (p.present ? 'present' : 'absent')) === 'present').length : 0;
    enhanceBuilderPhaseTabsForMobile(phaseTabsEl, {
      phaseDefs, activePhase, presentCount: presentCnt, countByPhase, canShowPlusMenu: !isPlayerView,
      fullScreen: true, canReorder: !isPlayerView, hasCustomOrder: hasCustomTabsOrder, plusMenuItems: MOBILE_SECTION_ADD_ITEMS,
      onSelectPhase: nextTab => { ctx.setActiveBuilderPhaseTab?.(nextTab); ctx.updateEditingSessionUI?.(); renderSessionPartsView(ctx); },
      onMovePhase: (key, delta) => shiftMovablePhaseKey(key, delta, ctx),
      onReorderPhase: (fromKey, toKey, after) => reorderMovablePhaseKey(fromKey, toKey, after, ctx),
      onResetOrder: resetTabsOrder,
      onSelectPlusItem: item => executePlusMenuSelection(item.action, item.templateId || 'standard', item.partType || '', ctx.onAddPartFromPlusMenu)
    });
  }

  // Sync Attendance Card visibility with the active horizontal phase tab (#builderAddPartCard stays hidden)
  const attCardEl = document.getElementById('sessionAttendanceCard');
  if (attCardEl) {
    attCardEl.style.display = !isPlayerView && activePhase === 'attendance' ? 'block' : 'none';
  }
  const addPartCardEl = document.getElementById('builderAddPartCard');
  if (addPartCardEl) {
    addPartCardEl.style.display = 'none';
  }
  const engSummaryEl = document.getElementById('sessionEngagementSummaryCard');
  if (engSummaryEl && engSummaryEl.innerHTML.trim()) {
    engSummaryEl.style.display = !isPlayerView && activePhase === 'attendance' ? 'block' : 'none';
  }

  const activePhasePartsCount = countByPhase[activePhase] || 0;

  let totalMins = 0;

  const removeTabFromSession = (keyToRemove: string) => {
    if (!keyToRemove || keyToRemove === 'attendance') return;
    const removedLabel = getBuilderTabDisplayLabel(keyToRemove, parts);
    for (let i = parts.length - 1; i >= 0; i--) {
      if (resolvePartTabKey(parts[i]) === keyToRemove) {
        parts.splice(i, 1);
      }
    }
    if (isCustomPartTabKey(keyToRemove)) {
      if (typeof ctx.setBuilderTabOrder === 'function') {
        ctx.setBuilderTabOrder(orderedMovableKeys.filter(k => k !== keyToRemove));
      }
    } else {
      const nextHidden = Array.from(
        new Set<MovableBuilderPhaseKey>([...hiddenPhasesList, keyToRemove as MovableBuilderPhaseKey])
      );
      if (typeof ctx.setHiddenBuilderPhases === 'function') {
        ctx.setHiddenBuilderPhases(nextHidden);
      }
    }
    if (activePhase === keyToRemove) {
      const curIdx = visibleMovableKeys.indexOf(keyToRemove);
      const remainingVisible = visibleMovableKeys.filter(k => k !== keyToRemove);
      const fallbackTab: string =
        remainingVisible[curIdx] ||
        remainingVisible[curIdx - 1] ||
        remainingVisible[0] ||
        (isPlayerView ? 'teamtalk' : 'attendance');
      if (typeof ctx.setActiveBuilderPhaseTab === 'function') {
        ctx.setActiveBuilderPhaseTab(fallbackTab);
      }
    }
    ctx.markSessionDirty(true);
    if (typeof ctx.updateEditingSessionUI === 'function') ctx.updateEditingSessionUI();
    renderSessionPartsView(ctx);
    ctx.showToast(
      'Removed "' + removedLabel + '" from today\'s session plan. Use + to add it back.'
    );
  };

  if (parts.length === 0) {
    if (activePhase === 'attendance') {
      container.innerHTML = '';
    } else {
      const activeLabel = getBuilderTabDisplayLabel(activePhase, parts);
      container.innerHTML = isPlayerView
        ? '<div class="card" style="margin-bottom:16px;padding:24px;text-align:center;border:1px solid #cbd5e1;background:#f8fafc;">' +
            '<div style="font-size:0.95rem;font-weight:800;color:#0A2647;margin-bottom:4px;">No session activities posted for this session yet</div>' +
            '<div style="font-size:0.78rem;color:#64748b;">Pick another training date above or check Calendar for upcoming sessions.</div>' +
          '</div>'
        : '<div class="card no-clean-preview" style="margin-bottom:16px;padding:24px;text-align:center;border:2px dashed #cbd5e1;background:#f8fafc;">' +
            '<div style="font-size:0.95rem;font-weight:800;color:#0A2647;margin-bottom:6px;">No ' +
            escapeHtml(activeLabel) +
            ' block added yet</div>' +
            '<div style="font-size:0.78rem;color:#64748b;margin-bottom:14px;">Add this phase block now, search the Drill Library, or load the Standard Template from the toolbar.</div>' +
            '<div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;">' +
              (activePhase === 'scrimmage'
                ? '<button type="button" class="btn btn-emerald btn-sm empty-phase-add-btn" data-add-type="scrimmage">+ Add Scrimmage Board</button>'
                : '<button type="button" class="btn btn-emerald btn-sm empty-phase-add-btn" data-add-type="' +
                  escapeHtml(activePhase) +
                  '">+ Add ' +
                  escapeHtml(getSessionPartTypeDisplayLabel(activePhase)) +
                  ' Block</button>') +
              '<button type="button" class="btn btn-primary btn-sm load-standard-template-inline-btn">&#128203; Load Standard Template</button>' +
              (!isReadOnly
                ? '<button type="button" class="btn btn-outline btn-sm remove-empty-phase-tab-btn" data-tab-key="' +
                  escapeHtml(activePhase) +
                  '">Remove ' +
                  escapeHtml(activeLabel) +
                  ' Tab</button>'
                : '') +
            '</div>' +
          '</div>';
    }
    if (totalEl) totalEl.textContent = '0';
    const inlineTplBtn = container.querySelector('.load-standard-template-inline-btn') as HTMLButtonElement | null;
    if (inlineTplBtn && !isPlayerView) {
      inlineTplBtn.onclick = () => {
        document.dispatchEvent(new CustomEvent('afc:apply-structure-template', { detail: { templateId: 'standard' } }));
      };
    }
    container.querySelectorAll('.empty-phase-add-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const addType = btn.getAttribute('data-add-type') || activePhase;
        const quickBtn = document.querySelector('.quick-add-part-btn[data-part-type="' + addType + '"]') as HTMLButtonElement | null;
        if (quickBtn) quickBtn.click();
      };
    });
    container.querySelectorAll('.remove-empty-phase-tab-btn').forEach(node => {
      const btn = node as HTMLButtonElement;
      btn.onclick = () => {
        const key = btn.getAttribute('data-tab-key') || activePhase;
        removeTabFromSession(key);
      };
    });
    return;
  }

  const canSaveScrimmageOnly = !isPlayerView && isSavedReadOnly;
  const scrimmageReadOnly = isPlayerView ? true : isReadOnly && !ctx.scrimmageEditUnlocked;

  const cardsHtml = parts
    .map((part: SessionPart & Record<string, any>, idx: number) => {
      totalMins += Number(part.duration || 0);
      const partTabKey = resolvePartTabKey(part);
      const isPhaseVisible = partTabKey === activePhase;
      const gifRes = resolveDrillMediaCandidates({
        gifUrl: part.gifUrl,
        driveFileId: part.driveFileId,
        driveFileName: part.driveFileName,
        title: part.title
      });
      const resolvedGif = gifRes.candidates[0] || '';
      const typeLower = String(part.type || '').toLowerCase();
      const isTeamTalk = isTeamTalkPart(part);
      const isScrimmage = typeLower === 'scrimmage';
      const isWarmup =
        typeLower === 'warmup' ||
        /warm[\s-]?up/i.test(typeLower) ||
        /warm[\s-]?up/i.test(String(part.title || ''));
      const showMediaBox = !isTeamTalk && (Boolean(resolvedGif) || (!isScrimmage && !isWarmup));
      const partVidMeta = !isTeamTalk ? getDrillVideoMeta(part) : null;
      const partCreatorTagHtml = !isTeamTalk ? renderDrillCreatorTagHtml(part) : '';

      let bodyHtml = '';
      if (isTeamTalk) {
        bodyHtml = renderTeamTalkBodyHtml(part, idx, isReadOnly, goalsList);
      } else {
        const notesLabel = isWarmup ? 'Dynamics' : 'Setup &amp; Rules';
        const partExtraLinksHtml = renderDrillExtraLinksHtml(part.extraLinks || '');
        const hasAnyMedia = Boolean(resolvedGif) || Boolean(partVidMeta);
        const effectiveMediaBox = isReadOnly ? hasAnyMedia : showMediaBox || Boolean(partVidMeta);
        const partVarChipsHtml = renderDrillVariationChipsHtml(part, 'part-var-chip-btn', 'data-part-vid-idx', idx);
        const mediaSlotHtml =
          (partVidMeta ? renderDrillVideoThumbHtml(part, 'data-part-vid-idx="' + idx + '"') : '') +
          partVarChipsHtml +
          (resolvedGif
            ? '<div class="gif-preview-wrap session-part-gif-wrap" data-part-idx="' + idx + '">' +
                '<img src="' + escapeHtml(resolvedGif) + '" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-raw-path="' + escapeHtml(part.gifUrl || '') + '" data-drive-id="' + escapeHtml(gifRes.driveFileId || part.driveFileId || '') + '" data-drive-name="' + escapeHtml(part.driveFileName || '') + '" data-drill-title="' + escapeHtml(part.title || '') + '" data-fallback-step="0" onerror="handleDrillGifError(this, this.getAttribute(\'data-raw-path\'))" alt="Drill GIF" class="gif-preview-img">' +
                '<span class="gif-enlarge-hint no-clean-preview">&#128269; Click to Enlarge</span>' +
              '</div>'
            : !hasAnyMedia
              ? '<div style="padding:24px;color:#64748b;font-size:0.8rem;">No GIF diagram or video attached</div>'
              : '');

        const cpReadonlyHtml = renderBulletListHtml(part.coachingPoints, { boxClass: 'readonly-bullet-box cp-accent' });
        const notesReadonlyHtml = renderBulletListHtml(part.notes, { boxClass: 'readonly-bullet-box' });

        const pointsSectionHtml = isReadOnly
          ? cpReadonlyHtml
            ? '<div><label class="label">Coaching Points</label>' + cpReadonlyHtml + '</div>'
            : ''
          : '<div><label class="label">Coaching Points</label><div class="part-bullet-mount" data-part-idx="' + idx + '" data-field="coachingPoints"></div></div>';

        const notesSectionHtml = isReadOnly
          ? notesReadonlyHtml
            ? '<div><label class="label">' + notesLabel + '</label>' + notesReadonlyHtml + '</div>'
            : ''
          : '<div><label class="label">' + notesLabel + '</label><div class="part-bullet-mount" data-part-idx="' + idx + '" data-field="notes"></div></div>';

        const hiddenBuiltinCount = loadHiddenBuiltinWarmupIds().length;
        const warmupTemplateBarHtml =
          isWarmup && !isReadOnly
            ? '<div class="warmup-template-bar no-clean-preview">' +
                '<span class="warmup-template-label">Warm-Up Preset</span>' +
                '<select class="select warmup-template-select" data-part-idx="' + idx + '" aria-label="Choose a reusable warm-up template">' +
                  '<option value="">Select a saved warm-up template...</option>' +
                  getAllWarmupTemplates()
                    .map(tpl =>
                      '<option value="' + escapeHtml(tpl.id) + '">' +
                        escapeHtml((tpl.isCustom ? '★ ' : '') + tpl.label) +
                      '</option>'
                    )
                    .join('') +
                '</select>' +
                '<button type="button" class="btn btn-outline btn-sm apply-warmup-template-btn" data-part-idx="' + idx + '">Apply Preset</button>' +
                '<button type="button" class="btn btn-outline btn-sm clear-warmup-activity-btn" data-part-idx="' + idx + '" title="Clear current warm-up title, coaching points, and dynamics">Clear</button>' +
                '<button type="button" class="btn btn-outline btn-sm save-warmup-template-btn" data-part-idx="' + idx + '">+ Save Preset</button>' +
                '<button type="button" class="btn btn-outline btn-sm remove-warmup-template-btn" data-part-idx="' + idx + '" title="Remove selected custom or built-in warm-up preset" style="color:#dc2626;border-color:#fca5a5;">Remove Preset</button>' +
                (hiddenBuiltinCount > 0
                  ? '<button type="button" class="btn btn-outline btn-sm restore-warmup-presets-btn" title="Restore dismissed built-in warm-up presets">Restore Built-Ins (' + hiddenBuiltinCount + ')</button>'
                  : '') +
              '</div>'
            : '';

        if (isReadOnly) {
          const hasPointsOrLinks = Boolean(pointsSectionHtml || notesSectionHtml || partExtraLinksHtml);
          bodyHtml = effectiveMediaBox
            ? '<div class="part-body">' +
                '<div class="gif-drop-box">' + mediaSlotHtml + '</div>' +
                '<div style="display:flex;flex-direction:column;gap:10px;">' +
                  (hasPointsOrLinks
                    ? pointsSectionHtml + notesSectionHtml + partExtraLinksHtml
                    : '<div class="readonly-bullet-box" style="color:#64748b;font-size:0.8rem;">No coaching bullets added.</div>') +
                '</div>' +
              '</div>'
            : hasPointsOrLinks
              ? '<div class="part-body no-media">' +
                  pointsSectionHtml +
                  notesSectionHtml +
                  (partExtraLinksHtml ? '<div style="grid-column:1 / -1;">' + partExtraLinksHtml + '</div>' : '') +
                '</div>'
              : '';
        } else {
          bodyHtml =
            warmupTemplateBarHtml +
            (effectiveMediaBox
              ? '<div class="part-body">' +
                  '<div class="gif-drop-box">' + mediaSlotHtml + '</div>' +
                  '<div style="display:flex;flex-direction:column;gap:10px;">' +
                    pointsSectionHtml +
                    notesSectionHtml +
                    partExtraLinksHtml +
                  '</div>' +
                '</div>'
              : '<div class="part-body no-media">' +
                  pointsSectionHtml +
                  notesSectionHtml +
                  (partExtraLinksHtml ? '<div style="grid-column:1 / -1;">' + partExtraLinksHtml + '</div>' : '') +
                '</div>');
        }
      }

      const scrimmagePanelHtml = isScrimmage
        ? renderScrimmagePanelHtml(part, idx, scrimmageReadOnly, ctx, canSaveScrimmageOnly)
        : '';

      const roleStr = String(ctx.currentUserRole || '');
      const canModPartComments =
        roleStr === 'Club Admin' || roleStr === 'Head Coach' || roleStr === 'Assistant Coach';
      const hasLoggedInUser = Boolean(typeof ctx.getCurrentUser === 'function' ? ctx.getCurrentUser() : roleStr);
      const sessionScopeTag = ctx.currentEditingSessionId || 'draft';
      const partCommentsHtml =
        !isTeamTalk && !isScrimmage
          ? renderDrillCommentsPanelHtml({
              scopeKey: 'builder:' + sessionScopeTag + ':' + (part.id || idx),
              sessionId: ctx.currentEditingSessionId,
              itemIdx: idx,
              item: part,
              clubEngagement: typeof ctx.getClubEngagement === 'function' ? ctx.getClubEngagement() : null,
              canModerate: canModPartComments,
              canPost: hasLoggedInUser && roleStr === 'Player'
            })
          : '';

      return (
        '<div class="session-part-card' +
        (isTeamTalk ? ' teamtalk-part-card' : '') +
        (isPhaseVisible ? '' : ' phase-hidden') +
        '" data-part-idx="' +
        idx +
        '">' +
          '<div class="part-header part-header-stacked"' + (isReadOnly ? ' style="cursor:default;"' : ' draggable="true" data-part-idx="' + idx + '" title="Drag header or type badge to reorder this part"') + '>' +
            '<div class="part-header-top-row">' +
              '<div class="part-header-badges">' +
                '<span class="' + (isReadOnly ? '' : 'part-drag-handle') + '" data-part-idx="' + idx + '" style="display:inline-flex;align-items:center;gap:6px;">' +
                  (!isReadOnly ? '<span class="part-drag-grip" aria-hidden="true">&#8942;&#8942;</span>' : '') +
                  '<span class="badge badge-navy">' + escapeHtml(getSessionPartTypeDisplayLabel(part.type)) + '</span>' +
                '</span>' +
                (partVidMeta ? '<span class="badge badge-red">' + partVidMeta.badgeText + '</span>' : '') +
                partCreatorTagHtml +
              '</div>' +
              (!isReadOnly
                ? '<button type="button" class="btn btn-danger btn-sm remove-part-btn no-clean-preview" data-part-idx="' + idx + '" aria-label="Delete block">&times;</button>'
                : '') +
            '</div>' +
            '<div class="part-header-title-row">' +
              (isReadOnly
                ? '<div class="part-title-readonly">' + escapeHtml(part.title || getSessionPartTypeDisplayLabel(part.type)) + '</div>'
                : '<input type="text" class="part-title-input" data-part-idx="' + idx + '" value="' + escapeHtml(part.title || '') + '" placeholder="Block title">') +
            '</div>' +
            '<div class="part-header-duration-row">' +
              (isReadOnly
                ? '<span class="part-dur-readonly">Duration: ' + (part.duration || 15) + ' min</span>'
                : '<label class="duration-pill part-duration-full"><span class="part-dur-label">Duration</span><span class="part-dur-input-group"><input type="number" class="part-dur-input" data-part-idx="' + idx + '" value="' + (part.duration || 15) + '" min="1" max="120"> <span>min</span></span></label>') +
            '</div>' +
            ((!isReadOnly && (!isScrimmage && !isTeamTalk || parts.length > 1))
              ? '<div class="part-header-actions-row no-clean-preview">' +
                  (!isScrimmage && !isTeamTalk
                    ? '<button type="button" class="btn btn-outline btn-sm pick-drill-for-part-btn" data-part-idx="' + idx + '">&#128218; Pick Drill</button>'
                    : '') +
                  (parts.length > 1
                    ? '<span class="part-order-arrows">' +
                        '<button type="button" class="btn btn-outline btn-sm part-move-shift-btn" data-part-idx="' +
                        idx +
                        '" data-part-dir="-1" title="Move piece earlier (left)"' +
                        (idx === 0 ? ' disabled' : '') +
                        '>&lsaquo;</button>' +
                        '<button type="button" class="btn btn-outline btn-sm part-move-shift-btn" data-part-idx="' +
                        idx +
                        '" data-part-dir="1" title="Move piece later (right)"' +
                        (idx === parts.length - 1 ? ' disabled' : '') +
                        '>&rsaquo;</button>' +
                      '</span>'
                    : '') +
                '</div>'
              : '') +
          '</div>' +
          bodyHtml +
          partCommentsHtml +
          scrimmagePanelHtml +
        '</div>'
      );
    })
    .join('');

  const activePhaseDisplayLabel = getBuilderTabDisplayLabel(activePhase, parts);
  const emptyPhaseNoticeHtml =
    activePhase !== 'attendance' && activePhasePartsCount === 0
      ? '<div class="card no-clean-preview" style="margin-bottom:16px;padding:22px;text-align:center;border:2px dashed #cbd5e1;background:#f8fafc;">' +
          '<div style="font-size:0.95rem;font-weight:800;color:#0A2647;margin-bottom:6px;">No ' +
          escapeHtml(activePhaseDisplayLabel) +
          ' activities in this session yet</div>' +
          (isReadOnly
            ? '<div style="font-size:0.78rem;color:#64748b;margin-bottom:10px;">Switch horizontal phase tabs above to view populated phases.</div>' +
              (!document.body?.classList.contains('player-readonly-mode')
                ? '<button type="button" class="btn btn-emerald btn-sm empty-phase-unlock-edit-btn">&#9998; Edit Session</button>'
                : '')
            : '<div style="font-size:0.78rem;color:#64748b;margin-bottom:12px;">Add a ' +
              escapeHtml(activePhaseDisplayLabel) +
              ' block directly or pull a drill from the library.</div>' +
              '<div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;">' +
                (activePhase === 'scrimmage'
                  ? '<button type="button" class="btn btn-emerald btn-sm empty-phase-add-btn" data-add-type="scrimmage">+ Add Scrimmage Board</button>'
                  : '<button type="button" class="btn btn-emerald btn-sm empty-phase-add-btn" data-add-type="' +
                    escapeHtml(activePhase) +
                    '">+ Add ' +
                    escapeHtml(getSessionPartTypeDisplayLabel(activePhase)) +
                    ' Block</button>') +
                (activePhase !== 'teamtalk'
                  ? '<button type="button" class="btn btn-primary btn-sm empty-phase-pick-drill-btn" data-preset-cat="' +
                    escapeHtml(getSessionPartTypeDisplayLabel(activePhase)) +
                    '">&#128218; Pick Drill From Library</button>'
                  : '') +
                '<button type="button" class="btn btn-outline btn-sm remove-empty-phase-tab-btn" data-tab-key="' +
                escapeHtml(activePhase) +
                '">Remove ' +
                escapeHtml(activePhaseDisplayLabel) +
                ' Tab</button>' +
              '</div>') +
        '</div>'
      : '';

  container.innerHTML = emptyPhaseNoticeHtml + cardsHtml;

  if (totalEl) totalEl.textContent = String(totalMins);

  container.querySelectorAll('.empty-phase-unlock-edit-btn').forEach(node => {
    (node as HTMLButtonElement).onclick = () => { document.getElementById('editSavedSessionBtn')?.click(); };
  });

  container.querySelectorAll('.empty-phase-add-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const addType = btn.getAttribute('data-add-type') || activePhase;
      const quickBtn = document.querySelector('.quick-add-part-btn[data-part-type="' + addType + '"]') as HTMLButtonElement | null;
      if (quickBtn) quickBtn.click();
    };
  });
  container.querySelectorAll('.empty-phase-pick-drill-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const preset = btn.getAttribute('data-preset-cat') || '';
      ctx.openInBuilderDrillDrawer({ targetPartIdx: -1, presetCategory: preset });
    };
  });
  container.querySelectorAll('.remove-empty-phase-tab-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const key = btn.getAttribute('data-tab-key') || activePhase;
      removeTabFromSession(key);
    };
  });

  if (!isReadOnly) {
    container.querySelectorAll('.part-bullet-mount').forEach(mountEl => {
      const pIdx = parseInt(mountEl.getAttribute('data-part-idx') || '-1', 10);
      const field = mountEl.getAttribute('data-field');
      const partObj = parts[pIdx];
      if (!partObj || !field) return;
      const isDyn = (partObj.type || '').toLowerCase() === 'warmup' && field === 'notes';
      mountBulletEditor(mountEl as HTMLElement, partObj[field] || '', {
        placeholderMain:
          field === 'coachingPoints'
            ? 'Add coaching point (e.g. Open body shape on first touch)...'
            : isDyn
              ? 'Add warm-up dynamic...'
              : 'Add setup or rule...',
        placeholderSub: 'Add subpoint detail...',
        onChange: serializedVal => {
          if (parts[pIdx]) {
            parts[pIdx][field] = serializedVal;
            ctx.markSessionDirty(true);
          }
        }
      });
    });

    const clearPartDropHighlights = () => {
      container.querySelectorAll('.session-part-card').forEach(c => {
        c.classList.remove('drag-over-top', 'drag-over-bottom', 'part-dragging');
      });
    };

    container.querySelectorAll('.part-header').forEach(node => {
      const headerEl = node as HTMLElement;
      const partIdx = parseInt(headerEl.dataset.partIdx || '-1', 10);
      const cardEl = headerEl.closest('.session-part-card');
      if (!cardEl) return;

      headerEl.addEventListener('mousedown', e => {
        const target = e.target as HTMLElement | null;
        const isInteractiveControl = Boolean(target && target.closest('button, select, input, textarea, a, [contenteditable="true"]'));
        headerEl.setAttribute('draggable', isInteractiveControl ? 'false' : 'true');
      });
      headerEl.addEventListener('mouseup', () => headerEl.setAttribute('draggable', 'true'));
      headerEl.addEventListener('dragstart', e => {
        const target = e.target as HTMLElement | null;
        if (target && target.closest && target.closest('button, select, input, textarea, [contenteditable="true"]')) {
          e.preventDefault();
          return;
        }
        ctx.setDraggedPartIdx(partIdx);
        const dt = (e as DragEvent).dataTransfer;
        if (dt) {
          dt.effectAllowed = 'move';
          dt.setData('application/x-afc-session-part', String(partIdx));
          if (typeof dt.setDragImage === 'function') {
            try { dt.setDragImage(cardEl, 28, 22); } catch { /* ignore */ }
          }
        }
        requestAnimationFrame(() => cardEl.classList.add('part-dragging'));
      });
      headerEl.addEventListener('dragend', () => {
        ctx.setDraggedPartIdx(null);
        headerEl.setAttribute('draggable', 'true');
        clearPartDropHighlights();
      });
    });

    container.querySelectorAll('.part-drag-handle').forEach(node => {
      const handleEl = node as HTMLElement;
      const fromIdx = parseInt(handleEl.dataset.partIdx || '-1', 10);
      let touchHoverIdx: number | null = null;
      let touchInsertAfter = false;
      handleEl.addEventListener('touchstart', () => {
        ctx.setDraggedPartIdx(fromIdx);
        touchHoverIdx = null;
        const cardEl = handleEl.closest('.session-part-card');
        if (cardEl) cardEl.classList.add('part-dragging');
      }, { passive: true });
      handleEl.addEventListener('touchmove', e => {
        if (ctx.getDraggedPartIdx() === null) return;
        const pt = (e as TouchEvent).touches && (e as TouchEvent).touches[0];
        if (!pt) return;
        e.preventDefault();
        const elUnder = document.elementFromPoint(pt.clientX, pt.clientY);
        const hoveredCard = elUnder && (elUnder.closest('.session-part-card') as HTMLElement | null);
        container.querySelectorAll('.session-part-card').forEach(c => c.classList.remove('drag-over-top', 'drag-over-bottom'));
        if (hoveredCard) {
          const toIdx = parseInt(hoveredCard.dataset.partIdx || '-1', 10);
          if (!isNaN(toIdx) && toIdx !== fromIdx) {
            const rect = hoveredCard.getBoundingClientRect();
            touchInsertAfter = pt.clientY >= rect.top + rect.height / 2;
            touchHoverIdx = toIdx;
            hoveredCard.classList.add(touchInsertAfter ? 'drag-over-bottom' : 'drag-over-top');
            return;
          }
        }
        touchHoverIdx = null;
      }, { passive: false });
      handleEl.addEventListener('touchend', () => {
        const targetIdx = touchHoverIdx;
        const insertAfter = touchInsertAfter;
        ctx.setDraggedPartIdx(null);
        touchHoverIdx = null;
        clearPartDropHighlights();
        if (targetIdx !== null && targetIdx !== fromIdx) {
          reorderSessionPartsTask(fromIdx, targetIdx, insertAfter, ctx);
        }
      });
    });

    container.querySelectorAll('.session-part-card').forEach(node => {
      const cardEl = node as HTMLElement;
      const toIdx = parseInt(cardEl.dataset.partIdx || '-1', 10);
      cardEl.addEventListener('dragover', e => {
        const dragged = ctx.getDraggedPartIdx();
        if (dragged === null) return;
        e.preventDefault();
        if ((e as DragEvent).dataTransfer) (e as DragEvent).dataTransfer!.dropEffect = 'move';
        if (dragged === toIdx) {
          cardEl.classList.remove('drag-over-top', 'drag-over-bottom');
          return;
        }
        const rect = cardEl.getBoundingClientRect();
        const insertAfter = (e as DragEvent).clientY >= rect.top + rect.height / 2;
        cardEl.classList.toggle('drag-over-bottom', insertAfter);
        cardEl.classList.toggle('drag-over-top', !insertAfter);
      });
      cardEl.addEventListener('dragleave', e => {
        if (ctx.getDraggedPartIdx() === null) return;
        const rel = (e as DragEvent).relatedTarget as Node | null;
        if (!rel || !cardEl.contains(rel)) cardEl.classList.remove('drag-over-top', 'drag-over-bottom');
      });
      cardEl.addEventListener('drop', e => {
        const fromIdx = ctx.getDraggedPartIdx();
        if (fromIdx === null) return;
        e.preventDefault(); e.stopPropagation();
        const rect = cardEl.getBoundingClientRect();
        const insertAfter = (e as DragEvent).clientY >= rect.top + rect.height / 2;
        ctx.setDraggedPartIdx(null);
        clearPartDropHighlights();
        reorderSessionPartsTask(fromIdx, toIdx, insertAfter, ctx);
      });
    });
  }

  container.querySelectorAll('.part-title-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.onchange = () => {
      parts[parseInt(inp.dataset.partIdx || '-1', 10)].title = inp.value;
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });
  container.querySelectorAll('.part-dur-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.onchange = () => {
      parts[parseInt(inp.dataset.partIdx || '-1', 10)].duration = parseInt(inp.value, 10) || 10;
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });
  container.querySelectorAll('.part-cp-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.oninput = () => {
      parts[parseInt(inp.dataset.partIdx || '-1', 10)].coachingPoints = inp.value;
      ctx.markSessionDirty(true);
    };
  });
  container.querySelectorAll('.part-notes-input').forEach(node => {
    const inp = node as HTMLInputElement;
    inp.oninput = () => {
      parts[parseInt(inp.dataset.partIdx || '-1', 10)].notes = inp.value;
      ctx.markSessionDirty(true);
    };
  });
  container.querySelectorAll('.part-move-shift-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const dir = parseInt(btn.getAttribute('data-part-dir') || '0', 10);
      if (pIdx < 0 || (dir !== -1 && dir !== 1)) return;
      shiftSessionPartByDeltaTask(pIdx, dir, ctx);
    };
  });
  container.querySelectorAll('.pick-drill-for-part-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const partObj = parts[pIdx];
      const pType = partObj ? String(partObj.type || '') : '';
      ctx.openInBuilderDrillDrawer({ targetPartIdx: pIdx, presetCategory: pType });
    };
  });
  container.querySelectorAll('.apply-warmup-template-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const partObj = parts[pIdx];
      const sel = container.querySelector('.warmup-template-select[data-part-idx="' + pIdx + '"]') as HTMLSelectElement | null;
      const tplId = sel ? sel.value : '';
      if (!partObj || !tplId) {
        ctx.showToast('Choose a warm-up template from the list first.');
        return;
      }
      const tpl = getAllWarmupTemplates().find(t => t.id === tplId);
      if (!tpl) return;
      partObj.title = tpl.title;
      partObj.duration = tpl.duration;
      partObj.coachingPoints = tpl.coachingPoints;
      partObj.notes = tpl.notes;
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });
  container.querySelectorAll('.clear-warmup-activity-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const partObj = parts[pIdx];
      if (!partObj) return;
      partObj.title = '';
      partObj.coachingPoints = '';
      partObj.notes = '';
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
      ctx.showToast('Cleared warm-up content.');
    };
  });
  container.querySelectorAll('.save-warmup-template-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const partObj = parts[pIdx];
      if (!partObj) return;
      const defaultTitle = String(partObj.title || 'Custom Warm-Up').trim();
      openCustomPromptModal(
        'Save Warm-Up Preset',
        'Name this reusable warm-up template so you can apply it to future sessions:',
        defaultTitle,
        enteredName => {
          const cleanName = String(enteredName || '').trim();
          if (!cleanName) return;
          saveCustomWarmupTemplate({
            label: cleanName + ' (' + (partObj.duration || 15) + 'm)',
            title: cleanName,
            duration: Number(partObj.duration || 15),
            coachingPoints: String(partObj.coachingPoints || ''),
            notes: String(partObj.notes || '')
          });
          ctx.renderSessionParts();
          ctx.showToast('Warm-Up preset "' + cleanName + '" saved.');
        }
      );
    };
  });
  container.querySelectorAll('.remove-warmup-template-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const pIdx = parseInt(btn.getAttribute('data-part-idx') || '-1', 10);
      const sel = container.querySelector('.warmup-template-select[data-part-idx="' + pIdx + '"]') as HTMLSelectElement | null;
      const tplId = sel ? sel.value : '';
      if (!tplId) {
        ctx.showToast('Select a warm-up preset in the dropdown first, then click Remove Preset.');
        return;
      }
      const res = deleteWarmupPresetTemplate(tplId);
      ctx.renderSessionParts();
      if (res.removedCustom) ctx.showToast('Deleted custom warm-up preset.');
      else if (res.hiddenBuiltin) ctx.showToast('Removed built-in preset from dropdown (you can Restore Built-Ins anytime).');
    };
  });
  container.querySelectorAll('.restore-warmup-presets-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      restoreHiddenBuiltinWarmups();
      ctx.renderSessionParts();
      ctx.showToast('Restored built-in warm-up presets.');
    };
  });
  container.querySelectorAll('.remove-part-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const remIdx = parseInt(btn.dataset.partIdx || '-1', 10);
      const [removedPart] = remIdx >= 0 ? parts.splice(remIdx, 1) : [];
      const removedTabKey = removedPart ? resolvePartTabKey(removedPart) : '';
      if (
        removedTabKey &&
        isCustomPartTabKey(removedTabKey) &&
        !parts.some(p => resolvePartTabKey(p) === removedTabKey)
      ) {
        if (typeof ctx.setBuilderTabOrder === 'function') {
          ctx.setBuilderTabOrder(orderedMovableKeys.filter(k => k !== removedTabKey));
        }
        if (activePhase === removedTabKey) {
          const curIdx = visibleMovableKeys.indexOf(removedTabKey);
          const remainingVisible = visibleMovableKeys.filter(k => k !== removedTabKey);
          const fallbackTab =
            remainingVisible[curIdx] ||
            remainingVisible[curIdx - 1] ||
            remainingVisible[0] ||
            (isPlayerView ? 'teamtalk' : 'attendance');
          if (typeof ctx.setActiveBuilderPhaseTab === 'function') {
            ctx.setActiveBuilderPhaseTab(fallbackTab);
          }
        }
      }
      ctx.markSessionDirty(true);
      ctx.renderSessionParts();
    };
  });

  hydrateVimeoThumbCards(container);
  void hydrateDriveImagesInContainer(container);
  container.querySelectorAll('.drill-video-thumb-card[data-part-vid-idx], .part-var-chip-btn[data-part-vid-idx]').forEach(node => {
    const el = node as HTMLElement;
    el.onclick = () => {
      const p = parts[parseInt(el.getAttribute('data-part-vid-idx') || '-1', 10)];
      const varIdxRaw = el.getAttribute('data-var-idx');
      const variationIndex = varIdxRaw !== null ? parseInt(varIdxRaw, 10) : 0;
      if (p) ctx.openDrillVideoInModal(p, { variationIndex });
    };
  });
  container.querySelectorAll('.session-part-gif-wrap').forEach(node => {
    const wrap = node as HTMLElement;
    wrap.onclick = () => {
      const p = parts[parseInt(wrap.dataset.partIdx || '-1', 10)];
      if (p) ctx.openEnlargedDiagramModal(p);
    };
  });

  bindTeamTalkPanelEvents(container, ctx, goalsList);
  bindScrimmageBoardEvents(container, scrimmageReadOnly, ctx);
  const bRole = String(ctx.currentUserRole || '');
  bindDrillCommentsHandlers(container, {
    sessionId: ctx.currentEditingSessionId,
    items: parts,
    savedSessions: ctx.savedSessions,
    getClubEngagement: ctx.getClubEngagement,
    setClubEngagement: ctx.setClubEngagement,
    getCurrentUser: typeof ctx.getCurrentUser === 'function' ? ctx.getCurrentUser : () => null,
    getCurrentUserRole: () => bRole,
    getActiveTeamName: () => ctx.activeTeamName || '',
    canModerate: bRole === 'Club Admin' || bRole === 'Head Coach' || bRole === 'Assistant Coach',
    persistCurrentTeamState: ctx.persistCurrentTeamState,
    publishActivityNotification: ctx.publishActivityNotification,
    onAfterChange: () => ctx.renderSessionParts(),
    showToast: ctx.showToast
  });
}
