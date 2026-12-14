#!/usr/bin/env node
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import fs, { realpathSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { hostCore } from './host.mjs';
import { discoverPortfolio, projectIdentity } from './portfolio.mjs';
import { eligibleProjects, initialState, portfolioReport, runPortfolio, stopPortfolio } from './coordinator.mjs';
import { metaharnessClient } from './metaharness.mjs';
import { verifyProject } from './verify.mjs';

const [{ globalBrainDirFor, readBrainToggles, readRegisteredProjects }, { PluginStateStore }] =
  await Promise.all([hostCore('brain-registry'), hostCore('plugin-state-store')]);

const scope = { repo: { type: 'string' }, project: { type: 'string' }, json: { type: 'boolean' } };
const readScope = { ...scope, checkout: { type: 'string' } };
const commands = {
  status: readScope,
  plan: readScope,
  log: { ...readScope, action: { type: 'string' }, verification: { type: 'string' }, actor: { type: 'string' } },
  verify: { ...scope, node: { type: 'string' } },
  run: { ...scope, execute: { type: 'boolean' }, once: { type: 'boolean' }, background: { type: 'boolean' },
    'retry-blocked': { type: 'boolean' }, objective: { type: 'string' } },
  reconcile: { json: { type: 'boolean' } },
  stop: { json: { type: 'boolean' } },
};

function localCheckout(input) {
  if (!input.trim()) throw new Error('--checkout requires a local Git checkout path.');
  try {
    const cwd = realpathSync(input);
    const env = { ...process.env };
    for (const name of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR']) delete env[name];
    return realpathSync(execFileSync('total-recall', ['git', '-C', cwd, 'rev-parse', '--show-toplevel'],
      { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\r?\n$/, ''));
  } catch {
    throw new Error(`Cannot resolve a local Git checkout from ${JSON.stringify(input)}.`);
  }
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
    projects: row.projects.map(({ name, lane, state, status, statusLabel, statusReason, reason, tasks, job, closure }) =>
      ({ name, lane, state, status, statusLabel, statusReason, reason, tasks, job, closure })),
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
      console.log('Usage: total-recall project-manager <status|plan|log|verify|run|reconcile|stop> [--json]\nStatus, plan, and log accept --checkout PATH or --repo NAME for local project documents.\nLog: append a timestamped Action Log entry directly to the owning project tracker (--action "..." [--verification "..."] [--actor "..."]) without Metaharness.\nVerify: supply --repo, --project and the sanctioned --node for focused Code Quality gates.\nRun: add --execute to submit one orchestration brief when Metaharness is explicitly enabled; direct in-session execution uses status, plan, log, and verify.');
      return;
    }
    if (!Object.hasOwn(commands, subcommand)) throw new Error(`Unknown Project Manager command ${subcommand}`);
    const { values } = parseArgs({ args, options: commands[subcommand] });
    if ((values.once || values.background || values['retry-blocked'] || values.objective !== undefined) && !values.execute) {
      throw new Error('Pass --execute to change orchestration state');
    }
    const store = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'portfolio'), 'project-manager');
    if (subcommand === 'stop') {
      await requireLocalTaskPlacement();
      if (stopPortfolio(store).busy) throw new Error('Project Manager is reconciling now. Retry after the current pass.');
      console.log(json ? JSON.stringify({ ok: true, campaign: null }) : 'Project Manager background reconciliation is stopped.');
      return;
    }
    if (values.checkout !== undefined && values.repo !== undefined) throw new Error('Choose --repo or --checkout.');
    const checkout = values.checkout === undefined ? null : localCheckout(values.checkout);
    const selected = { repo: checkout ?? values.repo, project: values.project };
    let registrations;
    let identity;
    const registry = () => registrations ??= registered();
    const identify = id => (identity ??= projectIdentity(registry()))(id);
    const discover = scope => discoverPortfolio(checkout ? [{ path: checkout, enabled: true }] : registry(), scope);
    if (subcommand === 'log') {
      const action = String(values.action || '').trim();
      if (!action) throw new Error('log requires --action "<what was done>".');
      const actor = String(values.actor || process.env.TR_ACTOR || 'Antigravity').trim();
      const verification = String(values.verification || 'Pending verification').trim();
      const found = discover(selected);
      const candidates = found.flatMap(r => (r.projects || []).filter(p => p.lane === 'in-progress').map(p => ({ repo: r, project: p })));
      if (!candidates.length) throw new Error('No active in-progress project matched the selected scope.');
      if (candidates.length > 1) throw new Error(`Multiple projects matched (${candidates.map(c => `${c.repo.name}/${c.project.name}`).join(', ')}); pass --repo and --project.`);
      const { repo, project } = candidates[0];
      const trackerPath = project.files?.tracker || path.join(repo.path, 'docs', 'projects', 'in-progress', project.name, `${project.name}_PROJECT_TRACKER.md`);
      const fallbackTracker = path.join(repo.path, 'docs', 'projects', 'in-progress', project.name, 'PROJECT_TRACKER.md');
      const target = fs.existsSync(trackerPath) ? trackerPath : fallbackTracker;
      if (!fs.existsSync(target)) throw new Error(`Project tracker not found at ${target}`);
      const timestamp = new Date().toISOString();
      const current = fs.readFileSync(target, 'utf8');
      const hasTable = /\|\s*Timestamp\s*\|/i.test(current);
      const entry = hasTable
        ? `\n| ${timestamp} | ${actor} | ${action.replace(/\|/g, '\\|')} | ${verification.replace(/\|/g, '\\|')} |\n`
        : `\n- ${timestamp} — ${actor}: ${action} (${verification})\n`;
      const next = /##\s+Action\s+Log/i.test(current) ? `${current.trimEnd()}${entry}` : `${current.trimEnd()}\n\n## Action Log\n${entry}`;
      fs.writeFileSync(target, next, 'utf8');
      const out = { ok: true, repo: repo.name, project: project.name, tracker: target, timestamp, actor, action, verification };
      console.log(json ? JSON.stringify(out) : `Logged to ${repo.name}/${project.name} (${target}).`);
      return;
    }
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
          objective: values.objective ?? null,
          retryBlocked: values['retry-blocked'],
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
    if (json) console.log(JSON.stringify(outputReport(result, Boolean(detailScope?.repo || detailScope?.project))));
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
          const open = project.closure && !project.closure.terminal
            ? ` · Closure ${project.closure.state}: ${project.closure.checks.filter(item => !item.ok).map(item => item.id).join(', ') || 'pending'}` : '';
          console.log(`${repo.name} / ${project.name} · ${project.statusLabel}${reason ? ` · ${reason}` : ''}${job}${open}`);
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
