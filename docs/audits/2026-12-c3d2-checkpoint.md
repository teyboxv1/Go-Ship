# C3-D2: controlled release machinery (rule holds, C3-B artifacts, authorization links)

Status: **implemented on `feat/c3-d2-controlled-release`; awaiting the D2 release review (plan §6, §9.6). Not merged.** Nothing was deployed, no production database or migration was touched, no paid AI call was made, and no stored revision was rewritten.

Plan: `2026-12-c3d-plan.md` (PR #18), approved with binding amendments (§9). D1 is closed (PR #19, `2026-12-c3d1-checkpoint.md`). The owner authorized D2's implementation and verification only. D3 (travel createBooking) has not started.

**State change in shipped packs:** the workflow and grove contracts are no longer blocked as a whole (E2). **Every operation keeps an independent hold, so no operation becomes executable.** Huddle and every other contract are unchanged (§2).

## 1. What changed

### 1.1 C0 task 10 accepts C3-B artifacts (plan §2.2, E1)

`validate/invariants.ts` (pass 4) still finds every C0-critical `constraint`/`rls` rule with no structure artifact. A rule located on a table now counts as enforced only when `rules/c3b-evidence.ts` proves all of these on a **counterfactual** typing of the contract (E1 (a): typing is pure; nothing is stored):

1. **Typed.** The rule is `typed` as a C3-B database kind: unique, check, exclusion, reference, immutable or transition.
   - Server kinds (capacity, derived, precondition) are never counted here.
   - Contract kinds and unresolved rules are never counted.
2. **Scoped.**
   - The rule is located on a table, not an operation.
   - The artifact is on that table and, when the location names columns, on exactly those columns.
   - An `rls` rule counts only as an `immutable` artifact.
3. **Compiled.** The shipped plan builds it. A withheld artifact does not count, and neither does an uncompiled one. The test-only `{ all: true }` compile is never read.
4. **Marked.** The database object's own comment (`comment on …`) carries `goship:INV-n`.
5. **Bound.** The generated pgTAP suite has an `[INV-n]` refusal case (`throws_ok`). A marker check alone is not enough.

When all five hold, the finding is `invariant-compiled` (status ok, naming the artifact) instead of `invariant-unenforced`. Any missing part keeps the rule blocking, exactly as before.

**E1 assertion (§9.2, state 4).**

- At the end of `validateContract`, `shippedRuleHolds` re-proves every `invariant-compiled` rule.
- It proves them on the **pack Go Ship ships**: the final typed contract without its held operations, which is what `stacks/index.ts` compiles.
- If the prediction and the shipped pack differ, the evidence is dropped and the rule blocks the contract again (fail closed).

The operation rule hold (`unenforcedFor`, `critical-rule-unenforced`) is unchanged code. It reads the C0 finding, so an operation stops being held for a table rule exactly when C0 accepts that rule. Every other hold is computed as before.

### 1.2 Authorization links (plan §2.3, §9.3)

`typing/link-kinds.ts` + `typing/grant-evidence.ts`. A `grant` rule is typed only when each linked C2 grant meets all of these:

- **Confirmed for exactly its current meaning:**
  - `effectiveStatus` is confirmed, so the confirmation's semantics hash equals the grant's;
  - it is not denied, and nothing about it is unresolved;
  - its id is the hash of that meaning.
- **Enforced:** a compiled policy names the grant, so activation accepted it on this stack.
- **Covering:**
  - every operation the rule governs is decided by confirmed grants (`grant-enforced`);
  - each of those operations' roles is covered by a linked grant's policy.

Revoking or changing a grant puts the rule back to `unresolved` on the next revision. Its operations are re-held by the existing `grant-revoked`. A link changes typing only: it releases no hold in D2. As E6 requires, no default fixture carries such a grant.

### 1.3 Compiler version: unchanged (`c3.c2`)

The compiler version is the cache basis. D2 does not bump it, so every generated file stays byte-identical to `main` (§5), and no snapshot changes.

The consequence is fail-closed. A workflow or grove revision stored before D2 keeps its stored, blocked result until it is recompiled for another reason. It is never rewritten, and nothing it holds is released silently. A recompile produces a new revision.

## 2. Operation release matrix (before = `main` 1b9a346, after = this branch)

Measured on all 29 CI sample runs. The test that verifies it is `validate/release-matrix.test.ts`, against `__fixtures__/c3-d2/matrix-main.json`.

| App / contract        | Operation                                 | Before (main)                                                       | Required evidence                                                                                                   | After D2                                     | Why authorized                                               |
| --------------------- | ----------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------ |
| workflow-typed        | (contract)                                | **blocked**: `invariant-unenforced` INV-1, INV-2, INV-4             | INV-1 immutable trigger `goship_immutable_document_versions`; INV-2/INV-4 unique; markers; bound `[INV-n]` refusals | **not blocked**                              | plan §2.2, E2; each artifact mutation-proven (§3)            |
| workflow-typed        | defineState                               | held: critical-rule-unenforced (INV-4), unresolved-permission       | INV-4 enforced (above)                                                                                              | held: unresolved-permission                  | §2.1: compiled rule leaves the open list; other hold remains |
| workflow-typed        | saveVersion                               | held: critical-rule-unenforced (INV-1/2), unresolved-permission     | INV-1, INV-2 enforced                                                                                               | held: unresolved-permission                  | same                                                         |
| workflow-typed        | approveVersion                            | held: critical-rule-unenforced (INV-1/2), unresolved-permission     | INV-1, INV-2 enforced                                                                                               | held: unresolved-permission                  | same                                                         |
| workflow-typed        | moveDocument                              | held: critical-rule-unenforced (INV-3), unresolved-permission       | INV-3 precondition: **unresolved** (no state machine)                                                               | **unchanged**                                | not authorized: rule unresolved                              |
| workflow-typed        | listDocuments                             | held: unresolved-permission                                         | a person's permission                                                                                               | **unchanged**                                | —                                                            |
| grove-typed           | (contract)                                | **blocked**: `invariant-unenforced` INV-1                           | INV-1 partial unique `(sapling) where status in (active)`, marker, bound `[INV-1]` refusal                          | **not blocked**                              | plan §2.2, E2; mutation-proven                               |
| grove-typed           | pledgeSapling                             | held: critical-rule-unenforced (INV-1), unresolved-permission       | INV-1 enforced                                                                                                      | held: unresolved-permission                  | §2.1                                                         |
| grove-typed           | listSaplings                              | held: unresolved-permission                                         | a person's permission                                                                                               | **unchanged**                                | —                                                            |
| huddle-typed          | (contract)                                | **blocked**: INV-3                                                  | INV-3 `Signal read member`: needs a confirmed, enforced Presence `member` grant (§1.2)                              | **blocked (unchanged)**                      | not authorized: no grant (E6)                                |
| huddle-typed          | open/joinSession, sendSignal, listSignals | held                                                                | —                                                                                                                   | **unchanged**                                | —                                                            |
| workshop-typed        | submitReview                              | held: effect-unsupported                                            | —                                                                                                                   | **unchanged**                                | —                                                            |
| workshop-typed        | takeSeat                                  | held: linked-row-unreadable                                         | —                                                                                                                   | **unchanged**                                | —                                                            |
| travel / travel-typed | createBooking                             | not held; fails closed (`total` never filled; INV-1/INV-2 withheld) | capacity + derived artifacts shipped (D3 §2.4, §9.7)                                                                | **unchanged** (withheld; still fails closed) | belongs to D3                                                |
| every other run (24)  | every operation                           | as on main                                                          | —                                                                                                                   | **identical**                                | —                                                            |

The executable set of every run is identical to `main`. The only blocked contract left is huddle-typed. Untyped fixtures (`grove`, `workflow` without typed drafts) stay blocked exactly as on main (`check/c0-rules.test.ts`, `unfamiliar.db.test.ts` unchanged and passing).

## 3. Proof

| Plan item                                         | Test                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Metamorphic hold test (§4)                        | `validate/release-matrix.test.ts`: every run's state equals main except the named releases. "One rule at a time": releasing any one of workflow's three rules keeps the others blocking and every operation held. With none released, the state is exactly main.                                                                                                                                                                                                                                                                                  |
| Mutations (§4)                                    | `rules/c3b-evidence.test.ts`, each mutant caught:<br>• M1 rule counted as compiled when it is not (unresolved, no spec, server kind, table gone);<br>• M2 bound-test requirement ignored (no `[INV-n]` refusal; marker only);<br>• M3 wrong table, columns or operation;<br>• M4 `rls` rule counted as a non-immutable artifact;<br>• M5 withheld or test-only artifact (travel);<br>• M6 shipped pack differs from the prediction (the rule re-blocks).<br>`typing/grant-evidence.test.ts`: accept a revoked grant; accept a wrong meaning hash. |
| Bound evidence on a real database (§9.2, state 3) | `rules/c3b-release.db.test.ts` (PGlite locally, Postgres 16 in CI). For each released rule, its own `[INV-n]` cases pass on the shipped pack, and fail with its artifact dropped. A guard test pins the releasable kinds to the C3-B kinds T-INV-3 mutates.                                                                                                                                                                                                                                                                                       |
| Grant links (§9.3)                                | `typing/grant-evidence.test.ts`, on the barber grant fixture (E6):<br>1. missing, unconfirmed or denied grant;<br>2. wrong meaning hash, or an id that is not the meaning's hash;<br>3. grant narrower than required (an operation role it does not cover);<br>4. wrong role, an undecided operation, a grant not enforced;<br>5. revocation;<br>6. a grant that matched before but changed meaning;<br>7. the next revision after revocation (rule unresolved, `grant-revoked`, the stored revision untouched).                                  |
| §9.6 exposure                                     | `validate/release-exposure.test.ts` reads the generated packs on all three stacks. For workflow and grove:<br>• no operation in the runtime contract, OpenAPI or routes; every operation is in `held-routes.json`;<br>• no function but helpers and the rules' own triggers;<br>• Supabase: RLS on every table, and no policy but `user_roles_read_own`;<br>• server stacks: no database grant at all.                                                                                                                                            |
| v1–v4 compatibility                               | Same file:<br>• a stored v4 revision reads back unchanged and validation never mutates it;<br>• a stored v3 row (no typed drafts) keeps its stored findings and stays blocked on re-validation.<br>Existing `versions/*.test.ts` pass unchanged.                                                                                                                                                                                                                                                                                                  |

R-B, R-C, R-D and D1 regression suites, the known-gap ledger and every existing test pass unchanged (§4). No test was weakened, and no snapshot was updated.

## 4. Results

See the PR for the local and GitHub CI numbers.

## 5. Generated output (main vs this branch)

- **CI sample emit** (`emit.ts`, `emit-ts.ts`, `emit-laravel.ts`, all runs): byte-identical to `main`. That covers every Supabase migration, pgTAP and security suite, every TS/Laravel app, the security manifests and the known-gap evidence.
- **Packs of the unfamiliar and workshop typed fixtures on all three stacks:**
  - workflow-typed and grove-typed: main wrote only `docs/backend-contract.md`, because the contract was blocked. This branch writes the full pack, with every operation held (§3, §9.6 checks). Their Supabase migration, pgTAP and security suites are the ones CI already ran on main (byte-identical).
  - huddle, review, facility and workshop: byte-identical.
- **Authorization policies, migrations and security tests:** no difference anywhere.

## 6. Remaining limitations

- Server-kind rule holds (precondition, capacity, derived) are not released by D2. Review `decideManuscript`/`submitReview` and workflow `moveDocument` keep `critical-rule-unenforced`. Releasing them needs per-stack shipped-artifact evidence for runtime code, a later checkpoint.
- An authorization link types a rule but releases no hold. Huddle stays blocked until a person confirms a Presence `member` grant and C0's `rls` check accepts it.
- The workflow and grove packs on TS/Laravel are checked structurally here. Their generated TS/Laravel suites are not in CI's sample run. There are no operations to call, and the Supabase SQL is the one CI runs.
- travel createBooking is unchanged: D3.
