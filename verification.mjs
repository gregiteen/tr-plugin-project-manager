import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, readlinkSync, realpathSync } from 'node:fs';
import path from 'node:path';

export const VERIFIER_VERSION = 1;
const PROJECT_DOCUMENTS = ['AUDIT', 'PRD', 'ARCHITECTURE', 'DEVELOPMENT_PLAN', 'PROJECT_TRACKER'];
const EXCLUDED_DIRECTORIES = new Set(['.git', '.agent', 'node_modules']);

function hash(value) {
  return createHash('sha256').update(value).digest('hex');
}

function stableJson(value) {
  return JSON.stringify(value);
}

function withoutActionLog(markdown) {
  const lines = markdown.split(/\r?\n/);
  let actionLevel = 0;
  let output = [];
  let skipping = false;
  for (const line of lines) {
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!skipping && heading && /^Action Log$/i.test(heading[2].trim())) {
      actionLevel = heading[1].length;
      skipping = true;
      continue;
    }
    if (skipping && heading && heading[1].length <= actionLevel) skipping = false;
    if (!skipping) output.push(line);
  }
  return output.join('\n');
}

function normalizedFile(relative, bytes, suitePaths) {
  const tracker = suitePaths.get(relative);
  if (tracker === 'PROJECT_TRACKER') return Buffer.from(withoutActionLog(bytes.toString('utf8')));
  return bytes;
}

function unchanged(before, after) {
  return before.dev === after.dev && before.ino === after.ino && before.mode === after.mode
    && before.size === after.size && before.mtimeMs === after.mtimeMs && before.ctimeMs === after.ctimeMs;
}

function enumerate(root, suitePaths) {
  const rows = [];
  const walk = (directory, prefix = '') => {
    const directoryStat = lstatSync(directory);
    const entries = readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const entry of entries) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.name === '.git' || entry.isDirectory() && EXCLUDED_DIRECTORIES.has(entry.name)) continue;
      const absolute = path.join(directory, entry.name);
      const stat = lstatSync(absolute);
      if (stat.isSymbolicLink()) {
        const target = readlinkSync(absolute);
        const resolved = realpathSync(absolute);
        const resolvedRelative = path.relative(root, resolved);
        if (!resolvedRelative || resolvedRelative.startsWith(`..${path.sep}`) || path.isAbsolute(resolvedRelative)) {
          throw new Error(`Checkout symlink escapes the repository: ${relative}`);
        }
        if (!unchanged(stat, lstatSync(absolute))) throw new Error(`Checkout changed during verification: ${relative}`);
        rows.push([relative, 'symlink', target]);
      } else if (stat.isDirectory()) {
        walk(absolute, relative);
      } else if (stat.isFile()) {
        const content = normalizedFile(relative, readFileSync(absolute), suitePaths);
        if (!unchanged(stat, lstatSync(absolute))) throw new Error(`Checkout changed during verification: ${relative}`);
        rows.push([relative, 'file', stat.mode & 0o777, hash(content)]);
      } else {
        throw new Error(`Unsupported checkout entry: ${relative}`);
      }
    }
    if (!unchanged(directoryStat, lstatSync(directory))) throw new Error(`Checkout changed during verification: ${prefix || '.'}`);
  };
  walk(root);
  return rows;
}

function resolveSuite(repoPath, project) {
  if (!project || typeof project.name !== 'string' || !project.name || !project.suite) {
    throw new Error('Project suite identity is missing.');
  }
  const expected = new Set(PROJECT_DOCUMENTS);
  const keys = Object.keys(project.suite).sort();
  if (keys.length !== expected.size || keys.some(key => !expected.has(key))) {
    throw new Error('The project suite does not contain exactly five documents.');
  }
  const paths = new Map();
  const documents = [];
  for (const kind of PROJECT_DOCUMENTS) {
    const file = project.suite[kind];
    if (typeof file !== 'string' || !path.isAbsolute(file)) throw new Error(`The ${kind} document path is invalid.`);
    const actual = realpathSync(file);
    const relative = path.relative(repoPath, actual);
    if (!relative || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
      throw new Error(`The ${kind} document is outside the repository checkout.`);
    }
    const content = readFileSync(actual);
    const text = content.toString('utf8');
    documents.push([kind, relative.split(path.sep).join('/'), hash(Buffer.from(kind === 'PROJECT_TRACKER' ? withoutActionLog(text) : text))]);
    if (kind === 'PROJECT_TRACKER') paths.set(relative.split(path.sep).join('/'), kind);
  }
  return { documents, paths, revision: hash(stableJson([repoPath, project.name, documents])) };
}

export function currentFingerprints(repository, project) {
  if (!repository || typeof repository.path !== 'string' || !path.isAbsolute(repository.path)) {
    throw new Error('Repository identity is missing or invalid.');
  }
  const repoPath = realpathSync(repository.path);
  const suite = resolveSuite(repoPath, project);
  const checkout = hash(stableJson(enumerate(repoPath, suite.paths)));
  return { repositoryPath: repoPath, project: project.name, suiteRevision: suite.revision, checkoutFingerprint: checkout };
}

