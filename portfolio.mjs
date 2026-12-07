import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';

const lanes = ['in-progress', 'planned', 'backlog', 'blocked', 'completed'];
const documents = ['AUDIT', 'PRD', 'ARCHITECTURE', 'DEVELOPMENT_PLAN', 'PROJECT_TRACKER'];

function resolvedCheckout(checkout) {
  try { return realpathSync(checkout); }
  catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM', 'ELOOP'].includes(error.code)) return path.resolve(checkout);
    throw error;
  }
}

export function projectIdentity(registrations) {
  const aliases = new Map();
  const identities = new Map();
  for (const { path: checkout, project_id: id } of registrations) {
    if (typeof checkout !== 'string' || !path.isAbsolute(checkout)) continue;
    const root = resolvedCheckout(checkout);
    aliases.set(checkout, root);
    aliases.set(root, root);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) continue;
    const key = id.toLowerCase();
    if (identities.has(root) && identities.get(root) !== key) throw new Error(`Conflicting registered project IDs for ${root}`);
    identities.set(root, key);
  }
  return project => {
    const [checkout, name] = JSON.parse(project);
    const root = aliases.get(checkout) ?? resolvedCheckout(checkout);
    aliases.set(checkout, root);
    return JSON.stringify([identities.get(root) ?? root, name]);
  };
}

function directoryEntries(directory) {
  const entry = lstatSync(directory, { throwIfNoEntry: false });
  if (!entry) return [];
  if (!entry.isDirectory()) throw new Error(`Expected a real directory at ${directory}`);
  return readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
}

function trackerEvidence(markdown) {
  const tasks = [];
  let heading = '';
  let fence;
  let actionLog = false;
  let evidence = false;
  for (const [index, line] of markdown.split(/\r?\n/).entries()) {
    const marker = line.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = undefined;
      continue;
    }
    if (fence) continue;
    const section = line.match(/^\s{0,3}#{1,6}\s+(.+)$/);
    if (section) {
      heading = section[1];
      actionLog = /^Action Log\s*#*$/i.test(heading.trim());
    }
    if (actionLog) {
      const fields = line.split(/(?<!\\)\|/).slice(1, -1).map(field => field.trim());
      if (fields.length >= 5 && /^\d{4}-\d{2}-\d{2}/.test(fields[0]) && fields[4]) {
        const result = fields[3];
        evidence ||= /\b(pass(?:ed|ing)?|verif(?:ied|ication)|deployed|shipped)\b/i.test(result)
          && !/\b(failed|unverified|pending|not verified)\b/i.test(result);
      }
    }
    if (actionLog) continue;
    const task = line.match(/^\s*(?:[-+*]|\d+[.)])\s+\[([ xX/])\]\s+(.+?)\s*$/);
    if (task) tasks.push({ line: index + 1, text: task[2], done: /^x$/i.test(task[1]), heading });
  }
  return { tasks, evidence, verification: tasks.filter(task => /verif|testing|quality gate|acceptance|readiness/i.test(task.heading)) };
}

function readSuite(folder, name, lane) {
  const files = new Map(directoryEntries(folder).filter(entry => entry.isFile()).map(entry => [entry.name.toUpperCase(), entry.name]));
  const suite = {};
  const bodies = {};
  for (const kind of documents) {
    const file = files.get(`${name.toUpperCase()}_${kind}.MD`) ?? files.get(`${kind}.MD`)
      ?? (kind === 'PROJECT_TRACKER' ? files.get('TRACKER.MD') : undefined);
    if (file) {
      suite[kind] = path.join(folder, file);
      bodies[kind] = readFileSync(suite[kind], 'utf8');
    }
  }
  const tracker = bodies.PROJECT_TRACKER ?? '';
  const { tasks, evidence, verification } = trackerEvidence(tracker);
  const pending = tasks.filter(task => !task.done);
  const auditComplete = /^\s*(?:>\s*)?\**audit status\**\s*:\**\s*complete(?:\s|\*|$)/im.test(bodies.AUDIT ?? '');
  const missing = documents.filter(kind => !bodies[kind]?.trim());
  const verified = !missing.length && auditComplete && tasks.length > 0 && pending.length === 0
    && verification.length > 0 && evidence;
  const revision = createHash('sha256').update(JSON.stringify([
    ...documents.slice(0, -1).map(kind => bodies[kind] ?? ''),
    ...tasks.map(({ text, done, heading }) => [text, done, heading]),
    auditComplete, evidence, lane,
  ])).digest('hex');
  const blocked = lane === 'blocked'
    || /^\s*(?:>\s*)?\**(?:project )?status\**\s*:\**\s*(?:🚫\s*)?(?:blocked|on hold|deferred)\b/im.test(tracker);
  const scoped = Boolean(bodies.PRD?.trim() || pending.length || (lane !== 'backlog' && bodies.AUDIT?.trim()));
  let state = 'ready';
  let reason = null;
  let issue = null;
  if (lane === 'completed' && verified) state = 'complete';
  else if (lane === 'completed') {
    state = 'blocked';
    issue = 'needs-verification';
    reason = 'Project is filed as completed. Its docs are missing verification evidence required for automatic confirmation.';
  } else if (blocked) {
    state = 'blocked';
    issue = 'on-hold';
    reason = 'Project documents mark this work blocked or on hold.';
  } else if (!scoped && !verified) {
    state = 'blocked';
    issue = 'needs-scope';
    reason = 'Project documents contain no scoped work.';
  }
  return { folder, name, lane, state, reason, issue, suite, missing, revision, verified,
    tasks: { total: tasks.length, done: tasks.length - pending.length, pending: pending.length, next: pending[0]?.text ?? null } };
}

