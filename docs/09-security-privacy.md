# Security and privacy requirements
## Current boundary
The web client is a local synthetic-data demo and stores sample clients/exception statuses in browser localStorage. The API is stateless and exposes health and reconciliation preview. There is no production authentication, persistence, tenant authorization, object storage, scanner, monitoring or retention enforcement.

## Required before real data
OIDC Authorization Code + PKCE with server-side issuer/audience/signature/nonce/state validation; active membership/role authorization on every request; transaction-scoped tenant context with PostgreSQL RLS; runtime role cannot bypass RLS; private encrypted object storage and quarantine scanning; rate limits and request limits; secure session/CSRF/CORS policy; redacted logs and immutable audit; backups/restore and incident response; data inventory, purpose, retention/deletion and privacy review.

Never put secrets or production data in browser bundles, source control, issue comments or CI logs.
