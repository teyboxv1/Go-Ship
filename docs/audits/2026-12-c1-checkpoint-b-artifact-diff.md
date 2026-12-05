# C1 checkpoint B — artifact diff per sample

Baseline: checkpoint A (`ae0bdd4`). Compared: the working tree of checkpoint B. Every sample in `SAMPLES` and `UNFAMILIAR` (11 apps) was compiled and packed for Supabase, TypeScript and Laravel (33 packs). Each pack was compared file by file, along with its operations, findings and policies. The compiler-version stamp in file headers was masked (`b5.5` → `c1.b`). The runtime bundles were compared once per stack.

## Summary

|                                       | Supabase                                                                                         | TypeScript             | Laravel                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------- | ---------------------- |
| Tables, columns, constraints, indexes | unchanged (11/11)                                                                                | unchanged (11/11)      | unchanged (11/11)      |
| Policies (RLS / runtime)              | unchanged (11/11)                                                                                | unchanged (11/11)      | unchanged (11/11)      |
| Held operations                       | unchanged (same set, 11/11)                                                                      | unchanged              | unchanged              |
| Transport changes                     | coffee `placeOrder`, workflow `moveDocument`                                                     | none (always `http`)   | none (always `http`)   |
| Generated files changed               | coffee (migration, pgTAP, OpenAPI, contract doc), workflow (contract doc), review (contract doc) | review (contract doc)  | review (contract doc)  |
| Runtime bundle                        | —                                                                                                | `delete` handler added | `delete` handler added |

Every operation now records `effect` and `effectSource`. All sample drafts declare their effect: each one equals what b5.5 acted on, except `assignReviewer` (see below).

## Every change, explained

1. **coffee / Supabase — `placeOrder`: `table` → `rpc`.**
   - `orders.total` is server-only, required, and has no default.
   - The approved transport rule says a create that leaves a server-set column empty cannot be a direct insert.
   - The old direct insert (`insert({ id })`) could never fill `total`, so it failed at run time.
   - The pack now has a `place_order` security-definer function, plus a `has_function` pgTAP check (plan 30 → 31), an RPC path in OpenAPI and an `rpc` adapter.
   - The function body still says `null /* TODO: set total on the server */`. This is the existing TODO convention for server-set values, so the coding tool must fill it in.
   - Policies are unchanged.
2. **workflow / Supabase — `moveDocument`: `table` → `rpc`.**
   - Invariant R3 (`service`, "Move only after approval") names this operation. The rule sends operations with service or transaction rules to a function.
   - The operation is held by C0 (unresolved permission), before and after. No function or grant is emitted, and only the contract doc's table and adapter lines change.
3. **review (all stacks) — `assignReviewer`, held for the right reasons.**
   - Before: held because it "needs to change Assignment rows", since b5.5 treated it as an update.
   - Now:
     - its effect is declared `create` on Assignment;
     - the state machine says it also moves `Manuscript.status` (submitted → in_review);
     - the access needs include an update of Manuscript.
   - It is held twice:
     - `effect-unsupported`: Go Ship does not generate the second write yet;
     - `unresolved-permission` on the Manuscript update (Phase C2 question).
   - No function, route, adapter or grant is generated before or after. The only file change is the contract doc's hold text.
4. **Runtimes (TypeScript, Laravel).** They gain a `delete` handler: scope check `delete`, then the business rule, then delete, all in one transaction, with 404 "not found, or not yours". No sample operation has the effect `delete`, so no sample route uses it.
5. **OpenAPI (Supabase direct table writes).** The method now comes from the effect: create → `post`, delete → `delete`, update/transition → `patch`. It no longer comes from the operation's name. No sample's method changed.

Nothing else changed. In particular, no table, column, unique, check, exclusion, index or policy changed in any of the 33 packs. The checkpoint B structure guard (`upgrade-structure-held`) therefore does not fire for any of them, as T-COMPAT-1 checks for b5.4, b5.5 and checkpoint A rows.

## Snapshot

`stacks/__snapshots__/supabase-snapshot.test.ts.snap` was updated for coffee only (item 1). The other five samples' snapshots were identical byte for byte.
