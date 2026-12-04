# Project Manager maintenance requirements

- Preserve valid dependency pin and lockfile changes on the operator's private Git remote.
- Retain local generated state and keep it outside Git.
- Record gate counts and installed version in the tracker. Publication requires a release-ready plugin version.

## Project Manager

- Discover project documentation in every enabled registered repository. Report inaccessible checkouts, incomplete plans, blocked work, and scoped backlog items explicitly.
- Run Metaharness until all applicable projects have verified completion. Re-read the docs after each run, continue partial work, and keep processing other projects when one is blocked.
- Preserve job identities and execution evidence across restarts. Never interpret an acknowledged request or a successful agent exit as evidence that a project shipped.
- Provide live progress, open work, job IDs, blockers, and a dry-run preview. Honor existing project scope and approval requirements.
