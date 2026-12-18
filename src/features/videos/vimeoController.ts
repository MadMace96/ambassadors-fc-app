import { showToast } from '../../core/uiFeedback.ts';
import {
  extractVimeoMeta,
  formatPlaybackTime,
  getDrillVideoMeta,
  getDrillVideoVariations,
  isDirectVideoFile,
  isEmbeddableVideoSource,
  isVimeoSourceUrl,
  normalizeVideoEmbedUrl
} from '../../shared/utils/media.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import { renderDrillCreatorTagHtml } from '../drills/curriculumAnalytics.ts';
import {
  clampForwardSeek, consumeForwardScrubWarning,
  getMaxReachedPlaybackSecond, getTrackedYoutubeMetrics, getTrackedYoutubePlaybackState,
  hasEarnedAutoCompletion, isForwardScrubLocked, markScrubOrJumpBreak,
  recordNaturalPlaybackProgress, resetWatchedPlaybackBuckets, setFirstWatchScrubLock,
  setTrackedVideoContext, setTrackedYoutubePlaybackInfo
} from './videoWatchTracker.ts';
import {
  exitLandscapeFullscreen,
  getFullscreenElement,
  isFrameInFullscreen,
  syncRotatedFullscreenOnResize,
  toggleLandscapeFullscreen,
  unlockScreenOrientation
} from './fullscreenHelper.ts';

export const SVG_ICON_PLAY =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.86-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z"/></svg>';
export const SVG_ICON_PAUSE =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4.5" width="4.2" height="15" rx="1.2"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2"/></svg>';
export const SVG_ICON_CENTER_PLAY =
  '<svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" style="margin-left:3px;" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.86-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14Z"/></svg>';
export const SVG_ICON_REWIND_10 =
  '<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><text x="12" y="15.2" text-anchor="middle" fill="currentColor" stroke="none" font-size="7.4" font-weight="800" font-family="system-ui,sans-serif">10</text></svg>';
export const SVG_ICON_VOL_HIGH =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.8a9 9 0 0 1 0 12.4"/></svg>';
export const SVG_ICON_VOL_LOW =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>';
export const SVG_ICON_VOL_MUTE =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>';
export const SVG_ICON_FULLSCREEN_ENTER =
  '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>';
export const SVG_ICON_FULLSCREEN_EXIT =
  '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></svg>';

export interface VimeoPlayerState {
  active: boolean;
  paused: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  isScrubbing: boolean;
  volPopoverOpen: boolean;
  hideTimer: ReturnType<typeof setTimeout> | null;
}

export const activeVimeoPlayerState: VimeoPlayerState = {
  active: false,
  paused: false,
  currentTime: 0,
  duration: 0,
  volume: 1,
  muted: false,
  isScrubbing: false,
  volPopoverOpen: false,
  hideTimer: null
};

let activeVideoItemForTracking: Record<string, any> | null = null;
let activeVideoCompletedInOpen = false;
let activeVideoInitialMuted = true;
let activeVideoAppliedInitialMute = false;
let activeVideoCompletionHandler: ((item: Record<string, any>, method: 'auto' | 'manual') => void) | null = null;
let activeVideoWatchStatusGetter:
  | ((item: Record<string, any>) => { watched: boolean; watchCount: number; totalClubWatches: number })
  | null = null;

export function updateEmbeddedVideoWatchStatusUi(): void {
  const statusBadge = document.getElementById('embeddedVideoWatchedStatusBadge');
  if (!activeVideoItemForTracking) return;
  const st = activeVideoWatchStatusGetter
    ? activeVideoWatchStatusGetter(activeVideoItemForTracking)
    : { watched: activeVideoCompletedInOpen, watchCount: activeVideoCompletedInOpen ? 1 : 0, totalClubWatches: 0 };

  if (statusBadge) {
    if (st.watched || st.totalClubWatches > 0) {
      statusBadge.style.display = 'inline-flex';
      statusBadge.className = 'badge ' + (st.watched ? 'badge-emerald' : 'badge-navy');
      statusBadge.textContent = st.watched
        ? 'Watched ✓ (' + st.watchCount + '×)' + (st.totalClubWatches > st.watchCount ? ' • Club: ' + st.totalClubWatches : '')
        : 'Club Watches: ' + st.totalClubWatches;
    } else {
      statusBadge.style.display = 'none';
    }
  }
}

export function triggerActiveVideoCompleted(method: 'auto' | 'manual'): void {
  if (!activeVideoItemForTracking) return;
  if (activeVideoCompletedInOpen) {
    updateEmbeddedVideoWatchStatusUi();
    return;
  }
  activeVideoCompletedInOpen = true;
  setFirstWatchScrubLock(false);
  if (typeof activeVideoCompletionHandler === 'function') { activeVideoCompletionHandler(activeVideoItemForTracking, method); }
  updateEmbeddedVideoWatchStatusUi();
  if (activeVimeoPlayerState.active) syncVimeoControlsUi();
}

export function postVimeoPlayerCommand(method: string, value?: unknown): void {
  const iframe = document.getElementById('afcVimeoEmbedIframe') as HTMLIFrameElement | null;
  if (!iframe || !iframe.contentWindow) return;
  const payload = value !== undefined ? { method, value } : { method };
  try {
    iframe.contentWindow.postMessage(JSON.stringify(payload), 'https://player.vimeo.com');
  } catch {
    // ignore cross-origin frame post errors
  }
}

