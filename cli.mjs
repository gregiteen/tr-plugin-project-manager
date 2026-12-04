#!/usr/bin/env node
import path from 'node:path';
import { parseArgs } from 'node:util';
import { hostCore } from './host.mjs';
import { discoverPortfolio } from './portfolio.mjs';
import { initialState, portfolioReport, runPortfolio } from './coordinator.mjs';
import { metaharnessClient } from './metaharness.mjs';
import { createVerificationReceipt, validateVerificationReceipt } from './verification.mjs';

const [{ globalBrainDirFor, readBrainToggles, readRegisteredProjects }, { PluginStateStore }] =
  await Promise.all([hostCore('brain-registry'), hostCore('plugin-state-store')]);

const scope = { repo: { type: 'string' }, project: { type: 'string' }, json: { type: 'boolean' } };
const commands = {
  status: scope,
  plan: scope,
  verify: scope,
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
      console.log('Usage: total-recall project-manager <status|plan|verify|run|reconcile|stop> [--json]\nVerify one selected project against its latest terminal Metaharness job without dispatching work. Run: add --execute to dispatch Metaharness; use --once for one pass or --background for selected-node reconciliation.');
      return;
    }
    if (!Object.hasOwn(commands, subcommand)) throw new Error(`Unknown Project Manager command ${subcommand}`);
    const { values } = parseArgs({ args, options: commands[subcommand] });
    if ((values.once || values.background || values['retry-blocked']) && !values.execute) throw new Error('Pass --execute to change orchestration state');
    if (values.background) await requireLocalTaskPlacement();
    const stateRoot = path.join(globalBrainDirFor(), 'config', 'project-manager');
    const store = new PluginStateStore(path.join(stateRoot, 'portfolio'), 'project-manager');
    const receiptStore = new PluginStateStore(path.join(stateRoot, 'verification', 'receipts'), 'project-manager');
    const state = store.read(initialState());
    if (subcommand === 'verify') {
      if (!values.repo || !values.project) throw new Error('Use verify --repo <registered-repository> --project <project-folder>.');
      const repositories = discoverPortfolio(registered(), { repo: values.repo, project: values.project });
      const matches = repositories.flatMap(repository => repository.projects.map(project => ({ repository, project })));
      if (matches.length !== 1) throw new Error(`Expected one selected project suite; found ${matches.length}.`);
      const { repository, project } = matches[0];
      const job = state.jobs.findLast(item => item.project === project.id && item.id);
      if (!job) throw new Error('No recorded Metaharness job is available for this project. The verifier will not infer success from documents alone.');
      const metaharness = metaharnessClient();
      const observed = await metaharness.inspect(job.id);
      if (['running', 'waiting'].includes(observed.state)) {
        console.log(JSON.stringify({ ok: false, state: observed.state, job: job.id, reason: observed.reason ?? 'Metaharness job is not terminal.' }));
        process.exitCode = 2;
        return;
      }
      const receipt = createVerificationReceipt({ repository, project, jobId: job.id, observed });
      receiptStore.append(receipt, { idempotencyKey: receipt.id });
      const persisted = receiptStore.read([]).find(item => item?.id === receipt.id) ?? receipt;
      job.state = observed.state;
      job.terminalState = observed.terminalState ?? observed.state;
      job.terminalAt = new Date().toISOString();
      if (observed.branch) job.branch = observed.branch;
      if (observed.commit) job.commit = observed.commit;
      job.verificationReceiptId = receipt.id;
      const validation = validateVerificationReceipt(persisted, repository, project);
      job.verificationFresh = persisted.fingerprintsCaptured === true;
      job.verificationPassed = validation.valid;
      if (!validation.valid) job.reason = validation.reason;
      else delete job.reason;
      store.write(state);
      console.log(JSON.stringify({ ok: validation.valid, repository: repository.path, project: project.name,
        job: job.id, terminalState: job.terminalState, receipt: receipt.id, verification: validation }));
      if (!validation.valid) process.exitCode = 2;
      return;
    }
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
    let result = portfolioReport(discover(), state, { receipts: receiptStore.read([]) });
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
        result = await runPortfolio({ discover, store, receiptStore, metaharness: metaharnessClient(),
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
