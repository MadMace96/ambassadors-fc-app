import { escapeHtml } from '../../shared/utils/text.ts';

export interface PhaseNavAddMenuItem {
  action: 'template' | 'part';
  templateId?: string;
  partType?: string;
  label: string;
  hint?: string;
}

export interface PhaseNavEnhancementOpts {
  phaseDefs: Array<{ key: string; label: string; locked?: boolean }>;
  activePhase: string;
  presentCount: number;
  countByPhase: Record<string, number>;
  canShowPlusMenu: boolean;
  hideArrows?: boolean;
  fullScreen?: boolean;
  canReorder?: boolean;
  hasCustomOrder?: boolean;
  plusMenuItems?: PhaseNavAddMenuItem[];
  onSelectPhase: (tabKey: string) => void;
  onMovePhase?: (tabKey: string, delta: -1 | 1) => void;
  onReorderPhase?: (fromKey: string, toKey: string, insertAfter: boolean) => void;
  onResetOrder?: () => void;
  onSelectPlusItem?: (item: PhaseNavAddMenuItem) => void;
}

interface MobilePhaseMenuUiState {
  open: boolean;
  addExpanded: boolean;
}

const menuStateByHost = new Map<string, MobilePhaseMenuUiState>();

function getHostState(hostKey: string): MobilePhaseMenuUiState {
  let st = menuStateByHost.get(hostKey);
  if (!st) {
    st = { open: false, addExpanded: false };
    menuStateByHost.set(hostKey, st);
  }
  return st;
}

function renderPhaseRowsHtml(opts: PhaseNavEnhancementOpts): string {
  return opts.phaseDefs
    .map(d => {
      const cnt = d.key === 'attendance' ? opts.presentCount : opts.countByPhase[d.key] || 0;
      const isCur = d.key === opts.activePhase;
      const isLocked = Boolean(d.locked);
      const movable = Boolean(opts.canReorder && !isLocked);

      return (
        '<button type="button" class="mpn-dropdown-item' +
        (isCur ? ' active' : '') +
        (isLocked ? ' is-locked' : '') +
        (movable ? ' is-movable' : '') +
        '" data-mpn-pick-phase="' + escapeHtml(d.key) + '"' +
        (movable ? ' data-mpn-movable="1"' : '') +
        ' role="menuitem">' +
          '<span class="mpn-item-left">' +
            (movable ? '<span class="mpn-drag-grip" aria-hidden="true">&#8942;&#8942;</span>' : '') +
            '<span class="mpn-item-label">' + (isCur ? '&#10003; ' : '') + escapeHtml(d.label) + '</span>' +
          '</span>' +
          '<span class="mpn-item-right">' +
            (isLocked && opts.canReorder ? '<span class="mpn-row-locked-tag">Pinned</span>' : '') +
            (cnt > 0 ? '<span class="mpn-dd-item-cnt">' + cnt + '</span>' : '') +
          '</span>' +
        '</button>'
      );
    })
    .join('');
}

function renderPlusDrawerHtml(items: PhaseNavAddMenuItem[]): string {
  return (
    '<div class="mpn-add-drawer">' +
      items
        .map((item, idx) => {
          const text = item.hint ? item.label + ' · ' + item.hint : item.label;
          return (
            '<button type="button" class="mpn-add-drawer-item" data-mpn-add-idx="' + idx + '" role="menuitem">' +
              '<span>' + escapeHtml(text) + '</span>' +
            '</button>'
          );
        })
        .join('') +
    '</div>'
  );
}

