# Project Manager maintenance requirements

- Preserve valid dependency pin and lockfile changes on the operator's private Git remote.
- Retain local generated state and keep it outside Git.
- Record gate counts and installed version in the tracker. Publication requires a release-ready plugin version.

## Project Manager

- Discover project documentation in every enabled registered repository. Report inaccessible checkouts, incomplete plans, blocked work, and scoped backlog items explicitly.
- Run Metaharness until all applicable projects have verified completion. Re-read the docs after each run, continue partial work, and keep processing other projects when one is blocked.
- Preserve job identities and execution evidence across restarts. Never interpret an acknowledged request or a successful agent exit as evidence that a project shipped.
- Provide live progress, open work, job IDs, blockers, and a dry-run preview. Honor existing project scope and approval requirements.

## Durable Repository Verification Gate

- Verify a selected repository's current checkout and code state against that repository's five-document project suite, using the existing `metaharness.mjs` client for job evidence.
- Persist a structured verification receipt through the native SSSS `PluginStateStore`, tied to repository identity, project-suite revision, code/checkout fingerprint, terminal job identity and state, verification time, and verifier version.
- Fail closed when a receipt is absent, malformed, incomplete, belongs to a different repository or project suite, or no longer matches the current checkout or code.
- Record final state for every terminal job, including success and failure, before releasing the coordinator's ownership. Preserve enough evidence to recover after restart without duplicate dispatch.
- Keep this capability scoped to the selected repository and project. Do not run portfolio work or bypass operator holds, and do not pin a harness or model.
- Preserve the current release holds: no push, publication, deployment, or Chat-authored commit. Metaharness owns any job-branch commit.

Acceptance requires fresh matching receipts to validate; missing, invalid, stale, partial, or mismatched receipts to fail closed; terminal success and failure to persist; and restart recovery to reconcile persisted state with Metaharness evidence without duplicate work.

The verification evidence reader must accept the owner's four-column tracker Action Log format as well as existing five-column tables.
