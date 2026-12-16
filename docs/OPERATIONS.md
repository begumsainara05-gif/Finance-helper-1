# Deployment and operations guide

## Environment separation
Maintain separate development, staging and production Google OAuth clients, PostgreSQL databases, secrets and allowed web origins. Use fabricated records in development and staging. Do not copy taxpayer/client data into test environments.

## Google Identity sign-in
Finance Helper uses Google Identity Services for authentication-only sign-in. The browser receives a Google ID token credential; the API verifies its RS256 signature using Google's published signing keys and checks the exact issuer, audience, expiry, subject and verified-email claim. The ID token is used only as an identity assertion to Finance Helper; the app does not request access to Gmail, Drive, Calendar or other Google APIs.

Create a Google OAuth client of type **Web application** under the responsible organization/account owner. Configure the exact authorized JavaScript origins for each environment (for example, `http://localhost:5173` for local development and the final HTTPS production origin). Do not add wildcard origins. The browser client ID is public and is supplied as `VITE_GOOGLE_CLIENT_ID`; never put a client secret in a browser variable or source control.

Configure the API with:
- `OIDC_ISSUER=https://accounts.google.com`
- `OIDC_AUDIENCE` set to the exact same Google Web client ID used by the browser.
- `OIDC_JWKS_URL=https://www.googleapis.com/oauth2/v3/certs`
- `CORS_ORIGINS` as comma-separated exact web origins.
- `APP_ENV=production` (required in deployed environments; this disables the unauthenticated development preview endpoint).

Configure web build variables using `apps/web/.env.example`. All `VITE_*` values are public and compiled into the browser bundle. The Google ID token is held in memory only; a page refresh or token expiry requires another sign-in. No refresh token is requested or stored.

Before enabling a live environment, the responsible adult account owner must verify the OAuth consent-screen branding, audience/client ID, authorized origins, app publishing/testing status, account access policy and provider-backed sign-in from the deployed HTTPS origin. Do not use production taxpayer/client data during this test.

## Database and migrations
Configure `DATABASE_URL` for the API using a dedicated runtime role. The runtime role must not own tables, be superuser or have `BYPASSRLS`. Use a separate migration identity with the required DDL privileges. In production, the API now fails closed when the URL does not include `sslmode=verify-full` and a readable `sslrootcert` path. Mount the database provider's CA certificate read-only into the API container and include its path in the URL query. Do not disable certificate verification to work around connection errors. The TLS guard is covered by unit tests; the actual provider certificate and network path still require staging verification.

Run ordered migrations with:
```sh
MIGRATION_DATABASE_URL='postgresql://migration-user:...@host:5432/database' bash scripts/migrate.sh
```
The migration URL must be accepted by `psql`, not SQLAlchemy's `postgresql+psycopg://` form. The runner creates `public.schema_migrations`, applies sorted SQL files and records each applied filename. Verify the table after execution. Test migration failure/recovery on an isolated database snapshot before staging. Never edit an already-applied migration; add a new migration.

## PostgreSQL runtime-role and RLS audit

Follow [the database hardening gate](19-database-hardening.md) to provision separate migration and runtime identities, grant only required privileges, require private networking/TLS, and establish backup/restore controls. After migrations and grants, run `scripts/check_database_security.py` from a trusted administrative environment with `DATABASE_URL` set to an audit connection and `RUNTIME_DB_ROLE` set to the API role. The checker verifies role attributes, required table grants, table ownership, schema CREATE denial, forced RLS and tenant policy expressions. It does not configure the hosting provider, verify TLS itself, or replace production cross-tenant tests and a restore drill.

The current import path stores normalized structured rows in PostgreSQL but does not upload the original CSV. Do not enable raw-file uploads until private object storage, quarantine, malware scanning, strict limits and retention/deletion controls have been designed and tested.

## Container build

The repository includes Dockerfiles for the API and static web app. Build from the repository root:

- API: `docker build -f Dockerfile.api -t finance-helper-api .`
- Web: `docker build -f Dockerfile.web --build-arg VITE_API_BASE_URL=https://api.example.com/api/v1 --build-arg VITE_GOOGLE_CLIENT_ID=YOUR_GOOGLE_WEB_CLIENT_ID.apps.googleusercontent.com -t finance-helper-web .`

The web image serves the SPA fallback for `/auth/callback` on port 8080 and exposes `/healthz`. Configure API CORS to the exact web origin. Build-time `VITE_*` values are public and must not contain secrets. Supply API database/OIDC settings through the hosting platform secret manager at runtime. Set `APP_ENV=production`; do not rely on the development default from the local environment template. Do not expose PostgreSQL publicly or bake database credentials/provider secrets into images.

CI builds both production containers with synthetic placeholder public Google client IDs, starts them and checks the API health endpoint plus the web health and SPA callback routes. A successful container smoke test does not prove that a real provider, database or hosting platform is configured.

## Release gates
Provider-backed staging, production runtime-role/RLS review, secure raw-file storage/scanning, backup restore, monitoring/incident drills, physical Android/accessibility verification, independent CA validation, legal/privacy approval and responsible release-owner authorization remain external acceptance gates. Until evidence is attached, release decision is **NO-GO for real financial/taxpayer data**.