function bindHoldToReorder(
  listEl: HTMLElement,
  opts: PhaseNavEnhancementOpts,
  uiState: MobilePhaseMenuUiState,
  onSuppressClick: () => void
): void {
  if (!opts.canReorder || !opts.onReorderPhase) return;

  listEl.querySelectorAll<HTMLButtonElement>('[data-mpn-movable="1"]').forEach(rowBtn => {
    rowBtn.addEventListener('contextmenu', e => e.preventDefault());

    rowBtn.addEventListener('pointerdown', ev => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      const fromKey = rowBtn.getAttribute('data-mpn-pick-phase') || '';
      if (!fromKey) return;

      const startX = ev.clientX;
      const startY = ev.clientY;
      let curX = ev.clientX;
      let curY = ev.clientY;
      const pointerId = ev.pointerId;
      const isGrip = Boolean((ev.target as HTMLElement | null)?.closest('.mpn-drag-grip'));
      const holdMs = isGrip ? 90 : 200;

      let dragActive = false;
      let cancelled = false;
      let floatingEl: HTMLElement | null = null;
      let lastTarget: HTMLElement | null = null;
      let lastAfter = false;

      const blockTouchScroll = (te: TouchEvent) => {
        if (dragActive) te.preventDefault();
      };

      const updateDropTarget = (clientY: number) => {
        const rows = Array.from(listEl.querySelectorAll<HTMLElement>('[data-mpn-movable="1"]'));
        rows.forEach(r => r.classList.remove('mpn-drop-above', 'mpn-drop-below'));
        const candidates = rows.filter(r => r !== rowBtn);
        if (candidates.length === 0) {
          lastTarget = null;
          return;
        }
        let hit: HTMLElement | undefined = candidates.find(r => {
          const rect = r.getBoundingClientRect();
          return clientY >= rect.top && clientY <= rect.bottom;
        });
        if (!hit) {
          const firstRect = candidates[0].getBoundingClientRect();
          const lastRect = candidates[candidates.length - 1].getBoundingClientRect();
          if (clientY < firstRect.top) {
            hit = candidates[0];
            lastAfter = false;
          } else if (clientY > lastRect.bottom) {
            hit = candidates[candidates.length - 1];
            lastAfter = true;
          } else {
            let bestDist = Infinity;
            let nearest: HTMLElement | undefined;
            candidates.forEach(r => {
              const rect = r.getBoundingClientRect();
              const mid = rect.top + rect.height / 2;
              const d = Math.abs(clientY - mid);
              if (d < bestDist) {
                bestDist = d;
                nearest = r;
              }
            });
            hit = nearest;
            if (hit) {
              const rect = hit.getBoundingClientRect();
              lastAfter = clientY >= rect.top + rect.height / 2;
            }
          }
        } else {
          const rect = hit.getBoundingClientRect();
          lastAfter = clientY >= rect.top + rect.height / 2;
        }
        if (hit) {
          lastTarget = hit;
          hit.classList.add(lastAfter ? 'mpn-drop-below' : 'mpn-drop-above');
        } else {
          lastTarget = null;
        }
      };

      const positionFloating = (clientX: number, clientY: number) => {
        if (!floatingEl) return;
        const dx = clientX - startX;
        const dy = clientY - startY;
        floatingEl.style.transform = 'translate3d(' + dx + 'px, ' + dy + 'px, 0) scale(1.03)';
      };

      const cleanup = () => {
        clearTimeout(holdTimer);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        listEl.removeEventListener('touchmove', blockTouchScroll);
        listEl.classList.remove('mpn-is-reordering');
        rowBtn.classList.remove('mpn-row-lifting', 'mpn-row-dragging-origin');
        if (floatingEl && floatingEl.parentNode) {
          floatingEl.parentNode.removeChild(floatingEl);
        }
        floatingEl = null;
        listEl.querySelectorAll('.mpn-dropdown-item').forEach(r =>
          r.classList.remove('mpn-drop-above', 'mpn-drop-below')
        );
      };

      const activateDrag = () => {
        if (cancelled) return;
        dragActive = true;
        onSuppressClick();
        const origRect = rowBtn.getBoundingClientRect();
        const clone = rowBtn.cloneNode(true) as HTMLElement;
        clone.removeAttribute('data-mpn-pick-phase');
        clone.removeAttribute('data-mpn-movable');
        clone.classList.add('mpn-floating-drag-item');
        clone.style.left = origRect.left + 'px';
        clone.style.top = origRect.top + 'px';
        clone.style.width = origRect.width + 'px';
        clone.style.height = origRect.height + 'px';
        document.body.appendChild(clone);
        floatingEl = clone;
        positionFloating(curX, curY);

        listEl.classList.add('mpn-is-reordering');
        rowBtn.classList.add('mpn-row-dragging-origin');
        updateDropTarget(curY);
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(14);
          }
        } catch {
          // ignore vibration unsupported
        }
      };

      const holdTimer = window.setTimeout(activateDrag, holdMs);

      const onMove = (moveEv: PointerEvent) => {
        if (moveEv.pointerId !== pointerId) return;
        curX = moveEv.clientX;
        curY = moveEv.clientY;
        if (!dragActive) {
          if (Math.hypot(curX - startX, curY - startY) > 9) {
            cancelled = true;
            cleanup();
          }
          return;
        }
        positionFloating(curX, curY);
        updateDropTarget(curY);
      };

      const onUp = (upEv: PointerEvent) => {
        if (upEv.pointerId !== pointerId) return;
        const wasDragging = dragActive;
        const targetEl = lastTarget;
        const after = lastAfter;
        cleanup();
        if (!wasDragging) return;
        const toKey = targetEl?.getAttribute('data-mpn-pick-phase') || '';
        if (toKey && toKey !== fromKey) {
          uiState.open = true;
          opts.onReorderPhase?.(fromKey, toKey, after);
        }
      };

      const onCancel = (cEv: PointerEvent) => {
        if (cEv.pointerId !== pointerId) return;
        cancelled = true;
        cleanup();
      };

      listEl.addEventListener('touchmove', blockTouchScroll, { passive: false });
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    });
  });
}