export function revealVimeoControls(delayMs = 2400): void {
  const playerFrame = document.getElementById('embeddedVideoPlayerFrame');
  if (!playerFrame || !activeVimeoPlayerState.active) return;
  playerFrame.classList.add('controls-visible');
  if (activeVimeoPlayerState.hideTimer) {
    clearTimeout(activeVimeoPlayerState.hideTimer);
    activeVimeoPlayerState.hideTimer = null;
  }
  if (!activeVimeoPlayerState.paused && !activeVimeoPlayerState.isScrubbing && !activeVimeoPlayerState.volPopoverOpen) {
    activeVimeoPlayerState.hideTimer = setTimeout(() => {
      const pf = document.getElementById('embeddedVideoPlayerFrame');
      if (pf && !activeVimeoPlayerState.paused && !activeVimeoPlayerState.isScrubbing && !activeVimeoPlayerState.volPopoverOpen) {
        pf.classList.remove('controls-visible');
      }
    }, delayMs);
  }
}

export function setVimeoVolumePopoverOpen(isOpen: boolean): void {
  activeVimeoPlayerState.volPopoverOpen = Boolean(isOpen);
  const playerFrame = document.getElementById('embeddedVideoPlayerFrame');
  const popoverEl = document.getElementById('vimeoVolumePopover');
  if (popoverEl) popoverEl.classList.toggle('open', activeVimeoPlayerState.volPopoverOpen);
  if (playerFrame) playerFrame.classList.toggle('vol-open', activeVimeoPlayerState.volPopoverOpen);
  if (activeVimeoPlayerState.volPopoverOpen) {
    revealVimeoControls(4000);
  } else {
    revealVimeoControls(2200);
  }
}

export function syncVimeoControlsUi(): void {
  const playerFrame = document.getElementById('embeddedVideoPlayerFrame');
  const playBtn = document.getElementById('vimeoCtrlPlayPauseBtn');
  const scrubEl = document.getElementById('vimeoCtrlScrubInput') as HTMLInputElement | null;
  const scrubFill = document.getElementById('vimeoScrubFill');
  const scrubThumb = document.getElementById('vimeoScrubThumb');
  const timeEl = document.getElementById('vimeoCtrlTimeReadout');
  const volBtn = document.getElementById('vimeoCtrlVolBtn');
  const volMuteMini = document.getElementById('vimeoVolMuteMiniBtn');
  const volPctEl = document.getElementById('vimeoVolPctReadout');
  const volEl = document.getElementById('vimeoCtrlVolumeInput') as HTMLInputElement | null;
  const fsBtn = document.getElementById('vimeoCtrlFullscreenBtn');

  const isPaused = Boolean(activeVimeoPlayerState.paused);
  const fwdLocked = isForwardScrubLocked();
  if (playerFrame) { playerFrame.classList.toggle('is-paused', isPaused); playerFrame.classList.toggle('is-scrubbing', Boolean(activeVimeoPlayerState.isScrubbing)); playerFrame.classList.toggle('is-forward-locked', fwdLocked); }
  if (playBtn) { playBtn.innerHTML = isPaused ? SVG_ICON_PLAY : SVG_ICON_PAUSE; playBtn.setAttribute('aria-label', isPaused ? 'Play' : 'Pause'); playBtn.setAttribute('title', isPaused ? 'Play' : 'Pause'); }
  const dur = Math.max(0, Number(activeVimeoPlayerState.duration) || 0);
  const cur = Math.min(dur || 999999, Math.max(0, Number(activeVimeoPlayerState.currentTime) || 0));
  const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
  if (scrubEl && !activeVimeoPlayerState.isScrubbing) { scrubEl.max = dur > 0 ? String(Math.floor(dur * 10) / 10) : '100'; scrubEl.value = dur > 0 ? String(cur) : '0'; scrubEl.disabled = dur <= 0; scrubEl.title = fwdLocked ? 'Watch through once before skipping ahead' : 'Seek video timeline'; }
  const scrubReached = document.getElementById('vimeoScrubReached');
  if (scrubReached) scrubReached.style.width = (fwdLocked && dur > 0 ? Math.min(100, Math.max(0, (getMaxReachedPlaybackSecond() / dur) * 100)) : 100) + '%';
  if (scrubFill) scrubFill.style.width = pct + '%';
  if (scrubThumb) scrubThumb.style.left = pct + '%';
  const miniFill = document.getElementById('vimeoMiniProgressFill');
  if (miniFill) miniFill.style.width = pct + '%';
  if (timeEl) {
    timeEl.textContent = formatPlaybackTime(cur) + ' / ' + (dur > 0 ? formatPlaybackTime(dur) : '--:--');
  }

  const effectiveVol = activeVimeoPlayerState.muted ? 0 : activeVimeoPlayerState.volume;
  const volIcon =
    activeVimeoPlayerState.muted || effectiveVol <= 0.01
      ? SVG_ICON_VOL_MUTE
      : effectiveVol < 0.5
        ? SVG_ICON_VOL_LOW
        : SVG_ICON_VOL_HIGH;
  if (volBtn) volBtn.innerHTML = volIcon;
  if (volMuteMini) volMuteMini.innerHTML = volIcon;
  if (volPctEl) volPctEl.textContent = Math.round(effectiveVol * 100) + '%';
  if (volEl) volEl.value = String(Math.round(effectiveVol * 100));
  if (fsBtn) {
    const isFs = isFrameInFullscreen(document.getElementById('embeddedVideoPlayerFrame'));
    fsBtn.innerHTML = isFs ? SVG_ICON_FULLSCREEN_EXIT : SVG_ICON_FULLSCREEN_ENTER;
  }
}

