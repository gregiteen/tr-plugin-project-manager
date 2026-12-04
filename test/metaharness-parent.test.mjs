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
        activeSessions: () => ({ sessions: [] }),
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
  const fixture = { historical, calls: [] };
  globalThis.projectManagerParentFixture = fixture;

  for (const [progress, answer] of [
    [{ orchestration: { id, status: 'running' } }, { state: 'running' }],
    [{ orchestration: { id, status: 'completed' } }, { state: 'finished' }],
    [{ orchestration: { id, status: 'waiting', lastError: 'Current hold' } }, { state: 'needs-attention', reason: 'Current hold' }],
    [{ orchestration: { id, status: 'cancelled', lastError: 'Historical refusal' } }, { state: 'needs-attention', reason: 'Metaharness cancelled the parent.' }],
    [{ orchestration: { id, status: 'failed', lastError: 'Current failure' } }, { state: 'failed', reason: 'Current failure' }],
    [{ orchestration: { id: 'other-parent', status: 'completed' } }, { state: 'needs-attention', reason: 'First attempt' }],
  ]) {
    fixture.progress = { ok: true, ...progress };
    assert.deepEqual(await client.inspect(id), answer);
    assert.deepEqual(fixture.calls.at(-1), { subcommand: 'watch', args: [id, '--tail', '1', '--json'] });
  }
  fixture.progress = { ok: false, error: 'No recorded job events' };
  assert.deepEqual(await client.inspect(id), { state: 'needs-attention', reason: 'First attempt' });

  fixture.historical = { ...historical, result: { ok: true, executed: true } };
  const before = fixture.calls.length;
  assert.deepEqual(await client.inspect(id), { state: 'finished' });
  assert.equal(fixture.calls.length, before);
});
