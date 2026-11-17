# Go Ship — Product Audit & Commercial Strategy

10 November 2026 · Audit only, no code changed · Repo at commit `f46cecb`

**Evidence labels:** [Repo] verified in the repository · [Live] verified in the running app · [Web] external research, November 2026, mostly third-party comparison sites, so confirm on vendor pages · [Hypothesis] reasoned, not proven · [Validate] needs customer evidence.

---

## 1. Executive Verdict

Go Ship today is a well-engineered **guided spec builder, prompt compiler and static build checker** for people who build apps with AI tools. It is not yet a business: there is no real sign-in, no billing, no hosting setup, no usage data and no paying-customer evidence.

The concept is **compelling only if it is repositioned**. As a "prompt generator" it is replaceable: free spec-driven tools and the agents' own plan modes cover that ground. The part that is hard to replace is narrower:

- A non-technical person gets from a rough idea to a complete, checkable build plan without knowing what to ask.
- An independent checker tells them whether the tool they paid for built what the plan says, and writes the exact fix.
- The plan stays alive after version one, so every later change is cheaper.

**Recommendation: continue, narrow the customer, change the positioning, and validate before building more.** Details in sections 7, 8 and 15.

## 2. Complete Product Overview

**What it is.** A TypeScript monorepo of about 20,400 lines (tests excluded) with 43 test files and 224 passing tests. CI runs typecheck, lint, tests and a web build on every push. [Repo]

**The journey and what happens at each stage:**

| Stage | What Go Ship does | AI or code | State kept |
|---|---|---|---|
| Idea | Stores the user's words verbatim, plus links, files and images | AI summary | `messages`, `attachments` |
| Questions (Grill Up) | One question at a time across five topics, with suggested answers and a recommendation | AI per question | `grill_questions_v2`, `answers` |
| Blueprint | Users, features, pages, journeys, sections; every item marked user-stated or inferred | AI + code | `blueprints` (versioned) |
| Tech stack | 5 required questions (no AI) plus optional ones; decisions with reasons and now/later scope | Mostly code | `tech_states` |
| Design | 3 directions from a design dataset, contrast-fixed, Arabic fonts for RTL | Code only | `designs` |
| Build spec | Data model, roles, screens, Given/When/Then rules, tailored folder structure | One AI call, cached | `build_specs` |
| Prompts | Full prompt + phases sized to the app, rules file per tool, ZIP download | Code only | `prompts`, `phase_marks` |
| Build Check | Reads the project folder; checks pages, design tokens, RTL, scope, states, structure, mobile; writes a fix prompt | Code + optional AI | `build_checks` |
| Corrections | Follow-up prompts; new features join the Blueprint | AI | `follow_ups` |

**How state moves between stages.** Everything is saved per project in one SQLite file and re-read by the next stage. The build spec is cached by a hash of the Blueprint version, decisions and tool, so it regenerates only when the plan changes. [Repo: `packages/services/src/build-spec.service.ts`]

**Two front ends over the same services:** a Next.js web app (10 pages, English and Arabic UI) and an MCP server with about 36 tools. The MCP server can run in "host mode", where the user's own assistant does the AI work and no API key is needed. [Repo]

**Different from prompting an AI directly:** saved structured state, a fixed question method, deterministic output, per-tool rules files, and a checker that compares code to the plan.

**Maturity by feature:**

| Status | Features |
|---|---|
| Solid | Layered architecture, schemas, Grill Up flow, Blueprint editing, tech questions, design directions, prompt and phase assembly, rules files for Claude Code / Cursor / Codex / Replit, ZIP download, MCP contract tests |
| Partial | Build Check (static pattern matching, local MCP only), tool profiles (thin per-tool differences), follow-ups (not linked to checks), benchmark (one self-scored run) |
| Missing | Real authentication, billing, rate limits, usage and cost tracking, analytics, error monitoring, deployment setup, hosted Build Check, backend/auth/payments phases, collaboration, landing page |

**What the architecture can support.** A single-server product for hundreds to low thousands of users without a rewrite. Only `packages/db` touches the database, so moving from SQLite to Postgres is contained. Teams and background jobs need new work. [Repo + Hypothesis]

