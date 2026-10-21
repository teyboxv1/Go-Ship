# Frontend Implementation Prompt — FitBook

Target tool: **Lovable** · Preferred stack: React + Vite + Tailwind + shadcn/ui

## Overview

FitBook is a mobile-first class booking app for small gyms and personal trainers. Members book and cancel class spots, trainers manage classes and capacity, and owners track weekly bookings and popular classes.

## Goals

- Let gym members book class spots quickly from their phone
- Give gym owners visibility into weekly bookings and the most popular classes

## Target Users

- Gym members — book and cancel classes on the go
- Trainers — create classes and see attendees
- Gym owners — monitor bookings and class popularity

## Core Features

- [MUST] Browse classes (schedule list with time, trainer, spots left)
- [MUST] Book a spot in a class; blocked when the class is full
- [MUST] Cancel a booking up to 2 hours before class start; cancel disabled after that
- [MUST] Trainers create classes with a capacity limit
- [MUST] Trainers see the list of members who booked each class
- [MUST] Owner dashboard: bookings per week chart and most popular classes
- [COULD] Waitlist when a class is full _(assumption — verify)_
- [SHOULD] Members book and cancel (cancel only until 2h before start, with confirmation). Booking is blocked when the class is full. Trainers create, edit and delete their classes; deleting a class with bookings needs confirmation.
- [SHOULD] Three roles: member, trainer, owner. Use a role switcher in the header for the prototype.

## Pages & Routes

- Class schedule (members)
- Class detail with book/cancel action _(assumption — verify)_
- My bookings (members) _(assumption — verify)_
- Create/edit class (trainers)
- Class attendees (trainers)
- Owner dashboard
- Schedule
- Class detail
- My bookings
- Trainer classes
- Create class
- Attendees
- Owner dashboard
- Today's class schedule with a day picker and a clear Book button on each class

## User Flows

- Member: open schedule → pick class → book → see it in My bookings → optionally cancel (≥2h before)
- Trainer: create class with capacity → view who booked
- Owner: open dashboard → review weekly bookings and top classes
- Member opens the schedule, filters by day, taps a class, books it, and sees it under My bookings with a cancel button that disappears 2 hours before start.
- Bottom tab bar (mobile)

## Constraints

- Mobile-first: must work well on phones

## Navigation & User Journeys

- **Describe the single most important journey a user takes, step by step.** Member opens the schedule, filters by day, taps a class, books it, and sees it under My bookings with a cancel button that disappears 2 hours before start.
- **How should users navigate between pages?** Bottom tab bar (mobile)

## Pages & Structure

- **Which pages or screens does the app need? List each one with its purpose.** Schedule, Class detail, My bookings, Trainer classes, Create class, Attendees, Owner dashboard
- **What should a first-time visitor see on the very first screen?** Today's class schedule with a day picker and a clear Book button on each class

## Interactions & Business Rules

- **What can users create, edit, delete or trigger? Any rules (limits, approvals, conditions)?** Members book and cancel (cancel only until 2h before start, with confirmation). Booking is blocked when the class is full. Trainers create, edit and delete their classes; deleting a class with bookings needs confirmation.
- **Are there different types of users (e.g. admin vs member)? What can each do?** Three roles: member, trainer, owner. Use a role switcher in the header for the prototype.

## Forms & Validation

- **Which forms does the app need, and what fields does each have?** Create class: name, trainer, date, start time, duration (min), capacity (1-50), description
- **How strict should validation be?** Inline + on submit

## Components

- **Which key UI elements must exist? (e.g. cards, tables, charts, modals, search)** Cards, Charts, Modals/dialogs, Toasts/notifications, Forms, Tabs

## Loading, Empty, Success & Error States

- **What should users see when there is no data yet (first use)?** Members with no bookings see "No bookings yet" and a button to the schedule
- **How should errors and successes be communicated?** Both

## UI/UX Direction

- **What visual style fits the product?** Bold & colorful

## Mock Data & Simulated Functionality

- **What example data should the app show so it feels real?** 3 trainers, 15 classes across this week with mixed capacity (some full), 30 members, 8 weeks of booking history for the dashboard
- **Which backend features should be simulated? (login, saving, payments, emails)** Login/sign-up, Saving data

## Responsive Behavior

- **Which device matters most to your users?** Mobile
- **On mobile, how should the navigation behave?** Bottom tab bar

## Code Organization

- **Any preferred framework or libraries?** No preference — recommend
- **How important is clean, extendable code vs. speed of getting something visible?** Balanced

## Open Decisions

Use sensible defaults and keep them easy to change:

- What is the single most important action a user must complete?
- What visual style should the product have?
- Can a member book the same class more than once / multiple classes at the same time?
- Single gym or multiple gyms per account?
- Do you have brand colors, fonts or a logo? If yes, describe them.
- Do you have brand colors, fonts or a logo? If yes, describe them.

## Implementation Rules

- Frontend only. Simulate backend, auth and data with mock data and local state.
- Implement loading, empty, success and error states for every data view and form.
- Fully responsive: mobile (≥360px), tablet, desktop.
- Keep UI components presentational; put logic in hooks/services; small single-purpose files.
- Build in phases: layout & navigation first, then each page, then states and polish.
- Use shadcn/ui components and Tailwind; avoid custom CSS files.

## Acceptance Checklist

- [ ] Browse classes (schedule list with time, trainer, spots left)
- [ ] Book a spot in a class; blocked when the class is full
- [ ] Cancel a booking up to 2 hours before class start; cancel disabled after that
- [ ] Trainers create classes with a capacity limit
- [ ] Trainers see the list of members who booked each class
- [ ] Owner dashboard: bookings per week chart and most popular classes
- [ ] Waitlist when a class is full
- [ ] Members book and cancel (cancel only until 2h before start, with confirmation). Booking is blocked when the class is full. Trainers create, edit and delete their classes; deleting a class with bookings needs confirmation.
- [ ] Three roles: member, trainer, owner. Use a role switcher in the header for the prototype.
- [ ] All pages reachable via navigation
- [ ] No console errors; responsive at all breakpoints
