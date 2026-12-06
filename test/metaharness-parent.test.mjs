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
  fixture.progress = { ok: true, job: { id, operation: 'orchestrate', finished: true },
    status: { state: 'cancelled', result: { cancelled: true, error: 'Historical host-capacity hold' } },
    hostAdmission: { id, status: 'cancelled' } };
  fixture.historical = { ...historical, result: { ok: false, queued: true, error: 'Historical host-capacity hold' } };
  assert.deepEqual(await client.inspect(id), { state: 'cancelled', reason: 'Metaharness cancelled the parent.' });

  fixture.progress = { ok: true, job: { id, operation: 'orchestrate', finished: false },
    status: { state: 'waiting', result: { queued: true, error: 'Current host-capacity hold' } },
    hostAdmission: { id, status: 'queued' } };
  assert.deepEqual(await client.inspect(id), { state: 'waiting', reason: 'Current host-capacity hold' });

  fixture.progress = { ok: true, job: { id, operation: 'orchestrate', finished: false },
    status: { state: 'cancelled', result: { cancelled: true, error: 'Cancellation is not terminal yet' } } };
  fixture.historical = { ...historical, result: { ok: false, queued: true, error: 'Historical live hold' } };
  assert.deepEqual(await client.inspect(id), { state: 'waiting', reason: 'Historical live hold' });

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
});
