import { hostCore } from './host.mjs';

const [{ getPlugin }, { runPluginCommand }, { loadPluginModule }] = await Promise.all([
  hostCore('plugin-loader'), hostCore('plugin-runner'), hostCore('plugin-runtime'),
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
    async start(repo, brief, title) {
      const result = await command('orchestrate', [brief, '--title', title, '--cwd', repo.path,
        '--execute', '--background', '--gate', '--tier', 'full', '--auto-review'], repo.path);
      if (result.background !== true || typeof result.job !== 'string') throw new Error('Metaharness did not confirm background dispatch');
      return result.job;
    },
    async find(title) {
      const { exactJob, jobPage } = await jobs();
      for (let offset = 0; ; offset += 100) {
        const ids = jobPage({ limit: 100, offset });
        const match = ids.find(id => exactJob(id)?.record.title === title);
        if (match || ids.length < 100) return match ?? null;
      }
    },
    async inspect(id) {
      const { exactJob, activeSessions } = await jobs();
      let job = exactJob(id);
      if (!job) return { state: 'needs-attention', reason: 'The Metaharness job record is missing.' };
      if (!job.result) {
        const session = activeSessions({ recentLimit: 0 }).sessions.find(candidate => candidate.job === id);
        if (session?.status === 'stalled') return { state: 'waiting', reason: 'Metaharness reports a stalled job.' };
        if (session) {
          const progress = await command('watch', [id, '--tail', '1'], projectRoot);
          return waitingOnOperator(progress) ? { state: 'waiting', reason: 'Metaharness is waiting for operator input.' } : { state: 'running' };
        }
        job = exactJob(id);
      }
      const result = job?.result;
      if (!result) return { state: 'failed', reason: 'Metaharness stopped without a terminal result.' };
      if (job.record.operation === 'orchestrate' && result.queued) {
        // The original process log remains historical after a durable retry under this parent ID.
        const progress = await command('watch', [id, '--tail', '1'], projectRoot).catch(() => null);
        const parent = progress?.orchestration;
        if (parent?.id === id && parent.status === 'completed') return { state: 'finished' };
        if (parent?.id === id && parent.status === 'running') {
          return waitingOnOperator(progress) ? { state: 'waiting', reason: 'Metaharness is waiting for operator input.' } : { state: 'running' };
        }
        if (parent?.id === id && parent.status === 'waiting') {
          return { state: 'needs-attention', reason: parent.lastError || 'Metaharness is waiting for recovery.' };
        }
        if (parent?.id === id && parent.status === 'cancelled') {
          return { state: 'needs-attention', reason: 'Metaharness cancelled the parent.' };
        }
        if (parent?.id === id && parent.status === 'failed') {
          return { state: 'failed', reason: parent.lastError || 'Metaharness could not complete the parent.' };
        }
      }
      if (result.queued || result.needsLanding || result.cancelled) {
        return { state: 'needs-attention', reason: result.error || 'Metaharness is waiting for capacity, landing, or operator follow-up.' };
      }
      if (result.ok && result.executed === true) return { state: 'finished' };
      const reason = result.error || result.subtasks?.find(task => !task.ok)?.error || 'Metaharness did not produce a verified execution result.';
      return { state: 'failed', reason };
    },
  };
}
