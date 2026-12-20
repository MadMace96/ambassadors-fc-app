import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';

export interface PlayerHoldActionMenuOptions {
  playerName: string;
  position?: string;
  noteCount?: number;
  onMakeNote: () => void;
  onOpenProfile: () => void;
}

export const HOLD_MOVE_MS = 250;
export const HOLD_MENU_MS = 2000;
export const MOVE_CANCEL_PX = 8;
const HOLD_DELAY_MS = HOLD_MENU_MS;
let lastHoldFiredAt = 0;

function ensureHoldMenuEl(): HTMLElement {
  let backdrop = document.getElementById('gdPlayerHoldMenuBackdrop');
  if (backdrop) return backdrop;
  backdrop = document.createElement('div');
  backdrop.id = 'gdPlayerHoldMenuBackdrop';
  backdrop.className = 'gd-hold-menu-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.innerHTML =
    '<div class="gd-hold-menu-card">' +
      '<div class="gd-hold-menu-head">' +
        '<div id="gdHoldMenuPlayerName" class="gd-hold-menu-name"></div>' +
        '<div id="gdHoldMenuPlayerMeta" class="gd-hold-menu-meta"></div>' +
      '</div>' +
      '<div class="gd-hold-menu-actions">' +
        '<button type="button" class="btn btn-emerald" id="gdHoldMenuNoteBtn">Add / View Match Note</button>' +
        '<button type="button" class="btn btn-primary" id="gdHoldMenuProfileBtn">Open Player Profile</button>' +
        '<button type="button" class="btn btn-outline" id="gdHoldMenuCancelBtn">Cancel</button>' +
      '</div>' +
    '</div>';
  document.body.appendChild(backdrop);
  return backdrop;
}

export function openPlayerHoldActionMenu(opts: PlayerHoldActionMenuOptions): void {
  if (typeof document === 'undefined' || !opts.playerName) return;
  const backdrop = ensureHoldMenuEl();
  const nameEl = document.getElementById('gdHoldMenuPlayerName');
  const metaEl = document.getElementById('gdHoldMenuPlayerMeta');
  const noteBtn = document.getElementById('gdHoldMenuNoteBtn') as HTMLButtonElement | null;
  const profileBtn = document.getElementById('gdHoldMenuProfileBtn') as HTMLButtonElement | null;
  const cancelBtn = document.getElementById('gdHoldMenuCancelBtn') as HTMLButtonElement | null;

  const shortName = formatPlayerShortName(opts.playerName);
  const posPart = opts.position ? String(opts.position).toUpperCase() : '';
  const count = Math.max(0, Number(opts.noteCount || 0));

  if (nameEl) nameEl.textContent = shortName;
  if (metaEl) {
    metaEl.textContent =
      [posPart, count > 0 ? count + (count === 1 ? ' match note' : ' match notes') : ''].filter(Boolean).join(' • ') ||
      opts.playerName;
  }
  if (noteBtn) {
    noteBtn.textContent = count > 0 ? 'Add / View Match Notes (' + count + ')' : 'Add Match Note';
  }

  const close = () => backdrop.classList.remove('open');
  if (cancelBtn) cancelBtn.onclick = close;
  backdrop.onclick = e => {
    if (e.target === backdrop) close();
  };
  if (noteBtn) {
    noteBtn.onclick = () => {
      close();
      opts.onMakeNote();
    };
  }
  if (profileBtn) {
    profileBtn.onclick = () => {
      close();
      opts.onOpenProfile();
    };
  }
  backdrop.classList.add('open');
}

