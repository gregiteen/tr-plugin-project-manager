import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { initialState, runPortfolio } from '../coordinator.mjs';
import { discoverPortfolio } from '../portfolio.mjs';

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Loaded after the host fixture exists, so the client binds the fixture and never
// the real plugin host.
let sanctioned = null;

function hostFixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'project-manager-front-door-')));
  const core = path.join(root, 'src/core');
  fs.mkdirSync(core, { recursive: true });
  fs.writeFileSync(path.join(core, 'plugin-loader.mjs'), "export const getPlugin = () => ({ valid: true, id: 'meta-harness' });");
  fs.writeFileSync(path.join(core, 'plugin-state.mjs'), 'export const pluginExecutionEnabled = () => true;');
  // The fixture refuses any subcommand Project Manager is not sanctioned to run.
  fs.writeFileSync(path.join(core, 'plugin-runner.mjs'), `
    export async function runPluginCommand(_owner, { subcommand, args }) {
      const fixture = globalThis.projectManagerFrontDoor;
      fixture.calls.push({ subcommand, args });
      const reply = fixture.replies[subcommand];
      if (reply === undefined) throw new Error('Unsactioned Metaharness subcommand: ' + subcommand);
      return { ok: true, stdout: JSON.stringify(reply) };
    }
  `);
  fs.writeFileSync(path.join(core, 'plugin-runtime.mjs'), `
    export function loadPluginModule() { return { jobPage: () => [], exactJob: () => null }; }
  `);
  const prior = process.env.TR_PACKAGE_ROOT;
  process.env.TR_PACKAGE_ROOT = root;
  t.after(() => {
    if (prior === undefined) delete process.env.TR_PACKAGE_ROOT;
    else process.env.TR_PACKAGE_ROOT = prior;
    delete globalThis.projectManagerFrontDoor;
    fs.rmSync(root, { recursive: true, force: true });
  });
  return { root };
}

function docsFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'project-manager-objective-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repository = path.join(root, 'app');
  const folder = path.join(repository, 'docs/projects/in-progress/LAUNCH');
  fs.mkdirSync(folder, { recursive: true });
  for (const [kind, content] of Object.entries({
    AUDIT: '**Audit Status**: Complete', PRD: 'Scoped work\nDeploy: none', ARCHITECTURE: 'Design',
    DEVELOPMENT_PLAN: 'Implementation', PROJECT_TRACKER: '- [/] Ship the launch',
  })) fs.writeFileSync(path.join(folder, `LAUNCH_${kind}.md`), content);
  return { root, repository, folder, discover: () => discoverPortfolio([{ name: 'app', path: repository, enabled: true }]) };
}

function memoryStore(initial = initialState()) {
  let saved = structuredClone(initial);
  return { read: fallback => structuredClone(saved ?? fallback), write: state => { saved = structuredClone(state); }, saved: () => saved };
}

function progress(id, title) {
  return {
    ok: true,
    job: { id, operation: 'orchestrate', title },
    status: { state: 'finished', result: { ok: true, executed: true } },
    orchestration: { id, status: 'completed', subtasks: [{
      ok: true,
      gate: { passed: true, tier: 'full' },
      review: { review: { verdict: 'APPROVE' } },
      landing: { verified: true, commit: 'c'.repeat(40) },
    }] },
  };
}

