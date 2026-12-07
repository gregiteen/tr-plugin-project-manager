# Project Manager Campaign Scoping and Dead-End Receipt Architecture

Derived from `PM_CAMPAIGN_SCOPING_AND_FOLLOWUP_PRD.md`.

## Module Boundaries

1. **`portfolio.mjs` — Repository discovery and pattern matching:**
   - Export `matchRepoPattern(pattern, registration)` supporting exact repository name, exact repository path, and `*` glob matching against repository name and path basename.
   - Extend `discoverPortfolio(registrations, { repo, repos, excludeRepos, project } = {})` to filter registrations by allowlist (`repo` + `repos`) and exclusion list (`excludeRepos`) while keeping existing single-`repo` and `project` behavior and error messages intact.
2. **`coordinator.mjs` — Campaign merge, cross-repo reconciliation, and operator-blocked settlement:**
   - Export `mergeCampaign(existing, incoming, { replace = false } = {})` so narrow single-repo or single-project background runs never shrink or clobber a broader active campaign.
   - In `runPortfolio`, validate `discover(selected)` first, then discover the full portfolio (`discover()`) when `selected` is scoped so `reconcileAttempts` reconciles all active `state.jobs` against full-portfolio targets while dispatch (`eligibleProjects`) stays scoped to `selected`.
   - Before auto-clearing `state.campaign = null`, verify completeness against `state.campaign.scope` rather than a narrower one-off `selected` scope.
   - Add `'operator-blocked': 'Blocked (operator)'` to `statusLabels`.
   - In `recordObservation`, settle `observed.state === 'blocked'` immediately (`settledAt` set) and record a blocker with `code: observed.code ?? 'operator-blocked'` and the exact failure reason.
3. **`metaharness.mjs` — Dead-end and stalled receipt classification:**
   - Detect `canRetry === false` on `parent`, `progress.status`, or `progress.status.result`.
   - Detect terminal authentication/fatal failures via `failureKind` (`auth`, `fatal`, `permission`, `config`, `invalid`) or terminal auth/fatal error patterns while preserving transient quota/capacity holds as `waiting`.
   - Return `{ state: 'blocked', code: 'operator-blocked', reason }` for non-retryable dead-ends and terminal auth/fatal failures.
   - Return `{ state: 'failed', reason }` for retryable `stalled` jobs so the coordinator actively retries instead of parking them in `waiting`.
4. **`cli.mjs`, `plugin.json`, `README.md`, `skills/project-manager/SKILL.md`:**
   - Expose `--repos`, `--exclude-repos`, and `--replace-campaign` in CLI parsing, manifest subcommand args, and documentation.
   - Pass `replaceCampaign` into `runPortfolio`.
