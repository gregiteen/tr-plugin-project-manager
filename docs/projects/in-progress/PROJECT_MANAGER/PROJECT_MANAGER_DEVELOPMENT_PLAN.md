# Project Manager maintenance plan

1. Verify the private origin and inspect the dependency changes.
2. Ignore the generated `.agent/` directory while preserving its files.
3. Run the configured full gate and record exact counts.
4. Commit the eligible maintenance changes, push to the private origin and verify the remote ref.