function terminalResult(observed) {
  if (!observed || ['running', 'waiting'].includes(observed.state)) throw new Error('Metaharness job is not terminal.');
  const state = observed.state;
  const result = {
    jobId: observed.jobId,
    repository: observed.repository,
    state,
    ...(typeof observed.terminalState === 'string' ? { terminalState: observed.terminalState } : {}),
    ...(typeof observed.reason === 'string' ? { reason: observed.reason.slice(0, 1000) } : {}),
    ...(typeof observed.branch === 'string' ? { branch: observed.branch } : {}),
    ...(typeof observed.commit === 'string' ? { commit: observed.commit } : {}),
  };
  return { state, result };
}

export function createVerificationReceipt({ repository, project, jobId, observed, recordedAt = new Date().toISOString() }) {
  if (typeof jobId !== 'string' || !jobId.trim()) throw new Error('Metaharness job identity is missing.');
  const { state, result } = terminalResult(observed);
  result.jobId = jobId;
  let fingerprints = null;
  let reason = null;
  try { fingerprints = currentFingerprints(repository, project); }
  catch (error) { reason = error.message; }
  const identityMatches = observed?.jobId === jobId;
  const repositoryMatches = Boolean(fingerprints && result.repository === path.basename(fingerprints.repositoryPath));
  const passed = state === 'finished' && identityMatches && Boolean(fingerprints) && repositoryMatches && project.verified === true;
  if (!passed && !reason) {
    reason = state === 'finished'
      ? !identityMatches ? 'Metaharness returned a different or missing job identity.'
        : !repositoryMatches ? 'Metaharness job repository does not match the selected checkout.'
        : 'The five-document project suite does not establish verified completion.'
      : `Metaharness terminal state is ${state}.`;
  }
  const canonicalRepository = fingerprints?.repositoryPath
    ?? (typeof repository?.path === 'string' ? path.resolve(repository.path) : '');
  const receiptId = hash(stableJson([canonicalRepository, project?.name ?? null, jobId]));
  return {
    id: receiptId,
    type: 'project-manager:verification-receipt',
    version: 1,
    repository: canonicalRepository,
    project: project?.name ?? null,
    projectId: project?.id ?? JSON.stringify([canonicalRepository, project?.name ?? null]),
    jobId,
    job: result,
    ...(fingerprints ?? {}),
    recordedAt,
    verifierVersion: VERIFIER_VERSION,
    fingerprintsCaptured: Boolean(fingerprints),
    passed,
    ...(reason ? { reason } : {}),
  };
}

export function validateVerificationReceipt(receipt, repository, project) {
  try {
    if (!receipt || receipt.type !== 'project-manager:verification-receipt' || receipt.version !== 1
        || receipt.verifierVersion !== VERIFIER_VERSION || typeof receipt.id !== 'string'
        || typeof receipt.jobId !== 'string' || !receipt.jobId
        || receipt.fingerprintsCaptured !== true || typeof receipt.repository !== 'string'
        || typeof receipt.projectId !== 'string' || receipt.job?.jobId !== receipt.jobId
        || receipt.job?.terminalState !== 'succeeded' || typeof receipt.job?.repository !== 'string'
        || project?.verified !== true
        || typeof receipt.recordedAt !== 'string' || !Number.isFinite(Date.parse(receipt.recordedAt))
        || receipt.passed !== true || receipt.job?.state !== 'finished') {
      return { valid: false, reason: 'A complete successful verification receipt is missing or malformed.' };
    }
    const current = currentFingerprints(repository, project);
    if (receipt.repository !== current.repositoryPath) {
      return { valid: false, reason: 'Verification receipt repository does not match the selected checkout.' };
    }
    if (receipt.job.repository !== path.basename(current.repositoryPath)) {
      return { valid: false, reason: 'Verification receipt Metaharness repository does not match the selected checkout.' };
    }
    for (const key of ['repositoryPath', 'project', 'suiteRevision', 'checkoutFingerprint']) {
      if (receipt[key] !== current[key]) return { valid: false, reason: `Verification receipt ${key} is stale or mismatched.` };
    }
    if (receipt.projectId !== (project.id ?? JSON.stringify([current.repositoryPath, project.name]))) {
      return { valid: false, reason: 'Verification receipt project identity does not match the selected suite.' };
    }
    if (receipt.id !== hash(stableJson([current.repositoryPath, project.name, receipt.jobId]))) {
      return { valid: false, reason: 'Verification receipt job identity does not match the selected project.' };
    }
    return { valid: true, receipt };
  } catch (error) {
    return { valid: false, reason: `Verification freshness could not be established: ${error.message}` };
  }
}

export function latestReceipt(receipts, projectId) {
  if (!Array.isArray(receipts)) return null;
  return [...receipts].reverse().find(item => item?.projectId === projectId) ?? null;
}
