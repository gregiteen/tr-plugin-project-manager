# PM_DOCS_FIRST — Architecture

- Project Manager has one dispatch interface: `projectBrief(repository, project)` in `coordinator.mjs`, passed to `metaharness orchestrate`. The Metaharness orchestrator plans subtasks from that brief.
- The phases live in the brief as numbered, mandatory steps, so every orchestrator plan and every worker sees them. No second dispatch path is added.
- Enforcement in this release is the brief contract plus the required per-phase evidence in the result. Project Manager re-reads the landed docs after each run, so a run that skipped the docs phase shows no doc change.
