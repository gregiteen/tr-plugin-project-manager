# Project Manager maintenance tracker

## Phase 0 — Audit

- [x] Review the scaffold, local changes, and release eligibility.

## Phase 1 — Preserve the maintenance work

- [x] Test the maintenance changes and verify the private origin.

## Final phase — Verification

- [x] Record the actual gate results and installed version.

## Phase 2 — Portfolio orchestration

- [x] Discover project suites and classify unfinished, completed, and blocked work.
- [x] Run and reconcile Metaharness jobs until project documents establish completion or expose a blocker.
- [x] Expose portfolio status and work planning through the CLI and native Home.

## Final phase — Orchestration verification

- [x] Verify the normal Total Recall entry points and run the full Mac mini gate.

## December 4 incident fix

- [x] Reconcile the incident evidence and document the repair before source changes.
- [x] Implement atomic project claims, placement enforcement, and parent reconciliation.
- [x] Verify the native CLI and Mac mini gates and record rollout requirements.

## December 6 terminal pre-admission cancellation fix

- [x] Record the exact terminal cancellation defect and acceptance criteria in the five project documents.
- [x] Honor confirmed terminal cancellation for an exact orchestration watch with no parent; preserve holds on live jobs.
- [x] Verify a scoped one-shot run against a changed revision with Metaharness dispatch mocked.
- [x] Record focused verification and preserve portfolio state without restarting the cancelled receipt.

### Rollout requirements

- Use the Mac mini's existing selected-node placement. The command to establish that placement is `total-recall automations place project-manager --node macmini.mesh.ultrachat.app --task reconcile`. Verify the exact hostname in `automations list`. Placement alone leaves the daemon idle.
- Activate the candidate on the selected coordinator and retire older Project Manager writers before authorizing new submissions. Preserve the existing global-brain SSSS portfolio document, Metaharness parent receipts, and all parent worktrees. The cloud has no Project Manager installation, as confirmed by the operator.
- Send all Project Manager execution commands to that node and brain. Native SSSS compare-and-swap serializes writers sharing its local portfolio document. Independent brains have independent ledgers. Before changing authority, disarm the campaign, quiesce the old writer, and carry forward the ledger and access to every unresolved parent receipt and title.
- Follow the six parents by exact ID. The selected coordinator adopts their waiting states from the existing ledger. If several historical attempts remain unresolved, let Metaharness own their dispositions and keep the repository reserved until they are terminal. Scheduling and publication require the owning rollout.

## Action Log

