# Project Manager

Project Manager reads project docs across registered repositories and keeps dispatching unfinished work to Metaharness. The coordinator checks the landed tracker after each job and continues when verified work remains.

## Run the portfolio

```sh
total-recall project-manager status --json
total-recall project-manager plan
total-recall project-manager run --execute
```

Use `--repo` and `--project` to narrow the scope. Add `--once` for one reconciliation pass. Restarting the command resumes from the saved Metaharness job IDs. Outstanding blockers produce a nonzero foreground exit. The status command includes each blocker. If several historical parents still hold a project, status shows the first outstanding receipt and lists the other active attempts in JSON.

Select the coordinator that has the registered checkouts and runs the Total Recall daemon. Place the plugin task there with `total-recall automations place project-manager --node <recorded-hostname> --task reconcile`. Run `run --execute`, `reconcile`, and `stop` on that node. Without a campaign the scheduler only reconciles existing job receipts. To arm automatic dispatch, invoke `run --execute --background` on the coordinator. `stop` pauses automatic dispatch and leaves in-flight jobs under Metaharness control.

Each new submission first claims the project in the coordinator's SSSS portfolio ledger, appends a structured `project-manager.event.v1` event envelope to the coordinator's append-only SSSS `events` ledger, and submits to Metaharness at `--priority background` so mission, critical, high, and normal work drains ahead of bulk portfolio runs. Metaharness-owned repositories are excluded fail-closed (`direct-only`) so they are never dispatched through Metaharness. An active project holds its repository across registered aliases. A scoped run checks receipts for those repositories, including sibling projects that hold a repository. Confirmed pre-launch admission refusals (`launchPrevented`) settle as `refused` and release the repository claim; uncertain launch errors stay `dispatching` with their correlation title until reconciled. Quota recovery, review, and an unresolved launch receipt keep that claim even after `stop` or `--retry-blocked`. Use the original job ID with `total-recall meta-harness watch <job-id> --json` to follow its outcome.

For rollout, retire other Project Manager writers and preserve the existing portfolio ledger and Metaharness parent receipts on the selected node. The atomic claim applies to commands sharing that coordinator's local SSSS document. Keep one placement across the mesh. Before transferring authority, stop the campaign, quiesce the old writer, and account for its outstanding parent receipts and launch marks on the destination.

Project Manager honors paused work and keeps archived work closed. The CLI and Home distinguish verification gaps, missing scope, direct-only exclusions, cancellations, holds, waiting receipts, and failure ownership (`failureOwnership`, `failureOwner`, `failureKind`, and stable `incidentId`). JSON consumers can use `statusCounts`, `failureOwnership`, project `status`, `statusLabel`, `failureOwner`, `failureKind`, and `incidentId`, plus the separate `jobCounts`, `job`, and `execution` fields. The existing `state` and `totals` fields retain their routing meanings. New completion requires the full five-file suite, a completed audit, checked tasks including verification, and a recorded verification result in the completed folder.

When Metaharness is disabled, Project Manager preserves existing claims and declines new work. The next scheduled pass can read those receipts when the dependency is enabled again.

## Sharing

Offer it to your other Total Recall nodes over the mesh:

```bash
npx total-recall plugin share project-manager
```

Peers install it with `npx total-recall plugin install peer:<this-node>/project-manager`.

## Features

- **Identifier**: `project-manager`
- **Version**: 0.2.0
- **Use case**: project management
- **CLI Command**: `npx total-recall project-manager`

## Using this from an agent

Use `plan` to read the pending work and `run --execute` to coordinate explicitly authorized work. Check `status` for job IDs, current tracker state, and reasons a project could not advance. Project Manager uses the shared Total Recall registry, Auth-backed host UI, and Metaharness job records.

## Authoring generative UI

Keep a bespoke `DESIGN.md` at the plugin root. Describe the palette, typography, layout, interaction and accessibility. Work with the user on the design and assets. Package this file and the authored blocks with the plugin.

Author one SSSS Markdown document per reusable block at `ui/chunks/<id>.md`. Use `type: ui-chunk:chunk`, the manifest ID as `plugin`, the filename stem as `id`, a `title`, `description`, ISO `timestamp`, meaningful `intents` and supported `surfaces` from `page`, `left`, `right` and `bottom`. Optionally list supported `sizes` from `glance`, `compact`, `regular` and `wide`. The default is `regular`. Use raw HTML for the body.

Declare the native workspace entry in `ui.home` and its design in `ui.design_tokens`. Bind each block to exact manifest operation names in `operations` and verified fields in `data` using `operation:/json/pointer`. Declare browser-safe inputs so users can run the operation in place. Use a native `panel` for specialized editable controls. Keep credentials and private data out of routing metadata.

Find the extension with `total-recall plugin chunks registry` and verify each block with `total-recall plugin chunks validate <file>`. Compare `total-recall plugin chunks coverage --plugin <id>` with the owner inventory. Use `total-recall plugin chunks <intent> --surface <surface>` to find blocks. Add `--decision` to request an explicit typed choice. The result identifies a block by its stable `plugin:id`.

Keep packaged defaults in the owner repository. Users can choose and arrange installed blocks, provide their own HTML and edit the design with their agent. Submit broadly useful owner changes to the plugin repository.

An agent can author any additional SSSS block for an enabled plugin. For a task-specific block, use `total-recall plugin chunks add <id.md> --plugin <owner> --brain <brain> --json` to validate and publish it. Read the result back by its stable `owner:id` key.

For contextual selection, use `total-recall decision compose --plugin <owner> --intent <intent> --page <id> --title <title> --brain <brain>`. For exact placement, use `total-recall plugin chunks page <id> <owner:block>... --title <title> --brain <brain>`. To edit an existing page, read it with the same command without block keys, then pass its complete ordered keys and `--revision <version>` instead of `--title`. Reopen the saved page and verify each workflow against real data.

## One master project per repository

Each repository is worked through one open master project. When a repository holds two or more open projects, `run` first sends a documentation-only consolidation job: it analyzes the code and every open project, writes `<REPO>_MASTER` with a ledger that maps every open task once, and moves the originals to `docs/projects/archived/` with an `ARCHIVED.md` pointer. Every job, consolidation or project, runs analysis and documentation before any source change. Every eligible repository is dispatched in the same pass; Metaharness decides admission and capacity.
