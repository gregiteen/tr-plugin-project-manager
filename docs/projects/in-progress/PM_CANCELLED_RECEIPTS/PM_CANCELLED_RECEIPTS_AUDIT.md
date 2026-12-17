# PM_CANCELLED_RECEIPTS — Audit

> **Project Prefix**: `PM_CANCELLED_RECEIPTS`
> **Kanban State**: In progress
> **Author**: Codex
> **Date**: 2026-12-08

> **Audit Status**: Complete
> **Audited commit**: `2081ea6b8927bb1318efb0fc221cf51ebb88287e`

The existing exact-parent test passed on the Mac mini. Live Metaharness watch returned `status.state=cancelled` with a matching terminal result for `mxb53uze-bef0df8b` and `mxb53hdt-7b77b900`. Both durable queue rows were also cancelled with retry disabled. Project Manager reconciliation still reported them as waiting and made no new OpenWiki submission. In `metaharness.mjs`, the cancelled watch result is skipped if the watch response omits `orchestration`. The reader falls through to the immutable attempt result, which can still represent the original capacity hold. This is a read-side reconciliation defect. The release scope is Project Manager's receipt reader, its tests and these documents.


## Repository selector audit — 2026-12-16

Live `status --repo festech` fails while `status --repo festech.live` succeeds. `portfolio.mjs::discoverPortfolio` filters by literal registered name or path before canonicalizing the checkout. `cli.mjs` forwards the raw selector. The existing host brain resolver supports exact case-insensitive names, not short domain aliases. No second FESTECH registration is required.

## Plugin creator lifecycle
Creator gap: Core plugin creation lacks a Project Manager provisioning hook and creates no five-document suite. Existing owner projects must never be duplicated or overwritten.

## Legacy verification boundary

Git commit f118bb0b5840a7556bc2312ada2903f53006f68c introduced the portfolio verification predicate on 2026-12-04T02:06:39Z. Historical completed suites lacking that evidence must not dominate present work. Archive only clean, committed completed-suite revisions last changed before that boundary, with no unresolved claim or closure. Preserve source docs and original evidence gaps.

## Fleet awareness audit — 2026-12-17

Live portfolio scan: 93 registered repositories, 267 projects, 144 verification gaps (including historical projects). Scheduled reconcile is six-hourly and returns idle when Metaharness is disabled. Git telemetry counts unmerged paths as ordinary modifications and defaults to clean on a failed status read. Direct tracker log writes have an unprotected read-modify-write window. Do not reopen historical projects or automatically resolve ambiguous source conflicts.

## Creator implementation evidence
Project Manager owns the five-document provision hook. Three focused tests passed after atomic staging refinement, existing complete suites preserved, incomplete/symlink paths refused. Earlier full gate 3/3 passed receipt 499eaa9c-11cb-40c2-9b2e-b9279d4923ed before atomic staging change; repeat gate initially blocked by active Plugin Manager machine-wide lock.

## December 17 continuation evidence
Live portfolio confirmed 93 repositories, 267 projects, 76 historical archives and 68 verification gaps. Two telemetry fixtures reproduced the unavailable-status and unmerged-path defects; the repaired telemetry distinguishes unavailable, clean, dirty and conflicted. Tracker writes now use SSSS FileSystemVfs version checks. The existing machine-wide Code Quality lock prevented a fresh full gate; do not steal it. Local source remains uncommitted and mesh delivery unverified.

## Passive monitoring follow-up
Existing reconcile exits idle when execution is disabled. The five-node mesh inventory has two nodes without recorded access. A node-local scan cannot establish mesh coverage; a separate observation command must run without contacting worker admission, and scheduled placement and delivery need separate live evidence.

## Creator owner version and upgrade acceptance
Owner runtime versions advanced: Project Manager 0.2.7 and Plugin Manager 0.1.1. Owner suites 62/62 and 27/29 (2 optional skips); required-plugin suite 15/15, including restoration of both prior owner versions and missing runtime files without project-local duplicates. Package compatibility 16/16.


2026-12-17 — Core release receipt f25e1e5d-15a7-4ef7-b586-34cbb528dca7 found four private-workspace literals in shipped Project Manager code/skill. Preserve the existing operator prohibition but move the value to the owner SSSS portfolio ledger, not public package bytes. No work on the excluded repository.


Workspace policy follow-up: owner npm test completed 62/62, zero skips/failures. Read-only source search of coordinator, CLI, skill and tests found no private workspace literal. Actual existing hold readback via idempotent owner CLI succeeded. Skill Manager export returned SOURCE_NOT_REGISTERED in both scopes, so corrected the owner canonical SKILL.md directly. Cloud coordination ledger enrollment has not been verified; MetaHarness stays held.