## 3. What Go Ship Does Well

| Strength | Evidence | Why it matters | Easy to copy? | Commercial use |
|---|---|---|---|---|
| Requirements discovery for non-experts | Grill Up asks one question at a time with suggested answers; every fact marked user or inferred [Repo] | The user does not need to know what to ask. Plan modes assume a developer | Medium: the method is copyable, the tuning takes time | Free tier and first "aha" |
| A spec that is structured data | `BuildSpecContent`: entities, roles, screens, rules with ids [Repo] | Enables checks, phase sizing, per-tool rendering, change tracking | Medium | Basis for verification and project memory |
| Deterministic prompt assembly | `generate_prompt` makes no AI call once the spec exists [Repo] | No marginal cost, repeatable, testable | Easy in principle, rare in practice | Protects gross margin |
| Independent Build Check with fix prompts | 7 check families, evidence with file and line, deterministic fix prompt [Repo] | An agent vendor will not grade its own work across tools | Medium to hard at quality | The paid feature |
| Arabic / RTL and bilingual support | UI dictionary, RTL rules, Arabic fonts, RTL checks [Repo] | Underserved by every competitor reviewed | Low priority for US-focused vendors | A regional niche |
| Tool-agnostic output | Rules files for 4 tools, generic file for the rest [Repo] | Users switch tools; the plan survives | Easy | "Your plan outlives your tool" |
| Engineering discipline | Strict layers, Zod at boundaries, 224 tests, CI, content as data [Repo] | Fast, safe iteration; new stacks are data entries | Not a customer-facing moat | Lowers the cost of every later feature |
| Host mode over MCP | AI work done by the user's assistant [Repo] | Free distribution to developers at no AI cost | Easy | Developer funnel, not revenue |

Not counted as strengths:
- The design dataset is third-party MIT data, not Go Ship's IP. [Repo: README]
- The scorecard (91 / 82 / 87 against 77 / 36 / 53) is one self-scored run per tool. It is a promising signal, not proof. [Validate]

## 4. What Go Ship Does Poorly

| # | Weakness | Severity | Evidence and root cause | Impact | Fix | Effort |
|---|---|---|---|---|---|---|
| 1 | No evidence of demand | Critical | No users, interviews or usage data; trial runs used the offline fake AI [Repo: `docs/trial-runs`] | Every roadmap choice is a guess | Section 12 experiments first | Low |
| 2 | Sign-in is not authentication | Critical | Email + name, no password or verification; knowing an email opens that account [Repo: `auth.service.ts`; Live: "Prototype sign-in"] | Cannot be hosted publicly | Magic link or OAuth | Low–Medium |
| 3 | Build Check is out of reach for the best-fit customer | Critical | Reads a local folder through MCP only [Repo]. Lovable, Bolt and Replit users have no local folder | The strongest differentiator is unusable by those who need it most | Check a connected GitHub repo, then a live preview URL | Medium |
| 4 | Prompts stop at a frontend prototype | High | Rules say "Frontend only… mock data" [Repo: `rules.ts`]. The costly rework users report is auth, data and payments [Web] | Go Ship exits just before the expensive part | "Make it real" phases per tool | Medium–High |
| 5 | The generation half is replaceable | High | GitHub Spec Kit is free and works with 30+ agents; plan modes are built in [Web] | "Prompt wrapper" perception among developers | Lead with checking and project memory | Positioning |
| 6 | No cost or usage measurement | High | No token usage recorded [Repo] | Cannot price or compute margin | Record usage per AI call | Low |
| 7 | One top-tier model for everything, growing context | Medium | Single model, 16k max tokens, full Blueprint and history resent per question, no prompt caching [Repo] | Higher AI cost per project than needed | Smaller model for simple tasks; cache; trim context | Medium |
| 8 | Checks are pattern matching | Medium | Regex on files; no build, browser or tests [Repo] | False passes and false alarms reduce trust | Run build/lint; browser check at 5 widths | Medium–High |
| 9 | Weak return loop | Medium | Nothing brings the user back; no notifications or repo watching [Repo] | Low retention after the first build | Drift check on each push; change requests against the plan | Medium |
| 10 | No commercial plumbing | Medium | No billing, rate limits, analytics, error monitoring, deploy config, backups [Repo] | Blocks launch, not design | Add in steps (section 11) | Medium |
| 11 | No landing page or sample output | Medium | `/` redirects to sign-in [Live] | Visitors cannot see value before signing up | Landing page with a real plan and check report | Low |
| 12 | Tool profiles are thin | Low | One to three note lines per tool [Repo] | "Tool-optimized" is partly a label | Tune from benchmark results | Ongoing |