export function bindPlayerHoldGesture(
  containerEl: HTMLElement | null,
  selector: string,
  resolvePlayer: (el: HTMLElement) => { playerName: string; position?: string } | null,
  onHold: (meta: { playerName: string; position?: string }) => void
): void {
  if (!containerEl) return;
  const ignoreSel = '.att-toggle-btn, .remove-game-callup-btn, .game-absence-reason-input, .lf-game-unassign-btn, [data-note-player]';

  if (containerEl.dataset.gdHoldClickGuard !== '1') {
    containerEl.dataset.gdHoldClickGuard = '1';
    containerEl.addEventListener(
      'click',
      e => {
        if (Date.now() - lastHoldFiredAt < 650) {
          e.stopPropagation();
          e.preventDefault();
        }
      },
      true
    );
  }

  containerEl.querySelectorAll<HTMLElement>(selector).forEach(el => {
    const initialMeta = resolvePlayer(el);
    if (!initialMeta || !initialMeta.playerName) return;
    el.classList.add('is-hold-target');

    let timer: ReturnType<typeof setTimeout> | null = null;
    let startX = 0;
    let startY = 0;
    let didFire = false;

    const clearHold = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      el.classList.remove('is-hold-pressing');
    };

    const startHold = (target: EventTarget | null, x: number, y: number) => {
      if ((target as HTMLElement | null)?.closest(ignoreSel)) return;
      const meta = resolvePlayer(el);
      if (!meta || !meta.playerName) return;
      clearHold();
      didFire = false;
      startX = x;
      startY = y;
      el.classList.add('is-hold-pressing');
      timer = setTimeout(() => {
        timer = null;
        didFire = true;
        lastHoldFiredAt = Date.now();
        el.classList.remove('is-hold-pressing');
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(18);
        } catch {
          /* ignore */
        }
        onHold(meta);
      }, HOLD_DELAY_MS);
    };

    const moveCheck = (x: number, y: number) => {
      if (!timer) return;
      if (Math.hypot(x - startX, y - startY) > MOVE_CANCEL_PX) clearHold();
    };

    el.addEventListener('mousedown', e => {
      if (e.button !== 0) return;
      startHold(e.target, e.clientX, e.clientY);
    });
    el.addEventListener('mousemove', e => moveCheck(e.clientX, e.clientY));
    el.addEventListener('mouseup', clearHold);
    el.addEventListener('mouseleave', clearHold);
    el.addEventListener('dragstart', clearHold);

    el.addEventListener(
      'touchstart',
      e => {
        const pt = e.touches[0];
        if (!pt) return;
        startHold(e.target, pt.clientX, pt.clientY);
      },
      { passive: true }
    );
    el.addEventListener(
      'touchmove',
      e => {
        const pt = e.touches[0];
        if (!pt) return;
        moveCheck(pt.clientX, pt.clientY);
      },
      { passive: true }
    );
    el.addEventListener('touchend', clearHold, { passive: true });
    el.addEventListener('touchcancel', clearHold, { passive: true });

    el.addEventListener('contextmenu', e => {
      if (didFire) {
        e.preventDefault();
        return;
      }
      if ((e.target as HTMLElement | null)?.closest(ignoreSel)) return;
      const meta = resolvePlayer(el);
      if (!meta || !meta.playerName) return;
      e.preventDefault();
      clearHold();
      lastHoldFiredAt = Date.now();
      onHold(meta);
    });
  });
}

export interface TieredTokenHoldOptions {
  el: HTMLElement;
  allowMove: boolean;
  hasPlayer: boolean;
  onDragMove: (pt: { x: number; y: number }) => void;
  onDragEnd: (pt: { x: number; y: number } | undefined, moved: boolean, wasMoveReady: boolean) => void;
  onQuickTap: () => void;
  onOpenMenu: () => void;
}

