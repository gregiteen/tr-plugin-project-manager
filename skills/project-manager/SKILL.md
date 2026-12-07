---
name: project-manager
description: "Coordinate Metaharness to complete documented projects across registered repositories."
version: 0.2.1
repo_scoped: false
---

# Project Manager

Read registered checkouts and follow the five-document project-management workflow. Use Project Manager to advance scoped work and Metaharness to execute it. Keep completed, archived, and explicitly deferred work closed unless the operator reopens it.

```bash
total-recall project-manager status --json
total-recall project-manager plan --repo <registered-repo> --json
total-recall project-manager verify --repo <registered-repo> --project <name> --node <sanctioned-node> --json
total-recall project-manager run --execute
```

Use `verify` for focused gates on work already assigned directly. Run it on the sanctioned node and join each invocation before starting the next. It returns the Code Quality receipt for the configured fast tier.

Use `--repo`, `--repos` (comma-separated or `*` patterns such as `tr-plugin-*`), `--exclude-repos` (such as `ultrachat-ai-powered`), and `--project` to scope dispatch. A single-repo `--background` run preserves any broader active campaign unless `--replace-campaign` is passed. Reconciliation always checks existing active jobs across all registered repositories even when dispatch is scoped. Non-retryable waiting receipts (`canRetry: false`) and terminal authentication or fatal failures settle immediately as `operator-blocked` instead of holding a repository lock indefinitely. Use `--once` to advance one pass and return. A later run reconciles existing job IDs before starting more work. Metaharness owns harness choice, review, recovery and landing. The coordinator requires checked tracker tasks, audit and verification evidence, and the completed folder before reporting verified completion.

Place the Project Manager task on one Total Recall daemon node before executing work. Run execution commands there so they share the same SSSS ledger. Add `--background` to arm automatic dispatch. Without a campaign, the scheduler only refreshes existing receipts. Use `stop` to disarm future dispatch and Metaharness itself to cancel a particular job. Use `--retry-blocked` after a recorded failure has been addressed. Quota, review and unresolved launch receipts keep ownership of the project and reserve its repository. A disabled Metaharness leaves claims intact and pauses receipt reads until the next enabled pass. Follow the original parent through `total-recall meta-harness watch <job-id> --json`.

Use `statusCounts` and project `status` for the visible status, or `job` for the last recorded execution state. A project can require verification or be complete independently of its last job. The `execution` field reports whether host policy permits Metaharness to run.
