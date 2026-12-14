# Marketing app (`apps/marketing`) — architecture and file plan

- **Status:** Proposed (2026-12-13). Planning only; no code yet.
- **Baseline:** `main` @ `2d4aa8b`.
- **Parent documents:** `docs/plans/go-ship-saas-launch-master-plan.md` (Track A) and `docs/adr/004-saas-launch-architecture.md`. This plan details Track A. Where it corrects those documents, §2.3 lists the change and both files are updated in the same PR.
- **Backend amendment (2026-12-14):** ADR-005 moves the waitlist backend from Next.js route handlers in `apps/marketing` to a NestJS app, `apps/api` (`docs/plans/api-architecture.md`). PostgreSQL is the target database for the whole platform; the waitlist database (§7) is the first PostgreSQL database and stays separate from the future product database, with its own credentials. Sections marked **(ADR-005)** below were updated; the waitlist database design (§7), the landing page (M1–M2) and the M3 domain rules are unchanged.
- **Design reference:** `go-ship-landing-page-updated.html`. It's outside the repo, at the owner's Downloads folder, and was read in full. PR-M1 commits a copy to `docs/design/landing-reference.html` so later sessions don't depend on a local path.

---

## 1. Executive recommendation

### What to build

- **A second Next.js app in this monorepo:** `apps/marketing`.
- **Same frontend stack as `apps/web`:** Next `~16.4.6`, React 19, Tailwind 4, TypeScript strict, Zod.
- **(ADR-005)** The waitlist endpoints run in the NestJS app `apps/api`, not in `apps/marketing`. The marketing site calls them from the browser (`docs/plans/api-architecture.md` §5).
- **Default Next output:** static pre-rendered pages. `apps/marketing` has no waitlist route handlers.
- **One deployment** on its own host project. It never shares secrets, a database or cookies with `apps/web`.

### Where the waitlist logic lives

Four new `waitlist` folders in the existing packages, each published as a subpath export:

| Package  | Subpath export               | Contents                                                               |
| -------- | ---------------------------- | ---------------------------------------------------------------------- |
| schemas  | `@go-ship/schemas`           | Contracts; already a leaf package                                      |
| core     | `@go-ship/core/waitlist`     | Pure rules                                                             |
| db       | `@go-ship/db/waitlist`       | Postgres repository, migrations and roles                              |
| services | `@go-ship/services/waitlist` | Workflows, with the email, captcha, clock and token adapters passed in |

- **(ADR-005)** The marketing app imports only `@go-ship/schemas`. It never reaches the AI client, SQLite, ingest, content or any service. ESLint and a build-output check enforce this (§10).
- `apps/api` (profile `public`) is the only runtime user of the waitlist subpaths. Its waitlist module wires `@go-ship/db/waitlist` in one composition root and otherwise calls `@go-ship/services/waitlist`.

### Database

- A **separate hosted Postgres database** that only the waitlist uses.
- The runtime role can **only call six SQL functions**. It has no direct table access, so even a compromised deployment can't dump the list.
- The app's SQLite database stays as it is.

### Design

- Port the reference's warm-cream and terracotta editorial system (Newsreader + Inter, `light-dark()` tokens) into Tailwind 4 `@theme` tokens.
- **Remove** the reference's pricing section and its fictional benchmark section.
- **Replace** them with _Technical proof_ (real, sourced artifacts) and _Early access_ (the waitlist). Every CTA goes to the same waitlist.

### Verdict

**GO** for PR-M1, the foundation (§17). It touches no product code, no compiler and no database.

---

## 2. Verified current repository architecture

### 2.1 What exists (main @ 2d4aa8b)

| Item                  | Finding                                                                                                                                                                  | Evidence                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| Apps                  | `apps/web` (Next 16.4.6, React 19.3.1, Tailwind 4.3.3), `apps/mcp-server` (stdio). **No marketing app.**                                                                 | `apps/web/package.json`, `ls apps`                       |
| `apps/web` layout     | `src/{app,components/{ui,layout},features/<feature>/{components,containers,hooks},lib/{api-client,i18n},server,styles}`                                                  | `ls apps/web/src`                                        |
| Route handler pattern | Thin handlers, `runtime='nodejs'`, errors mapped in `src/server/http.ts`. Wiring is a `server-only` singleton in `src/server/services.ts`.                               | `apps/web/src/server/services.ts`                        |
| i18n                  | Typed EN/AR dictionaries in `src/lib/i18n/*-dictionary.ts`; `dir` from the `gs_lang` cookie                                                                              | `apps/web/src/lib/i18n/dictionary.ts`, `app/layout.tsx`  |
| Fonts                 | Google Fonts `<link>` (comment: "so builds work offline")                                                                                                                | `apps/web/src/app/layout.tsx`                            |
| Package exports       | Every package exports only `"."`, pointing at `./src/index.ts`. **No subpath exports yet.**                                                                              | `packages/*/package.json`                                |
| tsconfig              | `packages/config/tsconfig.base.json`. Web adds DOM, `jsx: react-jsx`, the next plugin and `@/*`                                                                          | `apps/web/tsconfig.json`                                 |
| Lint boundaries       | `no-restricted-imports` with gitignore-style `patterns` per layer. Restricting `@go-ship/services` **also blocks its subpaths**. `core` bans `node:*`.                   | `eslint.config.mjs:4-20, 32-106`                         |
| Tests                 | One root `vitest run`. The include list is `packages/*/src/**/*.test.ts`, `apps/mcp-server/test/**`, `tests/**`. Node environment, `.ts` only. **apps/web has 0 tests.** | `vitest.config.ts`                                       |
| DB test pattern       | `*.db.test.ts` use PGlite locally and a fresh database per test on Postgres 16 in the CI `postgres` job (`TEST_DATABASE_URL`, `GO_SHIP_REQUIRE_PG`)                      | `packages/core/src/backend/compile/test-db.ts`, `ci.yml` |
| Postgres driver       | `postgres` 4.1.0 is in root devDeps (used by tests)                                                                                                                      | root `package.json`                                      |
| CI                    | One workflow: `check`, `postgres`, `typescript`, `laravel`. Runs on every push and PR, with no path filters. `check` takes 14.8 min, 12.7 min of it PGlite db tests.     | `.github/workflows/ci.yml`; run 49109919164              |
| Deploy config         | None                                                                                                                                                                     | repo search                                              |

### 2.2 What the reference HTML contains

**Design system (lines 13-34):**

- Tokens: `--bg #f7f3ec / #1a1816`, `--acc #c4623f / #e07d58`, `--card`, `--ink 1–3`, `--line`, `--good`, `--warn`, `--deep`.
- Light and dark via `light-dark()` plus `data-theme`.
- Fonts: Newsreader (serif headings) and Inter.
- Radius 14px, one shadow.

**Sections and what happens to each:**

| Section       | Content                                                                                        | Fate                   |
| ------------- | ---------------------------------------------------------------------------------------------- | ---------------------- |
| Sticky header | Blurs on scroll                                                                                | Kept                   |
| Hero          | Eight floating artifacts: PRD, flow, checklist, blueprint, app, prompt, architecture, schema   | Kept                   |
| Tool logos    | Lovable, Replit, Claude, Codex, Base44, with a non-affiliation note                            | Kept                   |
| How it works  | Three tabs: a 4-step walkthrough, booking-app before/after mockups, and a "what changes" table | Kept                   |
| Benefits      | Three cards                                                                                    | Kept                   |
| Benchmark     | **Fictional KPIs and table**; the file itself says "fictional placeholders" (line 595)         | Removed                |
| FAQ           | JavaScript accordion                                                                           | Kept                   |
| Pricing       | **Starter/Pro with credit selectors**                                                          | Removed                |
| Footer        | Placeholder legal links                                                                        | Kept                   |
| Waitlist      | Lives in a "Coming soon" modal                                                                 | Becomes a page section |

**Interactivity** is about 300 lines of inline JavaScript: header scroll, tabs, stepper, accordion, benchmark switcher, pricing maths, modal and waitlist stub.

### 2.3 Corrections to the master plan and ADR (applied in PR-M0)

