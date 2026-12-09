# C3-B: database invariant compiler

Status: implemented on branch `c3-b-db-kinds` from `main` at `494ec2e` (C3-A merged; post-merge CI run 48404418987 green on all four jobs). Not merged. C3-C to C3-F have not started.

Plan: `2026-12-c3-plan.md` (§4 kinds, §6 checkpoint B, §10 binding requirements).

## 1. What C3-B does

- **Planner** (`core/backend/compile/invariants/plan*.ts`): every rule typed as `unique`, `check`, `exclusion`, `reference`, `immutable` or `transition` gets exactly one enforcing artifact.
  - A rule whose spec equals a structure Go Ship already compiles (a unique key, a named check, a no-overlap rule, a foreign key) **reuses** that constraint and gains only its marker.
  - Any other rule gets its own artifact: a unique index (partial when the spec has `where`), a named CHECK, an EXCLUDE constraint, or a trigger.
  - Rules on the same artifact share it: one immutability trigger per table, one transition trigger per state field. The trigger's legal moves are the union of the rules' moves and the state machine's own moves, so a rule adds proof and never a second machine.
  - Long names are cut to 63 bytes with a stable hash.
- **SQL** (`invariants/sql.ts`, `triggers.ts`), emitted after the tables in every stack's schema (Supabase, TypeScript, Laravel):
  - every statement re-runs safely (baseline and every delta re-run them);
  - a new constraint or index is added only when no existing row breaks it; otherwise the migration stops with `Go Ship INV-n: existing <table> rows break the rule …` inside the delta's transaction, and nothing changes;
  - every artifact carries `comment on … is 'goship:INV-n'` and a `-- goship:INV-n (kind)` line;
  - `btree_gist` is installed when a typed rule needs a new EXCLUDE constraint, as well as for structure ones.
