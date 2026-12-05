# C1 handoff: Contract v2, stored draft, stable recompilation, effects, migration versioning

- **Date:** 2026-12-05
- **Branch:** `c1-contract-v2`, from the accepted C0 code (`3acb792`, which includes `6d1c99e`, the CI-validated state). C0 was merged to `main` as PR #3 (`ca9d891`), so the branch has the same code as `main`.
- **Scope:** `2026-12-fix-plan.md` §C1, unchanged. C2–C5 are out of scope: no grants, no confirmation UI, no rule kinds.

## What C1 delivers

1. **Contract v2** (`schemas/backend-contract.schema.ts`):
   - `version: 1 | 2`;
   - `FieldRef {entity, field}`, used by `owner.path` (replacing the `'a.b→c'` string) and by `uniques`;
   - on operations: `effect`, `target`, and `preconditions` (empty in C1);
   - `Invariant.kind`, optional;
   - `unresolved`, `upgradedFrom?`, `draftRef`.

   v1 rows are never rewritten. They are read with the v1 schema and upgraded in memory.
2. **Stored draft.**
   - Migration **14** adds `draft`, `ai_basis` and `contract_version` to `backend_contracts`. The last migration today is 13, so the number is still free.
   - The first recompile of a v1 contract stores a *reconstructed* input with `provenance.kind = "reconstructed"` and the list of lost categories. AI drafts carry `provenance.kind = "ai"`.
3. **Stable recompilation.** The basis splits in two:
   - `aiBasis`: spec, facts, prompt hash and tool backend;
   - `compileBasis`: `aiBasis` plus compiler, selection and confirmations.

   A new AI draft is made only when `aiBasis` changes.
4. **Explicit effects.**
   - The draft declares `effect` (read, create, update, delete or transition).
   - For v1 operations, structural evidence comes first; the legacy verb rule is a fallback marked `effectSource: "legacy-inferred"`, with a `judgment` finding.
   - The deterministic transport rule (fix plan §C1) replaces the name heuristics.
5. **Versioned migrations.**
   - r1 stays the baseline.
   - Each later revision gets a forward delta, a rollback and a preflight file, on all three stacks.
   - Go Ship never applies them.

## What C0 changed that C1 must account for

| Area | Fix plan assumed | Now (after C0) | C1 action |
| --- | --- | --- | --- |
| `core/backend/upgrade.ts` | New file, `upgradeContract(v1, draft?)` | Exists: `upgradeContract(stored, revision)` (same-version compiler upgrade, no AI) and `securityUpdateOf` | Extend this file. Add the version chain as `upgradeV1ToV2` and a composing reader, and keep the C0 function or rename it. Don't reuse its name for v1→v2. |
| `CREATE` regex | `rpc.ts:17`, `routes.ts:4`, `adapter-map.ts:17` | `api/routes.ts:4`, `api/adapter-map.ts:17` and **`access/needs.ts:24`** (C0 containment derives the create/update need from it). `rpc.ts` no longer has it. | `effect` must feed `access/needs.ts` too. The containment, holds and policies results for the samples must stay identical, or appear as listed security changes. The acceptance grep `CREATE = /` covers all three sites. |
| Owner-path parsing | 6 regex sites + `rls.ts:19` | One parse site, `resolve.ts:66` (C0 resolver). String comparisons `owner.path === \`${table}.id\`` remain in `compile/sql.ts`, `compile/pgtap*.ts`, `ownership.ts`, `stacks/typescript/schema-ts.ts`. `contract-doc.ts` prints the path. | Replace the resolver parse with `FieldRef`, and turn the string comparisons into FieldRef checks. Extend the acceptance grep to `owner.path ===`. |
| Updating deployed databases | C1 introduces delta migrations | C0 already ships a **security update** for Supabase databases built from earlier revisions: `supabase/migrations/<rev>_backend_contract_security.sql`, plus `goship/security/r<N>-{preflight,verify}.sql`. It drops only Go Ship-named objects and reports foreign ones. | Pick one path (decision D1 below). The C1 delta for r≥2 should include the C0 cleanup so that one ordered set of files per revision exists. Keep the C0 file names readable for revisions made before C1. |
| File naming | `…_goship_r<N>.sql`, `goship/rollback/r<N>.sql`, `goship/preflight/r<N>.sql` | C0 uses `goship/security/r<N>-*.sql` | Use one naming scheme (D1). |
| Held operations | Not in the plan | C0 holds operations (`withoutHeld`). Own-server stacks ship `goship/held-routes.json`. | Deltas must treat an operation that becomes held, or stops being held, as a policy, RPC or route change. Its rollback restores the earlier state. |
| Visibility rules | Not in the plan | `rules/visibility.ts` reads rls invariant locations (`Table(column)`) as strings | Move it to `FieldRef` when invariants get refs. `Invariant.kind` stays optional (C3). |
| SQL check cache | `basis` | MCP `sqlGate` caches by `projectId:revision:basis` (`services/backend-sql-gate.ts`) | Key it by `compileBasis`. |
| Compiler version | `b5.5` stays the v1 reader target | `CONTRACT_COMPILER_VERSION = 'b5.5'`. The real b5.4 outputs are in `core/backend/__fixtures__/b5.4/` | Bump it with v2. Reuse the b5.4 fixtures for T-COMPAT-1 (v1 → v2, 0 AI calls). |
| T-META-1 | Excludes names with `book`, `order` and `pay` (transport depends on names) | Unchanged | Remove the exclusion once `effect` drives transport. |
| CI | Delta tests on 3 stacks | The `postgres` job runs every `*.db.test.ts` on PG16 when `TEST_DATABASE_URL` is set (the `engine.db.test.ts` guard). The TS and Laravel jobs run 7 samples, including `marketplace-sellers`. | Write T-MIG-1 as a `*.db.test.ts` so it runs on PGlite and PG16 automatically. Add a delta step to each stack's sample script. |

