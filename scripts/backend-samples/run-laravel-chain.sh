#!/usr/bin/env bash
# C1 checkpoint C on a real Laravel app: one database taken through barber r1 → r2 → r3 by
# `php artisan migrate` (each pack copied over the previous one, as a project would), with data,
# then the r3 Pest suite, then `migrate:rollback` back to r1 through the generated down() methods.
# Checks the Go Ship ledger, the data and the rules at every step.
# Usage: bash scripts/backend-samples/run-laravel-chain.sh <skeleton> <chain-out>
# Needs PHP 8.4, Composer and the DB_* / PG* environment variables of a Postgres test database.
set -euo pipefail
skeleton="$1"
out="$2"
dir="$(dirname "$skeleton")/chain-run"

q() { psql -v ON_ERROR_STOP=1 -At -c "$1"; }
expect() { # expect <label> <sql> <value>
  local got
  got="$(q "$2")"
  if [ "$got" != "$3" ]; then echo "FAIL $1: expected '$3', got '$got'" >&2; exit 1; fi
  echo "ok   $1 ($got)"
}
migrate() { (cd "$dir" && php artisan migrate --force --no-interaction); }
ledger="select string_agg(revision || ' ' || kind, ', ' order by revision) from public.goship_revisions"

rm -rf "$dir"
cp -a "$skeleton" "$dir"
psql -v ON_ERROR_STOP=1 -q -c 'drop schema public cascade; create schema public;'

cp -a "$out/r1/." "$dir/"
migrate
expect "r1 installed by its baseline" "$ledger" "1 baseline"
cust="$(q "insert into users (id, name, email, password) values (gen_random_uuid(), 'C', 'c@example.test', 'x') returning id" | head -1)"
q "insert into barbers (id, name) values ('00000000-0000-4000-8000-000000000100', 'Sami')" > /dev/null
q "insert into appointments (barber_id, starts_at, ends_at, customer_id, status) values ('00000000-0000-4000-8000-000000000100', now(), now() + interval '30 min', '$cust', 'pending')" > /dev/null

cp -a "$out/r2/." "$dir/"
migrate
migrate # a second run finds nothing to do
expect "r2 by its delta" "$ledger" "1 baseline, 2 delta"
expect "r1 data kept" "select count(*) from appointments" "1"
if q "insert into barbers (name) values ('Sami')" 2> /dev/null; then echo "FAIL r2 unique not enforced" >&2; exit 1; fi
echo "ok   r2 unique enforced"

cp -a "$out/r3/." "$dir/"
if migrate > "$dir/r3-refused.log" 2>&1; then echo "FAIL r3 ran with empty notes" >&2; exit 1; fi
grep -q "empty values" "$dir/r3-refused.log"
expect "r3 refused while data does not allow it; ledger unchanged" "$ledger" "1 baseline, 2 delta"
q "update appointments set note = 'ok'" > /dev/null
migrate
expect "r3 by its delta" "$ledger" "1 baseline, 2 delta, 3 delta"
# The Pest suite uses RefreshDatabase (migrate:fresh): it also proves a fresh install from all the
# files a project accumulates (r1 baseline, then the deltas, then the later baselines as no-ops).
(cd "$dir" && ./vendor/bin/pest)
expect "fresh install from r1+r2+r3 files reaches r3" "$ledger" "1 baseline, 2 delta, 3 delta"
cust="$(q "insert into users (id, name, email, password) values (gen_random_uuid(), 'C', 'c@example.test', 'x') returning id" | head -1)"
q "insert into barbers (id, name) values ('00000000-0000-4000-8000-000000000100', 'Sami')" > /dev/null
q "insert into appointments (barber_id, starts_at, ends_at, customer_id, status, note) values ('00000000-0000-4000-8000-000000000100', now(), now() + interval '30 min', '$cust', 'pending', 'ok')" > /dev/null

# Laravel rolls back newest first: r3 baseline (no-op), r3 delta, r2 baseline (no-op), r2 delta.
(cd "$dir" && php artisan migrate:rollback --step=4 --force --no-interaction)
expect "rolled back to r1 through down()" "$ledger" "1 baseline"
expect "data column kept after rollback" "select count(*) from information_schema.columns where table_name = 'appointments' and column_name = 'note'" "1"
expect "data kept after rollback" "select note from appointments" "ok"
q "insert into barbers (name) values ('Sami')" > /dev/null
echo "ok   r2 unique removed by rollback"
if migrate > "$dir/r2-refused.log" 2>&1; then echo "FAIL r2 re-applied over duplicate names" >&2; exit 1; fi
expect "roll forward refused while names are duplicated" "$ledger" "1 baseline"
q "delete from barbers where id <> '00000000-0000-4000-8000-000000000100'" > /dev/null
migrate
expect "rolled forward again" "$ledger" "1 baseline, 2 delta, 3 delta"
