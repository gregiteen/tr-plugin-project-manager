# PROJECT_MANAGER — Project Tracker

> **Project Prefix**: `PROJECT_MANAGER`
> **Kanban State**: In progress
> **Owner Repository**: `tr-plugin-project-manager`
> **Deploy**: required — operator authorized v0.3.0 release to Plugin Store and Mesh node propagation on 2026-12-22

---

## Phase 0 — Master Project Consolidation & Reconciled Baseline (`v0.2.10`)

- [x] **PM-BASE-01 (Audit & Cancelled Receipts):** Reconciled Mac mini watch, queue, and Project Manager receipts; fixed read-side cancellation precedence (`adeaa85`) and verified live claim release.
- [x] **PM-SELECTOR-01/02:** Implemented canonical repository alias resolution, rejected ambiguous selectors, and verified Code Quality + CLI parity.
- [x] **PM-ARCHIVE-01:** Implemented evidence-based logical archive and explicit operator retirement (`archive-legacy --retire-unverified`) preserving exact digests and source files.
- [x] **PM-AUTO-01 (Reconciled 2026-12-21):** Implemented per-repository and per-project `auto-advance` (`cli.mjs`, `coordinator.mjs`, `ui/home.js`, `SKILL.md`), verified in 81/81 owner suite and released in `v0.2.10` (`beee60ff`).
- [x] **PM-AWARE-01 / 03A / 03B / 03C:** Implemented explicit conflict/unavailable Git telemetry, passive local observation, Mesh fleet observation with stale retention, atomic cursor replay (`change-feed.mjs`), and native Core `attention-provider.mjs`.
- [x] **PM-P5:** Implemented bounded single-objective `--max-tokens` allowance, `doc`/`summary`/`log` CAS commands, and Cloudroom `--release-receipt` verification.
- [x] **PM-MASTER-01:** Consolidated `PM_CANCELLED_RECEIPTS` and historical `completed/PROJECT_MANAGER` into canonical `docs/projects/in-progress/PROJECT_MANAGER/` (archived originals under `docs/projects/archived/` without deletion) and authored audited Agent Coordination five-document suite.
- [x] **PM-REL-01:** Verify Store publication and Mesh node propagation (Mac mini, Cloud, MacBook) for exact repaired revision on operator authorization.
- [x] **PM-AWARE-02:** Verify deterministic recovery for recoverable derived portfolio states alongside SSSS VFS concurrency-safe tracker mutation.
- [x] **PM-AWARE-03:** Verify Cloud Automations placement for `portfolio-observation` (`*/5 * * * *`), durable mesh-wide change reporting, and fresh (< 15m) local/fleet observation receipts.

---

## Phase 1 — Cross-Harness Session Registry & Presence

- [x] **PM-COORD-01:** Implement SSSS-backed session registry (`coordination-sessions.mjs`), `session register|heartbeat|list|end` CLI/manifest commands, TTL freshness (`live|stale|expired`), MetaHarness-paused operation, `attention-provider.mjs` peer presence injection, basic Home UI presence badges, and regression tests.

---

## Phase 2 — Advisory Work Claims, Collision Detection & Git Ownership Join

- [x] **PM-COORD-02:** Implement expiring advisory and `exclusive-guard` work claims (`coordination-claims.mjs`), `claim create|renew|release|list|check` CLI/manifest commands, overlap collision warnings in `attention-provider.mjs`, live-owner join with `tr-plugin-git` (`fleet`/`unmerged`), `invariants-1f357ec7` skill guidance, and regression tests.

---

## Phase 3 — Cross-Harness Messaging, Delivery Tiers & Shared Threads

- [x] **PM-COORD-03:** Implement persistent typed cross-harness inbox (`coordination-messages.mjs`), `msg send|list|read|ack|resolve` CLI/manifest commands, `sent→delivered→read→acknowledged→resolved` state machine, Tier-2 preflight surfacing with untrusted-evidence framing, optional Tier-1 `operator-alerts` escalation, and regression tests.

---

## Phase 4 — Unified SSSS Activity Log & Cross-Repository Dependency Awareness

- [x] **PM-COORD-04:** Implement append-only SSSS operational activity log (`coordination-activity.mjs` + `activity list|changes`), deterministic milestone-only `PROJECT_TRACKER.md` projection (zero heartbeat leakage), cross-repo dependency registry & impact notifications (`coordination-dependencies.mjs` + `deps list|add|remove|notify`), and regression tests.

---

## Phase 5 — 3-Level Thread Visibility, Repository Activity Board & VibeBrain Remote

- [x] **PM-COORD-05:** Implement L1/L2/L3 context sharing (`session summary`, opt-in secret-redacted `session excerpt` audited in `coordination-activity`, never auto-injected into preflight) and regression tests.
- [x] **PM-COORD-06:** Ship full Repository Activity Board in `ui/home.js` (`tr-project-manager-home`) and versioned JSON/cursor command-center contracts for `vibebrain-remote`.

---

## Cross-Owner Constraints (Tracked Under Owner Tasks)

- **AI Control Integration (`IC-02/08/09`, `G0–G5`):** Reference `tr-plugin-ai-safety:research/ai-control-integration-20261217.md` (SHA-256 `f4eb1188083a6fad1fa4992cba21f0324352a68176a0368a95728a4e4e49bf98`). Missing or held dependencies never auto-advance.
- **Collab Hold (`lesson-rule-f2393f4be29a9d33`):** Keep `Collab` uninstalled; no dependency on it.

---

## Final Verification & Release Readiness

