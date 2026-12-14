# ADR-005 — NestJS as the dedicated backend (`apps/api`)

- **Status:** Accepted by the owner (2026-12-14), including the database decision below. NestJS + Fastify and PostgreSQL are the long-term SaaS stack. The implementation scope in `docs/plans/api-architecture.md` is **proposed** and needs review before any code (M3B).
- **Supersedes:** the marketing backend design in `docs/plans/marketing-app-architecture.md` §1, §3, §4, §6 and §8 (waitlist endpoints as Next.js route handlers in `apps/marketing`), and ADR-004 decision 2 (marketing importing waitlist subpaths).
- **Keeps:** every other ADR-004 decision, ADR-001's layer rules, and the waitlist Postgres design (marketing plan §7).
- **Plan:** `docs/plans/api-architecture.md`.
- **Baseline:** `main` @ `1717626`.

## Context

- Today every HTTP endpoint is a Next.js route handler in `apps/web` (31 `route.ts` files). They are thin: Zod parse → `@go-ship/services` → `server/http.ts` maps `DomainError` to a status.
- The services, core, db and schemas packages are already framework-free. `createServiceContext({ dbPath, uploadDir })` builds everything; `apps/web` and `apps/mcp-server` both call it.
- The marketing waitlist backend (M5) was planned as route handlers inside `apps/marketing`. It isn't built yet; only its contracts and pure rules exist (M3, PR #43).
- The owner wants one dedicated backend framework for the waitlist and the future SaaS backend, with frontends staying on Next.js.

## Decision

1. **A new app, `apps/api`: NestJS, TypeScript, one modular monolith.** No microservices.
2. **NestJS is an adapter layer only.** Controllers parse with the existing Zod schemas and call `@go-ship/services` (or a service subpath); providers wire the existing factories. No `@nestjs/*` import is allowed under `packages/**` (lint-enforced).
3. **Deployment profiles.** One codebase, several root modules. Each deployment loads one profile and receives only that profile's secrets.
   - `public` (first): health + waitlist. Gets only the waitlist runtime role (`gs_wl_app`) and the waitlist secrets. Its bundle must not contain the AI SDK, `node:sqlite` or product code (build-output check).
   - `app` (later, product track): product modules on the product PostgreSQL database once the product-database track has delivered it.
4. **The marketing site calls the API directly, cross-origin** (`https://api.<root>/v1/waitlist/...`): an exact-origin CORS allow-list, no credentials, JSON only, a server-side Origin check, and Turnstile. `apps/marketing` keeps no server code for the waitlist and imports only `@go-ship/schemas`.
5. **The product app migrates later, route by route, behind same-origin rewrites** in `apps/web` (strangler pattern). Nothing in `apps/web` moves during the marketing work.
6. **Persistence: PostgreSQL everywhere (target), separate databases.** Waitlist: its own PostgreSQL database, `postgres` driver, explicit SQL migrations, definer functions, function-only runtime role (M4). Product: its own PostgreSQL database in a future track; SQLite remains only as transitional infrastructure (see "Database decision"). No Prisma, TypeORM, Redis, BullMQ or queues.
7. **Validation, errors, logging and docs**
   - Zod schemas from `@go-ship/schemas` through one validation pipe.
   - One exception filter with the existing `DomainError` → status table.
   - Structured logs through Fastify's pino logger, with redaction.
   - URI versioning (`/v1`).
   - OpenAPI generated from the same Zod schemas.
8. **HTTP platform:** Fastify (`@nestjs/platform-fastify`). It gives a body limit, strict JSON parsing and pino out of the box.
9. **Local verification stays the gate.**
   - `pnpm typecheck`, `pnpm lint` and `pnpm test` pick up `apps/api` (a typecheck script, ESLint blocks and a vitest project).
   - The API build and its bundle check are individual local checks, like the marketing build.
   - Adding them to `.github/workflows/ci.yml` (which `pnpm ci:local` mirrors) is a separate, owner-approved CI change.

## Database decision (owner, 2026-12-14)

**Target architecture (approved):**

