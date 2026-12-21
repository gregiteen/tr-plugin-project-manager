# PM_CANCELLED_RECEIPTS — Requirements

## PM-CQ-RECEIPT-01

Allow explicit named Cloudroom release receipt verification on the owner checkout. Require Code Quality exit zero, exact named recorded qualification and selected worker node. Do not rerun gates, synthesize receipts, or close project state.

## Cross-owner AI control integration — 2026-12-17 (IC-v2)

**Proposed interfaces:** IC-02/08/09. Shared research design: `tr-plugin-ai-safety:research/ai-control-integration-20261217.md` (SHA-256 `f4eb1188083a6fad1fa4992cba21f0324352a68176a0368a95728a4e4e49bf98`).

Track owner task dependency, exact revision/evidence, missing/stale/blocked; no auto-advance from unknown. Preserve private holds and disabled execution.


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

## Local task attention requirements

Show current checkout Git state, active project status and recent observed revision changes automatically at fresh local task context. Resolve exact enabled registry scope and matching snapshot identity; exclude archive records, unrelated checkouts, held workspaces, raw prose and instructions. After three five-minute observation intervals (15 minutes), label the snapshot stale. No scans, writes, dispatch, or remote access from context delivery.

## Agent replay requirements

Provide read-only changes with an exact node epoch and monotonic sequence. Preserve ordered change batches across quiet scans; report cursor expiry, foreign epoch, invalid cursor and unavailable baseline explicitly. Compact changes carry repository identity, project names/status/digests and Git state, never tracker prose or instructions. First baseline and evicted history require resync from the same atomic snapshot, not silent acknowledgement. Distinguish observed conflict resolution from unavailable data. Expose this as a pull/cache contract for the eventual authorized Semantic Mesh consumer.

## Mesh coverage acceptance

A fleet command returning partial coverage must exit nonzero, persist the report, and give a specific peer failure reason. A later successful scan replaces that peer's stale snapshot. Neither failed transport nor a duplicate registration authorizes source mutation. Full coverage acceptance requires actual receipts on enrolled supported nodes and a verified cloud schedule.

## Mesh coverage contract

Use the authorized mesh inventory, report each enrolled node as observed, partial, offline, access-unavailable, or failed, and preserve its prior successful snapshot as stale evidence. Compare shared registered repository identities only; never merge different machines' paths or infer source equality from names. Report document and revision divergence without automatically choosing a code version. A quiet local scan retains the last nonempty change report and sequence; failed scans do not advance the successful baseline. Fleet monitoring must not start a worker or mutate project documents.

## Passive observation contract
Collect one complete node-local inventory, including repository read errors, missing suites, unmerged paths, unavailable Git status, and project revision changes. Persist compact facts only; emit changes against the preceding successful observation. Distinguish unobserved or unavailable records from deletion, and never alter job claims, archive decisions, or source documents. Scheduling uses the cloud daemon via Automations, with rollout verification separate.

## Creator owner version and upgrade acceptance
Creator runtime upgrades must advance coherent owner package, manifest and root lock versions so older copied defaults receive the new behavior.


Workspace holds are explicit operator policy. The distributable defaults contain no private repository names. A held workspace is ineligible for new orchestration, reconciliation of its execution attempts, auto-advance, verification or direct tracker mutations. Holds remain persistent across restarts and are not cleared by retries.


Workspace verification also checks the resolved repository path after selector resolution. Both registered alias and physical path must respect the same hold. Existing hold values are private runtime policy, not packaged defaults.

## Operator retirement requirement

Permit explicit --retire-unverified with --before and --apply to logically archive completed-lane verification-gap records with their exact observed document digest and original gap list, recording why Git evidence was unavailable. Existing clean historical archive mode remains unchanged. Exclude retired records from active analysis; preserve source, claims, holds, and future drift review. Never retire an active or verified project.

## Software portfolio boundary

Support explicitly excluded management workspaces through owner policy, not a hardcoded product name or repository deregistration. Exclude from current and historical Project Manager discovery, planning, execution and attention. Preserve management suites and records.

## P5 · Bounded execution · 19 December 2026
Allow explicit positive integer token allowances for individual objectives. Reject malformed or campaign-scoped budgets. Preserve disabled-state handling and closure checks.
