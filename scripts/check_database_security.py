#!/usr/bin/env python3
"""Fail-closed audit of the PostgreSQL runtime role and tenant RLS configuration."""
import os
import sys

import psycopg

TENANT_TABLES = (
    "clients",
    "import_jobs",
    "source_records",
    "reconciliation_runs",
    "match_results",
    "exception_cases",
    "audit_events",
)

def main() -> int:
    database_url = os.getenv("DATABASE_URL")
    runtime_role = os.getenv("RUNTIME_DB_ROLE")
    if not database_url or not runtime_role:
        print("ERROR: set DATABASE_URL and RUNTIME_DB_ROLE", file=sys.stderr)
        return 2

    failures: list[str] = []
    with psycopg.connect(database_url) as conn:
        role = conn.execute(
            """
            SELECT rolsuper, rolbypassrls, rolcreatedb, rolcreaterole,
                   rolreplication, rolcanlogin, rolinherit
            FROM pg_roles WHERE rolname = %s
            """,
            (runtime_role,),
        ).fetchone()
        if role is None:
            failures.append(f"runtime role {runtime_role!r} does not exist")
        else:
            names = (
                "SUPERUSER", "BYPASSRLS", "CREATEDB", "CREATEROLE",
                "REPLICATION", "LOGIN", "INHERIT",
            )
            for name, enabled in zip(names, role, strict=True):
                expected = name == "LOGIN"
                if bool(enabled) != expected:
                    failures.append(
                        f"runtime role attribute {name} must be "
                        f"{'enabled' if expected else 'disabled'}"
                    )

            if conn.execute(
                "SELECT has_schema_privilege(%s, 'public', 'CREATE')",
                (runtime_role,),
            ).fetchone()[0]:
                failures.append("runtime role must not have CREATE on schema public")

            table_rows = conn.execute(
                """
                SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity,
                       pg_get_userbyid(c.relowner) = %s AS owned_by_runtime
                FROM pg_class c
                JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relkind = 'r'
                  AND c.relname = ANY(%s)
                """,
                (runtime_role, list(TENANT_TABLES)),
            ).fetchall()
            tables = {row[0]: row[1:] for row in table_rows}
            for table in TENANT_TABLES:
                if table not in tables:
                    failures.append(f"required tenant table public.{table} is missing")
                    continue
                rls_enabled, force_rls, owned_by_runtime = tables[table]
                if not rls_enabled:
                    failures.append(f"RLS is not enabled on public.{table}")
                if not force_rls:
                    failures.append(f"FORCE ROW LEVEL SECURITY is missing on public.{table}")
                if owned_by_runtime:
                    failures.append(f"runtime role owns public.{table}")

            required_grants = {
                "organizations": ("SELECT", "INSERT"),
                "users": ("SELECT", "INSERT"),
                "memberships": ("SELECT", "INSERT", "UPDATE"),
                **{table: ("SELECT", "INSERT", "UPDATE") for table in TENANT_TABLES},
            }
            for table, privileges in required_grants.items():
                for privilege in privileges:
                    allowed = conn.execute(
                        "SELECT has_table_privilege(%s, %s, %s)",
                        (runtime_role, f"public.{table}", privilege),
                    ).fetchone()[0]
                    if not allowed:
                        failures.append(
                            f"runtime role is missing {privilege} on public.{table}"
                        )

            policies = conn.execute(
                """
                SELECT tablename, policyname, qual, with_check
                FROM pg_policies
                WHERE schemaname = 'public'
                """
            ).fetchall()
            policy_map = {(r[0], r[1]): (r[2] or "", r[3] or "") for r in policies}
            for table in TENANT_TABLES:
                policy = policy_map.get((table, "tenant_isolation"))
                if policy is None:
                    failures.append(f"tenant_isolation policy is missing on public.{table}")
                    continue
                using_expr, check_expr = policy
                if "app.organization_id" not in using_expr:
                    failures.append(f"tenant policy USING clause missing organization scope on {table}")
                if "app.organization_id" not in check_expr:
                    failures.append(f"tenant policy WITH CHECK clause missing organization scope on {table}")

    if failures:
        for failure in failures:
            print(f"FAIL: {failure}", file=sys.stderr)
        return 1

    print(
        "PASS: runtime role is a non-owner LOGIN role without elevated privileges; "
        "public schema CREATE is denied; all tenant tables enforce scoped RLS."
    )
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
