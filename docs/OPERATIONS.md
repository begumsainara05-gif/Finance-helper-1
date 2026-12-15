# Deployment and operations guide

## Environment separation
Maintain separate development, staging and production identity-provider applications, PostgreSQL databases, secrets and allowed web origins. Use fabricated records in development and staging. Do not copy taxpayer/client data into test environments.

## Identity provider
Configure an OIDC public SPA client with Authorization Code + PKCE (S256), exact redirect URIs, allowed origins and the API audience. No browser client secret is used. Configure the API with:
- `OIDC_ISSUER`
- `OIDC_AUDIENCE`
- `OIDC_JWKS_URL`
- `CORS_ORIGINS` (comma-separated exact web origins)

Configure web build variables using `.env.example`. All `VITE_*` values are public and compiled into the browser bundle.

## Database and migrations
Configure `DATABASE_URL` for the API using a dedicated runtime role. The runtime role must not own tables, be superuser or have `BYPASSRLS`. Use a separate migration identity with the required DDL privileges.

Run ordered migrations with:
```sh
MIGRATION_DATABASE_URL='postgresql://migration-user:...@host:5432/database' bash scripts/migrate.sh
```
The migration URL must be accepted by `psql`, not SQLAlchemy's `postgresql+psycopg://` form. The runner creates `public.schema_migrations`, applies sorted SQL files and records each applied filename. Verify the table after execution. Test migration failure/recovery on an isolated database snapshot before staging. Never edit an already-applied migration; add a new migration.

## Hosting boundary

This repository does not yet include Dockerfiles or a hosting-platform deployment configuration. Select and review the hosting target before writing deployment manifests. The web host must serve the SPA fallback for `/auth/callback`; configure API CORS to the exact web origin. Do not expose PostgreSQL publicly or bake database credentials/provider secrets into images.

## Release gates
Provider-backed staging, production runtime-role/RLS review, secure raw-file storage/scanning, backup restore, monitoring/incident drills, physical Android/accessibility verification, independent CA validation, legal/privacy approval and responsible release-owner authorization remain external acceptance gates. Until evidence is attached, release decision is **NO-GO for real financial/taxpayer data**.
