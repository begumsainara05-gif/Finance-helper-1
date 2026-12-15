# Implementation status — clean rebuild

## Implemented in the repository
- Responsive React/TypeScript website with dashboard, clients, reconciliation, exceptions, reports, team and settings sections.
- Synthetic demo mode with browser-local persistence separated from authenticated mode.
- Browser OIDC Authorization Code + PKCE (S256), state/nonce validation, RS256 ID-token verification, in-memory access-token handling and sign-out.
- API access-token verification using configured issuer, audience and JWKS; unauthenticated preview is disabled unless the API is explicitly in development mode.
- First-owner workspace creation for verified identities and active workspace selection.
- Authenticated client list/create/status, role-gated client status controls, structured CSV-row imports, persisted reconciliation runs/results, exception list/status/active-member assignment, CSV exports, team directory/role changes and audit-event APIs.
- Active-membership and role checks; tenant context is set transaction-locally for PostgreSQL requests.
- SQLAlchemy models and ordered PostgreSQL migrations for organizations, users, memberships, clients, imports, source records, runs, results, exceptions and audit events.
- PostgreSQL row-level security policies on organization-owned data tables.
- Tracked migration runner at `scripts/migrate.sh`, with `public.schema_migrations` version tracking.
- Structured import validation, SHA-256 payload fingerprinting, organization-scoped idempotency and changed-payload replay conflict detection.
- Deterministic reconciliation with persisted run metadata, result explanations, exception creation, active-member assignment, status updates and audit records.
- Formula-safe authenticated CSV export generated from persisted results.
- Team role/status changes with role hierarchy, self-change restrictions and last-active-owner protection.
- Root `package-lock.json` is committed (lockfile v3); `package.json` pins npm 10.9.9 and CI uses `npm ci` instead of floating `npm install`. A GitHub Actions workflow regenerates and commits the lockfile when the root manifest changes.
- CI includes web typecheck/tests/build, Python dependency audit/API tests, PostgreSQL 16 cross-tenant RLS read/write integration tests, tracked migration application/idempotent rerun, production container builds and container health/SPA-route smoke tests. API tests also cover viewer denial for team/exception mutation and CSV formula-injection neutralization.
- Product, architecture, data, reconciliation, API, security, threat model, operations, QA, user, release and counsel-review legal template documents.

## Latest verified automated run
- Workflow: https://github.com/begumsainara05-gif/Finance-helper-1/actions/runs/49552387962
- Exact commit tested: `5ecc89a50487cd4e6ba94d443a24105b9af28027`
- Result: **success** — `npm ci`, npm audit, frontend typecheck/tests/build, Python dependency audit, API tests, PostgreSQL 16 tenant-isolation tests, migration application/idempotent rerun, production container builds and container health/SPA-route smoke tests all passed.

## Not implemented or not verified
- Live OIDC provider tenant/client configuration, redirect-origin verification and provider-backed login test.
- Production PostgreSQL provisioning, dedicated non-owner runtime role/grants, production migration execution and independent RLS/security review.
- Raw-file upload, quarantine, private object storage, malware scanning and upload-size limits. Current browser flow parses CSV locally and sends structured rows only.
- Team invitations, acceptance and email delivery.
- Exception comments/history and background workers.
- Production deployment, TLS/headers/CSP review, rate limiting and operational secrets management.
- Monitoring, alerting, adult-owned on-call, backup/restore and incident drills.
- Physical Android, responsive, keyboard, screen-reader and accessibility verification.
- Independent practicing CA validation of supported source formats and reconciliation rules.
- Qualified Indian privacy/legal counsel approval of notices, terms, retention and data-processing terms.
- Responsible adult business-owner release authorization and operational ownership.

## Data boundary
Demo mode uses fabricated fixtures and browser localStorage. Authenticated workspace mode persists structured invoice rows in PostgreSQL when configured. The raw CSV file itself is not uploaded or scanned. The application is **not approved for real taxpayer/client data**. Do not treat automated CI or this status document as a production-readiness certificate.
