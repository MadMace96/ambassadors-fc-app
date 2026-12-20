import type { MatchCoachingNote } from '../../shared/contracts.ts';
import { escapeHtml } from '../../shared/utils/text.ts';
import { transcribeAudioClipToText } from './audioTranscribeClient.ts';
import { formatClockSeconds } from './clock.ts';
import { isGameDayReadOnly } from './gamedayBannerUi.ts';
import { startOfflineAudioClipRecorder, type AudioClipRecorderHandle, type CapturedAudioClip } from './offlineAudioCapture.ts';
import { detectMentionedPlayers, type RosterMatchCandidate } from './playerNameMatcher.ts';

export interface VoiceHoldRecorderContext {
  buttonEl: HTMLButtonElement | null;
  getActiveHalf: () => number;
  getMatchClockSeconds: () => number;
  getAuthorName?: () => string;
  getRosterPlayers?: () => RosterMatchCandidate[];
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
  let audioHandle: AudioClipRecorderHandle | null = null;
  let audioStartToken = 0;
  let pointerActive = false;
  let dragging = false;
  let recording = false;
  let transcribing = false;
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
  const previewEl = typeof document !== 'undefined' ? document.getElementById('gameVoiceLivePreview') : null;

  const winAny = window as any;
  const SpeechRecCtor = winAny.SpeechRecognition || winAny.webkitSpeechRecognition;

  const syncReadOnlyState = () => {
    btn.dataset.gdReadonly = isGameDayReadOnly() ? '1' : '0';
  };

  const renderLabel = (label: string) => {
    btn.innerHTML = MIC_ICON_SVG + '<span class="gd-voice-fab-label">' + escapeHtml(label) + '</span>';
  };

  const setPreviewText = (text: string, isBusy = false) => {
    if (!previewEl) return;
    const clean = text.trim();
    previewEl.textContent = clean;
    previewEl.classList.toggle('has-text', Boolean(clean));
    previewEl.classList.toggle('is-busy', isBusy);
  };

  const setIdleUi = () => {
    btn.classList.remove('is-recording', 'is-dragging', 'is-transcribing');
    btn.dataset.voiceRecording = '0';
    btn.setAttribute('aria-pressed', 'false');
    renderLabel('Hold to Talk');
    setPreviewText('', false);
  };

  const setTranscribingUi = () => {
    btn.classList.remove('is-recording', 'is-dragging');
    btn.classList.add('is-transcribing');
    btn.dataset.voiceRecording = '1';
    btn.setAttribute('aria-pressed', 'true');
    renderLabel('Converting…');
    setPreviewText('Converting speech to text…', true);
  };

  const setRecordingUi = (preview = '') => {
    btn.classList.add('is-recording');
    btn.classList.remove('is-dragging', 'is-transcribing');
    btn.dataset.voiceRecording = '1';
    btn.setAttribute('aria-pressed', 'true');
    const clean = preview.trim();
    renderLabel(clean ? 'Listening' : 'Release');
    setPreviewText(clean ? '“' + clean + '”' : 'Listening…', false);
  };

  const clearTimers = () => {
    if (armTimer) { clearTimeout(armTimer); armTimer = null; }
    if (finalizeTimer) { clearTimeout(finalizeTimer); finalizeTimer = null; }
  };

