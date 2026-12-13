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
  for suite in test security.test; do
    [ -f "$dir/$name.$suite.sql" ] || continue
    out="$(psql -At -v ON_ERROR_STOP=1 -d "$db" -f "$dir/$name.$suite.sql")"
    # C2-D: the TAP output is kept, so the security manifest records what actually ran.
    echo "$out" > "$dir/$name.$suite.tap"
    passed="$(grep -c '^ok ' <<<"$out" || true)"
    # C3-D1: documented Supabase policy gaps (core security/known-gaps.ts) are matched exactly:
    # each listed case must still fail, and no other may.
    failing="$(grep -E '^not ok' <<<"$out" || true)"
    gaps="$dir/$name.known-gaps.txt"
    if [ "$suite" = security.test ] && [ -f "$gaps" ]; then
      while IFS= read -r id; do
        if ! grep -qF "[$id]" <<<"$failing"; then
          echo "KNOWN GAP NO LONGER FAILS $name: $id (update the ledger)"; status=1
        fi
        failing="$(grep -vF "[$id]" <<<"$failing" || true)"
        echo "KNOWN GAP $name: $id"
      done < "$gaps"
    fi
    if [ -n "$failing" ] || grep -qE '^# Looks like you(r test| planned)' <<<"$out" || [ "$passed" -eq 0 ]; then
      echo "FAIL $name ($suite)"; grep -E '^not ok|^#' <<<"$out" || true; status=1
    else
      echo "PASS $name ($suite, $passed assertions)"
    fi
  done
done
exit $status
