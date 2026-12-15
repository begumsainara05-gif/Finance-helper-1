# API contract — current development implementation

Base path: `/api/v1`

| Method | Route | Purpose | Protection |
|---|---|---|---|
| GET | `/health` | Liveness | Public |
| POST | `/reconciliation/preview` | Stateless deterministic preview | Synthetic demo only |
| GET | `/workspaces` | List active memberships for authenticated identity | OIDC bearer |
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
| GET | `/team` | List workspace members | OIDC + owner/admin/reviewer |
| PATCH | `/team/{user_id}` | Change role or membership status | OIDC + owner/admin; admin cannot grant owner/admin |
| GET | `/audit-events?limit=100` | Read recent tenant audit events | OIDC + owner/admin |

Workspace routes require `Authorization: Bearer <access_token>` and `X-Organization-ID: <uuid>`. The server verifies JWT signature using configured OIDC JWKS, validates issuer/audience/expiry, resolves the subject to a local user, checks active membership, then sets transaction-local PostgreSQL tenant context. The organization header selects a candidate workspace; membership verification is authoritative.

Import rows are accepted as structured JSON after strict schema validation. The API stores raw request values and normalized values, records a SHA-256 request fingerprint, and enforces organization-scoped idempotency keys. Reusing a key with changed content returns HTTP 409. This is not yet a secure raw-file upload pipeline: quarantine, private object storage, malware scanning and size-limited multipart handling remain unimplemented.

A reconciliation run selects the newest committed import for each source type in the requested period, persists immutable run metadata, results and exception cases, and records an audit event. CSV exports are generated from persisted results, include a UTF-8 BOM, and prefix spreadsheet formula-like values. Export access is authenticated and audited.

Team role changes are audited. Administrators cannot grant owner/admin privileges, users cannot change their own membership, and the final active owner cannot be removed through the owner-management path.

No live OIDC provider or production PostgreSQL/RLS deployment has been configured or independently tested. The stateless preview route remains unauthenticated and synthetic-only; disable or restrict it before any real-data deployment.

Not yet implemented: browser login/session UI, workspace provisioning/invitations, frontend persistence through authenticated APIs, secure file upload/quarantine/scanning, exception comments/history, worker queue, migration automation, production RLS verification, backup/restore and monitoring.
