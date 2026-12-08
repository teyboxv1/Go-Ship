# C2 checkpoint A — grant data model (design)

Scope: `2026-12-fix-plan.md` §1.1 and §C2, with the corrections approved for C2 (2026-12-06). Checkpoint A adds the **data** of explicit permissions: the grant schema (contract v3), the v2 → v3 upgrade, draft permission proposals, provenance, status and confirmation metadata, typed conditions and the versioned reader. **Nothing reads a grant to decide access yet.** C0/C1 containment (`policies`) stays authoritative until the validation (C2-B) and enforcement (C2-C) checkpoints are complete.

## 1. Grant

```
Grant {
  id          "G-<8 hex>"   hash of the canonical semantics (same meaning ⇒ same id, in any revision)
  principal   { kind: role, role } | { kind: signed-in } | { kind: anonymous }
  entity      entity name
  action      read | create | update | delete
  scope       { kind: all } | { kind: own, path: FieldRef[] }
              | { kind: member, path: FieldRef[], tenant, memberRole? } | { kind: none }
  where       Condition[]   fixed slice of rows (typed, below)
  fields      { kind: all-allowed } | { kind: list, fields: FieldRef[] }
  preconditions Condition[] (typed; filled by C3)
  markedCritical  boolean   the draft or the user marked it critical (C2-B computes the rest)
  source      { kind: draft, ref } | { kind: policy, ref, compilerVersion } | { kind: decision, ref }
  status      proposed | confirmed | unresolved
  unresolvedReasons  string[]
  confirmation  null | { revision, semantics, by, at, choice }
}
```

- **Principal ≠ database role.** `role` is an application role (membership in `user_roles`); `signed-in` and `anonymous` are the only other principals. Database roles (`authenticated`, `anon`, `service_role`) never appear in a grant: C2-C maps principals to them when compiling. A principal is never inferred from a role's name or level (`ContractRole.auth` is not read); the draft names it with the exact tokens `anyone` / `signed-in` or an exact role name.
- **Typed conditions, no SQL.** `Condition` = `equals { field, value }` · `in { field, values }` · `state { field, in }` · `unsupported { text }`. Values are typed literals checked against the field's type (text/enum → string, int/money → integer, number → number, bool → boolean); enum and state values must be among the field's values. Anything else is `unsupported`: kept verbatim for the user, never compiled, and its grant is `unresolved`.
- **Provenance.** `draft` = proposed by the AI draft (`permissions[i]` of draft revision n); `policy` = the C0/C1 containment policy of the same contract, recorded with the compiler that derived it; `decision` = an explicit, trustworthy authorization decision (none exists before C2-E).
- **Status.** Every grant from the AI or from a policy is `proposed`, whatever its criticality (correction 1: nothing widens because it is non-critical). `unresolved` when a part cannot be represented (unknown role, entity, field or path; an unsupported condition; a policy compiled before C0). `confirmed` only through a confirmation that still holds.
- **Confirmation integrity (correction 2).** A confirmation records the contract revision, the canonical semantics hash it approved, who (a project editor, checked by the service in C2-E) and when. `confirmationHolds(g)` is true only when the hash equals the grant's current semantics; any material change (scope, path, fields, conditions, principal, action) makes it fall back to `proposed`. Checkpoint A never creates a confirmation.

## 2. Contract v3

`version: 3`, `grants: Grant[]`, `upgradedFrom: { version: 1 | 2, compilerVersion }`. Everything else is v2 unchanged, including `policies` (authoritative).

- **Reader:** v3 parsed as is; v2 → v3; v1 → v2 → v3. Stored rows are never rewritten.
- **v2 → v3 (no AI):** grants are proposed from the stored policies (`source: policy`). Policies compiled before C0 (`b0`–`b5.4`) give `unresolved` grants (those policies were the vulnerable ones).
- **Compile:** draft permissions → `draft` grants (resolved against entities, roles and links; what does not resolve is an issue line or an `unresolved` grant, never dropped silently). Validation re-derives the `policy` grants from the final policies, so a stored contract and a fresh compile of the same draft give the same grants.

## 3. Existing projects

- **No new revision.** The compiler version stays `c1.b`: generated files are unchanged (grants are not compiled). The prompt gains a permissions section; old drafts stay valid (they have none), so the prompt is added to the lineage and a compatible prompt change alone no longer recompiles (`planRecompile`: the stored basis matches the compile basis under a compatible prompt ⇒ cached). Otherwise every project would get a new revision and, since C1, a no-op migration.
- **Artifacts:** the migration ledger records the contract model the files follow (`2`) until grants are compiled (C2-C), so every pack stays byte-identical.
- **Database:** no Go Ship DB migration. Contracts and drafts are stored as JSON and `contract_version` is already an integer. Migration 15 is reserved for X1 (token columns on `events`); the C2 persistence migration (confirmations, C2-E) will be 16.

