import type { MatchCoachingNote } from '../../shared/contracts.ts';
import { formatClockSeconds } from './clock.ts';
import { isGameDayReadOnly } from './gamedayBannerUi.ts';

export interface VoiceHoldRecorderContext {
  buttonEl: HTMLButtonElement | null;
  getActiveHalf: () => number;
  getMatchClockSeconds: () => number;
  getAuthorName?: () => string;
  onSaveVoiceNote: (note: MatchCoachingNote) => void;
  onFallbackOpenModal?: () => void;
  showToast?: (msg: string) => void;
}

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: any) => void) | null;
  onerror: ((ev: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const POS_STORAGE_KEY = 'afc_voice_fab_pos';
const DRAG_THRESHOLD_PX = 8;
const RECORD_ARM_DELAY_MS = 180;
const FINALIZE_GRACE_MS = 380;
const VIEWPORT_PAD_PX = 10;

const MIC_ICON_SVG =
  '<svg class="gd-voice-fab-icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<rect x="9" y="3" width="6" height="11" rx="3" />' +
  '<path d="M5 11a7 7 0 0 0 14 0" />' +
  '<line x1="12" y1="18" x2="12" y2="21" />' +
  '<line x1="9" y1="21" x2="15" y2="21" />' +
  '</svg>';

function clampFabPosition(btn: HTMLElement, left: number, top: number): { left: number; top: number } {
  const rect = btn.getBoundingClientRect();
  const w = rect.width || 78;
  const h = rect.height || 78;
  const maxLeft = Math.max(VIEWPORT_PAD_PX, window.innerWidth - w - VIEWPORT_PAD_PX);
  const maxTop = Math.max(VIEWPORT_PAD_PX, window.innerHeight - h - VIEWPORT_PAD_PX);
  return {
    left: Math.round(Math.max(VIEWPORT_PAD_PX, Math.min(maxLeft, left))),
    top: Math.round(Math.max(VIEWPORT_PAD_PX, Math.min(maxTop, top)))
  };
}

function applyFabCoords(btn: HTMLElement, left: number, top: number, save: boolean): void {
  const clamped = clampFabPosition(btn, left, top);
  btn.style.left = clamped.left + 'px';
  btn.style.top = clamped.top + 'px';
  btn.style.right = 'auto';
  btn.style.bottom = 'auto';
  if (save) {
    try {
      localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(clamped));
    } catch {
      /* ignore */
    }
  }
}

function restoreFabCoords(btn: HTMLElement): void {
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.left === 'number' && typeof parsed?.top === 'number') {
      applyFabCoords(btn, parsed.left, parsed.top, false);
    }
  } catch {
    /* ignore */
  }
}