export function teardownActiveVimeoPlayer(): void {
  if (activeVimeoPlayerState.hideTimer) {
    clearTimeout(activeVimeoPlayerState.hideTimer);
    activeVimeoPlayerState.hideTimer = null;
  }
  activeVimeoPlayerState.active = false;
  activeVimeoPlayerState.paused = false;
  activeVimeoPlayerState.currentTime = 0;
  activeVimeoPlayerState.duration = 0;
  activeVimeoPlayerState.isScrubbing = false;
  activeVimeoPlayerState.volPopoverOpen = false;
  activeVideoItemForTracking = null;
  activeVideoCompletedInOpen = false;
  activeVideoInitialMuted = true;
  activeVideoAppliedInitialMute = false;
  resetWatchedPlaybackBuckets();
  activeVideoCompletionHandler = null;
  activeVideoWatchStatusGetter = null;
  const statusBadge = document.getElementById('embeddedVideoWatchedStatusBadge');
  if (statusBadge) statusBadge.style.display = 'none';
  const playerFrame = document.getElementById('embeddedVideoPlayerFrame');
  if (playerFrame) { playerFrame.classList.remove('controls-visible', 'is-paused', 'vol-open', 'is-scrubbing', 'is-forward-locked'); }
  const controlsBar = document.getElementById('embeddedVideoControlsBar');
  if (controlsBar) {
    controlsBar.style.display = 'none';
    controlsBar.innerHTML = '';
  }
  const variationsBar = document.getElementById('embeddedVideoVariationsBar');
  if (variationsBar) {
    variationsBar.style.display = 'none';
    variationsBar.innerHTML = '';
  }
  void exitLandscapeFullscreen(document.getElementById('embeddedVideoPlayerFrame'));
}

