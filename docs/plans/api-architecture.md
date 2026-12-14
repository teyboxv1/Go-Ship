# Go Ship API (`apps/api`) — NestJS architecture and migration plan

- **Status:** Proposed (2026-12-14). Documentation only; no `apps/api` code exists yet. The direction is decided (ADR-005); the scope below needs review before M3B starts.
- **Baseline:** `main` @ `1717626`. M3 (waitlist schemas and pure rules) is in review as PR #43.
- **Parent documents:** `docs/adr/005-nestjs-api.md`, `docs/plans/marketing-app-architecture.md`, `docs/plans/go-ship-saas-launch-master-plan.md`.
- **Legend:** **Exists** = on `main` today. **Proposed** = planned, not built. **Target** = approved long-term direction, not scheduled in the marketing track.
- **Database direction (approved, ADR-005):** PostgreSQL for the whole platform, with marketing and product in **separate** databases with independent credentials. Product SQLite is transitional; its migration is a separate future track and is not designed here.

---

## 1. Current architecture findings (Exists)

| Area                | Finding                                                                                                                                                                                                                                                     | Consequence for NestJS                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Apps                | `apps/web` (Next 16, product UI + 31 route handlers), `apps/marketing` (Next 16, static landing, no server code yet), `apps/mcp-server` (stdio, `tsx src/main.ts`)                                                                                          | `apps/api` is added beside them; nothing is moved now                                                                              |
| Route handlers      | Thin: `jsonBody` → `@go-ship/services` function → `handle()` maps `DomainError` codes (`VALIDATION` 400, `UNAUTHORIZED` 401, `NOT_FOUND` 404, `INVALID_STATE`/`CONFLICT` 409, `AI_FAILURE` 502, `AI_NOT_CONFIGURED` 503, `AI_HOST_REQUIRED` 501, else 500)  | The same table becomes the Nest exception filter; controllers stay as thin                                                         |
| Next-specific code  | Only in `apps/web/src/server/*`: `cookies()` from `next/headers` (session), `NextResponse`, `server-only`, `export const runtime`/`maxDuration = 120` on 7 LLM routes, `req.formData()` on 1 upload route                                                   | The services layer has no Next dependency; these 4 concerns are re-done in Nest when routes move                                   |
| Services            | `createServiceContext({ dbPath, uploadDir })` builds repos, AI client, storage; `forUser(ctx, userId)` scopes it; `requireUser`/`userForSession` read the `gs_session` token                                                                                | One Nest provider wraps the context; a guard replaces `userContext()`                                                              |
| Database (product)  | `node:sqlite` `DatabaseSync`, synchronous, one file; 19 repositories (ADR-004 §4)                                                                                                                                                                           | Transitional. Not extended: no new production persistence on SQLite. Replaced by the product PostgreSQL database in a future track |
| Database (waitlist) | Designed (marketing plan §7), not built (M4): Postgres, definer functions, `gs_wl_app` EXECUTE-only                                                                                                                                                         | Unchanged; the API's `public` profile is its only runtime client                                                                   |
| Packages            | Every package exports TypeScript source (`main: ./src/index.ts`); there is no build step; Next uses `transpilePackages`, MCP uses `tsx`                                                                                                                     | The API build must bundle workspace packages (§3.4)                                                                                |
| Toolchain           | TS strict, `moduleResolution: Bundler`, ES2022, vitest (esbuild/oxc transform), ESLint flat config with per-layer `no-restricted-imports`                                                                                                                   | Decorator support is the one new requirement (§3.4)                                                                                |
| MCP                 | Uses `createServiceContext` in-process; stays local (ADR-004 §9)                                                                                                                                                                                            | Unaffected; remote mode (B5.4) later posts to the API                                                                              |
| Local CI            | `pnpm ci:local --full` runs the steps of `.github/workflows/ci.yml` (now `workflow_dispatch` only); `check` = `pnpm typecheck` (`pnpm -r`), `pnpm lint` (`eslint .`), `pnpm test` (vitest projects `repo`, `marketing`), `pnpm --filter @go-ship/web build` | A `typecheck` script, ESLint blocks and a vitest project put `apps/api` into the existing gate with no workflow change             |
| Marketing boundary  | ESLint allows `apps/marketing` only `@go-ship/schemas`; `scripts/check-marketing-bundle.mjs` scans `.next`                                                                                                                                                  | Stays; with ADR-005 marketing never needs `@go-ship/services/waitlist`                                                             |

**Smallest change:** add one app and wire existing factories into Nest providers. No package is rewritten, and nothing in `apps/web`, `apps/mcp-server` or the compiler changes.

---

## 2. Proposed NestJS architecture

### 2.1 Responsibilities

