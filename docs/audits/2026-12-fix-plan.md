# Go Ship Phase 2 remediation: fix plan (C0–C5)

- **Date:** 2026-12-04
- **Based on:** commit `4be9a8e`, `docs/audits/2026-12-audit.md`, and the approved design direction
- **Status:** for review. No code has been changed.

**Conventions**

- File paths are relative to the repo root. `core/…` means `packages/core/src/…`.
- Effort figures are engineering estimates for one developer working with AI assistance. They are not measurements.
- "Critical" has a deterministic definition, given in §1.4.

---

## 0. Root causes, and how this plan removes them

| Defect | Root cause (verified in code) | Fix (milestone) | Regression guard |
| --- | --- | --- | --- |
| **P0-A** A Seller can write another Seller's store and offers | `core/backend/policies.ts:32-34`: any role classified `staff` (`derive.ts:147-163` name regex) gets read, create, update and delete with condition `all` on every core table except tenant-owned ones. The tenant table itself (Store) and buyer-owned rows (Offer) fall through to `all`. | **C0:** staff grants are limited to the operations that name the role, and scoped to tenant membership through foreign-key paths. **C2:** grants become explicit, validated data, and role names and levels no longer create grants. | T-SEC-1 (Seller isolation, 3 stacks); T-META-1 (rename/swap); mutation: widen a scope → T-SEC-1 fails; CI grep gate on name regexes in authorization code |
| **P0-B** Rules recorded without enforcement or tests | `core/backend/apply-draft.ts:136-175` `buildInvariants` only records rules. No code turns a location into an artifact. `testId` is only printed (`pack/contract-doc.ts:145`, `pack/phase-lines.ts:30`). `validate/refs.ts:55-58` skips locations that contain `(`. | **C0:** a rule with no artifact can never show as `ok`. **C3:** a closed set of typed rule kinds, each compiled to an artifact and a test bound to the rule id; everything else becomes an implementation contract with evidence states. | T-INV-1 (unimplemented critical rule ≠ verified); coverage gate (every critical rule → artifact + bound test); mutation per kind |
| **P0-C** A contract passes validation but its migration fails | `apply-draft.ts:118-125` `addUnique` stores raw draft names. `validate/refs.ts` never checks `uniques`, `checks` or `exclusions`. Owner paths are re-parsed by regex in 4 places (`compile/rls.ts:9`, `compile/indexes.ts:16`, `validate/access.ts`, `stacks/own-server-sql.ts`). | **C0:** one resolver used by the compiler and the validator; unresolved names are `failed`; final gate applies the SQL in PGlite. **C1:** typed references remove string paths. | T-REF-1 (invalid contract cannot pass); the 5 unfamiliar-domain fixtures migrate (clean install + upgrade) |
| Duplicate owner columns | `core/backend/ownership.ts:61-78` always adds `<owner>_id`, even when the spec has the owner field | **C0:** reuse the existing uuid/ref field | fixture `workflow` (`Approval`) |
| Create vs update from verbs | `CREATE` regex ×3 (`compile/rpc.ts:17`, `api/routes.ts:4`, `api/adapter-map.ts:17`) | **C1:** explicit `effect` | effect table test; T-META-1 |
| Gated operations as direct table writes | `transport` chosen without looking at rules or transitions | **C1:** transport rule driven by effect, preconditions and rules | `moveDocument` → rpc test |
| Name-based capabilities | `core/backend/capabilities.ts:13-27` | **C4:** derived from structured facts | T-META-1 / T-META-2 |
| Weak test-output trust | `check/tests-item.ts` compares counts only; `check/probes.ts:73-82` checks that the tests exist, not what they contain | **C3:** manifest + hashes + JUnit names + revision binding | T-INV-1 variants |
| Draft not persisted | `backend_contracts` (`db/src/migrations.ts:111`) stores only the compiled JSON; the basis includes the compiler version, so every compiler bump means a new AI call (`services/backend-contract.service.ts:80-90`) | **C0** (no-AI upgrade path), **C1** (stored draft + split basis) | T-COMPAT-1 (recompile without AI; semantics unchanged except listed security changes) |

**Engineering decisions this plan keeps:**

- the layering (`schemas ← core ← services ← web/mcp`)
- one canonical contract and one compiler
- condition SQL compiled once in core and shared by Supabase RLS and the TypeScript and Laravel runtimes (`stacks/typescript/runtime-contract.ts:11-16` reuses `compile/rls.ts` `ownExpr`; Laravel reuses `runtimeContract`)
- deny-by-default policies
- PGlite and Postgres 16 CI with mutation checks
- basis-hash caching
- honest `not_verified`

---

## 1. Shared definitions (used by every milestone)

### 1.1 The grant model (fully realised in C2)

A **grant** is the only thing that gives access. The existing `PolicySchema` (`schemas/backend-contract.schema.ts:117`) is extended into it.

```
Grant {
  id: "G-<n>"                      stable within a revision
  role: string                     actor (an app role name; the name has no meaning)
  entity: EntityRef                resource
  action: read | create | update | delete
  scope:
    | { kind: "all" }                                  every row
    | { kind: "own",    path: FieldRef[] }             path ends at a uuid column = signed-in user
    | { kind: "member", path: FieldRef[], tenant: EntityRef, memberRole?: string }
                                                       path ends at a tenant id; user ∈ tenant_members
    | { kind: "none" }
  where: QueryWhere[]              fixed slice (existing)
  fields: FieldRef[] | "all-allowed"   writable columns (create/update) or readable columns (read)
  preconditions: string[]          ids of preconditions (C1/C3) that must hold
  source: { kind: "draft" | "confirmed" | "closed-default", ref: string }   op id, rule id or decision id
  status: "proposed" | "confirmed" | "unresolved"
}
```

**Rules:**

- **No implicit grants.** Role level (`ContractRole.auth`) and role names never create grants. In C2, `auth` remains only as a UX label and to pick defaults to *propose*.
- **Administrators.** An admin gets broader access only through ordinary explicit grants with `scope: all`. They are created from one confirmed decision ("Administrators manage: <entity list>"), which expands to per-entity, per-action grants with `source.kind = confirmed`.
  - Tables with PII or money columns need their own confirmation line.
  - There is no wildcard, no `BYPASSRLS` and no runtime "if admin" shortcut.
  - The Supabase `service_role` is used only by `internal` operations (jobs, webhooks).
- **Unresolved means closed.** An unresolved grant emits **no** policy (deny), and every operation that depends on it becomes `blocked`.
- **Operations need grants.** `Operation.roles` says who may *request* an operation. An operation is executable only if, for each table it writes or reads, a **confirmed** grant exists with:
  - a matching role and action
  - a matching scope
  - `fields ⊇ op.input` (for writes)
  - its preconditions attached

  Otherwise the operation is `blocked: unresolved-permission`.

### 1.2 Status model (three separate axes)