export function attachTieredTokenHold(opts: TieredTokenHoldOptions): void {
  const { el, allowMove, hasPlayer, onDragMove, onDragEnd, onQuickTap, onOpenMenu } = opts;
  const ignoreSel = '[data-note-player]';
  el.classList.add('is-hold-target');

  let moveTimer: ReturnType<typeof setTimeout> | null = null;
  let menuTimer: ReturnType<typeof setTimeout> | null = null;
  let active = false;
  let moveReady = false;
  let moved = false;
  let menuFired = false;
  let startX = 0;
  let startY = 0;
  let lastTouchAt = 0;
  let isMousePress = false;

  const clearTimers = () => {
    if (moveTimer) { clearTimeout(moveTimer); moveTimer = null; }
    if (menuTimer) { clearTimeout(menuTimer); menuTimer = null; }
  };

  const clearVisuals = () => {
    el.classList.remove('is-hold-pressing', 'is-hold-move-ready');
  };

  const resetAll = () => {
    clearTimers();
    clearVisuals();
    active = false;
    moveReady = false;
    moved = false;
    isMousePress = false;
    el.style.zIndex = '10';
  };

  const detach = () => {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onEnd);
    window.removeEventListener('blur', onBlurCancel);
    window.removeEventListener('touchmove', onMove);
    window.removeEventListener('touchend', onEnd);
    window.removeEventListener('touchcancel', onEnd);
  };

  const onBlurCancel = () => {
    detach();
    resetAll();
    if (typeof document !== 'undefined') {
      document.querySelectorAll('.gd-return-bench-ghost').forEach(node => node.remove());
      document.querySelectorAll('.drag-over-bench').forEach(node => node.classList.remove('drag-over-bench'));
      el.style.opacity = '';
    }
  };

  const startPress = (target: EventTarget | null, x: number, y: number, fromMouse: boolean) => {
    if ((target as HTMLElement | null)?.closest(ignoreSel)) return;
    resetAll();
    active = true;
    menuFired = false;
    isMousePress = fromMouse;
    startX = x;
    startY = y;
    if (allowMove || hasPlayer) {
      el.classList.add('is-hold-pressing');

      if (allowMove) {
        moveReady = true;
        el.style.zIndex = '40';
        el.classList.add('is-hold-move-ready');
      }

      if (hasPlayer) {
        menuTimer = setTimeout(() => {
          menuTimer = null;
          if (!active || moved) return;
          menuFired = true;
          lastHoldFiredAt = Date.now();
          detach();
          resetAll();
          try { navigator.vibrate?.(28); } catch { /* ignore */ }
          onOpenMenu();
        }, HOLD_MENU_MS);
      }
    }
  };

  const onMove = (e: MouseEvent | TouchEvent) => {
    if (!active) return;
    if (!('touches' in e) && e.isTrusted && e.buttons === 0) {
      detach();
      resetAll();
      return;
    }
    const pt = 'touches' in e ? e.touches[0] : e;
    if (!pt) return;
    const dist = Math.hypot(pt.clientX - startX, pt.clientY - startY);
    if (!moveReady) {
      // Desktop mouse click-and-drag starts immediately on pitch tokens without waiting 0.25s.
      if (isMousePress && allowMove && dist > 5) {
        if (moveTimer) { clearTimeout(moveTimer); moveTimer = null; }
        if (menuTimer) { clearTimeout(menuTimer); menuTimer = null; }
        moveReady = true;
        moved = true;
        el.style.zIndex = '40';
        el.classList.add('is-hold-move-ready');
      } else if (dist > MOVE_CANCEL_PX) {
        detach();
        resetAll();
        return;
      } else {
        return;
      }
    }
    if (!allowMove) return;
    if (!moved && dist > 4) {
      moved = true;
      if (menuTimer) { clearTimeout(menuTimer); menuTimer = null; }
    }
    if (moved) {
      if (e.cancelable) e.preventDefault();
      onDragMove({ x: pt.clientX, y: pt.clientY });
    }
  };

  const onEnd = (e: MouseEvent | TouchEvent) => {
    if (!active) return;
    const wasMoveReady = moveReady;
    const wasMoved = moved;
    const wasMenu = menuFired;
    const pt = 'changedTouches' in e ? e.changedTouches?.[0] : (e as MouseEvent);
    detach();
    resetAll();
    if (wasMenu) return;
    if (wasMoved || wasMoveReady) {
      lastHoldFiredAt = Date.now();
      onDragEnd(pt ? { x: pt.clientX, y: pt.clientY } : undefined, wasMoved, wasMoveReady);
    } else if (allowMove) {
      onQuickTap();
    }
  };

  el.addEventListener('dragstart', e => e.preventDefault());

  el.addEventListener('mousedown', e => {
    if (e.button !== 0 || Date.now() - lastTouchAt < 500) return;
    if ((e.target as HTMLElement | null)?.closest(ignoreSel)) return;
    e.preventDefault();
    startPress(e.target, e.clientX, e.clientY, true);
    if (active) {
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onEnd);
      window.addEventListener('blur', onBlurCancel);
    }
  });

  el.addEventListener(
    'touchstart',
    e => {
      const pt = e.touches[0];
      if (!pt) return;
      lastTouchAt = Date.now();
      startPress(e.target, pt.clientX, pt.clientY, false);
      if (active) {
        window.addEventListener('touchmove', onMove, { passive: false });
        window.addEventListener('touchend', onEnd, { passive: true });
        window.addEventListener('touchcancel', onEnd, { passive: true });
      }
    },
    { passive: true }
  );

  el.addEventListener('contextmenu', e => {
    if (!hasPlayer || (e.target as HTMLElement | null)?.closest(ignoreSel)) return;
    e.preventDefault();
    detach();
    resetAll();
    lastHoldFiredAt = Date.now();
    onOpenMenu();
  });
}

export function formatHoldHintHtml(): string {
  return escapeHtml('Drag player immediately to move • Hold 2s for note/profile');
}

export interface GamedayPlayerMenuActions {
  onMakeNote: (playerName: string, pos?: string) => void;
  onOpenProfile: (playerName: string) => void;
  getNoteCount?: (playerName: string) => number;
}

let gamedayMenuActions: GamedayPlayerMenuActions | null = null;

export function registerGamedayPlayerMenuActions(actions: GamedayPlayerMenuActions): void {
  gamedayMenuActions = actions;
}

export function openGamedayPlayerHoldMenu(playerName: string, position?: string): void {
  const clean = String(playerName || '').trim();
  if (!clean || !gamedayMenuActions) return;
  openPlayerHoldActionMenu({
    playerName: clean,
    position,
    noteCount: gamedayMenuActions.getNoteCount ? gamedayMenuActions.getNoteCount(clean) : 0,
    onMakeNote: () => gamedayMenuActions?.onMakeNote(clean, position),
    onOpenProfile: () => gamedayMenuActions?.onOpenProfile(clean)
  });
}
