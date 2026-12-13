# Go Ship — Prototype Build Plan (V0.1)

> Scope: from **Idea → Requirements Discovery (Grill Up) → Frontend Implementation Prompt**.
> Each stage below will later get its own detailed requirements doc. Right now the priority is
> **Stage 1 (Input)**: every piece of information the user gives must enter the system fully and correctly.

---

## Guiding rules for the whole build

1. **One source of truth** — everything (input, answers, decisions) lives in a single `Project` object (the Blueprint). Every UI panel reads from it; nothing is stored only in chat text.
2. **Tool-agnostic core, tool-aware output** — requirements are stored neutrally; tool-specific wording only appears at prompt generation.
3. **Nothing is lost** — raw user input is always kept verbatim alongside the AI's interpretation, so we can re-process it later.
4. **Every AI step is visible and editable** — the user can see and correct what the AI understood.

---

## Codebase Architecture & Rules (applies to every stage)

**Principle:** strict separation of concerns. **UI never contains business logic; logic never contains UI.** Every layer has one job and depends only on layers below it.

### Monorepo layout (pnpm workspaces + Turborepo)

```
go-ship/
├── apps/
│   ├── web/                    # Next.js — presentation ONLY
│   │   └── src/
│   │       ├── app/            # routes/pages: compose features, no logic
│   │       ├── features/       # one folder per feature (project-input, grill-up, blueprint, tool-select, prompt-output)
│   │       │   └── <feature>/
│   │       │       ├── components/   # dumb, presentational (props in → JSX out)
│   │       │       ├── containers/   # wire hooks → components
│   │       │       ├── hooks/        # UI state + calls to api client
│   │       │       └── index.ts      # public exports only
│   │       ├── components/ui/  # shared design system (shadcn), zero domain knowledge
│   │       ├── lib/api-client/ # typed fetch wrappers for API routes
│   │       └── styles/         # tokens, theme, globals
│   │   └── app/api/            # thin route handlers: validate → call service → return
│   └── mcp-server/             # MCP wrapper ONLY: tool defs → call services
│       └── src/{tools,resources,server.ts}
├── packages/
│   ├── schemas/       # Zod schemas + inferred types (single source of truth for data shapes)
│   ├── core/          # pure domain logic, no I/O: blueprint merge/diff, completeness, coverage, contradictions, tool rules, prompt assembly
│   ├── services/      # use-cases orchestrating core + ai + db (createProject, extractBlueprint, grillNext, generatePrompt)
│   ├── ai/            # LLM client, prompt templates (.md files), response parsing/validation, retries
│   ├── db/            # repositories + migrations; only package that touches the database
│   ├── content/       # question bank (per project type), tool profiles, prompt section templates — data, not code
│   └── config/        # shared tsconfig, eslint, prettier, env validation
├── tests/{e2e,fixtures/sample-ideas}
├── docs/              # PLAN.md, per-stage requirement docs, ADRs (docs/adr/NNN-*.md)
└── .claude/skills/    # project skills (see below)
```

### Dependency rules (enforced by eslint `import/no-restricted-paths` / dependency-cruiser in CI)

```
schemas ← core ← services ← (web api routes | mcp-server)
            ai, db, content ← services
web UI → lib/api-client → api routes   (UI never imports services/db/ai)
```

- `core` is pure: no network, no DB, no `Date.now()`/randomness without injection → 100% unit-testable.
- `components/` never fetch data, never import from `services`, never hold business rules.
- AI prompt text lives in `packages/ai/prompts/*.md`, never inline in code.
- Questions, tool profiles, templates live in `packages/content` as data (JSON/YAML/MD).
- Styling only via Tailwind classes + design tokens; no inline style objects with logic.

### Code standards

- TypeScript `strict`, no `any`; all external data parsed with Zod at the boundary.
- One responsibility per file; soft limit ~200 lines per file, ~40 per function.
- Naming: `kebab-case` files, `PascalCase` components, `camelCase` functions, `useX` hooks, `*.service.ts`, `*.repo.ts`, `*.schema.ts`, `*.test.ts` next to the file.
- Features expose a public API via `index.ts`; no deep imports into another feature.
- Errors: typed `Result`/domain errors in core & services; mapped to HTTP/MCP errors only at the edge.
- Tests: unit (core), integration (services with fake AI + test DB), contract (MCP tools), e2e (Playwright on web).
- CI gate: typecheck, lint (incl. boundary rules), tests, format — must pass before merge.
- Architectural decisions recorded as ADRs.

