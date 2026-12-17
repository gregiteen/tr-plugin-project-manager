import assert from 'node:assert/strict';
import { test } from 'node:test';
import { observePortfolio, observationRows } from '../observation.mjs';

function fixture() {
  let value = null;
  let writes = 0;
  let repos = [{
    path: '/repo', name: 'repo', error: null,
    telemetry: { isGit: true, statusAvailable: true, dirty: false, unmerged: 0 },
    projects: [{ name: 'PLAN', lane: 'in-progress', status: 'ready', documentDigest: 'one', missing: [] }],
  }];
  const store = { read: () => structuredClone(value), write: next => { value = structuredClone(next); writes++; } };
  const args = { store, discover: () => repos, projectReport: repositories => ({ repositories }), telemetry: async report => report, node: 'test-node' };
  return { args, store, repos, replace: next => { repos = next; }, writes: () => writes };
}

test('independent observation persists a baseline, stable repeat and document change without worker calls', async () => {
  const f = fixture();
  const first = await observePortfolio(f.args);
  assert.equal(first.baseline, true);
  assert.equal(first.changed, 1);
  const repeat = await observePortfolio(f.args);
  assert.equal(repeat.baseline, false);
  assert.equal(repeat.changed, 0);
  f.repos[0].projects[0].documentDigest = 'two';
  const change = await observePortfolio(f.args);
  assert.equal(change.changed, 1);
  assert.equal(change.changes[0].before.projects[0].digest, 'one');
  assert.equal(change.changes[0].after.projects[0].digest, 'two');
  assert.equal(f.store.read().node, 'test-node');
  const sequence = f.store.read().sequence;
  await observePortfolio(f.args);
  assert.equal(f.store.read().sequence, sequence);
  assert.equal(f.store.read().lastChanges[0].after.projects[0].digest, 'two');
});

test('unavailable repository and absent registry entry never mean source deletion', async () => {
  const f = fixture();
  await observePortfolio(f.args);
  f.repos[0].error = 'permission denied';
  f.repos[0].projects = [];
  const unavailable = await observePortfolio(f.args);
  assert.equal(unavailable.unavailable, 1);
  assert.equal(unavailable.changes[0].kind, 'repository-unavailable');
  f.replace([]);
  const missing = await observePortfolio(f.args);
  assert.equal(missing.changes[0].kind, 'repository-not-observed');
});

test('failed scan and wrong node cannot advance the durable observation', async () => {
  const f = fixture();
  await observePortfolio(f.args);
  const before = f.store.read();
  await assert.rejects(observePortfolio({ ...f.args, discover: () => { throw Error('scan failed'); } }), /scan failed/);
  await assert.rejects(observePortfolio({ ...f.args, node: 'other' }), /different node/);
  assert.equal(f.writes(), 1);
  assert.deepEqual(f.store.read(), before);
});

test('duplicate project names in different lanes and unknown Git evidence remain distinct', () => {
  const f = fixture();
  f.repos[0].projects.push({ ...f.repos[0].projects[0], lane: 'completed', issue: 'duplicate' });
  f.repos[0].telemetry.statusAvailable = false;
  const [row] = observationRows({ repositories: f.repos });
  assert.equal(row.projects.length, 2);
  assert.notEqual(row.projects[0].key, row.projects[1].key);
  assert.equal(row.git.state, 'unavailable');
});
