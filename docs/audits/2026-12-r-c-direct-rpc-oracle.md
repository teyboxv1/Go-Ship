# Remediation R-C — direct-rpc test oracle (`P-Task.update.Member.own/direct-rpc`)

Status: **implemented, CI green on all four jobs (§6), awaiting review. Not merged.**

- Branch `r-c-direct-rpc-oracle`, from `main` at `0d8e043`.
- Plan: `docs/audits/2026-12-c3-policy-remediation-plan.md` (PR #20), §2 cause C, §3 C, §8 W3, §9 R-C.
- No generated Supabase, TypeScript or Laravel application code changed.
- No policy, grant, column permission or hold changed.
- Nothing was deployed, no production database or migration was touched, and no paid AI call
  was made.

## 1. The defect

**The probe.** The security case `[P-Task.update.Member.own/direct-rpc]` has the role-less user
(`c2d…04`, a different signed-in user) call `public.rename_task(...)` on the **holder's** task.

**The function was right.** The generated function is `security definer`. It re-checks ownership
in its `UPDATE … WHERE` and again after the update, and refuses with `42501 Not found or not
yours`.

**The test was wrong.** `security/cases.ts` set this case's expectation from the principal alone:
`r.principal === 'signed-in' ? 'allow' : 'deny'`. That ignores whose row it is and the rule's
own scope.

## 2. Trace to the C2 definitions

The corrected expectation is the contract's answer for the actor, the target row and the
declared scope: `admits(c, entity, action, 'norole', 'base')` in `security/oracle.ts`. It is the
same oracle every other case uses, and it is built from the contract's policies only, never from
generated SQL or a probe result.

- **Actor:** `norole`, a signed-in member of shop 1 with no granted role.
  - `reaches()` admits them only when the policy does not check a role.
- **Target row:** `base`, the holder's row in shop 1.
  - `covers()` decides `own` by `OWNER[row] === caller`, and `tenant` by shop membership.
- **Scope and grant:** the workshop policy is `Task.update`, role Member, condition `own`, from
  grant G-d1d6130d (Member/own, fields `title`/`status`). The holder owns `base` and `norole`
  does not.
  - So `admits(..., 'norole', 'base') === false`, and the expectation is **deny**.
  - `admits(..., 'holder', 'base') === true`, so the owner is allowed.
- **`create` is unchanged:** a create makes the caller's own new row, so only the principal
  decides. This keeps every create expectation as it was.

## 3. Change

- **`security/cases.ts`:** the direct-rpc case keeps the oracle's expectation for `update` and
  `delete`. Only `create` keeps the principal rule.
- **`security/known-gaps.ts`:** removes exactly
  `workshop-typed / P-Task.update.Member.own/direct-rpc`. The ledger now has 13 entries:
  facility 2, workshop 7 security plus 4 pgTAP.
- **`security/direct-rpc.test.ts` (new):**
  - pins all 23 sample direct-rpc expectations (untyped and typed) and all 7 confirmed-grant
    fixture expectations;
  - asserts that the owner's `allowed` case allows, that `other-owner` and `signed-out` deny, and
    that the direct-rpc case denies, with the oracle's own answers.
- **`compile/direct-rpc-mutation.db.test.ts` (new):** on the shipped workshop-typed migration the
  case passes. A mutant whose `rename_task` has both ownership predicates replaced by `true` (its
  `UPDATE … WHERE` and its re-check; the table policies untouched) makes the case fail. This file
  runs in the CI postgres job on Postgres 16.

## 4. Expectation comparison (requirement 7)

- **Samples:** 23 direct-rpc cases across every sample, untyped and typed.
  - Exactly two expectations change: `workshop` and `workshop-typed`
    `P-Task.update.Member.own/direct-rpc`, from allow to deny.
  - The other 21 are unchanged:
    - 15 creates: allow;
    - facility's 4 Reservation updates: allow, because a tenant-scoped grant admits the shop
      member;
    - workshop's 2 Invoice creates: allow.
- **Confirmed-grant fixtures:** 7 direct-rpc cases, all deny, all unchanged. They were computed on
  `main` and on the branch, and the outputs are identical.

## 5. Generated artifacts against `main` (`0d8e043`)

Every emitter was run on both trees: `emit.ts` (Supabase, 100 files), `emit-ts.ts` (16 packs) and
`emit-laravel.ts` (16 packs). Exactly three files differ, all in the Supabase workshop-typed test
artifacts:

| File                                          | Difference                                                                                                                              |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `workshop-typed.security.test.sql`            | line 92 only: `~ '^rows:[1-9]', '… allows: …'` → `~ '^refused', '… refuses: …'`. `^refused` accepts only 42501/P0001 (`pgtap-probe.ts`) |
| `workshop-typed.security-manifest.json`       | one field of one case: `P-Task.update.Member.own/direct-rpc` `expect` allow → deny (66 cases, header identical)                         |
| `workshop-typed.security.test.known-gaps.txt` | the retired line removed                                                                                                                |

Every migration, every other test and manifest, and every TypeScript and Laravel file is
byte-identical. Holds are therefore unchanged: `takeSeat` and `submitReview` are still held, and
no function is emitted for either.

## 6. Results

| Check                                                                   | Result                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| typecheck, lint (0 errors; 7 pre-existing max-lines warnings), prettier | pass                                                                                                                                                                                                                   |
| `pgtap-security.db.test.ts` + mutation + `security/*` on PGlite         | pass                                                                                                                                                                                                                   |
| the same on PostgreSQL 18 (local)                                       | 13 files, 85 tests passed                                                                                                                                                                                              |
| core and content test suites (PGlite)                                   | core 120 files, 1577 passed, 54 skipped (Postgres-only); content 2/2 (root config)                                                                                                                                     |
| CI (Postgres 16): check, postgres, typescript, laravel                  | runs 49081003549 (push) and 49081041676 (pull_request) at `105d263`: all four jobs green. postgres: 48 pgTAP suites PASS, 0 FAIL, exactly 13 `KNOWN GAP`; `.db.test.ts` 44 files passed, including both mutation tests |

## 7. Still open

The 13 remaining ledger entries are policy defects. They are retired only by R-B (workshop) and
R-A (facility), each with its own tests. The approved next priority is the column-permission
correction R-D, before R-B and R-A.
