# PROJECT_MANAGER — Development Plan

> **Project Prefix**: `PROJECT_MANAGER`
> **Kanban State**: In progress
> **Owner Repository**: `tr-plugin-project-manager`
> **Deploy**: required — operator authorized v0.3.0 release to Plugin Store and Mesh node propagation on 2026-12-22

---

## Strategy & Improvements Over Initial Proposal

This plan consolidates the 8-phase Codex concept into **6 tightly scoped, independently shippable phases** (Phase 0 through Phase 5) grounded in `tr-plugin-project-manager v0.2.10`'s verified codebase:
- Reuses existing SSSS `PluginStateStore`, `change-feed.mjs`, `fleet-observation.mjs`, `tracker-mutation.mjs`, and `attention-provider.mjs` instead of building parallel stores or daemons.
- Delivers usable visibility in `ui/home.js` starting in **Phase 1** rather than deferring UI to the end.
- Aligns strictly with `cloud-only-server-thin-clients` (Cloud as SSSS authority, thin clients with honest staleness) and works 100% with MetaHarness paused.
- Every phase ships with isolated unit/integration tests (`node --test test/*.test.mjs`), manifest/skill coherence, and full Code Quality gate verification on the sanctioned node.

---

## Phase 0 — Master Project Consolidation & Open Carryover Closure

**Goal:** Establish `PROJECT_MANAGER` as the single canonical active suite and close the three genuinely open carryover items from `PM_CANCELLED_RECEIPTS`.

- **0.1 Suite consolidation:** Archive `PM_CANCELLED_RECEIPTS` and `completed/PROJECT_MANAGER` under `docs/projects/archived/` without deletion; reconcile `PM-AUTO-01` as shipped in `v0.2.10` (`beee60ff`); establish `docs/projects/in-progress/PROJECT_MANAGER/` with explicit `Deploy:` marker.
- **0.2 `PM-REL-01` (Publication & Mesh propagation):** On operator release authorization, verify exact-revision Store publication and live node propagation (Mac mini, Cloud, MacBook) with matching hashes.
- **0.3 `PM-AWARE-02` (Deterministic recovery):** Add focused regression coverage and deterministic recovery helpers for recoverable derived portfolio states while preserving unmerged source and holds.
- **0.4 `PM-AWARE-03` (Cloud observation placement & freshness):** Verify Cloud placement of `portfolio-observation` (`*/5 * * * *`) via Automations and confirm fresh (< 15m) local/fleet observation receipts across enrolled nodes.

**Verification:** `total-recall project-manager status --repo tr-plugin-project-manager --json` shows `PROJECT_MANAGER` as single active `ready` project with zero `duplicate` issues; `node --test test/*.test.mjs` passes; full Code Quality gate green.

---

## Phase 1 — Cross-Harness Session Registry & Presence (`PM-COORD-01`)

**Goal:** Make every active session across Codex, Claude, Antigravity, Cursor, terminal shells, and MetaHarness visible to peers and operators — even when MetaHarness is paused.

- **New module:** `coordination-sessions.mjs` (SSSS `PluginStateStore` CAS store, TTL/freshness evaluation `live|stale|expired`, repo/worktree/harness filters).
- **CLI & manifest (`cli.mjs`, `plugin.json`):** Add `session register`, `session heartbeat`, `session list`, `session end` (`--repo`/`--checkout`, `--harness`, `--objective`, `--scope`, `--task`, `--status`, `--ttl`, `--json`).
- **Preflight Tier-2 hook (`attention-provider.mjs`):** Include bounded live peer session count and summary for the exact matched checkout/worktree, with explicit staleness labeling.
- **Early UI (`ui/home.js`):** Add live/stale session badges per repository card in `tr-project-manager-home`.
- **Tests:** `test/coordination-sessions.test.mjs` covering concurrent CAS registration, TTL expiry to `stale`/`expired`, hold/exclusion refusal, MetaHarness-disabled operation, and `attention-provider` injection.

---

## Phase 2 — Advisory Work Claims, Collision Detection & Git Ownership Join (`PM-COORD-02`)

**Goal:** Close the `invariants-1f357ec7` enforcement gap with expiring advisory claims, deterministic overlap warnings, high-risk confirmation guards, and live-owner joins with `tr-plugin-git`.

