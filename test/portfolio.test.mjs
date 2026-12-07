import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { discoverPortfolio } from '../portfolio.mjs';
import { initialState, mergeCampaign, portfolioReport, runPortfolio } from '../coordinator.mjs';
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

test('discoverPortfolio supports multi-repo allowlists with wildcards and excludeRepos', t => {
  const data = fixture(t);
  data.create('total-recall', 'CORE');
  data.create('gro-crm', 'GRO_LAUNCH');
  data.create('tr-plugin-project-manager', 'PM');
  data.create('tr-plugin-alerts', 'ALERTS');
  data.create('ultrachat-ai-powered', 'PAUSED');

  const curated = discoverPortfolio(data.registrations, {
    repos: ['total-recall', 'gro-crm', 'tr-plugin-*'],
    excludeRepos: ['tr-plugin-alerts'],
  });
  assert.deepEqual(curated.map(repo => repo.name), ['gro-crm', 'total-recall', 'tr-plugin-project-manager']);

  const withoutInactive = discoverPortfolio(data.registrations, {
    excludeRepos: ['ultrachat-ai-powered'],
  });
  assert.equal(withoutInactive.some(repo => repo.name === 'ultrachat-ai-powered'), false);
  assert.equal(withoutInactive.length, 4);
});

test('mergeCampaign never lets a single-repo run clobber or shrink a broader active campaign', () => {
  const unscoped = { scope: {}, startedAt: '2026-12-06T00:00:00Z' };
  const single = { scope: { repo: 'gro-crm', project: 'GRO_LAUNCH' }, startedAt: '2026-12-07T00:00:00Z' };
  assert.deepEqual(mergeCampaign(unscoped, single), unscoped);

  const excluded = { scope: { excludeRepos: ['ultrachat-ai-powered'] }, startedAt: '2026-12-06T00:00:00Z' };
  assert.deepEqual(mergeCampaign(excluded, single), excluded);

  const allowlist = { scope: { repos: ['total-recall', 'tr-plugin-*'] }, startedAt: '2026-12-06T00:00:00Z' };
  assert.deepEqual(mergeCampaign(allowlist, { scope: { repo: 'tr-plugin-alerts', project: 'A' }, startedAt: '2026-12-07T00:00:00Z' }), allowlist);
  assert.deepEqual(mergeCampaign(allowlist, single), {
    scope: { repos: ['total-recall', 'tr-plugin-*', 'gro-crm'] },
    startedAt: '2026-12-06T00:00:00Z',
  });

  assert.deepEqual(mergeCampaign(allowlist, single, { replace: true }), single);
});

test('non-retryable blocked observation settles immediately, surfaces operator-blocked, and releases the repo lock', async t => {
  const data = fixture(t);
  data.create('gro-crm', 'GRO_LAUNCH');
  const other = data.create('gro-crm', 'GRO_FOLLOWUP');
  const store = stateStore();
  const launch = data.discover()[0].projects.find(project => project.name === 'GRO_LAUNCH');
  store.write({
    ...initialState(),
    jobs: [{ id: 'mxcjwtgs-7ac6ded2', project: launch.id, revision: launch.revision, repo: path.dirname(path.dirname(path.dirname(launch.folder))), state: 'waiting', startedAt: '2026-12-06T00:00:00Z' }],
  });
  const starts = [];
  const result = await runPortfolio({
    discover: scope => discoverPortfolio(data.registrations, scope),
    store,
    singlePass: true,
    metaharness: {
      async inspect(id) {
        assert.equal(id, 'mxcjwtgs-7ac6ded2');
        return { state: 'blocked', code: 'operator-blocked', reason: 'Auth token invalid (canRetry=false)' };
      },
      async start(repo) {
        starts.push(repo.name);
        return 'followup-job';
      },
    },
  });
  const saved = store.read();
  assert.ok(saved.jobs[0].settledAt, 'dead-end waiting receipt must settle immediately');
  assert.equal(saved.jobs[0].state, 'blocked');
  assert.equal(saved.blockers[0].code, 'operator-blocked');
  assert.equal(saved.blockers[0].reason, 'Auth token invalid (canRetry=false)');
  assert.deepEqual(starts, ['gro-crm'], 'releasing the dead-end lock allows other ready work in the repo to advance');
  const rows = Object.fromEntries(result.repositories[0].projects.map(project => [project.name, project]));
  assert.equal(rows.GRO_LAUNCH.status, 'operator-blocked');
  assert.equal(rows.GRO_LAUNCH.statusLabel, 'Blocked (operator)');
  assert.equal(rows.GRO_FOLLOWUP.job.id, 'followup-job');
  assert.ok(other);
});

test('scoped dispatch still reconciles active jobs across all repos and preserves broader campaign on local completion', async t => {
  const data = fixture(t);
  const alpha = data.create('alpha', 'DONE_LOCAL');
  data.complete(alpha);
  const beta = data.create('beta', 'ACTIVE_REMOTE');
  const [{ projects: [betaProject] }] = discoverPortfolio(data.registrations, { repo: 'beta' });
  const store = stateStore();
  const broaderCampaign = { scope: { repos: ['alpha', 'beta'] }, startedAt: '2026-12-06T00:00:00Z' };
  store.write({
    ...initialState(),
    campaign: broaderCampaign,
    jobs: [{ id: 'beta-job', project: betaProject.id, revision: betaProject.revision, repo: path.join(data.root, 'beta'), state: 'running', startedAt: '2026-12-06T00:00:00Z' }],
  });
  const inspected = [];
  const starts = [];
  await runPortfolio({
    discover: scope => discoverPortfolio(data.registrations, scope),
    store,
    singlePass: true,
    scope: { repo: 'alpha', project: 'DONE_LOCAL' },
    campaign: { scope: { repo: 'alpha', project: 'DONE_LOCAL' }, startedAt: '2026-12-07T00:00:00Z' },
    metaharness: {
      async inspect(id) {
        inspected.push(id);
        data.complete(beta);
        return { state: 'finished' };
      },
      async start(repo) {
        starts.push(repo.name);
        return 'unexpected';
      },
    },
  });
  assert.deepEqual(inspected, ['beta-job'], 'active jobs in out-of-scope repos must still be reconciled');
  assert.deepEqual(starts, [], 'scoped dispatch must not start out-of-scope repos');
  assert.ok(store.read().jobs[0].settledAt);
  // Both alpha and beta are now complete, so campaign clears cleanly; test when beta is still open:
  const data2 = fixture(t);
  const a2 = data2.create('alpha', 'DONE_LOCAL');
  data2.complete(a2);
  data2.create('beta', 'STILL_OPEN');
  const store2 = stateStore();
  store2.write({ ...initialState(), campaign: broaderCampaign });
  await runPortfolio({
    discover: scope => discoverPortfolio(data2.registrations, scope),
    store: store2,
    singlePass: true,
    scope: { repo: 'alpha', project: 'DONE_LOCAL' },
    campaign: { scope: { repo: 'alpha', project: 'DONE_LOCAL' }, startedAt: '2026-12-07T00:00:00Z' },
    metaharness: { async start() { return 'unexpected'; } },
  });
  assert.deepEqual(store2.read().campaign, broaderCampaign, 'completing a narrower single-repo run must not clear a broader active campaign');
});
