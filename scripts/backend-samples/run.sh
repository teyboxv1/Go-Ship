#!/usr/bin/env bash
# CI only: applies each compiled sample migration twice and runs its pgTAP tests on a real
# Postgres with the pgTAP extension. Fails on any "not ok" line or a plan mismatch.
# Usage: bash scripts/backend-samples/run.sh <dir written by emit.ts>   (PG* env vars set)
set -euo pipefail
dir="$1"
status=0
for migration in "$dir"/*.migration.sql; do
  name="$(basename "$migration" .migration.sql)"
  db="sample_${name//-/_}"   # a database name is an SQL identifier: no hyphens
  psql -q -v ON_ERROR_STOP=1 -c "drop database if exists $db" -c "create database $db"
  psql -q -v ON_ERROR_STOP=1 -d "$db" -f "$dir/shim.sql"
  psql -q -v ON_ERROR_STOP=1 -d "$db" -f "$migration"
  psql -q -v ON_ERROR_STOP=1 -d "$db" -f "$migration"   # must be safe to run twice
  out="$(psql -At -v ON_ERROR_STOP=1 -d "$db" -f "$dir/$name.test.sql")"
  passed="$(grep -c '^ok ' <<<"$out" || true)"
  if grep -qE '^not ok|^# Looks like' <<<"$out" || [ "$passed" -eq 0 ]; then
    echo "FAIL $name"; grep -E '^not ok|^#' <<<"$out" || true; status=1
  else
    echo "PASS $name ($passed assertions)"
  fi
done
exit $status
