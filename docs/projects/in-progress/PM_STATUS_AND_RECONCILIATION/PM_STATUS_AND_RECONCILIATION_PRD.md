# Project Manager status and reconciliation requirements

- Report project status and the latest job state separately in the Home and CLI. Distinguish missing evidence, missing scope, explicit holds, canceled jobs, and invalid project documents. Keep routing and existing machine-readable totals compatible.
- On the existing selected node, reconcile outstanding job receipts when dispatch is paused. An unarmed scheduler may read existing job receipts and update their ledger rows. New jobs require an armed campaign or an explicit foreground run.
- Show Metaharness activation and prevent new claims where it is disabled or unavailable. Preserve unresolved job IDs, legacy claims, explicit cancellations, repository exclusivity, and scoped campaign behavior.
- Verify that a normally completed project can still show a waiting historical job and that old incomplete evidence never turns into a completion claim.

## PM-TR-01 — Terminal receipt freshness

- Every Project Manager status read refreshes existing exact Metaharness receipts for its selected scope before returning status.
- A terminal cancelled job with a cancelled host-admission row and `canRetry: false` is settled and displayed as cancelled; stale capacity-hold retry text must not be shown as a current automatic retry promise.
- Status projects observed receipt states into its response without mutating the ledger or dispatching work. `reconcile` remains responsible for persisted ledger updates. Nonterminal retryable holds remain waiting; receipt read failures remain visibly unresolved rather than being guessed terminal.
- Include a cancelled capacity-held consolidation job in focused regression coverage, and confirm no new orchestration starts.
- Keep `status` as a read effect, as required by the plugin status-command contract; retain structured JSON output.