| Timestamp (UTC) | Agent | Action | Result and evidence |
| --- | --- | --- | --- |
| 2026-12-04T00:21:15Z | Codex | Reviewed the checkout, private origin, plugin manifest, installed plugin and gate definitions. | Origin did not exist. The installed plugin reports 0.1.0 and zero implemented project operations. The initial gate could not start because another checkout held the live lock. |
| 2026-12-04T00:27:49Z | Codex | Created and verified the private GitHub origin. Inspected the new lockfile, excluded generated `.agent/` state, and ran the full Mac mini gate. | Three gates passed with zero findings. Two plugin tests and 307 SSSS conformance checks passed. Run `b9221683-3eae-4cf8-a83f-a01722eb8aef`. Version 0.1.0 remains a local scaffold. The compliance check reports missing owner UI and design. |
| 2026-12-04T01:52:03Z | Codex | Confirmed the intended portfolio coordinator and checked the owner docs, registry contract, job runner and repository baseline. | The checkout was clean. The existing entry point exposed only scaffold status. The build uses the registered projects and Metaharness job evidence. |
| 2026-12-04T02:05:07Z | Codex | Verified the live CLI, Home and block bindings, restart recovery, cross-repository fixture runs, and full Mac mini gate. | All three gates passed and all seven plugin tests passed. Live inventory read 77 registered repos and 337 project folders. The daemon task is unplaced and no portfolio jobs were dispatched. | Full gate run `01316c3a-2169-4e84-b648-d8363ff9418b` and plugin chunk coverage |
| 2026-12-04T11:21:14Z | Codex | Read the five owner documents, cached Codex CLI resume reference, installed Metaharness `watch` contract and native SSSS compare-and-swap implementation. Read the six incident jobs with `total-recall meta-harness watch <id> --tail 1 --json` and the portfolio through the native state store. | The exact `HERMES_CARD` parents all showed `waiting`, `queued: true`, `reason: quota`, `canRetry: true`, `needsReview: false` and recoverable subtasks. The same six ledger rows were marked failed with “Metaharness stopped without a terminal result.” | `mx8rias8-9921a937` began 09:09:20Z, `mx8rsl0z-68919f09` 09:17:19Z, `mx8s0b2e-6009bfbd` 09:23:20Z, `mx8s1lec-ddbf6ba1` 09:24:20Z, `mx8swmnj-266d148c` 09:48:28Z and `mx8sz7oe-de29c9c8` 09:50:29Z, all December 4 UTC. Watch reported a December 4 14:40Z reset for `mx8rsl0z`, `mx8swmnj` and `mx8sz7oe` and December 8 08:11:49Z for the other three. |
| 2026-12-04 | Codex | Incorporated the operator's confirmation of the idle live placement and six stale ledger rows. | The repair must retain repository-level serialization, surface the first active parent and ambiguity, and prove that the daemon entry point stays idle without a campaign. | Legacy adoption uses the saved exact job IDs. The Mac mini placement command is an operator rollout step. |
| 2026-12-04T11:33:03Z | Codex | Checked the latest placement and Mesh readiness contract. | `automations list --local --source plugin-tasks --json` reports `reconcile` selected on `macmini.mesh.ultrachat.app`. Installed Mesh is 0.3.9. The owner exports `ensureMeshStatus` and the Core compatibility shim omits it. The first focused run passed six tests and failed four native fixtures because the fake-owner manifests lacked required native Home declarations. | Exact placement confirmed by automation record `plugin-tasks:c1c7450e992bd5e5ec07`. The native fixture now needs valid owner manifests and cold identity coverage. |
| 2026-12-04T11:36:37Z | Codex | Checked the live ledger size, read the candidate's six parent classifications, and probed cold Mesh readiness. | All six candidate adapter reads returned `waiting`. Native state reported 184 jobs, 51 failed, 132 needing attention and one running, with no owner, campaign or missing job IDs. The selected hostname was null before Mesh readiness and `macmini.mesh.ultrachat.app` afterward. | Affected legacy rows are conservatively held until re-observed. The observed ledger size requires the full execution-pass timeout for daemon reconciliation. |
| 2026-12-04T11:39:00Z | Codex | Ran the three configured Mac mini gates and checked the Automations scheduler's stdout contract. | All three gates passed with zero findings, including 13 plugin tests and 307 SSSS conformance checks. Automations recognizes an idle slot from structured `status: idle` when it invokes the manifest's `reconcile` with no CLI flags. | Run `e74fbc9d-ee6a-4ac4-8a85-8c60e45376d7`. The next full run verifies the explicit idle receipt through the scheduled invocation shape. |
| 2026-12-04T11:42:50Z | Codex | Read the live ledger count again and incorporated the operator's scope requirement. | The read-only snapshot contained 187 unresolved rows, 14 associated with `HERMES_CARD`, and no campaign or owner. The native scheduled-idle test and full gate passed in `d1790aa0-00dd-47cb-afaf-fa8171d418f0`. | The scope fix supersedes the timeout extension. Scoped foreground and daemon passes will read selected canonical repositories and siblings only. |
| 2026-12-04T11:45:23Z | Codex | Ran `node --test test/cli-admission.test.mjs test/metaharness-parent.test.mjs test/portfolio.test.mjs` against the scoped candidate, then attempted the full Mac mini gate. | All 12 focused tests passed. The 186-row fixture recorded 15 exact watches in the scoped run and one unresolved sibling on the next scheduled pass. All 171 unrelated rows and their blocker remained identical. The small unscoped fixture watched both repositories. | The first full-gate attempt exited 3 before running checks because another worktree held the live machine-wide lock as PID 28641. |
| 2026-12-04T11:47:06Z | Codex | Ran `total-recall code-quality run --tier full --json` after PID 28641 exited and read the report and individual gate output. | Exit 0. `npm run validate` passed 307 SSSS checks, `total-recall code-quality plugin-check` passed, and `npm run test` passed 14 of 14 tests. Zero findings, failures, skipped gates or timeouts. | Run `18d568c7-ac48-403e-b4d2-c4542ee475d9` on `Gregorys-Mac-mini.local`. The report found no source changes since the run. Tested worktree base `ba1c50a28c7a591e65534ba5e9b33db626620c2e`. SHA-256 of the ordered `shasum -a 256` output for `cli.mjs`, `coordinator.mjs`, `metaharness.mjs`, `plugin.json`, `portfolio.mjs`, `test/cli-admission.test.mjs`, `test/metaharness-parent.test.mjs`, `test/portfolio.test.mjs` was `79053e4c1cb6f78d74ed16c020e3d75b40457b194d66adc42e0eb8bd341c9f95`. |
| 2026-12-04T11:47:06Z | Codex | Verified native command behavior from `test/cli-admission.test.mjs`, `test/metaharness-parent.test.mjs` and `test/portfolio.test.mjs`. | Two separate native processes reached the same SSSS version. Exactly one reserved and launched a fixture parent. Rapid alias calls preserved it. The older quota and review parents held the repository behind a newer terminal row. Another repository advanced, then the first repository advanced after both parents settled. A killed launch retained its title through missing receipts and resumed under the recovered exact ID. An idle scheduled call emitted `status: idle` without writing a portfolio document or submitting. Cold Mesh readiness and the older synchronous owner both passed. | The launch fixture stayed local and used controlled receipts. A refused claim write produced zero starts. The 186-row scope regression passed again with the existing scheduler timeout. |
| 2026-12-04T11:47:06Z | Codex | Checked the live placement and read-only plan and prepared the harness handoff. | The candidate plan reported `HERMES_CARD` held, 14 unresolved legacy attempts, first receipt `mx8hf962-519ac444`, and no eligible target. The live install is still linked to its prior checkout. Its selected node is `macmini.mesh.ultrachat.app`, with no campaign armed. | Source remains uncommitted for the harness by operator direction. Existing parent receipts, worktrees, and the unrelated unmerged branch `meta-harness/route-mx8gsuu9-29fef1cd-1-codex` were preserved. No production jobs or metered requests were made. |

