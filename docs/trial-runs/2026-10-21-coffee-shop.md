# Trial run 2 — Coffee Shop PWA (Wizard of Oz)

Date: 2026-10-21 · Project: `prj_8bab70f138044e65` · Target tool: Lovable

**How this run worked:** no API key. Go Ship's MCP server ran in demo (fake) mode for storage and
prompt assembly; Claude (the MCP host) did the AI work by hand, following
`packages/ai/src/prompts/extract-blueprint.md` and `grill-round.md`. Answers were stored verbatim.

## Head-to-head test

Paste **A** into a fresh Lovable project, and **B** into another fresh Lovable project. Compare.

| Check                        | A (raw idea) | B (Go Ship) |
| ---------------------------- | ------------ | ----------- |
| Pages/features missing       |              |             |
| Broken flows                 |              |             |
| Follow-up fix prompts needed |              |             |
| Arabic RTL correct           |              |             |
| Admin orders screen exists   |              |             |
| Would show a client?         |              |             |

### A — raw idea (paste as-is)

```
hey so i have a small coffee shop and i want an app for it, like a pwa so people can add it to their phone home screen without the app store.

main stuff:

show our menu with prices and pics (coffee, cold drinks, sweets)
people order from the app and pick it up from the shop. pickup only, no delivery
loyalty stars, like every drink = 1 star and after 10 stars you get a free drink
digital receipts so they can see their old orders
show where we are on a map + our opening hours

me as the owner i want a simple admin page to change the menu, prices and mark stuff as sold out.

i want it to look clean and warm, like coffee colors. should work in arabic and english.
```

### B — Go Ship prompt

```markdown
# Frontend Implementation Prompt — Coffee Shop PWA

Target tool: **Lovable** · Preferred stack: React + Vite + Tailwind + shadcn/ui

## Overview

A PWA for a small coffee shop that customers add to their phone home screen without the app store. Customers browse the menu, order for pickup, collect loyalty stars and see digital receipts; the owner manages the menu, prices and sold-out items from a simple admin page. Clean, warm coffee-colored look, in Arabic and English.

## Goals

- Give the coffee shop its own app customers can add to their phone home screen without the app store (PWA)
- Let customers order ahead and pick up at the shop
- Bring customers back with loyalty stars (every drink = 1 star, 10 stars = free drink)
- Let the owner manage the menu, prices and sold-out items without help

## Target Users

- Customers of the coffee shop ordering from their phone
- The shop owner, managing the menu from an admin page
- Customers speak Arabic or English

## Core Features

- [MUST] Menu with prices and pictures, grouped into coffee, cold drinks and sweets
- [MUST] Order from the app and pick up at the shop — pickup only, no delivery
- [MUST] Loyalty stars: every drink = 1 star, after 10 stars a free drink
- [MUST] Digital receipts so customers can see their old orders
- [MUST] Shop location on a map plus opening hours
- [MUST] Admin page: change the menu, change prices, mark items as sold out
- [MUST] Arabic and English, with right-to-left layout for Arabic
- [MUST] Installable PWA (add to home screen)
- [MUST] Cart where customers review items before placing the order
- [SHOULD] Order status for the customer (e.g. received → preparing → ready for pickup)
- [MUST] Customer account (phone or email) so stars and receipts are kept
- [MUST] Checkout places the order with 'pay at counter on pickup'; receipt shows amount due / paid at counter
- [MUST] Guest checkout with name only; gentle prompt to sign in to earn stars (guest orders earn no stars)
- [MUST] 'As soon as possible' by default, with an option to pick a later time today within opening hours.
- [MUST] Drinks have Size (Small/Medium/Large, price changes), Milk (regular, oat, almond, +price for plant milk), Sugar level, and Extra shot (+price). Sweets have no options.
- [SHOULD] Admin can edit drink option prices (size, plant milk, extra shot)
- [MUST] Only drinks earn stars (1 per drink, any size); at 10 stars the customer picks any drink free (options like plant milk still charged); stars added when the order is collected.

## Pages & Routes

- Menu (home)
- Item details
- Cart & checkout
- Order confirmation / status
- Loyalty stars
- Order history & receipts
- Location & opening hours
- Sign in
- **Admin** — menu & prices management
- **Admin has a live Orders screen** — new orders appear with a sound, owner taps Preparing → Ready → Collected, which updates the customer's status and adds stars on Collected.

## User Flows

- Customer: open menu → pick items → cart → place pickup order → see status → collect at shop → earn stars
- Customer: reach 10 stars → redeem a free drink on an order
- Customer: open order history → view a receipt
- Owner: open admin → edit item / price → mark sold out → change shows on customer menu
- Guests can order with just a name; signing in is only needed to earn stars and keep receipts.
- Owner: new order arrives (sound) → tap Preparing → Ready → Collected → customer status updates, stars added on Collected

## Constraints

- Pickup only — no delivery
- Must work in Arabic and English
- Look clean and warm, coffee colors
- Mobile-first (customers use phones)
- Pay at the counter on pickup only — no payment in the app.
- One shop location; app opens in Arabic by default with an easy switch to English that is remembered.
- Cream background, espresso-brown text, caramel accent buttons, rounded cards with big food photos, friendly rounded fonts that support Arabic, light mode only.

## Implementation Rules

- Frontend only. Simulate backend, auth and data with mock data and local state.
- Implement loading, empty, success and error states for every data view and form.
- Mobile-first: design every screen for phones (≥360px) first; tablet and desktop must still work.
- Installable PWA: web app manifest, app icons, and a service worker so it can be added to the home screen.
- Right-to-left support: set dir="rtl" for Arabic, use logical spacing (start/end), and mirror icons that point a direction.
- Keep UI components presentational; put logic in hooks/services; small single-purpose files.
- Build in phases: layout & navigation first, then each page, then states and polish.
- Use shadcn/ui components and Tailwind; avoid custom CSS files.

## Acceptance Checklist

- [ ] Menu with prices and pictures, grouped into coffee, cold drinks and sweets
- [ ] Order from the app and pick up at the shop — pickup only, no delivery
- [ ] Loyalty stars: every drink = 1 star, after 10 stars a free drink
- [ ] Digital receipts so customers can see their old orders
- [ ] Shop location on a map plus opening hours
- [ ] Admin page: change the menu, change prices, mark items as sold out
- [ ] Arabic and English, with right-to-left layout for Arabic
- [ ] Installable PWA (add to home screen)
- [ ] Cart where customers review items before placing the order
- [ ] Order status for the customer (e.g. received → preparing → ready for pickup)
- [ ] Customer account (phone or email) so stars and receipts are kept
- [ ] Checkout places the order with 'pay at counter on pickup'; receipt shows amount due / paid at counter
- [ ] Guest checkout with name only; gentle prompt to sign in to earn stars (guest orders earn no stars)
- [ ] 'As soon as possible' by default, with an option to pick a later time today within opening hours.
- [ ] Drinks have Size (Small/Medium/Large, price changes), Milk (regular, oat, almond, +price for plant milk), Sugar level, and Extra shot (+price). Sweets have no options.
- [ ] Admin can edit drink option prices (size, plant milk, extra shot)
- [ ] Only drinks earn stars (1 per drink, any size); at 10 stars the customer picks any drink free (options like plant milk still charged); stars added when the order is collected.
- [ ] All pages reachable via navigation
- [ ] No console errors; works well on a 360px phone screen and still works on desktop
- [ ] App can be installed to the home screen
- [ ] Layout is correct in both left-to-right and right-to-left
```

