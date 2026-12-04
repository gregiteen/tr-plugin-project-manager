# Project Manager maintenance architecture

The owner repository contains the plugin manifest, CLI and authored `skills/project-manager` skill. The npm lockfile records the resolved dependency versions. Local `.agent/` assets are installed by Total Recall and stay on the machine. GitHub hosts the private source repository.

## Portfolio orchestration

Project Manager uses Total Recall's brain registry and reads the five Markdown documents in each registered checkout. Documents are scoped to the checkout and treated as project evidence. Metaharness owns worker admission, execution, review, and landing. The Project Manager controller serializes its dispatches, writes its job ledger through the native SSSS state store, and re-reads the project tracker after terminal jobs. A terminal failure, waiting approval, or uncertain dispatch is visible alongside the project. The native Home uses the read-only status operation.
