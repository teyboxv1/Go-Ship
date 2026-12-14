/**
 * Shape of all marketing copy. Every locale must satisfy it, so a missing Arabic string is a
 * type error rather than a blank on the page. Copy only: no JSX, no logic.
 */
export interface NavItem {
  label: string;
  href: string;
}

export interface SiteCopy {
  skipLink: string;
  nav: NavItem[];
  navLabel: string;
  headerCta: NavItem;
  theme: { toLight: string; toDark: string; fallback: string };
  home: {
    title: string;
    lead: string;
    primaryCta: NavItem;
    earlyAccessTitle: string;
    earlyAccessBody: string;
  };
  footer: {
    tagline: string;
    legalLabel: string;
    legal: NavItem[];
    notAffiliated: string;
  };
  notFound: { title: string; body: string; home: string };
}
