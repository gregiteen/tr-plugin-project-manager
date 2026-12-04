# Project Manager maintenance architecture

The owner repository contains the plugin manifest, CLI and authored `skills/project-manager` skill. The npm lockfile records the resolved dependency versions. Local `.agent/` assets are installed by Total Recall and stay on the machine. GitHub hosts the private source repository.

## Portfolio orchestration

Project Manager uses Total Recall's brain registry and reads the five Markdown documents in each registered checkout. Documents are scoped to the checkout and treated as project evidence. Metaharness owns worker admission, execution, review, and landing. The Project Manager controller serializes its dispatches, writes its job ledger through the native SSSS state store, and re-reads the project tracker after terminal jobs. A terminal failure, waiting approval, or uncertain dispatch is visible alongside the project. The native Home uses the read-only status operation.

## Durable Repository Verification Gate

The gate is a selected-project workflow, not a portfolio run. It uses `metaharness.mjs` to identify and inspect the exact Metaharness job, then verifies the repository checkout against the five project documents. The checkout fingerprint covers the repository's regular files and in-repository symlink targets while excluding Git metadata, installed dependencies, and Total Recall's generated `.agent/` state; unreadable or escaping symlinks fail closed. The project-suite fingerprint covers the exact five project documents, except the tracker's `Action Log` section, which is append-only verification history and would otherwise invalidate its own receipt. The task checklist, headings, status, audit, requirements, design, and plan remain fingerprinted. A verification receipt records those fingerprints, repository and project identity, job ID and terminal state, timestamp, verifier version, and the pass/fail result.

Receipts and terminal job state are persisted through the existing native `PluginStateStore` under the Project Manager plugin namespace. Validation recomputes the fingerprints from the current repository and suite. Missing fields, invalid data, unreadable checkout state, unknown verifier versions, job identity mismatch, or any fingerprint mismatch returns unverified and blocks project completion. Restart recovery re-reads the SSSS state, inspects recorded Metaharness jobs through the same client, writes terminal outcomes idempotently, and revalidates receipts before reporting project completion. A terminal job with an unreadable or mismatched checkout is durably recorded as failed verification; it is never upgraded by an agent's successful process exit alone.

Tracker evidence parsing accepts the four-column owner Action Log and the established five-column form; both supply their result/evidence text in the last column.

SSSS state mutations remain inside the native store's validation, idempotency, and mutation-guard contract. No raw JSON receipt file or second scheduler is introduced. The gate does not select harnesses or models, dispatch across the portfolio, or override operator holds.

Any job-branch commit is handled by Metaharness after its goal check. The gate does not push, publish, deploy, or perform release landing without separate authorization.
