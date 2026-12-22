import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  initialActivityState,
  recordActivity,
  listActivity,
  readActivityChanges,
  isMilestoneEvent,
  projectMilestoneToTracker,
} from '../coordination-activity.mjs';

function memoryStore(seed = null) {
  let value = structuredClone(seed);
  return {
    read: fallback => structuredClone(value ?? fallback),
    write: next => { value = structuredClone(next); },
  };
}

test('activity log supports append-only events, filtering, and cursor replay with eviction resync', () => {
  const store = memoryStore(initialActivityState({ makeEpoch: () => 'act-epoch-1' }));
  const t0 = Date.parse('2026-12-22T04:00:00Z');

  const base = readActivityChanges(store);
  assert.equal(base.status, 'resync-required');
  assert.equal(base.reason, 'initial-baseline');

  recordActivity(store, { type: 'session.registered', repoName: 'repo-a', sessionId: 's1', summary: 'Started' }, { now: () => t0 });
  recordActivity(store, { type: 'session.heartbeat', repoName: 'repo-a', sessionId: 's1', summary: 'Beat' }, { now: () => t0 + 1000 });
  recordActivity(store, { type: 'handoff.created', repoName: 'repo-b', sessionId: 's2', summary: 'Handed off' }, { now: () => t0 + 2000 });

  const delta = readActivityChanges(store, base.cursor);
  assert.equal(delta.status, 'changes');
  assert.equal(delta.events.length, 3);
  assert.deepEqual(delta.events.map(e => e.sequence), [1, 2, 3]);

  const filtered = listActivity(store, { repo: 'repo-a', type: 'session.registered' });
  assert.equal(filtered.total, 1);
  assert.equal(filtered.events[0].summary, 'Started');

  // Eviction triggers cursor-expired resync
  recordActivity(store, { type: 'claim.created', repoName: 'repo-a', summary: 'C1' }, { maxEvents: 2, now: () => t0 + 3000 });
  const expired = readActivityChanges(store, { epoch: 'act-epoch-1', after: 1 });
  assert.equal(expired.status, 'resync-required');
  assert.equal(expired.reason, 'cursor-expired');
});

test('projectMilestoneToTracker projects milestone events and strictly blocks heartbeat leakage', async t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pm-act-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const tracker = path.join(root, 'docs/projects/in-progress/TEST/TEST_PROJECT_TRACKER.md');
  fs.mkdirSync(path.dirname(tracker), { recursive: true });
  fs.writeFileSync(tracker, '# Tracker\n## Action Log\n');

  assert.equal(isMilestoneEvent({ type: 'session.heartbeat' }), false);
  assert.equal(isMilestoneEvent({ type: 'handoff.created' }), true);

  const skipped = await projectMilestoneToTracker({
    repoRoot: root,
    trackerPath: tracker,
    event: { type: 'session.heartbeat', at: '2026-12-22T04:01:00Z', actor: 'codex', summary: 'alive' },
  });
  assert.equal(skipped.projected, false);
  assert.doesNotMatch(fs.readFileSync(tracker, 'utf8'), /session\.heartbeat/);

  const projected = await projectMilestoneToTracker({
    repoRoot: root,
    trackerPath: tracker,
    event: { type: 'handoff.created', at: '2026-12-22T04:02:00Z', actor: 'codex', summary: 'Completed Phase 4' },
  });
  assert.equal(projected.projected, true);
  assert.match(fs.readFileSync(tracker, 'utf8'), /\[handoff\.created\]: Completed Phase 4/);
});
