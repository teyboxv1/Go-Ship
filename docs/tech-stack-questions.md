# Tech Stack Questions (Module 03)

Questions for the Tech Stack step, written for both non-technical users and vibe coders.

Principle: **ask only what changes the output.** Each question lists when to skip it because
Module 01 (Input) or Module 02 (Grill Up) already answered it.

> Note: the Module 02 spec (FR-02) is missing the table that names the five critical topics.
> This file covers Module 03 tech questions only.

## Core questions (always considered)

| # | Non-technical wording | Technical wording (vibe coder) | Suggested answers | Skip if… | What it changes |
|---|---|---|---|---|---|
| 1 | Where do you want to build your app? | Target AI coding tool? | Lovable · Bolt · v0 · Cursor · Claude Code · Not sure, recommend one | Tool already named in Module 01 | Prompt format, length and phasing (tool profile) |
| 2 | Do you want to keep and edit the code yourself later, or just have a working app? | Need code ownership / export (GitHub), or is a hosted builder fine? | Just a working app · I want the code · Not sure | Vibe coder already picked an IDE tool | Builder vs IDE recommendation (`wantsCodeOwnership`) |
| 3 | Where will people mostly use it? | Primary platform and viewport? | Phone · Computer · Both · Phone, installable on the home screen | Grill Up already says "PWA" or "mobile-first" | Responsive strategy, PWA manifest and service worker |
| 4 | After the demo, should the app remember real things, like accounts, orders and saved data? | Backend for v1: mock only, BaaS (Supabase/Firebase), or own API? | Demo only for now · Yes, real data · Not sure (demo now, easy to connect later) | Never skipped | Mock layer vs backend wiring, data models in the prompt |
| 5 | How should people sign in? | Auth method(s)? | No sign-in · Email & password · Phone code (SMS) · Google/Apple · Mix | Blueprint has no accounts | Auth screens, provider SDK, session handling |

## Conditional questions (asked only when the Blueprint triggers them)

| # | Non-technical wording | Technical wording | Suggested answers | Ask only if… | What it changes |
|---|---|---|---|---|---|
| 6 | How will customers pay? | Payment provider? | No payment in the app · Card online · Apple Pay · Local gateway (Moyasar, Tap, HyperPay) · Later | Blueprint mentions paying, orders or subscriptions | Checkout UI, provider SDK, test mode |
| 7 | Does the app need to message people? | Notification channel? | Phone notifications · Email · SMS / WhatsApp · None | There are order statuses, bookings or reminders | Push setup, email templates, notification UI |
| 8 | Which of these should the app connect to? (multi-select) | Third-party integrations? | Maps · Calendar · Analytics · Chat / support · None | Features imply them (location, booking…) | SDKs and API keys listed in the prompt |
| 9 | Does the app handle sensitive information? | Data sensitivity / compliance? | No · Health · Money · Children · ID documents | Product type suggests it | Security notes, data minimization, PDPL / GDPR hints |
| 10 | Where should the app live online? | Hosting and domain? | Wherever the builder hosts it · My own domain · Not sure | User wants code ownership, or chose real data | Deploy target (Vercel, Netlify, builder hosting) |

## Vibe-coder-only questions

Never shown to non-technical users. For them, Go Ship picks these defaults and shows them as
editable assumptions.

| # | Question | Suggested answers | Default if skipped |
|---|---|---|---|
| 11 | Framework preference? | React + Vite · Next.js · No preference | From the tool profile |
| 12 | UI library and styling? | shadcn/ui + Tailwind · MUI · Custom | shadcn/ui + Tailwind |
| 13 | State and data fetching? | Local state · TanStack Query · Zustand | Local state + mock services |
| 14 | Existing codebase or conventions to follow? | Yes (paste repo or rules) · No | No |
| 15 | Testing expectations? | None for prototype · Unit · E2E | None for prototype |

## Engine rules

1. **3–5 questions at most** for non-technical users. Questions 1, 2, 4 and 5 cover most
   projects; question 3 is usually answered by Grill Up.
2. **"Not sure" always leads to a recommendation.** Go Ship picks a default and labels it
   *Suggested, not confirmed* until the user accepts it (BR-05).
3. **Never name technology** to non-technical users. Ask about behavior ("remember real things")
   and map it to technology internally.
4. **Reuse Grill Up answers.** Payment, sign-in and device decisions already made there remove
   their questions here.
5. **Show the result as a short stack card**, for example
   *Lovable · React + Tailwind · demo data · phone-first PWA*, with each line editable.

## Example: Coffee Shop PWA (trial run 2)

Already known from Grill Up: pay at counter only (Q6), optional sign-in (Q5), phone-first
installable PWA (Q3). Only two questions remain:

- **Q1** — Where do you want to build your app?
- **Q4** — After the demo, should the app remember real things?
