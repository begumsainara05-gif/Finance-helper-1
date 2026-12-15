# Development setup

Requirements: Node.js 22+, npm, Python 3.12+, PostgreSQL 16+ for persistent workspace APIs.

## Web
From the repository root:
```sh
npm install
cp .env.example .env.local
npm run dev
npm run typecheck
npm test
npm run build
```
Configure the OIDC issuer, public SPA client ID, exact redirect URI and API base URL in `.env.local`. Register `http://localhost:5173/auth/callback` as an allowed redirect URI at the identity provider. The provider must enable Authorization Code + PKCE (S256), public clients, and browser CORS for its discovery, token and JWKS endpoints. Do not put a client secret in Vite variables.

Without OIDC issuer/client ID, the app runs the synthetic local demo. With OIDC configured, it requires API base URL, signs in through Authorization Code + PKCE, validates the ID token signature/issuer/audience/nonce, keeps the access token in memory, and loads authenticated workspace data. Access tokens are not persisted across page reloads; users sign in again when needed.

## API
```sh
python -m venv .venv
# activate the environment
pip install -r apps/api/requirements.txt
cp apps/api/.env.example apps/api/.env
cd apps/api
pytest
uvicorn app.main:app --reload --port 8000
```
Set `APP_ENV=development`, `DATABASE_URL`, `OIDC_ISSUER`, `OIDC_AUDIENCE`, `OIDC_JWKS_URL` and `CORS_ORIGINS`. The unauthenticated stateless preview endpoint is available only when `APP_ENV=development`; it returns 404 in other environments. Apply the ordered SQL migrations in `database/migrations/` to an isolated development database before using persistent workspace routes. The application runtime DB role must not own tables or bypass RLS. The API's preview route remains synthetic-only and unauthenticated.

Web: http://localhost:5173
API health: http://localhost:8000/api/v1/health
API schema: http://localhost:8000/api/docs

## Workflow
1. Sign in using the configured OIDC provider.
2. Create a practice workspace (the first verified identity becomes its owner), or select an existing active workspace.
3. Create a client.
4. Open that client from the Clients page.
5. Import GSTR-2B and purchase-register CSVs. The browser validates the CSV and sends normalized structured rows to the authenticated API; raw files are not uploaded.
6. Run a persisted reconciliation, review exceptions, and export the audited CSV workpaper.
7. Owners/admins can manage existing workspace members. Invitation delivery and acceptance are not implemented yet.

All fixtures and tests use synthetic data. This application is not approved for taxpayer/client data. Secure raw-file quarantine, private object storage, malware scanning, exception comments, migration automation, provider staging and production operations remain outstanding. A passing CI run does not establish production readiness.
