const ROTATED_FS_CLASS = 'is-rotated-fullscreen';
const BODY_ROTATED_FS_CLASS = 'vimeo-rotated-fs-open';

let pendingPortraitCheckTimer: number | null = null;

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface ScreenOrientationWithLock {
  lock?: (orientation: OrientationLockType) => Promise<void>;
  unlock?: () => void;
}

export function getFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as WebkitDocument;
  return doc.fullscreenElement || doc.webkitFullscreenElement || null;
}

export function isFrameInFullscreen(frame: HTMLElement | null): boolean {
  if (!frame) return false;
  const fsEl = getFullscreenElement();
  return Boolean((fsEl && fsEl === frame) || frame.classList.contains(ROTATED_FS_CLASS));
}

function isPortraitViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth;
}

function clearPendingPortraitTimer(): void {
  if (pendingPortraitCheckTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(pendingPortraitCheckTimer);
    pendingPortraitCheckTimer = null;
  }
}

async function lockLandscapeOrientation(): Promise<boolean> {
  if (typeof screen === 'undefined') return false;
  const orient = screen.orientation as ScreenOrientationWithLock | undefined;
  if (!orient || typeof orient.lock !== 'function') return false;
  try {
    await orient.lock('landscape');
    return true;
  } catch {
    return false;
  }
}

export function unlockScreenOrientation(): void {
  if (typeof screen === 'undefined') return;
  const orient = screen.orientation as ScreenOrientationWithLock | undefined;
  if (!orient || typeof orient.unlock !== 'function') return;
  try {
    orient.unlock();
  } catch {
    // ignore unsupported unlock errors
  }
}

function setRotatedFallback(frame: HTMLElement | null, active: boolean): void {
  if (frame) frame.classList.toggle(ROTATED_FS_CLASS, active);
  if (typeof document !== 'undefined' && document.body) {
    document.body.classList.toggle(BODY_ROTATED_FS_CLASS, active);
  }
}

export function syncRotatedFullscreenOnResize(frame: HTMLElement | null, onSyncUi?: () => void): void {
  if (!frame || !frame.classList.contains(ROTATED_FS_CLASS)) return;
  if (!isPortraitViewport()) {
    setRotatedFallback(frame, false);
    if (typeof onSyncUi === 'function') onSyncUi();
  }
}

export async function enterLandscapeFullscreen(frame: HTMLElement, onSyncUi?: () => void): Promise<void> {
  clearPendingPortraitTimer();
  const startedPortrait = isPortraitViewport();
  const wkFrame = frame as WebkitElement;
  const reqFs =
    typeof wkFrame.requestFullscreen === 'function'
      ? () => wkFrame.requestFullscreen()
      : typeof wkFrame.webkitRequestFullscreen === 'function'
        ? () => wkFrame.webkitRequestFullscreen!()
        : null;

  let enteredNative = false;
  if (reqFs) {
    try {
      await reqFs();
      enteredNative = Boolean(getFullscreenElement());
    } catch {
      enteredNative = false;
    }
  }

  let locked = false;
  if (startedPortrait) {
    locked = await lockLandscapeOrientation();
  }

  if (startedPortrait && (!enteredNative || !locked)) {
    const applyIfStillPortrait = () => {
      pendingPortraitCheckTimer = null;
      if (!isPortraitViewport()) return;
      const fsEl = getFullscreenElement();
      if (fsEl && fsEl !== frame) return;
      setRotatedFallback(frame, true);
      if (typeof onSyncUi === 'function') onSyncUi();
    };
    if (!enteredNative) {
      applyIfStillPortrait();
    } else if (typeof window !== 'undefined') {
      pendingPortraitCheckTimer = window.setTimeout(applyIfStillPortrait, 180);
    }
  }

  if (typeof onSyncUi === 'function') onSyncUi();
}

export async function exitLandscapeFullscreen(frame: HTMLElement | null, onSyncUi?: () => void): Promise<void> {
  clearPendingPortraitTimer();
  setRotatedFallback(frame, false);
  if (typeof document !== 'undefined') {
    const doc = document as WebkitDocument;
    if (getFullscreenElement()) {
      try {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // ignore fullscreen exit error
      }
    }
  }
  unlockScreenOrientation();
  if (typeof onSyncUi === 'function') onSyncUi();
}

export async function toggleLandscapeFullscreen(frame: HTMLElement, onSyncUi?: () => void): Promise<void> {
  if (isFrameInFullscreen(frame)) {
    await exitLandscapeFullscreen(frame, onSyncUi);
  } else {
    await enterLandscapeFullscreen(frame, onSyncUi);
  }
}