**Existential risks**

- **Agents absorb planning.** Likely and under way [Web]. It threatens prompt generation for developers. It threatens the non-technical flow less: app builders optimise for "type and get an app", not for interviewing the user.
- **A system prompt or skill pack reproduces it.** True for a one-off plan. Not true for saved state, deterministic checks, phase tracking and a plan that works across tools.
- **Agents bypass Go Ship after the first build.** True today. Nothing requires the user to return.
- **Value after the Blueprint.** Thin today. It rests on Build Check, which most target users cannot run (weakness 3).

## 5. Is Go Ship Just a Skill Wrapper?

**For a developer using Claude Code or Codex: mostly yes, today.** Ten good skills, an `AGENTS.md` and plan mode give a comparable plan and build. Spec Kit gives the spec → plan → tasks flow for free. Go Ship's edge there is small: the question method and a checker they could approximate with tests and a review tool.

**For a non-technical builder on Lovable, Replit or Bolt: no.** They cannot install skills, write `AGENTS.md`, judge a folder structure, or tell whether the output matches what they asked for. For them Go Ship supplies the product thinking and the second opinion.

What a skill pack cannot give, ranked by how real it is in the code today:

| Capability | Exists today | Replaceable by skills? | Verdict |
|---|---|---|---|
| A. Persistent project record (requirements, decisions, design, rules, history) | Yes, per project in the database [Repo] | No. Skills have no shared, versioned state across tools | Real, under-used. Make it the product's centre |
| C. Independent quality check against the plan | Partly: static checks, local only [Repo] | Partly. Review tools check code quality, not "did it build what I specified" | The best wedge. Needs hosted access and real runs |
| D. Same plan across tools | Yes: rules files per tool [Repo] | Partly | Useful message, weak alone |
| E. Life after v1 (changes, drift) | Barely: follow-ups only [Repo] | Partly | The retention engine, not built |
| F. Lower AI spend | Indirect: fewer phases, fewer fix rounds; unmeasured [Repo] | No, if proven with numbers | A selling point only once measured |
| B. Build orchestration (running agents) | No | Agents do this themselves and improve monthly | Do not build. It competes head-on with the vendors |

**Conclusion.** Go Ship stops being a wrapper when the saved plan and the checker are the product, and the prompts are just one output of them.

## 6. Competitive Landscape

Prices are from third-party comparison pages read in November 2026 and vary by source. [Web]

| Product | Core offer | Overlap | Price signal | Gap Go Ship can use |
|---|---|---|---|---|
| Lovable, Bolt, Replit, v0 | Prompt → app, credit-metered | They are the build step, not competitors; could add a planning interview | About $20–30/month entry tiers; credits or tokens on top | No structured plan, no independent check; users report credit-burning fix loops |
| Claude Code, Codex, Cursor | Coding agents with plan modes | Planning for developers | About $20/month entry; $100–200 heavy tiers | Assume a technical user; no cross-tool project record |
| GitHub Spec Kit, OpenSpec, BMAD | Open-source spec-driven workflows | Spec → plan → tasks | Free | Developer-only, CLI-based, no checker, no non-technical path |
| Kiro (AWS), Tessl | Spec-driven IDE / spec-as-source | Spec-first building | Commercial | Tied to their own environment |
| CodeGuide, ChatPRD, BrainGrid, Traycer | Idea → PRD / specs / tasks for AI tools | **Closest to Go Ship's front half** | Free tiers; about $20–40/seat paid | Mostly document output; little or no verification against the built code; no Arabic focus |
| CodeRabbit, Greptile, Qodo | AI code review on pull requests | Quality checking | About $24–48/seat | Review code quality, not conformance to a product plan; aimed at teams |

