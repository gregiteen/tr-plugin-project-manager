import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyProject } from '../verify.mjs';

const scope = { repo: 'owner', project: 'CAPACITY', node: 'macmini' };
const discover = () => [{ path: '/owner', projects: [{ missing: [] }] }];

function runner({ local = true, exitCode = 0, stale = false } = {}) {
  const calls = [];
  const plugin = { valid: true };
  const receipt = { runId: 'test-receipt', tier: 'fast', host: 'test-host', exitCode,
    startedAt: new Date(Date.now() + 1000).toISOString() };
  const core = async name => ({
    'plugin-loader': { getPlugin: () => plugin },
    'plugin-runtime': { loadPluginModule: () => ({ findMeshNode: () => ({ self: local, hostname: scope.node }) }) },
    'plugin-runner': { runPluginCommand: async (owner, command) => {
      assert.equal(owner, plugin);
      assert.equal(command.cwd, '/owner');
      assert.equal(command.timeoutMs, command.subcommand === 'run' ? 480000 : 30000);
      calls.push(command.subcommand);
      const payload = command.subcommand === 'run' ? { ok: exitCode === 0 }
        : { runs: calls.length > 1 || stale ? [receipt] : [] };
      return { stdout: JSON.stringify(payload), exitCode: command.subcommand === 'run' ? exitCode : 0 };
    } },
  })[name];
  return { core, host: () => 'test-host', calls, receipt };
}

test('coordinates a registered fast check and joins its new Code Quality receipt', async () => {
  const fixture = runner();
  const result = await verifyProject(discover, scope, fixture);
  assert.deepEqual(fixture.calls, ['report', 'run', 'report']);
  assert.equal(result.ok, true);
  assert.equal(result.node, 'macmini');
  assert.deepEqual(result.receipt, fixture.receipt);
});

test('returns failed gate evidence, refuses stale receipts and checks node and scope before running', async () => {
  const failure = await verifyProject(discover, scope, runner({ exitCode: 2 }));
  assert.equal(failure.exitCode, 2);
  assert.equal(failure.ok, false);
  assert.equal(failure.receipt.exitCode, 2);
  const stale = await verifyProject(discover, scope, runner({ stale: true }));
  assert.equal(stale.ok, false);
  assert.equal(stale.receipt, null);
  const remote = runner({ local: false });
  await assert.rejects(verifyProject(discover, scope, remote), /sanctioned node/);
  assert.deepEqual(remote.calls, []);
  await assert.rejects(verifyProject(() => [], scope, remote), /one complete registered project/);
});