- **New module:** `coordination-claims.mjs` (SSSS `PluginStateStore`, normalized path-glob & branch/worktree/task overlap detector, `advisory` vs `exclusive-guard` modes, TTL renewal/expiry).
- **CLI & manifest (`cli.mjs`, `plugin.json`):** Add `claim create`, `claim renew`, `claim release`, `claim list`, `claim check` (`--repo`/`--checkout`, `--paths`, `--branch`, `--task`, `--mode`, `--ttl`, `--json`).
- **Preflight collision surfacing (`attention-provider.mjs`):** Surface overlapping active claims for the current checkout/branch directly in fresh task capsules.
- **Git ownership join (`telemetry.mjs` + `tr-plugin-git` contract):** Join `git fleet` / `git unmerged` dirty/unmerged worktree rows with live PM session/claim ownership and freshness timestamps, distinguishing *actively edited by live peer* from *unclaimed/stale uncommitted work*.
- **Skill & rule guidance (`skills/project-manager/SKILL.md`):** Document the exact pre-edit ownership check aligned with `invariants-1f357ec7`.
- **Tests:** `test/coordination-claims.test.mjs` covering path overlap, branch overlap, expired claim non-collision, `exclusive-guard` confirmation refusal, and dirty-worktree live-vs-stale classification.

---

## Phase 3 — Cross-Harness Messaging, Delivery Tiers & Shared Threads (`PM-COORD-03`)

**Goal:** Enable structured, persistent agent-to-agent and agent-to-operator communication with explicit delivery/acknowledgement states and untrusted-evidence safety.

- **New module:** `coordination-messages.mjs` (SSSS `PluginStateStore`, typed enum validation `FYI|QUESTION|BLOCKED|INTENT|CONFLICT|HANDOFF|READY|REVIEW|BREAKING_CHANGE|RELEASED`, state machine `sent→delivered→read→acknowledged→resolved`, size bounds, thread grouping).
- **CLI & manifest (`cli.mjs`, `plugin.json`):** Add `msg send`, `msg list`, `msg read`, `msg ack`, `msg resolve` (`--to-session`, `--to-repo`, `--to-project`, `--to-operator`, `--type`, `--urgency`, `--thread`, `--unread`, `--json`).
- **Tier-2 checkpoint delivery (`attention-provider.mjs`):** Surface unread high-priority message pointers and counts at preflight with explicit untrusted-data framing (never injecting raw bodies as instructions).
- **Tier-1 escalation hook:** Optional integration with `operator-alerts` for `to: operator` or high-urgency `BLOCKED`/`CONFLICT` messages.
- **Tests:** `test/coordination-messages.test.mjs` covering full state machine transitions, invalid transitions, payload bounds, thread grouping, untrusted framing in `attention-provider`, and MetaHarness-disabled delivery.

---

## Phase 4 — Unified SSSS Activity Log & Cross-Repository Dependency Awareness (`PM-COORD-04`)

**Goal:** Separate high-frequency operational telemetry from human-readable `PROJECT_TRACKER.md` files, and alert downstream repositories when upstream contracts or releases change.

- **New modules:** `coordination-activity.mjs` (append-only SSSS event chain + cursor replay compatible with `change-feed.mjs`, filterable by repo/session/type/since) and `coordination-dependencies.mjs` (declared + manifest-derived dependency edges, impact fan-out to typed `BREAKING_CHANGE` / `RELEASED` inbox notifications).
- **Deterministic tracker projection:** Helper invoked on explicit milestone/handoff/verification events to append concise entries into `PROJECT_TRACKER.md` via `tracker-mutation.mjs` (never heartbeats).
- **CLI & manifest (`cli.mjs`, `plugin.json`):** Add `activity list|changes` and `deps list|add|remove|notify`.
- **Tests:** `test/coordination-activity.test.mjs` and `test/coordination-dependencies.test.mjs` covering cursor replay, tracker projection isolation (zero heartbeat leakage), and upstream→downstream impact notifications.

---

## Phase 5 — 3-Level Thread Visibility, Redacted Excerpts & Repository Activity Board / VibeBrain Remote (`PM-COORD-05` & `PM-COORD-06`)

**Goal:** Complete L1/L2/L3 context sharing with strict secret redaction, ship the full Repository Activity Board in `ui/home.js`, and expose stable command-center APIs for `vibebrain-remote`.

- **L1/L2/L3 visibility (`coordination-context.mjs`):**
  - L1 automatic metadata (Phase 1–2),
  - L2 on-demand structured summary + linked `git handoff` bundle + verification receipts (`session summary <id>`),
  - L3 opt-in bounded, secret-redacted excerpt retrieval (`session excerpt <id> --turn <n>`) audited in `coordination-activity` and never auto-injected into preflight.
- **Repository Activity Board (`ui/home.js`):** Full interactive tabs/sections in `tr-project-manager-home` for Active Sessions, Work Claims & Collisions, Cross-Harness Inbox, Dependency Alerts, and Git Dirty/Unmerged Ownership Join with explicit freshness timestamps.
- **VibeBrain Remote contract:** Versioned JSON read/action endpoints (`status`, `session`, `claim`, `msg`, `activity`, `deps`) documented for `vibebrain-remote` consumption.
- **Final Verification & Release Readiness:** Full owner test suite, `ssss-validate`, `plugin-compliance`, Cloudroom full gate receipt verification (`verify --release-receipt`), and operator-authorized release/propagation.
