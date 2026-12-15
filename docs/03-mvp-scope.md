# v0.1 MVP scope
## Objective
Prove one end-to-end workflow: import supported GSTR-2B and purchase-register CSVs, reconcile transparently, manage exceptions and export traceable workpapers.

## Included
Organization authentication/membership; client workspaces and owner/admin/reviewer/preparer/viewer roles; CSV upload/validation/import history; deterministic versioned reconciliation; exact/partial/missing/duplicate/needs-review categories; field comparisons and source lineage; exception queue, assignment, comments, status and audit; run history and exports.

## Excluded
GST filing; ITC eligibility decisions; AI agents; banking; payment execution/holds; supplier messaging; ERP connectors; autonomous tax decisions; GST portal password/OTP collection or scraping; accounting-ledger replacement.

## Acceptance
Document supported schemas/limits; CA-reviewed synthetic corpus; reproducible rules; measure false positives/negatives; tenant isolation and upload security tests; restore drill; privacy/terms review. Never use taxpayer data in development or test environments.
