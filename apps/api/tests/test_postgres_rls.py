import os
from pathlib import Path
from uuid import uuid4

import psycopg
import pytest
from psycopg.types.json import Jsonb

MIGRATIONS = Path(__file__).resolve().parents[3] / "database" / "migrations"

@pytest.mark.skipif(not os.getenv("TEST_POSTGRES_URL"), reason="TEST_POSTGRES_URL is not configured")
def test_postgres_rls_blocks_cross_tenant_reads_and_writes():
    database_url = os.environ["TEST_POSTGRES_URL"]
    suffix = uuid4().hex[:12]
    schema = "fh_rls_" + suffix
    runtime_role = "fh_runtime_" + suffix
    org_a = str(uuid4())
    org_b = str(uuid4())
    try:
        with psycopg.connect(database_url, autocommit=True) as admin:
            admin.execute(f'CREATE ROLE "{runtime_role}" NOLOGIN NOBYPASSRLS')
            admin.execute(f'CREATE SCHEMA "{schema}"')
            admin.execute(f'GRANT USAGE ON SCHEMA "{schema}" TO "{runtime_role}"')
            admin.execute(f'SET search_path TO "{schema}", public')
            for migration in sorted(MIGRATIONS.glob("*.sql")):
                admin.execute(migration.read_text(encoding="utf-8"), prepare=False)
            admin.execute(f'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "{schema}" TO "{runtime_role}"')
            admin.execute("INSERT INTO organizations (id,name) VALUES (%s,%s),(%s,%s)", (org_a,"Tenant A",org_b,"Tenant B"))
            admin.execute("INSERT INTO clients (organization_id,display_name,status) VALUES (%s,%s,%s),(%s,%s,%s)", (org_a,"Client A","active",org_b,"Client B","active"))

        with psycopg.connect(database_url, autocommit=True) as runtime:
            runtime.execute(f'SET search_path TO "{schema}", public')
            runtime.execute(f'SET ROLE "{runtime_role}"')
            with runtime.transaction():
                visible = runtime.execute("SELECT display_name FROM clients ORDER BY display_name").fetchall()
                assert visible == []
            with runtime.transaction():
                runtime.execute("SELECT set_config('app.organization_id', %s, true)", (org_a,))
                visible = runtime.execute("SELECT display_name FROM clients ORDER BY display_name").fetchall()
                assert visible == [("Client A",)]
                runtime.execute("INSERT INTO audit_events (organization_id,action,resource_type,metadata) VALUES (%s,%s,%s,%s)", (org_a,"test.write","test_resource",Jsonb({"source":"rls-test"})))
            with pytest.raises(psycopg.errors.InsufficientPrivilege):
                with runtime.transaction():
                    runtime.execute("SELECT set_config('app.organization_id', %s, true)", (org_a,))
                    runtime.execute(
                        "INSERT INTO clients (organization_id,display_name,status) VALUES (%s,%s,%s)",
                        (org_b,"Cross tenant write","active"),
                    )
    finally:
        with psycopg.connect(database_url, autocommit=True) as admin:
            admin.execute(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
            admin.execute(f'DROP ROLE IF EXISTS "{runtime_role}"')
