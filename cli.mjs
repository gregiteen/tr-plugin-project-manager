#!/usr/bin/env node
import path from 'node:path';
import { parseArgs } from 'node:util';
import { hostCore } from './host.mjs';
import { discoverPortfolio } from './portfolio.mjs';
import { initialState, portfolioReport, runPortfolio } from './coordinator.mjs';
import { metaharnessClient } from './metaharness.mjs';

const [{ globalBrainDirFor, readBrainToggles, readRegisteredProjects }, { PluginStateStore }] =
  await Promise.all([hostCore('brain-registry'), hostCore('plugin-state-store')]);

const scope = { repo: { type: 'string' }, project: { type: 'string' }, json: { type: 'boolean' } };
const commands = {
  status: scope,
  plan: scope,
  run: { ...scope, execute: { type: 'boolean' }, once: { type: 'boolean' }, background: { type: 'boolean' }, 'retry-blocked': { type: 'boolean' } },
  reconcile: { json: { type: 'boolean' } },
  stop: { json: { type: 'boolean' } },
};

function registered() {
  const globalBrain = globalBrainDirFor();
  const toggles = readBrainToggles(globalBrain, { strict: true });
  return readRegisteredProjects(globalBrain).map(record => {
    if (typeof record.brainDir !== 'string' || !path.isAbsolute(record.brainDir)) throw new Error('Invalid registered brain directory');
    return { ...record, enabled: toggles[path.resolve(record.brainDir)] !== false };
  });
}

function summary(result) {
  const { repositories, projects, complete, ready, running, blocked } = result.totals;
  return `${repositories} repositories, ${projects} projects. ${complete} complete, ${ready} ready, ${running} running, ${blocked} blocked.`;
}

function outputReport(result, detailed) {
  if (detailed) return result;
  return { ...result, repositories: result.repositories.map(row => ({
    name: row.name, path: row.path, error: row.error,
    projects: row.projects.map(({ name, lane, state, reason, tasks, job }) => ({ name, lane, state, reason, tasks, job })),
  })) };
}

async function requireLocalTaskPlacement() {
  const [{ getPlugin }, { readPluginRecord }, { getMeshSelf }] =
    await Promise.all([hostCore('plugin-loader'), hostCore('plugin-store'), hostCore('mesh')]);
  const owner = getPlugin('project-manager', process.cwd());
  const node = getMeshSelf()?.hostname;
  if (!owner?.valid || !node || readPluginRecord(owner)?.task_nodes?.reconcile !== node) {
    throw new Error('Place Project Manager reconciliation on this daemon node before starting a background run.');
  }
}

export async function run(argv = []) {
  const [subcommand = 'status', ...args] = argv.slice(3);
  const json = args.includes('--json');
  try {
    if (args.includes('--help') || subcommand === 'help' || subcommand === '--help') {
      console.log('Usage: total-recall project-manager <status|plan|run|reconcile|stop> [--json]\nRun: add --execute to dispatch Metaharness; use --once for one pass or --background for selected-node reconciliation.');
      return;
    }
    if (!Object.hasOwn(commands, subcommand)) throw new Error(`Unknown Project Manager command ${subcommand}`);
    const { values } = parseArgs({ args, options: commands[subcommand] });
    if ((values.once || values.background || values['retry-blocked']) && !values.execute) throw new Error('Pass --execute to change orchestration state');
    if (values.background) await requireLocalTaskPlacement();
    const store = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'portfolio'), 'project-manager');
    const state = store.read(initialState());
    if (subcommand === 'stop') {
      const current = portfolioReport([], state);
      if (current.coordinator?.alive) throw new Error('Project Manager is reconciling now. Retry after the current pass.');
      if (state.campaign) store.write({ ...state, campaign: null });
      console.log(json ? JSON.stringify({ ok: true, campaign: null }) : 'Project Manager background reconciliation is stopped.');
      return;
    }
    if (subcommand === 'reconcile' && !state.campaign) {
      console.log(json ? JSON.stringify({ ok: true, campaign: null }) : 'No Project Manager background run is enabled.');
      return;
    }
    const selected = subcommand === 'reconcile' ? state.campaign.scope : { repo: values.repo, project: values.project };
    const discover = () => discoverPortfolio(registered(), selected);
    let result = portfolioReport(discover(), state);
    if (subcommand === 'reconcile' && result.coordinator?.alive) {
      console.log(json ? JSON.stringify({ ok: true, busy: true }) : 'Project Manager is already reconciling.');
      return;
    }
    if (subcommand === 'reconcile' || subcommand === 'run' && values.execute && !result.complete) {
      const controller = new AbortController();
      const stop = () => controller.abort();
      process.once('SIGTERM', stop);
      process.once('SIGINT', stop);
      try {
        result = await runPortfolio({ discover, store, metaharness: metaharnessClient(),
          signal: controller.signal, singlePass: subcommand === 'reconcile' || values.once || values.background,
          retryBlocked: values['retry-blocked'],
          campaign: values.background ? { scope: selected, startedAt: new Date().toISOString() } : undefined,
          onEvent: event => { if (!json) console.error(`${event.project} ${event.state}${event.job ? ` · ${event.job}` : ''}`); },
        });
      } finally {
        process.off('SIGTERM', stop);
        process.off('SIGINT', stop);
      }
    }
    if (subcommand === 'plan' || subcommand === 'run' && !values.execute) {
      result.next = result.repositories.flatMap(repo => repo.projects.filter(project => project.state === 'ready')
        .map(project => ({ repository: repo.name, project: project.name, next: project.tasks.next })));
    }
    if (json) console.log(JSON.stringify(outputReport(result, Boolean(selected.repo || selected.project))));
    else {
      console.log(summary(result));
      for (const repo of result.repositories) {
        if (repo.error) console.log(`${repo.name} · ${repo.error}`);
        for (const project of repo.projects.filter(item => item.state !== 'complete')) {
          console.log(`${repo.name} / ${project.name} · ${project.state}${project.reason || project.tasks?.next ? ` · ${project.reason || project.tasks.next}` : ''}`);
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
