import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { PluginStateStore } from 'total-recall-brain/src/core/plugin-state-store.mjs';
import { runPortfolio } from '../coordinator.mjs';
import { metaharnessClient } from '../metaharness.mjs';
import { discoverPortfolio, projectIdentity } from '../portfolio.mjs';
import { prepareAssignment } from '../stages.mjs';
import { git, gitFixture, publish, writeSuite } from './git-fixture.mjs';

const projectId = 'bcef72f0-3ec8-40d9-86e6-32c572d8cafb';

function setup(t, { name = 'app', split = true, second = false } = {}) {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'pm-owner-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = gitFixture(root, name);
  const planRoot = path.join(source, 'docs/projects');
  const brain = path.join(source, '.agent/skills/total-recall');
  mkdirSync(brain, { recursive: true });
  writeFileSync(path.join(source, '.gitignore'), `/.agent/\n${split ? '/docs/projects/\n' : ''}`);
  writeFileSync(path.join(source, 'app.mjs'), 'export const title = "public";\n');
  writeFileSync(path.join(source, 'app.test.mjs'), 'import "./app.mjs";\n');
  const docs = split ? gitFixture(root, `${name}-projects`, planRoot) : source;
  const first = writeSuite(path.join(planRoot, 'in-progress', 'FIRST'));
  if (second) writeSuite(path.join(planRoot, 'planned', 'SECOND'));
  const docsBase = publish(docs).commit;
  const sourceBase = split ? publish(source).commit : docsBase;
  const registrations = [{ path: source, project_id: projectId, name, enabled: true, brainDir: brain }];
  const discover = scope => discoverPortfolio(registrations, scope);
  return { root, name, source, docs, brain, registrations, discover, first, sourceBase, docsBase,
    store: () => new PluginStateStore(path.join(root, 'state/portfolio'), 'project-manager') };
}

function controlledRunner(f, { supported = true, onAdmission } = {}) {
  const events = new Map();
  const starts = [];
  const inspect = (state, launch, landing) => events.set(launch.id, {
    id: launch.id, workspace: launch.cwd, status: state, ...(landing ? { subtasks: [
      { cwd: launch.cwd, ok: true, landing },
    ] } : {}),
  });
  const metaharness = metaharnessClient(f.root, {
    getOwner: () => ({ valid: true }), isEnabled: () => true,
    ...(supported ? { async admit(assignment) {
      assert.equal(assignment.projectId, projectId);
      assert.equal(assignment.brain, f.brain);
      assert.equal(assignment.source.path, f.source);
      await onAdmission?.();
    } } : {}),
    async runCommand(_plugin, { subcommand, args, cwd, projectRoot, assignment }) {
      if (subcommand === 'watch') {
        const id = args[0];
        return { ok: true, stdout: JSON.stringify({ ok: true, job: { id, operation: 'orchestrate' },
          orchestration: events.get(id) }) };
      }
      assert.equal(subcommand, 'orchestrate');
      assert.equal(projectRoot, cwd);
      assert.equal(args[args.indexOf('--cwd') + 1], cwd);
      const start = { id: `controlled-${starts.length + 1}`, cwd, brief: args[0], assignment };
      starts.push(start);
      inspect('waiting', start);
      return { ok: true, stdout: JSON.stringify({ ok: true, background: true, job: start.id }) };
    },
  });
  const run = (extra = {}) => runPortfolio({
    discover: f.discover, store: f.store(), metaharness, identify: projectIdentity(f.registrations), singlePass: true, ...extra,
  });
  return { inspect, starts, run };
}

test('real tracked docs stay in the source Git root and use source-relative paths', async t => {
  for (const name of ['portfolio-site', 'festech.live']) {
    await t.test(name, async t => {
      const f = setup(t, { name, split: false, second: true });
      const [repo] = f.discover();
      assert.equal(repo.ownership.source.path, repo.ownership.owner.path);
      const runner = controlledRunner(f, { supported: false });
      await runner.run();
      const [start] = runner.starts;
      assert.equal(start.cwd, f.source);
      assert.match(start.brief, /docs\/projects\/in-progress\/FIRST\/AUDIT\.md/);
      assert.match(start.brief, /docs\/projects\/archived\/FIRST/);
    });
  }
});

