import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { closureChecklist, closureStates, deployCheck, docsCheck } from '../closure.mjs';
import { deploymentDecision, discoverPortfolio } from '../portfolio.mjs';
import { initialState, runPortfolio } from '../coordinator.mjs';

const verification = [
  '## Final phase — Verification',
  '- [x] Run acceptance checks',
  '## Action Log',
  '| Timestamp | Agent | Action | Result | Evidence |',
  '| --- | --- | --- | --- | --- |',
  '| 2026-12-03 | Agent | Ran checks | Tests passed | Gate receipt |',
].join('\n');

const landed = {
  ok: true,
  executed: true,
  gate: { passed: true, tier: 'full' },
  review: { review: { verdict: 'APPROVE' } },
  landing: { verified: true, commit: 'a'.repeat(40) },
};

const closedProject = {
  name: 'DONE', lane: 'completed', state: 'complete', issue: null, missing: [], revision: 'tracker-2',
  evidence: true, deployment: { decision: 'none' }, tasks: { total: 2, done: 2, pending: 0, next: null },
};
const claimed = { documentRevision: 'tracker-1', startedAt: '2026-12-07T00:00:00Z' };
const evaluate = (overrides = {}) => closureChecklist({
  project: closedProject, observed: { state: 'finished', evidence: landed }, attempt: claimed, now: 0, ...overrides,
});

test('closure completes only when every item holds', () => {
  const closure = evaluate();
  assert.equal(closure.state, closureStates.complete);
  assert.equal(closure.terminal, true);
  assert.equal(closure.reason, null);
  assert.deepEqual(closure.checks.map(item => item.id), ['orchestrator', 'gate', 'landing', 'docs', 'deploy']);
  assert.ok(closure.checks.every(item => item.ok), 'every checklist item is satisfied');
});

test('cannot complete early: every partial submission reports its specific open item', () => {
  const cases = [
    ['no terminal result yet', { observed: { state: 'running' } }, closureStates.awaitingOrchestration],
    ['plan-only orchestrator result', { observed: { state: 'finished', evidence: { ...landed, executed: false } } }, closureStates.failed],
    ['orchestrator reported failure', { observed: { state: 'finished', evidence: { ...landed, ok: false, error: 'boom' } } }, closureStates.failed],
    ['no gate evidence', { observed: { state: 'finished', evidence: { ok: true, executed: true, review: landed.review, landing: landed.landing } } }, closureStates.gatePending],
    ['gate failed', { observed: { state: 'finished', evidence: { ...landed, gate: { passed: false, summary: '2 gates failed' } } } }, closureStates.gatePending],
    ['no landing yet', { observed: { state: 'finished', evidence: { ...landed, landing: undefined } } }, closureStates.awaitingLanding],
    ['landing not authorized', { observed: { state: 'finished', evidence: { ...landed, landing: undefined, publication: 'awaiting-authorization' } } }, closureStates.heldForAuthorization],
    ['review rejected', { observed: { state: 'finished', evidence: { ...landed, landing: undefined, review: { review: { verdict: 'REQUEST_CHANGES', summary: 'Needs work' } } } } }, closureStates.awaitingLanding],
    ['documents unchanged', { attempt: { documentRevision: closedProject.revision } }, closureStates.docsPending],
    ['documents changed without a verified Action Log result', { project: { ...closedProject, evidence: false } }, closureStates.docsPending],
    ['documents missing', { project: { ...closedProject, missing: ['PRD'] } }, closureStates.docsPending],
    ['deployment required without evidence', { project: { ...closedProject, deployment: { decision: 'required' } } }, closureStates.awaitingDeploy],
    ['no recorded deployment decision', { project: { ...closedProject, deployment: { decision: null } } }, closureStates.awaitingDeploy],
    ['deployment explicitly held', { project: { ...closedProject, deployment: { decision: 'hold', hold: { reason: 'release window' } } } }, closureStates.heldForAuthorization],
    ['lost orchestration job', { observed: { state: 'lost', reason: 'The job vanished.' } }, closureStates.lost],
    ['cancelled orchestration', { observed: { state: 'cancelled', reason: 'Cancelled' } }, closureStates.cancelled],
  ];
  for (const [name, overrides, expected] of cases) {
    const closure = evaluate(overrides);
    assert.equal(closure.state, expected, name);
    assert.notEqual(closure.state, closureStates.complete, name);
    const ended = [closureStates.failed, closureStates.cancelled].includes(expected);
    assert.equal(closure.terminal, ended, `${name} ${ended ? 'ends tracking' : 'stays open'}`);
    assert.ok(closure.checks.some(item => !item.ok), `${name} names an unmet item`);
    assert.equal(typeof closure.reason, 'string', `${name} carries a reason`);
    assert.ok(closure.reason.length > 0, `${name} carries a non-empty reason`);
  }
});

