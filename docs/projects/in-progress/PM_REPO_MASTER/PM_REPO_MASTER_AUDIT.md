# PM_REPO_MASTER — Audit

**Audit Status**: Complete

## Requests

Greg, 2026-12-04, in order: "THERE CAN BE MANY PROJECTS PER REPO", "IS IT ABLE TO BALANCE DIFFERENT PROJECTS?", "IT SHOULD BE ABLE TO WORK ON ALL PROJECTS AT ONCE", "IT NEEDS TO ANALYZE HOW THEY INTERTWINE AND SENSIBLY WORK THEM ALL TO COMPLETION", "ONE MASTER PROJECT PER REPO" and "SHOULD IT ANALYZE ALL OPEN PROJECTS, COMBINE THEM THEN ARCHIVE THE OLD PROJECTS". He approved building the consolidate-then-archive flow.

## Findings

- Discovery (`portfolio.mjs`) reads every project in the `in-progress`, `planned`, `backlog`, `blocked` and `completed` lanes and ignores `archived`. Many projects per repository are tracked.
- `eligibleProjects()` holds a repository while any of its projects has an active claim, so at most one project per repository runs. Each project in a repository is worked in isolation: no step analyzes how sibling projects intertwine.
- `runPortfolio()` dispatches one project per pass and picks the first eligible project in registry order, in-progress first. It does no balancing.
- On 2026-12-04 at 20:07 UTC, 55 repositories held 135 open projects. 29 repositories have one open project. 26 have two or more, led by ultrachat-ai-powered (18), festech.live (16) and iiiii-holdco (13).
- On the same date, 181 unresolved parents held 103 projects. 36 were cancelled through Metaharness. The other 145 parent jobs have ended in Metaharness, yet their orchestration records still report `waiting`, so Project Manager keeps them as active claims.
- Total Recall's own TOTAL_RECALL_LAUNCH_PLAN already uses one master project per repository and maps every earlier open entry once.

## Superseded

- The earlier draft of this project (PM_ALL_AT_ONCE: parallel projects within one repository) is replaced by one master project per repository.
