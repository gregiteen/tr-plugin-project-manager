# Project Manager status and reconciliation requirements

- Report project status and the latest job state separately in the Home and CLI. Distinguish missing evidence, missing scope, explicit holds, canceled jobs, and invalid project documents. Keep routing and existing machine-readable totals compatible.
- On the existing selected node, reconcile outstanding job receipts when dispatch is paused. An unarmed scheduler may read existing job receipts and update their ledger rows. New jobs require an armed campaign or an explicit foreground run.
- Show Metaharness activation and prevent new claims where it is disabled or unavailable. Preserve unresolved job IDs, legacy claims, explicit cancellations, repository exclusivity, and scoped campaign behavior.
- Verify that a normally completed project can still show a waiting historical job and that old incomplete evidence never turns into a completion claim.
