# Project Manager

Project Manager reads project docs across registered repositories and keeps dispatching unfinished work to Metaharness. The coordinator checks the landed tracker after each job and continues when verified work remains.

## Run the portfolio

```sh
total-recall project-manager status --json
total-recall project-manager plan
total-recall project-manager verify --repo <registered-repo> --project <project-folder>
total-recall project-manager run --execute
```

Use `--repo` and `--project` to narrow the scope. `verify` inspects one selected project's recorded terminal Metaharness job without dispatching work. It stores a receipt through native SSSS state and fails closed when the job or current suite/code state cannot be confirmed. Add `--once` for one reconciliation pass. Restarting the command resumes from saved Metaharness job IDs and revalidates their receipts. Outstanding blockers produce a nonzero foreground exit. The status command includes each blocker.

For unattended work, select the node that has the registered checkouts and runs the Total Recall daemon. Place the plugin task there with `total-recall automations place project-manager --node <node> --task reconcile`, and invoke `run --execute --background` on that node. The background campaign saves its scope before dispatch. `stop` disarms future reconciliation and leaves in-flight jobs under Metaharness control.

Project Manager honors paused work and keeps archived work closed. When a project is filed as completed and its verification receipt is missing or stale, the status view blocks completion. New completion requires the full five-file suite, a completed audit, checked tasks including verification, and a fresh receipt for the current checkout.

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