export function enhanceBuilderPhaseTabsForMobile(phaseTabsEl: HTMLElement, opts: PhaseNavEnhancementOpts): void {
  phaseTabsEl.setAttribute('data-mobile-phase-style', 'dropdown');

  const hostKey = phaseTabsEl.id || 'mobile-phase-host';
  const uiState = getHostState(hostKey);
  const isFullScreen = Boolean(opts.fullScreen);

  const activeIdx = Math.max(0, opts.phaseDefs.findIndex(d => d.key === opts.activePhase));
  const activeDef = opts.phaseDefs[activeIdx] || opts.phaseDefs[0];
  const activeBadgeCount =
    activeDef?.key === 'attendance' ? opts.presentCount : opts.countByPhase[activeDef?.key || ''] || 0;

  const plusItems = Array.isArray(opts.plusMenuItems) ? opts.plusMenuItems : [];
  const showAddBtn = Boolean(opts.canShowPlusMenu && plusItems.length > 0);
  const showResetBtn = Boolean(opts.canReorder && opts.hasCustomOrder);

  const stepperBar = document.createElement('div');
  stepperBar.className = 'mpn-stepper-bar';
  stepperBar.setAttribute('data-mpn-host', hostKey);

  const inlineAddHtml = showAddBtn
    ? '<div class="mpn-inline-add-wrap">' +
        '<button type="button" class="mpn-footer-action-btn mpn-footer-add-btn' +
        (uiState.addExpanded ? ' active' : '') +
        '" aria-label="Add section" aria-expanded="' + (uiState.addExpanded ? 'true' : 'false') + '">' +
          '<span class="mpn-add-bar-plus">+</span>' +
          '<span class="mpn-add-bar-caret" aria-hidden="true">' + (uiState.addExpanded ? '&#9652;' : '&#9662;') + '</span>' +
        '</button>' +
        (uiState.addExpanded ? renderPlusDrawerHtml(plusItems) : '') +
      '</div>'
    : '';

  stepperBar.innerHTML =
    '<div class="mpn-dropdown-wrap">' +
      '<button type="button" class="mpn-dropdown-trigger" aria-expanded="' + (uiState.open ? 'true' : 'false') + '">' +
        '<span class="mpn-dd-title">' +
        escapeHtml(activeDef?.label || 'Phase') +
        (activeBadgeCount > 0 ? ' <span class="mpn-dd-count">' + activeBadgeCount + '</span>' : '') +
        '</span>' +
        '<span class="mpn-dd-caret">&#9662;</span>' +
      '</button>' +
      '<div class="mpn-dropdown-menu' + (isFullScreen ? ' mpn-fullscreen' : '') + (uiState.open ? ' open' : '') + '" role="menu">' +
        (isFullScreen
          ? '<div class="mpn-fs-header">' +
              '<div>' +
                '<div class="mpn-fs-title">Session Outline</div>' +
                (opts.canReorder
                  ? '<div class="mpn-fs-sub">Tap to switch &bull; Tap &amp; hold to rearrange</div>'
                  : '<div class="mpn-fs-sub">Tap a section to view</div>') +
              '</div>' +
              '<button type="button" class="mpn-fs-close-btn" aria-label="Close session outline">&times;</button>' +
            '</div>'
          : '') +
        '<div class="mpn-dropdown-list">' +
          renderPhaseRowsHtml(opts) +
          inlineAddHtml +
        '</div>' +
        (showResetBtn
          ? '<div class="mpn-dropdown-footer">' +
              '<div class="mpn-footer-btn-row">' +
                '<button type="button" class="mpn-footer-action-btn mpn-footer-reset-btn" title="Restore default tab order">&#8634; Reset Tabs</button>' +
              '</div>' +
            '</div>'
          : '') +
      '</div>' +
    '</div>';

  phaseTabsEl.querySelectorAll(':scope > .mpn-stepper-bar').forEach(el => el.remove());
  phaseTabsEl.prepend(stepperBar);

  const ddTrigger = stepperBar.querySelector('.mpn-dropdown-trigger') as HTMLButtonElement | null;
  const ddMenu = stepperBar.querySelector('.mpn-dropdown-menu') as HTMLElement | null;
  const listEl = stepperBar.querySelector('.mpn-dropdown-list') as HTMLElement | null;
  if (!ddTrigger || !ddMenu || !listEl) return;

  const closeMenu = () => {
    uiState.open = false;
    uiState.addExpanded = false;
    ddMenu.classList.remove('open');
    ddTrigger.setAttribute('aria-expanded', 'false');
  };

  if (!(window as any).__mpnOutsideClickBound) {
    (window as any).__mpnOutsideClickBound = true;
    document.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('.mpn-dropdown-wrap')) return;
      document.querySelectorAll('.mpn-dropdown-menu.open').forEach(el => {
        el.classList.remove('open');
        el.previousElementSibling?.setAttribute('aria-expanded', 'false');
        const hKey = el.closest('.mpn-stepper-bar')?.getAttribute('data-mpn-host');
        if (hKey) {
          const st = getHostState(hKey);
          st.open = false;
          st.addExpanded = false;
        }
      });
    });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const openMenus = document.querySelectorAll('.mpn-dropdown-menu.open');
      if (!openMenus.length) return;
      e.stopPropagation();
      openMenus.forEach(el => {
        el.classList.remove('open');
        el.previousElementSibling?.setAttribute('aria-expanded', 'false');
        const hKey = el.closest('.mpn-stepper-bar')?.getAttribute('data-mpn-host');
        if (hKey) {
          const st = getHostState(hKey);
          st.open = false;
          st.addExpanded = false;
        }
      });
    });
  }

  ddTrigger.onclick = e => {
    e.stopPropagation();
    const willOpen = !ddMenu.classList.contains('open');
    uiState.open = willOpen;
    if (!willOpen) uiState.addExpanded = false;
    ddMenu.classList.toggle('open', willOpen);
    ddTrigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  };

  ddMenu.querySelector('.mpn-fs-close-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    closeMenu();
  });

  let suppressNextClickUntil = 0;
  bindHoldToReorder(listEl, opts, uiState, () => {
    suppressNextClickUntil = Date.now() + 450;
  });

  ddMenu.querySelectorAll<HTMLButtonElement>('[data-mpn-pick-phase]').forEach(item => {
    item.onclick = e => {
      e.stopPropagation();
      if (Date.now() < suppressNextClickUntil) return;
      const key = item.getAttribute('data-mpn-pick-phase');
      closeMenu();
      if (key) opts.onSelectPhase(key);
    };
  });

  ddMenu.querySelector('.mpn-footer-add-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    uiState.open = true;
    uiState.addExpanded = !uiState.addExpanded;
    enhanceBuilderPhaseTabsForMobile(phaseTabsEl, opts);
    if (uiState.addExpanded) {
      phaseTabsEl.querySelector('.mpn-inline-add-wrap')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  });

  ddMenu.querySelector('.mpn-footer-reset-btn')?.addEventListener('click', e => {
    e.stopPropagation();
    uiState.open = true;
    opts.onResetOrder?.();
  });

  ddMenu.querySelectorAll<HTMLButtonElement>('[data-mpn-add-idx]').forEach(btn => {
    btn.onclick = e => {
      e.stopPropagation();
      const idx = parseInt(btn.getAttribute('data-mpn-add-idx') || '-1', 10);
      const item = plusItems[idx];
      closeMenu();
      if (item) opts.onSelectPlusItem?.(item);
    };
  });
}