| Unit                | Role                                                                                                                    | NestJS? |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------- |
| `apps/marketing`    | Marketing frontend; calls the API from the browser                                                                      | No      |
| `apps/web`          | Product frontend; keeps its route handlers until each one is migrated                                                   | No      |
| `apps/api`          | Dedicated backend: HTTP, auth guards, config, logging, OpenAPI, adapters (email, captcha, crypto, clock)                | **Yes** |
| `apps/mcp-server`   | Local MCP integration                                                                                                   | No      |
| `packages/schemas`  | Zod contracts (request, response, env)                                                                                  | No      |
| `packages/core`     | Pure rules and the compiler                                                                                             | No      |
| `packages/services` | Use cases with injected ports                                                                                           | No      |
| `packages/db`       | Repositories: SQLite today (transitional); `waitlist` subpath on PostgreSQL in M4; product PostgreSQL in a future track | No      |

### 2.2 Principles

- **Thin controllers.** A controller parses with a Zod pipe, calls one service function and returns its result. No rules, no SQL.
- **DI through providers.** Each module has a `*.providers.ts` composition root that builds the package factories (for example `createWaitlistService({ repo, email, captcha, clock, tokens })`).
  - Ports are bound to `Symbol` tokens in `common/di/tokens.ts`.
  - Every constructor parameter uses an explicit `@Inject(TOKEN or Class)` (§3.4).
- **Framework-independent domain.** `@nestjs/*`, `fastify` and `reflect-metadata` are banned under `packages/**` (ESLint plus a test).
- **Repository persistence** only through `packages/db` (unchanged rule).
- **Explicit configuration.** One Zod schema per profile (`ApiEnvSchema`). It is parsed once at boot and the process exits on error. Nothing else reads `process.env`.
- **Consistent errors.** Body `{ error: { code, message } }`, the same as `apps/web`. Validation issues add `issues: [{ path, code }]` with the stable codes from the schemas (for example `WAITLIST_ERROR`). Unknown errors become a generic 500 that carries the request id.
- **Structured logs with redaction.** Fastify's pino logger, bridged to Nest's `LoggerService`.
  - Redacted: `authorization`, `cookie`, `set-cookie`, any `token`, `captchaToken` or `email` field, and query strings.
  - No IP addresses in logs.
  - A request id on every line and in the `x-request-id` response header.
- **Versioned REST.** URI versioning with default `1` (`/v1/...`). Health is version-neutral (`/health`).
- **OpenAPI** is generated from the Zod schemas (`z.toJSONSchema`) attached to routes. It is served as `/openapi.json` outside production and snapshotted in tests.
- **Secure defaults**
  - Fastify `bodyLimit` 4 KB on the `public` profile.
  - `Content-Type: application/json` required.
  - `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`.
  - `trustProxy` off unless configured.
  - CORS deny-by-default.
  - No stack traces in responses.
- **Testable modules.** `createApp(config)` builds the app for both `main.ts` and tests. Integration tests use Fastify `inject()`, with no port and no network.

### 2.3 Request flow (waitlist register, M5)

```
browser (marketing, <root>)
  └─ fetch POST https://api.<root>/v1/waitlist   (JSON, no credentials)
       ├─ CORS: exact origin allow-list (preflight)
       ├─ OriginGuard: Origin ∈ allow-list (403 otherwise)
       ├─ ZodBody(WaitlistRegisterRequestSchema) → 400 {error:{code:'VALIDATION', issues}}
       ▼
  WaitlistController.register(body, clientIp)          apps/api (thin)
       ▼
  WAITLIST_SERVICE.register(...)                        @go-ship/services/waitlist (framework-free)
       ├─ captcha.verify  (TurnstileAdapter, apps/api)
       ├─ rate limit       repo.rateHit(hmac(ip), hmac(email))   → wl_rate_hit
       ├─ core: normalizeEmail, decideRegistration, registrationConsent   (@go-ship/core/waitlist)
       ├─ repo.register / repo.issueToken(hash)                  → wl_register, wl_issue_token
       └─ email.send(verify link)  (EmailAdapter: log | sandbox | live)
       ▼
  202 { ok: true }   (registrationResponse: identical for every outcome)
```

---

## 3. `apps/api` folder structure (Proposed)

Milestones mark when each file appears. Tests sit next to the code: `*.test.ts` for unit tests, `*.int.test.ts` for in-process HTTP tests.