export function initVimeoGlobalListeners(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const win = window as unknown as Record<string, unknown>;

  if (!win.__afcVimeoGlobalHooksBound) {
    win.__afcVimeoGlobalHooksBound = true;
    document.addEventListener('click', e => {
      if (!activeVimeoPlayerState.active || !activeVimeoPlayerState.volPopoverOpen) return;
      const anchor = document.getElementById('vimeoVolAnchor');
      if (anchor && !anchor.contains(e.target as Node)) {
        setVimeoVolumePopoverOpen(false);
      }
    });
    const handleFsChange = () => {
      if (!getFullscreenElement()) {
        unlockScreenOrientation();
      }
      if (activeVimeoPlayerState.active) {
        syncVimeoControlsUi();
        revealVimeoControls(2400);
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    const handleResizeOrRotate = () => {
      const frame = document.getElementById('embeddedVideoPlayerFrame');
      syncRotatedFullscreenOnResize(frame, () => {
        if (activeVimeoPlayerState.active) syncVimeoControlsUi();
      });
    };
    window.addEventListener('resize', handleResizeOrRotate);
    window.addEventListener('orientationchange', handleResizeOrRotate);
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const frame = document.getElementById('embeddedVideoPlayerFrame');
      if (frame && frame.classList.contains('is-rotated-fullscreen')) {
        void exitLandscapeFullscreen(frame, () => {
          if (activeVimeoPlayerState.active) syncVimeoControlsUi();
        });
      }
    });
  }

  if (!win.__afcVimeoMessageListenerBound) {
    win.__afcVimeoMessageListenerBound = true;
    window.addEventListener('message', event => {
      if (!event || !event.origin) return;
      if (/^https:\/\/(www\.)?youtube(-nocookie)?\.com$/i.test(event.origin)) {
        if (!activeVideoItemForTracking) return;
        let ytData: any = event.data;
        if (typeof ytData === 'string') {
          try {
            ytData = JSON.parse(ytData);
          } catch {
            return;
          }
        }
        if (!ytData || typeof ytData !== 'object') return;
        if (ytData.event === 'onStateChange') {
          if (typeof ytData.info === 'number') {
            setTrackedYoutubePlaybackInfo(ytData.info);
          }
          if (ytData.info === 0) {
            const dur = Number(ytData.duration || 0);
            if (hasEarnedAutoCompletion(dur, dur, true)) {
              triggerActiveVideoCompleted('auto');
            }
          }
        } else if (ytData.event === 'infoDelivery' && ytData.info && typeof ytData.info === 'object') {
          const stateNum = typeof ytData.info.playerState === 'number' ? ytData.info.playerState : null;
          const prevMetrics = getTrackedYoutubeMetrics();
          const rawDur = Number(ytData.info.duration || 0);
          const effectiveDur = rawDur > 0 ? rawDur : prevMetrics.dur;
          const hasCur = typeof ytData.info.currentTime === 'number' && Number.isFinite(ytData.info.currentTime);
          const cur = hasCur ? Number(ytData.info.currentTime) : prevMetrics.cur;
          if (hasCur && isForwardScrubLocked() && stateNum !== -1) {
            const { clamped, blocked } = clampForwardSeek(cur, 2.5);
            if (blocked) {
              const ytEl = document.getElementById('afcYoutubeEmbedIframe') as HTMLIFrameElement | null;
              ytEl?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'seekTo', args: [clamped, true] }), '*');
              markScrubOrJumpBreak();
              const msg = consumeForwardScrubWarning(); if (msg) showToast(msg, 'warning');
              return;
            }
          }
          setTrackedYoutubePlaybackInfo(stateNum, effectiveDur, hasCur ? cur : undefined);
          if (hasCur || stateNum !== null) {
            recordNaturalPlaybackProgress(cur, effectiveDur, false, getTrackedYoutubePlaybackState() !== 1);
          }
          if (hasEarnedAutoCompletion(cur, effectiveDur, stateNum === 0)) triggerActiveVideoCompleted('auto');
        }
        return;
      }
      if (!activeVimeoPlayerState.active) return;
      if (!/^https:\/\/([a-z0-9-]+\.)?vimeo\.com$/i.test(event.origin)) return;
      let data: any = event.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch {
          return;
        }
      }
      if (!data || typeof data !== 'object') return;

      if (data.event === 'ready') {
        postVimeoPlayerCommand('addEventListener', 'play');
        postVimeoPlayerCommand('addEventListener', 'pause');
        postVimeoPlayerCommand('addEventListener', 'ended');
        postVimeoPlayerCommand('addEventListener', 'timeupdate');
        postVimeoPlayerCommand('addEventListener', 'volumechange');
        postVimeoPlayerCommand('getDuration');
        postVimeoPlayerCommand('getVolume');
        postVimeoPlayerCommand('getPaused');
        if (!activeVideoAppliedInitialMute) {
          activeVideoAppliedInitialMute = true;
          postVimeoPlayerCommand('setMuted', activeVideoInitialMuted);
          postVimeoPlayerCommand('setVolume', activeVideoInitialMuted ? 0 : 1);
          activeVimeoPlayerState.muted = activeVideoInitialMuted;
          activeVimeoPlayerState.volume = activeVideoInitialMuted ? 0 : 1;
          syncVimeoControlsUi();
        }
      } else if (data.event === 'play') {
        activeVimeoPlayerState.paused = false;
        if (data.data && data.data.duration) activeVimeoPlayerState.duration = data.data.duration;
        syncVimeoControlsUi();
        revealVimeoControls(2200);
      } else if (data.event === 'pause') {
        activeVimeoPlayerState.paused = true;
        markScrubOrJumpBreak();
        syncVimeoControlsUi();
      } else if (data.event === 'ended') {
        activeVimeoPlayerState.paused = true;
        const dur = Number(activeVimeoPlayerState.duration) || 0;
        if (dur > 0) activeVimeoPlayerState.currentTime = dur;
        syncVimeoControlsUi();
        if (hasEarnedAutoCompletion(dur, dur, true)) {
          triggerActiveVideoCompleted('auto');
        }
      } else if (data.event === 'timeupdate' && data.data) {
        const nextSec = Number(data.data.seconds) || 0;
        const nextDur = Number(data.data.duration || activeVimeoPlayerState.duration) || 0;
        if (!activeVimeoPlayerState.isScrubbing) {
          activeVimeoPlayerState.currentTime = nextSec;
        }
        if (data.data.duration) activeVimeoPlayerState.duration = Number(data.data.duration) || 0;
        recordNaturalPlaybackProgress(nextSec, nextDur, activeVimeoPlayerState.isScrubbing, activeVimeoPlayerState.paused);
        syncVimeoControlsUi();
        if (hasEarnedAutoCompletion(nextSec, nextDur, false)) {
          triggerActiveVideoCompleted('auto');
        }
      } else if (data.event === 'volumechange' && data.data) {
        const v = Number(data.data.volume);
        if (!Number.isNaN(v)) {
          activeVimeoPlayerState.volume = v;
          activeVimeoPlayerState.muted = v <= 0.001;
        }
        syncVimeoControlsUi();
      } else if (data.method === 'getDuration' && data.value !== undefined) {
        activeVimeoPlayerState.duration = Number(data.value) || 0;
        syncVimeoControlsUi();
      } else if (data.method === 'getPaused' && data.value !== undefined) {
        activeVimeoPlayerState.paused = Boolean(data.value);
        syncVimeoControlsUi();
      } else if (data.method === 'getVolume' && data.value !== undefined) {
        const v = Number(data.value);
        if (!Number.isNaN(v)) {
          activeVimeoPlayerState.volume = v;
          activeVimeoPlayerState.muted = v <= 0.001;
        }
        syncVimeoControlsUi();
      }
    });
  }
}

initVimeoGlobalListeners();

