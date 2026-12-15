# ADR 003 — Go Ship picks the backend stack (Supabase · TypeScript · Laravel)

**Status:** accepted (S0) · TypeScript built (S2) · Laravel built (S3) · extends ADR 002

## Context

ADR 002 generates one backend target: Supabase. Go Ship's users are mostly non-technical — they
do not choose frameworks — and Supabase is not the best fit for every app (several integrations,
background jobs, vendor marketplaces, PHP teams or hosts). A generated backend must never dead-end
with "not supported".

## Decision

1. **Go Ship decides the stack** for each app, from what the app needs, the coding tool, the Tech
   Stack answers and the frontend. The choice is shown as plain reasons; non-technical users are
   never asked. Technical users can override it in the Tech Stack step (`tech_customize`).
2. **Three stacks in v1**, all on **Postgres**:
   - **Supabase** — simple apps (accounts, CRUD, bookings) and every app built with a tool that
     cannot run a server (Lovable, Bolt, v0). Cheapest, least to run.
   - **TypeScript API** — apps with several integrations, background jobs, vendors/tenants, or
     payments in production. Same language as the frontend: Next.js route handlers inside a
     Next.js app, or a Hono server for React + Vite frontends.
   - **Laravel** — when PHP is involved: the user's preference, an existing PHP codebase, or PHP
     hosting.
3. **Rules are data** (`packages/content/src/backend/stack-rules.json`), applied in order: the
   tool's limits → explicit preference / existing code → PHP hosting → complex needs →
   Supabase. Tunable without code changes; every rule has a plain-language reason.
   "Complex" (S1, from the decision table): vendors/tenants always; several outside services,
   background jobs or real payments only for apps going live (MVP or production) — a prototype's
   payments and reminders are simulated, and Supabase handles a reminder job fine.
   A stack Go Ship cannot generate yet falls back to Supabase and says so; it switches on as soon
   as its emitter is registered (`core/src/backend/stacks/index.ts`).
4. **One contract, many emitters.** The Backend Contract, capability scoring, the 12 validation
   passes, the AI draft and OpenAPI stay stack-neutral (one AI call per contract, whatever the
   stack). Each stack is an emitter (files, frontend adapters, phase facts, Build Check probes,
   test command). A shared Postgres core (tables, keys, checks, no-overlap rules, calculated
   columns, triggers, indexes, idempotency) is used by all three, so the database protects the
   data the same way everywhere.
5. **Access control:** Supabase keeps row-level security. Own servers enforce it in generated
   code — an "owned by the current user" scope on every list, policies per action from the
   contract, role checks and writable-field allow-lists — proven by generated feature tests with
   mutation checks.
6. **Verification executes**, per stack: pgTAP (Supabase), Vitest (TypeScript), Pest (Laravel), each
   run in CI against Postgres 16 on the six sample apps.

## Library choices (verified 2026-11-17)

| Stack      | Choice                                                   | Version (registry)                                | License             |
| ---------- | -------------------------------------------------------- | ------------------------------------------------- | ------------------- |
| TypeScript | Hono (+ `@hono/node-server`)                             | 4.13 (2.1)                                        | MIT                 |
| TypeScript | Drizzle ORM / drizzle-kit                                | 0.45 / 0.31 (1.0 still pre-release: not used)     | Apache-2.0 / MIT    |
| TypeScript | Better Auth (sessions, Drizzle adapter, Postgres)        | 1.7                                               | MIT                 |
| TypeScript | Zod (request schemas), Vitest (tests), `postgres` driver | 4.6, 5.1, 4.1                                     | MIT, MIT, Unlicense |
| Laravel    | Laravel 13 (PHP 8.3+, security fixes to March 2028)      | 13.x                                              | MIT                 |
| Laravel    | Sanctum (SPA cookie auth)                                | 4.x (4.5 latest)                                  | MIT                 |
| Laravel    | Pest (tests)                                             | 5.3 (needs PHP 8.4, so Laravel apps use PHP 8.4+) | MIT                 |

Better Auth has had breaking changes across majors: generated code pins the major version and the
CI job catches drift. Re-verify every release.

## TypeScript stack as built (S2)

- **Fixed runtime + per-app data.** The app gets the same runtime files every time
  (`server/runtime/*`: policies, input checks, rate limits, errors, list/create/update/transition
  handlers) and a generated `server/contract.json` that drives them. Templates are real, typechecked
  TypeScript in `packages/content/src/backend/runtime/typescript/`, packed by
  `scripts/runtime/sync.ts` (a drift test guards the packed copy).
- **Business rules are hooks** (`server/rules/<operation>.ts`, `done = false` until finished). The
  generated tests mark the operations that depend on them as `todo` instead of passing falsely.
