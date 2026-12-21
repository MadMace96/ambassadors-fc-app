import type { MatchStatTag } from '../../shared/contracts.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import { isTurnoverCategory } from './turnoverLogSheet.ts';

export type PitchFilterMode =
  | 'all'
  | 'turnover'
  | 'turnover_def'
  | 'turnover_mid'
  | 'turnover_att'
  | 'shot'
  | 'goal_kick'
  | 'corner_kick';

export type PitchPeriodFilter = 'all' | '1' | '2';

export interface StatPitchModalState {
  isOpen: boolean;
  pendingTagId: string | null;
  selectedTagId: string | null;
  filterMode: PitchFilterMode;
  periodFilter: PitchPeriodFilter;
}

export interface StatPitchModalCallbacks {
  onClose: () => void;
  onAssignTagCoords: (tagId: string, coords: { x: number; y: number; pitchZone: string }) => void;
  onDeleteTag: (tagId: string) => void;
  onUpdateState: (next: Partial<StatPitchModalState>) => void;
}

export const SHOT_ON_TARGET_CAT = 'Shot on Target';
export const GOAL_KICK_CAT = 'Goal Kick';
export const CORNER_KICK_CAT = 'Corner Kick';

export function isPlottableCategory(category: string): boolean {
  return (
    isTurnoverCategory(category) ||
    category === SHOT_ON_TARGET_CAT ||
    category === GOAL_KICK_CAT ||
    category === CORNER_KICK_CAT
  );
}

export function hasPitchCoordinates(tag: MatchStatTag | null | undefined): boolean {
  return Boolean(
    tag &&
      typeof tag.x === 'number' &&
      Number.isFinite(tag.x) &&
      typeof tag.y === 'number' &&
      Number.isFinite(tag.y)
  );
}

export function describePitchZone(x: number, y: number): string {
  const lane = x < 33.34 ? 'Left' : x > 66.66 ? 'Right' : 'Center';
  const third = y < 33.34 ? 'Attacking Third' : y <= 66.67 ? 'Middle Third' : 'Defensive Third';
  if (y < 18 && x >= 26 && x <= 74) return 'Attacking Box • ' + lane;
  if (y > 82 && x >= 26 && x <= 74) return 'Own Penalty Box • ' + lane;
  return lane + ' • ' + third;
}

interface PitchThirdBounds {
  key: 'att' | 'mid' | 'def';
  label: string;
  top: number;
  height: number;
  minY: number;
  maxY: number;
}

function getRequiredTurnoverThird(category: string | null | undefined): PitchThirdBounds | null {
  if (!category || !isTurnoverCategory(category)) return null;
  const lower = category.toLowerCase();
  if (lower.includes('attacking')) {
    return { key: 'att', label: 'Attacking Third', top: 0, height: 33.33, minY: 2, maxY: 33.3 };
  }
  if (lower.includes('middle')) {
    return { key: 'mid', label: 'Middle Third', top: 33.33, height: 33.34, minY: 33.4, maxY: 66.6 };
  }
  if (lower.includes('defensive')) {
    return { key: 'def', label: 'Defensive Third', top: 66.67, height: 33.33, minY: 66.7, maxY: 98 };
  }
  return null;
}

function shouldUseHorizontalPitch(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(orientation: landscape), (min-width: 700px)').matches;
  }
  return window.innerWidth > window.innerHeight || window.innerWidth >= 700;
}

function toPitchCssPos(x: number, y: number, isHorizontal: boolean): { left: number; top: number } {
  return isHorizontal ? { left: 100 - y, top: x } : { left: x, top: y };
}

function renderThirdRestrictionOverlaysHtml(required: PitchThirdBounds | null, isHorizontal: boolean): string {
  if (!required) return '';
  const allThirds: PitchThirdBounds[] = [
    { key: 'att', label: 'Attacking Third', top: 0, height: 33.33, minY: 2, maxY: 33.3 },
    { key: 'mid', label: 'Middle Third', top: 33.33, height: 33.34, minY: 33.4, maxY: 66.6 },
    { key: 'def', label: 'Defensive Third', top: 66.67, height: 33.33, minY: 66.7, maxY: 98 }
  ];
  return allThirds
    .map(t => {
      const style = isHorizontal
        ? 'left:' + (100 - t.top - t.height).toFixed(2) + '%;width:' + t.height.toFixed(2) + '%;'
        : 'top:' + t.top + '%;height:' + t.height + '%;';
      if (t.key === required.key) {
        return '<div class="stat-pitch-active-zone" data-zone="' + t.key + '" style="' + style + '"></div>';
      }
      return '<div class="stat-pitch-locked-zone" aria-hidden="true" style="' + style + '"></div>';
    })
    .join('');
}

