# Prompt quality review — coffee shop PWA (2026-10-25)

Input: the coffee-shop idea (menu, pickup orders, loyalty stars, receipts, map + hours, owner admin, warm look, Arabic + English), Web Application, Tech Stack accepted (Lovable, prototype, free), recommended design.
Output reviewed: the full prompt, the 4 phase prompts and the project files.

## Score: expected value of the prompt

| Run | Score | Note |
|---|---|---|
| **With a real AI (Claude)** | **≈ 62 / 100** | Clean requirement text, but the prompt's *structure* still leaves the AI coding tool to guess the data, screens and rules |
| Offline demo AI (this run) | ≈ 30 / 100 | Requirements are pasted sentences (“hey so i have…” as a page, “main stuff:” as a feature) — not usable |

“Worth the try” verdict today: **only slightly better than pasting the raw idea into Lovable.** The pieces that would make a clearly better app (data model, screen specs, exact business rules, testable checks) are missing from the prompt regardless of AI quality.

## Rubric (real-AI case)

| Dimension | Weight | Score | Why |
|---|---|---|---|
| Fidelity — everything the user said, nothing invented | 15 | 12 | Analysis rules are good (user vs inferred, no invention) |
| **Specificity — screens, data, rules** | 25 | 9 | Pages are names only; “typed mock data for the main entities” never says which entities or fields; “1 star per drink, free drink at 10” stays a one-liner (when is it earned? how redeemed?) |
| **Testability — acceptance criteria** | 15 | 6 | Checklist repeats the feature list; no “Given/When/Then” behaviours |
| Tool fit — phases, stack, scope guards | 15 | 13 | Phases, “do not start later phases”, mock-only rules, Lovable stack: strong |
| Design guidance | 10 | 5 | Concrete tokens + fonts, but the style ignores the user’s words (bug below) and two tokens are off-brand slate grays |
| Consistency / no noise | 10 | 6 | Non-items in “do not build”, generic open decision, “avoid custom CSS files” vs a `:root` CSS block |
| Localization + PWA specifics | 10 | 6 | RTL + PWA rules exist; no language switcher, bilingual content, currency/time formats, offline behaviour |
| **Total** | 100 | **≈ 62** | (demo AI drags Fidelity and Specificity near zero → ≈ 30) |

## Problems found (in Go Ship's logic, not the demo AI)

1. **No data model.** The tool must invent `MenuItem`, `Order`, `LoyaltyAccount`, `Receipt` and their fields → inconsistent screens and broken flows between phases.
2. **No screen specs.** A page is a name. Nothing says what the Menu screen shows (categories, photo, price, sold-out badge, add button) or what each action does.
3. **Business rules are not explicit.** Stars, redemption, sold-out behaviour, pickup time and order status are left to guesswork — this is where AI-built apps usually break.
4. **Roles not separated.** Customer vs owner/admin access is not stated; no simulated role switch.
5. **Acceptance checks are not testable.** “Loyalty stars… works” cannot be verified; the build-check can’t verify it either.
6. **Design style ignores the user’s words.** `match.ts` treats “clean” as filler, so “clean and warm” → *Vibrant & Block-based* + playful Fredoka/Nunito, picked from the Bakery/Cafe category alone.
7. **Noise.** “No special scaling work” and hosting appear as “do not implement” items; a generic open decision survives; phases repeat the same 4-line “Do not” block.
8. **Bilingual content not specified.** RTL layout yes; but no language switcher, translation file structure, Arabic menu names, `ر.س`/currency or 12/24 h formats.

## How to raise it (expected gain, real-AI case)

| # | Change | Gain |
|---|---|---|
| 1 | **Data model + seed data** section: entities, fields, relations, realistic bilingual mock records (e.g. 12 menu items in 3 categories, 2 sold out) — from the Blueprint by the AI, validated by schema | +8 |
| 2 | **Screen specs**: per page — purpose, sections/components, data shown, actions and what they do, empty/error copy | +7 |
| 3 | **Business rules** with numbers and edge cases, written as Given/When/Then (earn on pickup, redeem at checkout, sold-out disabled, order statuses) | +6 |
| 4 | **Testable acceptance criteria** per feature (re-used by `check_build` and the AI review) | +4 |
| 5 | **Roles & permissions** (customer / owner) + simulated role switch for the prototype | +3 |
| 6 | **Design match respects stated style words** (“clean”, “minimal”, “warm”, “playful”) before category defaults; drop off-palette neutrals | +3 |
| 7 | **i18n spec**: switcher, string files, bilingual content, number/currency/time formats | +2 |
| 8 | **Remove noise**: only real later-items in “do not build”, no generic open decisions, CSS-tokens wording consistent | +2 |
| | **Expected after 1–8** | **≈ 85–88** |

## Prove it before building more
Score is an expert estimate until measured. Next: a prompt **quality bench** — 10 fixed ideas run through Go Ship with the real AI; each prompt scored automatically (entities defined, screens specified, rules with numbers, testable criteria, contradictions) and a few built in Lovable/Claude Code against the raw idea, scored with the same rubric. Ship #1–#4 first, then measure.
