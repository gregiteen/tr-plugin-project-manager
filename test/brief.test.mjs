import test from 'node:test';
import assert from 'node:assert/strict';
import { consolidationBrief, projectBrief } from '../coordinator.mjs';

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

test('consolidation brief analyzes, writes one master with a full task ledger, then archives without deleting', () => {
  const repo = { path: '/work/festech.live', projects: [] };
  const sources = [
    { name: 'LAUNCH', lane: 'in-progress', folder: '/work/festech.live/docs/projects/in-progress/LAUNCH',
      suite: { AUDIT: 'a.md' }, tasks: { total: 5, pending: 2 } },
    { name: 'REFRESH', lane: 'backlog', folder: '/work/festech.live/docs/projects/backlog/REFRESH',
      suite: {}, tasks: { total: 3, pending: 3 } },
  ];
  repo.projects = sources;
  const brief = consolidationBrief(repo, sources);
  assert.match(brief, /one master project named FESTECH_LIVE_MASTER/);
  assert.match(brief, /change no source code/);
  const analyze = brief.indexOf('Phase 1 — Analyze.');
  const master = brief.indexOf('Phase 2 — Write the master.');
  const archive = brief.indexOf('Phase 3 — Archive the originals.');
  assert.ok(analyze > 0 && master > analyze && archive > master);
  assert.match(brief, /how the projects intertwine/);
  assert.match(brief, /maps every open task of every source project exactly once/);
  assert.match(brief, /Keep every hold, approval gate and blocked item in force/);
  assert.match(brief, /work required from other repositories as named dependencies/);
  assert.match(brief, /docs\/projects\/archived\/<name>\/ and add an ARCHIVED\.md/);
  assert.match(brief, /Delete nothing/);
  assert.match(brief, /Do not archive a project whose tasks are not all mapped/);
  assert.match(brief, /- LAUNCH \(lane in-progress, 2 open of 5 tasks/);
  assert.match(brief, /- REFRESH \(lane backlog, 3 open of 3 tasks/);
});

test('consolidation reuses an existing master project name', () => {
  const sources = [
    { name: 'APP_MASTER', lane: 'in-progress', folder: '/x/APP_MASTER', tasks: {} },
    { name: 'EXTRA', lane: 'planned', folder: '/x/EXTRA', tasks: {} },
  ];
  const brief = consolidationBrief({ path: '/work/app', projects: sources }, sources);
  assert.match(brief, /one master project named APP_MASTER/);
  assert.match(brief, /extend the existing APP_MASTER project/);
});
