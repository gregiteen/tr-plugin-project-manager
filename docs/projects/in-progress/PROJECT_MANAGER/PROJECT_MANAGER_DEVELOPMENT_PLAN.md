# Project Manager maintenance plan

1. Verify the private origin and inspect the dependency changes.
2. Ignore the generated `.agent/` directory while preserving its files.
3. Run the configured full gate and record exact counts.
4. Commit the eligible maintenance changes, push to the private origin and verify the remote ref.

## Build Project Manager

1. Discover and classify registered project suites, including pending, in-progress, and verification work.
2. Integrate background Metaharness orchestration and monitor its durable job records. Persist intake, active jobs, and blocker evidence through SSSS and resume interrupted runs.
3. Expose portfolio status, preview, and the run loop through the CLI. Add the native status Home.
4. Verify discovery, partial progress, resumed operation, blocked jobs, and the completion condition. Run the repository's full gate on the Mac mini.

## Durable Repository Verification Gate — follow-up work

1. Verify the current owner checkout, existing `metaharness.mjs` behavior, SSSS `PluginStateStore` contract, and all five Project Manager documents. Record the scoped audit and design before source edits.
2. Implement repository and project-suite fingerprints plus structured receipts in native SSSS state. Exclude only Git metadata, installed dependencies, generated `.agent/` state, and the tracker's append-only `Action Log` section; fail closed on missing, invalid, stale, incomplete, or mismatched evidence.
3. Extend the existing Metaharness client with exact terminal details; record every terminal job outcome in durable state, including failures, and recover/reconcile persisted jobs after restart without duplicate dispatch.
4. Accept and test both four-column and five-column tracker Action Log evidence formats. Add focused regression coverage for fresh/stale/missing receipts, terminal success/failure recording, and restart recovery. Verify the owner entry points and run the full repository gate on the sanctioned Mac mini.
5. Record exact commands, exit statuses, source identity, receipts, and remaining blockers in the tracker. Keep the project in progress until all acceptance checks pass.
