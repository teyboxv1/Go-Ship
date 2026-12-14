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
  /** Labels for the menu button on narrow screens. */
  menu: { open: string; close: string };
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
  howItWorks: HowItWorksCopy;
  benefits: BenefitsCopy;
  proof: ProofCopy;
  faq: FaqCopy;
  earlyAccess: EarlyAccessCopy;
}

/* ---------- How it works (walkthrough, before/after, what changes) ---------- */

/** What a walkthrough step shows as its example (each kind has its own layout). */
export type StepExample =
  | { kind: 'idea'; quote: string; note: string }
  | { kind: 'questions'; items: { question: string; topic: string }[] }
  | { kind: 'decisions'; items: { area: string; choice: string; why: string }[] }
  | { kind: 'prompt'; heading: string; lines: { label?: string; text: string }[] };

export interface WalkthroughStep {
  title: string;
  /** The Go Ship stage this step belongs to (shown under the step title). */
  stage: string;
  body: string;
  example: StepExample;
}

export interface BookingMockCopy {
  heading: string;
  caption: string;
  appTitle: string;
  account: string;
  dayLabel: string;
  timeLabel: string;
  /** Times in the slot grid; `state` drives the look only. */
  slots: { time: string; state: 'free' | 'taken' | 'picked' | 'double' }[];
  /** The note under the button (a warning for the direct build, a policy for Go Ship). */
  status: { tone: 'warn' | 'good'; text: string };
  extra?: string;
  cta: string;
  covered: { label: string; done: boolean }[];
}

export interface HowItWorksCopy {
  kicker: string;
  title: string;
  lead: string;
  illustrative: string;
  tabsLabel: string;
  tabs: { walkthrough: string; compare: string; changes: string };
  walkthrough: {
    stepsLabel: string;
    back: string;
    next: string;
    restart: string;
    steps: [WalkthroughStep, WalkthroughStep, WalkthroughStep, WalkthroughStep];
  };
  compare: {
    ideaLabel: string;
    idea: string;
    days: { day: string; date: string }[];
    coveredLabel: string;
    direct: BookingMockCopy;
    goShip: BookingMockCopy;
    note: string;
  };
  changes: {
    caption: string;
    columns: [string, string, string];
    rows: { area: string; direct: string; goShip: string }[];
    note: string;
  };
}

/* ---------- Technical proof (sourced excerpts; proof.test.ts keeps them true) ---------- */

export interface ProofItem {
  label: string;
  title: string;
  body: string;
  /** Shown as code. Every non-empty line, trimmed, occurs verbatim in `source`. */
  excerpt: string[];
  /** Repository path the excerpt comes from. */
  source: string;
  /** The test or script that checks this behaviour (must exist). */
  checkedBy: string;
}

export interface ProofCopy {
  kicker: string;
  title: string;
  lead: string;
  sourceLabel: string;
  checkedByLabel: string;
  items: ProofItem[];
  note: string;
}
