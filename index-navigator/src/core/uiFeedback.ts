export interface CustomConfirmModalOptions {
  title?: string;
  message?: string;
  detailsHtml?: string;
  confirmBtnClass?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
}

export function removeToastElement(el: HTMLElement | null | undefined): void {
  if (!el || el.dataset.removing === '1') return;
  el.dataset.removing = '1';
  el.style.opacity = '0';
  el.style.transition = 'opacity 0.2s ease';
  setTimeout(() => {
    if (el.parentNode) el.parentNode.removeChild(el);
  }, 210);
}

export function pruneExpiredToasts(): void {
  const container = document.getElementById('toastContainer');
  if (!container) return;
  const now = Date.now();
  Array.from(container.children).forEach(node => {
    const child = node as HTMLElement;
    const exp = Number((child.dataset && child.dataset.expiresAt) || 0);
    if (exp > 0 && now >= exp) {
      removeToastElement(child);
    }
  });
}

export function showToast(message: unknown): void {
  const container = document.getElementById('toastContainer');
  const cleanMsg = String(message == null ? '' : message).trim();
  if (!container || !cleanMsg) return;
  pruneExpiredToasts();

  const existing = Array.from(container.children).find(node => {
    const child = node as HTMLElement;
    return child.dataset && child.dataset.toastMsg === cleanMsg && child.dataset.removing !== '1';
  }) as HTMLElement | undefined;

  if (existing) {
    existing.dataset.expiresAt = String(Date.now() + 2200);
    setTimeout(() => pruneExpiredToasts(), 2250);
    return;
  }

  while (container.children.length >= 2) {
    const oldest = container.firstElementChild;
    if (!oldest) break;
    if (oldest.parentNode) oldest.parentNode.removeChild(oldest);
  }

  const el = document.createElement('div');
  el.className = 'toast';
  el.dataset.toastMsg = cleanMsg;
  el.dataset.expiresAt = String(Date.now() + 2200);
  el.setAttribute('role', 'status');

  const textSpan = document.createElement('span');
  textSpan.className = 'toast-text';
  textSpan.textContent = cleanMsg;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast-close-btn';
  closeBtn.setAttribute('aria-label', 'Dismiss notice');
  closeBtn.innerHTML = '&times;';
  closeBtn.onclick = e => {
    e.stopPropagation();
    if (el.parentNode) el.parentNode.removeChild(el);
  };

  el.onclick = () => {
    if (el.parentNode) el.parentNode.removeChild(el);
  };

  el.appendChild(textSpan);
  el.appendChild(closeBtn);
  container.appendChild(el);

  setTimeout(() => pruneExpiredToasts(), 2250);
}

export function openCustomPromptModal(
  title: string,
  message: string,
  defaultVal: string,
  onConfirm?: (value: string) => void
): void {
  const modal = document.getElementById('customModalBackdrop');
  const titleEl = document.getElementById('modalTitle');
  const msgEl = document.getElementById('modalMessage');
  const detailsEl = document.getElementById('modalDetailsBox');
  const inputWrap = document.getElementById('modalInputWrap');
  const videoWrap = document.getElementById('modalVideoEditWrap');
  const textInput = document.getElementById('modalTextInput') as HTMLInputElement | null;
  const confirmBtn = document.getElementById('modalConfirmBtn') as HTMLButtonElement | null;
  const cancelBtn = document.getElementById('modalCancelBtn') as HTMLButtonElement | null;
  if (!modal || !textInput) return;

  if (titleEl) titleEl.textContent = title || 'Edit';
  if (msgEl) msgEl.textContent = message || '';
  if (detailsEl) {
    detailsEl.style.display = 'none';
    detailsEl.innerHTML = '';
  }
  if (videoWrap) videoWrap.style.display = 'none';
  if (inputWrap) inputWrap.style.display = 'block';
  textInput.value = defaultVal || '';
  if (confirmBtn) {
    confirmBtn.className = 'btn btn-primary btn-sm';
    confirmBtn.textContent = 'Save';
  }
  if (cancelBtn) cancelBtn.textContent = 'Cancel';
  modal.classList.add('open');
  setTimeout(() => textInput.focus(), 30);

  textInput.onkeydown = e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (confirmBtn) confirmBtn.click();
    }
  };
  if (cancelBtn) {
    cancelBtn.onclick = () => {
      if (inputWrap) inputWrap.style.display = 'none';
      modal.classList.remove('open');
    };
  }
  if (confirmBtn) {
    confirmBtn.onclick = () => {
      const val = textInput.value;
      if (inputWrap) inputWrap.style.display = 'none';
      modal.classList.remove('open');
      if (typeof onConfirm === 'function') onConfirm(val);
    };
  }
}

export function openCustomConfirmModal(opts?: CustomConfirmModalOptions): void {
  const cfg = opts && typeof opts === 'object' ? opts : {};
  const modal = document.getElementById('customModalBackdrop');
  const titleEl = document.getElementById('modalTitle');
  const msgEl = document.getElementById('modalMessage');
  const detailsEl = document.getElementById('modalDetailsBox');
  const inputWrap = document.getElementById('modalInputWrap');
  const videoWrap = document.getElementById('modalVideoEditWrap');
  const confirmBtn = document.getElementById('modalConfirmBtn') as HTMLButtonElement | null;
  const cancelBtn = document.getElementById('modalCancelBtn') as HTMLButtonElement | null;
  if (!modal || !confirmBtn || !cancelBtn) return;

  if (titleEl) titleEl.textContent = cfg.title || 'Confirm Action';
  if (msgEl) msgEl.textContent = cfg.message || '';
  if (inputWrap) inputWrap.style.display = 'none';
  if (videoWrap) videoWrap.style.display = 'none';
  if (detailsEl) {
    if (cfg.detailsHtml) {
      detailsEl.innerHTML = cfg.detailsHtml;
      detailsEl.style.display = 'block';
    } else {
      detailsEl.innerHTML = '';
      detailsEl.style.display = 'none';
    }
  }
  confirmBtn.className = cfg.confirmBtnClass || 'btn btn-emerald btn-sm';
  confirmBtn.textContent = cfg.confirmLabel || 'Confirm';
  cancelBtn.textContent = cfg.cancelLabel || 'Cancel';
  modal.classList.add('open');

  cancelBtn.onclick = () => {
    if (detailsEl) {
      detailsEl.style.display = 'none';
      detailsEl.innerHTML = '';
    }
    modal.classList.remove('open');
    if (typeof cfg.onCancel === 'function') cfg.onCancel();
  };
  confirmBtn.onclick = () => {
    if (detailsEl) {
      detailsEl.style.display = 'none';
      detailsEl.innerHTML = '';
    }
    modal.classList.remove('open');
    if (typeof cfg.onConfirm === 'function') cfg.onConfirm();
  };
}

export function copyTextToClipboard(textStr: string): void {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(textStr).catch(() => {});
  }
  const tmp = document.createElement('textarea');
  tmp.value = textStr;
  document.body.appendChild(tmp);
  tmp.select();
  try {
    document.execCommand('copy');
  } catch {
    // ignore clipboard fallback errors
  }
  document.body.removeChild(tmp);
}
