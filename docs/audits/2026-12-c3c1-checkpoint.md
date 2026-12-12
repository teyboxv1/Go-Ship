# C3-C1: capacity and derived rules as database triggers

Status: implemented on branch `c3-c1-capacity-derived` from `main` at `183fe95` (C3-C plan merged; post-merge CI run 48951718581 green on all four jobs). Not merged. C3-C2, C3-D, C3-E and C3-F have not started. Nothing was deployed, no production database was touched, and no paid AI call was made.

Plan: `2026-12-c3c-plan.md` (§3 design, §8 C3-C1 gates, §9 binding corrections).

## 1. What C3-C1 does

- **Planner** (`invariants/plan-server.ts`, `withheld.ts`): a typed `capacity` or `derived` rule gets one artifact.
  - `capacity` covers `remaining` (a parent counter) and `total` (a sum against a limit).
  - `derived` covers `snapshot` (a column copied from a linked row) and `total` (a parent column that is the sum of its lines).
  - An artifact that governs an operation which fails closed today is **withheld** from the pack (travel, §9.5). It compiles only in the test-only compile (`invariantPlan(c, { all: true })`).
- **Capacity trigger** (`capacity-sql.ts`), on the counted table, for every path (RPC, runtime, nested write, cascade, hand-written route):
  - `remaining` takes the quantity in one statement, `update parent set c = c - q where id = link and c >= q`. It never reads the counter into a variable. When nothing is updated it raises `goship:INV-n: not enough left` (`23514`), with no amount in the message.
  - Changing the link or the quantity of an active row is refused. So is deleting an active row, including through a cascade from its order: capacity is never handed back silently.
  - Supporting checks: the counter must stay ≥ 0 and a quantity must be > 0. Each is added only when existing rows satisfy it.
  - The function is `security definer` with `set search_path = ''` and fully qualified names; execute is revoked from `public`, `anon` and `authenticated`.
  - **Supabase only**, two `security invoker` guards:
    - An API role (`anon`, `authenticated`) inserting a counted row directly is refused (`42501`) **before** any capacity check. This leaves no stock oracle, and no snapshot is filled.
    - An API role changing the counter is refused.

  The gate is `current_user`. No session setting changes it, the API roles hold no `SET ROLE` to the owner, and Go Ship's RPCs run as their owner.

- **Derived snapshot trigger** (`derived-sql.ts`, `security invoker`):
  - on a trusted path it copies the source value, whatever the caller sent;
  - on an API role it fills nothing (so a direct insert still fails as today);
  - an update of the column or its link is refused.

  `derived` total recomputes the parent from its lines with a definer trigger and guards the parent column. No fixture ships one; it is covered by the planner and the SQL tests.

- **Lock order:** every write that locks several parents locks them sorted by id: the RPC (`order by id for update`), the TypeScript runtime (`lockSorted`) and Laravel's `Engine::lockSorted`. Crossed multi-line orders therefore cannot deadlock (proven on Postgres).
- **Grants narrowed** (`invariants/server-columns.ts`, Supabase): a counter or derived column of a shipped artifact is removed from `authenticated`'s insert/update column grants. Nothing is widened (§4).
- **Runtime contract:** `rules` (capacity and derived, shipped artifacts only) is added only when an app has one. A rule the database enforces is no longer a TODO in `op.rules`, so the placeOrder no-op rule file disappears (TypeScript and Laravel).
- **Existing inventory** (`reconcile.ts`, `stacks/reconcile-files.ts`), §5.
- **Rollback** keeps capacity and derived artifacts (`KEPT_ON_ROLLBACK`). The rollback file says so in its header and in a notice. As before C3-C1, it never re-creates a grant, policy or function.
- **Compiler:** `c3.b` → `c3.c1`. The structure fingerprint is unchanged.

## 2. Fixtures

| Fixture  | Rule                     | Shipped artifact                                              | Operation                                                                                                                   |
| -------- | ------------------------ | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| perfume  | INV-1 stock              | `capacity` remaining `goship_capacity_order_items_perfume_id` | placeOrder, refuses beyond stock on all 3 stacks                                                                            |
| perfume  | INV-2 price at order     | `derived` snapshot `goship_derived_order_items_unit_price`    | placeOrder                                                                                                                  |
| workshop | INV-2 last seat once     | `capacity` remaining `goship_capacity_seat_takings_seat_id`   | takeSeat is a `create` of `SeatTaking` (`seat`, owner `member` set by the server); **still held** (`linked-row-unreadable`) |
| travel   | INV-1 seats, INV-2 total | **withheld** (createBooking fails closed)                     | createBooking unavailable, unchanged                                                                                        |

