# Security and privacy requirements

## Implemented controls
- Google Identity Services sign-in requests an authentication-only Google ID token; the browser does not request Gmail, Drive, Calendar or other Google API scopes.
- The API verifies the Google ID-token RS256 signature against Google's published JWKS, exact issuer and configured OAuth client audience, token time claims, subject and `email_verified=true`.
- Google ID tokens are held in browser memory only; the app does not persist them in localStorage or sessionStorage. Refreshing the page requires sign-in again.
- Active membership checks and server-side role authorization for workspace routes.
- Organization context is derived from verified membership and set transaction-locally; tenant RLS policies apply to organization-owned tables.
- Import payload validation, request fingerprinting and organization-scoped idempotency.
- Audited client, import, reconciliation, exception, team and export mutations.
- CSV export escapes spreadsheet formula-like values.
- CI runs PostgreSQL cross-tenant read/write isolation tests, creates a disposable non-owner runtime role and audits role attributes, table grants, schema CREATE denial, forced RLS and tenant policy expressions; it also runs synthetic Google-token validation tests.

## Important limitations
The Google OAuth web client and production API have not been configured against a live Google project or tested with a real provider. The API audience must exactly match the browser's Google Web OAuth client ID. The client ID is public; no client secret belongs in browser code or `VITE_*` variables. The current app uses the short-lived Google ID token as an identity assertion for Finance Helper API requests, not as authorization to Google APIs. Users must sign in again after refresh or expiry; no refresh token is requested or stored.

PostgreSQL RLS and a dedicated least-privilege runtime-role configuration are tested in disposable CI, not in a production deployment. The runtime role must be a LOGIN non-owner without superuser, BYPASSRLS, CREATEDB, CREATEROLE, replication, inheritance or public-schema CREATE privileges; required table grants are audited. The migration identity must be separate. Run `scripts/check_database_security.py` after migrations and grants. The custom tenant setting is an application context guard and must not be treated as protection against arbitrary SQL execution by a compromised runtime identity. The custom tenant setting is an application context guard and must not be treated as protection against arbitrary SQL execution by a compromised runtime identity.

CSV files are parsed in the browser and normalized rows are sent to the API. The raw file is not uploaded. There is no private object storage, quarantine, malware scanner or secure file-retention lifecycle.

## Required before real data
- Have the responsible adult account owner configure a Google OAuth client of type Web application and exact authorized JavaScript origins; verify consent-screen status and provider-backed sign-in on the deployed HTTPS origin.
- Set the exact same Google Web client ID in browser `VITE_GOOGLE_CLIENT_ID` and API `OIDC_AUDIENCE`; keep `OIDC_ISSUER=https://accounts.google.com` and `OIDC_JWKS_URL=https://www.googleapis.com/oauth2/v3/certs`.
- Verify token audience rejection, expiry handling, verified-email behavior, account access policy and sign-out/session expiry in staging.
- Provision production PostgreSQL with separate migration/runtime identities, least-privilege grants, TLS and reviewed RLS policies.
- Run provider-backed cross-tenant negative tests using the exact production runtime role and real connection pool behavior.
- Implement file quarantine, private encrypted object storage, malware scanning, size/type limits and deletion/retention controls before accepting raw files.
- Configure CSP, secure headers, rate limits, request-size limits, secret management and redacted logs.
- Establish audit retention/access controls, monitoring, backups, restore drills and incident response.
- Complete data inventory, lawful-basis/retention assessment, privacy notice and qualified Indian counsel review.

Never put secrets or production data in browser bundles, source control, issue comments or CI logs. Use synthetic data only until all release gates are evidenced and accepted.