### Project skills (`.claude/skills/`) — used by AI coding sessions building Go Ship

| Skill                  | Use when                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------- |
| `go-ship-architecture` | creating/moving any file; checks layer, folder, naming, dependency rules                    |
| `go-ship-feature`      | adding a new feature end-to-end (schema → core → service → api/mcp → UI) in the right order |
| `go-ship-mcp-tool`     | adding/changing an MCP tool (thin wrapper, schema, contract test)                           |
| `go-ship-grill-up`     | the enhanced "grill me" method: how Grill Up questions are designed, ordered and stored     |
| `go-ship-ai-prompts`   | writing/changing LLM prompt templates and their output schemas                              |
| `go-ship-review`       | pre-commit self-review against all of the above                                             |

`CLAUDE.md` at the repo root summarizes the non-negotiable rules and points to these skills.

---

## Stage 0 — Foundation (setup)

**Goal:** a running web app skeleton the other stages plug into.

| Item                | Decision                                                                      |
| ------------------- | ----------------------------------------------------------------------------- |
| Frontend            | Next.js (React + TypeScript) + Tailwind + shadcn/ui                           |
| AI                  | Claude API via a server route (keys never in the browser)                     |
| Storage (prototype) | Local DB (SQLite/Supabase) — projects must survive refresh                    |
| Auth                | Simple email/magic link or none (prototype); one user = many projects         |
| Logging             | Store every AI request/response per project (needed for the validation pilot) |

**Deliverables**

- Monorepo scaffolded exactly per _Codebase Architecture_ above, with boundary lint rules + CI gate active from day one.
- App shell: Home → New Project → Workspace (Grill Up) → Tool Selection → Prompt Output.
- `Project` data model (see Stage 1) + versioning (every change creates a new Blueprint version).
- Event log table: `project_id, stage, input, output, model, tokens, timestamp`.

**Done when:** a user can create a project, refresh the page, and find it saved.

---

## Stage 0.5 — MCP Connection (test the engine before the UI)

**Goal:** expose Go Ship's core logic as an **MCP server** so we can run and verify the full flow from Claude (Claude Desktop / Claude Code) before the website UI is built. The website later calls the same core functions — one engine, two front doors.

**Architecture**

```
packages/{schemas,core,services,ai,db,content}  ← the engine
apps/mcp-server  ← thin MCP wrapper over services (TypeScript MCP SDK, stdio + HTTP)
apps/web         ← Next.js app, calls the same services via API routes
```

**MCP tools (prototype)**

| Tool                  | Purpose                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------- |
| `create_project`      | name, idea text, type, expertise, URLs → saves raw input verbatim, returns `project_id` |
| `get_raw_input`       | returns the stored input exactly as submitted (integrity check)                         |
| `extract_blueprint`   | runs AI Understanding → validated JSON Blueprint                                        |
| `confirm_blueprint`   | apply user edits / confirm or reject inferred items                                     |
| `grill_next_question` | next question + recommended answer + coverage section                                   |
| `grill_answer`        | submit answer → returns Blueprint diff + updated coverage                               |
| `get_blueprint`       | current Blueprint + version + completeness                                              |
| `recommend_tool`      | rule-based tool recommendation with reason                                              |
| `generate_prompt`     | tool-optimized frontend prompt + coverage report                                        |

**MCP resources:** `project://{id}/blueprint`, `project://{id}/raw-input`, `project://{id}/log`.

**Verification checklist ("working perfectly")**

- Round-trip test: `create_project` → `get_raw_input` returns byte-identical text (incl. long, Arabic/RTL, emoji, lists).
- All tool inputs/outputs validated by the same shared schemas (Zod) the website uses.
- Every tool returns clear errors (invalid input, AI failure, unknown project) — never partial silent saves.
- Full end-to-end run via MCP on the ~20 sample ideas: input → Blueprint → Grill Up → prompt.
- Automated tests call the MCP server directly (MCP Inspector + scripted test client).
- Every call is written to the event log.

