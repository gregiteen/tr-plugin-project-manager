import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { initialState } from '../coordinator.mjs';
import { PluginStateStore } from 'total-recall-brain/src/core/plugin-state-store.mjs';

const source = fileURLToPath(new URL('..', import.meta.url));
const core = new URL('.', import.meta.resolve('total-recall-brain/src/core/plugin-state-store.mjs'));
const bin = fileURLToPath(new URL('../../bin/total-recall.mjs', core));
const checkoutId = '32919f0c-cf2b-43d1-bb8d-2bac1af59e00';
const officialNode = 'test-mini.mesh.invalid';

async function until(predicate) {
  for (let start = Date.now(); Date.now() - start < 10000; ) {
    const value = predicate();
    if (value) return value;
    await delay(20);
  }
  assert.fail('The CLI did not reach the expected fixture state');
}

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'project-manager-cli-')));
  const agent = path.join(root, 'agent');
  const brain = path.join(agent, 'skills/total-recall');
  const plugins = path.join(brain, 'plugins');
  const stateFile = path.join(brain, 'config/project-manager/portfolio');
  const store = new PluginStateStore(stateFile, 'project-manager');
  const registrations = [];
  const processes = [];
  const env = { PATH: process.env.PATH, AGENT_DIR: agent, PROJECT_MANAGER_TEST_ROOT: root };

  t.after(async () => {
    fs.writeFileSync(path.join(root, 'release-admission'), '');
    fs.writeFileSync(path.join(root, 'release-launch'), '');
    try { await Promise.all(processes); }
    finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
  fs.mkdirSync(plugins, { recursive: true });
  fs.symlinkSync(source, path.join(plugins, 'project-manager'), 'dir');

  function plugin(id, extra, files) {
    const dir = path.join(plugins, id);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'plugin.json'), JSON.stringify({ id, name: id, version: '1.0.0', description: `Controlled ${id} fixture`,
      ui: { home: 'fixture', design_tokens: 'DESIGN.md', elements: [{ id: 'fixture', kind: 'panel', tag: `${id}-test-home`, module: 'home.mjs', description: 'Test fixture' }] }, ...extra }));
    fs.writeFileSync(path.join(dir, 'home.mjs'), '');
    fs.writeFileSync(path.join(dir, 'DESIGN.md'), '# Fixture');
    for (const [file, contents] of Object.entries(files)) fs.writeFileSync(path.join(dir, file), contents);
  }

  plugin('mesh', { runtime: { modules: { mesh: './mesh.mjs' } } }, {
    'mesh.mjs': `import { setTimeout as delay } from 'node:timers/promises';
      const identity = () => ({hostname: process.env.PM_TEST_NODE || ${JSON.stringify(officialNode)}});
      let self = null;
      export const getMeshSelf = process.env.PM_TEST_LEGACY_MESH ? identity : () => self;
      export const ensureMeshStatus = process.env.PM_TEST_LEGACY_MESH ? undefined : async () => {
        await delay(20);
        self = identity();
      };`,
  });
  plugin('meta-harness', { cli: { command: 'meta-harness', handler: './cli.mjs', subcommands: [
    { name: 'orchestrate', description: 'Record a fixture launch', effect: 'write' },
    { name: 'watch', description: 'Read a fixture receipt', effect: 'read' },
  ] }, runtime: { modules: { 'background-dispatch': './jobs.mjs' } } }, {
    'jobs.mjs': `import fs from 'node:fs';
      export const fixturePath = name => process.env.PROJECT_MANAGER_TEST_ROOT + '/' + name;
      const read = () => JSON.parse(fs.readFileSync(fixturePath('receipts.json'), 'utf8'));
      export const exactJob = id => read()[id] ?? null;
      export const jobPage = ({limit, offset}) => Object.keys(read()).slice(offset, offset + limit);`,
    'cli.mjs': String.raw`import fs from 'node:fs';
      import { setTimeout as delay } from 'node:timers/promises';
      import { exactJob, fixturePath } from './jobs.mjs';
      export async function run(argv) {
        const [command, target, ...flags] = argv.slice(3);
        if (command === 'watch') {
          fs.appendFileSync(fixturePath('watched.txt'), target + '\n');
          const receipt = exactJob(target);
          if (!receipt) process.exitCode = 1;
          console.log(JSON.stringify(receipt?.watch ?? {ok: false, error: 'No exact fixture receipt'}));
          return;
        }
        if (command !== 'orchestrate' || !flags.includes('--execute') || !flags.includes('--background')) throw new Error('Unexpected fixture invocation');
        const id = 'fixture-' + process.pid;
        const title = flags[flags.indexOf('--title') + 1];
        fs.appendFileSync(fixturePath('starts.jsonl'), JSON.stringify({id, title, repo: process.cwd()}) + '\n');
        if (process.env.PM_TEST_HOLD_LAUNCH) {
          while (!fs.existsSync(fixturePath('release-launch'))) await delay(20);
        }
        fs.writeFileSync(fixturePath(id + '.returned'), '');
        console.log(JSON.stringify({ok: true, background: true, job: id}));
      }`,
  });

  const barrierPath = path.join(root, 'admission-barrier.mjs');
  fs.writeFileSync(barrierPath, `import fs from 'node:fs';
    import { PluginStateStore } from ${JSON.stringify(new URL('plugin-state-store.mjs', core).href)};
    if (process.env.TR_PLUGIN_ID === 'project-manager' && process.env.PM_TEST_RACE) {
      const write = PluginStateStore.prototype.write;
      let waiting = true;
      PluginStateStore.prototype.write = function (state, options) {
        if (waiting && state.owner?.pid === process.pid) {
          waiting = false;
          const root = process.env.PROJECT_MANAGER_TEST_ROOT;
          const ready = root + '/admit-' + process.pid;
          fs.writeFileSync(ready + '.tmp', JSON.stringify({version: this.version, jobs: state.jobs.length}));
          fs.renameSync(ready + '.tmp', ready);
          const cells = new Int32Array(new SharedArrayBuffer(4));
          while (!fs.existsSync(root + '/release-admission')) Atomics.wait(cells, 0, 0, 20);
        }
        return write.call(this, state, options);
      };
    }`);

  function invoke(args, overrides = {}) {
    const output = new Promise(resolve => execFile(process.execPath, args, {
      cwd: root, env: { ...env, ...overrides }, timeout: 20000,
    }, (error, stdout, stderr) => {
      const lines = stdout.trim().split('\n');
      let body;
      try { body = JSON.parse(lines.at(-1)); } catch { /* a killed coordinator may produce no JSON */ }
      resolve({ code: error?.code ?? 0, signal: error?.signal, body, stdout, stderr });
    }));
    processes.push(output);
    return output;
  }

  function persistRegistrations() {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(path.join(brain, 'config/project-registry.json'), JSON.stringify(registrations));
  }

  function register(repo, repoPath, id) {
    if (registrations.some(row => row.name === repo)) return;
    registrations.push({ name: repo, path: repoPath, brainDir: path.join(repoPath, '.agent/skills/total-recall'), project_id: id });
    persistRegistrations();
  }

  const create = (repo, project, id) => {
    const repoPath = path.join(root, repo);
    const folder = path.join(repoPath, 'docs/projects/in-progress', project);
    fs.mkdirSync(folder, { recursive: true });
    for (const [file, content] of Object.entries({ AUDIT: '**Audit Status**: Complete', PRD: 'Work', ARCHITECTURE: 'Design', DEVELOPMENT_PLAN: 'Plan', PROJECT_TRACKER: '- [ ] Work' })) {
      fs.writeFileSync(path.join(folder, `${file}.md`), content);
    }
    register(repo, repoPath, id);
    return { repo: repoPath, folder, identity: JSON.stringify([repoPath, project]) };
  };

  const putReceipts = receipts => {
    const file = path.join(root, 'receipts.json');
    fs.writeFileSync(`${file}.new`, JSON.stringify(receipts));
    fs.renameSync(`${file}.new`, file);
  };
  putReceipts({});

  return {
    root, store, create, putReceipts,
    linkAlias(repo, original) {
      const alias = path.join(root, repo);
      fs.symlinkSync(original, alias, 'dir');
      register(repo, alias);
    },
    place: async () => {
      const result = await invoke(['--input-type=module', '-e', `
        import { getPlugin } from ${JSON.stringify(new URL('plugin-loader.mjs', core).href)};
        import { patchPluginRecord } from ${JSON.stringify(new URL('plugin-store.mjs', core).href)};
        await patchPluginRecord(getPlugin('project-manager'), {task_nodes: {reconcile: ${JSON.stringify(officialNode)}}});`]);
      assert.equal(result.code, 0, result.stderr);
    },
    scheduledReconcile: () => invoke(['--input-type=module', '-e', `
      import { getPlugin } from ${JSON.stringify(new URL('plugin-loader.mjs', core).href)};
      import { runPluginCommand } from ${JSON.stringify(new URL('plugin-runner.mjs', core).href)};
      const plugin = getPlugin('project-manager');
      const task = plugin.manifest.tasks.find(task => task.id === 'portfolio-reconciliation');
      const [subcommand, ...args] = task.command.split(/\\s+/);
      const { timeout_ms } = plugin.manifest.cli.subcommands.find(command => command.name === subcommand);
      const result = await runPluginCommand(plugin, {subcommand, args, timeoutMs: timeout_ms ?? 60000});
      console.log(result.stdout);
      process.exitCode = result.exitCode ?? 1;`]),
    call(args, options) { return invoke([bin, 'project-manager', ...args, '--json'], options); },
    race: { NODE_OPTIONS: `--import=${pathToFileURL(barrierPath).href}`, PM_TEST_RACE: '1', PM_TEST_HOLD_LAUNCH: '1' },
    release(name) { fs.writeFileSync(path.join(root, `release-${name}`), ''); },
    state() { return store.read(initialState()); },
    watches() {
      const file = path.join(root, 'watched.txt');
      return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean) : [];
    },
    starts() {
      const file = path.join(root, 'starts.jsonl');
      return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line)) : [];
    },
  };
}

