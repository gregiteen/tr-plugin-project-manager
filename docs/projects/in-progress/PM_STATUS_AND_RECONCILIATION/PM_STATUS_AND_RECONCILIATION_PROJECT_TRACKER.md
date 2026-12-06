# Project Manager status and reconciliation tracker

## Audit

- [x] Verify the live status discrepancy and inspect the existing scheduler and activation contracts.
- [x] Record PM-TR-01 from the current status output and exact terminal Metaharness receipt.

## Implementation

- [x] Expose distinct project and job statuses in the CLI and Home.
- [x] Continue receipt-only reconciliation without a dispatch campaign.
- [x] Project current receipt observations into status output without persisting ledger changes or running campaign dispatch.
- [x] Settle cancelled capacity-held consolidation rows and suppress stale retry claims.
- [x] Preserve waiting for genuinely nonterminal retryable holds and explicit receipt read failures.
- [x] Keep status's read effect, satisfy the host status-command contract, and document the non-persisted receipt refresh in the owner skill.

## Verification

- [x] Pass the plugin tests and the Mac mini gate.
- [x] Verify the linked install with Metaharness paused.
- [x] Pass the focused cancelled capacity-held consolidation regression and verify no job starts.

## Action Log

| Timestamp (UTC) | Actor | Action | Result | Evidence |
| --- | --- | --- | --- | --- |
| 2026-12-06T01:33Z | Codex | Audited Project Manager status and scheduling after Greg authorized direct work. | The portfolio showed 39 waiting receipts as running and grouped 271 records under blocked. The existing scheduler required a dispatch campaign before reading outstanding receipts. | Project Manager status, native Automations receipt, and owner source. |
| 2026-12-06T01:41Z | Codex | Verified Project Manager 0.2.1 on the Mac mini. | Three gates and all 23 plugin tests passed. The native scheduler fixture settled an existing canceled parent without starting work. The linked CLI recorded 39 waiting jobs and reported execution disabled. Desktop and phone renders verified the new labels and repository filter. | Code Quality receipt `d4d40a31-b42b-42a4-9ab1-52887b3f1c68`, linked plugin status, and browser checks at 1280 and 375 pixels. |
| 2026-12-06T08:01:48Z | Codex | Reopened the completed status/reconciliation project for PM-TR-01 and recorded its audit, requirements, architecture, plan, tracker tasks and this action-log entry before source changes. | The exact consolidation receipt is terminal cancelled with `canRetry:false`, but Project Manager status remains waiting from its cached ledger. The status command currently does not invoke receipt reconciliation. No source or test changes made. | Project Manager status JSON, `total-recall meta-harness watch --result mxb53hdt-7b77b900 --tail 30`, and PM-TR-01 additions to all five project files. |
| 2026-12-06T08:08:50Z | Codex | Added receipt-only reconciliation to `status` and made exact terminal cancellation override stale parent retry text. | Baseline regressions failed as expected (`waiting` instead of `cancelled` in both the CLI path and adapter path). After the fix, the focused status cases passed 2/2, the parent receipt test passed 1/1, and the three related suites passed 17/17. The consolidation remains cancelled, with no automatic retry claim and zero dispatches; nonterminal retry and missing-receipt states remain waiting. | `node --test --test-name-pattern="status" test/cli-admission.test.mjs`; `node --test test/metaharness-parent.test.mjs`; `node --test test/cli-admission.test.mjs test/metaharness-parent.test.mjs test/portfolio.test.mjs`; observed fixture start and receipt logs. |
| 2026-12-06T08:20:01Z | Codex | Declared the persistent `status` refresh as a write effect and documented its receipt-only behavior in the Project Manager owner skill. | Manifest assertions passed 3/3; adapter regression passed 1/1. A later rerun of the CLI status cases could not load the isolated fixture because the shared Total Recall runtime now expects Mesh `plugin-peers`; the test fixture currently declares only Mesh's base module. No production workaround was made. The focused status cases and related 17-test suites had passed earlier against the source fix. Skill Manager export also confirmed this repository-local skill has no registered canonical source. | `node --test test/manifest.test.mjs`; `node --test test/metaharness-parent.test.mjs`; failed CLI status rerun output; `total-recall skill-manager export project-manager --scope repository --repo <checkout>`. |
| 2026-12-06T08:26:06Z | Codex | Corrected the status implementation to honor the host manifest contract after direct schema validation rejected a write-effect status command. | Status now overlays exact receipt observations in a cloned in-memory view with no ledger mutation or dispatch; `reconcile` remains the durable write path. Manifest validation passed. Focused manifest tests passed 3/3; status cases passed 2/2; parent adapter passed 1/1; related coordinator suites passed 18/18. The cancelled receipt displays as canceled without retry language, while persisted fixture state remains unchanged and no launch occurs. | `validatePluginManifest(plugin.json)` returned valid; `node --test test/manifest.test.mjs`; `node --test --test-name-pattern="status" test/cli-admission.test.mjs`; `node --test test/metaharness-parent.test.mjs`; `node --test test/cli-admission.test.mjs test/metaharness-parent.test.mjs test/portfolio.test.mjs`. |
