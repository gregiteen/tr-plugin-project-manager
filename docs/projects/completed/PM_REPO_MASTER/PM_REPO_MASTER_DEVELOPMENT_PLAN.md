# PM_REPO_MASTER — Development Plan

1. Restore the repository hold in `eligibleProjects()` and dispatch every eligible repository per pass.
2. Add `openProjects()` and `consolidationBrief()`, and choose the consolidation brief for repositories with two or more open projects.
3. Tests: consolidation brief content and order; one consolidation start for a multi-project repository; a direct start for a single-project repository in the same pass; the master is worked with the normal brief after consolidation; update tests that assumed one dispatch per pass.
4. Update the PROJECT_MANAGER PRD and README.
5. Run plugin tests on the Mac mini, then commit.
6. Release claims whose Metaharness parents have ended, then start the campaign.
