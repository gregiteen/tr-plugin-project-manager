# PM_CANCELLED_RECEIPTS — Requirements

> **Project Prefix**: `PM_CANCELLED_RECEIPTS`
> **Kanban State**: In progress
> **Author**: Codex
> **Date**: 2026-12-08

A verified cancellation for the exact original orchestration job releases its project and repository claims after reconciliation. An old queued attempt must not override the cancellation. A newer durable parent remains authoritative whenever the watch supplies it. A missing or mismatched receipt must continue to hold safely.


## Repository selector requirements

All Project Manager operations must resolve an exact registered name or checkout path, and unambiguous case-insensitive names and short domain-style aliases, to the same canonical checkout. Exact matches take precedence. Reject ambiguous aliases across distinct checkouts, disabled registrations and unknown selectors; never silently choose an unrelated project or create a registration. No model or network lookup is required.

## Legacy archive requirements

The owner provides a preview and explicit archive operation with an exact UTC cutoff. Retain immutable source identity, document digest, Git revision/date and original gaps in the SSSS portfolio ledger. Archived records remain visible separately, never count as verified completion, and return to ordinary review if their source changes or a claim opens. No file deletion, fabricated verification, or automatic archival of future failures.

## Fleet awareness requirements

Monitor every enabled registered repository independently of worker admission. Report unavailable checkouts and telemetry, missing suites, duplicate lanes, actual unmerged paths, divergent revisions and direct-work changes. Recover only evidence-backed derived state; preserve unmerged source and explicit holds. Publish scope-aware changes to the shared semantic awareness layer. Never dispatch while Metaharness is disabled.

## Plugin creator lifecycle
Provide an idempotent plugin project scaffold with five canonical documents, honest pending audit and release tasks, and an explicit failure on partial/ambiguous project suites.

## Tracker and telemetry contract
Failed Git status must yield unknown counts and no clean or publishable claim. Unmerged paths remain a distinct count. Direct Project Manager tracker writers must preserve every committed Action Log entry and independently applied task tick through version conflicts; refuse missing or out-of-scope trackers rather than recreating them. Direct file edits that bypass the owner mutation path are not covered by this guarantee.

## Passive observation contract
Collect one complete node-local inventory, including repository read errors, missing suites, unmerged paths, unavailable Git status, and project revision changes. Persist compact facts only; emit changes against the preceding successful observation. Distinguish unobserved or unavailable records from deletion, and never alter job claims, archive decisions, or source documents. Scheduling uses the cloud daemon via Automations, with rollout verification separate.

## Creator owner version and upgrade acceptance
Creator runtime upgrades must advance coherent owner package, manifest and root lock versions so older copied defaults receive the new behavior.


Workspace holds are explicit operator policy. The distributable defaults contain no private repository names. A held workspace is ineligible for new orchestration, reconciliation of its execution attempts, auto-advance, verification or direct tracker mutations. Holds remain persistent across restarts and are not cleared by retries.


Workspace verification also checks the resolved repository path after selector resolution. Both registered alias and physical path must respect the same hold. Existing hold values are private runtime policy, not packaged defaults.
