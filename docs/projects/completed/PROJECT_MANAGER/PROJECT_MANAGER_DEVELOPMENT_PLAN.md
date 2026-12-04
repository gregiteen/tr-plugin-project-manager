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
