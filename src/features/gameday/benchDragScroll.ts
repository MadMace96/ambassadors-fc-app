export const IGNORE_BENCH_CONTROLS_SEL =
  '.att-toggle-btn, .remove-game-callup-btn, .game-absence-reason-input, .lf-game-unassign-btn, [data-note-player], .gd-bench-info-btn, .gd-bench-info-popover';

const SCROLL_DRAG_THRESHOLD_PX = 4;

let lastGestureHandledAt = 0;

export function markGestureHandled(): void {
  lastGestureHandledAt = Date.now();
}

export function wasGestureRecentlyHandled(windowMs = 650): boolean {
  return Date.now() - lastGestureHandledAt < windowMs;
}

function resolveScrollableContainer(preferred: HTMLElement): HTMLElement | null {
  let cur: HTMLElement | null = preferred;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const style = typeof window !== 'undefined' ? window.getComputedStyle(cur) : null;
    const ov = style ? style.overflowY : '';
    const isScrollableStyle = ov === 'auto' || ov === 'scroll' || ov === 'overlay';
    if (cur.scrollHeight > cur.clientHeight + 1 && (cur === preferred || isScrollableStyle)) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return preferred.scrollHeight > preferred.clientHeight + 1 ? preferred : null;
}

function clearTextSelection(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.getSelection === 'function') {
      window.getSelection()?.removeAllRanges();
    }
  } catch {
    /* ignore */
  }
}

/**
 * Enables smooth desktop mouse click-and-drag scrolling on a bench roster scroll container.
 * Push mouse up to scroll down; pull mouse down to scroll up.
 * Uses capture-phase mousedown so child elements cannot block scrolling.
 */
export function bindBenchClickDragScroll(scrollEl: HTMLElement | null): void {
  if (!scrollEl || scrollEl.dataset.gdDragScrollBound === '1') return;
  scrollEl.dataset.gdDragScrollBound = '1';

  let dragging = false;
  let didScroll = false;
  let startY = 0;
  let startScrollTop = 0;
  let activeScrollTarget: HTMLElement | null = null;
  let lastTouchAt = 0;

  scrollEl.addEventListener(
    'touchstart',
    () => {
      lastTouchAt = Date.now();
    },
    { passive: true }
  );

  scrollEl.addEventListener(
    'click',
    e => {
      if (wasGestureRecentlyHandled(450)) {
        e.stopPropagation();
        e.preventDefault();
      }
    },
    true
  );

  scrollEl.addEventListener('dragstart', e => e.preventDefault());

  const stopDrag = () => {
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', stopDrag);
    window.removeEventListener('blur', stopDrag);
    scrollEl.classList.remove('gd-drag-scroll-active');
    if (activeScrollTarget && activeScrollTarget !== scrollEl) {
      activeScrollTarget.classList.remove('gd-drag-scroll-active');
    }
    delete scrollEl.dataset.gdDragScrolling;
    if (didScroll) markGestureHandled();
    dragging = false;
    didScroll = false;
    activeScrollTarget = null;
  };

  const onMouseMove = (e: MouseEvent) => {
    if (!dragging) return;
    if (e.isTrusted && typeof e.buttons === 'number' && e.buttons === 0) {
      stopDrag();
      return;
    }
    if (scrollEl.dataset.gdMoveActive === '1') {
      stopDrag();
      return;
    }
    const target = activeScrollTarget || resolveScrollableContainer(scrollEl);
    if (!target) return;
    activeScrollTarget = target;
    const dy = e.clientY - startY;
    if (!didScroll && Math.abs(dy) >= SCROLL_DRAG_THRESHOLD_PX) {
      didScroll = true;
      scrollEl.dataset.gdDragScrolling = '1';
      scrollEl.classList.add('gd-drag-scroll-active');
      if (target !== scrollEl) target.classList.add('gd-drag-scroll-active');
      clearTextSelection();
      scrollEl.dispatchEvent(new CustomEvent('gd:bench-scroll-start'));
    }
    if (didScroll) {
      // Push mouse up (dy < 0) -> increase scrollTop -> scroll down
      target.scrollTop = startScrollTop - dy;
      if (e.cancelable) e.preventDefault();
    }
  };

  scrollEl.addEventListener(
    'mousedown',
    e => {
      if (e.button !== 0 || Date.now() - lastTouchAt < 350) return;
      if ((e.target as HTMLElement | null)?.closest(IGNORE_BENCH_CONTROLS_SEL + ', [data-gd-allow-move="1"]')) return;
      // Clear any stale move flag from an interrupted press before starting a new drag-scroll check.
      delete scrollEl.dataset.gdMoveActive;
      const target = resolveScrollableContainer(scrollEl);
      if (!target) return;
      dragging = true;
      didScroll = false;
      activeScrollTarget = target;
      startY = e.clientY;
      startScrollTop = target.scrollTop;
      window.addEventListener('mousemove', onMouseMove, { passive: false });
      window.addEventListener('mouseup', stopDrag);
      window.addEventListener('blur', stopDrag);
    },
    true
  );
}

