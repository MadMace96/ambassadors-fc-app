import type { MatchCoachingNote } from '../../shared/contracts.ts';
import { escapeHtml, formatPlayerShortName } from '../../shared/utils/text.ts';

export interface RosterMatchCandidate {
  name?: string;
  jerseyNumber?: string | number;
  positions?: string[];
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Matches spoken/typed match note text against roster player full names,
 * unique first names, short names, and explicit jersey numbers (#10 / number 10).
 */
export function detectMentionedPlayers(
  text: string,
  roster: RosterMatchCandidate[] | undefined
): string[] {
  const clean = String(text || '').trim();
  if (!clean || !Array.isArray(roster) || roster.length === 0) return [];
  const lower = clean.toLowerCase();

  const firstNameCounts = new Map<string, number>();
  roster.forEach(p => {
    const nm = String(p?.name || '').trim();
    if (!nm) return;
    const first = nm.split(/\s+/)[0].toLowerCase();
    if (first.length >= 3) {
      firstNameCounts.set(first, (firstNameCounts.get(first) || 0) + 1);
    }
  });

  const matched: string[] = [];
  const seen = new Set<string>();

  for (const p of roster) {
    const fullName = String(p?.name || '').trim();
    if (!fullName) continue;
    const norm = fullName.toLowerCase();
    if (seen.has(norm)) continue;

    let hit = false;
    // 1. Full name match
    if (new RegExp(`\\b${escapeRegex(norm)}\\b`, 'i').test(lower)) {
      hit = true;
    }
    // 2. Explicit jersey number ("#10", "number 10", "no. 10")
    if (!hit && p.jerseyNumber !== undefined && p.jerseyNumber !== null && String(p.jerseyNumber).trim()) {
      const num = String(p.jerseyNumber).trim().replace(/^#/, '');
      if (/^\d{1,2}$/.test(num)) {
        if (new RegExp(`(?:#|number\\s+|no\\.?\\s*)0*${escapeRegex(num)}\\b`, 'i').test(lower)) {
          hit = true;
        }
      }
    }
    // 3. Last name match (if >= 4 chars)
    if (!hit) {
      const parts = fullName.split(/\s+/);
      if (parts.length >= 2) {
        const last = parts[parts.length - 1].toLowerCase();
        if (last.length >= 4 && new RegExp(`\\b${escapeRegex(last)}\\b`, 'i').test(lower)) {
          hit = true;
        }
      }
    }
    // 4. Unique first name match (>= 3 chars)
    if (!hit) {
      const first = fullName.split(/\s+/)[0].toLowerCase();
      if (first.length >= 3 && firstNameCounts.get(first) === 1) {
        if (new RegExp(`\\b${escapeRegex(first)}\\b`, 'i').test(lower)) {
          hit = true;
        }
      }
    }

    if (hit) {
      seen.add(norm);
      matched.push(fullName);
    }
  }
  return matched;
}

export function getNoteAssociatedPlayers(note: MatchCoachingNote | null | undefined): string[] {
  if (!note) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (name?: string) => {
    const clean = String(name || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  push(note.playerName);
  if (Array.isArray(note.playerNames)) note.playerNames.forEach(push);
  return out;
}

export function renderNoteAudioAndTagsHtml(note: MatchCoachingNote): string {
  const tags = getNoteAssociatedPlayers(note);
  const extraTags = tags.length > 1 ? tags.slice(1) : [];
  const tagHtml = extraTags.length
    ? '<div class="gd-note-player-tags">' +
      extraTags
        .map(nm => '<span class="gd-note-player-tag">' + escapeHtml(formatPlayerShortName(nm)) + '</span>')
        .join('') +
      '</div>'
    : '';
  const hasSafeAudio =
    typeof note.audioDataUrl === 'string' &&
    /^data:audio\/[a-z0-9.+-]+(?:;[^,]*)?;base64,[A-Za-z0-9+/=]+$/i.test(note.audioDataUrl);
  const audioHtml = hasSafeAudio
    ? '<div class="gd-note-audio-wrap">' +
      '<audio class="gd-note-audio-player" controls preload="metadata" src="' +
      escapeHtml(note.audioDataUrl!) +
      '"></audio>' +
      (note.needsTranscript ? '<span class="gd-note-transcript-flag">Audio saved offline</span>' : '') +
      '</div>'
    : '';
  return tagHtml + audioHtml;
}