function receipt(id, { title = id, parent, result = null, lastError, needsReview = false } = {}) {
  const record = { job: id, operation: 'orchestrate', title };
  return { record, result, watch: { ok: true, job: { id, ...record }, status: { state: result ? 'finished' : 'running' },
    ...(parent ? { orchestration: { id, status: parent, lastError, needsReview } } : {}) } };
}

function okay(result) {
  assert.equal(result.code, 0, result.stderr || result.stdout);
  return result.body;
}

test('native reconcile stays idle without a campaign before and after placement', async t => {
  const f = fixture(t);
  const idle = { ok: true, status: 'idle', campaign: null };
  assert.deepEqual(okay(await f.call(['reconcile'])), idle);
  await f.place();
  assert.deepEqual(okay(await f.scheduledReconcile()), idle);
  const foreign = await f.call(['run', '--execute', '--once'], { PM_TEST_NODE: 'other.mesh.invalid' });
  assert.equal(foreign.code, 1);
  assert.match(foreign.body.error, /test-mini\.mesh\.invalid/);
  assert.equal(fs.existsSync(f.store.documentPath), false);
  assert.deepEqual(f.starts(), []);
  okay(await f.call(['run', '--execute', '--once'], { PM_TEST_LEGACY_MESH: '1' }));
  assert.deepEqual(f.starts(), []);
});

