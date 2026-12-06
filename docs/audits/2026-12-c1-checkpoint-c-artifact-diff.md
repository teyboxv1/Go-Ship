# C1 checkpoint C — artifact diff per sample

Baseline: checkpoint B (`4166cf4`). Compared: checkpoint C (`c039d13`). Every sample in `SAMPLES` and `UNFAMILIAR` (11 apps) was compiled and packed at revision 1 for Supabase, TypeScript and Laravel (33 packs), with no history (a first pack). Each pack was compared file by file, along with its operations, findings and policies. The comparison script and both dumps were kept outside the repo. No snapshot was updated blindly: the single snapshot change (Supabase) is the move of the same SQL into the baseline file, checked below.

## Summary

|                                         | Supabase                       | TypeScript                                   | Laravel                                                |
| --------------------------------------- | ------------------------------ | -------------------------------------------- | ------------------------------------------------------ |
| Packs with migrations                   | 8/8 body identical             | 8/8 body identical                           | 8/8 body identical                                     |
| Blocked packs (grove, huddle, workflow) | blocked before and after       | blocked before and after                     | blocked before and after                               |
| Operations, findings, policies          | identical (33/33)              | identical                                    | identical                                              |
| Files added                             | baseline, adopt r1, installed  | baseline, adopt r1, installed                | baseline SQL + PHP class, adopt r1, installed          |
| Files removed                           | `0001_backend_contract.sql`    | `0001_backend_contract.sql`                  | `0001_backend_contract.sql` + its PHP class            |
| Files changed                           | none                           | `server/contract.json`; `held-routes.json` ¹ | `held-routes.json` ¹                                   |
| Unchanged                               | pgTAP, docs, OpenAPI, adapters | tests, docs, OpenAPI, adapters               | tests, models, policies, routes, docs                  |

¹ Only for the five samples with held operations (barber, clinic, marketplace, perfume, review).

## Every change, explained

1. **The migration moved into the baseline, byte-identical.**
   - Old: `…/0001_backend_contract.sql` (2 header lines + SQL).
   - New: `…/20000101000011_goship_r1_baseline.sql` (Laravel `2000_01_01_000011_goship_r1_baseline.sql`). Its header is the provenance (revision, compiler, fingerprint, preconditions, held operations, rollback). The SQL inside `execute $goship_body$ … $goship_body$` was compared with the old body minus its 2 header lines: identical for all 24 packs that have one.
   - The wrapper adds the ledger (`public.goship_revisions`, RLS on, no grants on Supabase) and decides inside the database: skip if already at r1, refuse if Go Ship tables exist without a ledger ("adopt first"), install and record otherwise.
   - Fixed version ids (`20000101…`), no timestamps in content: re-generating gives the same bytes.
2. **New read-only and recovery files.** `goship/preflight/installed.sql` (installed-state inspection) and `goship/adopt/r1.sql` (record an r1 database built before deltas, after checking its columns). Delta, preflight, rollback and recovery files appear only from r2 on.
3. **Laravel PHP class renamed.** `0001_01_01_000100_go_ship_backend_contract_0001.php` → `2000_01_01_000011_goship_r1_baseline.php`. `up()` runs the SQL file; `down()` of a baseline only explains that a backup must be restored. The legacy class name is listed in `installed.sql`, so a database that ran it is recognised.
4. **`contract.json` carries `revision` (TypeScript pack; Laravel runtime file).** The server answers `503 schema_mismatch` until the ledger reaches that revision. The Laravel `app/GoShip/contract.json` is in the runtime bundle, not in the pack file list, so it does not appear in this diff; the bundle change is in commit `ab6a365`.
5. **`held-routes.json` now lists held operations (bug fix).** Before C the pack called the emitter with a contract already stripped of held operations, so this file was `[]` in every pack although the emitter tests (which call it directly) saw the list. The pack now passes the raw contract; the emitter strips it itself and records what it held. The generated tests use this file to prove a held route is absent. No route, grant or policy changed (operations and policies identical above).

## Not changed, on purpose

- **coffee `placeOrder`** stays an RPC whose body says `null /* TODO: set total on the server */`; the generated TypeScript suite still reports it as 1 todo, not a pass.
- **review `assignReviewer`** stays held (`effect-unsupported`, `unresolved-permission`); no function, policy or route is emitted, and `held-routes.json` lists it.
- **Stored contracts** are not rewritten: packs are compiled from stored rows; the revision history is read, never updated.
