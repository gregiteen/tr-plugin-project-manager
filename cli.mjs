#!/usr/bin/env node
import path from 'node:path';
import { parseArgs } from 'node:util';
import { hostCore } from './host.mjs';
import { discoverPortfolio, projectIdentity } from './portfolio.mjs';
import { eligibleProjects, initialState, portfolioReport, runPortfolio, stopPortfolio } from './coordinator.mjs';
import { metaharnessClient } from './metaharness.mjs';
import { verifyProject } from './verify.mjs';

const [{ globalBrainDirFor, readBrainToggles, readRegisteredProjects }, { PluginStateStore }] =
  await Promise.all([hostCore('brain-registry'), hostCore('plugin-state-store')]);

const scope = {
  repo: { type: 'string' },
  repos: { type: 'string', multiple: true },
  'exclude-repos': { type: 'string', multiple: true },
  project: { type: 'string' },
  json: { type: 'boolean' },
};
const commands = {
  status: scope,
  plan: scope,
  verify: { ...scope, node: { type: 'string' } },
  run: { ...scope, execute: { type: 'boolean' }, once: { type: 'boolean' }, background: { type: 'boolean' }, 'retry-blocked': { type: 'boolean' }, 'replace-campaign': { type: 'boolean' } },
  reconcile: { json: { type: 'boolean' } },
  stop: { json: { type: 'boolean' } },
};

function parseRepoList(entries) {
  if (!entries?.length) return undefined;
  const list = entries.flatMap(entry => String(entry).split(',')).map(item => item.trim()).filter(Boolean);
  return list.length ? [...new Set(list)] : undefined;
}

function isDetailedScope(scopeValue) {
  return Boolean(scopeValue?.repo || scopeValue?.repos?.length || scopeValue?.excludeRepos?.length || scopeValue?.project);
}

function registered() {
  const globalBrain = globalBrainDirFor();
  const toggles = readBrainToggles(globalBrain, { strict: true });
  return readRegisteredProjects(globalBrain).map(record => {
    if (typeof record.brainDir !== 'string' || !path.isAbsolute(record.brainDir)) throw new Error('Invalid registered brain directory');
    return { ...record, enabled: toggles[path.resolve(record.brainDir)] !== false };
  });
}

function summary(result) {
  const { repositories, projects } = result.totals;
  const counts = result.statusCounts.filter(row => row.count).map(row => `${row.count} ${row.label.toLowerCase()}`);
  return `${repositories} repositories, ${projects} projects.${counts.length ? ` ${counts.join(', ')}.` : ''}`;
}

function outputReport(result, detailed) {
  if (detailed) return result;
  return { ...result, repositories: result.repositories.map(row => ({
    name: row.name, path: row.path, error: row.error,
    projects: row.projects.map(({ name, lane, state, status, statusLabel, statusReason, reason, tasks, job }) =>
      ({ name, lane, state, status, statusLabel, statusReason, reason, tasks, job })),
  })) };
}

async function requireLocalTaskPlacement() {
  const [{ getPlugin }, { readPluginRecord }, { loadPluginModule }] =
    await Promise.all([hostCore('plugin-loader'), hostCore('plugin-store'), hostCore('plugin-runtime')]);
  const owner = getPlugin('project-manager', process.cwd());
  const selected = owner?.valid ? readPluginRecord(owner)?.task_nodes?.reconcile : null;
  if (!selected) throw new Error('Place Project Manager reconciliation on one daemon node before changing execution state.');
  const mesh = await loadPluginModule('mesh', 'mesh');
  if (typeof mesh.ensureMeshStatus === 'function') await mesh.ensureMeshStatus();
  const self = mesh.getMeshSelf();
  if (!self?.hostname || selected !== self.hostname) throw new Error(`Run Project Manager execution commands on ${selected}.`);
}