| Axis | Values | Meaning |
| --- | --- | --- |
| **Generation** (per operation, rule and grant) | `compiled`, `closed` (unresolved → denied), `unsupported` | What Go Ship produced |
| **Implementation** (per rule and operation) | `generated` (Go Ship's artifact is complete), `pending` (the coding agent must write code), `claimed` (the agent's code is present and the done flag is set) | What exists in the user's project |
| **Verification** (per rule, operation and phase) | `not_verified`, `reported` (user-supplied output, matched to the manifest), `self_checked` (Go Ship ran it itself: PGlite on the compiled SQL), `trusted` (Go Ship's own CI), `mutation_proven` (Go Ship's suite shows the test fails when the artifact is removed) | Strength of evidence |

**Release-ready** (shown in the pack and Build Check) is `true` only if **all** of the following hold:

- no critical item is `closed`, `unsupported` or `pending`
- every critical rule enforced in the database is `self_checked` or stronger
- every critical rule implemented by the agent is `reported` with a manifest and hash match
- no Build Check item is `failed`

The UI label must then read **"Ready (tests reported by you, not independently run)"** whenever any critical item rests on `reported` evidence.

### 1.3 Rule states and the evidence each needs

| State | Evidence required |
| --- | --- |
| Declared | An `Invariant` record with a source (spec rule id or decision id) |
| Unresolved / Unsupported | The kind can't be typed, or a reference can't be resolved; a decision item exists (unresolved) or an `unsupported` finding explains why |
| Compiled | An artifact in the compiled output carries the rule id: a SQL comment `-- goship:INV-7` on the constraint, trigger, policy or RPC guard, or the rule key in `contract.json` |
| Implemented | Compiled kinds: the artifact is present in the user's project and its hash matches the pack (Build Check). Implementation contracts: the rule file is present, differs from the generated stub and has its done flag set → **`claimed`, never more** |
| Tested | A test whose name starts with `[INV-7]` is in the expected-test manifest, and the file's hash matches the pack (or, for agent tests, the file exists and the test name is present) |
| Verified | The bound test passed in a run whose output matches the manifest (test names, counts, contract revision). `reported` if the user supplied it; `self_checked` / `trusted` if Go Ship ran it. A critical rule needs this for **every** bound test, and compiled kinds also need `mutation_proven` in Go Ship's own suite for that kind |

A test id, TODO, done flag or doc line on its own never moves a rule past Declared or Compiled.

### 1.4 What "critical" means (deterministic, no word lists)

An item is critical if **any** of these is true:

- it is a grant on a table with an owner or tenant scope
- it is a grant on a table with PII, staff-only or money columns (`field.pii`, `staffOnly`, `type = money`)
- it is a rule of kind `unique`, `exclusion`, `capacity`, `transition`, `immutable` or `precondition`
- it is a rule linked to an operation that writes money or owner columns
- the draft or the user marked it critical

The AI may add critical items. It may not remove them.

---

## C0: Critical containment

**Objective.** Close the cross-tenant write hole, stop invalid contracts from reaching users, and stop name-based grants from widening access. No contract schema change.

**Scope:** policy derivation, reference resolution, migration validation, owner-column duplication, an upgrade path for stored contracts with no AI call, and the regression suite.

**Files affected**

| File | Change |
| --- | --- |
| `core/backend/policies.ts` | Containment rules (below) |
| `core/backend/compile/rls.ts` (`tenantExpr`, `ownExpr`, `condition`, `policiesFor`) | Tenant condition through a foreign-key path; membership condition on the tenant table itself |
| `core/backend/stacks/typescript/runtime-contract.ts` (`tenantSql`) | Same path SQL (Laravel reuses it) |
| `core/backend/stacks/own-server-sql.ts` (`tenantTable`) | Use the resolver, not a regex |
| `core/backend/apply-draft.ts` (`addUnique`), `integrity/apply.ts` (`addExclusion`, `checksFromNotes`), `draft-parse.ts` | Resolve columns through the resolver |
| `core/backend/ownership.ts` (`applyOwnership`) | Reuse an existing owner field |
| `core/backend/validate/refs.ts` (`refsResolve`) | Check `uniques`, `checks`, `exclusions`, owner paths and rule locations |
| `core/backend/validate/access.ts` | New finding `staff-unscoped` (failed) when a non-admin role holds `all` on an owner- or tenant-scoped table in a tenant app |
| `core/backend/contract.ts` | `CONTRACT_COMPILER_VERSION = 'b5.5'` |
| `services/backend-contract.service.ts` | Upgrade path without AI (below) and the SQL gate call |
| New: `core/backend/resolve.ts` (justified: the one shared resolver) | `resolveEntity`, `resolveColumn` |
| New: `services/backend-sql-gate.ts` (justified: core stays pure; PGlite is execution) | Apply + pgTAP gate |
| Tests: `core/backend/security.db.test.ts`, `core/backend/resolve.test.ts`, `core/backend/metamorphic.test.ts`, `core/backend/test-fixtures-unfamiliar.ts` | The 5 audit fixtures, made permanent |

**Schema changes:** none in the contract.

- New validation finding codes are strings (`ValidationFinding.code` is free text).
- **Dependency:** `services` needs `@electric-sql/pglite` as a dependency. It is already in the lockfile as a root dev dependency (`package.json`), so **this needs your approval**. The alternative is to run the gate only in tests and CI, which is weaker.

**Tasks (in dependency order)**

1. **`resolve.ts`.** `resolveColumn(entity, name)` returns `{ column, field }`, or `{ unresolved, candidates }`. It matches, in order: exact `column`; exact `name`; `snake(name)`; for ref and owner fields, `<snake(name)>_id`; for the declared owner alias (`ownership: "Review: reviewer"`), the generated owner column. It never matches fuzzily.
2. **Route every name lookup through it:**
   - `addUnique`, `addExclusion`, `checksFromNotes`
   - query pattern columns
   - rule locations with `Table(cols)`
   - `ownerColumn` (replacing the 4 regex copies)

   If a name doesn't resolve, nothing is guessed: the item is dropped from the compiled output and recorded as a `failed` finding `unresolved-ref` with the candidates.
3. **`refsResolve`** gets checks for uniques, checks, exclusions and owner paths, all of which `fail`.
4. **`applyOwnership`:** if the entity already has a uuid or ref field named like the owner alias, mark it as the owner (`serverOnly` for `self`) instead of adding a column.
5. **Policy containment** (`policies.ts`). Deterministic, and it only narrows:
   - A role classified `staff` gets grants **only** for (table, action) pairs that some operation lists for that role (`op.roles ∋ role`, `op.entities ∋ entity`; queries → read, commands → update/create on their first table).
   - **No delete for staff.**
   - Scope:
     - (a) tenant-owned table → `tenant`
     - (b) the tenant table itself → membership of `id`
     - (c) a table that reaches the tenant table through a **unique shortest FK path** (Offer → Listing → Store) → `tenant` through that path; ambiguous or no path → no grant (closed) + finding `unresolved-scope` (failed, blocks that operation)
     - (d) apps with **no tenant table** → `all` only for the tables the role's operations touch (a single-business app such as a barbershop, where staff legitimately see every appointment)
   - `admin` keeps today's `all` (documented; replaced in C2).
