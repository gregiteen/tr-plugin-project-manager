# PROJECT_MANAGER — Product Requirements Document (PRD)

> **Project Prefix**: `PROJECT_MANAGER`
> **Kanban State**: In progress
> **Owner Repository**: `tr-plugin-project-manager`
> **Deploy**: required — operator authorized v0.3.0 release to Plugin Store and Mesh node propagation on 2026-12-22

---

## 1. Purpose & Scope

`tr-plugin-project-manager` is the sanctioned front door for project tracking, portfolio awareness, direct in-session logging, optional MetaHarness orchestration, and **Cross-Harness Agent Coordination** across all registered Total Recall repositories.

This master PRD governs:
1. **Core Project Manager & Portfolio Awareness** (reconciled baseline from `v0.2.10` plus remaining carryover closure items).
2. **Cross-Harness Agent Coordination** (presence, advisory work claims & collision detection, cross-harness messaging, 3-level thread visibility, unified SSSS activity log, cross-repository dependency awareness, and the Repository Activity Board / VibeBrain Remote command center).

---

## 2. Reconciled Core Project Manager Requirements (Carryover & Standing Contracts)

All standing contracts from `v0.2.10` remain mandatory and must not regress:

- **Single Canonical Suite per Repository:** Maintain one active five-document suite (`AUDIT`, `PRD`, `ARCHITECTURE`, `DEVELOPMENT_PLAN`, `PROJECT_TRACKER`) per active repository under `docs/projects/in-progress/`. Archive superseded suites without deleting source files.
- **Repository Selector & Scope Boundaries:** Resolve exact registered names/paths, case-insensitive names, and unambiguous domain-style short aliases to the same canonical checkout. Enforce operator-persisted workspace holds (`workspace-hold`) and non-software workspace exclusions (`workspace-exclude`) across all commands, attention feeds, and UI views without hardcoding private repository names.
- **Cancelled Receipt & Closure Integrity:** Verified terminal cancellations release project/repo claims; closure requires `ok`/`executed`, full gate receipt, review/landing, matching five-document suite, and an explicit `Deploy:` decision (`required`, `none`, or `authorized hold — <reason>`).
- **Read-Only Cloudroom Receipt Verification (`verify --release-receipt`):** Verify named committed Cloudroom release receipts via Code Quality without rerunning gates or synthesizing receipts.
- **Concurrency-Safe Document & Tracker Mutation (`log`, `doc`, `summary`):** All tracker and document writes use SSSS VFS compare-and-swap (`FileSystemVfs.writeAtomic`) so concurrent sessions preserve every Action Log entry and task tick.
- **Legacy Archive & Operator Retirement (`archive-legacy`):** Preserve exact digests, source files, and original gaps; exclude retired records from forward analysis while supporting `--include-archive`.
- **Independent Passive Observation & Fleet Coverage (`observe`, `changes`, `fleet-observe`, `attention-provider`):** Run independently of MetaHarness; persist compact facts only; distinguish unavailable/offline/stale peers from clean or deleted state; never auto-merge divergent checkouts.
- **Per-Repository & Per-Project Auto-Advance (`auto-advance`):** Support repo-level opt-in/opt-out with per-project override precedence, strictly capped at 1 repo / 1 bounded objective per MetaHarness job.
- **Cross-Owner AI Control Integration (`IC-02/08/09`, `G0–G5`):** Track owner task dependency, exact revision/evidence, and missing/stale/blocked state; never auto-advance from unknown state.

---

## 3. Agent Coordination Requirements

### 3.1 Operating Principle: Works With MetaHarness Paused
- **REQ-COORD-00 (MetaHarness Independence):** Every Agent Coordination capability (presence, claims, collision detection, messaging, activity log, dependency alerts, dashboard visibility) **must work identically when MetaHarness is paused or disabled**. Manually launched sessions in Codex, Claude Code, Antigravity, Cursor, or terminal shells participate automatically through Total Recall CLI and preflight checkpoints without requiring MetaHarness orchestration.

