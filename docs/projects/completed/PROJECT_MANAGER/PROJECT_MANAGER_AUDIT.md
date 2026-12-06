# Project Manager audit

**Audit Status**: Complete
**Audited commit**: 268e9109162266d4064c14c9ab455d16acfa6cbe

## Scope and method

Review existing Mac mini work for private Git publication and assess release eligibility.

## Inventory

The checkout has one scaffold commit, two modified tracked files, a new dependency lockfile, and generated `.agent/` state. No linked worktrees or stashes were listed.

## Runtime surface

The installed CLI exposes `status`. Its response identifies the plugin as a scaffold with zero implemented project operations.

## Data and state

The package manifest and npm lockfile define dependencies. The `.agent/` tree contains locally installed skills and runtime state.

## Integrations

The plugin uses the SSSS CLI and Total Recall developer tooling. The existing origin points to the operator's GitHub account.

## Security and privacy

Keep the source remote private. Keep generated local state and credentials outside Git.

## Standing-rule conflicts

The release checker reports missing owner UI and design. The installed manifest and source both report 0.1.0.

## Quality baseline

The full gate initially refused to start because PID 6266 held the live global lock. Record actual counts in the tracker after the gate runs.

## Debt and dead code

The README describes future workflows. The CLI implements the scaffold status operation.

## Deploy and operations

The installed plugin is a local symlink at version 0.1.0. This work has no deployment step.

## Content and product fit

Dependency maintenance supports further development. The plugin remains a scaffold until it has usable project workflows.

## Findings register

| ID | Finding | Disposition |
| --- | --- | --- |
| A-001 | The owner dependency pins and lockfile changed. | Test the existing dependency refresh and preserve it on the private remote. |
| A-002 | Generated local `.agent/` content appears untracked. | Ignore that directory and retain the owner-authored skill under `skills/`. |
| A-003 | The CLI reports zero implemented operations and release compliance identifies missing UI. | Keep version 0.1.0 and defer publication. |

## Impact on the requested change

The Git delivery covers scaffold maintenance and this tracker. The Store release requires implemented project workflows.

## Orchestration audit

The operator specified an autonomous portfolio coordinator. The scaffold CLI returned an empty capability list. The existing project-management skill and Total Recall registry establish the five-document workflow and registered repository scope. Metaharness owns execution, model selection, recovery, and job evidence. Project Manager reconciles project documents with those jobs until completion.

| ID | Finding | Required outcome |
| --- | --- | --- |
| A-004 | The scaffold cannot discover unfinished work across registered repositories. | Read project suites, pending and in-progress tasks, and verification evidence. |
| A-005 | The scaffold cannot start, follow, or recover orchestration jobs. | Start Metaharness runs, persist the association, and select the next unfinished work after reconciliation. |
| A-006 | The scaffold has no way to show progress or blockers. | Publish live portfolio and orchestration status through the CLI and native Home. |

## Decisions

Keep the pins as found. Validate the exact local changes and publish eligible source to GitHub only.

## December 4 quota incident

The Project Manager ledger recorded all six overlapping `HERMES_CARD` parents as failed with “Metaharness stopped without a terminal result.” The original IDs still returned exact, queued, recoverable parent records through read-only `meta-harness watch`. The latest failed row masked the earlier parents in Project Manager status. A detached PID receipt, a historical result, and the current outcome of a durable parent can arrive at different times.

| ID | Finding | Required outcome |
| --- | --- | --- |
| A-007 | Foreground execution, daemon reconciliation and stop made decisions from separate reads of the owner and campaign. | Admit state-changing commands through one selected coordinator and use the native SSSS version comparison to reserve the pass and commit a project claim before submission. |
| A-008 | A lost acknowledgement became a retryable failure when its first title lookup found nothing. | Retain the original claim and title across restart and retry flags until there is an authoritative outcome. |
| A-009 | The adapter only consulted the current parent after a historical queued result. Previous code marked live and held parents as failed or needing attention. | Re-observe original IDs, including legacy rows, and keep quota, recoverable, review and uncertain outcomes active. |
| A-010 | Node-local state and Metaharness receipts do not constitute a distributed lock. | Require the recorded reconciliation node for execution and document rollout and authority transfer. |
| A-011 | Mesh 0.3.9 returns cached identity from `getMeshSelf`, including a null result on a cold process. The Core compatibility module does not export the readiness method. | Load the installed Mesh runtime, await `ensureMeshStatus` when present, then verify the exact selected hostname. Retain the synchronous getter path for older Mesh owners. |
| A-012 | The live ledger grew to 187 unresolved attempts, with 14 associated with `HERMES_CARD`. Reconciliation previously refreshed the entire ledger even for a scoped call. | Refresh only the selected canonical repositories and their sibling projects. Keep the full lookup for an unscoped pass and the existing scheduler timeout. |


## Capacity verification follow-up — 2026-12-04

Audit Status: Complete for direct verification. `cli.mjs` offers read-only plan and status plus managed execution and reconciliation. The managed path in `metaharness.mjs` always starts an orchestration with full gates. It cannot coordinate focused owner checks for work explicitly assigned to the current session.

## Terminal pre-admission cancellation follow-up — 2026-12-06

The current checkout is `tr-plugin-project-manager` 0.2.1. A scoped `run --execute --once` for `VIBEBRAIN_REMOTE` at 2026-12-06T07:42:51Z remained waiting on receipt `mx9f7oa9-71a107bb`. A live read-only `total-recall meta-harness watch mx9f7oa9-71a107bb --json` confirms the exact job is finished and cancelled, with `status.result.cancelled: true`, cancelled host admission, and no orchestration parent. The old host-capacity error remains in the result. `metaharness.mjs` checks live and queued states, then falls back to `exactJob`; it does not honor this terminal watch cancellation first. The current focused parent test passes but does not cover a terminal pre-admission cancellation.

| ID | Finding | Required outcome |
| --- | --- | --- |
| A-013 | A confirmed terminal cancellation without an orchestration parent is hidden by a historical host-capacity hold in the exact job result, so the repository assignment remains reserved. | Release only an exact, confirmed terminal cancellation. Keep live capacity holds waiting, preserve the portfolio ledger, and do not restart the cancelled receipt. Prove the behavior with focused adapter tests and a scoped one-shot run against a changed revision without dispatching a Metaharness job. |
