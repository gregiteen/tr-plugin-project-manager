/** SSSS-backed Advisory & Guarded Work Claims + Collision Engine + Git Ownership Join. */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { summarizeRepoSessions } from './coordination-sessions.mjs';

export const DEFAULT_CLAIM_TTL_SECONDS = 900; // 15 minutes
const MIN_TTL_SECONDS = 60;
const MAX_TTL_SECONDS = 86400;
const VALID_SCOPE_KINDS = new Set(['repo', 'branch', 'paths', 'task', 'release', 'migration']);
const VALID_MODES = new Set(['advisory', 'exclusive-guard']);
const MAX_PATHS = 64;
const MAX_OBJECTIVE_LEN = 240;

export const initialClaimsState = () => ({ schemaVersion: 1, claims: {} });

function normalizeTtl(value, fallback = DEFAULT_CLAIM_TTL_SECONDS) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < MIN_TTL_SECONDS || n > MAX_TTL_SECONDS) {
    throw new Error(`--ttl must be an integer between ${MIN_TTL_SECONDS} and ${MAX_TTL_SECONDS} seconds.`);
  }
  return n;
}

function normalizePathValue(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  return path.isAbsolute(value.trim()) ? path.resolve(value.trim()) : value.trim();
}

export function normalizeRelPath(p) {
  return String(p ?? '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '');
}

function parsePaths(input) {
  const raw = Array.isArray(input)
    ? input
    : (typeof input === 'string' ? input.split(',') : []);
  return [...new Set(raw.map(normalizeRelPath).filter(Boolean))].slice(0, MAX_PATHS);
}

function globToRegex(pattern) {
  const norm = normalizeRelPath(pattern);
  const escaped = norm
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '(?:.*/)?')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]');
  return new RegExp(`^${escaped}(?:/.*)?$`);
}

function globPrefix(pattern) {
  const norm = normalizeRelPath(pattern);
  const idx = norm.search(/[*?]/);
  if (idx === -1) return norm;
  return norm.slice(0, idx).replace(/\/+$/, '');
}

export function pathsOverlap(listA = [], listB = []) {
  if (!listA.length || !listB.length) return false;
  for (const rawA of listA) {
    const a = normalizeRelPath(rawA);
    if (!a) continue;
    const reA = globToRegex(a);
    const prefA = globPrefix(a);
    for (const rawB of listB) {
      const b = normalizeRelPath(rawB);
      if (!b) continue;
      if (a === b) return true;
      if (b.startsWith(`${a}/`) || a.startsWith(`${b}/`)) return true;
      if (reA.test(b) || globToRegex(b).test(a)) return true;
      const prefB = globPrefix(b);
      if (prefA && prefB && (prefA === prefB || prefB.startsWith(`${prefA}/`) || prefA.startsWith(`${prefB}/`))) {
        if (/[*?]/.test(a) || /[*?]/.test(b)) return true;
      }
    }
  }
  return false;
}

export function isClaimActive(claim, now = Date.now()) {
  if (!claim || typeof claim !== 'object') return false;
  if (claim.releasedAt) return false;
  const exp = Date.parse(claim.expiresAt);
  return Number.isFinite(exp) && exp > now;
}

function sameRepository(a, b) {
  if (a.repositoryId && b.repositoryId) {
    return a.repositoryId.toLowerCase() === b.repositoryId.toLowerCase();
  }
  if (a.checkoutPath && b.checkoutPath) {
    return path.resolve(a.checkoutPath) === path.resolve(b.checkoutPath);
  }
  if (a.repoName && b.repoName) {
    return a.repoName.toLowerCase() === b.repoName.toLowerCase();
  }
  return false;
}