**Done when:** the full Idea → Blueprint → Grill Up → Prompt flow works through MCP alone and passes the checklist. Only then do we build the web screens on top.

---

## Stage 1 — Project Input (CURRENT FOCUS)

**Goal:** capture the user's idea completely and turn it into a structured starting Blueprint without losing or distorting anything.

### 1.1 Input form

- **Project name** (required, 3–80 chars).
- **Idea description** (required, free text, min ~30 chars, max ~10,000; live character count; no silent truncation — warn instead).
- **Project type**: Landing Page / Web Application / SaaS Dashboard / Other / Not sure.
- **User expertise level**: Non-technical / Semi-technical / Vibe coder (drives Grill Up depth).
- **Existing project?** New idea / Already have something built (+ short description of what exists).
- **Optional now, structured for later:** reference URLs (list, validated format), file attachments (stored, not yet analyzed), inspiration notes ("like X but for Y").
- **Preferred AI coding tool** (optional here, can decide in Stage 3).

### 1.2 Input integrity (making sure it enters "fully and right")

- Save the **raw input verbatim** before any AI processing.
- Draft autosave every few seconds (no lost text on refresh/close).
- Normalize safely: trim whitespace, keep line breaks, lists and emojis; preserve non-English text (UTF-8, RTL support for Arabic).
- Front- and back-end validation with the same rules (shared schema, e.g. Zod).
- Clear error/loading/success states; submit button disabled while processing; retry on AI failure without re-typing.
- Size guard: if text is too long for one AI call, chunk it — never cut it.

### 1.3 AI Understanding (extraction)

The AI reads the raw input and returns **structured JSON** (validated against a schema; re-ask if invalid):

```
summary            — 2–3 sentence restatement
goals[]            — business/product objectives
target_users[]     — personas with needs
core_features[]    — each: name, description, priority (must/should/could), source: "user" | "inferred"
pages[]            — screens mentioned or implied
user_flows[]       — key journeys
constraints[]      — budget, time, brand, tech preferences
assumptions[]      — things the AI guessed (always flagged)
open_questions[]   — gaps → become the seed for Grill Up
completeness       — score per section (0–100) + overall
```

Rule: **every extracted item is tagged `user` (said explicitly) or `inferred` (AI guess)**. Inferred items are shown differently and must be confirmed in Grill Up.

### 1.4 "Did I understand you?" confirmation screen

- Show the extracted Blueprint side-by-side with the original text.
- User can edit, delete, or add any item, and mark AI assumptions as correct/wrong.
- Only after confirmation does the project move to Grill Up.

### 1.5 Acceptance criteria

- 100% of submitted text is stored verbatim and retrievable.
- Every sentence of input that contains a requirement maps to at least one Blueprint item (spot-checked on a test set of ~20 sample ideas, incl. short/vague, long/detailed, non-English).
- No inferred item is presented as user-stated.
- AI output always passes schema validation before saving.

---

## Stage 2 — Grill Up (Requirements Discovery)

**Goal:** turn the starting Blueprint into a complete, confirmed set of frontend requirements.

### 2.1 Base: the "grill me" skill

The original skill: interview the user relentlessly, **one question at a time**, walk down each branch of the decision tree, resolve dependencies between decisions in order, and **give a recommended answer with every question**.

### 2.2 Go Ship enhancements

