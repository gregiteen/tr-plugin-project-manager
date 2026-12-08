# PM_CANCELLED_RECEIPTS — Audit

> **Project Prefix**: `PM_CANCELLED_RECEIPTS`
> **Kanban State**: In progress
> **Author**: Codex
> **Date**: 2026-12-08

> **Audit Status**: Complete
> **Audited commit**: `2081ea6b8927bb1318efb0fc221cf51ebb88287e`

The existing exact-parent test passed on the Mac mini. Live Metaharness watch returned `status.state=cancelled` with a matching terminal result for `mxb53uze-bef0df8b` and `mxb53hdt-7b77b900`. Both durable queue rows were also cancelled with retry disabled. Project Manager reconciliation still reported them as waiting and made no new OpenWiki submission. In `metaharness.mjs`, the cancelled watch result is skipped if the watch response omits `orchestration`. The reader falls through to the immutable attempt result, which can still represent the original capacity hold. This is a read-side reconciliation defect. The release scope is Project Manager's receipt reader, its tests and these documents.
