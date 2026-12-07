# PM_JOB_ADMISSION_AND_FAILURE_OWNERSHIP — Requirements

Based on `PM_JOB_ADMISSION_AND_FAILURE_OWNERSHIP_AUDIT.md`.

## Requirements

1. **Background priority admission (A-01):** Every Project Manager `meta-harness orchestrate` dispatch must include `--priority background` and persist `priority: 'background'` on the ledger attempt so mission, critical, high, and normal jobs drain ahead of bulk portfolio work.
2. **Direct-only repository admission guard (A-02):** Portfolio discovery must fail closed on Metaharness-owned repositories (`plugin.json` `id === 'meta-harness'` or `package.json` `name` equal to `meta-harness` or `tr-plugin-meta-harness`), marking open projects with `state: 'blocked'`, `issue: 'direct-only'`, and `failureOwner: 'operator'` so Project Manager never submits Metaharness self-work through Metaharness. Completed projects remain complete.
3. **Structured launch admission outcomes (A-03):**
   - A confirmed background launch returns its job ID and sets `running`, or `waiting` when Metaharness reports a capacity hold (`held` or `queued`) with the job ID.
   - A confirmed pre-launch admission refusal (`launchPrevented: true` with no live job) settles the attempt as `refused` with `settledAt`, `launchPrevented: true`, `failureKind`, and `failureOwner`, releasing the repository claim so future passes are not stranded.
   - An uncertain launch failure (transport error, timeout, or missing confirmation without `launchPrevented`) keeps the attempt in `dispatching` with its correlation `title` and `failureOwner: 'metaharness'` so restart recovery resolves it via `metaharness.find(title)`.
4. **Failure ownership classification and attribution (A-04):**
   - Preserve `failureKind` from Metaharness `watch` and job results.
   - Classify every hold, refusal, cancellation, blocker, and project issue into an explicit `failureOwner` (`metaharness`, `operator`, `project`, or `project-manager`).
   - Generate a deterministic `incidentId` from canonical claim key, project revision, and failure code/kind so repeated observations and restarts preserve stable incident identity.
   - Keep Metaharness-owned recoverable holds (`quota`, `host-capacity`, `circuit-breaker`, `review-unavailable`, `needsLanding`, `recoverable`, `lost`) in `waiting` state under `failureOwner: 'metaharness'`; never misclassify them as terminal project failures.
   - Expose `failureOwnership` summary counts on the portfolio report and `failureOwner`, `failureKind`, and `incidentId` on each project and job projection while keeping existing `totals`, `statusCounts`, `jobCounts`, `state`, `status`, and `statusLabel` fields backward-compatible.
5. **Native SSSS state and event envelopes (A-05):**
   - Retain `config/project-manager/portfolio` as the compare-and-swap `plugin-store:state` document.
   - Append structured `project-manager.event.v1` envelopes to a native SSSS `plugin-store:ledger` (`config/project-manager/events`) via `PluginStateStore.append()` on claim commit, admission outcome, receipt observation, settlement, and failure-ownership attribution.
   - Fail closed if SSSS state or event-ledger persistence fails.
6. **Surface and documentation parity (A-06):** Update CLI JSON projections, `ui/home.js`, `ui/chunks/portfolio.md`, `README.md`, and `skills/project-manager/SKILL.md` so all admission rules, failure ownership fields, and SSSS ledger behaviors stay in sync.
7. **Verification:** Add unit and integration tests covering background priority, direct-only exclusion, pre-launch refusal vs uncertain launch, failure ownership classification, SSSS event-ledger persistence, and restart recovery. Pass `npm test`, `npm run validate`, and plugin verification checks.
