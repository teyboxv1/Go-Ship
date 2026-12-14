import type { SiteCopy } from './types';

/** Section ids are shared by the nav and the sections that M2 adds. */
export const SECTION = {
  how: 'how',
  benefits: 'benefits',
  proof: 'proof',
  faq: 'faq',
  earlyAccess: 'early-access',
} as const;

const joinWaitlist = { label: 'Join the waitlist', href: `#${SECTION.earlyAccess}` };

/** English copy. Arabic arrives in M6 as content/ar with the same SiteCopy type. */
export const siteCopy: SiteCopy = {
  skipLink: 'Skip to content',
  navLabel: 'Main',
  nav: [
    { label: 'How it works', href: `#${SECTION.how}` },
    { label: 'Benefits', href: `#${SECTION.benefits}` },
    { label: 'Proof', href: `#${SECTION.proof}` },
    { label: 'FAQ', href: `#${SECTION.faq}` },
  ],
  headerCta: joinWaitlist,
  theme: { toLight: 'Switch to light theme', toDark: 'Switch to dark theme', fallback: 'Theme' },
  home: {
    title: 'AI builds the app. Go Ship helps you build the product.',
    lead: 'Turn a rough idea into a clear product plan, step-by-step instructions for your AI coding tool, and a backend plan that comes with its own tests.',
    primaryCta: joinWaitlist,
    earlyAccessTitle: 'Early access is opening soon.',
    earlyAccessBody:
      'Go Ship is in private development. The waitlist opens here shortly — no account needed.',
  },
  footer: {
    tagline: 'Plan it properly. Then let AI build it.',
    legalLabel: 'Legal',
    legal: [
      { label: 'Privacy', href: '/privacy' },
      { label: 'Terms', href: '/terms' },
    ],
    notAffiliated:
      'Go Ship prepares instructions for third-party AI coding tools and is not affiliated with them.',
  },
  notFound: {
    title: 'This page does not exist.',
    body: 'The link may be old, or the page has moved.',
    home: 'Back to the home page',
  },
};
