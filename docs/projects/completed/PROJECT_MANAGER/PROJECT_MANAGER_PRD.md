# Project Manager maintenance requirements

- Preserve valid dependency pin and lockfile changes on the operator's private Git remote.
- Retain local generated state and keep it outside Git.
- Record gate counts and installed version in the tracker. Publication requires a release-ready plugin version.

## Project Manager

- Discover project documentation in every enabled registered repository. Report inaccessible checkouts, incomplete plans, blocked work, and scoped backlog items explicitly.
- Run Metaharness until all applicable projects have verified completion. Re-read the docs after each run, continue partial work, and keep processing other projects when one is blocked.
- Preserve job identities and execution evidence across restarts. Never interpret an acknowledged request or a successful agent exit as evidence that a project shipped.
- Provide live progress, open work, job IDs, blockers, and a dry-run preview. Honor existing project scope and approval requirements.

## December 4 incident requirements

- Use the same selected coordinator for foreground execution, background campaigns and daemon reconciliation. At most one unresolved submission may own a canonical project, including across registry aliases, Kanban moves and tracker revisions.
- Preserve the SSSS ledger, campaign, blockers and uncertain dispatch titles. Reconcile all outstanding original parent IDs before considering a replacement. Quota recovery, review, stalled or unreadable receipts, and a missing acknowledgement hold the claim. An authoritative terminal outcome releases it.
- Preserve one active project per repository so shared release work stays serialized. Let projects in other repositories advance while a claim is held. Keep status and plan read-only, and prevent a retry or campaign stop from discarding an unresolved claim.
- Verify the selected node from a cold CLI process with the installed Mesh owner's readiness contract. An unscheduled reconciliation without a campaign stays idle without changing state.
- A scoped pass only refreshes parent receipts in the selected canonical repositories, including sibling projects that hold the repository. An unscoped pass covers the whole ledger.


## Capacity verification follow-up — 2026-12-04

Provide an explicit Project Manager operation that runs the configured fast tier for an exact registered project on a selected current Mesh node and returns the Code Quality receipt and verdict.

## Terminal pre-admission cancellation follow-up — 2026-12-06

- When an exact background orchestration receipt has a confirmed terminal cancellation in Metaharness watch, Project Manager releases its assignment even when no orchestration parent was admitted.
- A cancellation is confirmed only by the exact watched orchestration ID, a finished job, cancelled terminal state, and a cancellation result. Historical capacity text must not override that terminal outcome.
- A live or queued capacity hold remains waiting and retains the repository assignment.
- Reconciliation must not reset portfolio state, retry, or restart a cancelled receipt.
- Verify the subsequent scoped one-shot run against a changed project revision with Metaharness start mocked, proving the newly eligible revision is selectable without submitting a job.

## Docs-first assignments — 2026-12-04

Every assignment runs three ordered phases: analyze the owning code and the project docs, improve the docs and land them, then work. A worker must not skip, merge or reorder them, and stops with a blocker if analysis or the docs update cannot finish. See `docs/projects/completed/PM_DOCS_FIRST`.

## One master project per repository — 2026-12-04

When a repository holds two or more open projects, Project Manager sends one documentation-only consolidation job. The job analyzes the code and every open project, writes one `<REPO>_MASTER` five-document project that maps every open task exactly once, and archives the originals to `docs/projects/archived/` with a pointer. Every eligible repository is dispatched in the same pass. See `docs/projects/completed/PM_REPO_MASTER`.
