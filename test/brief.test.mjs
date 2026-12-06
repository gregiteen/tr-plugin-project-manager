import test from 'node:test';
import assert from 'node:assert/strict';
import { consolidationBrief, projectBrief } from '../coordinator.mjs';

const source = { path: '/work/app', base: 'source-base' };
const checkout = { path: '/work/app/docs/projects', base: 'docs-base' };
const assignment = { source, checkout, docs: checkout, split: true, brain: '/work/app/.agent/skills/total-recall',
  projectId: 'project-id', readOnly: [{ path: source.path, commit: source.base }] };
const project = {
  name: 'LAUNCH',
  suite: { AUDIT: 'in-progress/LAUNCH/AUDIT.md', PROJECT_TRACKER: 'in-progress/LAUNCH/PROJECT_TRACKER.md' },
  missing: [],
  tasks: { next: 'Ship it' },
};

test('the docs and source briefs describe different jobs linked by the verified docs commit', () => {
  const docs = projectBrief(source, project, { ...assignment, stage: 'docs' });
  const analyze = docs.indexOf('Phase 1 — Analyze the code and docs.');
  const improve = docs.indexOf('Phase 2 — Improve the docs.');
  assert.ok(analyze > 0 && improve > analyze);
  assert.match(docs, /docs\/projects at Git base docs-base/);
  assert.match(docs, /project ID project-id/);
  assert.match(docs, /registered project brain \/work\/app\/\.agent\/skills\/total-recall/);
  assert.match(docs, /source code, configuration and tests at source-base as read-only evidence/);
  assert.match(docs, /Do not start source work/);
  assert.doesNotMatch(docs, /Phase 3/);
  const work = projectBrief(source, project, { ...assignment, checkout: source, stage: 'source',
    docsLanding: { commit: 'landed-plan', remote: 'private-origin', branch: 'main' } });
  assert.match(work, /already landed: landed-plan on private-origin \(main\)/);
  assert.match(work, /Phase 3 — Work/);
  assert.doesNotMatch(work, /Phase [12]/);
});

test('consolidation brief analyzes, writes the full task ledger, then archives with owner-relative paths', () => {
  const sources = [
    { name: 'FESTECH_LIVE_MASTER', lane: 'in-progress', folder: 'in-progress/FESTECH_LIVE_MASTER',
      suite: { AUDIT: 'in-progress/FESTECH_LIVE_MASTER/AUDIT.md' }, tasks: { total: 5, pending: 2 } },
    { name: 'REFRESH', lane: 'backlog', folder: 'backlog/REFRESH', suite: {}, tasks: { total: 3, pending: 3 } },
  ];
  const brief = consolidationBrief(source, sources, { ...assignment, stage: 'consolidate',
    master: 'FESTECH_LIVE_MASTER', masterPath: 'in-progress/FESTECH_LIVE_MASTER', archives: ['archived/REFRESH'] });
  assert.match(brief, /one master project named FESTECH_LIVE_MASTER/);
  assert.match(brief, /extend the existing FESTECH_LIVE_MASTER project/);
  assert.match(brief, /change no source code/);
  const analyze = brief.indexOf('Phase 1 — Analyze.');
  const master = brief.indexOf('Phase 2 — Write the master.');
  const archive = brief.indexOf('Phase 3 — Archive the originals.');
  assert.ok(analyze > 0 && master > analyze && archive > master);
  assert.match(brief, /how the projects intertwine/);
  assert.match(brief, /maps every open task of every source project exactly once/);
  assert.match(brief, /Keep every hold, approval gate and blocked item in force/);
  assert.match(brief, /work required from other repositories as named dependencies/);
  assert.match(brief, /Create in-progress\/FESTECH_LIVE_MASTER\//);
  assert.match(brief, /owner-relative archive \(archived\/REFRESH\) and add an ARCHIVED\.md/);
  assert.match(brief, /Delete nothing/);
  assert.match(brief, /Do not archive a project whose tasks are not all mapped/);
  assert.match(brief, /\(lane in-progress, 2 open of 5 tasks/);
});
