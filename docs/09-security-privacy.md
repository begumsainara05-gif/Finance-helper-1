# Security and privacy requirements

## Current implementation boundary
The web client is a synthetic-data demonstration and stores sample clients, exceptions and period workspaces in browser localStorage. The API has a stateless preview endpoint plus SQLAlchemy-backed workspace client routes. Client routes require OIDC JWT verification, active membership and role checks; PostgreSQL tenant context is set transaction-locally and mutations write audit events. No identity provider or production database has been configured or independently tested.

## Required before real data
- Complete browser OIDC Authorization Code + PKCE flow and secure session/token handling.
- Provisioning/invitation lifecycle and revocation.
- Production PostgreSQL role/grant review and cross-tenant negative integration tests.
- Authenticated preview, rate limits and request-size limits.
- Private encrypted object storage, quarantine and malware scanning.
- CSRF/CORS/session controls, CSP, secure headers and secret management.
- Immutable audit access, redacted logs, monitoring, backups and restore drills.
- Data inventory, lawful basis, retention/deletion, privacy notice and counsel review.

Never put secrets or production data in browser bundles, source control, issue comments or CI logs.
