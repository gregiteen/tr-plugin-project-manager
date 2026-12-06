# Project Manager plan ownership development plan

1. Resolve registered source and Git docs ownership during discovery, preserving the established project identity and tracker state.
2. Prepare owner-relative stage briefs and provide checkout, source and brain bindings to the runner. Refuse unsafe inputs and unsupported split ownership before dispatch.
3. Persist stage provenance, verify owner-bound remote landing, and gate source work on current docs evidence. Exercise retries, held jobs, and undo.
4. Verify working behavior with Git fixtures and the configured Mac mini gates. Prepare the release metadata and verify external evidence when the harness has committed and landed the isolated work.

Revalidate plan inputs after runner admission and before invoking Metaharness. Test an edit during admission and confirm a refused launch leaves the edits intact and does not hold the canonical claim.

In a real Git fixture, revert a landed source change before scheduling the tracker update. Verify the tracker stays blocked and an explicit retry starts source work under the same owner and the approved docs landing.