```
apps/api/
├── package.json                 M3B  @go-ship/api; scripts dev (tsx watch), build, start, typecheck
├── tsconfig.json                M3B  extends packages/config base + experimentalDecorators
├── build.mjs                    M3B  esbuild bundle per profile; @go-ship/* bundled, node_modules external
├── .env.example                 M3B  documented variables, no secrets
└── src/
    ├── main.ts                  M3B  load config → createApp → listen; graceful shutdown hooks
    ├── app.factory.ts           M3B  createApp(config): Fastify adapter, versioning, filters, logger,
    │                                 CORS, security headers, OpenAPI; shared by main and tests
    ├── profiles/
    │   ├── public.module.ts     M3B  ConfigModule + HealthModule;  M5 adds WaitlistModule
    │   └── app.module.ts        P1   product modules (Track B); never loaded by the public profile
    ├── config/
    │   ├── env.schema.ts        M3B  Zod: base vars + per-profile vars (§6.3)
    │   ├── load-config.ts       M3B  parse once, frozen object, readable error list, exit on failure
    │   └── config.module.ts     M3B  global provider API_CONFIG
    ├── common/
    │   ├── di/tokens.ts         M3B  Symbol tokens (API_CONFIG, CLOCK, …)
    │   ├── http/
    │   │   ├── zod.pipe.ts      M3B  Zod → typed value or VALIDATION issues
    │   │   ├── zod-body.ts      M3B  @ZodBody(schema): pipe + OpenAPI request body in one decorator
    │   │   ├── error-body.ts    M3B  { error: { code, message, issues? } }
    │   │   ├── domain-status.ts M3B  DomainError code → status (same table as apps/web)
    │   │   └── exception.filter.ts M3B  DomainError | HttpException | unknown → error body
    │   ├── logging/
    │   │   ├── logger-options.ts M3B  pino level, redact paths, serializers (no IP, no query)
    │   │   └── nest-logger.ts   M3B  LoggerService over the Fastify pino instance
    │   ├── security/
    │   │   ├── headers.ts       M3B  onSend hook: no-store, nosniff, referrer policy
    │   │   ├── cors.ts          M3B  exact-origin allow-list from config (empty = deny all)
    │   │   ├── origin.guard.ts  M5   Origin must match the allow-list (except token-authorised RFC 8058)
    │   │   └── client-ip.ts     M5   client IP from the configured trusted header only
    │   └── openapi/
    │       ├── zod-schema.ts    M3B  z.toJSONSchema → OpenAPI schema object
    │       └── openapi.ts       M3B  document builder; /openapi.json when OPENAPI_ENABLED
    └── modules/
        ├── health/              M3B  health.controller.ts (GET /health, version-neutral), health.module.ts
        ├── waitlist/            M5
        │   ├── waitlist.module.ts
        │   ├── waitlist.providers.ts   composition root: db/waitlist repo + adapters → createWaitlistService
        │   ├── controllers/{register,verify,preferences,unsubscribe,deletion}.controller.ts
        │   └── adapters/{turnstile,email-sender,token-crypto,hmac,system-clock}.ts
        ├── auth/                P5   Better Auth handler + session guard (Track B)
        └── projects/ …          P2+  product modules, one per route family (§7)
```

Also added in M3B outside the app:

- `scripts/check-api-bundle.mjs`: fails if the `public` bundle contains `@anthropic-ai`, `node:sqlite`, `DatabaseSync`, `GO_SHIP_`, `@go-ship/content` or `@go-ship/ingest` code markers. It also fails on a planted string (tested).
- `eslint.config.mjs` gains the `apps/api` blocks (§4.2).
- `vitest.config.ts` gains an `api` project.

### 3.4 Decorators and the build (M3B spike, first task)

Nest's type-based constructor injection reads `design:paramtypes`, which needs `emitDecoratorMetadata`. esbuild, tsx and vitest's default transform don't emit it.

**Proposed path (no new compiler)**

- `experimentalDecorators: true`, **no** `emitDecoratorMetadata`.
- Every injected parameter uses `@Inject(...)` explicitly.
- Build with esbuild (`build.mjs`, bundling `@go-ship/*` because packages ship TS source); dev with `tsx watch`; tests with plain vitest.
- **The convention enforces itself:** a missing `@Inject` fails the module tests, because no metadata exists to fall back on.

**Fallback if the spike fails** (for example `@nestjs/swagger` or Fastify integration needing metadata)

- Use `@swc/core`: the build via a small SWC step, and vitest via `unplugin-swc`.
- Record the evidence and the choice in an ADR-005 addendum before continuing.

**Spike acceptance:** a module with a class provider and a token provider resolves under vitest; the bundled `dist/public.js` boots and answers `GET /health`; the OpenAPI document contains `/health`.

---

## 4. Package dependency diagram

```
                      @go-ship/schemas  (zod only)
                     ▲        ▲        ▲          ▲
                     │        │        │          │
        @go-ship/core│   @go-ship/core/waitlist   │   (pure; waitlist subpath imports schemas only)
                     ▲        ▲                   │
                     │        │                   │
      @go-ship/db ───┤   @go-ship/db/waitlist ────┤   (SQLite repos │ Postgres functions, M4)
      @go-ship/ai    │        ▲                   │
      @go-ship/content        │                   │
                     ▲        │                   │
      @go-ship/services   @go-ship/services/waitlist (M5; self-contained like core/waitlist)
          ▲    ▲                    ▲
          │    │                    │
  apps/web │  apps/api (app profile, P1+)     apps/api (public profile: health, waitlist)
  apps/mcp-server                                    ▲
                                                     │ HTTPS (CORS, JSON)
                                             apps/marketing (browser) ── imports @go-ship/schemas only
```

### 4.1 Rules

- `packages/**` never imports `@nestjs/*`, `fastify` or anything under `apps/**`.
- `apps/api/src/modules/waitlist/**` may import `@go-ship/schemas`, `@go-ship/core/waitlist` and `@go-ship/services/waitlist`.
  - Only `waitlist.providers.ts` may import `@go-ship/db/waitlist` (the composition root).
  - It never imports `@go-ship/services` (root), `@go-ship/ai`, `@go-ship/content`, `@go-ship/ingest` or `node:sqlite`.