| Enhancement                    | What it adds                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Hybrid question bank**       | Predefined core questions per project type (Landing / Web App / SaaS) + AI follow-ups generated from gaps and previous answers.                                                                                                                                                                                             |
| **Coverage map**               | Questions organized by the frontend prompt sections: pages & structure, navigation & journeys, UI/UX direction, components, interactions & business rules, forms & validation, states (loading/empty/error/success), responsiveness, mock data, code organization. Grill Up keeps going until each section is "sufficient". |
| **Expertise-adaptive**         | Non-technical: plain language, multiple-choice + "recommend for me". Vibe coder: denser, technical options.                                                                                                                                                                                                                 |
| **Recommended answer + "why"** | Every question offers a default the user can accept in one click (keeps it fast).                                                                                                                                                                                                                                           |
| **Answer formats**             | Single/multi choice, free text, yes/no, "skip / not sure" (stored as an open item, not silently guessed).                                                                                                                                                                                                                   |
| **Challenge mode**             | AI flags contradictions ("you said no login, but users save favorites"), unrealistic scope, and missing flows.                                                                                                                                                                                                              |
| **Priority ordering**          | Ask blocking/high-impact questions first; stop early when the Blueprint is good enough (user can always "go deeper").                                                                                                                                                                                                       |
| **Question budget**            | Target ~10–25 questions; progress bar per coverage section.                                                                                                                                                                                                                                                                 |
| **Edit any past answer**       | Changing an answer re-evaluates dependent items and questions.                                                                                                                                                                                                                                                              |

### 2.3 Workspace layout

- **Left — Conversation panel:** current question, recommended answer, quick options, history.
- **Right — Live Project Blueprint:** sections update instantly after each answer; newly changed items highlighted; user-flow diagram (Mermaid) regenerated; completeness meter.

### 2.4 Acceptance criteria

- Each answer updates the Blueprint within one turn, traceable (`answer_id → items changed`).
- All `inferred` items from Stage 1 are confirmed, corrected, or explicitly left open.
- Every coverage section reaches "sufficient" or is explicitly accepted as "simulate/skip" by the user.
- Contradictions are detected on a seeded test set.

---

## Stage 3 — Tool Selection & Technical Guidance

**Goal:** pick the target AI coding tool and frontend stack.

- User chooses a tool (Lovable, Replit, Base44, Bolt, v0, Codex, Claude Code, Cursor…) or asks for a recommendation.
- **Rule-based recommender (prototype):** inputs = project type, expertise, need for code ownership, complexity → recommended tool + 1–2 sentence reason + alternatives.
- Tool profile file per tool (capabilities, preferred stack, prompt-length limits, known weaknesses) — this drives Stage 4.
- User can override any recommendation.

**Done when:** project has `target_tool` + `stack` with a stored reason.

---

## Stage 4 — Tool-Optimized Prompt Generation

**Goal:** produce one comprehensive frontend implementation prompt.

- Template = fixed section skeleton (covering all frontend coverage areas) + tool profile adjustments (tone, structure, stack, phasing, length).
- Includes: overview, pages & routes, navigation, design direction, components, interactions & rules, forms & validation, all UI states, responsive rules, mock data, file structure, "do not" list, acceptance checklist.
- Option to split into phased prompts when the tool works better step-by-step.
- Output view: rendered + raw markdown, one-click copy, download `.md`, regenerate section, prompt version history.
- Self-check pass: every confirmed Blueprint item appears in the prompt (coverage report shown to the user).

---

## Stage 5 — Build & Validate (support for the pilot)

**Goal:** let us measure Go Ship's value against baselines.

- Experiment record per run: participant type, project type, approach (A/B/C), tool, time spent, iterations, cost.
- Scoring form (quality out of 100 per evaluation framework) for blind reviewers.
- Export results (CSV) for the Go / Iterate / No-Go decision.

---

## Build status