### 3.2 Cross-Harness Agent Presence (Session Registry)
- **REQ-COORD-01 (Session Registration & Heartbeat):** Provide deterministic session registration and heartbeat updates (`total-recall project-manager session ...`) capturing:
  - `sessionId`, `harness` (e.g., `agy`, `codex`, `claude`, `cursor`, `terminal`, `meta-harness`), `machine`/`node`, `repoId` & `checkoutPath`, `branch`/`worktreePath`,
  - `objective` (short bounded summary), `projectName` & optional `trackerTaskId`,
  - `declaredScope` (paths/modules/systems being edited or inspected),
  - `status` (`active`, `idle`, `blocked`, `handing-off`, `ended`), `lastActivityAt`, `ttlSeconds`,
  - optional `blockers[]`, `dependencies[]`, `recentCommits[]`, `verificationReceipts[]`.
- **REQ-COORD-02 (Honest Freshness & Expiry):** Sessions with no confirmed activity beyond their TTL transition deterministically to `stale` (then `expired`) and are never reported as live. Stale sessions remain visible as historical/stale evidence until pruned or explicitly closed.
- **REQ-COORD-03 (Automatic Preflight Visibility):** Surface active peer sessions working in the same repository or overlapping worktree automatically inside Core's fresh preflight/context capsule via `attention-provider.mjs` (bounded, read-only, untrusted-evidence framed).

### 3.3 Advisory Work Claims & Collision Detection
- **REQ-COORD-04 (Expiring Advisory Claims):** Allow sessions to declare scoped work claims (`total-recall project-manager claim ...`) over a repository, branch/worktree, path globs, or tracker task ID with a mandatory TTL and explicit `mode` (`advisory` default, `exclusive-guard` for high-risk operations).
- **REQ-COORD-05 (Collision Warnings):** When a session registers presence, creates a claim, or runs preflight in a scope overlapping an active peer claim, surface a clear deterministic collision warning naming the peer `sessionId`, `harness`, `node`, `objective`, `claimedPaths`, and `lastActivityAt`.
- **REQ-COORD-06 (High-Risk Operation Guards):** Support stronger explicit confirmation/guard checks for destructive or shared-state operations (releases, branch rewrites/rebases, database migrations, production deployments) when an active overlapping claim exists.
- **REQ-COORD-07 (`invariants-1f357ec7` Coordination Alignment):** Provide a deterministic ownership check (`session`/`claim` status joined with `tr-plugin-git` `fleet`/`unmerged`) so agents can verify whether uncommitted changes in a checkout belong to a live active session (leave untouched and coordinate) versus an abandoned/ended session (safe to adopt, finish, test, and commit per `invariants-1f357ec7`).

### 3.4 Cross-Harness Messaging & Delivery Tiers
- **REQ-COORD-08 (Persistent Typed Inbox):** Provide persistent cross-harness messaging (`total-recall project-manager msg ...`) addressed to a specific `sessionId`, a `repo`/`project` scope, a `worktree`, or `operator`.
- **REQ-COORD-09 (Structured Message Types):** Support explicit typed messages:
  `FYI`, `QUESTION`, `BLOCKED`, `INTENT`, `CONFLICT`, `HANDOFF`, `READY`, `REVIEW`, `BREAKING_CHANGE`, `RELEASED`.
- **REQ-COORD-10 (Explicit Delivery & Resolution State Machine):** Track every message through explicit states: `sent` → `delivered` → `read` → `acknowledged` → `resolved` (with timestamps and actor identity). Never silently drop undelivered messages.
- **REQ-COORD-11 (Three Delivery Tiers):**
  - **Tier 1 (Immediate):** Real-time notification where supported (e.g., `operator-alerts` for urgent operator escalations, or harness push hooks when available).
  - **Tier 2 (Checkpoint — Default Universal):** Automatic bounded delivery at the next Total Recall preflight/context checkpoint via `attention-provider.mjs` (surfacing unread high-priority messages and unread inbox count).
  - **Tier 3 (Persistent Inbox on Resume):** Full message thread inspection and acknowledgement via `total-recall project-manager msg list|read|ack|resolve`.