  const abortRecQuietly = () => {
    audioStartToken++;
    if (audioHandle) {
      audioHandle.cancel();
      audioHandle = null;
    }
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

  const saveTranscribedText = (rawText: string) => {
    const clean = rawText.replace(/\s+/g, ' ').trim();
    if (!clean) return false;
    savedThisSession = true;
    const matchedPlayers = detectMentionedPlayers(clean, ctx.getRosterPlayers?.());
    const primaryPlayer = matchedPlayers[0] || '';
    const half = ctx.getActiveHalf() === 2 ? 2 : 1;
    const secs = Math.max(0, Math.floor(ctx.getMatchClockSeconds() || 0));
    ctx.onSaveVoiceNote({
      id: 'mn_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      createdAt: Date.now(),
      half,
      minute: formatClockSeconds(secs),
      playerName: primaryPlayer,
      playerNames: matchedPlayers.length ? matchedPlayers : undefined,
      category: primaryPlayer ? 'work_on' : 'team',
      text: clean,
      authorName: ctx.getAuthorName?.() || ''
    });
    return true;
  };

  const finalizeWithAudio = async (shortPress: boolean) => {
    if (finalizeTimer) { clearTimeout(finalizeTimer); finalizeTimer = null; }
    if (savedThisSession || transcribing) return;

    const liveText = (finalTranscript + ' ' + interimTranscript).replace(/\s+/g, ' ').trim();
    finalTranscript = '';
    interimTranscript = '';

    const pendingAudio = audioHandle;
    audioHandle = null;
    audioStartToken++;

    // Fast path: live speech recognition produced text — discard audio immediately.
    if (liveText) {
      pendingAudio?.cancel();
      saveTranscribedText(liveText);
      setIdleUi();
      return;
    }

    let clip: CapturedAudioClip | null = null;
    if (pendingAudio) {
      try { clip = await pendingAudio.stop(); } catch { clip = null; }
    }

    if (!clip) {
      setIdleUi();
      ctx.showToast?.(
        shortPress
          ? 'Hold to speak and convert to text.'
          : 'No speech detected. Hold the button and speak clearly.'
      );
      return;
    }

    // Fallback: transcribe the temporary clip server-side, then discard audio.
    transcribing = true;
    setTranscribingUi();
    const result = await transcribeAudioClipToText(clip, ctx.getRosterPlayers?.());
    transcribing = false;
    setIdleUi();

    if (result.ok && result.text) {
      saveTranscribedText(result.text);
      return;
    }
    if (result.ok && !result.text) {
      ctx.showToast?.('No speech detected. Hold the button and speak clearly.');
      return;
    }
    ctx.showToast?.(result.error || 'Could not convert speech to text.');
  };

  const startRecording = () => {
    if (!pointerActive || dragging || recording || transcribing) return;
    const hasMediaRecorder = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';
    if (!SpeechRecCtor && !hasMediaRecorder) {
      pointerActive = false;
      setIdleUi();
      ctx.showToast?.('Speech-to-text is not supported here — opening note box.');
      ctx.onFallbackOpenModal?.();
      return;
    }
    recording = true;
    savedThisSession = false;
    finalTranscript = '';
    interimTranscript = '';
    setRecordingUi(SpeechRecCtor ? '' : 'Recording');

    if (hasMediaRecorder) {
      const token = ++audioStartToken;
      void startOfflineAudioClipRecorder().then(handle => {
        if (!handle) return;
        if (!recording || token !== audioStartToken) {
          handle.cancel();
          return;
        }
        audioHandle = handle;
      });
    }

    if (!SpeechRecCtor) return;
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
        const hasAudioFallback = Boolean(audioHandle);
        if (rec) {
          try { rec.onresult = null; rec.onerror = null; rec.onend = null; rec.stop(); } catch { /* ignore */ }
          rec = null;
        }
        if (hasAudioFallback && !hadText && (code === 'network' || code === 'no-speech' || code === 'service-not-allowed')) {
          return; // Keep offline audio recorder active while user is still holding
        }
        recording = false;
        if (hadText || hasAudioFallback) {
          void finalizeWithAudio(false);
          return;
        }
        abortRecQuietly();
        setIdleUi();
        if (code === 'aborted') return;
        if (code === 'no-speech') {
          ctx.showToast?.('No speech detected. Hold the button and speak clearly.');
        } else if (code === 'audio-capture') {
          ctx.showToast?.('No microphone found on this device. Opening note box.');
          ctx.onFallbackOpenModal?.();
        } else if (code === 'not-allowed' || code === 'service-not-allowed') {
          ctx.showToast?.('Microphone permission is blocked. Allow microphone access or type your note.');
          ctx.onFallbackOpenModal?.();
        } else {
          ctx.showToast?.('Voice recognition unavailable — opening note box.');
          ctx.onFallbackOpenModal?.();
        }
      };
      nextRec.onend = () => {
        rec = null;
        if (!recording && !dragging) void finalizeWithAudio(false);
      };
      rec = nextRec;
      nextRec.start();
    } catch {
      rec = null;
      if (!audioHandle) {
        recording = false;
        setIdleUi();
        ctx.showToast?.('Voice recording could not start on this device.');
      }
    }
  };

  const isFreeFloating = () => btn.dataset.voiceDocked !== '1' && btn.dataset.voiceSheet !== '1';

  const onPointerMove = (e: PointerEvent) => {
    if (!pointerActive || !isFreeFloating()) return;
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

    if (wasDragging && isFreeFloating()) {
      const rect = btn.getBoundingClientRect();
      applyFabCoords(btn, rect.left, rect.top, true);
      setIdleUi();
      return;
    }

    if (!wasRecording) {
      setIdleUi();
      ctx.showToast?.('Hold to speak and convert to text.');
      return;
    }

    if (!rec) {
      void finalizeWithAudio(false);
      return;
    }
    try {
      rec.stop();
    } catch {
      void finalizeWithAudio(false);
      return;
    }
    finalizeTimer = setTimeout(() => {
      if (rec) {
        try { rec.onresult = null; rec.onerror = null; rec.onend = null; rec.stop(); } catch { /* ignore */ }
        rec = null;
      }
      void finalizeWithAudio(false);
    }, FINALIZE_GRACE_MS);
  };

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    syncReadOnlyState();
    if (isGameDayReadOnly() || transcribing) return;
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
    if (isFreeFloating() && btn.style.left && btn.style.top) {
      applyFabCoords(btn, parseFloat(btn.style.left) || 0, parseFloat(btn.style.top) || 0, false);
    }
  };

  const onContextMenu = (e: Event) => e.preventDefault();
  const onWindowBlur = () => finishInteraction();

  syncReadOnlyState();
  setIdleUi();
  if (isFreeFloating()) restoreFabCoords(btn);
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
