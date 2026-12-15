# Finance Helper

**India-first CA reconciliation operations workspace · v0.1 rebuild**

Finance Helper helps CA practices organize client work, import supported reconciliation files, review explainable differences, assign exceptions and prepare traceable workpapers.

> Development status: clean rebuild. Synthetic data only. Not approved for taxpayer or production data.

## Product boundary

Included in v0.1: organization workspace, client directory, team roles, tax-period workspaces, supported CSV import and validation, deterministic reconciliation, exception assignment/comments/status, run history, audit events and CSV workpaper exports.

Excluded: GST filing, ITC eligibility decisions, GST portal credential collection/scraping, banking integrations, payment execution/holds, outbound supplier messaging, ERP connectors and autonomous AI/tax decisions.

## Repository layout

- `apps/web` — responsive React + TypeScript web application.
- `apps/api` — FastAPI application and domain services.
- `database` — versioned PostgreSQL schema and migrations.
- `docs` — product, UX, architecture, API, security, QA and operations documentation.
- `samples` — fabricated CSV fixtures only.

## Development

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for setup and commands.

## Documentation

Start at [docs/README.md](docs/README.md). The product scope is in [docs/03-mvp-scope.md](docs/03-mvp-scope.md).

## Safety

Never commit credentials, real client data, GST records, bank data, payroll data or taxpayer identifiers. A successful build or automated test is not a production security, legal, tax or operational approval. Production use requires independently reviewed controls and authorization.
