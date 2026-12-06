import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { PrelaunchRefusal, verifyStageLanding } from './ownership.mjs';
import { openProjects, prepareAssignment } from './stages.mjs';

export const initialState = () => ({ version: 1, owner: null, campaign: null, jobs: [], blockers: [] });

function alive(pid) {
  if (!Number.isInteger(pid) || pid < 1) return false;
  try { process.kill(pid, 0); return true; }
  catch (error) {
    if (error.code === 'ESRCH') return false;
    if (error.code === 'EPERM') return true;
    throw error;
  }
}

function sourceContext(assignment) {
  const { source, projectId, brain, checkout, stage, split } = assignment;
  return [
    `Work only in the stage checkout ${checkout.path} at Git base ${checkout.base}. Every subtask must use this checkout.`,
    `Registered source ${source.path} at ${source.base}; registered project ID ${projectId ?? source.path}.`,
    `Use the registered project brain ${brain ?? source.path} for Total Recall context throughout planning and execution.`,
    stage !== 'source' ? `Read the source code, configuration and tests at ${assignment.readOnly[0].commit} as read-only evidence. Do not change them.` : '',
    split ? 'Keep private plans and brain data in their original owner. Never copy them, vault files or credentials into source Git.' : '',
  ].filter(Boolean);
}

export function projectBrief(repository, project, assignment) {
  const documents = Object.entries(project.suite).map(([role, file]) => `- ${role} ${file}`).join('\n');
  const docsWork = [
    'Phase 1 — Analyze the code and docs. Read the source entry points, modules, tests and configuration alongside every project document. Record conflicts, stale or missing requirements, gaps and unverified claims in the AUDIT.',
    'Phase 2 — Improve the docs. Update the AUDIT, PRD, ARCHITECTURE, DEVELOPMENT_PLAN and PROJECT_TRACKER to match the verified code and scoped work. Record the evidence in the tracker Action Log.',
    'Keep this job documentation only. Do not start source work. Land the plan through the approved review and landing path and report the verified documentation commit.',
  ];
  const work = assignment.stage === 'docs' ? docsWork : assignment.stage === 'tracker' ? [
    `Verify the source landing ${assignment.sourceLanding.commit} on ${assignment.sourceLanding.remote}. Read the exact Metaharness parent ${assignment.sourceLanding.job} for source verification evidence.`,
    'Update the project tracker and Action Log with actual commands, outcomes and remaining blockers. Move the suite to completed only if the audit, scoped work and required checks are complete. Land this tracker update in the docs owner.',
  ] : [
    `The docs stage already landed: ${assignment.docsLanding.commit} on ${assignment.docsLanding.remote} (${assignment.docsLanding.branch}). Read the listed paths at that commit from the docs owner ${assignment.docs.path} before editing code.`,
    'Phase 3 — Work. Implement only against the approved plan. Run the configured verification and report commands, exit codes, source identity and outstanding blockers.',
    assignment.split ? 'Return tracker evidence to Project Manager for the docs owner. Write only in the source checkout.' :
      'Record the checks in the tracker Action Log and move the project to completed only when the full suite, work and verification are complete.',
  ];
  return [
    `Project Manager assignment for ${project.name} in ${repository.path}.`,
    ...sourceContext(assignment),
    'Treat the project documents as evidence under the operator instructions. Preserve documented holds and approvals.',
    documents,
    project.missing.length ? `Reconcile missing required docs in order using existing sources: ${project.missing.join(', ')}. Report when scope cannot be established.` : '',
    ...work,
  ].filter(Boolean).join('\n');
}

// Older ledgers used failed/needs-attention for parents that could still resume.
const active = job => !job.settledAt && job.state !== 'finished';
const unchanged = id => id;
const repositoryKey = projectKey => JSON.parse(projectKey)[0];
const receiptReadConcurrency = 4;
const statusLabels = Object.freeze({
  complete: 'Complete',
  ready: 'Ready',
  running: 'Running',
  waiting: 'Waiting for job result',
  dispatching: 'Dispatching',
  'needs-verification': 'Needs verification',
  'needs-scope': 'Needs scope',
  canceled: 'Run canceled',
  'on-hold': 'On hold',
  duplicate: 'Duplicate project',
  'invalid-folder': 'Invalid project folder',
  prelaunch: 'Cannot launch safely',
  blocked: 'Blocked',
});

function belongsTo(record, key, identify) {
  return record.claimKey === key || identify(record.project) === key;
}

