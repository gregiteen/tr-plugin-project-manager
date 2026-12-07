# PM_JOB_ADMISSION_AND_FAILURE_OWNERSHIP — Development Plan

Derived from `PM_JOB_ADMISSION_AND_FAILURE_OWNERSHIP_ARCHITECTURE.md`.

## Phase 1 — Admission controls

1. Update `portfolio.mjs` to detect Metaharness-owned repositories generically (`plugin.json` `id === 'meta-harness'` or `package.json` `name` in `meta-harness`, `tr-plugin-meta-harness`) and classify their open projects as `state: 'blocked'`, `issue: 'direct-only'`.
2. Update `metaharness.mjs` `start()` to pass `--priority background` to `meta-harness orchestrate` and return structured launch outcomes (`running`, `waiting` when held/queued, `refused` when `launchPrevented: true`, or throw on uncertain launch).
3. Update `metaharness.mjs` `inspect()` to propagate `failureKind`, `needsReview`, and `waitingOnOperator` on observed parent outcomes.

## Phase 2 — Failure ownership and native SSSS event envelopes

1. Update `coordinator.mjs` with `classifyFailureOwnership`, `incidentIdentity`, and `'direct-only'` status label.
2. Update `recordObservation` and `runPortfolio` to:
   - Handle structured launch receipts (`running`, `waiting`, `refused`, and uncertain `dispatching`).
   - Record `priority`, `failureKind`, `failureOwner`, and `incidentId` on attempts and blockers.
   - Emit native SSSS `project-manager.event.v1` event envelopes via `eventStore.append()` on claim commit, admission outcome, receipt observation, settlement, and failure ownership transitions, failing closed on storage errors.
   - Include `failureOwnership` counts and per-project ownership fields in `portfolioReport`.
3. Update `cli.mjs` to instantiate the native SSSS `events` `PluginStateStore`, pass coordinator node attribution into `runPortfolio`, and include ownership fields in `outputReport`.

## Phase 3 — Home, chunks, and plugin documentation

1. Update `ui/home.js` to display `failureOwner` attribution on affected projects and `Direct work only` status.
2. Update `ui/chunks/portfolio.md` data pointers to include `status:/statusCounts` and `status:/failureOwnership`.
3. Update `README.md` and `skills/project-manager/SKILL.md` to match the implemented admission, failure ownership, and SSSS event ledger behavior.

## Phase 4 — Tests and verification

1. Add unit and integration tests in `test/metaharness-parent.test.mjs`, `test/portfolio.test.mjs`, and `test/cli-admission.test.mjs` covering:
   - `--priority background` dispatch flag and structured launch receipts (`running`, `waiting`, `refused` with `launchPrevented`, uncertain launch).
   - Direct-only Metaharness repository exclusion (fail-closed).
   - Failure ownership classification and stable `incidentId` across Metaharness holds, operator blocks, and project failures.
   - Native SSSS event-ledger persistence (`config/project-manager/events`) and restart recovery.
2. Run `npm test`, `npm run validate`, and plugin verification (`total-recall code-quality plugin-check` and `total-recall plugin chunks validate`).
3. Record all verification commands, receipts, and outcomes in the project tracker Action Log and move the project to `docs/projects/completed/` when all checks pass.
