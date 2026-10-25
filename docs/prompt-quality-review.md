# Prompt engine review — do Go Ship's rules, tool profiles and skills improve the build? (2026-10-25)

Reviewed code: `core/prompt/{assemble,phases,rules,clean-text,tech-text,structure-text}.ts`, `core/export/{project-files,design-file}.ts`, `core/design/{text,match}.ts`, `content/tool-profiles.json`, `ai/prompts/{analyze-input,grill-round,interpret-answer,follow-up}.md`, `services/{answer-apply,grill-resolve,prompt}.ts`.

## Verdict: ≈ 64 / 100 expected value (with a real AI)

The _delivery_ layer is strong (phases, persistent rules file, UI skill, scope guards). The _content_ layer — what the AI coding tool must build — is thin, and two bugs throw away information Go Ship collected.

## Mechanism by mechanism

| Mechanism (code)                                                                          | Helps the build?           | Value | Notes                                                                                                                                                                                                                                     |
| ----------------------------------------------------------------------------------------- | -------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phased prompts (`phases.ts`)                                                              | **Yes, a lot**             | 9/10  | One scoped prompt per phase + "Do not start later phases" + checks: the biggest real gain for Lovable/Cursor. Weak spots: "Done when" items are restated features; journey phases capped at 3; "Complete the features" repeats everything |
| Rules file: CLAUDE.md / AGENTS.md / .cursor rule / PROJECT_KNOWLEDGE (`project-files.ts`) | **Yes**                    | 8/10  | Persistent context = consistent later prompts. Good scope rules ("Do NOT build yet…", keep spec updated)                                                                                                                                  |
| UI/UX skill (`design-file.ts`, `designSkill`)                                             | Yes for Claude Code/Cursor | 7/10  | Auto-applied on UI work; tokens + workflow. The 12-item checklist is generic and repeated in 4 places (prompt, phase 1, phase 4, skill) → token cost                                                                                      |
| Design tokens (`designSection`)                                                           | **Yes**                    | 8/10  | Exact CSS variables + fonts remove guesswork                                                                                                                                                                                              |
| Design _choice_ (`match.ts`)                                                              | **Partly wrong**           | 4/10  | "clean", "simple", "style" are filler words → the user's stated style is ignored; category default wins (café → "Vibrant & Block-based", playful fonts)                                                                                   |
| Scope guards (Frontend only, mock services, "Planned for later")                          | **Yes**                    | 8/10  | Stops over-engineering. Noise: non-items ("No special scaling work", hosting) end up in every "Do not implement" list                                                                                                                     |
| Implementation rules (`rules.ts`)                                                         | Some                       | 5/10  | Trait-based (PWA, RTL, mobile) is good; the rest is boilerplate modern tools already follow                                                                                                                                               |
| Tool profiles (`tool-profiles.json`)                                                      | **Barely**                 | 3/10  | Only 1–2 note lines per tool. `maxChars` and `phased` are **never used** in code; Base44's note "describe entities explicitly" while the prompt has no entities. "Tool-optimized" is mostly a label today                                 |
| Acceptance checklist (`assemble.ts`)                                                      | Little                     | 3/10  | Copies the feature list; not verifiable. `check_build` cannot verify it either                                                                                                                                                            |
| Coverage report                                                                           | No (for the user)          | 2/10  | Counts whether text strings appear in the prompt → always ~100%; measures assembly, not quality                                                                                                                                           |
| Grill Up prompt (`grill-round.md`)                                                        | **Yes**                    | 8/10  | Good method (design tree, recommendations, no tech questions for non-technical users)                                                                                                                                                     |
| Grill Up → prompt hand-off                                                                | **Bug**                    | 2/10  | See bug 1                                                                                                                                                                                                                                 |

## Bugs that lower the prompt

1. **Real-AI Grill Up answers are dropped.** `assemble.ts` prints only answers with `kind === 'bank'`. With a real AI every question is `kind: 'ai'`; answers with `mapsTo: null` (look & feel details, states, devices, rules that are "build instructions") create no Blueprint item → they never reach the prompt. Offline mode keeps them; real mode loses them.
2. **Tool profile fields unused.** `maxChars` / `phased` are defined but no code reads them (no length budget, no tool-specific structure).
3. **Design ignores style words** (`LOOK_FILLER` includes "clean", "simple", "style").
4. **Noise in "Planned for later"**: every `scope: 'future'` decision is listed, including "No special scaling work".

## What the prompt is missing (content, not delivery)

- **Data model**: entities, fields, relations, seed size → the tool invents them per phase.
- **Screen specs**: what each page shows and what each action does.
- **Business rules with numbers/edge cases** (from Grill Up answers) as Given/When/Then.
- **Roles & permissions** (customer vs owner) and how to switch in the prototype.
- **Testable acceptance criteria** per feature (also feeds `check_build`).

## Fix plan (by expected gain)

| #   | Change (where)                                                                                                                                                                                                   | Gain        |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 1   | Carry every Grill Up answer into the prompt: `kind 'ai'` answers grouped by coverage section; `mapsTo: null` answers become "Build decisions" (`assemble.ts`, `phases.ts`)                                       | +6          |
| 2   | New AI step `spec-build` → **Data model, Screen specs, Business rules (G/W/T), Roles** from Blueprint + answers, schema-validated; rendered in the prompt, phase 1 (data/screens) and the feature phases (rules) | +14         |
| 3   | Acceptance criteria = the rules' Then-clauses → phases "Done when" + `check_build` AI review                                                                                                                     | +4          |
| 4   | Make tool profiles real: enforce `maxChars` (trim boilerplate first), `phased` decides full vs phases, per-tool structure (Base44 entities first, v0 per screen, Claude Code plan + files)                       | +4          |
| 5   | Design match: style words count (`clean`→minimal/flat, `warm`→warm palette) before category defaults                                                                                                             | +3          |
| 6   | Dedupe & trim: checklist once (skill/rules file), only real later-items, no generic open decisions                                                                                                               | +2          |
|     | **Expected after 1–6**                                                                                                                                                                                           | **≈ 85–88** |

Then measure (quality bench: fixed ideas → prompts scored on entities/screens/rules/testable criteria, a few built vs the raw idea).

## Status

- **Step A — done (a4c50c1):** every Grill Up answer reaches the prompt (“Build Decisions” + the phase that builds it); Go Ship runs only with AI (no fake output, AI failures surfaced for retry).
- **Step B — done:** new AI step `build-spec` (data model, roles & permissions, screens, Given/When/Then business rules), schema-validated and cached per Blueprint + decisions. Placed where it is built: data model + roles + exact routes in Phase 1, each journey’s screens and rules in its phase, all rules in the features phase, exact empty/error texts in polish. “Done when” and the acceptance checklist come from the rules’ testable “then”. Gaps (feature without a rule, page without a screen) are reported in `prompt.specGaps`. `check_build` compares exact spec routes.
- Next: Step C (#7 real tool profiles, #8 design style words, #10–#14 cleanup).
