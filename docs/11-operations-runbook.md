# Development operations runbook

## Start services
Run the web and API using the commands in DEVELOPMENT.md. Confirm the web preview, API health endpoint and test suite before making changes.

## Common failures
- Dependency install fails: confirm Node 22/Python 3.12 and rerun package installation.
- Web blank screen: inspect browser console and Vite terminal; verify index.html points to apps/web/src/main.tsx.
- API unavailable: verify Uvicorn is listening on port 8000 and /api/v1/health returns status=ok.
- CSV rejected: verify the exact required header names, UTF-8 text and numeric amount fields.
- Browser state looks stale: reload; demo state is persisted in localStorage under fh:* keys. Clear only demo keys when intentionally resetting fixtures.

## Production operations are not configured
No production database, storage, scanner, queue, identity provider, alerting, backup schedule, on-call roster or incident process is deployed by this repository baseline. Do not use this runbook as a production operations procedure.