No C0 change invalidates the C1 design. The rows above are corrections to file references and to the order of work.

## Order of work

1. Schemas v2 and the v1/v2 readers (`upgradeV1ToV2`, the composed reader). Unit tests over every sample and the b5.4 fixtures.
2. DB migration 14, the repo (`draft`, `ai_basis`, `latestWithDraft`), and a read-only reader pass over the local `go-ship.db`.
3. Basis split in `backend-contract.service.ts`. Reconstructed draft with provenance. T-COMPAT-1 (fake AI counter = 0).
4. Resolver emits `FieldRef`. Compile, validate, runtime contracts and visibility rules consume them. The string comparisons are removed.
5. `effect` and the transport rule in `apply-draft.ts`, `routes.ts`, `adapter-map.ts`, `rpc.ts` and **`access/needs.ts`**. T-EFFECT-1. The Supabase snapshot stays byte-identical apart from version lines.
6. Delta, rollback and preflight emission per stack, reconciled with the C0 security update (D1). T-MIG-1 on PGlite and PG16, plus TS and Laravel CI steps.
7. Acceptance greps (`CREATE = /`, `owner.path.split`, `owner.path ===`). Docs.

## Decisions to take before step 6 (not blockers for steps 1–5)

- **D1. One migration path for deployed apps.** Recommended: from v2 on, each revision's delta contains the cleanup the C0 security update does today. The C0 file stays only for databases built before C1. One naming scheme: `…_goship_r<N>.sql`, `goship/preflight/r<N>.sql`, `goship/rollback/r<N>.sql`.
- **D2. Rollback of a security narrowing.** A rollback that restores an old wide policy re-opens the hole. Recommended: rollback files never restore access the C0 or C1 containment removed. They restore only non-security changes, and they say so in the file header.

## Out of scope

Grants or confirmation UI (C2), rule kinds or the rule compiler (C3), capability changes (C4), real-world runs (C5), and any deployment.

## Progress

Decisions D1 and D2 were approved on 2026-12-05. C1 runs as three checkpoints: A (Contract v2 and persistence), B (explicit semantics) and C (versioned migrations). C1 is complete only when all three pass CI.

### Checkpoint A: Contract v2 and persistence

- **Schemas:**
  - `backend-contract-v2.schema.ts`: `FieldRef`, `EntityRef`, operation `effect`, `effectSource` (`declared`, `structural` or `legacy-inferred`), `target` and `preconditions` (always empty), optional `Invariant.kind`, `unresolved` decisions (closed by default), `upgradedFrom` and `draftRef`.
  - `backend-stored-draft.schema.ts`: the stored draft, `ai`, `reconstructed` or `empty`. A reconstruction records `fromRevision`, the compiler and the parts it cannot give back.
- **Upgrade chain:** `core/backend/versions`.
  - `upgradeV1ToV2` is pure and makes no AI call. Owner paths and uniques become references that give the v1 text back exactly.
  - Effects use structural evidence first, then the legacy name rule, marked `legacy-inferred` with a `judgment` finding.
  - Anything that does not resolve becomes an unresolved decision; nothing is dropped silently.
  - `readContractContent` and `readStoredContract` are the composed readers.
- **Compiler still on v1 in A:** the compiler and the stored rows stay v1 until B switches the compiler to v2 natively. The reader is tested over every sample (Supabase and TypeScript) and the three real b5.4 contracts, and it was run read-only over the local databases (`scripts/contract-reader-pass.ts`).
- **Database:** migration 14 adds `draft`, `ai_basis` and `contract_version`, nullable or defaulted. Rows stored before are never rewritten. The repo gains `latestWithDraft`, and `insert` takes the draft and AI basis.
- **Basis split:** `services/backend-contract-basis.ts`.
  - `aiBasis` covers spec, capabilities, guest checkout, tool backend, target and prompt.
  - `compileBasis` is `aiBasis` plus compiler plus selection. It is the new `basis`, so the MCP SQL-check cache is keyed by it.
  - The target stays in `aiBasis` because the prompt names it, so switching stacks still re-drafts, as it did before C1.
  - The decision itself is `core/backend/versions/recompile-plan.ts`.
- **Safeguard 1, prompt lineage** (`ai/src/prompt-lineage.ts`): the pre-C1 prompt hashes (LF and CRLF) are listed. A prompt change made only by Go Ship does not re-draft an unchanged project. A test fails until each new prompt version is listed.
- **Semantics:** the upgrade gives every operation the effect the b5.5 compiler acted on. One sample operation is flagged for review: `assignReviewer` moves `Manuscript.status` but writes `Assignment`. Its stored effect stays `update`.
- **Left for B:** the prompt asks for `effect`; the compiler emits v2 (FieldRefs throughout, `access/needs.ts`, routes and adapters use `effect`); the transport rule; T-EFFECT-1; the full T-COMPAT-1 on compiled SQL; the contract doc names the revision a reconstruction came from.
