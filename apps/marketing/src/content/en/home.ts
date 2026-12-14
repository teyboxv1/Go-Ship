import { joinWaitlist, SECTION } from '../site';
import type { BenefitsCopy, HeroCopy, HomeCopy, ToolsCopy } from '../types';
import { earlyAccessCopy } from './early-access';
import { faqCopy } from './faq';

/*
 * English home-page copy. Built from the brand name so a rename needs no copy change.
 * Honest-content rules (plan §11.4): no pricing, credits, metrics, testimonials, or
 * "secure"/"production-ready" claims; benefits are capability statements.
 */

const hero = (brand: string): HeroCopy => ({
  title: `AI builds the app. ${brand} helps you build the product.`,
  lead: 'Turn a rough idea into a clear product plan, step-by-step instructions for your AI coding tool, and a backend plan that comes with its own tests.',
  primaryCta: joinWaitlist,
  secondaryCta: { label: 'What it plans', href: `#${SECTION.benefits}` },
  artifacts: {
    prd: 'Product requirements',
    flow: 'User flow',
    checklist: 'Feature checklist',
    blueprint: 'Project blueprint',
    app: 'App preview',
    prompt: 'Implementation prompt',
    architecture: 'Architecture',
    schema: 'Database schema',
  },
});

/** The tools Go Ship has a prompt profile for (kept in step with packages/content by a test). */
const tools = (brand: string): ToolsCopy => ({
  intro: 'Prepares instructions for the AI coding tools you already use.',
  listLabel: 'Supported AI coding tools',
  names: ['Lovable', 'Base44', 'Replit Agent', 'v0', 'Claude Code', 'Cursor', 'Codex'],
  note: `${brand} prepares prompts for these tools. It isn't affiliated with or endorsed by them.`,
});

const benefits = (brand: string): BenefitsCopy => ({
  kicker: 'Benefits',
  title: 'A stronger product from the inside out.',
  items: [
    {
      title: 'Plans the rules before code is written',
      body: `${brand} asks about roles, limits and edge cases first, so your AI tool follows decisions instead of guessing them.`,
    },
    {
      title: 'Generates backend tests that check who can see what',
      body: 'Each backend plan comes with tests for which users can read and change which data. You run them on your own project.',
    },
    {
      title: 'Holds actions it can’t enforce',
      body: 'When a rule can’t be enforced by the chosen backend yet, the plan holds that action back and says why, instead of shipping code that only looks safe.',
    },
  ],
});

export const homeCopy = (brand: string): HomeCopy => ({
  hero: hero(brand),
  tools: tools(brand),
  benefits: benefits(brand),
  faq: faqCopy(brand),
  earlyAccess: earlyAccessCopy(brand),
});