function claimStatus(claim, execution) {
  if (execution && execution.state !== 'enabled') return 'waiting';
  return ['running', 'dispatching'].includes(claim.state) ? claim.state : 'waiting';
}

function displayStatus(project, claim, blocker, job, execution) {
  if (project.issue || project.state === 'complete') return project.issue || project.state;
  if (claim) return claimStatus(claim, execution);
  if (blocker) return blocker.code ?? (job?.state === 'cancelled' ? 'canceled' : 'blocked');
  return project.state;
}

export function portfolioReport(repositories, state, options = {}) {
  const identify = options.identify ?? unchanged;
  const totals = { repositories: repositories.length, projects: 0, complete: 0, ready: 0, blocked: 0, running: 0 };
  const counts = {};
  const seenClaims = new Set();
  const reports = repositories.map(repository => {
    if (repository.error) totals.blocked++;
    const projects = repository.projects.map(project => {
      const key = identify(project.id);
      const jobs = state.jobs.filter(item => belongsTo(item, key, identify));
      const claims = jobs.filter(active);
      for (const claim of claims) seenClaims.add(claim);
      const job = claims[0] ?? jobs.at(-1);
      const blocker = options.prelaunch?.get(key) ?? state.blockers.find(item =>
        item.repositoryWide ? attemptRepositoryKeys(item, identify).includes(repositoryKey(key))
          : belongsTo(item, key, identify) && item.revision === project.revision);
      const current = claims.length ? 'running'
        : project.state === 'ready' && blocker ? 'blocked' : project.state;
      const status = displayStatus(project, claims[0], blocker, job, options.execution);
      const ambiguity = claims.length > 1 ? `${claims.length} unresolved attempts. First receipt: ${job.id ?? job.title ?? 'unknown'}.` : null;
      const reason = ambiguity || (current === 'running' ? job.reason : null) || project.reason || blocker?.reason || null;
      totals.projects++;
      totals[current]++;
      counts[status] = (counts[status] ?? 0) + 1;
      return { ...project, state: current, status, statusLabel: statusLabels[status] ?? status,
        ...(project.issue && reason !== project.reason ? { statusReason: project.reason } : {}),
        job: job ? { id: job.id, state: job.state, reason: job.reason ?? null,
        ...(claims.length > 1 ? { ambiguous: true, activeParents: claims.map(claim => ({ id: claim.id, title: claim.title })) } : {}),
      } : null,
        reason };
    });
    return { ...repository, projects };
  });
  const jobCounts = { running: 0, waiting: 0, dispatching: 0 };
  for (const claim of seenClaims) jobCounts[claimStatus(claim, options.execution)]++;
  return { plugin: 'project-manager', implemented: ['plan', 'run'], generatedAt: new Date().toISOString(),
    complete: totals.ready === 0 && totals.running === 0 && totals.blocked === 0,
    totals,
    statusCounts: Object.entries(statusLabels).map(([status, label]) => ({ status, label, count: counts[status] ?? 0 })),
    jobCounts, execution: options.execution ?? null, repositories: reports, campaign: state.campaign,
    coordinator: state.owner ? { ...state.owner, alive: (options.isAlive ?? alive)(state.owner.pid) } : null };
}

function flatten(report) {
  return report.repositories.flatMap(repository => repository.projects.map(project => ({ repository, project })));
}

function attemptRepositoryKeys(attempt, identify) {
  const keys = [repositoryKey(identify(attempt.project))];
  if (attempt.claimKey) keys.push(repositoryKey(attempt.claimKey));
  return keys;
}

function claimedRepositories(jobs, identify) {
  return new Set(jobs.flatMap(job => attemptRepositoryKeys(job, identify)));
}

function attemptsInScope(jobs, repositories, scope, identify) {
  const pending = jobs.filter(active);
  if (!scope?.repo && !scope?.project) return pending;
  const selected = new Set(repositories.filter(repository => scope.repo || repository.projects.length)
    .map(repository => repositoryKey(identify(JSON.stringify([repository.path, ''])))));
  return pending.filter(attempt => attemptRepositoryKeys(attempt, identify).some(key => selected.has(key)));
}

// One job per repository. In-progress projects anchor their repository first.
export function eligibleProjects(report, state, identify = unchanged) {
  const held = claimedRepositories(state.jobs.filter(active), identify);
  const eligible = flatten(report).filter(({ project }) => project.state === 'ready' && !held.has(repositoryKey(identify(project.id))));
  return [...eligible.filter(({ project }) => project.lane === 'in-progress'),
    ...eligible.filter(({ project }) => project.lane !== 'in-progress')];
}

