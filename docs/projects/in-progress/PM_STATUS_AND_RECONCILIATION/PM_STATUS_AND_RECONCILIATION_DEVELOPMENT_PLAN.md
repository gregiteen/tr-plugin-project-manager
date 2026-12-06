# Project Manager status and reconciliation plan

1. Add typed display reasons and preserve eligibility semantics. Expose them through the CLI and Home.
2. Separate background receipt reconciliation from dispatch admission and check the execution dependency before claiming work.
3. Verify paused and disabled states, unchanged campaign scoping, and the live linked plugin on the Mac mini.

## PM-TR-01 — Cancelled capacity-held consolidation

1. Add a read-only coordinator pass that clones selected ledger attempts and overlays exact receipt observations in memory; prevent ledger mutation and campaign dispatch in this mode.
2. Route `status` through the in-memory refresh, retaining existing unavailable and nonterminal hold behavior; keep durable receipt settlement in `reconcile`.
3. Add a native CLI regression with a stale waiting consolidation ledger row and an exact terminal cancelled capacity receipt (`canRetry: false`). Assert cancellation replaces stale retry wording and no orchestration starts.
4. Run the focused CLI admission test on the sanctioned node and record the actual output and exit status.
5. Keep the manifest's status command read effect and document the non-persisted receipt refresh in the owner skill; verify the manifest against the host validator.
