# Finance Helper

**India-first CA practice reconciliation workspace · v0.1 clean rebuild**

Finance Helper organizes client work, supported reconciliation imports, explainable differences, exception review and workpaper exports.

> Current state: responsive synthetic-data demo and stateless preview API. Not approved for taxpayer or production data.

## What is in this repository
- `apps/web` — React + TypeScript responsive website.
- `apps/api` — FastAPI health and deterministic reconciliation preview.
- `database/migrations` — initial PostgreSQL relational schema and tenant RLS policy definitions.
- `docs` — product, UX, architecture, data, API, security, QA, operations and legal-review templates.
- `samples` — fabricated CSV fixtures only.

## Development
Follow [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). Start with [docs/README.md](docs/README.md).

## Product boundary
Included in the intended v0.1 workflow: client workspaces, supported CSV intake, deterministic reconciliation, exception review, run history and traceable workpaper export.

Excluded: GST filing, ITC eligibility decisions, AI agents, banking integrations, payment execution/holds, supplier messaging, ERP connectors and autonomous tax decisions.

## Current implementation boundary
The website stores demo client, exception and period-workspace state in browser localStorage. The API preview is stateless and does not persist data. Production OIDC, authenticated CRUD, database runtime, secure file storage/scanning, workers, backups, monitoring and deployment are not yet implemented. See [implementation status](docs/18-implementation-status.md).

## Security and legal documents
See [SECURITY.md](SECURITY.md). Legal and support drafts under `docs/legal/` are counsel-review templates, not approved notices or contracts.

## Data safety
Never commit credentials, real client records, GST records, bank data, payroll data or taxpayer identifiers. A green CI run is not evidence of production security, legal compliance, tax correctness or release authorization.