test('docs-only consolidation lands in the separate fixture Git remote and leaves zero public diff', async t => {
  const f = setup(t, { name: 'ssss', second: true });
  const runner = controlledRunner(f);
  await runner.run();
  const [launch] = runner.starts;
  const { assignment, brief } = launch;
  assert.deepEqual([assignment.stage, launch.cwd, assignment.source.base], ['consolidate', f.docs, f.sourceBase]);
  assert.equal(assignment.projects[0].suite.AUDIT, 'in-progress/FIRST/AUDIT.md');
  assert.equal(assignment.masterPath, 'in-progress/SSSS_MASTER');
  assert.deepEqual(assignment.archives, ['archived/FIRST', 'archived/SECOND']);
  assert.match(brief, /registered project brain/);
  assert.match(brief, /Every subtask must use this checkout/);
  assert.match(brief, /source code, configuration and tests.*read-only evidence/);
  assert.doesNotMatch(brief, /docs\/projects\/in-progress|docs\/projects\/archived/);

  mkdirSync(path.join(f.docs, 'archived'));
  for (const [from, name] of [['in-progress', 'FIRST'], ['planned', 'SECOND']]) {
    renameSync(path.join(f.docs, from, name), path.join(f.docs, 'archived', name));
    writeFileSync(path.join(f.docs, 'archived', name, 'ARCHIVED.md'), 'Successor SSSS_MASTER, 2026-12-06\n');
  }
  writeSuite(path.join(f.docs, assignment.masterPath));
  const landing = publish(f.docs, 'Consolidate fixture docs');
  runner.inspect('completed', launch, landing);
  await runner.run({ reconcileCampaign: true });
  const [saved] = f.store().read().jobs;
  assert.equal(saved.claimKey, JSON.stringify([projectId, 'FIRST']));
  assert.equal(saved.assignment.checkout.path, f.docs);
  assert.equal(saved.verifiedLanding.commit, landing.commit);
  assert.match(git(f.docs, 'ls-remote', 'origin', 'refs/heads/main'), new RegExp(landing.commit));
  assert.equal(git(f.docs, 'show', 'origin/main:archived/FIRST/ARCHIVED.md'), 'Successor SSSS_MASTER, 2026-12-06');
  assert.equal(git(f.source, 'rev-parse', 'origin/main'), f.sourceBase);
  assert.equal(git(f.source, 'diff', '--name-only', f.sourceBase), '');
  assert.equal(git(f.source, 'status', '--porcelain'), '');
  t.diagnostic(`Fixture docs origin/main ${landing.commit}; source origin/main ${f.sourceBase}; public source diff 0 paths`);
});

test('installed orchestration refuses an unsupported split before writing a claim or submitting', async t => {
  const f = setup(t, { name: 'total-recall', second: true });
  const runner = controlledRunner(f, { supported: false });
  const report = await runner.run();
  assert.equal(runner.starts.length, 0);
  assert.equal(f.store().read().jobs.length, 0);
  assert.match(report.repositories[0].projects[0].reason, /cannot enforce separate writable and read-only workspaces/);
  assert.ok(report.repositories[0].projects[0].reason.includes(f.docs));
  assert.match(report.repositories[0].projects[0].reason, /in-progress\/FIRST/);
});

test('discovers real linked owners only when registered and unambiguous; rejects invalid paths', async t => {
  await t.test('registered companion link', t => {
    const f = setup(t);
    const linked = path.join(f.root, 'registered-docs');
    renameSync(f.docs, linked);
    symlinkSync(linked, f.docs);
    assert.match(f.discover()[0].error, /unregistered linked/);
    f.registrations.push({ path: linked, name: 'registered-docs', enabled: true });
    assert.equal(f.discover({ repo: f.name })[0].ownership.owner.path, linked);
    const impostor = path.join(f.root, 'other-source');
    mkdirSync(path.join(impostor, 'docs'), { recursive: true });
    symlinkSync(linked, path.join(impostor, 'docs/projects'));
    f.registrations.push({ path: impostor, name: 'other-source', enabled: true });
    assert.match(f.discover({ repo: f.name })[0].error, /ambiguous/);
  });
  await t.test('wrong origin', t => {
    const f = setup(t);
    git(f.docs, 'remote', 'set-url', 'origin', path.join(f.root, 'app.git'));
    assert.match(f.discover()[0].error, /Cannot verify the private plan companion/);
  });
  await t.test('missing nested checkout or dangling link', t => {
    const f = setup(t);
    rmSync(f.docs, { recursive: true });
    assert.match(f.discover()[0].error, /Missing project docs/);
    symlinkSync(path.join(f.root, 'missing'), f.docs);
    assert.match(f.discover()[0].error, /Cannot resolve project docs.*ENOENT/);
  });
  await t.test('symlink input, even to a file inside the plan root', t => {
    const f = setup(t);
    rmSync(path.join(f.first, 'PRD.md'));
    symlinkSync('AUDIT.md', path.join(f.first, 'PRD.md'));
    const project = f.discover()[0].projects[0];
    assert.equal(project.issue, 'invalid-folder');
    assert.match(project.reason, /Unsafe or ambiguous plan input/);
  });
});