- [x] **PM-VERIFY-01:** Run full owner test suite (`node --test test/*.test.mjs`), `ssss-validate`, `plugin-compliance`, and sanctioned Cloudroom full Code Quality gate with zero findings; verify zero hardcoded personal/operator values across code, manifest, UI, and skill.
- [x] **PM-VERIFY-02:** Reconcile all five canonical documents against shipped code and record operator-authorized release/propagation evidence (or explicit hold disposition).

---

## Action Log

- 2026-12-08T20:04Z–20:15Z — Codex: Reconciled stale cancelled receipts (`adeaa85`), passed 39/39 tests and full 3/3 Code Quality gate, and verified Mac mini linked install. (Full prior 2026-12-08 to 2026-12-21 log preserved verbatim in `docs/projects/archived/PM_CANCELLED_RECEIPTS/PM_CANCELLED_RECEIPTS_PROJECT_TRACKER.md`.)
- 2026-12-14T21:40Z–21:48Z — Antigravity: Added direct in-session `project-manager log` CLI and passed full Code Quality gate (`27bbf410-af63-41a6-9035-dc22e6cb3483`, 0 findings).
- 2026-12-17T00:00Z–23:58Z — ChatGPT / Antigravity: Shipped `PM-SELECTOR-01/02`, `PM-ARCHIVE-01`, `PM-AWARE-01/03A/03B/03C`, SSSS VFS CAS tracker mutation, generic persistent workspace holds, `PM-CQ-RECEIPT-01`, and published `0.2.7` (`9639c9d0`, receipt `cq-fc7d5716-038a-4de8-a5bc-33145f4c2744`).
- 2026-12-18T07:14Z–23:43Z — Antigravity: Shipped operator retirement (`--retire-unverified`), software workspace exclusion policy, per-repository auto-advance (`PM-AUTO-01`), and verified Cloudroom full gate (`cq-6c39d91a-3f20-4c85-94b8-ed29a272727c`, 81/81 tests pass).
- 2026-12-19T13:49Z–13:56Z — Codex: Shipped P5 bounded single-objective `--max-tokens` allowance (81/81 tests pass).
- 2026-12-21T19:50Z — Antigravity: Released `tr-plugin-project-manager` `0.2.10` (`beee60ff`) with per-repo auto-advance, `doc`/`summary` commands, and disk/worktree hygiene policy (`plugin-check ok=true`, 81/81 tests pass).
- 2026-12-22T00:25Z — Antigravity: Audited `tr-plugin-project-manager` (`v0.2.10`), `tr-plugin-meta-harness` (`v0.5.83`), `tr-plugin-git` (`v2.5.6`), and `invariants-1f357ec7`; archived `PM_CANCELLED_RECEIPTS` and historical `completed/PROJECT_MANAGER` under `docs/projects/archived/` without deletion; created canonical `docs/projects/in-progress/PROJECT_MANAGER/` five-document master suite incorporating reconciled carryover items and the improved 6-phase Agent Coordination plan. (Verification pending next step via `project-manager status`, `summary`, and `log`.)
- 2026-12-22T00:27:26.274Z — Antigravity: Consolidated PM_CANCELLED_RECEIPTS and historical completed/PROJECT_MANAGER into canonical master suite docs/projects/in-progress/PROJECT_MANAGER/, audited tr-plugin-project-manager (v0.2.10), tr-plugin-meta-harness (v0.5.83), tr-plugin-git (v2.5.6), and invariants-1f357ec7, and authored improved 6-phase Agent Coordination plan across all five documents (total-recall project-manager status --repo tr-plugin-project-manager --json exit 0 (ready, duplicate:0, missing:[]); summary --fresh --json exit 0 (digest c912377bad74dd1f6fb7001452e698d8d06120224722f70fe3232e97f034ad49); git status --short confirmed clean renames to docs/projects/archived/ with zero deletions)
- 2026-12-22T00:49:52.660Z — Antigravity: Implemented PM-AWARE-02 deterministic recovery and Phases 1-5 Cross-Harness Agent Coordination (coordination-sessions, coordination-claims + Git ownership join, coordination-messages + MetaHarness job messaging/steering via msg send --to-job / msg steer, coordination-activity + milestone-only tracker projection, coordination-dependencies, L1/L2/L3 redacted coordination-context, board JSON contract, Repository Activity Board in ui/home.js, updated plugin.json and SKILL.md) (total-recall code-quality run --tier full --route local --json exit 0 (runId dc6c9770-a1e3-4f54-be2e-6b1aebc11bb3: ssss-validate 0 err, plugin-compliance 0 err, npm run test 0 err); live CLI smoke tests passed for session/claim/msg/activity/deps (231 manifest edges)/board/status/observe/fleet-observe)
- 2026-12-22T01:01:48.276Z — Antigravity: Released tr-plugin-project-manager v0.3.0 (commit 86246235c020f9b5797a3413784a00f597ec130d) to GitHub, published to Total Recall Plugin Store (store_deployed: true, locked: true), and propagated exact commit to Cloud (100.64.0.1) and MacBook Pro (100.64.0.6) with matching sha256 946be3aaa67c32d1ff5bf3918efd11845d35ca55a48c07fa092a201d8c1888d3; verified Cloud portfolio-observation (*/5 * * * *) active placement and last_run 2026-12-22T00:55 (Full gate runId 30608658-c4e0-4994-8156-cfb00709b32c (exit 0, 0 findings); git push beee60f..8624623; plugin-manager publish v0.3.0 store_deployed:true; mesh exec plugin-manager info confirmed v0.3.0 sha256 946be3aaa67c32d1ff5bf3918efd11845d35ca55a48c07fa092a201d8c1888d3 on Cloud and MacBook Pro; universal invariant invariants-102b0ca1 compiled)
