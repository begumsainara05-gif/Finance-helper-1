# Migration execution

SQL files in this directory are ordered and must be applied by a controlled migration runner before application deployment. The initial schema is a development baseline, not an automated production migration system.

- `001_initial_schema.sql`: core organization, client, import, run, exception and audit tables plus tenant RLS policies.
- `002_import_request_fingerprint.sql`: records a SHA-256 fingerprint of normalized import request content to enforce safe idempotency replay.

Run migrations with a dedicated migration identity. The application runtime identity must not own tables or bypass RLS. Test each migration on an isolated database snapshot and verify rollback/recovery procedures before production.
