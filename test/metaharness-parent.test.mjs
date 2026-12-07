import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

test('Project Manager follows the durable original parent after the historical attempt was queued', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'project-manager-host-'));
  const core = path.join(root, 'src/core');
  const priorRoot = process.env.TR_PACKAGE_ROOT;
  const id = 'original-parent';
  fs.mkdirSync(core, { recursive: true });
  fs.writeFileSync(path.join(core, 'plugin-loader.mjs'), 'export const getPlugin = () => ({ valid: true });');
  fs.writeFileSync(path.join(core, 'plugin-state.mjs'), `
    export const pluginExecutionEnabled = () => globalThis.projectManagerParentFixture.enabled;
  `);
  fs.writeFileSync(path.join(core, 'plugin-runner.mjs'), `
    export function runPluginCommand(_owner, { subcommand, args }) {
      globalThis.projectManagerParentFixture.calls.push({ subcommand, args });
      return { ok: true, stdout: JSON.stringify(globalThis.projectManagerParentFixture.progress) };
    }
  `);
  fs.writeFileSync(path.join(core, 'plugin-runtime.mjs'), `
    export function loadPluginModule() {
      return {
        exactJob: () => globalThis.projectManagerParentFixture.historical,
      };
    }
  `);
  process.env.TR_PACKAGE_ROOT = root;
  t.after(() => {
    if (priorRoot === undefined) delete process.env.TR_PACKAGE_ROOT;
    else process.env.TR_PACKAGE_ROOT = priorRoot;
    delete globalThis.projectManagerParentFixture;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const { metaharnessClient } = await import('../metaharness.mjs');
  const client = metaharnessClient(root);
  const historical = { record: { operation: 'orchestrate' }, result: { ok: false, queued: true, error: 'First attempt' } };
  const fixture = { historical, calls: [], enabled: false };
  globalThis.projectManagerParentFixture = fixture;
  assert.equal(client.availability().state, 'disabled');
  fixture.enabled = true;
  assert.equal(client.availability().state, 'enabled');

  for (const [progress, answer] of [
    [{ orchestration: { id, status: 'running' } }, { state: 'running' }],
    [{ orchestration: { id, status: 'completed' } }, { state: 'finished' }],
    [{ orchestration: { id, status: 'waiting', lastError: 'Current quota hold' } }, { state: 'waiting', reason: 'Current quota hold' }],
    [{ orchestration: { id, status: 'waiting', needsReview: true } }, { state: 'waiting', reason: 'Metaharness is waiting for review.' }],
    [{ orchestration: { id, status: 'cancelled', lastError: 'Historical refusal' } }, { state: 'cancelled', reason: 'Metaharness cancelled the parent.' }],
    [{ orchestration: { id, status: 'failed', lastError: 'Current failure' } }, { state: 'failed', reason: 'Current failure' }],
    [{ orchestration: { id: 'other-parent', status: 'completed' } }, { state: 'waiting', reason: 'Metaharness did not confirm the exact parent receipt.' }],
  ]) {
    fixture.progress = { ok: true, job: { id, operation: 'orchestrate' }, ...progress };
    assert.deepEqual(await client.inspect(id), answer);
    assert.deepEqual(fixture.calls.at(-1), { subcommand: 'watch', args: [id, '--tail', '1', '--json'] });
  }
  fixture.progress = { ok: false, error: 'No recorded job events' };
  await assert.rejects(client.inspect(id), /No recorded job events/);

  fixture.progress = { ok: true, job: { id, operation: 'orchestrate' }, status: { state: 'failed' } };
  fixture.historical = { ...historical, result: null };
  assert.deepEqual(await client.inspect(id), { state: 'waiting', reason: 'Metaharness has no confirmed terminal result for the original parent.' });
  for (const flag of ['queued', 'recoverable', 'needsReview', 'needsLanding']) {
    fixture.historical = { ...historical, result: { ok: false, [flag]: true, error: flag } };
    assert.deepEqual(await client.inspect(id), { state: 'waiting', reason: flag });
  }
  fixture.historical = { ...historical, result: { ok: true, executed: true } };
  assert.deepEqual(await client.inspect(id), { state: 'finished' });

  fixture.progress = { ok: true, job: { id, operation: 'orchestrate' }, orchestration: { id, status: 'waiting', failureKind: 'quota', lastError: 'Quota reached' } };
  assert.deepEqual(await client.inspect(id), { state: 'waiting', reason: 'Quota reached', failureKind: 'quota' });

  fixture.progress = { ok: true, background: true, job: 'bg-job-1' };
  const started = await client.start({ path: root }, 'Do work', 'Project Manager title');
  assert.deepEqual(started, { id: 'bg-job-1', state: 'running', priority: 'background' });
  const startCall = fixture.calls.at(-1);
  assert.equal(startCall.subcommand, 'orchestrate');
  assert.ok(startCall.args.includes('--priority'));
  assert.equal(startCall.args[startCall.args.indexOf('--priority') + 1], 'background');

  fixture.progress = { ok: false, held: true, job: 'bg-job-2', failureKind: 'host-capacity', error: 'Node under load' };
  assert.deepEqual(await client.start({ path: root }, 'Do work', 'Project Manager title'), {
    id: 'bg-job-2', state: 'waiting', held: true, priority: 'background', failureKind: 'host-capacity', reason: 'Node under load',
  });

  fixture.progress = { ok: false, launchPrevented: true, failureKind: 'host-capacity', error: 'Capacity refused before launch' };
  assert.deepEqual(await client.start({ path: root }, 'Do work', 'Project Manager title'), {
    id: null, state: 'refused', launchPrevented: true, priority: 'background', failureKind: 'host-capacity', reason: 'Capacity refused before launch',
  });

  fixture.progress = { ok: false, error: 'Transport interrupted' };
  await assert.rejects(client.start({ path: root }, 'Do work', 'Project Manager title'), /Transport interrupted/);
});
