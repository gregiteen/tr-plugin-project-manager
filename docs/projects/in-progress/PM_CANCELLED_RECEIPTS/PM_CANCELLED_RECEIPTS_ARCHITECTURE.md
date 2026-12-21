# PM_CANCELLED_RECEIPTS — Architecture

## PM-CQ-RECEIPT-01

Project Manager delegates named receipt verification to the Code Quality owner in the registered checkout. Local fast verification still requires the sanctioned local node; the read-only full receipt path allows a known remote worker node and checks the exact selected node identity.

## Cross-owner AI control integration — 2026-12-17 (IC-v2)

**Proposed interfaces:** IC-02/08/09. Shared research design: `tr-plugin-ai-safety:research/ai-control-integration-20261217.md` (SHA-256 `f4eb1188083a6fad1fa4992cba21f0324352a68176a0368a95728a4e4e49bf98`).

Project Manager sole tracker and receipt linkage; Core evidence-only attention; Auth/resource owner permission; no umbrella tracker.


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

## Local task attention owner

Declare the native `attention-provider` module in Project Manager. Read the existing SSSS observation projection through the host PluginStateStore and exact registered scope, with the current hold policy. Build bounded facts and recent relevant change metadata; Core handles read-only delivery, quoting and instruction receipt stability. No new store, worker, or cross-node grant.

## Cursor replay architecture

Keep a size- and count-bounded replay projection in the same version-checked observation document; native SSSS event chain remains authoritative. Each batch contains compact repository/project changes and a stable sequence; a node-specific epoch prevents reusing cursors after reset. The reader either returns every batch after the supplied cursor or explicitly requests resynchronization. No additional ledger, daemon, transport or automatic source repair. Full durable mesh history and fractional invalidation still belong to Semantic Mesh/Core.

## Fleet observation implementation

The fleet-observe CLI uses the owner Mesh nodes/exec contract and stores its coverage report in a separate PluginStateStore projection; fleet-observation reads the last receipt. Fresh remote node identity is checked against the inventory. Exact repository UUIDs and full Git HEADs support drift detection. Missing or failed nodes are excluded from cross-node comparisons; stale prior successful snapshots are retained explicitly. Local observations retain the most recent nonempty delta and a bounded cursor replay cache (128 batches / 512 KiB) in the atomic SSSS projection, not a complete replay journal. Semantic event delivery and fractional instruction invalidation remain separate owner work.

## Fleet observation aggregation

Extend the existing observation projection with a monotonic local revision and last nonempty delta. A separate fleet projection in the Project Manager SSSS state store joins authenticated Mesh execution responses by exact node identity, with previous successful observations retained separately when unavailable. Use registered UUIDs only for cross-node repository comparison; unresolved identities remain separate. Cloud-owned Automations should invoke the fleet observer once the owner release and node placement are verified. No additional daemon or orchestration path.

## Independent observation
A Project Manager observe command reads the existing discovery and telemetry owners and writes a separate node-local SSSS PluginStateStore observation document via compare-and-swap. Snapshot facts contain identities, document digests and status metadata rather than source prose. No worker call, campaign mutation, or automatic conflict resolution. A selected-node observation task is separate from the legacy reconcile task. Cross-node delivery and consumer invalidation require the semantic mesh owner contract.

## Creator owner version and upgrade acceptance
Core retains the existing version-aware shared default refresh and pinned owner projection; no additional installer or per-project dependency copies.


Store normalized held workspace names in the existing versioned portfolio ledger via PluginStateStore; use the existing idle-owner mutation guard. `workspace-hold --name <basename>` is add-only. Report and admission share the same state. Do not add another store or enable MetaHarness for migration. Existing operator restriction must be enrolled on the designated node before release activation.


Canonical skill and fixtures now describe generic operator-held workspaces. The CLI checks resolved verification targets before invoking Code Quality. Persisted hold policy survives retries and uses the same portfolio store; no external dispatch or alternative ledger.

## Operator retirement architecture

Reuse the existing revision-bound SSSS archive ledger and matching predicate. Record operator-retirement provenance and the observed source evidence or failure separately; this is classification, not release verification. A changed digest or active claim invalidates archival. No document relocation or source writes.

## Software scope policy

Persist excluded workspace basenames in the existing version-checked Project Manager state. Filter registered checkouts before document discovery and reject explicit excluded checkout paths. Keep independent registry and documents untouched; no new orchestration.

## P5 · Bounded execution · 19 December 2026
Forward the bound through the controller to orchestrate. Select direct execution for one operator objective. Keep automatic campaign behavior unchanged.