1. **A1.1 design tokens.** The tokens come from **the reference design** (cream, terracotta, Newsreader, Inter), not from `apps/web/src/styles/globals.css` (dark, `#7c8cff`). The marketing site and the app have different visual systems on purpose.
2. **A1.1 output mode.** The plan said "`output` static". Correct this to the default Next output: static pages plus route handlers. Static export can't run the waitlist API.
3. **A2.3 rate limiter.** Use a **Postgres table**, not Upstash. That's one less vendor at this volume.
4. **A2.2 tables.** `invite_claims` is designed now (§7.3) but **migrated in M7**, so no unused schema ships at launch.
5. **Least privilege.** The runtime role is **function-only** (§7.4), instead of "marketing_rw with no DELETE".
6. **Subpath exports.** These need `exports` entries in four `package.json` files. Today they export only `"."`.

---

## 3. Proposed `apps/marketing` folder tree

The tree follows `apps/web` conventions. Only folders that hold files in the PR that creates them are listed, and the PR is marked.

```
apps/marketing/
├── package.json                      M1  @go-ship/marketing; deps: next, react, react-dom, server-only,
│                                         @go-ship/schemas, @go-ship/services (subpath only)
├── next.config.ts                    M1  transpilePackages, security headers, no output:'export'
├── tsconfig.json                     M1  same shape as apps/web (+ "@/*")
├── postcss.config.mjs                M1  @tailwindcss/postcss
├── e2e/                              M6  Playwright specs (smoke, a11y with axe, RTL, waitlist flow)
│   └── *.spec.ts
├── public/
│   ├── favicon.svg                   M1
│   └── proof/                        M2  real screenshots of Go Ship (captured locally, no paid AI)
└── src/
    ├── app/
    │   ├── layout.tsx                M1  <html lang dir data-theme>, next/font, theme script, metadataBase
    │   ├── page.tsx                  M1  home (M1 shell → M2 full sections)
    │   ├── not-found.tsx             M1
    │   ├── waitlist/page.tsx         M2  campaign URL: the Early Access section on its own
    │   ├── verify/page.tsx           M5  reads ?t, shows a Confirm button (POST); GET changes nothing
    │   ├── unsubscribe/page.tsx      M5  one button (POST) + RFC 8058 one-click handled by the API
    │   ├── manage/page.tsx           M5  preferences + "delete my data" request
    │   ├── privacy/page.tsx          M6
    │   ├── terms/page.tsx            M6
    │   ├── security/page.tsx         M6  how verification works, and its limits
    │   ├── ar/…                      M6  thin Arabic route files (page.tsx, privacy, terms, waitlist)
    │   ├── sitemap.ts · robots.ts    M6
    │   ├── opengraph-image.tsx       M6
    │   └── api/waitlist/             (ADR-005) NOT BUILT HERE: these endpoints live in apps/api (/v1/waitlist/*)
    │       ├── route.ts              M5  POST  register → always 202
    │       ├── verify/route.ts       M5  POST  confirm a verify token
    │       ├── unsubscribe/route.ts  M5  POST  manage token or List-Unsubscribe-Post
    │       ├── preferences/route.ts  M5  POST  use case / AI tool / marketing consent
    │       └── delete/route.ts       M5  POST  request → email confirm link; POST confirm → hard delete
    ├── components/
    │   ├── layout/                   M1  site-header.tsx, site-footer.tsx, skip-link.tsx,
    │   │                                 header-scroll.tsx (client), theme-toggle.tsx (client)
    │   ├── landing/                  M2  hero.tsx, hero-artifacts.tsx, tool-compatibility.tsx,
    │   │                                 how-it-works.tsx, walkthrough.tsx (client), before-after.tsx,
    │   │                                 requirement-table.tsx, benefits.tsx, technical-proof.tsx,
    │   │                                 faq.tsx, early-access.tsx
    │   └── ui/                       M1  button.tsx, section.tsx, kicker.tsx, icons.tsx (logo mark)
    │                                 M2  tabs.tsx (client), chip.tsx, demo-label.tsx, code-panel.tsx,
    │                                     artifact-card.tsx, tool-logo.tsx
    ├── features/waitlist/            M5
    │   ├── components/               waitlist-form.tsx (client), form-status.tsx, verify-confirm.tsx (client),
    │   │                             unsubscribe-confirm.tsx (client), manage-form.tsx (client)
    │   ├── hooks/use-waitlist-submit.ts
    │   ├── api-client.ts             typed fetch wrappers (same pattern as apps/web lib/api-client)
    │   └── index.ts                  public exports only
    ├── server/                       (ADR-005) NOT BUILT HERE: env, adapters and wiring live in apps/api
    │   ├── env.ts                    Zod-parsed runtime env (fails fast at first use)
    │   ├── waitlist.ts               builds the waitlist service (env → adapters → createWaitlistService)
    │   ├── email-sender.ts           provider HTTP adapter + `log` / `sandbox` / `live` modes
    │   ├── turnstile.ts              captcha verification adapter
    │   ├── request-meta.ts           client IP from trusted header → HMAC hash (never stored raw)
    │   └── http.ts                   Zod error → 400; everything else → uniform 202/204; no stack traces
    ├── content/                      M1 site.ts, types.ts · M2 en/* · M5 emails/* · M6 ar/*
    │   ├── types.ts                  MarketingCopy type, so AR must match EN key for key
    │   ├── site.ts                   nav items, section ids, legal links (brand from lib/site-config)
    │   ├── en/{home,walkthrough,showcase,proof,faq,early-access}.ts
    │   ├── ar/…                      same files, same type
    │   └── emails/{en,ar}.ts         verification / manage / deletion email copy
    ├── lib/
    │   ├── site-config.ts            M1  brand + URLs from NEXT_PUBLIC_* (rename-proof)
    │   ├── locale.ts                 M1  'en' | 'ar', dir(), lang helpers
    │   └── seo.ts                    M6  metadata/OG/hreflang helpers
    └── styles/
        ├── globals.css               M1  @import "tailwindcss"; @theme tokens from the reference; base
        └── landing.css               M2  artifact/floater keyframes, art-svg rules, reduced-motion
```

**Tests sit next to the code** (CLAUDE.md rule 5): `*.test.ts` and `*.test.tsx` beside their files. Playwright specs live in `apps/marketing/e2e/`, because they test the built site.

**What's deliberately absent, and why:**

- No `Frontend/` or `Backend/` folders.
- No `containers/` (the marketing UI has no data-fetching containers).
- No state library.
- No `hooks/` outside the waitlist feature.
- No middleware (no auth and no locale negotiation; Arabic has its own `/ar` routes).
- No modal (the waitlist is a page section).

---

## 4. Purpose of each important folder

| Path                                   | Owns                                                           | Must not                                                   |
| -------------------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------- |
| `src/app/**/page.tsx`, `layout.tsx`    | Composing sections, metadata, static params                    | Business rules, fetch calls, server adapters               |
| ~~`src/app/api/waitlist/**/route.ts`~~ | (ADR-005) Moved to `apps/api`                                  | —                                                          |
| `src/components/layout`                | Site chrome shared by every page                               | Waitlist logic                                             |
| `src/components/landing`               | One file per landing section; server components by default     | Import `server/*` or any `@go-ship/*` except schemas types |
| `src/components/ui`                    | Domain-free primitives styled with tokens                      | Copy text (it comes in through props)                      |
| `src/features/waitlist`                | Everything a visitor touches in the waitlist flow              | Import `server/*` (enforced)                               |
| ~~`src/server`~~                       | (ADR-005) Not created; secrets and adapters live in `apps/api` | —                                                          |
| `src/content`                          | All copy, per locale, plus the sourced proof excerpts          | JSX, logic                                                 |
| `src/lib`                              | Pure helpers safe on client and server                         | Secrets (only `NEXT_PUBLIC_*`)                             |
| `src/styles`                           | Tokens and the few non-utility rules (keyframes, SVG art)      | Component logic                                            |

---

## 5. Frontend component responsibilities

### 5.1 Section → component map

