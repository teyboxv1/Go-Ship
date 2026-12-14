import type { WalkthroughStep } from '../types';

/*
 * The four-step walkthrough in "How it works". One illustrative project (a salon booking app)
 * runs through every step. The stages match the product's real flow: idea → Grill Up → Tech Grill
 * → tool-specific prompt (docs/PLAN.md, modules 01–03).
 */
export const walkthroughSteps = (
  brand: string,
): [WalkthroughStep, WalkthroughStep, WalkthroughStep, WalkthroughStep] => [
  {
    title: 'Share your idea',
    stage: 'You describe it',
    body: 'Start with a sentence. It does not need to be complete or technical.',
    example: {
      kind: 'idea',
      quote: 'An appointment booking app for my salon.',
      note: `${brand} reads the idea back to you before asking anything, so you can add details first or start refining.`,
    },
  },
  {
    title: 'Define the product',
    stage: 'Grill Up',
    body: `${brand} asks one question at a time, with suggested answers, until the product is clear enough to build.`,
    example: {
      kind: 'questions',
      items: [
        { question: 'Who books, and who manages the calendar?', topic: 'Users and roles' },
        { question: 'What happens if two clients pick the same time?', topic: 'Business rule' },
        { question: 'Can clients cancel? Until when?', topic: 'Business rule' },
        { question: 'How does a client know the booking worked?', topic: 'User journey' },
      ],
    },
  },
  {
    title: 'Plan the technology',
    stage: 'Tech Grill',
    body: 'It recommends a setup for your project and your tool, explains each choice in plain language, and lets you change it.',
    example: {
      kind: 'decisions',
      items: [
        { area: 'Data', choice: 'A database', why: 'Bookings must be saved and shared.' },
        { area: 'Access', choice: 'Email sign-in, two roles', why: 'Clients and the owner.' },
        { area: 'Integrity', choice: 'One booking per slot', why: 'Enforced by the database.' },
        { area: 'Notifications', choice: 'Confirmation email', why: 'Sent after each booking.' },
      ],
    },
  },
  {
    title: 'Guide the build',
    stage: 'Prompt output',
    body: 'You get step-by-step instructions written for the AI coding tool you use, one build phase at a time.',
    example: {
      kind: 'prompt',
      heading: 'Phase 1 · Salon booking · for Lovable',
      lines: [
        { label: 'Goal', text: 'Clients book appointments; the owner manages them.' },
        { label: 'Users', text: 'client, owner (email sign-in)' },
        { label: 'Rules', text: 'One booking per time slot. Free cancellation until 24h before.' },
        { label: 'Data', text: 'services, slots, bookings (saved in the database)' },
        {
          label: 'Done when',
          text: 'booking, confirmation, cancellation and the mobile layout work end to end.',
        },
      ],
    },
  },
];
