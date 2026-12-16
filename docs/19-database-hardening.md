# PostgreSQL production security gate

This checklist is a deployment gate, not a claim that a production database exists. Use synthetic data until an adult business owner has provisioned and reviewed the production environment.

## Required identities

Use two separate PostgreSQL identities:

- **Migration identity:** DDL access needed to apply reviewed migrations. Never use it in the API.
- **Runtime identity:** LOGIN role with only the table privileges the API needs. It must be a non-owner and must have NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE, NOREPLICATION and NOINHERIT. Do not grant it schema CREATE, ownership, or membership in a privileged role.

Example role shape (adapt the password and role names in the hosting provider's secret-management workflow; never commit real credentials):

```sql
CREATE ROLE finance_helper_runtime LOGIN PASSWORD 'REPLACE_WITH_SECRET'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT CONNECT ON DATABASE finance_helper TO finance_helper_runtime;
GRANT USAGE ON SCHEMA public TO finance_helper_runtime;
GRANT SELECT, INSERT ON organizations, users TO finance_helper_runtime;
GRANT SELECT, INSERT, UPDATE ON memberships TO finance_helper_runtime;
GRANT SELECT, INSERT, UPDATE ON clients, import_jobs, source_records,
  reconciliation_runs, match_results, exception_cases, audit_events
  TO finance_helper_runtime;
```

Run the grants as the migration/DB administrator. If future migrations add tables or columns, review and update grants explicitly. Do not grant broad ALL privileges or make the API role a table owner.

## Tenant isolation

The seven organization-owned tables must each have:
- Row Level Security enabled.
- FORCE ROW LEVEL SECURITY.
- A tenant_isolation policy that scopes both USING and WITH CHECK to transaction-local app.organization_id.

The API must derive the organization from a verified identity and active membership, then set the tenant context inside the same database transaction. Never trust a tenant identifier as authorization by itself. A custom GUC is a defense-in-depth boundary, not protection against arbitrary SQL execution after runtime credentials are compromised.

## Automated configuration audit

After applying migrations and granting the runtime role, run this from a trusted administrative environment. DATABASE_URL is the audit connection (not the API runtime secret), and RUNTIME_DB_ROLE is the exact runtime role name:

```sh
DATABASE_URL='postgresql://ADMIN_AUDIT_USER:...@HOST:5432/finance_helper?sslmode=verify-full' \
RUNTIME_DB_ROLE='finance_helper_runtime' \
python scripts/check_database_security.py
```

The checker fails if the runtime role is missing, has elevated role attributes, can create objects in public, owns tenant tables, lacks required table grants, or any required tenant table lacks forced RLS and the scoped policy. Run it after every migration and before each deployment. It checks database metadata and grants; it does not prove the application is free of SQL injection or verify provider/network settings.

## Network, credentials and encryption

- Use the database provider's private networking where available; do not expose PostgreSQL to the public internet.
- Require TLS with certificate and hostname verification (sslmode=verify-full) where supported. Install the provider CA certificate when required; do not silently downgrade to plaintext or disable certificate verification.
- Keep migration and runtime URLs in separate secret-manager entries. Rotate credentials on staff changes or suspected exposure.
- Restrict inbound connections to the API deployment and approved administrative network. Keep database ports closed to browsers.
- Use separate databases and credentials for development, staging and production.
- Set connection limits/pool sizes to the hosting plan and database capacity; monitor connection saturation.
- Do not log connection URLs, SQL bind values containing client information, access tokens, or full import rows.

## Backup, restore and retention

Before production use, configure encrypted automated backups and point-in-time recovery if supported. Define retention with the business owner and counsel, document who can restore, and test restoration into an isolated environment. Record the restore date, restored backup point, checks performed and approver. A configured backup is not a verified restore.

## File and import storage boundary

Current behavior parses CSV files in the browser and sends validated structured rows to the API. The original CSV file is not uploaded or stored by the service. The API persists structured row values in PostgreSQL; therefore these rows still require encryption, access controls, retention/deletion rules, backups and audit protections.

Do not add raw-file uploads until a separate design provides private object storage, encryption, non-public buckets, upload size/type limits, server-side content validation, malware scanning/quarantine, short-lived authorized access, retention/deletion and audit logging. Browser MIME types and file extensions are not security validation.

## Acceptance evidence required

Attach evidence for:
1. Provider/database region and private-network/TLS settings.
2. Separate migration and runtime roles, exact grants and checker output.
3. Cross-tenant read/write negative tests using the actual runtime role and production-like connection pool.
4. Backup policy and a successful isolated restore drill.
5. Secret-management, rotation, monitoring, retention and incident-response ownership.
6. Independent security review and adult business-owner approval.

Until these are evidenced, the database/storage gate remains PENDING and the app remains synthetic-data only.
