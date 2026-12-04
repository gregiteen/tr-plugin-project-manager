# PM_DOCS_FIRST — Audit

**Audit Status**: Complete

## Request

Greg, 2026-12-04: "THE PROJECT MANAGER NEEDS TO ANALYZE THE CODE AND DOCS FIRST THEN IMPROVE THE DOCS THEN BEGIN WORKING DO NOT SKIP THIS STEP."

## Findings

- `projectBrief()` in `coordinator.mjs` lists the five project documents, names the first open task and then says "Complete the documented work you can verify". It never asks the worker to read the owning source code, to compare docs against code, or to correct the docs before implementation.
- The brief is the only instruction Project Manager sends to the Metaharness orchestrator (`metaharness.mjs` `start()`), so no other layer adds an analysis or documentation phase.
- Portfolio status on 2026-12-04 19:45 UTC: 358 projects in 80 repositories. 203 are blocked because completed docs lack verification evidence, and 22 have docs with no scoped work. Both show docs that drifted from reality. A docs-first phase addresses that class of failure on every future run.
- No test asserts the brief's content or ordering.

## Separate finding (owner: tr-plugin-meta-harness)

- 49 orchestrate parents are waiting with "The configured Decision selection request failed" (`profile_unavailable` 28, `auth_unavailable` 19, `auth_audit_busy` 2). Their failures date from the night of 2026-12-04. `total-recall decision test` passed live at 19:47 UTC, so Decision works now. The parents carry `canRetry:false`. Recovery belongs in Metaharness and is tracked there, not in this project.