| #   | Section                  | Components                                                                                                                                                                 | Client JS?                        |
| --- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| 1   | Header and navigation    | `layout/site-header` (server), `layout/header-scroll` (client: toggles `data-scrolled`), `layout/theme-toggle` (client), `layout/skip-link`                                | Tiny                              |
| 2   | Hero + CTA               | `landing/hero`, `landing/hero-artifacts` (8 figures, CSS float animation, `aria-hidden`), `ui/button` (link to `#early-access`)                                            | No                                |
| 3   | Tool compatibility       | `landing/tool-compatibility`, `ui/tool-logo` (names, or logos once D-M6 is decided) + non-affiliation note                                                                 | No                                |
| 4   | Interactive How It Works | `landing/how-it-works` (server shell), `ui/tabs` (client, roving tabindex, arrow keys), `landing/walkthrough` (client stepper; step data from `content/en/walkthrough.ts`) | Yes (one island)                  |
| 5   | Before/after showcase    | `landing/before-after` (server: the two booking mockups + requirement chips), `landing/requirement-table` (server), `ui/demo-label` ("Illustrative example")               | No (lives inside the tabs island) |
| 6   | Benefits                 | `landing/benefits` (copy rewritten as capability statements; see §11.4)                                                                                                    | No                                |
| 7   | Technical proof          | `landing/technical-proof`, `ui/code-panel` (pre-highlighted at build time), `ui/artifact-card`; data from `content/en/proof.ts` with a source path per excerpt             | No                                |
| 8   | FAQ                      | `landing/faq` using native `<details>/<summary>` (keyboard and screen-reader support built in, no JS); grid-rows animation in CSS                                          | No                                |
| 9   | Early access / waitlist  | `landing/early-access` (server: value, what you get, privacy line) embedding `features/waitlist/components/waitlist-form`                                                  | Yes (form only)                   |
| 10  | Footer and legal         | `layout/site-footer`: Privacy, Terms, Security, language switch, "not affiliated" note, © year computed at build                                                           | No                                |

**What ships to the browser:** client islands for header scroll, theme toggle, tabs plus walkthrough, and the waitlist form. Target first-load JS for `/` is **≤ 80 KB** (checked in CI in M6). The reference's other JavaScript is replaced by CSS, native HTML or build-time rendering.

**The "Technical proof" section replaces the benchmark section.** Three panels, each labelled with its repo source:

1. a generated `held-routes.json` excerpt;
2. a generated pgTAP test that proves one shop can't read another's rows;
3. the CI mutation-check step ("we break the tenant filter on purpose; the generated tests must fail").

`content/en/proof.test.ts` checks that every excerpt still occurs verbatim in its source file, so a claim can't silently go stale.

**The "Early access" section replaces pricing.** Its contents:

- headline;
- three points on what beta members get;
- email field;
- separate unticked "Send me product updates" checkbox;
- the Turnstile widget;
- privacy link;
- the note "We'll ask you to confirm your email."

### 5.2 Styling and design tokens

- **Tailwind 4, matching `apps/web`, the repo rule "Tailwind + tokens".** `globals.css` declares the reference tokens as CSS variables using `light-dark()`. It maps them into `@theme` (`--color-bg`, `--color-acc`, `--font-serif`, `--radius-card`, …), so components use classes like `bg-bg text-ink border-line`.
- **`landing.css` holds what utilities express badly:** the floater keyframes, the `.art svg` rules and the `prefers-reduced-motion` block (copied semantics from reference lines 366-370).
- **Theme:** system preference by default. `theme-toggle` sets `data-theme` on `<html>` and saves it in `localStorage`. A blocking inline script in `layout.tsx` applies it before paint so the page doesn't flash.
- **Fonts:** `next/font/google` for Newsreader and Inter (self-hosted at build; no request to Google at runtime). Arabic uses **IBM Plex Sans Arabic**, matching `apps/web`, because Newsreader has no Arabic glyphs. `apps/web` avoids `next/font` so its builds work offline, but CI has network access, and self-hosting fonts is better for performance and privacy on a public site.

### 5.3 Localization and RTL

- **Copy** lives in `content/en/*.ts` and `content/ar/*.ts`. Both satisfy `MarketingCopy` (`content/types.ts`), so a missing Arabic key is a type error.
- **Routes:** English at `/`; Arabic at `/ar`, `/ar/privacy`, …. These are thin route files that render the same components with `locale="ar"`. No middleware and no cookie, and every URL is statically rendered.
- **RTL-safe layout:** use logical properties only (`ms-*`, `me-*`, `ps-*`, `text-start`; no `left`/`right` except the decorative floaters, which are mirrored with `[dir=rtl]` rules). The walkthrough's arrow keys follow the reading direction.
- **Timing:** English ships first. Arabic routes land in M6 with professionally reviewed copy. The structure is RTL-ready from M1.

### 5.4 Accessibility

