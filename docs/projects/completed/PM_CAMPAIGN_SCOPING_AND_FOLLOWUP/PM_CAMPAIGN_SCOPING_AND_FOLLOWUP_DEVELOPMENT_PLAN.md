# Project Manager Campaign Scoping and Dead-End Receipt Development Plan

Derived from `PM_CAMPAIGN_SCOPING_AND_FOLLOWUP_ARCHITECTURE.md`.

## Phase 0 — Audit

- Complete codebase inspection and baseline test run (`npm test`).

## Phase 1 — Campaign Scoping and Cross-Repo Reconciliation

1. Extend `portfolio.mjs` with `matchRepoPattern` and multi-repo / exclude-repo support in `discoverPortfolio`.
2. Add `mergeCampaign` to `coordinator.mjs`, preserve broader active campaigns on narrow background runs, check campaign completeness against `state.campaign.scope`, and reconcile all active jobs across all repos even when dispatch is scoped.
3. Add `--repos`, `--exclude-repos`, and `--replace-campaign` to `cli.mjs`, `plugin.json`, `README.md`, and `skills/project-manager/SKILL.md`.

## Phase 2 — Dead-End Waiting Receipts and Active Follow-Up

1. Update `metaharness.mjs` to classify `canRetry === false` and terminal auth/fatal failures as `{ state: 'blocked', code: 'operator-blocked', reason }`, and retryable `stalled` jobs as `{ state: 'failed', reason }`.
2. Update `coordinator.mjs` (`statusLabels`, `recordObservation`) to settle `blocked` observations immediately, release the repository lock, and record an explicit `operator-blocked` blocker.

## Phase 3 — Verification

1. Add unit tests in `test/portfolio.test.mjs` and `test/metaharness-parent.test.mjs`, and native CLI tests in `test/cli-admission.test.mjs`.
2. Run `npm test` and Code Quality gates on `Gregorys-Mac-mini.local`.
3. Record verification evidence in the tracker Action Log and move the project suite to `docs/projects/completed/`.
