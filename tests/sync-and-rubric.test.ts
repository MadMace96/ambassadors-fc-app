import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  getOtherActiveEditors,
  pruneStaleEditors,
  reconcileSessionEdits,
  recordAppliedMutationId,
  unionMutationMaps,
  upsertActiveEditorHeartbeat
} from '../src/core/sessionSyncMerge.ts';
import {
  formatTabCategoryLabel,
  ingestDrillMatrix,
  mergeSyncedSheetDrills,
  parseCsvMatrixRows
} from '../src/features/drills/sheetSyncParsers.ts';
import {
  POSITIONAL_RUBRIC_SECTIONS,
  getRoleRubricCriteriaMap,
  getRoleRubricSections,
  isValidRubricRole,
  readRubricCellFromGroup
} from '../src/shared/positionalRubric.ts';

const ACTOR_A = { userId: 'coach_a', displayName: 'Coach A', deviceId: 'dev_a:t1' };
const ACTOR_B = { userId: 'coach_b', displayName: 'Coach B', deviceId: 'dev_b:t1' };

describe('sessionSyncMerge', () => {
  it('auto-merges disjoint metadata and part edits cleanly', () => {
    const base = {
      id: 'sess_1',
      title: 'Tuesday Pressing',
      date: '2026-12-20',
      time: '18:00',
      coach: 'Coach A',
      version: 1,
      updatedAt: 1000,
      parts: [
        { id: 'p1', title: 'Warm-Up', duration: 15, notes: 'Dynamic' },
        { id: 'p2', title: 'Main Theme', duration: 25, notes: 'Press high' }
      ]
    };
    const local = {
      ...base,
      title: 'Tuesday High Press',
      parts: [{ ...base.parts[0] }, { ...base.parts[1], notes: 'Press central lanes' }]
    };
    const remote = {
      ...base,
      version: 2,
      updatedAt: 2000,
      time: '18:30',
      parts: [
        { ...base.parts[0], notes: 'Rondo warm-up' },
        { ...base.parts[1] },
        { id: 'p3', title: 'Cool Down', duration: 10, notes: 'Stretch' }
      ]
    };
    const res = reconcileSessionEdits(base as any, local as any, remote as any, ACTOR_A);
    assert.equal(res.outcome, 'auto_merged');
    assert.equal(res.mergedSession?.title, 'Tuesday High Press');
    assert.equal(res.mergedSession?.time, '18:30');
    assert.equal(res.mergedSession?.parts.length, 3);
    assert.equal(res.mergedSession?.parts.find(p => p.id === 'p1')?.notes, 'Rondo warm-up');
    assert.equal(res.mergedSession?.parts.find(p => p.id === 'p2')?.notes, 'Press central lanes');
    assert.ok(res.mergedSections?.includes('Time'));
    assert.ok(res.mergedSections?.includes('Warm-Up'));
    assert.ok(res.mergedSections?.includes('Cool Down'));
  });

  it('reports conflicts when both devices edit the same field or block differently', () => {
    const base = {
      id: 'sess_2',
      title: 'Original',
      version: 1,
      updatedAt: 1000,
      parts: [{ id: 'p1', title: 'Rondo', duration: 15, notes: '4v2' }]
    };
    const local = { ...base, title: 'Local Title', parts: [{ ...base.parts[0], notes: '5v2' }] };
    const remote = { ...base, version: 2, updatedAt: 2000, title: 'Remote Title', parts: [{ ...base.parts[0], notes: '6v2' }] };
    const res = reconcileSessionEdits(base as any, local as any, remote as any, ACTOR_A);
    assert.equal(res.outcome, 'conflict');
    assert.ok(res.conflicts?.includes('Title'));
    assert.ok(res.conflicts?.includes('Rondo'));
  });

  it('returns clean when remote is older or shares the same clientMutationId', () => {
    const base = { id: 'sess_3', title: 'A', version: 2, updatedAt: 5000, parts: [] };
    const local = { ...base, clientMutationId: 'mut_same' };
    assert.equal(reconcileSessionEdits(base as any, local as any, { ...base, version: 1, updatedAt: 4000 } as any, ACTOR_A).outcome, 'clean');
    assert.equal(reconcileSessionEdits(base as any, local as any, { ...base, version: 3, updatedAt: 6000, clientMutationId: 'mut_same' } as any, ACTOR_A).outcome, 'clean');
  });

  it('unions and caps mutation maps and prunes stale editor heartbeats', () => {
    const map = unionMutationMaps({ m1: 100, m2: 200 }, { m1: 150, m3: 300 });
    assert.deepEqual(map, { m3: 300, m2: 200, m1: 150 });

    const capped: Record<string, number> = {};
    for (let i = 0; i < 165; i++) recordAppliedMutationId(capped, 'k_' + i, i + 1);
    assert.equal(Object.keys(capped).length, 160);
    assert.equal(capped.k_0, undefined);

    const now = 1_000_000;
    const editors = upsertActiveEditorHeartbeat(
      [{ userId: 'old', deviceId: 'dev_old', displayName: 'Old', lastHeartbeatAt: now - 90_000 }],
      ACTOR_A,
      now
    );
    const withB = upsertActiveEditorHeartbeat(editors, ACTOR_B, now);
    assert.equal(pruneStaleEditors(withB, now).length, 2);
    assert.deepEqual(getOtherActiveEditors(withB, ACTOR_A.deviceId, now).map(e => e.deviceId), [ACTOR_B.deviceId]);
  });
});

