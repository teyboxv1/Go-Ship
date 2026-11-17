---
name: go-ship-grill-up
description: Go Ship's Grill Up method (Module 02 v1.1) — adaptive critical discovery over five topics, AI-generated modules and journeys, Live Blueprint editing, readiness and optional advanced discovery. Use when designing, implementing or tuning Grill Up questions, prompts, ordering, adaptivity, structure generation or Blueprint updates.
---

# Grill Up (Module 02 v1.1)

Spec: Module 02 Grill Up v1.1. Principle: **Ask Only What Changes the Output.**

## Five critical topics (FR-02) — coverage topics, not five questions

`purpose` (goals) · `targetUsers` · `coreFeatures` · `modules` (structure) · `uiDirection`.
Each is `covered | partial | missing | conflicting` (`core/src/topics/compute-topics.ts`).
User Journey is generated, never asked (BR-08) — not a topic.

## Flow (one primary question at a time — FR-03)

1. Starts only on "Refine my idea" (BR-01).
2. Order in `services/src/grill-round.ts`:
   conflicts (cannot be skipped) → **keep-which** review of AI suggestions, one section at a time
   (kept = confirmed, unticked = rejected, "not sure" = left proposed and not asked again) →
   critical topic question (AI with `phase: critical`, bank `topic` questions offline) →
   **structure confirmation** (covers `modules`) → readiness.
3. Modules & journeys are proposed by the AI (`prompts/propose-structure.md`) whenever the feature set
   changes; confirmed modules/journeys are never replaced (`core/src/structure/merge-structure.ts`).
4. "Not sure" on a topic question → Go Ship proposes its recommended default as an *inferred* item,
   which the user confirms next (FR-05).
5. Readiness (FR-11): all topics covered + a journey with ≥2 steps + no open conflict →
   "Your Core Product Blueprint is Ready!" with Continue to Tech Stack / Explore More Details (FR-12).
   Never redirects automatically. Continue with gaps needs `acknowledge` (BR-11).
6. Explore More = `deeper: true` (client keeps it while answering) → advanced questions
   (AI `phase: advanced`, or bank questions without `topic`). Journeys are never asked here either.

## Live Blueprint (FR-09/10)

Sections A Overview · B Modules & Features · C User Journey · D UI/UX Direction · E Unresolved.
Edits go through `edit_blueprint` (item `patch` + `structure` ops); they become confirmed and drop
open questions they resolve (`core/src/grill-up/stale-questions.ts`).

## Rules

- Non-technical users never get technical questions; Go Ship decides with prototype defaults.
- Answers stored verbatim; AI interprets free text only into the question's `mapsTo` list, may
  `refine` existing items, and reports conflicts tagged with the question's topic.
- Wording Go Ship generates itself lives in `packages/content/src/review-copy.json` (en/ar).
- Module output for Module 03: `get_product_blueprint` (`services/src/discovery-output.service.ts`).