test('the objective front door submits one brief and only ever orchestrates or watches', async t => {
  hostFixture(t);
  const { metaharnessClient, SANCTIONED_SUBCOMMANDS } = await import('../metaharness.mjs');
  sanctioned = SANCTIONED_SUBCOMMANDS;
  const client = metaharnessClient();
  const data = docsFixture(t);
  const store = memoryStore();
  const calls = [];
  let job = null;
  globalThis.projectManagerFrontDoor = {
    calls,
    replies: {
      orchestrate: { ok: true, background: true, job: 'orchestration-1' },
      watch: progress('orchestration-1', null),
    },
  };

  const first = await runPortfolio({ discover: data.discover, store, metaharness: client, singlePass: true,
    objective: 'Ship the launch with verified gates', maxTokens: 45000 });
  await assert.rejects(runPortfolio({ objective: 'one', maxTokens: -1 }), /token allowance/);
  assert.deepEqual(calls.map(call => call.subcommand), ['orchestrate']);
  const [submission] = calls;
  assert.ok(submission.args.includes('--execute') && submission.args.includes('--background'), 'the brief is executed in the background');
  assert.ok(submission.args.includes('--manual'), 'an explicit operator objective is marked as manual');
  assert.ok(submission.args.includes('--direct'));
  assert.equal(submission.args[submission.args.indexOf('--max-tokens') + 1], '45000');
  const gate = submission.args.indexOf('--gate');
  assert.deepEqual(submission.args.slice(gate, gate + 4), ['--gate', '--tier', 'full', '--auto-review']);
  const brief = submission.args[0];
  assert.match(brief, /^Project Manager assignment for LAUNCH in /);
  assert.match(brief, /Objective for this submission: Ship the launch with verified gates/);
  const title = submission.args[submission.args.indexOf('--title') + 1];
  assert.match(title, /^Project Manager [0-9a-f-]{36}$/);
  assert.equal(submission.args[submission.args.indexOf('--cwd') + 1], fs.realpathSync(data.repository));
  for (const phase of ['Phase 1 — Analyze', 'Phase 2 — Improve the docs', 'Phase 3 — Work']) assert.ok(brief.includes(phase), phase);
  assert.match(brief, /Deploy: required", "Deploy: none", or "Deploy: authorized hold/);
  assert.match(brief, /closes only when the orchestrator result is ok and executed/);
  assert.equal(store.saved().jobs.length, 1, 'one objective produces exactly one submission');
  assert.equal(store.saved().jobs[0].id, 'orchestration-1', 'the orchestration job ID is recorded');
  assert.equal(store.saved().jobs[0].objective, 'Ship the launch with verified gates');
  assert.equal(store.saved().jobs[0].maxTokens, 45000);
  assert.equal(first.repositories[0].projects[0].job.id, 'orchestration-1');

  // A later pass reads the same recorded job ID and needs no new submission.
  globalThis.projectManagerFrontDoor.replies.watch = progress('orchestration-1', title);
  // A reconcile pass reads the recorded job ID. It never resubmits the objective.
  await runPortfolio({ discover: data.discover, store, metaharness: client, singlePass: true, reconcileCampaign: true });
  assert.deepEqual(calls.map(call => call.subcommand), ['orchestrate', 'watch']);
  assert.deepEqual(calls[1].args.slice(0, 2), ['orchestration-1', '--tail']);
  assert.equal(store.saved().jobs.length, 1, 'tracking never resubmits an objective');
  assert.ok(store.saved().jobs[0].closure, 'the tracked submission carries a closure verdict');
});

test('Project Manager never declares a route, dispatch, resume or fork surface', () => {
  assert.deepEqual([...sanctioned], ['orchestrate', 'watch']);
  const module = fs.readFileSync(path.join(source, 'metaharness.mjs'), 'utf8');
  const invoked = [...module.matchAll(/command\(\s*'([^']+)'/g)].map(match => match[1]);
  assert.ok(invoked.length >= 2, 'the client runs the orchestrator commands');
  for (const subcommand of invoked) assert.ok(sanctioned.includes(subcommand), `${subcommand} is sanctioned`);
  for (const forbidden of ['route', 'dispatch', 'resume', 'fork']) {
    assert.doesNotMatch(module, new RegExp(`command\\(\\s*'${forbidden}`), `metaharness.mjs must not call ${forbidden}`);
  }
  const exported = [...module.matchAll(/^\s{4}(async )?([a-zA-Z]+)\(/gm)].map(match => match[2]);
  for (const forbidden of ['route', 'dispatch', 'resume', 'fork']) assert.ok(!exported.includes(forbidden), `no ${forbidden} entry point`);
});
