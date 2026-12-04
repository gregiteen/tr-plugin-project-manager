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
      if (!job) return { jobId: id, repository: null, state: 'needs-attention', terminalState: 'missing-record', reason: 'The Metaharness job record is missing.' };
      if (!job.result) {
        const session = activeSessions({ recentLimit: 0 }).sessions.find(candidate => candidate.job === id);
        if (session?.status === 'stalled') return { state: 'waiting', reason: 'Metaharness reports a stalled job.' };
        if (session) {
          const progress = await command('watch', [id, '--tail', '1'], projectRoot);
          const waiting = Object.values(progress.waiting ?? {}).flat().some(value => value && typeof value === 'object');
          return waiting ? { state: 'waiting', reason: 'Metaharness is waiting for operator input.' } : { state: 'running' };
        }
        job = exactJob(id);
      }
      const result = job?.result;
      const identity = { jobId: id, repository: job?.record?.repo ?? null, branch: null, commit: null };
      if (!result) return { ...identity, state: 'failed', terminalState: 'missing-result', reason: 'Metaharness stopped without a terminal result.' };
      const attempt = Array.isArray(result.attempts) ? result.attempts.at(-1) : null;
      identity.branch = result.branch || attempt?.branch || null;
      identity.commit = result.commit || attempt?.commit || null;
      if (result.queued || result.needsLanding || result.cancelled) {
        const terminalState = result.cancelled ? 'cancelled' : result.queued ? 'queued' : 'needs-landing';
        return { ...identity, state: 'needs-attention', terminalState,
          reason: result.error || 'Metaharness is waiting for capacity, landing, or operator follow-up.' };
      }
      if (result.ok && result.executed === true) return { ...identity, state: 'finished', terminalState: 'succeeded' };
      const reason = result.error || result.subtasks?.find(task => !task.ok)?.error || 'Metaharness did not produce a verified execution result.';
      return { ...identity, state: 'failed', terminalState: 'failed', reason };
    },
  };
}
