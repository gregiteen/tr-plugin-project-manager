import { hostCore } from './host.mjs';

const [{ getPlugin }, { runPluginCommand }, { loadPluginModule }, { pluginExecutionEnabled }] = await Promise.all([
  hostCore('plugin-loader'), hostCore('plugin-runner'), hostCore('plugin-runtime'), hostCore('plugin-state'),
]);

function parseReply(reply) {
  for (const line of (reply.stdout ?? reply.output ?? '').trim().split('\n').reverse()) {
    try { return JSON.parse(line); } catch { /* progress can precede the result */ }
  }
  throw new Error((reply.stderr || 'Metaharness returned no structured result').trim());
}

const terminalFailureKinds = new Set(['auth', 'fatal', 'permission', 'config', 'invalid']);
const transientHoldPattern = /\b(quota|allowance|rate\s*limit|capacity)\b/i;
const terminalErrorPattern = /\b(auth(?:entication|orization)?\s+(?:failed|error|required|expired)|unauthorized|invalid[_\s]+(?:api[_\s]+key|token|credentials?)|not\s+logged\s+in|login\s+required|token\s+expired|permission\s+denied|fatal(?:\s+error)?|cannot\s+retry|non-?retryable)\b/i;

function isNonRetryable(parent, progress) {
  return parent?.canRetry === false
    || progress?.status?.canRetry === false
    || progress?.status?.result?.canRetry === false
    || progress?.hostAdmission?.canRetry === false;
}

function isTerminalAuthOrFatal(parent, progress) {
  const kind = String(parent?.failureKind ?? progress?.status?.result?.failureKind ?? '').trim().toLowerCase();
  if (terminalFailureKinds.has(kind)) return true;
  const message = String(parent?.lastError ?? progress?.status?.result?.error ?? progress?.hostAdmission?.lastError ?? '');
  if (!message || transientHoldPattern.test(message)) return false;
  return terminalErrorPattern.test(message);
}

function deadEndOutcome(parent, progress, fallback) {
  return { state: 'blocked', code: 'operator-blocked', reason: parent?.lastError || progress?.status?.result?.error || progress?.hostAdmission?.lastError || fallback };
}

function waitingOnOperator(progress) {
  return Object.values(progress.waiting ?? {}).flat().some(value => value && typeof value === 'object');
}

function parentOutcome(parent, progress) {
  if (parent.status === 'completed') return { state: 'finished' };
  if (parent.status === 'cancelled') return { state: 'cancelled', reason: 'Metaharness cancelled the parent.' };
  if (parent.status === 'failed') {
    if (isNonRetryable(parent, progress) || isTerminalAuthOrFatal(parent, progress)) {
      return deadEndOutcome(parent, progress, 'Metaharness failed with a non-retryable error requiring operator action.');
    }
    return { state: 'failed', reason: parent.lastError || 'Metaharness could not complete the parent.' };
  }
  if (parent.status === 'stalled' || progress.status?.state === 'stalled') {
    if (isNonRetryable(parent, progress) || isTerminalAuthOrFatal(parent, progress)) {
      return deadEndOutcome(parent, progress, 'Metaharness parent stalled with a non-retryable error requiring operator action.');
    }
    return { state: 'failed', reason: parent.lastError || progress.status?.result?.error || 'Metaharness reports a stalled parent.' };
  }
  if (parent.status === 'running' && !waitingOnOperator(progress)) return { state: 'running' };
  if (isNonRetryable(parent, progress)) {
    return deadEndOutcome(parent, progress, 'Metaharness parent is waiting with canRetry=false and cannot recover automatically.');
  }
  if (isTerminalAuthOrFatal(parent, progress)) {
    return deadEndOutcome(parent, progress, 'Metaharness parent hit a terminal authentication or fatal failure requiring operator action.');
  }
  return { state: 'waiting', reason: parent.lastError || (parent.needsReview
    ? 'Metaharness is waiting for review.' : 'Metaharness is waiting for recovery or operator input.') };
}

function hasOutstandingWork(result) {
  return result.queued || result.needsReview || result.needsLanding || result.recoverable || ['quota', 'lost'].includes(result.failureKind);
}