test('native scheduled reconciliation settles existing receipts while dispatch is paused', async t => {
  const f = fixture(t);
  const project = f.create('alpha', 'CARD', checkoutId);
  f.create('beta', 'READY');
  await f.place();
  const status = okay(await f.call(['status', '--repo', 'alpha']));
  const { revision } = status.repositories[0].projects[0];
  f.state();
  f.store.write({ ...initialState(), jobs: [{ id: 'existing', project: project.identity, revision,
    repo: project.repo, state: 'waiting', startedAt: '2026-12-05T09:00:00Z' }] });
  f.putReceipts({ existing: receipt('existing', { parent: 'cancelled' }) });
  assert.deepEqual(okay(await f.scheduledReconcile()), { ok: true, status: 'reconciled', campaign: null });
  assert.deepEqual(f.watches(), ['existing']);
  assert.deepEqual(f.starts(), []);
  const saved = f.state();
  assert.ok(saved.jobs[0].settledAt);
  assert.equal(saved.blockers[0].code, 'canceled');
  assert.equal(saved.campaign, null);
  assert.equal(okay(await f.call(['status', '--repo', 'alpha'])).repositories[0].projects[0].status, 'canceled');
});

test('status settles a cancelled capacity-held consolidation without retry wording or dispatch', async t => {
  const f = fixture(t);
  const first = f.create('alpha', 'FIRST');
  f.create('alpha', 'SECOND');
  const status = okay(await f.call(['status', '--repo', 'alpha', '--project', 'FIRST']));
  const project = status.repositories[0].projects[0];
  f.store.write({ ...initialState(), jobs: [{ id: 'cancelled-consolidation', project: first.identity,
    claimKey: first.identity, revision: project.revision, repo: first.repo, name: 'alpha consolidation',
    kind: 'consolidate', sources: ['FIRST', 'SECOND'], state: 'waiting',
    reason: 'Job is held for host capacity. It will retry automatically when capacity is available.',
    startedAt: '2026-12-06T01:05:16.533Z' }] });
  const receiptState = receipt('cancelled-consolidation', { title: 'Consolidate alpha project plans',
    result: { ok: false, cancelled: true, failureKind: 'host-capacity',
      error: 'Job is held for host capacity. It will retry automatically when capacity is available.' } });
  receiptState.watch.status.state = 'cancelled';
  receiptState.watch.orchestration = { id: 'cancelled-consolidation', status: 'waiting',
    lastError: 'Job is held for host capacity. It will retry automatically when capacity is available.' };
  receiptState.watch.hostAdmission = { status: 'cancelled', finishedAt: '2026-12-06T01:07:33.546Z', canRetry: false };
  f.putReceipts({ 'cancelled-consolidation': receiptState });

  const report = okay(await f.call(['status', '--repo', 'alpha', '--project', 'FIRST']));
  const row = report.repositories[0].projects[0];
  assert.equal(row.job.state, 'cancelled');
  assert.equal(row.status, 'canceled');
  assert.doesNotMatch(JSON.stringify(row), /retry automatically/i);
  assert.equal(f.state().jobs[0].state, 'waiting');
  assert.equal(f.state().jobs[0].settledAt, undefined);
  assert.deepEqual(f.state().blockers, []);
  assert.deepEqual(f.watches(), ['cancelled-consolidation']);
  assert.deepEqual(f.starts(), []);
  assert.equal(f.state().campaign, null);
});