How hard for them to copy Go Ship: the app builders could add an interview step quickly, but a neutral cross-tool checker is against their interest. PRD tools could add checks, with real work. Review tools would need the product-spec side.

**Positioning options**

| Option | Value | Differentiation | Demand | Feasible | Money | Defensible | Verdict |
|---|---|---|---|---|---|---|---|
| A. Prompt generation | Medium | Low | Falling | Done | Low | Low | Avoid |
| B. Product planning | High for non-technical | Medium | Real, crowded | Done | Medium | Low | Entry point only |
| C. Orchestration | High | Low vs vendors | Real | Hard | Medium | Low | Avoid |
| D. Quality assurance for AI-built apps | High | Medium–High | Likely [Validate] | Partly built | High | Medium | Core of the paid product |
| E. Persistent project intelligence | Medium alone | Medium | Unclear | Partly built | Medium | Medium | The glue, not the headline |
| F. End-to-end management | High | Low | Real | Very hard | High | Low | Too broad |

**Recommended: B + D with E underneath.** In one line: *"Plan it properly, then prove your AI tool built it."*

## 7. Best Commercial Opportunity

| Segment | Main problem | Today's solution | Willingness to pay | Retention | Verdict |
|---|---|---|---|---|---|
| Non-technical founders on app builders | Vague prompts, credit-burning fix loops, cannot judge the result | Trial and error, ChatGPT, freelancers | Medium: already paying $25+/month plus credits [Web] | Low per project unless changes continue | **Primary** |
| Small agencies and freelancers building client apps with AI | Repeating discovery, scope disputes, quality sign-off | Docs, checklists, manual QA | Higher: time is billable, many projects | High: new projects every month | **Secondary, likely best revenue** |
| Arabic-speaking builders (MENA) | Tools ignore RTL and bilingual needs | Manual fixes | Unknown [Validate] | Unknown | Niche overlay on both |
| Indie hackers | Want speed | Their own prompts | Low | Low | Free users |
| Professional engineers | Have plan modes and Spec Kit | Free tools | Low | Low | Avoid for now |
| Enterprise teams | Governance | Internal process | High, long sales | High | Avoid for now |

**Primary ICP:** a non-technical or semi-technical founder building a first product in Lovable, Replit or Bolt, who has already hit the fix loop once.

**Secondary:** agencies and freelancers of 1–10 people delivering AI-built apps to clients. They have the recurring need.

**Avoid initially:** professional developers as payers, and enterprise.

**Willingness-to-pay hypothesis [Validate]:** a founder who has lost $100+ of credits to rework will pay $15–20/month for a plan and a checker that prevents it. An agency will pay $50–100/month for multi-project use and a client-ready check report.

## 8. Recommended Product Identity

**Become:** the plan-and-check layer for AI-built apps. The saved plan is the source of truth; prompts, rules files, checks and change requests are all generated from it.

**Deliberately avoid becoming:**
- another prompt or skill library
- a coding agent or agent runner
- an app builder or host
- a general code review tool

**Why customers would pay:** it saves credits and days of rework, and gives a non-expert confidence that what was built matches what was asked. Both claims must be proven with numbers first.

**What could make it defensible** (moderate at best):
1. Neutrality: a cross-tool checker the tool vendors will not build.
2. Outcome data: which plan shapes work in which tool, learned from every checked build.
3. Switching cost: the project's plan and history live in Go Ship.
4. The Arabic/RTL niche.

## 9. High-Value Features to Add

**Essential fixes**

| Feature | Problem solved | MVP scope | Effort | AI cost | Retention | Money |
|---|---|---|---|---|---|---|
| Real sign-in | Cannot host safely | Email magic link | Low | None | — | Required |
| Usage and cost tracking | Cannot price | Tokens per AI call, per project | Low | None | — | Required |
| Landing page with a sample plan and check report | No way to see value | One page, one real example | Low | None | — | Acquisition |

