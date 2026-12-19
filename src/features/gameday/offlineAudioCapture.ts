export interface CapturedAudioClip {
  dataUrl: string;
  mimeType: string;
  durationMs: number;
}

const MAX_AUDIO_BYTES = 350_000;

function pickMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus'
  ];
  for (const m of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* ignore */
    }
  }
  return '';
}

export interface AudioClipRecorderHandle {
  stop: () => Promise<CapturedAudioClip | null>;
  cancel: () => void;
}

export function startOfflineAudioClipRecorder(): Promise<AudioClipRecorderHandle | null> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    return Promise.resolve(null);
  }
  return navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then(stream => {
      const mimeType = pickMimeType();
      let recorder: MediaRecorder;
      try {
        recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24000 })
          : new MediaRecorder(stream);
      } catch {
        stream.getTracks().forEach(t => t.stop());
        return null;
      }
      const chunks: Blob[] = [];
      const startedAt = Date.now();
      let totalBytes = 0;
      let stopped = false;

      recorder.ondataavailable = ev => {
        if (!ev.data || ev.data.size <= 0) return;
        if (totalBytes + ev.data.size <= MAX_AUDIO_BYTES) {
          chunks.push(ev.data);
          totalBytes += ev.data.size;
        }
      };

      try {
        recorder.start(500);
      } catch {
        stream.getTracks().forEach(t => t.stop());
        return null;
      }

      const stopTracks = () => stream.getTracks().forEach(t => t.stop());

      return {
        cancel: () => {
          if (stopped) return;
          stopped = true;
          try {
            if (recorder.state !== 'inactive') recorder.stop();
          } catch {
            /* ignore */
          }
          stopTracks();
        },
        stop: () =>
          new Promise<CapturedAudioClip | null>(resolve => {
            if (stopped) {
              resolve(null);
              return;
            }
            stopped = true;
            const durationMs = Math.max(0, Date.now() - startedAt);
            const finalize = () => {
              stopTracks();
              if (chunks.length === 0) {
                resolve(null);
                return;
              }
              const effectiveMime = recorder.mimeType || mimeType || 'audio/webm';
              const blob = new Blob(chunks, { type: effectiveMime });
              if (blob.size > MAX_AUDIO_BYTES || blob.size === 0) {
                resolve(null);
                return;
              }
              const reader = new FileReader();
              reader.onloadend = () => {
                const url = typeof reader.result === 'string' ? reader.result : '';
                if (!/^data:audio\//i.test(url)) {
                  resolve(null);
                  return;
                }
                resolve({ dataUrl: url, mimeType: effectiveMime, durationMs });
              };
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(blob);
            };
            if (recorder.state === 'inactive') {
              finalize();
              return;
            }
            recorder.onstop = finalize;
            recorder.onerror = () => {
              stopTracks();
              resolve(null);
            };
            try {
              recorder.stop();
            } catch {
              stopTracks();
              resolve(null);
            }
          })
      };
    })
    .catch(() => null);
}