- `apps/api/src/{common,config,profiles/public.module.ts,modules/health}` import no `@go-ship/*` package except `@go-ship/schemas`.
- `apps/api/src/modules/{auth,projects,…}` (product, later) follow the `apps/web/src/app/api` rule: `@go-ship/services` and `@go-ship/schemas` only.
- `apps/marketing` keeps its current rule (`@go-ship/schemas` only). The planned exception for `@go-ship/services/waitlist` is dropped.

### 4.2 Enforcement

- ESLint blocks per folder above.
- `apps/api/src/boundaries.test.ts` (ESLint API on in-memory fixtures, the same pattern as `apps/marketing/src/boundaries.test.ts`).
- A source scan proving no `@nestjs/*`, `fastify` or `reflect-metadata` under `packages/**`.
- `scripts/check-api-bundle.mjs` on the built `public` bundle.

---

## 5. Marketing → API integration (Proposed, M5)

### 5.1 Chosen model: direct cross-origin calls

`apps/marketing` (Vercel, `<root>`) calls `https://api.<root>/v1/waitlist/*` from the browser.

**Why not a same-origin proxy:** a Vercel rewrite to an external API makes the API see the proxy's address. Vercel can't attach a secret header to such a rewrite, so the API couldn't trust the forwarded client IP, and per-IP rate limiting (§11.2 of the marketing plan) would break. The public API sends no cookies, so cross-origin costs one preflight and some config, not security.

### 5.2 Controls

| Concern           | Control                                                                                                                                                                                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| CORS              | Exact-origin allow-list from `CORS_ORIGINS` (production: the marketing origin only). Methods `POST`; headers `content-type`; `credentials: false`; `maxAge` 600 s. Empty list = deny all.                                                                                                              |
| Origin validation | `OriginGuard` on every state-changing route: `Origin` must be in the allow-list, else 403. Exception: the RFC 8058 one-click `POST /v1/waitlist/unsubscribe/one-click?t=…`, authorised by its token.                                                                                                   |
| CSRF              | No cookies or ambient credentials exist on the public API, so classic CSRF has nothing to ride on. JSON-only bodies force a preflight; the Origin check and Turnstile cover the rest.                                                                                                                  |
| Trusted proxy     | `CLIENT_IP_HEADER` names the single header set by the API host's edge (for example `fly-client-ip`). Unset = use the socket address. In production the config schema requires it. `X-Forwarded-For` is never trusted blindly.                                                                          |
| Rate limiting     | Postgres `rate_buckets` through `wl_rate_hit` (M4), keyed by HMAC(pepper, ip) and HMAC(pepper, email). A rejected request still answers `202 { ok: true }`. No Redis.                                                                                                                                  |
| CAPTCHA           | Turnstile `captchaToken` in the body; verified server-side (`TURNSTILE_SECRET_KEY`); timeout or error = fail closed (202, no side effect). The site key is the only public value.                                                                                                                      |
| Anti-enumeration  | `registrationResponse` / `verificationResponse` / `deletionRequestResponse` from `@go-ship/core/waitlist`. Status, headers and body are byte-identical across outcomes (in-process HTTP test). The same DB work runs on every path (M4).                                                               |
| Email tokens      | 32 random bytes (`node:crypto`) in `token-crypto.ts`; only SHA-256 reaches the DB. Links point to marketing pages (`<root>/verify?t=…`), which do nothing on GET and POST to the API.                                                                                                                  |
| Consent           | `NOTICE_VERSION` from config; events from `registrationConsent` / `changeMarketingConsent` written by the repository.                                                                                                                                                                                  |
| Deletion          | `POST /v1/waitlist/deletion` (email + captcha) → delete link; `POST /v1/waitlist/deletion/confirm` (token) → `wl_confirm_delete` (hard delete + suppression).                                                                                                                                          |
| Preview isolation | Marketing previews call the **staging** API (own Neon branch, Turnstile test keys, `EMAIL_MODE=sandbox`). Staging `CORS_ORIGINS` may include a preview-origin pattern; production never does.                                                                                                          |
| Secrets           | The marketing host holds only `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_WAITLIST_ENABLED` and the site/brand vars. Every secret lives on the API host. The marketing bundle check adds `WAITLIST_DATABASE_URL`, `HMAC_PEPPER` and `TURNSTILE_SECRET` as forbidden strings. |

### 5.3 Endpoints (M5; same behaviour as marketing plan §6.2, new paths)

| Endpoint                                     | Body schema                                | Response           |
| -------------------------------------------- | ------------------------------------------ | ------------------ |
| `POST /v1/waitlist`                          | `WaitlistRegisterRequestSchema`            | `202 { ok: true }` |
| `POST /v1/waitlist/verify`                   | `WaitlistVerifyRequestSchema`              | `200 { state }`    |
| `POST /v1/waitlist/preferences`              | `WaitlistPreferencesRequestSchema`         | `204`              |
| `POST /v1/waitlist/unsubscribe`              | `WaitlistUnsubscribeRequestSchema`         | `204`              |
| `POST /v1/waitlist/unsubscribe/one-click?t=` | `WaitlistOneClickUnsubscribeSchema` (form) | `204`              |
| `POST /v1/waitlist/deletion`                 | `WaitlistDeletionRequestSchema`            | `202 { ok: true }` |
| `POST /v1/waitlist/deletion/confirm`         | `WaitlistDeletionConfirmSchema`            | `204`              |