| Milestone                        | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0 Skeleton                      | ✅ Done — monorepo, layer lint rules, CI, SQLite + versioned Blueprints, event log, web shell (project list, idea form with shared validation + autosave, project page)                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| M0.5 MCP engine                  | ✅ Done — 11 MCP tools + 3 resources; contract, integrity (byte-identical round-trip incl. Arabic/emoji/10k chars) and end-to-end tests on 6 sample ideas; real Claude client + offline fake                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| M1 Input (web, minimal)          | ✅ Analyze idea → "Did I understand you?" review (confirm/reject AI guesses) → start Grill Up. Detailed Stage 1 requirements still to write                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| M2–M3 Grill Up                   | ✅ Done — question order conflicts → AI assumptions → coverage → follow-ups; prefilled confirmations for what the Blueprint already knows; project-tailored recommendations (AI); per-question Blueprint mapping + duplicate protection; contradiction detection (challenge questions, cannot be skipped); edit past answers with dependent-answer review; "go deeper"; web workspace (conversation + live Blueprint, mobile tabs). 44 tests                                                                                                                                                                                                    |
| Module 01 Input (spec v1)        | ✅ Chat input (multiple messages, edit with original kept), Website / Web Application with AI suggestion that never overrides the user, URL fetch with SSRF guard + warnings, attachments (PNG/JPG/WEBP/PDF/DOCX/TXT/MD, magic-byte checks, text extraction, images to the AI), background analysis with stale-result guard, short acknowledgment + Refine my idea / Add more details, Arabic/English + RTL, prototype sign-in with per-user projects                                                                                                                                                                                           |
| Grill Up v2 (grill-me)           | ✅ Design-tree rounds (≤4, numbered, recommendation per question, "yes" accepts), AI interviewer prompt with product-specific questions, review-first (conflicts → guesses), non-technical users never see technical questions, partial answers, shared-understanding ending, "Ask me more"; side-by-side conversation + Project Summary                                                                                                                                                                                                                                                                                                        |
| Module 02 Grill Up (spec v1.1)   | ✅ Five critical topics (covered / partial / missing / conflicting), one question at a time, keep-which review of AI suggestions, "not sure" → proposed default to confirm, AI-generated modules & journeys (confirmed ones preserved), structure confirmation, readiness assessment → "Core Product Blueprint Ready" with Continue to Tech Stack / Explore More Details (user-controlled, acknowledge to continue with gaps), Live Blueprint A–E with direct editing that drops resolved questions, Module 03 hand-off (`get_product_blueprint`), Tech Stack entry page. 105 tests                                                             |
| Module 03 Tech Grill (spec v1.0) | ✅ Five mandatory questions (maturity, scale, budget, AI tool, preferences) one at a time, prefilled from earlier modules, never skippable, "Not sure / Recommend for me" valid; relevant optional questions (AI-written when available, templates offline) with Skip and Continue with Recommendations; detail-level switch; rule-based simple-first stack recommendation with reasons and Now/Future scope (no microservices, budget-aware); customize with compatibility/complexity warnings; Accept → confirmed Technical Blueprint feeds the frontend prompt (Technical Setup / Planned for Later / Assumptions). 124 tests                |
| Vibe-coder value pack            | ✅ Host mode (the MCP assistant does the AI work — no API key; provider auto-selected from env); build phases (foundation → journeys → features → polish, each with "Done when" checks); project files export (CLAUDE.md / .cursor/rules / AGENTS.md / replit.md / PROJECT_KNOWLEDGE.md, each with the folder structure and mobile rules, + docs/spec.md + docs/phases.md); follow-up loop (feedback → targeted prompt; new features join the Blueprint). 135 tests                                                                                                                                                                             |
| Design Direction (UI UX Pro Max) | ✅ After Tech Stack accept: 3 design options (recommended / alternative / from your look & feel) built from UI UX Pro Max data (192 product types, 50 styles, 74 font pairings, 109 UX rules; MIT). Go Ship adds WCAG AA contrast fixing, dark mode, Arabic fonts for RTL, synonyms + generic-word filtering for matching, and customization (colors, fonts, mode). The design feeds the prompt (Design System section with CSS tokens), Phase 1 (tokens + fonts) and the last phase (UI checklist), and export writes a project UI/UX skill (`.claude/skills/ui-ux/SKILL.md`, `.cursor/rules/ui-ux.mdc` or `docs/design-system.md`). 149 tests |
| Build-check loop                 | ✅ `check_build` (MCP, local only) reads the user's project after each phase and checks it against the Blueprint, the phase "Done when" list and the design system: missing/unlinked pages, loading/empty/error states, off-palette colors (nearest token suggested), fonts, RTL, out-of-scope backend packages, features/journey steps; optional AI review settles what a scan cannot prove (never overrides a static fail). Returns findings with file:line evidence, a score and one fix prompt — or the next phase when it passes. History on the web (read-only).                                                                          |

