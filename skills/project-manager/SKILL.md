---
name: project-manager
description: "Coordinate Metaharness to complete documented projects across registered repositories."
version: 0.2.0
repo_scoped: false
---

# Project Manager

Read registered checkouts and follow the five-document project-management workflow. Use Project Manager to advance scoped work and Metaharness to execute it. Keep completed, archived, and explicitly deferred work closed unless the operator reopens it.

```bash
total-recall project-manager status --json
total-recall project-manager plan --repo <registered-repo> --json
total-recall project-manager verify --repo <registered-repo> --project <project-folder>
total-recall project-manager run --execute
```

Use `--repo` and `--project` to narrow scope. `verify` inspects the existing Metaharness job for one selected project and records a native SSSS receipt; it never dispatches work. Receipts become stale when repository files or project requirements change. Missing, malformed, unreadable, or stale receipts keep completed work unverified. The tracker Action Log may be appended without invalidating a receipt. Use `--once` to advance one pass and return. A later run reconciles existing job IDs before starting more work. Metaharness owns harness choice, review, recovery and landing. The coordinator requires checked tracker tasks, audit and verification evidence, and the completed folder before reporting verified completion.

After placing the Project Manager task on the selected Total Recall daemon node, add `--background` to arm continued reconciliation there. The campaign and its repository roots must exist on that node. Use `stop` to disarm future dispatch and Metaharness itself to cancel a particular job. Use `--retry-blocked` after a recorded failure has been addressed.
