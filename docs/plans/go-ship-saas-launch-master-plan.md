# Go Ship — SaaS Launch Master Plan

- **Status:** Proposed, 2026-12-13
- **Baseline:** `main` @ `2d4aa8b` (PR #24)
- **Architecture record:** `docs/adr/004-saas-launch-architecture.md`, amended by `docs/adr/005-nestjs-api.md` (2026-12-14): the backend is a NestJS app, `apps/api` (`docs/plans/api-architecture.md`). Waitlist endpoints run there; product routes migrate later, route by route. **Database (ADR-005):** PostgreSQL is the target production database for the whole platform; marketing and product use separate databases with independent credentials. Product SQLite is transitional and stays operational until a separate future product-database track; no new production persistence is designed around it. Decision D-4 and the exclusion "A Postgres migration of the app database" below are amended accordingly.
- **Engine roadmap:** `docs/audits/2026-12-fix-plan.md`, `2026-12-c3-plan.md` and the C3-D plan on PR #18. This plan sequences those documents; it doesn't replace them.

---

## 1. Executive recommendation

Run **three tracks in parallel**. They merge at only two points.

| Track                         | Goal                                                              | First release                                                           |
| ----------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **A: Marketing and waitlist** | Public site and a verified waitlist, fully isolated from the app  | **Public waitlist**, about 3–4 weeks of PRs after the Phase 0 decisions |
| **B: Production platform**    | Make `apps/web` safe, persistent and affordable for invited users | **Private beta**, after the beta gate (§9)                              |
| **C: Backend engine**         | Continue C3-D2 → C3-F → C4 → C5 unchanged                         | Each checkpoint on its own                                              |

### Architecture

- Two apps in this monorepo: `apps/marketing` (new, static-first) on `<root>`, and `apps/web` on `app.<root>`.
- The waitlist gets its own small Postgres database.
- The app stays on SQLite for the beta, on one persistent host with continuous backup.
- Better Auth with verified email and invite-only sign-up.
- Attachments go to object storage.
- A single choke point for AI budgets.

### Merge points

1. **Invite handoff:** waitlist invites (A2.4) feed app sign-up (B5.1).
2. **Real artifacts:** real product screens and artifacts from `apps/web` feed the landing page (A3.2).

### Not dependencies

- Track A does **not** depend on C3-D/E/F.
- Track C does **not** depend on Tracks A or B.

---

## 2. Verified current state (main @ 2d4aa8b)

| Area                                         | Status                                                                                                           | Evidence                                                                          |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| C0 critical containment                      | **DONE**                                                                                                         | PR #3; CI run 47504994505                                                         |
| C1 contract v2                               | **DONE**                                                                                                         | PR #6, then #7 into main                                                          |
| C2 permission grants (+ P2)                  | **DONE**                                                                                                         | PR #8, #9                                                                         |
| C3-A rule kinds / contract v4                | **DONE**                                                                                                         | PR #10                                                                            |
| C3-B database invariants                     | **DONE**                                                                                                         | PR #11                                                                            |
| C3-C1 capacity/derived triggers              | **DONE**                                                                                                         | PR #14                                                                            |
| C3-C2 preconditions                          | **DONE** (contained, released TEST ONLY)                                                                         | PR #16; `2026-12-c3c2-checkpoint.md` §7                                           |
| C3-D1 prerequisites                          | **DONE**                                                                                                         | PR #19 (0d8e043); post-merge CI 49077459094. Closure doc is still open in PR #21. |
| R-D direct-write column permissions          | **DONE**                                                                                                         | PR #23                                                                            |
| R-C direct-rpc test oracle                   | **DONE**                                                                                                         | PR #22; closure in PR #24                                                         |
| C3-D plan (governs D2/D3)                    | **PARTIAL**: approved (E1–E6), **not on main**                                                                   | Open PR #18                                                                       |
| C3-D2 release machinery                      | **NOT STARTED / not authorized**                                                                                 | c3d-plan line 3; r-d §11                                                          |
| C3-D3 first release (travel createBooking)   | **NOT STARTED**                                                                                                  | c3d-plan §2.4, §9.7                                                               |
| C3-E manifest and Build Check evidence       | **NOT STARTED**                                                                                                  | c3-plan §6                                                                        |
| C3-F assurance and closure                   | **NOT STARTED**                                                                                                  | c3-plan §6                                                                        |
| C4 capability-driven generation              | **NOT STARTED**                                                                                                  | fix-plan lines 696–748                                                            |
| C5 real-world validation                     | **NOT STARTED**. Needs Docker, the Supabase CLI and PHP 8.4, plus paid AI approval.                              | fix-plan lines 750–785                                                            |
| R-B workshop ownership checks                | **PARTIAL**: design ready, not implemented                                                                       | PR #20 (`2026-12-r-b-workshop-design.md`)                                         |
| R-A facility updates                         | **NOT STARTED** (plan only)                                                                                      | PR #20 §3                                                                         |
| Known gaps ledger                            | 12 `KNOWN GAP` lines (10 workshop, 2 facility); 8 executed case ids and 1 not executed. All fail-closed.         | `packages/core/src/backend/security/known-gaps.ts`; r-d §11                       |
| `hiddenColumnUnprobed` survivor (cost_price) | **PARTIAL**: open PR #25, needs a rebase                                                                         | PR #25                                                                            |
| Held operations released                     | **0**. 13 would be released if C3 completes. The workflow, grove and huddle contracts are blocked.               | c3-plan §3; c3d1-checkpoint line 7                                                |
| Marketing code                               | **NOT STARTED**: none exists                                                                                     | `apps/` = web, mcp-server                                                         |
| App authentication                           | **BLOCKED for exposure**: email + name, no password, no verification                                             | `packages/services/src/auth.service.ts:9-33` (unchanged since c0)                 |
| Project ownership                            | **PARTIAL**: `requireProject` exists, active for web (`actorId ≠ null`); `owner_id` nullable; no web route tests | `services/src/shared.ts:21-27`; `db/src/migrations.ts`; apps/web has 0 tests      |
| App database                                 | **PARTIAL**: local `node:sqlite`, sync API, 19 repositories                                                      | `packages/db/src/connection.ts`                                                   |
| Uploads                                      | **PARTIAL**: local folder; interface is async `save`/`read`                                                      | `packages/ingest/src/storage.ts`                                                  |
| AI cost control                              | **NOT STARTED**: no usage capture, no budgets; Opus default, `max_tokens` 16000                                  | `packages/ai/src/anthropic-client.ts`                                             |
| Deployment                                   | **NOT STARTED**: no config anywhere                                                                              | repo search                                                                       |
| CI                                           | **WORKING, slow and duplicated**. Details below.                                                                 | see below                                                                         |
| Branch protection on `main`                  | **NONE**                                                                                                         | GitHub API: "Branch not protected"                                                |

**CI details:**

- Every push and every PR runs the full workflow, so PR branches run twice. A docs-only PR (#24) took 11–18 minutes per run.
- The long pole is the `check` job's `pnpm test`: 12.7 of 14.8 minutes, because the PGlite `*.db.test.ts` files take 765 s of test time. The top file is `security-mutations.db.test.ts` at 93 s.
- The `postgres` job runs those same `.db.test.ts` files on Postgres 16 in 3.2 minutes. TypeScript takes 1.5 minutes and Laravel 2.4 minutes. (Run 49109919164.)

**Stale docs:**

- `docs/PLAN.md` (C1 "Next", "11 MCP tools", "Next step: Stage 1").
- The fix-plan header (line 5) and the c3-plan header (line 3).
- The r-c status line, and the c3d1 status line (fixed only in PR #21).

---

## 3. Target architecture

```
                         ┌──────────────── public ────────────────┐      ┌──────────── private (invite-only) ────────────┐
 visitor ─► <root>  apps/marketing (static pages + 4 route handlers)         app.<root>  apps/web (Next, Node runtime, 1 instance)
                     │ imports: schemas, core/waitlist, services/waitlist     │ Better Auth (verified email) ─ sessions, host-only cookie
                     ▼                                                       │ services ─► ai (budget gate ─► Anthropic, spend-capped key)
               Waitlist Postgres (hosted) ◄── claim_invite / complete_invite ─┤ db ─► SQLite on volume ─► Litestream ─► object storage (backup)
               role: gs_wl_app (functions only)  (EXECUTE-only role gs_wl_invite)│ ingest ─► FileStorage ─► object storage (attachments)
               role: admin (local CLI only)                                    │
                     │                                                         └─► /api/build-checks  ◄── local MCP "remote mode" (per-user token)
               Email provider (verify/invite/unsubscribe) ◄────────────────────────── same provider (OTP/magic link)

 Local only (unchanged): apps/mcp-server stdio, actorId=null, local SQLite (developers, S5/C5 runs)
 CI: changes → fast │ marketing │ engine(pglite shards, postgres, typescript, laravel) → ci-gate (required)
```

> **(ADR-005)** The diagram above predates the NestJS decision. The waitlist route handlers move from `apps/marketing` to `apps/api` (profile `public`, `api.<root>`), which is the only holder of the `gs_wl_app` credentials. The M7 invite claim and complete run in `apps/api` (profile `app`). Target diagram and isolation: `docs/plans/api-architecture.md` §4 and §6.

**Boundaries:**

- **Marketing must not import:** any `@go-ship/*` package except `@go-ship/schemas` (ADR-005), or `apps/web` (ESLint).
- **The app owns:** its users, sessions, projects, the event log and attachments.
- **The waitlist owns:** emails, consent and invites. Invites pass between the two databases only through the definer functions.
- **Cookies:** host-only on `app.<root>`. No `Domain=` attribute, so the marketing app never sees app sessions.

---

## 4. Architecture decisions

### 4.1 Decide now (expensive to reverse)

| ID                | Decision                     | Options compared                                                           | Recommendation                                                                                               | Why, for Go Ship                                                                                                                                                                                                                                 |
| ----------------- | ---------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **D-1** _(owner)_ | Product name and root domain | Keep "Go Ship" / rename / short list                                       | Short list and trademark search (classes 9 and 42) in your launch markets, decided within a week             | Domains, email reputation and waitlist consent are tied to the domain. Everything else is config.                                                                                                                                                |
| **D-2** _(owner)_ | Launch markets               | KSA only / KSA + GCC / global                                              | State them explicitly                                                                                        | Sets the legal basis (PDPL, GDPR, CAN-SPAM), the DB region and the languages                                                                                                                                                                     |
| **D-3**           | Repo and deploy shape        | One app / **two apps** / host-routed / separate repos                      | **Two apps, one monorepo** (ADR-004 §1)                                                                      | apps/web can't be deployed yet. The marketing site must not wait for it or share its auth.                                                                                                                                                       |
| **D-4**           | App database for the beta    | **Persistent SQLite + Litestream** / migrate to Postgres                   | **SQLite**                                                                                                   | The repository API is synchronous (`DatabaseSync`; 152 call sites). Postgres means an async rewrite of services for a single-instance beta. Litestream gives point-in-time restore. Re-decide when you need more than one instance.              |
| **D-5**           | App auth                     | **Better Auth** / Supabase Auth / Clerk / Auth.js                          | **Better Auth**, with a SQLite-adapter spike first                                                           | Already pinned (1.7.18) and generated by your TS stack, self-hosted, no second user store. Supabase Auth would force a Supabase Postgres you don't otherwise use. Clerk adds per-user cost, an external user store and data-residency questions. |
| **D-6**           | Waitlist DB                  | **Hosted Postgres** (Neon / Supabase DB-only) / app SQLite / waitlist SaaS | **Hosted Postgres**; Neon or Supabase are equally fine _(owner: pick one)_                                   | Reachable from serverless marketing, isolated from app data, owns consent records. The repo already tests on Postgres 16.                                                                                                                        |
| **D-7** _(owner)_ | App host                     | Fly.io / Railway / Render / VM + Docker                                    | **A host with a persistent volume, ≥120 s requests and Node ≥22.5**. Fly.io or Railway are the simplest fit. | `node:sqlite` file, long LLM routes (`maxDuration 120`), a single instance                                                                                                                                                                       |
| **D-8** _(owner)_ | Marketing host               | Vercel / Cloudflare Pages / Netlify                                        | **Vercel** (monorepo root dir, preview per PR)                                                               | Next app, zero-ops previews, free tier                                                                                                                                                                                                           |
| **D-9** _(owner)_ | Email provider               | Postmark / Resend / SES                                                    | **Postmark or Resend**: separate transactional and broadcast streams                                         | One provider for waitlist verification, invites and app OTP. Deliverability matters more than price at this volume.                                                                                                                              |
| **D-10**          | Object storage               | Cloudflare R2 / S3 / Backblaze                                             | **R2 or S3** _(owner)_                                                                                       | Holds attachments and the Litestream replica. `FileStorage` is already a two-method async interface.                                                                                                                                             |
| **D-11**          | Token-link pattern           | GET consumes / **GET opens page, POST consumes**                           | **POST consumes**                                                                                            | Email scanners pre-fetch links                                                                                                                                                                                                                   |
| **D-12**          | Invite handoff               | Same database / HTTP API / **definer functions + app outbox**              | **Definer functions + outbox**                                                                               | No cross-database transaction. Idempotent and recoverable. The marketing app stays static.                                                                                                                                                       |

### 4.2 Build now (waitlist, or unblocking the platform)

- A1–A4.
- CI-1 (path-aware CI).
- B1 spikes (the Better Auth + `node:sqlite` adapter, and a host trial). Spikes produce notes, not code merged into main.

### 4.3 Build before beta

B2–B6 and the beta gate (§9).

### 4.4 Defer

- Billing.
- Teams and organisations.
- SSO.
- A web admin panel (use a CLI).
- Hosted user apps and `*.app` subdomains.
- `docs.<root>`.
- Remote MCP over HTTP.
- Readable project slugs.
- Multi-region.
- A Postgres migration for the app.
- In-app product analytics beyond a fixed event allowlist.

---

## 5. Ordered master backlog

Format: **ID — title**, then priority, dependencies, track, modules, deliverable, acceptance criteria, risk, rollback and status. P0 = blocks its release; P1 = needed for the release but can trail; P2 = nice to have.

### Track A — Marketing and waitlist (target: public waitlist)

**A1.1 — Marketing app skeleton and boundaries**

- **Priority:** P0. **Depends on:** D-3. **Parallel with:** B, C.
- **Modules:**
  - new `apps/marketing/` (Next default output: static pages plus Node route handlers; **not** `output: 'export'`);
  - `eslint.config.mjs` (new boundary block);
  - `vitest.config.ts` (add `apps/marketing/**`);
  - design tokens from the landing reference design (cream/terracotta, light and dark), **not** from `apps/web`;
  - `next/font` self-hosted Newsreader, Inter and IBM Plex Sans Arabic.
- **Detailed plan:** `docs/plans/marketing-app-architecture.md` (PR-M1).
- **Deliverable:** an empty branded layout, header and footer, EN/AR `dir`-aware, brand/URLs from config.
- **Acceptance:**
  - `pnpm --filter @go-ship/marketing build` passes;
  - lint fails a fixture that imports `@go-ship/services`, `ai` or `apps/web`;
  - first-load JS under 80 KB.
- **Risk:** low. **Rollback:** revert the PR (nothing deployed).
- **Status:** NOT STARTED.

**A1.2 — Marketing deploy configuration**

- **Priority:** P0. **Depends on:** A1.1, D-8.
- **Modules:** hosting project settings (no secrets in the repo); `apps/marketing/next.config.ts` security headers and CSP.
- **Deliverable:** preview deploy per PR; production from `main` only.
- **Acceptance:** preview URL served with `X-Robots-Tag: noindex`; production only on the configured domain; CSP blocks inline scripts that aren't allowlisted.
- **Rollback:** the host's instant rollback.
- **Status:** NOT STARTED.

**A2.1 — Waitlist schemas and pure logic**

- **Priority:** P0. **Depends on:** A1.1 (none functionally).
- **Modules:** `packages/schemas/src/waitlist.schema.ts`; `packages/core/src/waitlist/*` (email normalisation, status machine `pending → verified → invited → joined | removed`, token generation and SHA-256 hash, expiry rules), exported as `@go-ship/core/waitlist`.
- **Acceptance:** unit tests for normalisation (case, whitespace, Unicode NFC; no Gmail dot-folding), every allowed and forbidden transition, token entropy (32 bytes), and constant-time compare.
- **Status:** NOT STARTED.

**A2.2 — Waitlist Postgres repository and migrations**

- **Priority:** P0. **Depends on:** A2.1, D-6.
- **Modules:** `packages/db/src/waitlist/*` (driver `postgres`, already in root devDeps; move it to `packages/db` deps).
- **Tables:** `waitlist_entries`, `waitlist_tokens`, `consent_events`, `suppressions`, `rate_buckets`. `invite_claims` is designed now and migrated in M7 (`docs/plans/marketing-app-architecture.md` §7).
- **Roles:** `gs_wl_app` (runtime: **EXECUTE on waitlist functions only, no table privileges**), `gs_wl_owner` (migrations), `gs_wl_admin` (local CLI), `gs_wl_invite` (M7: EXECUTE on `wl_claim_invite` and `wl_complete_invite` only).
- **Acceptance:** tests on CI Postgres 16:
  - `gs_wl_app` has no direct table access, and no function returns more than one entry;
  - unique `email_normalized`;
  - claim and complete are idempotent (same `claim_id` twice → same result);
  - a stale claim can be reclaimed after its TTL.
- **Risk:** medium (roles). **Rollback:** drop the separate database; no app impact.
- **Status:** NOT STARTED.

**A2.3 — Waitlist service and public endpoints**

- **Priority:** P0. **Depends on:** A2.2, D-9.
- **Modules:** `packages/services/src/waitlist/*` (`@go-ship/services/waitlist`); **(ADR-005)** `apps/api/src/modules/waitlist/*` (was `apps/marketing/src/app/api/waitlist/*`); Cloudflare Turnstile; rate limiter as a Postgres table (`rate_buckets`, keyed by an HMAC of the IP and of the email; no extra vendor).
- **Endpoints:**
  - `POST /api/waitlist` → always `202`;
  - `/verify?t=` page → `POST /api/waitlist/verify`;
  - optional `POST /api/waitlist/profile` (enums only);
  - `/unsubscribe` plus RFC 8058 one-click POST;
  - `POST /api/waitlist/delete` → email confirmation → hard delete.
- **Acceptance:**
  - same response for new, existing and removed emails (byte-compare test);
  - GET on `/verify` changes nothing (test);
  - token single-use, expired → generic page;
  - rate limit trips at the configured threshold;
  - Turnstile failure → 202 with no side effects;
  - marketing consent is a separate unticked checkbox recorded in `consent_events` with the notice version;
  - no free text stored.
- **Risk:** medium (abuse, enumeration). **Rollback:** `WAITLIST_ENABLED=false` → form shows "coming soon".
- **Status:** NOT STARTED.

**A2.4 — Admin CLI**

- **Priority:** P1 for launch (P0 for beta). **Depends on:** A2.2.
- **Modules:** `scripts/waitlist/{stats,invite,export,delete}.ts`, using the admin URL from local env only.
- **Deliverable:** counts by status and source; create an invite batch (writes `invite` tokens; **sending invites waits for B5.1**); export (CSV) for data-subject requests; delete by email.
- **Acceptance:** dry-run by default; refuses a non-admin URL; every action logged to stdout with counts.
- **Status:** NOT STARTED.

**A3.1 — Landing page sections**

- **Priority:** P0. **Depends on:** A1.1. **Parallel with:** A2.
- **Deliverable:** hero, problem, how it works (4 real artifacts), two audience tabs (founders / AI-assisted developers), technical proof, trust, FAQ, final CTA; `/how-it-works`, `/security`, `/privacy`, `/terms`.
- **Content:** in `apps/marketing/src/content/*` (data, not code).
- **Acceptance:** every claim maps to the claims table (§8). No testimonials, user counts, success rates or "secure" wording.
- **Status:** NOT STARTED.

**A3.2 — Real artifact capture**

- **Priority:** P1. **Depends on:** A3.1. Merge point with the app (local only).
- **Deliverable:** screenshots and code panels made from a local sample project: a Grill Up question, the Live Blueprint, a Phase 1 prompt, a Build Check finding, `held-routes.json`, a pgTAP isolation test, and the CI mutation-check log.
- **Acceptance:** each asset lists its source (sample name, commit). **No paid AI:** use the existing sample fixtures and recorded outputs.
- **Status:** NOT STARTED.

**A3.3 — Accessibility, responsive, SEO, i18n**

- **Priority:** P0. **Depends on:** A3.1.
- **Acceptance:**
  - Lighthouse mobile ≥ 95 for performance and accessibility;
  - axe: 0 serious issues;
  - keyboard-only signup;
  - `prefers-reduced-motion` respected;
  - metadata/OG per page, `sitemap.ts`, `robots.ts`, canonical, `hreflang` en/ar;
  - `/ar` layout renders RTL correctly (Arabic copy may follow, P1).
- **Status:** NOT STARTED.

**A4.1 — Legal and privacy**

- **Priority:** P0. **Depends on:** D-2.
- **Deliverable:** privacy notice (EN and AR), terms, consent copy, retention (unverified entries deleted after 30 days), data-subject request process.
- **Acceptance:** reviewed by counsel for the D-2 markets; notice version stored with each consent.
- **Status:** NOT STARTED.

**A4.2 — Domain, DNS, deliverability**

- **Priority:** P0. **Depends on:** D-1, D-9.
- **Deliverable:** root domain plus `app.` reserved; sending subdomain with SPF, DKIM and DMARC (`p=quarantine` after warm-up); bounce and complaint webhooks.
- **Acceptance:** verification mail reaches the inbox at Gmail, Outlook and iCloud test accounts; DMARC report received.
- **Status:** NOT STARTED.

**A4.3 — Monitoring and analytics**

- **Priority:** P1. **Depends on:** A1.2.
- **Deliverable:** cookieless analytics (Plausible, Umami or Vercel Analytics), with funnel events `view → submit → verified` and the source; error monitoring with PII scrubbing on the route handlers; uptime check on `/api/waitlist` (health mode).
- **Acceptance:** no cookies set before consent; no email addresses in analytics or error events (test with a fixture).
- **Status:** NOT STARTED.

**A4.4 — Launch**

- **Priority:** P0. **Depends on:** all P0 tasks in A and the public launch gate (§8).
- **Deliverable:** production deploy, waitlist enabled, launch checklist signed off.
- **Rollback:** set the waitlist flag off, or roll the deploy back.
- **Status:** NOT STARTED.

### Track B — Production platform (target: private beta)

**B1 — Production decisions and spikes**

- **Priority:** P0. **Depends on:** D-4, D-5, D-7, D-10.
- **Deliverable:** ADR-004 accepted.
- **Spike 1:** Better Auth on SQLite inside `packages/db` (which adapter works with the `node:sqlite` constraint; cookie config for `app.<root>`).
- **Spike 2:** app on the chosen host with a volume, Litestream and a restore drill.
- **Acceptance:** the spike notes are committed to the ADR; no product code.
- **Status:** NOT STARTED.

**B2.1 — Better Auth integration**

- **Priority:** P0. **Depends on:** B1.
- **Modules:**
  - `packages/db` (auth tables, migration, adapter);
  - `packages/services/src/auth/*` (replaces `auth.service.ts` sign-in);
  - `apps/web/src/app/api/auth/[...all]/route.ts`;
  - `apps/web/src/server/session.ts`;
  - sign-in UI.
- **Deliverable:** email OTP or magic link (verified email required), sessions with a secure host-only cookie (`__Host-` prefix, `Secure`, `HttpOnly`, `SameSite=Lax`), sign-out everywhere, session rotation, recovery = a new OTP.
- **Acceptance:**
  - the prototype `signIn` is removed;
  - sign-in for an unverified email fails;
  - session fixation test;
  - cookie attributes asserted.
- **Risk:** high (identity). **Rollback:** revert the PR. Staging only until B6.
- **Status:** NOT STARTED.

**B2.2 — Invite-only registration**

- **Priority:** P0. **Depends on:** B2.1.
- **Deliverable:** sign-up allowed only for an email with a completed invite claim (B5.1), or an allowlist env for staff.
- **Acceptance:** sign-up without an invite → generic error, no user row (test).
- **Status:** NOT STARTED.

**B2.3 — Ownership hardening**

- **Priority:** P0. **Depends on:** none. **Parallel with:** B2.1.
- **Modules:**
  - `packages/db/src/migrations.ts` (backfill or claim null `owner_id` for local data, then `NOT NULL`; `project_id` indexes on child tables, per PLAN line 402);
  - `packages/services/src/shared.ts` (one guard; services reach project rows only through `requireProject`).
- **Acceptance:** a grep/lint gate lists any repository call with `projectId` outside the guard; the migration is reversible on a copy of the local DB.
- **Status:** NOT STARTED.

**B2.4 — Cross-user authorisation tests for apps/web**

- **Priority:** P0. **Depends on:** B2.1 (works on prototype auth too).
- **Modules:** new `apps/web/test/**` (add to the vitest include).
- **Deliverable:** a table-driven test over **every** `api/projects/[id]/**` route and method, run as user B on user A's project → 404 and no write.
- **Acceptance:** the test fails if a new route is added without being listed.
- **Status:** NOT STARTED.

**B3.1 — Deployable app**

- **Priority:** P0. **Depends on:** B1.
- **Modules:** `apps/web/Dockerfile` (Node 22 LTS, pinned), host config, env schema in `packages/config` (`APP_URL`, `GO_SHIP_DB_PATH` on the volume, storage, auth secret, AI key), staging and production environments.
- **Acceptance:**
  - staging deploy from `main` on manual approval;
  - health check;
  - secrets only in the host's secret store;
  - `X-Robots-Tag: noindex` everywhere.
- **Rollback:** previous image.
- **Status:** NOT STARTED.

**B3.2 — Backups and restore**

- **Priority:** P0. **Depends on:** B3.1, D-10.
- **Deliverable:** Litestream continuous replication; a restore runbook.
- **Acceptance:** a monthly restore drill into staging is documented, with the first one done before beta. RPO ≤ 1 min, RTO ≤ 1 h.
- **Status:** NOT STARTED.

**B3.3 — Object storage for attachments**

- **Priority:** P0. **Depends on:** D-10.
- **Modules:** `packages/ingest/src/storage.ts` (add an S3 adapter beside the file adapter; keep `save` and `read`).
- **Acceptance:** the existing attachment tests pass on both adapters; path-traversal guard kept; files private, served only through the authenticated route.
- **Data preservation:** production starts empty. Local dev data stays local; there's no migration of the local `go-ship.db`.
- **Status:** NOT STARTED.

**B4.1 — AI usage capture and budgets**

- **Priority:** P0. **Depends on:** none (B2.1 for per-user scope).
- **Modules:** `packages/ai/src/anthropic-client.ts` (record `usage`); new `ai_usage` table (`packages/db`); a budget gate in `packages/services` before every `ctx.ai.*` call; env `GO_SHIP_AI_DAILY_USER_TOKENS` and `GO_SHIP_AI_DAILY_GLOBAL_TOKENS`.
- **Deliverable:** per-user daily budget, global daily budget, a typed `BUDGET_EXCEEDED` error shown in the UI, and the Anthropic console spend limit set (an owner action).
- **Acceptance:** a test with a fake AI proves the call is refused once over budget, and that every `usesAi` service passes through the gate (inventory test).
- **Status:** NOT STARTED.

**B4.2 — No side effects on GET; request hygiene**

- **Priority:** P0. **Depends on:** none.
- **Modules:** `api/projects/[id]/grill` (`GET ?deeper`), `tech` (GET), `export` (GET → `ensureBuildSpec`) and their api-client callers; an Origin check on all mutations; security headers and CSP in `apps/web/next.config.ts`; `/api/health` stops revealing the model; Anthropic SDK pinned (now `"latest"` in `packages/ai/package.json`).
- **Acceptance:** a test lists every GET handler and asserts that none reaches a `usesAi` service or a write; a cross-origin POST → 403.
- **Status:** NOT STARTED.

**B4.3 — Quotas, limits, timeouts, SSRF**

- **Priority:** P0. **Depends on:** B2.1.
- **Deliverable:**
  - per-user request rate limit (in-process, since there's one instance);
  - upload quota (count and total bytes per user);
  - AI request timeout;
  - URL fetch pinned to the resolved IP, plus IPv6 ranges `64:ff9b::/96` and `2002::/16` (`packages/ingest/src/url-guard.ts`, `fetch-url.ts`).
- **Acceptance:** tests for each limit; a DNS-rebinding test with a stub resolver.
- **Status:** NOT STARTED.

**B4.4 — Data retention and deletion**

- **Priority:** P0. **Depends on:** B2.1.
- **Deliverable:**
  - event log retention (90 days; raw AI input and output redacted after N days);
  - "delete my account" cascade (projects, attachments in storage, events, sessions);
  - "export my data" (JSON).
- **Acceptance:** after deletion, no row or file remains for that user (test).
- **Status:** NOT STARTED.

**B4.5 — Observability**

- **Priority:** P1. **Depends on:** B3.1.
- **Deliverable:** error monitoring with scrubbing (no prompts, blueprints or emails), structured logs, alerts at 80% of the global AI budget, uptime alert.
- **Status:** NOT STARTED.

**B5.1 — Invite redemption and onboarding**

- **Priority:** P0. **Depends on:** A2.2, A2.4, B2.1, B2.2. **This is the merge point between tracks.**
- **Flow:**
  1. `/invite?t=` page.
  2. POST → `claim_invite(hash, claim_id)` (role `app_invite`).
  3. Outbox row in SQLite.
  4. Verified sign-in with the **same email**.
  5. User created.
  6. `complete_invite`.
  7. Outbox closed.
  8. Empty projects page with "Start with your idea".
- **Acceptance:**
  - retried steps are idempotent;
  - a forwarded invite with a different email → refused;
  - an expired or used token → generic page;
  - a reconciliation script completes stuck claims.
- **Status:** NOT STARTED.

**B5.2 — Dashboard routing**

- **Priority:** P1. **Depends on:** B2.1.
- **Deliverable:** `app.<root>/` = projects list when you have projects, otherwise the idea input; keep `/projects/[id]/*` as is (no slugs).
- **Status:** NOT STARTED.

**B5.3 — Backend generation in the hosted app**

- **Priority:** P1. **Depends on:** B4.1.
- **Deliverable:** the existing Backend step works on staging under budgets; the SQL gate (MCP-only PGlite child process) shows `not_validated` on web, as today, with honest copy.
- **Acceptance:** an E2E run with the fake AI produces a pack and ZIP on staging.
- **Status:** EXISTS (web route `api/projects/[id]/backend`). Only budget wiring and staging verification are needed.

**B5.4 — Build Check for hosted users (local MCP remote mode)**

- **Priority:** P1 _(owner: include in beta or label "coming soon")_. **Depends on:** B2.1, B4.3.
- **Why:** `check_build` and `check_backend` run only through local MCP with `actorId = null` against the local SQLite (`build-check.service.ts:88-94`, `backend-check.service.ts:33-37`). Hosted projects aren't reachable from a user's machine today.
- **Deliverable:**
  - per-user personal access tokens (hashed, revocable, scoped to Build Check);
  - `POST /api/projects/[id]/build-checks` and `backend-checks`, which accept a bounded scan snapshot (the same limits as `scan-project.ts`: 1500 files, 256 KB per file, 6 MB) or pasted test output;
  - MCP `GO_SHIP_REMOTE_URL` and `GO_SHIP_TOKEN` mode that scans locally and submits.
- **Acceptance:** a token can't reach another user's project (test); snapshot limits are enforced server-side; `.env*` never uploaded (test).
- **Status:** NOT STARTED.

**B6 — Beta readiness**

- **Priority:** P0. **Depends on:** all P0 tasks in B.
- **Deliverable:**
  - a Playwright E2E on staging with the fake AI: verified sign-up → create project → Grill Up → Blueprint → tech and design → prompt → backend pack → export (→ Build Check via B5.4 if it's included);
  - **one** manual run with the real AI on staging (paid, owner-approved).
- **Acceptance:** the beta gate (§9).
- **Status:** NOT STARTED.

### Track C — Backend engine (continue; no restart)

The housekeeping item comes first and is small.

**C0.H — Engine paperwork**

- **Priority:** P1.
- **Deliverable:** merge PR #18 (C3-D plan) and PR #21 (D1 closure); rebase and decide PR #25; refresh the status headers in PLAN.md and the fix-plan (**docs only**, one PR).
- **Acceptance:** the PLAN.md tables match the git history.

**C1 = C3-D2 — Release machinery**

- **Priority:** P0 for the engine. **Depends on:** PR #18 merged, plus the owner's authorisation (the plan says "D2 and D3 are not authorized").
- **Modules:** `core/src/backend/validate/holds.ts`, `unenforcedFor`, `hasArtifact`, grant links.
- **Deliverable:** six-state release computation; the workflow and grove contracts unblocked (their operations keep independent holds); the seven grant-link tests; the metamorphic test; mutations.
- **Acceptance:** the c3d-plan §9.6 gate (before/after matrix, nothing exposed by accident, huddle still blocked, v1–v4 compatible).
- **Status:** NOT STARTED.

**C2 = C3-D3 — First release: travel createBooking**

- **Priority:** P0. **Depends on:** C1.
- **Acceptance:** the §9.7 gate (atomic last seat, unforgeable total, direct inserts denied, concurrency, migration preflight, negative tests on all three targets); `legacy-live.db.test.ts` updated.
- **Status:** NOT STARTED.

**C3 = C3-E — Manifest and Build Check evidence**

- **Priority:** P1. **Depends on:** C2.
- **Deliverable:** `test-manifest.json` with hashes, JUnit matching, revision binding, per-rule states, the web checks card.
- **Acceptance:** an edited test → failed; a missing test → not_verified; a short count → failed; a wrong revision → failed; T-INV-1/2.
- **Note:** this improves B5.4's results, but **B5.4 does not wait for it**.

**C4 = C3-F — Assurance and closure**

- **Priority:** P1. **Depends on:** C3.
- **Acceptance:** T-INV-2; no user app is shown stronger than `reported`; EN/AR copy.

**C5 = C4 — Capability-driven generation**

- **Priority:** P1. **Depends on:** C4 (fix-plan order C3 → C4).
- **Acceptance:** T-META-1/2, T-UNFAMILIAR, T-HINTS, T-STACK-1; CI grep gate; the 6 sample stack choices unchanged or each change justified.

**C6 = C5 — Real-world validation**

- **Priority:** P1. **Depends on:** C5, plus tools (Docker, Supabase CLI, PHP 8.4, Composer) and per-build paid AI approval.
- **Optional:** run the builds through staging once B6 passes. That's useful, but not a dependency.
- **Acceptance:** fix-plan DoD 6: 0 successful permission-hole attempts, every critical rule `reported` or better, every gap logged with a regression test.

**Explicit limitation tasks (parallel; not prerequisites of C1/C2, which use other fixtures):**

| ID       | What                                                                                                                       | Priority | Status                |
| -------- | -------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------- |
| **CR-B** | Workshop ownership checks via definer helpers. Retires 6 case ids and 4 test lines (10 → 0 workshop gap lines).            | P1       | Design ready (PR #20) |
| **CR-A** | Facility update operations via an id-returning definer RPC (2 gap lines)                                                   | P1       | Plan only             |
| **CR-F** | facility INV-3 (no equipment status in the fixture), workshop INV-1 `effect-unsupported`, takeSeat `linked-row-unreadable` | P2       | Recorded (c3-plan §3) |

---

## 6. Dependency diagram

```
 Phase 0 decisions: D-1 name/domain ─┬─ D-2 markets ─ D-6/8/9 providers        D-4/5/7/10 platform choices
                                     │                                                 │
 TRACK A  A1.1 ──► A1.2 ─────────────┼──────────────────────────► A4.3                  │
            │ └──► A3.1 ─► A3.2 ─► A3.3 ───────────────────────┐                        │
            └──► A2.1 ─► A2.2 ─► A2.3 ────────────────────────►├─► A4.4 PUBLIC WAITLIST  │
                              └─► A2.4 ──────────┐   A4.1 ─────┤  (needs D-1, D-2)       │
                                                 │   A4.2 ─────┘                        │
                                                 │ ◄─── merge point 1                    │
 TRACK B  B1 ─┬─► B2.1 ─► B2.2 ──────────────────┴─► B5.1 ─┐                            ◄┘
              │     ├──► B2.4 ; B4.3 ; B4.4 ; B5.2 ; B5.4 ─┤
              │  B2.3 (no deps) ───────────────────────────┤
              │  B4.1 ─► B5.3 ; B4.2 (no deps) ────────────┤
              └─► B3.1 ─► B3.2 ; B3.3 ; B4.5 ──────────────┴─► B6 ─► PRIVATE BETA
 TRACK C  C0.H ─► C1 (D2) ─► C2 (D3) ─► C3 (E) ─► C4 (F) ─► C5 (C4) ─► C6 (C5)
          CR-B, CR-A, CR-F in parallel, merging into C4 (F) closure at the latest
 CI       CI-1 (any time; ideally before A1.1 merges) ─► CI-2 branch protection
```

### Critical paths

1. **Public waitlist:** D-1 → A4.2 (DNS and deliverability need the domain) ∥ A1.1 → A2.1 → A2.2 → A2.3 → launch gate → A4.4. D-1 is the real long pole. Code can start before it, with the brand kept in config.
2. **Private beta:** B1 → B2.1 → B2.2 → B5.1 (+ A2.4) → B6, with B3.1 → B3.2 and B4.1/B4.2/B4.3 in parallel.
3. **Reliable backend generation:** owner authorisation of D2 → C1 → C2 → C3 → C4 → C5 → C6.

### Things that are deliberately not dependencies

- Track A ↛ any C task.
- B ↛ C (B5.3 ships today's engine under budgets).
- C1/C2 ↛ CR-A/CR-B.
- B5.4 ↛ C3-E.

---

## 7. Proposed PR sequence

Each PR is small, has one deliverable and gets its own GO/NO-GO. The order within a column is the order of work; columns run in parallel.

| #   | Track A                                                                    | Track B                                                           | Track C / CI                                                                                           |
| --- | -------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 1   | **PR-A1** marketing skeleton + boundary lint + vitest glob (A1.1)          | **PR-B0** ADR-004 + this plan (docs)                              | **PR-CI1** concurrency, `push` on main only, path-aware jobs, `ci-gate`, `permissions: contents: read` |
| 2   | PR-A2 waitlist schemas + core logic (A2.1)                                 | PR-B1 spike notes (ADR addendum)                                  | PR-C0H engine paperwork (#18, #21, PLAN status)                                                        |
| 3   | PR-A3 waitlist DB repository + roles + migrations (A2.2)                   | PR-B2 ownership hardening (B2.3)                                  | PR-C1 C3-D2 (after authorisation)                                                                      |
| 4   | PR-A4 waitlist service + endpoints + Turnstile + limiter + email (A2.3)    | PR-B3 GET → POST, Origin check, headers, health, SDK pin (B4.2)   | PR-C2 C3-D3                                                                                            |
| 5   | PR-A5 landing sections + content (A3.1)                                    | PR-B4 AI usage + budgets (B4.1)                                   | PR-CR-B workshop                                                                                       |
| 6   | PR-A6 artifacts + a11y/SEO/i18n (A3.2, A3.3)                               | PR-B5 Better Auth (B2.1) + web cross-user tests (B2.4)            | PR-CR-A facility                                                                                       |
| 7   | PR-A7 admin CLI (A2.4)                                                     | PR-B6 invite-only + redemption + outbox (B2.2, B5.1)              | PR-C3 C3-E                                                                                             |
| 8   | PR-A8 deploy config, legal pages, analytics, monitoring (A1.2, A4.1, A4.3) | PR-B7 Dockerfile, staging, Litestream, object storage (B3.1–B3.3) | PR-C4 C3-F                                                                                             |
| 9   | **Launch** (A4.4, no code)                                                 | PR-B8 quotas, limits, SSRF, retention, deletion (B4.3, B4.4)      | PR-C5 C4                                                                                               |
| 10  |                                                                            | PR-B9 Build Check remote mode (B5.4) _(if included)_              | PR-C6 C5 runs (evidence PRs)                                                                           |
| 11  |                                                                            | PR-B10 dashboard, observability, E2E (B5.2, B4.5, B6)             | PR-CI2 vitest shards for PGlite                                                                        |

**(ADR-005)** Track A gains **PR-M3B** (NestJS foundation) between A2 and A4; A4's endpoints land in `apps/api`. Track B gains the product API migration P1–P6 after launch (`docs/plans/api-architecture.md` §7).

**Rules:**

- Never combine marketing, auth and database changes in one PR.
- Every PR in track B is staging-only until the beta gate.

---

## 8. Public launch gate (waitlist)

All of these must be true, with evidence linked in the launch PR.

1. A2.3 tests are green in CI: the enumeration-safe 202, GET-is-safe, single-use and expiry, rate limit, Turnstile and consent records.
2. A manual end-to-end on production: signup → verification email in the inbox (Gmail and Outlook) → confirm → unsubscribe (one-click) → deletion request removes every row.
3. No route in `apps/marketing` returns entries. The `gs_wl_app` role has no table privileges (test output attached).
4. Lint boundary: the marketing bundle contains no `@go-ship/services` root, `ai` or `ingest` code (build analysis output attached).
5. Privacy notice and terms live; counsel sign-off for the D-2 markets; notice version recorded.
6. SPF, DKIM and DMARC pass; bounce webhook configured.
7. Lighthouse mobile ≥ 95 for performance and accessibility; axe clean.
8. Every public claim appears in this claims table:

| Claim                                                                | Source                             |
| -------------------------------------------------------------------- | ---------------------------------- |
| 3 backend stacks                                                     | `core/src/backend/stacks/index.ts` |
| Works with 7 AI coding tools                                         | `content/src/tool-profiles.json`   |
| Generated backends ship with their own tests                         | CI jobs                            |
| CI breaks the security filter on purpose to prove the tests catch it | `ci.yml` mutation steps            |
| Actions it can't secure are held, not built                          | `validate/holds.ts`                |

Never claim "secure", users, success rates or testimonials. 9. Error monitoring and uptime alert active; rollback tested (flag off, previous deploy). 10. `apps/web` is **not** reachable on any public URL.

## 9. Private beta gate (authenticated app)

1. **Auth:**
   - prototype sign-in removed;
   - verified email required;
   - invite-only proven by tests (B2.1, B2.2);
   - cookie attributes asserted.
2. **Isolation:** the B2.4 cross-user suite covers every project route and is green; the ownership guard gate is green; `owner_id NOT NULL`.
3. **Cost:**
   - per-user and global budgets enforced (B4.1);
   - Anthropic console spend limit set;
   - no GET reaches AI or writes (B4.2);
   - alert at 80% of the budget.
4. **Persistence:** staging and production on a volume; Litestream replicating; **one restore drill done and recorded**; attachments in object storage.
5. **Abuse:** rate limits, upload quotas, timeouts, SSRF fixes (B4.3).
6. **Privacy:** account deletion and export work (B4.4); retention job scheduled; the privacy notice covers the app.
7. **Journey:** the B6 Playwright E2E is green on staging, plus one owner-approved real-AI run recorded.
8. **Honesty:** Build Check described as local-MCP or remote-mode exactly as built (B5.4 included or labelled "coming soon"); backend output labelled with the C0–C3 evidence scope.
9. **MCP:** still local-only; no `actorId = null` path reachable from the network.
10. **Operations:** the beta invite batch is ≤ the number the budgets can absorb (budget per user × batch ≤ global budget).

---

## 10. CI strategy

**Measured today** (run 49109919164):

| Job          | Time                                                           |
| ------------ | -------------------------------------------------------------- |
| `check`      | 14.8 min (`pnpm test` 12.7 min; PGlite `.db.test.ts` dominate) |
| `postgres`   | 3.2 min                                                        |
| `laravel`    | 2.4 min                                                        |
| `typescript` | 1.5 min                                                        |

Every PR branch also runs twice (push and pull_request). Nothing below removes a check from compiler or shared-package changes.

**Workflow structure** (CI-1 and CI-2):

```
on: { push: { branches: [main] }, pull_request: {} }
concurrency: { group: ci-${{ github.ref }}, cancel-in-progress: true }
permissions: { contents: read }

changes   – dorny/paths-filter; outputs:
            marketing = apps/marketing/**
            docs      = docs/**, **/*.md (outside packages/content), .claude/**
            engine    = NOT (only marketing/docs)        ← default: anything unknown = engine
fast      – always: install, typecheck, lint, vitest --exclude '**/*.db.test.ts', web build   (~3 min)
marketing – if marketing||engine: marketing build, tests, Lighthouse budget                  (~3 min)
pglite    – if engine: matrix shard 1..4: vitest run .db.test.ts --shard=${i}/4             (~4 min each)
postgres  – if engine (unchanged steps)
typescript– if engine (unchanged, all 6 mutation checks)
laravel   – if engine (unchanged, incl. migration chain)
ci-gate   – always(), needs all; fails if any needed job failed or was cancelled; skipped = ok only
            when its `if` was false. This is the ONLY required status check.
```

**What this achieves:**

- **Marketing-only or docs-only PRs:** fast + marketing in about 3 minutes, once.
- **Compiler or shared changes:** every current check, with a wall time of about 5 minutes (the longest shard) instead of 15, run once.
- **Cache:** the pnpm store (already). The Composer key should include a hash of the pinned versions. Add a committed Laravel skeleton lock as P2, so CI stops resolving fresh each run.
- **Owner decision CI-D:** the PGlite run of `.db.test.ts` repeats the same files the `postgres` job runs on real Postgres 16. Keep it sharded (recommended), because the MCP SQL gate runs on PGlite so PGlite parity matters. Don't drop it.
- **CI-2:**
  - a branch-protection ruleset on `main` (currently **unprotected**): require `ci-gate`, require a PR, block force-push;
  - SHA-pin third-party actions;
  - preview and production deploys come from the hosts' Git integrations, with no deploy secrets in Actions.

---

## 11. Risk register (unresolved, meaningful)

| Risk                                                             | Impact on release                          | Owner                   | Mitigation / task                                                                  |
| ---------------------------------------------------------------- | ------------------------------------------ | ----------------------- | ---------------------------------------------------------------------------------- |
| Name or trademark conflict found after launch                    | Waitlist: rebrand, re-consent, domain move | Product owner           | D-1 before A4.2; brand in config                                                   |
| Prototype sign-in exposed by mistake (anyone signs in as anyone) | Beta: **blocker**                          | Eng lead                | Gate §8.10, §9.1; no public app URL until B2                                       |
| Unbounded Opus spend                                             | Beta: **blocker**                          | Eng lead                | B4.1, B4.2, console limit                                                          |
| Better Auth / `node:sqlite` incompatibility                      | Beta: delays B2.1                          | Eng lead                | B1 spike; fallback adapter in `packages/db`                                        |
| Single-instance app downtime or data loss                        | Beta: degraded                             | Eng lead                | B3.2 Litestream and restore drill; a maintenance window is acceptable for the beta |
| Hosted users can't use Build Check                               | Beta: weaker value                         | Product owner           | B5.4, or honest "coming soon" copy                                                 |
| Email deliverability (new domain)                                | Waitlist: verification fails               | Eng lead                | A4.2 warm-up, DMARC, provider streams                                              |
| PDPL draft amendments adopted with stricter terms                | Waitlist: copy and consent changes         | Product owner + counsel | Strictest-common design (double opt-in, separate consent, log)                     |
| D2/D3 authorisation delayed                                      | Engine only                                | Product owner           | Independent of A and B                                                             |
| `main` unprotected; Actions not SHA-pinned                       | All: an unreviewed merge is possible       | Repo owner              | CI-2                                                                               |
| Stale planning docs mislead sessions                             | All: rework                                | Eng lead                | C0.H once; then each PR updates only its own row                                   |

---

## 12. Immediate next actions (dependency order)

1. **Owner:** approve ADR-004 and the decisions D-3, D-4, D-5, D-11, D-12. Start D-1 (name and trademark short list) and D-2 (markets).
2. **PR-CI1:** path-aware CI, concurrency, push on `main` only, `ci-gate`, permissions. This makes every following marketing PR fast without weakening engine checks.
3. **PR-A1:** `apps/marketing` skeleton with the boundary lint block, the vitest glob and brand/URLs from config.
4. **PR-A2 → PR-A3:** waitlist schemas, pure logic, then the Postgres repository and roles. This needs D-6, which can be decided alongside step 1.
5. **B1 spikes** (in parallel with 3–4): Better Auth on SQLite, and a host trial with Litestream. The output is an ADR addendum only.

The engine track continues independently: C0.H, then C3-D2 once authorised.

## 13. Explicit exclusions (not building now)

- Billing and pricing pages.
- Teams, organisations, roles or SSO.
- A web admin panel.
- Public sign-up.
- Hosting users' generated apps; per-project subdomains.
- `docs.<root>`.
- Remote MCP over HTTP with trusted access.
- A Postgres migration of the app database **during the marketing track** (ADR-005: it is the approved target, delivered by its own future track).
- Multi-region.
- Readable project slugs.
- A landing-page idea input that stores text.
- Testimonials, logos, user counts or success metrics.
- Any compiler refactor outside the C-track checkpoints.

---

## Delivery rules (every implementation PR)

1. **One deliverable**, with scope boundaries stated in the PR description ("in / out").
2. **Acceptance tests** from this plan's task entry, plus any added.
3. **Security checks** suited to the change: a boundary-lint result, authorisation tests for anything touching projects or auth, and the full engine suite for any `packages/*` change (enforced by `ci-gate`).
4. **CI result:** a link to the green `ci-gate`.
5. **Before/after:** a few lines on what changed and what didn't, with the affected task IDs.
6. **GO/NO-GO** from the reviewer. **No merge without the owner's approval.**

**Issue triage:**

- **BLOCKER:** stops this PR meeting its acceptance criteria. Fix it in this PR.
- **FIX NEXT:** important but independent. Open an issue with a task ID, and don't widen the PR.
- **DEFER:** record it in this plan's §13 or the risk register.

Only blockers stop progress. Closeouts update this plan's status column and, for engine checkpoints, the existing checkpoint doc. **Don't start a new audit phase per defect.**
