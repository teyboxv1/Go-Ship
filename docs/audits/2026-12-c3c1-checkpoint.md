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

## 7. Limitations

- **Typed drafts only.** The protection ships when the draft types the rule (the AI's typing, C3-A). The stored perfume draft, untyped, still compiles without it and still oversells, as on `main`. Only its lock order changed.
- Laravel cases and real pgTAP were not run locally; CI is their proof. The local concurrency runs used PostgreSQL 18.4; CI uses 16.
- The "fill on the direct path" snapshot mutant is equivalent on Supabase: the `_api` guard refuses the direct insert first. Both layers are kept on purpose.
- `TRUNCATE` of a counted table gives nothing back (fail-closed); API roles cannot truncate.
- Rollback records the kept artifacts in its header and a notice, not in a ledger column.
- Workshop has no `unique(seat, member)` (§2).
- takeSeat and submitReview stay held; createBooking stays unavailable. Release is C3-D.