export function claimsOverlap(a, b) {
  if (!sameRepository(a, b)) return { overlaps: false, reasons: [] };
  const reasons = [];
  const wide = new Set(['repo', 'release', 'migration']);
  if (wide.has(a.scopeKind) || wide.has(b.scopeKind)) {
    reasons.push(`scope:${wide.has(a.scopeKind) ? a.scopeKind : b.scopeKind}`);
  }
  if (a.taskId && b.taskId && a.taskId.toLowerCase() === b.taskId.toLowerCase()) {
    reasons.push(`task:${a.taskId}`);
  }
  const hasPathsA = Array.isArray(a.paths) && a.paths.length > 0;
  const hasPathsB = Array.isArray(b.paths) && b.paths.length > 0;
  if (hasPathsA && hasPathsB) {
    if (pathsOverlap(a.paths, b.paths)) reasons.push('paths');
  } else if (hasPathsA || hasPathsB) {
    // One claim is path-scoped and the other is branch/worktree-scoped on the same branch/worktree.
    const sameBranch = a.branch && b.branch && a.branch === b.branch;
    const sameWt = a.worktreePath && b.worktreePath && path.resolve(a.worktreePath) === path.resolve(b.worktreePath);
    if (sameBranch) reasons.push(`branch:${a.branch}`);
    else if (sameWt) reasons.push('worktree');
  } else {
    if (a.branch && b.branch && a.branch === b.branch) reasons.push(`branch:${a.branch}`);
    if (a.worktreePath && b.worktreePath && path.resolve(a.worktreePath) === path.resolve(b.worktreePath)) {
      reasons.push('worktree');
    }
  }
  return { overlaps: reasons.length > 0, reasons };
}

function mutateClaims(store, mutate) {
  for (;;) {
    const raw = store.read(initialClaimsState());
    const state = raw && typeof raw === 'object' && raw.schemaVersion === 1 && raw.claims && typeof raw.claims === 'object'
      ? { schemaVersion: 1, claims: { ...raw.claims } }
      : initialClaimsState();
    const result = mutate(state);
    if (result?.skipWrite) return result;
    try {
      store.write(state);
      return result;
    } catch (error) {
      if (!String(error?.message ?? '').includes('Plugin state version conflict')) throw error;
    }
  }
}

function findCollisions(claimsMap, candidate, nowMs) {
  const collisions = [];
  for (const existing of Object.values(claimsMap)) {
    if (existing.claimId === candidate.claimId) continue;
    if (candidate.sessionId && existing.sessionId && existing.sessionId === candidate.sessionId) continue;
    if (!isClaimActive(existing, nowMs)) continue;
    const check = claimsOverlap(candidate, existing);
    if (check.overlaps) {
      collisions.push({
        claimId: existing.claimId,
        sessionId: existing.sessionId,
        harness: existing.harness,
        node: existing.node,
        mode: existing.mode,
        scopeKind: existing.scopeKind,
        branch: existing.branch,
        paths: existing.paths,
        taskId: existing.taskId,
        objective: existing.objective,
        expiresAt: existing.expiresAt,
        reasons: check.reasons,
      });
    }
  }
  return collisions;
}