Workshop `SeatTaking` (E1): `Seat.left` is declared `integer` (a counter is a whole number), the ownership is `SeatTaking: member` (owner self), and no new rule language was added. A `SeatTaking: via Seat` ownership would have released takeSeat, so it is not used. `unique(seat, member)` was not added: fixture uniques exist only on junctions. A member taking the same seat twice is limited only by capacity. This is a known deviation, recorded here.

## 3. Test results (actual runs)

Local runs, 2026-12-12. PGlite, plus a scratch PostgreSQL **18.4** cluster (trust auth, port 54329). CI runs Postgres **16**, which is the gate; see §7.

| Suite                                                     | Result                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm typecheck` (all packages)                           | pass                                                                                                                                                                                                                                                                                                                                      |
| `pnpm lint`                                               | 0 errors (7 max-lines warnings, all in files this branch does not touch)                                                                                                                                                                                                                                                                  |
| `packages/core` + `packages/content` (PGlite)             | 107 files, 1482 passed, 5 skipped (Postgres-only), 0 failed                                                                                                                                                                                                                                                                               |
| every `.db.test.ts` on PG18 (as the CI `postgres` job)    | 31 files, 197 passed, 0 failed                                                                                                                                                                                                                                                                                                            |
| full `pnpm test`                                          | 1 failure: `apps/mcp-server/test/host-mode.test.ts`, which fails identically on an untouched `main` checkout on this machine (main's CI passed it). Not related to C3-C1.                                                                                                                                                                 |
| T-INV-3 `invariants.db.test.ts` (PGlite and PG18)         | 23/23. Includes perfume and workshop `[INV-n]` capacity and derived cases, plus a mutation per kind (capacity and derived added): dropping the trigger fails the rule's own cases                                                                                                                                                         |
| T-CONC-1 `concurrency.db.test.ts` (PG18, two connections) | 6/6: workshop last seat (two members, `['ok','23514']`, left 0); **read-then-write mutant takes the seat twice** (the test catches it); perfume stock race through `place_order` (one refused, stock 1); crossed multi-line orders both succeed with no deadlock; a failed later line takes nothing; travel seat on the test-only compile |
| T-RECON-1 `reconcile.db.test.ts` (PGlite and PG18)        | 5/5 (§5)                                                                                                                                                                                                                                                                                                                                  |
| generated TypeScript suites, all 15 samples (PG18)        | all pass. `perfume-typed` 20/20, including the two-connection API race and the hand-written-route refusal; `travel-typed` = `travel` (5 + 1 todo)                                                                                                                                                                                         |
| TS mutation (perfume-typed, capacity trigger dropped)     | suite fails on the 3 `[INV-1]` cases. Added to CI                                                                                                                                                                                                                                                                                         |
| Laravel Pest                                              | **not run locally** (no PHP here). New `TriggerRulesTest.php` and `Support/Race.php`, plus a mutation check in `run-laravel.sh`, run in CI only                                                                                                                                                                                           |
| Supabase pgTAP `perfume-typed` (real pgTAP)               | CI `postgres` job only                                                                                                                                                                                                                                                                                                                    |

## 4. Generated artifact and access audit (vs `main` at `183fe95`)

Every sample was emitted from `main` and from this branch (`emit.ts`, `emit-ts.ts`, `emit-laravel.ts`) and compared byte by byte.

- **Travel (§9.5):** the Supabase migrations (`travel`, `travel-typed`), the TypeScript and Laravel baselines, `adopt/r1.sql`, the security manifest, the runtime contract and the held routes differ from `main` **only in the compiler string**. `travel-typed` emits exactly the files of `travel`. The other differences are the shared runtime templates (sorted locking, generated test files) that every app receives.
- **Supabase migrations:** 23 compared. Apart from the compiler string, only the perfume family changes: the sorted lock in `place_order` (perfume, perfume-grants), plus, in `perfume-typed`, the artifacts below. Every access-relevant line that changed:
  - `perfumes.stock` is removed from `authenticated`'s insert and update column grants (**narrowing**).
  - `revoke all on function` from `public, anon, authenticated` for the 4 new trigger functions.
  - One new `security definer` function with `set search_path = ''`.
  - `goship_reconciliations`: RLS on, `revoke all` from `public, anon, authenticated`.
  - **No new grant, policy or role. Nothing widened.**
- **Rollback** (`goship/rollback/r2.sql`, perfume r1 → r2, all 3 stacks): no grant, policy or function is re-created, and no capacity or derived artifact is dropped. The header and a notice name the kept artifacts by marker.
- **C2 history:** grants, revocation history and grant activation are unchanged. The barber, marketplace and perfume grant fixtures produce identical migrations apart from the compiler string and the sorted lock.

## 5. Existing inventory (§9.2)

- The migration's preflight runs under `lock table … in share row exclusive mode`. If counted rows already exist and no reconciliation is recorded, it refuses with `Go Ship INV-1: existing order_items rows already used perfumes.stock … Until then this protection is NOT active.` Nothing changes, and the ledger stays at the earlier revision.
  - On Supabase the earlier `place_order` keeps today's behaviour, **visibly** (ledger at rN-1, README).
  - On TypeScript and Laravel the new app refuses to serve (`503`, ledger mismatch), so it is **contained**.
- Two scripts per counter ship in every pack (`goship/reconcile/<artifact>.{remaining-now,subtract-sold}.sql`) with a README:
  - **Explicit:** the owner picks one and runs it.
  - **Deterministic:** locked, a single transaction.
  - **Idempotent:** a second run changes nothing.
  - They never edit order rows.
  - They refuse once the protection is active, so rows are never counted twice.
  - `subtract-sold` refuses and lists the parents that would go below 0.
- Proven (T-RECON-1, PGlite and PG18):
  - refusal over sold stock, with r1 left in place;
  - `subtract-sold` applied twice subtracts once (10 − 3 = 7);
  - history is kept;
  - 8 is refused and 7 is taken;
  - reconciling after activation is refused;
  - deleting an order is refused (the cascade);
  - after the rollback, a direct line and `place_order` are both refused beyond stock;
  - re-applying r2 does not subtract again;
  - `remaining-now` keeps the counter;
  - a negative result is refused with nothing recorded (not even the table);
  - a fresh database needs no reconciliation.

**Deviation from §9.2:** the plan describes an `inventory-baseline` decision answered in Go Ship before the delta is emitted. C3-C1 ships the same two choices as owner-run, recorded scripts plus a refusing preflight, so no wrong guess can be baked into a migration. The decision UI belongs with C3-E (Build Check and test manifest). The preflight message names the scripts but does not list the affected parents; `subtract-sold` lists them.

## 6. Gates (§8)

1. All applicable capacity and derived rules compile: **yes.** perfume ×2 and workshop ship; travel ×2 compile on the test-only compile.
2. Workshop last-seat concurrency: **pass** on PG18 locally; PG16 in CI.
3. Perfume cannot oversell, including concurrent and multi-line orders: **pass** (pgTAP, T-CONC-1, generated TS; Laravel in CI).
4. Existing inventory migration safe or explicitly blocked: **yes** (§5).
5. Hidden-product disclosure still prevented: **yes.** The RPC's "Not found" check runs before any insert, the direct path is refused before any capacity check, and the generated suites' "copies Perfume values only from rows the caller may see" passes, including in `perfume-typed`. The CI snapshot-scope mutation still targets it.
6. No rollback reintroduces overselling: **yes** (T-RECON-1).
7. Travel booking remains unavailable: **yes.** Byte-identical apart from the compiler string; `legacy-live.db.test.ts` passes.
8. Existing C0–C2 regressions pass: **yes** locally (core, generated TS); Laravel and pgTAP in CI.
9. All four CI jobs: see the PR.
10. Generated artifacts and migration changes audited: **yes** (§4).

## 7. Limitations (see also §8.7)

- **Typed drafts only.** The protection ships when the draft types the rule (the AI's typing, C3-A). Since the merge gate (§8) an untyped stock rule no longer leaves its operation live: placeOrder is **held** until a draft types the rule. An application already deployed from an earlier revision is not patched: it stays vulnerable until the owner applies the new revision's migrations.
- Laravel cases and real pgTAP were not run locally; CI is their proof. The local concurrency runs used PostgreSQL 18.4; CI uses 16.
- The "fill on the direct path" snapshot mutant is equivalent on Supabase: the `_api` guard refuses the direct insert first. Both layers are kept on purpose.
- `TRUNCATE` of a counted table gives nothing back (fail-closed); API roles cannot truncate.
- Rollback records the kept artifacts in its header and a notice, not in a ledger column.
- Workshop has no `unique(seat, member)` (§2, §8.4).
- takeSeat and submitReview stay held; createBooking stays unavailable. Release is C3-D.

## 8. Merge gate (PR #14 review)

Added after review of PR #14 at `5afc846`. The accepted C3-C1 architecture is not reopened. One compiler change, one generator fix, and tests.

### 8.1 Legacy untyped stock: fail closed

**Finding.** A stored perfume draft types INV-1 "Stock never negative" as no kind. Under C3-C1, `placeOrder` stayed live while nothing took stock. A row lock counted as enough, though it only serialises orders.

**Can the stored rule be resolved deterministically to the approved capacity spec?** No. The spec needs four facts the stored rule does not have:

- which table counts against the stock;
- which column is the quantity;
- what the counter means (what is left, or what there was at the start);
- which rows are active.

Inferring them from table shapes would be a guess. Rewriting the stored contract is forbidden.

**Change.** `rules/transaction-holds.ts`, called last in `validateContract`, adds a hold. A `transaction` rule located on an operation counts as enforced only by a database artifact that ships. Until then the operation is held (`critical-rule-unenforced`).

- Typing can only release this new hold. It never holds anything new, and a hold set earlier stays whatever the typed kind.
- An operation that already fails closed (a required column nothing fills: travel `createBooking`) is left as it is.
- Applicable cases, checked over every sample, typed and untyped:
  - perfume `placeOrder` (newly held);
  - workshop `submitReview` and `takeSeat` (already held);
  - travel `createBooking` (fails closed, unchanged).

**Historical paths.** All five real stored contracts (`__fixtures__/b5.4`, `b5.5`) were upgraded with `upgradeContract`, the no-AI recompile. Only two have a transaction rule on an operation:

- **perfume (b5.5, v1, both stacks):** read v1 → v2 → v3 → v4, then the current compiler. The upgrade holds `placeOrder` and flags a security update: `placeOrder is held: … INV-1 "Stock never negative" (transaction on placeOrder) …`.
- **travel (b5.5):** unchanged.

No other stored contract changes. There are no stored v2 or v3 perfume rows; the v1 row passes through every upgrader. Every path (cached excepted) re-runs `validateContract`. A cached revision is one already compiled by this compiler, so none from an earlier compiler can bypass the hold.

**Legacy behaviour matrix:**

| Draft / revision                                       | placeOrder                                                                     | Stock on a new database                                              | Existing database                                                               |
| ------------------------------------------------------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Untyped, as deployed by b5.5–c3.b                      | live                                                                           | **oversells** (T-LEGACY-STOCK: 10 sold against stock 1)              | vulnerable until the owner applies the new revision                             |
| Untyped, upgraded or recompiled now (any v1–v4 source) | **held** on all 3 stacks (no function, no route, listed in `held-routes.json`) | cannot sell                                                          | revision-2 migrations drop `place_order` and keep every row and the stock value |
| Untyped, upgraded again                                | held (no release)                                                              | —                                                                    | —                                                                               |
| Untyped + confirmed grants                             | held                                                                           | no table path opens (only the separately granted own-address insert) | —                                                                               |
| Typed (a new draft that types INV-1 `capacity`)        | live, trigger-enforced                                                         | cannot oversell                                                      | the migration refuses until one reconcile script runs (§5)                      |

Nothing is applied automatically. Go Ship does not claim an already-deployed app is patched.

### 8.2 Generator fix found by the gate

The generated Supabase security suite (`supabase/tests/security.test.sql`) of `perfume-typed` failed 7 assertions, and CI never ran it. The cause: its fixtures seed `perfumes.stock = 1`, and the fixture order line takes that one unit (the seed runs as the owner, a trusted path). Every later `place_order` probe was then refused as "not enough left".

**Fix (`pgtap-world.ts`):** a shipped capacity counter is seeded with 1000. That is room for every fixture row and probe, and it is never a refusal by stock. `pgtap-security.db.test.ts` now includes `perfume-typed`.

### 8.3 Direct-table and trusted-write evidence

These tests run against the shipped migration: PGlite locally, Postgres 18.4 locally, Postgres 16 in CI.

- **`T-TRUSTED-WRITE` (`compile/invariants/trusted-write.db.test.ts`)**, on `perfume-typed` and `perfume-grants`:
  - A shopper's direct `order_items` insert, using only the columns the API role may insert, is refused by the trigger itself (`goship:INV-1: order_items rows are created only through their operation`). A full insert with a price is refused by privileges.
  - The trusted path is "not an API role" (`current_user`), so nothing a caller sends or sets can claim it:
    - a forged `request.jwt.claim.role = service_role` is refused;
    - `session_replication_role = replica` and `disable trigger all` both need the owner or a superuser;
    - every `goship_%` trigger function is closed to `anon` and `authenticated`.
  - `SET ROLE` is not probed: API callers cannot send it (PostgREST connects as `authenticator`), and this harness connects as a superuser.
  - Stock, price and line price cannot be updated directly; stock stays 5.
  - An unpublished perfume is refused with exactly the message of a missing one, so stock leaks nothing. Signed-out visitors cannot read it.
  - **Positive controls:**
    - `place_order` works, takes stock and snapshots the live price (a payload `unit_price` is ignored);
    - the owner path takes stock.
  - **Mutants, both killed:**
    - the `_api` trigger removed;
    - the gate made "always trusted".

    With the gate removed, RLS still refuses the direct insert: the trigger is a second layer, and it widened nothing.
- **C2 bypass audit** (`security-bypass.db.test.ts`, `perfume-grants`, now typed): all 17 probes behave as C2 expects. The direct line probe is now refused by the INV-1 guard.
- **Generated suites:**
  - `security.test.sql` passes for `perfume-typed` and `perfume-grants`;
  - the hidden-product mutation (`security-mutations.db.test.ts`, `unpublished-product`) is still killed.
- **Snapshot trigger:** it fills nothing for API roles. Direct inserts stay refused, as before C3-C1 (`T-LEGACY-STOCK` untyped-grants case: 16 of 17 probes refused (the 2 function probes find no function); the one allowed is the separately granted own-address insert).

### 8.4 Workshop deviation

- **Last-seat rule:** INV-2 ships as the `capacity` trigger on `Seat.left`. The workshop last-seat race (T-CONC-1) gives `['ok','23514']` and `left` ends at 0; the `[INV-2]` pgTAP cases pass.
- **No `unique (seat, member)`:** plan E1 asked for it, but the draft cannot name the member column, which the server sets. This is not hidden:
  - no rule, case or manifest entry claims "one seat per member";
  - Build Check can only report INV-2, which is the last seat.
- **Guard test:** `plan.test.ts`, "workshop: per-member uniqueness is not claimed, and takeSeat stays held without it", fails when someone adds the uniqueness or releases takeSeat. The uniqueness must exist before C3-D releases takeSeat.
- `takeSeat` and `submitReview` stay held.

### 8.5 Reconciliation deviation (§9.2)

The plan asked for an in-app decision. C3-C1 ships instead a **manual, owner-run step**: two scripts plus a migration that refuses and says "NOT active". This is not a Go Ship product decision; the README and the refusal both say so. The scripts are:

- **Idempotent:** a primary key on the ledger, so a second run is a notice.
- **Safe against a wrong repeat:** running the other script afterwards changes nothing (the first choice stands). Running after activation is refused. Concurrent runs are serialised (share row exclusive lock).
- **Never below zero:** a script that would take a counter below 0 is refused, and nothing is recorded.
- **Access-controlled:** `goship_reconciliations` has RLS, and `public`, `anon` and `authenticated` are revoked. A caller can neither record a choice (so the preflight can't be skipped) nor read one. The migration still refuses afterwards.

Tests (T-RECON-1, 7/7): the 5 earlier cases, plus "the other script run by mistake afterwards changes nothing" and "a caller cannot record a choice (or read one) to skip the check".

### 8.6 Generated artifact differences (vs PR head `5afc846`)

Every sample, untyped and typed, plus every grant fixture was emitted on all 3 stacks with stack targets and compared by hash, ignoring the compiler string:

| Pack                                                                                            | Change                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `perfume` (untyped), all 3 stacks                                                               | placeOrder held. Supabase: no `place_order` (migration, contract and security tests). TS: `server/rules/place-order.ts` gone, `held-routes.json` gains it. Laravel: route, `PlaceOrderRule.php` and registry entry gone, `held-routes.json` gains it. Adopt and manifest list it as held. |
| `perfume-typed`, `workshop-typed` (Supabase)                                                    | `security.test.sql`: counter fixture 1000 (§8.2)                                                                                                                                                                                                                                          |
| `perfume-grants` (test fixture)                                                                 | now typed. It is a test fixture, not a shipped sample.                                                                                                                                                                                                                                    |
| everything else, including `travel`, `travel-typed`, `workshop`, `perfume-typed` TS and Laravel | byte-identical                                                                                                                                                                                                                                                                            |

No grant, policy, role or function is added. The only access change is removal (the untyped `place_order`).

### 8.7 Remaining limitations

- Already-deployed untyped apps oversell until their owner applies the new revision. Go Ship cannot patch them.
- Releasing an untyped stock operation needs a new draft that types the rule. There is no in-app typing yet (C3-E).
- Workshop per-member uniqueness is missing (§8.4).
- Reconciliation is manual (§8.5).
- Laravel and real pgTAP run only in CI, and Postgres 16 only in CI (locally 18.4).
- `apps/mcp-server/test/host-mode.test.ts` fails on this machine, identically on `main`.
