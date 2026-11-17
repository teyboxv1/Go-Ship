# ADR 002 — Backend generation for users' apps (Phase 2)

**Status:** accepted (B0)

## Context

Go Ship's packs build the frontend of a user's app on mock data. Phase 2 adds the backend for that
same app: database, authorization, operations, workflows and tests, connected to the frontend.
It does **not** change Go Ship's own server (still SQLite, see ADR 001).

## Decision

1. **One canonical Backend Contract** (`packages/schemas/src/backend-contract.schema.ts`, versioned)
   is the single source for every backend artifact. Every critical rule in it has a stable id, its
   source requirement, an enforcement point, a verification method and a status.
2. **One AI call, the rest is code.** The AI drafts only what needs judgment: operations from
   journeys, invariants from rules, state machines, query patterns, ownership paths. SQL, RLS,
   pgTAP tests, OpenAPI, adapters and prompts are compiled by deterministic TypeScript in `core`.
3. **The backend target follows capabilities, not entity counts.** A capability profile (identity,
   ownership, money, concurrency, integrations, files, jobs, realtime, personal data, scale, ops)
   decides where each invariant can be enforced. Supabase (tables + RLS + transactional Postgres
   functions + edge functions) is the default when it can enforce every invariant; an own API
   (route handlers + Drizzle + Postgres) only when it cannot, or by preference.
4. **Never silently downgrade.** Tool limits come from `tool-profiles.json` → `backend`. A
   required capability the tool cannot host becomes a decision for the user, never a dropped rule.
5. **Verification must execute.** Go Ship CI runs compiled SQL and pgTAP on a real Postgres
   (`postgres` job in `.github/workflows/ci.yml`). User repos are only scanned read-only; their
   test results are imported. Build Check reports five statuses (passed, failed, warning,
   not applicable, not verified) and never "passed" for a test that did not run.
6. **Additive only.** Frontend prompt generation and its ZIP stay byte-identical unless the user
   asks for the backend.
7. **MVP = Target A (Supabase)**; the own-API target and OpenAPI emitters follow.

## Tool backend capabilities (verified 2026-11-16)

| Tool                       | Targets                    | Notes                                                                                               |
| -------------------------- | -------------------------- | --------------------------------------------------------------------------------------------------- |
| Lovable                    | supabase                   | Own Supabase project via the official integration (all plans); Lovable Cloud is the built-in option |
| Bolt                       | (not profiled yet)         | Bolt Database by default; Supabase connector optional                                               |
| Base44                     | builtin                    | NoSQL entities with row-level security; no SQL migrations, so Postgres checks do not apply          |
| Replit                     | builtin, supabase, own-api | Built-in PostgreSQL created and migrated by Agent                                                   |
| v0                         | supabase, own-api          | Supabase or Neon from the Vercel Marketplace                                                        |
| Claude Code, Cursor, Codex | supabase, own-api          | Full control; can run the tests                                                                     |

## Consequences

- New code lives under `core/src/backend/*`, a new AI prompt `backend-contract.md`, a new service
  and a new repo with contract history. Nothing else touches the DB.
- Build Check must become phase-aware: today `check-rtl-scope.ts` (`OUT_OF_SCOPE`) and
  `fix-prompt.ts` reject backend packages, and the scanner skips `.sql/.toml/.yaml`.
- The build-spec cache basis (`build-spec.service.ts`) moves from a hand-bumped version to
  template + content hashes, the same scheme the contract uses.
- Running untrusted user repos needs a sandbox; deferred to B7.
- B2: compiled SQL also runs inside `pnpm test` on PGlite (`@electric-sql/pglite`, Apache-2.0,
  dev dependency only): real Postgres in WebAssembly, so every machine executes the migration,
  RLS and functions without Docker. PGlite has no pgTAP extension, so tests load a small stand-in
  with the same function names (`compile/test-shims.ts`); CI runs the same files on Postgres 16
  with the real pgTAP extension.
- B2: users write only allowed columns (column-level grants). Status, totals and owners change
  only through compiled database functions, which run as definer and check sign-in, role and
  row ownership themselves.

## Data integrity (after the first review)

The database itself refuses bad data instead of leaving rules to code:

- **Checks** from rules and field notes (ranges, text length, allowed values, `start < end`),
  parsed from a small grammar (never raw SQL from the AI); safe default text limits; unique
  emails ignore case.
- **No overlapping bookings**: `overlap:` operations compile to an exclusion constraint on the
  resource + time range (btree_gist); cancelled-like statuses do not block.
- **Calculated columns**: same-row formulas are generated columns (whitelisted expressions);
  sums and counts of child rows are kept in sync by triggers. Nobody writes them.
- **Snapshots**: copies of a parent's name or price on order/booking records are marked,
  server-only and filled by the functions; copies elsewhere are flagged as suspected 3NF breaks.
- Status lists are text with an allowed-values check (easy to change), money has a currency,
  indexes include partial (`status = 'live'`) and owner-first ones.
  Every rule has a pgTAP test that tries to break it.

## Open decisions

1. Own API on Vite stacks: Hono or a separate Next.js API.
2. Ship the compiled migration as a file (recommended) or ask the agent to write it from the contract.
3. Lovable Cloud / Bolt Database / Base44 as targets, or Supabase only for app builders.
4. Web Build Check accepting uploaded test reports.

Full plan: Phase 2 section of `docs/PLAN.md`.
