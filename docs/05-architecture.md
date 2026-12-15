# System architecture

## Current code
React/TypeScript web client → FastAPI API → SQLAlchemy workspace persistence → PostgreSQL. OIDC JWT verification uses provider JWKS and validates issuer, audience, expiry and subject. Workspace endpoints resolve the subject to a local user, verify active organization membership, enforce role permissions, set transaction-local tenant context and write audit events with client mutations.

The reconciliation preview remains a deterministic stateless service. The browser can call it when `VITE_API_BASE_URL` is configured and falls back to the local engine with a visible error when unavailable.

## Intended processing lifecycle
Authorize → quarantine → validate type/size/schema → scan → parse to staging → show preview/errors → human confirms → commit canonical records → enqueue reconciliation → persist immutable run/results → review exceptions → export audited workpaper.

## Remaining architecture work
OIDC front-end login/session, workspace provisioning, complete persistence for imports/runs/exceptions/audit, private object storage and scanning, bounded workers, migrations, backup/restore, monitoring and deployment. These are not implied by the initial schema.

Use idempotency keys, immutable run inputs, bounded retries, visible failure states, transactional changes, versioned migrations and recovery tests. Development, CI, staging and production must be isolated.
