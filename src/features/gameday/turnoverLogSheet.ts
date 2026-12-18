import { MATCH_STAT_TAG_CATEGORIES } from '../../shared/constants.ts';
import type { MatchStatTag } from '../../shared/contracts.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import { formatClockSeconds, parseClockInputToSeconds } from './clock.ts';

export function isTurnoverCategory(category: string): boolean {
  return String(category || '').toLowerCase().includes('turnover');
}

export function captureLiveMatchTimestamp(
  fallbackClockSeconds: number,
  _initialClockSeconds?: number
): string {
  const readoutEl = typeof document !== 'undefined' ? document.getElementById('statTaggerClockReadout') : null;
  const displayEl = typeof document !== 'undefined' ? document.getElementById('matchClockDisplay') : null;
  const inputEl = typeof document !== 'undefined' ? (document.getElementById('matchClockInput') as HTMLInputElement | null) : null;
  const rawClockText =
    (readoutEl && readoutEl.textContent ? readoutEl.textContent : '') ||
    (displayEl && displayEl.textContent ? displayEl.textContent : '') ||
    (inputEl && inputEl.value ? inputEl.value : '');
  const clockSeconds = rawClockText.trim()
    ? parseClockInputToSeconds(rawClockText, Math.max(0, Number(fallbackClockSeconds || 0)))
    : Math.max(0, Number(fallbackClockSeconds || 0));
  const clockFormatted = formatClockSeconds(clockSeconds);
  if (clockSeconds > 0) {
    const elapsedMins = Math.max(1, Math.ceil(clockSeconds / 60));
    return `${elapsedMins}' • ${clockFormatted}`;
  }
  return clockFormatted;
}

function formatWallTime(ts: number): string {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
  } catch {
    return '';
  }
}

function getZoneMeta(category: string): { shortLabel: string; zoneClass: string } {
  const lower = String(category || '').toLowerCase();
  if (lower.includes('defensive')) {
    return { shortLabel: 'Defensive Third', zoneClass: 'turnover-zone-def' };
  }
  if (lower.includes('middle')) {
    return { shortLabel: 'Middle Third', zoneClass: 'turnover-zone-mid' };
  }
  if (lower.includes('attacking')) {
    return { shortLabel: 'Attacking Third', zoneClass: 'turnover-zone-att' };
  }
  return { shortLabel: category || 'Turnover', zoneClass: 'turnover-zone-mid' };
}

function renderZoneRowsHtml(zoneTags: MatchStatTag[]): string {
  return zoneTags
    .map((t, idx) => {
      const halfTag = t.half ? (t.half === 2 ? '2H' : '1H') : '';
      const clockStamp = String(t.minute || '').trim();
      const wallTime = formatWallTime(Number(t.createdAt || 0));
      const zoneText = String(t.pitchZone || '').trim();
      const num = zoneTags.length - idx;
      return (
        '<div class="turnover-log-row" data-tag-id="' + escapeHtml(t.id) + '" style="cursor:pointer;" title="Open in Turnover Map">' +
          '<div class="turnover-log-row-main">' +
            '<span class="turnover-log-index">#' + num + '</span>' +
            '<div class="turnover-time-meta">' +
              (halfTag ? '<span class="turnover-half-pill">' + escapeHtml(halfTag) + '</span>' : '') +
              (clockStamp ? '<strong class="turnover-clock-stamp">' + escapeHtml(clockStamp) + '</strong>' : '') +
              (zoneText ? '<span class="turnover-wall-time">' + escapeHtml(zoneText) + '</span>' : '') +
              (wallTime ? '<span class="turnover-wall-time">' + escapeHtml(wallTime) + '</span>' : '') +
            '</div>' +
          '</div>' +
          '<button type="button" class="turnover-row-remove-btn" data-tag-id="' + escapeHtml(t.id) + '" title="Remove turnover" aria-label="Remove turnover">&times;</button>' +
        '</div>'
      );
    })
    .join('');
}

export function renderCategoryTurnoverListHtml(categoryTags: MatchStatTag[]): string {
  if (!categoryTags.length) return '';
  return (
    '<div class="turnover-card-list">' +
      renderZoneRowsHtml(categoryTags) +
    '</div>'
  );
}

export function renderMobileTurnoverTriggerHtml(turnoverLogs: MatchStatTag[]): string {
  if (!turnoverLogs.length) return '';
  const defCount = turnoverLogs.filter(t => String(t.category || '').toLowerCase().includes('defensive')).length;
  const midCount = turnoverLogs.filter(t => String(t.category || '').toLowerCase().includes('middle')).length;
  const attCount = turnoverLogs.filter(t => String(t.category || '').toLowerCase().includes('attacking')).length;

  return (
    '<div class="turnover-mobile-trigger-wrap">' +
      '<div class="turnover-log-section">' +
        '<div class="turnover-log-trigger-bar">' +
          '<div class="turnover-log-summary">' +
            '<strong class="turnover-log-title">Turnovers (' + turnoverLogs.length + ')</strong>' +
            '<div class="turnover-zone-counts">' +
              '<span class="turnover-count-chip turnover-zone-def">Def ' + defCount + '</span>' +
              '<span class="turnover-count-chip turnover-zone-mid">Mid ' + midCount + '</span>' +
              '<span class="turnover-count-chip turnover-zone-att">Att ' + attCount + '</span>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">' +
            '<button type="button" id="openTurnoverMapBtn" class="btn btn-primary btn-sm">View Map</button>' +
            '<button type="button" id="openTurnoverSheetBtn" class="btn btn-outline btn-sm turnover-sheet-trigger-btn">' +
              '&#128337; View Turnovers (' + turnoverLogs.length + ')' +
            '</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</div>'
  );
}

