# C1 checkpoint C — versioned migrations: installed state, delta model, change matrix

Written before the delta generator (2026-12-05). It records what the code did at `4166cf4` and the decisions C implements.

## 1. What Go Ship knew about deployed databases (before C)

| Notion                                           | Where it lived                                                                                                                                                                                                                                                           | Evidence of deployment?                                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Stored contract revision                         | `backend_contracts` (append-only rows `project_id, revision, json, draft, ai_basis`)                                                                                                                                                                                     | **No.** A revision is written when Go Ship compiles; nothing says it was packed, downloaded or applied. |
| Compiled pack                                    | Built on request from the newest revision (`buildBackendPack`); nothing is stored                                                                                                                                                                                        | No.                                                                                                     |
| Downloaded pack                                  | Not recorded                                                                                                                                                                                                                                                             | No.                                                                                                     |
| Migration applied locally / staging / production | Not recorded by Go Ship. The user's tools record file names they ran: Supabase CLI `supabase_migrations.schema_migrations`, Laravel's `migrations` table. The TypeScript stack has no runner, so its README says "apply every file in order; they are safe to run twice" | Only in the user's database, and only as file names.                                                    |

What the stacks emitted:

- **Supabase:** one full migration per revision, `NNNN_backend_contract.sql`.
- **TypeScript:** the same SQL in `server/db/migrations/NNNN_backend_contract.sql`.
- **Laravel:** `0001_01_01_000100_go_ship_backend_contract_NNNN.php`, which runs `database/migrations/sql/NNNN_backend_contract.sql`. Its `down()` is empty.
- **C0 security update** (Supabase only): `NNNN_backend_contract_security.sql`, plus `goship/security/rN-{preflight,verify}.sql`.

The full migration is "safe to run twice" (`create table if not exists`, `drop policy if exists` then `create`, `create or replace function`). Applied over an older database, that is exactly the disguised full-schema upgrade this checkpoint must stop:

- a new column of an existing table is silently skipped;
- a new unique or check on an existing table is silently skipped;
- old policies and functions survive unless the separate C0 file also runs.

**Conclusion:** stored revision numbers are generation history only. No component records the deployed baseline.

## 2. Decision: the database's own Go Ship ledger is the source of truth

Every migration Go Ship generates from C on keeps a ledger table in the target database, `public.goship_revisions`. Its columns are `revision`, `kind` (`baseline` / `delta` / `adopted`), `compiler`, `contract_version`, `fingerprint` and `applied_at`.

- The row is written in the same transaction as the change it records.
- On Supabase the table has RLS enabled and no policy, and `anon` / `authenticated` have every privilege revoked.

Each generated file decides from the ledger, at apply time, inside the database:

| Ledger state                                                                              | Delta `r(k-1) → r(k)`                              | Baseline `r(N)`                             |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------- |
| No ledger rows, no Go Ship table of any recorded revision exists (fresh database)         | does nothing                                       | installs `r(N)` and records it              |
| No ledger rows, but Go Ship tables exist (built before C: b5.4, b5.5, C0, or an A/B pack) | **fails**: "adopt this database first"             | **fails**: same                             |
| Ledger at `k-1`                                                                           | applies `r(k-1) → r(k)` and records `k`            | —                                           |
| Ledger at `≥ k`                                                                           | does nothing (already applied)                     | does nothing if the ledger is at `≥ N`      |
| Ledger below `k-1`                                                                        | **fails**: "revision k-1 is missing" (no skipping) | **fails** if below `N` after the deltas ran |

Files are ordered so that, in one run, every delta runs before the baseline of the same revision. As a result:

