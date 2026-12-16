# Finance Helper

**India-first CA practice reconciliation workspace · v0.1 clean rebuild**

Finance Helper is a responsive workspace for managing client records, importing supported GSTR-2B and purchase-register CSV data, running deterministic reconciliation, reviewing exceptions and exporting traceable workpapers.

> **Current release state: development / synthetic-data only.** Google Identity Services sign-in and API ID-token verification are implemented in code, but no live Google OAuth client has been configured or provider-tested. Production database, secure raw-file storage/scanning and production deployment are not accepted. Do not enter real taxpayer or client information.

## Repository structure
- `apps/web` — React + TypeScript responsive website.
- `apps/api` — FastAPI API, Google ID-token/JWKS verification, workspace authorization and deterministic reconciliation.
- `database/migrations` — versioned PostgreSQL schema and tenant RLS policies.
- `scripts/migrate.sh` — ordered SQL migration runner with applied-version tracking.
- `scripts/check_database_security.py` — fail-closed audit of runtime role privileges and forced tenant RLS.
- `docs/19-database-hardening.md` — production database, backup and import-storage security gate.
- `Dockerfile.api`, `Dockerfile.web`, `nginx.conf` — production container definitions and SPA routing/security headers.
- `docs` — product, UX, architecture, data, API, security, QA, operations, user and legal-review documents.
- `samples` — fabricated CSV fixtures only.

## v0.1 workflow
1. Sign in with Google Identity Services using a Google ID token. The app requests basic identity/profile/email only; it does not request Gmail, Drive or Calendar access.
2. Create a practice workspace or select an active membership.
3. Create and select a client.
4. Import supported GSTR-2B and purchase-register CSVs. The browser validates files and sends normalized structured rows; raw files are not uploaded.
5. Run a persisted, deterministic reconciliation.
6. Review and update exception status/assignment.
7. Export a CSV workpaper generated from persisted results.
8. Owners/admins can review existing team members and manage permitted roles.

## Product boundary
Included: client workspaces, supported CSV intake, deterministic reconciliation, explainable differences, exception review, run history, team roles, audit events and workpaper export.

Excluded: GST filing, ITC eligibility decisions, AI agents, banking integrations, payment execution/holds, supplier messaging, ERP connectors and autonomous tax decisions.

## Development
See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) and [docs/README.md](docs/README.md). Run web/API tests and apply migrations only to an isolated development database. Google Identity and deployment variables are documented in [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Current boundaries and release blockers
- Google Identity Services browser integration and API verification of Google ID-token signature, issuer, audience, expiry and verified-email claim are implemented, but no live Google OAuth client has been configured or tested.
- PostgreSQL migrations and tenant RLS policies exist; CI tests cross-tenant read/write denial. A production runtime role, grants, connection configuration and independent RLS review remain unverified.
- Structured invoice rows are persisted. Raw-file quarantine, private object storage, malware scanning and upload-size controls are not implemented.
- Team member role changes exist; invitation, acceptance and email delivery do not.
- Exception comments/history and background workers do not exist.
- Monitoring, alerting, backup/restore, production hosting and incident response are not deployed.
- Physical Android, screen-reader and accessibility testing has not been completed.
- Independent CA validation and qualified Indian legal/privacy review are outstanding.

Any release with these critical gates open is **NO-GO for real taxpayer/client data**. Read [docs/18-implementation-status.md](docs/18-implementation-status.md) and [docs/15-release-checklist.md](docs/15-release-checklist.md).

## Security and data safety
Use synthetic records only. Never commit credentials, real client records, GST records, bank data, payroll data or taxpayer identifiers. Vite `VITE_*` values are public browser configuration, never secrets. A passing CI run is not proof of production security, tax correctness, legal compliance or release authorization.
