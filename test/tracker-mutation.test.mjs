import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { mutateTracker } from '../tracker-mutation.mjs';

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pm-tracker-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = path.join(root, 'docs/projects/in-progress/TEST/TEST_PROJECT_TRACKER.md');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, '# Tracker\n- [ ] Task A\n- [ ] Task B\n## Action Log\n');
  return { root, target };
}

test('concurrent mutations preserve every entry and independent task tick', async t => {
  const { root, target } = fixture(t);
  const entries = Array.from({ length: 12 }, (_, i) => 'entry-' + i);
  await Promise.all(entries.map((entry, i) => mutateTracker(root, target, current => ({
    next: current.replace(i === 0 ? '[ ] Task A' : i === 1 ? '[ ] Task B' : /$^/, i === 0 ? '[x] Task A' : '[x] Task B') + entry + '\n',
    result: entry,
  }))));
  const final = fs.readFileSync(target, 'utf8');
  assert.match(final, /\[x\] Task A/);
  assert.match(final, /\[x\] Task B/);
  for (const entry of entries) assert.equal(final.split('\n').filter(line => line === entry).length, 1);
});

test('refuses writes outside active project tracker scope', async t => {
  const { root, target } = fixture(t);
  const outside = path.join(root, 'other.md');
  fs.writeFileSync(outside, 'original');
  await assert.rejects(mutateTracker(root, outside, () => ({ next: 'changed' })), /canonical active/);
  assert.equal(fs.readFileSync(outside, 'utf8'), 'original');
  fs.unlinkSync(target);
  await assert.rejects(mutateTracker(root, target, () => ({ next: 'changed' })), /disappeared/);
});
