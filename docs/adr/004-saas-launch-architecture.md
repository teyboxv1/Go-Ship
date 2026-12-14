# ADR-004 — SaaS launch architecture: marketing site, waitlist, hosted app

- **Status:** Proposed (2026-12-13). This needs the owner's approval. The decisions marked _(owner)_ are open.
- **Amended by:** `docs/adr/005-nestjs-api.md` (2026-12-14). Decision 2 is superseded: the waitlist backend runs in a NestJS app, `apps/api`, and the marketing app imports only `@go-ship/schemas`. Decision 4 is amended: PostgreSQL is the target database for the whole platform and SQLite is transitional. All other decisions stand.
- **Plan:** `docs/plans/go-ship-saas-launch-master-plan.md`
- **Baseline:** `main` @ `2d4aa8b`

## Context

Go Ship runs locally today:

- **Web app:** `apps/web` uses Next 16.4.6 and React 19.3.1.
- **MCP server:** `apps/mcp-server` uses stdio. It has trusted access with `actorId = null`.
- **Database:** `node:sqlite` `DatabaseSync` (`packages/db/src/connection.ts`).
  - The database API is synchronous: 19 repositories, 152 `ctx.repos` call sites in services.
- **Uploads:** a local folder (`packages/ingest/src/storage.ts`, an async `save`/`read` interface).
- **Sign-in:** a prototype that takes email and name only, with no password and no verification (`packages/services/src/auth.service.ts:9-33`).
- **Missing entirely:** a deployment config, a marketing page, a waitlist, email, rate limits and AI budgets.

We want a public waitlist soon, and then an invite-only beta of the real app.

## Decision

1. **Two independently deployable web apps in this monorepo.**
   - `apps/marketing` (new): public, static-first.
   - `apps/web` (existing): authenticated.
   - Domains: `<root>` for marketing, `app.<root>` for the app, and `docs.<root>` later.
   - The brand name and all URLs come from environment/config (`SITE_URL`, `APP_URL`, brand strings in content), never hard-coded.
2. _(Superseded by ADR-005: `apps/marketing` imports only `@go-ship/schemas` and calls `apps/api` over HTTPS. The waitlist subpaths are used by `apps/api`.)_ **The marketing app may import only `@go-ship/schemas` and the waitlist subpaths.**
   - The waitlist subpaths are `@go-ship/core/waitlist`, `@go-ship/services/waitlist` and `@go-ship/db/waitlist`.
   - An ESLint block enforces this, so held compiler features, the AI client and project data can't be bundled into the public site.
3. **The waitlist has its own hosted Postgres database**, separate from the app database.
   - Only `packages/db/src/waitlist/*` touches it, which keeps the "only packages/db touches a DB" rule.
4. _(Amended by ADR-005: PostgreSQL is the target production database for the whole platform, in a database separate from the waitlist's. SQLite is transitional, stays operational until a future product-database track, and no new production persistence is designed around it.)_ **The app keeps SQLite for the beta**, on a single persistent host with a volume and continuous backup (Litestream to object storage).
   - A Postgres migration would turn 152 synchronous call sites async across services, for a beta of tens to hundreds of users on one instance. That's not justified now.
   - Revisit when the app needs more than one instance or more than one region.
5. **Attachments move to S3-compatible object storage** behind the existing `FileStorage` interface (save and read only).
6. **Authentication for the app uses Better Auth**, with verified email (OTP or magic link) and invite-only sign-up.
   - Better Auth is already pinned (1.7.18) and used by Go Ship's generated TypeScript stack.
   - It's self-hosted, so it adds no extra identity vendor and keeps one user table.
   - **Before B2 starts, a spike must confirm the SQLite adapter works with this repo's `node:sqlite` constraint.** The fallback is a Kysely or Drizzle SQLite adapter inside `packages/db`.
7. **The waitlist → app invite handoff is two-phase and idempotent.** It isn't one cross-database transaction.
   1. Claim in the waitlist database through a definer function.
   2. Create the user in the app database.
   3. Complete in the waitlist database.
   - The app keeps an outbox row so an interrupted handoff can be safely retried.
8. **Token links never consume a token on GET.**
   - The link opens a page, and a POST from that page confirms it.
   - This stops email scanners from using up verification or invite tokens.
9. **The MCP server stays local.**
   - Hosted beta users reach Build Check through a "remote mode" (plan task B5.4). The local MCP scans the folder and submits the result to the app API with a per-user token.
   - Remote MCP with `actorId = null` is never exposed.

## Consequences

- Waitlist launch doesn't depend on any app hardening or compiler milestone.
- CI gets a path-aware structure: marketing-only changes run a short job, and anything else runs the full suite (plan §10).
- One persistent app host means a single region and a short downtime on deploys. That's acceptable for an invite-only beta.

## Open _(owner)_ decisions

The final name and domain, launch markets, and providers for marketing hosting, app hosting, waitlist Postgres, email and object storage. Options and recommendations are in plan §4.