`WAITLIST_ENABLED=false` on the API makes every endpoint answer as above with no side effects. The marketing form's own flag hides the form.

---

## 6. Deployment and database isolation (Proposed)

### 6.1 Topology

```
<root>              Vercel  apps/marketing (static)              no secrets
api.<root>          API host, profile=public  (apps/api)  ──►  Waitlist Postgres (prod), role gs_wl_app
staging-api.<root>  API host, profile=public                ──►  Waitlist Postgres (staging branch)
app.<root>          (Target, later) apps/web ── rewrites /api/v1/* (per migrated route) ──► apps/api profile=app ──► Product Postgres
                    (separate database, separate credentials; never reachable from the public profile)
```

- **API host (new owner decision D-13):** a long-running Node ≥22.5 container host. **Recommendation:** the same provider as the app host (D-7, Fly.io or Railway), in the region of the waitlist database. One small instance is enough for the waitlist.
- **Independent deploys:** marketing (Vercel), `api` public, and later the app pair. An API deploy never redeploys the marketing site, and the reverse holds too.

### 6.2 Isolation

| Deployment        | Gets                                                                                                                                                                                       | Never gets                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| marketing         | public site config                                                                                                                                                                         | any secret                                                                                    |
| api `public`      | `WAITLIST_DATABASE_URL` (role `gs_wl_app`: EXECUTE on the waitlist functions only), `HMAC_PEPPER`, `TURNSTILE_SECRET_KEY`, `EMAIL_*`, `NOTICE_VERSION`, `CORS_ORIGINS`, `CLIENT_IP_HEADER` | `GO_SHIP_DB_PATH`, `ANTHROPIC_API_KEY`, `WAITLIST_ADMIN_DATABASE_URL`, any product credential |
| api `app` (later) | `GO_SHIP_*`, AI keys, auth secrets; for M7 only `WAITLIST_INVITE_DATABASE_URL` (`gs_wl_invite`)                                                                                            | `gs_wl_app`, `gs_wl_admin`                                                                    |
| operator laptop   | `WAITLIST_ADMIN_DATABASE_URL` for the CLI                                                                                                                                                  | —                                                                                             |

**How the profile boundary is enforced:**

- **Config:** `env.schema.ts` rejects unknown profile values. The `public` schema doesn't read product variables.
- **Bundle:** `build.mjs` builds `dist/public.js` from `profiles/public.module.ts`, so product modules aren't in that bundle at all, and `check-api-bundle.mjs` proves it.
- **Lint:** the boundary rules in §4.2.

### 6.3 Configuration (M3B base; M5 adds the waitlist variables)

| Variable                                                                         | Profiles | Notes                                                                        |
| -------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------- |
| `API_PROFILE`                                                                    | all      | `public` (only value in M3B)                                                 |
| `NODE_ENV`                                                                       | all      | `production` enables the strict checks below                                 |
| `PORT`, `HOST`                                                                   | all      | defaults 3100, `0.0.0.0`                                                     |
| `LOG_LEVEL`                                                                      | all      | default `info`                                                               |
| `CORS_ORIGINS`                                                                   | all      | comma-separated exact origins; required non-empty in production for `public` |
| `CLIENT_IP_HEADER`                                                               | all      | required in production                                                       |
| `OPENAPI_ENABLED`                                                                | all      | default `true` outside production, `false` in production                     |
| `WAITLIST_*`, `HMAC_PEPPER`, `TURNSTILE_SECRET_KEY`, `EMAIL_*`, `NOTICE_VERSION` | public   | M5                                                                           |

### 6.4 Rollback

| Layer                  | Rollback                                                                                 |
| ---------------------- | ---------------------------------------------------------------------------------------- |
| API code               | Host rollback to the previous image/release                                              |
| Waitlist feature       | `WAITLIST_ENABLED=false` (API) and `NEXT_PUBLIC_WAITLIST_ENABLED=false` (marketing)      |
| Data                   | Point-in-time restore (marketing plan §7.5)                                              |
| Migrated product route | Remove its rewrite in `apps/web/next.config.ts`; the Next route handler is kept until P6 |

---

## 7. Product API migration strategy (Proposed; nothing moves during M3B–M6)

### 7.1 Route inventory (`apps/web/src/app/api`, 31 handlers)