export async function run(argv = []) {
  const [subcommand = 'status', ...args] = argv.slice(3);
  const json = args.includes('--json');
  try {
    if (args.includes('--help') || subcommand === 'help' || subcommand === '--help') {
      console.log('Usage: total-recall project-manager <status|plan|verify|run|reconcile|stop> [--json]\nScope: --repo <name>, --repos <a,b,tr-plugin-*>, --exclude-repos <a,b>, --project <name>.\nVerify: supply --repo, --project and the sanctioned --node for focused Code Quality gates.\nRun: add --execute to dispatch Metaharness; use --once for one pass, --background for selected-node reconciliation, or --replace-campaign to narrow an active campaign.');
      return;
    }
    if (!Object.hasOwn(commands, subcommand)) throw new Error(`Unknown Project Manager command ${subcommand}`);
    const { values } = parseArgs({ args, options: commands[subcommand] });
    if ((values.once || values.background || values['retry-blocked'] || values['replace-campaign']) && !values.execute) throw new Error('Pass --execute to change orchestration state');
    const store = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'portfolio'), 'project-manager');
    if (subcommand === 'stop') {
      await requireLocalTaskPlacement();
      if (stopPortfolio(store).busy) throw new Error('Project Manager is reconciling now. Retry after the current pass.');
      console.log(json ? JSON.stringify({ ok: true, campaign: null }) : 'Project Manager background reconciliation is stopped.');
      return;
    }
    const repos = parseRepoList(values.repos);
    const excludeRepos = parseRepoList(values['exclude-repos']);
    const selected = {
      ...(values.repo ? { repo: values.repo } : {}),
      ...(repos ? { repos } : {}),
      ...(excludeRepos ? { excludeRepos } : {}),
      ...(values.project ? { project: values.project } : {}),
    };
    let registrations;
    let identity;
    const registry = () => registrations ??= registered();
    const identify = id => (identity ??= projectIdentity(registry()))(id);
    const discover = scope => discoverPortfolio(registry(), scope);
    if (subcommand === 'verify') {
      const verification = await verifyProject(discover, { ...selected, node: values.node });
      console.log(json ? JSON.stringify(verification)
        : `${verification.project} on ${verification.node}: ${verification.ok ? 'passed' : 'failed'} (Code Quality ${verification.receipt?.runId ?? 'receipt unavailable'}).`);
      if (!verification.ok) process.exitCode = verification.exitCode || 1;
      return;
    }
    let result;
    if (subcommand === 'reconcile' || subcommand === 'run' && values.execute) {
      const controller = new AbortController();
      const stop = () => controller.abort();
      process.once('SIGTERM', stop);
      process.once('SIGINT', stop);
      try {
        result = await runPortfolio({ discover, store, metaharness: metaharnessClient(),
          signal: controller.signal, singlePass: subcommand === 'reconcile' || values.once || values.background,
          scope: selected, identify, authorize: requireLocalTaskPlacement, reconcileCampaign: subcommand === 'reconcile',
          retryBlocked: values['retry-blocked'], replaceCampaign: Boolean(values['replace-campaign']),
          campaign: values.background ? { scope: selected, startedAt: new Date().toISOString() } : undefined,
          onEvent: event => { if (!json) console.error(`${event.project} ${event.state}${event.job ? ` · ${event.job}` : ''}`); },
        });
      } finally {
        process.off('SIGTERM', stop);
        process.off('SIGINT', stop);
      }
      if (result.idle) {
        console.log(JSON.stringify({ ok: true, status: 'idle', campaign: result.campaign ?? null,
          ...(result.execution ? { execution: result.execution } : {}) }));
        return;
      }
      if (result.busy) {
        console.log(json ? JSON.stringify({ ok: true, busy: true }) : 'Project Manager is already reconciling.');
        if (subcommand === 'run') process.exitCode = 2;
        return;
      }
      if (subcommand === 'reconcile' && !result.campaign) {
        console.log(JSON.stringify({ ok: true, status: 'reconciled', campaign: null }));
        return;
      }
    } else {
      const state = store.read(initialState());
      result = portfolioReport(discover(selected), state, { identify, execution: metaharnessClient().availability() });
      if (subcommand === 'plan' || subcommand === 'run') {
        result.next = eligibleProjects(result, state, identify)
          .map(({ project, repository }) => ({ repository: repository.name, project: project.name, next: project.tasks.next }));
      }
    }
    const detailScope = subcommand === 'reconcile' ? result.campaign?.scope : selected;
    if (json) console.log(JSON.stringify(outputReport(result, isDetailedScope(detailScope))));
    else {
      console.log(summary(result));
      if (result.execution?.reason) console.log(result.execution.reason);
      const jobs = Object.entries(result.jobCounts).filter(([, count]) => count);
      if (jobs.length) console.log(jobs.map(([state, count]) => `${count} ${count === 1 ? 'job' : 'jobs'} ${state}`).join(', ') + '.');
      for (const repo of result.repositories) {
        if (repo.error) console.log(`${repo.name} · ${repo.error}`);
        for (const project of repo.projects.filter(item => item.status !== 'complete' || item.job)) {
          const reason = project.statusReason || project.reason || project.tasks?.next;
          const job = project.job?.id ? ` · Job ${project.job.id} (${project.job.state})` : '';
          console.log(`${repo.name} / ${project.name} · ${project.statusLabel}${reason ? ` · ${reason}` : ''}${job}`);
        }
      }
    }
    if (subcommand === 'run' && values.execute && !values.once && !values.background && !result.complete) process.exitCode = 2;
  } catch (error) {
    if (json) console.log(JSON.stringify({ ok: false, plugin: 'project-manager', error: error.message }));
    else console.error(`Project Manager: ${error.message}`);
    process.exitCode = 1;
  }
}

export default run;