test('a lost job is distinct, non-terminal and never complete', () => {
  const closure = evaluate({ observed: { state: 'lost', reason: 'The orchestration job j-1 no longer exists in the Metaharness job store.' } });
  assert.equal(closure.state, closureStates.lost);
  assert.equal(closure.terminal, false);
  assert.match(closure.reason, /no longer exists/);
  assert.deepEqual(closure.checks.map(item => item.ok), [false]);
});

test('gate acceptance also covers a job that landed nothing', () => {
  const noChanges = { ok: true, executed: true, landing: { noChanges: true, commit: 'a'.repeat(40) }, review: landed.review };
  assert.equal(evaluate({ observed: { state: 'finished', evidence: noChanges } }).state, closureStates.complete);
  const alreadyLanded = { ...noChanges, landing: { alreadyLanded: true, verified: true, commit: 'a'.repeat(40) } };
  assert.equal(evaluate({ observed: { state: 'finished', evidence: alreadyLanded } }).state, closureStates.complete);
});

test('subtask evidence closes a job whose parent result carries no gate of its own', () => {
  const evidence = {
    ok: true, executed: true,
    subtasks: [{ ok: true, gate: { passed: true, tier: 'full' }, landing: { verified: true, commit: 'b'.repeat(40) } }],
  };
  assert.equal(evaluate({ observed: { state: 'finished', evidence } }).state, closureStates.complete);
});

test('deployment evidence closes the deploy item without a document marker', () => {
  const evidence = { ...landed, deployment: { ok: true, environment: 'production' } };
  assert.equal(evaluate({ observed: { state: 'finished', evidence }, project: { ...closedProject, deployment: { decision: 'required' } } }).state, closureStates.complete);
  assert.equal(deployCheck({ ...closedProject, deployment: { decision: 'none' } }, [{ deployment: { ok: false, error: 'refused' } }]).status, 'not-required');
  assert.equal(deployCheck(null, [{ release: { verified: true, package: '@x/y', version: '1.0.0' } }]).status, 'passed');
});

test('document closure requires the five files, a changed revision and Action Log evidence', () => {
  assert.equal(docsCheck(null, claimed).status, 'pending');
  assert.equal(docsCheck({ ...closedProject, missing: ['AUDIT'] }, claimed).status, 'pending');
  assert.equal(docsCheck(closedProject, { documentRevision: closedProject.revision }).status, 'pending');
  assert.equal(docsCheck({ ...closedProject, evidence: false }, claimed).status, 'pending');
  assert.equal(docsCheck(closedProject, claimed).status, 'passed');
});

test('the deployment decision is read from the project documents', () => {
  assert.deepEqual(deploymentDecision({}), { decision: null, text: null });
  assert.equal(deploymentDecision({ PRD: 'Deploy: required' }).decision, 'required');
  assert.equal(deploymentDecision({ PRD: '**Deployment**: not required' }).decision, 'none');
  const hold = deploymentDecision({ PRD: 'Deploy: authorized hold — awaiting the release window' });
  assert.equal(hold.decision, 'hold');
  assert.match(hold.reason, /release window/);
  assert.equal(deploymentDecision({ PROJECT_TRACKER: '> Deploy: none', PRD: 'Deploy: required' }).decision, 'none');
  assert.equal(deploymentDecision({ PRD: 'Deploy: whenever' }).decision, 'unknown');
});