test('status keeps retryable holds waiting and reports missing receipts as unresolved', async t => {
  const f = fixture(t);
  const retryable = f.create('alpha', 'RETRYABLE');
  const unavailable = f.create('alpha', 'UNAVAILABLE');
  const status = okay(await f.call(['status', '--repo', 'alpha']));
  const revisions = Object.fromEntries(status.repositories[0].projects.map(project => [project.name, project.revision]));
  f.store.write({ ...initialState(), jobs: [
    { id: 'retryable-hold', project: retryable.identity, claimKey: retryable.identity,
      revision: revisions.RETRYABLE, repo: retryable.repo, state: 'waiting', startedAt: '2026-12-06T01:00:00Z' },
    { id: 'unavailable-receipt', project: unavailable.identity, claimKey: unavailable.identity,
      revision: revisions.UNAVAILABLE, repo: unavailable.repo, state: 'waiting', startedAt: '2026-12-06T01:01:00Z' },
  ] });
  f.putReceipts({ 'retryable-hold': receipt('retryable-hold', { parent: 'waiting',
    lastError: 'Host capacity hold remains retryable.' }) });

  const report = okay(await f.call(['status', '--repo', 'alpha']));
  const rows = Object.fromEntries(report.repositories[0].projects.map(project => [project.name, project]));
  assert.equal(rows.RETRYABLE.job.state, 'waiting');
  assert.equal(rows.RETRYABLE.reason, 'Host capacity hold remains retryable.');
  assert.equal(rows.UNAVAILABLE.job.state, 'waiting');
  assert.match(rows.UNAVAILABLE.reason, /Cannot read the original Metaharness receipt/);
  assert.ok(f.state().jobs.every(job => !job.settledAt));
  assert.deepEqual(f.starts(), []);
});

