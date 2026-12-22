import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  initialSessionsState,
  registerSession,
  heartbeatSession,
  endSession,
  listSessions,
  sessionFreshness,
} from '../coordination-sessions.mjs';
import { projectAttention } from '../attention-provider.mjs';

function memoryStore(seed = initialSessionsState(), { failOnceOnWrite = false } = {}) {
  let value = structuredClone(seed);
  let failed = false;
  let writes = 0;
  return {
    read: fallback => structuredClone(value ?? fallback),
    write: next => {
      if (failOnceOnWrite && !failed) {
        failed = true;
        throw new Error('Plugin state version conflict');
      }
      value = structuredClone(next);
      writes++;
    },
    writes: () => writes,
  };
}

test('session register, heartbeat, TTL freshness transitions, and end work without MetaHarness', () => {
  const store = memoryStore();
  const t0 = Date.parse('2026-12-22T01:00:00Z');
  const reg = registerSession(store, {
    sessionId: 'sess-1',
    harness: 'Codex',
    node: 'macmini',
    checkoutPath: '/repo/app',
    repositoryId: '3fd11210-6cd0-4e14-babe-5edcb21c2460',
    branch: 'main',
    objective: 'Implement session presence',
    declaredScope: 'coordination-sessions.mjs, cli.mjs',
    ttlSeconds: 300,
  }, { now: () => t0 });

  assert.equal(reg.ok, true);
  assert.equal(reg.session.harness, 'codex');
  assert.equal(reg.session.freshness, 'live');
  assert.deepEqual(reg.session.declaredScope, ['coordination-sessions.mjs', 'cli.mjs']);

  // Within TTL -> live
  assert.equal(sessionFreshness(reg.session, t0 + 299_000), 'live');
  // Beyond TTL up to 3x TTL -> stale
  assert.equal(sessionFreshness(reg.session, t0 + 301_000), 'stale');
  // Beyond 3x TTL -> expired
  assert.equal(sessionFreshness(reg.session, t0 + 901_000), 'expired');

  // Heartbeat refreshes freshness back to live and updates fields
  const hb = heartbeatSession(store, 'sess-1', {
    status: 'blocked',
    blockers: 'waiting on review',
  }, { now: () => t0 + 400_000 });
  assert.equal(hb.session.freshness, 'live');
  assert.equal(hb.session.status, 'blocked');
  assert.deepEqual(hb.session.blockers, ['waiting on review']);

  // End transitions to ended and blocks further bare heartbeats
  const ended = endSession(store, 'sess-1', { reason: 'done', now: () => t0 + 500_000 });
  assert.equal(ended.session.status, 'ended');
  assert.equal(ended.session.freshness, 'ended');
  assert.throws(() => heartbeatSession(store, 'sess-1', {}, { now: () => t0 + 505_000 }), /already ended/);
});

test('concurrent CAS version conflict retries cleanly during registration', () => {
  const store = memoryStore(initialSessionsState(), { failOnceOnWrite: true });
  const t0 = Date.parse('2026-12-22T01:00:00Z');
  const res = registerSession(store, {
    sessionId: 'sess-cas',
    harness: 'agy',
    node: 'macmini',
    checkoutPath: '/repo/app',
    objective: 'CAS retry test',
  }, { now: () => t0 });
  assert.equal(res.ok, true);
  assert.equal(store.writes(), 1);
});

test('listSessions filters by repo, harness, and excludes expired/ended by default', () => {
  const store = memoryStore();
  const t0 = Date.parse('2026-12-22T01:00:00Z');
  registerSession(store, { sessionId: 'live-1', harness: 'agy', node: 'mini', checkoutPath: '/repo/a', ttlSeconds: 600 }, { now: () => t0 });
  registerSession(store, { sessionId: 'stale-1', harness: 'codex', node: 'cloud', checkoutPath: '/repo/a', ttlSeconds: 120 }, { now: () => t0 });
  registerSession(store, { sessionId: 'expired-1', harness: 'claude', node: 'mini', checkoutPath: '/repo/a', ttlSeconds: 60 }, { now: () => t0 });
  registerSession(store, { sessionId: 'other-1', harness: 'agy', node: 'mini', checkoutPath: '/repo/b', ttlSeconds: 600 }, { now: () => t0 });

  const now = t0 + 250_000; // live-1 live (250<=600), stale-1 stale (250<=360), expired-1 expired (250>180)
  const activeOnly = listSessions(store, { checkoutPath: '/repo/a' }, { now });
  assert.equal(activeOnly.counts.total, 2);
  assert.equal(activeOnly.counts.live, 1);
  assert.equal(activeOnly.counts.stale, 1);
  assert.deepEqual(activeOnly.sessions.map(s => s.sessionId), ['live-1', 'stale-1']);

  const all = listSessions(store, { checkoutPath: '/repo/a', all: true }, { now });
  assert.equal(all.counts.total, 3);
  assert.equal(all.counts.expired, 1);
});

test('attention-provider injects bounded peer presence for exact enabled checkout and respects holds', () => {
  const root = '/repo/main';
  const projectId = '3fd11210-6cd0-4e14-babe-5edcb21c2460';
  const now = Date.parse('2026-12-22T01:10:00Z');
  const registrations = [{ path: root, project_id: projectId, enabled: true }];
  const snapshot = {
    schemaVersion: 1,
    observedAt: new Date(now).toISOString(),
    rows: [{
      key: root,
      name: 'main',
      repositoryId: projectId,
      availability: 'observed',
      git: { state: 'dirty', head: 'a'.repeat(40) },
      projects: [{ key: 'a', name: 'MASTER', lane: 'in-progress', status: 'ready' }],
    }],
  };
  const sessionsState = {
    schemaVersion: 1,
    sessions: {
      s1: {
        sessionId: 's1', harness: 'codex', node: 'macmini', repositoryId: projectId,
        checkoutPath: root, branch: 'feat/coord', objective: 'Working on claims',
        status: 'active', lastActivityAt: new Date(now - 60_000).toISOString(), ttlSeconds: 900,
      },
      s2: {
        sessionId: 's2', harness: 'claude', node: 'cloud', repositoryId: projectId,
        checkoutPath: root, branch: 'main', objective: 'Old session',
        status: 'active', lastActivityAt: new Date(now - 1200_000).toISOString(), ttlSeconds: 900,
      },
      other: {
        sessionId: 'other', harness: 'cursor', node: 'macbook', repositoryId: '00000000-0000-0000-0000-000000000000',
        checkoutPath: '/repo/other', objective: 'Private repo',
        status: 'active', lastActivityAt: new Date(now - 10_000).toISOString(), ttlSeconds: 900,
      },
    },
  };

  const result = projectAttention({ projectRoot: root, registrations, snapshot, sessionsState, now });
  assert.equal(result.status, 'observed');
  const text = result.facts.join('\n');
  assert.match(text, /Live peer sessions on this checkout: 1 \(codex@macmini \[feat\/coord\]: "Working on claims"\)/);
  assert.match(text, /Stale peer sessions on this checkout: 1/);
  assert.doesNotMatch(text, /Private repo/);

  // Held checkout refuses presence injection
  const held = projectAttention({ projectRoot: root, registrations, snapshot, sessionsState, held: true, now });
  assert.equal(held.status, 'not-observed');
  assert.deepEqual(held.facts, []);
});