- **Access in code, checked by tests.** Every query is scoped by the contract's policies. A new row
  is re-checked inside the transaction (no adding to another user's record), and the database keeps
  every integrity rule from the shared SQL core.
- **Routes:** one per operation, `/api/v1/<operation>` (`/:id` for updates and status moves), shared
  by the runtime, OpenAPI and the frontend adapters.
- **Proof:** the generated suites pass for all six samples on PGlite inside `pnpm test`.
  A mutation test in `apps/mcp-server/test/ts-stack.test.ts` makes the owner rule leak, and the
  suite then fails. The CI `typescript` job runs every suite on Postgres 16.

## Laravel stack as built (S3)

- **Same design as S2.** Fixed runtime files (real PHP in
  `packages/content/src/backend/runtime/laravel/`, packed into `runtime/laravel.json` by
  `scripts/runtime/sync.ts`, drift-tested) driven by a generated `app/GoShip/contract.json` (the
  own-server runtime contract plus each entity's Eloquent model class).
- **Generated per app:** the contract SQL (`database/migrations/sql/NNNN_backend_contract.sql`,
  applied by a migration with `DB::unprepared`; `users` comes from a uuid users migration, per
  `OWN_SERVER_IDENTITY`), models (`HasUuids`, `$fillable` = the writable inputs, never
  `$guarded = []`, a `visibleTo` owner/tenant scope), policies, `routes/api.php` (one route per
  operation, `throttle:goship-<rate class>`), and rule classes (`app/GoShip/Rules/*Rule.php`,
  `DONE = false` until finished).
- **Runtime:** a FormRequest checks sign-in, the server-only secret and roles first, then accepts
  only the operation's inputs (unknown fields → 422). Writes run in `DB::transaction` with
  `lockForUpdate`, idempotency keys, snapshots, the rule hook and the post-insert ownership check.
  Inputs go through `fill()`, server values through `forceFill()`. Postgres errors map to the same
  short codes as the TypeScript stack.
- **Sign-in:** Sanctum SPA cookies (`/sanctum/csrf-cookie`, then `/api/auth/*`); the adapters fetch
  the CSRF cookie first and send `X-XSRF-TOKEN`.
- **Proof:** a data-driven Pest suite mirrors the TypeScript tests. PHP is not part of `pnpm test`,
  which checks structure only (`apps/mcp-server/test/laravel-stack.test.ts`). The CI `laravel` job
  copies each sample over a fresh Laravel 13 app, migrates twice, re-applies the SQL, runs Pest on
  Postgres 16, then runs a mutation check (clinic owner scope removed → "a user never sees another
  user's rows" must fail). Not yet run locally: no PHP on the dev machine.

## Stack-aware pack and screens (S4)

- **One `StackInfo` everywhere** (`core/src/backend/pack/stack-info.ts`): label (en/ar from
  `stack-rules.json`), variant, the plain reasons and blocked items from `selectStack`, the stack's
  test command, and the stacks the tool can host. `backend_plan`, `generate_backend_prompt`, the
  Backend screen and the ZIP README all show it.
- **Override for technical users only** (Tech Grill wording not "non-technical"): the Backend
  screen's "Change stack" and the MCP `choose_backend_stack` record a `backend` user decision
  (the tech_customize path, `services/src/tech-decision.ts`) without un-confirming the Technical
  Blueprint. `selectStack` reads that decision before any other preference.
- **Deploy phase** (`deploy`, `optional: true`) is the last phase in each
  `content/backend/phases.<stack>.json`: Supabase + Vercel; Vercel or a Node host + Neon/Supabase
  Postgres; Laravel Cloud or Forge. It covers env vars, migrations, secrets and a health check.
- **Build Check per stack:** the test item names the stack's command; `parseTestOutput` reads
  pg_prove/TAP, JUnit, and Vitest/Pest summaries. Non-Supabase checks compare against the whole pack.
  Each stack's phases get their own "Do not" list (no row-level-security wording on own servers).

## Consequences

- `BackendTargetSchema` becomes `supabase | typescript | laravel | builtin`; a stored `own-api`
  reads as `typescript`. `select-target.ts` is replaced by `select-stack.ts`.
- The Tech Stack step shows the chosen backend and its reasons instead of a fixed
  "Supabase (future)".
- Two more CI jobs (TypeScript host app; Laravel `create-project` + Pest), Composer cached.
- App builders stay on Supabase — a limit of those tools, explained to the user.

## Amendment (December 2026): whose rows a list is for, and names of linked rows

A permission says what a role may read in a table. It does not say what one list is for, and it was
read that way: "My tools" returned everyone's tools because everyone may browse them.

- **Own rows.** Each query stores whose rows it returns (`ownRows` on the operation: the columns that
  hold the person's id, and where that came from). The draft declares it in its query pattern
  (`Tool: filter ownerId=me; by listMyTools`). Older drafts get it from what the query filters by or,
  failing that, from the name, which is then shown for review. The servers read only the stored
  value, so renaming an operation changes nothing. It can only narrow what the permissions allow. A
  list that can filter by a person but is not limited to the signed-in one is reported.
- **Reads made for one operation** (a calendar's dates) serve that operation only. If it is gone, they
  serve none.
- **Linked names.** A list may carry one display name per link (`owner_name`), only for tables the
  operation lists, one link deep, with one query per linked table. The linked table's own read rules
  decide per row and per field; without permission the name is left out. Callers cannot ask for others.
- **Supabase** has no server between the app and the tables: its row rules cannot know which list
  asked, so the own-rows filter is in the generated call, and linked names are not generated.