## 4. Deferred, with the checkpoint that owns it

- Criticality from structure (§1.4), `op-grant` / `grant-path` / `grant-widen` / `field-enforceable`, the requirement that an operation holds **every** applicable grant (secondary writes such as `assignReviewer`, correction 7; it stays held until then), and the remaining structure-based tests for authorization inference (correction 5): **C2-B**.
- RLS, RPC and runtime enforcement; principal → database role mapping: **C2-C**. T-SEC-2: **C2-D**. Confirmations, editor authorization, migration 16: **C2-E**.

## 5. Tests added in checkpoint A

- `grants/semantics.test.ts`: the id is the hash of the meaning. Order that carries no meaning, provenance and status do not change it; every material part does. A confirmation holds only for the exact semantics it approved. Widening, and even narrowing, falls back to `proposed`. A grant with an unresolved part stays `unresolved`.
- `grants/conditions.test.ts`: literals are typed by the field and never coerced across types. Operators other than `=`, `or`, comparisons between fields, unknown fields and states outside the machine are `unsupported`. SQL-looking text on a text field is an inert string literal, never an expression.
- `grants/from-policies.test.ts`: every sample's policy grants are `proposed`, never confirmed, and name only exact roles or the signed-out caller. Renaming every role to a neutral name gives the same grants. A role that is not in the app stays `unresolved`, never mapped to a near name. Pre-C0 compilers give `unresolved` grants. A tenant scope is written as the chain of link fields.
- `grants/from-draft.test.ts`: there is one proposal per action, `proposed` whether the draft calls it critical or not, with the same id either way. Only `anyone`, `signed-in` and exact role names map; `admin`, `staff`, `barber` and `authenticated` do not. Paths, fields and conditions that do not resolve leave the grant `unresolved`. Unknown tables or actions are reported.
- `metamorphic.test.ts` (T-META-1) now also compares the grants: swapping role and table names across the old staff, admin and guest word lists changes the grants only by those names. This is the behaviour-based check for authorization inference (correction 5), instead of a text grep.
- `grants/non-activation.test.ts`: for 9 samples on two stacks, removing every grant, confirming every grant, or adding confirmed wide-open grants for anyone gives a byte-identical pack (files, phases, blocked).
- `versions/v2-to-v3.test.ts` (zero AI): every real stored contract upgrades and parses as v3: b5.5 on two stacks, and three b5.4. Only `grants` is added. The input is untouched. Nothing is confirmed. b5.4 grants are all `unresolved`. A contract with no policies (default deny) gets no grants. Stored v2 and v3 rows read with their row fields.
- `apps/mcp-server/test/backend-c2-compat.test.ts` (T-COMPAT-2): a v2 row stored by C1 under the C1 prompt stays the project's revision. There is no AI call and no new revision. It reads as v3 with proposed policy grants, and the row is not rewritten.
- `apps/mcp-server/test/backend-contract.test.ts`: the fake AI draft's permissions become `draft` proposals that no one has confirmed. They sit next to the policy proposals.
- Artifact diff against `main` (11 samples × 3 stacks, 966 files: pack files, phases, blocked, policies, held operations, operations, validation): identical.

## 6. Open design issues (for C2-B onwards)

C2-B resolves issues 1–6 and leaves 7 open: see `2026-12-c2-checkpoint-b-validation.md` §8.

1. **Draft `member` scope through `via`.** The end of the link chain is taken as the tenant table. Nothing yet checks that it is the app's tenant entity, or that a membership table exists for it. Owner: C2-B `grant-path`.
2. **`memberRole`.** Policy grants with a member scope leave the membership role open (`*`). C0 policies do not record one. C2-B must decide whether an open member role is acceptable for critical actions.
3. **Overlapping proposals.** A draft grant and a policy grant with the same meaning share an id and are kept once. Near-overlaps with different meanings are both kept and not reconciled: for example, the draft is narrower than the policy, or a different principal covers the same rows. C2-B `grant-widen` compares them.
4. **Policy fields.** Policies do not carry field lists, so policy grants are `all-allowed`. Field-level grants appear only from drafts until C2-B `field-enforceable`.
5. **Carried-forward decisions (correction 1).** No stored C0/C1 answer is carried forward as a `decision` grant yet. Before C2-E, decide which earlier answers are explicit, trustworthy authorization decisions and how their exact semantics are checked. Candidates are the held-operation permission questions and the closed unresolved decisions.
6. **Text literals.** A text condition may hold any string. When C2-C compiles conditions it must pass them as bound parameters or quoted literals, never by interpolation.
7. **Real AI drafts.** The prompt's permissions section has been exercised only with the fake AI. No paid AI call was made. Proposal quality from a real model is unmeasured.
