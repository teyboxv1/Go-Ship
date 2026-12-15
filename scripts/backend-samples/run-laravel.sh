#!/usr/bin/env bash
# Runs each sample's generated Laravel backend on real Postgres: copies it over a fresh copy of the
# Laravel skeleton, migrates twice (and re-applies the contract SQL: it must be safe to run twice),
# then runs its Pest suite. Finally the mutation checks: each breaks one protection on purpose, and
# the suite must fail by the case that covers it.
# Usage: bash scripts/backend-samples/run-laravel.sh <skeleton> <generated-out>
# Needs PHP 8.4 (Pest 5.3), Composer and the DB_* / PG* environment variables of a Postgres test database.
set -euo pipefail
skeleton="$1"
out="$2"
work="$(dirname "$skeleton")/run"

reset_db() {
  psql -v ON_ERROR_STOP=1 -q -c 'drop schema public cascade; create schema public;'
}

prepare() {
  local name="$1" dir="$work/$1"
  rm -rf "$dir"
  cp -a "$skeleton" "$dir"
  cp -a "$out/$name/." "$dir/"
  reset_db
  (cd "$dir" && php artisan migrate --force --no-interaction && php artisan migrate --force --no-interaction)
  for f in "$dir"/database/migrations/sql/*.sql; do psql -v ON_ERROR_STOP=1 -q -f "$f"; done
}

mkdir -p "$work"
for sample in "$out"/*/; do
  name="$(basename "$sample")"
  echo "::group::$name"
  prepare "$name"
  (cd "$work/$name" && ./vendor/bin/pest --log-junit junit.xml)
  echo "::endgroup::"
done

# C2-D: each security case gets its own status from its own Pest tests (before the mutation
# checks below rebuild two of the sample folders).
npx tsx "$(dirname "$0")/../security-evidence.ts" laravel "$work"

# The names of the failed cases of a mutation run (from its JUnit report).
failed_cases() {
  (cd "$work/$1" && php -r 'foreach (simplexml_load_file("mutation.xml")->xpath("//testcase[failure or error]") as $t) echo $t["name"], PHP_EOL;')
}

# Runs a sabotaged sample: its suite must fail, and by the named case. Then the same sample as
# generated again: it must pass, so the failure came from the sabotage and nothing else.
expect_caught() {
  local name="$1" case="$2"
  if (cd "$work/$name" && ./vendor/bin/pest --log-junit mutation.xml > mutation.log 2>&1); then
    echo "The suite passed with $3: the tests do not protect it." >&2
    exit 1
  fi
  failed="$(failed_cases "$name")"
  echo "$failed"
  grep -qF "$case" <<< "$failed"
  prepare "$name"
  (cd "$work/$name" && ./vendor/bin/pest --log-junit restored.xml > restored.log 2>&1) || { tail -40 "$work/$name/restored.log" >&2; exit 1; }
  echo "restored: $(tail -5 "$work/$name/restored.log" | grep 'Tests:')"
}

# The list reads through Access::scope (the rows its read rules allow) and, for a personal list,
# the contract's own-rows condition. Both are dropped: what is left is a list of everyone's rows.
echo "::group::mutation check (clinic, owner scope removed from the list)"
prepare clinic
engine="$work/clinic/app/GoShip/Engine.php"
test "$(grep -cF "::query()->whereRaw('('.\$scope[0].')', \$scope[1]);" "$engine")" = 1
sed -i "s/::query()->whereRaw('('\.\$scope\[0\]\.')', \$scope\[1\]);/::query();/" "$engine"
if grep -qF "whereRaw('('.\$scope[0]" "$engine"; then exit 1; fi
drop_mine='const f=process.argv[1],fs=require("fs"),c=JSON.parse(fs.readFileSync(f));let n=0;for(const o of c.operations)if(o.query?.mine){delete o.query.mine;n++}if(!n)process.exit(1);fs.writeFileSync(f,JSON.stringify(c))'
node -e "$drop_mine" "$work/clinic/app/GoShip/contract.json"
expect_caught clinic "a user never sees another user's rows" "a leaking owner scope"
echo "::endgroup::"

# A personal list of a table everyone may read ("my tools") is protected by its own-rows
# condition alone: without it, the read rules let everyone's rows through.
echo "::group::mutation check (tool-library, own-rows condition removed)"
prepare tool-library
node -e "$drop_mine" "$work/tool-library/app/GoShip/contract.json"
expect_caught tool-library "a role holder sees its own rows, never another user's" "personal lists of everyone's rows"
echo "::endgroup::"

# Linked names: with members readable by themselves only, a list must leave out their names. First
# the unchanged server (the suite must pass), then one that skips the linked table's read rules.
echo "::group::mutation check (tool-library, linked names without their read rules)"
prepare tool-library
private='const f=process.argv[1],fs=require("fs"),c=JSON.parse(fs.readFileSync(f)),n=c.policies.length;c.policies=c.policies.filter(p=>!(p.entity==="Member"&&p.action==="read"&&p.condition==="all"));if(c.policies.length===n)process.exit(1);fs.writeFileSync(f,JSON.stringify(c))'
node -e "$private" "$work/tool-library/app/GoShip/contract.json"
(cd "$work/tool-library" && ./vendor/bin/pest --filter='leaves the name out')
related="$work/tool-library/app/GoShip/Related.php"
test "$(grep -cF "whereRaw('('.\$scope[0].')', \$scope[1])" "$related")" = 1
sed -i "s/->whereRaw('('\.\$scope\[0\]\.')', \$scope\[1\])//; s/\$rule = Visible::fieldRule(.*/\$rule = null;/" "$related"
grep -qF '$rule = null;' "$related"
expect_caught tool-library "leaves the name out: the person may not read the linked row" "names of rows the person may not read"
echo "::endgroup::"

echo "::group::mutation check (marketplace-sellers, tenant scope leaking)"
prepare marketplace-sellers
contract="$work/marketplace-sellers/app/GoShip/contract.json"
node -e "const f=process.argv[1],fs=require('fs'),c=JSON.parse(fs.readFileSync(f));c.entities.Listing.tenantSql+=' or true';fs.writeFileSync(f,JSON.stringify(c))" "$contract"
grep -q "or true" "$contract"
if (cd "$work/marketplace-sellers" && ./vendor/bin/pest --log-junit mutation.xml > mutation.log 2>&1); then
  echo "The suite passed with a leaking tenant scope: the tests do not protect it." >&2
  exit 1
fi
failed="$(cd "$work/marketplace-sellers" && php -r 'foreach (simplexml_load_file("mutation.xml")->xpath("//testcase[failure or error]") as $t) echo $t["name"], PHP_EOL;')"
echo "$failed"
grep -q "another shop's user never sees or changes its rows" <<< "$failed"
echo "::endgroup::"

# C2-C bypass audit: a snapshot copied without the caller's read scope (an unpublished perfume's
# name and price) must fail "copies Perfume values only from rows the caller may see".
echo "::group::mutation check (perfume-grants, snapshot read scope removed)"
prepare perfume-grants
engine="$work/perfume-grants/app/GoShip/Engine.php"
grep -qF "whereRaw('('.\$readable[0].')', \$readable[1])" "$engine"
sed -i "/whereRaw('('.\$readable\[0\].')', \$readable\[1\])/d" "$engine"
if grep -qF "whereRaw('('.\$readable[0]" "$engine"; then exit 1; fi
if (cd "$work/perfume-grants" && ./vendor/bin/pest --log-junit mutation.xml > mutation.log 2>&1); then
  echo "The suite passed with snapshots copied from unreadable rows: the tests do not protect it." >&2
  exit 1
fi
failed="$(cd "$work/perfume-grants" && php -r 'foreach (simplexml_load_file("mutation.xml")->xpath("//testcase[failure or error]") as $t) echo $t["name"], PHP_EOL;')"
echo "$failed"
grep -q "copies Perfume values only from rows the caller may see" <<< "$failed"
echo "::endgroup::"

# C3-C1: with the capacity trigger dropped, the stock cases must fail (the trigger is the
# enforcement on every path, not the engine).
echo "::group::mutation check (perfume-typed, capacity trigger dropped)"
prepare perfume-typed
# Pest's RefreshDatabase re-runs the migrations (migrate:fresh), which read this SQL file: the
# mutant goes into the file, so the trigger stays dropped whenever the schema is rebuilt.
drop='drop trigger if exists "goship_capacity_order_items_perfume_id_take" on public."order_items";'
for f in "$work"/perfume-typed/database/migrations/sql/*.sql; do printf '\n%s\n' "$drop" >> "$f"; done
psql -v ON_ERROR_STOP=1 -q -c "$drop"
if (cd "$work/perfume-typed" && ./vendor/bin/pest --log-junit mutation.xml > mutation.log 2>&1); then
  echo "The suite passed without the capacity trigger: the tests do not protect stock." >&2
  exit 1
fi
failed="$(cd "$work/perfume-typed" && php -r 'foreach (simplexml_load_file("mutation.xml")->xpath("//testcase[failure or error]") as $t) echo $t["name"], PHP_EOL;')"
echo "$failed"
grep -q "never takes more than is left" <<< "$failed"
echo "::endgroup::"

# C3-C2 (TEST ONLY pack): with the precondition evaluator skipped, the [INV-n] cases must fail.
echo "::group::mutation check (review-preconditions, precondition evaluator skipped)"
prepare review-preconditions
engine="$work/review-preconditions/app/GoShip/Engine.php"
test "$(grep -c 'Preconditions::check(' "$engine")" = 2
sed -i 's/Preconditions::check(/(fn (...$skipped) => null)(/' "$engine"
if grep -q 'Preconditions::check(' "$engine"; then exit 1; fi
if (cd "$work/review-preconditions" && ./vendor/bin/pest --log-junit mutation.xml > mutation.log 2>&1); then
  echo "The suite passed without the precondition evaluator: the tests do not protect it." >&2
  exit 1
fi
failed="$(cd "$work/review-preconditions" && php -r 'foreach (simplexml_load_file("mutation.xml")->xpath("//testcase[failure or error]") as $t) echo $t["name"], PHP_EOL;')"
echo "$failed"
grep -q "\[INV-2\] decideManuscript → accepted: refused (422 rule_broken)" <<< "$failed"
grep -q "\[INV-6\] decideManuscript → rejected: refused (422 rule_broken)" <<< "$failed"
grep -q "\[INV-5\] submitReview: refused (422 rule_broken)" <<< "$failed"
echo "::endgroup::"

# C3-D1 (TEST ONLY pack): a move with several targets that silently takes the first one when the
# request names none must fail the [TARGET] cases.
echo "::group::mutation check (review-preconditions, missing target defaults to the first)"
prepare review-preconditions
moves="$work/review-preconditions/app/GoShip/Moves.php"
test "$(grep -c "(\$input\['to'\] ?? null)" "$moves")" = 1
sed -i "s/(\$input\['to'\] ?? null)/(\$input['to'] ?? \$targets[0])/" "$moves"
if (cd "$work/review-preconditions" && ./vendor/bin/pest --log-junit mutation.xml > mutation.log 2>&1); then
  echo "The suite passed with a default target: the tests do not protect it." >&2
  exit 1
fi
failed="$(failed_cases review-preconditions)"
echo "$failed"
grep -q "\[TARGET\] decideManuscript: a missing, unsupported or forged target is refused" <<< "$failed"
echo "::endgroup::"

# C3-D1: with the REPEATABLE READ refusal of parent-locked counts removed, the [ISOLATION] case
# run through the real route at that level must fail.
echo "::group::mutation check (review-preconditions, repeatable read guard removed)"
prepare review-preconditions
pre="$work/review-preconditions/app/GoShip/Preconditions.php"
test "$(grep -c "=== 'repeatable read'" "$pre")" = 1
sed -i "s/=== 'repeatable read'/=== 'never'/" "$pre"
if (cd "$work/review-preconditions" && ./vendor/bin/pest --log-junit mutation.xml > mutation.log 2>&1); then
  echo "The suite passed without the isolation guard: the tests do not protect it." >&2
  exit 1
fi
failed="$(failed_cases review-preconditions)"
echo "$failed"
grep -q "\[ISOLATION\] \[INV-6\] decideManuscript → rejected at repeatable read" <<< "$failed"
echo "::endgroup::"
