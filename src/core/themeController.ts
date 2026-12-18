import { initMobilePreviewController } from './mobilePreview.ts';

export type ThemeMode = 'system' | 'light' | 'ash' | 'dark' | 'onyx';
export type ResolvedTheme = 'light' | 'dark';
export type ThemeShade = 'light' | 'ash' | 'dark' | 'onyx';

const THEME_STORAGE_KEY = 'afc_theme_mode';

const THEME_LABELS: Record<ThemeMode, string> = {
  system: 'Auto',
  light: 'Light',
  ash: 'Ash',
  dark: 'Dark',
  onyx: 'Onyx'
};

const THEME_META_COLORS: Record<ThemeShade, string> = {
  light: '#0A2647',
  ash: '#2b2d31',
  dark: '#1a1a1e',
  onyx: '#000000'
};

let mediaListenerAttached = false;
let currentMode: ThemeMode = 'system';

export function normalizeThemeMode(raw: unknown): ThemeMode {
  return raw === 'light' || raw === 'ash' || raw === 'dark' || raw === 'onyx' || raw === 'system'
    ? raw
    : 'system';
}

export function getSavedThemeMode(): ThemeMode {
  try {
    return normalizeThemeMode(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

export function resolveThemeShade(mode: ThemeMode): ThemeShade {
  if (mode === 'light' || mode === 'ash' || mode === 'dark' || mode === 'onyx') return mode;
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
  } catch {
    // ignore matchMedia errors
  }
  return 'light';
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  return resolveThemeShade(mode) === 'light' ? 'light' : 'dark';
}

export function getThemeModeState(): { mode: ThemeMode; resolved: ResolvedTheme; shade: ThemeShade } {
  const mode = getSavedThemeMode();
  const shade = resolveThemeShade(mode);
  return { mode, resolved: shade === 'light' ? 'light' : 'dark', shade };
}

export function syncThemeControlsUi(): void {
  const { mode, resolved, shade } = getThemeModeState();

  const cycleBtn = document.getElementById('themeModeCycleBtn');
  if (cycleBtn) {
    const icon = mode === 'light' ? '&#9728;' : mode === 'system' ? '&#9680;' : '&#127769;';
    const shortLabel = THEME_LABELS[mode];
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
    if (btn.classList.contains('theme-swatch-btn')) {
      btn.classList.toggle('is-active', isActive);
    } else {
      btn.classList.remove('btn-primary', 'btn-outline');
      btn.classList.add(isActive ? 'btn-primary' : 'btn-outline');
    }
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });

  const statusEl = document.getElementById('settingsThemeResolvedStatus');
  if (statusEl) {
    const shadeLabel = THEME_LABELS[shade];
    statusEl.textContent =
      mode === 'system' ? 'Active: ' + shadeLabel + ' (Following System)' : 'Active: ' + shadeLabel;
  }
}

export function applyThemeMode(
  modeInput: ThemeMode,
  persist = false
): { mode: ThemeMode; resolved: ResolvedTheme; shade: ThemeShade } {
  const mode = normalizeThemeMode(modeInput);
  const shade = resolveThemeShade(mode);
  const resolved: ResolvedTheme = shade === 'light' ? 'light' : 'dark';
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
    root.dataset.themeShade = shade;
    root.dataset.resolvedTheme = resolved;
    root.style.colorScheme = resolved;

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const primaryColor = getComputedStyle(root).getPropertyValue('--afc-primary').trim() || '#0A2647';
      metaTheme.setAttribute('content', resolved === 'dark' ? THEME_META_COLORS[shade] : primaryColor);
    }
  }

  syncThemeControlsUi();
  return { mode, resolved, shade };
}

export function setThemeMode(modeInput: ThemeMode, showToast?: (msg: string) => void): void {
  const { mode, shade } = applyThemeMode(modeInput, true);
  if (showToast) {
    const msg =
      mode === 'system'
        ? 'Theme synced to system (' + THEME_LABELS[shade] + ').'
        : 'Theme switched to ' + THEME_LABELS[mode] + ' mode.';
    showToast(msg);
  }
}

export function cycleThemeMode(showToast?: (msg: string) => void): void {
  const order: ThemeMode[] = ['system', 'light', 'ash', 'dark', 'onyx'];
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
