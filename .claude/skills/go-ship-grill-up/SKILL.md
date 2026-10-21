---
name: go-ship-grill-up
description: Go Ship's Grill Up method — the grill-me (mattpocock/skills "grilling") design-tree interview adapted for product requirements. Use when designing, implementing or tuning Grill Up questions, rounds, prompts, ordering, adaptivity or Blueprint updates.
---

# Grill Up = grill-me, adapted for Go Ship

Source: mattpocock/skills → productivity/grill-me → "grilling":
interview relentlessly until shared understanding; map a **design tree**; work it in **rounds**;
the **frontier** = decisions whose prerequisites are settled; ask the whole frontier, numbered, each with a
**recommended answer** worded so "yes" accepts it; facts are your job, decisions are the user's;
done when the frontier is empty and the user confirms the shared understanding.

## Go Ship enhancements

1. **Starts only on user request** — after Module 01 input and the user clicks "Refine my idea" (BR-03/05).
   Input never asks discovery questions.
2. **Review first** — every round starts by resolving what Go Ship is unsure of:
   conflicts (cannot be skipped) → AI guesses to confirm ("I assumed … right?"). Then the interview frontier.
3. **Rounds of ≤ 4** (`ROUND_SIZE`) for a chat UI; unanswered questions stay in the frontier (partial answers OK).
   A round is stored and stable until answered (refresh shows the same questions).
4. **Product-specific** — the AI interviewer (`packages/ai/prompts/grill-round.md`) sees the Blueprint, the
   verbatim conversation, references and settled decisions; every question must mention this product.
   Logical order: purpose & users → core journey → pages → rules & permissions → content → look & feel →
   states & edge cases → devices.
5. **Expertise-adaptive** — non-technical users are never asked technical questions (framework, backend,
   validation, code). Go Ship decides those with prototype defaults. Bank questions carry `technical: true`.
6. **Coverage-tracked** — each question fills one of the 10 frontend-prompt coverage areas; thin areas are
   passed to the AI; budget 25 interview answers ("Ask me more" = deeper).
7. **Answers** — "yes" accepts the recommendation; own words are interpreted into Blueprint items for the
   question's `mapsTo` list (never elsewhere); "not sure" becomes an open item, never a silent guess.
8. **Challenge** — every interpreted answer is checked for contradictions → next round resolves them.
9. **Traceability & edits** — each answer returns a Blueprint diff; editing replaces only items that answer
   created; dependents are flagged. Re-analysis after new input never overwrites settled decisions (BR-12).
10. **Language** — questions in the project language (Arabic/English).
11. **Offline fallback** — without a real AI the question bank (`packages/content`) provides the frontier
    (the UI shows a "Demo mode" banner because results are generic).

## Where things live

- Order/frontier/coverage rules: `packages/core/src/grill-up/` (`select-round.ts`, `review-questions.ts`)
- Round orchestration + AI/bank choice: `packages/services/src/grill-round.ts`, `grill.service.ts`
- Interviewer prompt: `packages/ai/prompts/grill-round.md`