describe('sheetSyncParsers', () => {
  it('parses quoted CSV fields, escaped quotes, and CRLF rows', () => {
    const rows = parseCsvMatrixRows('Title,Coaching Points,Duration\r\n"Box Rondo","Play fast, ""check shoulder""",15\nSprint,Explode,10');
    assert.equal(rows.length, 3);
    assert.deepEqual(rows[1], ['Box Rondo', 'Play fast, "check shoulder"', '15']);
    assert.deepEqual(rows[2], ['Sprint', 'Explode', '10']);
  });

  it('normalizes sheet tab category labels', () => {
    assert.equal(formatTabCategoryLabel('Warmups', ''), 'Warm-Up');
    assert.equal(formatTabCategoryLabel('Technical Drills', ''), 'Technical');
    assert.equal(formatTabCategoryLabel('Fitness & SAQ', ''), 'Fitness');
    assert.equal(formatTabCategoryLabel('Sheet1', ''), 'Technical');
    assert.equal(formatTabCategoryLabel('Finishing', ''), 'Finishing');
  });

  it('ingests drill matrices with section headings, deduping, and video detection', () => {
    const drills: Array<Record<string, any>> = [];
    const seen = new Set<string>();
    ingestDrillMatrix(
      [
        ['Title', 'Duration', 'GIF', 'Tags', 'Coaching Points'],
        ['Passing Patterns'],
        ['Y-Drill Passing', '12', 'y-drill.gif', 'passing, tempo', 'Open body | Weight of pass'],
        ['Y-Drill Passing', '12', 'y-drill.gif', 'passing, tempo', 'Open body | Weight of pass'],
        ['1v1 Finish', '15', 'https://youtu.be/dQw4w9WgXcQ', 'finishing', 'Change of pace']
      ],
      'Technical',
      drills,
      seen
    );
    assert.equal(drills.length, 2);
    assert.equal(drills[0].driveFileName, 'y-drill.gif');
    assert.equal(drills[0].gifUrl, '');
    assert.equal(drills[0].subCategory, 'Passing Patterns');
    assert.deepEqual(drills[0].tags, ['passing', 'tempo']);
    assert.equal(drills[0].coachingPoints, 'Open body\nWeight of pass');
    assert.equal(drills[1].youtubeUrl, 'https://youtu.be/dQw4w9WgXcQ');
    assert.equal(drills[1].gifUrl, '');
  });

  it('preserves customEdited drills and custom additions during sheet merge', () => {
    const existing = [
      {
        id: 'gs_drill_1',
        title: 'Custom Y-Drill',
        category: 'Technical',
        duration: 20,
        gifUrl: 'https://example.com/custom.gif',
        customEdited: true,
        tags: ['custom']
      },
      {
        id: 'custom_1',
        title: 'Coach Special',
        category: 'Warm-Up',
        duration: 10,
        gifUrl: '',
        coachingPoints: 'Keep moving',
        isCustomAdded: true
      }
    ];
    const incoming = [
      {
        id: 'gs_drill_1',
        title: 'Original Y-Drill',
        category: 'Technical',
        duration: 12,
        gifUrl: 'https://example.com/old.gif'
      }
    ];
    const res = mergeSyncedSheetDrills(existing, incoming);
    assert.equal(res.changed, true);
    assert.equal(res.merged.length, 2);
    const edited = res.merged.find(d => d.id === 'gs_drill_1');
    assert.equal(edited?.title, 'Custom Y-Drill');
    assert.equal(edited?.duration, 20);
    assert.ok(res.merged.some(d => d.id === 'custom_1'));
  });
});

describe('positionalRubric', () => {
  it('validates all rubric roles and falls back to CM for unknown roles', () => {
    for (const role of ['CB', 'FB', 'CM', 'AM', 'ST', 'GK']) {
      assert.equal(isValidRubricRole(role), true);
      assert.equal(getRoleRubricSections(role).length, 3);
      assert.equal(POSITIONAL_RUBRIC_SECTIONS[role as keyof typeof POSITIONAL_RUBRIC_SECTIONS].length, 3);
    }
    assert.equal(isValidRubricRole('SWEEPER'), false);
    assert.equal(getRoleRubricSections('UNKNOWN'), POSITIONAL_RUBRIC_SECTIONS.CM);
  });

  it('builds criteria maps for each phase section', () => {
    const map = getRoleRubricCriteriaMap('GK');
    assert.ok(map.technicalPrerequisite.firstTouch?.includes('Contour'));
    assert.ok(map.defendingPhase.tackling?.includes('Smothering'));
    assert.ok(map.attackingPhase.passing?.includes('Breaking First Line'));
  });

  it('reads current rubric cells and falls back to legacy keys', () => {
    const cbField = POSITIONAL_RUBRIC_SECTIONS.CB[0].fields.find(f => f.key === 'passes_return_pass')!;
    assert.equal(
      readRubricCellFromGroup({ passes_return_pass: { rating: 7 } }, cbField)?.rating,
      7
    );
    assert.equal(
      readRubricCellFromGroup({ passesAndImprovising: { rating: 5 } }, cbField)?.rating,
      5
    );
    assert.equal(readRubricCellFromGroup(null, cbField), undefined);
  });
});
