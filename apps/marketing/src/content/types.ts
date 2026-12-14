/**
 * Shape of all marketing copy. Every locale must satisfy it, so a missing Arabic string is a
 * type error rather than a blank on the page. Copy only: no JSX, no logic.
 */
export interface NavItem {
  label: string;
  href: string;
}

/** Header, footer and page-level strings shared by every page. */
export interface SiteCopy {
  skipLink: string;
  nav: NavItem[];
  navLabel: string;
  headerCta: NavItem;
  theme: { toLight: string; toDark: string; fallback: string };
  footer: {
    tagline: string;
    legalLabel: string;
    legal: NavItem[];
    notAffiliated: string;
  };
  notFound: { title: string; body: string; home: string };
}

export interface HeroCopy {
  title: string;
  lead: string;
  primaryCta: NavItem;
  secondaryCta: NavItem;
  /** Captions for the decorative plan artifacts around the hero (aria-hidden). */
  artifacts: {
    prd: string;
    flow: string;
    checklist: string;
    blueprint: string;
    app: string;
    prompt: string;
    architecture: string;
    schema: string;
  };
}

export interface ToolsCopy {
  intro: string;
  listLabel: string;
  /** Names only: logo use waits for owner decision D-M6. */
  names: string[];
  note: string;
}

export interface BenefitCopy {
  title: string;
  body: string;
}

export interface BenefitsCopy {
  kicker: string;
  title: string;
  items: [BenefitCopy, BenefitCopy, BenefitCopy];
}

export interface FaqCopy {
  kicker: string;
  title: string;
  items: { question: string; answer: string }[];
}

export interface EarlyAccessCopy {
  kicker: string;
  title: string;
  lead: string;
  pointsLabel: string;
  points: [string, string, string];
  form: {
    legend: string;
    emailLabel: string;
    emailPlaceholder: string;
    updatesLabel: string;
    submit: string;
    /** Shown while the form is disabled (until the waitlist backend ships in M5). */
    notOpenYet: string;
    confirmNote: string;
    privacyPrefix: string;
    privacyLink: NavItem;
  };
}

export interface HomeCopy {
  hero: HeroCopy;
  tools: ToolsCopy;
  benefits: BenefitsCopy;
  faq: FaqCopy;
  earlyAccess: EarlyAccessCopy;
}
