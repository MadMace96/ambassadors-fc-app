import { escapeHtml } from '../../shared/utils/text.ts';

export interface PositionGroupDef {
  label: string;
  positions: string[];
}

export const POSITION_DROPDOWN_GROUPS: PositionGroupDef[] = [
  { label: 'Goalkeeper', positions: ['GK'] },
  { label: 'Center-Back', positions: ['CB', 'LCB', 'RCB'] },
  { label: 'Fullback', positions: ['WB', 'LWB', 'RWB'] },
  { label: 'Center Mid', positions: ['CM', 'LCM', 'RCM'] },
  { label: 'Attacking Mid', positions: ['AM', 'LAM', 'RAM'] },
  { label: 'Striker', positions: ['ST', 'LS', 'RS'] }
];

const POSITION_NAME_MAP: Record<string, string> = {
  GK: 'Goalkeeper',
  CB: 'Center-Back',
  LCB: 'Left Center-Back',
  RCB: 'Right Center-Back',
  WB: 'Fullback',
  LWB: 'Left Fullback',
  RWB: 'Right Fullback',
  CM: 'Center Mid',
  LCM: 'Left Center Mid',
  RCM: 'Right Center Mid',
  AM: 'Attacking Mid',
  LAM: 'Left Attacking Mid',
  RAM: 'Right Attacking Mid',
  ST: 'Striker',
  LS: 'Left Striker',
  RS: 'Right Striker',
  LB: 'Left Back',
  RB: 'Right Back',
  CDM: 'Holding Mid',
  CAM: 'Attacking Mid',
  LW: 'Left Wing',
  LM: 'Left Mid',
  RW: 'Right Wing',
  RM: 'Right Mid',
  CF: 'Center Forward'
};

const SIDE_ROLE_SHORT_LABELS: Record<string, string> = {
  CB: 'Any Center-Back',
  LCB: 'Left Side',
  RCB: 'Right Side',
  WB: 'Any Fullback',
  LWB: 'Left Side',
  RWB: 'Right Side',
  CM: 'Any Center Mid',
  LCM: 'Left Side',
  RCM: 'Right Side',
  AM: 'Any Attacking Mid',
  LAM: 'Left Side',
  RAM: 'Right Side',
  ST: 'Any Striker',
  LS: 'Left Side',
  RS: 'Right Side'
};

export const POS_CHEVRON_SVG =
  '<svg class="pos-dd-chevron" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true">' +
  '<path d="M4 6l4 4 4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
  '</svg>';

interface ActivePosMenuState {
  anchorBtn: HTMLElement;
  menu: HTMLDivElement;
  backdrop: HTMLDivElement | null;
  cleanup: () => void;
  onClose?: () => void;
}

let activePosMenu: ActivePosMenuState | null = null;

export function closePositionMultiSelectMenu(restoreFocus = false): void {
  const current = activePosMenu;
  if (!current) return;
  activePosMenu = null;
  current.cleanup();
  current.anchorBtn.setAttribute('aria-expanded', 'false');
  current.anchorBtn.classList.remove('is-open');
  if (current.menu.isConnected) current.menu.remove();
  if (current.backdrop && current.backdrop.isConnected) current.backdrop.remove();
  if (typeof current.onClose === 'function') current.onClose();
  if (restoreFocus && current.anchorBtn.isConnected) {
    try { current.anchorBtn.focus(); } catch { /* ignore */ }
  }
}

