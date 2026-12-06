import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import path from 'node:path';

const planLocation = 'docs/projects';

export class PrelaunchRefusal extends Error {}
const gitEnvironment = Object.fromEntries(Object.entries(process.env)
  .filter(([key]) => !/^GIT_(?:DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CONFIG.*|NAMESPACE|REPLACE_REF_BASE|PREFIX)$/.test(key)));

function git(cwd, args, { absent = false } = {}) {
  try {
    return execFileSync('git', args[0] === 'check-ignore' ? args : ['--literal-pathspecs', ...args], {
      cwd, encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...gitEnvironment, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_NO_REPLACE_OBJECTS: '1' },
    });
  } catch (error) {
    if (absent && error.status === 1) return null;
    // Git diagnostics can include credentials embedded in local remote configuration.
    throw new Error(`Cannot verify Git ${args[0]} in ${cwd}.`);
  }
}

function contained(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

export function ownerRelative(owner, input) {
  if (!contained(owner.path, input)) throw new Error(`Plan input is outside its owner: ${input}`);
  return path.relative(owner.path, input) || '.';
}

export function inputHash(data) {
  return createHash('sha256').update(data).digest('hex');
}

function remoteIdentity(raw, cwd) {
  const value = raw.trim();
  if (!value || /[\r\n?#]/.test(value)) throw new Error(`Ambiguous origin in ${cwd}.`);
  const ssh = value.match(/^git@([\w.-]+):([\w./-]+)$/);
  if (ssh) return `https://${ssh[1].toLowerCase()}/${ssh[2]}`.replace(/\.git$/, '');
  if (path.isAbsolute(value)) return realpathSync(value);
  const url = URL.parse(value);
  if (url?.protocol === 'file:' && !url.host) return realpathSync(decodeURIComponent(url.pathname));
  if (!url || !['https:', 'ssh:'].includes(url.protocol) || url.password ||
      (url.username && !(url.protocol === 'ssh:' && url.username === 'git')) ||
      !/^\/[\w./-]+$/.test(url.pathname)) {
    throw new Error(`Unsupported or credential-bearing origin in ${cwd}.`);
  }
  return `https://${url.host}${url.pathname}`.replace(/\.git\/?$/, '').replace(/\/$/, '');
}

function checkout(directory) {
  const root = realpathSync(git(directory, ['rev-parse', '--show-toplevel']).trim());
  const metadata = lstatSync(path.join(root, '.git'), { throwIfNoEntry: false });
  if (!metadata || metadata.isSymbolicLink() || (!metadata.isFile() && !metadata.isDirectory())) {
    throw new Error(`Invalid Git metadata at ${root}.`);
  }
  const commonDir = realpathSync(path.resolve(root, git(root, ['rev-parse', '--git-common-dir']).trim()));
  const common = lstatSync(commonDir);
  const identity = `${metadata.dev}:${metadata.ino}:${metadata.birthtimeMs}/${common.dev}:${common.ino}:${common.birthtimeMs}`;
  const remote = remoteIdentity(git(root, ['remote', 'get-url', '--all', 'origin']), root);
  if (remoteIdentity(git(root, ['remote', 'get-url', '--push', '--all', 'origin']), root) !== remote) {
    throw new Error(`Fetch and push origins disagree for ${root}.`);
  }
  const base = git(root, ['rev-parse', '--verify', 'HEAD^{commit}']).trim();
  return { path: root, commonDir, identity, remote, base };
}

function companionOrigin(remote) {
  return remote.startsWith('https://') ? `${remote}-projects` : `${remote.replace(/\.git$/, '')}-projects.git`;
}

export function sameOwner(left, right) {
  return Boolean(left && right && left.path === right.path && left.commonDir === right.commonDir &&
    left.identity === right.identity && left.remote === right.remote);
}

export function resolvePlanOwnership(registration, registrations) {
  const root = realpathSync(registration.path);
  const location = path.join(root, planLocation);
  const docs = lstatSync(path.dirname(location), { throwIfNoEntry: false });
  if (docs && !docs.isDirectory()) throw new Error(`Unsafe project docs directory in ${root}.`);
  const entry = lstatSync(location, { throwIfNoEntry: false });
  if (!entry) {
    if (!lstatSync(path.join(root, '.git'), { throwIfNoEntry: false })) return null;
    const missing = git(root, ['ls-files', '--', planLocation]);
    if (missing || git(root, ['check-ignore', '--', `${planLocation}/`], { absent: true })) {
      throw new Error(`Missing project docs at ${location}. Restore its verified checkout or tracked files.`);
    }
    return null;
  }
  let target;
  try { target = realpathSync(location); }
  catch (error) { throw new Error(`Cannot resolve project docs at ${location}: ${error.code}.`); }
  const linked = entry.isSymbolicLink();
  if ((!entry.isDirectory() && !linked) || (!linked && target !== location)) {
    throw new Error(`Unsafe project docs path at ${location}.`);
  }
  if (linked) {
    const registered = registrations.filter(row => row.enabled && resolved(row.path) === target);
    const claimants = new Set(registrations.filter(row => row.enabled && typeof row.path === 'string')
      .map(row => resolved(row.path)).filter(candidate => candidate && resolved(path.join(candidate, planLocation)) === target));
    if (registered.length !== 1 || claimants.size !== 1 || contained(root, target) || contained(target, root)) {
      throw new Error(`Unsafe, ambiguous or unregistered linked project docs at ${location} (target ${target}).`);
    }
  }

  const source = checkout(root);
  if (source.path !== root) throw new Error(`Registered source is not a Git checkout root: ${root}.`);
  const owner = checkout(target);
  const split = !sameOwner(source, owner);
  if (split && (owner.path !== target || owner.commonDir === source.commonDir ||
      owner.remote !== companionOrigin(source.remote) || git(root, ['ls-files', '--', planLocation]) ||
      (!linked && !git(root, ['check-ignore', '--', `${planLocation}/`], { absent: true })))) {
    throw new Error(`Cannot verify the private plan companion at ${target} for registered source ${root}.`);
  }
  if (!split && (linked || !contained(root, target))) throw new Error(`Unsafe source-owned project docs at ${location}.`);
  return { source, owner, split, root: target, prefix: ownerRelative(owner, target),
    projectId: registration.project_id ?? null, brain: registration.brainDir ?? null };
}

function resolved(directory) {
  try { return realpathSync(directory); }
  catch { return null; }
}

function verifyTree(owner, inputs) {
  const entries = git(owner.path, ['ls-files', '--stage', '-v', '-z', '--', ...inputs]).split('\0').filter(Boolean);
  const tracked = new Map();
  for (const entry of entries) {
    const match = /^H (100644|100755) ([a-f\d]+) 0\t([\s\S]+)$/.exec(entry);
    if (!match) throw new Error(`Unsafe or unmerged tracked plan entry in ${owner.path}: ${entry.slice(entry.indexOf('\t') + 1)}.`);
    tracked.set(match[3], match[2]);
  }
  return tracked;
}

function changedPlans(owner, paths) {
  return git(owner.path, ['status', '--porcelain=v1', '-z', '--untracked-files=all',
    '--ignored=matching', '--no-renames', '--', ...paths]).split('\0').filter(Boolean).map(row => row.slice(3));
}

function requireCleanPlans(owner, paths) {
  const changed = changedPlans(owner, paths);
  if (changed.length) {
    throw new Error(`Pending plan inputs in ${owner.path}: ${changed.join(', ')}. Reconcile those edits in their owner and land the exact inputs before retrying.`);
  }
}

export function verifyPlanCatalog({ owner, prefix }, project) {
  const scope = ['in-progress', 'planned', 'backlog', 'blocked'];
  requireCleanPlans(owner, scope.map(lane => path.join(prefix, lane, project ?? '')));
}

export function verifyPlanInputs(binding, folders, files, destinations) {
  const { owner } = binding;
  const current = checkout(owner.path);
  if (!sameOwner(current, owner) || current.base !== owner.base) {
    throw new Error(`Plan checkout identity or HEAD changed at ${owner.path} for inputs ${folders.join(', ')}. Re-run discovery.`);
  }
  const paths = [...new Set([...folders, ...destinations])];
  for (const input of paths) {
    let cursor = path.join(owner.path, input);
    while (cursor !== owner.path) {
      const stat = lstatSync(cursor, { throwIfNoEntry: false });
      if (stat && !stat.isDirectory()) throw new Error(`Unsafe plan path ${input} in ${owner.path}.`);
      if (stat && lstatSync(path.join(cursor, '.git'), { throwIfNoEntry: false })) {
        throw new Error(`Nested checkout inside plan input ${input} in ${owner.path}.`);
      }
      cursor = path.dirname(cursor);
    }
  }
  requireCleanPlans(owner, paths);
  const tracked = verifyTree(owner, paths);
  for (const [file, digest] of Object.entries(files)) {
    const full = path.join(owner.path, file);
    const object = tracked.get(file);
    if (object && lstatSync(full, { throwIfNoEntry: false })?.isFile() && realpathSync(full) === full) {
      const bytes = readFileSync(full);
      const blob = createHash(object.length === 64 ? 'sha256' : 'sha1')
        .update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
      if (blob === object && inputHash(bytes) === digest) continue;
    }
    throw new Error(`Untracked or changed plan input ${file} in ${owner.path}. Verify and land that input before retrying.`);
  }
  for (const folder of folders) {
    if (![...tracked.keys()].some(file => file.startsWith(`${folder}/`))) {
      throw new Error(`Plan folder ${folder} has no tracked input in ${owner.path}.`);
    }
  }
}

export function verifyPlanLocation(source, expected) {
  const location = path.join(source.path, planLocation);
  if (resolved(location) !== expected) {
    throw new Error(`Plan location ${location} changed or disappeared. Restore the verified plan location ${expected} before retrying.`);
  }
}

export function remoteHead(owner) {
  const reply = git(owner.path, ['ls-remote', '--symref', 'origin', 'HEAD']);
  const ref = /^ref: refs\/heads\/([^\t\r\n]+)\tHEAD$/m.exec(reply)?.[1];
  const commit = /^(?:[a-f\d]{40}|[a-f\d]{64})(?=\tHEAD$)/m.exec(reply)?.[0];
  if (!ref || !commit) throw new Error(`Cannot verify the default ref of ${owner.remote} at ${owner.path}.`);
  return { ref, commit };
}

export function requireRemoteBase(owner) {
  const current = checkout(owner.path);
  if (!sameOwner(current, owner) || current.base !== owner.base || remoteHead(current).commit !== owner.base) {
    throw new Error(`Checkout ${owner.path} differs from its verified origin default or discovered HEAD. Sync the owner checkout while preserving pending edits.`);
  }
}

export function verifyStageLanding(assignment, landings) {
  const { checkout: owner, writePaths } = assignment;
  const source = assignment.stage === 'source';
  const stage = source ? 'source' : 'docs';
  if (!sameOwner(checkout(owner.path), owner)) throw new Error(`The ${stage} landing owner changed at ${owner.path}.`);
  if (!landings?.length) throw new Error(`The parent supplied no authoritative ${stage} landing for ${owner.path}.`);
  const remote = remoteHead(owner);
  const commits = new Set();
  for (const landing of landings) {
    if (landing?.verified !== true || landing.remote !== 'origin' || landing.branch !== remote.ref ||
        !/^(?:[a-f\d]{40}|[a-f\d]{64})$/.test(landing.commit) || landing.commit === owner.base) {
      throw new Error(`The parent did not verify a changed ${stage} landing on origin/${remote.ref} in ${owner.path}.`);
    }
    git(owner.path, ['merge-base', '--is-ancestor', owner.base, landing.commit]);
    commits.add(landing.commit);
  }
  const commit = [...commits].find(candidate => [...commits].every(prior => {
    return git(owner.path, ['merge-base', '--is-ancestor', prior, candidate], { absent: true }) !== null;
  }));
  if (!commit) throw new Error(`The ${stage} landing commits do not form one history in ${owner.path}.`);
  const changes = git(owner.path, ['diff', '--name-only', '--no-renames', '-z', owner.base, commit]).split('\0').filter(Boolean);
  const outside = file => source
    ? assignment.split && (file === planLocation || file.startsWith(`${planLocation}/`))
    : !writePaths.some(folder => file.startsWith(`${folder}/`));
  if (!changes.length || changes.some(outside)) {
    throw new Error(`The ${stage} landing changes paths outside its approved project folders in ${owner.path}.`);
  }
  const paths = source ? changes : writePaths;
  if (git(owner.path, ['merge-base', '--is-ancestor', commit, remote.commit], { absent: true }) === null ||
      git(owner.path, ['diff', '--name-only', '-z', commit, remote.commit, '--', ...paths])) {
    throw undone(owner, paths, stage);
  }
  return { commit, branch: remote.ref, remote: owner.remote };
}

function undone(owner, paths, stage) {
  const subject = stage === 'source' ? 'source paths' : 'plan inputs';
  return Object.assign(new Error(`Landed ${subject} changed or were undone in ${owner.path}: ${paths.join(', ')}. Review the changes, then retry the ${stage} stage explicitly.`),
    { code: 'stage-undone' });
}
