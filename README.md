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

Each new submission first claims the project in the coordinator's SSSS portfolio ledger. An active project holds its repository across registered aliases. A scoped run checks receipts for those repositories, including sibling projects that hold a repository. Quota recovery, review, and an unresolved launch receipt keep that claim even after `stop` or `--retry-blocked`. Use the original job ID with `total-recall meta-harness watch <job-id> --json` to follow its outcome. When a launch has no confirmed job ID, the ledger retains its correlation title for later reconciliation.

For rollout, retire other Project Manager writers and preserve the existing portfolio ledger and Metaharness parent receipts on the selected node. The atomic claim applies to commands sharing that coordinator's local SSSS document. Keep one placement across the mesh. Before transferring authority, stop the campaign, quiesce the old writer, and account for its outstanding parent receipts and launch marks on the destination.

Project Manager honors paused work and keeps archived work closed. The CLI and Home distinguish verification gaps, missing scope, cancellations, holds and waiting receipts. JSON consumers can use `statusCounts`, project `status` and `statusLabel`, and the separate `jobCounts`, `job` and `execution` fields. The existing `state` and `totals` fields retain their routing meanings. New completion requires the full five-file suite, a completed audit, checked tasks including verification, and a recorded verification result in the completed folder.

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

Each registered source is worked through one open master. With two or more open projects, Project Manager prepares a docs-only job to map each open task to the master, preserve holds, and archive the originals with successor pointers. The job uses paths relative to the Git checkout that owns the plans. Tracked plans use the source checkout. A real private companion checkout at `docs/projects` uses its own root, with the matching `-projects` origin in the source namespace.

Use `plan --repo <name> --json` to see the selected stage, checkout and prelaunch blockers. Reconcile pending plan inputs in their owning checkout and preserve local edits before retrying. Project Manager keeps the registered source claim and the stage checkout in the portfolio ledger. Ordinary development requires a verified docs landing still present on the docs remote before any source stage starts. Separate owners also require a docs closeout to record the verified source work.

The installed Metaharness interface must preserve the source brain and restrict writes and landing to the selected checkout. Metaharness 0.5.54 keeps its existing source-root execution path. Project Manager reports a prelaunch blocker for separate owners until the runner supports those boundaries.
