# Project Manager Campaign Scoping and Dead-End Receipt PRD

Derived from `PM_CAMPAIGN_SCOPING_AND_FOLLOWUP_AUDIT.md` (Findings F1–F4).

## Requirements

1. **Multi-repo allowlist and inactive-repo exclusion (F1):**
   - Support `--repos` (comma-separated or repeated repository names, paths, or `*` wildcard patterns such as `tr-plugin-*`) and `--exclude-repos` (comma-separated or repeated repository names, paths, or wildcard patterns such as `ultrachat-ai-powered`) in `status`, `plan`, and `run`.
   - Persist `repos` and `excludeRepos` in `state.campaign.scope` so scheduled `reconcile` runs advance only the curated active repositories without touching excluded or inactive repositories.
2. **Non-shrinking campaign preservation (F2):**
   - Running a single-repo or single-project `--execute --background` command must never silently clobber or shrink a broader active campaign.
   - When an active campaign is unscoped or uses `excludeRepos`, preserve it intact. When an active campaign uses a multi-repo allowlist (`repos`) or another single repo, merge the newly requested repository into the allowlist without dropping existing repositories or narrowing to a single `project`.
   - Provide `--replace-campaign` for explicit operator narrowing/replacement.
   - Never clear a broader `state.campaign` solely because a narrower single-repo pass reported `complete: true`.
3. **Full-portfolio active-job reconciliation (F3):**
   - Always reconcile all active Metaharness jobs across all enabled registered repositories during `run --execute` and `reconcile`, even when new dispatch is scoped to a subset of repositories.
4. **Dead-end waiting receipt detection and active follow-up (F4):**
   - Detect non-retryable waiting parents (`canRetry === false` on parent orchestration or status/result) and terminal authentication or fatal failures (`failureKind` in `auth`/`fatal`/`permission`/`config`/`invalid`, or terminal auth/fatal error messages distinct from transient quota holds).
   - Settle non-retryable dead-end attempts immediately instead of holding the repository lock silently forever, and record an explicit `operator-blocked` blocker with the exact reason so CLI status and Home surface it clearly.
   - Treat retryable `stalled` jobs as failed attempts so Project Manager settles and actively re-dispatches them instead of parking them indefinitely in `waiting`.
5. **No hardcoded harnesses or models:**
   - Metaharness remains the sole owner of harness and model selection.
