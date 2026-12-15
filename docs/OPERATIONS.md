# Deployment and operations checklist

## Before deployment
- Provision isolated PostgreSQL and identity-provider applications for each environment.
- Configure an OIDC public SPA client with Authorization Code + PKCE (S256), exact redirect URIs, allowed origins and the expected API audience.
- Configure API environment: `DATABASE_URL`, `OIDC_ISSUER`, `OIDC_AUDIENCE`, `OIDC_JWKS_URL`, `CORS_ORIGINS`.
- Configure web build variables from the root `.env.example`; all `VITE_*` values are public.
- Use separate migration and runtime database identities. Runtime role must not own tables, be superuser, or have `BYPASSRLS`.
- Run `MIGRATION_DATABASE_URL=... bash scripts/migrate.sh` with the dedicated migration identity. The migration URL must be a normal PostgreSQL URL accepted by `psql`, not SQLAlchemy's `postgresql+psycopg://` form.
- Verify applied versions in `public.schema_migrations`; never run schema changes manually without recording them.
- Configure TLS, secret management, log redaction, monitoring, backups and an adult-owned on-call contact before staging.

## Container build
- API: `docker build -f Dockerfile.api -t finance-helper-api .`
- Web: `docker build -f Dockerfile.web --build-arg VITE_API_BASE_URL=... --build-arg VITE_OIDC_ISSUER=... --build-arg VITE_OIDC_CLIENT_ID=... --build-arg VITE_OIDC_REDIRECT_URI=... -t finance-helper-web .`
- Configure the web host to serve the SPA fallback for `/auth/callback`; configure API `CORS_ORIGINS` to the exact web origin.
- Do not expose the PostgreSQL port publicly. Do not bake database credentials or provider secrets into images.

## Release gates
Provider-backed staging, production RLS/runtime-role review, secure file storage/scanning, backup restore, monitoring/incident drills, physical Android/TalkBack verification, independent CA validation, legal/privacy approval and release-owner authorization remain external acceptance gates. Until evidence is attached, the release decision is NO-GO for real financial/taxpayer data.
