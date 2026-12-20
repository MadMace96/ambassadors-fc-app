import { apiAuthFetch } from '../../core/apiAuthFetch.ts';
import type { CapturedAudioClip } from './offlineAudioCapture.ts';
import type { RosterMatchCandidate } from './playerNameMatcher.ts';

export interface TranscribeAudioResult {
  ok: boolean;
  text: string;
  error?: string;
}

/**
 * Converts a temporary in-memory audio clip into text via the server-side
 * speech-to-text route. The audio buffer is never persisted on the note.
 */
export async function transcribeAudioClipToText(
  clip: CapturedAudioClip,
  rosterPlayers?: RosterMatchCandidate[]
): Promise<TranscribeAudioResult> {
  if (!clip?.dataUrl) {
    return { ok: false, text: '', error: 'No audio captured.' };
  }
  const rosterNames = Array.isArray(rosterPlayers)
    ? rosterPlayers.map(p => String(p?.name || '').trim()).filter(Boolean).slice(0, 40)
    : [];

  try {
    const resp = await apiAuthFetch('/api/transcribe-audio', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioDataUrl: clip.dataUrl,
        mimeType: clip.mimeType,
        rosterNames
      })
    });
    const payload = await resp.json().catch(() => null);
    if (!resp.ok || !payload?.ok) {
      return {
        ok: false,
        text: '',
        error: String(payload?.error || 'Could not convert speech to text right now.')
      };
    }
    return {
      ok: true,
      text: String(payload.text || '').replace(/\s+/g, ' ').trim()
    };
  } catch {
    return {
      ok: false,
      text: '',
      error: 'Could not reach speech-to-text service. Check connection or type your note.'
    };
  }
}