function renderGroupedSheetSectionsHtml(turnoverLogs: MatchStatTag[]): string {
  const turnoverCategories = MATCH_STAT_TAG_CATEGORIES.filter(c => isTurnoverCategory(c.label));
  return turnoverCategories
    .map(c => {
      const zoneTags = turnoverLogs.filter(t => t.category === c.label);
      if (!zoneTags.length) return '';
      const meta = getZoneMeta(c.label);
      return (
        '<div class="turnover-sheet-group">' +
          '<div class="turnover-sheet-group-header">' +
            '<span class="turnover-zone-badge ' + meta.zoneClass + '">' + escapeHtml(meta.shortLabel) + '</span>' +
            '<span class="turnover-sheet-group-count">' + zoneTags.length + '</span>' +
          '</div>' +
          '<div class="turnover-sheet-group-rows">' +
            renderZoneRowsHtml(zoneTags) +
          '</div>' +
        '</div>'
      );
    })
    .join('');
}

let activeSheetEscHandler: ((e: KeyboardEvent) => void) | null = null;

function detachSheetEscHandler(): void {
  if (activeSheetEscHandler && typeof window !== 'undefined') {
    window.removeEventListener('keydown', activeSheetEscHandler);
  }
  activeSheetEscHandler = null;
}

export function syncTurnoverMobileSheet(
  turnoverLogs: MatchStatTag[],
  isOpen: boolean,
  handlers: {
    onClose: () => void;
    onRemove: (tagId: string) => void;
    onInspect?: (tagId: string) => void;
  }
): void {
  if (typeof document === 'undefined' || !document.body) return;
  let backdrop = document.getElementById('turnoverMobileSheetBackdrop');
  const shouldShow = Boolean(isOpen && turnoverLogs.length > 0);

  if (!shouldShow) {
    detachSheetEscHandler();
    if (backdrop) {
      backdrop.classList.remove('open');
      backdrop.setAttribute('aria-hidden', 'true');
    }
    return;
  }

  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'turnoverMobileSheetBackdrop';
    backdrop.className = 'turnover-sheet-backdrop';
    document.body.appendChild(backdrop);
  }

  const defCount = turnoverLogs.filter(t => String(t.category || '').toLowerCase().includes('defensive')).length;
  const midCount = turnoverLogs.filter(t => String(t.category || '').toLowerCase().includes('middle')).length;
  const attCount = turnoverLogs.filter(t => String(t.category || '').toLowerCase().includes('attacking')).length;

  backdrop.innerHTML =
    '<div class="turnover-bottom-sheet" role="dialog" aria-modal="true" aria-label="Turnover Timestamps">' +
      '<div class="turnover-sheet-handle" aria-hidden="true"></div>' +
      '<div class="turnover-sheet-header">' +
        '<div>' +
          '<h3 class="turnover-sheet-heading">Turnovers (' + turnoverLogs.length + ')</h3>' +
          '<div class="turnover-zone-counts" style="margin-top:4px;">' +
            '<span class="turnover-count-chip turnover-zone-def">Def ' + defCount + '</span>' +
            '<span class="turnover-count-chip turnover-zone-mid">Mid ' + midCount + '</span>' +
            '<span class="turnover-count-chip turnover-zone-att">Att ' + attCount + '</span>' +
          '</div>' +
        '</div>' +
        '<button type="button" id="closeTurnoverSheetBtn" class="btn btn-outline btn-sm turnover-sheet-close-btn" aria-label="Close">&times;</button>' +
      '</div>' +
      '<div class="turnover-sheet-body">' +
        renderGroupedSheetSectionsHtml(turnoverLogs) +
      '</div>' +
      '<div class="turnover-sheet-footer">' +
        '<button type="button" id="doneTurnoverSheetBtn" class="btn btn-primary btn-sm" style="width:100%;justify-content:center;">Done</button>' +
      '</div>' +
    '</div>';

  backdrop.classList.add('open');
  backdrop.setAttribute('aria-hidden', 'false');

  backdrop.onclick = e => {
    if (e.target === backdrop) handlers.onClose();
  };
  document.getElementById('closeTurnoverSheetBtn')?.addEventListener('click', handlers.onClose);
  document.getElementById('doneTurnoverSheetBtn')?.addEventListener('click', handlers.onClose);
  backdrop.querySelectorAll<HTMLButtonElement>('.turnover-row-remove-btn').forEach(btn => {
    btn.onclick = e => {
      e.stopPropagation();
      const tagId = btn.getAttribute('data-tag-id') || '';
      if (tagId) handlers.onRemove(tagId);
    };
  });
  backdrop.querySelectorAll<HTMLElement>('.turnover-log-row[data-tag-id]').forEach(row => {
    row.onclick = () => {
      const tagId = row.getAttribute('data-tag-id') || '';
      if (tagId && handlers.onInspect) handlers.onInspect(tagId);
    };
  });

  detachSheetEscHandler();
  activeSheetEscHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') handlers.onClose();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', activeSheetEscHandler);
  }
}