function positionPosMenu(menu: HTMLDivElement): void {
  if (menu.classList.contains('is-sheet')) {
    menu.style.visibility = 'visible';
    return;
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const margin = 16;
  const targetWidth = Math.min(720, Math.max(360, vw - margin * 2));
  const maxHeight = Math.max(320, Math.min(760, vh - margin * 2));
  menu.style.width = Math.round(targetWidth) + 'px';
  menu.style.maxHeight = Math.round(maxHeight) + 'px';
  menu.style.top = '50%';
  menu.style.left = '50%';
  menu.style.transform = 'translate(-50%, -50%)';
  menu.style.visibility = 'visible';
}

export function openPositionMultiSelectMenu(opts: {
  anchorBtn: HTMLElement;
  title?: string;
  selected: string[];
  disabled?: boolean;
  maxSelections?: number;
  onChange: (nextPositions: string[]) => void;
  onDone?: (finalPositions: string[]) => void;
  onClose?: () => void;
}): void {
  const { anchorBtn, title = 'Select Positions', disabled = false, maxSelections, onChange, onDone, onClose } = opts;
  if (disabled) return;
  const wasSame = Boolean(activePosMenu && activePosMenu.anchorBtn === anchorBtn && activePosMenu.menu.isConnected);
  closePositionMultiSelectMenu(false);
  if (wasSame) return;

  let currentList = Array.from(
    new Set(
      (Array.isArray(opts.selected) ? opts.selected : [])
        .map(p => String(p || '').trim().toUpperCase())
        .filter(Boolean)
    )
  );

  const menu = document.createElement('div');
  menu.className = 'pos-dd-menu';
  menu.setAttribute('role', 'dialog');
  menu.setAttribute('aria-label', title);

  const renderMenuBody = () => {
    const selectedSet = new Set(currentList);
    const knownTokens = new Set(POSITION_DROPDOWN_GROUPS.flatMap(g => g.positions));
    const customTokens = currentList.filter(t => !knownTokens.has(t));
    const groups = customTokens.length
      ? [...POSITION_DROPDOWN_GROUPS, { label: 'Other', positions: customTokens }]
      : POSITION_DROPDOWN_GROUPS;

    menu.innerHTML =
      '<div class="pos-dd-header">' +
        '<div>' +
          '<div class="pos-dd-title">' + escapeHtml(title) + '</div>' +
          '<div class="pos-dd-sub">' +
            (currentList.length ? escapeHtml(currentList.join(', ')) : 'None selected • Multi-select') +
          '</div>' +
        '</div>' +
        '<button type="button" class="pos-dd-clear-btn"' + (currentList.length === 0 ? ' disabled' : '') + '>Clear</button>' +
      '</div>' +
      '<div class="pos-dd-scroll">' +
        '<div class="pos-dd-groups-grid">' +
          groups
            .map(
              g =>
                '<div class="pos-dd-group' + (g.label === 'Other' ? ' is-full-span' : '') + '">' +
                  '<div class="pos-dd-group-label">' + escapeHtml(g.label) + '</div>' +
                  '<div class="pos-dd-options-grid">' +
                    g.positions
                      .map((pos, posIdx) => {
                        const isSel = selectedSet.has(pos);
                        const fullDesc = POSITION_NAME_MAP[pos] || pos;
                        const isThreeSplitGroup = g.positions.length === 3 && SIDE_ROLE_SHORT_LABELS[pos];
                        const displayDesc = isThreeSplitGroup ? SIDE_ROLE_SHORT_LABELS[pos] : fullDesc;
                        const isFullRow = g.positions.length === 1 || (g.positions.length === 3 && posIdx === 0);
                        return (
                          '<label class="pos-dd-option' + (isSel ? ' is-checked' : '') + (isFullRow ? ' is-full-row' : '') + '" title="' + escapeHtml(fullDesc) + '">' +
                            '<input type="checkbox" class="pos-dd-cb" value="' + escapeHtml(pos) + '"' + (isSel ? ' checked' : '') + ' />' +
                            '<span class="pos-dd-code">' + escapeHtml(pos) + '</span>' +
                            '<span class="pos-dd-desc">' + escapeHtml(displayDesc) + '</span>' +
                          '</label>'
                        );
                      })
                      .join('') +
                  '</div>' +
                '</div>'
            )
            .join('') +
        '</div>' +
      '</div>' +
      '<div class="pos-dd-footer">' +
        '<span class="pos-dd-hint">' +
          (maxSelections === 1
            ? 'Secondary positions can be set in the player profile'
            : 'First selected = Primary position • Others = Secondary') +
        '</span>' +
        '<button type="button" class="btn btn-primary btn-sm pos-dd-done-btn">Done</button>' +
      '</div>';

    menu.querySelectorAll('.pos-dd-cb').forEach(node => {
      const cb = node as HTMLInputElement;
      cb.onchange = () => {
        const tag = String(cb.value || '').trim().toUpperCase();
        if (!tag) return;
        const next = [...currentList];
        const idx = next.indexOf(tag);
        if (cb.checked) {
          if (idx < 0) {
            if (typeof maxSelections === 'number' && maxSelections > 0 && next.length >= maxSelections) {
              next.shift();
            }
            next.push(tag);
          }
        } else if (idx >= 0) {
          next.splice(idx, 1);
        }
        currentList = next;
        renderMenuBody();
        onChange([...currentList]);
      };
    });

    const clearBtn = menu.querySelector('.pos-dd-clear-btn') as HTMLButtonElement | null;
    if (clearBtn) {
      clearBtn.onclick = e => {
        e.stopPropagation();
        currentList = [];
        renderMenuBody();
        onChange([]);
      };
    }

    const doneBtn = menu.querySelector('.pos-dd-done-btn') as HTMLButtonElement | null;
    if (doneBtn) {
      doneBtn.onclick = e => {
        e.stopPropagation();
        if (typeof onDone === 'function') onDone([...currentList]);
        closePositionMultiSelectMenu(true);
      };
    }
  };

  renderMenuBody();

  const isSheet = window.innerWidth <= 720 || document.documentElement.classList.contains('mobile-preview-frame');
  const backdrop = document.createElement('div');
  backdrop.className = 'pos-dd-backdrop';
  backdrop.onclick = e => {
    e.stopPropagation();
    closePositionMultiSelectMenu(false);
  };
  document.body.appendChild(backdrop);
  if (isSheet) menu.classList.add('is-sheet');

  document.body.appendChild(menu);
  anchorBtn.setAttribute('aria-expanded', 'true');
  anchorBtn.classList.add('is-open');
  positionPosMenu(menu);

  const onDocClick = (e: MouseEvent) => {
    const target = e.target as Node | null;
    if (!target || menu.contains(target) || anchorBtn.contains(target)) return;
    closePositionMultiSelectMenu(false);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    closePositionMultiSelectMenu(true);
  };
  const onReposition = () => {
    if (!menu.isConnected) return;
    if (!anchorBtn.isConnected) {
      closePositionMultiSelectMenu(false);
      return;
    }
    const nextSheet = window.innerWidth <= 720 || document.documentElement.classList.contains('mobile-preview-frame');
    menu.classList.toggle('is-sheet', nextSheet);
    if (nextSheet) {
      menu.style.transform = '';
      menu.style.top = '';
      menu.style.left = '';
      menu.style.width = '';
      menu.style.maxHeight = '';
    }
    positionPosMenu(menu);
  };

  setTimeout(() => document.addEventListener('click', onDocClick, true), 0);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('resize', onReposition);

  activePosMenu = {
    anchorBtn,
    menu,
    backdrop,
    onClose,
    cleanup: () => {
      document.removeEventListener('click', onDocClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onReposition);
    }
  };
}

export interface MountedPositionMultiSelect {
  getSelected: () => string[];
  setSelected: (next: string[]) => void;
  setDisabled: (disabled: boolean) => void;
}

export function mountPositionMultiSelectDropdown(
  hostEl: HTMLElement | null,
  opts: {
    id?: string;
    selected: string[];
    disabled?: boolean;
    placeholder?: string;
    title?: string;
    compact?: boolean;
    maxSelections?: number;
    onChange: (nextPositions: string[]) => void;
    onDone?: (finalPositions: string[]) => void;
  }
): MountedPositionMultiSelect {
  let current = Array.from(
    new Set(
      (Array.isArray(opts.selected) ? opts.selected : [])
        .map(p => String(p || '').trim().toUpperCase())
        .filter(Boolean)
    )
  );
  let isDisabled = Boolean(opts.disabled);
  const placeholder = opts.placeholder || 'Select positions...';

  const renderTrigger = () => {
    if (!hostEl) return;
    const summaryText = current.length ? current.join(', ') : placeholder;
    hostEl.innerHTML =
      '<button type="button"' +
      (opts.id ? ' id="' + escapeHtml(opts.id) + '"' : '') +
      ' class="pos-dd-trigger' +
      (opts.compact ? ' is-compact' : '') +
      (current.length === 0 ? ' is-empty' : '') +
      '" aria-haspopup="dialog" aria-expanded="false"' +
      (isDisabled ? ' disabled' : '') +
      '>' +
        '<span class="pos-dd-trigger-text">' + escapeHtml(summaryText) + '</span>' +
        (current.length > 0 ? '<span class="pos-dd-trigger-count tabular-nums">' + current.length + '</span>' : '') +
        POS_CHEVRON_SVG +
      '</button>';

    const btn = hostEl.querySelector('.pos-dd-trigger') as HTMLButtonElement | null;
    if (btn && !isDisabled) {
      btn.onclick = e => {
        e.stopPropagation();
        openPositionMultiSelectMenu({
          anchorBtn: btn,
          title: opts.title || 'Select Positions',
          selected: current,
          disabled: isDisabled,
          maxSelections: opts.maxSelections,
          onChange: next => {
            current = next;
            const textEl = btn.querySelector('.pos-dd-trigger-text');
            if (textEl) textEl.textContent = next.length ? next.join(', ') : placeholder;
            btn.classList.toggle('is-empty', next.length === 0);
            let cntEl = btn.querySelector('.pos-dd-trigger-count');
            if (next.length > 0) {
              if (!cntEl) {
                cntEl = document.createElement('span');
                cntEl.className = 'pos-dd-trigger-count tabular-nums';
                const chev = btn.querySelector('.pos-dd-chevron');
                btn.insertBefore(cntEl, chev);
              }
              cntEl.textContent = String(next.length);
            } else if (cntEl) {
              cntEl.remove();
            }
            opts.onChange(next);
          },
          onDone: finalPos => {
            if (typeof opts.onDone === 'function') opts.onDone(finalPos);
          }
        });
      };
    }
  };

  renderTrigger();

  return {
    getSelected: () => [...current],
    setSelected: next => {
      current = Array.from(
        new Set(
          (Array.isArray(next) ? next : [])
            .map(p => String(p || '').trim().toUpperCase())
            .filter(Boolean)
        )
      );
      renderTrigger();
    },
    setDisabled: nextDisabled => {
      isDisabled = Boolean(nextDisabled);
      renderTrigger();
    }
  };
}
