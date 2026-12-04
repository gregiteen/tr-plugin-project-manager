import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createVerificationReceipt, validateVerificationReceipt } from '../verification.mjs';

function projectFixture(t) {
  const repository = { path: mkdtempSync(path.join(os.tmpdir(), 'project-manager-verification-')) };
  t.after(() => rmSync(repository.path, { recursive: true, force: true }));
  const folder = path.join(repository.path, 'docs', 'projects', 'in-progress', 'VERIFY');
  mkdirSync(folder, { recursive: true });
  const suite = {};
  for (const kind of ['AUDIT', 'PRD', 'ARCHITECTURE', 'DEVELOPMENT_PLAN', 'PROJECT_TRACKER']) {
    const file = path.join(folder, `VERIFY_${kind}.md`);
    const content = kind === 'PROJECT_TRACKER'
      ? '## Verification\n- [x] Verify\n## Action Log\nold receipt evidence\n'
      : kind === 'AUDIT' ? '**Audit Status**: Complete\n' : `${kind} requirements\n`;
    writeFileSync(file, content);
    suite[kind] = file;
  }
  writeFileSync(path.join(repository.path, 'implementation.mjs'), 'export const answer = 42;\n');
  const project = { id: JSON.stringify([repository.path, 'VERIFY']), name: 'VERIFY', suite, verified: true };
  return { repository, project };
}

test('fresh receipt validates and tracker Action Log append does not invalidate itself', (t) => {
  const { repository, project } = projectFixture(t);
  const receipt = createVerificationReceipt({ repository, project, jobId: 'job-1', observed: { jobId: 'job-1', repository: path.basename(repository.path), state: 'finished', terminalState: 'succeeded' } });
  assert.equal(receipt.passed, true);
  assert.equal(validateVerificationReceipt(receipt, repository, project).valid, true);
  writeFileSync(project.suite.PROJECT_TRACKER, '## Verification\n- [x] Verify\n## Action Log\nnew receipt evidence\n');
  assert.equal(validateVerificationReceipt(receipt, repository, project).valid, true);
});

test('missing, failed, stale-code, and changed-suite receipts fail closed', (t) => {
  const { repository, project } = projectFixture(t);
  assert.equal(validateVerificationReceipt(null, repository, project).valid, false);
  const failed = createVerificationReceipt({ repository, project, jobId: 'job-failed', observed: { jobId: 'job-failed', repository: path.basename(repository.path), state: 'failed', terminalState: 'failed' } });
  assert.equal(failed.passed, false);
  const receipt = createVerificationReceipt({ repository, project, jobId: 'job-2', observed: { jobId: 'job-2', repository: path.basename(repository.path), state: 'finished', terminalState: 'succeeded' } });
  assert.equal(validateVerificationReceipt({ ...receipt, verifierVersion: 999 }, repository, project).valid, false);
  assert.equal(validateVerificationReceipt({ ...receipt, checkoutFingerprint: undefined }, repository, project).valid, false);
  assert.equal(validateVerificationReceipt({ ...receipt, job: { ...receipt.job, repository: 'other' } }, repository, project).valid, false);
  assert.equal(validateVerificationReceipt(receipt, repository, { ...project, verified: false }).valid, false);
  writeFileSync(path.join(repository.path, 'implementation.mjs'), 'export const answer = 43;\n');
  assert.equal(validateVerificationReceipt(receipt, repository, project).valid, false);
  const current = createVerificationReceipt({ repository, project, jobId: 'job-3', observed: { jobId: 'job-3', repository: path.basename(repository.path), state: 'finished', terminalState: 'succeeded' } });
  writeFileSync(project.suite.PRD, 'changed requirements\n');
  assert.equal(validateVerificationReceipt(current, repository, project).valid, false);
});
