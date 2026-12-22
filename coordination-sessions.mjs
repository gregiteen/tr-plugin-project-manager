/** SSSS-backed Cross-Harness Session Registry & Presence (Layer 1–2, MetaHarness-independent). */
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export const DEFAULT_SESSION_TTL_SECONDS = 900; // 15 minutes
const MIN_TTL_SECONDS = 60;
const MAX_TTL_SECONDS = 86400;
const VALID_STATUSES = new Set(['active', 'idle', 'blocked', 'handing-off', 'ended']);
const MAX_OBJECTIVE_LEN = 240;
const MAX_LIST_ITEMS = 32;

export const initialSessionsState = () => ({ schemaVersion: 1, sessions: {} });

function parseCsvList(input, limit = MAX_LIST_ITEMS) {
  if (Array.isArray(input)) {
    return [...new Set(input.map(v => String(v ?? '').trim()).filter(Boolean))].slice(0, limit);
  }
  if (typeof input === 'string') {
    return [...new Set(input.split(',').map(v => v.trim()).filter(Boolean))].slice(0, limit);
  }
  return [];
}

function normalizeTtl(value, fallback = DEFAULT_SESSION_TTL_SECONDS) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < MIN_TTL_SECONDS || n > MAX_TTL_SECONDS) {
    throw new Error(`--ttl must be an integer between ${MIN_TTL_SECONDS} and ${MAX_TTL_SECONDS} seconds.`);
  }
  return n;
}

function normalizeStatus(value, fallback = 'active') {
  const status = String(value ?? fallback).trim().toLowerCase();
  if (!VALID_STATUSES.has(status)) {
    throw new Error(`Invalid session status ${JSON.stringify(status)}; expected one of ${[...VALID_STATUSES].join(', ')}.`);
  }
  return status;
}

function normalizePath(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  return path.isAbsolute(value.trim()) ? path.resolve(value.trim()) : value.trim();
}

export function sessionFreshness(record, now = Date.now()) {
  if (!record || typeof record !== 'object') return 'expired';
  if (record.status === 'ended') return 'ended';
  const at = Date.parse(record.lastActivityAt);
  if (!Number.isFinite(at) || at > now + 60000) return 'expired';
  const ttlMs = (Number.isSafeInteger(record.ttlSeconds) && record.ttlSeconds > 0
    ? record.ttlSeconds : DEFAULT_SESSION_TTL_SECONDS) * 1000;
  const ageMs = now - at;
  if (ageMs <= ttlMs) return 'live';
  if (ageMs <= ttlMs * 3) return 'stale';
  return 'expired';
}

function withFreshness(record, now) {
  const freshness = sessionFreshness(record, now);
  const lastMs = Date.parse(record.lastActivityAt);
  const ageSeconds = Number.isFinite(lastMs) ? Math.max(0, Math.floor((now - lastMs) / 1000)) : null;
  return { ...record, freshness, ageSeconds };
}

function mutateSessions(store, mutate) {
  for (;;) {
    const raw = store.read(initialSessionsState());
    const state = raw && typeof raw === 'object' && raw.schemaVersion === 1 && raw.sessions && typeof raw.sessions === 'object'
      ? { schemaVersion: 1, sessions: { ...raw.sessions } }
      : initialSessionsState();
    const result = mutate(state);
    try {
      store.write(state);
      return result;
    } catch (error) {
      if (!String(error?.message ?? '').includes('Plugin state version conflict')) throw error;
    }
  }
}

