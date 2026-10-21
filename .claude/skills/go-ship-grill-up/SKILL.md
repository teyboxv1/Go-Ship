---
name: go-ship-grill-up
description: Go Ship's enhanced "grill me" requirements-discovery method. Use when designing, implementing or tuning Grill Up questions, ordering, adaptivity or Blueprint updates.
---

# Grill Up method

Base (grill-me): interview relentlessly, **one question at a time**, walk each branch of the decision tree, resolve dependencies in order, and **always give a recommended answer**.

Go Ship enhancements:

1. **Coverage-driven** — every question targets one coverage section: pages & structure, navigation & journeys, UI/UX direction, components, interactions & rules, forms & validation, UI states, responsiveness, mock data, code organization. Stop a section once it is "sufficient".
2. **Hybrid source** — predefined questions from `packages/content/questions/<project-type>` first where relevant; AI follow-ups fill gaps from `open_questions`, `inferred` items and previous answers.
3. **Priority** — ask blocking/high-impact questions first; never ask what the Blueprint already answers.
4. **Expertise-adaptive** — non-technical: plain words, choices + "recommend for me"; semi: choices + short why; vibe coder: technical, denser.
5. **Every question object**: `id, section, text, why_asking, answer_type (single|multi|text|yes_no), options[], recommended {value, reason}, depends_on[]`.
6. **Answers** — "skip/not sure" becomes an open item, never a silent guess. Store answer verbatim + interpreted value.
7. **Challenge** — after each answer, check for contradictions, scope risk and missing flows; raise them as the next question.
8. **Traceability** — each answer returns a Blueprint diff (`answer_id → items changed`); editing a past answer re-evaluates dependents.
9. **Budget** — target 10–25 questions; user may stop early or "go deeper".

Logic lives in `packages/core/grill-up` (selection, ordering, coverage, contradictions) — the LLM only phrases questions and interprets answers.
