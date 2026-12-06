import { hostCore } from './host.mjs';
import { PrelaunchRefusal } from './ownership.mjs';
import { revalidateAssignment } from './stages.mjs';

const [{ getPlugin }, { runPluginCommand }, { loadPluginModule }, { pluginExecutionEnabled }] = await Promise.all([
  hostCore('plugin-loader'), hostCore('plugin-runner'), hostCore('plugin-runtime'), hostCore('plugin-state'),
]);

function parseReply(reply) {
  for (const line of (reply.stdout ?? reply.output ?? '').trim().split('\n').reverse()) {
    try { return JSON.parse(line); } catch { /* progress can precede the result */ }
  }
  throw new Error((reply.stderr || 'Metaharness returned no structured result').trim());
}

function waitingOnOperator(progress) {
  return Object.values(progress.waiting ?? {}).flat().some(value => value && typeof value === 'object');
}

function parentOutcome(parent, progress) {
  if (parent.status === 'completed') return { state: 'finished' };
  if (parent.status === 'cancelled') return { state: 'cancelled', reason: 'Metaharness cancelled the parent.' };
  if (parent.status === 'failed') return { state: 'failed', reason: parent.lastError || 'Metaharness could not complete the parent.' };
  if (parent.status === 'running' && !waitingOnOperator(progress)) return { state: 'running' };
  return { state: 'waiting', reason: parent.lastError || (parent.needsReview
    ? 'Metaharness is waiting for review.' : 'Metaharness is waiting for recovery or operator input.') };
}

function hasOutstandingWork(result) {
  return result.queued || result.needsReview || result.needsLanding || result.recoverable || ['quota', 'lost'].includes(result.failureKind);
}

function requireSupportedAssignment(assignment) {
  if (assignment.split) {
    throw new Error(`Metaharness cannot enforce separate writable and read-only workspaces with the registered source brain. No launch for ${assignment.checkout.path}; source ${assignment.source.path}, plan inputs ${assignment.writePaths.join(', ')}.`);
  }
}

function stageLandings(subtasks, assignment) {
  if (!assignment) return {};
  if (!Array.isArray(subtasks) || subtasks.some(task => task.cwd !== assignment.checkout.path ||
      task.ok !== true || (!task.landing?.verified && !task.landing?.noChanges))) return { landings: [] };
  return { landings: subtasks.map(task => task.landing).filter(landing => landing.verified === true)
    .map(({ remote, branch, commit, verified }) => ({ remote, branch, commit, verified })) };
}

export function metaharnessClient(projectRoot = process.cwd(), {
  admit = requireSupportedAssignment, runCommand = runPluginCommand, getOwner = getPlugin,
  isEnabled = pluginExecutionEnabled,
} = {}) {
  const jobs = () => loadPluginModule('meta-harness', 'background-dispatch', { projectRoot, activeRequired: true });
  async function command(subcommand, args, cwd, assignment) {
    const plugin = getOwner('meta-harness', cwd);
    if (!plugin?.valid) throw new Error('Metaharness is missing or invalid');
    const reply = await runCommand(plugin, { subcommand, args: [...args, '--json'], cwd, projectRoot: cwd, assignment });
    const result = parseReply(reply);
    if (!reply.ok || result.ok === false) throw new Error(result.error || `Metaharness ${subcommand} failed`);
    return result;
  }

  return {
    availability(cwd = projectRoot) {
      const plugin = getOwner('meta-harness', cwd);
      if (!plugin?.valid) return { state: 'unavailable', reason: 'Metaharness is missing or invalid.' };
      if (!isEnabled(plugin, { projectRoot: cwd })) {
        return { state: 'disabled', reason: 'Metaharness is disabled. Job results refresh when it is enabled.' };
      }
      return { state: 'enabled' };
    },
    preflight: admit,
    async start(repo, brief, title, assignment) {
      try {
        if (!assignment || repo.path !== assignment.checkout.path) throw new Error('A verified stage checkout is required.');
        await admit(assignment);
        revalidateAssignment(assignment);
      } catch (error) {
        throw new PrelaunchRefusal(error.message, { cause: error });
      }
      const result = await command('orchestrate', [brief, '--title', title, '--cwd', repo.path,
        '--execute', '--background', '--gate', '--tier', 'full', '--auto-review'], repo.path, assignment);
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
    async inspect(id, assignment) {
      // Watch exposes the durable parent even before the initial process has written a result.
      const progress = await command('watch', [id, '--tail', '1'], projectRoot);
      const parent = progress.orchestration;
      if (progress.job?.id !== id || progress.job.operation !== 'orchestrate' || (parent && parent.id !== id)) {
        return { state: 'waiting', reason: 'Metaharness did not confirm the exact parent receipt.' };
      }
      if (parent) {
        if (assignment && parent.workspace !== assignment.checkout.path) {
          return { state: 'waiting', reason: 'Metaharness did not confirm the recorded stage checkout for this parent.' };
        }
        const outcome = parentOutcome(parent, progress);
        return outcome.state === 'finished' ? { ...outcome, ...stageLandings(parent.subtasks, assignment) } : outcome;
      }
      if (waitingOnOperator(progress)) return { state: 'waiting', reason: 'Metaharness is waiting for operator input.' };
      if (progress.status?.state === 'stalled') return { state: 'waiting', reason: 'Metaharness reports a stalled job.' };
      if (progress.status?.state === 'running') return { state: 'running' };
      if (['queued', 'waiting'].includes(progress.status?.state)) {
        return { state: 'waiting', reason: progress.status.result?.error || 'Metaharness is waiting for recovery.' };
      }
      const { exactJob } = await jobs();
      const result = exactJob(id)?.result;
      if (!result) return { state: 'waiting', reason: 'Metaharness has no confirmed terminal result for the original parent.' };
      if (result.cancelled) return { state: 'cancelled', reason: 'Metaharness cancelled the parent.' };
      if (hasOutstandingWork(result) || result.subtasks?.some(hasOutstandingWork)) {
        return { state: 'waiting', reason: result.error || 'Metaharness is waiting for capacity, landing, or review.' };
      }
      if (result.ok && result.executed === true) return { state: 'finished', ...stageLandings(result.subtasks, assignment) };
      const reason = result.error || result.subtasks?.find(task => !task.ok)?.error || 'Metaharness did not produce a verified execution result.';
      return { state: 'failed', reason };
    },
  };
}