export function bindVoiceNoteHoldButton(ctx: VoiceHoldRecorderContext): () => void {
  const btn = ctx.buttonEl;
  if (!btn || typeof window === 'undefined') return () => {};
  if (btn.dataset.voiceHoldBound === '1') return () => {};
  btn.dataset.voiceHoldBound = '1';

  let rec: SpeechRecLike | null = null;
  let pointerActive = false;
  let dragging = false;
  let recording = false;
  let startX = 0;
  let startY = 0;
  let origLeft = 0;
  let origTop = 0;
  let finalTranscript = '';
  let interimTranscript = '';
  let armTimer: ReturnType<typeof setTimeout> | null = null;
  let finalizeTimer: ReturnType<typeof setTimeout> | null = null;
  let savedThisSession = false;
  let activePointerId: number | null = null;

  const winAny = window as any;
  const SpeechRecCtor = winAny.SpeechRecognition || winAny.webkitSpeechRecognition;

  const syncReadOnlyState = () => {
    btn.dataset.gdReadonly = isGameDayReadOnly() ? '1' : '0';
  };

  const renderLabel = (label: string) => {
    btn.innerHTML = MIC_ICON_SVG + '<span class="gd-voice-fab-label">' + label + '</span>';
  };

  const setIdleUi = () => {
    btn.classList.remove('is-recording', 'is-dragging');
    btn.setAttribute('aria-pressed', 'false');
    renderLabel('Hold Voice');
  };

  const setRecordingUi = (preview = '') => {
    btn.classList.add('is-recording');
    btn.classList.remove('is-dragging');
    btn.setAttribute('aria-pressed', 'true');
    const clean = preview.trim();
    renderLabel(clean ? 'Listening' : 'Release');
  };

  const clearTimers = () => {
    if (armTimer) { clearTimeout(armTimer); armTimer = null; }
    if (finalizeTimer) { clearTimeout(finalizeTimer); finalizeTimer = null; }
  };

  const abortRecQuietly = () => {
    if (rec) {
      try {
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.stop();
      } catch {
        /* ignore */
      }
      rec = null;
    }
  };

  const commitCapturedNote = (shortPress: boolean) => {
    if (finalizeTimer) { clearTimeout(finalizeTimer); finalizeTimer = null; }
    if (savedThisSession) return;
    const text = (finalTranscript + ' ' + interimTranscript).replace(/\s+/g, ' ').trim();
    finalTranscript = '';
    interimTranscript = '';
    setIdleUi();
    if (!text) {
      ctx.showToast?.(
        shortPress
          ? 'Hold to record a voice note (or drag to move the button).'
          : 'No speech detected. Hold the button and speak clearly.'
      );
      return;
    }
    savedThisSession = true;
    const half = ctx.getActiveHalf() === 2 ? 2 : 1;
    const secs = Math.max(0, Math.floor(ctx.getMatchClockSeconds() || 0));
    ctx.onSaveVoiceNote({
      id: 'mn_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      createdAt: Date.now(),
      half,
      minute: formatClockSeconds(secs),
      playerName: '',
      category: 'team',
      text,
      authorName: ctx.getAuthorName?.() || ''
    });
  };

  const startRecording = () => {
    if (!pointerActive || dragging || recording) return;
    if (!SpeechRecCtor) {
      pointerActive = false;
      setIdleUi();
      ctx.showToast?.('Voice recording is not supported here — opening note box.');
      ctx.onFallbackOpenModal?.();
      return;
    }
    recording = true;
    savedThisSession = false;
    finalTranscript = '';
    interimTranscript = '';
    setRecordingUi();
    try {
      const nextRec: SpeechRecLike = new SpeechRecCtor();
      nextRec.lang = 'en-US';
      nextRec.continuous = true;
      nextRec.interimResults = true;
      nextRec.onresult = (ev: any) => {
        let nextFinal = '';
        let nextInterim = '';
        const results = ev?.results;
        if (results) {
          for (let i = 0; i < results.length; i++) {
            const res = results[i];
            const chunk = String(res?.[0]?.transcript || '').trim();
            if (!chunk) continue;
            if (res.isFinal) nextFinal += (nextFinal ? ' ' : '') + chunk;
            else nextInterim += (nextInterim ? ' ' : '') + chunk;
          }
        }
        finalTranscript = nextFinal;
        interimTranscript = nextInterim;
        if (recording) setRecordingUi(nextInterim || nextFinal);
      };
      nextRec.onerror = (ev: any) => {
        const code = String(ev?.error || '');
        const hadText = Boolean((finalTranscript + interimTranscript).trim());
        recording = false;
        abortRecQuietly();
        if (hadText) {
          commitCapturedNote(false);
          return;
        }
        setIdleUi();
        if (code === 'aborted') return;
        if (code === 'no-speech') {
          ctx.showToast?.('No speech detected. Hold the button and speak clearly.');
        } else if (code === 'audio-capture') {
          ctx.showToast?.('No microphone found on this device. Opening note box.');
          ctx.onFallbackOpenModal?.();
        } else if (code === 'network') {
          ctx.showToast?.('Voice recognition needs an internet connection. Opening note box.');
          ctx.onFallbackOpenModal?.();
        } else if (code === 'not-allowed' || code === 'service-not-allowed') {
          ctx.showToast?.('Microphone permission is blocked. Allow microphone access or type your note.');
          ctx.onFallbackOpenModal?.();
        } else {
          ctx.showToast?.('Could not access microphone. Allow microphone access and try again.');
        }
      };
      nextRec.onend = () => {
        rec = null;
        if (!recording && !dragging) commitCapturedNote(false);
      };
      rec = nextRec;
      nextRec.start();
    } catch {
      recording = false;
      rec = null;
      setIdleUi();
      ctx.showToast?.('Voice recording could not start on this device.');
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!pointerActive) return;
    if (activePointerId !== null && e.pointerId !== activePointerId) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!dragging && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      dragging = true;
      if (armTimer) { clearTimeout(armTimer); armTimer = null; }
      if (recording) {
        recording = false;
        finalTranscript = '';
        interimTranscript = '';
        abortRecQuietly();
      }
      btn.classList.remove('is-recording');
      btn.classList.add('is-dragging');
      btn.setAttribute('aria-pressed', 'false');
      renderLabel('Moving');
    }
    if (dragging) {
      if (e.cancelable) e.preventDefault();
      applyFabCoords(btn, origLeft + dx, origTop + dy, false);
    }
  };

  const finishInteraction = (e?: PointerEvent) => {
    if (!pointerActive) return;
    if (e && activePointerId !== null && e.pointerId !== activePointerId) return;
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', finishInteraction);
    window.removeEventListener('pointercancel', finishInteraction);
    if (activePointerId !== null) {
      try { btn.releasePointerCapture(activePointerId); } catch { /* ignore */ }
      activePointerId = null;
    }
    const wasDragging = dragging;
    const wasRecording = recording;
    if (armTimer) { clearTimeout(armTimer); armTimer = null; }
    pointerActive = false;
    dragging = false;
    recording = false;

    if (wasDragging) {
      const rect = btn.getBoundingClientRect();
      applyFabCoords(btn, rect.left, rect.top, true);
      setIdleUi();
      return;
    }

    if (!wasRecording) {
      setIdleUi();
      ctx.showToast?.('Hold to record a voice note (or drag to move).');
      return;
    }

    if (!rec) {
      commitCapturedNote(false);
      return;
    }
    try {
      rec.stop();
    } catch {
      commitCapturedNote(false);
      return;
    }
    finalizeTimer = setTimeout(() => {
      abortRecQuietly();
      commitCapturedNote(false);
    }, FINALIZE_GRACE_MS);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    syncReadOnlyState();
    if (isGameDayReadOnly()) return;
    e.preventDefault();
    clearTimers();
    abortRecQuietly();
    const rect = btn.getBoundingClientRect();
    pointerActive = true;
    dragging = false;
    recording = false;
    activePointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    origLeft = rect.left;
    origTop = rect.top;
    try { btn.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', finishInteraction);
    window.addEventListener('pointercancel', finishInteraction);
    armTimer = setTimeout(() => {
      armTimer = null;
      startRecording();
    }, RECORD_ARM_DELAY_MS);
  };

  const onResize = () => {
    if (btn.style.left && btn.style.top) {
      applyFabCoords(btn, parseFloat(btn.style.left) || 0, parseFloat(btn.style.top) || 0, false);
    }
  };

  const onContextMenu = (e: Event) => e.preventDefault();
  const onWindowBlur = () => finishInteraction();

  syncReadOnlyState();
  setIdleUi();
  restoreFabCoords(btn);
  btn.addEventListener('pointerdown', onPointerDown);
  btn.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('resize', onResize);
  window.addEventListener('blur', onWindowBlur);

  return () => {
    clearTimers();
    abortRecQuietly();
    btn.removeEventListener('pointerdown', onPointerDown);
    btn.removeEventListener('contextmenu', onContextMenu);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('blur', onWindowBlur);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', finishInteraction);
    window.removeEventListener('pointercancel', finishInteraction);
    delete btn.dataset.voiceHoldBound;
  };
}
