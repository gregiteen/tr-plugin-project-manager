import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverPortfolio } from '../portfolio.mjs';
import { initialState, runPortfolio } from '../coordinator.mjs';
import { PluginStateStore } from 'total-recall-brain/src/core/plugin-state-store.mjs';

const verification = [
  '## Final phase — Verification',
  '- [x] Run acceptance checks',
  '## Action Log',
  '| Timestamp | Agent | Action | Result | Evidence |',
  '| --- | --- | --- | --- | --- |',
  '| 2026-12-03 | Agent | Ran checks | Tests passed | Gate receipt |',
].join('\n');

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'project-manager-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const registrations = [];
  const create = (repo, name, lane = 'in-progress', tracker = '- [/] Finish the work') => {
    const repoPath = path.join(root, repo);
    if (!registrations.some(row => row.path === repoPath)) registrations.push({ name: repo, path: repoPath, enabled: true });
    const project = path.join(repoPath, 'docs/projects', lane, name);
    mkdirSync(project, { recursive: true });
    for (const [kind, content] of Object.entries({
      AUDIT: '**Audit Status**: Complete', PRD: 'Scoped work', ARCHITECTURE: 'Design',
      DEVELOPMENT_PLAN: 'Implementation', PROJECT_TRACKER: tracker,
    })) writeFileSync(path.join(project, `${name}_${kind}.md`), content);
    return project;
  };
  const complete = (project) => {
    const name = path.basename(project);
    writeFileSync(path.join(project, `${name}_PROJECT_TRACKER.md`), `- [x] Finish the work\n${verification}`);
    const destination = path.resolve(project, '../../completed', name);
    mkdirSync(path.dirname(destination), { recursive: true });
    renameSync(project, destination);
  };
  return { root, registrations, create, complete, discover: () => discoverPortfolio(registrations) };
}

function stateStore() {
  let saved = initialState();
  return { read: () => structuredClone(saved), write: state => { saved = structuredClone(state); } };
}

test('reads real project suites, ignores fenced examples and preserves completed projects', (t) => {
  const data = fixture(t);
  data.create('app', 'ACTIVE', 'in-progress', ['## Work', '- [/] Real task', '```md', '- [ ] Example task', '```'].join('\n'));
  data.create('app', 'COMPLETE', 'completed', verification);
  data.create('app', 'UNCERTAIN', 'completed', verification.replace('Tests passed', 'Tests failed'));
  data.create('app', 'HELD', 'blocked');
  data.create('app', 'ARCHIVED', 'archived');
  const linked = path.join(data.root, 'app/docs/projects/in-progress/LINKED');
  symlinkSync(path.join(data.root, 'app/docs/projects/blocked/HELD'), linked);
  const [repo] = data.discover();
  const projects = Object.fromEntries(repo.projects.map(project => [project.name, project]));
  assert.deepEqual(projects.ACTIVE.tasks, { total: 1, done: 0, pending: 1, next: 'Real task' });
  assert.equal(projects.COMPLETE.state, 'complete');
  assert.equal(projects.UNCERTAIN.state, 'blocked');
  assert.equal(projects.HELD.state, 'blocked');
  assert.equal(projects.LINKED.state, 'blocked');
  assert.equal(projects.ARCHIVED, undefined);
});

test('resumes an existing job and keeps dispatching through partial and cross-repo progress', async (t) => {
  const data = fixture(t);
  const a = data.create('alpha', 'FIRST');
  const b = data.create('beta', 'SECOND');
  const statePath = path.join(data.root, 'state', 'portfolio');
  const store = new PluginStateStore(statePath, 'project-manager');
  const starts = [];
  const options = { discover: data.discover, store, metaharness: {
    async start(repo, brief) {
      assert.match(brief, /PROJECT_TRACKER\.md/);
      starts.push(repo.name);
      return `job-${starts.length}`;
    },
    async inspect(id) {
      if (id === 'job-1') writeFileSync(path.join(a, 'FIRST_PROJECT_TRACKER.md'), '- [x] Initial work\n- [ ] Follow-up');
      if (id === 'job-2') data.complete(a);
      if (id === 'job-3') data.complete(b);
      return { state: 'finished' };
    },
  } };
  await runPortfolio({ ...options, singlePass: true });
  assert.deepEqual(starts, ['alpha']);
  assert.equal(store.read().jobs[0].id, 'job-1');
  const result = await runPortfolio({ ...options, store: new PluginStateStore(statePath, 'project-manager') });
  assert.deepEqual(starts, ['alpha', 'alpha', 'beta']);
  assert.equal(result.complete, true);
  assert.equal(result.totals.complete, 2);
});

test('holds duplicate dispatch while an approval is pending and advances other repositories', async (t) => {
  const data = fixture(t);
  data.create('alpha', 'WAITING');
  const b = data.create('beta', 'SECOND');
  const starts = [];
  const store = stateStore();
  const result = await runPortfolio({ discover: data.discover, store, metaharness: {
    async start(repo) { starts.push(repo.name); return repo.name; },
    async inspect(id) {
      if (id === 'alpha') return { state: 'waiting', reason: 'Approval required' };
      data.complete(b);
      return { state: 'finished' };
    },
  } });
  assert.deepEqual(starts, ['alpha', 'beta']);
  assert.equal(result.complete, false);
  assert.equal(result.totals.complete, 1);
  assert.equal(result.repositories[0].projects[0].reason, 'Approval required');
});

test('a successful agent exit without tracker evidence remains unresolved', async (t) => {
  const data = fixture(t);
  data.create('alpha', 'UNCHANGED');
  const store = stateStore();
  let count = 0;
  const result = await runPortfolio({ discover: data.discover, store, metaharness: {
    async start() { return `job-${++count}`; },
    async inspect() { return { state: 'finished' }; },
  } });
  assert.equal(count, 3);
  assert.equal(result.totals.blocked, 1);
  assert.equal(result.complete, false);
});

test('recovers a dispatch by the recorded title when the acknowledgement is lost', async (t) => {
  const data = fixture(t);
  const project = data.create('alpha', 'RECOVER');
  const store = stateStore();
  let title;
  const result = await runPortfolio({ discover: data.discover, store, metaharness: {
    async start(_repo, _brief, offered) { assert.equal(title, undefined); title = offered; throw new Error('Disconnected'); },
    async find(recorded) { return recorded === title ? 'recovered' : null; },
    async inspect(id) { assert.equal(id, 'recovered'); data.complete(project); return { state: 'finished' }; },
  } });
  assert.equal(result.complete, true);
  assert.equal(store.read().jobs[0].id, 'recovered');
});

test('a refused SSSS claim never submits or persists the uncommitted attempt during cleanup', async t => {
  const data = fixture(t);
  data.create('alpha', 'CARD');
  const native = new PluginStateStore(path.join(data.root, 'state', 'portfolio'), 'project-manager');
  const store = {
    read: initial => native.read(initial),
    write: state => {
      if (state.jobs.length) throw new Error('Claim write refused');
      native.write(state);
    },
  };
  let starts = 0;
  await assert.rejects(runPortfolio({ discover: data.discover, store, singlePass: true, metaharness: {
    async start() { starts++; },
  } }), /Claim write refused/);
  assert.equal(starts, 0);
  assert.deepEqual(native.read(), initialState());
});