| Group             | Routes                                                                                                                                                                                                                                              | Next-specific needs                                    | Move as-is?                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------- |
| Health            | `health`                                                                                                                                                                                                                                            | none                                                   | Yes                                                                   |
| JSON CRUD         | `projects`, `projects/[id]`, `blueprint`, `product-blueprint`, `design`, `phases`, `progress`, `tech-stack`, `messages`, `messages/[messageId]`, `grill/answers/[answerId]`, `backend`, `backend/stack`, `backend-checks`, `build-checks`, `prompt` | session cookie only                                    | Yes; same service calls                                               |
| LLM, long-running | `analyze`, `refine`, `grill`, `grill/answers`, `follow-ups`, `tech`, `tech/[action]` (`maxDuration = 120`)                                                                                                                                          | 120 s request time; `AI_HOST_REQUIRED` (501) semantics | Yes, after the host and Fastify timeouts are set to ≥ 120 s           |
| File downloads    | `prompt/download`, `backend/download`, `export`                                                                                                                                                                                                     | `handleFile` headers                                   | Yes; port `handleFile` to a Fastify reply helper                      |
| Upload            | `attachments`, `projects/[id]/attachments/[attachmentId]`                                                                                                                                                                                           | `req.formData()` (multipart)                           | Needs `@fastify/multipart` (a demonstrated requirement at that point) |
| Auth              | `auth/signin`, `auth/signout`                                                                                                                                                                                                                       | `cookies()` set/delete                                 | **Last**; replaced by Better Auth (B2.1) in the API                   |

### 7.2 Mechanics (strangler pattern)

1. **P1:** the `app` profile with `ServicesProvider` (one `createServiceContext`) and a `SessionGuard` that reads `gs_session` through `userForSession`. That's the same behaviour as `apps/web/src/server/session.ts`.
2. **P2–P4**, one route family per PR:
   - Add the Nest controller.
   - Port the route's tests to `*.int.test.ts`.
   - Add one rewrite in `apps/web/next.config.ts` (`/api/projects/:id/design` → `${API_INTERNAL_URL}/v1/projects/:id/design`).
   - The browser still calls the same origin, so the host-only cookie and the `apps/web` API client stay unchanged.
3. **P5:** auth moves to the API with Better Auth (Track B). `apps/web/src/app/layout.tsx`'s `currentUser()` calls the API instead of services.
4. **P6:** delete the migrated Next handlers and `apps/web/src/server/*` once every route has run on the API for one release.

### 7.3 Constraints

- **Database.** The product API migration is sequenced with the future product-database track (SQLite → PostgreSQL), which is planned separately. Until then nothing product-related moves. If any route moved before that track, `apps/web` and `api app` would share the SQLite file on one host; avoiding that is a reason to sequence the database track first.
- **Compiler and AI** run in-process in the API exactly as they do in Next today (same service calls). They aren't rewritten, and the generation work isn't moved to queues; revisit only with a measured need.
- **MCP:** unchanged. Remote mode (B5.4) targets `/v1/build-checks` on the API once that route has moved.
- **Rollback:** per route, remove the rewrite.

---

## 8. Revised implementation phases

