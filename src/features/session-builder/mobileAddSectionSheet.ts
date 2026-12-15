import { escapeHtml } from '../../shared/utils/text.ts';

export interface MobileAddSectionOption {
  action: 'template' | 'part';
  templateId?: string;
  partType?: string;
  label: string;
  hint?: string;
}

function renderAddOptionsGridHtml(items: MobileAddSectionOption[]): string {
  const partIndices: number[] = [];
  const templateIndices: number[] = [];
  items.forEach((item, idx) => {
    if (item.action === 'template') templateIndices.push(idx);
    else partIndices.push(idx);
  });
  const renderRow = (idx: number) => {
    const item = items[idx];
    return (
      '<button type="button" class="mpn-add-drawer-item" data-mpn-add-idx="' + idx + '" role="menuitem">' +
        '<span>' + escapeHtml(item.label) + '</span>' +
        (item.hint ? '<span class="mpn-add-drawer-hint">' + escapeHtml(item.hint) + '</span>' : '') +
      '</button>'
    );
  };
  return (
    '<div class="mpn-add-drawer">' +
      partIndices.map(renderRow).join('') +
      (partIndices.length > 0 && templateIndices.length > 0 ? '<div class="sticky-up-menu-divider"></div>' : '') +
      templateIndices.map(renderRow).join('') +
    '</div>'
  );
}

export function renderMobileAddSectionSheetHtml(items: MobileAddSectionOption[], open: boolean): string {
  return (
    '<div class="mpn-add-sheet-backdrop' + (open ? ' open' : '') + '" aria-hidden="' + (open ? 'false' : 'true') + '">' +
      '<div class="mpn-add-sheet" role="dialog" aria-modal="true" aria-label="Add Section">' +
        '<div class="mpn-add-sheet-drag-zone">' +
          '<div class="sticky-sheet-handle" aria-hidden="true"></div>' +
          '<div class="sticky-sheet-header">' +
            '<div>' +
              '<h3 class="sticky-sheet-heading">Add Section</h3>' +
              '<p class="sticky-sheet-sub">Tap an option or push down to close</p>' +
            '</div>' +
            '<button type="button" class="btn btn-outline btn-sm sticky-sheet-close-btn mpn-add-sheet-close" aria-label="Close Add Section">&times;</button>' +
          '</div>' +
        '</div>' +
        '<div class="mpn-add-sheet-body">' +
          renderAddOptionsGridHtml(items) +
        '</div>' +
      '</div>' +
    '</div>'
  );
}

export function bindAddSheetSwipeDismiss(
  backdropEl: HTMLElement,
  sheetEl: HTMLElement,
  sheetBody: HTMLElement | null,
  onClose: () => void,
  onSuppressTap: () => void
): void {
  sheetEl.addEventListener('pointerdown', ev => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    const t = ev.target as HTMLElement | null;
    if (t?.closest('.mpn-add-sheet-close')) return;
    const inDragZone = Boolean(t?.closest('.mpn-add-sheet-drag-zone'));
    if (!inDragZone && sheetBody && sheetBody.scrollTop > 0) return;

    const startX = ev.clientX;
    const startY = ev.clientY;
    const pid = ev.pointerId;
    let dragging = false;
    let lastDy = 0;

    const finish = (commitClose: boolean) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      sheetEl.style.transition = '';
      sheetEl.style.transform = '';
      backdropEl.style.opacity = '';
      if (commitClose) {
        onSuppressTap();
        onClose();
      }
    };

    const onMove = (me: PointerEvent) => {
      if (me.pointerId !== pid) return;
      const dx = me.clientX - startX;
      const dy = me.clientY - startY;
      if (!dragging) {
        if (dy > 8 && dy > Math.abs(dx)) {
          if (!inDragZone && sheetBody && sheetBody.scrollTop > 0) {
            finish(false);
            return;
          }
          dragging = true;
          onSuppressTap();
        } else if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
          finish(false);
          return;
        } else {
          return;
        }
      }
      lastDy = Math.max(0, dy);
      sheetEl.style.transition = 'none';
      sheetEl.style.transform = 'translateY(' + lastDy + 'px)';
      backdropEl.style.opacity = String(Math.max(0.25, 1 - lastDy / 320));
    };

    const onUp = (ue: PointerEvent) => {
      if (ue.pointerId !== pid) return;
      finish(dragging && lastDy > 48);
    };

    const onCancel = (ce: PointerEvent) => {
      if (ce.pointerId !== pid) return;
      finish(false);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });
}