test('native foreground and daemon commands race the same SSSS version and start exactly one parent', async t => {
  const f = fixture(t);
  f.create('alpha', 'CARD', checkoutId);
  f.linkAlias('alpha-link', path.join(f.root, 'alpha'));
  f.create('alpha-clone', 'CARD', checkoutId);
  await f.place();
  const campaign = { scope: { repo: 'alpha', project: 'CARD' }, startedAt: '2026-12-04T09:00:00Z' };
  f.state();
  f.store.write({ ...initialState(), campaign });
  const daemon = f.call(['reconcile'], f.race);
  const foreground = f.call(['run', '--repo', 'alpha-link', '--project', 'CARD', '--execute', '--once'], f.race);
  const seen = await until(() => {
    const ready = fs.readdirSync(f.root).filter(name => /^admit-\d+$/.test(name));
    return ready.length === 2 && ready.map(file => JSON.parse(fs.readFileSync(path.join(f.root, file), 'utf8')));
  });
  assert.equal(seen[0].version, seen[1].version);
  assert.equal(seen[0].jobs + seen[1].jobs, 0);
  assert.deepEqual(f.starts(), []);
  f.release('admission');
  await until(() => f.starts().length === 1);
  const loser = await Promise.race([daemon, foreground]);
  assert.equal(loser.body?.busy, true, loser.stderr || loser.stdout);
  const [launch] = f.starts();
  const pending = f.state();
  assert.equal(pending.jobs.length, 1);
  assert.equal(pending.jobs[0].id, null);
  assert.equal(pending.jobs[0].title, launch.title);
  assert.equal(pending.jobs[0].claimKey, JSON.stringify([checkoutId, 'CARD']));
  f.putReceipts({ [launch.id]: receipt(launch.id, { title: launch.title, parent: 'waiting', lastError: 'Quota hold' }) });
  f.release('launch');
  const both = await Promise.all([daemon, foreground]);
  assert.equal(both.filter(entry => !entry.body?.busy).length, 1);
  okay(both.find(entry => !entry.body?.busy));

  for (const alias of ['alpha', 'alpha-link', 'alpha-clone']) {
    const result = okay(await f.call(['run', '--repo', alias, '--project', 'CARD', '--execute', '--once']));
    assert.equal(result.repositories[0].projects[0].job.id, launch.id);
  }
  assert.equal(f.starts().length, 1);
  assert.equal(f.state().jobs[0].state, 'waiting');
  assert.equal(f.state().campaign.startedAt, campaign.startedAt);
  okay(await f.call(['stop']));
  assert.equal(f.state().campaign, null);
  assert.equal(f.state().jobs[0].id, launch.id);
});

