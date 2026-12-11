import { initMobilePreviewController } from './mobilePreview.ts';

export type ThemeMode = 'system' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const THEME_STORAGE_KEY = 'afc_theme_mode';

let mediaListenerAttached = false;
let currentMode: ThemeMode = 'system';

export function normalizeThemeMode(raw: unknown): ThemeMode {
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system';
}

export function getSavedThemeMode(): ThemeMode {
  try {
    return normalizeThemeMode(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === 'light' || mode === 'dark') return mode;
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
  } catch {
    // ignore matchMedia errors
  }
  return 'light';
}

export function getThemeModeState(): { mode: ThemeMode; resolved: ResolvedTheme } {
  const mode = getSavedThemeMode();
  return { mode, resolved: resolveTheme(mode) };
}

export function syncThemeControlsUi(): void {
  const { mode, resolved } = getThemeModeState();

  const cycleBtn = document.getElementById('themeModeCycleBtn');
  if (cycleBtn) {
    const icon = mode === 'dark' ? '&#127769;' : mode === 'light' ? '&#9728;' : '&#9680;';
    const shortLabel = mode === 'dark' ? 'Dark' : mode === 'light' ? 'Light' : 'Auto';
    cycleBtn.innerHTML = icon + ' ' + shortLabel;
    cycleBtn.title =
      'Display Theme: ' +
      (mode === 'system' ? 'Auto (' + (resolved === 'dark' ? 'Dark' : 'Light') + ' via System)' : shortLabel) +
      ' — Click to switch';
    cycleBtn.setAttribute('aria-label', cycleBtn.title);
    cycleBtn.setAttribute('data-theme-mode', mode);
  }

  document.querySelectorAll('.theme-mode-option-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    const opt = btn.getAttribute('data-theme-option');
    const isActive = opt === mode;
    btn.classList.remove('btn-primary', 'btn-outline');
    btn.classList.add(isActive ? 'btn-primary' : 'btn-outline');
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });

  const statusEl = document.getElementById('settingsThemeResolvedStatus');
  if (statusEl) {
    const activeText = resolved === 'dark' ? 'Dark' : 'Light';
    statusEl.textContent =
      mode === 'system' ? 'Active: ' + activeText + ' (Following System)' : 'Active: ' + activeText;
  }
}

export function applyThemeMode(modeInput: ThemeMode, persist = false): { mode: ThemeMode; resolved: ResolvedTheme } {
  const mode = normalizeThemeMode(modeInput);
  const resolved = resolveTheme(mode);
  currentMode = mode;

  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch {
      // ignore storage errors
    }
  }

  if (typeof document !== 'undefined' && document.documentElement) {
    const root = document.documentElement;
    root.dataset.themeMode = mode;
    root.dataset.resolvedTheme = resolved;
    root.style.colorScheme = resolved;

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const primaryColor = getComputedStyle(root).getPropertyValue('--afc-primary').trim() || '#0A2647';
      metaTheme.setAttribute('content', resolved === 'dark' ? '#1e1f22' : primaryColor);
    }
  }

  syncThemeControlsUi();
  return { mode, resolved };
}

export function setThemeMode(modeInput: ThemeMode, showToast?: (msg: string) => void): void {
  const { mode, resolved } = applyThemeMode(modeInput, true);
  if (showToast) {
    const msg =
      mode === 'system'
        ? 'Theme set to System Auto (' + (resolved === 'dark' ? 'Dark' : 'Light') + ').'
        : 'Theme switched to ' + (mode === 'dark' ? 'Dark' : 'Light') + ' Mode.';
    showToast(msg);
  }
}

export function cycleThemeMode(showToast?: (msg: string) => void): void {
  const order: ThemeMode[] = ['system', 'light', 'dark'];
  const cur = getSavedThemeMode();
  const next = order[(order.indexOf(cur) + 1) % order.length];
  setThemeMode(next, showToast);
}

export function initThemeController(showToast?: (msg: string) => void): void {
  const saved = getSavedThemeMode();
  applyThemeMode(saved, false);
  initMobilePreviewController();

  const cycleBtn = document.getElementById('themeModeCycleBtn');
  if (cycleBtn) {
    cycleBtn.onclick = () => cycleThemeMode(showToast);
  }

  document.querySelectorAll('.theme-mode-option-btn').forEach(node => {
    const btn = node as HTMLButtonElement;
    btn.onclick = () => {
      const opt = normalizeThemeMode(btn.getAttribute('data-theme-option'));
      setThemeMode(opt, showToast);
    };
  });

  if (!mediaListenerAttached && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    mediaListenerAttached = true;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleOsChange = () => {
      if (currentMode === 'system' || getSavedThemeMode() === 'system') {
        applyThemeMode('system', false);
      }
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleOsChange);
    } else if (typeof (mq as any).addListener === 'function') {
      (mq as any).addListener(handleOsChange);
    }
  }
}
