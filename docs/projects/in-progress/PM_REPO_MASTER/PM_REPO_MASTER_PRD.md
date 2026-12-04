# PM_REPO_MASTER — Requirements

1. Each repository has one open master project. When a repository holds two or more open projects (any lane except `completed`) and at least one is ready, Project Manager sends one consolidation job for that repository instead of a project job.
2. The consolidation job changes documentation only. It must:
   1. Analyze the owning code and every open project's documents, including how the projects intertwine (shared code, ordering, conflicts, duplicates and work already done in the code).
   2. Write one master five-document project in `docs/projects/in-progress/<REPO>_MASTER/`, or extend an existing open `*_MASTER` project. The AUDIT carries a disposition ledger that maps every open task of every source project exactly once: merged into a named master task, verified done with code evidence, or obsolete with a reason. The plan orders the work sensibly. Holds, approval gates and blocked items stay in force as blocked master tasks. Work needed from other repositories is listed as dependencies.
   3. Move every source project folder to `docs/projects/archived/<name>/` and add an `ARCHIVED.md` pointer to the master. Nothing is deleted.
   4. Land the documentation change through the repository's approved path and report the master path, mapping counts, archived folders and commit.
3. A repository with one open project is worked directly with the docs-first phases (PM_DOCS_FIRST).
4. One active job per repository remains. Every eligible repository is dispatched in the same pass, so all repositories run at once.
5. Completed projects are out of scope for consolidation.