export function matchRepoPattern(pattern, registration) {
  const candidate = String(pattern ?? '').trim();
  if (!candidate) return false;
  const name = registration.name || (typeof registration.path === 'string' ? path.basename(registration.path) : '');
  if (candidate === name || candidate === registration.path) return true;
  if (!candidate.includes('*')) return false;
  const regex = new RegExp(`^${candidate.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
  return regex.test(name) || (typeof registration.path === 'string' && regex.test(path.basename(registration.path)));
}

export function discoverPortfolio(registrations, { repo, repos, excludeRepos, project } = {}) {
  const repositories = [];
  const seen = new Set();
  const allow = [...(repo ? [repo] : []), ...(Array.isArray(repos) ? repos : [])].map(item => String(item).trim()).filter(Boolean);
  const exclude = (Array.isArray(excludeRepos) ? excludeRepos : []).map(item => String(item).trim()).filter(Boolean);
  for (const registration of registrations) {
    if (allow.length && !allow.some(pattern => matchRepoPattern(pattern, registration))) continue;
    if (exclude.length && exclude.some(pattern => matchRepoPattern(pattern, registration))) continue;
    if (!registration.enabled) continue;
    if (typeof registration.path !== 'string' || !path.isAbsolute(registration.path)) throw new Error('Invalid registered repository path');
    const row = { name: registration.name || path.basename(registration.path), path: registration.path, projects: [], error: null };
    try {
      row.path = realpathSync(row.path);
      if (seen.has(row.path)) continue;
      seen.add(row.path);
      const docsPath = path.join(row.path, 'docs');
      const projectRoot = path.join(docsPath, 'projects');
      if (lstatSync(docsPath, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('Project docs directory is a symbolic link');
      directoryEntries(projectRoot);
      for (const lane of lanes) {
        for (const entry of directoryEntries(path.join(projectRoot, lane))) {
          if (entry.name.startsWith('.') || (!entry.isDirectory() && !entry.isSymbolicLink())) continue;
          if (project && project !== entry.name) continue;
          const folder = path.join(projectRoot, lane, entry.name);
          try {
            row.projects.push(readSuite(folder, entry.name, lane));
          } catch (error) {
            row.projects.push({ name: entry.name, folder, lane, state: 'blocked', issue: 'invalid-folder', reason: error.message });
          }
        }
      }
    } catch (error) {
      row.error = error.message;
    }
    repositories.push(row);
  }
  if (allow.length && repositories.length === 0) throw new Error(`No enabled registered repository matches ${allow.join(', ')}`);
  if (project && !repositories.some(row => row.projects.length || row.error)) throw new Error(`No project matches ${project}`);
  for (const row of repositories) {
    const names = new Set();
    for (const item of row.projects) {
      if (names.has(item.name)) {
        for (const duplicate of row.projects.filter(candidate => candidate.name === item.name)) {
          duplicate.state = 'blocked';
          duplicate.issue = 'duplicate';
          duplicate.reason = 'Project appears in multiple Kanban lanes. Reconcile the duplicate project folders.';
        }
      }
      names.add(item.name);
      item.id = JSON.stringify([row.path, item.name]);
    }
  }
  return repositories.sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
}
