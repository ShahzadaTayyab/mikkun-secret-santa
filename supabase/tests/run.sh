#!/usr/bin/env bash
# Runs every migration and the test suite against a throwaway local database.
# Usage: PGHOST=... PGPORT=... PGUSER=postgres supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=mikkun_test

# Every migration after the snapshots one must start by taking a snapshot.
for f in supabase/migrations/*.sql; do
  [[ "$(basename "$f")" > "20261205000001_snapshots.sql" ]] || continue
  first=$(grep -m1 -v -E '^\s*(--.*)?$' "$f" || true)   # no pipe: head + pipefail would kill the script
  if [[ "$first" != "select app_private.take_snapshot('migration "* ]]; then
    echo "FAIL: $f must start with: select app_private.take_snapshot('migration $(basename "$f")');"
    exit 1
  fi
done
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/tests/local-roles.sql
for f in supabase/migrations/*.sql; do psql -q -v ON_ERROR_STOP=1 -d $DB -f "$f"; done
psql -q -v ON_ERROR_STOP=1 -d $DB -f supabase/tests/tests.sql