export function openVideoModalViewer(
  item: Record<string, any> | null | undefined,
  options?: {
    previewOnly?: boolean;
    enforceFirstWatchNoScrub?: boolean;
    variationIndex?: number;
    onRecordHistory?: (item: Record<string, any>) => void;
    onVideoCompleted?: (item: Record<string, any>, method: 'auto' | 'manual') => void;
    getVideoWatchStatus?: (item: Record<string, any>) => { watched: boolean; watchCount: number; totalClubWatches: number };
  }
): void {
  const modal = document.getElementById('embeddedVideoModal');
  const stage = document.getElementById('embeddedVideoStage');
  const controlsBar = document.getElementById('embeddedVideoControlsBar');
  const variationsBar = document.getElementById('embeddedVideoVariationsBar');
  const playerFrame = document.getElementById('embeddedVideoPlayerFrame');
  const titleEl = document.getElementById('embeddedVideoTitle');
  const badgesEl = document.getElementById('embeddedVideoBadges');
  const tagsEl = document.getElementById('embeddedVideoTags');
  if (!item || !modal || !stage) return;

  const variations = getDrillVideoVariations(item);
  const reqIdx = typeof options?.variationIndex === 'number' ? options.variationIndex : 0;
  const activeVarIdx = variations.length > 0 ? Math.max(0, Math.min(reqIdx, variations.length - 1)) : 0;
  const activeVariation = variations[activeVarIdx] || null;
  const trackedItem = activeVariation
    ? {
        ...item,
        url: activeVariation.url,
        title: (item.title || 'Training Video') + (variations.length > 1 ? ' (' + activeVariation.label + ')' : '')
      }
    : item;

  if (!(options && options.previewOnly) && options && typeof options.onRecordHistory === 'function') {
    options.onRecordHistory(trackedItem);
  }
  teardownActiveVimeoPlayer();

  const startMuted = typeof item.defaultMuted === 'boolean' ? item.defaultMuted : true;
  activeVideoInitialMuted = startMuted;
  activeVideoAppliedInitialMute = false;
  resetWatchedPlaybackBuckets();

  const rawUrl = String((activeVariation && activeVariation.url) || item.url || '').trim();
  const vMeta = activeVariation ? activeVariation.meta : getDrillVideoMeta(item);
  setTrackedVideoContext((vMeta && vMeta.kind) || (isDirectVideoFile(rawUrl) ? 'file' : 'unknown'));

  activeVideoItemForTracking = trackedItem;
  activeVideoCompletedInOpen = false;
  activeVideoCompletionHandler = options && typeof options.onVideoCompleted === 'function' ? options.onVideoCompleted : null;
  activeVideoWatchStatusGetter = options && typeof options.getVideoWatchStatus === 'function' ? options.getVideoWatchStatus : null;
  const alreadyWatched = Boolean(activeVideoWatchStatusGetter && activeVideoWatchStatusGetter(trackedItem)?.watched);
  setFirstWatchScrubLock(Boolean(options?.enforceFirstWatchNoScrub) && !options?.previewOnly && !alreadyWatched);
  updateEmbeddedVideoWatchStatusUi();

  if (titleEl) titleEl.textContent = item.title || 'Training Video';
  if (badgesEl) {
    badgesEl.innerHTML =
      '<span class="badge badge-navy">' + escapeHtml(item.category || 'Film Clip') + '</span>' +
      (item.subCategory ? '<span class="badge badge-amber">' + escapeHtml(item.subCategory) + '</span>' : '') +
      (vMeta ? '<span class="badge badge-red">' + vMeta.badgeText + '</span>' : '') +
      (variations.length > 1 ? '<span class="badge badge-emerald">' + escapeHtml(activeVariation?.label || ('Clip ' + (activeVarIdx + 1))) + ' (' + (activeVarIdx + 1) + '/' + variations.length + ')</span>' : '') +
      renderDrillCreatorTagHtml(item);
  }
  if (variationsBar) {
    if (variations.length > 1) {
      variationsBar.style.display = 'flex';
      variationsBar.innerHTML =
        '<span style="font-size:0.7rem;font-weight:900;text-transform:uppercase;letter-spacing:0.04em;color:#475569;margin-right:2px;">Video Variations:</span>' +
        variations
          .map((v, vIdx) => {
            const isSel = vIdx === activeVarIdx;
            return (
              '<button type="button" class="btn btn-sm modal-switch-var-btn ' +
              (isSel ? 'btn-primary' : 'btn-outline') +
              '" data-var-idx="' +
              vIdx +
              '" style="font-size:0.74rem;padding:4px 10px;">' +
              (isSel ? '&#9654; ' : '') +
              escapeHtml(v.label) +
              '</button>'
            );
          })
          .join('');
      variationsBar.querySelectorAll('.modal-switch-var-btn').forEach(node => {
        const btn = node as HTMLButtonElement;
        btn.onclick = () => {
          const nextIdx = parseInt(btn.getAttribute('data-var-idx') || '0', 10);
          openVideoModalViewer(item, { ...(options || {}), variationIndex: nextIdx });
        };
      });
    } else {
      variationsBar.style.display = 'none';
      variationsBar.innerHTML = '';
    }
  }
  if (tagsEl) {
    const tagChipsHtml = (Array.isArray(item.tags) ? item.tags : [])
      .map(t => '<span class="tag-chip">#' + escapeHtml(t) + '</span>')
      .join('');
    tagsEl.innerHTML = tagChipsHtml;
  }
  if (isDirectVideoFile(rawUrl)) {
    stage.innerHTML =
      '<video id="afcDirectVideoPlayer" src="' +
      escapeHtml(rawUrl) +
      '" controls controlsList="nodownload" oncontextmenu="return false;" autoplay playsinline' +
      (startMuted ? ' muted' : '') +
      ' style="width:100%;height:100%;background:#000;"></video>';
    const directVidEl = document.getElementById('afcDirectVideoPlayer') as HTMLVideoElement | null;
    if (directVidEl) {
      directVidEl.muted = startMuted;
      const clampDirectSeek = () => { const { clamped, blocked } = clampForwardSeek(directVidEl.currentTime, 1.25); if (blocked) { directVidEl.currentTime = clamped; const msg = consumeForwardScrubWarning(); if (msg) showToast(msg, 'warning'); } return blocked; };
      directVidEl.addEventListener('seeking', () => { markScrubOrJumpBreak(); clampDirectSeek(); });
      directVidEl.addEventListener('seeked', markScrubOrJumpBreak);
      directVidEl.addEventListener('pause', markScrubOrJumpBreak);
      directVidEl.addEventListener('ended', () => { if (!clampDirectSeek() && hasEarnedAutoCompletion(directVidEl.duration || directVidEl.currentTime, directVidEl.duration, true)) triggerActiveVideoCompleted('auto'); });
      directVidEl.addEventListener('timeupdate', () => { if (clampDirectSeek()) return; recordNaturalPlaybackProgress(directVidEl.currentTime, directVidEl.duration, directVidEl.seeking, directVidEl.paused); if (hasEarnedAutoCompletion(directVidEl.currentTime, directVidEl.duration, false)) triggerActiveVideoCompleted('auto'); });
    }
  } else if (isVimeoSourceUrl(rawUrl)) {
    const vimeoMeta = extractVimeoMeta(rawUrl);
    if (!vimeoMeta) {
      stage.innerHTML =
        '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;color:#ffffff;padding:24px;text-align:center;">' +
          '<div style="font-size:0.95rem;font-weight:800;margin-bottom:6px;">Private Vimeo Clip Unavailable</div>' +
          '<div style="font-size:0.8rem;color:#cbd5e1;max-width:420px;">This video link could not be loaded inside the private in-app viewer. Ask your coach to verify the video link in the club sheet.</div>' +
        '</div>';
    } else {
      const lockedEmbedSrc = normalizeVideoEmbedUrl(rawUrl, startMuted);
      activeVimeoPlayerState.active = true;
      activeVimeoPlayerState.paused = false;
      activeVimeoPlayerState.currentTime = 0;
      activeVimeoPlayerState.duration = 0;
      activeVimeoPlayerState.volume = startMuted ? 0 : 1;
      activeVimeoPlayerState.muted = startMuted;
      activeVimeoPlayerState.isScrubbing = false;
      activeVimeoPlayerState.volPopoverOpen = false;

      stage.innerHTML =
        '<iframe id="afcVimeoEmbedIframe" src="' + escapeHtml(lockedEmbedSrc) + '" allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin" style="width:100%;height:100%;border:0;display:block;pointer-events:none;"></iframe>' +
        '<div id="vimeoInteractionShield" class="vimeo-shield-overlay" oncontextmenu="return false;">' +
          '<div id="vimeoCenterPlayBadge" class="vimeo-center-play-badge">' + SVG_ICON_CENTER_PLAY + '</div>' +
        '</div>' +
        '<div class="vimeo-mini-progress" aria-hidden="true"><div id="vimeoMiniProgressFill" class="vimeo-mini-progress-fill"></div></div>';

      if (controlsBar) {
        controlsBar.style.display = 'flex';
        controlsBar.className = 'vimeo-overlay-controls';
        controlsBar.innerHTML =
          '<div id="vimeoScrubOuter" class="vimeo-scrub-outer">' +
            '<div id="vimeoScrubHoverTip" class="vimeo-scrub-hover-tip">0:00</div>' +
            '<div class="vimeo-scrub-track">' +
              '<div id="vimeoScrubReached" class="vimeo-scrub-reached"></div>' +
              '<div id="vimeoScrubFill" class="vimeo-scrub-fill"></div>' +
              '<div id="vimeoScrubThumb" class="vimeo-scrub-thumb"></div>' +
            '</div>' +
            '<input type="range" id="vimeoCtrlScrubInput" class="vimeo-scrub-native-input" min="0" max="100" step="0.1" value="0" aria-label="Seek video timeline">' +
          '</div>' +
          '<div class="vimeo-controls-row">' +
            '<div class="vimeo-controls-left">' +
              '<button type="button" id="vimeoCtrlPlayPauseBtn" class="vimeo-icon-btn" title="Pause" aria-label="Pause">' + SVG_ICON_PAUSE + '</button>' +
              '<button type="button" id="vimeoCtrlRewindBtn" class="vimeo-icon-btn" title="Rewind 10s" aria-label="Rewind 10 seconds">' + SVG_ICON_REWIND_10 + '</button>' +
              '<div id="vimeoVolAnchor" class="vimeo-vol-anchor">' +
                '<button type="button" id="vimeoCtrlVolBtn" class="vimeo-icon-btn" title="Volume" aria-label="Volume">' + SVG_ICON_VOL_HIGH + '</button>' +
                '<div id="vimeoVolumePopover" class="vimeo-vol-popover">' +
                  '<span id="vimeoVolPctReadout" class="vimeo-vol-pct">100%</span>' +
                  '<input type="range" id="vimeoCtrlVolumeInput" class="vimeo-vol-slider-vert" min="0" max="100" step="1" value="100" aria-label="Volume level">' +
                  '<button type="button" id="vimeoVolMuteMiniBtn" class="vimeo-vol-mute-mini" title="Mute / Unmute" aria-label="Mute or Unmute">' + SVG_ICON_VOL_HIGH + '</button>' +
                '</div>' +
              '</div>' +
              '<span id="vimeoCtrlTimeReadout" class="vimeo-time-readout">0:00 / --:--</span>' +
            '</div>' +
            '<div class="vimeo-controls-right">' +
              '<button type="button" id="vimeoCtrlFullscreenBtn" class="vimeo-icon-btn" title="Fullscreen" aria-label="Toggle Fullscreen">' + SVG_ICON_FULLSCREEN_ENTER + '</button>' +
            '</div>' +
          '</div>';

        const toggleVimeoPlayPause = () => {
          if (activeVimeoPlayerState.volPopoverOpen) {
            setVimeoVolumePopoverOpen(false);
            return;
          }
          if (activeVimeoPlayerState.paused) {
            activeVimeoPlayerState.paused = false;
            postVimeoPlayerCommand('play');
          } else {
            activeVimeoPlayerState.paused = true;
            postVimeoPlayerCommand('pause');
          }
          syncVimeoControlsUi();
          revealVimeoControls(2400);
        };

        const shieldEl = document.getElementById('vimeoInteractionShield');
        const playBtn = document.getElementById('vimeoCtrlPlayPauseBtn');
        const rewindBtn = document.getElementById('vimeoCtrlRewindBtn');
        const scrubOuter = document.getElementById('vimeoScrubOuter');
        const scrubHoverTip = document.getElementById('vimeoScrubHoverTip');
        const scrubEl = document.getElementById('vimeoCtrlScrubInput') as HTMLInputElement | null;
        const volBtn = document.getElementById('vimeoCtrlVolBtn');
        const volMuteMini = document.getElementById('vimeoVolMuteMiniBtn');
        const volEl = document.getElementById('vimeoCtrlVolumeInput') as HTMLInputElement | null;
        const fsBtn = document.getElementById('vimeoCtrlFullscreenBtn');

        if (playerFrame) {
          playerFrame.onmousemove = () => revealVimeoControls(2400);
          playerFrame.ontouchstart = () => revealVimeoControls(3000);
          playerFrame.onmouseleave = () => {
            if (!activeVimeoPlayerState.paused && !activeVimeoPlayerState.isScrubbing && !activeVimeoPlayerState.volPopoverOpen) {
              revealVimeoControls(350);
            }
          };
        }

        if (shieldEl) shieldEl.onclick = toggleVimeoPlayPause;
        if (playBtn) playBtn.onclick = toggleVimeoPlayPause;
        if (rewindBtn) {
          rewindBtn.onclick = () => {
            markScrubOrJumpBreak();
            const target = Math.max(0, (Number(activeVimeoPlayerState.currentTime) || 0) - 10);
            activeVimeoPlayerState.currentTime = target;
            postVimeoPlayerCommand('setCurrentTime', target);
            syncVimeoControlsUi();
            revealVimeoControls(2400);
          };
        }

        if (scrubOuter && scrubHoverTip) {
          const updateHoverTip = (clientX: number) => {
            const dur = Math.max(0, Number(activeVimeoPlayerState.duration) || 0);
            if (dur <= 0) {
              scrubHoverTip.classList.remove('show');
              return;
            }
            const rect = scrubOuter.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
            scrubHoverTip.textContent = formatPlaybackTime(ratio * dur);
            scrubHoverTip.style.left = ratio * 100 + '%';
            scrubHoverTip.classList.add('show');
          };
          scrubOuter.addEventListener('mousemove', e => updateHoverTip(e.clientX));
          scrubOuter.addEventListener('mouseleave', () => {
            if (!activeVimeoPlayerState.isScrubbing) scrubHoverTip.classList.remove('show');
          });
        }

        if (scrubEl) {
          const resolveScrubVal = () => {
            const { clamped, blocked } = clampForwardSeek(Number(scrubEl.value) || 0, 0.5);
            if (blocked) { scrubEl.value = String(clamped); const msg = consumeForwardScrubWarning(); if (msg) showToast(msg, 'warning'); }
            return clamped;
          };
          scrubEl.addEventListener('input', () => {
            activeVimeoPlayerState.isScrubbing = true; markScrubOrJumpBreak();
            const val = resolveScrubVal();
            activeVimeoPlayerState.currentTime = val; syncVimeoControlsUi();
            if (scrubHoverTip && activeVimeoPlayerState.duration > 0) {
              scrubHoverTip.textContent = formatPlaybackTime(val); scrubHoverTip.style.left = Math.min(100, Math.max(0, (val / activeVimeoPlayerState.duration) * 100)) + '%'; scrubHoverTip.classList.add('show');
            }
            revealVimeoControls(3000);
          });
          const finishScrub = () => {
            if (!activeVimeoPlayerState.isScrubbing) return;
            markScrubOrJumpBreak();
            const val = resolveScrubVal();
            activeVimeoPlayerState.currentTime = val; activeVimeoPlayerState.isScrubbing = false;
            if (scrubHoverTip) scrubHoverTip.classList.remove('show');
            postVimeoPlayerCommand('setCurrentTime', val); syncVimeoControlsUi(); revealVimeoControls(2400);
          };
          scrubEl.addEventListener('change', finishScrub);
          scrubEl.addEventListener('pointerup', finishScrub);
          scrubEl.addEventListener('pointercancel', finishScrub);
          scrubEl.addEventListener('touchend', finishScrub);
          scrubEl.addEventListener('blur', finishScrub);
        }

        if (volBtn) {
          volBtn.onclick = e => {
            e.stopPropagation();
            setVimeoVolumePopoverOpen(!activeVimeoPlayerState.volPopoverOpen);
          };
        }
        if (volMuteMini) {
          volMuteMini.onclick = e => {
            e.stopPropagation();
            activeVimeoPlayerState.muted = !activeVimeoPlayerState.muted;
            if (activeVimeoPlayerState.muted) {
              postVimeoPlayerCommand('setVolume', 0);
            } else {
              const restoreVol = activeVimeoPlayerState.volume > 0.05 ? activeVimeoPlayerState.volume : 1;
              activeVimeoPlayerState.volume = restoreVol;
              postVimeoPlayerCommand('setVolume', restoreVol);
            }
            syncVimeoControlsUi();
            revealVimeoControls(3500);
          };
        }
        if (volEl) {
          volEl.addEventListener('input', () => {
            const nextVol = Math.min(1, Math.max(0, (Number(volEl.value) || 0) / 100));
            activeVimeoPlayerState.volume = nextVol;
            activeVimeoPlayerState.muted = nextVol <= 0.001;
            postVimeoPlayerCommand('setVolume', nextVol);
            syncVimeoControlsUi();
            revealVimeoControls(3500);
          });
        }
        if (fsBtn && playerFrame) {
          fsBtn.onclick = e => {
            e.stopPropagation();
            void toggleLandscapeFullscreen(playerFrame, () => {
              syncVimeoControlsUi();
              revealVimeoControls(2400);
            });
          };
        }

        revealVimeoControls(2800);

        const iframeEl = document.getElementById('afcVimeoEmbedIframe') as HTMLIFrameElement | null;
        if (iframeEl) {
          iframeEl.onload = () => {
            postVimeoPlayerCommand('addEventListener', 'play');
            postVimeoPlayerCommand('addEventListener', 'pause');
            postVimeoPlayerCommand('addEventListener', 'ended');
            postVimeoPlayerCommand('addEventListener', 'timeupdate');
            postVimeoPlayerCommand('addEventListener', 'volumechange');
            postVimeoPlayerCommand('getDuration');
            postVimeoPlayerCommand('getVolume');
            postVimeoPlayerCommand('getPaused');
          };
        }
      }
    }
  } else if (vMeta && (vMeta.kind === 'instagram' || vMeta.kind === 'facebook')) {
    const embedSrc = normalizeVideoEmbedUrl(rawUrl, startMuted);
    const platformName = vMeta.kind === 'instagram' ? 'Instagram' : 'Facebook';
    stage.innerHTML =
      '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#0f172a;">' +
        '<iframe src="' +
        escapeHtml(embedSrc) +
        '" allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" style="width:100%;max-width:' +
        (vMeta.kind === 'instagram' ? '460px' : '100%') +
        ';height:100%;border:0;display:block;background:#ffffff;"></iframe>' +
      '</div>';
    if (controlsBar) {
      controlsBar.style.display = 'flex';
      controlsBar.className = '';
      controlsBar.style.cssText =
        'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;background:#0f172a;color:#e2e8f0;font-size:0.74rem;border-top:1px solid rgba(255,255,255,0.12);';
      controlsBar.innerHTML =
        '<span>Embedded ' +
        platformName +
        ' post preview (tap below if this creator restricts external embeds)</span>' +
        '<a href="' +
        escapeHtml(vMeta.url || rawUrl) +
        '" target="_blank" rel="noopener noreferrer" class="btn btn-emerald btn-sm" style="white-space:nowrap;text-decoration:none;">Open on ' +
        platformName +
        ' &rarr;</a>';
    }
  } else if (isEmbeddableVideoSource(rawUrl)) {
    const embedSrc = normalizeVideoEmbedUrl(rawUrl, startMuted);
    stage.innerHTML =
      '<iframe id="afcYoutubeEmbedIframe" src="' +
      escapeHtml(embedSrc) +
      '" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" style="width:100%;height:100%;border:0;display:block;"></iframe>';
    const ytIframe = document.getElementById('afcYoutubeEmbedIframe') as HTMLIFrameElement | null;
    if (ytIframe) {
      ytIframe.onload = () => {
        try {
          ytIframe.contentWindow?.postMessage(
            JSON.stringify({ event: 'listening', id: 'afcYoutubeEmbedIframe' }),
            '*'
          );
          ytIframe.contentWindow?.postMessage(
            JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }),
            '*'
          );
        } catch {
          /* ignore */
        }
      };
    }
  } else {
    stage.innerHTML =
      '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;color:#ffffff;padding:24px;text-align:center;">' +
        '<div style="font-size:0.95rem;font-weight:800;margin-bottom:8px;">External Video Link</div>' +
        '<a href="' + escapeHtml(rawUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-emerald btn-sm">Open Video in New Tab &rarr;</a>' +
      '</div>';
  }
  modal.classList.add('open');
}