## Delivery order (milestones)

| #        | Milestone            | Contents                                                             |
| -------- | -------------------- | -------------------------------------------------------------------- |
| M0       | Skeleton             | Stage 0                                                              |
| **M0.5** | **MCP engine**       | **Stage 0.5: core logic + MCP server + verification checklist**      |
| **M1**   | **Input done right** | **Stage 1 via MCP first, then web form + confirmation screen**       |
| M2       | Grill Up MVP         | Question bank for 3 project types, one-question loop, live Blueprint |
| M3       | Grill Up enhanced    | Adaptivity, challenge mode, diagrams, edit-past-answers              |
| M4       | Tool + Prompt        | Stages 3 & 4                                                         |
| M5       | Pilot-ready          | Stage 5, polish, logging review                                      |

## Phase 2 — Backend generation for users' apps

Decision record: `docs/adr/002-backend-generation.md`. One versioned **Backend Contract** drives
the SQL, RLS, pgTAP tests, OpenAPI, frontend adapters and backend phase prompts; only one AI call
drafts it, the rest is compiled by code. Verification must execute (CI Postgres; imported results
for user repos). MVP = Supabase target.

| #   | Milestone                       | Contents                                                                                  | Status  |
| --- | ------------------------------- | ----------------------------------------------------------------------------------------- | ------- |
| B0  | Architecture & baseline         | ADR-002, tool backend capabilities (`tool-profiles.json` → `backend`), Postgres job in CI | ✅ Done |
| B1  | Contract & capability planning  | Contract schema, capability analyzer, target selection, AI draft + cache with history     | ✅ Done |
| B2  | Database & domain validation    | 12 validation passes, SQL + RLS + transactional functions, pgTAP, run on CI Postgres      | ✅ Done |
| B3  | API contracts & backend prompts | OpenAPI, adapter map, backend phases, security controls (ASVS 5.0 / API Top 10), skills   | ✅ Done |
| B4  | Web, MCP, exports               | `backend_plan`, `generate_backend_prompt`, backend ZIP, web Backend step                  | ✅ Done |
| B5  | Build Check verification        | 5 statuses, backend checks, imported test results, phase-aware scope                      | ✅ Done |
| B6  | Frontend integration & samples  | Connect-frontend phase; travel, perfume store, barber, marketplace end to end             | Next    |
| B7  | Benchmark & optimization        | Extra cases, token and iteration metrics, cross-agent runs, optional tools, sandbox       |         |

## Phase 2 remediation (C0–C5)

Plan: `docs/audits/2026-12-fix-plan.md` (from the 2026-12 audit). Status here; details there.

| #   | Milestone                          | Status                                                              |
| --- | ---------------------------------- | ------------------------------------------------------------------- |
| C0  | Critical containment               | ✅ Complete — CI validated (2026-12-05, `6d1c99e`, run 47504994505) |
| C1  | Contract v2, stored draft, effects | Next (branch `c1-contract-v2`)                                      |
| C2  | Explicit permission semantics      |                                                                     |
| C3  | Rule enforcement and verification  |                                                                     |
| C4  | Capability-driven generation       |                                                                     |
| C5  | Real-world validation              |                                                                     |

C0 evidence covers the generator on its tested samples, not the security of any deployed app.

## Backend stacks — Go Ship picks Supabase, TypeScript or Laravel

Decision record: `docs/adr/003-backend-stacks.md`. Non-technical users never choose a framework:
Go Ship picks the stack from the app's needs (rules as data in `content/src/backend/stack-rules.json`),
always on Postgres, and explains why. One Backend Contract, one emitter per stack.

| #   | Milestone                  | Contents                                                                    | Status  |
| --- | -------------------------- | --------------------------------------------------------------------------- | ------- |
| S0  | Strategy & data            | ADR-003, verified library versions, stack rules, schema (stacks, variant)   | ✅ Done |
| S1  | Stack selection & emitters | `selectStack`, Tech Stack integration, emitter interface, shared SQL core   | ✅ Done |
| S2  | TypeScript emitter         | Drizzle + Better Auth + Hono/Next, policies, Vitest, CI job                 | ✅ Done |
| S3  | Laravel emitter            | Laravel 13 + Sanctum + Pest, policies, FormRequests, services, CI job       | ✅ Done |
| S4  | Stack-aware pack & screens | Phases, skills, controls, Build Check, web reasons + override, deploy phase | ✅ Done |
| S5  | Real builds                | Barber (Supabase), travel (TypeScript), one Laravel app with Claude Code    | Next    |

