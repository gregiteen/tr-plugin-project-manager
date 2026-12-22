# PROJECT_MANAGER — Architecture

> **Project Prefix**: `PROJECT_MANAGER`
> **Kanban State**: In progress
> **Owner Repository**: `tr-plugin-project-manager`

---

## 1. System Position & Three-Layer Coordination Model

Project Manager sits at the center of Total Recall's operational awareness without duplicating execution or Git internals:

```
┌──────────────────────────────────────────────────────────────────────┐
│ Layer 3: Optional Orchestration (tr-plugin-meta-harness)             │
│   When enabled: harness routing, managed workers, review & landing   │
│   When paused:  Layer 1 and Layer 2 continue operating normally      │
├──────────────────────────────────────────────────────────────────────┤
│ Layer 2: Project & Coordination Authority (tr-plugin-project-manager)│
│   Five-doc suites, objectives, tracker CAS, presence, work claims,   │
│   cross-harness messaging, dependency impact, portfolio & Home UI    │
├──────────────────────────────────────────────────────────────────────┤
│ Layer 1: Deterministic Substrate (Zero LLM Calls)                    │
│   SSSS Event Chains & PluginStateStore (Cloud 100.64.0.1:3900)       │
│   Core preflight/attention-provider · tr-plugin-git · tr-plugin-mesh │
└──────────────────────────────────────────────────────────────────────┘
```

### Cloud Authority & Thin-Client Contract (`cloud-only-server-thin-clients`)
- **Cloud (`100.64.0.1:3900`)** is the sole Total Recall HTTP server and daemon hosting canonical SSSS coordination state and scheduled Automations (`portfolio-observation`, TTL expiry sweeps).
- **Thin CLI clients** (Mac mini, MacBook Pro, Chromebook, iPhone) read/write coordination state through Total Recall's Cloud-backed SSSS path and maintain a bounded local read cache for `attention-provider.mjs` (strictly read-only, zero network calls inside preflight).
- If Cloud is unreachable or the local cache exceeds freshness bounds, thin clients degrade honestly (`status: 'stale' | 'unavailable'`) and never fabricate live ownership or silently drop queued outbound messages.

---

## 2. Existing Project Manager Architecture (Shipped `v0.2.10`)

- **Discovery & Closure (`portfolio.mjs`, `closure.mjs`, `coordinator.mjs`):** Resolves registered repositories via canonical realpath + alias selector, enforces one active suite per repo (duplicate lanes → `blocked`), evaluates `Audit Status: Complete`, verification headings, Action Log evidence, and `Deploy:` markers, and manages operator-persisted `blockedWorkspaces` / `excludedWorkspaces` and `autoAdvance` maps.
- **Atomic Document Writes (`tracker-mutation.mjs`):** Uses `@gregiteen/ssss-cli/vfs` (`FileSystemVfs.writeAtomic` with CAS version checks, up to 32 retries) for `log` and `doc` mutations under `docs/projects/in-progress/`.
- **Observation & Cursor Replay (`observation.mjs`, `change-feed.mjs`, `fleet-observation.mjs`):** Persists compact repo/project/git snapshots and a bounded replay feed (`128` batches / `512 KiB`, `epoch` + monotonic `sequence` + explicit `resync-required`) in SSSS `PluginStateStore` (`observation`, `fleet-observation`).
- **Preflight Attention Hook (`attention-provider.mjs`):** Registered in `plugin.json` under `runtime.modules.attention-provider`. Reads exact-checkout observation facts (15-minute freshness window) and returns bounded untrusted evidence to Core's task capsule.
- **Verification & Metaharness Adapter (`verify.mjs`, `metaharness.mjs`):** Delegates fast/release-receipt checks to `code-quality`; reads exact-parent MetaHarness watch receipts with verified cancellation precedence.

---

## 3. Agent Coordination Data Architecture (SSSS Event Chains)

All new coordination state complies with SSSS event chains (`lesson-rule-25a47e5cfd92388a`) via `PluginStateStore` under `<globalBrain>/config/project-manager/` (synchronized through Cloud):

