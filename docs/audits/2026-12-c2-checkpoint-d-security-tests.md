# C2 checkpoint D — generated security tests

Branch `c2-grants`, continuing from C2-C (`65e448e`). Scope: tests generated from each grant's meaning, a security-test manifest that records what each test actually showed, mutation testing of the generated artifacts, Supabase privilege hardening, linked-row authorization, and a forward security migration for projects that already exist. C2-E (confirmation UI), C3 invariants, C4 capability derivation and C5 trials are out of scope and untouched.

**What these tests prove, and what they do not.** A passing generated test shows that one rule of one generated backend behaves as the grant says, for the cast and rows the test seeds. It does not prove an arbitrary application secure. No count of tests stands in for a case: each case carries its own status per stack, and a case with no deciding test is `unsupported` with a reason, never counted as verified.

## 1. What is generated (`packages/core/src/backend/security/`)

`securityPlan(c)` lists every case of a contract:

- **Rule cases** (`rules.ts`, `cases.ts`). One rule per confirmed grant operation (`grantRule`), and one per C0/C1 policy that no grant covers (`policyRule`), with the same semantics. Each rule yields:
  - `allowed` (the positive control);
  - `no-role` (the caller is a shop member without the role, so membership does not hide the role check);
  - `signed-out`;
  - `other-owner` (forged owner on create);
  - `other-tenant`;
  - `same-tenant-other-owner`;
  - `field-read`, `field-write`, `server-field`;
  - `invalid-link`;
  - `direct-table` and `direct-rpc`.
- **Function cases** (`function-cases.ts`). One set per generated database function:
  - `fn-allowed`;
  - `fn-definer` (SECURITY DEFINER/INVOKER read from `pg_proc`);
  - `fn-anonymous`, `fn-no-role`, `fn-wrong-owner`, `fn-wrong-tenant`;
  - `fn-forged-identity`, `fn-unpermitted-field`, `fn-precondition`;
  - `fn-invalid-link`.
- **Held cases.** One per held or revoked operation. The function must be absent, or the table write must be refused.

Expectations come from an oracle (`oracle.ts` `admits`). It models:

- role reach;
- own / tenant / all conditions;
- whether each tenant-path hop is readable under the caller's own RLS;
- whether the linked rows the generated checks read are readable.

It does not use operation or role names.

## 2. The manifest (`goship/security-manifest.json`, every stack)

`securityManifest(c, stack, revision, compiler)` lists every case with:

- revision and compiler;
- grant ID and meaning hash (null for policy rules);
- operation, entity and action;
- scope and fields;
- expectation (`allow` / `deny`) and the probe description;
- per-stack evidence: the test IDs and a status.

Statuses are `generated`, `executed-passed`, `executed-failed`, `not-executed` and `unsupported` (with a reason).

`scripts/security-evidence.ts` runs in CI after each stack's tests. It merges the runner's results (Supabase TAP, vitest JUnit, Pest JUnit) into the manifest through `withEvidence`:

- `executed-passed` only when every listed test ran and passed;
- a failure makes the case `executed-failed`;
- a missing, skipped or todo test makes it `not-executed`.

The script fails the job on any `executed-failed` or `not-executed` case. Each run uploads `security-evidence.json` as an artifact.

## 3. Supabase / Postgres 16 tests (`supabase/tests/security.test.sql`)

`compileSecurityTap(c)` writes one pgTAP assertion per case. Each assertion runs `gs_test.probe` as the real `anon` or `authenticated` role, with a JWT subject, inside a savepoint that is always undone.

The fixture world (`pgtap-world.ts`):

- **Cast:** holder, peer and no-role in shop 1, outsider in shop 2. Holder, peer and outsider hold every granted role; no-role holds none.
- **Rows:** base, peer and outsider rows, plus a hidden row outside the read slice.
- **Missing fixtures:** a probe that needs a missing fixture row reports `GSFIX` and fails. It never passes vacuously.

Results on PGlite (all samples, unfamiliar fixtures and grant fixtures): **306 probes passed, 0 failed, 31 unsupported**. The unsupported cases each carry a reason, for example:

