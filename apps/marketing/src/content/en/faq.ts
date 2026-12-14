import type { FaqCopy } from '../types';

/**
 * FAQ copy. The reference's pricing question is removed (no pricing at launch), and anything not
 * built yet is labelled as planned.
 */
export const faqCopy = (brand: string): FaqCopy => ({
  kicker: 'FAQ',
  title: 'Questions, answered.',
  items: [
    {
      question: `What is ${brand}?`,
      answer: `${brand} turns a rough product idea into a plan your AI coding tool can follow. It asks the questions that matter, writes a product blueprint, recommends a technical direction, and prepares step-by-step prompts for the tool you use. Staying connected to your codebase as it grows is planned, not available yet.`,
    },
    {
      question: 'Does it plan the backend and database too?',
      answer:
        'Yes. Besides the screens, it plans your data, sign-in and roles, and the backend. Backend plans target Supabase, a TypeScript API or Laravel, and include tests that check who can read and change which data. Your AI coding tool writes the code.',
    },
    {
      question: `How does ${brand} reduce rework?`,
      answer:
        'By settling features, rules and dependencies before any code is written. Clear instructions leave less for the AI tool to guess, which means fewer conflicting changes to undo later.',
    },
    {
      question: 'Why not use Claude Code or Lovable directly?',
      answer: `You still do. ${brand} doesn't replace your AI coding tool; it adds the product and technical planning around it, so the tool gets clear instructions for what to build and how it should work.`,
    },
    {
      question: 'Do I need technical experience?',
      answer:
        'No. Questions are asked in plain language, and every recommendation comes with a reason. Complex products may still need a developer’s review before launch.',
    },
    {
      question: 'When can I use it?',
      answer: `${brand} is in private development. Join the waitlist and we’ll email you when early access opens. We only ask for your email address.`,
    },
  ],
});
