# API contract — current development implementation

Base path: `/api/v1`

| Method | Route | Purpose | Protection |
|---|---|---|---|
| GET | `/health` | Liveness | Public |
| POST | `/reconciliation/preview` | Stateless deterministic preview | Synthetic demo only |
| GET / POST | `/workspaces` | List memberships / create first-owner workspace | OIDC bearer |
| GET / POST | `/clients` | List or create organization clients | OIDC + active membership; create owner/admin |
| PATCH | `/clients/{client_id}` | Change client status | OIDC + owner/admin/reviewer |
| POST | `/clients/{client_id}/imports` | Persist normalized, validated invoice rows | OIDC + owner/admin/reviewer/preparer |
| GET | `/clients/{client_id}/imports?tax_period=YYYY-MM` | List import jobs | OIDC + active membership |
| POST | `/clients/{client_id}/reconciliation-runs` | Run deterministic matching on latest committed source imports | OIDC + owner/admin/reviewer/preparer |
| GET | `/clients/{client_id}/reconciliation-runs` | List immutable runs | OIDC + active membership |
| GET | `/reconciliation-runs/{run_id}/results` | Read persisted results and explanations | OIDC + active membership |
| GET | `/reconciliation-runs/{run_id}/export.csv` | Export a persisted run; records audit event | OIDC + active membership |
| GET | `/exceptions` | List tenant exception cases | OIDC + active membership |
| PATCH | `/exceptions/{exception_id}` | Update status and optional active-member assignment | OIDC + owner/admin/reviewer/preparer |
| GET | `/team` | List workspace members for team management/exception assignment | OIDC + owner/admin/reviewer/preparer |
| PATCH | `/team/{user_id}` | Change role or membership status | OIDC + owner/admin; admin cannot grant owner/admin |
| GET | `/audit-events?limit=100` | Read recent tenant audit events | OIDC + owner/admin |

Workspace routes require `Authorization: Bearer <access_token>` and `X-Organization-ID: <uuid>`. The server verifies JWT signature using configured OIDC JWKS, validates issuer/audience/expiry, resolves the subject to a local user, checks active membership, then sets transaction-local PostgreSQL tenant context. The organization header selects a candidate workspace; membership verification is authoritative.

A verified OIDC identity can create its first practice workspace. The API creates the local user record, stores email only when the provider marks it verified, and grants that identity the owner role. Existing users can list their active workspaces. Workspace invitations and email delivery are not implemented.

The browser supports OIDC Authorization Code + PKCE (S256), checks state, validates the ID token RS256 signature/issuer/audience/nonce/expiry using provider JWKS, and keeps the access token in memory. The API separately validates access-token signature, issuer and audience. No client secret is used in the browser. The API CORS allowlist is configured through `CORS_ORIGINS`; the web origin must be explicitly registered.

Import rows are accepted as structured JSON after strict schema validation. The API stores raw request values and normalized values, records a SHA-256 request fingerprint, and enforces organization-scoped idempotency keys. Reusing a key with changed content returns HTTP 409. The browser parses the selected CSV before sending structured rows; the raw file is not uploaded. Quarantine, private object storage, malware scanning and size-limited multipart handling remain unimplemented.

A reconciliation run selects the newest committed import for each source type in the requested period, persists immutable run metadata, results and exception cases, and records an audit event. CSV exports are generated from persisted results, include a UTF-8 BOM, and prefix spreadsheet formula-like values. Export access is authenticated and audited.

Exception assignment is available to owner/admin/reviewer/preparer roles; the API accepts only an active member of the same workspace and returns the assignee email for display. Team role changes are audited. Administrators cannot grant owner/admin privileges, users cannot change their own membership, and the final active owner cannot be removed through the owner-management path. Team invitations and acceptance remain outstanding.

CI includes frontend typecheck/tests/build, Python dependency audit/API tests, and PostgreSQL 16 RLS tests for cross-tenant read/write isolation. This does not replace a production database review or provider-backed staging test.

No live OIDC provider or production PostgreSQL/RLS deployment has been configured or independently tested. The stateless preview route is unauthenticated but now returns 404 unless `APP_ENV=development`. Deployed environments must explicitly set `APP_ENV=production`; keep this route out of staging/production.

Not yet implemented: invitation workflow, secure raw-file upload/quarantine/scanning, exception comments/history, background workers, production migration automation, provider-backed production RLS verification, backup/restore, monitoring, deployment, independent CA validation, legal/privacy approval and physical-device accessibility verification.
