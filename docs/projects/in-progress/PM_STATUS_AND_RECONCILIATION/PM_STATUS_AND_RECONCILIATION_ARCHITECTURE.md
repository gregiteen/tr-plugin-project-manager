# Project Manager status and reconciliation architecture

Portfolio discovery identifies the reason that a document suite cannot advance. The coordinator projects display statuses and totals alongside the existing eligibility states and the original parent receipt. Home consumes that projection and shows dispatch and dependency status above the project list.

The existing scheduled invocation uses the same native SSSS portfolio ledger and selected-node admission. A stopped campaign allows receipt reconciliation only. A configured campaign keeps its original scope. Metaharness activation comes from the host execution policy. The coordinator checks activation before receipt calls or new claims and preserves all unresolved receipts while the dependency is off.

## PM-TR-01 — Status refresh boundary

Status reads the ledger snapshot, clones the selected attempts in memory, and applies one pass of exact Metaharness receipt observations to that view before rendering. It does not acquire the serialized mutation owner or persist changes. It never enters campaign admission or the dispatch loop, even when a campaign is armed. Metaharness disabled/unavailable behavior stays explicit and cannot manufacture a terminal state. Exact terminal cancellation is authoritative over the cached waiting state and historical hold text; a read failure remains waiting with a current read-error reason. The write-effect `reconcile` command persists observed state.

The plugin manifest keeps `status` with effect `read`, as required by the host's status-command contract. The Project Manager skill explains that status refreshes its view without persistence or dispatch and reports cached state when Metaharness cannot read receipts.
