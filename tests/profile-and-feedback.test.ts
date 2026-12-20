import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildFeedbackEntryFromMatchNote,
  isMatchNoteLinkedToPlayer,
  linkMatchNoteToPlayerFeedback,
  linkMatchNoteToPlayersByName
} from '../src/features/gameday/matchNoteFeedbackLink.ts';
import {
  getVisibleProfilePagesForRole,
  normalizeProfilePageKey
} from '../src/features/roster/profilePagesController.ts';
import { formatPlayerFieldDisplayName } from '../src/shared/utils/text.ts';
import { appendTranscriptText } from '../src/shared/utils/voiceDictation.ts';

describe('voice dictation transcript helper', () => {
  it('appends spoken text with clean spacing and handles empty inputs', () => {
    assert.equal(appendTranscriptText('', 'Great overlap run'), 'Great overlap run');
    assert.equal(appendTranscriptText('Strong press', 'keep scanning.'), 'Strong press keep scanning.');
    assert.equal(appendTranscriptText('Focus: ', 'first touch'), 'Focus: first touch');
    assert.equal(appendTranscriptText('Keep existing', '   '), 'Keep existing');
    assert.equal(appendTranscriptText('Note (', 'left foot)'), 'Note (left foot)');
  });
});

describe('match note to player feedback linking', () => {
  it('builds a properly formatted Game Evaluation entry from a match note', () => {
    const entry = buildFeedbackEntryFromMatchNote(
      {
        id: 'mn_101',
        playerName: 'Alex Rivera',
        category: 'work_on',
        half: 2,
        minute: '58:12',
        position: 'cm',
        text: 'Scan weak-side pocket before turning.',
        createdAt: 1700000000000
      },
      { opponent: 'Metro FC', date: '2026-10-18', author: 'Coach Sam' }
    );
    assert.equal(entry.category, 'Game Evaluation');
    assert.equal(entry.date, '2026-10-18');
    assert.equal(entry.author, 'Coach Sam');
    assert.equal(entry.sourceMatchNoteId, 'mn_101');
    assert.equal(entry.note, 'vs Metro FC (H2 58:12 • CM): Scan weak-side pocket before turning.');
  });

  it('prevents duplicate linking for the same player and match note id', () => {
    const player: Record<string, any> = { name: 'Alex Rivera', feedbackLog: [] };
    const note = {
      id: 'mn_dup',
      playerName: 'Alex Rivera',
      category: 'work_on' as const,
      half: 1,
      minute: '14:00',
      text: 'Hold line on set pieces.',
      createdAt: 1700000000000
    };
    const first = linkMatchNoteToPlayerFeedback({ player, note, ctx: { opponent: 'Rivals SC' } });
    const second = linkMatchNoteToPlayerFeedback({ player, note, ctx: { opponent: 'Rivals SC' } });
    assert.equal(first.added, true);
    assert.equal(second.added, false);
    assert.equal(player.feedbackLog.length, 1);
    assert.equal(isMatchNoteLinkedToPlayer(player, 'mn_dup'), true);
    assert.equal(isMatchNoteLinkedToPlayer(player, 'mn_other'), false);
  });

  it('links multi-player notes across roster and reports missing names', () => {
    const roster = [
      { name: 'Alex Rivera', feedbackLog: [] },
      { name: 'Maya Chen', feedbackLog: [] }
    ];
    const note = {
      id: 'mn_multi',
      playerName: 'Alex Rivera',
      playerNames: ['Alex Rivera', 'Maya Chen', 'Unknown Sub'],
      category: 'work_on' as const,
      half: 1,
      minute: '22:45',
      text: 'Great double-team press on the wing.',
      createdAt: 1700000000000
    };
    const res = linkMatchNoteToPlayersByName({
      rosterPlayers: roster,
      note,
      ctx: { opponent: 'City Utd', date: '2026-10-20' }
    });
    assert.deepEqual(res.addedNames, ['Alex Rivera', 'Maya Chen']);
    assert.deepEqual(res.missingNames, ['Unknown Sub']);
    assert.equal(roster[0].feedbackLog.length, 1);
    assert.equal(roster[1].feedbackLog.length, 1);
  });
});

describe('player profile pages & nickname helpers', () => {
  it('normalizes legacy and unknown profile keys cleanly', () => {
    assert.equal(normalizeProfilePageKey('reviews'), 'reviews');
    assert.equal(normalizeProfilePageKey('feedback'), 'feedback');
    assert.equal(normalizeProfilePageKey('veo'), 'veo');
    assert.equal(normalizeProfilePageKey('idp'), 'profile');
    assert.equal(normalizeProfilePageKey('attendance'), 'profile');
    assert.equal(normalizeProfilePageKey('unknown'), 'profile');
  });

  it('exposes the 4 profile pages consistently across roles', () => {
    assert.deepEqual(getVisibleProfilePagesForRole('Player'), ['profile', 'reviews', 'feedback', 'veo']);
    assert.deepEqual(getVisibleProfilePagesForRole('Team Manager'), ['profile', 'reviews', 'feedback', 'veo']);
    assert.deepEqual(getVisibleProfilePagesForRole('Head Coach'), ['profile', 'reviews', 'feedback', 'veo']);
  });

  it('uses player nickname on field views when set and falls back to short name', () => {
    assert.equal(formatPlayerFieldDisplayName('Titus Falco', 'Tito'), 'Tito');
    assert.equal(formatPlayerFieldDisplayName('Titus Falco', '   '), 'Titus F.');
    assert.equal(formatPlayerFieldDisplayName('Camryn Pratt'), 'Camryn P.');
  });
});
