# Project Manager status and reconciliation audit

**Audit status:** Complete

The December 5 Mac mini inventory reported 17 complete, 30 ready, 271 blocked, and 39 running. All 39 recorded jobs were waiting. Of the 271 blocked records, 203 were filed as completed without sufficient verification, 41 had canceled parents, 22 lacked scope, and five had a hold or document-structure issue.

The status report folds every unresolved parent into running and the Home renders that aggregate label. The coordinator returns idle whenever no dispatch campaign is armed, even with unresolved receipts. The host rejects Metaharness receipt or dispatch operations when the plugin is off. Starting or checking a campaign must distinguish Metaharness activation from its process health and keep any unresolved repository claim.

This change covers the plugin's reporting and reconciliation behavior. Historical project records, campaign scope, and Metaharness activation stay under their current owners.
