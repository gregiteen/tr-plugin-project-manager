import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  initialClaimsState,
  createClaim,
  renewClaim,
  releaseClaim,
  listClaims,
  checkClaims,
  pathsOverlap,
  classifyWorktreeOwnership,
} from '../coordination-claims.mjs';
import { projectAttention } from '../attention-provider.mjs';

function memoryStore(seed = initialClaimsState()) {
  let value = structuredClone(seed);
  return {
    read: fallback => structuredClone(value ?? fallback),
    write: next => { value = structuredClone(next); },
  };
}

test('pathsOverlap handles exact matches, directory prefixes, globs, and disjoint paths', () => {
  assert.equal(pathsOverlap(['src/a.mjs'], ['src/a.mjs']), true);
  assert.equal(pathsOverlap(['src'], ['src/sub/a.mjs']), true);
  assert.equal(pathsOverlap(['src/**'], ['src/deep/file.mjs']), true);
  assert.equal(pathsOverlap(['*.mjs'], ['cli.mjs']), true);
  assert.equal(pathsOverlap(['src/a.mjs'], ['docs/readme.md']), false);
  assert.equal(pathsOverlap(['test/*.test.mjs'], ['src/cli.mjs']), false);
});

test('advisory claims detect overlapping paths/branches and ignore expired or released claims', () => {
  const store = memoryStore();
  const t0 = Date.parse('2026-12-22T02:00:00Z');
  const c1 = createClaim(store, {
    claimId: 'claim-1',
    sessionId: 'sess-1',
    harness: 'codex',
    node: 'macmini',
    checkoutPath: '/repo/pm',
    branch: 'main',
    paths: 'src/auth.mjs, src/cli.mjs',
    objective: 'Auth refactor',
    ttlSeconds: 300,
  }, { now: () => t0 });
  assert.equal(c1.ok, true);
  assert.equal(c1.collisions.length, 0);

  // Overlapping path from another session surfaces advisory collision
  const c2 = createClaim(store, {
    claimId: 'claim-2',
    sessionId: 'sess-2',
    harness: 'agy',
    node: 'cloud',
    checkoutPath: '/repo/pm',
    branch: 'main',
    paths: 'src/**',
    objective: 'CLI cleanup',
    ttlSeconds: 300,
  }, { now: () => t0 + 10_000 });
  assert.equal(c2.ok, true);
  assert.equal(c2.collisions.length, 1);
  assert.equal(c2.collisions[0].claimId, 'claim-1');

  // Disjoint path has no collision
  const checkDisjoint = checkClaims(store, {
    sessionId: 'sess-3',
    checkoutPath: '/repo/pm',
    paths: 'docs/README.md',
  }, { now: () => t0 + 15_000 });
  assert.equal(checkDisjoint.hasCollisions, false);

  // Release claim-1 and let claim-2 expire -> zero active collisions
  releaseClaim(store, 'claim-1', { now: () => t0 + 20_000 });
  const afterExpiry = checkClaims(store, {
    sessionId: 'sess-3',
    checkoutPath: '/repo/pm',
    paths: 'src/auth.mjs',
  }, { now: () => t0 + 400_000 });
  assert.equal(afterExpiry.hasCollisions, false);
});

test('exclusive-guard refuses overlapping claim without confirm and allows with confirm', () => {
  const store = memoryStore();
  const t0 = Date.parse('2026-12-22T02:00:00Z');
  const guard = createClaim(store, {
    claimId: 'guard-1',
    sessionId: 'sess-rel',
    harness: 'claude',
    node: 'cloud',
    checkoutPath: '/repo/pm',
    scopeKind: 'release',
    objective: 'Publishing v0.3.0',
    ttlSeconds: 600,
  }, { now: () => t0 });
  assert.equal(guard.ok, true);
  assert.equal(guard.claim.mode, 'exclusive-guard');

  const blocked = createClaim(store, {
    sessionId: 'sess-peer',
    harness: 'agy',
    node: 'macmini',
    checkoutPath: '/repo/pm',
    paths: 'cli.mjs',
  }, { now: () => t0 + 30_000 });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.collisions.length, 1);

  const confirmed = createClaim(store, {
    sessionId: 'sess-peer',
    harness: 'agy',
    node: 'macmini',
    checkoutPath: '/repo/pm',
    paths: 'cli.mjs',
    confirm: true,
  }, { now: () => t0 + 35_000 });
  assert.equal(confirmed.ok, true);

  const renewed = renewClaim(store, 'guard-1', { ttlSeconds: 900, now: () => t0 + 40_000 });
  assert.equal(renewed.ok, true);
  assert.equal(listClaims(store, { checkoutPath: '/repo/pm' }, { now: () => t0 + 45_000 }).counts.active, 2);
});

test('classifyWorktreeOwnership distinguishes live-peer, stale-peer, unclaimed, and clean worktrees', () => {
  const now = Date.parse('2026-12-22T02:30:00Z');
  const baseGit = { checkoutPath: '/repo/pm', branch: 'main', dirty: true, unmerged: 0 };

  assert.equal(classifyWorktreeOwnership({ ...baseGit, dirty: false }, { now }).ownership, 'clean');
  assert.equal(classifyWorktreeOwnership(baseGit, { now }).ownership, 'unclaimed');

  const liveSessions = {
    schemaVersion: 1,
    sessions: {
      s1: {
        sessionId: 's1', harness: 'codex', node: 'mini', checkoutPath: '/repo/pm', branch: 'main',
        status: 'active', lastActivityAt: new Date(now - 60_000).toISOString(), ttlSeconds: 900,
      },
    },
  };
  assert.equal(classifyWorktreeOwnership(baseGit, { sessionsState: liveSessions, now }).ownership, 'live-peer');

  const staleSessions = {
    schemaVersion: 1,
    sessions: {
      s2: {
        sessionId: 's2', harness: 'claude', node: 'cloud', checkoutPath: '/repo/pm', branch: 'main',
        status: 'active', lastActivityAt: new Date(now - 1200_000).toISOString(), ttlSeconds: 900,
      },
    },
  };
  assert.equal(classifyWorktreeOwnership(baseGit, { sessionsState: staleSessions, now }).ownership, 'stale-peer');
});

test('attention-provider surfaces active claims and exclusive-guard warnings for exact checkout', () => {
  const root = '/repo/main';
  const projectId = '3fd11210-6cd0-4e14-babe-5edcb21c2460';
  const now = Date.parse('2026-12-22T02:30:00Z');
  const registrations = [{ path: root, project_id: projectId, enabled: true }];
  const snapshot = {
    schemaVersion: 1,
    observedAt: new Date(now).toISOString(),
    rows: [{
      key: root, name: 'main', repositoryId: projectId, availability: 'observed',
      git: { state: 'dirty', head: 'a'.repeat(40) },
      projects: [{ key: 'a', name: 'MASTER', lane: 'in-progress', status: 'ready' }],
    }],
  };
  const claimsState = {
    schemaVersion: 1,
    claims: {
      g1: {
        claimId: 'g1', sessionId: 's1', harness: 'codex', node: 'cloud',
        repositoryId: projectId, checkoutPath: root, scopeKind: 'release',
        mode: 'exclusive-guard', objective: 'Cutting release', paths: [],
        expiresAt: new Date(now + 300_000).toISOString(), releasedAt: null,
      },
    },
  };
  const res = projectAttention({ projectRoot: root, registrations, snapshot, claimsState, now });
  const text = res.facts.join('\n');
  assert.match(text, /Exclusive-guard claim active/);
  assert.match(text, /Active work claims on this checkout: 1/);
});
