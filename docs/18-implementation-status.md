# Implementation status — initial clean rebuild

## Implemented in repository
- Responsive React/TypeScript application with seven working navigation sections.
- Local synthetic client creation, search and status filtering.
- Local synthetic exception status workflow.
- Browser-side CSV parsing/validation for a documented basic schema.
- Deterministic matching preview with exact, partial, one-sided and duplicate-candidate classifications.
- Workpaper CSV export.
- FastAPI health and stateless preview endpoints.
- Initial PostgreSQL relational schema and fail-closed tenant RLS policy definitions.
- Automated web typecheck, unit tests, production build and API tests in GitHub Actions.
- Product, architecture, data, reconciliation, API, security, threat model, operations, QA, user and release documentation.

## Explicitly not implemented
Production OIDC, authenticated organization/client CRUD APIs, persistent repository layer, import commit pipeline, object storage/quarantine, malware scanning, background queue/workers, immutable persisted runs, persisted comments/assignments/audit, export authorization, backup/restore, monitoring/alerting, deployment configuration, CA validation, legal review and physical-device accessibility verification.

## Current verification
The CI run at the initial green baseline is linked from the repository Actions tab. It proves only the web typecheck/unit/build and API test jobs. It does not prove production security or operational readiness.
