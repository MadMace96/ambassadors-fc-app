export interface HorizontalSwipeNavOptions<T extends string> {
  rootEl: HTMLElement;
  getAvailable: () => T[];
  getCurrent: () => T;
  onStep: (nextTab: T, direction: 'next' | 'prev') => void;
  extraIgnoreSelector?: string;
  allowButtonSwipe?: boolean;
  isEnabled?: () => boolean;
}

const TOUCH_MIN_DX = 48;
const TOUCH_MAX_MS = 750;
const POINTER_MIN_DX = 56;
const WHEEL_ACCUM_THRESHOLD = 52;
const WHEEL_RESET_MS = 220;
const WHEEL_COOLDOWN_MS = 480;

function isTargetIgnored(
  target: EventTarget | null,
  rootEl: HTMLElement,
  extraIgnoreSelector?: string,
  allowButtonSwipe = false
): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== rootEl) {
    const tag = el.tagName.toLowerCase();
    if (
      tag === 'input' ||
      tag === 'textarea' ||
      tag === 'select' ||
      (!allowButtonSwipe && tag === 'button') ||
      tag === 'a' ||
      tag === 'iframe' ||
      el.isContentEditable ||
      el.getAttribute('draggable') === 'true'
    ) {
      return true;
    }
    if (extraIgnoreSelector && el.matches(extraIgnoreSelector)) {
      return true;
    }
    if (el.scrollWidth > el.clientWidth + 6) {
      const ox = window.getComputedStyle(el).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
    el = el.parentElement;
  }
  return false;
}

function clearDragSelection(): void {
  if (typeof window !== 'undefined' && window.getSelection) {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) sel.removeAllRanges();
  }
}

const boundRoots = new WeakSet<HTMLElement>();

export function bindHorizontalSwipeNav<T extends string>(
  opts: HorizontalSwipeNavOptions<T>
): void {
  if (typeof document === 'undefined') return;
  const { rootEl } = opts;
  if (!rootEl || boundRoots.has(rootEl)) return;
  boundRoots.add(rootEl);

  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;
  let touchTracking = false;

  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartTime = 0;
  let dragTracking = false;

  let wheelAccumX = 0;
  let lastWheelEventAt = 0;
  let lastWheelNavAt = 0;
  let lastSwipeNavAt = 0;

  const isActive = () => (typeof opts.isEnabled === 'function' ? opts.isEnabled() : true);

  if (opts.allowButtonSwipe) {
    rootEl.addEventListener(
      'click',
      (e: MouseEvent) => {
        if (lastSwipeNavAt && Date.now() - lastSwipeNavAt < 280) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true
    );
  }

  const step = (direction: 'next' | 'prev') => {
    if (!isActive()) return;
    const list = opts.getAvailable();
    if (list.length < 2) return;
    const cur = opts.getCurrent();
    const idx = Math.max(0, list.indexOf(cur));
    const nextIdx =
      direction === 'next'
        ? (idx + 1) % list.length
        : (idx - 1 + list.length) % list.length;
    lastSwipeNavAt = Date.now();
    opts.onStep(list[nextIdx], direction);
  };

  rootEl.addEventListener(
    'touchstart',
    (e: TouchEvent) => {
      if (!isActive() || e.touches.length !== 1 || isTargetIgnored(e.target, rootEl, opts.extraIgnoreSelector, opts.allowButtonSwipe)) {
        touchTracking = false;
        return;
      }
      const pt = e.touches[0];
      touchStartX = pt.clientX;
      touchStartY = pt.clientY;
      touchStartTime = Date.now();
      touchTracking = true;
    },
    { passive: true }
  );

  rootEl.addEventListener('touchcancel', () => { touchTracking = false; }, { passive: true });

  rootEl.addEventListener(
    'touchend',
    (e: TouchEvent) => {
      if (!touchTracking || e.changedTouches.length !== 1) {
        touchTracking = false;
        return;
      }
      touchTracking = false;
      const pt = e.changedTouches[0];
      const dx = pt.clientX - touchStartX;
      const dy = pt.clientY - touchStartY;
      if (Date.now() - touchStartTime > TOUCH_MAX_MS) return;
      if (Math.abs(dx) < TOUCH_MIN_DX || Math.abs(dx) < Math.abs(dy) * 1.35) return;
      step(dx < 0 ? 'next' : 'prev');
    },
    { passive: true }
  );

  rootEl.addEventListener('mousedown', (e: MouseEvent) => {
    if (!isActive() || e.button !== 0 || isTargetIgnored(e.target, rootEl, opts.extraIgnoreSelector, opts.allowButtonSwipe)) {
      dragTracking = false;
      return;
    }
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragStartTime = Date.now();
    dragTracking = true;
  });

  window.addEventListener('mouseup', (e: MouseEvent) => {
    if (!dragTracking) return;
    dragTracking = false;
    if (!isActive() || Date.now() - dragStartTime > TOUCH_MAX_MS) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    if (Math.abs(dx) < POINTER_MIN_DX || Math.abs(dx) < Math.abs(dy) * 1.45) return;
    clearDragSelection();
    step(dx < 0 ? 'next' : 'prev');
  });

  rootEl.addEventListener(
    'wheel',
    (e: WheelEvent) => {
      if (!isActive() || isTargetIgnored(e.target, rootEl, opts.extraIgnoreSelector, false)) return;
      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      if (absX < 2 || absX < absY * 1.45) {
        wheelAccumX = 0;
        return;
      }
      const now = Date.now();
      if (now - lastWheelNavAt < WHEEL_COOLDOWN_MS) {
        wheelAccumX = 0;
        return;
      }
      if (now - lastWheelEventAt > WHEEL_RESET_MS) {
        wheelAccumX = 0;
      }
      lastWheelEventAt = now;
      wheelAccumX += e.deltaX;
      if (Math.abs(wheelAccumX) >= WHEEL_ACCUM_THRESHOLD) {
        const dir: 'next' | 'prev' = wheelAccumX > 0 ? 'next' : 'prev';
        wheelAccumX = 0;
        lastWheelNavAt = now;
        step(dir);
      }
    },
    { passive: true }
  );
}

export function triggerPaneSlideAnimation(
  paneEl: HTMLElement | null,
  direction: 'next' | 'prev'
): void {
  if (!paneEl) return;
  paneEl.classList.remove('gd-panel-enter-next', 'gd-panel-enter-prev');
  void paneEl.offsetWidth;
  paneEl.classList.add(direction === 'next' ? 'gd-panel-enter-next' : 'gd-panel-enter-prev');
}