6. **Path SQL.** Generalise `tenantExpr(e)` into `tenantPathExpr(path)`. It emits `exists (select 1 from <hop tables> where … and public.is_member(<tenant id>))`, using the same walk as `ownExpr(c, e, depth)` (`compile/rls.ts:15`). `runtime-contract.ts` gets the same string with `auth.uid()` → `{{user}}`.
7. **SQL gate** (`services/backend-sql-gate.ts`): fresh PGlite with `btree_gist` → `POSTGRES_TEST_SHIM` + `PGTAP_SHIM` → the migration → pgTAP. Any error is a `failed` finding `sql-apply` / `pgtap`.
   - It runs in `ensureBackendContract` after `validateContract`, for Supabase and the own-server SQL alike.
   - It is cached by basis; PGlite cost is about 1–3 s per contract.
8. **Upgrade path without AI.** In `ensureBackendContract`:
   - When `latest.basis === hash({...inputs, compiler: latest.compilerVersion})`, the inputs haven't changed and only the compiler has. Re-run the deterministic stages on the stored contract (`policies`, `resolve`, `validate`, gate) and insert a new revision. **No AI call.**
   - Record `upgradedFrom: { revision, compiler }`.
   - `migrationSafety(previous, next)` (`validate/schema-checks.ts`) reports every narrowed policy as a **security change**.
9. **Security-update flag** (returned by services, no UI yet): `securityUpdate: { fromRevision, changes[] }` when the upgrade narrowed policies.
10. **Tests:** T-SEC-1, T-META-1, T-REF-1 (specified in §6).

**Reuse:** `ownExpr`, `is_member`, `tenant_members`, `migrationSafety`, `compile.db.test.ts` harness, `SAMPLES`, `contractBlocked`.

**Security implications:**

- C0 only narrows access, so the risk is a working app losing a permission it needed. This is caught by the sample suites (CI on 3 stacks) and surfaced as a blocked operation, never as an open one.
- The name regex still classifies `staff` in C0, but it can now only **narrow** (a non-staff role gets nothing beyond `own`), never widen past an operation's tables or the tenant boundary.

**Cross-stack requirements:**

- Path SQL is used by RLS (`auth.uid()`) and by the TypeScript and Laravel runtimes (`{{user}}` parameter).
- Generated Vitest and Pest suites need the new negative tests (see T-SEC-1), produced from the same contract data as today (`content/backend/runtime/typescript/tests/backend.test.ts`, Laravel Pest template).

**Acceptance criteria:**

- T-SEC-1 passes on PGlite (local) and on Postgres 16 / TS / Laravel (CI). With C0 reverted, it fails.
- T-REF-1: every invalid variant gives `failed` and `buildBackendPack` returns `phases: []`.
- The review and huddle fixtures now resolve `reviewer` / `participant` to the owner column and migrate.
- No sample loses a passing generated test, except where a test asserted the old staff `all` behavior. Those tests change, and each change is listed in the PR.
- An existing stored contract (fixture copy of a b5.4 JSON) upgrades with zero AI calls (fake AI client asserts no call).

**Effort:** about 4–6 days.

**Risks:**
- A unique shortest FK path may be ambiguous in real specs. Mitigation: closed + decision, never a guess.
- The PGlite dependency needs your approval.

**Rollback:** revert the commit. Stored revisions are append-only, so the previous revision is still current for projects that didn't re-plan. Users who applied a narrowed migration keep a rollback file (C1 adds versioned rollback files; in C0, the previous pack's migration is the recovery path).

**Exclusions:** no grant schema, no confirmation UI, no rule compiler, no Build Check changes, no capability changes.

---

## C1: Contract v2, draft persistence, stable recompilation, operation effects

**Objective.** Make the contract typed and versioned, persist the draft, recompile without AI, and replace verb heuristics with explicit effects. Add versioned migrations for apps users already built.

**Files affected**

| File | Change |
| --- | --- |
| `schemas/backend-contract.schema.ts` | `version: 1 \| 2`. v2 adds: `FieldRef {entity, field}`; `owner.path: FieldRef[]` (replacing the `'a.b→c'` string); `uniques: FieldRef[][]`; `Operation.effect`; `Operation.target: EntityRef`; `Operation.preconditions: Precondition[]` (empty in C1); `Invariant.kind` (optional in C1); `unresolved: Decision[]`; `upgradedFrom?`; `draftRef` |
| `schemas/backend-draft.schema.ts` | Draft operations get `effect: read\|create\|update\|delete\|transition` (required in new drafts) |
| `ai/src/prompts/backend-contract.md`, `ai/src/contract-draft-vars.ts`, `ai/src/fake-contract-draft.ts` | Ask for `effect`; prompt hash changes |
| `db/src/migrations.ts` | Migration 14: `ALTER TABLE backend_contracts ADD COLUMN draft TEXT; ADD COLUMN ai_basis TEXT; ADD COLUMN contract_version INTEGER NOT NULL DEFAULT 1` |
| `db/src/repos/backend-contract.repo.ts` | Read and write the draft and `ai_basis`; `latestWithDraft` |
| `services/backend-contract.service.ts` | Split the basis: `aiBasis` (spec basis, facts hash, prompt hash, tool backend) and `compileBasis` (`aiBasis` + compiler + selection + confirmations). New draft only if `aiBasis` changes |
| New: `core/backend/upgrade.ts` (justified: one place for v1→v2) | `upgradeContract(v1, draft?)` |
| `core/backend/compile/rpc.ts:17,77`, `api/routes.ts:4`, `api/adapter-map.ts:17` | Use `op.effect`; delete the `CREATE` regex |
| `core/backend/apply-draft.ts` (`buildOperations`) | Effect and transport rule (below) |
| `core/backend/compile/*`, `validate/*`, `stacks/*/runtime-contract.ts`, `compile/indexes.ts` | Consume `FieldRef`s; no path regex left |
| New: `core/backend/compile/migration-delta.ts` (justified: versioned migrations for apps already built) | Diff r(n-1) → r(n): policy drops and creates, added constraints with preflight queries |
| `core/backend/stacks/{supabase,typescript,laravel}` emitters | Emit a baseline migration (r1) plus delta migrations `…_goship_r<N>.sql`, a rollback file per delta, and preflight SQL |

**Schema migration strategy:**

- Stored rows are never rewritten.
- On read, v1 JSON is parsed with the v1 schema, then `upgradeContract` produces v2 in memory.
- A recompile inserts a new v2 revision.
- **v1 drafts are missing:** for rows without a draft, the first C1 recompile works from the stored contract's operations and rules (enough for every deterministic stage), records `draftRef: "reconstructed-from-contract"`, and stores that reconstructed draft. Later recompiles use it.
- **Effect for v1 operations:**
  - Structural evidence first:
    - the operation appears as `via` in a state machine → `transition`
    - it has nested writes → `create`
    - `kind = query` → `read`
  - Otherwise the legacy verb rule, marked `effectSource: "legacy-inferred"`, with a `judgment` finding.
  - New drafts must declare the effect, and the legacy rule is never used for them.