test('dirty, untracked and changed inputs are named before launch and preserved', async t => {
  const f = setup(t, { second: true });
  const runner = controlledRunner(f);
  const edited = path.join(f.first, 'PROJECT_TRACKER.md');
  appendFileSync(edited, '\n- [ ] Unsaved operator work');
  writeFileSync(path.join(f.first, 'local-evidence.md'), 'Untracked evidence\n');
  const report = await runner.run();
  const project = report.repositories[0].projects[0];
  assert.equal(project.status, 'prelaunch');
  assert.ok(project.reason.includes(f.docs));
  assert.match(project.reason, /PROJECT_TRACKER.md.*local-evidence.md/);
  assert.equal(runner.starts.length, 0);
  assert.match(readFileSync(edited, 'utf8'), /Unsaved operator work/);
  assert.equal(readFileSync(path.join(f.first, 'local-evidence.md'), 'utf8'), 'Untracked evidence\n');
  publish(f.docs);
  const [stale] = f.discover();
  appendFileSync(edited, '\n- [ ] Changed after discovery');
  publish(f.docs);
  assert.throws(() => prepareAssignment(stale, stale.projects, []), /HEAD changed/);
});

test('a missing open suite cannot silently drop out of consolidation when its tracked inputs were deleted', async t => {
  const f = setup(t, { second: true });
  const runner = controlledRunner(f);
  rmSync(path.join(f.docs, 'planned', 'SECOND'), { recursive: true });
  const report = await runner.run();
  assert.equal(runner.starts.length, 0);
  assert.match(report.repositories[0].projects[0].reason, /Pending plan inputs.*planned\/SECOND\/AUDIT.md/);
  rmSync(f.first, { recursive: true });
  assert.match(f.discover()[0].error, /Pending plan inputs.*in-progress\/FIRST\/AUDIT.md/);
});

test('a late input edit stops submission, preserves the edit and releases the provisional claim', async t => {
  const f = setup(t, { second: true });
  const tracker = path.join(f.first, 'PROJECT_TRACKER.md');
  let admission = 0;
  const runner = controlledRunner(f, { onAdmission() {
    if (++admission === 2) appendFileSync(tracker, '\n- [ ] Operator edit during admission');
  } });
  const report = await runner.run();
  assert.equal(admission, 2);
  assert.equal(runner.starts.length, 0);
  assert.equal(f.store().read().jobs.length, 0);
  assert.equal(report.repositories[0].projects[0].status, 'prelaunch');
  assert.match(report.repositories[0].projects[0].reason, /Pending plan inputs.*in-progress\/FIRST\/PROJECT_TRACKER.md/);
  assert.match(readFileSync(tracker, 'utf8'), /Operator edit during admission/);

  publish(f.docs);
  await runner.run();
  assert.equal(runner.starts.length, 1);
  assert.equal(f.store().read().jobs[0].assignment.checkout.path, f.docs);
});