- an unfinished function (a TODO rule) cannot be called for a positive case;
- the table is written only as nested lines;
- a guest-open function has no signed-out denial to test;
- a held table write that another grant still allows;
- a function that sets the link itself.

CI runs the same suites on Postgres 16 (postgres job: `run.sh`, then the evidence step).

## 4. TypeScript and Laravel parity

`runtime-tests.ts` maps a case to the generated runtime tests whose own assertions decide it (`<operation> > <test>`; Pest adds `it `). When no generated runtime test decides a case, the case is `unsupported` on that stack, with a reason. Typical reasons:

- the database function or table is not exposed: own-server stacks have no direct table or RPC path;
- no route of the grant is generated on this stack;
- the create needs its business rule (the tests are todos);
- no generated test decides the case.

This is a **parity limitation, not a weakened rule**. The runtime enforces the same grant, but fewer of its cases have a dedicated runtime test than on Supabase. TypeScript evidence is complete locally (every listed test found and passed). Laravel names are verified in CI only.

## 5. Mutation testing (`compile/test-mutations.ts`, `security-mutations.db.test.ts`)

Each operator weakens the generated Supabase migration. The generated security tests then run against it. The operators:

| Operator              | Weakening                                                                  |
| --------------------- | -------------------------------------------------------------------------- |
| `owner-filter`        | `owner = auth.uid()` becomes `true`                                        |
| `tenant-check`        | `is_member(shop)` calls become `true`                                      |
| `role-widened`        | `has_role(...)` becomes "any signed-in user"                               |
| `anonymous-allowed`   | policies and function grants also go `to anon`; sign-in guards unreachable |
| `field-restriction`   | column grants become whole-table grants                                    |
| `rpc-guard`           | every guard `raise` becomes a no-op                                        |
| `linked-row`          | policy link checks and function "Not found" checks removed                 |
| `unpublished-product` | place_order copies an unpublished perfume (the C2-C leak)                  |
| `restoreRevoked`      | the revoked barber grant's policies restored                               |

Every operator is killed on at least one fixture. The test asserts the exact survivors, so a new survivor fails it. Each survivor is equivalent or unverifiable on its fixture:

| Operator            | Survives on                           | Why (as asserted in the test)                                                                                                                                 |
| ------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tenant-check`      | marketplace                           | No caller may read any listing (`browseListings` is held), so the shop branch of the offer rule can never hold.                                               |
| `anonymous-allowed` | barber-revoked, marketplace           | Every widened rule still needs a role or an owner a signed-out visitor cannot have (`has_role` is not executable by anon).                                    |
| `anonymous-allowed` | travel                                | `create_booking` is already open to signed-out visitors; its tables keep refusing them.                                                                       |
| `field-restriction` | coffee                                | The widened tables have no write policy: RLS still refuses every write.                                                                                       |
| `rpc-guard`         | barber, clinic                        | The only guards removed are "Sign in first" (anon has no EXECUTE, so unreachable) or link checks on rows every caller may read.                               |
| `rpc-guard`         | travel, coffee                        | The functions have TODO lines: no call runs to the end, so their guards cannot be observed until the rules are written (unverifiable, not claimed as killed). |
| `linked-row`        | barber-grants, barber, travel, clinic | Every linked row (barbers, flights, doctors) is readable by every caller: the link check cannot refuse (equivalent).                                          |

**CI runtime mutation (TypeScript, perfume-grants).** The step that removes the snapshot read scope had become an **equivalent mutant** after the linked-row work: the new link check reads the same perfume through the same scope and still refuses. The step now removes both reads, which is the full C2-C leak, and the suite must fail on "copies Perfume values only from rows the caller may see".

## 6. Supabase privilege hardening (`53672c4`)

Supabase grants `anon` and `authenticated` ALL on new tables in `public`. Earlier migrations took back insert, update and delete per column, but left four gaps:

- TRUNCATE, which ignores RLS;
- REFERENCES and TRIGGER;
- anon's table-level insert and update;
- writes on `user_roles`, `tenant_members` and `idempotency_keys`.

These are now revoked. `privileges.db.test.ts` audits the **catalog**, not the HTTP API, because no endpoint issuing TRUNCATE does not make the privilege harmless. The audit covers:

- a fresh install and a re-run, for every sample and fixture;
- a pre-C2-D database, where the test proves TRUNCATE empties an RLS-protected table, fixed by its next delta;
- r1 → r2 versioned migrations.

## 7. Linked-row authorization (`9d4da59`)

A write that sets a reference must name a row its caller may read. The checks run on every stack:

- Supabase: `WITH CHECK` subqueries under the referenced table's RLS, and function checks before the write;
- the runtimes: a read of the linked row through its read scope, refused with 404.

When no read rule reaches the target, the operation is held (`linked-row-unreadable`), never silently allowed.

Findings fixed:

- facility `reserve_equipment` reserved another site's equipment;
- a shopper could attach another user's address through the table;
- a buyer could offer on a draft listing.

Operations newly held:

- marketplace and marketplace-sellers `makeOffer`;
- review `submitReview`;
- barber-revoked booking.

## 8. Existing applications: forward security migration and remediation

`CONTRACT_COMPILER_VERSION` is now `c2.d`. A stored project compiled by an earlier compiler is recompiled without an AI call (`ensureBackendContract` → `upgradeContract`) into a **new revision**. The revision's `security-change` findings include `compilerSecurityNotes` (`upgrade-notes.ts`), and only the notes that apply to the contract are added:

- TRUNCATE / REFERENCES / TRIGGER and helper-table writes (Supabase);
- linked-row checks, when the contract has unchecked references;
- copied values, when the contract has snapshots.

These notes are added to the narrowed policies and newly held operations. The pack's "Security update" section lists them, with the steps to apply the update: back up; run the ledger check and preflight on staging; apply the migrations; run the tests; then production. **Go Ship does not patch any database**: an app already deployed keeps the old access until its owner applies the new revision's migrations.

`forward-security.db.test.ts` builds a perfume store from the migration an earlier compiler produced: the current one without the hardening, without link checks, and with the unpublished-product leak. On that same database:

1. **Before:**
   - a shopper orders an unpublished perfume and its price (999) is copied;
   - `authenticated` can TRUNCATE;
   - the audit lists the holes.
2. Revision 2 (the upgrade) is flagged, and its migrations are applied.
3. **After:**
   - the unpublished perfume is refused ("Not found: a Perfume");
   - TRUNCATE is denied;
   - the audit is empty;
   - a live perfume still sells at 100 (the positive control).

A contract already at `c2.d` gets no compiler notes, so re-upgrading is silent only when nothing changed.

## 9. Limitations

- Results cover the generated backends of the samples and fixtures, with the seeded cast. They do not cover hand-edited code or rules the generator does not model (C3 invariants).
- TypeScript and Laravel decide fewer cases with a dedicated test than Supabase (§4). Those cases are recorded as unsupported, not as verified.
- Some operators survive mutation on some fixtures (§5). Each survivor is documented as equivalent or unverifiable there; none is claimed as killed.
- `compilerSecurityNotes` reports what the current compiler enforces. It cannot know which earlier Go Ship build produced a given live database, so every pre-C2-D project receives the notes.
- Nothing in the product confirms grants yet (C2-E). Grant cases are exercised through the controlled fixtures.

## 10. CI evidence (run 47871065448, head `5591607`, all four jobs green)

Per-case statuses from `security-evidence.json`. No case failed and none was not executed.

| Stack                        | Executed and passed | Unsupported (with reason) | Failed | Not executed |
| ---------------------------- | ------------------: | ------------------------: | -----: | -----------: |
| Supabase / Postgres 16       |                 306 |                        31 |      0 |            0 |
| TypeScript (Postgres 16)     |                  98 |                       178 |      0 |            0 |
| Laravel / Pest (Postgres 16) |                  98 |                       178 |      0 |            0 |

These are sums over 11 samples and fixtures on Supabase and 12 on the runtimes (facility runs only there). They summarize per-case statuses; they are not a security claim. The runtime unsupported cases are mostly direct table and RPC cases, which have no path on own-server stacks, and grant cases with no dedicated runtime test (§4). On Postgres 16, all nine mutation operators pass with exactly the recorded survivors, and the TypeScript perfume-grants runtime mutation (both reads removed) is killed.