test('native legacy adoption keeps earlier quota and review parents active behind a newer terminal row', async t => {
  const f = fixture(t);
  const alpha = f.create('alpha', 'HERMES_CARD', checkoutId);
  f.create('alpha', 'SAME_REPOSITORY');
  const beta = f.create('beta', 'OTHER_REPOSITORY');
  await f.place();
  const old = { name: 'HERMES_CARD', project: alpha.identity, repo: alpha.repo, revision: 'older-tracker' };
  const jobs = [
    { ...old, id: 'historic-quota', title: 'Quota receipt', state: 'failed', reason: 'Metaharness stopped without a terminal result.', startedAt: '2026-12-04T09:09:20Z' },
    { ...old, id: 'historic-review', title: 'Review receipt', state: 'needs-attention', startedAt: '2026-12-04T09:17:20Z' },
    { ...old, id: 'latest-terminal', state: 'finished', startedAt: '2026-12-04T10:01:29Z' },
  ];
  const blockers = [{ project: beta.identity, reason: 'Preserve unrelated blocker', revision: 'earlier-tracker' }];
  f.state();
  f.store.write({ ...initialState(), jobs, blockers, unknownMetadata: { retained: true } });
  let receipts = {
    'historic-quota': receipt('historic-quota', { parent: 'waiting', lastError: 'Included usage allowance exhausted' }),
    'historic-review': receipt('historic-review', { parent: 'waiting', needsReview: true, result: { ok: false, needsLanding: true } }),
  };
  f.putReceipts(receipts);
  const args = ['run', '--repo', 'alpha', '--project', 'HERMES_CARD', '--execute', '--once', '--retry-blocked'];
  const record = okay(await f.call(args)).repositories[0].projects[0];
  assert.equal(record.state, 'running');
  assert.equal(record.job.id, 'historic-quota');
  assert.equal(record.job.ambiguous, true);
  assert.deepEqual(record.job.activeParents.map(item => item.id), ['historic-quota', 'historic-review']);
  const saved = f.state();
  assert.deepEqual(saved.jobs.map(job => job.state), ['waiting', 'waiting', 'finished']);
  assert.deepEqual(saved.jobs.slice(0, 2).map(job => job.reason), ['Included usage allowance exhausted', 'Metaharness is waiting for review.']);
  assert.deepEqual(saved.blockers, blockers);
  assert.deepEqual(saved.unknownMetadata, { retained: true });
  assert.deepEqual(f.starts(), []);
  assert.deepEqual(okay(await f.call(['plan', '--repo', 'alpha', '--project', 'HERMES_CARD'])).next, []);
  assert.deepEqual(okay(await f.call(['plan', '--repo', 'alpha', '--project', 'SAME_REPOSITORY'])).next, []);
  okay(await f.call(['run', '--repo', 'alpha', '--project', 'SAME_REPOSITORY', '--execute', '--once']));
  assert.deepEqual(f.starts(), []);
  okay(await f.call(['run', '--repo', 'beta', '--execute', '--once']));
  assert.deepEqual(f.starts().map(item => item.repo), [beta.repo], JSON.stringify(f.state().jobs.at(-1)));

  receipts = { ...receipts, 'historic-quota': receipt('historic-quota', { parent: 'completed' }) };
  f.putReceipts(receipts);
  assert.equal(okay(await f.call(args)).repositories[0].projects[0].job.id, 'historic-review');
  assert.equal(f.starts().length, 1);
  f.putReceipts({ ...receipts, 'historic-review': receipt('historic-review', { parent: 'completed' }) });
  okay(await f.call(['run', '--repo', 'alpha', '--project', 'SAME_REPOSITORY', '--execute', '--once']));
  assert.deepEqual(f.starts().map(item => item.repo), [beta.repo, alpha.repo]);
  assert.ok(f.state().jobs.slice(0, 2).every(job => job.state === 'finished' && job.settledAt));
  const remaining = f.starts().map(item => item.id);
  f.putReceipts(Object.fromEntries(remaining.map(id => [id, receipt(id, { parent: 'waiting' })])));
  const alreadyWatched = f.watches().length;
  okay(await f.call(['run', '--execute', '--once']));
  assert.deepEqual(f.watches().slice(alreadyWatched).sort(), remaining.sort());
  assert.equal(f.starts().length, 2);
});

