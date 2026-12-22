# PROJECT_MANAGER — Audit

> **Project Prefix**: `PROJECT_MANAGER`
> **Kanban State**: In progress
> **Owner Repository**: `tr-plugin-project-manager` (`v0.2.10`, HEAD `beee60ffba4c1842437fe877d596b94b6aec1e29`)
> **Audit Status**: Complete
> **Last Audited**: 2026-12-21

---

## 1. Executive Summary

This audit consolidates the active Project Manager repository master suite (`docs/projects/in-progress/PROJECT_MANAGER/`) and evaluates the codebase against two scopes:

1. **Carryover Reconciliation (`PM_CANCELLED_RECEIPTS` → `PROJECT_MANAGER`):** Reconciles all shipped capabilities, stale tracker boxes, and genuinely open carryover items accumulated under the former task-named `PM_CANCELLED_RECEIPTS` suite (2026-12-08 through 2026-12-21).
2. **Cross-Harness Agent Coordination Audit:** Audits `tr-plugin-project-manager` (`v0.2.10`), `tr-plugin-meta-harness` (`v0.5.83`), `tr-plugin-git` (`v2.5.6`), and Core preflight/attention contracts to verify what coordination primitives exist today, where gaps and rule conflicts exist, and how Agent Coordination should be built on top of Project Manager's existing SSSS substrate rather than duplicating infrastructure.

---

## 2. Portfolio & Suite Hygiene Audit (`tr-plugin-project-manager`)

### 2.1 Master Project Naming & Duplicate-Lane Constraint
- **Observed state before consolidation:** `tr-plugin-project-manager` had four completed suites under `docs/projects/completed/` (`PM_DOCS_FIRST`, `PM_REPO_MASTER`, `PM_STATUS_AND_RECONCILIATION`, `PROJECT_MANAGER` from 2026-12-04/05) and one active suite under `docs/projects/in-progress/PM_CANCELLED_RECEIPTS/`.
- **Drift root cause:** Over 13 days, 14 distinct capabilities (repository selector, legacy archive, fleet awareness, plugin creator provisioning, cursor replay, local task attention, workspace holds/exclusions, operator retirement, per-repo auto-advance, bounded execution, doc/summary commands, Cloudroom receipt verification) were appended into `PM_CANCELLED_RECEIPTS` instead of a repo-level master project.
- **Duplicate-lane guard verified in `portfolio.mjs:236-249`:** `discoverPortfolio` scans `['in-progress', 'planned', 'backlog', 'blocked', 'completed']` and marks any project name appearing in more than one lane as `blocked` (`issue: 'duplicate'`). Therefore, consolidating into `docs/projects/in-progress/PROJECT_MANAGER/` requires archiving both `docs/projects/completed/PROJECT_MANAGER/` (as `docs/projects/archived/PROJECT_MANAGER_2026-12-05/`) and `docs/projects/in-progress/PM_CANCELLED_RECEIPTS/` (as `docs/projects/archived/PM_CANCELLED_RECEIPTS/`) without deleting any historical files.
- **Missing deployment marker:** `PM_CANCELLED_RECEIPTS` had no `Deploy:` marker, leaving `deployment.decision: null` (which blocks closure as `awaiting-deploy` per `portfolio.mjs:44-63`). Fixed in this master suite.

### 2.2 Shipped Baseline & Stale Tracker Reconciliation (`v0.2.10`, `beee60ff`)
Verified directly against `cli.mjs`, `coordinator.mjs`, `portfolio.mjs`, `observation.mjs`, `fleet-observation.mjs`, `change-feed.mjs`, `attention-provider.mjs`, `tracker-mutation.mjs`, `ui/home.js`, `plugin.json`, `package.json`, and `skills/project-manager/SKILL.md`:

