import test from 'node:test';
import assert from 'node:assert/strict';
import { observeFleet } from '../fleet-observation.mjs';

const nodes = [
  { id: '1', hostname: 'cloud', self: true, online: true },
  { id: '2', hostname: 'mini', online: true, access_state: 'configured' },
  { id: '3', hostname: 'laptop', online: false },
  { id: '4', hostname: 'phone', online: true, access_state: 'not-configured' },
  { id: null, hostname: 'old-alias', vault_only: true },
];
const repositoryId = '3fd11210-6cd0-4e14-babe-5edcb21c2460';
const row = (key, digest, head, identity = repositoryId) => ({ key, name: 'shared', repositoryId: identity,
  availability: 'observed', git: { state: 'clean', head },
  projects: [{ key: '["in-progress","MASTER"]', name: 'MASTER', digest, lane: 'in-progress' }] });
const snap = (node, rows) => ({ schemaVersion: 1, node, observedAt: '2026-12-17T10:00:00Z', rows });
function fixture() {
  let value = null;
  let writes = 0;
  const store = { read: () => structuredClone(value), write: next => { value = structuredClone(next); writes++; } };
  return { store, writes: () => writes };
}
test('fleet compares shared UUIDs, reports offline/unconfigured peers and ignores unregistered alias', async () => {
  const f = fixture();
  let calls = 0;
  const report = await observeFleet({ store: f.store, inventory: async () => nodes,
    localObservation: async () => snap('cloud', [row('/root/shared','a','a'.repeat(40)), row('/root/same-name','x','c'.repeat(40), null)]),
    remote: async n => { calls++; assert.equal(n.hostname, 'mini'); return snap('mini', [row('/Users/shared','b','b'.repeat(40)), row('/Users/same-name','y','d'.repeat(40), null)]); } });
  assert.equal(calls, 1);
  assert.equal(report.ok, false);
  assert.deepEqual(report.coverage.map(n => n.status), ['observed','observed','offline','access-unavailable']);
  assert.equal(report.unregistered.length, 1);
  assert.deepEqual(report.issues.map(x => x.kind), ['revision-divergence','document-divergence']);
  assert.equal(f.store.read().nodes[1].snapshot.node, 'mini');
});
test('preserves last successful peer as stale when it fails or mismatches identity', async () => {
  const f = fixture();
  const args = { store: f.store, inventory: async () => nodes.slice(0,2), localObservation: async () => snap('cloud',[]) };
  await observeFleet({ ...args, remote: async () => snap('mini',[row('/m','x','a'.repeat(40))]) });
  const failed = await observeFleet({ ...args, remote: async () => snap('wrong-node',[]) });
  const peer = f.store.read().nodes[1];
  assert.equal(peer.status, 'failed');
  assert.equal(peer.snapshot, null);
  assert.equal(peer.staleSnapshot.node, 'mini');
  assert.equal(failed.coverage[1].repositories, null);
  assert.equal(failed.coverage[1].lastSuccessfulAt, '2026-12-17T10:00:00Z');
});
test('duplicate node identity and inventory failure preserve the previous fleet baseline', async () => {
  const f = fixture();
  const args = { store: f.store, inventory: async () => nodes.slice(0,1), localObservation: async () => snap('cloud',[]) };
  assert.equal((await observeFleet(args)).ok, true);
  const baseline = f.store.read();
  await assert.rejects(observeFleet({ ...args, inventory: async () => [nodes[0], nodes[0]] }), /unique/);
  await assert.rejects(observeFleet({ ...args, inventory: async () => { throw Error('inventory failed'); } }), /inventory failed/);
  assert.deepEqual(f.store.read(), baseline);
  assert.equal(f.writes(), 1);
});
test('unavailable repositories and duplicate shared identities are reported without false cross-node comparison', async () => {
  const f = fixture();
  const local = row('/one','a','a'.repeat(40));
  const second = row('/two','b','b'.repeat(40));
  const remote = { ...row('/remote','c','c'.repeat(40)), availability: 'unavailable', git: {state:'unavailable'} };
  const report = await observeFleet({ store: f.store, inventory: async () => nodes.slice(0,2),
    localObservation: async () => snap('cloud',[local, second]), remote: async () => snap('mini',[remote]) });
  assert.equal(report.coverage[1].status, 'partial');
  assert.deepEqual(report.issues.map(x => x.kind), ['repository-unavailable','git-unavailable','ambiguous-repository-identity']);
});
