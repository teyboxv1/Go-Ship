# Proof-of-value benchmark

How to prove Go Ship's prompts give better apps for fewer credits than a direct prompt.
Score real runs only — never estimate.

## The ideas (same input every run)

| # | Idea | Why it is here |
|---|---|---|
| 1 | Coffee shop pickup app — menu, cart, pickup orders, loyalty stars (see `docs/trial-runs/2026-10-21-coffee-shop.md`) | Small app, phone-first |
| 2 | Gym class booking dashboard — classes, bookings, members, owner stats (see `docs/trial-runs/2026-10-21-fitbook.md`) | Data-heavy, two roles |
| 3 | Arabic + English clinic appointments app — book, reschedule, reminders, admin calendar | RTL + bilingual, mobile |

Paste the idea text exactly as written here into Go Ship and into the direct prompt.
The direct prompt is: `Build this app: <idea text>`.

## Run rules

- Same tool, same model, same plan for both runs; fresh project each time.
- Go Ship run: paste the recommended prompt (or each phase in order) plus the exported rules file.
  After each phase run Build Check and paste its fix prompt if it fails.
- Direct run: paste the direct prompt, then fix with your own short messages until it works.
- Stop when every feature of the idea works, or after 15 messages.

## Scorecard (one column per tool × prompt)

Existing KPIs, scored 0–5 with the same weights as before:

| KPI | Weight |
|---|---|
| Requirements & feature coverage | 30% |
| Functional reliability & regression | 25% |
| Code architecture & maintainability | 20% |
| UI/UX quality & responsiveness | 15% |
| Development efficiency | 10% |

New rows (not weighted yet — record the numbers):

| Row | How to measure |
|---|---|
| Mobile (0–5) | Open the app at 360px, 768px and desktop. 5 = nothing cut off, no sideways scroll, phone navigation works; −1 per screen with a problem |
| Messages sent | Every prompt you pasted, fixes included |
| Fix rounds | Messages that only fixed something |
| Credits / tokens used | Lovable: credits used in the project. Claude Code: `/cost` at the end. Codex: total tokens shown for the session. Replit: checkpoints / usage shown |
| Folder structure followed (yes / partly / no) | Compare with the "Folder structure" section of the prompt |

## Before / after

Run each idea once on the commit before the change and once after, per tool.
Write the results in `docs/benchmarks/YYYY-MM-DD-<idea>.md` with the commit hash, tool, model,
the filled scorecard and two lines on what went wrong.
