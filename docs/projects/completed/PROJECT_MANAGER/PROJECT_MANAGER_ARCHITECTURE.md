# Project Manager maintenance architecture

The owner repository contains the plugin manifest, CLI and authored `skills/project-manager` skill. The npm lockfile records the resolved dependency versions. Local `.agent/` assets are installed by Total Recall and stay on the machine. GitHub hosts the private source repository.

## Portfolio orchestration

Project Manager uses Total Recall's brain registry and reads the five Markdown documents in each registered checkout. Documents are scoped to the checkout and treated as project evidence. Metaharness owns worker admission, execution, review, and landing. The Project Manager controller serializes its dispatches, writes its job ledger through the native SSSS state store, and re-reads the project tracker after terminal jobs. A terminal failure, waiting approval, or uncertain dispatch is visible alongside the project. The native Home uses the read-only status operation.

## Dispatch ownership and recovery

The recorded reconciliation placement authorizes state changes on one node. All writers there use the existing global-brain `portfolio` state document. Native `PluginStateStore.write` compares the version from `read` under the SSSS mutation guard. A pass must win that comparison and persist its owner before it can reconcile or append a claim. A confirmed claim records the canonical repository identity and project name, the original checkout, tracker revision and a unique receipt title before the Metaharness start. The claim survives loss of the pass owner. The pass owner is released between polling passes.

Use the registered repository UUID when available and the resolved checkout path otherwise. Resolve legacy path-based identities against the same registry. Tracker revision and Kanban lane establish work progress independently of ownership. Preserve one active project per repository across aliases. Preserve earlier records, classify unresolved legacy records against their original parent, and report the first active attempt and other unresolved receipts ahead of later terminal history.

Read the exact launch record and `watch` outcome on the authorized node. Current durable parent state takes precedence over a historical result. A failed read or missing receipt preserves the claim and its correlation title. The selected placement and common state document define the guarantee. A node with an independent brain or an older caller does not participate in its compare-and-swap.

Use the installed Mesh runtime to warm cold identity before checking placement. Its synchronous getter also supports pre-readiness owners. Reconciliation without a saved campaign responds with the Automations scheduler's structured `idle` outcome before consulting registry, placement or acquiring the pass.

A scoped pass checks reserved parents in the canonical repositories selected by its current or saved scope, including sibling projects. An unscoped pass checks all reserved parents. The owner reads a bounded group of independent receipts concurrently and commits observed changes together before selecting work. When a pass is interrupted, the next pass takes over the ledger with every persisted claim intact.

## Terminal pre-admission cancellation follow-up — 2026-12-06

Receipt inspection validates that watch returned the exact orchestration ID before interpreting state. An admitted orchestration parent remains authoritative through the existing parent outcome mapping. Without a parent, a terminal cancellation is authoritative only when the watched job is finished, the watch state is `cancelled`, and its result marks `cancelled: true`; this handles cancellations before host admission creates a parent. Evaluate this before consulting historical exact-job output, whose hold/error fields can describe an earlier state. A live/queued hold remains waiting. This transition releases the existing claim through ordinary reconciliation only; it does not reset the ledger or start the cancelled receipt again.


## Capacity verification follow-up — 2026-12-04

Resolve the project through existing portfolio discovery. Verify local Mesh identity against the explicit sanctioned node and delegate to the owning Code Quality plugin. Preserve Code Quality's gate definitions, lock, and receipts. The operation does not create orchestration state.