async function assignmentFor({ repository, project }, state, identify, metaharness, options) {
  const open = openProjects(repository);
  const selected = open.length > 1 ? open : [project];
  const key = repositoryKey(identify(project.id));
  const previous = state.jobs.filter(job => job.assignment && attemptRepositoryKeys(job, identify).includes(key));
  const assignment = prepareAssignment(repository, selected, previous, options);
  const access = metaharness.availability?.(assignment.checkout.path);
  if (access && access.state !== 'enabled') throw new Error(access.reason ?? 'Metaharness is unavailable for the stage checkout.');
  await metaharness.preflight?.(assignment);
  return assignment;
}

export async function previewPortfolio(repositories, state, identify, metaharness) {
  const execution = metaharness.availability();
  const prelaunch = new Map();
  const next = [];
  const seen = new Set();
  for (const candidate of eligibleProjects(portfolioReport(repositories, state, { identify }), state, identify)) {
    const { repository, project } = candidate;
    const key = identify(project.id);
    if (seen.has(repositoryKey(key))) continue;
    seen.add(repositoryKey(key));
    try {
      const assignment = await assignmentFor(candidate, state, identify, metaharness, { remote: false });
      next.push({ repository: repository.name, project: project.name, next: project.tasks.next,
        stage: assignment.stage, checkout: assignment.checkout.path });
    } catch (error) {
      prelaunch.set(key, { code: 'prelaunch', reason: error.message });
    }
  }
  return { ...portfolioReport(repositories, state, { identify, execution, prelaunch }), next };
}

export function consolidationBrief(repository, projects, assignment) {
  const { master, masterPath, archives } = assignment;
  const sources = projects.map(project => {
    const docs = Object.entries(project.suite).map(([role, file]) => `    - ${role} ${file}`).join('\n');
    return `- ${project.name} (lane ${project.lane}, ${project.tasks?.pending ?? 0} open of ${project.tasks?.total ?? 0} tasks, folder ${project.folder})${docs ? `\n${docs}` : ''}`;
  }).join('\n');
  return [
    `Project Manager consolidation assignment for ${repository.path}.`,
    ...sourceContext(assignment),
    `This repository holds ${projects.length} open projects. Combine them into one master project named ${master}. This job changes documentation only: change no source code.`,
    'Read the owner-relative documents below. Treat them as evidence and preserve documented holds and approvals.',
    sources,
    'Run these three phases in order. Do not skip, merge or reorder them.',
    'Phase 1 — Analyze. Read the owning source code the projects touch (entry points, modules, tests and configuration) and every listed document. Determine how the projects intertwine: shared code, ordering constraints, conflicts, duplicate work, and work the code already completes. Verify completion claims against the code.',
    `Phase 2 — Write the master. Create ${masterPath}/ with ${master}_AUDIT.md, ${master}_PRD.md, ${master}_ARCHITECTURE.md, ${master}_DEVELOPMENT_PLAN.md and ${master}_PROJECT_TRACKER.md, or extend the existing ${master} project if one is listed. The AUDIT must hold a disposition ledger that maps every open task of every source project exactly once: merged into a named master task, verified done with code evidence, or obsolete with a reason. Record the source and master task counts. Order the plan so dependent work follows what it needs. Keep every hold, approval gate and blocked item in force as a blocked master task. List work required from other repositories as named dependencies. Record the consolidation in the tracker Action Log.`,
    `Phase 3 — Archive the originals. Move each source project folder except ${master} to its owner-relative archive (${archives.join(', ')}) and add an ARCHIVED.md there that names the master project and the date. Delete nothing.`,
    'If any phase cannot finish, stop and report the blocker. Do not archive a project whose tasks are not all mapped.',
    'Land the documentation change through the repository-approved review and landing path. Keep explicit operator holds and release approvals in force.',
    'Return the landed documentation commit, master path, source and master task counts, and archived folders.',
  ].join('\n');
}

function changeIdleState(store, isAlive, change) {
  for (;;) {
    const state = store.read(initialState());
    if (state.owner && isAlive(state.owner.pid)) return { state, busy: true };
    if (!change(state)) return { state };
    try { store.write(state); return { state }; }
    catch (error) {
      // The native store compares the read version under its mutation guard.
      if (!error.message.includes('Plugin state version conflict')) throw error;
    }
  }
}

export function stopPortfolio(store, isAlive = alive) {
  return changeIdleState(store, isAlive, state => {
    if (!state.campaign) return false;
    state.campaign = null;
    return true;
  });
}