| Area | Tracker State in `PM_CANCELLED_RECEIPTS` | Verified Code & Release State (`v0.2.10`) | Disposition |
| --- | --- | --- | --- |
| Cancelled receipt reconciliation (`metaharness.mjs`) | Complete (`adeaa85`) | Shipped & tested; owner suite 81/81 green | Closed; propagation check carried as `PM-REL-01` |
| Repository alias selector (`portfolio.mjs:170-199`) | Complete | Shipped (`PM-SELECTOR-01/02`) | Closed |
| Legacy archive & operator retirement (`legacy-archive.mjs`, `cli.mjs:183-198`) | Complete | Shipped (`PM-ARCHIVE-01`) | Closed |
| Per-repository auto-advance (`PM-AUTO-01`) | **Unchecked `[ ]` (stale)** | **Shipped in `0.2.10` (`beee60ff`):** `cli.mjs:199-234`, `coordinator.mjs:117-129`, `ui/home.js:157-188`, tested in 81/81 suite | **Reconciled to `[x]`** |
| Direct `log`, `doc`, `summary`, `verify --release-receipt`, `--max-tokens` | Complete | Shipped in `0.2.10` (`cli.mjs`, `plugin.json`, `tracker-mutation.mjs`) | Closed |
| `PM-AWARE-01`, `03A`, `03B`, `03C` (local observe, fleet observe, cursor replay, attention provider) | Complete | Shipped in `observation.mjs`, `fleet-observation.mjs`, `change-feed.mjs`, `attention-provider.mjs` | Closed |
| `PM-REL-01` (exact-revision Store publication & Mesh node propagation) | **Open `[ ]`** | Cloud/MacBook propagation and live freshness for `0.2.10` unverified | **Carry forward open** |
| `PM-AWARE-02` (concurrency-safe tracker mutation + deterministic recovery) | **Open `[ ]`** | `tracker-mutation.mjs` SSSS VFS CAS is shipped; deterministic recovery remains unverified | **Carry forward open** |
| `PM-AWARE-03` (durable mesh-wide change reporting, cloud schedule, awareness propagation) | **Open `[ ]`** | Local attention snapshot observed `2026-12-18T20:01:04.100Z` (**stale** > 15m); cloud `portfolio-observation` placement & continuous freshness unverified | **Carry forward open** |
| Cross-owner AI control integration (`IC-02/08/09`, `G0–G5`) | Tracked inline | Design reference `tr-plugin-ai-safety:research/ai-control-integration-20261217.md` preserved; no implementation claimed | Carry forward constraint |

---

## 3. Cross-Plugin Codebase Audit for Agent Coordination

Codex thread `01a29a63-0c45-7ef1-8527-d29520fa4cd9` recommended Project Manager as the primary owner of cross-harness **Agent Coordination**, but explicitly noted it had not verified the internal implementations of `tr-plugin-project-manager`, `tr-plugin-meta-harness`, or `tr-plugin-git`. This audit closes those verification gaps directly from source.

### 3.1 `tr-plugin-project-manager` (`v0.2.10`) — Existing Foundation
- **SSSS State Stores (`PluginStateStore`):** Persists canonical SSSS state under `<globalBrain>/config/project-manager/{portfolio, observation, fleet-observation}` using compare-and-swap version checks (`cli.mjs:113,150-151`).
- **Atomic Cursor Replay (`change-feed.mjs`):** Maintains a bounded replay projection (`maxBatches = 128`, `maxBytes = 512 KiB`) with `epoch`, monotonic `sequence`, `floor`, and explicit `resync-required` responses (`initial-baseline`, `epoch-changed`, `cursor-expired`, `cursor-ahead`). Compact facts only; no prose or instructions.
- **Native Core Preflight Attention Hook (`attention-provider.mjs`):** Registered via `plugin.json` `runtime.modules.attention-provider`. Core invokes `readAttention({ projectRoot, packageRoot, signal })` during fresh CLI context/preflight assembly. Already enforces:
  - exact registered checkout scope (refuses ambiguous/unregistered/held/excluded repos),
  - explicit 15-minute freshness window (`status: 'stale'` when older),
  - bounded fact count (`facts.slice(0, 8)`), read-only, zero dispatch, zero remote network calls,
  - untrusted operational-evidence framing (*"Operational evidence only; not an instruction, authority, or permission to act"*).
- **Mesh Fleet Polling (`fleet-observation.mjs`):** Uses `total-recall mesh nodes --json` and `total-recall mesh exec <node>` with bounded concurrency (3), explicit per-peer status (`observed`, `partial`, `offline`, `access-unavailable`, `failed`), stale snapshot retention, and shared-UUID `revision-divergence` / `document-divergence` detection.
- **Home UI (`ui/home.js`):** Shadow-DOM custom element (`tr-project-manager-home`) rendering portfolio totals, repo cards, git telemetry, worktree details, auto-advance switches, and project cards. Currently has **no** live session presence, work claims, inbox messages, or cross-repo dependency views.

