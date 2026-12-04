# PM_REPO_MASTER — Architecture

- `coordinator.mjs` adds `consolidationBrief(repository, projects)` and an `openProjects(repository)` helper.
- `runPortfolio()` walks every eligible project, takes at most one per repository per pass, and chooses the consolidation brief when that repository has two or more open projects. The attempt records `kind: 'consolidate'`. Its claim is the anchor project (in-progress first), so the existing repository hold, receipt reconciliation and three-strike blocker rules apply unchanged.
- After the consolidation lands, the next discovery finds one open project (the master), and the normal docs-first brief drives the work.
- Metaharness keeps admission, capacity and landing. Project Manager adds no throttle.