- **Triggers:**
  - `immutable`: refuses an update that changes the frozen columns, or an update/delete of a whole frozen row (`23001`). With `after`, only rows already in those states are frozen. Whole-row rules also get a `before truncate` trigger.
  - `transition`: refuses a change of the state field outside the legal moves (`23514`). On Supabase, when every move runs through a Go Ship function, an API role (`anon`, `authenticated`) changing the field directly is refused (`42501`), so the function's checks and effects cannot be skipped by writing the column (plan §10.6).
  - Triggers fire for every role and path: direct table writes, `security definer` functions, the service role, the table owner. Only a superuser disabling triggers bypasses them, which is not an API path.
  - Trigger functions get no `execute` grant (as Go Ship's other trigger functions).
- **pgTAP** (`invariants/pgtap*.ts`), appended to `supabase/tests/backend_contract.test.sql`. Every case is named `[INV-n] …`. Each artifact gets:
  - **marker:** the database object carries `goship:INV-n`;
  - **negative:** a breaking write by the table owner, the path a Go Ship function or the service role takes, is refused with the expected SQLSTATE;
  - **positive control:** a boundary value is accepted, back-to-back bookings are allowed, rows outside a partial unique's slice do not count, a legal move succeeds, a new immutable row can be added;
  - **direct path:** signed-in user B (owner of every fixture row) writes the table directly with errors swallowed. Then, as the table owner (who sees every row; as B, RLS could hide one), the test asserts that no broken row exists, or that the row is unchanged.
- **Rollback** (`goship/rollback/rN.sql`): drops the artifacts the newer revision created, before the structural undo. A reused structure constraint is never dropped by a rule rollback.
- **Compiler:** `c3.a` → `c3.b` (`CONTRACT_COMPILER_VERSION`). The structure fingerprint is unchanged: rule artifacts are not structure.

## 2. What C3-B does not do (strict release policy)

- **Releases nothing.** `heldOperations` never reads the plan. A unit test asserts held operations are identical, typed vs untyped, for all 17 fixtures. Workshop `takeSeat` and `submitReview` stay held.
- **Server kinds are untouched:** no `capacity`, `precondition` or `derived` (C3-C).
- **No change to C0–C2 authorization:**
  - grants, policies and C2 grant activation are unchanged;
  - the transition trigger's API-role guard only tightens a column the API roles cannot already write in any fixture;
  - the full C0–C2 suites pass.
- **No stored revision or migration file is rewritten.** An existing database gets the artifacts with its next revision's delta (§6).

## 3. Implemented kinds and artifact examples

| Kind         | Artifact                                                           | Example (fixture, generated SQL)                                                                                                          |
| ------------ | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `unique`     | structure constraint, or unique index (partial with `where`)       | grove INV-1: `create unique index "pledges_sapling_id_when_status_key" on public."pledges" ("sapling_id") where "status" in ('active')`   |
| `check`      | structure constraint, or named CHECK                               | workshop INV-2: `alter table public."seats" add constraint "seats_left_range_rule" check ("left" >= 0)` (after a guard for existing rows) |
| `exclusion`  | structure EXCLUDE, or `<table>_<resource>_<start>_no_overlap_rule` | barber INV-1 reuses `appointments_barber_id_starts_at_no_overlap`                                                                         |
| `reference`  | the column's foreign key (marker only)                             | (no fixture drafts one; T-INV-3 adds review INV-9 `Review.manuscript → Manuscript`)                                                       |
| `immutable`  | `goship_immutable_<table>` trigger (row + truncate)                | workflow INV-1: `document_versions` rows cannot be updated, deleted or truncated                                                          |
| `transition` | `goship_transition_<table>_<field>` trigger                        | workshop INV-1 + INV-3: `tasks.status` moves only `todo→review`, `review→done`; members cannot write it directly                          |

## 4. Compiled vs unresolved: 41 rules in 17 fixtures (typed drafts)

| State                                       | Rules | Detail                                                                                                                                                    |
| ------------------------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database kind, compiled (reused constraint) | 8     | barber/clinic/facility exclusion; clinic, review and grove checks; review and huddle uniques                                                              |
| Database kind, compiled (new artifact)      | 7     | grove INV-1 partial unique; workflow INV-2, INV-4 uniques; workflow INV-1 immutable; workshop INV-1, INV-3 transition (one trigger); workshop INV-2 check |
| Database kind, not compilable               | 0     | the planner reports a reason for any; none in the fixtures                                                                                                |
| Server kind, typed (C3-C)                   | 6     | travel/perfume `capacity` and `derived`; review INV-2, INV-5 `precondition`                                                                               |
| Implementation contract                     | 5     | unchanged (pending, never more than claimed)                                                                                                              |
| Unresolved                                  | 15    | unchanged from C3-A: 13 authorization rules without a confirmed grant carrying their scope, workflow INV-3, facility INV-3                                |

On stored drafts (typed from structure only), the 8 reused rules compile the same way and gain only their markers and `[INV-n]` cases. No new artifact appears for them.

## 5. Design review: workshop INV-2 "last seat once"

C3-A typed it as `check Seat.left 0..`. The check is correct and is now enforced (`seats_left_range_rule`). It does **not** prove the rule. Evidence (`seat.db.test.ts`, two real connections, Postgres 16 in CI only; PGlite never stands in):

1. **In-place decrement** (`left = left - 1`): the second transaction waits for the row lock, re-reads 0 and is refused by the check (`23514`). One take.
2. **Read-then-write** (both read 1, both write 0): both commit, the check never fires, and `left` is 0. **Two members hold the last seat.**

"Once" needs the seat consumed atomically under the parent lock: a `capacity` rule (`remaining` model, takeSeat as the consuming operation, quantity 1, and the release moves if seats can be given back). The typed spec does not carry that. The missing requirement is a `capacity` spec for takeSeat, which C3-C compiles.

Until then `takeSeat` stays held. It is held today by C0's unresolved-permission rule, and C3-B releases nothing. Members cannot write `seats` directly today: there is no policy, so RLS refuses it. No invariant-language change was made.

## 6. Migration upgrade and rollback safety

- **Fresh install:** the baseline creates the artifacts after the tables.
- **Existing database, next revision:** the delta re-runs the schema extras, which add any missing artifact. If existing rows break a new rule, the delta stops with the rule id and the ledger stays at the earlier revision (T-INV-4: grove r1 with two active pledges for one sapling → r2 refused; one lapsed → r2 applies; the index refuses a second active pledge).
- **Rollback:** `goship/rollback/r2.sql` drops the r2 artifacts first, then undoes structure. The ledger goes back to r1, rows are untouched, and rolling forward again re-adds the artifacts (T-INV-4).
- **Same revision recompiled by `c3.b`:** a database already at that revision is not changed. Its baseline does nothing once the ledger records it, so artifacts arrive with the next revision. Stored revisions are never rewritten.
- **Installed-ledger security:**
  - the ledger, fingerprints, adoption, preflight and security-update paths are unchanged;
  - `T-MIG-1`, recovery, grants and held-route database tests pass unchanged.

## 7. Evidence

- **T-INV-3** (`invariants.db.test.ts`, Postgres 16 in CI):
  - for every typed fixture with a database rule, plus review with a typed `reference` and barber with a non-reused `exclusion`, the migration applies twice and every `[INV-n]` case passes;
  - **mutation per kind:** with its artifact removed, the rule's own non-marker case fails. 10 mutants: unique (reused, new, partial), check (reused, new), exclusion (reused, new), reference, immutable, transition. All killed.
- **T-INV-4** (`invariants-paths.db.test.ts`):
  - **workshop:** the owner's legal move succeeds; a signed-in member's direct write of `tasks.status` is refused even along a legal move; `complete_task` (definer RPC) moves `review→done`; an illegal move is refused for the owner too;
  - **workflow:** versions cannot be updated, deleted or truncated by the owner;
  - **own-server SQL (TypeScript/Laravel identity):** the same transition trigger and check enforce, with no API-role guard;
  - **grove:** the upgrade and rollback chain in §6.
- **Real pgTAP:** the CI `postgres` job now also emits `<fixture>-typed` runs (11 fixtures, test suite only) through `run.sh` on Postgres 16 with the pgTAP extension. Locally on PGlite, all 35 runs pass.
- **Unit:** `plan.test.ts` covers reuse vs new, names, markers, the Supabase-only guard, the rollback set, name hashing and holds unchanged.

## 8. Changes to generated artifacts

Compared with `main` (tree `c3d1eb7` = `494ec2e`): 17 fixtures × 3 stacks, stored drafts and typed drafts, every pack file, phases, held operations, policies, grants, operations and validation. **3,510 entries; 72 differ** once the compiler string is normalised.

- **Unchanged everywhere:** held operations, policies, grants, operations and validation findings (0 differences).
- **Stored drafts:** barber, clinic, review and facility change. The changes are the `goship:INV-n` comments on constraints they already had, the `[INV-n]` pgTAP cases (with the larger `plan(n)`), the adoption files that embed the schema, and the Supabase phase text that counts assertions. No new constraint, index or trigger appears in a stored draft's SQL. The 6 Supabase snapshots show exactly this, plus the compiler string.
- **Typed drafts:** the same four, plus workshop, which gains `seats_left_range_rule` and the `tasks.status` transition trigger.
- **No pack change:** grove, workflow and huddle packs are blocked on `main` too (unresolved decisions), so they ship no SQL. Their artifacts are exercised directly by T-INV-3/T-INV-4. All other fixtures have no typed database rule.
- **Structure fingerprints** are unchanged for every revision.

## 9. Known limits and follow-ups

- **Transition roles:** move roles are enforced by the operation (C2 checks in the RPC), not by the trigger. The trigger enforces legal moves on every path and, on Supabase, that API roles move a state only through a Go Ship function.
- **Own-server stacks:** the artifacts are in their migrations and proven by T-INV-4 on SQL. Their generated Vitest/Pest suites do not yet carry `[INV-n]` cases; that belongs with the manifest work (C3-D/E).
- **Pre-existing failures, not C3-B's:**
  - workshop's fixture fails 4 owner-read pgTAP cases on `main` (no member rows);
  - review and facility fail allowed-probes in their generated security suites on `main`. Neither fixture was in CI's sample run before.
  - The typed runs added here run only their contract test suite.
- **Equivalence of reuse:** a structure check or exclusion is reused only when its spec is identical. A differently written equivalent rule gets its own constraint, which is redundant but correct.

## 10. Verdict

**GO for C3-B.**

- Every database kind (`unique`, `check`, `exclusion`, `reference`, `immutable`, `transition`) compiles to a traceable `goship:INV-n` artifact.
- Its `[INV-n]` cases pass on Postgres 16 with real pgTAP.
- One mutant per kind is killed (10 in all).
- Direct writes and the RPC path behave as required.
- Migrations upgrade, refuse bad data and roll back safely.
- No operation was released.
- Workshop "last seat once" is **not** complete with its check: it needs a `capacity` spec, and takeSeat stays held for C3-C.

CI on `366d6f6` (run 48409996887): typescript, laravel, check and postgres all succeeded. The postgres job ran:

- 186/186 database tests on Postgres 16, including T-INV-3, T-INV-4 and the two-connection seat test, with nothing skipped;
- the 11 `<fixture>-typed` pgTAP runs on the pgTAP extension, all passing.

Locally:

- typecheck passes;
- lint passes (0 errors);
- the full suite is 1,658 passed, with only the known local-only `host-mode` failure (it fails on `main` too) and the 6 snapshots this change updates.
