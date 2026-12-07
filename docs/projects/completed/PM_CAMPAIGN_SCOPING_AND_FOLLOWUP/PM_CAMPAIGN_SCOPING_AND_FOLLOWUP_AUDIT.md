# Project Manager Campaign Scoping and Dead-End Receipt Audit

**Audit Status:** Complete

## Baseline

- Repository: `tr-plugin-project-manager` (v0.2.1)
- Test baseline on `Gregorys-Mac-mini.local`: `npm test` (`node --test test/*.test.mjs`) passed 23/23 tests in 23.6s.
- Inspected source files: `coordinator.mjs`, `metaharness.mjs`, `portfolio.mjs`, `cli.mjs`, `plugin.json`, `ui/home.js`, `README.md`, `skills/project-manager/SKILL.md`, and `test/*.test.mjs`.

## Findings

| ID | Location | Finding | Impact |
| --- | --- | --- | --- |
| F1 | `coordinator.mjs:266-280`, `portfolio.mjs:126-133`, `cli.mjs:13-21,77-103` | `state.campaign` only supports a single `{ repo, project }` or unscoped `{}` scope. There is no multi-repo allowlist (`--repos`), wildcard matching (such as `tr-plugin-*`), or inactive-repo exclusion (`--exclude-repos`, such as `ultrachat-ai-powered`). | Operators cannot run continuous portfolio reconciliation on a curated set of active repositories without touching inactive repositories. |
| F2 | `coordinator.mjs:277-280,321-323` | Running `project-manager run --repo X --project Y --execute --background` unconditionally overwrites `state.campaign = campaign`, shrinking or clobbering a broader active portfolio campaign. Furthermore, `current.complete` on a narrower single-repo run can clear `state.campaign = null`. | A targeted single-repo run silently stops the minute-by-minute reconcile task from advancing all other repositories. |
| F3 | `coordinator.mjs:127-133,275-288` | `attemptsInScope` filters `state.jobs.filter(active)` to only the repositories selected for dispatch (`selected`). | When dispatch is scoped to one repository or a subset of repositories, existing active Metaharness jobs in other repositories stop being reconciled. |
| F4 | `metaharness.mjs:18-25,75-81`, `coordinator.mjs:206-221` | `parentOutcome` returns `{ state: 'waiting' }` for any parent with `status === 'waiting'`, even when `canRetry === false` (for example `gro-crm/GRO_LAUNCH` job `mxcjwtgs-7ac6ded2`) or when the parent/status hits a terminal authentication or fatal error. Similarly, stalled jobs remain parked in `waiting`. | Dead-end non-retryable jobs never settle, hold their repository lock indefinitely, and never surface an explicit operator-blocked status. |

## Scope Boundary

This project covers `tr-plugin-project-manager` only: portfolio discovery scoping, campaign persistence and non-shrinking merge semantics, cross-repo active-job reconciliation, dead-end Metaharness receipt detection, operator-blocked surfacing, documentation, and tests. Git lifecycle, local checkout syncing, and closeout release/publish/deploy automation in `tr-plugin-meta-harness` and other repositories remain outside this repository's ownership.
