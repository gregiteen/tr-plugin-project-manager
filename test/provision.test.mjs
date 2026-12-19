import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { provisionProject } from '../provision.mjs';

function fixture(t, plugin = true) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pm-provision-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  if (plugin) fs.writeFileSync(path.join(root, 'plugin.json'), JSON.stringify({ id: 'test-owner', name: 'Test Owner', description: 'Test capability' }));
  return root;
}
test('provisions five real starter documents, preserving the audit and release as pending', async t => {
  const root = fixture(t);
  assert.equal((await provisionProject({ projectRoot: root, dryRun: true })).ok, true);
  assert.equal(fs.existsSync(path.join(root, 'docs')), false);
  const result = await provisionProject({ projectRoot: root });
  assert.equal(result.ok, true);
  const suite = path.join(root, 'docs/projects/in-progress/TEST_OWNER');
  assert.equal(fs.readdirSync(suite).length, 5);
  const audit = path.join(suite, 'TEST_OWNER_AUDIT.md');
  assert.match(fs.readFileSync(audit, 'utf8'), /Audit Status\*\*: In progress/);
  assert.match(fs.readFileSync(path.join(suite, 'TEST_OWNER_PROJECT_TRACKER.md'), 'utf8'), /## Action Log/);
  fs.appendFileSync(audit, '\nPreserve this evidence.');
  assert.match((await provisionProject({ projectRoot: root })).summary, /Preserved/);
  assert.match(fs.readFileSync(audit, 'utf8'), /Preserve this evidence/);
});
test('never duplicates or silently repairs an incomplete existing suite', async t => {
  const root = fixture(t);
  const suite = path.join(root, 'docs/projects/in-progress/EXISTING');
  fs.mkdirSync(suite, { recursive: true });
  fs.writeFileSync(path.join(suite, 'AUDIT.md'), 'existing evidence');
  await assert.rejects(provisionProject({ projectRoot: root }), /incomplete/);
  assert.deepEqual(fs.readdirSync(path.dirname(suite)), ['EXISTING']);
  assert.equal(fs.readFileSync(path.join(suite, 'AUDIT.md'), 'utf8'), 'existing evidence');
});
test('does not create docs for a non-plugin or follow a symlink', async t => {
  const root = fixture(t, false);
  assert.match((await provisionProject({ projectRoot: root })).summary, /Not a plugin/);
  assert.equal(fs.existsSync(path.join(root, 'docs')), false);
  const other = fixture(t);
  fs.symlinkSync(root, path.join(other, 'docs'));
  await assert.rejects(provisionProject({ projectRoot: other }), /Unsafe project directory/);
  assert.deepEqual(fs.readdirSync(root), []);
});

test('one active suite is preserved despite incomplete archive; duplicate active suites require consolidation', async t => {
  const root = fixture(t);
  await provisionProject({ projectRoot: root });
  const projects = path.join(root, 'docs/projects');
  const historical = path.join(projects, 'archived/OLD');
  fs.mkdirSync(historical, { recursive: true });
  fs.writeFileSync(path.join(historical, 'AUDIT.md'), 'historical evidence');
  assert.match((await provisionProject({ projectRoot: root })).summary, /Preserved/);
  const other = path.join(projects, 'backlog/OTHER');
  fs.mkdirSync(other, { recursive: true });
  await assert.rejects(provisionProject({ projectRoot: root }), /Multiple active/);
  assert.deepEqual(fs.readdirSync(path.join(projects, 'in-progress')), ['TEST_OWNER']);
  assert.equal(fs.readFileSync(path.join(historical, 'AUDIT.md'), 'utf8'), 'historical evidence');
});
