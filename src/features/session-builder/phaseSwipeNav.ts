export interface PhaseSwipeNavState {
  phaseKeys: string[];
  activePhase: string;
  onSelectPhase: (tabKey: string) => void;
}

let currentSwipeState: PhaseSwipeNavState | null = null;
let swipeNavBound = false;
let lastWheelNavAt = 0;
let pendingEnterAnim: 'left' | 'right' | null = null;

function getSwipeTargets(): HTMLElement[] {
  const ids = ['sessionPartsContainer', 'sessionAttendanceCard', 'sessionEngagementSummaryCard'];
  return ids
    .map(id => document.getElementById(id))
    .filter((el): el is HTMLElement => Boolean(el && el.style.display !== 'none'));
}

function playPendingEnterAnimation(): void {
  if (!pendingEnterAnim) return;
  const dir = pendingEnterAnim;
  pendingEnterAnim = null;
  const cls = dir === 'right' ? 'sb-swipe-enter-right' : 'sb-swipe-enter-left';
  getSwipeTargets().forEach(el => {
    el.classList.remove('sb-swipe-enter-right', 'sb-swipe-enter-left');
    void el.offsetWidth;
    el.classList.add(cls);
    window.setTimeout(() => el.classList.remove(cls), 200);
  });
}

function isBlockingOverlayOpen(): boolean {
  if (document.body?.classList.contains('clean-preview-mode')) return true;
  if (document.body?.classList.contains('mpn-outline-open')) return true;
  return Boolean(
    document.querySelector(
      '.mpn-dropdown-menu.open, .mpn-add-sheet-backdrop.open, .sticky-sheet-backdrop.open, #inBuilderDrillDrawerBackdrop.open'
    )
  );
}

function hasHorizontalScrollRoom(target: HTMLElement | null, modalBody: HTMLElement, dx: number): boolean {
  let el: HTMLElement | null = target;
  while (el && el !== modalBody) {
    if (el.scrollWidth > el.clientWidth + 4) {
      const ox = window.getComputedStyle(el).overflowX;
      if (ox === 'auto' || ox === 'scroll') {
        if (dx < 0 && el.scrollLeft + el.clientWidth < el.scrollWidth - 2) return true;
        if (dx > 0 && el.scrollLeft > 2) return true;
      }
    }
    el = el.parentElement;
  }
  return false;
}

function stepPhaseByDelta(delta: -1 | 1): boolean {
  const st = currentSwipeState;
  if (!st || st.phaseKeys.length < 2) return false;
  const idx = st.phaseKeys.indexOf(st.activePhase);
  if (idx < 0) return false;
  const nextIdx = idx + delta;
  if (nextIdx < 0 || nextIdx >= st.phaseKeys.length) return false;
  pendingEnterAnim = delta > 0 ? 'right' : 'left';
  st.onSelectPhase(st.phaseKeys[nextIdx]);
  return true;
}

function bindModalBodySwipeOnce(): void {
  if (typeof document === 'undefined' || swipeNavBound) return;
  const modalBody = document.getElementById('sessionBuilderModalBody');
  if (!modalBody) return;
  swipeNavBound = true;

  const IGNORED_SELECTOR =
    'input, textarea, select, option, [contenteditable="true"], .tactical-pitch, .scrimmage-pitch, .scrimmage-bench, .scrimmage-center-bench, .scrimmage-board-grid, .scrimmage-tabs-bar, .scrimmage-lineup-panel, .scrimmage-details-panel, iframe, video, .mpn-dropdown-menu, [draggable="true"]';

  let suppressClickUntil = 0;
  modalBody.addEventListener(
    'click',
    ev => {
      if (Date.now() < suppressClickUntil) {
        ev.preventDefault();
        ev.stopPropagation();
      }
    },
    true
  );

  modalBody.addEventListener('pointerdown', ev => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    if (!currentSwipeState || currentSwipeState.phaseKeys.length < 2) return;
    if (isBlockingOverlayOpen()) return;
    const target = ev.target as HTMLElement | null;
    if (target?.closest(IGNORED_SELECTOR)) return;

    const startX = ev.clientX;
    const startY = ev.clientY;
    const startTime = Date.now();
    const pid = ev.pointerId;
    let lockedHorizontal = false;
    let cancelled = false;
    let lastDx = 0;

    const clearTransform = () => {
      getSwipeTargets().forEach(el => {
        el.style.transition = '';
        el.style.transform = '';
      });
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };

    const onMove = (me: PointerEvent) => {
      if (cancelled || me.pointerId !== pid) return;
      const dx = me.clientX - startX;
      const dy = me.clientY - startY;

      if (!lockedHorizontal) {
        if (Math.hypot(dx, dy) < 10) return;
        if (Math.abs(dy) >= Math.abs(dx) * 0.9) {
          cancelled = true;
          cleanup();
          return;
        }
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          if (hasHorizontalScrollRoom(target, modalBody, dx)) {
            cancelled = true;
            cleanup();
            return;
          }
          lockedHorizontal = true;
        } else {
          return;
        }
      }

      lastDx = dx;
      const st = currentSwipeState;
      const idx = st ? st.phaseKeys.indexOf(st.activePhase) : -1;
      const atEdge =
        !st || idx < 0 || (dx > 0 && idx === 0) || (dx < 0 && idx === st.phaseKeys.length - 1);
      const offset = atEdge
        ? Math.sign(dx) * Math.min(26, Math.abs(dx) * 0.16)
        : Math.sign(dx) * Math.min(84, Math.abs(dx) * 0.42);
      getSwipeTargets().forEach(el => {
        el.style.transition = 'none';
        el.style.transform = 'translateX(' + offset + 'px)';
      });
    };

    const onUp = (ue: PointerEvent) => {
      if (ue.pointerId !== pid) return;
      cleanup();
      clearTransform();
      if (!lockedHorizontal) return;
      suppressClickUntil = Date.now() + 260;
      const elapsed = Date.now() - startTime;
      const passed = Math.abs(lastDx) > 52 || (Math.abs(lastDx) > 26 && elapsed < 240);
      if (!passed) return;
      stepPhaseByDelta(lastDx < 0 ? 1 : -1);
    };

    const onCancel = (ce: PointerEvent) => {
      if (ce.pointerId !== pid) return;
      cleanup();
      clearTransform();
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });

  modalBody.addEventListener(
    'wheel',
    ev => {
      if (!currentSwipeState || currentSwipeState.phaseKeys.length < 2) return;
      if (isBlockingOverlayOpen()) return;
      if (Math.abs(ev.deltaX) <= 34 || Math.abs(ev.deltaX) <= Math.abs(ev.deltaY) * 2.2) return;
      const target = ev.target as HTMLElement | null;
      if (target?.closest(IGNORED_SELECTOR)) return;
      if (hasHorizontalScrollRoom(target, modalBody, -ev.deltaX)) return;
      const now = Date.now();
      if (now - lastWheelNavAt < 420) return;
      if (stepPhaseByDelta(ev.deltaX > 0 ? 1 : -1)) {
        lastWheelNavAt = now;
      }
    },
    { passive: true }
  );
}

export function syncBuilderPhaseSwipeNav(state: PhaseSwipeNavState): void {
  currentSwipeState = state;
  bindModalBodySwipeOnce();
  playPendingEnterAnimation();
}
