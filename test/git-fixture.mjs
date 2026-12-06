import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
      GIT_AUTHOR_DATE: '2026-12-06T00:00:00Z', GIT_COMMITTER_DATE: '2026-12-06T00:00:00Z' },
  }).trim();
}

export function gitFixture(root, name, checkout = path.join(root, name)) {
  const remote = path.join(root, `${name}.git`);
  mkdirSync(checkout, { recursive: true });
  git(root, 'init', '--bare', '--initial-branch=main', remote);
  git(checkout, 'init', '--initial-branch=main');
  git(checkout, 'remote', 'add', 'origin', remote);
  return checkout;
}

export function publish(cwd, description = 'Fixture plan') {
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-m', description);
  git(cwd, 'push', 'origin', 'HEAD:refs/heads/main');
  return { remote: 'origin', branch: 'main', commit: git(cwd, 'rev-parse', 'HEAD'), verified: true };
}

export function writeSuite(folder, tracker = '- [ ] Work') {
  mkdirSync(folder, { recursive: true });
  const suite = { AUDIT: '**Audit Status**: Complete', PRD: 'Scoped work', ARCHITECTURE: 'Design',
    DEVELOPMENT_PLAN: 'Implementation', PROJECT_TRACKER: tracker };
  for (const [kind, content] of Object.entries(suite)) writeFileSync(path.join(folder, `${kind}.md`), content);
  return folder;
}
