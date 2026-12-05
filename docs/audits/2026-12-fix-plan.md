# Go Ship Phase 2 remediation: fix plan (C0–C5)

- **Date:** 2026-12-04
- **Based on:** commit `4be9a8e`, `docs/audits/2026-12-audit.md`, and the approved design direction
- **Status:** C0 **Complete — CI validated** (2026-12-05, commit `6d1c99e`, branch `c0-containment`; see §C0 "C0 closure"). C1 is next. C2–C5 not started.
- **Checked against the repo:** 2026-12-04. Every §0 citation was confirmed. Corrections from that check are folded in: the owner-path parse sites, the unfamiliar fixtures (not in the repo), the `auth` grep gate scope, the `query-column` severity change, and file paths.
- **Review round 2:** 2026-12-04. C0 containment no longer trusts role names or levels at all (§C0 task 5); write RPCs are a second cross-tenant path and are closed in C0; the status model separates generator evidence from application evidence (§1.2); field-level security (§C2), SECURITY DEFINER hardening (§C2), historical recovery (§C1), blocking stack incompatibility (§C4), a PGlite feasibility gate (§C0 task 7) and revised C2/C3 estimates are added.

**Conventions**

- File paths are relative to the repo root. `core/…` means `packages/core/src/…`.
- Effort figures are engineering estimates for one developer working with AI assistance. They are not measurements.
- "Critical" has a deterministic definition, given in §1.4.

---

## 0. Root causes, and how this plan removes them

| Defect | Root cause (verified in code) | Fix (milestone) | Regression guard |
| --- | --- | --- | --- |
| **P0-A** A Seller can write another Seller's store and offers | `core/backend/policies.ts:32-34`: any role classified `staff` (`derive.ts:147-163` name regex) gets read, create, update and delete with condition `all` on every core table except tenant-owned ones. The tenant table itself (Store) and buyer-owned rows (Offer) fall through to `all`. | **C0:** role names and levels stop creating grants. Every grant comes from an operation that names the role, and its scope comes from the table's structure (owner, tenant, FK path). Anything that would need a broader scope is closed and blocks only that operation. **C2:** grants become explicit, validated, confirmed data. | T-SEC-1 (Seller isolation, 3 stacks); T-SEC-3 (tenantless private rows); T-META-1 (rename/swap, strict for authorization from C0); mutation: widen a scope → T-SEC-1 fails; CI grep gate on name regexes in authorization code |
| **P0-A′** Write RPCs bypass the C0 policy fix | `compile/rpc.ts:175` emits every write RPC as `security definer` (RLS does not apply), and `compile/rpc-guards.ts:14-22` `rowGuard` checks only `has_role(...)` for staff roles: no tenant or owner check on the target row | **C0:** the RPC row guard uses the same derived scope SQL as the policy for that role and table; an unresolved scope means the RPC is not emitted. **C2:** RPC guards check the operation's grants | T-SEC-1 (RPC variants); T-SEC-4 (helper and RPC invocation) |
| **P0-B** Rules recorded without enforcement or tests | `core/backend/apply-draft.ts:136-175` `buildInvariants` only records rules. No code turns a location into an artifact. `testId` is only printed (`pack/contract-doc.ts:145`, `pack/phase-lines.ts:30`). `validate/refs.ts:55-58` skips locations that contain `(`. | **C0:** a rule with no artifact can never show as `ok`. **C3:** a closed set of typed rule kinds, each compiled to an artifact and a test bound to the rule id; everything else becomes an implementation contract with evidence states. | T-INV-1 (unimplemented critical rule ≠ verified); coverage gate (every critical rule → artifact + bound test); mutation per kind |
| **P0-C** A contract passes validation but its migration fails | `apply-draft.ts:118-125` `addUnique` stores raw draft names. `validate/refs.ts` never checks `uniques`, `checks` or `exclusions`. Owner paths are re-parsed by regex in 6 places (`compile/rls.ts:9`, `compile/indexes.ts:16`, `validate/access.ts:32`, `validate/access.ts:98`, `stacks/own-server-sql.ts:33`, `stacks/typescript/files.ts:23`), and `compile/rls.ts:19` splits the same string to find the parent table. | **C0:** one resolver used by the compiler and the validator; unresolved names are `failed`; final gate applies the SQL in PGlite. **C1:** typed references remove string paths. | T-REF-1 (invalid contract cannot pass); the 5 unfamiliar-domain fixtures migrate (clean install + upgrade) |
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

### 1.2 Status model (separate axes, generator evidence kept apart from application evidence)

Two different things can be checked, and they must never be merged into one label:

- **The generator:** does Go Ship's compiler produce correct artifacts for a rule kind? This is proven in Go Ship's own CI. It says nothing about a particular user's project or deployment.
- **The application:** does this user's project contain those artifacts unchanged, and do its tests pass? Go Ship can only read the project folder and the output the user supplies.

| Axis | Values | Meaning |
| --- | --- | --- |
| **Generation** (per operation, rule and grant) | `compiled`, `closed` (unresolved → denied), `unsupported` | What Go Ship produced for this contract |
| **Generator assurance** (per rule kind, global) | `none`, `mutation_proven` (Go Ship's CI shows the kind's test fails when the artifact is removed) | Whether the compiler for this kind is trusted. Shown as a property of Go Ship, never as a property of the user's app |
| **Artifact validation** (per contract revision) | `not_validated`, `artifacts_validated` (Go Ship applied the compiled SQL to a scratch database and its generated tests passed: the PGlite gate) | The generated files are internally consistent. Not the user's database |
| **Implementation** (per rule and operation) | `generated` (Go Ship's artifact is complete), `pending` (the coding agent must write code), `claimed` (the agent's code is present and the done flag is set) | What exists in the user's project |
| **Application checks** (per rule, operation and phase) | `not_verified`, `reported` (user-supplied JUnit output, matched to the manifest by test names, counts, contract revision and file hashes), `independently_executed` (Go Ship itself ran the user's test suite against the user's code; **not offered in this remediation**, which has no hosted execution, §9) | Evidence about the user's app |
| **Deployment readiness** (per project) | `not_assessed`, `blocked` (a critical item is open), `checks_reported` (see below) | What the pack and Build Check may say about going live |

Notes:

- `reported` is the strongest application status this remediation can produce. Matching names, counts and hashes proves the output belongs to this contract revision; it does not prove the tests ran on the files Go Ship hashed, that the output was not edited, or that the deployed database matches the project folder.
- `artifacts_validated` and `mutation_proven` are about Go Ship's output, so they can raise confidence in a generated artifact but never satisfy an application check on their own.
- **Deployment readiness** is `checks_reported` only if **all** of the following hold; otherwise it is `blocked` with the list of open items:
  - no critical item is `closed`, `unsupported` or `pending`
  - the contract revision is `artifacts_validated`
  - every critical rule has its bound tests `reported` with a manifest and hash match
  - no Build Check item is `failed`
