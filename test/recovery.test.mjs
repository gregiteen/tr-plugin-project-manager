import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { initialState, recoverPortfolioState } from '../coordinator.mjs';
import { recoverObservationState } from '../observation.mjs';
import { readChangeFeed } from '../change-feed.mjs';
import { mutateTracker } from '../tracker-mutation.mjs';

function memoryStore(seed) {
  let value = structuredClone(seed);
  let writes = 0;
  return {
    read: fallback => structuredClone(value ?? fallback),
    write: next => { value = structuredClone(next); writes++; },
    writes: () => writes,
  };
}

test('recoverPortfolioState clears dead owner lock and duplicate blockers while preserving holds, exclusions, and active jobs', () => {
  const seed = {
    ...initialState(),
    owner: { pid: 999999, startedAt: '2026-12-21T00:00:00Z', token: 'dead-token' },
    blockedWorkspaces: ['held-repo'],
    excludedWorkspaces: ['personal-brain'],
    autoAdvance: { '/repo': true },
    jobs: [{ id: 'job-1', project: '["/repo","PLAN"]', state: 'running' }],
    blockers: [
      { project: '["/repo","PLAN"]', claimKey: 'k1', revision: 'rev1', reason: 'r1' },
      { project: '["/repo","PLAN"]', claimKey: 'k1', revision: 'rev1', reason: 'r1-dup' },
    ],
  };
  const store = memoryStore(seed);
  const res = recoverPortfolioState(store, { isAlive: () => false });
  assert.equal(res.recovered, true);
  assert.equal(res.busy, false);
  assert.deepEqual(res.actions, ['cleared-stale-owner-lock', 'deduplicated-blockers']);
  assert.equal(res.state.owner, null);
  assert.deepEqual(res.state.blockedWorkspaces, ['held-repo']);
  assert.deepEqual(res.state.excludedWorkspaces, ['personal-brain']);
  assert.deepEqual(res.state.autoAdvance, { '/repo': true });
  assert.equal(res.state.jobs.length, 1);
  assert.equal(res.state.blockers.length, 1);
  assert.equal(store.writes(), 1);
});

test('recoverPortfolioState refuses to clear a live owner lock and is a no-op on clean state', () => {
  const liveStore = memoryStore({
    ...initialState(),
    owner: { pid: process.pid, startedAt: '2026-12-21T00:00:00Z', token: 'live' },
  });
  const liveRes = recoverPortfolioState(liveStore, { isAlive: () => true });
  assert.equal(liveRes.busy, true);
  assert.equal(liveRes.recovered, false);
  assert.equal(liveStore.writes(), 0);

  const cleanStore = memoryStore(initialState());
  const cleanRes = recoverPortfolioState(cleanStore, { isAlive: () => false });
  assert.equal(cleanRes.recovered, false);
  assert.equal(cleanStore.writes(), 0);
});

test('recoverObservationState rebuilds corrupted feed for resync while preserving rows and unmerged Git telemetry', () => {
  const row = {
    key: '/repo',
    name: 'repo',
    repositoryId: '3fd11210-6cd0-4e14-babe-5edcb21c2460',
    availability: 'observed',
    git: { state: 'conflicted', unmerged: 2 },
    projects: [{ key: '["in-progress","PLAN"]', name: 'PLAN', lane: 'in-progress', status: 'ready', digest: 'abc', issue: null, missing: [] }],
  };
  const corrupted = {
    schemaVersion: 1,
    node: 'mini',
    observedAt: '2026-12-22T00:00:00Z',
    rows: [row],
    feed: { epoch: 'old', sequence: 2, floor: 99, batches: 'corrupt' },
    sequence: -5,
    lastChanges: null,
  };
  const res = recoverObservationState(corrupted, { makeEpoch: () => 'recovered-epoch' });
  assert.equal(res.recovered, true);
  assert.equal(res.recoverable, true);
  assert.deepEqual(res.actions, ['rebuilt-change-feed', 'reset-sequence', 'reset-last-changes']);
  assert.deepEqual(res.snapshot.rows, [row]);
  const feedRes = readChangeFeed(res.snapshot, { epoch: 'old', after: 1 });
  assert.equal(feedRes.ok, true);
  assert.equal(feedRes.status, 'resync-required');
  assert.equal(feedRes.reason, 'epoch-changed');
  assert.equal(feedRes.cursor.epoch, 'recovered-epoch');
});

test('recoverObservationState rejects unrecoverable snapshots and pairs safely with CAS tracker mutation', async t => {
  assert.equal(recoverObservationState(null).recoverable, false);
  assert.equal(recoverObservationState({ schemaVersion: 2, node: 'x', rows: [] }).recoverable, false);

  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pm-recovery-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, 'docs/projects/in-progress/PLAN/PLAN_PROJECT_TRACKER.md');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, '# Tracker\n- [ ] Item 1\n## Action Log\n');
  await mutateTracker(root, target, cur => ({ next: cur + '- recovered\n', result: true }));
  assert.match(fs.readFileSync(target, 'utf8'), /- recovered/);
});
