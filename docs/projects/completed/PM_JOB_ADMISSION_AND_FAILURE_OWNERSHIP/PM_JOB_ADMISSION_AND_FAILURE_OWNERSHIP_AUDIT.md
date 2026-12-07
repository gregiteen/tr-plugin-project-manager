# PM_JOB_ADMISSION_AND_FAILURE_OWNERSHIP — Audit

**Audit Status**: Complete
**Audited commit**: `bd1de67` (`meta-harness/route-mxct5as5-2b0e3ab5-1-agy`)
**Date**: 2026-12-06

## Scope and baseline

Audit the Project Manager plugin (`tr-plugin-project-manager`) against Total Recall's approved managed-job admission, queue priority, failure ownership, and native SSSS event-ledger contracts.

Live baseline in this checkout before edits:
- `npm test` (`node --test test/*.test.mjs`): 23 passed, 0 failed, 0 skipped.
- Source files inspected: `cli.mjs`, `coordinator.mjs`, `metaharness.mjs`, `portfolio.mjs`, `verify.mjs`, `plugin.json`, `ui/home.js`, `ui/chunks/portfolio.md`, `ui/chunks/run-projects.md`, `README.md`, `skills/project-manager/SKILL.md`.
- Referenced Total Recall decisions and specs: `decisions-62893c1d` (owner-attributed operational status and actionable failure attribution), `metaharness-work-direct-only` (Metaharness repositories excluded from Metaharness orchestration), `META_HARNESS_UNIFICATION_PRD.md` (whole-host admission and `--priority background` for Project Manager bulk work), and `total-recall-brain/src/core/plugin-state-store.mjs` (`plugin-store:state` and append-only `plugin-store:ledger`).

## Findings register

| ID | Finding | Evidence | Disposition |
| --- | --- | --- | --- |
| A-01 | Project Manager dispatches `meta-harness orchestrate` without `--priority background`, so bulk portfolio jobs enter Metaharness at `normal` priority ahead of background work. | `metaharness.mjs:51-56` omits `--priority background`. `tr-plugin-meta-harness/plugin.json` and `cli.mjs:174,324-328` accept `--priority background`. | Pass `--priority background` on every Project Manager `orchestrate` dispatch and record priority on the ledger attempt. |
| A-02 | Portfolio discovery does not enforce the `metaharness-work-direct-only` admission guard for Metaharness-owned repositories (`meta-harness` / `tr-plugin-meta-harness`). | `portfolio.mjs:78-176` and `coordinator.mjs:136-141` treat any ready project in any registered repo as eligible for Metaharness dispatch. | Detect Metaharness-owned repositories generically via `plugin.json` (`id === 'meta-harness'`) or `package.json` (`name` in `meta-harness`, `tr-plugin-meta-harness`) and fail-closed with `issue: 'direct-only'` and `failureOwner: 'operator'`. |
| A-03 | `metaharness.start()` returns only a raw job ID string and cannot distinguish a confirmed pre-launch admission refusal (`launchPrevented: true`) or capacity hold (`held`/`queued`) from an uncertain launch. A confirmed pre-launch refusal leaves `attempt.state === 'dispatching'` indefinitely, stranding the repository claim. | `metaharness.mjs:51-56`, `coordinator.mjs:311-317`, `tr-plugin-meta-harness/cli.mjs:191-239`. | Return structured launch receipts from `metaharness.start()`, settle confirmed `launchPrevented` refusals as `refused` (releasing the repository claim while preserving history), mark capacity-held starts as `waiting`, and keep uncertain errors as `dispatching` for restart recovery by title. |
| A-04 | Job observations and blockers lack structured failure ownership (`failureOwner`, `failureKind`, `incidentId`, `node`, `brain`). Operators and Home cannot tell whether a failure or hold is owned by Metaharness, the operator, the target project, or Project Manager. | `coordinator.mjs:206-221`, `metaharness.mjs:18-29,68-92`, `ui/home.js:89-133`. | Classify every hold, refusal, cancellation, and failure with deterministic `failureOwner`, `failureKind`, and stable `incidentId`; project `failureOwnership` counts and per-project ownership fields in CLI JSON and Home. |
| A-05 | Project Manager persists only mutable `plugin-store:state` (`config/project-manager/portfolio`) and writes no append-only native SSSS event envelopes for job claims, admission outcomes, observations, and failure ownership transitions. | `cli.mjs:70`, `coordinator.mjs:272-335`, `total-recall-brain/src/core/plugin-state-store.mjs:30-33,333-343`. | Persist structured SSSS event envelopes (`project-manager.event.v1`) to an append-only `PluginStateStore` ledger (`config/project-manager/events`) on every claim, admission, observation, settlement, and failure-ownership transition, failing closed on storage errors. |
| A-06 | `ui/chunks/portfolio.md`, `README.md`, and `skills/project-manager/SKILL.md` do not document background priority admission, direct-only exclusion, failure ownership fields, or the native SSSS event ledger. | `ui/chunks/portfolio.md`, `README.md`, `skills/project-manager/SKILL.md`. | Keep CLI JSON, Home, SSSS chunk data pointers, README, and skill documentation in sync. |
