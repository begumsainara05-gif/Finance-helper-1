# API contract — current development implementation

Base path: /api/v1

| Method | Route | Purpose | Protection |
|---|---|---|---|
| GET | /health | Liveness | Public |
| POST | /reconciliation/preview | Stateless deterministic preview | Demo-only; must be restricted before production |
| GET | /clients | List current organization clients | OIDC bearer + active membership |
| POST | /clients | Create client | OIDC bearer + owner/admin role |
| PATCH | /clients/{client_id} | Change client status | OIDC bearer + owner/admin/reviewer role |

Workspace routes require `Authorization: Bearer <access_token>` and `X-Organization-ID: <uuid>`. The server verifies the JWT signature using configured OIDC JWKS, validates issuer/audience/expiry, resolves the subject to a local user, checks active membership, then sets transaction-local PostgreSQL tenant context. The organization header selects a candidate workspace; membership verification is authoritative.

Client mutations create audit events in the same database transaction. The current implementation has not yet been exercised against a real OIDC provider or production PostgreSQL/RLS environment.

The preview endpoint accepts bounded typed invoice arrays, rejects unknown fields and invalid dates/identifiers, and returns versioned explainable results. It is stateless and must only be used with synthetic data until production authentication, tenant scoping and rate limits are added.

Not yet implemented: workspace provisioning/invitations, persistent imports and source records, persisted runs/results, exception CRUD/comments/assignment, export endpoints, background jobs and production migration orchestration.