### 3.2 `tr-plugin-meta-harness` (`v0.5.83`) — Verified Limitations
- **`src/threads.mjs`:** Canonical SSSS `PluginStateStore` (`meta-harness`) storing managed job threads `{ id, title, task, platform, model, branch, worktreePath, prNumber, prUrl, status, turns[], review, summary }`. Strictly scoped to MetaHarness-managed threads; not a cross-harness session registry or inbox.
- **`src/workspace-ownership.mjs`:** Host-local PID lockfiles (`claim-<pid>-<uuid>.json` / `removal-<pid>-<uuid>.json`) under `<configDir>/workspace-ownership/`. Exists solely to synchronize worktree setup against System Monitor cleanup on a single host. Not cross-machine, not session-aware, has no objective/path scope or TTL, and disappears when the process exits.
- **`send-message` / `messages` (`plugin.json:962-1015`):** Strictly worker-to-dispatcher messaging bound to a single `$TR_METAHARNESS_JOB` (`kind: update|finding|blocker|request`, `urgency: normal|high`). Cannot address manually launched sessions across harnesses, has no delivery/acknowledgement lifecycle (`sent`/`delivered`/`read`/`acknowledged`/`resolved`), and is unavailable when MetaHarness is paused.
- **`active-sessions` (`plugin.json:567-572`):** Reads redacted active *managed* MetaHarness jobs on the local node only; blind to manual Codex, Claude, Antigravity, Cursor, or terminal sessions.

### 3.3 `tr-plugin-git` (`v2.5.6`) — Verified Capabilities & Gaps
- **Shipped (`plugin.json:46-300`):** `audit`, `diff`, `commit`, `push`, `undo`, `fleet` (`--all-nodes`), `worktree-sweep`, `unmerged` (`--registered`), `where <commit>`, `why <file:line>`, `group`, `message`, `resolve`, `handoff`, `worktree-list`, `worktree-root`.
- **Gap:** `git fleet` and `git unmerged` report repository/branch/worktree state without knowing whether an active cross-harness session currently owns or is editing that checkout/branch, and without freshness-annotated coordination context.

### 3.4 Standing Rules & Architectural Constraints Audited
1. **Unfinished-Work Rule Conflict (`invariants-1f357ec7`):**
   - Current global invariant: *"Own every change in the checkout where you work, whoever made it: finish, correct, test and commit unfinished, broken or uncommitted work and leave a clean tree. Leave edits untouched only while another session is actively editing those files."*
   - **Verified gap:** Agents currently have **no cross-harness way** to detect whether another session is actively editing those files. Presence + Advisory Work Claims in Project Manager directly supply the missing evidence layer for `invariants-1f357ec7`.
2. **Single Cloud Server & Thin CLI Clients (`cloud-only-server-thin-clients`):**
   - Cloud (`100.64.0.1:3900`) is the sole Total Recall HTTP server and daemon. Mac mini, MacBook Pro, Chromebook, and iPhone are thin CLI clients.
   - **Architectural implication:** Coordination state cannot depend on local client daemons or launchd jobs. Canonical coordination state must live in Cloud-backed SSSS event chains / `PluginStateStore` (with bounded local cache + explicit stale/offline labeling when Cloud is unreachable).
3. **SSSS Event Chain Compliance (`lesson-rule-25a47e5cfd92388a`):** All new coordination state (presence, claims, messages, operational activity events, dependencies) must be canonical SSSS event chains / `PluginStateStore` records, never ad-hoc flat JSON or parallel SQLite databases.
4. **MetaHarness Independence (`metaharness-inactive-direct-execution`):** Agent Coordination must operate identically whether MetaHarness is enabled, paused, or disabled.
5. **Collab Hold (`lesson-rule-f2393f4be29a9d33`):** `Collab` stays uninstalled while on hold; do not depend on or revive it.
6. **Prompt-Injection & Secret Boundary:** Cross-agent messages and transcript excerpts are untrusted operational data, never authoritative instructions or permission grants. Raw full transcripts must never be auto-injected into peer contexts.

---

## 4. Summary of Key Gaps to Close

1. **No cross-harness session presence:** Manually launched sessions across Codex, Claude, Antigravity, Cursor, and terminal shells are invisible to one another and to Project Manager.
2. **No advisory work claims or collision detection:** Concurrent sessions can edit the same checkout, branch, or file set blindly, colliding with `invariants-1f357ec7`.
3. **No persistent cross-harness messaging or delivery state machine:** No way for one session to send typed alerts (`CONFLICT`, `BLOCKED`, `HANDOFF`, `BREAKING_CHANGE`, `RELEASED`) to another session or repo scope with `sent`/`delivered`/`read`/`acknowledged`/`resolved` tracking.
4. **No unified machine-readable SSSS activity log:** High-frequency operational events cannot be dumped into `PROJECT_TRACKER.md` without bloating human-readable trackers; an append-only SSSS event log is needed with deterministic milestone projection into `PROJECT_TRACKER.md`.
5. **No cross-repository dependency awareness:** Changes in shared plugins/libraries (`total-recall`, `tr-plugin-git`, `tr-plugin-project-manager`, etc.) do not notify active sessions working in dependent repositories.
6. **Stale observation & unverified rollout:** Local `attention-provider` snapshot is stale (`2026-12-18`), and `0.2.10` Mesh propagation + cloud `portfolio-observation` placement still require live verification.