**Transport rule** (deterministic, replacing name heuristics). A direct table write is allowed only if **all** of these hold:

- the effect is `create`, `update` or `delete`
- one table
- no nested writes
- no preconditions
- not a transition
- no `transaction`, `service` or `job` rule names the operation
- no server-set column other than defaults or the owner

Otherwise the operation goes through `rpc` (Supabase) or a server handler with a transaction (TS / Laravel).

**Versioned migrations for apps users already built:**

- **Baseline:** the current single idempotent migration stays the r1 baseline.
- **Revisions after r1** produce:
  - `…_goship_r<N>.sql`: forward migration. Policy changes use `drop policy if exists` / `create policy`; constraints use `alter table … add constraint`, wrapped in a transaction.
  - `goship/rollback/r<N>.sql`: restores the previous policies and drops the added constraints.
  - `goship/preflight/r<N>.sql`: counts the rows that would violate new constraints.
- **Per stack:**
  - Supabase: SQL files.
  - TypeScript: SQL migration files plus the regenerated `contract.json`. Authorization lives in the runtime, so the policy change is the `contract.json` diff.
  - Laravel: a migration class with `up()` / `down()` plus `contract.json`.
- **Never applied by Go Ship.** The pack text says: run the preflight → apply to staging → run the tests → apply to production. The phase needs explicit user approval (§8).

**Tasks (in dependency order):** schemas v2 + upgrade → db migration 14 + repo → basis split in the service → resolver produces `FieldRef`s → compile, validate and runtime contracts consume them → effect + transport → delta and rollback emission → tests.

**Reuse:** the C0 resolver, `migrationSafety`, the emitters, the snapshot test (`stacks/supabase-snapshot.test.ts`, which must stay byte-identical for an unchanged contract apart from version lines).

**Security implications:** typed paths remove the regex re-parse class of bugs. Delta migrations make security fixes reach deployed apps without manual rewrites.

**Cross-stack requirements:** all three emitters read `effect` and `FieldRef`; delta migration tests run on all three in CI.

**Regression tests:**

- **T-COMPAT-1:** a v1 fixture contract upgrades to v2. Recompiling with an unchanged `aiBasis` makes **0** AI calls (fake client counter). Compiled SQL is identical except for version lines and the listed security changes.
- **T-EFFECT-1:** effect and transport table:
  - `assignReviewer` (create) → rpc
  - `moveDocument` (transition) → rpc
  - plain single-table update → table
- **T-MIG-1:** clean install (r1 + r2 in order) and upgrade (r1 applied with seeded data, then r2) on PGlite and Postgres 16. Preflight detects violating rows and the delta aborts with a clear error. Rollback restores the r1 policies (pgTAP `policies_are`-style assertion).

**Acceptance criteria:** T-COMPAT-1, T-EFFECT-1 and T-MIG-1 are green. `grep -rn "CREATE = /" core/src/backend` is empty. No `owner.path` string parsing is left (CI grep).

**Effort:** about 6–8 days.

**Risks:**
- The v1 → v2 reader can have edge cases. Mitigation: run the reader over a snapshot of every stored row in the local `go-ship.db`, read-only.
- The basis split can cause stale caches. Mitigation: `compileBasis` includes everything `basis` had.

**Rollback:** migration 14 only adds nullable columns. The v1 reader stays, and the code can revert to the b5.5 path.

**Exclusions:** no grants or confirmation UI (C2), no rule kinds (C3), no workflow engine, no custom states.

---

## C2: Explicit permission semantics

**Objective.** Grants (§1.1) are explicit, validated, confirmed data. Role names and levels never create access.

**Files affected**