**Differentiators**

| Feature | Problem solved | MVP scope | Effort | AI cost | Retention | Money |
|---|---|---|---|---|---|---|
| Hosted Build Check via GitHub | App-builder users cannot run checks | Connect repo read-only; run existing checks; show report + fix prompt | Medium | Low | High | Core paid feature |
| Live preview check | Mobile and visual faults the code scan misses | Open the preview URL at 5 widths; overflow, tap targets, console errors | Medium–High | Low | High | Paid |
| "Make it real" phases | Rework is in auth, data, payments | One backend path first (for example Supabase) with checks | Medium–High | Low | Medium | Strong reason to upgrade |

**Recurring-revenue features**

| Feature | Problem solved | MVP scope | Effort | Retention |
|---|---|---|---|---|
| Change requests against the plan | Later changes break earlier work | "Add or change X" → plan diff → scoped prompt → re-check | Medium | High |
| Drift check on push | Code and plan slowly diverge | Re-run checks on each push; short report | Medium | High |
| Agency workspace | Many client projects, sign-off | Projects per client; shareable report link | Medium | High |

**Experimental [Validate]:** credit-savings estimate per tool; team comments on the Blueprint; importing an existing repo to create a plan from code.

**Do not build:** see section 14.

The coherent package: **Plan (free) → Check (paid) → Change (paid, recurring).**

## 10. Monetization Strategy

| Model | Appeal | Predictable | Margin | Complexity | Verdict |
|---|---|---|---|---|---|
| Subscription with fair-use limits | High: users already pay tool subscriptions | High | High if AI cost is controlled | Low | **Start here** |
| Pure usage credits | Low: users are tired of credit meters [Web] | Low | Safe | Medium | Avoid as the main model |
| Hybrid (subscription + check allowance) | Medium | Medium | Safe | Medium | Add when heavy users appear |
| BYOK / host mode | High for developers | — | No AI cost | Done | Keep free as a funnel |
| Per-project one-off | Medium for founders | Low | High | Low | Test as an alternative |

**Starting price hypotheses [Validate], not recommendations to publish:**

- **Free:** 1 project, full plan and prompts, 1 check.
- **Pro, about $15–19/month:** unlimited projects, hosted checks, change requests.
- **Agency, about $49–99/month:** client workspaces, shareable reports, several seats.

**Unit economics framework** (fill with measured numbers):

- AI cost per project = Σ over tasks of (input tokens × input price + output tokens × output price). Today it is unknown because usage is not recorded. Most calls are Grill Up questions, so cost grows with the number of answers. [Repo]
- Prompt assembly, design, static checks and downloads cost nothing in AI. [Repo]
- Gross margin = (price − AI cost − hosting share − payment fees) ÷ price.
- LTV = monthly price × gross margin ÷ monthly churn.
- Break-even on acquisition: CAC < LTV ÷ 3 as a working rule.

**Scenario sketch (assumptions, not forecasts):** at $17/month, with AI cost of $1–3 per active user per month and 80%+ gross margin, 10% monthly churn gives an LTV near $135. Founders are likely to churn fast after shipping, which is why the agency segment and change requests matter.

**Experiments:** a pricing page with a waitlist and plan choice; 10 paid pilot users at a manual price; one agency pilot invoiced by hand.

## 11. Technical Improvements

**Commercial blockers (before any public launch)**
1. Real authentication with verified email. [Repo: `auth.service.ts`]
2. Rate limits and per-user AI budgets on AI routes.
3. Deployment setup, database backups, error monitoring.
4. Token usage recorded per call.
5. Privacy basics: a policy, data deletion, and clarity that user ideas go to the AI provider.

**Needed for the differentiator**
6. GitHub read-only connection feeding the existing checker. The checker already works on a file snapshot, so this is a new source, not a rewrite. [Repo: `packages/ingest`]
7. A background job runner for checks.

**Cost and quality**
8. Smaller model for simple tasks, prompt caching, trimmed Grill Up context (planned earlier, deferred).
9. Checks that execute: build, lint, then a browser pass.