export function metaharnessClient(projectRoot = process.cwd()) {
  const jobs = () => loadPluginModule('meta-harness', 'background-dispatch', { projectRoot, activeRequired: true });
  async function command(subcommand, args, cwd) {
    const plugin = getPlugin('meta-harness', cwd);
    if (!plugin?.valid) throw new Error('Metaharness is missing or invalid');
    const reply = await runPluginCommand(plugin, { subcommand, args: [...args, '--json'], cwd, projectRoot: cwd });
    const result = parseReply(reply);
    if (!reply.ok || result.ok === false) throw new Error(result.error || `Metaharness ${subcommand} failed`);
    return result;
  }

  return {
    availability(cwd = projectRoot) {
      const plugin = getPlugin('meta-harness', cwd);
      if (!plugin?.valid) return { state: 'unavailable', reason: 'Metaharness is missing or invalid.' };
      if (!pluginExecutionEnabled(plugin, { projectRoot: cwd })) {
        return { state: 'disabled', reason: 'Metaharness is disabled. Job results refresh when it is enabled.' };
      }
      return { state: 'enabled' };
    },
    async start(repo, brief, title) {
      const result = await command('orchestrate', [brief, '--title', title, '--cwd', repo.path,
        '--execute', '--background', '--gate', '--tier', 'full', '--auto-review'], repo.path);
      if (result.background !== true || typeof result.job !== 'string' || !result.job) throw new Error('Metaharness did not confirm background dispatch');
      return result.job;
    },
    async find(title) {
      const { exactJob, jobPage } = await jobs();
      for (let offset = 0; ; offset += 100) {
        const ids = jobPage({ limit: 100, offset });
        const match = ids.find(id => {
          const record = exactJob(id)?.record;
          return record?.operation === 'orchestrate' && record.title === title;
        });
        if (match || ids.length < 100) return match ?? null;
      }
    },
    async inspect(id) {
      // Watch exposes the durable parent even before the initial process has written a result.
      const progress = await command('watch', [id, '--tail', '1'], projectRoot);
      const parent = progress.orchestration;
      if (progress.job?.id !== id || progress.job.operation !== 'orchestrate' || (parent && parent.id !== id)) {
        return { state: 'waiting', reason: 'Metaharness did not confirm the exact parent receipt.' };
      }
      if (parent) return parentOutcome(parent, progress);
      if (waitingOnOperator(progress)) {
        if (isNonRetryable(null, progress) || isTerminalAuthOrFatal(null, progress)) {
          return deadEndOutcome(null, progress, 'Metaharness is waiting on a non-retryable operator blocker.');
        }
        return { state: 'waiting', reason: 'Metaharness is waiting for operator input.' };
      }
      if (progress.status?.state === 'stalled') {
        if (isNonRetryable(null, progress) || isTerminalAuthOrFatal(null, progress)) {
          return deadEndOutcome(null, progress, 'Metaharness job stalled with canRetry=false.');
        }
        return { state: 'failed', reason: progress.status.result?.error || 'Metaharness reports a stalled job.' };
      }
      if (progress.status?.state === 'running') return { state: 'running' };
      if (['queued', 'waiting'].includes(progress.status?.state)) {
        if (isNonRetryable(null, progress) || isTerminalAuthOrFatal(null, progress)) {
          return deadEndOutcome(null, progress, 'Metaharness job is waiting with canRetry=false and cannot recover automatically.');
        }
        return { state: 'waiting', reason: progress.status.result?.error || 'Metaharness is waiting for recovery.' };
      }
      const { exactJob } = await jobs();
      const result = exactJob(id)?.result;
      if (!result) return { state: 'waiting', reason: 'Metaharness has no confirmed terminal result for the original parent.' };
      if (result.cancelled) return { state: 'cancelled', reason: 'Metaharness cancelled the parent.' };
      if (hasOutstandingWork(result) || result.subtasks?.some(hasOutstandingWork)) {
        return { state: 'waiting', reason: result.error || 'Metaharness is waiting for capacity, landing, or review.' };
      }
      if (result.ok && result.executed === true) return { state: 'finished' };
      if (result.canRetry === false || isTerminalAuthOrFatal(null, { status: { result } })) {
        return deadEndOutcome(null, { status: { result } }, 'Metaharness failed with a non-retryable error requiring operator action.');
      }
      const reason = result.error || result.subtasks?.find(task => !task.ok)?.error || 'Metaharness did not produce a verified execution result.';
      return { state: 'failed', reason };
    },
  };
}
