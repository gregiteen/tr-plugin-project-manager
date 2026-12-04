# PM_DOCS_FIRST — Requirements

1. Every Project Manager assignment runs three ordered phases. A worker must not skip, merge or reorder them.
   1. **Analyze.** Read the owning source code that the project touches (entry points, modules, tests, configuration) and every project document. Record where docs and code disagree, missing or stale requirements, unverified claims and gaps in the AUDIT. Change no source code in this phase.
   2. **Improve the docs.** Update AUDIT, PRD, ARCHITECTURE, DEVELOPMENT_PLAN and PROJECT_TRACKER so they match the code and the scoped work. Record the change in the tracker Action Log. Land the documentation change before any source change.
   3. **Work.** Implement only against the improved plan, verify, and update the tracker.
2. If Analyze or Improve cannot finish, the worker stops and reports the blocker. It does not start Work.
3. The result reports evidence for each phase, including the documentation commit.
4. A test proves the three phases appear in order in the brief and that Work is gated on the earlier phases.
