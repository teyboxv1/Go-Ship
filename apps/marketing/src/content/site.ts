import type { SiteCopy } from './types';

/** Section ids shared by the nav, the CTAs and the sections. M2b adds how-it-works and proof. */
export const SECTION = {
  benefits: 'benefits',
  faq: 'faq',
  earlyAccess: 'early-access',
} as const;

export const joinWaitlist = { label: 'Join the waitlist', href: `#${SECTION.earlyAccess}` };

/** English chrome copy. Arabic arrives in M6 with the same SiteCopy type. */
export const siteCopy: SiteCopy = {
  skipLink: 'Skip to content',
  navLabel: 'Main',
  nav: [
    { label: 'Benefits', href: `#${SECTION.benefits}` },
    { label: 'FAQ', href: `#${SECTION.faq}` },
    { label: 'Early access', href: `#${SECTION.earlyAccess}` },
  ],
  headerCta: joinWaitlist,
  theme: { toLight: 'Switch to light theme', toDark: 'Switch to dark theme', fallback: 'Theme' },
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
