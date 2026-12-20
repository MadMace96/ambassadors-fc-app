import type { Express } from 'express';
import { GoogleGenAI } from '@google/genai';
import { requireFirebaseAuth } from './firebaseAuthGuard.ts';

const MAX_AUDIO_DECODED_BYTES = 500_000;
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac'
]);

// Dedicated v1beta client for gemini-3.5-transcribe (lazily initialized at module scope).
let cachedAudioAi: GoogleGenAI | null = null;
let cachedApiKey = '';

function getAudioAiClient(apiKey: string): GoogleGenAI {
  if (!cachedAudioAi || cachedApiKey !== apiKey) {
    cachedAudioAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
    cachedApiKey = apiKey;
  }
  return cachedAudioAi;
}

function normalizeAudioMime(rawMime: string): string {
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (base === 'audio/wave' || base === 'audio/x-wav') return 'audio/wav';
  if (base === 'audio/mp3') return 'audio/mpeg';
  return base;
}

function parseAudioPayload(body: Record<string, unknown>): { base64: string; mimeType: string } | { error: string; status: number } {
  let mimeRaw = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';
  let base64 = '';

  if (typeof body.audioDataUrl === 'string' && body.audioDataUrl.trim()) {
    const match = body.audioDataUrl.trim().match(/^data:(audio\/[a-z0-9.+-]+(?:;[^,]*)?);base64,([A-Za-z0-9+/=\s]+)$/i);
    if (!match) {
      return { status: 400, error: 'Invalid audio format for transcription.' };
    }
    mimeRaw = match[1];
    base64 = match[2].replace(/\s+/g, '');
  } else if (typeof body.audioBase64 === 'string' && body.audioBase64.trim()) {
    base64 = body.audioBase64.trim().replace(/\s+/g, '');
  }

  if (!base64) {
    return { status: 400, error: 'No audio data received.' };
  }

  const mimeBase = mimeRaw.split(';')[0].trim().toLowerCase();
  if (!ALLOWED_AUDIO_MIMES.has(mimeBase)) {
    return { status: 400, error: 'Unsupported audio type for transcription.' };
  }

  const approxBytes = Math.floor((base64.length * 3) / 4);
  if (approxBytes > MAX_AUDIO_DECODED_BYTES) {
    return { status: 413, error: 'Audio clip is too long for quick transcription.' };
  }

  return { base64, mimeType: normalizeAudioMime(mimeBase) };
}

export function registerAudioTranscribeRoutes(app: Express): void {
  app.post('/api/transcribe-audio', requireFirebaseAuth, async (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const parsed = parseAudioPayload(body);
    if ('error' in parsed) {
      res.status(parsed.status).json({ ok: false, error: parsed.error });
      return;
    }

    const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      res.status(503).json({
        ok: false,
        error: 'Speech-to-text service is not configured on the server.'
      });
      return;
    }

    const rawRoster = Array.isArray(body.rosterNames) ? body.rosterNames : [];
    const rosterHints = rawRoster
      .map(n => String(n || '').replace(/[^\p{L}\p{N}\s.'-]/gu, '').trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 40);

    const promptLines = [
      'Transcribe this spoken soccer coaching note accurately into clean, concise plain text.',
      'Return only the spoken words with normal punctuation—no quotes, labels, timestamps, or commentary.',
      'If there is no intelligible speech, return an empty string.'
    ];
    if (rosterHints.length > 0) {
      promptLines.push('Roster names for spelling reference only (include only if actually spoken): ' + rosterHints.join(', '));
    }

    try {
      const audioAi = getAudioAiClient(apiKey);
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: parsed.base64,
            mime_type: parsed.mimeType
          },
          {
            type: 'text',
            text: promptLines.join(' ')
          }
        ],
        store: false
      });

      const rawText = String(interaction.output_text || '').replace(/\s+/g, ' ').trim();
      const cleaned = rawText.replace(/^["“]|["”]$/g, '').trim();
      res.json({ ok: true, text: cleaned });
    } catch (err: any) {
      const status = Number(err?.status || err?.statusCode || 0);
      if (status === 429) {
        res.status(429).json({ ok: false, error: 'Speech-to-text quota reached. Try again shortly or type your note.' });
        return;
      }
      if (status === 401 || status === 403) {
        res.status(503).json({ ok: false, error: 'Speech-to-text API key is unavailable. Check Settings > Secrets.' });
        return;
      }
      console.error('[transcribe-audio] error:', err?.message || err);
      res.status(502).json({ ok: false, error: 'Could not transcribe speech right now. Try again or type your note.' });
    }
  });
}