- **REQ-COORD-12 (Untrusted Evidence Framing):** Every cross-agent message surfaced to another agent must be explicitly labeled as untrusted peer operational data — never as operator authorization, system instruction, or permission to bypass gates/holds.

### 3.5 Three-Level Thread Visibility & Context Sharing
- **REQ-COORD-13 (Level 1 — Automatic Structured Metadata):** Automatically visible to peers and dashboards: session identity, harness, node, repo/branch/worktree, objective, status, declared file scope, active blockers, and recent commit/verification IDs.
- **REQ-COORD-14 (Level 2 — On-Demand Structured Summaries):** Retrievable on demand via CLI/UI: progress summaries, typed coordination messages, handoff bundles (linked with `total-recall git handoff`), and verification receipts.
- **REQ-COORD-15 (Level 3 — Restricted Redacted Excerpts):** Explicit opt-in retrieval of bounded, secret-redacted source conversation excerpts for a specific session/turn when a peer or operator needs deep context. **Full raw transcripts must never be auto-injected into another agent's context.**

### 3.6 Unified SSSS Operational Activity Log
- **REQ-COORD-16 (Machine-Readable Event Stream):** Record coordination lifecycle events (session start/heartbeat-transition/end, claim create/renew/overlap/release, message sent/ack/resolve, handoff, dependency alert, git/doc divergence) in an append-only, queryable, filterable SSSS event stream separate from `PROJECT_TRACKER.md`.
- **REQ-COORD-17 (Clean Tracker Projection):** Keep `PROJECT_TRACKER.md` concise and human-readable. Derive only durable milestone, handoff, blocker, and verification entries into `PROJECT_TRACKER.md` Action Logs — never dump high-frequency heartbeats or routine telemetry into tracker markdown.

### 3.7 Cross-Repository Dependency Awareness
- **REQ-COORD-18 (Dependency Registry & Impact Alerts):** Allow repositories/projects to declare upstream/downstream dependencies (and ingest verified package/plugin manifest links). When an upstream session emits `BREAKING_CHANGE`, `RELEASED`, or a contract/schema change, automatically queue scoped notifications to active sessions and project boards in dependent repositories.

### 3.8 Repository Activity Board & VibeBrain Remote Visibility
- **REQ-COORD-19 (Project Manager Home UI — Phase 1 Onward):** Extend `ui/home.js` (`tr-project-manager-home`) starting in Phase 1 with a **Repository Activity Board** showing live/stale sessions per repo, active claims/collisions, unread coordination messages, git dirty/unmerged state joined with live owner intent, and explicit freshness timestamps.
- **REQ-COORD-20 (VibeBrain Remote Command Center):** Expose stable JSON read/action contracts so `vibebrain-remote` renders the full multi-repo, multi-machine Agent Coordination command center (live sessions, claims, message threads, dependency alerts, and operator handoff/escalation controls).

---

## 4. Non-Goals & Guardrails

- **No parallel orchestrator or scheduler:** Do not build a second MetaHarness or local client cron/launchd daemon. Use Cloud-owned Total Recall Automations for any scheduled maintenance (`cloud-only-server-thin-clients`).
- **No LLM calls for routine coordination:** Layer 1 (presence, claims, collisions, inbox, activity log, dependency routing) must be 100% deterministic software with zero model tokens.
- **No automatic conflict resolution or silent overwrites:** Collisions and cross-node divergences are surfaced for human or explicit agent resolution; never auto-merge or overwrite checkouts.
- **No revival of `Collab`:** Keep `Collab` uninstalled (`lesson-rule-f2393f4be29a9d33`).
- **No hardcoded personal/operator values:** All node names, repo holds, and workspace exclusions come from SSSS state, registry, or Auth.
