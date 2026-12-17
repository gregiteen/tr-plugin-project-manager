import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { collectRepoTelemetry } from '../telemetry.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-telemetry-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('failed Git status is unknown, not clean or publishable', async t => {
  const root = fixture(t);
  fs.writeFileSync(path.join(root, '.git'), 'gitdir: missing\n');
  const report = await collectRepoTelemetry(root);
  assert.equal(report.isGit, true);
  assert.equal(report.statusAvailable, false);
  assert.equal(report.dirty, null);
  assert.equal(report.modified, null);
  assert.equal(report.unmerged, null);
  assert.equal(report.publishStatus.state, 'status-unavailable');
  assert.ok(report.statusError);
});

test('unmerged paths are distinct from ordinary modified paths', async t => {
  const root = fixture(t);
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  git('init', '-b', 'main');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.com');
  const file = path.join(root, 'conflict.txt');
  fs.writeFileSync(file, 'base\n');
  git('add', '.');
  git('commit', '-m', 'base');
  git('checkout', '-b', 'other');
  fs.writeFileSync(file, 'other\n');
  git('commit', '-am', 'other');
  git('checkout', 'main');
  fs.writeFileSync(file, 'main\n');
  git('commit', '-am', 'main');
  assert.throws(() => git('merge', 'other'));
  const report = await collectRepoTelemetry(root);
  assert.equal(report.statusAvailable, true);
  assert.equal(report.dirty, true);
  assert.equal(report.modified, 0);
  assert.equal(report.unmerged, 1);
  assert.equal(report.publishStatus.state, 'conflicted');
});