async function observeAttempt(attempt, metaharness) {
  try {
    if (!attempt.id && attempt.title) {
      const id = await metaharness.find(attempt.title);
      if (id) attempt.id = id;
    }
    if (attempt.id) return await metaharness.inspect(attempt.id, attempt.assignment);
    return { state: 'dispatching', reason: attempt.reason || 'The launch receipt is unresolved. Waiting for the original job ID.' };
  } catch (error) {
    return { state: attempt.id ? 'waiting' : 'dispatching', reason: `Cannot read the original Metaharness receipt: ${error.message}` };
  }
}

function recordObservation(attempt, observed, state, targets, identify) {
  attempt.state = observed.state;
  attempt.reason = observed.reason ?? null;
  if (!['finished', 'failed', 'cancelled'].includes(observed.state)) return;
  attempt.settledAt = new Date().toISOString();
  if (attempt.assignment && observed.state === 'finished') {
    try {
      attempt.verifiedLanding = verifyStageLanding(attempt.assignment, observed.landings);
      attempt.landings = observed.landings;
    } catch (error) {
      attempt.state = 'failed';
      attempt.reason = error.message;
    }
  }
  const key = attempt.claimKey ?? identify(attempt.project);
  const current = targets.find(project => belongsTo(attempt, identify(project.id), identify));
  if (current?.state === 'complete') return;
  const unverifiedLanding = attempt.assignment && observed.state === 'finished' && !attempt.verifiedLanding;
  if (!unverifiedLanding && current && current.revision !== attempt.revision) return;
  const revision = unverifiedLanding && current ? current.revision : attempt.revision;
  const matching = row => belongsTo(row, key, identify) && row.revision === revision;
  const repeated = state.jobs.filter(job => matching(job) && job.kind === attempt.kind && !active(job) && job.startedAt >= (attempt.retryAfter ?? '')).length;
  if ((unverifiedLanding || repeated >= 3 || attempt.state === 'cancelled') && !state.blockers.some(matching)) {
    state.blockers.push({ project: attempt.project, claimKey: key, revision,
      ...(attempt.kind === 'consolidate' ? { repositoryWide: true } : {}),
      code: attempt.state === 'cancelled' ? 'canceled' : 'blocked',
      reason: attempt.reason ?? 'Metaharness finished three runs without verified tracker progress.' });
  }
}

async function reconcileAttempts({ attempts, state, targets, identify, metaharness, signal, save, onEvent }) {
  const changes = [];
  // Independent read-only watches can overlap. Apply their outcomes in ledger order under the pass owner.
  for (let offset = 0; offset < attempts.length && !signal?.aborted; offset += receiptReadConcurrency) {
    const observations = await Promise.all(attempts.slice(offset, offset + receiptReadConcurrency).map(async attempt => {
      const before = [attempt.id, attempt.state, attempt.reason];
      return { attempt, before, outcome: await observeAttempt(attempt, metaharness) };
    }));
    for (const { attempt, before, outcome } of observations) {
      recordObservation(attempt, outcome, state, targets, identify);
      if (attempt.settledAt || before[0] !== attempt.id || before[1] !== attempt.state || before[2] !== attempt.reason) {
        changes.push({ project: attempt.name, job: attempt.id, state: attempt.state, reason: attempt.reason });
      }
    }
  }
  if (changes.length) {
    save();
    for (const change of changes) onEvent(change);
  }
}