test('mixed stages retain their owners across restart and retry after docs or source undo', async t => {
  const f = setup(t);
  const runner = controlledRunner(f);
  await runner.run();
  const [docs] = runner.starts;
  assert.equal(docs.assignment.stage, 'docs');
  assert.equal(docs.cwd, f.docs);
  await runner.run({ retryBlocked: true });
  assert.equal(runner.starts.length, 1, 'a held docs job prevents duplication after restart');
  const [held] = f.store().read().jobs;
  assert.equal(held.state, 'waiting');
  assert.equal(held.assignment.checkout.path, f.docs);

  appendFileSync(path.join(f.first, 'AUDIT.md'), '\nReconciled source tests.\n');
  const landed = publish(f.docs, 'Verified docs stage');
  runner.inspect('completed', docs, landed);
  await runner.run({ reconcileCampaign: true });
  assert.equal(f.store().read().jobs[0].verifiedLanding.commit, landed.commit);
  assert.equal(runner.starts.length, 1);

  git(f.docs, 'revert', '--no-edit', landed.commit);
  git(f.docs, 'push', 'origin', 'HEAD:refs/heads/main');
  const undone = await runner.run();
  assert.match(undone.repositories[0].projects[0].reason, /were undone/);
  assert.equal(runner.starts.length, 1);
  await runner.run({ retryBlocked: true });
  const retried = runner.starts[1];
  assert.equal(retried.cwd, f.docs);
  assert.equal(retried.assignment.stage, 'docs');
  assert.equal(f.store().read().jobs[1].claimKey, held.claimKey);

  appendFileSync(path.join(f.first, 'AUDIT.md'), '\nReviewed current plan after undo.\n');
  const restored = publish(f.docs, 'Reconciled plan after undo');
  runner.inspect('completed', retried, restored);
  await runner.run();
  const source = runner.starts[2];
  assert.equal(source.cwd, f.source);
  assert.equal(source.assignment.stage, 'source');
  assert.equal(source.assignment.docsLanding.commit, restored.commit);
  assert.equal(source.assignment.brain, f.brain);
  assert.deepEqual(source.assignment.readOnly, [{ path: f.docs, commit: restored.commit }]);
  assert.match(source.brief, new RegExp(restored.commit));
  assert.doesNotMatch(docs.brief, /Phase 3/);
  assert.equal(git(f.source, 'rev-parse', 'origin/main'), f.sourceBase);

  appendFileSync(path.join(f.source, 'app.mjs'), 'export const shipped = true;\n');
  const sourceLanding = publish(f.source, 'Verified source stage');
  runner.inspect('completed', source, sourceLanding);
  await runner.run({ reconcileCampaign: true });
  assert.equal(f.store().read().jobs[2].verifiedLanding.commit, sourceLanding.commit);

  git(f.source, 'revert', '--no-edit', sourceLanding.commit);
  git(f.source, 'push', 'origin', 'HEAD:refs/heads/main');
  const sourceUndone = await runner.run();
  assert.match(sourceUndone.repositories[0].projects[0].reason, /Landed source paths changed or were undone.*app.mjs/);
  assert.equal(runner.starts.length, 3, 'a reverted source landing cannot advance the tracker');
  await runner.run({ retryBlocked: true });
  const sourceRetry = runner.starts[3];
  assert.equal(sourceRetry.cwd, f.source);
  assert.equal(sourceRetry.assignment.stage, 'source');
  assert.equal(sourceRetry.assignment.docsLanding.commit, restored.commit);
  assert.equal(f.store().read().jobs[3].claimKey, held.claimKey);

  appendFileSync(path.join(f.source, 'app.mjs'), 'export const shipped = true;\n');
  const newSourceLanding = publish(f.source, 'Verified source retry');
  runner.inspect('completed', sourceRetry, newSourceLanding);
  await runner.run();
  const tracker = runner.starts[4];
  assert.equal(tracker.cwd, f.docs);
  assert.equal(tracker.assignment.stage, 'tracker');
  assert.deepEqual(tracker.assignment.readOnly, [{ path: f.source, commit: newSourceLanding.commit }]);
  assert.match(tracker.brief, new RegExp(newSourceLanding.commit));
  assert.equal(f.store().read().jobs[3].verifiedLanding.commit, newSourceLanding.commit);
});

test('a remote commit that changed source is insufficient evidence for a docs stage', async t => {
  const f = setup(t, { split: false });
  const runner = controlledRunner(f);
  await runner.run();
  appendFileSync(path.join(f.source, 'app.mjs'), 'export const accidental = true;\n');
  appendFileSync(path.join(f.first, 'AUDIT.md'), '\nUpdated plan.\n');
  const landing = publish(f.source, 'Wrongly scoped docs result');
  runner.inspect('completed', runner.starts[0], landing);
  const report = await runner.run();
  assert.match(report.repositories[0].projects[0].reason, /outside its approved project folders/);
  assert.equal(runner.starts.length, 1);
  assert.equal(f.store().read().jobs[0].verifiedLanding, undefined);
});

test('a claimed owner cannot be replaced on a retry', async t => {
  const f = setup(t);
  const runner = controlledRunner(f);
  await runner.run();
  const [docs] = runner.starts;
  const old = path.join(f.root, 'old-plans');
  renameSync(f.docs, old);
  git(f.root, 'clone', path.join(f.root, 'app-projects.git'), f.docs);
  await runner.run({ retryBlocked: true });
  assert.equal(runner.starts.length, 1);
  // Same remote and pathname, different checkout metadata. The saved authorization belongs to the first checkout.
  runner.inspect('failed', docs);
  const report = await runner.run({ retryBlocked: true });
  assert.equal(runner.starts.length, 1);
  assert.match(report.repositories[0].projects[0].reason, /recorded stage owner/);
});
