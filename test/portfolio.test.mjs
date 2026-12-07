import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverPortfolio } from '../portfolio.mjs';
import { EVENT_SCHEMA, classifyFailureOwnership, incidentIdentity, initialState, portfolioReport, runPortfolio } from '../coordinator.mjs';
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
  assert.equal(projects.UNCERTAIN.issue, 'needs-verification');
  assert.equal(projects.HELD.state, 'blocked');
  assert.equal(projects.HELD.issue, 'on-hold');
  assert.equal(projects.LINKED.state, 'blocked');
  assert.equal(projects.LINKED.issue, 'invalid-folder');
  assert.equal(projects.ARCHIVED, undefined);
});

test('display separates completed projects, waiting jobs, cancellations and missing evidence', t => {
  const data = fixture(t);
  data.create('app', 'DONE', 'completed', verification);
  data.create('app', 'UNCERTAIN', 'completed', verification.replace('Tests passed', 'Tests failed'));
  data.create('app', 'OPEN');
  data.create('app', 'CANCELED');
  const repositories = data.discover();
  const [source] = repositories;
  const project = name => source.projects.find(item => item.name === name);
  const state = { ...initialState(), jobs: [
    { project: project('DONE').id, id: 'old', state: 'waiting' },
    { project: project('OPEN').id, id: 'open', state: 'running' },
    { project: project('CANCELED').id, id: 'canceled', state: 'cancelled', settledAt: '2026-12-05' },
  ], blockers: [{ project: project('CANCELED').id, revision: project('CANCELED').revision, reason: 'Metaharness cancelled the parent.' }] };
  const report = portfolioReport(repositories, state, { execution: { state: 'disabled' } });
  const rows = Object.fromEntries(report.repositories[0].projects.map(item => [item.name, item]));
  assert.equal(report.totals.running, 2, 'existing routing counts remain compatible');
  assert.equal(rows.DONE.status, 'complete');
  assert.equal(rows.DONE.job.state, 'waiting');
  assert.equal(rows.OPEN.status, 'waiting');
  assert.equal(rows.OPEN.job.state, 'running', 'the original observation is preserved');
  assert.equal(rows.UNCERTAIN.status, 'needs-verification');
  assert.equal(rows.CANCELED.status, 'canceled');
  assert.equal(report.statusCounts.reduce((sum, row) => sum + row.count, 0), 4);
  assert.equal(report.statusCounts.find(row => row.status === 'running').count, 0);
  assert.deepEqual(report.jobCounts, { running: 0, waiting: 2, dispatching: 0 });
});

test('a disabled execution dependency leaves unresolved jobs and campaign state intact', async t => {
  const data = fixture(t);
  data.create('app', 'WORK');
  const [{ projects: [project] }] = data.discover();
  const store = stateStore();
  const execution = { state: 'disabled', reason: 'Paused for maintenance' };
  const campaign = { scope: { repo: 'app' }, startedAt: '2026-12-05' };
  const initial = { ...initialState(), campaign,
    jobs: [{ project: project.id, revision: project.revision, state: 'running', id: 'existing' }] };
  store.write(initial);
  const options = { discover: data.discover, store, metaharness: {
    availability: () => execution,
    async inspect() { assert.fail('receipt reads are unavailable'); },
    async start() { assert.fail('dispatch is unavailable'); },
  } };
  assert.deepEqual(await runPortfolio({ ...options, singlePass: true, reconcileCampaign: true }), { idle: true, campaign, execution });
  assert.equal((await runPortfolio({ ...options, singlePass: true, retryBlocked: true })).execution, execution);
  assert.deepEqual(store.read(), initial);
});

