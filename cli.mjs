#!/usr/bin/env node
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs, { realpathSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { hostCore } from './host.mjs';
import { discoverPortfolio, projectIdentity } from './portfolio.mjs';
import { eligibleProjects, holdWorkspace, excludeWorkspace, softwareRegistrations, initialState, isBlockedWorkspace, isExcludedWorkspace, portfolioReport, currentPortfolioReport, runPortfolio, setAutoAdvance, setRepositoryAutoAdvance, autoAdvanceRepositoryKey, stopPortfolio } from './coordinator.mjs';
import { metaharnessClient } from './metaharness.mjs';
import { attachPortfolioTelemetry } from './telemetry.mjs';
import { verifyProject } from './verify.mjs';
import { eligibleLegacy, planLegacyArchive } from './legacy-archive.mjs';
import { mutateTracker, mutateDoc } from './tracker-mutation.mjs';
import { observePortfolio, softwareObservation } from './observation.mjs';
import { observeFleet, softwareFleetObservation } from './fleet-observation.mjs';
import { readChangeFeed } from './change-feed.mjs';
import { initialSessionsState, registerSession, heartbeatSession, endSession, listSessions, summarizeRepoSessions } from './coordination-sessions.mjs';
import { initialClaimsState, createClaim, renewClaim, releaseClaim, listClaims, checkClaims, summarizeRepoClaims, classifyWorktreeOwnership } from './coordination-claims.mjs';
import { initialMessagesState, sendMessage, listMessages, readMessage, ackMessage, resolveMessage, steerMetaharnessJob } from './coordination-messages.mjs';
import { recordActivity, listActivity, readActivityChanges } from './coordination-activity.mjs';
import { initialDependenciesState, addDependency, removeDependency, listDependencies, notifyDependents } from './coordination-dependencies.mjs';
import { buildSessionSummary, retrieveSessionExcerpt } from './coordination-context.mjs';

const [{ globalBrainDirFor, readBrainToggles, readRegisteredProjects }, { PluginStateStore }] =
  await Promise.all([hostCore('brain-registry'), hostCore('plugin-state-store')]);

const scope = { repo: { type: 'string' }, project: { type: 'string' }, json: { type: 'boolean' } };
const readScope = { ...scope, checkout: { type: 'string' } };
const commands = {
  status: { ...readScope, 'no-telemetry': { type: 'boolean' }, 'include-archive': { type: 'boolean' } },
  'workspace-hold': { name: { type: 'string' }, json: { type: 'boolean' } },
  'workspace-exclude': { name: { type: 'string' }, json: { type: 'boolean' } },
  plan: readScope,
  'archive-legacy': { ...scope, before: { type: 'string' }, apply: { type: 'boolean' }, 'retire-unverified': { type: 'boolean' } },
  'auto-advance': { ...readScope, on: { type: 'boolean' }, off: { type: 'boolean' } },
  log: { ...readScope, action: { type: 'string' }, outcome: { type: 'string' }, verification: { type: 'string' }, actor: { type: 'string' }, tick: { type: 'string' } },
  summary: { ...readScope, fresh: { type: 'boolean' } },
  doc: { ...readScope, kind: { type: 'string' }, append: { type: 'string' }, section: { type: 'string' }, body: { type: 'string' } },
  verify: { ...scope, node: { type: 'string' }, 'release-receipt': { type: 'string' } },
  run: { ...scope, execute: { type: 'boolean' }, once: { type: 'boolean' }, background: { type: 'boolean' },
    'retry-blocked': { type: 'boolean' }, objective: { type: 'string' }, 'max-tokens': { type: 'string' } },
  observe: { json: { type: 'boolean' }, snapshot: { type: 'boolean' } },
  observation: { json: { type: 'boolean' } },
  changes: { json: { type: 'boolean' }, epoch: { type: 'string' }, after: { type: 'string' } },
  'fleet-observe': { json: { type: 'boolean' } },
  'fleet-observation': { json: { type: 'boolean' } },
  reconcile: { json: { type: 'boolean' } },
  stop: { json: { type: 'boolean' } },
  session: {
    ...readScope,
    id: { type: 'string' },
    harness: { type: 'string' },
    node: { type: 'string' },
    branch: { type: 'string' },
    worktree: { type: 'string' },
    objective: { type: 'string' },
    scope: { type: 'string' },
    task: { type: 'string' },
    status: { type: 'string' },
    ttl: { type: 'string' },
    blockers: { type: 'string' },
    commits: { type: 'string' },
    receipts: { type: 'string' },
    reason: { type: 'string' },
    turn: { type: 'string' },
    source: { type: 'string' },
    text: { type: 'string' },
    actor: { type: 'string' },
    all: { type: 'boolean' },
  },
  claim: {
    ...readScope,
    id: { type: 'string' },
    session: { type: 'string' },
    harness: { type: 'string' },
    node: { type: 'string' },
    branch: { type: 'string' },
    worktree: { type: 'string' },
    'scope-kind': { type: 'string' },
    paths: { type: 'string' },
    task: { type: 'string' },
    mode: { type: 'string' },
    objective: { type: 'string' },
    ttl: { type: 'string' },
    confirm: { type: 'boolean' },
    all: { type: 'boolean' },
  },
  msg: {
    ...readScope,
    id: { type: 'string' },
    'to-session': { type: 'string' },
    'to-repo': { type: 'string' },
    'to-project': { type: 'string' },
    'to-worktree': { type: 'string' },
    'to-job': { type: 'string' },
    'to-operator': { type: 'boolean' },
    'from-session': { type: 'string' },
    harness: { type: 'string' },
    node: { type: 'string' },
    actor: { type: 'string' },
    type: { type: 'string' },
    urgency: { type: 'string' },
    thread: { type: 'string' },
    subject: { type: 'string' },
    body: { type: 'string' },
    text: { type: 'string' },
    mode: { type: 'string' },
    steer: { type: 'string' },
    'local-delivery': { type: 'boolean' },
    note: { type: 'string' },
    unread: { type: 'boolean' },
  },
  activity: {
    ...readScope,
    session: { type: 'string' },
    type: { type: 'string' },
    since: { type: 'string' },
    limit: { type: 'string' },
    epoch: { type: 'string' },
    after: { type: 'string' },
  },
  deps: {
    ...readScope,
    id: { type: 'string' },
    upstream: { type: 'string' },
    downstream: { type: 'string' },
    relation: { type: 'string' },
    contracts: { type: 'string' },
    'notify-on': { type: 'string' },
    type: { type: 'string' },
    subject: { type: 'string' },
    body: { type: 'string' },
    harness: { type: 'string' },
    node: { type: 'string' },
    actor: { type: 'string' },
  },
  board: readScope,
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
    name: row.name, path: row.path, error: row.error, telemetry: row.telemetry ?? null,
    ...(row.presence ? { presence: row.presence } : {}),
    projects: row.projects.map(({ name, lane, state, status, statusLabel, statusReason, reason, verificationGaps, autoAdvance, tasks, job, closure, archive }) =>
      ({ name, lane, state, status, statusLabel, statusReason, reason, verificationGaps, autoAdvance: Boolean(autoAdvance), tasks, job, closure, archive })),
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
      console.log('Usage: total-recall project-manager <status|plan|observe|observation|changes|fleet-observe|fleet-observation|archive-legacy|auto-advance|workspace-hold|log|summary|doc|verify|run|reconcile|stop> [--json]\nStatus, plan, auto-advance, and log accept --checkout PATH or --repo NAME for local project documents.\nAuto-advance: toggle automatic campaign advancement for one project (--repo NAME --project NAME --on|--off).\nLog: append a timestamped Action Log entry (and optionally tick tasks with --tick "ID") directly to the owning project tracker (--action "..." [--outcome "..."] [--verification "..."] [--actor "..."] [--tick "..."]) without Metaharness.\nVerify: supply --repo, --project and the sanctioned --node for focused Code Quality gates, or add --release-receipt ID to verify recorded committed Cloudroom evidence without running gates.\nRun: add --execute to submit one orchestration brief when Metaharness is explicitly enabled; direct in-session execution uses status, plan, log, and verify.');
      return;
    }
    if (!Object.hasOwn(commands, subcommand)) throw new Error(`Unknown Project Manager command ${subcommand}`);
    const { values, positionals } = parseArgs({ args, options: commands[subcommand], allowPositionals: ['session', 'claim', 'msg', 'activity', 'deps'].includes(subcommand) });
    const bound = values['max-tokens'];
    if (bound !== undefined && (!values.objective?.trim() || values.background || !/^[1-9]\d*$/.test(bound)
        || !Number.isSafeInteger(Number(bound)))) {
      throw new Error('--max-tokens requires a positive integer and a single --objective without --background');
    }
    if ((values.once || values.background || values['retry-blocked'] || values.objective !== undefined) && !values.execute) {
      throw new Error('Pass --execute to change orchestration state');
    }
    const store = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'portfolio'), 'project-manager');
    if (subcommand === 'workspace-hold') {
      if (!values.name) throw new Error('workspace-hold requires --name <workspace-basename>');
      const result = holdWorkspace(store, values.name);
      if (result.busy) throw new Error('Project Manager is reconciling now; no hold was changed.');
      console.log(JSON.stringify({ ok: true, blockedWorkspaces: result.state.blockedWorkspaces }));
      return;
    }
    if (subcommand === 'workspace-exclude') {
      const result = excludeWorkspace(store, values.name);
      if (result.busy) throw new Error('Project Manager is reconciling now; scope unchanged.');
      console.log(JSON.stringify({ ok: true, excludedWorkspaces: result.state.excludedWorkspaces }));
      return;
    }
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
    const discover = scope => {
      const state = store.read(initialState());
      if (scope?.repo && isExcludedWorkspace(scope.repo, state)) throw new Error('Workspace is outside software Project Manager scope.');
      return discoverPortfolio(softwareRegistrations(checkout ? [{ path: checkout, enabled: true }] : registry(), state), scope);
    };
    const assertNotHeld = repo => {
      if (isBlockedWorkspace(repo, store.read(initialState()))) throw new Error('Workspace is held by operator policy.');
    };
    if (['auto-advance', 'log', 'verify', 'run'].includes(subcommand) && selected.repo) assertNotHeld(selected.repo);
    if (subcommand === 'session') {
      const [action = 'list', positionalId] = positionals;
      const sessionId = values.id ?? positionalId;
      const sessionsStore = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'coordination-sessions'), 'project-manager');
      const resolveSessionTarget = () => {
        if (!selected.repo) return { checkoutPath: null, repositoryId: null, repoName: null };
        const found = discover({ repo: selected.repo });
        if (found.length === 1) {
          const r = found[0];
          const [idPart] = JSON.parse(identify(JSON.stringify([r.path, ''])));
          const repositoryId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(idPart) ? idPart.toLowerCase() : null;
          return { checkoutPath: r.path, repositoryId, repoName: r.name };
        }
        return { checkoutPath: checkout ?? null, repositoryId: null, repoName: selected.repo };
      };
      if (action === 'register') {
        if (selected.repo) assertNotHeld(selected.repo);
        const target = resolveSessionTarget();
        if (target.checkoutPath) assertNotHeld(target.checkoutPath);
        const out = registerSession(sessionsStore, {
          sessionId,
          harness: values.harness,
          node: values.node || os.hostname(),
          checkoutPath: target.checkoutPath,
          repositoryId: target.repositoryId,
          repoName: target.repoName,
          branch: values.branch,
          worktreePath: values.worktree,
          projectName: values.project,
          trackerTaskId: values.task,
          objective: values.objective,
          declaredScope: values.scope,
          status: values.status,
          ttlSeconds: values.ttl,
          blockers: values.blockers,
          recentCommits: values.commits,
          verificationReceipts: values.receipts,
        });
        console.log(json ? JSON.stringify(out) : `Registered session ${out.session.sessionId} (${out.session.harness}@${out.session.node}) on ${out.session.repoName ?? out.session.checkoutPath}.`);
        return;
      }
      if (action === 'heartbeat') {
        if (selected.repo) assertNotHeld(selected.repo);
        const out = heartbeatSession(sessionsStore, sessionId, {
          branch: values.branch,
          worktreePath: values.worktree,
          projectName: values.project,
          trackerTaskId: values.task,
          objective: values.objective,
          declaredScope: values.scope,
          status: values.status,
          ttlSeconds: values.ttl,
          blockers: values.blockers,
          recentCommits: values.commits,
          verificationReceipts: values.receipts,
        });
        console.log(json ? JSON.stringify(out) : `Heartbeat recorded for ${out.session.sessionId} (${out.session.freshness}, status: ${out.session.status}).`);
        return;
      }
      if (action === 'end') {
        const out = endSession(sessionsStore, sessionId, { reason: values.reason });
        const activityStore = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'coordination-activity'), 'project-manager');
        recordActivity(activityStore, { type: 'session.ended', sessionId: out.session.sessionId, repoName: out.session.repoName, checkoutPath: out.session.checkoutPath, actor: out.session.harness, summary: `Ended session ${out.session.sessionId}` });
        console.log(json ? JSON.stringify(out) : `Ended session ${out.session.sessionId}.`);
        return;
      }
      if (action === 'summary') {
        const baseDir = path.join(globalBrainDirFor(), 'config', 'project-manager');
        const out = buildSessionSummary({
          sessionId,
          sessionsStore,
          claimsStore: new PluginStateStore(path.join(baseDir, 'coordination-claims'), 'project-manager'),
          messagesStore: new PluginStateStore(path.join(baseDir, 'coordination-messages'), 'project-manager'),
          activityStore: new PluginStateStore(path.join(baseDir, 'coordination-activity'), 'project-manager'),
        });
        console.log(json ? JSON.stringify(out) : `Session ${out.session.sessionId} (${out.session.freshness}/${out.session.status}) · ${out.activeClaims.length} active claim(s) · ${out.recentMessages.length} message(s).`);
        return;
      }
      if (action === 'excerpt') {
        const activityStore = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'coordination-activity'), 'project-manager');
        const rawText = values.text !== undefined
          ? String(values.text)
          : (values.source ? fs.readFileSync(path.resolve(values.source), 'utf8') : null);
        const turn = values.turn !== undefined && /^\d+$/.test(values.turn) ? Number(values.turn) : null;
        const out = retrieveSessionExcerpt({
          sessionId,
          turn,
          rawText,
          actor: String(values.actor || process.env.TR_ACTOR || 'agent').trim(),
          activityStore,
        });
        console.log(json ? JSON.stringify(out) : `${out.notice}\n\n${out.excerpt}`);
        return;
      }
      if (action === 'list') {
        const target = selected.repo ? resolveSessionTarget() : { checkoutPath: null, repositoryId: null, repoName: null };
        const out = listSessions(sessionsStore, {
          repo: target.checkoutPath || target.repositoryId ? null : selected.repo,
          checkoutPath: target.checkoutPath,
          repositoryId: target.repositoryId,
          harness: values.harness,
          node: values.node,
          projectName: values.project,
          status: values.status,
          all: Boolean(values.all),
        });
        if (json) console.log(JSON.stringify(out));
        else if (!out.sessions.length) console.log('No matching sessions.');
        else {
          for (const s of out.sessions) {
            console.log(`${s.sessionId} · ${s.harness}@${s.node} · ${s.repoName ?? s.checkoutPath ?? 'unknown'} · ${s.freshness}/${s.status}${s.objective ? ` · ${s.objective}` : ''}`);
          }
        }
        return;
      }
      throw new Error(`Unknown session action ${action}; expected register, heartbeat, list, or end.`);
    }
    if (subcommand === 'claim') {
      const [action = 'list', positionalId] = positionals;
      const claimId = values.id ?? positionalId;
      const claimsStore = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'coordination-claims'), 'project-manager');
      const resolveClaimTarget = () => {
        if (!selected.repo) return { checkoutPath: null, repositoryId: null, repoName: null };
        const found = discover({ repo: selected.repo });
        if (found.length === 1) {
          const r = found[0];
          const [idPart] = JSON.parse(identify(JSON.stringify([r.path, ''])));
          const repositoryId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(idPart) ? idPart.toLowerCase() : null;
          return { checkoutPath: r.path, repositoryId, repoName: r.name };
        }
        return { checkoutPath: checkout ?? null, repositoryId: null, repoName: selected.repo };
      };
      if (action === 'create') {
        if (selected.repo) assertNotHeld(selected.repo);
        const target = resolveClaimTarget();
        if (target.checkoutPath) assertNotHeld(target.checkoutPath);
        const out = createClaim(claimsStore, {
          claimId,
          sessionId: values.session,
          harness: values.harness,
          node: values.node || os.hostname(),
          checkoutPath: target.checkoutPath,
          repositoryId: target.repositoryId,
          repoName: target.repoName,
          branch: values.branch,
          worktreePath: values.worktree,
          scopeKind: values['scope-kind'],
          paths: values.paths,
          taskId: values.task,
          mode: values.mode,
          objective: values.objective,
          ttlSeconds: values.ttl,
          confirm: Boolean(values.confirm),
        });
        console.log(json ? JSON.stringify(out) : out.ok
          ? `Claim ${out.claim.claimId} created (${out.claim.mode}, ${out.claim.scopeKind})${out.collisions.length ? ` · ${out.collisions.length} collision(s)` : ''}.`
          : `Claim blocked: ${out.reason}`);
        if (!out.ok) process.exitCode = 2;
        return;
      }
      if (action === 'renew') {
        if (selected.repo) assertNotHeld(selected.repo);
        const out = renewClaim(claimsStore, claimId, { ttlSeconds: values.ttl });
        console.log(json ? JSON.stringify(out) : `Claim ${out.claim.claimId} renewed until ${out.claim.expiresAt}.`);
        return;
      }
      if (action === 'release') {
        const out = releaseClaim(claimsStore, claimId);
        console.log(json ? JSON.stringify(out) : `Claim ${out.claim.claimId} released.`);
        return;
      }
      if (action === 'check') {
        const target = selected.repo ? resolveClaimTarget() : { checkoutPath: null, repositoryId: null, repoName: null };
        const out = checkClaims(claimsStore, {
          sessionId: values.session,
          checkoutPath: target.checkoutPath,
          repositoryId: target.repositoryId,
          repoName: target.repoName,
          branch: values.branch,
          worktreePath: values.worktree,
          scopeKind: values['scope-kind'],
          paths: values.paths,
          taskId: values.task,
        });
        console.log(json ? JSON.stringify(out) : out.hasCollisions
          ? `${out.collisions.length} overlapping active claim(s) found.`
          : 'No overlapping active claims.');
        return;
      }
      if (action === 'list') {
        const target = selected.repo ? resolveClaimTarget() : { checkoutPath: null, repositoryId: null, repoName: null };
        const out = listClaims(claimsStore, {
          repo: target.checkoutPath || target.repositoryId ? null : selected.repo,
          checkoutPath: target.checkoutPath,
          repositoryId: target.repositoryId,
          sessionId: values.session,
          mode: values.mode,
          all: Boolean(values.all),
        });
        if (json) console.log(JSON.stringify(out));
        else if (!out.claims.length) console.log('No matching claims.');
        else {
          for (const c of out.claims) {
            console.log(`${c.claimId} · ${c.mode}/${c.scopeKind} · ${c.repoName ?? c.checkoutPath ?? 'unknown'} · ${c.active ? 'active' : 'inactive'}${c.paths?.length ? ` · ${c.paths.join(',')}` : ''}`);
          }
        }
        return;
      }
      throw new Error(`Unknown claim action ${action}; expected create, renew, release, list, or check.`);
    }
    if (subcommand === 'msg') {
      const [action = 'list', positionalId] = positionals;
      const messageId = values.id ?? positionalId;
      const messagesStore = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'coordination-messages'), 'project-manager');
      const resolveMsgRepo = repoInput => {
        if (!repoInput) return { checkoutPath: null, repositoryId: null, repoName: null };
        const found = discover({ repo: repoInput });
        if (found.length === 1) {
          const r = found[0];
          const [idPart] = JSON.parse(identify(JSON.stringify([r.path, ''])));
          const repositoryId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(idPart) ? idPart.toLowerCase() : null;
          return { checkoutPath: r.path, repositoryId, repoName: r.name };
        }
        return { checkoutPath: checkout ?? null, repositoryId: null, repoName: repoInput };
      };
      const actor = String(values.actor || process.env.TR_ACTOR || values.harness || 'agent').trim();
      const activityStore = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'coordination-activity'), 'project-manager');
      if (action === 'steer') {
        const jobId = values['to-job'] ?? messageId;
        const out = await steerMetaharnessJob({
          messagesStore,
          activityStore,
          jobId,
          mode: values.mode ?? values.steer ?? 'reply',
          subject: values.subject,
          body: values.text ?? values.body ?? '',
          type: values.type ?? 'INTENT',
          urgency: values.urgency ?? 'high',
          from: { sessionId: values['from-session'], harness: values.harness, node: values.node || os.hostname(), actor },
          localDelivery: Boolean(values['local-delivery']),
          cwd: checkout ?? process.cwd(),
        });
        console.log(json ? JSON.stringify(out) : out.delivered
          ? `Steered MetaHarness job ${out.jobId} (${out.steerMode}) · message ${out.message.messageId} delivered.`
          : `Saved message ${out.message.messageId} for MetaHarness job ${out.jobId}, but live delivery failed: ${out.deliveryError}`);
        if (!out.delivered) process.exitCode = 2;
        return;
      }
      if (action === 'send') {
        if (values['to-job']) {
          const out = await steerMetaharnessJob({
            messagesStore,
            activityStore,
            jobId: values['to-job'],
            mode: values.steer ?? values.mode ?? 'reply',
            subject: values.subject,
            body: values.body ?? values.text ?? '',
            type: values.type ?? 'INTENT',
            urgency: values.urgency ?? 'high',
            from: { sessionId: values['from-session'], harness: values.harness, node: values.node || os.hostname(), actor },
            localDelivery: Boolean(values['local-delivery']),
            cwd: checkout ?? process.cwd(),
          });
          console.log(json ? JSON.stringify(out) : out.delivered
            ? `Delivered ${out.steerMode} to MetaHarness job ${out.jobId} (message ${out.message.messageId}).`
            : `Recorded message ${out.message.messageId} for MetaHarness job ${out.jobId} (delivery pending: ${out.deliveryError}).`);
          if (!out.delivered) process.exitCode = 2;
          return;
        }
        const repoRef = values['to-repo'] ?? selected.repo;
        const targetRepo = resolveMsgRepo(repoRef);
        const to = values['to-operator'] ? { kind: 'operator', target: 'operator' }
          : values['to-session'] ? { kind: 'session', target: values['to-session'] }
          : values['to-worktree'] ? { kind: 'worktree', target: values['to-worktree'] }
          : values['to-project'] ? { kind: 'project', target: values['to-project'] }
          : values['to-repo'] ? { kind: 'repo', target: targetRepo.repoName ?? values['to-repo'] }
          : selected.repo ? { kind: 'repo', target: targetRepo.repoName ?? selected.repo }
          : { kind: '', target: '' };
        const out = sendMessage(messagesStore, {
          messageId,
          threadId: values.thread,
          type: values.type,
          urgency: values.urgency,
          from: {
            sessionId: values['from-session'],
            harness: values.harness,
            node: values.node || os.hostname(),
            actor,
          },
          to,
          repositoryId: targetRepo.repositoryId,
          repoName: targetRepo.repoName,
          checkoutPath: targetRepo.checkoutPath,
          projectName: values['to-project'] ?? values.project,
          subject: values.subject,
          body: values.body,
        });
        recordActivity(activityStore, {
          type: 'message.sent',
          repositoryId: out.message.repositoryId,
          repoName: out.message.repoName,
          checkoutPath: out.message.checkoutPath,
          sessionId: out.message.from.sessionId,
          actor,
          summary: `[${out.message.type}] ${out.message.subject}`,
          meta: { messageId: out.message.messageId, to: out.message.to },
        });
        console.log(json ? JSON.stringify(out) : `Sent ${out.message.type} message ${out.message.messageId} to ${out.message.to.kind}:${out.message.to.target}.`);
        return;
      }
      if (action === 'read') {
        const out = readMessage(messagesStore, messageId, { actor });
        console.log(json ? JSON.stringify(out) : `[${out.message.type}] ${out.message.subject}\n${out.message.body}`);
        return;
      }
      if (action === 'ack') {
        const out = ackMessage(messagesStore, messageId, { actor, note: values.note });
        console.log(json ? JSON.stringify(out) : `Acknowledged message ${out.message.messageId}.`);
        return;
      }
      if (action === 'resolve') {
        const out = resolveMessage(messagesStore, messageId, { actor, note: values.note });
        console.log(json ? JSON.stringify(out) : `Resolved message ${out.message.messageId}.`);
        return;
      }
      if (action === 'list') {
        const repoRef = values['to-repo'] ?? selected.repo;
        const targetRepo = repoRef ? resolveMsgRepo(repoRef) : { checkoutPath: null, repositoryId: null, repoName: null };
        const out = listMessages(messagesStore, {
          toSession: values['to-session'],
          toJob: values['to-job'],
          toOperator: Boolean(values['to-operator']),
          toProject: values['to-project'] ?? values.project,
          checkoutPath: targetRepo.checkoutPath,
          repositoryId: targetRepo.repositoryId,
          repoName: targetRepo.repoName,
          threadId: values.thread,
          type: values.type,
          urgency: values.urgency,
          unread: Boolean(values.unread),
        });
        if (json) console.log(JSON.stringify(out));
        else if (!out.messages.length) console.log('No matching messages.');
        else {
          for (const m of out.messages) {
            console.log(`${m.messageId} · [${m.type}/${m.urgency}] ${m.state} · ${m.subject}`);
          }
        }
        return;
      }
      throw new Error(`Unknown msg action ${action}; expected send, steer, list, read, ack, or resolve.`);
    }
    if (subcommand === 'activity') {
      const [action = 'list'] = positionals;
      const activityStore = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'coordination-activity'), 'project-manager');
      if (action === 'changes') {
        const after = values.after;
        if (after !== undefined && !/^\d+$/.test(after)) throw new Error('--after must be a nonnegative integer.');
        const out = readActivityChanges(activityStore, { epoch: values.epoch, after: after === undefined ? undefined : Number(after) });
        console.log(JSON.stringify(out));
        return;
      }
      if (action === 'list') {
        const limit = values.limit !== undefined && /^\d+$/.test(values.limit) ? Number(values.limit) : 50;
        const out = listActivity(activityStore, {
          repo: selected.repo,
          checkoutPath: checkout,
          sessionId: values.session,
          type: values.type,
          since: values.since,
          limit,
        });
        if (json) console.log(JSON.stringify(out));
        else if (!out.events.length) console.log('No matching activity events.');
        else for (const ev of out.events) console.log(`#${ev.sequence} ${ev.at} · ${ev.type} · ${ev.actor} · ${ev.summary}`);
        return;
      }
      throw new Error(`Unknown activity action ${action}; expected list or changes.`);
    }
    if (subcommand === 'deps') {
      const [action = 'list', positionalId] = positionals;
      const baseDir = path.join(globalBrainDirFor(), 'config', 'project-manager');
      const depsStore = new PluginStateStore(path.join(baseDir, 'coordination-dependencies'), 'project-manager');
      const messagesStore = new PluginStateStore(path.join(baseDir, 'coordination-messages'), 'project-manager');
      const activityStore = new PluginStateStore(path.join(baseDir, 'coordination-activity'), 'project-manager');
      if (action === 'add') {
        const out = addDependency(depsStore, {
          upstream: values.upstream,
          downstream: values.downstream,
          relation: values.relation,
          contracts: values.contracts,
          notifyOn: values['notify-on'],
        });
        recordActivity(activityStore, { type: 'dependency.added', repoName: out.edge.upstream, actor: values.actor || 'agent', summary: `${out.edge.upstream} -> ${out.edge.downstream} (${out.edge.relation})` });
        console.log(json ? JSON.stringify(out) : `Added dependency ${out.edge.upstream} -> ${out.edge.downstream} (${out.edge.edgeId}).`);
        return;
      }
      if (action === 'remove') {
        const out = removeDependency(depsStore, values.id ?? positionalId);
        recordActivity(activityStore, { type: 'dependency.removed', repoName: out.removed.upstream, actor: values.actor || 'agent', summary: `Removed ${out.removed.upstream} -> ${out.removed.downstream}` });
        console.log(json ? JSON.stringify(out) : `Removed dependency ${out.removed.edgeId}.`);
        return;
      }
      if (action === 'notify') {
        const repos = discover();
        const out = notifyDependents({
          depsStore,
          messagesStore,
          activityStore,
          upstream: values.upstream ?? selected.repo,
          type: values.type ?? 'BREAKING_CHANGE',
          subject: values.subject,
          body: values.body,
          from: { harness: values.harness, node: values.node || os.hostname(), actor: values.actor || 'agent' },
          repositories: repos,
        });
        console.log(json ? JSON.stringify(out) : `Notified ${out.notifiedCount} downstream repository(ies) of ${out.type} from ${out.upstream}.`);
        return;
      }
      if (action === 'list') {
        const repos = discover();
        const out = listDependencies(depsStore, {
          upstream: values.upstream,
          downstream: values.downstream,
          repo: selected.repo,
          repositories: repos,
        });
        if (json) console.log(JSON.stringify(out));
        else if (!out.edges.length) console.log('No dependency edges.');
        else for (const e of out.edges) console.log(`${e.upstream} -> ${e.downstream} [${e.relation}, ${e.source}] (${e.edgeId})`);
        return;
      }
      throw new Error(`Unknown deps action ${action}; expected list, add, remove, or notify.`);
    }
    if (subcommand === 'board') {
      const baseDir = path.join(globalBrainDirFor(), 'config', 'project-manager');
      const sessionsStore = new PluginStateStore(path.join(baseDir, 'coordination-sessions'), 'project-manager');
      const claimsStore = new PluginStateStore(path.join(baseDir, 'coordination-claims'), 'project-manager');
      const messagesStore = new PluginStateStore(path.join(baseDir, 'coordination-messages'), 'project-manager');
      const depsStore = new PluginStateStore(path.join(baseDir, 'coordination-dependencies'), 'project-manager');
      const activityStore = new PluginStateStore(path.join(baseDir, 'coordination-activity'), 'project-manager');
      const sessions = listSessions(sessionsStore, { repo: selected.repo, checkoutPath: checkout });
      const claims = listClaims(claimsStore, { repo: selected.repo, checkoutPath: checkout });
      const messages = listMessages(messagesStore, { repoName: selected.repo, checkoutPath: checkout, unread: true });
      const deps = listDependencies(depsStore, { repo: selected.repo });
      const activity = listActivity(activityStore, { repo: selected.repo, checkoutPath: checkout, limit: 20 });
      const out = {
        ok: true,
        schemaVersion: 1,
        generatedAt: new Date().toISOString(),
        sessions,
        claims,
        messages,
        dependencies: deps,
        activityCursor: { epoch: activity.epoch, after: activity.sequence },
        recentActivity: activity.events,
      };
      console.log(json ? JSON.stringify(out) : `Board: ${sessions.counts.live} live session(s), ${claims.counts.active} active claim(s), ${messages.counts.unread} unread message(s), ${deps.count} dependency edge(s).`);
      return;
    }
    if (['observe', 'observation', 'changes', 'fleet-observe', 'fleet-observation'].includes(subcommand)) {
      const observation = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'observation'), 'project-manager');
      const fleet = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'fleet-observation'), 'project-manager');
      const filterSnapshot = snapshot => softwareObservation(snapshot, store.read(initialState()));
      if (subcommand === 'changes') {
        const after = values.after;
        if (after !== undefined && !/^\d+$/.test(after)) throw new Error('--after must be a nonnegative integer.');
        const result = readChangeFeed(filterSnapshot(observation.read(null)), { epoch: values.epoch, after: after === undefined ? undefined : Number(after) });
        console.log(JSON.stringify(result));
        if (!result.ok) process.exitCode = 2;
        return;
      }
      if (subcommand === 'observation' || subcommand === 'fleet-observation') {
        const saved = subcommand === 'observation' ? filterSnapshot(observation.read(null)) : softwareFleetObservation(fleet.read(null), filterSnapshot);
        console.log(JSON.stringify({ ok: true, observation: saved }));
        return;
      }
      const snapshot = store.read(initialState());
      const observeLocal = node => observePortfolio({ store: observation, node, identify, discover: () => discover(),
        projectReport: repositories => portfolioReport(repositories, snapshot, { identify, execution: { state: 'not-requested' } }) });
      if (subcommand === 'fleet-observe') {
        const result = await observeFleet({ store: fleet, filterSnapshot,
          localObservation: async node => { await observeLocal(node.hostname); return observation.read(null); } });
        console.log(JSON.stringify(result));
        if (!result.ok) process.exitCode = 2;
        return;
      }
      const { loadPluginModule } = await hostCore('plugin-runtime');
      const mesh = await loadPluginModule('mesh', 'mesh');
      if (typeof mesh.ensureMeshStatus === 'function') await mesh.ensureMeshStatus();
      const result = await observeLocal(mesh.getMeshSelf()?.hostname);
      console.log(JSON.stringify(values.snapshot ? { ...result, snapshot: filterSnapshot(observation.read(null)), changes: result.changes.filter(change => !isExcludedWorkspace(change.key, snapshot)) } : { ...result, changes: result.changes.filter(change => !isExcludedWorkspace(change.key, snapshot)) }));
      return;
    }
    if (subcommand === 'archive-legacy') {
      const state = store.read(initialState());
      if (values.apply && (state.owner || state.campaign)) throw new Error('Stop or reconcile the existing portfolio owner/campaign before archival.');
      const report = portfolioReport(discover(selected), state, { identify });
      const plan = await planLegacyArchive(report, { before: values.before, identify, retireUnverified: Boolean(values['retire-unverified']) });
      if (values.apply && plan.candidates.length) {
        const current = portfolioReport(discover(selected), state, { identify });
        const digests = new Map(current.repositories.flatMap(repo => repo.projects.filter(eligibleLegacy).map(p => [identify(p.id), p.documentDigest])));
        if (plan.candidates.some(row => digests.get(row.key) !== row.documentDigest)) throw new Error('Project documents changed during archival; retry preview.');
        state.legacyArchive ??= {};
        for (const row of plan.candidates) state.legacyArchive[row.key] = { ...row, archivedAt: new Date().toISOString() };
        store.write(state);
      }
      console.log(JSON.stringify({ ok: true, applied: Boolean(values.apply), archived: values.apply ? plan.candidates.length : 0, ...plan }));
      return;
    }
    if (subcommand === 'auto-advance') {
      if (values.on && values.off) throw new Error('Choose either --on or --off for auto-advance.');
      if (!values.on && !values.off) throw new Error('auto-advance requires --on or --off.');
      const found = discover(selected);
      const enabled = Boolean(values.on);
      const matchedRepos = found.filter(r => (r.projects || []).length || values.repo);
      if (!matchedRepos.length) throw new Error('No repository matched the selected scope.');
      if (values.project === undefined) {
        // Repository scope: every project in the selected repository follows the
        // repository setting; an explicit per-project opt-out still wins.
        if (matchedRepos.length > 1) throw new Error(`Multiple repositories matched (${matchedRepos.map(r => r.name).join(', ')}); pass --repo and --project, or --repo with --on/--off to set the repository.`);
        const repo = matchedRepos[0];
        assertNotHeld(repo.path);
        const repositoryKeys = [autoAdvanceRepositoryKey(repo, identify)];
        const updated = setRepositoryAutoAdvance(store, repositoryKeys, enabled);
        if (updated.busy) throw new Error('Project Manager is reconciling now. Retry after the current pass.');
        const projects = (repo.projects || []).map(project => ({
          name: project.name,
          autoAdvance: Boolean(store.read(initialState()).autoAdvance?.[identify(project.id)] ?? enabled),
        }));
        const out = { ok: true, repo: repo.name, path: repo.path, project: null, autoAdvance: enabled, projects };
        console.log(json ? JSON.stringify(out) : `Auto-advance for repository ${repo.name}: ${enabled ? 'ON' : 'OFF'} (${projects.filter(p => p.autoAdvance).length} of ${projects.length} project(s) advancing).`);
        return;
      }
      const candidates = matchedRepos.flatMap(r => (r.projects || []).filter(p => p.name === values.project).map(p => ({ repo: r, project: p })));
      if (!candidates.length) throw new Error('No project matched the selected scope.');
      if (candidates.length > 1) throw new Error(`Multiple projects matched (${candidates.map(c => `${c.repo.name}/${c.project.name}`).join(', ')}); pass --repo and --project.`);
      const { repo, project } = candidates[0];
      assertNotHeld(repo.path);
      const key = identify(project.id);
      const updated = setAutoAdvance(store, key, enabled);
      if (updated.busy) throw new Error('Project Manager is reconciling now. Retry after the current pass.');
      const out = { ok: true, repo: repo.name, path: repo.path, project: project.name, autoAdvance: enabled };
      console.log(json ? JSON.stringify(out) : `Auto-advance for ${repo.name}/${project.name}: ${enabled ? 'ON' : 'OFF'}.`);
      return;
    }
    if (subcommand === 'summary') {
      // One-line project brief core renders as `## Project` in the capsule: name/state, a
      // one-line summary per document (with the digest so a rewrite is visible), tasks.next and
      // the docs folder. Reads only; never writes.
      const found = discover(selected);
      const candidates = found.flatMap(r => (r.projects || []).filter(p => p.lane === 'in-progress' || p.lane === 'backlog').map(p => ({ repo: r, project: p })));
      if (!candidates.length) throw new Error('No project matched the selected scope.');
      if (candidates.length > 1) throw new Error(`Multiple projects matched (${candidates.map(c => `${c.repo.name}/${c.project.name}`).join(', ')}); pass --repo and --project.`);
      const { repo, project } = candidates[0];
      const documents = ['AUDIT', 'PRD', 'ARCHITECTURE', 'DEVELOPMENT_PLAN', 'PROJECT_TRACKER'];
      const docs = {};
      const digest = text => createHash('sha256').update(text).digest('hex').slice(0, 16);
      for (const kind of documents) {
        const file = project.suite?.[kind] || null;
        let text = '';
        try { if (file) text = fs.readFileSync(file, 'utf8'); } catch { /* missing is reported below */ }
        const firstLine = (text.split(/\r?\n/).find(line => /^\s*(?:#|>|\*\*|\|)/.test(line) && !/^\s*\|?\s*[-: ]+\|/.test(line)) || '').replace(/^[#>*\s|]+/, '').replace(/\s*\|\s*$/, '').trim();
        const firstSentence = (text.replace(/^---[\s\S]*?---\s*/, '').split(/\r?\n/).map(l => l.trim()).find(l => l && !/^[#|>-]/.test(l)) || '').slice(0, 200);
        docs[kind.toLowerCase()] = { present: Boolean(file && text), file: file || null, line: firstLine || firstSentence || null, digest: text ? digest(text) : null };
      }
      const out = {
        ok: true,
        repo: repo.name,
        project: project.name,
        state: project.state,
        status: project.status,
        statusReason: project.reason ?? null,
        docsFolder: project.folder,
        docs,
        tasks: project.tasks,
        documentDigest: project.documentDigest,
        summary: `${project.name} — ${project.state}${project.reason ? ` (${project.reason})` : ''}. ` +
          documents.filter(k => docs[k.toLowerCase()]?.line).map(k => `${k}: ${docs[k.toLowerCase()].line}`).join(' | ') +
          (project.tasks?.next ? ` Next: ${project.tasks.next}` : ''),
      };
      console.log(json ? JSON.stringify(out) : out.summary);
      return;
    }
    if (subcommand === 'doc') {
      // The sanctioned plan-document write: append a block to one of the five docs, or replace a
      // named '## Section' with --section + --body. CAS write through the SSSS VFS; never a rival copy.
      const kind = String(values.kind || '').toUpperCase();
      const kinds = { AUDIT: 'AUDIT', PRD: 'PRD', ARCHITECTURE: 'ARCHITECTURE', DEVELOPMENT_PLAN: 'DEVELOPMENT_PLAN', 'DEV-PLAN': 'DEVELOPMENT_PLAN', PROJECT_TRACKER: 'PROJECT_TRACKER', TRACKER: 'PROJECT_TRACKER' };
      if (!kinds[kind]) throw new Error('doc requires --kind AUDIT|PRD|ARCHITECTURE|DEVELOPMENT_PLAN|PROJECT_TRACKER');
      const found = discover(selected);
      const candidates = found.flatMap(r => (r.projects || []).filter(p => p.lane === 'in-progress').map(p => ({ repo: r, project: p })));
      if (!candidates.length) throw new Error('No active in-progress project matched the selected scope.');
      if (candidates.length > 1) throw new Error('Multiple projects matched (' + candidates.map(c => c.repo.name + '/' + c.project.name).join(', ') + '); pass --repo and --project.');
      const { repo, project } = candidates[0];
      const file = project.suite?.[kinds[kind]];
      if (!file) throw new Error('Document ' + kinds[kind] + ' not found for ' + project.name);
      const append = String(values.append ?? '').trim();
      const section = String(values.section ?? '').trim();
      const body = String(values.body ?? '').trim();
      if (!append && !section) throw new Error('doc requires --append "<text>" or --section "<name>" --body "<text>"');
      const out = await mutateDoc(repo.path, file, current => {
        let next = current;
        if (section) {
          const escaped = section.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&');
          const marker = new RegExp('^## ' + escaped + '\\b', 'm');
          const m = marker.exec(current);
          if (m) {
            const start = m.index;
            const rest = current.slice(start + m[0].length);
            const nextHeading = /\n## /.exec(rest);
            const end = nextHeading ? start + m[0].length + nextHeading.index + 1 : current.length;
            next = current.slice(0, start) + '## ' + section + '\n\n' + body + '\n\n' + current.slice(end).replace(/^\n+/, '');
          } else {
            next = current.trimEnd() + '\n\n## ' + section + '\n\n' + body + '\n';
          }
        } else {
          next = current.trimEnd() + '\n\n' + append + '\n';
        }
        return { next, result: { file, changed: next !== current } };
      });
      const summary = { ok: true, repo: repo.name, project: project.name, kind: kinds[kind], file, changed: out.changed };
      console.log(json ? JSON.stringify(summary) : 'Updated ' + kinds[kind] + ' for ' + repo.name + '/' + project.name + ' (' + (out.changed ? 'written' : 'unchanged') + '): ' + file);
      return;
    }
    if (subcommand === 'log') {
      const action = String(values.action || '').trim();
      if (!action) throw new Error('log requires --action "<what was done>".');
      // An implicit target may only be the repository this shell is in. Logging into "any
      // in-progress project" is how a session editing one repo wrote into another repo's tracker.
      if (selected.repo == null) {
        let cwd;
        try { cwd = realpathSync(process.cwd()); } catch { cwd = process.cwd(); }
        const here = registry().filter(r => typeof r.path === 'string' && path.isAbsolute(r.path))
          .map(r => { try { return { ...r, real: realpathSync(r.path) }; } catch { return null; } })
          .filter(Boolean)
          .find(r => cwd === r.real || cwd.startsWith(r.real + path.sep));
        if (!here) {
          throw new Error(`Refusing to log without an explicit target: ${cwd} is not inside a registered repository checkout. Pass --repo <name> (or --checkout <path>) and --project <name>.`);
        }
        selected.repo = here.name || path.basename(here.path);
      }
      const actor = String(values.actor || process.env.TR_ACTOR || 'Antigravity').trim();
      const verification = String(values.verification || 'Pending verification').trim();
      const outcome = String(values.outcome || verification).trim();
      const tickTargets = String(values.tick || '').split(',').map(s => s.trim()).filter(Boolean);
      const found = discover(selected);
      const candidates = found.flatMap(r => (r.projects || []).filter(p => p.lane === 'in-progress').map(p => ({ repo: r, project: p })));
      if (!candidates.length) throw new Error('No active in-progress project matched the selected scope.');
      if (candidates.length > 1) throw new Error(`Multiple projects matched (${candidates.map(c => `${c.repo.name}/${c.project.name}`).join(', ')}); pass --repo and --project.`);
      const { repo, project } = candidates[0];
      assertNotHeld(repo.path);
      const trackerPath = project.suite?.PROJECT_TRACKER || path.join(repo.path, 'docs', 'projects', 'in-progress', project.name, `${project.name}_PROJECT_TRACKER.md`);
      const fallbackTracker = path.join(repo.path, 'docs', 'projects', 'in-progress', project.name, 'PROJECT_TRACKER.md');
      const target = fs.existsSync(trackerPath) ? trackerPath : fallbackTracker;
      if (!fs.existsSync(target)) throw new Error(`Project tracker not found at ${target}`);
      const timestamp = new Date().toISOString();
      const ticked = await mutateTracker(repo.path, target, current => {
      const ticked = [];
      if (tickTargets.length) {
        let inActionLog = false;
        let fence;
        const lines = current.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const marker = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
          if (marker) {
            if (!fence) fence = marker[1];
            else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
            continue;
          }
          if (fence) continue;
          const heading = line.match(/^\s{0,3}#{1,6}\s+(.+)$/);
          if (heading) inActionLog = /^(?:\d+\.\s+)?Action Log\s*#*$/i.test(heading[1].trim());
          if (inActionLog) continue;
          const match = line.match(/^(\s*(?:[-+*]|\d+[.)])\s+\[)[ /](\]\s+)(.+)$/);
          if (!match) continue;
          const text = match[3];
          const hit = tickTargets.find(needle => text.toLowerCase().includes(needle.toLowerCase()));
          if (hit) {
            lines[i] = `${match[1]}x${match[2]}${text}`;
            ticked.push(text.slice(0, 120));
          }
        }
        current = lines.join('\n');
      }
      const actionLogMatch = current.match(/##\s+(?:\d+\.\s+)?Action\s+Log[\s\S]*$/i);
      const actionLogSection = actionLogMatch ? actionLogMatch[0] : '';
      const tableHeader = actionLogSection.match(/^\|\s*(?:UTC|Timestamp|Date)\s*\|([^\n]+)$/im);
      const colCount = tableHeader ? tableHeader[0].split('|').slice(1, -1).length : 0;
      const esc = s => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
      let entry;
      if (colCount >= 5) {
        entry = `\n| ${timestamp} | ${esc(actor)} | ${esc(action)} | ${esc(outcome)} | ${esc(verification)} |\n`;
      } else if (colCount === 4) {
        entry = `\n| ${timestamp} | ${esc(actor)} | ${esc(action)} | ${esc(verification)} |\n`;
      } else {
        entry = `\n- ${timestamp} — ${actor}: ${action} (${verification})\n`;
      }
      const next = /##\s+(?:\d+\.\s+)?Action\s+Log/i.test(current) ? `${current.trimEnd()}${entry}` : `${current.trimEnd()}\n\n## Action Log\n${entry}`;
      return { next, result: ticked };
      });
      const out = { ok: true, repo: repo.name, project: project.name, tracker: target, timestamp, actor, action, outcome, verification, ticked };
      console.log(json ? JSON.stringify(out) : `Logged to ${repo.name}/${project.name} (${target})${ticked.length ? ` · ticked ${ticked.length} task(s)` : ''}.`);
      return;
    }
    if (subcommand === 'verify') {
      const verification = await verifyProject(scope => {
        const repositories = discover(scope);
        for (const repository of repositories) assertNotHeld(repository.path);
        return repositories;
      }, { ...selected, node: values.node, releaseReceipt: values['release-receipt'] });
      console.log(json ? JSON.stringify(verification)
        : `${verification.project} on ${verification.node}: ${verification.ok ? 'passed' : 'failed'} (Code Quality ${verification.receipt?.receiptId ?? verification.receipt?.runId ?? 'receipt unavailable'}).`);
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
          ...(bound !== undefined ? { maxTokens: Number(bound) } : {}),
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
      if (subcommand === 'status' && !values['no-telemetry']) {
        result = await attachPortfolioTelemetry(result);
      }
      if (subcommand === 'status') {
        const sessionsState = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'coordination-sessions'), 'project-manager').read(initialSessionsState());
        const claimsState = new PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'coordination-claims'), 'project-manager').read(initialClaimsState());
        result = {
          ...result,
          repositories: result.repositories.map(repo => {
            const [idPart] = repo.path ? JSON.parse(identify(JSON.stringify([repo.path, '']))) : [''];
            const repositoryId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(idPart) ? idPart.toLowerCase() : null;
            const summary = summarizeRepoSessions(sessionsState, { checkoutPath: repo.path, repositoryId });
            const claimSummary = summarizeRepoClaims(claimsState, { checkoutPath: repo.path, repositoryId });
            const ownership = repo.telemetry?.isGit
              ? classifyWorktreeOwnership({
                  checkoutPath: repo.path,
                  repositoryId,
                  branch: repo.telemetry.branch,
                  dirty: repo.telemetry.dirty,
                  unmerged: repo.telemetry.unmerged,
                }, { sessionsState, claimsState }).ownership
              : null;
            return {
              ...repo,
              presence: {
                live: summary.live.length,
                stale: summary.stale.length,
                activeClaims: claimSummary.active.length,
                exclusiveGuards: claimSummary.guards.length,
                ...(ownership ? { ownership } : {}),
                sessions: summary.sessions.slice(0, 8).map(({ sessionId, harness, node, branch, objective, status, freshness, lastActivityAt }) =>
                  ({ sessionId, harness, node, branch, objective, status, freshness, lastActivityAt })),
              },
            };
          }),
        };
      }
      if (subcommand === 'plan' || subcommand === 'run') {
        result.next = eligibleProjects(result, state, identify)
          .map(({ project, repository }) => ({ repository: repository.name, project: project.name, next: project.tasks.next }));
      }
    }
    if (['status', 'plan'].includes(subcommand) && !values['include-archive']) result = currentPortfolioReport(result);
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