export function registerSession(store, input = {}, { now = Date.now } = {}) {
  const harness = String(input.harness ?? '').trim().toLowerCase();
  if (!harness) throw new Error('session register requires --harness <name> (e.g. agy, codex, claude, cursor, terminal).');
  const node = String(input.node ?? '').trim();
  if (!node) throw new Error('session register requires a node identity.');
  const checkoutPath = normalizePath(input.checkoutPath);
  const repositoryId = typeof input.repositoryId === 'string' && input.repositoryId.trim()
    ? input.repositoryId.trim().toLowerCase() : null;
  const repoName = typeof input.repoName === 'string' && input.repoName.trim()
    ? input.repoName.trim() : (checkoutPath ? path.basename(checkoutPath) : null);
  if (!checkoutPath && !repositoryId && !repoName) {
    throw new Error('session register requires --repo or --checkout.');
  }
  const sessionId = String(input.sessionId ?? '').trim() || randomUUID();
  const status = normalizeStatus(input.status, 'active');
  const ttlSeconds = normalizeTtl(input.ttlSeconds);
  const objective = String(input.objective ?? '').trim().slice(0, MAX_OBJECTIVE_LEN);
  const nowMs = typeof now === 'function' ? now() : now;
  const iso = new Date(nowMs).toISOString();

  const record = mutateSessions(store, state => {
    const existing = state.sessions[sessionId];
    const next = {
      schemaVersion: 1,
      sessionId,
      harness,
      node,
      repositoryId: repositoryId ?? existing?.repositoryId ?? null,
      repoName: repoName ?? existing?.repoName ?? null,
      checkoutPath: checkoutPath ?? existing?.checkoutPath ?? null,
      branch: input.branch !== undefined ? (String(input.branch || '').trim() || null) : (existing?.branch ?? null),
      worktreePath: input.worktreePath !== undefined ? normalizePath(input.worktreePath) : (existing?.worktreePath ?? checkoutPath ?? null),
      projectName: input.projectName !== undefined ? (String(input.projectName || '').trim() || null) : (existing?.projectName ?? null),
      trackerTaskId: input.trackerTaskId !== undefined ? (String(input.trackerTaskId || '').trim() || null) : (existing?.trackerTaskId ?? null),
      objective: objective || existing?.objective || '',
      declaredScope: input.declaredScope !== undefined ? parseCsvList(input.declaredScope) : (existing?.declaredScope ?? []),
      status,
      startedAt: existing?.startedAt ?? iso,
      lastActivityAt: iso,
      ttlSeconds,
      blockers: input.blockers !== undefined ? parseCsvList(input.blockers) : (existing?.blockers ?? []),
      recentCommits: input.recentCommits !== undefined ? parseCsvList(input.recentCommits) : (existing?.recentCommits ?? []),
      verificationReceipts: input.verificationReceipts !== undefined ? parseCsvList(input.verificationReceipts) : (existing?.verificationReceipts ?? []),
      endedAt: status === 'ended' ? iso : null,
    };
    state.sessions[sessionId] = next;
    return next;
  });
  return { ok: true, session: withFreshness(record, nowMs) };
}

export function heartbeatSession(store, sessionId, patch = {}, { now = Date.now } = {}) {
  const id = String(sessionId ?? '').trim();
  if (!id) throw new Error('session heartbeat requires --id <sessionId>.');
  const nowMs = typeof now === 'function' ? now() : now;
  const iso = new Date(nowMs).toISOString();

  const record = mutateSessions(store, state => {
    const existing = state.sessions[id];
    if (!existing) throw new Error(`Session ${id} is not registered.`);
    if (existing.status === 'ended' && patch.status === undefined) {
      throw new Error(`Session ${id} has already ended; register a new session instead.`);
    }
    const status = patch.status !== undefined ? normalizeStatus(patch.status) : existing.status;
    const ttlSeconds = patch.ttlSeconds !== undefined ? normalizeTtl(patch.ttlSeconds, existing.ttlSeconds) : existing.ttlSeconds;
    const next = {
      ...existing,
      status,
      ttlSeconds,
      lastActivityAt: iso,
      branch: patch.branch !== undefined ? (String(patch.branch || '').trim() || null) : existing.branch,
      worktreePath: patch.worktreePath !== undefined ? normalizePath(patch.worktreePath) : existing.worktreePath,
      projectName: patch.projectName !== undefined ? (String(patch.projectName || '').trim() || null) : existing.projectName,
      trackerTaskId: patch.trackerTaskId !== undefined ? (String(patch.trackerTaskId || '').trim() || null) : existing.trackerTaskId,
      objective: patch.objective !== undefined ? String(patch.objective || '').trim().slice(0, MAX_OBJECTIVE_LEN) : existing.objective,
      declaredScope: patch.declaredScope !== undefined ? parseCsvList(patch.declaredScope) : existing.declaredScope,
      blockers: patch.blockers !== undefined ? parseCsvList(patch.blockers) : existing.blockers,
      recentCommits: patch.recentCommits !== undefined ? parseCsvList(patch.recentCommits) : existing.recentCommits,
      verificationReceipts: patch.verificationReceipts !== undefined ? parseCsvList(patch.verificationReceipts) : existing.verificationReceipts,
      endedAt: status === 'ended' ? (existing.endedAt ?? iso) : null,
    };
    state.sessions[id] = next;
    return next;
  });
  return { ok: true, session: withFreshness(record, nowMs) };
}