| Phase     | Content                                                                                                                                                                                               | Status                                                                |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| M0        | Architecture docs                                                                                                                                                                                     | **Done** (#35)                                                        |
| M1        | Marketing foundation                                                                                                                                                                                  | **Done** (#38)                                                        |
| M2a / M2b | Landing page (static, interactive)                                                                                                                                                                    | **Done** (#41, #42)                                                   |
| M3        | Waitlist schemas + pure rules                                                                                                                                                                         | **In review** (#43); unchanged by ADR-005                             |
| **M3B**   | NestJS foundation (§11)                                                                                                                                                                               | **New**; after this plan is approved                                  |
| M4        | Waitlist Postgres: migrations, roles, definer functions, repository (`packages/db/src/waitlist`), migrate script, db tests                                                                            | Unchanged                                                             |
| M5        | `packages/services/src/waitlist` (ports, framework-free); `apps/api` waitlist module (controllers, adapters, guards); marketing form + verify / manage / unsubscribe pages calling the API; admin CLI | Changed: HTTP moves from `apps/marketing` to `apps/api`               |
| M6        | API + marketing deployment, staging, security review, legal pages, monitoring, Playwright/axe, launch checklist                                                                                       | Changed: adds the API host                                            |
| M7        | Invite bridge (`gs_wl_invite`, claim/complete) in the API `app` profile + `apps/web` redemption page                                                                                                  | Changed: server side in `apps/api`                                    |
| P1–P6     | Product API migration (§7)                                                                                                                                                                            | **Deferred**; after launch, sequenced with the product-database track |
| PDB       | Product SQLite → PostgreSQL (separate database and credentials)                                                                                                                                       | **Deferred**; its own future track, not designed here                 |

**Dependencies**

```
M3 ─► M4 ─┐
M3B ──────┼─► M5 ─► M6 ─► LAUNCH
M2 ───────┘
```

- M3B ∥ M4: no shared files.
- P1 follows B1 spikes.

---

## 9. Required changes to existing plans and ADRs (made in this PR)

| Document                                        | Change                                                                                                                                                                                                                                               |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/adr/005-nestjs-api.md`                    | New                                                                                                                                                                                                                                                  |
| `docs/adr/004-saas-launch-architecture.md`      | Status line amended; decision 2 marked superseded by ADR-005                                                                                                                                                                                         |
| `docs/plans/marketing-app-architecture.md`      | Banner; §1 stack and waitlist bullets; §3 tree notes (`app/api/waitlist`, `server/` move to `apps/api`); §4 rows; §6 superseded-by note with the new endpoint paths; §8.2 env split; §12–§14 M3B and M5/M6/M7 rows; §15 D-M9; §16 non-goal corrected |
| `docs/plans/go-ship-saas-launch-master-plan.md` | Banner; target-architecture note; A2.3 modules and endpoints; PR sequence note                                                                                                                                                                       |
| This file                                       | New: the API architecture, migration plan, M3B scope                                                                                                                                                                                                 |

M3's code (PR #43) needs no change. Its marketing-plan §7.4a addition doesn't overlap these edits.

---

## 10. Testing and local verification (Proposed)

| Level                                                       | Where                                                                                                           | Run by                                            |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Unit (pipes, filter, config, logger redaction, CORS policy) | `apps/api/src/**/*.test.ts`                                                                                     | `pnpm test` (new vitest project `api`)            |
| In-process HTTP (Fastify `inject`, no port)                 | `*.int.test.ts`                                                                                                 | `pnpm test`                                       |
| Boundaries (ESLint fixtures, package scan)                  | `apps/api/src/boundaries.test.ts`                                                                               | `pnpm test`                                       |
| OpenAPI snapshot                                            | `common/openapi/openapi.int.test.ts`                                                                            | `pnpm test`                                       |
| Types                                                       | `apps/api` `typecheck` script                                                                                   | `pnpm typecheck` (`pnpm -r`)                      |
| Lint                                                        | `eslint .` with the new blocks                                                                                  | `pnpm lint`                                       |
| Build + bundle check + boot smoke                           | `pnpm --filter @go-ship/api build && node scripts/check-api-bundle.mjs && node apps/api/dist/public.js --smoke` | Individual local check (like the marketing build) |
| Waitlist DB (M4)                                            | `packages/db/src/waitlist/*.db.test.ts`                                                                         | existing `postgres` job pattern (`.db.test.ts`)   |

**Gate rules**

- `pnpm ci:local --full` runs `pnpm typecheck`, `pnpm lint` and `pnpm test`, so `apps/api` is included with **no change to `ci.yml`, the runner, worker caps or timeouts**.
- The merge gate is the verification `pnpm ci:local --plan` selects (`docs/local-testing.md`, "Scoped verification"). A PR that changes only `apps/api/**` (and `scripts/check-api-bundle.mjs`) is the scoped `api` run: typecheck, the vitest `api` project, `build`, `smoke` and the bundle check. For that, `apps/api/package.json` provides `typecheck`, `build` and `smoke` scripts (`smoke` boots the built `dist/public.js` and expects `GET /health` to answer); a missing one is BLOCKED. PRs that also change shared files (`vitest.config.ts`, the lockfile root, `eslint.config.mjs`) get the checks those need, up to `--full`.
- Putting the API build into `ci.yml`'s `check` job (and therefore into `ci:local`) is a separate CI PR that needs the owner's approval, as the marketing build already is.
- No test is weakened, and the existing `repo`/`marketing` projects are untouched.

---

## 11. M3B — NestJS backend foundation: exact scope and acceptance

### 11.1 In scope

**`apps/api` scaffold**

- `package.json`, `tsconfig.json`, `build.mjs`, `.env.example`.
- `main.ts`, `app.factory.ts`, `profiles/public.module.ts`.

**Configuration module:** `config/*` (Zod env schema, load once, fail fast, frozen, a typed `API_CONFIG` token).

**Health:** `GET /health` → `200 { status: 'ok' }`, version-neutral. No dependencies are checked; a readiness endpoint comes with M4/M5.

**Versioning:** URI, default `1`. A test fixture controller proves `/v1/...` routing and that an unversioned route is 404.

**Validation strategy:** `ZodPipe` and `@ZodBody`, unit-tested with a fixture schema, including the stable error codes from `@go-ship/schemas`.

**Error handling:** an exception filter for `DomainError`, `HttpException`, Fastify body or parse errors, and unknown errors (generic 500 with the request id, no stack).

**Logging:** pino through Fastify, a Nest logger bridge, redaction and request ids. A test captures log lines and proves secrets, emails and query strings are absent.

**DI conventions:** `common/di/tokens.ts` and explicit `@Inject`. A module test proves resolution without decorator metadata (or the §3.4 fallback, recorded in an ADR addendum).

**OpenAPI:** `z.toJSONSchema`-based schemas; `/openapi.json` when enabled; a snapshot test.

**Security defaults**

- Body limit; JSON-only.
- `no-store`, `nosniff`, `no-referrer`.
- CORS from config (deny when empty).
- `trustProxy` off; `x-powered-by` absent.

**Package isolation**

- ESLint blocks for `apps/api/**` and `packages/**` (no `@nestjs/*`, `fastify`, `reflect-metadata`).
- `apps/api/src/boundaries.test.ts`.
- `scripts/check-api-bundle.mjs`, with a planted-string test.

**Test infrastructure:** the `api` vitest project in `vitest.config.ts`; the `createApp` test helper with Fastify `inject`.

**Local build:** `pnpm --filter @go-ship/api build` produces `dist/public.js`, which boots and answers `/health`.

**Lockfile:** new dependencies, all pinned.

- Runtime: `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-fastify`, `@nestjs/swagger`, `reflect-metadata`, `rxjs`, `@go-ship/schemas`.
- Dev: `esbuild`.
- `@swc/core` and `unplugin-swc` only if the fallback is taken.

### 11.2 Out of scope

- Waitlist controllers, services, adapters, DB access or migrations.
- Any change to `apps/web`, `apps/marketing`, `apps/mcp-server`, `packages/core|services|db|ai|content|ingest` source.
- `.github/workflows/*`, `scripts/ci-local/*`, worker or timeout settings.
- Deployment, Dockerfile, hosting config.
- Product routes and auth.
- Redis, queues, ORMs.

### 11.3 Acceptance criteria

**Required checks (all local, sequential):**

- `pnpm install --frozen-lockfile`
- `pnpm typecheck`
- `pnpm lint` (0 errors)
- `npx prettier --check` on the new files
- `pnpm test` (all projects, `api` included)
- the API build, bundle check and boot smoke
- `pnpm ci:local --full` once on the final clean commit

**Behaviour proven by tests:**

- `GET /health` → 200 with `cache-control: no-store`, `x-content-type-options: nosniff` and an `x-request-id`.
- Unknown route → 404 error body, no stack.
- `/v1` fixture route works.
- An oversized body → 413; non-JSON → 415.
- A `DomainError('NOT_FOUND')` → 404 `{ error: { code: 'NOT_FOUND' } }`; a thrown `Error` → 500 generic.
- Invalid fixture body → 400 with `issues[].code` from the schema.
- A CORS preflight from an allowed origin passes; from any other origin it gets no `access-control-allow-origin`.
- Bad env (missing `CORS_ORIGINS` or `CLIENT_IP_HEADER` in production, an unknown profile) → the process refuses to start with a readable list.
- Log capture shows no `authorization`, `cookie`, `token`, `email` or query values.
- OpenAPI snapshot contains `/health`; `/openapi.json` is 404 when disabled.

**Boundaries:**

- `apps/api` boundary fixtures reject `@go-ship/services`, `@go-ship/db`, `@go-ship/ai`, `@go-ship/content`, `@go-ship/ingest`, `node:sqlite` and `@anthropic-ai/sdk` in `common`/`config`/`health`.
- A `packages/**` fixture rejects `@nestjs/common`.
- The bundle check passes on `dist/public.js` and fails on a planted `node:sqlite`.

**Diff limits:**

- The diff touches only `apps/api/**`, `scripts/check-api-bundle.mjs`, `eslint.config.mjs`, `vitest.config.ts`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` (if needed) and docs.
- The PR states that all verification ran locally, not through GitHub Actions.

**Risk:** low. It's additive, nothing is deployed, and no existing behaviour changes. **Rollback:** revert.

---

## 12. Risks and mitigation

| Risk                                                                            | Impact                              | Mitigation                                                                                |
| ------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------- |
| Nest DI without decorator metadata misbehaves (swagger, Fastify plugins)        | M3B delay                           | §3.4 spike first; SWC fallback is a known, documented path                                |
| Bundling TS-source workspace packages pulls product code into the public bundle | Leak of capability or secrets names | Profile entry points + `check-api-bundle.mjs` + lint boundaries                           |
| Cross-origin calls blocked by misconfigured CORS                                | Form fails                          | Staging mirrors production; Playwright flow test against staging (M6)                     |
| Client IP spoofing defeats rate limits                                          | Abuse                               | Single trusted header from config, required in production; Turnstile; per-email buckets   |
| Enumeration through status/header/timing differences                            | Privacy                             | Core response mapping + byte-compare HTTP tests + same DB work per path (M4)              |
| An additional host to operate                                                   | Ops cost                            | Same provider as the app host; one small instance; health check; host rollback            |
| Product persistence keeps growing on SQLite                                     | Harder migration later              | Rule: no new production persistence on SQLite; the product-database track comes before P2 |
| Framework sprawl (Nest-specific code creeping into packages)                    | Lock-in                             | ESLint ban + package scan test                                                            |
| Dependency surface grows                                                        | Supply chain                        | Pinned versions; only the listed packages; no ORM/queue/Redis without a recorded need     |
| Plans drift from code                                                           | Confusion                           | This PR updates every affected plan; each later PR updates the status column in §8        |

---

## 13. GO / NO-GO

- **GO** for this documentation PR (ADR-005, this plan, the plan and ADR edits).
- **GO** for M3B once the owner approves §11, starting with the §3.4 spike, and for M4 in parallel.
- **NO-GO** for any product API migration (P1+), the product SQLite → PostgreSQL migration, product auth, organisations, billing or background jobs during the marketing track (M3–M6).
- **Owner decisions needed before M6:**
  - D-13, the API host (recommendation: the same provider as D-7);
  - the staging API's domain.