function getMarkerClass(category: string): { cls: string; glyph: string } {
  if (category === SHOT_ON_TARGET_CAT) return { cls: 'is-shot', glyph: 'S' };
  if (category === GOAL_KICK_CAT) return { cls: 'is-goal-kick', glyph: 'GK' };
  if (category === CORNER_KICK_CAT) return { cls: 'is-corner-kick', glyph: 'CK' };
  const lower = String(category || '').toLowerCase();
  if (lower.includes('defensive')) return { cls: 'is-turnover is-zone-def', glyph: 'T' };
  if (lower.includes('attacking')) return { cls: 'is-turnover is-zone-att', glyph: 'T' };
  return { cls: 'is-turnover is-zone-mid', glyph: 'T' };
}

function matchesPitchFilter(category: string, filterMode: PitchFilterMode): boolean {
  const lower = String(category || '').toLowerCase();
  if (filterMode === 'turnover') return isTurnoverCategory(category);
  if (filterMode === 'turnover_def') return isTurnoverCategory(category) && lower.includes('defensive');
  if (filterMode === 'turnover_mid') return isTurnoverCategory(category) && lower.includes('middle');
  if (filterMode === 'turnover_att') return isTurnoverCategory(category) && lower.includes('attacking');
  if (filterMode === 'shot') return category === SHOT_ON_TARGET_CAT;
  if (filterMode === 'goal_kick') return category === GOAL_KICK_CAT;
  if (filterMode === 'corner_kick') return category === CORNER_KICK_CAT;
  return true;
}

function matchesPeriodFilter(half: number | undefined, periodFilter: PitchPeriodFilter): boolean {
  if (periodFilter === '1') return !half || half === 1;
  if (periodFilter === '2') return half === 2;
  return true;
}

function renderSelectedInspectorHtml(selectedTag: MatchStatTag | null, isMoving: boolean): string {
  if (!selectedTag) return '';
  const meta = getMarkerClass(selectedTag.category);
  const halfLabel = selectedTag.half ? (selectedTag.half === 2 ? '2H' : '1H') : '';
  const timeLabel = String(selectedTag.minute || '').trim() || 'Live';
  const zoneLabel =
    selectedTag.pitchZone ||
    (hasPitchCoordinates(selectedTag) ? describePitchZone(selectedTag.x!, selectedTag.y!) : '');

  return (
    '<div class="stat-pitch-inspector" role="region" aria-label="Selected field event">' +
      '<div class="stat-pitch-inspector-info">' +
        '<span class="stat-pitch-pin-badge ' + meta.cls + '">' + escapeHtml(meta.glyph) + '</span>' +
        '<div class="stat-pitch-inspector-text">' +
          '<strong>' + escapeHtml(selectedTag.category) + (selectedTag.playerName ? ' &bull; ' + escapeHtml(selectedTag.playerName) : '') + '</strong>' +
          '<span class="stat-pitch-inspector-meta">' +
            (halfLabel ? escapeHtml(halfLabel) + ' • ' : '') +
            escapeHtml(timeLabel) +
            (zoneLabel ? ' • ' + escapeHtml(zoneLabel) : '') +
          '</span>' +
        '</div>' +
      '</div>' +
      '<div class="stat-pitch-inspector-actions">' +
        '<button type="button" class="btn ' + (isMoving ? 'btn-primary' : 'btn-outline') + ' btn-sm" id="statPitchMovePinBtn">' +
          (isMoving ? 'Tap Pitch...' : 'Move') +
        '</button>' +
        '<button type="button" class="btn btn-outline btn-sm stat-pitch-del-btn" id="statPitchDeletePinBtn">Remove</button>' +
        '<button type="button" class="btn btn-outline btn-sm" id="statPitchClearSelBtn" aria-label="Close details">&times;</button>' +
      '</div>' +
    '</div>'
  );
}

