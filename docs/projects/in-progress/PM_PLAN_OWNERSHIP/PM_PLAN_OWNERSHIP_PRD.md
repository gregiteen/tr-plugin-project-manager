# Project Manager plan ownership requirements

- Keep canonical project claims keyed to the registered source. Resolve plan ownership from canonical containment, Git root, tracked plan files and checkout identity. Accept real nested companion checkouts and explicitly registered compatible links. Reject unsafe, missing and ambiguous ownership.
- Show affected owner and inputs when live work would be lost, omitted or overwritten. Preserve dirty contents in their original checkout.
- Consolidate entirely in the plan repository with paths relative to its Git root. Give planner and workers the registered source and project brain, with source and tests as read-only evidence for docs work.
- Split docs and source dispatches for mixed work. Require verified docs landing at the selected owner before starting source, including after restart, retries and undo. Preserve legacy claims and surface unsupported Metaharness contracts.
- Verify implementation against actual Git fixtures and ordinary scheduling with a controlled runner, then run the configured full gates on the Mac mini.
