import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  canRoleApproveTarget,
  isInviteTokenRevoked,
  parseAndRedeemJoinCodes
} from '../src/features/auth/permissions.ts';
import {
  getTeamDocSlug,
  mergeEntityArraysById,
  unionTombstoneMaps
} from '../src/core/snapshotMerge.ts';
import { detectMentionedPlayers } from '../src/features/gameday/playerNameMatcher.ts';
import {
  addDaysIso,
  escapeHtml,
  normalizePublicAppUrl,
  parseEventTimeMinutes
} from '../src/shared/utils/text.ts';
import { isPrivateOrBlockedIp } from '../server/urlSafety.ts';
import { createPushSubscriptionStore } from '../server/pushSubscriptionStore.ts';

describe('shared text & URL utilities', () => {
  it('escapes HTML special characters safely', () => {
    assert.equal(
      escapeHtml('<script>alert("x"&\'y\')</script>'),
      '&lt;script&gt;alert(&quot;x&quot;&amp;&#39;y&#39;)&lt;/script&gt;'
    );
  });

  it('allows only http/https public app URLs', () => {
    assert.equal(normalizePublicAppUrl('https://afctrainingapp.vercel.app/'), 'https://afctrainingapp.vercel.app/');
    assert.equal(normalizePublicAppUrl('javascript:alert(1)'), '');
    assert.equal(normalizePublicAppUrl('not a url'), '');
  });

  it('parses event times and adds ISO days cleanly', () => {
    assert.equal(parseEventTimeMinutes('6:30 PM'), 18 * 60 + 30);
    assert.equal(parseEventTimeMinutes('09:15'), 9 * 60 + 15);
    assert.equal(addDaysIso('2026-12-20', 12), '2027-01-01');
  });
});

describe('auth permissions helpers', () => {
  const teams = [
    { name: '11/12 AFC Boys', code: 'AFC11B' },
    { name: '09/10 AFC Boys', code: 'AFC09B' }
  ];

  it('redeems valid team join codes and reports invalid ones', () => {
    const res = parseAndRedeemJoinCodes('afc11b, INVALID99 AFC09B', teams);
    assert.deepEqual(res.matchedTeams, ['11/12 AFC Boys', '09/10 AFC Boys']);
    assert.deepEqual(res.invalidCodes, ['INVALID99']);
  });

  it('enforces approval hierarchy by role and team', () => {
    assert.equal(canRoleApproveTarget('Club Admin', 'Head Coach', [], ['11/12 AFC Boys'], true), true);
    assert.equal(canRoleApproveTarget('Head Coach', 'Assistant Coach', ['11/12 AFC Boys'], ['11/12 AFC Boys']), true);
    assert.equal(canRoleApproveTarget('Head Coach', 'Head Coach', ['11/12 AFC Boys'], ['11/12 AFC Boys']), false);
    assert.equal(canRoleApproveTarget('Head Coach', 'Player', ['11/12 AFC Boys'], ['09/10 AFC Boys']), false);
    assert.equal(canRoleApproveTarget('Assistant Coach', 'Assistant Coach', ['11/12 AFC Boys'], ['11/12 AFC Boys']), false);
  });

  it('detects revoked invite tokens in both settings and invite registry', () => {
    assert.equal(isInviteTokenRevoked('tok-1', { revokedTokens: ['TOK-1'] }, []), true);
    assert.equal(isInviteTokenRevoked('tok-2', {}, [{ inviteToken: 'TOK-2', revoked: true }]), true);
    assert.equal(isInviteTokenRevoked('tok-3', {}, [{ inviteToken: 'TOK-3', revoked: false }]), false);
  });
});

describe('snapshot merge helpers', () => {
  it('slugifies team names deterministically', () => {
    assert.equal(getTeamDocSlug('11/12 AFC Boys'), '11_12_afc_boys');
  });

  it('unions tombstone maps keeping latest timestamp', () => {
    const merged = unionTombstoneMaps({ a: 100, b: 200 }, { a: 150, c: 50 });
    assert.deepEqual(merged, { a: 150, b: 200, c: 50 });
  });

  it('merges entity arrays respecting tombstones and latest updatedAt', () => {
    const local = [
      { id: 's1', title: 'Old', updatedAt: 100 },
      { id: 's2', title: 'Deleted', updatedAt: 100 }
    ];
    const cloud = [
      { id: 's1', title: 'Newer', updatedAt: 200 },
      { id: 's3', title: 'Cloud Only', updatedAt: 150 }
    ];
    const merged = mergeEntityArraysById(local, cloud, { s2: 300 }, 100, 200, () => 1, 'sess');
    const ids = merged.list.map((x: any) => x.id).sort();
    assert.deepEqual(ids, ['s1', 's3']);
    assert.equal(merged.list.find((x: any) => x.id === 's1')?.title, 'Newer');
  });
});

describe('player name matcher & server URL safety', () => {
  it('detects mentioned players in match coaching notes', () => {
    const matches = detectMentionedPlayers('Great pressing from #10 Emmett and Camryn Pratt.', [
      { name: 'Emmett Matisz', jerseyNumber: '10' },
      { name: 'Camryn Pratt', jerseyNumber: '32' },
      { name: 'Carter McLendon', jerseyNumber: '72' }
    ]);
    assert.ok(matches.includes('Emmett Matisz'));
    assert.ok(matches.includes('Camryn Pratt'));
    assert.ok(!matches.includes('Carter McLendon'));
  });

  it('blocks private, loopback, and link-local IP addresses', () => {
    assert.equal(isPrivateOrBlockedIp('127.0.0.1'), true);
    assert.equal(isPrivateOrBlockedIp('169.254.169.254'), true);
    assert.equal(isPrivateOrBlockedIp('10.0.0.5'), true);
    assert.equal(isPrivateOrBlockedIp('192.168.1.20'), true);
    assert.equal(isPrivateOrBlockedIp('::1'), true);
    assert.equal(isPrivateOrBlockedIp('8.8.8.8'), false);
  });
});

describe('persistent push subscription store', () => {
  it('saves subscriptions to disk and reloads them cleanly', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'afc-push-test-'));
    const storeFile = path.join(tmpDir, 'subs.json');
    try {
      const store1 = createPushSubscriptionStore(storeFile);
      store1.set('https://push.example.com/sub-1', {
        endpoint: 'https://push.example.com/sub-1',
        ownerUid: 'uid-1',
        email: 'coach@ambassadorsfootball.org',
        role: 'Head Coach',
        isClubAdmin: false,
        teams: ['11/12 AFC Boys'],
        libraryAccess: { drills: true, videos: true },
        playerNames: [],
        subscription: {
          endpoint: 'https://push.example.com/sub-1',
          keys: { p256dh: 'key-p256', auth: 'key-auth' }
        },
        updatedAt: Date.now()
      });
      await new Promise(resolve => setTimeout(resolve, 550));
      const store2 = createPushSubscriptionStore(storeFile);
      assert.equal(store2.get('https://push.example.com/sub-1')?.email, 'coach@ambassadorsfootball.org');
      assert.equal(store2.values().length, 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