- **PostgreSQL is the production database for the whole Go Ship SaaS platform**, marketing and product alike.
- **Marketing (waitlist) and product data live in separate PostgreSQL databases**, each with its own credentials, roles and privileges. No deployment holds both sets of credentials.
- Access stays repository-based (`packages/db`) with explicit SQL migrations. No ORM without explicit approval.

**Current implementation (unchanged for now):**

- The product app's `node:sqlite` database (`packages/db`, 19 repositories) is **transitional infrastructure**. It stays operational until a separate, future product-database track replaces it.
- The SQLite-based compiler, development and test functionality (including PGlite-backed tests) is **not removed or modified** during the marketing track.

**Rules from now on:**

- No new production SaaS persistence feature is designed around SQLite.
- The product SQLite → PostgreSQL migration (schema, data move, async repositories) is **planned and built in its own future track**. It is not designed here.
- The marketing track connects only the waitlist PostgreSQL database (M4). The product PostgreSQL database is not connected or implemented in this phase.

## Consequences

- The waitlist backend deploys independently of the marketing site and of the product app.
- **M3 (PR #43) is unchanged.** New milestone **M3B** builds the NestJS foundation. M5 builds the waitlist module in `apps/api` instead of route handlers in `apps/marketing`.
- **One more host** (the API) and one more owner decision: the API host. The recommendation is the same provider as the app host (master plan D-7).
- **Cross-origin calls from the marketing site** add a CORS preflight per POST, and the API URL goes into the marketing CSP `connect-src`.
- **The product migration is opt-in per route** and reversible by removing a rewrite.
- **NestJS needs decorators.** The repo runs TypeScript sources through esbuild/vitest without `emitDecoratorMetadata`. M3B's first task is a toolchain spike; see the plan §3.4.

## Rejected alternatives (recorded, not re-argued)

- **Same-origin Vercel rewrite from marketing to the API.** The API would see the proxy's IP. Vercel can't add a secret header to an external rewrite, so the client-IP header can't be trusted for rate limiting. Kept for the product app, where the proxy is our own `apps/web` server.
- **A Nest app per bounded context** (microservices). Out of scope.

## Addendum: M3B toolchain spike result (2026-12-14)

**Outcome: the proposed path holds; the SWC fallback is not needed.** Verified with NestJS 12.6.3, `@nestjs/platform-fastify` 12.6.3 (Fastify 5.12.8), `@nestjs/swagger` 12.1.3, esbuild 0.28.2, vitest 5.0.5 (rolldown/oxc transform) and Node 22+.

- **Decorators:** `apps/api/tsconfig.json` sets `experimentalDecorators` without `emitDecoratorMetadata`. esbuild, tsx and vitest's oxc transform all read it and emit legacy decorators; none emits `design:paramtypes`.
- **DI:** class providers (`@Inject(Class)`) and token providers (`@Inject(API_CONFIG)`) resolve under vitest and in the bundle (`explicit-inject.test.ts`).
- **Spike finding:** without metadata, Nest does **not** fail on a missing `@Inject`. It silently passes `undefined`. The plan's "a missing `@Inject` fails the module tests" was therefore not automatic. `explicit-inject.test.ts` now walks every provider and controller of the running app and fails if a class has more constructor parameters than `@Inject` tokens. A fixture proves the check catches an omission.
- **OpenAPI:** `@nestjs/swagger` builds the document without metadata when schemas are given explicitly (`@ZodBody`, `@ApiOkResponse({ schema })`, both from `z.toJSONSchema`). The document is served as JSON only; no Swagger UI or `@fastify/static`.
- **Build:** `apps/api/build.mjs` bundles `src/main.ts` to `dist/public.js` (ESM; `@go-ship/*` bundled, other packages external) and writes `dist/public.meta.json`. The bundle boots and answers `GET /health` (`apps/api/scripts/smoke.mjs`).
- **Fastify body parsing:** Nest's body parser is off (`bodyParser: false`), so Fastify's JSON parser enforces the 4 KB limit; the `text/plain` parser is removed. Parser errors reach the global exception filter.