- One `h1`, ordered headings, landmarks, and a skip link.
- Visible `:focus-visible`, as in the reference.
- 44×44 px minimum touch targets.
- WCAG AA contrast checked for both themes. Computed for the reference's light theme:
  - `--ink3` on `--bg` (`#8a8378` on `#f7f3ec`) is **3.39:1**. It's used for 12.5–13 px notes, so darken it to ≥ 4.5:1.
  - White text on `--acc` (the primary button's hover state) is **4.07:1**. Darken the hover colour, or use `--acc-ink`, which is 5.16:1 on `--bg`.
  - `--ink2` (6.45:1) and the dark-theme `--ink3` (4.79:1) pass.
- Animations off under `prefers-reduced-motion`.
- The form has a real `<label>` and an `aria-live` status, and errors are tied to the field.
- Decorative art is `aria-hidden`.
- The before/after mockups have text alternatives.

---

## 6. Backend request and service boundaries

> **(ADR-005)** §6.1–§6.3 describe the superseded route-handler design. The behaviour and response rules (uniform answers, POST-only token use, enum-only preferences, RFC 8058) carry over unchanged; the endpoints are now `POST /v1/waitlist`, `/v1/waitlist/verify`, `/v1/waitlist/preferences`, `/v1/waitlist/unsubscribe` (+ `/one-click`), `/v1/waitlist/deletion` and `/v1/waitlist/deletion/confirm` on `apps/api`. Flow, CORS, Origin, CSRF, trusted-proxy and boundary rules: `docs/plans/api-architecture.md` §2.3, §4 and §5.

### 6.1 Request flow

```
waitlist-form (client) ──fetch──► POST /api/waitlist (route.ts, Node runtime)
                                    │ 1. RegisterRequestSchema.safeParse(body)       (@go-ship/schemas)
                                    │ 2. meta = requestMeta(req)  → ipHash            (server/request-meta)
                                    ▼
                         server/waitlist.ts  →  createWaitlistService({ repo, email, captcha, clock, tokens, env })
                                    │
                                    ▼
                    @go-ship/services/waitlist  register()
                      ├─ captcha.verify(token)                  (server/turnstile adapter)
                      ├─ core: normalizeEmail, nextStatus, tokenExpiry      (@go-ship/core/waitlist, pure)
                      ├─ repo.rateCheck(ipHash, emailHash)      ─┐
                      ├─ repo.register(...)                     ─┤ @go-ship/db/waitlist → SELECT wl_*(…)
                      ├─ repo.issueToken(entry, 'verify', hash) ─┘   (function-only role)
                      └─ email.send(verifyMessage)               (server/email-sender: log | sandbox | live)
                                    │
                                    ▼
                           route.ts → 202 { ok: true }   (identical for new / existing / removed / rate-limited)
```

### 6.2 Endpoints (all `POST`, all Node runtime, all `Cache-Control: no-store`)

| Endpoint                    | Body (Zod)                                                                                             | Behaviour                                                                                      | Response                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `/api/waitlist`             | `{ email, locale, source?, marketingOptIn, captchaToken }`                                             | Register or upsert; send verification at most once per 10 min per entry; record consent events | Always `202`                                                                      |
| `/api/waitlist/verify`      | `{ token }`                                                                                            | Hash, then `wl_verify(hash)`: single-use, expiry checked; issues the long-lived `manage` token | `200 {state:'verified'}` or `200 {state:'invalid'}` (same shape; no reason given) |
| `/api/waitlist/preferences` | `{ token, useCase?, aiTool?, marketingOptIn? }`                                                        | Enum fields only; consent change logged                                                        | `204`                                                                             |
| `/api/waitlist/unsubscribe` | `{ token }` or the RFC 8058 form body `List-Unsubscribe=One-Click`                                     | Marketing opt-out, logged; takes effect immediately                                            | `204`                                                                             |
| `/api/waitlist/delete`      | `{ email, captchaToken }` → emails a `delete` token; `{ token }` → hard delete plus suppression record | Request is always `202`; confirm is `204`                                                      |

The verify, manage and unsubscribe **pages** do nothing on GET. They render a button that POSTs. Email link scanners therefore never use up a token.

### 6.3 Enforced boundaries

| Rule                                                                          | Mechanism                                                                                                                                                                                                                                                                                                                                    |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Marketing may import only `@go-ship/schemas` and `@go-ship/services/waitlist` | ESLint block for `apps/marketing/src/**` using `no-restricted-imports` **regex** `^@go-ship/(?!schemas$\|services/waitlist$)`, plus a ban on `@anthropic-ai/sdk`, `node:sqlite` and `apps/web` paths. Verify `regex` support in ESLint 9.39 in PR-M1; the fallback is an explicit deny list of every other `@go-ship/*` package and subpath. |
| Components and features never import server code                              | ESLint block for `src/{components,features,app/**/page.tsx,app/**/layout.tsx}` that bans `@/server/*` and `@go-ship/services*`; `import 'server-only'` in every `server/*` file breaks the build if one leaks                                                                                                                                |
| Route handlers stay thin                                                      | `src/app/api/**` may import only `@/server/*`, `@go-ship/schemas` and `next/*` (ESLint)                                                                                                                                                                                                                                                      |
| Waitlist package folders are self-contained                                   | ESLint blocks for `packages/{core,db,services}/src/waitlist/**` that ban `../*` (no reaching into the rest of the package), `@go-ship/ai`, `@go-ship/content`, `@go-ship/ingest`, `node:sqlite`. `core/waitlist` additionally bans `node:*`.                                                                                                 |
| No SQL outside `packages/db/src/waitlist`                                     | ESLint: ban `postgres` imports outside `packages/db/**`; SQL only in migration files and the repository                                                                                                                                                                                                                                      |
| Nothing private in the bundle                                                 | `scripts/check-marketing-bundle.mjs` runs after `next build`. It fails if `.next/**` contains `@anthropic-ai`, `node:sqlite`, `DatabaseSync`, `go-ship.db` or `GO_SHIP_`, or if `.next/static/**` contains `WAITLIST_DATABASE_URL`, `postgres(` or a provider token prefix.                                                                  |
| The boundary rules keep working                                               | `apps/marketing/src/boundaries.test.ts` runs the ESLint Node API on in-memory fixtures. Every forbidden import must produce an error and every allowed one must pass.                                                                                                                                                                        |

---

## 7. Database schema and ownership

### 7.1 Ownership

| Data                                                                             | Lives in                                                                                                                   | Owner code                      |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Emails, verification, consent, suppression, rate counters, (later) invite claims | **Waitlist Postgres**                                                                                                      | `packages/db/src/waitlist`      |
| Users, sessions, projects, blueprints, events, attachments                       | **App SQLite** today (transitional, unchanged by this track); **product PostgreSQL** (separate database) in a future track | `packages/db/src/**` (existing) |

**What never crosses between them:** the waitlist database never holds project data, app sessions or passwords. The app never treats a waitlist row as an identity.

### 7.2 Schema (migration `0001_waitlist_init.sql`)

```sql
-- owner: gs_wl_owner (runs migrations). Runtime has no table privileges (see 7.4).
create table waitlist_entries (
  id                uuid primary key default gen_random_uuid(),
  email_normalized  text not null unique,      -- lowercase, trim, NFC (core/waitlist.normalizeEmail)
  email_display     text not null,             -- verbatim as submitted (repo rule 6)
  status            text not null default 'pending'
                    check (status in ('pending','verified','invited','joined')),
  locale            text not null default 'en' check (locale in ('en','ar')),
  source            text check (source ~ '^[a-z0-9_.-]{1,64}$'),
  use_case          text check (use_case in ('website','web_app','saas','internal_tool','other')),
  ai_tool           text check (ai_tool in ('claude_code','cursor','codex','lovable','replit','v0','base44','other','none')),
  marketing_opt_in  boolean not null default false,   -- current state; history in consent_events
  last_email_at     timestamptz,               -- resend throttle
  created_at        timestamptz not null default now(),
  verified_at       timestamptz,
  invited_at        timestamptz,
  joined_at         timestamptz,
  linked_user_id    text                       -- M7 only; app user id after redemption
);
create table waitlist_tokens (
  id          uuid primary key default gen_random_uuid(),
  entry_id    uuid not null references waitlist_entries(id) on delete cascade,
  purpose     text not null check (purpose in ('verify','manage','delete','invite')),
  token_hash  bytea not null unique,           -- SHA-256(raw 32-byte token); raw token only in the email
  expires_at  timestamptz,                     -- verify 24h · delete 1h · invite 7d · manage: null (rotatable)
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);
create table consent_events (                  -- append-only evidence
  id              bigint generated always as identity primary key,
  entry_id        uuid not null references waitlist_entries(id) on delete cascade,
  kind            text not null check (kind in ('waitlist_notice','marketing_opt_in','marketing_opt_out')),
  notice_version  text not null,
  created_at      timestamptz not null default now()
);
create table suppressions (                    -- survives deletion so we never email that address again
  email_hmac  bytea primary key,               -- HMAC-SHA256(pepper, email_normalized); not reversible without the pepper
  reason      text not null check (reason in ('deleted','complaint','hard_bounce')),
  created_at  timestamptz not null default now()
);
create table rate_buckets (                    -- fixed-window counters; old rows pruned by wl_register
  bucket_key    bytea not null,                -- HMAC of 'ip:'||ip or 'email:'||email
  window_start  timestamptz not null,
  count         int not null,
  primary key (bucket_key, window_start)
);
```

**Changes from the earlier draft:**

- `removed` status dropped. Deletion is a real delete plus a suppression record.
- `manage` and `delete` token purposes added.
- `marketing_opt_in` denormalised so sends don't have to scan event history.
- `suppressions` and `rate_buckets` added.
- **No IP address and no free text is stored anywhere.**

### 7.3 Invite claims (designed now, migrated in M7)

```sql
create table invite_claims (
  claim_id      uuid primary key,              -- generated by the app; the idempotency key
  entry_id      uuid not null unique references waitlist_entries(id) on delete cascade,
  claimed_at    timestamptz not null default now(),
  completed_at  timestamptz,
  app_user_id   text
);
```

### 7.4 Least-privilege roles and the function API

| Role           | Used by                                                           | Privileges                                                                                                                                                                        |
| -------------- | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gs_wl_owner`  | Migrations (CI / manual)                                          | Owns the schema; `LOGIN` only from the migration runner                                                                                                                           |
| `gs_wl_app`    | Marketing runtime (`WAITLIST_DATABASE_URL`)                       | **No table privileges.** `EXECUTE` on: `wl_register`, `wl_issue_token`, `wl_verify`, `wl_update_prefs`, `wl_unsubscribe`, `wl_request_delete`, `wl_confirm_delete`, `wl_rate_hit` |
| `gs_wl_admin`  | Local CLI only (`WAITLIST_ADMIN_DATABASE_URL`, never on the host) | `SELECT` on entries and consent; `EXECUTE` on the invite-batch and export functions                                                                                               |
| `gs_wl_invite` | M7, `apps/web` only                                               | `EXECUTE` on `wl_claim_invite` and `wl_complete_invite` only                                                                                                                      |

**How the functions are built:**

- `SECURITY DEFINER`, with `search_path` pinned to `pg_catalog, public`.
- Each takes hashes and enums, never raw SQL fragments.
- Each returns the minimum needed (ids or states). **None returns a list of entries.**
- This is the same pattern Go Ship's own generator uses (definer RPCs plus pgTAP).

### 7.4a Domain rules fixed in M3 (`@go-ship/core/waitlist`)

M4 functions and M5 services must follow these; the unit tests in `packages/core/src/waitlist` pin them.

- **Email key:** trim, NFC, lowercase; no Gmail dot or `+tag` folding; the domain is stored in A-label (punycode) form via the WHATWG URL host parser, so `bücher.de` and `xn--bcher-kva.de` are one key; the local part must be ASCII. IP literals, single-label domains and trailing dots are rejected.
- **Statuses:** `pending → verified → invited → joined` only. No other move, no way back. Deletion is not a status.
- **Tokens:** 32 random bytes as 43-character base64url in links. A token is accepted only for its own purpose and only on the statuses its purpose allows (`verify`: pending; `manage`: verified, invited, joined; `delete`: any; `invite`: invited). Expiry is exclusive (`now >= expires_at` is expired). **One live token per entry and purpose:** issuing one marks every earlier one of that purpose used, which is also how `manage` is rotated.
- **Registration:** a suppressed address stores and sends nothing. A new address is created pending with the submitted consent. A pending duplicate gets a fresh verify link if no email went to that entry in the last 10 minutes; its stored data and consent stay as they are. A verified, invited or joined duplicate changes nothing and gets no email. A pending entry 30 days old or more counts as gone and is replaced.
- **Consent:** registering records `waitlist_notice`, plus `marketing_opt_in` only if ticked. After that, consent changes only with the `manage` token. Marketing goes only to confirmed, opted-in, unsuppressed entries; no email of any kind goes to a suppressed address.
- **Email throttle:** one email per entry per 10 minutes, shared by verification resends and deletion links.
- **Public answers:** register and deletion request always `{ ok: true }`; verify `verified` or `invalid` with no reason.

### 7.5 Migrations, backups and recovery

- **Format:** forward-only SQL files `packages/db/src/waitlist/migrations/NNNN_*.sql`, applied by `scripts/waitlist/migrate.ts` with `gs_wl_owner` and tracked in `_wl_migrations`.
- **Never run at app start.** Each migration is tested in CI on Postgres 16 and is reversible by a paired `NNNN_*.down.sql` that is used only in tests and for emergencies.
- **Backups:** the provider's point-in-time restore (minimum 7 days), plus a weekly `pg_dump` from a scheduled job to object storage.
- **Restore drill:** restore into a scratch branch before launch and record the result.

---

## 8. Environment and deployment architecture

### 8.1 Deployment

```
<root domain>            → host project "go-ship-marketing" (root dir apps/marketing) → Waitlist Postgres (prod)
preview URLs (per PR)    → same project, Preview env                                  → Waitlist Postgres (preview branch/db)
app.<root domain>        → apps/web (Track B, later)                                  → App SQLite (unchanged)
```

**Provider decisions (owner):**

| Decision          | Recommendation                                                                     | Why                                                                                         | Alternative                                                                               |
| ----------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Marketing host    | **Vercel**                                                                         | Native Next monorepo support, a preview per PR, per-environment variables, instant rollback | Cloudflare would need the OpenNext adapter                                                |
| Waitlist Postgres | **Neon**                                                                           | Database **branching per preview**, which gives preview isolation for free                  | Supabase (DB only) works too, but brings auth, storage and an anon-key path you won't use |
| Email             | **Postmark** (separate transactional and broadcast streams, strong deliverability) |                                                                                             | Resend (simpler developer experience); either is fine                                     |
| Bot protection    | **Cloudflare Turnstile**: free, no cookies, doesn't require Cloudflare hosting     |                                                                                             |                                                                                           |

**Deploying only when relevant:** an _Ignored Build Step_ script (`scripts/vercel/ignore-marketing.sh`) skips the deploy unless `apps/marketing/**`, `packages/schemas/**`, `packages/{core,db,services}/src/waitlist/**` or the lockfile changed.

> **(ADR-005)** Deployment adds the API host (`api.<root>`, profile `public`) and a staging API for previews. Every `server` variable below moves to `apps/api`; the marketing host keeps only `NEXT_PUBLIC_*` values plus `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WAITLIST_ENABLED`. See `docs/plans/api-architecture.md` §6.

### 8.2 Environment variables (marketing only; validated by `server/env.ts`)

| Variable                                           | Scope  | Notes                                                                        |
| -------------------------------------------------- | ------ | ---------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SITE_URL`                             | all    | Canonical origin; brand-agnostic                                             |
| `NEXT_PUBLIC_BRAND_NAME`                           | all    | Default "Go Ship"; rename without code changes                               |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`                   | all    | Test key on preview                                                          |
| `WAITLIST_ENABLED`                                 | server | `false` → the form shows "opening soon"; endpoints return 202 with no effect |
| `WAITLIST_DATABASE_URL`                            | server | Role `gs_wl_app`; a **different database** per environment                   |
| `TURNSTILE_SECRET_KEY`                             | server |                                                                              |
| `EMAIL_MODE`                                       | server | `log` (default) · `sandbox` (sends only to `EMAIL_ALLOWLIST`) · `live`       |
| `EMAIL_API_TOKEN`, `EMAIL_FROM`, `EMAIL_ALLOWLIST` | server |                                                                              |
| `HMAC_PEPPER`                                      | server | IP, email-bucket and suppression hashing; different per environment          |
| `NOTICE_VERSION`                                   | server | Privacy-notice version recorded with consent                                 |
| `SENTRY_DSN` (M6)                                  | server | PII scrubbing on                                                             |

**Preview safety:** `server/email-sender.ts` refuses `live` unless `VERCEL_ENV === 'production'`, and throws at start if it's misconfigured. A unit test covers this. Preview deployments therefore can't email real people.

**Never set on the marketing host:** `WAITLIST_ADMIN_DATABASE_URL`, any `GO_SHIP_*` variable, `ANTHROPIC_API_KEY`.

### 8.3 Rollback

| Layer       | How to roll back                                   |
| ----------- | -------------------------------------------------- |
| Code        | Vercel instant rollback to the previous deployment |
| Feature     | `WAITLIST_ENABLED=false`                           |
| Data        | Point-in-time restore (§7.5)                       |
| Product app | Unaffected: no shared runtime                      |

---

## 9. Authentication and future invitation integration

- **Marketing has no login and sets no session cookies.** The only browser storage is `localStorage` for the theme choice.
- **Joining the waitlist creates no app account.** Verifying an email marks a waitlist entry `verified`, nothing more.

### M7 invite bridge

M7 runs after Track B's verified auth (master plan B2.1, B2.2 and B5.1).

1. **Issue.** The admin CLI calls `wl_issue_invites(n)` on verified entries. That creates `invite` tokens (hash stored, 7-day expiry, status `invited`) and sends the email with a link to `app.<root>/invite?t=…`.
2. **Open.** The app page does nothing on GET and shows "Continue".
3. **Claim.** The app POSTs. Server-side, it computes the hash and generates a `claim_id`, writes an outbox row in SQLite (`invite_redemptions: claim_id, state='claiming'`), then calls `wl_claim_invite(hash, claim_id)` as `gs_wl_invite`. The call returns `{entry_id, email}` only if the token is unused, unexpired, and either unclaimed or claimed by this same `claim_id`. That makes it **idempotent**.
4. **Verify identity.** The user signs in with Better Auth's verified email. **The verified email must equal the claimed email**, so a forwarded invite fails.
5. **Create the user** in SQLite (idempotent by email) and set the outbox row to `user_created`.
6. **Complete.** Call `wl_complete_invite(entry_id, claim_id, app_user_id)`. This marks the token used, sets the status to `joined` and sets `linked_user_id`. It's idempotent. The outbox row becomes `done`.
7. **Recover.** `scripts/waitlist/reconcile-invites.ts` retries outbox rows stuck in `claiming` or `user_created`. A claim with no app user after 24 hours is released (`claim_id` cleared), so the invite can be used again.

No step assumes a transaction across the two databases. Every step can be re-run safely.

---

## 10. Test strategy and CI requirements

### 10.1 Infrastructure

- **Vitest** (the existing root run). Add `apps/marketing/src/**/*.test.{ts,tsx}` to the include list, plus `esbuild: { jsx: 'automatic' }`.
- **UI tests** render components with `react-dom/server` `renderToStaticMarkup` in the existing **node** environment. That means no jsdom or Testing Library dependency.
- **Playwright + `@axe-core/playwright`** in `apps/marketing/e2e` for interaction, accessibility, mobile and RTL. `docs/PLAN.md` already names Playwright for e2e; this is its first use. Chromium only.
- **DB tests** use the existing `*.db.test.ts` convention: PGlite locally, real Postgres 16 in the CI `postgres` job (its `.db.test.ts` filter picks them up automatically). **Role and privilege tests need real roles.** They skip under PGlite with a printed reason and are required wherever `GO_SHIP_REQUIRE_PG` is set (already set in that job).

### 10.2 Test matrix

| Concern                  | Test                                                                                                                                                                        | Where                                                                   |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| UI rendering             | Each section renders its heading and landmark; no "pricing", "$" or "testimonial" text; CTA hrefs = `#early-access`                                                         | `components/landing/*.test.tsx`                                         |
| Form validation          | Schema accepts and rejects; client shows field errors; button disabled while sending                                                                                        | `schemas/waitlist.schema.test.ts`, `features/waitlist/*.test.tsx`       |
| Email normalisation      | Case, whitespace, NFC; IDN domain; no Gmail dot or plus folding                                                                                                             | `core/waitlist/normalize-email.test.ts`                                 |
| Duplicates               | Second register = same row; resend throttled to 1 per 10 min                                                                                                                | `db/waitlist/register.db.test.ts`, `services/waitlist/register.test.ts` |
| Token handling           | 32 random bytes; only the hash is stored; constant-time compare                                                                                                             | `services/waitlist/tokens.test.ts`, `db/…/tokens.db.test.ts`            |
| Expiry and single use    | Second use → invalid; expired → invalid; GET on `/verify` changes nothing                                                                                                   | `db/…/verify.db.test.ts`, `e2e/waitlist.spec.ts`                        |
| Enumeration resistance   | Response body, status and headers identical for new, existing, verified and suppressed emails (byte compare); timing kept roughly constant by always doing the same DB work | `apps/marketing/src/app/api/waitlist/route.test.ts` (fake service)      |
| Rate limiting            | Nth request in the window → 202 with no side effect; buckets keyed by HMAC                                                                                                  | `db/…/rate.db.test.ts`, `services/…/register.test.ts`                   |
| Anti-bot                 | Captcha fail → 202, no row; captcha adapter timeout → fail closed                                                                                                           | `services/…/register.test.ts`, `server/turnstile.test.ts`               |
| Database permissions     | `gs_wl_app` can't `SELECT`/`INSERT`/`DELETE` any table directly, can call only the listed functions, and no function returns more than one entry                            | `db/waitlist/roles.db.test.ts` (real PG only)                           |
| Marketing consent        | Opt-in unticked by default; opt-in and opt-out each write an event with the notice version; unsubscribe takes effect at once                                                | `services/…/consent.test.ts`, `db/…/consent.db.test.ts`                 |
| Deletion                 | Confirm deletes the entry, tokens and events; writes a suppression; a later register for that email sends nothing                                                           | `db/…/delete.db.test.ts`                                                |
| Preview email safety     | `EMAIL_MODE=live` outside production throws; `sandbox` drops non-allowlisted recipients                                                                                     | `server/email-sender.test.ts`                                           |
| Mobile and accessibility | axe has 0 serious or critical issues at 375 px and 1280 px in both themes; keyboard-only signup                                                                             | `e2e/a11y.spec.ts`                                                      |
| Arabic layout            | `/ar` has `dir=rtl`; no horizontal overflow; walkthrough arrows follow the reading direction                                                                                | `e2e/rtl.spec.ts`                                                       |
| Server/client imports    | Lint-fixture test (§6.3) and the bundle check                                                                                                                               | `boundaries.test.ts`, `scripts/check-marketing-bundle.mjs`              |
| Claims stay true         | Every proof excerpt still exists in its source file                                                                                                                         | `content/en/proof.test.ts`                                              |

### 10.3 CI

**Before CI-1** (the master plan's path-aware CI): the `check` job picks up marketing automatically:

- `pnpm typecheck`, once `@go-ship/marketing` has a `typecheck` script;
- `pnpm lint` (`eslint .`);
- `pnpm test`, once the vitest include list is updated.

PR-M1 adds a single step after it: `pnpm --filter @go-ship/marketing build && node scripts/check-marketing-bundle.mjs`. Marketing PRs still wait for the full ~15-minute run, so **land CI-1 next to PR-M1**.

**After CI-1:**

| Change                                                | Jobs that run                                                                                                                      | Time    |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------- |
| Only `apps/marketing/**`                              | `fast` + `marketing` (typecheck, lint, vitest for marketing, build, bundle check, Playwright smoke and axe)                        | ≈ 4 min |
| `packages/{schemas,core,db,services}/src/waitlist/**` | **Full suite**: shared packages are never classified as marketing-only, and the waitlist DB tests ride the existing `postgres` job | Full    |
| Anything else                                         | Full suite (unchanged)                                                                                                             | Full    |

The required check stays the single `ci-gate`.

---

## 11. Security requirements

### 11.1 Transport and headers

- Set in `next.config.ts`: HSTS (preload once the domain is final), `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin` and `Permissions-Policy`.
- CSP: `default-src 'self'`; scripts allowed only from self, the theme-script hash and `challenges.cloudflare.com`; `frame-src` limited to Turnstile; `connect-src 'self'`.
- Preview deployments get `X-Robots-Tag: noindex`.

### 11.2 Endpoints

- POST only, `Content-Type` checked, body ≤ 4 KB, Zod-parsed.
- `Origin` must match `NEXT_PUBLIC_SITE_URL`. The one exception is the RFC 8058 unsubscribe, which is token-authorised.
- Uniform responses (§6.2); no stack traces.
- Rate limiting by both HMAC'd IP and HMAC'd email.

### 11.3 Data minimisation

- Stored per person: an email address and enums, nothing more.
- No IP addresses, no user agents, no free-text product ideas.
- Unverified entries are deleted after 30 days, by `wl_register`'s pruning plus a scheduled job.

### 11.4 Honest content (release-blocking)

- **No** pricing, credits, fictional metrics or testimonials. **No** "secure", "production-ready" or success-rate claims.
- The before/after mockups keep a visible "Illustrative example" label.
- **Benefits copy** is rewritten as capability statements, for example:
  - "Plans the rules before code is written";
  - "Generates backend tests that check who can see what";
  - "Holds actions it can't enforce".
- **FAQ:** the pricing question is removed, and "aims to stay connected to your codebase" is labelled as planned.
- **Tool logos:** show tool names by default. Logo use waits for owner decision D-M6. The reference already carries the non-affiliation note, and it's kept.

### 11.5 Secrets

- Secrets come only from the host's environment store. `server/env.ts` is the only reader.
- Nothing secret uses a `NEXT_PUBLIC_*` name.
- The admin database URL never leaves the operator's machine.

### 11.6 Isolation

The bundle check plus lint guarantee that no held compiler capability, AI client or project data path exists in the marketing deployment.

---

## 12. Ordered implementation phases

| Phase                               | Content                                                                                                                                                                                                                                           | Depends on                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| **M0** Architecture approval        | This plan + master-plan/ADR corrections (§2.3); owner decisions D-M1…D-M8                                                                                                                                                                         | —                                 |
| **M1** Marketing foundation         | App scaffold, tokens, fonts, theme, layout shell, site config, boundary lint + tests, vitest include, CI build step, reference HTML committed                                                                                                     | M0                                |
| **M2** Landing page                 | All 10 sections from content files; tabs/walkthrough island; technical proof with sourced excerpts; early-access section (form disabled until M5)                                                                                                 | M1                                |
| **M3** Waitlist domain              | `schemas/waitlist.schema.ts`; `core/waitlist/*` (normalise, status machine, token purposes and expiry, consent rules); subpath export                                                                                                             | M0 (not M1)                       |
| **M3B** NestJS foundation (ADR-005) | `apps/api` scaffold, config, health, versioning, validation, errors, logging, DI, OpenAPI, boundaries, test project (`docs/plans/api-architecture.md` §11)                                                                                        | ADR-005 approval                  |
| **M4** Waitlist Postgres            | Migrations, functions, roles, repository, migrate script, db tests                                                                                                                                                                                | M3                                |
| **M5** Waitlist backend + flow      | `services/waitlist/*` with ports; **(ADR-005)** `apps/api` waitlist module (controllers, adapters, guards); marketing form, verify, manage, unsubscribe and delete pages calling the API; admin CLI (stats, export, delete)                       | M1, M3, M3B, M4, D-M2, D-M3, D-M4 |
| **M6** Launch readiness             | Privacy, terms and security pages; Arabic routes; SEO, OG, sitemap, robots; analytics + Sentry; Playwright + axe in CI; deploy config + ignored-build script; deliverability (SPF, DKIM, DMARC); restore drill; launch checklist (master plan §8) | M2, M5, D-M1, D-M5                |
| **M7** Private-beta invite bridge   | `invite_claims` migration, invite functions, CLI batch + email, app redemption (in `apps/web`)                                                                                                                                                    | Track B: B2.1, B2.2, B5.1         |

None of M1–M6 depends on any C-track (compiler) milestone.

## 13. Dependencies and parallel work

```
M0 ─┬─► M1 ─┬─► M2 ───────────────┐
    │       └──────────┐          ├─► M6 ─► LAUNCH
    └─► M3 ─► M4 ──────┴─► M5 ────┘
                                   (later) Track B ─► M7
CI-1 (master plan) ── any time; best merged with or right after M1
```

- **Parallel:** M2 ∥ M3 ∥ M4 (M4 needs only M3's types); the M6 legal copy and DNS work ∥ M2–M5; CI-1 ∥ everything.
- **Merge points:** M5 needs M1 + M4. M6 needs M2 + M5.
- **File-overlap rule:** M2 touches only `apps/marketing/src/{components,content,styles,app/page.tsx}`. M3 and M4 touch only `packages/*/src/waitlist` + `package.json` exports. They never conflict.

---

## 14. PR breakdown

| PR                | Scope                                                                                                                                                           | Expected files                                                                                                                                                                                                                                                                                                                                                       | Depends on         | Required tests                                                                                    | Done when                                                                            | Risk / rollback                      |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------ |
| **PR-M0**         | Docs                                                                                                                                                            | `docs/plans/marketing-app-architecture.md`, edits to `docs/plans/go-ship-saas-launch-master-plan.md` and `docs/adr/004-saas-launch-architecture.md`                                                                                                                                                                                                                  | —                  | Prettier                                                                                          | Owner approves                                                                       | None / revert                        |
| **PR-M1**         | Foundation (§17)                                                                                                                                                | See §17                                                                                                                                                                                                                                                                                                                                                              | M0                 | §17                                                                                               | §17                                                                                  | Low / revert                         |
| **PR-M2a**        | Static sections: hero + artifacts, tool compatibility, benefits, FAQ (`details`), early-access shell (form disabled), footer                                    | `src/components/landing/{hero,hero-artifacts,tool-compatibility,benefits,faq,early-access}.tsx`, `src/components/ui/{chip,demo-label,tool-logo}.tsx`, `src/content/en/{home,faq,early-access}.ts`, `src/styles/landing.css`, `src/app/page.tsx`, `*.test.tsx`                                                                                                        | M1                 | Render tests; no pricing or metrics text; CTA targets                                             | Lighthouse locally ≥ 95 (a11y); reduced motion works                                 | Low / revert                         |
| **PR-M2b**        | Interactive How It Works + before/after + technical proof                                                                                                       | `src/components/ui/{tabs,code-panel,artifact-card}.tsx`, `src/components/landing/{how-it-works,walkthrough,before-after,requirement-table,technical-proof}.tsx`, `src/content/en/{walkthrough,showcase,proof}.ts`, `public/proof/*`, `src/content/en/proof.test.ts`                                                                                                  | M2a                | Tabs keyboard test (render + handler unit); proof excerpts verbatim; "Illustrative" label present | First-load JS ≤ 80 KB                                                                | Low / revert                         |
| **PR-M3**         | Waitlist domain                                                                                                                                                 | `packages/schemas/src/waitlist.schema.ts` (+ export in index), `packages/core/src/waitlist/{normalize-email,status,tokens,consent,index}.ts` + tests, `packages/core/package.json` (`"./waitlist"` export), `eslint.config.mjs` (waitlist-folder blocks)                                                                                                             | M0                 | Unit tests for every rule; lint fixtures for the new blocks                                       | Full CI green                                                                        | Low / revert                         |
| **PR-M3B**        | NestJS foundation (ADR-005)                                                                                                                                     | `apps/api/**`, `scripts/check-api-bundle.mjs`, `eslint.config.mjs`, `vitest.config.ts`, lockfile — see `docs/plans/api-architecture.md` §11                                                                                                                                                                                                                          | M0, ADR-005        | §11.3 of the API plan                                                                             | Local checks + `ci:local --full` green                                               | Low / revert                         |
| **PR-M4**         | Waitlist Postgres                                                                                                                                               | `packages/db/src/waitlist/{client,repo,index}.ts`, `migrations/0001_waitlist_init.sql` + `.down.sql`, `migrations/0002_functions_roles.sql`, `test-db.ts`, `*.db.test.ts`, `packages/db/package.json` (`postgres` dep, `"./waitlist"` export), `scripts/waitlist/migrate.ts`                                                                                         | M3                 | Register, verify, rate, consent, delete and roles db tests (roles on real PG)                     | `postgres` job green with `GO_SHIP_REQUIRE_PG`; migration up/down/up tested          | Medium (roles) / separate DB, revert |
| **PR-M5a**        | **(ADR-005: HTTP, adapters and env move to `apps/api/src/modules/waitlist/**`; no `apps/marketing/src/{server,app/api}`)** Service + register/verify end to end | `packages/services/src/waitlist/{ports,register,verify,tokens,index}.ts` + tests, `packages/services/package.json` export, `apps/marketing/src/server/{env,waitlist,email-sender,turnstile,request-meta,http}.ts` + tests, `src/app/api/waitlist/{route,verify/route}.ts` + tests, `src/features/waitlist/**`, `src/app/verify/page.tsx`, `src/content/emails/en.ts` | M1, M4             | Enumeration, captcha, rate, preview-email safety, GET-is-safe                                     | `WAITLIST_ENABLED=false` default; works against the preview DB with `EMAIL_MODE=log` | Medium / flag off, revert            |
| **PR-M5b**        | **(ADR-005: endpoints in `apps/api`)** Preferences, unsubscribe, deletion, admin CLI                                                                            | `services/waitlist/{preferences,unsubscribe,deletion}.ts`, `api/waitlist/{preferences,unsubscribe,delete}/route.ts`, `app/{manage,unsubscribe}/page.tsx`, `features/waitlist/components/{manage-form,unsubscribe-confirm}.tsx`, `scripts/waitlist/{stats,export,delete}.ts`                                                                                          | M5a                | Consent, deletion and suppression tests; RFC 8058 one-click                                       | CLI dry-run by default; refuses non-admin URLs                                       | Medium / revert                      |
| **PR-M6a**        | Legal, SEO, Arabic                                                                                                                                              | `app/{privacy,terms,security}/page.tsx`, `app/ar/**`, `content/ar/**`, `content/emails/ar.ts`, `lib/seo.ts`, `app/{sitemap,robots,opengraph-image}.*`                                                                                                                                                                                                                | M2b, D-M1, counsel | Type-level AR parity; e2e RTL                                                                     | Counsel sign-off recorded                                                            | Low / revert                         |
| **PR-M6b**        | Launch operations                                                                                                                                               | `e2e/*.spec.ts`, `playwright.config.ts`, `scripts/check-marketing-bundle.mjs` (full rules), `scripts/vercel/ignore-marketing.sh`, CI `marketing` job additions, Sentry config, analytics snippet, `docs/plans/marketing-launch-checklist.md`                                                                                                                         | M5b, M6a, CI-1     | axe, mobile, flow e2e against preview                                                             | Master plan §8 launch gate fully evidenced                                           | Low / host rollback                  |
| **PR-M7** (later) | Invite bridge                                                                                                                                                   | `db/waitlist/migrations/0003_invites.sql`, `services/waitlist/invite.ts`, `scripts/waitlist/{invite,reconcile-invites}.ts`, `apps/web` redemption (Track B PR)                                                                                                                                                                                                       | Track B            | Idempotency, email-match, recovery                                                                | Beta gate (master plan §9)                                                           | Medium / stop issuing invites        |

**Rule:** no PR mixes landing UI with database or service code. M5a is the only PR that connects them, and it adds no new UI sections.

---

## 15. Decisions requiring owner approval

| ID   | Decision                                                                     | Recommendation                                                |
| ---- | ---------------------------------------------------------------------------- | ------------------------------------------------------------- |
| D-M1 | Final name and domain                                                        | Keep everything configurable; decide before M6 (DNS, email)   |
| D-M2 | Waitlist Postgres provider                                                   | **Neon** (branch per preview)                                 |
| D-M3 | Email provider                                                               | **Postmark** (Resend is acceptable)                           |
| D-M4 | Bot protection                                                               | **Cloudflare Turnstile**                                      |
| D-M5 | Marketing host                                                               | **Vercel**                                                    |
| D-M6 | Third-party tool logos                                                       | **Names only** at launch; logos after a trademark-use check   |
| D-M7 | Arabic at launch                                                             | Structure now, Arabic copy in M6 **before** any KSA promotion |
| D-M8 | Profile questions after verification (use case, AI tool)                     | Yes, optional, enums only                                     |
| D-M9 | **(ADR-005)** API host for `apps/api`                                        | Same provider as the app host (master plan D-7, D-13)         |
| —    | Approve the §11.4 copy rules and removing the benchmark and pricing sections | Yes                                                           |

---

## 16. Non-goals

- Pricing, checkout, credits or billing.
- Testimonials, logos of customers, metrics.
- A web admin panel (a CLI is enough).
- Any login on the marketing site.
- A CMS (copy stays in typed files).
- Blog or `docs.` site.
- ~~NestJS, Express, Fastify or any standalone API server.~~ (Reversed by ADR-005: the backend is `apps/api`.)
- Edge runtime.
- Static export.
- Middleware-based i18n.
- Any change to `apps/web`, `apps/mcp-server`, product auth, the SQLite database or the compiler (`packages/core/src/backend/**`).
- A production deployment as part of these PRs. Launch is its own step after M6.
- Paid AI calls.

---

## 17. First implementation PR: PR-M1 "Marketing foundation"

**Scope:** an empty, branded, accessible shell that builds, lints, tests and enforces its boundaries. No sections beyond the header, a placeholder hero line and the footer. No waitlist code.

### Files

| File                                                                                                      | Purpose                                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/marketing/package.json`                                                                             | `@go-ship/marketing`; scripts `dev`, `build`, `start`, `typecheck`; deps `next ~16.4.6`, `react ^19.3.1`, `react-dom`, `server-only`, `@go-ship/schemas`; devDeps `tailwindcss ^4.3.3`, `@tailwindcss/postcss`, `@types/react`, `@types/react-dom` |
| `apps/marketing/next.config.ts`                                                                           | `transpilePackages: ['@go-ship/schemas']`; security headers; `poweredByHeader: false`                                                                                                                                                              |
| `apps/marketing/tsconfig.json`                                                                            | Mirrors `apps/web/tsconfig.json`                                                                                                                                                                                                                   |
| `apps/marketing/postcss.config.mjs`                                                                       |                                                                                                                                                                                                                                                    |
| `apps/marketing/public/favicon.svg`                                                                       | Logo mark from the reference                                                                                                                                                                                                                       |
| `apps/marketing/src/app/layout.tsx`                                                                       | `lang`/`dir`, `next/font` (Newsreader, Inter), theme no-flash script, `metadataBase` from site config                                                                                                                                              |
| `apps/marketing/src/app/page.tsx`                                                                         | Shell: header, a temporary hero heading, footer                                                                                                                                                                                                    |
| `apps/marketing/src/app/not-found.tsx`                                                                    |                                                                                                                                                                                                                                                    |
| `apps/marketing/src/components/layout/{site-header,site-footer,skip-link,header-scroll,theme-toggle}.tsx` |                                                                                                                                                                                                                                                    |
| `apps/marketing/src/components/ui/{button,section,kicker,icons}.tsx`                                      |                                                                                                                                                                                                                                                    |
| `apps/marketing/src/content/{types,site}.ts`                                                              |                                                                                                                                                                                                                                                    |
| `apps/marketing/src/lib/{site-config,locale}.ts`                                                          |                                                                                                                                                                                                                                                    |
| `apps/marketing/src/styles/globals.css`                                                                   | All reference tokens, light and dark, mapped into `@theme`                                                                                                                                                                                         |
| `apps/marketing/src/components/layout/site-header.test.tsx`, `src/lib/site-config.test.ts`                | Render and config tests                                                                                                                                                                                                                            |
| `apps/marketing/src/boundaries.test.ts`                                                                   | ESLint fixture test                                                                                                                                                                                                                                |
| `eslint.config.mjs`                                                                                       | Marketing blocks (§6.3)                                                                                                                                                                                                                            |
| `vitest.config.ts`                                                                                        | Include `apps/marketing/src/**/*.test.{ts,tsx}`; `esbuild.jsx = 'automatic'`                                                                                                                                                                       |
| `.github/workflows/ci.yml`                                                                                | `check` job: add the marketing build step and `node scripts/check-marketing-bundle.mjs`                                                                                                                                                            |
| `scripts/check-marketing-bundle.mjs`                                                                      | M1 rules: no `@anthropic-ai`, `node:sqlite`, `DatabaseSync`, `GO_SHIP_`                                                                                                                                                                            |
| `docs/design/landing-reference.html`                                                                      | Committed copy of the reference                                                                                                                                                                                                                    |
| `pnpm-lock.yaml`                                                                                          |                                                                                                                                                                                                                                                    |

### Acceptance criteria

- `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint` and `pnpm test` are green.
- `pnpm --filter @go-ship/marketing build` succeeds, with `/` rendered as static.
- `boundaries.test.ts` proves all of these produce lint errors:
  - `@go-ship/services`, `@go-ship/services/anything-else`, `@go-ship/db`, `@go-ship/ai`, `@go-ship/core`, `node:sqlite`, `@anthropic-ai/sdk`;
  - `@/server/*` from a component.

  It also proves `@go-ship/schemas` is allowed.

- The bundle check passes, and fails on a planted forbidden string (tested).
- Both themes render. The toggle persists with no flash (manual check recorded in the PR). With `dir="rtl"` set on `<html>`, the header and footer mirror correctly.
- Keyboard: the skip link works and focus is visible. `prefers-reduced-motion` disables transitions.
- The brand and URLs change via env alone (`site-config.test.ts`).
- **No** file under `apps/web`, `apps/mcp-server` or `packages/**` changes, apart from root lint, vitest and CI config.
- Full CI green.

**Risk:** low. It's additive, and nothing is deployed. **Rollback:** revert the PR.

---

## Recommendation

- **Architecture:** a Next.js `apps/marketing` with a function-only, isolated waitlist Postgres database. Waitlist logic sits in `waitlist` subpaths of the existing packages, guarded by lint, `server-only` and a bundle check. No new frameworks, and the product app is untouched.
- **First PR:** PR-M1 (§17), ideally merged next to CI-1 so later marketing PRs run in about 4 minutes.
- **GO / NO-GO: GO** to start development with PR-M0 and then PR-M1. M2, M3 and M4 can follow in parallel. M5 waits on owner decisions D-M2, D-M3 and D-M4.
