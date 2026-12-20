import { transcribeAudioClipToText } from '../../features/gameday/audioTranscribeClient.ts';
import {
  startOfflineAudioClipRecorder,
  type AudioClipRecorderHandle,
  type CapturedAudioClip
} from '../../features/gameday/offlineAudioCapture.ts';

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

export interface TextareaVoiceDictationOptions {
  textareaEl: HTMLTextAreaElement | null;
  buttonEl: HTMLButtonElement | null;
  disabled?: boolean;
  getRosterHints?: () => Array<{ name?: string; jerseyNumber?: string | number }>;
  onTranscriptAppended?: (nextValue: string) => void;
  showToast?: (msg: string) => void;
}

const IDLE_HTML = '<span aria-hidden="true">&#127908;</span><span>Dictate</span>';
const LISTENING_HTML = '<span aria-hidden="true">&#9632;</span><span>Stop</span>';
const BUSY_HTML = '<span>Converting&hellip;</span>';

export function appendTranscriptText(existing: unknown, incoming: unknown): string {
  const cleanIn = String(incoming || '').replace(/\s+/g, ' ').trim();
  if (!cleanIn) return String(existing || '');
  const cleanPrev = String(existing || '').replace(/\s+$/, '');
  if (!cleanPrev.trim()) return cleanIn;
  const needsSpace = !/[\s(]$/.test(cleanPrev);
  return cleanPrev + (needsSpace ? ' ' : '') + cleanIn;
}

function setTextareaValueAndNotify(
  textareaEl: HTMLTextAreaElement,
  nextVal: string,
  onTranscriptAppended?: (v: string) => void
): void {
  textareaEl.value = nextVal;
  try {
    textareaEl.dispatchEvent(new Event('input', { bubbles: true }));
    textareaEl.dispatchEvent(new Event('change', { bubbles: true }));
  } catch {
    /* ignore */
  }
  onTranscriptAppended?.(nextVal);
}

const activeStoppers = new WeakMap<HTMLButtonElement, () => void>();

export function mountTextareaVoiceDictation(opts: TextareaVoiceDictationOptions): void {
  const { textareaEl, buttonEl, disabled = false, getRosterHints, onTranscriptAppended, showToast } = opts;
  if (!buttonEl || !textareaEl || typeof window === 'undefined') return;

  const prevStop = activeStoppers.get(buttonEl);
  if (prevStop) prevStop();

  const winAny = window as any;
  const SpeechRecCtor = winAny.SpeechRecognition || winAny.webkitSpeechRecognition;
  const hasMediaRecorder =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  if (disabled || (!SpeechRecCtor && !hasMediaRecorder)) {
    buttonEl.style.display = 'none';
    buttonEl.onclick = null;
    return;
  }

  buttonEl.style.display = 'inline-flex';
  buttonEl.classList.remove('is-listening', 'is-busy');
  buttonEl.setAttribute('aria-pressed', 'false');
  buttonEl.innerHTML = IDLE_HTML;

  let listening = false;
  let busy = false;
  let rec: SpeechRecLike | null = null;
  let audioHandle: AudioClipRecorderHandle | null = null;
  let audioStartToken = 0;
  let finalText = '';
  let interimText = '';

  const resetUi = () => {
    listening = false;
    busy = false;
    buttonEl.disabled = false;
    buttonEl.classList.remove('is-listening', 'is-busy');
    buttonEl.setAttribute('aria-pressed', 'false');
    buttonEl.innerHTML = IDLE_HTML;
  };

  const abortQuietly = () => {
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

  const finishCapture = async () => {
    const capturedLive = (finalText + ' ' + interimText).replace(/\s+/g, ' ').trim();
    finalText = '';
    interimText = '';
    const pendingAudio = audioHandle;
    audioHandle = null;
    audioStartToken++;
    listening = false;

    if (capturedLive) {
      pendingAudio?.cancel();
      const nextVal = appendTranscriptText(textareaEl.value, capturedLive);
      setTextareaValueAndNotify(textareaEl, nextVal, onTranscriptAppended);
      resetUi();
      return;
    }

    let clip: CapturedAudioClip | null = null;
    if (pendingAudio) {
      try { clip = await pendingAudio.stop(); } catch { clip = null; }
    }
    if (!clip) {
      resetUi();
      showToast?.('No speech detected. Tap Dictate and speak clearly.');
      return;
    }

    busy = true;
    buttonEl.disabled = true;
    buttonEl.classList.remove('is-listening');
    buttonEl.classList.add('is-busy');
    buttonEl.innerHTML = BUSY_HTML;
    const result = await transcribeAudioClipToText(clip, getRosterHints?.());
    resetUi();
    if (result.ok && result.text) {
      const nextVal = appendTranscriptText(textareaEl.value, result.text);
      setTextareaValueAndNotify(textareaEl, nextVal, onTranscriptAppended);
    } else if (result.ok) {
      showToast?.('No speech detected. Tap Dictate and speak clearly.');
    } else {
      showToast?.(result.error || 'Could not convert speech to text.');
    }
  };

  const stop = () => {
    if (!listening && !rec && !audioHandle) return;
    if (rec) {
      try {
        rec.onend = () => {
          rec = null;
          void finishCapture();
        };
        rec.stop();
        return;
      } catch {
        rec = null;
      }
    }
    void finishCapture();
  };

  activeStoppers.set(buttonEl, () => {
    abortQuietly();
    resetUi();
  });

  buttonEl.onclick = e => {
    e.preventDefault();
    if (busy) return;
    if (listening) {
      stop();
      return;
    }

    listening = true;
    finalText = '';
    interimText = '';
    buttonEl.classList.add('is-listening');
    buttonEl.setAttribute('aria-pressed', 'true');
    buttonEl.innerHTML = LISTENING_HTML;

    if (hasMediaRecorder) {
      const token = ++audioStartToken;
      void startOfflineAudioClipRecorder().then(handle => {
        if (!handle) return;
        if (!listening || token !== audioStartToken) {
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
        let nf = '';
        let ni = '';
        const results = ev?.results;
        if (results) {
          for (let i = 0; i < results.length; i++) {
            const res = results[i];
            const chunk = String(res?.[0]?.transcript || '').trim();
            if (!chunk) continue;
            if (res.isFinal) nf += (nf ? ' ' : '') + chunk;
            else ni += (ni ? ' ' : '') + chunk;
          }
        }
        finalText = nf;
        interimText = ni;
      };
      nextRec.onerror = (ev: any) => {
        const code = String(ev?.error || '');
        if (audioHandle && (code === 'network' || code === 'no-speech' || code === 'service-not-allowed')) {
          return;
        }
        if (rec) {
          try { rec.onresult = null; rec.onerror = null; rec.onend = null; rec.stop(); } catch { /* ignore */ }
          rec = null;
        }
        if (finalText.trim() || interimText.trim() || audioHandle) {
          void finishCapture();
          return;
        }
        abortQuietly();
        resetUi();
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          showToast?.('Microphone access is blocked. Allow mic permission to dictate.');
        } else if (code !== 'aborted') {
          showToast?.('Could not capture speech. Try again or type directly.');
        }
      };
      nextRec.onend = () => {
        rec = null;
        if (listening) void finishCapture();
      };
      rec = nextRec;
      nextRec.start();
    } catch {
      rec = null;
      if (!audioHandle) {
        resetUi();
        showToast?.('Voice dictation could not start on this device.');
      }
    }
  };
}