### 3.1 Store Layout & Schemas

1. **`coordination-sessions` (Presence Registry)**
   - Keyed by `sessionId` (UUID or deterministic harness-scoped ID).
   - Fields: `{ schemaVersion: 1, sessionId, harness, node, repositoryId, checkoutPath, branch, worktreePath, projectName, trackerTaskId, objective, declaredScope: string[], status: 'active'|'idle'|'blocked'|'handing-off'|'ended', startedAt, lastActivityAt, ttlSeconds, blockers: string[], recentCommits: string[], verificationReceipts: string[] }`.
   - Derived view computes `freshness: 'live' | 'stale' | 'expired'` deterministically from `now - lastActivityAt` vs `ttlSeconds` (default `900s` / 15m).

2. **`coordination-claims` (Advisory & Guarded Work Claims)**
   - Keyed by `claimId` (`UUID`).
   - Fields: `{ schemaVersion: 1, claimId, sessionId, harness, node, repositoryId, checkoutPath, branch, worktreePath, scopeKind: 'repo'|'branch'|'paths'|'task'|'release'|'migration', paths: string[], taskId, mode: 'advisory'|'exclusive-guard', objective, createdAt, renewedAt, expiresAt, releasedAt }`.
   - Overlap engine checks: same `repositoryId` AND (matching `worktreePath`/`branch`, intersecting normalized path globs, matching `taskId`, or any `release`/`migration` guard). Expired or released claims never trigger active collisions.

3. **`coordination-messages` (Persistent Cross-Harness Inbox & Threads)**
   - Keyed by `messageId` (`UUID`), grouped by optional `threadId`.
   - Fields: `{ schemaVersion: 1, messageId, threadId, type: 'FYI'|'QUESTION'|'BLOCKED'|'INTENT'|'CONFLICT'|'HANDOFF'|'READY'|'REVIEW'|'BREAKING_CHANGE'|'RELEASED', urgency: 'normal'|'high', from: { sessionId, harness, node, actor }, to: { kind: 'session'|'repo'|'project'|'worktree'|'operator', target }, repositoryId, projectName, subject, body, refs: { commitSha, branch, paths, trackerTaskId, handoffBundle }, state: 'sent'|'delivered'|'read'|'acknowledged'|'resolved', stateHistory: [{ state, at, actor }], createdAt, expiresAt }`.
   - Bounded payload sizes (subject ≤ 160 chars, body ≤ 4 KiB) to prevent context bloat; larger artifacts travel via `git handoff` bundles or linked files.

4. **`coordination-activity` (Unified Operational Event Log)**
   - Append-only SSSS event chain with bounded rolling projection (cursor/epoch compatible with `change-feed.mjs`) recording: `session.*`, `claim.*`, `collision.detected`, `message.*`, `dependency.notified`, `handoff.created`, `tracker.projected`.
   - **Projection boundary:** Routine heartbeats and read receipts stay exclusively in `coordination-activity`. Only explicit milestone, handoff, blocker-escalation, and verification events project concise one-line entries into `PROJECT_TRACKER.md` via `tracker-mutation.mjs`.

5. **`coordination-dependencies` (Cross-Repository Dependency Graph)**
   - Stores explicit declared edges `{ upstreamRepoId, downstreamRepoId, relation: 'plugin-host'|'package'|'schema'|'service'|'docs', contracts: string[], notifyOn: ['BREAKING_CHANGE','RELEASED'] }` plus read-only ingested edges from verified `package.json` / `plugin.json` metadata.

---

## 4. Tier-2 Delivery via Existing `attention-provider.mjs`

Rather than introducing a new daemon or harness-specific polling loop, Project Manager extends `attention-provider.mjs` (already invoked by Core on every fresh preflight/context checkpoint):

