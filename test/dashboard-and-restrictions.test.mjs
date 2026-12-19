import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  ORCHESTRATOR_RESTRICTIONS,
  assertSingleRepoScope,
  eligibleProjects,
  initialState,
  holdWorkspace,
  isBlockedWorkspace,
  portfolioReport,
  setAutoAdvance,
  setRepositoryAutoAdvance,
} from '../coordinator.mjs';
import { discoverPortfolio } from '../portfolio.mjs';
import { collectRepoTelemetry } from '../telemetry.mjs';

function tempDir(t, prefix = 'pm-upgrade-') {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('portfolio normalizes legacy kebab-case filenames, bullet action logs, progress percent, and verification gaps', t => {
  const root = tempDir(t);
  const repo = path.join(root, 'app');

  // Legacy kebab-case folder with underscore filenames + DEV_PLAN.md + bullet Action Log
  const legacy = path.join(repo, 'docs/projects/completed/auto-update');
  fs.mkdirSync(legacy, { recursive: true });
  fs.writeFileSync(path.join(legacy, 'AUTO_UPDATE_AUDIT.md'), '**Audit Status**: Complete\n');
  fs.writeFileSync(path.join(legacy, 'AUTO_UPDATE_PRD.md'), 'PRD\nDeploy: none\n');
  fs.writeFileSync(path.join(legacy, 'AUTO_UPDATE_ARCHITECTURE.md'), 'Arch\n');
  fs.writeFileSync(path.join(legacy, 'AUTO_UPDATE_DEV_PLAN.md'), 'Plan\n');
  fs.writeFileSync(path.join(legacy, 'AUTO_UPDATE_PROJECT_TRACKER.md'), [
    '## Verification',
    '- [x] Verified auto-update tests',
    '## Action Log',
    '- 2026-10-15 — Codex: Ran auto-update suite, 12/12 passed and verified.',
  ].join('\n'));

  // Active project with 1 of 4 done => 25%
  const active = path.join(repo, 'docs/projects/in-progress/MAIN_PLAN');
  fs.mkdirSync(active, { recursive: true });
  fs.writeFileSync(path.join(active, 'MAIN_PLAN_AUDIT.md'), 'Audit\n');
  fs.writeFileSync(path.join(active, 'MAIN_PLAN_PRD.md'), 'PRD\n');
  fs.writeFileSync(path.join(active, 'MAIN_PLAN_ARCHITECTURE.md'), 'Arch\n');
  fs.writeFileSync(path.join(active, 'MAIN_PLAN_DEVELOPMENT_PLAN.md'), 'Plan\n');
  fs.writeFileSync(path.join(active, 'MAIN_PLAN_PROJECT_TRACKER.md'), [
    '- [x] Task 1',
    '- [ ] Task 2',
    '- [ ] Task 3',
    '- [ ] Task 4',
  ].join('\n'));

  // Completed project with missing audit status and no action log => explicit verificationGaps
  const incomplete = path.join(repo, 'docs/projects/completed/OLD_JOB');
  fs.mkdirSync(incomplete, { recursive: true });
  fs.writeFileSync(path.join(incomplete, 'OLD_JOB_PRD.md'), 'PRD\n');
  fs.writeFileSync(path.join(incomplete, 'OLD_JOB_PROJECT_TRACKER.md'), '- [x] Done\n');

  const [discovered] = discoverPortfolio([{ name: 'app', path: repo, enabled: true }]);
  const byName = Object.fromEntries(discovered.projects.map(p => [p.name, p]));

  assert.equal(byName['auto-update'].state, 'complete');
  assert.equal(byName['auto-update'].tasks.percent, 100);
  assert.deepEqual(byName['auto-update'].verificationGaps, []);

  assert.equal(byName.MAIN_PLAN.tasks.done, 1);
  assert.equal(byName.MAIN_PLAN.tasks.total, 4);
  assert.equal(byName.MAIN_PLAN.tasks.percent, 25);

  assert.equal(byName.OLD_JOB.issue, 'needs-verification');
  assert.ok(byName.OLD_JOB.verificationGaps.some(g => g.includes('missing AUDIT')));
  assert.ok(byName.OLD_JOB.verificationGaps.some(g => g.includes('no verified Action Log entry')));
});

test('coordinator enforces blocked workspaces, single-repo scope, auto-advance toggle, and 30m dedup', t => {
  const root = tempDir(t);
  const held = path.join(root, 'held-app');
  const active = path.join(root, 'good-app');
  for (const repo of [held, active]) {
    const folder = path.join(repo, 'docs/projects/in-progress/PLAN');
    fs.mkdirSync(folder, { recursive: true });
    for (const [k, v] of Object.entries({
      AUDIT: 'Audit', PRD: 'PRD\nDeploy: none', ARCHITECTURE: 'Arch',
      DEVELOPMENT_PLAN: 'Plan', PROJECT_TRACKER: '- [ ] Work item',
    })) fs.writeFileSync(path.join(folder, `PLAN_${k}.md`), v);
  }

  const policy = {...initialState(), blockedWorkspaces: ['held-app']};
  assert.equal(isBlockedWorkspace(held, policy), true);
  assert.equal(isBlockedWorkspace(active, policy), false);
  assert.throws(() => assertSingleRepoScope('Update tr-plugin-a, tr-plugin-b, and tr-plugin-c together'), /Multi-repo batch rejected/);
  assert.doesNotThrow(() => assertSingleRepoScope('Update tr-plugin-project-manager only'));

  const repos = discoverPortfolio([
    { name: 'held-app', path: held, enabled: true },
    { name: 'good-app', path: active, enabled: true },
  ]);

  let saved = initialState();
  const store = { read: () => structuredClone(saved), write: next => { saved = structuredClone(next); } };
  assert.deepEqual(holdWorkspace(store, 'HELD-APP').state.blockedWorkspaces, ['held-app']);
  assert.deepEqual(holdWorkspace(store, 'held-app').state.blockedWorkspaces, ['held-app']);
  assert.throws(() => holdWorkspace(store, '../other'), /basename/);
  const goodProjectId = repos.find(r => r.name === 'good-app').projects[0].id;

  // Toggle auto-advance ON then OFF
  setAutoAdvance(store, goodProjectId, true);
  let report = portfolioReport(repos, store.read());
  assert.equal(report.restrictions.summary, ORCHESTRATOR_RESTRICTIONS.summary);
  const heldProject = report.repositories.find(r => r.name === 'held-app').projects[0];
  const goodProj = report.repositories.find(r => r.name === 'good-app').projects[0];
  assert.equal(heldProject.status, 'on-hold');
  assert.match(heldProject.reason, /blocked by orchestrator policy/i);
  assert.equal(goodProj.autoAdvance, true);
  assert.equal(eligibleProjects(report, store.read(), id => id, { requireAutoAdvance: true }).length, 1);

  setAutoAdvance(store, goodProjectId, false);
  report = portfolioReport(repos, store.read());
  assert.equal(report.repositories.find(r => r.name === 'good-app').projects[0].autoAdvance, false);
  assert.equal(eligibleProjects(report, store.read(), id => id, { requireAutoAdvance: true }).length, 0);

  // 30m recent-completion deduplication
  const now = Date.now();
  const dedupState = {
    ...initialState(), blockedWorkspaces: ['held-app'],
    jobs: [{
      project: goodProjectId,
      claimKey: goodProjectId,
      revision: goodProj.revision,
      state: 'finished',
      settledAt: new Date(now - 5 * 60 * 1000).toISOString(),
      closure: { state: 'complete', terminal: true },
    }],
  };
  assert.equal(eligibleProjects(report, dedupState, id => id, { now }).length, 0);
});

test('repository-wide auto-advance: repo on enables its projects, repo off exempts them, project opt-out still wins', t => {
  const root = tempDir(t);
  const make = (repoName, projectNames) => {
    const repo = path.join(root, repoName);
    for (const projectName of projectNames) {
      const folder = path.join(repo, `docs/projects/in-progress/${projectName}`);
      fs.mkdirSync(folder, { recursive: true });
      for (const [k, v] of Object.entries({
        AUDIT: 'Audit', PRD: 'PRD\nDeploy: none', ARCHITECTURE: 'Arch',
        DEVELOPMENT_PLAN: 'Plan', PROJECT_TRACKER: '- [ ] Work item',
      })) fs.writeFileSync(path.join(folder, `${projectName}_${k}.md`), v);
    }
    return repo;
  };
  const alpha = make('alpha', ['ALPHA_A', 'ALPHA_B']);
  const beta = make('beta', ['BETA_A']);
  const repos = discoverPortfolio([
    { name: 'alpha', path: alpha, enabled: true },
    { name: 'beta', path: beta, enabled: true },
  ]);
  let saved = initialState();
  const store = { read: () => structuredClone(saved), write: next => { saved = structuredClone(next); } };
  const alphaRepo = repos.find(r => r.name === 'alpha');
  const betaRepo = repos.find(r => r.name === 'beta');
  const alphaProjectId = name => alphaRepo.projects.find(p => p.name === name).id;
  const betaProjectId = betaRepo.projects.find(p => p.name === 'BETA_A').id;
  const repoKey = repo => repositoryKeyFor(repo);

  // Repo ON: every project in that repository advances; the other repository does not.
  setRepositoryAutoAdvance(store, [repoKey(alphaRepo)], true);
  let report = portfolioReport(repos, store.read());
  assert.equal(report.repositories.find(r => r.name === 'alpha').projects.every(p => p.autoAdvance), true);
  assert.equal(report.repositories.find(r => r.name === 'beta').projects.every(p => p.autoAdvance === false), true);
  assert.deepEqual(eligibleProjects(report, store.read(), id => id, { requireAutoAdvance: true }).map(({ project }) => project.name).sort(), ['ALPHA_A', 'ALPHA_B']);

  // Project opt-out under a repo left ON: that project is exempt, the sibling still advances.
  setAutoAdvance(store, alphaProjectId('ALPHA_B'), false);
  report = portfolioReport(repos, store.read());
  assert.equal(report.repositories.find(r => r.name === 'alpha').projects.find(p => p.name === 'ALPHA_B').autoAdvance, false);
  assert.equal(report.repositories.find(r => r.name === 'alpha').projects.find(p => p.name === 'ALPHA_A').autoAdvance, true);
  assert.deepEqual(eligibleProjects(report, store.read(), id => id, { requireAutoAdvance: true }).map(({ project }) => project.name), ['ALPHA_A']);

  // Repo OFF: every project without an explicit project setting is exempt; an explicit project ON still wins.
  setRepositoryAutoAdvance(store, [repoKey(alphaRepo), repoKey(betaRepo)], false);
  setAutoAdvance(store, betaProjectId, true);
  report = portfolioReport(repos, store.read());
  assert.equal(report.repositories.find(r => r.name === 'alpha').projects.find(p => p.name === 'ALPHA_A').autoAdvance, false);
  assert.equal(report.repositories.find(r => r.name === 'beta').projects.find(p => p.name === 'BETA_A').autoAdvance, true);
  assert.deepEqual(eligibleProjects(report, store.read(), id => id, { requireAutoAdvance: true }).map(({ project }) => project.name), ['BETA_A']);
});

function repositoryKeyFor(repo) {
  return JSON.parse(repo.projects[0].id)[0];
}

test('collectRepoTelemetry reads version, dirty state, branch, commits, worktrees, and publish status', async t => {
  const root = tempDir(t);
  const nonGit = path.join(root, 'notes');
  fs.mkdirSync(nonGit);
  const nonGitMeta = await collectRepoTelemetry(nonGit);
  assert.equal(nonGitMeta.isGit, false);

  const repo = path.join(root, 'pkg');
  fs.mkdirSync(repo);
  fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ name: 'demo-pkg', version: '1.2.3', private: false }));
  execFileSync('git', ['init', '-b', 'main'], { cwd: repo, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: repo, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: repo, stdio: 'ignore' });
  execFileSync('git', ['add', 'package.json'], { cwd: repo, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'Initial release'], { cwd: repo, stdio: 'ignore' });
  execFileSync('git', ['tag', 'v1.2.3'], { cwd: repo, stdio: 'ignore' });

  const clean = await collectRepoTelemetry(repo);
  assert.equal(clean.isGit, true);
  assert.equal(clean.version, '1.2.3');
  assert.equal(clean.branch, 'main');
  assert.equal(clean.dirty, false);
  assert.equal(clean.publishStatus.state, 'tagged');
  assert.equal(clean.latestCommits[0].subject, 'Initial release');
  assert.equal(clean.worktrees.length, 1);

  fs.writeFileSync(path.join(repo, 'untracked.txt'), 'hello');
  const dirty = await collectRepoTelemetry(repo);
  assert.equal(dirty.dirty, true);
  assert.equal(dirty.untracked, 1);
  assert.equal(dirty.publishStatus.state, 'dirty');
});