export function createClaim(store, input = {}, { now = Date.now } = {}) {
  const checkoutPath = normalizePathValue(input.checkoutPath);
  const repositoryId = typeof input.repositoryId === 'string' && input.repositoryId.trim()
    ? input.repositoryId.trim().toLowerCase() : null;
  const repoName = typeof input.repoName === 'string' && input.repoName.trim()
    ? input.repoName.trim() : (checkoutPath ? path.basename(checkoutPath) : null);
  if (!checkoutPath && !repositoryId && !repoName) {
    throw new Error('claim create requires --repo or --checkout.');
  }
  const paths = parsePaths(input.paths);
  const branch = input.branch ? String(input.branch).trim() : null;
  const taskId = input.taskId ? String(input.taskId).trim() : null;
  const inferredScope = paths.length ? 'paths' : taskId ? 'task' : branch ? 'branch' : 'repo';
  const scopeKind = String(input.scopeKind ?? inferredScope).trim().toLowerCase();
  if (!VALID_SCOPE_KINDS.has(scopeKind)) {
    throw new Error(`Invalid scope kind ${JSON.stringify(scopeKind)}; expected one of ${[...VALID_SCOPE_KINDS].join(', ')}.`);
  }
  const defaultMode = (scopeKind === 'release' || scopeKind === 'migration') ? 'exclusive-guard' : 'advisory';
  const mode = String(input.mode ?? defaultMode).trim().toLowerCase();
  if (!VALID_MODES.has(mode)) {
    throw new Error(`Invalid claim mode ${JSON.stringify(mode)}; expected advisory or exclusive-guard.`);
  }
  const ttlSeconds = normalizeTtl(input.ttlSeconds);
  const nowMs = typeof now === 'function' ? now() : now;
  const iso = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + ttlSeconds * 1000).toISOString();
  const claimId = String(input.claimId ?? '').trim() || randomUUID();

  const record = {
    schemaVersion: 1,
    claimId,
    sessionId: input.sessionId ? String(input.sessionId).trim() : null,
    harness: input.harness ? String(input.harness).trim().toLowerCase() : null,
    node: input.node ? String(input.node).trim() : null,
    repositoryId,
    repoName,
    checkoutPath,
    branch,
    worktreePath: normalizePathValue(input.worktreePath) ?? checkoutPath,
    scopeKind,
    paths,
    taskId,
    mode,
    objective: String(input.objective ?? '').trim().slice(0, MAX_OBJECTIVE_LEN),
    createdAt: iso,
    renewedAt: iso,
    expiresAt,
    releasedAt: null,
  };

  return mutateClaims(store, state => {
    const collisions = findCollisions(state.claims, record, nowMs);
    const guardConflict = collisions.some(c => c.mode === 'exclusive-guard' || mode === 'exclusive-guard');
    if (guardConflict && !input.confirm) {
      return {
        ok: false,
        blocked: true,
        skipWrite: true,
        reason: 'Overlapping exclusive-guard claim detected; coordinate with the active owner or pass --confirm to override.',
        collisions,
      };
    }
    state.claims[claimId] = record;
    return { ok: true, blocked: false, claim: { ...record, active: true }, collisions };
  });
}

export function renewClaim(store, claimId, { ttlSeconds, now = Date.now } = {}) {
  const id = String(claimId ?? '').trim();
  if (!id) throw new Error('claim renew requires --id <claimId>.');
  const ttl = normalizeTtl(ttlSeconds);
  const nowMs = typeof now === 'function' ? now() : now;
  const iso = new Date(nowMs).toISOString();

  const claim = mutateClaims(store, state => {
    const existing = state.claims[id];
    if (!existing) throw new Error(`Claim ${id} does not exist.`);
    if (existing.releasedAt) throw new Error(`Claim ${id} has already been released.`);
    const next = {
      ...existing,
      renewedAt: iso,
      expiresAt: new Date(nowMs + ttl * 1000).toISOString(),
    };
    state.claims[id] = next;
    return next;
  });
  return { ok: true, claim: { ...claim, active: isClaimActive(claim, nowMs) } };
}

export function releaseClaim(store, claimId, { now = Date.now } = {}) {
  const id = String(claimId ?? '').trim();
  if (!id) throw new Error('claim release requires --id <claimId>.');
  const nowMs = typeof now === 'function' ? now() : now;
  const iso = new Date(nowMs).toISOString();

  const claim = mutateClaims(store, state => {
    const existing = state.claims[id];
    if (!existing) throw new Error(`Claim ${id} does not exist.`);
    const next = { ...existing, releasedAt: existing.releasedAt ?? iso };
    state.claims[id] = next;
    return next;
  });
  return { ok: true, claim: { ...claim, active: false } };
}

export function listClaims(store, filters = {}, { now = Date.now } = {}) {
  const nowMs = typeof now === 'function' ? now() : now;
  const raw = store.read(initialClaimsState());
  const all = Object.values(raw?.claims ?? {}).map(c => ({ ...c, active: isClaimActive(c, nowMs) }));
  const filtered = all.filter(c => {
    if (!filters.all && !c.active) return false;
    if (filters.repositoryId && c.repositoryId?.toLowerCase() !== filters.repositoryId.toLowerCase()) return false;
    if (filters.checkoutPath && (!c.checkoutPath || path.resolve(c.checkoutPath) !== path.resolve(filters.checkoutPath))) return false;
    if (filters.repo && !sameRepository(c, { repoName: filters.repo, repositoryId: filters.repo, checkoutPath: path.isAbsolute(filters.repo) ? filters.repo : null })) return false;
    if (filters.sessionId && c.sessionId !== filters.sessionId) return false;
    if (filters.mode && c.mode !== filters.mode) return false;
    return true;
  });
  filtered.sort((a, b) => Number(b.active) - Number(a.active) || String(b.renewedAt).localeCompare(String(a.renewedAt)));
  return {
    ok: true,
    generatedAt: new Date(nowMs).toISOString(),
    counts: { total: filtered.length, active: filtered.filter(c => c.active).length },
    claims: filtered,
  };
}

