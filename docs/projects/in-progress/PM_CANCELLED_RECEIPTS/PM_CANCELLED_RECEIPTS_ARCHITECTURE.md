# PM_CANCELLED_RECEIPTS — Architecture

> **Project Prefix**: `PM_CANCELLED_RECEIPTS`
> **Kanban State**: In progress
> **Author**: Codex
> **Date**: 2026-12-08

Keep cancellation interpretation in the Project Manager Metaharness adapter, before its historical fallbacks and after its existing exact identity gate. Require cancelled watch state, a cancelled terminal result and a matching parent job identifier. Preserve coordinator settlement and all queue records. The linked owner plugin is the live install on the Mac mini.


## Repository selector architecture

Resolve selectors once through the shared portfolio discovery entry point before reading project documents. Match exact registered names/paths first; then normalized names and unique domain-style short names. Deduplicate physical checkouts using the existing realpath helper. Preserve project UUID and ledger identity. All scoped CLI and coordinator operations consume this discovery path; explicit checkout scope remains supported. This change is Project Manager scoped; broader host brain-selector unification is a separate contract change.

## Legacy archive architecture

Use the existing Project Manager state store for logical archive receipts. Join receipts by registered project identity and exact document digest; treat only clean, tracked historical completed suites with no unresolved attempts as eligible. Preserve repository files. Archived status is a distinct non-routing reporting state; default Home view excludes historical archives, with an explicit archive filter.

## Fleet awareness architecture

Project Manager owns the portfolio snapshot; existing Automations owns scheduling, Git owns repository recovery and SSSS owns canonical state. Separate observation from orchestration. A passive report remains available with execution disabled, distinguishes observation failures from clean state and exposes conflicts for owner reconciliation. Preserve exact receipts and use concurrency-safe tracker mutation; do not guess completion or pick a conflicting code version.

## Plugin creator lifecycle
Project Manager owns the document scaffold and exposes the standard project-provision runtime module; Core calls generic provisioning. No parallel tracker or vault writes.

## Local mutation and telemetry implementation
The tracker adapter uses SSSS FileSystemVfs.writeAtomic with the exact content version returned by read; on a VFS conflict the transformation re-runs against the latest bytes. The native VFS supplies local per-path locking and durable replacement. No parallel ledger or bespoke lock was added. Git status availability is explicit and unknown counts are null; conflict status overrides publishability. Mesh-wide writers still require separate propagation and conflict ownership.

## Independent observation
A Project Manager observe command reads the existing discovery and telemetry owners and writes a separate node-local SSSS PluginStateStore observation document via compare-and-swap. Snapshot facts contain identities, document digests and status metadata rather than source prose. No worker call, campaign mutation, or automatic conflict resolution. A selected-node observation task is separate from the legacy reconcile task. Cross-node delivery and consumer invalidation require the semantic mesh owner contract.

## Creator owner version and upgrade acceptance
Core retains the existing version-aware shared default refresh and pinned owner projection; no additional installer or per-project dependency copies.


Store normalized held workspace names in the existing versioned portfolio ledger via PluginStateStore; use the existing idle-owner mutation guard. `workspace-hold --name <basename>` is add-only. Report and admission share the same state. Do not add another store or enable MetaHarness for migration. Existing operator restriction must be enrolled on the designated node before release activation.


Canonical skill and fixtures now describe generic operator-held workspaces. The CLI checks resolved verification targets before invoking Code Quality. Persisted hold policy survives retries and uses the same portfolio store; no external dispatch or alternative ledger.
