# Security and privacy requirements

## Implemented controls
- Browser OIDC Authorization Code + PKCE (S256); state and nonce checks; ID-token signature, issuer, audience and time validation.
- API bearer-token signature verification against configured OIDC JWKS, issuer and audience.
- Active membership checks and server-side role authorization for workspace routes.
- Organization context is derived from verified membership and set transaction-locally; tenant RLS policies apply to organization-owned tables.
- Import payload validation, request fingerprinting and organization-scoped idempotency.
- Audited client, import, reconciliation, exception, team and export mutations.
- CSV export escapes spreadsheet formula-like values.
- CI runs PostgreSQL cross-tenant read/write isolation tests.

## Important limitations
The OIDC client and production API have not been configured against a live identity provider. PostgreSQL RLS is tested in disposable CI, not in a production deployment with the intended runtime role. The runtime role must be a non-owner without superuser or BYPASSRLS privileges; the migration identity must be separate. The custom tenant setting is an application context guard and must not be treated as protection against arbitrary SQL execution by a compromised runtime identity.

CSV files are parsed in the browser and normalized rows are sent to the API. The raw file is not uploaded. There is no private object storage, quarantine, malware scanner or secure file-retention lifecycle.

## Required before real data
- Verify live OIDC discovery, redirect URIs, browser CORS, audience, logout/revocation behavior and access-token claims.
- Provision production PostgreSQL with separate migration/runtime identities, least-privilege grants, TLS and reviewed RLS policies.
- Run provider-backed cross-tenant negative tests using the exact production runtime role and real connection pool behavior.
- Implement file quarantine, private encrypted object storage, malware scanning, size/type limits and deletion/retention controls before accepting raw files.
- Configure CSP, secure headers, rate limits, request-size limits, secret management and redacted logs.
- Establish audit retention/access controls, monitoring, backups, restore drills and incident response.
- Complete data inventory, lawful-basis/retention assessment, privacy notice and qualified Indian counsel review.

Never put secrets or production data in browser bundles, source control, issue comments or CI logs. Use synthetic data only until all release gates are evidenced and accepted.
