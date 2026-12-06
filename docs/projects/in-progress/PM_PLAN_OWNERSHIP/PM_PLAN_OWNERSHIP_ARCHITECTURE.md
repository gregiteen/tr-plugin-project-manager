# Project Manager plan ownership architecture

- Resolve topology before reading suites. Discover Git owner, origin and committed input paths. Bind stages to that owner, canonical source and registered brain. Use conservative checks for conflicting locations, links and dirty inputs.
- The scheduler prepares an owner-relative assignment before claiming a launch. Persist its owner, stage and base alongside the canonical SSSS claim. Reconcile held jobs by the saved parent and keep their original scope.
- Normal development first requests a docs stage, then requires a validated owner-bound landing before requesting source work. Consolidation is terminal docs work. Recheck live remote state on retry to catch reverted plans. Use exact Git references and existing Metaharness receipts.
- For distinct owners, a verified source landing leads back to the docs owner to update the tracker. Project Manager binds the source receipt and commit as evidence for that stage. A held stage keeps its original owner even if a different checkout appears at the same pathname.
- Project Manager does not implement runner isolation or artifact snapshots. If the installed runner cannot admit a split assignment, expose its contract gap without submitting work. The same-root path uses existing Metaharness orchestration and real landing receipts.