export function endSession(store, sessionId, { reason = null, now = Date.now } = {}) {
  const id = String(sessionId ?? '').trim();
  if (!id) throw new Error('session end requires --id <sessionId>.');
  const nowMs = typeof now === 'function' ? now() : now;
  const iso = new Date(nowMs).toISOString();

  const record = mutateSessions(store, state => {
    const existing = state.sessions[id];
    if (!existing) throw new Error(`Session ${id} is not registered.`);
    const next = {
      ...existing,
      status: 'ended',
      lastActivityAt: iso,
      endedAt: existing.endedAt ?? iso,
      ...(reason ? { endReason: String(reason).trim().slice(0, MAX_OBJECTIVE_LEN) } : {}),
    };
    state.sessions[id] = next;
    return next;
  });
  return { ok: true, session: withFreshness(record, nowMs) };
}

function matchesRepoFilter(record, { repo, checkoutPath, repositoryId }) {
  if (repositoryId && record.repositoryId && record.repositoryId.toLowerCase() === repositoryId.toLowerCase()) return true;
  if (checkoutPath) {
    const resolved = path.resolve(checkoutPath);
    if (record.checkoutPath && path.resolve(record.checkoutPath) === resolved) return true;
    if (record.worktreePath && path.resolve(record.worktreePath) === resolved) return true;
  }
  if (repo) {
    const needle = String(repo).trim().toLowerCase();
    if (record.repoName?.toLowerCase() === needle) return true;
    if (record.repositoryId?.toLowerCase() === needle) return true;
    if (record.checkoutPath && (record.checkoutPath.toLowerCase() === needle || path.basename(record.checkoutPath).toLowerCase() === needle)) return true;
  }
  return false;
}

export function listSessions(store, filters = {}, { now = Date.now } = {}) {
  const nowMs = typeof now === 'function' ? now() : now;
  const raw = store.read(initialSessionsState());
  const all = Object.values(raw?.sessions ?? {}).map(rec => withFreshness(rec, nowMs));
  const hasRepoFilter = Boolean(filters.repo || filters.checkoutPath || filters.repositoryId);
  const filtered = all.filter(rec => {
    if (hasRepoFilter && !matchesRepoFilter(rec, filters)) return false;
    if (filters.harness && rec.harness !== String(filters.harness).trim().toLowerCase()) return false;
    if (filters.node && rec.node !== String(filters.node).trim()) return false;
    if (filters.projectName && rec.projectName !== String(filters.projectName).trim()) return false;
    if (filters.status && rec.status !== String(filters.status).trim().toLowerCase()) return false;
    if (filters.freshness && rec.freshness !== String(filters.freshness).trim().toLowerCase()) return false;
    if (!filters.all && !filters.status && !filters.freshness) {
      if (rec.freshness === 'ended' || rec.freshness === 'expired') return false;
    }
    return true;
  });

  const order = { live: 0, stale: 1, expired: 2, ended: 3 };
  filtered.sort((a, b) => (order[a.freshness] ?? 9) - (order[b.freshness] ?? 9) ||
    String(b.lastActivityAt).localeCompare(String(a.lastActivityAt)));

  const counts = { total: filtered.length, live: 0, stale: 0, expired: 0, ended: 0 };
  for (const s of filtered) if (counts[s.freshness] !== undefined) counts[s.freshness]++;

  return {
    ok: true,
    generatedAt: new Date(nowMs).toISOString(),
    counts,
    sessions: filtered,
  };
}

export function summarizeRepoSessions(state, { checkoutPath, repositoryId = null, worktreePath = null, now = Date.now() } = {}) {
  const all = Object.values(state?.sessions ?? {}).map(rec => withFreshness(rec, now));
  const resolvedCheckout = checkoutPath ? path.resolve(checkoutPath) : null;
  const resolvedWt = worktreePath ? path.resolve(worktreePath) : null;
  const matched = all.filter(rec => {
    if (rec.freshness === 'ended' || rec.freshness === 'expired') return false;
    if (repositoryId && rec.repositoryId && rec.repositoryId.toLowerCase() === repositoryId.toLowerCase()) return true;
    if (resolvedCheckout && rec.checkoutPath && path.resolve(rec.checkoutPath) === resolvedCheckout) return true;
    if (resolvedWt && rec.worktreePath && path.resolve(rec.worktreePath) === resolvedWt) return true;
    return false;
  });
  const live = matched.filter(s => s.freshness === 'live');
  const stale = matched.filter(s => s.freshness === 'stale');
  return { live, stale, total: matched.length, sessions: [...live, ...stale] };
}