test('resumes an existing job and keeps dispatching through partial and cross-repo progress', async (t) => {
  const data = fixture(t);
  const a = data.create('alpha', 'FIRST');
  const b = data.create('beta', 'SECOND');
  const statePath = path.join(data.root, 'state', 'portfolio');
  const store = new PluginStateStore(statePath, 'project-manager');
  const starts = [];
  const runs = new Map();
  const options = { discover: data.discover, store, metaharness: {
    async start(repo, brief) {
      assert.match(brief, /PROJECT_TRACKER\.md/);
      starts.push(repo.name);
      const id = `job-${starts.length}`;
      runs.set(id, `${repo.name}-${starts.filter(name => name === repo.name).length}`);
      return id;
    },
    async inspect(id) {
      const run = runs.get(id);
      if (run === 'alpha-1') writeFileSync(path.join(a, 'FIRST_PROJECT_TRACKER.md'), '- [x] Initial work\n- [ ] Follow-up');
      if (run === 'alpha-2') data.complete(a);
      if (run === 'beta-1') data.complete(b);
      return { state: 'finished' };
    },
  } };
  await runPortfolio({ ...options, singlePass: true });
  assert.deepEqual(starts, ['alpha', 'beta'], 'every eligible repository starts in one pass');
  assert.equal(store.read().jobs[0].id, 'job-1');
  const result = await runPortfolio({ ...options, store: new PluginStateStore(statePath, 'project-manager') });
  assert.deepEqual(starts, ['alpha', 'beta', 'alpha']);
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

test('consolidates a multi-project repository into one master, then works the master directly', async (t) => {
  const data = fixture(t);
  const first = data.create('alpha', 'FIRST');
  const second = data.create('alpha', 'SECOND', 'backlog');
  data.create('beta', 'SOLO');
  const store = stateStore();
  const briefs = [];
  const runs = new Map();
  const result = await runPortfolio({ discover: data.discover, store, metaharness: {
    async start(repo, brief) {
      briefs.push({ repo: repo.name, brief });
      const id = `job-${briefs.length}`;
      runs.set(id, { repo: repo.name, brief });
      return id;
    },
    async inspect(id) {
      const { repo, brief } = runs.get(id);
      if (brief.includes('consolidation assignment')) {
        // The consolidation archives both sources and leaves one open master.
        for (const source of [first, second]) {
          const target = path.resolve(source, '../../archived', path.basename(source));
          mkdirSync(path.dirname(target), { recursive: true });
          renameSync(source, target);
        }
        data.create('alpha', 'ALPHA_MASTER');
      } else if (repo === 'alpha') {
        data.complete(path.join(data.root, 'alpha/docs/projects/in-progress/ALPHA_MASTER'));
      } else {
        data.complete(path.join(data.root, 'beta/docs/projects/in-progress/SOLO'));
      }
      return { state: 'finished' };
    },
  } });
  assert.deepEqual(briefs.map(item => item.repo), ['alpha', 'beta', 'alpha']);
  const [consolidation, solo, master] = briefs.map(item => item.brief);
  assert.match(consolidation, /consolidation assignment/);
  assert.match(consolidation, /- FIRST \(lane in-progress/);
  assert.match(consolidation, /- SECOND \(lane backlog/);
  assert.match(consolidation, /one master project named ALPHA_MASTER/);
  assert.match(solo, /Project Manager assignment for SOLO/);
  assert.match(master, /Project Manager assignment for ALPHA_MASTER/);
  assert.equal(store.read().jobs[0].kind, 'consolidate');
  assert.deepEqual(store.read().jobs[0].sources, ['FIRST', 'SECOND']);
  assert.equal(result.complete, true);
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

test('excludes Metaharness-owned repositories fail-closed as direct-only while keeping completed projects complete', async t => {
  const data = fixture(t);
  data.create('tr-plugin-meta-harness', 'ACTIVE');
  data.create('tr-plugin-meta-harness', 'DONE', 'completed', verification);
  writeFileSync(path.join(data.root, 'tr-plugin-meta-harness', 'plugin.json'), JSON.stringify({ id: 'meta-harness' }));
  data.create('meta-harness', 'CORE_WORK');
  writeFileSync(path.join(data.root, 'meta-harness', 'package.json'), JSON.stringify({ name: 'meta-harness' }));
  data.create('other-app', 'SHIP');

  const store = stateStore();
  const dispatched = [];
  const result = await runPortfolio({ discover: data.discover, store, singlePass: true, metaharness: {
    async start(repo) { dispatched.push(repo.name); return 'job-1'; },
    async inspect() { return { state: 'running' }; },
  } });
  assert.deepEqual(dispatched, ['other-app']);
  const mhPlugin = result.repositories.find(repo => repo.name === 'tr-plugin-meta-harness');
  const activeProject = mhPlugin.projects.find(project => project.name === 'ACTIVE');
  const doneProject = mhPlugin.projects.find(project => project.name === 'DONE');
  assert.equal(activeProject.status, 'direct-only');
  assert.equal(activeProject.failureOwner, 'operator');
  assert.ok(activeProject.incidentId.startsWith('pm:'));
  assert.equal(doneProject.status, 'complete');
  assert.equal(doneProject.failureOwner, undefined);
  assert.equal(result.failureOwnership.operator, 2);
});

test('settles confirmed pre-launch admission refusals without stranding claims and writes native SSSS event envelopes', async t => {
  const data = fixture(t);
  const project = data.create('alpha', 'ADMIT');
  const stateDir = path.join(data.root, 'state');
  const store = new PluginStateStore(path.join(stateDir, 'portfolio'), 'project-manager');
  const eventStore = new PluginStateStore(path.join(stateDir, 'events'), 'project-manager');
  let calls = 0;
  const first = await runPortfolio({ discover: data.discover, store, eventStore, singlePass: true, node: 'mini.local', metaharness: {
    async start() {
      calls++;
      return { id: null, state: 'refused', launchPrevented: true, priority: 'background', failureKind: 'host-capacity', reason: 'Node saturated' };
    },
    async inspect() { assert.fail('refused launch should not be watched'); },
  } });
  assert.equal(calls, 1);
  assert.equal(first.totals.running, 0);
  const afterRefusal = store.read(initialState());
  assert.equal(afterRefusal.jobs[0].state, 'refused');
  assert.ok(afterRefusal.jobs[0].settledAt);
  assert.equal(afterRefusal.jobs[0].failureOwner, 'metaharness');
  assert.equal(afterRefusal.blockers.length, 0);

  const second = await runPortfolio({ discover: data.discover, store, eventStore, node: 'mini.local', metaharness: {
    async start() { calls++; return { id: 'job-2', state: 'running', priority: 'background' }; },
    async inspect(id) { assert.equal(id, 'job-2'); data.complete(project); return { state: 'finished' }; },
  } });
  assert.equal(calls, 2);
  assert.equal(second.complete, true);
  const events = eventStore.read([]);
  assert.deepEqual(events.map(event => event.kind), ['claim.committed', 'job.refused', 'claim.committed', 'job.admitted', 'job.settled']);
  assert.ok(events.every(event => event.schema === EVENT_SCHEMA && event.plugin === 'project-manager' && event.node === 'mini.local'));
});

test('classifies failure ownership deterministically and fails closed when SSSS event ledger append fails', async t => {
  assert.equal(classifyFailureOwnership({ state: 'waiting', failureKind: 'quota' }), 'metaharness');
  assert.equal(classifyFailureOwnership({ state: 'waiting', failureKind: 'host-capacity' }), 'metaharness');
  assert.equal(classifyFailureOwnership({ state: 'cancelled' }), 'operator');
  assert.equal(classifyFailureOwnership({ state: 'waiting', reason: 'Metaharness is waiting for review.' }), 'operator');
  assert.equal(classifyFailureOwnership({ state: 'failed', failureKind: 'gate' }), 'project');
  assert.equal(classifyFailureOwnership({ state: 'complete' }), null);
  assert.equal(incidentIdentity('["a","B"]', 'abcdef123456', 'gate'), incidentIdentity('["a","B"]', 'abcdef123456', 'gate'));

  const data = fixture(t);
  data.create('alpha', 'FAIL_CLOSED');
  const store = stateStore();
  const brokenEvents = { append() { throw new Error('SSSS event ledger unwritable'); } };
  await assert.rejects(runPortfolio({ discover: data.discover, store, eventStore: brokenEvents, singlePass: true, metaharness: {
    async start() { return 'job-1'; },
  } }), /SSSS event ledger unwritable/);
});