export function renderBenchInfoButtonHtml(isReadOnly: boolean): string {
  const details = isReadOnly
    ? '<div><strong>Scroll:</strong> Drag up/down or swipe</div><div><strong>Hold 2s:</strong> Note or player profile</div>'
    : '<div><strong>Drag player:</strong> Move onto field immediately</div><div><strong>Scroll:</strong> Wheel, swipe, or drag empty space</div><div><strong>Hold 2s:</strong> Note or player profile</div>';
  return (
    '<span class="gd-bench-info-wrap">' +
    '<button type="button" class="gd-bench-info-btn" aria-expanded="false" aria-label="Bench controls help" title="Bench controls help">i</button>' +
    '<div class="gd-bench-info-popover" role="tooltip" hidden>' +
    details +
    '</div>' +
    '</span>'
  );
}

export function bindBenchInfoPopover(containerEl: HTMLElement | null): void {
  if (!containerEl) return;
  containerEl.querySelectorAll<HTMLElement>('.gd-bench-info-wrap').forEach(wrap => {
    const btn = wrap.querySelector<HTMLButtonElement>('.gd-bench-info-btn');
    const pop = wrap.querySelector<HTMLElement>('.gd-bench-info-popover');
    if (!btn || !pop) return;
    const close = () => {
      pop.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    };
    const toggle = (e: Event) => {
      e.stopPropagation();
      e.preventDefault();
      const willOpen = pop.hidden;
      document.querySelectorAll<HTMLElement>('.gd-bench-info-popover').forEach(other => {
        if (other !== pop) other.hidden = true;
      });
      document.querySelectorAll<HTMLButtonElement>('.gd-bench-info-btn').forEach(otherBtn => {
        if (otherBtn !== btn) otherBtn.setAttribute('aria-expanded', 'false');
      });
      pop.hidden = !willOpen;
      btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    };
    btn.addEventListener('click', toggle);
    pop.addEventListener('click', e => e.stopPropagation());
    document.addEventListener(
      'click',
      e => {
        if (!pop.hidden && !wrap.contains(e.target as Node)) close();
      },
      { passive: true }
    );
  });
}

export function isPointInDropZone(el: HTMLElement | null, x: number, y: number, pad = 12): boolean {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  return x >= rect.left - pad && x <= rect.right + pad && y >= rect.top - pad && y <= rect.bottom + pad;
}

export function createBenchReturnGhost(label: string, x: number, y: number): HTMLDivElement {
  const ghost = document.createElement('div');
  ghost.className = 'gd-floating-drag-ghost gd-return-bench-ghost';
  ghost.textContent = label;
  ghost.style.left = x + 'px';
  ghost.style.top = y + 'px';
  document.body.appendChild(ghost);
  return ghost;
}