| 2026-12-04T13:30Z | Codex | Audited direct verification coordination | Scoped the focused verification capability | The prior command set supported read-only planning or orchestrated execution. |
| 2026-12-04T13:35Z | Codex | Ran the new native verify command on the selected Mac mini for Metaharness, then System Monitor | Both joined fast gates passed with exit 0 | Code Quality receipts 12ccf9d5-50cf-4da2-bba2-0de0781d6cca and 50fbdcde-88ca-4792-9c22-072856be5c90. Four targeted Project Manager tests passed. No orchestration was started. |

| 2026-12-04T13:43Z | Codex | Used the installed verify command on three clean registered checkouts | The Mac mini passed the Metaharness, System Monitor and Project Manager fast gates sequentially with exit 0. | Code Quality receipts `d1153a3d-32eb-4298-bab4-38c5393c2752`, `7790f7db-584e-4e87-b06f-7e2da0faf223` and `355b9b81-0b82-44aa-bcd1-e244c774a56e`. The new Project Manager command ran from `7bf64472219c4a09f10fe7e0f3d996be385fe670`. |

| Timestamp (UTC) | Agent | Action | Result and evidence |
| --- | --- | --- | --- |
| 2026-12-06T08:01:37Z | Codex | Reopened the completed `PROJECT_MANAGER` master into `docs/projects/in-progress/` after inspecting its five documents. Read OpenWiki context, which reported stale freshness and no indexed evidence; read the exact Metaharness receipt and ran the existing focused parent test. | Exact job `mx9f7oa9-71a107bb` reports `finished: true`, `state: cancelled`, `result.cancelled: true`, host admission cancelled, and no parent, while retaining the historical host-capacity error. Existing `node --test test/metaharness-parent.test.mjs` passed 1/1 but lacks the no-parent terminal watch case. |
| 2026-12-06T08:01:37Z | Codex | Recorded finding A-013, acceptance criteria, implementation plan and tracker tasks across the reopened five-file project before source changes. | The planned fix checks exact terminal cancellation before stale result fallback, preserves live holds, and tests the scoped one-shot run with Metaharness dispatch mocked. No portfolio state or cancelled job was changed. |
| 2026-12-06T08:05:24Z | Codex | Updated `metaharness.mjs` to honor finished exact-watch cancellations before historical result fallback. Added adapter cases for terminal cancellation, live capacity holds, and incomplete cancellation; added a native scoped one-shot CLI fixture for changed-revision eligibility. | `node --test test/metaharness-parent.test.mjs test/cli-admission.test.mjs` exited 0: 8 passed with zero test failures. The scoped fixture watched only the original ID, preserved it as settled `cancelled`, and observed one mock dispatch for the changed revision. The mock did not contact Metaharness; no real portfolio state was changed and the cancelled job was not restarted. `total-recall project-manager status --checkout . --project PROJECT_MANAGER` read the reopened suite as ready. |
| 2026-12-06T08:06:52Z | Codex | Moved the fully verified Project Manager suite from `docs/projects/in-progress/` back to `docs/projects/completed/`. | All follow-up tasks are checked off and the focused adapter plus native scoped CLI tests passed. The suite is filed completed; no live portfolio state or Metaharness job was changed. |
