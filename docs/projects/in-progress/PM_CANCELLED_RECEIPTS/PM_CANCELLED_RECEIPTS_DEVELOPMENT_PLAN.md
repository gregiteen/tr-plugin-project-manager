# PM_CANCELLED_RECEIPTS — Development Plan

> **Project Prefix**: `PM_CANCELLED_RECEIPTS`
> **Kanban State**: In progress
> **Author**: Codex
> **Date**: 2026-12-08

1. Use a fixture that reproduces the live cancelled watch response alongside a historical capacity hold.
2. Give the verified terminal watch result precedence over the historical fallback. Preserve durable-parent precedence and test identity mismatches.
3. Execute the owner tests and reconcile existing receipts. Verify submissions use existing Project Manager state and record release and propagation evidence separately.


## Repository selector repair

1. Add regression fixtures for FESTECH short/full names, case, canonical paths, duplicate paths, disabled/unknown names, exact precedence and ambiguous aliases.
2. Implement the shared selector in portfolio discovery; preserve existing project identity and checkout validation.
3. Run owner tests and Code Quality gates, verify installed CLI status and plan agree for both names, record evidence and separate publication/propagation status.

## Legacy archive plan

1. Add read-only evidence preview and explicit archival write through Project Manager. Validate cutoff, clean Git history, project lane and unresolved claims.
2. Reclassify matching archived revisions without relaxing verification or moving files. Expose archive filter and receipts.
3. Test old, new, dirty, pending and changed records; run owner gates and verify applied portfolio report. Continue future fleet-awareness work.

## Fleet awareness plan

1. Make Git telemetry explicit on status failure and count unmerged paths separately; regression tests.
2. Expose fleet observation even when scheduled orchestration is disabled; keep claims and campaign state unchanged.
3. Add durable per-node change snapshots, tracker mutation concurrency protection, mesh coverage and owner-approved deterministic recovery; verify cloud scheduling and delivery independently of Metaharness.

## Plugin creator lifecycle
Implement owner provisioning, test new/idempotent/partial/non-plugin cases, then verify Core and Plugin Manager creation integration.

## Continuation checkpoint
Local telemetry and version-checked tracker mutation implemented. Keep PM-AWARE-01 and PM-AWARE-02 open until passive observation and deterministic recovery are verified. Next implement a non-dispatching observation pass on the existing cloud-owned Automations path, verify node coverage and change delivery, and join a fresh full Code Quality gate once the current lock is released. Preserve disabled MetaHarness and existing archive receipts.

## Passive observation implementation
Add observe and observation readback, delta calculation with unavailable and duplicate states, manifest selected-node task, and regression coverage for change detection, stable repeats, scan failure and disabled-execution independence. Verify full local gates and actual snapshot readback; placement and cross-node coverage require release evidence.

## Creator owner version and upgrade acceptance
Owner version coherence, default restoration and package checks verified. Full exact-revision release gate remains pending. Git-linked owner upgrades retain explicit source ownership.


Release-blocking private policy portability: implement generic ledger-backed holds, test exclusion and idempotency, enroll the existing operator hold without inspecting the excluded checkout, update the canonical skill, verify owner and Core projections. Keep execution held until node-local policy enrollment is verified.


Owner tests 62/62, existing hold readback successful. Synchronize the reviewed owner projection, verify Core package privacy gate, and verify the designated coordination node's hold before any future orchestration activation. No dispatch or publication.
