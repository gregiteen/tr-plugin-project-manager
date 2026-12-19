import test from 'node:test';
import assert from 'node:assert/strict';
import { archiveMatches, legacyEvidence, planLegacyArchive, parseCutoff } from '../legacy-archive.mjs';
import { currentPortfolioReport, initialState, portfolioReport } from '../coordinator.mjs';

const before = '2026-12-04T02:06:39Z';
const old = { id: JSON.stringify(['/repo','OLD']), name: 'OLD', folder: '/repo/docs/projects/completed/OLD',
  lane: 'completed', issue: 'needs-verification', state: 'blocked', status: 'needs-verification',
  documentDigest: 'original', suite: { AUDIT: '/repo/docs/projects/completed/OLD/AUDIT.md' }, verificationGaps: ['missing tracker'] };
const repo = { name: 'repo', path: '/repo', projects: [old] };
const record = { documentDigest: old.documentDigest, committedAt: '2026-12-01T00:00:00Z' };

test('archive is separate from verified completion and exact revisions only', () => {
  const state = { ...initialState(), legacyArchive: { [old.id]: record } };
  const report = portfolioReport([repo], state);
  assert.equal(report.repositories[0].projects[0].status, 'archived');
  assert.equal(report.totals.archived, 1);
  assert.equal(report.totals.complete, 0);
  assert.equal(report.totals.blocked, 0);
  assert.equal(portfolioReport([{ ...repo, projects: [{ ...old, documentDigest: 'new' }] }], state).repositories[0].projects[0].status, 'needs-verification');
  assert.equal(archiveMatches(old, record, { claims: [{}] }), false);
  assert.equal(archiveMatches(old, record, { closure: { terminal: false } }), false);
  assert.equal(archiveMatches({ ...old, lane: 'in-progress' }, record), false);
});

test('preview requires completed gaps, old clean tracked source and exact UTC cutoff', async () => {
  const projects = [old, { ...old, name: 'DIRTY', id: 'dirty' }, { ...old, name: 'NEW', id: 'new' },
    { ...old, lane: 'in-progress', name: 'ACTIVE' }, { ...old, state: 'running', name: 'CLAIMED' }];
  const result = await planLegacyArchive({ repositories: [{ ...repo, projects }] }, { before,
    readEvidence: async (_repo, project) => project.name === 'OLD'
      ? { commit: 'a'.repeat(40), committedAt: record.committedAt }
      : { reason: project.name === 'DIRTY' ? 'source-dirty' : 'not-before-cutoff' } });
  assert.deepEqual(result.candidates.map(row => row.project), ['OLD']);
  assert.equal(result.skipped.length, 2);
  assert.throws(() => parseCutoff('2026-12-04'), /exact UTC/);
  assert.throws(() => parseCutoff('2026-02-30T00:00:00Z'), /Invalid/);
});

test('Git evidence fails closed for dirty, missing and recent sources', async () => {
  const cutoff = parseCutoff(before);
  const mock = (date, dirty = '') => async (_repo, [command]) => {
    if (command === 'status') return dirty;
    if (command === 'ls-files') return 'AUDIT.md';
    return 'a'.repeat(40) + '\0' + date;
  };
  assert.equal((await legacyEvidence(repo, old, cutoff, mock(record.committedAt))).commit, 'a'.repeat(40));
  assert.equal((await legacyEvidence(repo, old, cutoff, mock(before))).reason, 'not-before-cutoff');
  assert.equal((await legacyEvidence(repo, old, cutoff, mock(record.committedAt, ' M file'))).reason, 'source-dirty');
  assert.equal((await legacyEvidence(repo, old, cutoff, async () => { throw new Error('missing'); })).reason, 'git-evidence-unavailable');
});

test('explicit operator retirement preserves dirty evidence without retiring active or verified projects', async () => {
  const projects = [old, { ...old, id: 'active', lane: 'in-progress' }, { ...old, id: 'verified', status: 'complete' }, { ...old, id: 'claimed', state: 'running' }];
  const report = { repositories: [{ ...repo, projects }] };
  const readEvidence = async () => ({ reason: 'source-dirty' });
  const strict = await planLegacyArchive(report, { before, readEvidence });
  assert.equal(strict.candidates.length, 0);
  const retired = await planLegacyArchive(report, { before, readEvidence, retireUnverified: true });
  assert.equal(retired.candidates.length, 1);
  assert.equal(retired.candidates[0].retirement, 'operator-unverified');
  assert.equal(retired.candidates[0].sourceEvidence.reason, 'source-dirty');
  assert.deepEqual(retired.candidates[0].gaps, old.verificationGaps);
  assert.equal(retired.candidates[0].documentDigest, old.documentDigest);
  assert.equal(retired.candidates[0].commit, undefined);
});

test('default analysis projection excludes archive rows and their counts without changing full historical report', () => {
  const full = portfolioReport([repo], { ...initialState(), legacyArchive: { [old.id]: record } });
  const current = currentPortfolioReport(full);
  assert.equal(current.totals.projects, 0);
  assert.equal(current.totals.archived, 0);
  assert.equal(current.repositories[0].projects.length, 0);
  assert.equal(current.statusCounts.some(row => row.status === 'archived'), false);
  assert.equal(full.repositories[0].projects[0].status, 'archived');
  assert.equal(full.totals.archived, 1);
});