test('native scoped run and scheduled reconcile read only selected repositories and their siblings in a 186-row ledger', async t => {
  const f = fixture(t);
  const alpha = f.create('alpha', 'HERMES_CARD', checkoutId);
  const sibling = f.create('alpha-checkout', 'SIBLING', checkoutId);
  const beta = f.create('beta', 'UNRELATED');
  f.linkAlias('alpha-link', alpha.repo);
  await f.place();
  function legacy(id, name, project) {
    return { id, name, project: project.identity, repo: project.repo, state: 'failed', reason: 'Original legacy mark',
      revision: 'older-tracker', startedAt: '2026-12-04T09:00:00Z' };
  }
  const card = Array.from({ length: 14 }, (_, index) => legacy(`hermes-${index}`, 'HERMES_CARD', alpha));
  const other = legacy('same-repo', 'SIBLING', sibling);
  const unrelated = Array.from({ length: 171 }, (_, index) => legacy(`unrelated-${index}`, 'UNRELATED', beta));
  const blockers = [{ project: beta.identity, reason: 'Unrelated blocker', revision: 'older-tracker' }];
  f.state();
  f.store.write({ ...initialState(), jobs: [...card, other, ...unrelated], blockers });
  f.putReceipts(Object.fromEntries([
    ...card.map(({ id }) => [id, receipt(id, { parent: 'completed' })]),
    [other.id, receipt(other.id, { parent: 'waiting', needsReview: true })],
  ]));

  okay(await f.call(['run', '--repo', 'alpha-link', '--project', 'HERMES_CARD', '--execute', '--background']));
  const watched = [...card, other].map(job => job.id).sort();
  assert.deepEqual(f.watches().sort(), watched);
  let state = f.state();
  assert.equal(state.jobs.length, 186);
  assert.ok(state.jobs.slice(0, 14).every(job => job.settledAt));
  assert.equal(state.jobs[14].state, 'waiting');
  assert.deepEqual(state.jobs.slice(15), unrelated);
  assert.deepEqual(state.blockers, blockers);
  assert.deepEqual(f.starts(), []);

  okay(await f.scheduledReconcile());
  assert.deepEqual(f.watches().slice(watched.length), [other.id]);
  state = f.state();
  assert.deepEqual(state.jobs.slice(15), unrelated);
  assert.deepEqual(state.blockers, blockers);
  assert.deepEqual(f.starts(), []);
});

test('native detached campaign resumes a killed launch and waits through a missing receipt', async t => {
  const f = fixture(t);
  const alpha = f.create('alpha', 'CARD', checkoutId);
  await f.place();
  const invocation = f.call(['run', '--repo', 'alpha', '--project', 'CARD', '--execute', '--background'], { PM_TEST_HOLD_LAUNCH: '1' });
  const [launch] = await until(() => f.starts().length && f.starts());
  const reserved = f.state();
  assert.equal(reserved.jobs[0].state, 'dispatching');
  assert.equal(reserved.jobs[0].title, launch.title);
  assert.equal(reserved.jobs[0].id, null);
  assert.equal(reserved.campaign.scope.repo, 'alpha');
  process.kill(reserved.owner.pid, 'SIGKILL');
  const interrupted = await invocation;
  assert.equal(interrupted.code, 1, interrupted.stderr || interrupted.stdout);
  f.release('launch');
  await until(() => fs.existsSync(path.join(f.root, `${launch.id}.returned`)));

  fs.appendFileSync(path.join(alpha.folder, 'PRD.md'), '\nUpdated scope');
  okay(await f.call(['reconcile']));
  okay(await f.call(['run', '--repo', 'alpha', '--execute', '--once', '--retry-blocked']));
  assert.equal(f.starts().length, 1);
  assert.equal(f.state().jobs[0].id, null);
  assert.equal(f.state().jobs[0].title, launch.title);
  f.putReceipts({ [launch.id]: receipt(launch.id, { title: launch.title, parent: 'running' }) });
  okay(await f.call(['reconcile']));
  assert.equal(f.state().jobs[0].id, launch.id);
  assert.equal(f.starts().length, 1);

  f.putReceipts({ [launch.id]: receipt(launch.id, { title: launch.title, parent: 'failed', lastError: 'Terminal failure' }) });
  okay(await f.call(['reconcile']));
  assert.equal(f.state().jobs[0].state, 'failed');
  assert.ok(f.state().jobs[0].settledAt);
  assert.equal(f.starts().length, 2);
});