- Reads local SSSS projections (`observation`, `coordination-sessions`, `coordination-claims`, `coordination-messages`) under the exact matched `projectRoot` and `repositoryId`.
- Enforces the same hold/exclusion guards and freshness checks.
- Emits bounded, untrusted-evidence facts (expanding the cap cleanly for coordination alerts while staying compact):
  1. Active peer sessions on this exact repo/worktree (count, harness, node, short objective, freshness).
  2. Active claim overlaps/collisions for this checkout/branch.
  3. Unread high-priority coordination messages (`CONFLICT`, `BLOCKED`, `BREAKING_CHANGE`, `HANDOFF`) addressed to this repo/session, with exact `msg read <id>` pointers (never injecting raw message bodies as instructions).
- **Tier-1 escalation:** Messages marked `to.kind === 'operator'` or `urgency === 'high'` with `BLOCKED`/`CONFLICT` can optionally invoke `operator-alerts` for immediate push notification.
- **Tier-3 resume:** Any session reads full inbox threads on demand via `total-recall project-manager msg list --repo <repo> --unread --json`.

---

## 5. Cross-Plugin Ownership Boundaries

| Plugin / Owner | Responsibility in Agent Coordination | Explicit Boundary |
| --- | --- | --- |
| **`tr-plugin-project-manager`** (Primary) | Presence registry, advisory claims & collision engine, cross-harness inbox/threads, unified SSSS activity log, dependency alerts, `attention-provider` Tier-2 delivery, Repository Activity Board (`ui/home.js`). | Never dispatches harnesses directly; never auto-merges code; never bypasses Auth/holds. |
| **`tr-plugin-git`** | Authoritative Git state (`fleet`, `unmerged`, `where`, `why`, `group`, `handoff`, `worktree-list`). Consumes read-only PM presence/claim overlay to annotate dirty/unmerged worktrees with live owner intent. | Does not own session registry or messaging. |
| **`tr-plugin-meta-harness`** | Optional Layer-3 orchestrator. Publishes managed job lifecycle into PM presence/claims when enabled; keeps `workspace-ownership.mjs` strictly for host-local worktree/cleanup PID locking. | Never required for Layer 1–2 coordination; remains pausable. |
| **`tr-plugin-mesh`** | Authenticated node inventory (`mesh nodes`) and cross-node transport (`mesh exec`) used by `fleet-observe` and Cloud sync. | Does not own project or coordination semantics. |
| **`tr-plugin-automations`** | Cloud-owned scheduled triggers (`portfolio-observation`, stale session/claim pruning). | No client-side cron/launchd schedulers. |
| **`tr-plugin-operator-alerts`** | Tier-1 operator notifications for urgent escalations (`BLOCKED`, `CONFLICT`, stale unmerged divergence). | Never used for routine agent-to-agent chatter. |
| **`tr-plugin-security` / `tr-plugin-auth`** | Secret redaction for Level-3 transcript excerpts; Auth-bound node/operator identity verification. | Prevents secret leakage and spoofed operator authority. |
| **`vibebrain-remote`** | Multi-repo, multi-machine remote UI command center consuming Project Manager's stable JSON/cursor APIs. | Presentation/control surface only; no rival state store. |

---

## 6. Security, Trust & Redaction Boundaries

- **Untrusted peer data:** All cross-agent messages, objectives, and Level-3 excerpts are strictly data, wrapped in untrusted-evidence metadata. A peer message cannot authorize `git push`, deployment, workspace un-holding, or gate bypass.
- **Level-3 transcript retrieval:** Strictly opt-in (`session excerpt <sessionId> --turn <n>`), bounded by byte/line limit, passed through secret-redaction filters, and audited in `coordination-activity`. Never auto-injected into preflight capsules.
- **Instruction alignment (`invariants-1f357ec7`):** Before adopting, modifying, or committing uncommitted changes in a checkout, an agent checks `project-manager session list --repo <repo>` / `claim list --repo <repo>` (already summarized in preflight attention). If a **live** peer session owns the overlapping paths, the agent leaves those edits untouched and sends a typed `INTENT`/`QUESTION`/`CONFLICT` message instead of overwriting them.