| File | Change |
| --- | --- |
| `schemas/backend-contract.schema.ts` | `PolicySchema` → `GrantSchema` (§1.1). v2 contracts carry `grants`; a v1 `policies` array upgrades to grants with `source: "legacy"` |
| `schemas/backend-draft.schema.ts` | Draft `permissions[]`: `{ role, entity, actions[], scope: all\|own\|member\|none, via?: "listing.store", fields?: string, reason, critical? }` |
| `ai/src/prompts/backend-contract.md` | Permissions section (deny by default; one line per role × resource; path through links) |
| `core/backend/policies.ts` | Rewritten: grants come only from validated draft permissions + confirmations; containment rules (C0) become the *proposal* generator for unresolved cases |
| `core/backend/derive.ts:147-163` | `deriveRoles` keeps `auth` as a UX label only; nothing reads it for access (CI grep gate) |
| `core/backend/validate/access.ts` | New passes: `op-grant` (every operation's tables × actions covered by confirmed grants, `fields ⊇ op.input`); `grant-path` (path resolves through FKs to a uuid or tenant id); `grant-widen` (any `all` grant on a critical table needs `source = confirmed`) |
| `core/backend/compile/rls.ts` | One RLS expression per grant, built from scope + `where` + `has_role`. Grants are ORed per (table, command, pg role) |
| `core/backend/compile/rpc-guards.ts` | RPCs check the operation's grants (role + scope on the target row + preconditions) |
| `core/backend/stacks/typescript/runtime-contract.ts` | Emit `grants[]` with compiled scope SQL and `fields` (Laravel reuses it) |
| `content/backend/runtime/typescript/server/runtime/{policy,validate,write}.ts` | Evaluate grants; reject writes outside `fields` (422) |
| `content/backend/runtime/laravel/app/GoShip/{Access,Validation,Engine}.php` | Same |
| Runtime tests: TS `tests/backend.test.ts`, Laravel Pest template (`stacks/laravel/files.ts`) | Data-driven negative tests per grant (below) |
| `services/backend-contract.service.ts` | Confirmations are an input to `compileBasis`. New `confirmBackendDecisions` |
| `schemas` (input): `ConfirmDecisionsInputSchema` | `{ projectId, decisions: [{ id, choice }] }` |
| MCP: new `apps/mcp-server/src/tools/confirm-backend-decisions.ts`; Web: new `app/api/projects/[id]/backend/decisions/route.ts`; `features/backend-step/components/decisions-card.tsx` | Plain-language permission table |

**PostgreSQL RLS semantics** (explicit, because these cause subtle bugs):

- **Permissive only.** Policies are ORed. One policy per (table, command, pg role). Its expression is the OR of that command's grants, each `(has_role('<role>') and <scope> and <where>)`. Restrictive policies are not used: they AND across roles and are easy to get wrong.
- **Per command:**
  - SELECT → `USING`
  - INSERT → `WITH CHECK`, evaluated on the new row, so the scope applies to the new tenant / owner
  - UPDATE → `USING` (the old row is visible and allowed) **and** `WITH CHECK` (the new row is allowed), so a row can't be moved into another tenant or reassigned to another owner
  - DELETE → `USING`
- **Path checks** use `exists` subqueries over FK hops plus `security definer` helpers (`is_member`, new `goship_owner_of_<table>(id)` where a path crosses an RLS-protected table). This avoids RLS recursion and stays index-backed. `compile/indexes.ts` adds indexes on path columns.
- **Field restrictions per app role.** All app roles share the Postgres role `authenticated`, so column `GRANT`s can't differ per app role. Instead:
  - Tables whose writable fields differ by role get a `BEFORE UPDATE OR INSERT` trigger `goship_guard_fields_<table>` that compares the changed columns against the caller's role field sets (via `has_role`).
  - Server-only and staff-only columns keep today's column grants.
- **RPCs stay `security invoker`** (RLS applies). Only helpers are `security definer`, with `set search_path = public`.

**Confirmation UX** (non-technical users):

- `backend_plan` returns `decisions[]` with plain sentences generated from grant data. For example: "Sellers can **change** offers **on listings of a store they belong to** — fields: status." Choices: "Yes / Only admins / Nobody".
- Only critical grants (§1.4) need a click. Non-critical proposals are pre-confirmed defaults, shown and editable.
- Unconfirmed critical grants are `unresolved`: closed, and the operation is `blocked`.
- Technical users can edit the raw grant list (existing `isTechnical`).

**Tasks (in dependency order):** grant schema + v1 upgrade → draft permissions + prompt → policy derivation + validation passes → RLS / RPC compile → runtime contract + TS / Laravel engines → generated negative tests → services confirmation → MCP and web.

**Reuse:** `ownExpr` walk, `is_member`, `has_role`, `tenant_members`, C0 path SQL, `decisions` / `blocked` channel in the backend screen (`target-card.tsx`, `decisions-card.tsx`), the `isTechnical` override flow from `choose_backend_stack`.

**Security implications:** this removes name-dependent access entirely. Risk: the AI drafts overly broad permissions. Mitigations:

- `grant-widen` requires a confirmation for `all` on critical tables
- T-SEC-1 / T-SEC-2
- a mutation suite that widens each grant and expects a failing test

**Cross-stack requirements:** one grant list → RLS (Supabase), `policy.ts` (TS), `Access.php` (Laravel). The scope SQL string is compiled once in core.

**Regression tests:**

- T-SEC-1 (extended to grants)
- **T-SEC-2:** for every sample and fixture, for every grant, a generated negative test (another user / another tenant / missing role / forbidden field) exists and passes, and the grant-widening mutation makes it fail
- T-META-1 (now strict equality of grants)
- **T-GRANT-1:** an operation without a covering confirmed grant → `blocked`; its phase items are withheld; unrelated phases are generated

**Acceptance criteria:**

- CI grep gate: no import of `ADMIN`, `STAFF`, `GUEST` or `ContractRole.auth` in `policies.ts`, `compile/rls.ts`, `rpc-guards.ts` or the runtimes.
- T-SEC-1/2, T-META-1 and T-GRANT-1 pass on PGlite + Postgres 16 / TS / Laravel CI.
- All 11 fixtures (6 samples + 5 unfamiliar) produce confirmed or blocked operations, never open ones.

**Effort:** about 8–12 days.

**Risks:**
- Runtime path joins in Laravel (`whereExists` with raw SQL fragments) can only be verified in CI, because there is no local PHP.
- Confirmation fatigue. Mitigation: only critical grants need a click.

**Rollback:** v2 grants are compiled from data, so reverting means a compiler rollback. The delta migrations from C1 include rollback files.

**Exclusions:** no attribute-based conditions beyond FK paths + fixed `where`; no multi-level tenancy; no per-tenant roles beyond the optional `memberRole`, which is added only if a fixture requires it; no policy engine.

---

## C3: Rule enforcement and verification

**Objective.** A bounded set of typed rule kinds compiled to artifacts and tests bound to rule ids; implementation contracts for the rest; Build Check evidence that matches the manifest.

**Rule kinds (closed set)**

| Kind | Typed shape | Artifact (all three stacks share the SQL core) | Generated test (`[INV-n] …`) |
| --- | --- | --- | --- |
| `unique` | entity, fields[], where? | unique index, partial if `where` (`-- goship:INV-n`) | duplicate refused; allowed after `where` no longer matches |
| `check` | entity, range \| length \| in \| compare | CHECK | boundary values |
| `exclusion` | entity, resource, start, end, activeWhere | EXCLUDE gist (exists) | overlap refused, adjacent allowed |
| `reference` | FK | FK (exists) | orphan refused |
| `immutable` | entity, fields \| row, after? (state) | trigger raising on update/delete (+ no update grant) | update / delete refused |
| `transition` | entity, field, moves[{from, to, roles, preconditions[]}] | trigger on the status column + RPC guard | illegal move refused; legal move by an allowed role succeeds; legal move by another role refused |
| `capacity` | counted entity, parent ref, max (const \| parent field), activeWhere | in the RPC / server transaction: lock the parent row (`for update`) + count. The trigger variant is used only if a direct write is allowed (then the transport is forced to rpc instead) | over-capacity refused; **parallel test** (two connections) in Postgres CI |
| `precondition` (count gate) | transition, child entity, where, comparator, n | inside the transition RPC / server handler, under a parent row lock | move refused below n, allowed at n. **Included only because the `review` fixture requires it** |

**Implementation contracts** (cannot be compiled reliably):

- `service` (free-form logic)
- `job` (schedules; Go Ship compiles the schedule declaration and an idempotency key table only)
- `external` (payments, email, webhooks)

Each produces:

- a rule file stub with its input and output types
- a generated test named `[INV-n]` that **fails** until real behavior is implemented. It asserts the rule's stated observable outcome, not `true`. When no observable outcome can be generated, it is `unsupported` with a decision.
- a manifest entry

**Files affected:**

- `schemas/backend-contract.schema.ts`: `Invariant.kind` + `spec` (discriminated union); `Invariant.critical`; the three status axes (§1.2)
- `schemas/backend-check.schema.ts`: evidence values gain `self_checked | trusted`; `TestManifest`; `releaseReady`
- `core/backend/apply-draft.ts` (`buildInvariants`) → typed kinds through the resolver
- New: `core/backend/compile/invariants.ts` (justified: the compiler for the closed set). It replaces the ad hoc paths in `integrity/apply.ts` / `integrity-sql.ts`, which stay as helpers
- `core/backend/compile/pgtap.ts`, `pgtap-integrity.ts`: tests named `[INV-n]`
- TS / Laravel test templates: the same naming
- New: `core/backend/pack/manifest.ts`: `goship/test-manifest.json` = { contract revision, compiler, files with sha256, expected test names per suite, invariant → tests }
- `core/backend/check/tests-item.ts`, `test-output.ts`:
  - **JUnit required** for `reported`; the plain-text summary falls back to `not_verified` with a fix telling the user how to produce JUnit (`pg_prove --formatter TAP::Formatter::JUnit`, `vitest --reporter=junit`, `pest --log-junit`)
  - names matched to the manifest
  - `passed < expected` → **failed**
  - revision mismatch → failed
- `core/backend/check/probes.ts:73-82`: generated test files are compared by hash (`failed` on change); `migration-unedited` stays a warning (users may add migrations), but a changed **generated** migration is `failed`
- `core/backend/stacks/{typescript,laravel}/probes.ts` (`rules-finished`): only ever yields `claimed`
- New: `core/backend/check/rules.ts` computes the per-rule states (§1.3) and `releaseReady`
- `services/backend-check.service.ts`, `services/backend-sql-gate.ts`: Go Ship runs the compiled SQL + pgTAP itself → DB-enforced rules become `self_checked` (for the compiled artifacts, not the user's database)
- MCP `check-backend.ts` and web `checks-card.tsx` show the evidence level per rule and the release-ready label (§1.2)

**Mutation proof (Go Ship CI, `trusted`):** for each kind, a mutation test removes or disables the artifact and expects that kind's `[INV-n]` test to fail. This extends `compile.db.test.ts` and the TS / Laravel mutation jobs. Kinds without a passing mutation test can't be `mutation_proven`.

**Concurrency:** a two-connection parallel test for `exclusion` and `capacity`:
- in Postgres CI (`postgres` / `typescript` jobs) using two clients
- in generated TS / Laravel suites using two DB connections when `TEST_DATABASE_URL` is Postgres
- PGlite (single connection) never claims concurrency

**Tasks (in dependency order):** kind schema → typed `buildInvariants` → `compile/invariants.ts` per kind → test naming → manifest → Build Check rule states + JUnit + hashes → services self-check → MCP and web → mutation and concurrency tests.

**Security implications:** a critical rule can't be shown as verified without bound, matched, passing tests. User-pasted evidence is labelled as such.

**Cross-stack requirements:** DB-enforced kinds compile once into the shared SQL. `capacity` / `precondition` exist as an RPC (Supabase) and in the server handlers (TS `write.ts`, Laravel `Engine.php`) from the same typed spec.

**Regression tests:**

- T-INV-1 (§6)
- **T-INV-2:** coverage gate. For every fixture, every critical rule has an artifact (`-- goship:INV-n` or a `contract.json` key) **and** ≥1 bound test in the manifest; otherwise the contract is `failed`
- **T-INV-3:** mutation per kind
- **T-CONC-1:** parallel capacity / overlap (Postgres CI)
- Build Check variants: edited generated test → failed; missing test name → not_verified; count short → failed; wrong revision → failed

**Acceptance criteria:**

- T-INV-1/2/3 and T-CONC-1 are green.
- The grove fixture's "one active pledge" compiles to a partial unique index and its `[INV-1]` test fails when the index is dropped.
- The workflow fixture's immutable versions are enforced by a trigger.
- The huddle fixture's "only present participants read signals" is a C2 grant (`member` via Presence) with negative tests.

**Effort:** about 8–12 days.

**Risks:**
- Writing failing-by-default tests for implementation contracts needs an observable outcome. If none can be generated, the rule is `unsupported`, which is honest but may frustrate users.
- JUnit-only reporting makes things slightly harder for users. The fix text gives the exact command per stack.

**Rollback:** Build Check stricter statuses can be reverted independently (pure core). Generated artifacts are versioned (C1).

**Exclusions:**
- no general workflow engine
- no user-defined state tables (flagged `unsupported` + decision when a spec needs them)
- no LLM verification
- no hosted execution
- no E2E browser tests

---

## C4: Capability-driven generation

**Objective.** The capability profile and stack choice are computed from structured facts, not text. Keywords only raise questions.

**Key constraint (chicken-and-egg).** The stack is chosen before the AI draft (`backend-contract.service.ts:70-78`; the draft prompt needs the target). So the capabilities must come from the **Build Spec**, which already exists before the draft. The contract re-checks the choice afterwards.

**Files affected:**

- `schemas` (build spec schema, shared with the frontend): optional `requirements[]`. Each requirement is `{ kind, ruleIds[], detail }`, where `kind` is one of: `timeRangeResource`, `countedResource`, `schedule`, `externalService`, `fileStorage`, `privateFiles`, `realtime`, `tenantBoundary`, `payment`, `personalData`. These map onto the **existing 11 dimensions**; nothing is added to the taxonomy.
  - The field defaults to `[]`, so existing specs and the frontend are unaffected.
- `ai/src/prompts/build-spec.md`, `ai/src/build-spec-vars.ts`, `ai/src/fake-build-spec.ts`: ask for typed requirements linked to rule ids
- `core/backend/capabilities.ts`: rewritten:
  - levels come from `requirements[]` + spec structure (roles count, money-typed fields, ref graph tenancy)
  - after the draft, from the contract (exclusions, capacity, jobs, storage fields, grants)
  - regexes move to `core/backend/question-hints.ts` (new, justified: an explicit non-authoritative boundary) and return *questions* only
- `core/backend/select-stack.ts`: unchanged rules; inputs come from the new profile. Add a finding `stack-recheck` (judgment) when the contract's profile crosses a `complex` threshold that the spec profile didn't. **No automatic re-draft.**
- `core/backend/validate/domain.ts` pass 7 (concurrency): gated on the contract's exclusion / capacity / lock artifacts, not on the keyword level
- `select-stack.ts` `builtin()`: also blocks critical `service` / `transaction` / `capacity` / `precondition` rules and high `jobs`
- Remaining word lists (`validate/finding.ts:23-24` `OWNED_NAME` / `CHECKOUT_OP`, `validate/normal.ts:10` `isRecord`, `integrity/apply.ts:15` `INACTIVE`, `field-types.ts` `STAFF_ONLY` / `SERVER_ONLY` / `MONEY` / `PII`):
  - `no-owner` fires for every ownerless core table that is read by a non-admin grant and written by an authenticated command
  - snapshots must be declared in the draft (`snapshotOf`)
  - inactive statuses = the transition kind's terminal states
  - field flags stay as **proposals** shown in the decisions list and are never silently authoritative

**Tests:**

- **T-META-1** (strict)
- **T-META-2:** adding or removing one requirement changes only its dependent artifacts (diff limited to the expected keys)
- **T-UNFAMILIAR:** the 5 fixtures + 1 hybrid (reservations + approvals + realtime) compile, migrate and pass their suites
- **T-HINTS:** keyword hits never change grants, effects, rules or the selected stack (property test: inject keywords into the summary → identical contract)

**Acceptance criteria:**
- The CI grep gate covers `capabilities.ts`, `select-stack.ts` and `validate/*`.
- T-META-1/2, T-UNFAMILIAR and T-HINTS are green.
- Stack choices for the 6 samples are unchanged or each change is justified in the PR.

**Effort:** about 5–7 days.

**Risks:**
- The build spec prompt change affects the frontend pipeline. Mitigation: an optional field, and frontend tests unchanged.
- Stack re-check confusion. Mitigation: a judgment finding only.

**Rollback:** `requirements[]` is optional, so the old profile can be restored behind the compiler version.

**Exclusions:** no new capability dimensions, no project-type templates, no category presets.

---

## C5: Real-world validation

**Objective.** Prove the remediated engine end to end on real coding-agent builds.

**Builds:**
- perfume store (TypeScript, re-run)
- barber (Supabase)
- one Laravel app
- **one deliberately unfamiliar hybrid**: equipment reservations at sites with per-site permissions + scheduled inspections + approval of exceptions, with invented terminology

Per app, record:
- fix rounds
- permission-hole attempts: another user, another tenant, forbidden field
- tests reported vs passing
- unresolved decisions
- tokens (from X1)
- whether adding one feature afterwards breaks anything

Compare with plain Claude Code for one app.

**Prerequisites (need your approval):** install Docker + Supabase CLI and PHP 8.4 + Composer. **Paid AI calls** for Grill / Tech / build spec / draft are needed and must be approved per build.

**Files affected:**
- `docs/trial-runs/` (reports)
- fixes found go back to C0–C4 code with a new regression fixture each (root-cause rule from the CLAUDE.md feedback)

**Acceptance criteria:**
- 4 apps run end to end
- 0 successful permission-hole attempts
- every critical rule `reported` or better with manifest match
- release-ready only where the rules in §1.2 hold
- every gap logged with a regression test

**Effort:** about 8–12 days plus tool setup.

**Exclusions:** no new stacks, no new frontend features.

---

## X1: AI usage instrumentation (independent, small, any time)

**Tasks:**

- `ai/src/anthropic-client.ts` returns `res.usage` (input, output, cache read and cache write tokens) alongside `parsed_output`.
- `ai/src/prompt-client.ts` passes it through.
- `services/shared.ts` `logged()` records it per call. This needs `db/src/migrations.ts` migration 15, adding token columns to the events table.
- A per-project and per-stage aggregation query in `db/src/repos/event.repo.ts`.
- Compact repair payload in `backend-contract.service.ts:121-124`: send the failed findings plus a minified draft instead of the pretty-printed one.

**Experiments only after a baseline:** prompt caching (needs the templates split into a static prefix and dynamic suffix) and per-method model routing (needs a quality eval set; the fake client fixtures + 11 audit fixtures are a start).

**Effort:** about 1–2 days.

**Exclusions:** no model changes in this remediation.

---

## 2. Dependency graph

```
X1 (usage) ─────────────────────────────────────────────── independent

C0 ──► C1 ──► C2 ──► C3(rule kinds, manifest) ──► C4 ──► C5
              │                ▲
              └── C3(Build Check JUnit/hash/revision binding) can start after C1
C4(question-hints split, T-META harness) — harness built in C0, used by every milestone
```

**Must run in sequence:**
- C0 → C1: typed refs build on the resolver
- C1 → C2: grants use `FieldRef` paths and effects
- C2 → C3 rule states: authorization rules link to grants
- C3 → C4: pass 7 gating uses the rule artifacts
- C5 last

**Can run in parallel** (separate files, separate sessions or worktrees):
- X1 ‖ everything
- inside C0: resolver + validation ‖ policy containment + path SQL ‖ fixtures + metamorphic harness. All three meet in the C0 test PR.
- C3 Build Check evidence work (manifest, JUnit, hashes in `check/*`, `pack/manifest.ts`) ‖ C2 (policies / runtimes)
- C4's build spec `requirements[]` schema + prompt ‖ C3

---

## 3. Prioritized checklist

1. [C0] `resolve.ts` + every lookup routed through it + `refsResolve` fails on unresolved names
2. [C0] Policy containment + FK path scope + `staff-unscoped` finding
3. [C0] `applyOwnership` reuse
4. [C0] PGlite SQL gate (**needs dependency approval**)
5. [C0] Upgrade without AI for stored contracts + security-change report
6. [C0] T-SEC-1, T-REF-1, T-META-1 (non-strict: policies equal under rename), unfamiliar fixtures
7. [X1] Usage capture + compact repair
8. [C1] Contract v2 + upgrade + db migration 14 + basis split + stored draft
9. [C1] `effect` + transport rule; `CREATE` regex removed
10. [C1] Delta / rollback / preflight migrations + T-MIG-1
11. [C2] Grant schema + draft permissions + validation passes
12. [C2] RLS / RPC / runtime grant enforcement + field guard trigger
13. [C2] Confirmations (services, MCP, web) + T-SEC-2, T-GRANT-1
14. [C3] Rule kinds compiler + `[INV-n]` tests + manifest
15. [C3] Build Check rule states, JUnit, hashes, release-ready + T-INV-1/2/3, T-CONC-1
16. [C4] `requirements[]` + capability rewrite + question-hints + T-META-2, T-HINTS
17. [C5] Real builds (tools + paid calls approval)

---

## 4. Existing project compatibility matrix

| Project state | After C0 | After C1 | After C2 | After C3 | Action for the user |
| --- | --- | --- | --- | --- | --- |
| Contract stored (≤ b5.4), nothing built | Recompiled on next plan **without AI**; narrowed policies | Becomes v2; draft reconstructed and stored | Grants proposed from legacy policies; critical ones need confirmation | Rules typed where resolvable; others `unsupported` / decision | Confirm decisions |
| Supabase app built from a b5.4 pack | `securityUpdate` flagged; new pack | Delta migration `…_goship_r<N>.sql` + rollback + preflight | Grants → policy delta | `[INV-n]` tests + manifest added | Run preflight, apply on staging, run tests, apply in production (never done by Go Ship) |
| TypeScript app built | Flagged; new `contract.json` (authorization in the runtime) | Delta SQL for constraints | Runtime grants; new negative tests | Manifest; JUnit | Replace `server/` runtime + `contract.json`, run Vitest |
| Laravel app built | Flagged; new `contract.json` | Migration class with `down()` | Runtime grants | Manifest; JUnit | Replace `app/GoShip/*` + `contract.json`, run Pest |
| Contract currently `blocked` | Re-validated; may unblock (resolver) or stay blocked with clearer findings | — | Blocked operations, not the whole contract | — | Answer decisions |
| `builtin` / `none` targets | Unchanged | Unchanged | — | Builtin blocks extended (C4) | — |
| Frontend phases / Build Check (frontend) | Unaffected | Unaffected | Unaffected | Unaffected | — |

---

## 5. Critical rule coverage strategy

1. **Classify** with §1.4 (deterministic).
2. **Type:** each critical rule is a C3 kind, a C2 grant, or an implementation contract. Untyped → `unresolved` with a decision → its operations are blocked.
3. **Compile:** the artifact carries `goship:INV-n`.
4. **Bind:** ≥1 generated test named `[INV-n]`, listed in the manifest with its file hash.
5. **Prove the compiler:** each kind has a mutation test in Go Ship CI (`trusted` / `mutation_proven`).
6. **Self-check the app's compiled SQL:** PGlite runs the app's pgTAP at plan time (`self_checked`).
7. **User run:** JUnit matched to the manifest → `reported`.
8. **Gate:** T-INV-2 fails the contract when steps 2–4 are missing for any critical rule. Release-ready follows §1.2.

---

## 6. Required tests (exact specifications)

**T-SEC-1: Seller isolation** (`core/backend/security.db.test.ts`, PGlite; plus the generated Vitest / Pest suites in CI)

- **Setup.** Compile `marketplace`. Seed:
  - users `sellerA`, `sellerB` (role Seller), `buyer`
  - stores `SA` (members: sellerA) and `SB` (members: sellerB)
  - listing `LA` in `SA`
  - offer `OA` by `buyer` on `LA`
- **As sellerB, each of these must affect 0 rows or raise an RLS / 403 error:**
  - update `SA`
  - delete `SA`
  - update `LA`
  - delete `LA`
  - insert a listing with `store_id = SA`
  - update own listing setting `store_id = SA` (`WITH CHECK`)
  - update `OA.status`
  - read `OA` (0 rows)
  - read private columns of `SA` (column grant)
- **Positive controls:** sellerA can do the store, listing and offer actions their grants allow; buyer reads `OA`.
- **Mutation:** replace the Seller grant scope on `stores` with `all` → the test must fail.
- **Stacks:**
  - Supabase: PGlite + Postgres 16 CI
  - TypeScript: HTTP tests via the generated suite (403/404 expected)
  - Laravel: Pest in CI

**T-META-1: rename preserves authorization** (`core/backend/metamorphic.test.ts`)

- `renameSemantics(sample, map)` applies a consistent token map across the blueprint, spec, draft and confirmations: roles, entities, fields, operation names.
- Maps include **swaps that cross the old word lists**: `Barber ↔ Customer`, `Seller → Curator`, `Store → Atelier`, `Admin → Steward`.
- Compile the original and the renamed version, map names back, then assert deep equality of:
  - grants (C0: policies)
  - uniques, checks and exclusions
  - operation effect and transport
  - RLS SQL text after rename-back
  - capability profile (from C4)
  - selected stack
- Runs over the 6 samples + 5 unfamiliar fixtures.
- **Today it fails** (barber → lathe: 13 vs 9 policies; identity high vs low).

**T-REF-1: invalid contract cannot pass** (`core/backend/resolve.test.ts` + `validate.test.ts`)

- Variants:
  - `unique:Review(manuscript,unknown_col)`
  - ownership `Review: nobody_field`, where the field is neither an owner alias nor a column
  - check on a missing column
  - exclusion with an unknown resource
  - rule location `Pledge(missing)`
- Expected for each:
  - a `failed` finding `unresolved-ref` (with candidates)
  - `contractBlocked(c).length > 0`
  - `buildBackendPack(...).phases` is empty
  - the SQL gate is not reached (or reports `sql-apply` failed if it is)
- **Positive variant:** `unique:Review(manuscript,reviewer)` with ownership `Review: reviewer` resolves to `reviewer_id` and migrates.

**T-INV-1: an unimplemented critical rule can't be verified** (`core/backend/check/rules.test.ts`)

- Fixture `review` with critical `precondition` R2 (≥2 accept reviews), or before C3 a critical `service` rule.
- Build the pack and a project snapshot with the stub rule file (done flag false).
- Pasted JUnit output in which every manifest test passes **except** that the `[INV-2]` test is absent / skipped / todo.
- Expected:
  - INV-2 verification ≠ `reported` / `verified`
  - phase item `failed` or `not_verified`
  - `releaseReady = false`
- **Variants:**
  - done flag true but `[INV-2]` missing → still not verified (`claimed` only)
  - `[INV-2]` present and passing but the test file hash differs from the manifest → `failed`
  - output from another contract revision → `failed`
  - plain-text summary (not JUnit) → `not_verified`

**Others:** T-COMPAT-1, T-EFFECT-1, T-MIG-1 (C1); T-SEC-2, T-GRANT-1 (C2); T-INV-2/3, T-CONC-1 (C3); T-META-2, T-HINTS, T-UNFAMILIAR (C4).

---

## 7. Web and MCP impact

| Surface | Change | Milestone |
| --- | --- | --- |
| MCP `backend_plan` / web `GET backend` | + `securityUpdate`, `decisions[]` (plain sentences), per-operation generation status, `releaseReady` | C0 (flag), C2 (decisions) |
| MCP new `confirm_backend_decisions` / web `POST backend/decisions` | Confirm, narrow or deny proposed grants | C2 |
| MCP `generate_backend_prompt` / web download | Phases omit blocked operations and list them; security update phase with preflight / staging / rollback steps when flagged | C1–C2 |
| MCP `check_backend` / web `backend-checks` | Rule states, evidence level, JUnit requirement, manifest mismatch reasons, release-ready label | C3 |
| MCP server instructions (`apps/mcp-server/src/server.ts`) | Mention decisions, JUnit, security updates | C2–C3 |
| Web `features/backend-step/*` (`decisions-card.tsx`, `checks-card.tsx`, `target-card.tsx`) | Permission table, evidence badges, security update banner | C2–C3 |
| MCP contract tests (`apps/mcp-server/test/backend-*.test.ts`, `ts-stack.test.ts`) | Updated + new tool tests | each |

**Parity rule** (unchanged): checks run from the local MCP only; the web shows history and decisions.

---

## 8. Definition of Done (whole remediation)

1. No code path derives access, operation effect, rule enforcement or capability level from English words. A CI grep gate covers `policies.ts`, `compile/*`, `validate/*`, `capabilities.ts`, `select-stack.ts`, `rpc-guards.ts` and the runtimes.
2. T-SEC-1/2, T-META-1/2, T-REF-1, T-INV-1/2/3, T-MIG-1, T-COMPAT-1, T-EFFECT-1, T-GRANT-1, T-CONC-1, T-HINTS and T-UNFAMILIAR are green on PGlite and on Postgres 16 / TypeScript / Laravel CI.
3. Every critical rule in all 12 fixtures (6 samples + 5 unfamiliar + 1 hybrid) has an artifact and a bound test (T-INV-2). The denominator is the critical rules in those fixtures.
4. Stored b5.4 contracts upgrade without AI calls. Built apps get versioned delta migrations with preflight and rollback files, which Go Ship never applies itself.
5. Build Check never labels user-supplied output as independently verified, and never reports release-ready with critical blockers.
6. C5: 4 real builds with 0 successful permission-hole attempts, and every gap logged with a regression test.
7. X1: per-project token report available. No model changes.

---

## 9. Explicitly excluded from this remediation

- Cedar, OpenFGA or any policy engine
- a new semantic layer or a separate intermediate representation
- a general workflow engine
- user-defined state tables
- multi-level tenancy
- attribute-based conditions beyond FK paths + fixed slices
- a hosted code-execution service
- LLM-based verification
- new stacks
- project-type templates
- new capability dimensions
- more word lists
- model routing or prompt caching before the X1 baseline
- E2E browser tests
- a monorepo restructure

---

## 10. Decisions needed before C0 starts

1. Approve adding `@electric-sql/pglite` to `packages/services` dependencies (already in the lockfile) for the plan-time SQL gate. Without it, the gate runs only in tests and CI.
2. Approve the C0 interim rule: in apps with **no** tenant table, staff keep `all` on the tables their operations touch. In tenant apps, staff are scoped to tenant membership. This is replaced by explicit grants in C2.
