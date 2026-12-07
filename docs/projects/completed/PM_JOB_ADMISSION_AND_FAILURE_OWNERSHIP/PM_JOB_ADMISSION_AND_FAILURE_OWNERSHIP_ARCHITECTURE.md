# PM_JOB_ADMISSION_AND_FAILURE_OWNERSHIP — Architecture

Derived from `PM_JOB_ADMISSION_AND_FAILURE_OWNERSHIP_AUDIT.md` and `PM_JOB_ADMISSION_AND_FAILURE_OWNERSHIP_PRD.md`.

## Admission boundaries

1. **Repository admission (`portfolio.mjs`):**
   - `isDirectOnlyRepository(repoPath)` inspects `plugin.json` (`id === 'meta-harness'`) and `package.json` (`name === 'meta-harness' || name === 'tr-plugin-meta-harness'`) in the resolved checkout root, failing safe on missing or unreadable metadata.
   - For direct-only repositories, non-completed projects are marked `state: 'blocked'`, `issue: 'direct-only'`, and `reason: 'Metaharness-owned repositories must be worked directly and are excluded from automated Metaharness dispatch.'`. Completed verified projects remain `complete`.
2. **Launch admission (`metaharness.mjs` & `coordinator.mjs`):**
   - `metaharnessClient.start(repo, brief, title)` invokes `meta-harness orchestrate` with `--priority background` alongside `--title`, `--cwd`, `--execute`, `--background`, `--gate`, `--tier full`, `--auto-review`, and `--json`.
   - `start()` inspects the structured JSON reply before throwing:
     - When `result.job` is confirmed and `result.background === true` (or `result.held === true` / `result.queued === true`), return `{ id: result.job, state: (result.held || result.queued) ? 'waiting' : 'running', priority: 'background', failureKind: result.failureKind ?? (result.held ? 'host-capacity' : null), reason: result.error ?? null }`.
     - When `result.launchPrevented === true` without a live job, return `{ id: null, state: 'refused', launchPrevented: true, priority: 'background', failureKind: result.failureKind ?? 'admission-unavailable', reason: result.error || 'Metaharness refused job admission before launch.' }`.
     - Otherwise throw an error (uncertain launch), which `coordinator.mjs` records on the `dispatching` attempt so restart recovery reconciles by `title`.
   - `coordinator.mjs` accepts either the new structured launch receipt or a legacy string job ID from injected test doubles.

## Failure ownership model (`coordinator.mjs` & `metaharness.mjs`)

- `metaharnessClient.inspect(id)` propagates `failureKind` (from `parent.failureKind`, `parent.reason`, `progress.status?.result?.failureKind`, or `exactJob(id)?.result?.failureKind`) and `needsReview` / `waitingOnOperator` hints in its returned observation object.
- `classifyFailureOwnership({ state, issue, code, failureKind, needsReview, waitingOnOperator })` deterministically assigns `failureOwner`:
  - `operator`: `issue === 'direct-only'`, `issue === 'on-hold'`, `state === 'cancelled'`, `code === 'canceled'`, `needsReview === true`, `waitingOnOperator === true`, or `failureKind` in `['auth', 'not-ready']`.
  - `metaharness`: `state === 'dispatching'`, `state === 'refused'`, `failureKind` in `['quota', 'host-capacity', 'circuit-breaker', 'review-unavailable', 'landing', 'lost', 'admission-unavailable', 'peer-admission', 'transport', 'process']`, or `state === 'waiting'` without an operator wait.
  - `project`: `issue` in `['needs-verification', 'needs-scope', 'duplicate', 'invalid-folder']`, `failureKind` in `['gate', 'agent', 'brief', 'limit', 'model', 'no-progress']`, or terminal `state === 'failed'` / `code === 'blocked'`.
  - `project-manager`: coordinator-level errors or fallback when an internal plugin error occurs.
- `incidentIdentity(claimKey, revision, kind)` computes `pm:${sha256(claimKey).slice(0, 12)}:${String(revision || 'none').slice(0, 8)}:${kind}` for stable incident correlation across restarts.
- `portfolioReport` aggregates `failureOwnership: { operator, metaharness, project, 'project-manager' }` across non-complete projects and attaches `failureOwner`, `failureKind`, and `incidentId` to each affected project and `priority`, `failureKind`, `failureOwner` to each job summary.

## Native SSSS state and event envelopes (`cli.mjs` & `coordinator.mjs`)

- State document: `PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'portfolio'), 'project-manager')` (`plugin-store:state`, compare-and-swap via `expectedVersion`).
- Event ledger: `PluginStateStore(path.join(globalBrainDirFor(), 'config', 'project-manager', 'events'), 'project-manager')` (`plugin-store:ledger`, append-only JSONL segments).
- `recordEvent(eventStore, payload)` constructs a validated `project-manager.event.v1` envelope with `{ schema, id, timestamp, plugin: 'project-manager', node, kind, project, claimKey, repo, revision, jobId, title, state, priority, failureKind, failureOwner, incidentId, reason }` and appends it via `eventStore.append(envelope)` whenever an `eventStore` is provided.
- Event kinds: `claim.committed`, `job.admitted`, `job.held`, `job.refused`, `job.uncertain`, `job.observed`, `job.settled`, `failure.owned`.
- Writes fail closed: if `store.write()` or `eventStore.append()` throws, the pass aborts without swallowing the persistence error.

## Surface alignment

- `cli.mjs`: wires `eventStore` into `runPortfolio`, passes resolved coordinator hostname into event envelopes and blockers, and includes `failureOwnership`, `failureOwner`, `failureKind`, and `incidentId` in `outputReport`.
- `ui/home.js`: renders `Direct work only`, shows `Owner: <failureOwner>` on blocked/waiting/failed projects, and surfaces `failureOwnership` summary when present.
- `ui/chunks/portfolio.md`: binds `status:/failureOwnership` and `status:/statusCounts` alongside `status:/totals` and `plan:/next`.
- `README.md` and `skills/project-manager/SKILL.md`: document `--priority background`, direct-only exclusion, failure ownership, and the SSSS event ledger.
