/** Append-only SSSS Operational Activity Log with Cursor Replay & Milestone-Only Tracker Projection. */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { mutateTracker } from './tracker-mutation.mjs';

export const DEFAULT_MAX_EVENTS = 512;
export const DEFAULT_MAX_BYTES = 512 * 1024;

export const MILESTONE_EVENT_TYPES = new Set([
  'handoff.created',
  'dependency.notified',
  'milestone.recorded',
  'verification.recorded',
  'blocker.escalated',
]);

export const initialActivityState = ({ makeEpoch = randomUUID } = {}) => ({
  schemaVersion: 1,
  epoch: makeEpoch(),
  sequence: 0,
  floor: 0,
  events: [],
});

function mutateActivity(store, mutate) {
  for (;;) {
    const raw = store.read(null);
    const valid = raw && typeof raw === 'object' && raw.schemaVersion === 1 &&
      typeof raw.epoch === 'string' && Number.isSafeInteger(raw.sequence) && Array.isArray(raw.events);
    const state = valid
      ? { ...raw, events: [...raw.events] }
      : initialActivityState();
    const result = mutate(state);
    try {
      store.write(state);
      return result;
    } catch (error) {
      if (!String(error?.message ?? '').includes('Plugin state version conflict')) throw error;
    }
  }
}

export function recordActivity(store, input = {}, { maxEvents = DEFAULT_MAX_EVENTS, maxBytes = DEFAULT_MAX_BYTES, now = Date.now } = {}) {
  const type = String(input.type ?? '').trim();
  if (!type) throw new Error('Activity event requires a type.');
  const nowMs = typeof now === 'function' ? now() : now;
  const at = new Date(nowMs).toISOString();

  const event = mutateActivity(store, state => {
    const sequence = state.sequence + 1;
    const rec = {
      sequence,
      eventId: String(input.eventId ?? '').trim() || randomUUID(),
      at,
      type,
      repositoryId: input.repositoryId ? String(input.repositoryId).trim().toLowerCase() : null,
      repoName: input.repoName ? String(input.repoName).trim() : null,
      checkoutPath: input.checkoutPath ? path.resolve(String(input.checkoutPath).trim()) : null,
      sessionId: input.sessionId ? String(input.sessionId).trim() : null,
      actor: String(input.actor ?? 'agent').trim(),
      summary: String(input.summary ?? '').trim().slice(0, 240),
      meta: input.meta && typeof input.meta === 'object' ? { ...input.meta } : {},
    };
    state.sequence = sequence;
    state.events.push(rec);
    while (state.events.length && (state.events.length > maxEvents ||
      Buffer.byteLength(JSON.stringify(state.events), 'utf8') > maxBytes)) {
      state.events.shift();
    }
    state.floor = state.events.length ? state.events[0].sequence - 1 : state.sequence;
    return rec;
  });

  return { ok: true, event };
}

function matchesRepo(ev, { repo, checkoutPath, repositoryId }) {
  if (repositoryId && ev.repositoryId && ev.repositoryId.toLowerCase() === repositoryId.toLowerCase()) return true;
  if (checkoutPath && ev.checkoutPath && path.resolve(ev.checkoutPath) === path.resolve(checkoutPath)) return true;
  if (repo) {
    const needle = String(repo).trim().toLowerCase();
    if (ev.repoName?.toLowerCase() === needle) return true;
    if (ev.repositoryId?.toLowerCase() === needle) return true;
    if (ev.checkoutPath && (ev.checkoutPath.toLowerCase() === needle || path.basename(ev.checkoutPath).toLowerCase() === needle)) return true;
  }
  return false;
}

export function listActivity(store, filters = {}) {
  const raw = store.read(null);
  if (!raw || !Array.isArray(raw.events)) {
    return { ok: true, epoch: null, sequence: 0, total: 0, events: [] };
  }
  const hasRepo = Boolean(filters.repo || filters.checkoutPath || filters.repositoryId);
  const sinceMs = filters.since ? Date.parse(filters.since) : null;
  let events = raw.events.filter(ev => {
    if (hasRepo && !matchesRepo(ev, filters)) return false;
    if (filters.sessionId && ev.sessionId !== filters.sessionId) return false;
    if (filters.type && ev.type !== filters.type) return false;
    if (Number.isFinite(sinceMs) && Date.parse(ev.at) < sinceMs) return false;
    return true;
  });
  events = events.reverse();
  const limit = Number.isSafeInteger(filters.limit) && filters.limit > 0 ? filters.limit : 100;
  return {
    ok: true,
    epoch: raw.epoch,
    sequence: raw.sequence,
    total: events.length,
    events: events.slice(0, limit),
  };
}

export function readActivityChanges(store, { epoch, after } = {}) {
  const raw = store.read(null);
  if (!raw || typeof raw.epoch !== 'string' || !Array.isArray(raw.events)) {
    return { ok: true, status: 'resync-required', reason: 'initial-baseline', cursor: null, events: [] };
  }
  const cursor = { epoch: raw.epoch, after: raw.sequence };
  const resync = reason => ({ ok: true, status: 'resync-required', reason, cursor, events: raw.events });
  if (epoch === undefined && after === undefined) return resync('initial-baseline');
  if (typeof epoch !== 'string' || !epoch || !Number.isSafeInteger(after) || after < 0) {
    throw new Error('Supply a nonnegative integer --after and its matching --epoch together.');
  }
  if (epoch !== raw.epoch) return resync('epoch-changed');
  if (after < (raw.floor ?? 0)) return resync('cursor-expired');
  if (after > raw.sequence) return resync('cursor-ahead');
  return {
    ok: true,
    status: 'changes',
    cursor,
    events: raw.events.filter(ev => ev.sequence > after),
  };
}

export function isMilestoneEvent(event) {
  return Boolean(event && MILESTONE_EVENT_TYPES.has(event.type));
}

// Deterministic milestone-only projection into PROJECT_TRACKER.md via SSSS VFS CAS.
// Routine heartbeats and read receipts never leak into human-readable trackers.
export async function projectMilestoneToTracker({ repoRoot, trackerPath, event, mutate = mutateTracker }) {
  if (!isMilestoneEvent(event)) {
    return { ok: true, projected: false, reason: 'non-milestone-event' };
  }
  const at = event.at || new Date().toISOString();
  const actor = String(event.actor || 'Project Manager').trim();
  const summary = String(event.summary || event.type).replace(/\r?\n/g, ' ').trim();
  const entry = `\n- ${at} — ${actor} [${event.type}]: ${summary}\n`;
  await mutate(repoRoot, trackerPath, current => {
    const next = /##\s+(?:\d+\.\s+)?Action\s+Log/i.test(current)
      ? `${current.trimEnd()}${entry}`
      : `${current.trimEnd()}\n\n## Action Log\n${entry}`;
    return { next, result: true };
  });
  return { ok: true, projected: true, trackerPath, entry: entry.trim() };
}