function fixture(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), 'project-manager-closure-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const create = (repo, name, lane = 'completed') => {
    const folder = path.join(root, repo, 'docs/projects', lane, name);
    mkdirSync(folder, { recursive: true });
    for (const [kind, content] of Object.entries({
      AUDIT: '**Audit Status**: Complete', PRD: 'Scoped work\nDeploy: none', ARCHITECTURE: 'Design',
      DEVELOPMENT_PLAN: 'Implementation', PROJECT_TRACKER: verification,
    })) writeFileSync(path.join(folder, `${name}_${kind}.md`), content);
    return { repo, folder, path: path.join(root, repo) };
  };
  const discover = () => discoverPortfolio([{ name: 'app', path: path.join(root, 'app'), enabled: true }]);
  return { root, create, discover };
}

function memoryStore(initial) {
  let saved = initial ?? initialState();
  return { read: fallback => structuredClone(saved ?? fallback), write: state => { saved = structuredClone(state); }, saved: () => saved };
}

const finished = { state: 'finished', evidence: landed };

test('a completed project whose documents did not change after the claim is never complete', async t => {
  const data = fixture(t);
  const project = data.create('app', 'DONE');
  const [repository] = data.discover();
  const [suite] = repository.projects;
  const store = memoryStore({ ...initialState(), jobs: [{ project: suite.id, claimKey: suite.id, repo: project.path,
    revision: suite.revision, documentRevision: suite.documentDigest, id: 'job-1', state: 'running',
    startedAt: '2026-12-07T00:00:00Z', title: 'Project Manager 11111111-2222-3333-4444-555555555555' }] });
  const starts = [];
  const metaharness = {
    availability: () => ({ state: 'enabled' }),
    async start() { starts.push('start'); return 'job-2'; },
    async inspect() { return finished; },
  };
  const first = await runPortfolio({ discover: data.discover, store, metaharness, singlePass: true });
  const row = first.repositories[0].projects[0];
  assert.equal(row.status, 'docs-pending');
  assert.equal(row.closure.state, 'docs-pending');
  assert.match(row.reason, /did not change after this submission was claimed/);
  assert.equal(first.complete, false, 'an open closure never reports complete');
  assert.equal(first.totals.pendingClosure, 1);
  assert.deepEqual(starts, [], 'a completed project is not resubmitted');
  assert.ok(store.saved().jobs[0].settledAt, 'the orchestrator observation still settles the attempt');

  writeFileSync(path.join(project.folder, 'DONE_PROJECT_TRACKER.md'), `${verification}\n| 2026-12-07 | Worker | Landed the work | Verified and deployed | Gate receipt |`);
  const second = await runPortfolio({ discover: data.discover, store, metaharness, singlePass: true });
  assert.equal(second.repositories[0].projects[0].closure.state, 'complete');
  assert.equal(second.repositories[0].projects[0].status, 'complete');
  assert.equal(second.totals.pendingClosure, 0);
  assert.equal(second.complete, true);
  assert.deepEqual(starts, [], 'a closed project is never resubmitted');
});

test('a vanished orchestration job reports lost and keeps its claim', async t => {
  const data = fixture(t);
  const project = data.create('app', 'DONE');
  const [suite] = data.discover()[0].projects;
  const store = memoryStore({ ...initialState(), jobs: [{ project: suite.id, claimKey: suite.id, repo: project.path,
    revision: suite.revision, documentRevision: suite.documentDigest, id: 'vanished', state: 'running',
    startedAt: '2026-12-07T00:00:00Z', title: 'Project Manager 11111111-2222-3333-4444-555555555555' }] });
  const starts = [];
  const metaharness = {
    availability: () => ({ state: 'enabled' }),
    async start() { starts.push('start'); return 'job-2'; },
    async inspect() { throw new Error('No recorded job events'); },
    async exists() { return false; },
  };
  const report = await runPortfolio({ discover: data.discover, store, metaharness, singlePass: true });
  const saved = store.saved();
  assert.equal(saved.jobs[0].state, 'lost');
  assert.equal(saved.jobs[0].settledAt, undefined, 'a lost job is never dropped');
  assert.equal(saved.jobs[0].closure.state, 'lost');
  assert.equal(report.repositories[0].projects[0].status, 'lost');
  assert.equal(report.complete, false);
  assert.equal(report.totals.pendingClosure, 1);
  assert.deepEqual(starts, []);
});

