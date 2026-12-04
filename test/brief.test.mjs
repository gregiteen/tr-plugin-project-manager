import test from 'node:test';
import assert from 'node:assert/strict';
import { projectBrief } from '../coordinator.mjs';

const repository = { path: '/work/app' };
const project = {
  name: 'LAUNCH',
  suite: { AUDIT: 'a.md', PRD: 'p.md', ARCHITECTURE: 'r.md', DEVELOPMENT_PLAN: 'd.md', PROJECT_TRACKER: 't.md' },
  missing: [],
  tasks: { next: 'Ship it' },
};

test('brief orders analysis, then docs, then work, and gates work on both', () => {
  const brief = projectBrief(repository, project);
  const analyze = brief.indexOf('Phase 1 — Analyze the code and docs.');
  const docs = brief.indexOf('Phase 2 — Improve the docs.');
  const work = brief.indexOf('Phase 3 — Work.');
  assert.ok(analyze > 0 && docs > analyze && work > docs, 'phases appear in order');
  assert.match(brief, /Do not skip, merge or reorder them/);
  assert.match(brief, /Phase 3 may start only after phases 1 and 2 are complete/);
  assert.match(brief, /Read the owning source code[^\n]*every project document/);
  assert.match(brief, /Change no source code in this phase/);
  assert.match(brief, /Land this documentation change before any source change/);
  assert.match(brief, /If phase 1 or phase 2 cannot finish, stop and report the blocker\. Do not start phase 3\./);
  assert.match(brief, /evidence for each phase/);
  // The completion instruction must sit inside phase 3, never before the docs phase.
  assert.ok(brief.indexOf('Complete the documented work') > work);
});