export function checkClaims(store, query = {}, { now = Date.now } = {}) {
  const nowMs = typeof now === 'function' ? now() : now;
  const raw = store.read(initialClaimsState());
  const paths = parsePaths(query.paths);
  const candidate = {
    claimId: null,
    sessionId: query.sessionId ? String(query.sessionId).trim() : null,
    repositoryId: query.repositoryId ? String(query.repositoryId).trim().toLowerCase() : null,
    repoName: query.repoName ? String(query.repoName).trim() : null,
    checkoutPath: normalizePathValue(query.checkoutPath),
    branch: query.branch ? String(query.branch).trim() : null,
    worktreePath: normalizePathValue(query.worktreePath) ?? normalizePathValue(query.checkoutPath),
    scopeKind: query.scopeKind ? String(query.scopeKind).trim().toLowerCase() : (paths.length ? 'paths' : query.taskId ? 'task' : query.branch ? 'branch' : 'repo'),
    paths,
    taskId: query.taskId ? String(query.taskId).trim() : null,
  };
  const collisions = findCollisions(raw?.claims ?? {}, candidate, nowMs);
  return {
    ok: true,
    hasCollisions: collisions.length > 0,
    hasExclusiveGuard: collisions.some(c => c.mode === 'exclusive-guard'),
    collisions,
  };
}

export function summarizeRepoClaims(claimsState, { checkoutPath, repositoryId = null, now = Date.now() } = {}) {
  const all = Object.values(claimsState?.claims ?? {});
  const target = { checkoutPath: normalizePathValue(checkoutPath), repositoryId };
  const active = all.filter(c => isClaimActive(c, now) && sameRepository(c, target));
  const guards = active.filter(c => c.mode === 'exclusive-guard');
  return { active, guards, total: active.length };
}

// Joins Git dirty/unmerged worktree telemetry with live Project Manager session/claim ownership
// so agents can apply invariants-1f357ec7 deterministically.
export function classifyWorktreeOwnership(gitRow = {}, { sessionsState = null, claimsState = null, now = Date.now() } = {}) {
  const dirty = Boolean(gitRow.dirty) || Number(gitRow.unmerged) > 0;
  if (!dirty) {
    return { ownership: 'clean', liveOwners: [], staleOwners: [], activeClaims: [], guidance: 'Checkout is clean.' };
  }
  const sessionSummary = summarizeRepoSessions(sessionsState, {
    checkoutPath: gitRow.checkoutPath,
    repositoryId: gitRow.repositoryId,
    worktreePath: gitRow.worktreePath,
    now,
  });
  const claimSummary = summarizeRepoClaims(claimsState, {
    checkoutPath: gitRow.checkoutPath,
    repositoryId: gitRow.repositoryId,
    now,
  });
  const branchMatch = item => !gitRow.branch || !item.branch || item.branch === gitRow.branch;
  const liveOwners = sessionSummary.live.filter(branchMatch);
  const staleOwners = sessionSummary.stale.filter(branchMatch);
  const activeClaims = claimSummary.active.filter(branchMatch);

  if (liveOwners.length || activeClaims.length) {
    return {
      ownership: 'live-peer',
      liveOwners,
      staleOwners,
      activeClaims,
      guidance: 'Actively owned by live peer session or claim; leave overlapping edits untouched and coordinate (invariants-1f357ec7).',
    };
  }
  if (staleOwners.length) {
    return {
      ownership: 'stale-peer',
      liveOwners: [],
      staleOwners,
      activeClaims: [],
      guidance: 'Only stale peer session(s) found; verify freshness before adopting uncommitted work.',
    };
  }
  return {
    ownership: 'unclaimed',
    liveOwners: [],
    staleOwners: [],
    activeClaims: [],
    guidance: 'No live session or active claim; safe to adopt, finish, test, and commit per invariants-1f357ec7.',
  };
}