## What Go Ship added beyond the raw idea

8 decisions the raw idea left open, each of which an AI builder would otherwise guess:
pay at counter only · guest ordering · pickup time · drink options and prices · exact star rules ·
live admin Orders screen · one shop + Arabic default · concrete visual style.
Plus 13 inferred items the user confirmed (cart, order status, sign-in, page list, flows, mobile-first).

## Findings (product issues seen in this run)

1. **Demo-mode extraction is unusable.** It pasted whole sentences into wrong sections
   ("main stuff:" became a MUST feature, the greeting became a page) and produced zero user flows.
2. **Verbatim answers leak into the prompt.** _Fixed:_ the prompt now drops reply words ("Yes —",
   "Sure,", "نعم،") when rendering (`core/src/prompt/clean-text.ts`); stored text is unchanged.
   `interpret-answer.md` now also asks the AI to write items as requirements, not replies.
3. **Pages section mixes a description into a page name.** _Fixed:_ page entries render as a bold
   short name followed by the description; the interpreter prompt asks for short page names.
4. **Duplicates.** _Fixed for exact repeats_ (ignoring reply words, case, punctuation) at assembly.
   _Fixed upstream for refinements:_ the interpreter can now return `refine` to update an existing
   item instead of appending a near-duplicate. This run's Blueprint still has two overlaps (star
   rules; account vs guest) because its answers were entered by hand before `refine` existed, and a
   prompt-ready Blueprint is locked.
5. **Generic implementation rules.** _Fixed:_ rules and checklist now adapt to the Blueprint —
   mobile-first, PWA install, and right-to-left lines appear only when the project needs them.

Prompt **B** above is the regenerated version (after fixes 2–5). 6. **Fixed in this session:** web app crashed on Grill Up answers ("Missing template variable:
language") because Turbopack resolved the wrong prompt file; fixed in `packages/ai/src/template.ts`.
