# PM_CANCELLED_RECEIPTS — Audit

## PM-CQ-RECEIPT-01

Current verify joins a new local fast run; it cannot consume exact committed Cloudroom release evidence. A fast result is not release qualification.

## Cross-owner AI control integration — 2026-12-17 (IC-v2)

**Proposed interfaces:** IC-02/08/09. Shared research design: `tr-plugin-ai-safety:research/ai-control-integration-20261217.md` (SHA-256 `f4eb1188083a6fad1fa4992cba21f0324352a68176a0368a95728a4e4e49bf98`).

Cancellation identity, holds and partial fleet observations are scoped; project state alone is not control assurance.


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

## Cursor replay live evidence

2026-12-17T10:45Z: initial 93-repository/267-project baseline read at sequence 0, real Project Manager Action Log mutation, second scan, and replay at sequence 1 confirmed the owning PM_CANCELLED_RECEIPTS document digest changed. Twelve focused tests passed, including retention, explicit resync, unknown-vs-recovered conflict evidence, and atomic version conflict refusal. No peer installation or cloud scheduling changed.

## Scoped task attention audit

Core now has a native local attention extension that reads owner facts at fresh CLI context and does not change rule receipts. Current Project Manager replay is node-local; no authorized remote Semantic Mesh subscription exists. The provider must only expose the exact enabled registered checkout, refuse ambiguous/held/unregistered scopes, and label old or unavailable observations. Exclude historical archives and raw Action Log prose from capsule summaries.

## Cursor replay audit

Observation currently retains only the latest nonempty delta; successive changes can be missed by a sleeping consumer. Native PluginStateStore supports atomic version-checked SSSS state writes; host-events is process-local and has no project topic. Do not create a second event authority or claim semantic delivery. Extend the existing projection with a bounded compact replay window, per-node epoch and cursor, atomic with snapshot commit; expired or foreign cursors require rebaseline. Cloud still reports unknown Project Manager command; local owner main is ahead and modified.

## Fleet coverage verification — 2026-12-17T10:37Z

Live fleet observation persisted one observed node (93 repositories, 267 projects), two peers with missing Project Manager, one offline peer and one with no execution access. The alias without a mesh ID was reported separately. Zero issues on observed data does not establish zero issues fleet-wide. All 66 owner tests passed; first full gate c1c3ca3c-b537-4e9d-a4b6-92809e634188 passed 3/3. Latest transport error refinement verified by live receipt; fresh full gate initially held by an unrelated live machine-wide lock. Cloud Automations explicitly inactive, cloud daemon memory-only. No automatic scheduling or publication claimed.

## Fleet coverage continuation

2026-12-17T10:31Z live observation: Mac mini 93 repositories and 267 projects, 20 changed rows, no unavailable Git status or unmerged primary checkout. Cloud and MacBook CLI report Unknown command: project-manager. The observation task has no selected node; cloud daemon reports memory-only. Source owner main is ahead of origin by two commits. Current observation replaces its last delta on a quiet pass. No release, scheduling, or fleet-wide success may be inferred from the local baseline.

## Passive monitoring follow-up
Existing reconcile exits idle when execution is disabled. The five-node mesh inventory has two nodes without recorded access. A node-local scan cannot establish mesh coverage; a separate observation command must run without contacting worker admission, and scheduled placement and delivery need separate live evidence.

## Creator owner version and upgrade acceptance
Owner runtime versions advanced: Project Manager 0.2.7 and Plugin Manager 0.1.1. Owner suites 62/62 and 27/29 (2 optional skips); required-plugin suite 15/15, including restoration of both prior owner versions and missing runtime files without project-local duplicates. Package compatibility 16/16.


2026-12-17 — Core release receipt f25e1e5d-15a7-4ef7-b586-34cbb528dca7 found four private-workspace literals in shipped Project Manager code/skill. Preserve the existing operator prohibition but move the value to the owner SSSS portfolio ledger, not public package bytes. No work on the excluded repository.


Workspace policy follow-up: owner npm test completed 62/62, zero skips/failures. Read-only source search of coordinator, CLI, skill and tests found no private workspace literal. Actual existing hold readback via idempotent owner CLI succeeded. Skill Manager export returned SOURCE_NOT_REGISTERED in both scopes, so corrected the owner canonical SKILL.md directly. Cloud coordination ledger enrollment has not been verified; MetaHarness stays held.

## Operator retirement of historical unverified records — 2026-12-18

Portfolio status reports 69 completed-lane records with missing verification. The existing clean committed archive preview rejected all 69 as source-dirty. Operator explicitly requires retaining them for posterity while omitting them from forward analysis. Do not imply verification, modify source documents, or retire active projects. A fresh fleet scan observed the Mini (94 repos, 267 projects), partial cloud and MacBook, and offline Chromebook/iPhone.

## Management scope correction

Holdco and parent management workspace contain independent management plans, not software projects. Previous portfolio discovery included them because all registered brains were scanned; operator explicitly excludes them. Preserve files and brain registration.

## P5 · Bounded execution · 19 December 2026
Audit Status: Complete for this local path. The start adapter sends every objective through planning and accepts no aggregate token bound. The full gate and review flags must remain intact.