test('a lost job on an open project is reported as lost, not as a slow run', async t => {
  const data = fixture(t);
  const project = data.create('app', 'OPEN', 'in-progress');
  const [suite] = data.discover()[0].projects;
  const store = memoryStore({ ...initialState(), jobs: [{ project: suite.id, claimKey: suite.id, repo: project.path,
    revision: suite.revision, documentRevision: suite.documentDigest, id: 'vanished', state: 'running',
    startedAt: '2026-12-07T00:00:00Z', title: 'Project Manager 11111111-2222-3333-4444-555555555555' }] });
  const metaharness = {
    availability: () => ({ state: 'enabled' }),
    async start() { assert.fail('a lost job keeps its claim'); },
    async inspect() { throw new Error('No recorded job events'); },
    async exists() { return false; },
  };
  const report = await runPortfolio({ discover: data.discover, store, metaharness, singlePass: true });
  const row = report.repositories[0].projects[0];
  assert.equal(row.state, 'running', 'the claim still routes the repository');
  assert.equal(row.status, 'lost', 'the fault is explicit, not "waiting"');
  assert.equal(row.statusLabel, 'Lost orchestration job');
  assert.match(row.reason, /no longer exists in the Metaharness job store/);
  assert.equal(store.saved().jobs[0].settledAt, undefined);
});

test('an unrecoverable interrupted launch reports lost after the grace window', async t => {
  const data = fixture(t);
  const project = data.create('app', 'DONE');
  const [suite] = data.discover()[0].projects;
  const title = 'Project Manager 11111111-2222-3333-4444-555555555555';
  const store = memoryStore({ ...initialState(), jobs: [{ project: suite.id, claimKey: suite.id, repo: project.path,
    revision: suite.revision, id: null, state: 'dispatching', startedAt: '2026-12-07T00:00:00Z', title }] });
  const metaharness = {
    availability: () => ({ state: 'enabled' }),
    async start() { assert.fail('a lost launch is never silently resubmitted'); },
    async find() { return null; },
    isTrackingTitle: value => value === title,
  };
  const report = await runPortfolio({ discover: data.discover, store, metaharness, singlePass: true, lostGraceMs: 0 });
  assert.equal(store.saved().jobs[0].state, 'lost');
  assert.equal(store.saved().jobs[0].settledAt, undefined);
  assert.match(store.saved().jobs[0].reason, /tracking title/);
  assert.equal(report.repositories[0].projects[0].status, 'lost');
});

test('a recorded launch that is not a Project Manager tracking title is never adopted', async t => {
  const data = fixture(t);
  const project = data.create('app', 'DONE');
  const [suite] = data.discover()[0].projects;
  const store = memoryStore({ ...initialState(), jobs: [{ project: suite.id, claimKey: suite.id, repo: project.path,
    revision: suite.revision, id: null, state: 'dispatching', startedAt: new Date().toISOString(), title: 'Some other job' }] });
  const metaharness = {
    availability: () => ({ state: 'enabled' }),
    async start() { assert.fail('an unverified title is never adopted or resubmitted'); },
    async find() { assert.fail('a foreign title is never searched'); },
    isTrackingTitle: () => false,
  };
  await runPortfolio({ discover: data.discover, store, metaharness, singlePass: true });
  assert.equal(store.saved().jobs[0].state, 'lost');
  assert.match(store.saved().jobs[0].reason, /not a Project Manager tracking title/);
});
