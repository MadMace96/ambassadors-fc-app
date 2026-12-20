const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])'
].join(',');

function getOpenModals(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.modal-backdrop.open, .sticky-sheet-backdrop.open'));
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    el => el.offsetParent !== null || el.getClientRects().length > 0
  );
}

function closeTopModal(modal: HTMLElement): void {
  const closeBtn = modal.querySelector<HTMLButtonElement>(
    '[data-modal-close], .modal-close-btn, .sb-modal-close, #modalCancelBtn, button[aria-label*="Close" i]'
  );
  if (closeBtn && !closeBtn.disabled) {
    closeBtn.click();
    return;
  }
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
}

export function initModalAccessibility(): void {
  if (typeof document === 'undefined' || (window as any).__afcModalA11yBound) return;
  (window as any).__afcModalA11yBound = true;

  // Ensure toast notifications and live match status expose polite aria-live announcements.
  const toastContainer = document.getElementById('toastContainer');
  if (toastContainer && !toastContainer.hasAttribute('aria-live')) {
    toastContainer.setAttribute('aria-live', 'polite');
    toastContainer.setAttribute('aria-atomic', 'true');
  }
  const voiceSheet = document.getElementById('gameVoiceSheet');
  if (voiceSheet) {
    voiceSheet.setAttribute('role', 'region');
    if (!voiceSheet.hasAttribute('aria-label')) voiceSheet.setAttribute('aria-label', 'Voice Notes');
  }

  // Add dialog semantics to all modal containers once on boot.
  document.querySelectorAll<HTMLElement>('.modal-backdrop, .sticky-sheet-backdrop').forEach(backdrop => {
    if (!backdrop.hasAttribute('role')) backdrop.setAttribute('role', 'dialog');
    if (!backdrop.hasAttribute('aria-modal')) backdrop.setAttribute('aria-modal', 'true');
    if (!backdrop.hasAttribute('aria-label')) {
      const heading = backdrop.querySelector('h1, h2, h3, h4, .modal-title');
      const label = heading?.textContent?.trim();
      if (label) backdrop.setAttribute('aria-label', label);
    }
  });

  const lastFocusByModal = new WeakMap<HTMLElement, HTMLElement>();

  // Track open/close transitions so focus moves in cleanly and returns on close.
  const observer = new MutationObserver(mutations => {
    for (const mut of mutations) {
      if (mut.type !== 'attributes' || mut.attributeName !== 'class') continue;
      const target = mut.target as HTMLElement;
      if (!target.classList.contains('modal-backdrop') && !target.classList.contains('sticky-sheet-backdrop')) continue;
      const isOpen = target.classList.contains('open');
      target.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
      if (isOpen) {
        const active = document.activeElement as HTMLElement | null;
        if (active && !target.contains(active)) {
          lastFocusByModal.set(target, active);
        }
        const focusables = getFocusableElements(target);
        if (focusables.length > 0 && !target.contains(document.activeElement)) {
          requestAnimationFrame(() => focusables[0].focus());
        }
      } else {
        const prev = lastFocusByModal.get(target);
        if (prev && prev.isConnected) {
          requestAnimationFrame(() => prev.focus());
        }
        lastFocusByModal.delete(target);
      }
    }
  });
  observer.observe(document.body, { attributes: true, attributeFilter: ['class'], subtree: true });

  // Handle Escape-to-close and Tab focus trap inside the topmost open modal.
  document.addEventListener('keydown', e => {
    const openModals = getOpenModals();
    if (openModals.length === 0) return;
    const topModal = openModals[openModals.length - 1];

    if (e.key === 'Escape') {
      e.preventDefault();
      closeTopModal(topModal);
      return;
    }

    if (e.key !== 'Tab') return;
    const focusables = getFocusableElements(topModal);
    if (focusables.length === 0) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
}
