# Implementation status — clean rebuild

## Implemented in the repository
- Responsive React/TypeScript website with dashboard, clients, reconciliation, exceptions, reports, team and settings sections.
- Synthetic demo mode with browser-local persistence separated from authenticated mode.
- Google Identity Services sign-in button using the Google ID credential flow; only basic identity/profile/email is requested, with no Gmail, Drive or Calendar scopes.
- Google ID tokens are held in memory only. The API verifies RS256 signatures against Google's published JWKS and checks the exact Google issuer, configured web-client audience, expiry, subject and verified-email claim. The token is used as an identity assertion for Finance Helper API requests, not for Google API access.
- Google web-client and API environment templates, exact matching audience instructions, and Google Identity deployment documentation. No live Google OAuth client has been configured or provider-tested.
- Unauthenticated preview is disabled unless the API is explicitly in development mode.
- First-owner workspace creation for verified identities and active workspace selection.
- Authenticated client list/create/status, role-gated client status controls, structured CSV-row imports, persisted reconciliation runs/results, exception list/status/active-member assignment, CSV exports, team directory/role changes and audit-event APIs.
- Active-membership and role checks; tenant context is set transaction-locally for PostgreSQL requests.
- SQLAlchemy models and ordered PostgreSQL migrations for organizations, users, memberships, clients, imports, source records, runs, results, exceptions and audit events.
- PostgreSQL row-level security policies on organization-owned data tables.
- Tracked migration runner at `scripts/migrate.sh`, with `public.schema_migrations` version tracking.
- `scripts/check_database_security.py` audits the configured runtime role's elevated attributes, LOGIN status, required table grants, schema CREATE denial, non-ownership, forced RLS and tenant policy expressions. CI provisions a disposable least-privilege runtime role and runs this audit against PostgreSQL 16.
- `docs/19-database-hardening.md` documents separate migration/runtime identities, least-privilege grants, TLS/private networking, backup/restore acceptance and the current structured-row-only import boundary.
- Structured import validation, SHA-256 payload fingerprinting, organization-scoped idempotency and changed-payload replay conflict detection.
- Deterministic reconciliation with persisted run metadata, result explanations, exception creation, active-member assignment, status updates and audit records.
- Formula-safe authenticated CSV export generated from persisted results.
- Team role/status changes with role hierarchy, self-change restrictions and last-active-owner protection.
- Root `package-lock.json` is committed (lockfile v3); `package.json` pins npm 10.9.9 and CI uses `npm ci` instead of floating `npm install`. A GitHub Actions workflow regenerates and commits the lockfile when the root manifest changes.
- CI includes web typecheck/tests/build, Python dependency audit/API tests, PostgreSQL 16 cross-tenant RLS read/write integration tests, tracked migration application/idempotent rerun, production container builds and container health/SPA-route smoke tests. API tests also cover viewer denial for team/exception mutation and CSV formula-injection neutralization.
- Product, architecture, data, reconciliation, API, security, threat model, operations, QA, user, release and counsel-review legal template documents.

## Latest verified automated run
- Workflow: https://github.com/begumsainara05-gif/Finance-helper-1/actions/runs/49554915656
- Exact commit tested: `a22bb46e22b35399201432aac4a5bf4beb4a0f3f`
- Result: **success** — `npm ci`, npm audit, frontend typecheck/tests/build, Python dependency audit, API tests (including real RS256 Google-token signature, issuer, audience, expiry, email-verification and invalid-signature cases), PostgreSQL 16 tenant-isolation tests, migration application/idempotent rerun, production container builds and container health/SPA-route smoke tests all passed.

## Not implemented or not verified
- Live Google OAuth Web client creation/configuration by the responsible adult account owner, authorized JavaScript origin verification and provider-backed login test.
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