let activeModalEscHandler: ((e: KeyboardEvent) => void) | null = null;
let activeModalResizeHandler: (() => void) | null = null;
let lastRenderedHorizontal = false;

function detachModalEscHandler(): void {
  if (typeof window !== 'undefined') {
    if (activeModalEscHandler) window.removeEventListener('keydown', activeModalEscHandler);
    if (activeModalResizeHandler) window.removeEventListener('resize', activeModalResizeHandler);
  }
  activeModalEscHandler = null;
  activeModalResizeHandler = null;
}

export function syncStatPitchPopupModal(
  tags: MatchStatTag[],
  state: StatPitchModalState,
  callbacks: StatPitchModalCallbacks
): void {
  if (typeof document === 'undefined' || !document.body) return;
  let backdrop = document.getElementById('statPitchModalBackdrop');

  if (!state.isOpen) {
    detachModalEscHandler();
    if (backdrop) {
      backdrop.classList.remove('open', 'is-fullscreen');
      backdrop.setAttribute('aria-hidden', 'true');
    }
    return;
  }

  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'statPitchModalBackdrop';
    backdrop.className = 'stat-pitch-modal-backdrop';
    document.body.appendChild(backdrop);
  }

  const plottableTags = tags.filter(t => isPlottableCategory(t.category));
  const plottedTags = plottableTags.filter(hasPitchCoordinates);
  const pendingTag = state.pendingTagId ? plottableTags.find(t => t.id === state.pendingTagId) || null : null;
  const requiredThird = pendingTag ? getRequiredTurnoverThird(pendingTag.category) : null;
  const isFullscreenMap = !pendingTag;
  const periodTags = plottedTags.filter(t => matchesPeriodFilter(t.half, state.periodFilter));
  const visiblePins = pendingTag
    ? plottedTags.filter(t => matchesPitchFilter(t.category, state.filterMode))
    : periodTags.filter(t => matchesPitchFilter(t.category, state.filterMode));
  const selectedTag = state.selectedTagId ? visiblePins.find(t => t.id === state.selectedTagId) || null : null;

  const isHorizontal = shouldUseHorizontalPitch();
  lastRenderedHorizontal = isHorizontal;

  const pinsHtml = visiblePins
    .map((t, idx) => {
      const meta = getMarkerClass(t.category);
      const isSelected = state.selectedTagId === t.id;
      const pos = toPitchCssPos(Number(t.x), Number(t.y), isHorizontal);
      const tip = `${t.category}${t.minute ? ' • ' + t.minute : ''}${t.pitchZone ? ' • ' + t.pitchZone : ''}`;
      return (
        '<button type="button" class="stat-pitch-marker ' + meta.cls + (isSelected ? ' is-selected' : '') + '"' +
        ' data-pin-id="' + escapeHtml(t.id) + '"' +
        ' style="left:' + pos.left.toFixed(1) + '%;top:' + pos.top.toFixed(1) + '%;z-index:' + (isSelected ? 25 : 10 + (idx % 10)) + ';"' +
        ' title="' + escapeHtml(tip) + '" aria-label="' + escapeHtml(tip) + '">' +
          escapeHtml(meta.glyph) +
        '</button>'
      );
    })
    .join('');

  const statCount = (mode: PitchFilterMode) => periodTags.filter(t => matchesPitchFilter(t.category, mode)).length;
  const periodCount = (period: PitchPeriodFilter) => plottedTags.filter(t => matchesPeriodFilter(t.half, period)).length;
  const unpinnedForScope = plottableTags.filter(
    t => !hasPitchCoordinates(t) && matchesPitchFilter(t.category, state.filterMode) && matchesPeriodFilter(t.half, state.periodFilter)
  );

  const statOptions: Array<{ value: PitchFilterMode; label: string }> = [
    { value: 'all', label: 'All Stats (' + statCount('all') + ')' },
    { value: 'turnover', label: 'All Turnovers (' + statCount('turnover') + ')' },
    { value: 'turnover_def', label: 'Turnover — Defensive 3rd (' + statCount('turnover_def') + ')' },
    { value: 'turnover_mid', label: 'Turnover — Middle 3rd (' + statCount('turnover_mid') + ')' },
    { value: 'turnover_att', label: 'Turnover — Attacking 3rd (' + statCount('turnover_att') + ')' },
    { value: 'shot', label: 'Shots on Target (' + statCount('shot') + ')' },
    { value: 'goal_kick', label: 'Goal Kicks (' + statCount('goal_kick') + ')' },
    { value: 'corner_kick', label: 'Corner Kicks (' + statCount('corner_kick') + ')' }
  ];

  const periodOptions: Array<{ value: PitchPeriodFilter; label: string }> = [
    { value: 'all', label: 'Full Match (' + periodCount('all') + ')' },
    { value: '1', label: '1st Half (' + periodCount('1') + ')' },
    { value: '2', label: '2nd Half (' + periodCount('2') + ')' }
  ];

  const headerTitle = pendingTag
    ? (isHorizontal ? 'Tap Event Location' : 'Click Where Event Happened')
    : (isHorizontal ? 'Map (' + visiblePins.length + ')' : 'Match Field Map (' + visiblePins.length + ')');

  const filterSelectsHtml =
    '<div class="stat-pitch-controls-bar">' +
      '<div class="stat-pitch-select-field">' +
        '<label class="stat-pitch-select-label" for="statPitchStatFilterSelect">Stats</label>' +
        '<select id="statPitchStatFilterSelect" class="select stat-pitch-select">' +
          statOptions
            .map(o => '<option value="' + o.value + '"' + (state.filterMode === o.value ? ' selected' : '') + '>' + escapeHtml(o.label) + '</option>')
            .join('') +
        '</select>' +
      '</div>' +
      '<div class="stat-pitch-select-field">' +
        '<label class="stat-pitch-select-label" for="statPitchPeriodFilterSelect">Time Period</label>' +
        '<select id="statPitchPeriodFilterSelect" class="select stat-pitch-select">' +
          periodOptions
            .map(o => '<option value="' + o.value + '"' + (state.periodFilter === o.value ? ' selected' : '') + '>' + escapeHtml(o.label) + '</option>')
            .join('') +
        '</select>' +
      '</div>' +
    '</div>';

  const unpinnedBtnHtml = unpinnedForScope.length > 0
    ? '<button type="button" id="statPitchPinNextUnlocatedBtn" class="stat-pitch-unpinned-btn">' +
        '+ Pin (' + unpinnedForScope.length + ')' +
      '</button>'
    : '';

  const legendHtml =
    '<div class="stat-pitch-legend">' +
      '<span class="stat-pitch-legend-item"><span class="stat-pitch-dot is-shot">S</span> Shot</span>' +
      '<span class="stat-pitch-legend-item"><span class="stat-pitch-dot is-turnover">T</span> Turnover</span>' +
      '<span class="stat-pitch-legend-item"><span class="stat-pitch-dot is-goal-kick">GK</span> Goal Kick</span>' +
      '<span class="stat-pitch-legend-item"><span class="stat-pitch-dot is-corner-kick">CK</span> Corner</span>' +
    '</div>';

  const headerHtml = isHorizontal && !pendingTag
    ? '<div class="stat-pitch-modal-header stat-pitch-header-inline">' +
        '<div class="stat-pitch-header-left-stack">' +
          legendHtml +
        '</div>' +
        '<div class="stat-pitch-modal-header-actions">' +
          filterSelectsHtml +
          unpinnedBtnHtml +
          '<button type="button" id="statPitchModalCloseBtn" class="btn btn-outline btn-sm">Close</button>' +
        '</div>' +
      '</div>'
    : '<div class="stat-pitch-modal-header">' +
        '<div class="stat-pitch-modal-title-wrap">' +
          '<h3 class="stat-pitch-modal-title">' + escapeHtml(headerTitle) + '</h3>' +
        '</div>' +
        '<button type="button" id="statPitchModalCloseBtn" class="btn btn-outline btn-sm">' +
          (pendingTag ? 'Skip' : 'Close') +
        '</button>' +
      '</div>' +
      (pendingTag
        ? '<div class="stat-pitch-pending-banner">' +
            '<span>Logged <strong>' + escapeHtml(pendingTag.category) + '</strong>' +
              (pendingTag.minute ? ' (' + escapeHtml(pendingTag.minute) + ')' : '') +
              (requiredThird
                ? ' &mdash; click inside the highlighted <strong>' + escapeHtml(requiredThird.label) + '</strong>'
                : ' &mdash; tap roughly where it happened on the field') +
            '</span>' +
          '</div>'
        : filterSelectsHtml +
          (unpinnedForScope.length > 0
            ? '<button type="button" id="statPitchPinNextUnlocatedBtn" class="stat-pitch-unpinned-btn">' +
                '+ Pin Unlocated Event (' + unpinnedForScope.length + ')' +
              '</button>'
            : ''));

  const zoneLinesHtml = isHorizontal
    ? '<div class="stat-pitch-third-line" style="left:33.33%;"></div>' +
      '<div class="stat-pitch-third-line" style="left:66.67%;"></div>' +
      '<div class="stat-pitch-zone-watermark' + (requiredThird ? (requiredThird.key === 'def' ? ' is-active-zone' : ' is-locked-zone') : '') + '" style="left:16.67%;top:13%;">&larr; DEFENSIVE 3RD</div>' +
      '<div class="stat-pitch-zone-watermark' + (requiredThird ? (requiredThird.key === 'mid' ? ' is-active-zone' : ' is-locked-zone') : '') + '" style="left:50%;top:13%;">MIDDLE 3RD</div>' +
      '<div class="stat-pitch-zone-watermark' + (requiredThird ? (requiredThird.key === 'att' ? ' is-active-zone' : ' is-locked-zone') : '') + '" style="left:83.33%;top:13%;">ATTACKING 3RD &rarr;</div>'
    : '<div class="stat-pitch-third-line" style="top:33.33%;"></div>' +
      '<div class="stat-pitch-third-line" style="top:66.67%;"></div>' +
      '<div class="stat-pitch-zone-watermark' + (requiredThird ? (requiredThird.key === 'att' ? ' is-active-zone' : ' is-locked-zone') : '') + '" style="top:21%;">ATTACKING THIRD &uarr;</div>' +
      '<div class="stat-pitch-zone-watermark' + (requiredThird ? (requiredThird.key === 'mid' ? ' is-active-zone' : ' is-locked-zone') : '') + '" style="top:46%;">MIDDLE THIRD</div>' +
      '<div class="stat-pitch-zone-watermark' + (requiredThird ? (requiredThird.key === 'def' ? ' is-active-zone' : ' is-locked-zone') : '') + '" style="top:77%;">DEFENSIVE THIRD &darr;</div>';

  backdrop.classList.toggle('is-fullscreen', isFullscreenMap);
  backdrop.innerHTML =
    '<div class="stat-pitch-modal' + (isFullscreenMap ? ' is-fullscreen' : '') + (isHorizontal ? ' is-horizontal-layout' : '') + '" role="dialog" aria-modal="true" aria-label="Field Location Map">' +
      headerHtml +
      '<div class="stat-pitch-stage-wrap">' +
        '<div class="stat-pitch-surface' + (isHorizontal ? ' is-horizontal' : '') + (pendingTag ? ' is-awaiting-pin' : '') + (requiredThird ? ' has-zone-lock' : '') + '" id="statPitchInteractiveSurface" role="application" aria-label="Interactive soccer pitch">' +
          '<div class="pitch-border"></div>' +
          '<div class="pitch-halfway"></div>' +
          '<div class="pitch-center-circle"></div>' +
          '<div class="pitch-center-spot"></div>' +
          '<div class="pitch-box-top"></div>' +
          '<div class="pitch-six-top"></div>' +
          '<div class="pitch-goal-top"></div>' +
          '<div class="pitch-box-bottom"></div>' +
          '<div class="pitch-six-bottom"></div>' +
          '<div class="pitch-goal-bottom"></div>' +
          renderThirdRestrictionOverlaysHtml(requiredThird, isHorizontal) +
          zoneLinesHtml +
          pinsHtml +
          (!pendingTag && visiblePins.length === 0
            ? '<div class="stat-pitch-empty-hint">No field locations match the selected stat and time period.</div>'
            : '') +
        '</div>' +
      '</div>' +
      renderSelectedInspectorHtml(selectedTag, Boolean(pendingTag && selectedTag && pendingTag.id === selectedTag.id)) +
      (isHorizontal && !pendingTag ? '' : legendHtml) +
    '</div>';

  backdrop.classList.add('open');
  backdrop.setAttribute('aria-hidden', 'false');

  backdrop.onclick = e => {
    if (e.target === backdrop) callbacks.onClose();
  };
  backdrop.querySelector('#statPitchModalCloseBtn')?.addEventListener('click', callbacks.onClose);

  backdrop.querySelector<HTMLSelectElement>('#statPitchStatFilterSelect')?.addEventListener('change', e => {
    const val = ((e.target as HTMLSelectElement).value || 'all') as PitchFilterMode;
    callbacks.onUpdateState({ filterMode: val, selectedTagId: null });
  });

  backdrop.querySelector<HTMLSelectElement>('#statPitchPeriodFilterSelect')?.addEventListener('change', e => {
    const val = ((e.target as HTMLSelectElement).value || 'all') as PitchPeriodFilter;
    callbacks.onUpdateState({ periodFilter: val, selectedTagId: null });
  });

  backdrop.querySelector('#statPitchPinNextUnlocatedBtn')?.addEventListener('click', () => {
    const nextUnpinned = unpinnedForScope[0];
    if (!nextUnpinned) return;
    callbacks.onUpdateState({ pendingTagId: nextUnpinned.id, selectedTagId: null });
  });

  backdrop.querySelectorAll<HTMLButtonElement>('.stat-pitch-marker').forEach(pinBtn => {
    pinBtn.addEventListener('click', e => {
      e.stopPropagation();
      const pinId = pinBtn.getAttribute('data-pin-id') || '';
      if (!pinId) return;
      callbacks.onUpdateState({
        selectedTagId: state.selectedTagId === pinId ? null : pinId,
        pendingTagId: null
      });
    });
  });

  backdrop.querySelector('#statPitchMovePinBtn')?.addEventListener('click', () => {
    if (!state.selectedTagId) return;
    callbacks.onUpdateState({ pendingTagId: state.selectedTagId });
  });

  backdrop.querySelector('#statPitchDeletePinBtn')?.addEventListener('click', () => {
    if (!state.selectedTagId) return;
    callbacks.onDeleteTag(state.selectedTagId);
  });

  backdrop.querySelector('#statPitchClearSelBtn')?.addEventListener('click', () => {
    callbacks.onUpdateState({ selectedTagId: null, pendingTagId: null });
  });

  const surface = backdrop.querySelector('#statPitchInteractiveSurface') as HTMLElement | null;
  if (surface) {
    surface.addEventListener('click', (e: MouseEvent) => {
      if (!state.pendingTagId) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('.stat-pitch-marker')) return;
      const rect = surface.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const pctX = ((e.clientX - rect.left) / rect.width) * 100;
      const pctY = ((e.clientY - rect.top) / rect.height) * 100;
      const rawX = isHorizontal ? pctY : pctX;
      const rawY = isHorizontal ? 100 - pctX : pctY;
      if (requiredThird && (rawY < requiredThird.top || rawY > requiredThird.top + requiredThird.height)) {
        const activeZoneEl = surface.querySelector('.stat-pitch-active-zone');
        if (activeZoneEl) {
          activeZoneEl.classList.remove('is-nudged');
          void (activeZoneEl as HTMLElement).offsetWidth;
          activeZoneEl.classList.add('is-nudged');
        }
        return;
      }
      const x = Math.round(Math.max(2, Math.min(98, rawX)) * 10) / 10;
      const minY = requiredThird ? requiredThird.minY : 2;
      const maxY = requiredThird ? requiredThird.maxY : 98;
      const y = Math.round(Math.max(minY, Math.min(maxY, rawY)) * 10) / 10;
      callbacks.onAssignTagCoords(state.pendingTagId, {
        x,
        y,
        pitchZone: describePitchZone(x, y)
      });
    });
  }

  detachModalEscHandler();
  activeModalEscHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') callbacks.onClose();
  };
  activeModalResizeHandler = () => {
    if (shouldUseHorizontalPitch() !== lastRenderedHorizontal) {
      syncStatPitchPopupModal(tags, state, callbacks);
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', activeModalEscHandler);
    window.addEventListener('resize', activeModalResizeHandler);
  }
}