### S5 — Real builds (notes for the next session)

Goal: prove the generated packs work on real apps, end to end, and log every gap Go Ship shows.

- **Tools to install first.** This machine has Node 24 and pnpm 10 only. Barber needs Docker + the
  Supabase CLI (`supabase test db`); Laravel needs PHP 8.4 + Composer (Pest). Without them Build
  Check can only report backend tests as "not verified".
- **Order.** Start with the travel app (TypeScript — needs only Node), then barber (Supabase), then
  one Laravel app. Build each in its own folder outside the repo, ideally one session per app.
- **Flow per app.** Go Ship web or MCP: project → Grill Up → Tech Grill → design → frontend phases
  with `check_build` → `backend_plan` → `generate_backend_prompt` → backend phases (deploy is
  optional) → paste the stack's full test output into `check_backend` until each phase passes.
- **Ideas.** Prefer a real user-style first message for each app (the user's own wording is the
  better test); otherwise use the sample barber and travel ideas.
- **Cost.** Every Grill, Tech and contract-draft step is a real Claude call on the configured key.
- **Comparison.** For at least one app, build the same first message with plain Claude Code (no Go
  Ship) and compare: runs end to end, permission holes (try reading another user's data), tests
  passing, fix rounds needed, and whether adding one feature afterwards breaks things.
- **First run (perfume store, TypeScript).** All 5 frontend phases passed; backend stopped after
  phase 1 on two blockers, now fixed (compiler b5.2): access is deny-by-default (an ownerless table
  is readable only where a query offers it and never with personal data; the sign-up table is owned
  by the user's id; password fields are dropped; validation fails `pii-read-all`), and creates take
  nested rows (`items (…)` → child lines, `address (…)` → linked row, one transaction, all three
  stacks). Then (b5.3): lists run their rule (`where.push` / `$ctx->query`), their fixed slice and
  caller filters (`?q=`, `?priceMax=`, `?sort=-price`, `?id=` / unique columns); a slice every
  guest/shopper query shares becomes part of the read policy (RLS too), so drafts stay hidden in the
  database; Build Check reads `src/pages/` as routes only in Next.js and joins nested React Router
  paths. Then (b5.4), the backend fix plan: owner columns are always the user's uuid (a spec's
  text `customerId` is retyped; a link to the account row is the owner); sign-up creates the
  account row by trigger on every stack; sometimes-set fields are optional; `<Entity>Id` fields
  and "belongs to" relations become foreign keys; list fields are JSON; `check_backend` fails runs
  with failed suites and counts each failure once; packs and fix prompts use each stack's own words;
  totals (`sum …; count; group …`) and staff-only columns (cost price) on all three stacks; one
  AI repair try before a contract shows "blocked"; stack reasons ignore open questions and later
  work. Remaining gaps are in the build folder's `S5-GAPS.md` (Build Check and frontend prompt items).
- **Known issue to watch.** In the S4 browser check, a real Laravel contract draft came back with 2
  failed validation checks ("unknown columns" in queries), so no phases were shown — a dead end for
  the user. Candidate fix: an automatic repair pass that sends validation findings back to the AI
  once before showing "blocked".
- **Later hardening (Go Ship's own DB), not S5:** indexes on `project_id` in child tables, and one
  shared project-ownership guard used by every service.
- **Local-only state** (not in git): `apps/web/.env.local` (API key), `go-ship.db` (test data), and
  the Go Ship MCP server entry in `~/.claude.json`. A new machine needs these recreated.

## Next step

Write the detailed requirements for **Stage 1 (Project Input)**: field specs, extraction prompt, JSON schema, confirmation-screen UX, and the sample-idea test set.

<!-- ci-test A: docs-only change (disposable) -->