- The label for `checks_reported` is always **"Checks reported by you passed. Go Ship did not run them or inspect your deployed database."** Go Ship never shows "verified", "secure" or "release-ready" for a user's application.
- Deployment itself (migrations applied to production, environment secrets, the live database's policies) is out of scope for Go Ship's checks and is listed as manual steps in the deploy phase.

### 1.3 Rule states and the evidence each needs

| State | Evidence required |
| --- | --- |
| Declared | An `Invariant` record with a source (spec rule id or decision id) |
| Unresolved / Unsupported | The kind can't be typed, or a reference can't be resolved; a decision item exists (unresolved) or an `unsupported` finding explains why |
| Compiled | An artifact in the compiled output carries the rule id: a SQL comment `-- goship:INV-7` on the constraint, trigger, policy or RPC guard, or the rule key in `contract.json` |
| Implemented | Compiled kinds: the artifact is present in the user's project and its hash matches the pack (Build Check). Implementation contracts: the rule file is present, differs from the generated stub and has its done flag set → **`claimed`, never more** |
| Tested | A test whose name starts with `[INV-7]` is in the expected-test manifest, and the file's hash matches the pack (or, for agent tests, the file exists and the test name is present) |
| Checks reported | The bound test passed in a user-supplied JUnit run whose output matches the manifest (test names, counts, contract revision, file hashes): `reported`. A critical rule needs this for **every** bound test. For compiled kinds, Go Ship additionally shows whether the kind is `mutation_proven` in its own CI and whether this revision is `artifacts_validated`; both are labelled as generator evidence |

A test id, TODO, done flag or doc line on its own never moves a rule past Declared or Compiled. There is no state above "Checks reported" for a user's application in this remediation.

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

**Objective.** Close the cross-tenant and cross-owner write holes (policies **and** write RPCs), stop invalid contracts from reaching users, and remove role names and role levels as a source of access. Anything C0 cannot scope safely fails closed for that operation only, with a plain explanation. No contract schema change.

**Scope:** policy derivation, RPC row guards, operation-scoped blocking, reference resolution, migration validation, owner-column duplication, a containment rule for unenforced critical invariants, an upgrade path for stored contracts with no AI call, and the regression suite.

**Files affected**

| File | Change |
| --- | --- |
| `core/backend/policies.ts` | Containment rules (task 5); `offers()` stops reading `r.auth` |
| `core/backend/compile/rls.ts` (`tenantExpr`, `ownExpr`, `condition`, `policiesFor`, `guard`, `pgRole`, `accessSql`) | Tenant condition through a foreign-key path; membership condition on the tenant table itself; `has_role` guard for every role that holds a policy (not only staff/admin); `anon` chosen from operation exposure, not the role name; helper functions hardened (task 6b) |
| `core/backend/compile/rpc-guards.ts` (`rowGuard`, `guards`) | Row guard = the derived scope SQL for (role, table, action), not `has_role` alone; role check for every listed role |
| `core/backend/compile/rpc.ts` (`compileRpcs`) | Skip operations blocked by task 5; target-row guard on create (the new row's tenant / owner) as well as update |
| `core/backend/validate/index.ts` (`contractBlocked`), new `operationBlocks(c)` | Operation-scoped failed findings no longer block the whole contract (task 5b) |
| `core/backend/pack/index.ts`, `pack/backend-phases.ts`, `pack/contract-doc.ts` | Omit blocked operations from phases and files; list them with their explanation |
| `core/backend/check/run.ts` (`fixPrompt`, summary), `check/tests-item.ts` | Never say "pass" for a phase with an unverified critical rule (task 10); final message lists open critical rules |
| `packages/content/src/backend/runtime/typescript/server/runtime/{policy,visible}.ts`, `packages/content/src/backend/runtime/laravel/app/GoShip/{Access,Visible}.php` | `isStaff` (name-derived) no longer reveals staff-only columns or grants access; policies from the runtime contract only |
| `core/backend/stacks/typescript/runtime-contract.ts` (`tenantSql`) | Same path SQL (Laravel reuses it) |
| `core/backend/stacks/own-server-sql.ts` (`tenantTable`) | Use the resolver, not a regex |
| `core/backend/stacks/typescript/files.ts:23`, `core/backend/validate/access.ts:32,98`, `core/backend/compile/indexes.ts:16` | Owner column through the resolver (the other regex copies) |
| `core/backend/apply-draft.ts` (`addUnique`), `integrity/apply.ts` (`addExclusion`, `checksFromNotes`), `draft-parse.ts` | Resolve columns through the resolver |
| `core/backend/ownership.ts` (`applyOwnership`) | Reuse an existing owner field |
| `core/backend/validate/refs.ts` (`refsResolve`) | Check `uniques`, `checks`, `exclusions`, owner paths and rule locations |
| `core/backend/validate/access.ts` | New finding `unscoped-all` (failed) when any role holds `all` on a table with an owner, a tenant, PII, staff-only or money columns. In C0 no derivation path should produce one, so this is a guard against regressions |
| `core/backend/contract.ts` | `CONTRACT_COMPILER_VERSION = 'b5.5'` |
| `services/backend-contract.service.ts` | Upgrade path without AI (below) and the SQL gate call |
| New: `core/backend/resolve.ts` (justified: the one shared resolver) | `resolveEntity`, `resolveColumn` |
| New: `services/backend-sql-gate.ts` (justified: core stays pure; PGlite is execution) | Apply + pgTAP gate, **only after the feasibility check in task 7 passes** |
| Tests: `core/backend/security.db.test.ts`, `core/backend/security-tenantless.db.test.ts`, `core/backend/sql-helpers.db.test.ts`, `core/backend/resolve.test.ts`, `core/backend/metamorphic.test.ts`, `core/backend/test-fixtures-unfamiliar.ts` | The 5 audit fixtures (review, huddle, workflow, grove, facility), made permanent. They were kept only in the audit session's scratchpad and are **not in the repo**, so they must be rebuilt from the audit's descriptions (`2026-12-audit.md`) in the `Sample` shape of `test-fixtures.ts`. Each one must reproduce the audit finding it stands for before the fix lands. |

**Schema changes:** none in the contract.

- New validation finding codes are strings (`ValidationFinding.code` is free text). An operation-scoped finding uses the existing `subject` field for the operation id.
- `ContractRole.auth` stays in the schema (it is required in stored v1 JSON) but becomes a display label: no authorization, pg-role or RPC code reads it after C0 (CI grep gate).
- **Dependency:** `@electric-sql/pglite` in `services` is **conditionally approved**, subject to the feasibility check in task 7. Until that check passes, the gate runs in tests and CI only.

**Tasks (in dependency order)**

1. **`resolve.ts`.** `resolveColumn(entity, name)` returns `{ column, field }`, or `{ unresolved, candidates }`. It matches, in order: exact `column`; exact `name`; `snake(name)`; for ref and owner fields, `<snake(name)>_id`; for the declared owner alias (`ownership: "Review: reviewer"`), the generated owner column. It never matches fuzzily.
2. **Route every name lookup through it:**
   - `addUnique`, `addExclusion`, `checksFromNotes`
   - query pattern columns
   - rule locations with `Table(cols)`
   - `ownerColumn` and the parent table (replacing the 6 regex copies and the `rls.ts:19` split)

   If a name doesn't resolve, nothing is guessed: the item is dropped from the compiled output and recorded as a `failed` finding `unresolved-ref` with the candidates.

   **Severity change:** unknown query-pattern columns are a `judgment` finding today (`query-column`, `validate/refs.ts:45-52`). Under C0 they become `failed`, so a contract that passes today can become blocked. The one repair pass (`backend-contract.service.ts:117-127`) gets these findings first. Any sample that becomes blocked is listed in the PR.
3. **`refsResolve`** gets checks for uniques, checks, exclusions and owner paths, all of which `fail`.
4. **`applyOwnership`:** if the entity already has a uuid or ref field named like the owner alias, mark it as the owner (`serverOnly` for `self`) instead of adding a column.
5. **Policy containment** (`policies.ts`). Deterministic, uses only the existing `Policy` shape (`condition: all | own | tenant | none` + `where`), and reads **neither the role name nor `ContractRole.auth`**:
   - **Needs come from operations only.** For each operation and each role it lists (`op.roles ∋ role`; for `exposure: public` queries, the anonymous caller), the operation needs: queries → `read` on each table in `op.entities`; commands → `create` or `update` on their first table (still chosen by the legacy verb rule until C1 adds `effect`; that rule picks the action, it never widens the scope), plus `create` on nested child tables. A role with no operation on a table gets nothing on it.
   - **No delete policies in C0.** No operation carries a delete signal before C1, so staff delete (today `policies.ts:33-34`) is removed. Any sample that relied on it is listed in the PR.
   - **Scope comes from the table's structure, never from the role.** For each (role, table, action) need, in order:
     - (a) **Owned rows** (`owner.via` `self` or `relation`) where the role creates rows of that table in some operation (or the table is the user's own account row) → `own`. The role is the owner kind for that table.
     - (b) **Tenant rows**: a tenant-owned table → `tenant`; the tenant table itself → membership of `id`; a table that reaches the tenant table through a **unique shortest FK path** (Offer → Listing → Store) → `tenant` through that path. Rule (b) may apply in addition to (a), as an OR.
     - (c) **Shared rows**: a table with no owner, no tenant path and no PII or staff-only columns → `read` only, scope `all` with the existing fixed slice (`sharedSlice`, the public catalog case).
     - (d) **Everything else is unresolved**, including:
       - reading or changing rows owned by **other** users when no tenant path covers them (a Barber listing every Customer's Appointments; a Doctor reading every Patient's records in a tenantless clinic)
       - `create` / `update` on a shared table (changing a catalog every user sees)
       - reading a table with PII columns and no owner
       - an ambiguous or missing FK path
       - anything an "administrator" would need: there is no admin shortcut, so an admin's cross-owner operations land here too
   - **Unresolved means closed:** no policy and no RPC are emitted for that need, and the operation gets a `failed` finding `unresolved-permission` with `subject = <operation id>`. Its message is a plain sentence built from the data, for example: "*Barber › listAppointments* needs to see Appointments that belong to Customers. Go Ship cannot tell whether every Barber may see every customer's appointments, so this action is held. It will be offered as a permission question (Phase C2)."
   - **The `anon` Postgres role** is used only for `exposure: public` operations. A role named "Guest" or "Visitor" no longer selects it.
   - **Role checks** (`has_role`) are emitted for listed roles that users do not get at sign-up (a role without an account table), on every scope. They only narrow; the row scope is what bounds access, so a role check is never the only guard on owned or tenant rows.
   - **Tenantless apps** therefore get `own` and shared-read scopes only; there is no path to `all` on owned rows. This replaces the earlier interim rule that gave staff `all` in apps without a tenant table.

   **5b. Operation-scoped blocking** (`validate/index.ts`, `pack/*`). `contractBlocked(c)` keeps returning every `failed` finding **except** operation-scoped ones (codes `unresolved-permission`, `unresolved-scope`, `invariant-unenforced` with an operation `subject`). A new `operationBlocks(c)` returns those. `buildBackendPack` then:
   - omits the blocked operations from the RPCs, routes, runtime contract, adapter map and phase steps
   - also omits operations that call or nest a blocked one
   - keeps every table (a table with no remaining policy is deny-all)
   - adds a "Held actions" section to `backend-contract.md` and to the first phase, listing each held operation with its sentence, so the user knows what is missing and why
   - the MCP `backend_plan` result reports them in its existing `blocked` channel; no new UI

   **5c. RPC row guards** (`rpc-guards.ts`, `rpc.ts`). Write RPCs stay `security definer` in C0 (they write server-only columns), so their guard is the only access check and must equal the policy scope:
   - `rowGuard` becomes the derived scope SQL for (role, table, action): `own` → `ownExpr`; `tenant` → `tenantPathExpr`; unresolved → the RPC is not emitted.
   - Create RPCs check the scope on the **new** row (the tenant or parent row it points to), the equivalent of `WITH CHECK`.
   - Update RPCs check the scope on the row before the change **and** reject moving it to another tenant or owner.
   - Hardening per task 6b.
6. **Path SQL.** Generalise `tenantExpr(e)` into `tenantPathExpr(path)`. It emits `exists (select 1 from public.<hop tables> where … and public.is_member(<tenant id>))`, using the same walk as `ownExpr(c, e, depth)` (`compile/rls.ts:15`). `runtime-contract.ts` gets the same string with `auth.uid()` → `{{user}}`. The TS and Laravel runtimes evaluate only the policies in the runtime contract; `isStaff` stops granting access and stops revealing staff-only columns (staff-only columns are hidden from every app role until C2 field grants; listed in the PR).

   **6b. SQL helper hardening** (C0, because write RPCs and helpers are `security definer` today: `rls.ts:161,177`, `rpc.ts:175`, `account-sql.ts:42`, `integrity-sql.ts:74`):
   - `set search_path = ''` (empty) on every `security definer` function, with every object schema-qualified (`public.`, `auth.`, `pg_catalog.` where needed). Today it is `set search_path = public`, which lets an object created earlier in `public` shadow a built-in.
   - `revoke all on function … from public, anon, authenticated` then `grant execute` only to the roles that need it, for helpers too (`has_role`, `is_member` currently have no explicit revoke).
   - Helpers answer only about the caller: `has_role(r)` and `is_member(t)` use `auth.uid()` and take no user id parameter, so a caller can learn only their own roles and memberships. This is kept and tested.
   - Trigger functions (`account-sql.ts`, `integrity-sql.ts`) are not callable directly: no `grant execute` to API roles.
7. **SQL gate** (`services/backend-sql-gate.ts`): fresh PGlite with `btree_gist` → `POSTGRES_TEST_SHIM` + `PGTAP_SHIM` → the migration → pgTAP. Any error is a `failed` finding `sql-apply` / `pgtap`. A pass marks the revision `artifacts_validated` (§1.2) and nothing more.
   - **Feasibility check first** (half a day, written up in the PR before any dependency change). It must confirm:
     - **Runtimes:** Node ≥ 22.5 (root `engines`) for the MCP server and the Next.js `nodejs` runtime; never the Edge runtime.
     - **Next.js:** PGlite added to `serverExternalPackages` (`apps/web/next.config.ts` lists only `@anthropic-ai/sdk` today) so it is not bundled; WASM and data files resolve at runtime from `node_modules`.
     - **Bundle impact:** the size added to the server output and the MCP package; nothing added to the client bundle.
     - **WASM start-up:** cold start time measured; one lazily created instance per process, never per request.
     - **Memory and time limits:** a hard timeout per gate run (for example 10 s) and a cap on concurrent runs (one per process, queued); a contract that exceeds them gets `not_validated`, never `failed` and never a crash.
     - **Caching:** by `compileBasis` (C1) / `basis` (C0), so a contract is gated once.
     - **Isolation:** a fresh in-memory database per run, no file system or network access from SQL (PGlite has no extensions beyond those loaded; `COPY … PROGRAM` and `lo_import` are not available), no shared state between projects.
     - **Behaviour differences from PostgreSQL 16:** single connection (no concurrency evidence, ever), shims for `auth.*` and roles, extension coverage (`btree_gist`). The gate never replaces the Postgres 16 CI jobs, which stay.
   - **Where it runs:** in the MCP server (local, the user's machine) by default. In the web app it runs only from the backend plan request, behind the timeout and concurrency cap above. If the feasibility check finds the web runtime unsuitable, the web shows `not_validated` and the MCP path does the validation.
   - It runs in `ensureBackendContract` after `validateContract`, for Supabase and the own-server SQL alike.
   - It is cached by basis; PGlite cost is about 1–3 s per contract (to be confirmed by the feasibility check).
8. **Upgrade path without AI.** In `ensureBackendContract`:
   - When `latest.basis === hash({...inputs, compiler: latest.compilerVersion})`, the inputs haven't changed and only the compiler has. Re-run the deterministic stages on the stored contract (`policies`, `resolve`, `validate`, gate) and insert a new revision. **No AI call.**
   - Record `upgradedFrom: { revision, compiler }`.
   - `migrationSafety(previous, next)` (`validate/schema-checks.ts`) reports every narrowed policy as a **security change**.
9. **Security-update flag** (returned by services, no UI yet): `securityUpdate: { fromRevision, changes[] }` when the upgrade narrowed policies.
10. **Unenforced critical invariants** (before C3's rule compiler and status model). C0 cannot compile missing rules, but it must stop them from reading as done. Using only today's fields (`Invariant.enforcement`, `location`, `needsReview`) and today's channels (validation findings, Build Check items):
    - **C0-critical invariant:** `enforcement` is `constraint`, `rls` or `transaction`; or its location names an operation that writes money or owner columns; or `needsReview` is true (Go Ship invented its enforcement). This is a subset of §1.4 computable without C3's kinds.
    - **Database rules without an artifact** (`constraint` / `rls`): after resolution, the invariant must map to a compiled artifact: a unique group, check or exclusion on the resolved `Table(cols)`, or a policy on that table. If none exists → `failed` finding `invariant-unenforced`. If the location names operations, it is operation-scoped (those operations are held, task 5b); if it names only a table, the whole contract is blocked, because every write to that table would be unprotected. The grove R1 and workflow R4 audit cases land here.
    - **Server rules** (`transaction` / `service` / `job`): these are implementation contracts the coding agent writes; C0 cannot check them. Each C0-critical one gets a Build Check item `rule-unverified` with status `not_verified` in its phase, whatever the done flag says (`rules-finished` probes stay, but they can no longer turn such a rule into `passed`).
    - **Build Check wording** (`check/run.ts`): a phase with any `rule-unverified` item may still move on to the next phase (otherwise the loop dead-ends until C3), but its summary says "N critical rules are not verified" instead of "passes", and the final message no longer says "All N backend phases pass Go Ship's checks". It lists the unverified critical rules and says the app is not ready to go live on Go Ship's evidence. Nothing in C0 shows a ready or verified state for a rule or an app.
11. **Tests:** T-SEC-1, T-SEC-3, T-SEC-4, T-META-1 (strict for authorization), T-REF-1, T-INV-0 (specified in §6).

**Reuse:** `ownExpr`, `is_member`, `tenant_members`, `migrationSafety`, `compile/compile.db.test.ts` harness, `SAMPLES`, `contractBlocked`.

**Security implications:**

- C0 only narrows access, so the risk is a working app losing a permission it needed. This is caught by the sample suites (CI on 3 stacks) and surfaced as a held operation with an explanation, never as an open one.
- **Expected functional loss until C2:** staff and admin operations on other users' rows in tenantless apps (barber, clinic, coffee), catalog writes (perfume, coffee) and staff delete are held. Each sample's held operations are listed in the PR with their sentences. This is the price of not trusting role names; C2 restores them through confirmed grants.
- Contracts with unknown query columns move from a warning to blocked (task 2). That is stricter but never more open.
- Role names and `ContractRole.auth` no longer affect any policy, RPC guard, pg role or runtime check. The derive regex still fills `auth` as a display label only.
- **Remaining name dependence in C0** (column level only; it never widens past the row scope): field flags from `field-types.ts` (PII, staff-only, server-only, money) still come from field names. A field whose name misses the word list is not flagged, so a column that should be hidden or server-set can be readable or writable within rows the role may already access. C2 field grants and C4 (flags become proposals) close this; T-META-1 excludes field renames that cross those word lists until then (§6).

**Cross-stack requirements:**

- Path SQL is used by RLS (`auth.uid()`) and by the TypeScript and Laravel runtimes (`{{user}}` parameter).
- Generated Vitest and Pest suites need the new negative tests (see T-SEC-1), produced from the same contract data as today (`packages/content/src/backend/runtime/typescript/tests/backend.test.ts`, Laravel Pest template).

**Acceptance criteria:**

- **Isolation:** T-SEC-1 (tenant app, table **and** RPC paths) and T-SEC-3 (tenantless app with several privately owned tables) pass on PGlite (local) and on Postgres 16 / TS / Laravel (CI). With C0 reverted, both fail.
- **No name-derived access:** CI grep gate: no read of `.auth`, `ADMIN`, `STAFF` or `GUEST` in `policies.ts`, `compile/*`, `validate/access.ts`, `stacks/*/runtime-contract.ts` or the TS / Laravel runtime `policy` / `visible` files. T-META-1 strict equality of policies, RLS SQL, RPC guards and runtime-contract policies holds over every sample and fixture under role and entity renames, including the swaps across the old word lists.
- **No `all` on private rows:** `unscoped-all` never fires on any sample or fixture; no policy has `condition: all` on a table with an owner, a tenant, PII or staff-only columns.
- **Fail closed per operation:** every unresolved need produces exactly one `unresolved-permission` finding naming the operation; that operation is absent from RPCs, routes, runtime contract and phases; unrelated operations of the same contract are still generated (T-SEC-3 asserts this).
- **Helpers:** T-SEC-4 passes: no generated `security definer` function has a non-empty `search_path`; helpers and RPCs reject direct unauthorized calls.
- **References:** T-REF-1: every invalid variant gives `failed` and `buildBackendPack` returns `phases: []`. The review and huddle fixtures resolve `reviewer` / `participant` to the owner column and migrate.
- **Invariants:** T-INV-0 passes: a C0-critical database rule with no artifact is `failed`; a C0-critical server rule is `not_verified` in Build Check whatever the done flag says; no Build Check summary for that project says "pass" or "ready".
- **Samples:** no sample loses a passing generated test, except tests that asserted the old staff `all` / delete behaviour or exercised a now-held operation. Each such change and every held operation is listed in the PR.
- **Upgrade:** an existing stored contract (fixture copy of a b5.4 JSON) upgrades with zero AI calls (fake AI client asserts no call), and its `securityUpdate.changes` lists every narrowed policy and held operation.
- **SQL gate:** the feasibility write-up exists. If it passes and the dependency is added, the gate marks revisions `artifacts_validated` within the timeout; otherwise the gate runs in tests and CI only and services report `not_validated`.

**Effort:** about 7–9 days. Breakdown: resolver and routing 1.5; containment, operation-scoped blocking and RPC guards 2.5; helper hardening 0.5; invariant containment and Build Check wording 1; rebuilding the 5 unfamiliar fixtures 1; tests and sample updates 1.5; PGlite feasibility 0.5. The increase over the previous estimate is the RPC guard work and operation-scoped blocking, which the earlier plan did not include.

**Risks:**
- The rebuilt fixtures may not reproduce the audit's results exactly. Mitigation: each fixture's test first asserts the audited failure on the unfixed compiler.
- A unique shortest FK path may be ambiguous in real specs. Mitigation: closed + decision, never a guess.
- **Held operations make apps less useful between C0 and C2.** Tenantless staff apps (the barber sample) lose staff views of customer rows until C2 confirmations. Mitigation: the held list is explicit in the pack; decision §10.2.
- Emptying `search_path` can break generated functions that use unqualified names. Mitigation: the sample migrations run on PGlite and Postgres 16 in CI after the change.
- The PGlite dependency is subject to the feasibility check (task 7).

**Rollback:** revert the commit. Stored revisions are append-only, so the previous revision is still current for projects that didn't re-plan. Users who applied a narrowed migration keep a rollback file (C1 adds versioned rollback files; in C0, the previous pack's migration is the recovery path).

**Exclusions:** no grant schema, no confirmation UI (held operations wait for C2), no rule compiler, no Build Check changes beyond the C0 wording and `rule-unverified` items, no capability changes, no field-level grants.

**Implementation notes (C0 as built, 2026-12-05).** Where the code showed the text above to be wrong or underspecified, C0 did the following; the text above is kept for the record.

- **Role checks (`has_role`).** "A role without an account table" does not work: 5 of the 6 samples have no account table for their user role, so every user role would need a `user_roles` row. Rule used: a role needs `has_role` when it holds **no `own` policy** (it never acts on its own rows). Roles with an own scope are open to every signed-in user; their row scope bounds them. Neither rule reads the role name.
- **Rule (c), shared reads.** A table with staff-only columns may still get the catalog read: staff-only columns are hidden from every app role by column grants in C0. A table on a tenant path (the tenant table itself, or a table that reaches it) gets `all` read **only for a public query** (the app shows those rows to visitors anyway); a signed-in-only query reads its own tenant's rows. Without this, the facility fixture gave every technician every site's equipment.
- **Optional reads.** Tables a query's rows link to (a listing's store) are granted when they resolve and never hold the operation.
- **`unscoped-all`** lives in the containment pass (pass 4): it fires for any non-read `all`, and for an `all` read on a table that is not a catalog under rule (c).
- **"Operations that call or nest a blocked one".** Nested writes belong to their operation (held with it). The contract has no operation-calls-operation data before C1, so nothing else is omitted.
- **Transition RPCs** check the caller's scope first (`42501`, as RLS would), then the state (`P0001`). Update RPCs refuse out-of-scope rows with `42501`.
- **Owner alias (task 4).** An ownership alias must be a column, a role or a table name (`Review: reviewer` with a Reviewer role); anything else is `unresolved-ref`. An existing `uuid` field of that name becomes the owner.
- **MCP report.** Held operations are reported as operation-scoped failed findings in `contract.validation` (the existing channel) and as `pack.held`; `backend_plan` also returns `securityUpdate` after an upgrade without AI.
- **SQL gate (task 7).** Superseded by the release fix below: the gate runs in the local MCP server only (a forked PGlite worker), never in the web app.
- **Tests.** T-SEC-3's fixture names its payment operation `makePayment` (the legacy verb rule reads `pay…` as an update until C1). T-SEC-1's "private columns of SA" probe does not apply: marketplace stores have no staff-only columns. T-INV-0 uses a review rule R5 (`service` on `submitReview`, which writes owner rows): R2 on `decideManuscript` is not C0-critical by task 10's definition. T-META-1 does not rename tables whose names carry a `book` / `order` / `pay` word, because transport still depends on operation names until C1.

**Release fixes (C0 remediation, 2026-12-05).** The C0 audit found four release blockers; they were fixed inside C0 as follows.

- **Public reads need a public screen.** Rule (c) no longer treats "no PII word" as public. A catalog table gets an `all` read only when a **public** query shows it (directly or as a linked table). Otherwise the read is held with reason `shared-read`. Every publicly readable table and its fields is listed as a `public-read` judgment finding. The PII word list did not grow.
- **rls rules need a tied filter.** Each rls invariant maps to its table and columns (`rules/visibility.ts`). An unfiltered `all` read of such a table is held (`visibilityHoldSentence`). The rule counts as enforced only when it names columns, every read is own, tenant or sliced on them, and at least one `all` read is sliced. `USING (true)` or a policy on another column never satisfies it. Build Check reports any other rls rule as `rule-unverified` (not_verified), so it never reads "all pass". Containment runs twice so that held operations do not count as enforcement.
- **Delete grants.** `grant delete` is emitted only for tables that have a delete policy. Otherwise delete is revoked from `anon` and `authenticated`.
- **Security update for databases built from earlier revisions** (`compile/security-update.ts`, `pack/security.ts`). When earlier Supabase revisions are recorded, the pack ships three files:
  - `…_backend_contract_security.sql` drops only Go Ship-named policies and functions with Go Ship's signature that the current revision no longer emits. It revokes unused helpers. Foreign policies and overloads raise warnings and are never dropped.
  - `goship/security/r<N>-preflight.sql` is read-only and records what will be removed, with full definitions.
  - `goship/security/r<N>-verify.sql` fails if any removed access remains.

  The first phase opens with a "Security update" section (backup, staging, preflight, apply, verify, tests, then production), and the web backend screen shows a matching card. Go Ship never applies any of it. Proven on the real b5.4 output of barber, practice and marketplace-sellers (`security-update.db.test.ts`).
- **SQL gate in the MCP server only.** Services take an optional `sqlGate` port; `planBackend` returns `sqlValidation`. The local MCP server forks a PGlite worker (heap cap 1 GB, 20 s timeout, one at a time, cached per revision). The web app has no gate and reports `not_validated`.
- **Generated TS and Laravel tests.** Two new tests. A shop-isolation test checks that another shop's user never lists or updates the shop's rows (and that the shop's own user can). A held-route test checks that no route serves a held operation, using `goship/held-routes.json`, which is generated with the suite. The seller sample now runs in the TS and Laravel CI jobs, and the TS job has a tenant-leak mutation check.

**C0 closure (2026-12-05).** Accepted as **Complete — CI validated** at commit `6d1c99e`.

- **Final CI run:** [47504994505](https://github.com/teyboxv1/Go-Ship/actions/runs/47504994505). All 4 jobs passed, with 0 failed and 0 skipped tests.

  | Job | What ran |
  | --- | --- |
  | `check` | Typecheck, lint, 498 unit tests (79 files), web build |
  | `postgres` | pgTAP on 6 samples (146 assertions), plus every `*.db.test.ts` (58 tests) on Postgres 16.16; `engine.db.test.ts` fails the job if they fall back to PGlite |
  | `typescript` | Generated suites for 7 samples on Postgres 16 (52 passed), plus a tenant-leak mutation check |
  | `laravel` | Generated Pest suites for 7 samples (52 passed), plus owner-scope and tenant-leak mutation checks |

  Earlier runs: 47500032369 (Laravel failed: `base_path()` called during test collection, fixed in `f2fa6cc`), then 47500211056 and 47504738512, both green.
- **Original defects → regression tests.**

  | Defect | Regression tests |
  | --- | --- |
  | P0-A cross-tenant writes | T-SEC-1 (`security.db.test.ts`), generated shop-isolation tests (TS, Laravel) |
  | P0-A′ write RPCs | T-SEC-1 RPC probes, T-SEC-4 (`sql-helpers.db.test.ts`) |
  | Tenantless private rows | T-SEC-3 (`security-tenantless.db.test.ts`) |
  | P0-B rules shown as done | T-INV-0 (`check/c0-rules.test.ts`); rls rules need a tied filter (`visibility.db.test.ts`) |
  | P0-C invalid contracts | T-REF-1; unfamiliar fixtures (`unfamiliar.db.test.ts`) |
  | Sensitive public reads | `visibility.db.test.ts` (directory fixture) |
  | Databases built from earlier revisions | `security-update.db.test.ts` (real b5.4 output of barber, practice and marketplace-sellers), `apps/mcp-server/test/backend-upgrade.test.ts` |
  | Held operations | Generated held-route tests (TS, Laravel) |

  Mutation tests reintroduce the access defects (cross-tenant, cross-owner, RPC guard, unfiltered read, leaking shop or owner scope) and fail.
- **Not C0 security checks:** the coffee and travel create tests are `todo` in both stacks. They wait for the user to finish a business-rule file (`server/rules`, `app/GoShip/Rules`) and assert no access rule, so C0 does not depend on them.
- **Scope of this evidence:** it verifies Go Ship's **generator** on the tested scenarios: the sample and fixture apps, the three stacks, Postgres 16 and the b5.4 upgrade path. It does **not** verify the security of any deployed application. A user's app is only as safe as the files they actually applied, the security update they ran on their own databases, and the rules they finished. Go Ship never changes a production database.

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
- **v1 drafts are missing.** The original AI draft was never stored, so it cannot be recovered. What the stored contract does and does not keep:

  | Draft content | Recoverable from the stored contract? |
  | --- | --- |
  | Operations: id, name, source, kind, exposure, entities, roles, nested writes, concurrency | **Yes, faithfully** (stored as compiled; the compiled form is what every deterministic stage needs) |
  | Invariants: statement, enforcement, location | **Yes**; the raw `rule` string is lost where it was mapped to an `R<n>` id (only the id is kept) |
  | Ownership lines that resolved | **As compiled** (`owner.via` + path), not the original wording |
  | Unique keys, checks and exclusions that resolved | **As compiled** |
  | Ownership lines, unique keys, checks or locations that **did not resolve** | **Lost**: `addUnique` and friends dropped them silently before C0 |
  | Query patterns, state machines, derived fields | **As compiled** |
  | Which invariants Go Ship invented for uncovered rules | **Yes** (`needsReview`) |
  | The AI's wording, ordering and any item the compiler discarded | **Lost** |

  So the first C1 recompile builds a **reconstructed contract input**, not a draft:
  - It is stored in the new `draft` column with `provenance: { kind: "reconstructed", fromRevision, compiler, lost: [<categories above>] }`. A real AI draft has `provenance: { kind: "ai", promptHash, model }`. Nothing labels reconstructed content as an AI draft, and the pack's contract doc says which revision it was reconstructed from.
  - **Semantics are preserved:** recompiling the reconstruction must reproduce the stored contract's entities, operations, invariants, uniques, checks and exclusions exactly (T-COMPAT-1). The only allowed differences are listed security corrections (C0 containment) and requirement changes the user approved; each is recorded in `securityUpdate.changes` or as a confirmed decision.
  - Items lost before C0 are not invented back. If the stored contract shows signs of a lost item (an invariant whose location names columns with no matching unique, check or exclusion), the recompile adds an `invariant-unenforced` finding (C0 task 10) instead of guessing the rule.
  - A new AI draft replaces the reconstruction only when `aiBasis` changes (the spec, facts or prompt changed), never just because a reconstruction exists.
- **Effect for v1 operations:**
  - Structural evidence first:
    - the operation appears as `via` in a state machine → `transition`
    - it has nested writes → `create`
    - `kind = query` → `read`
  - Otherwise the legacy verb rule, marked `effectSource: "legacy-inferred"`, with a `judgment` finding.
  - New drafts must declare the effect, and the legacy rule is never used for them.
- **Later schema versions.** C1's reader is the first link of a chain, not a one-off:
  - Each schema change that alters meaning bumps `version` (C1 → 2; C2 grants → 3; C3 typed invariants → 4). C4's `requirements[]` lives in the build spec, so it does not bump the contract.
  - Each step has its own pure upgrader in `core/backend/upgrade.ts` (`v1→v2`, `v2→v3`, `v3→v4`), and reading composes them. Every stored version keeps its own Zod schema; stored rows are never rewritten.
  - An upgrader may only add data with explicit provenance (`source.kind = "legacy"` for v1 policies turned into grants in C2) and must preserve semantics; anything that needs a human answer becomes an unresolved decision, which is closed by default.
  - Each step gets its own T-COMPAT test: a fixture stored at that version reads, upgrades and recompiles with zero AI calls and identical SQL except for listed security changes.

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

**Acceptance criteria:** T-COMPAT-1, T-EFFECT-1 and T-MIG-1 are green. `grep -rn "CREATE = /" core/src/backend` is empty. No `owner.path` string parsing is left (CI grep for `owner.path.split` and `exec(…owner.path` across `core/src/backend`, which covers all 6 copies and `rls.ts:19`).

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
| `schemas/backend-contract.schema.ts` | `PolicySchema` → `GrantSchema` (§1.1). Contract `version: 3` carries `grants`; a v1/v2 `policies` array upgrades through the `v2→v3` upgrader (C1 chain) to grants with `source: "legacy"` and `status: "proposed"`, so critical ones need confirmation |
| `schemas/backend-draft.schema.ts` | Draft `permissions[]`: `{ role, entity, actions[], scope: all\|own\|member\|none, via?: "listing.store", fields?: string, reason, critical? }` |
| `ai/src/prompts/backend-contract.md` | Permissions section (deny by default; one line per role × resource; path through links) |
| `core/backend/policies.ts` | Rewritten: grants come only from validated draft permissions + confirmations; containment rules (C0) become the *proposal* generator for unresolved cases |
| `core/backend/derive.ts:147-163` | `deriveRoles` keeps `auth` as a UX label only; nothing reads it for access (CI grep gate) |
| `core/backend/validate/access.ts` | New passes: `op-grant` (every operation's tables × actions covered by confirmed grants, `fields ⊇ op.input`); `grant-path` (path resolves through FKs to a uuid or tenant id); `grant-widen` (any `all` grant on a critical table needs `source = confirmed`) |
| `core/backend/compile/rls.ts` | One RLS expression per grant, built from scope + `where` + `has_role`. Grants are ORed per (table, command, pg role) |
| `core/backend/compile/rpc-guards.ts` | RPCs check the operation's grants (role + scope on the target row + preconditions) |
| `core/backend/stacks/typescript/runtime-contract.ts` | Emit `grants[]` with compiled scope SQL and `fields` (Laravel reuses it) |
| `packages/content/src/backend/runtime/typescript/server/runtime/{policy,validate,write}.ts` | Evaluate grants; reject writes outside `fields` (422) |
| `packages/content/src/backend/runtime/laravel/app/GoShip/{Access,Validation,Engine}.php` | Same |
| Other readers of `ContractRole.auth`: `compile/pgtap.ts` (shapes generated tests), `compile/indexes.ts`, `validate/access.ts`, `validate/refs.ts`, `pack/contract-doc.ts`, `draft-context.ts` | Read grants instead; `contract-doc.ts` / `draft-context.ts` may keep `auth` as a display label only |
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
- **RLS is row-level only.** It decides which rows a command may touch; it never decides which columns are read or written. Field rules are enforced separately (next section).

**Field-level security** (readable and writable `fields` on grants)

The constraint: every signed-in app role is the same Postgres role, `authenticated`, so column `GRANT`s (`rls.ts:63-90` today) apply to all app roles at once and cannot differ per app role. The least complex safe design, per stack:

| Need | Supabase | TypeScript runtime | Laravel runtime |
| --- | --- | --- | --- |
| **Server-controlled columns** (owner, status, totals, `serverOnly`) | No `insert` / `update` column grant to `authenticated` (as today); only RPCs write them | Never in `op.inputs`; strict input schema rejects them (`validate.ts`, as today) | Same, `Validation.php` |
| **Writable fields that are the same for every role writing the table** | Column grants (as today) | `fields` per grant; strict input schema per operation | Same |
| **Writable fields that differ by app role** on one table | **No direct table write.** The operation goes through an RPC (transport rule, C1) that checks `fields ⊇ changed columns` for the caller's grant; the table gets no column write grant for those columns | Grant `fields` checked in `write.ts` (422) | Same in `Engine.php` |
| **Sensitive field reads** (PII, staff-only) where **no** non-privileged reader needs them | Column read grant excludes them (as today for staff-only); privileged readers use a read RPC or a `security invoker` view owned by Go Ship with its own grant check | `visible.ts` removes them unless the caller's grant lists them | `Visible.php` same |
| **Sensitive field reads that differ by app role** | **No direct table read of those columns.** Base table column grant excludes them for `authenticated`; a per-purpose read RPC (`security definer`, hardened, grant + row scope checked inside) returns them to roles whose grant includes them | `visible.ts` by grant `fields` | `Visible.php` by grant `fields` |
| **Insert vs update differences** | Separate column grants for `insert (…)` and `update (…)`; anything role-dependent moves to an RPC | Separate `fields` per grant action | Same |
| **Direct Supabase table access** | Allowed only where the grant's fields are the same for all roles that hold any write grant on that table, there are no preconditions, and the operation is a single-table write (C1 transport rule). Otherwise the table write is not granted and the RPC is the only path | n/a (all access goes through the server) | n/a |

Rules:

- **No per-role column triggers.** The earlier idea of a `BEFORE INSERT OR UPDATE` trigger comparing columns against `has_role` field sets is dropped: it is more complex, easy to bypass through another policy, and it cannot restrict reads. The RPC route covers the same cases with one mechanism.
- **Validation pass `field-enforceable`** (failed): a grant whose `fields` cannot be enforced on the chosen transport (for example a role-dependent read through a direct table select). The operation is held until the transport changes.
- **Tests:** T-SEC-2 includes, per grant with field limits, a forbidden-field write and a forbidden-field read, through the table API and the RPC, for each stack.

**`security definer` functions** (hardened in C0 task 6b; extended here)

- Today every write RPC is `security definer` (`rpc.ts:175`). From C2 the split is:
  - **`security invoker`** for RPCs whose writes are all allowed by the caller's grants and column grants: RLS applies, so the policy and the RPC cannot disagree.
  - **`security definer`** only for RPCs that must write server-controlled columns or read role-dependent fields. Each one checks, inside the function, the caller's role (`has_role`), the grant's row scope on the target row (before and after for updates), `fields`, and preconditions, because RLS does not apply.
  - Helpers (`has_role`, `is_member`, `goship_owner_of_<table>`) stay `security definer`.
- Every `security definer` function: `set search_path = ''`, schema-qualified objects, `revoke all … from public, anon, authenticated`, `grant execute` only to the roles that call it, no dynamic SQL built from input, and no parameter that names another user.
- `goship_owner_of_<table>(id)` returns only a boolean for `auth.uid()`, never the owner id, so it cannot be used to enumerate other users' rows.
- **T-SEC-4** (§6) runs every generated function as `anon`, as a signed-in user with no role and as a user of another tenant, and expects a refusal or `false`.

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

- CI grep gate: no use of `ADMIN`, `STAFF`, `GUEST` or `ContractRole.auth` (`.auth`) in `policies.ts`, `compile/*` (including `rls.ts`, `rpc-guards.ts`, `pgtap.ts`, `indexes.ts`), `validate/*` or the runtimes. `pack/contract-doc.ts` and `draft-context.ts` are allowed as display-only.
- T-SEC-1/2, T-META-1 and T-GRANT-1 pass on PGlite + Postgres 16 / TS / Laravel CI.
- All 11 fixtures (6 samples + 5 unfamiliar) produce confirmed or blocked operations, never open ones.

**Effort:** about 13–18 days (previously 8–12). Breakdown:

| Work | Days |
| --- | --- |
| Grant schema, `v2→v3` upgrader, draft permissions and prompt | 2.5 |
| Policy derivation from grants, validation passes (`op-grant`, `grant-path`, `grant-widen`, `field-enforceable`) | 2 |
| RLS per command (`USING` / `WITH CHECK`), path helpers, indexes | 2 |
| RPC invoker/definer split and in-function grant checks | 2 |
| Field-level security: column grants, read RPCs, TS and Laravel field checks | 2.5 |
| Generated negative tests (T-SEC-2) for 3 stacks | 2 |
| Confirmations: services, MCP, web | 2 |
| Laravel CI-only debugging buffer | 1 |

Uncertainty: the low end assumes the C0 path SQL and RPC guards carry over unchanged; the high end allows for RLS recursion fixes and Laravel `whereExists` issues found only in CI. **Depends on:** C1 (`FieldRef`, `effect`, transport rule, upgrade chain) and C0 (path SQL, hardened helpers, operation-scoped blocking).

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
- `schemas/backend-check.schema.ts`: application evidence values `not_verified | reported` (no stronger value for user apps); contract-level `artifactValidation: not_validated | artifacts_validated`; per-kind `generatorAssurance` (from a constant table maintained by Go Ship CI); `TestManifest`; `deploymentReadiness: not_assessed | blocked | checks_reported` (§1.2)
- `core/backend/apply-draft.ts` (`buildInvariants`) → typed kinds through the resolver
- New: `core/backend/compile/invariants.ts` (justified: the compiler for the closed set). It replaces the ad hoc paths in `integrity/apply.ts` / `compile/integrity-sql.ts`, which stay as helpers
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
- New: `core/backend/check/rules.ts` computes the per-rule states (§1.3) and `deploymentReadiness`
- `services/backend-check.service.ts`, `services/backend-sql-gate.ts`: Go Ship runs the compiled SQL + pgTAP itself → the revision becomes `artifacts_validated`. This is generator-side evidence about the compiled files; it never sets an application check
- MCP `check-backend.ts` and web `checks-card.tsx` show, separately, the generator evidence (artifacts validated, kind mutation-proven) and the application evidence (reported or not) per rule, plus the deployment-readiness label (§1.2)

**Mutation proof (Go Ship CI, generator assurance only):** for each kind, a mutation test removes or disables the artifact and expects that kind's `[INV-n]` test to fail. This extends `compile/compile.db.test.ts` and the TS / Laravel mutation jobs. Kinds without a passing mutation test can't be `mutation_proven`. `mutation_proven` is shown as "Go Ship's compiler for this rule type is tested", never as evidence that a user's app or deployment enforces the rule.

**Concurrency:** a two-connection parallel test for `exclusion` and `capacity`:
- in Postgres CI (`postgres` / `typescript` jobs) using two clients
- in generated TS / Laravel suites using two DB connections when `TEST_DATABASE_URL` is Postgres
- PGlite (single connection) never claims concurrency

**Tasks (in dependency order):** kind schema → typed `buildInvariants` → `compile/invariants.ts` per kind → test naming → manifest → Build Check rule states + JUnit + hashes → services self-check → MCP and web → mutation and concurrency tests.

**Security implications:** a critical rule can't be shown as checked without bound, matched, passing tests. User-pasted evidence is labelled as reported by the user; generator evidence is labelled as Go Ship's.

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

**Effort:** about 14–20 days (previously 8–12). Breakdown:

| Work | Days |
| --- | --- |
| Kind schema (`v3→v4` upgrader) and typed `buildInvariants` | 1.5 |
| `compile/invariants.ts` for the 8 kinds (SQL artifacts) | 3.5 |
| `capacity` / `precondition` in the TS `write.ts` and Laravel `Engine.php` handlers | 2 |
| `[INV-n]` test naming across pgTAP, Vitest and Pest | 1.5 |
| Manifest, hashes, JUnit parsing for 3 formats, revision binding | 2 |
| Rule states and deployment readiness (§1.2), services, MCP, web | 2.5 |
| Mutation test per kind (T-INV-3) | 2 |
| Two-connection concurrency tests in Postgres CI and generated suites (T-CONC-1) | 2 |

Uncertainty: the generated TS / Laravel concurrency tests need a real Postgres `TEST_DATABASE_URL` and can only be proven in CI; JUnit output differs between tool versions. **Depends on:** C2 (authorization rules link to grants) for rule states; the Build Check evidence work (manifest, JUnit, hashes) depends only on C1 and can start in parallel with C2.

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
- `core/backend/select-stack.ts`: unchanged rules; inputs come from the new profile. After the draft, re-check the selected stack against the contract's profile:
  - **Critical incompatibility** (the stack cannot enforce a critical item: for example `builtin` or `none` with a critical `capacity`, `exclusion`, `transition`, `precondition` or tenant-scoped grant; or a stack without a server runtime for a critical `transaction` / `job` rule) → `failed` finding `stack-incompatible`, scoped to the affected operations (C0 task 5b) or to the whole contract when the item is table-wide. Those parts are **blocked**, not generated in a weaker form.
  - The stored contract is kept as is. The user gets a decision: switch to a stack that can enforce it (named, with the reason), accept an implementation alternative Go Ship can generate (for example an RPC instead of a direct table write), or remove or change the requirement in the Blueprint. Choosing is explicit; nothing is chosen for them.
  - **Never a silent downgrade:** a requirement is never turned into a weaker kind (a constraint into a "service" rule, a transaction into a client check) to fit the stack. Pass 3 (`validate/refs.ts` `enforceable`, today `judgment` for `builtin`) becomes `failed` for critical invariants.
  - **Non-critical incompatibility** stays a `judgment` finding `stack-recheck`.
  - **No automatic re-draft** and no automatic stack switch.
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
- **T-STACK-1:** a fixture with a critical capacity rule on a `builtin` target → `stack-incompatible` failed, the affected operations are held, the stored contract is unchanged, and the invariant's kind is not downgraded

**Acceptance criteria:**
- The CI grep gate covers `capabilities.ts`, `select-stack.ts` and `validate/*`.
- T-META-1/2, T-UNFAMILIAR, T-HINTS and T-STACK-1 are green.
- Stack choices for the 6 samples are unchanged or each change is justified in the PR.

**Effort:** about 5–7 days.

**Risks:**
- The build spec prompt change affects the frontend pipeline. Mitigation: an optional field, and frontend tests unchanged.
- Blocking on a critical stack incompatibility stops some projects that build today (for example a `builtin` target with a booking capacity rule). Mitigation: the decision names a stack or an alternative that works; non-critical cases stay judgment findings.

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
- deployment readiness `checks_reported` only where the rules in §1.2 hold, with its fixed label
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
(C0 ≈ 7–9 d, C1 ≈ 6–8 d, C2 ≈ 13–18 d, C3 ≈ 14–20 d, C4 ≈ 5–7 d, C5 ≈ 8–12 d + setup; the parallel tracks below can shorten the calendar, not the effort)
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
2. [C0] Name-free policy containment + FK path scope + operation-scoped holds + RPC row guards + `unscoped-all` guard
3. [C0] `applyOwnership` reuse; SQL helper and RPC hardening (`search_path = ''`, explicit execute grants)
4. [C0] PGlite feasibility check, then the SQL gate (dependency conditionally approved)
5. [C0] Upgrade without AI for stored contracts + security-change report
6. [C0] Unenforced critical rule containment + Build Check wording; T-SEC-1/3/4, T-REF-1, T-INV-0, T-META-1 (strict, C0 stage), unfamiliar fixtures (rebuilt from the audit; not in the repo today)
7. [X1] Usage capture + compact repair
8. [C1] Contract v2 + upgrade + db migration 14 + basis split + stored draft
9. [C1] `effect` + transport rule; `CREATE` regex removed
10. [C1] Delta / rollback / preflight migrations + T-MIG-1
11. [C2] Grant schema + draft permissions + validation passes
12. [C2] RLS / RPC / runtime grant enforcement + field guard trigger
13. [C2] Confirmations (services, MCP, web) + T-SEC-2, T-GRANT-1
14. [C3] Rule kinds compiler + `[INV-n]` tests + manifest
15. [C3] Build Check rule states, JUnit, hashes, deployment readiness + T-INV-1/2/3, T-CONC-1
16. [C4] `requirements[]` + capability rewrite + question-hints + T-META-2, T-HINTS
17. [C5] Real builds (tools + paid calls approval)

---

## 4. Existing project compatibility matrix

| Project state | After C0 | After C1 | After C2 | After C3 | Action for the user |
| --- | --- | --- | --- | --- | --- |
| Contract stored (≤ b5.4), nothing built | Recompiled on next plan **without AI**; narrowed policies; some operations held with explanations | Becomes v2; draft reconstructed and stored | Grants proposed from legacy policies; critical ones need confirmation | Rules typed where resolvable; others `unsupported` / decision | Confirm decisions |
| Supabase app built from a b5.4 pack | `securityUpdate` flagged; new pack with narrowed policies, scoped RPC guards and hardened functions; held operations listed | Delta migration `…_goship_r<N>.sql` + rollback + preflight | Grants → policy delta | `[INV-n]` tests + manifest added | Run preflight, apply on staging, run tests, apply in production (never done by Go Ship) |
| TypeScript app built | Flagged; new `contract.json` (authorization in the runtime) | Delta SQL for constraints | Runtime grants; new negative tests | Manifest; JUnit | Replace `server/` runtime + `contract.json`, run Vitest |
| Laravel app built | Flagged; new `contract.json` | Migration class with `down()` | Runtime grants | Manifest; JUnit | Replace `app/GoShip/*` + `contract.json`, run Pest |
| Contract currently `blocked` | Re-validated; may unblock (resolver, operation-scoped holds) or stay blocked with clearer findings | — | Blocked operations, not the whole contract | — | Answer decisions |
| `builtin` / `none` targets | Unchanged | Unchanged | — | Builtin blocks extended (C4) | — |
| Frontend phases / Build Check (frontend) | Unaffected | Unaffected | Unaffected | Unaffected | — |

---

## 5. Critical rule coverage strategy

1. **Classify** with §1.4 (deterministic).
2. **Type:** each critical rule is a C3 kind, a C2 grant, or an implementation contract. Untyped → `unresolved` with a decision → its operations are blocked.
3. **Compile:** the artifact carries `goship:INV-n`.
4. **Bind:** ≥1 generated test named `[INV-n]`, listed in the manifest with its file hash.
5. **Prove the compiler:** each kind has a mutation test in Go Ship CI (`mutation_proven`, generator assurance only).
6. **Validate the compiled artifacts:** PGlite applies the contract's SQL and runs its pgTAP at plan time (`artifacts_validated`). This checks Go Ship's output for this contract, not the user's database.
7. **User run:** JUnit matched to the manifest → `reported`.
8. **Gate:** T-INV-2 fails the contract when steps 2–4 are missing for any critical rule. Deployment readiness follows §1.2.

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
  - **RPC path:** every write RPC that touches `SA`, `LA` or `OA`, called by sellerB with ids from `SA` (including a create RPC whose payload points at `SA`), must raise `42501` and change nothing
- **Positive controls:** sellerA can do the store, listing and offer actions their grants allow, through both the table API and the RPCs; buyer reads `OA`.
- **Mutation:** replace the Seller grant scope on `stores` with `all` → the test must fail. Replace the RPC row guard with `has_role` only (today's code) → the RPC variants must fail.
- **Stacks:**
  - Supabase: PGlite + Postgres 16 CI
  - TypeScript: HTTP tests via the generated suite (403/404 expected)
  - Laravel: Pest in CI

**T-SEC-3: tenantless app with several privately owned resources** (`core/backend/security-tenantless.db.test.ts`, PGlite; generated suites in CI)

- **Setup.** A fixture with **no tenant table** and three private tables owned through different paths: `Booking` (`self`, owner `customer_id`), `Payment` (`relation` → Booking → customer), `MedicalNote` (`self`, PII column `notes`), plus a shared `Service` catalog. Roles: `Customer` (creates bookings), `Practitioner` (an operation lists every booking; another reads medical notes), `Manager` (an operation edits the catalog). Role names are chosen to hit the old `STAFF` / `ADMIN` regexes, and the test also runs with neutral names.
- **Expected policies:** `Customer`: `own` on Booking, Payment, MedicalNote; shared read on Service. No role has `all` on Booking, Payment or MedicalNote; nobody has delete.
- **Expected holds:** `Practitioner › listAllBookings`, `Practitioner › readNotes` and `Manager › editService` each produce one `unresolved-permission` finding with the operation as subject; none of them appears in RPCs, routes, runtime contract or phases.
- **Unaffected operations still generated:** `Customer › createBooking`, `Customer › listMyBookings`, `Customer › payBooking`, public `listServices`; the pack has phases.
- **As customerB** (DB, table and RPC paths): read / update customerA's Booking, Payment and MedicalNote → 0 rows or `42501`; insert a Payment pointing at customerA's Booking → refused.
- **As a user holding `Practitioner` and `Manager` in `user_roles`:** same refusals as customerB (the role grants nothing on private rows).
- **Mutation:** restore the old `staff → all` rule → the test must fail.

**T-SEC-4: helper and RPC invocation** (`core/backend/sql-helpers.db.test.ts`, PGlite + Postgres 16 CI)

- For every generated function (helpers, RPCs, trigger functions) in every sample and fixture:
  - `prosecdef` functions have `proconfig` containing an empty `search_path`, and their results do not change when an object with the same name as a table or built-in they use is first created in `public` or `pg_temp`
  - `has_function_privilege('anon', …, 'execute')` is false unless the operation is public; trigger functions are not executable by `anon` or `authenticated`
- Called as `anon`, as a signed-in user with no role, and as a member of another tenant: `has_role('Admin')`, `is_member(<other tenant>)` and `goship_owner_of_<table>(<other user's row>)` (C2) return `false`; write RPCs raise `42501` and change no rows.
- No helper accepts a user id parameter (asserted from `pg_proc.proargtypes`).

**T-INV-0: C0 containment of unenforced critical rules** (`core/backend/check/c0-rules.test.ts`)

- The grove fixture's R1 (`constraint @ Pledge(sapling)`, no unique) → `failed` `invariant-unenforced`; the pack is blocked (table-wide).
- The review fixture's critical `service` rule, with the rule file's done flag set and every test passing in the pasted output → Build Check item `rule-unverified` is `not_verified`; the phase summary does not say "passes"; the final message lists the rule and does not say "All … phases pass".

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
- **Staged expectations** (each stage is strict equality for what it covers; nothing is "approximately equal"):

  | Stage | Rename map covers | Strict equality of |
  | --- | --- | --- |
  | C0 | roles, entities (including the cross-list swaps), operations **keeping their leading verb** | policies, held operations, RLS SQL, RPC guards, runtime-contract policies, pg role per operation |
  | C1 | + operation renames that change the verb (`createBooking → frobBooking`) | + operation effect and transport |
  | C2 | + fields, including names that cross the `field-types.ts` lists, **when the flags come from confirmed grants** | + grants and field sets |
  | C3 | + same | + uniques, checks, exclusions, rule kinds |
  | C4 | everything | + capability profile and selected stack |

  Operation renames that change the leading verb are excluded before C1, because C0 still picks `create` vs `update` with the legacy verb rule (it chooses the action, never the scope). Field renames that cross the `field-types.ts` word lists are excluded before C2, because field flags still come from names until then (C0 security implications). Capability profile and stack are excluded before C4. Each excluded item is listed in the test file, so the gap is visible.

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

**T-INV-1: an unimplemented critical rule can't be reported as checked** (`core/backend/check/rules.test.ts`)

- Fixture `review` with critical `precondition` R2 (≥2 accept reviews), or before C3 a critical `service` rule.
- Build the pack and a project snapshot with the stub rule file (done flag false).
- Pasted JUnit output in which every manifest test passes **except** that the `[INV-2]` test is absent / skipped / todo.
- Expected:
  - INV-2 application check ≠ `reported`
  - phase item `failed` or `not_verified`
  - `deploymentReadiness = blocked`
- **Variants:**
  - done flag true but `[INV-2]` missing → still not verified (`claimed` only)
  - `[INV-2]` present and passing but the test file hash differs from the manifest → `failed`
  - output from another contract revision → `failed`
  - plain-text summary (not JUnit) → `not_verified`

**Others:** T-COMPAT-1 (one per schema version step), T-EFFECT-1, T-MIG-1 (C1); T-SEC-2, T-GRANT-1 (C2); T-INV-2/3, T-CONC-1 (C3); T-META-2, T-HINTS, T-UNFAMILIAR, T-STACK-1 (C4).

---

## 7. Web and MCP impact

| Surface | Change | Milestone |
| --- | --- | --- |
| MCP `backend_plan` / web `GET backend` | + `securityUpdate`, `decisions[]` (plain sentences), per-operation generation status and held operations, `artifactValidation`, `deploymentReadiness` | C0 (flag, held operations), C2 (decisions), C3 (readiness) |
| MCP new `confirm_backend_decisions` / web `POST backend/decisions` | Confirm, narrow or deny proposed grants | C2 |
| MCP `generate_backend_prompt` / web download | Phases omit blocked operations and list them; security update phase with preflight / staging / rollback steps when flagged | C1–C2 |
| MCP `check_backend` / web `backend-checks` | Rule states, evidence level, JUnit requirement, manifest mismatch reasons, generator vs application evidence, deployment-readiness label | C3 |
| MCP server instructions (`apps/mcp-server/src/server.ts`) | Mention decisions, JUnit, security updates | C2–C3 |
| Web `features/backend-step/*` (`decisions-card.tsx`, `checks-card.tsx`, `target-card.tsx`) | Permission table, evidence badges, security update banner | C2–C3 |
| MCP contract tests (`apps/mcp-server/test/backend-*.test.ts`, `ts-stack.test.ts`) | Updated + new tool tests | each |

**Parity rule** (unchanged): checks run from the local MCP only; the web shows history and decisions.

---

## 8. Definition of Done (whole remediation)

1. No code path derives access, operation effect, rule enforcement or capability level from English words. A CI grep gate covers `policies.ts`, `compile/*` (which includes `rpc-guards.ts`), `validate/*`, `capabilities.ts`, `select-stack.ts`, `stacks/*` and the runtimes.
2. T-SEC-1/2/3/4, T-META-1/2, T-REF-1, T-INV-0/1/2/3, T-MIG-1, T-COMPAT-1, T-EFFECT-1, T-GRANT-1, T-CONC-1, T-HINTS, T-STACK-1 and T-UNFAMILIAR are green on PGlite and on Postgres 16 / TypeScript / Laravel CI.
3. Every critical rule in all 12 fixtures (6 samples + 5 unfamiliar + 1 hybrid) has an artifact and a bound test (T-INV-2). The denominator is the critical rules in those fixtures.
4. Stored b5.4 contracts upgrade without AI calls. Built apps get versioned delta migrations with preflight and rollback files, which Go Ship never applies itself.
5. Build Check never labels user-supplied output as independently verified, never presents generator evidence (artifact validation, mutation proofs) as evidence about a user's app or deployment, and never reports deployment readiness with critical blockers.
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
- a hosted code-execution service, so no application check is ever stronger than `reported` (§1.2)
- executing generated SQL in a production web request without the timeout, concurrency cap and isolation from C0 task 7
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

**Decided 2026-12-04:** both recommendations accepted: 1(a) the PGlite gate runs in the MCP server only for C0 (after the feasibility check passes); 2(a) C0 ships as soon as it is ready, with held operations until C2.

1. **Where the PGlite gate may run** (dependency conditionally approved, subject to the C0 task 7 feasibility check). Options:
   - (a) MCP server only (local, the user's machine); the web shows `not_validated` until the MCP path runs. Simplest and no production web request executes generated SQL.
   - (b) MCP server and web backend-plan request, behind a per-run timeout, a one-run-per-process cap and caching by basis.

   **Recommendation: (a) for C0.** Revisit (b) after the feasibility numbers are in, as a separate change.
2. **Ship C0 to users before C2, with held operations.** C0 no longer trusts role names, so cross-owner staff and admin operations (barber staff views, catalog edits, staff delete) are held with an explanation until C2 adds confirmations. Options:
   - (a) Ship C0 as soon as it is ready; held operations wait for C2. Existing apps get the security fix quickly; some staff features stop being generated for a while.
   - (b) Hold the C0 release until C2 is ready, and ship both together. No feature gap, but the known cross-tenant hole stays open for roughly the length of C1 + C2 (about 3–5 weeks).

   **Recommendation: (a).** A security fix that narrows access should not wait for the feature that restores it; held operations are visible and explained, never silently broken.
