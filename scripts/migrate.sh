#!/usr/bin/env bash
set -euo pipefail

: "${MIGRATION_DATABASE_URL:?Set MIGRATION_DATABASE_URL to a PostgreSQL URL for the dedicated migration identity}"

root_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
migration_dir="$root_dir/database/migrations"

psql "$MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE IF NOT EXISTS public.schema_migrations (
    version text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
);
SQL

shopt -s nullglob
migrations=("$migration_dir"/*.sql)
if [ "${#migrations[@]}" -eq 0 ]; then
  echo "No SQL migrations found in $migration_dir" >&2
  exit 1
fi

for migration in "${migrations[@]}"; do
  version="$(basename "$migration")"
  applied="$(psql "$MIGRATION_DATABASE_URL" -At -v version="$version" <<'SQL'
SELECT EXISTS (SELECT 1 FROM public.schema_migrations WHERE version = :'version');
SQL
)"
  if [ "$applied" = "t" ]; then
    echo "Already applied: $version"
    continue
  fi

  echo "Applying: $version"
  psql "$MIGRATION_DATABASE_URL" -v ON_ERROR_STOP=1 -v version="$version" <<SQL
BEGIN;
\\i $migration
INSERT INTO public.schema_migrations(version) VALUES (:'version');
COMMIT;
SQL
done

echo "Database migrations are up to date."