**Only at scale**
10. Postgres, multi-tenant teams, queues, audit logs.

Already in good shape: layering, schemas, tests, CI, bilingual UI, mobile and RTL rules for generated apps.

**Product experience.** The web app sits between an internal tool and an early SaaS product.
- *For it:* a consistent dark design, a step bar and project home, loading and error states, an Arabic toggle, and a sign-in form that fits a 375px phone. [Live for sign-in; Repo for the rest]
- *Against it:* the first screen is a sign-in form labelled "Prototype sign-in" [Live]; there is no landing page, example or pricing; Build Check on the web is only an instruction to set up MCP [Repo: `steps-dictionary.ts`]; nothing explains what the user will get before they invest ten minutes answering questions.
- *Fixes:* a landing page with a sample plan, a 30-second example project on first sign-in, and a visible check report as the pay-off of the flow.

## 12. Prioritized Roadmap

The validation plan comes first because nothing here proves demand.

**The five riskiest assumptions and how to test them**

| # | Assumption | Cheap test | Go / no-go |
|---|---|---|---|
| 1 | Go Ship plans produce better builds for fewer credits | Run the benchmark in `docs/benchmarks` on 3 ideas × 3 tools, scored by someone outside the project | Go: ≥30% fewer messages or credits and better scores in at least 2 of 3 tools |
| 2 | Non-technical founders feel this pain enough to pay | 15 interviews with people who built in Lovable/Replit/Bolt in the last 3 months | Go: ≥8 describe a costly rework loop unprompted; ≥5 ask to try it |
| 3 | They will finish the question flow | 10 observed sessions with the real AI | Go: ≥7 finish and rate the plan useful |
| 4 | A check report is worth paying for | Run checks by hand on 10 users' real projects; then ask for payment | Go: ≥3 of 10 pay a manual invoice |
| 5 | There is a recurring need | 3 agency pilots over 4 weeks | Go: ≥2 use it on a second project and accept a monthly price |

**Phases**

| Phase | Objective | Work | Effort (one developer) | Done when |
|---|---|---|---|---|
| 0. Validate and measure | Replace guesses with evidence | Benchmark, interviews, token tracking, simple analytics | 2–3 weeks | The five tests have results |
| 1. Strengthen the current product | Make it safe to put in front of users | Real sign-in, rate limits, deploy + backups, landing page with sample output | 2–3 weeks | 20 outside users complete a plan |
| 2. Core differentiator | Checks for people without a local folder | GitHub-connected Build Check, check report page, real build/lint run | 4–6 weeks | 10 users check a real project and act on the report |
| 3. Commercial MVP | First revenue | Billing, plan limits, Pro tier, manual agency pilot | 2–3 weeks | 10 paying users |
| 4. Retention and expansion | Reasons to stay | Change requests, drift check on push, agency workspace, "make it real" phases, preview check | 8–12 weeks, in order of proven demand | Month-2 retention above 40% |

Phases 2–4 should start only if Phase 0 passes. If test 1 or test 4 fails, stop and rethink (section 15).

## 13. Top 10 Actions

1. Run the benchmark properly with an outside scorer.
2. Interview 15 recent app-builder users before writing more code.
3. Record token usage per AI call.
4. Replace prototype sign-in with verified email.
5. Change the message from "prompts" to "plan it, then prove it was built".
6. Build a landing page that shows a real plan and a real check report.
7. Make Build Check work from a GitHub repo.
8. Hand-run checks for 10 real projects and ask for payment.
9. Recruit 3 agencies or freelancers for a 4-week pilot.
10. Add billing only after someone has paid by hand.

## 14. What NOT to Build

- An agent runner or orchestration layer. The vendors own it and improve it monthly.
- Your own app builder, hosting or deployment.
- More skills, templates or app-type libraries as the main product.
- A general code-review product. It is crowded and aimed at teams.
- Support for more coding tools before the top three are proven.
- Enterprise features (SSO, audit, on-premise).
- Flutter or native mobile before the web path has paying users.
- Usage-credit billing as the first pricing model.
- AI screenshot review before simple measured checks are in use.
- Team collaboration before a single-user plan retains users.

