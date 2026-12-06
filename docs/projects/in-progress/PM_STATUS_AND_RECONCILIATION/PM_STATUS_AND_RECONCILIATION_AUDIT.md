# Project Manager status and reconciliation audit

**Audit status:** Complete

The December 5 Mac mini inventory reported 17 complete, 30 ready, 271 blocked, and 39 running. All 39 recorded jobs were waiting. Of the 271 blocked records, 203 were filed as completed without sufficient verification, 41 had canceled parents, 22 lacked scope, and five had a hold or document-structure issue.

The status report folds every unresolved parent into running and the Home renders that aggregate label. The coordinator returns idle whenever no dispatch campaign is armed, even with unresolved receipts. The host rejects Metaharness receipt or dispatch operations when the plugin is off. Starting or checking a campaign must distinguish Metaharness activation from its process health and keep any unresolved repository claim.

This change covers the plugin's reporting and reconciliation behavior. Historical project records, campaign scope, and Metaharness activation stay under their current owners.

## PM-TR-01 — Cancelled capacity-held consolidation remains waiting (2026-12-06)

At 2026-12-06T07:52:35Z the registered Project Manager status command reported launch-plan job `mxb53hdt-7b77b900` as waiting for host capacity and said it would retry automatically. The exact Metaharness receipt reports the job and host-admission row terminal `cancelled`, finished at 01:07:33.546Z, with `canRetry: false`. Its historical capacity error still says it will retry. Core release orchestration `mxbcidus-9b5516fa` is separate.

The status branch in `cli.mjs` reads the cached ledger directly. Existing receipt observation runs only through `run`/`reconcile`, so a status read leaves the stale attempt active. `coordinator.mjs` already classifies an observed cancelled attempt and writes a blocker; the CLI does not refresh it before reporting. The exact job inspector distinguishes terminal cancellation from nonterminal waiting, but lacks a focused cancelled capacity-held consolidation regression.

Severity: P1. Impact: a terminal no-retry job is presented as active, the automatic-retry claim persists, and the repository can remain reserved without an owner. Disposition: fix in this project. Acceptance: status refreshes existing receipts only, reports cancellation without historical retry promises, preserves genuinely retryable/unavailable jobs as unresolved, and never dispatches from status.

The manifest validator requires the plugin's `status.command` to identify a read-effect CLI command. Therefore status must project fresh receipt observations into its response without persisting them; `reconcile` remains the write-effect command for durable ledger updates.
