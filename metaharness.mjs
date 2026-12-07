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

function waitingOnOperator(progress) {
  return Object.values(progress.waiting ?? {}).flat().some(value => value && typeof value === 'object');
}

function parentOutcome(parent, progress) {
  const failureKind = parent.failureKind || (typeof parent.reason === 'string' && !/\s/.test(parent.reason) ? parent.reason : null);
  const meta = failureKind ? { failureKind } : {};
  if (parent.status === 'completed') return { state: 'finished' };
  if (parent.status === 'cancelled') return { state: 'cancelled', reason: 'Metaharness cancelled the parent.', ...meta };
  if (parent.status === 'failed') return { state: 'failed', reason: parent.lastError || 'Metaharness could not complete the parent.', ...meta };
  if (parent.status === 'running' && !waitingOnOperator(progress)) return { state: 'running' };
  return { state: 'waiting', reason: parent.lastError || (parent.needsReview
    ? 'Metaharness is waiting for review.' : 'Metaharness is waiting for recovery or operator input.'), ...meta };
}

function hasOutstandingWork(result) {
  return result.queued || result.held || result.needsReview || result.needsLanding || result.recoverable || ['quota', 'host-capacity', 'circuit-breaker', 'review-unavailable', 'lost'].includes(result.failureKind);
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
      const plugin = getPlugin('meta-harness', repo.path);
      if (!plugin?.valid) throw new Error('Metaharness is missing or invalid');
      const reply = await runPluginCommand(plugin, {
        subcommand: 'orchestrate',
        args: [brief, '--title', title, '--cwd', repo.path, '--priority', 'background',
          '--execute', '--background', '--gate', '--tier', 'full', '--auto-review', '--json'],
        cwd: repo.path,
        projectRoot: repo.path,
      });
      const result = parseReply(reply);
      if (result.launchPrevented === true && !result.job) {
        return {
          id: null,
          state: 'refused',
          launchPrevented: true,
          priority: 'background',
          failureKind: result.failureKind || 'admission-unavailable',
          reason: result.error || 'Metaharness refused job admission before launch.',
        };
      }
      if (typeof result.job === 'string' && result.job && (result.background === true || result.held === true || result.queued === true)) {
        const held = result.held === true || result.queued === true;
        return {
          id: result.job,
          state: held ? 'waiting' : 'running',
          priority: 'background',
          ...(held ? { held: true } : {}),
          ...(result.failureKind ? { failureKind: result.failureKind } : held ? { failureKind: 'host-capacity' } : {}),
          ...(result.error ? { reason: result.error } : {}),
        };
      }
      if (!reply.ok || result.ok === false) throw new Error(result.error || 'Metaharness orchestrate failed');
      throw new Error('Metaharness did not confirm background dispatch');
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
      if (waitingOnOperator(progress)) return { state: 'waiting', reason: 'Metaharness is waiting for operator input.' };
      if (progress.status?.state === 'stalled') return { state: 'waiting', reason: 'Metaharness reports a stalled job.' };
      if (progress.status?.state === 'running') return { state: 'running' };
      if (['queued', 'waiting'].includes(progress.status?.state)) {
        const failureKind = progress.status.result?.failureKind;
        return { state: 'waiting', reason: progress.status.result?.error || 'Metaharness is waiting for recovery.',
          ...(failureKind ? { failureKind } : {}) };
      }
      const { exactJob } = await jobs();
      const result = exactJob(id)?.result;
      if (!result) return { state: 'waiting', reason: 'Metaharness has no confirmed terminal result for the original parent.' };
      if (result.cancelled) return { state: 'cancelled', reason: 'Metaharness cancelled the parent.' };
      if (hasOutstandingWork(result) || result.subtasks?.some(hasOutstandingWork)) {
        const failureKind = result.failureKind || result.subtasks?.find(hasOutstandingWork)?.failureKind;
        return { state: 'waiting', reason: result.error || 'Metaharness is waiting for capacity, landing, or review.',
          ...(failureKind ? { failureKind } : {}) };
      }
      if (result.ok && result.executed === true) return { state: 'finished' };
      const failureKind = result.failureKind || result.subtasks?.find(task => !task.ok)?.failureKind;
      const reason = result.error || result.subtasks?.find(task => !task.ok)?.error || 'Metaharness did not produce a verified execution result.';
      return { state: 'failed', reason, ...(failureKind ? { failureKind } : {}) };
    },
  };
}