- a fresh database ends with `baseline r(N)` (or with older baselines followed by deltas, when the user kept older packs' files in the folder; the end state is the same);
- an existing database walks the chain one revision at a time;
- an unadopted legacy database stops before anything is changed.

The TypeScript stack, which re-applies every file, is safe because each file is a no-op once applied.

**Adopting a database built before C (legacy, no ledger).** Go Ship never guesses the installed revision.

- `goship/preflight/installed.sql` is read-only. It reports:
  - the ledger, if any;
  - the framework's migration records, including the legacy `_backend_contract` and C0 `_backend_contract_security` file names;
  - for every recorded revision, whether the live tables and columns match it.
- `goship/adopt/r<k>.sql` exists for every recorded revision of the stack. It:
  - refuses to run if a ledger row exists;
  - asserts that every table and column of `r(k)` exists with the right type and nullability, and raises otherwise;
  - records `k` with kind `adopted`.

  The operator runs it once, for the revision they deployed. When several revisions have the same structure, adopting the oldest matching one is always safe, because the deltas after it re-apply the security state.

- **Repair case:** a legacy database whose later full file silently skipped new columns matches the earlier revision's structure only. Adopting that revision and running the chain then adds what was skipped.
- **Failure case:** if no revision matches, nothing is adopted and the operator must reconcile by hand. This is documented as unsupported.

The ledger fingerprint is a deterministic hash of the revision's managed structure and security lines. Each delta checks that the source row carries the expected fingerprint, so a database built from another project or a different contract history is refused.

## 3. One ordered path (D1)

From C on, every pack ships the whole ordered chain for its stack:

| File                                                                                | Supabase                                                      | TypeScript                                              | Laravel                                                                                                         |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Delta `r(k-1) → r(k)` (every recorded, non-blocked revision pair of the same stack) | `supabase/migrations/2000010100<kkk0>_goship_r<k>.sql`        | `server/db/migrations/2000010100<kkk0>_goship_r<k>.sql` | `database/migrations/2000_01_01_<kkk0>_goship_r<k>.php`, which runs `database/migrations/sql/…_goship_r<k>.sql` |
| Baseline `r(N)`                                                                     | `…<NNN1>_goship_r<N>_baseline.sql`                            | same                                                    | `…<NNN1>_goship_r<N>_baseline.php`                                                                              |
| Preflight (read-only)                                                               | `goship/preflight/r<k>.sql`, `goship/preflight/installed.sql` | same                                                    | same                                                                                                            |
| Adopt                                                                               | `goship/adopt/r<k>.sql`                                       | same                                                    | same                                                                                                            |
| Rollback                                                                            | `goship/rollback/r<k>.sql`                                    | same                                                    | same; it is also the class's `down()`                                                                           |
| Recovery notes                                                                      | `goship/recovery/r<k>.md`                                     | same                                                    | same                                                                                                            |

The version ids are fixed and deterministic: 14 digits with prefix `20000101`, then the revision and a slot. They sort after every legacy `NNNN_…` file and before any migration the user creates with a real timestamp.

- **Supabase CLI:** if the user keeps their own timestamped migrations, a later Go Ship revision is "older" than theirs, so `supabase db push --include-all` is needed. The pack says so.
- **Laravel:** runs pending files in name order, so it needs nothing extra.

The same two contracts always give byte-identical files. File contents carry no timestamps.

## 4. Supported change matrix (fail closed)

| Change `r(k-1) → r(k)`                            | Delta                                                                                                                                                                                                                                                                                                                                | Preflight (read-only)                              | Rollback                                           |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- | -------------------------------------------------- |
| New table                                         | create; if it already exists, its columns must match (else fail)                                                                                                                                                                                                                                                                     | conflicting existing table                         | not dropped (data); listed as an operator action   |
| New nullable column, or one with a default        | `add column`                                                                                                                                                                                                                                                                                                                         | conflicting existing column                        | not dropped (data)                                 |
| New required column without default               | allowed only if the table is empty; otherwise fails                                                                                                                                                                                                                                                                                  | rows that would violate it                         | not dropped                                        |
| Nullable → required                               | fails if nulls exist, else `set not null`                                                                                                                                                                                                                                                                                            | null count                                         | `drop not null` (reversible)                       |
| Required → nullable                               | `drop not null`                                                                                                                                                                                                                                                                                                                      | —                                                  | not restored (would fail on new nulls); listed     |
| Status values added                               | check replaced                                                                                                                                                                                                                                                                                                                       | —                                                  | not narrowed; listed                               |
| New unique group, or column made unique           | fails if duplicates exist, else added                                                                                                                                                                                                                                                                                                | duplicate count                                    | dropped (reversible)                               |
| Unique removed                                    | dropped                                                                                                                                                                                                                                                                                                                              | —                                                  | not restored; listed                               |
| New check                                         | added `not valid`, then validated (fails on bad rows)                                                                                                                                                                                                                                                                                | violating rows                                     | dropped (reversible)                               |
| Check removed                                     | dropped                                                                                                                                                                                                                                                                                                                              | —                                                  | not restored; listed                               |
| New exclusion                                     | added (fails if rows overlap)                                                                                                                                                                                                                                                                                                        | overlap count                                      | dropped (reversible)                               |
| New / removed planned index                       | created / dropped (Go Ship names only)                                                                                                                                                                                                                                                                                               | —                                                  | reversible                                         |
| Policies, column grants, helpers, RPCs (Supabase) | full reconcile to `r(k)`: the C0 access SQL plus `create or replace` for every emitted RPC; every Go Ship-named policy, and every function with Go Ship's signature, that `r(k)` does not emit is dropped (C0 ownership rules: earlier recorded revisions plus Go Ship names and signature); foreign objects reported, never dropped | the objects that will be removed, with definitions | **never restored** (D2); see §5                    |
| Runtime authorization (TS, Laravel)               | `contract.json` of `r(k)`; the runtime refuses to serve when the ledger revision differs from its contract                                                                                                                                                                                                                           | —                                                  | redeploy the code of the revision the ledger names |
| **Blocked** (failed finding, pack not generated)  | table dropped; column dropped; type changed; status values removed; link target or delete rule changed; calculated column changed; audit or soft-delete turned off; a column removed and another added in the same table (possible rename)                                                                                           | —                                                  | —                                                  |

Blocked changes are listed one by one with their table and column. Nothing is skipped silently.

## 5. Rollback and recovery (D2)

A rollback file runs only when the ledger is at `k`. It:

- removes the reversible structure the delta added (indexes, uniques, checks, exclusions; a `not null` the delta set);
- moves the ledger back to `k-1`.

It never re-creates a policy, grant, function or helper. The database keeps `r(k)`'s security, which is equal to or tighter than `r(k-1)`'s by construction, because security moves only through the same containment compiler.

Added tables and columns stay: dropping them would lose data. The recovery notes list them, say how to restore from a backup (point-in-time recovery) when a full revert is really needed, and say that the normal path is to roll forward with a fixed revision. They also list the security changes that must stay applied, and the definitions of what was removed are in the preflight output, for audit only.

Laravel's `down()` runs the same rollback file. Re-applying the delta after a rollback works because added tables and columns that already match are accepted.

## 6. Cases and support

| Case                                                    | Support                                                                                                                                                                               |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fresh install                                           | baseline (or kept older baselines plus deltas)                                                                                                                                        |
| r1 deployed, r3 requested, r2 generated                 | the r2 and r3 deltas are both in the pack; the ledger forces r2 before r3                                                                                                             |
| Revision generated but never downloaded or applied      | no special handling: it is a link in the chain                                                                                                                                        |
| Revision with held operations                           | its delta drops their functions and policies                                                                                                                                          |
| Revision blocked (no pack)                              | left out of the chain (it could never be deployed)                                                                                                                                    |
| C0 security update already applied outside the chain    | adopt the C0 revision; the next delta's reconcile is idempotent (drop if exists)                                                                                                      |
| Legacy database, structure matches a recorded revision  | adopt, then the chain                                                                                                                                                                 |
| Legacy database, structure matches no recorded revision | **operator intervention** (adoption fails and says what differs)                                                                                                                      |
| Failed upgrade                                          | each file is applied in one transaction (`psql -1`, Laravel's migration transaction, `supabase db push`), so a failed file leaves the ledger at the previous revision; fix and re-run |
| Partially applied by hand, outside the files            | **not supported**: the ledger and the structure disagree; adoption checks catch the structural part                                                                                   |
| Target stack changed (e.g. Supabase → Laravel)          | a new database: there is no chain across stacks                                                                                                                                       |

## 7. Decisions made while implementing

- **Revisions compiled before C0 containment (b5.4 and earlier) never get their access applied.** Their stored policies are the ones C0 removed. A delta into, or an adoption of, such a revision applies its structure only; the next contained revision's delta applies contained access and removes the old. Every other file applies its own revision's access.
- **Adoption re-applies the revision** (for a contained revision: tables, rules, indexes, access, functions, then the removal block). Adopting any matching revision is therefore safe, not only the oldest.
- **A pack ships the deltas of its whole chain plus one baseline** (the current revision), the preflight / rollback / recovery of every delta, the adoption of every chain revision and `installed.sql`. Older baselines stay in the user's folder if they kept them; the ledger makes them no-ops.
- **The chain** is the recorded, non-blocked revisions of the same stack, walked back from the current revision while every pair is supported. An unsupported pair ends it; when it is the current pair, the pack is blocked with one `migration-unsupported` finding per change. This replaces checkpoint B's whole-upgrade hold (`upgrade-structure-held`).
- **The fingerprint** is a hash of the structure lines (`structureOf`), so it is stable across compiler versions.
- **Own-server runtimes** carry `revision` in `contract.json` and answer 503 `schema_mismatch` while the ledger is at another revision (TypeScript: checked until it matches once; Laravel: checked on every request, before sign-in and validation).