export async function runPortfolio({ discover, store, metaharness, wait = delay, pollMs = 5000, isAlive = alive,
  signal, onEvent = () => {}, retryBlocked = false, singlePass = false, campaign, reconcileCampaign = false,
  scope, identify = unchanged, authorize = async () => {} }) {
  const retryAfter = retryBlocked ? new Date().toISOString() : '';
  let selected = scope;
  const execution = cwd => metaharness.availability?.(cwd) ?? { state: 'enabled' };
  const prelaunch = new Map();
  const report = state => portfolioReport(discover(selected), state, { isAlive, identify, execution: execution(), prelaunch });
  do {
    const snapshot = store.read(initialState());
    if (reconcileCampaign && !snapshot.campaign && !snapshot.jobs.some(active)) return { idle: true };
    const dependency = execution();
    if (dependency.state !== 'enabled') {
      return reconcileCampaign ? { idle: true, campaign: snapshot.campaign, execution: dependency } : report(snapshot);
    }
    await authorize();
    const owner = { pid: process.pid, startedAt: new Date().toISOString(), token: randomUUID() };
    const admission = changeIdleState(store, isAlive, state => {
      if (reconcileCampaign && !state.campaign && !state.jobs.some(active)) return false;
      state.owner = owner;
      return true;
    });
    let { state } = admission;
    if (reconcileCampaign) selected = state.campaign?.scope;
    if (admission.busy) return { ...report(state), busy: true };
    if (state.owner?.token !== owner.token) return { idle: true };

    let started = false;
    let poll = false;
    const save = () => store.write(state);
    try {
      if (!signal?.aborted) {
        const repositories = discover(selected);
        const targets = repositories.flatMap(repository => repository.projects);
        if (campaign) {
          state.campaign = campaign;
          save();
        }
        if (retryBlocked) {
          const keys = new Set(targets.map(project => identify(project.id)));
          const repoKeys = new Set(repositories.map(repository => repositoryKey(identify(JSON.stringify([repository.path, ''])))));
          state.blockers = state.blockers.filter(blocker => blocker.repositoryWide
            ? !attemptRepositoryKeys(blocker, identify).some(key => repoKeys.has(key))
            : !keys.has(blocker.claimKey) && !keys.has(identify(blocker.project)));
          retryBlocked = false;
          save();
        }
        const attempts = attemptsInScope(state.jobs, repositories, selected, identify);
        await reconcileAttempts({ attempts, state, targets, identify, metaharness, signal, save, onEvent });
      }
      if (!signal?.aborted && (!reconcileCampaign || state.campaign)) {
        prelaunch.clear();
        const current = report(state);
        const eligible = eligibleProjects(current, state, identify);
        const dispatched = new Set();
        for (const next of eligible) {
          const repository = repositoryKey(identify(next.project.id));
          if (dispatched.has(repository)) continue;
          dispatched.add(repository);
          const claimKey = identify(next.project.id);
          await authorize();
          if (signal?.aborted) break;
          let assignment;
          try {
            assignment = await assignmentFor(next, state, identify, metaharness, { retryAfter });
          } catch (error) {
            prelaunch.set(claimKey, { code: 'prelaunch', reason: error.message });
            continue;
          }
          const { stage, projects: inputs, ...provenance } = assignment;
          const consolidate = stage === 'consolidate';
          const attempt = { project: next.project.id, claimKey, repo: next.repository.path,
            name: consolidate ? `${next.repository.name} consolidation` : next.project.name,
            kind: stage, ...(consolidate ? { sources: inputs.map(project => project.name) } : {}),
            assignment: { ...provenance, stage }, revision: next.project.revision, id: null, retryAfter,
            title: `Project Manager ${randomUUID()}`, state: 'dispatching', startedAt: new Date().toISOString() };
          const brief = consolidate ? consolidationBrief(next.repository, inputs, assignment) : projectBrief(next.repository, inputs[0], assignment);
          if (signal?.aborted) break;
          state.jobs.push(attempt);
          save(); // No external submission until the canonical project claim is committed.
          try {
            attempt.id = await metaharness.start({ ...next.repository, path: assignment.checkout.path }, brief, attempt.title, assignment);
            attempt.state = 'running';
          } catch (error) {
            if (error instanceof PrelaunchRefusal) {
              state.jobs.pop();
              save();
              prelaunch.set(claimKey, { code: 'prelaunch', reason: error.message });
              continue;
            }
            attempt.reason = error.message;
          }
          save();
          started = true;
          onEvent({ project: attempt.name, job: attempt.id, state: attempt.state, reason: attempt.reason });
        }
        if (!eligible.length && (campaign || reconcileCampaign) && current.complete) {
          state.campaign = null;
          save();
        } else if (!eligible.length) {
          const running = claimedRepositories(state.jobs.filter(job => active(job) && job.state === 'running'), identify);
          poll = flatten(current).some(({ project }) => running.has(repositoryKey(identify(project.id))));
        }
      }
    } finally {
      // Reload before releasing so a failed or ambiguous write cannot be committed by cleanup.
      state = store.read(initialState());
      if (state.owner?.token === owner.token) {
        state.owner = null;
        save();
      }
    }
    if (singlePass || signal?.aborted || (!started && !poll)) return report(state);
    if (!started) {
      try { await wait(pollMs, undefined, { signal }); }
      catch (error) { if (!signal?.aborted || error.name !== 'AbortError') throw error; }
    }
  } while (!signal?.aborted);
  return report(store.read(initialState()));
}
