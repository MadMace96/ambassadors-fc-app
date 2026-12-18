import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';

export interface PlayerHoldActionMenuOptions {
  playerName: string;
  position?: string;
  noteCount?: number;
  onMakeNote: () => void;
  onOpenProfile: () => void;
}

const HOLD_DELAY_MS = 450;
const MOVE_CANCEL_PX = 8;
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

export function formatHoldHintHtml(): string {
  return escapeHtml('Drag to pitch • Tap to place • Hold player for note/profile');
}