## 15. Final Investment-Style Assessment

Expert assessments on a 1–10 scale, not market measurements. Rubric: 1–3 weak or absent, 4–6 present with material gaps, 7–8 strong, 9–10 excellent and proven.

| Dimension | Score | Reason |
|---|---|---|
| Product quality | 6 | Complete flow and careful output; unproven with real users; core paid feature unreachable for the target user |
| Technical foundation | 7.5 | Clean layers, tests, CI, data-driven content; missing auth, ops and cost tracking |
| Market opportunity | 6 | Large, fast-growing base of paying AI builders with a documented rework problem [Web]; crowded |
| Differentiation | 4 | Real for non-technical users and Arabic/RTL; weak for developers |
| Commercial potential | 5 | Plausible subscription; founder churn risk; agency segment untested |
| Execution feasibility | 7 | The roadmap builds on existing code; one new source for the checker |
| Defensibility | 3 | Neutrality, data and switching cost are modest; no hard moat |

**Key risks:** no demand evidence; app builders add a planning step; the checker's accuracy; founders leave after one project.

**Recommendation: continue, with a narrower scope and a changed positioning.** Treat the next 4–6 weeks as validation, not feature work. Do not reconsider the concept yet: the foundation is strong and the pain is documented. But it is not investable as "a prompt generator".

**What would change my mind**
- *Toward stopping or pivoting:* the outside-scored benchmark shows no clear gain; fewer than 5 of 15 interviewees want it; nobody pays for a hand-run check.
- *Toward going faster:* agencies ask for it for client work, or users return for changes without being asked.

---

## Sources

Market data, read 10 November 2026:

- App builder pricing: [aipricing.guru](https://www.aipricing.guru/ai-app-builder-pricing-comparison/), [gptprompts.ai](https://gptprompts.ai/ai-pricing/ai-app-builder-pricing), [devtoolpicks.com](https://devtoolpicks.com/blog/lovable-vs-bolt-vs-replit-vs-v0-2026)
- Coding agent pricing: [scrimba.com](https://scrimba.com/articles/claude-code-vs-codex-vs-cursor/), [pricepertoken.com](https://pricepertoken.com/coding-assistants/compare/claude-code-vs-codex), [cloudzero.com](https://www.cloudzero.com/blog/ai-coding-tools-cost)
- Spec-driven tools: [codemyspec.com](https://codemyspec.com/blog/spec-driven-development), [particula.tech](https://particula.tech/blog/spec-driven-development-tools-spec-kit-vs-kiro-vs-tessl), [dev.to](https://dev.to/willtorber/spec-kit-vs-bmad-vs-openspec-choosing-an-sdd-framework-in-2026-d3j), [uvik.net benchmark](https://uvik.net/spec-driven-development-benchmark/)
- Planning tools: [braingrid.ai/pricing](https://www.braingrid.ai/pricing), [traycer.ai/pricing](https://traycer.ai/pricing), [chatprd.ai/pricing](https://www.chatprd.ai/pricing), [everydev.ai on CodeGuide](https://www.everydev.ai/tools/codeguide)
- Code review pricing: [activepieces.com on CodeRabbit](https://www.activepieces.com/blog/coderabbit-pricing-2026-plans-costs-and-limits.md), [costbench.com](https://costbench.com/software/ai-code-review/compare-all/)
- User pain with app builders: [dev.to credit trap](https://dev.to/pawel_reszka/the-no-code-credit-trap-how-ai-builders-are-quietly-draining-your-budget-20p4), [enterprisedna.co](https://enterprisedna.co/resources/blog/practitioner-lovable-ai-builds), [preuve.ai](https://preuve.ai/blog/lovable-review), [altar.io](https://altar.io/ai-app-builders-founders-comparison-2026/)

Limits of this audit: only the sign-in screen was tested live in this pass, at desktop and 375px. The inner screens were judged from code, because the browser was not signed in. Vendor pricing pages were not opened directly.
