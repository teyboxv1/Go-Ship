import {
  BLUEPRINT_SECTIONS,
  type Blueprint,
  type ResponsiveGuide,
  type ToolProfile,
} from '@go-ship/schemas';

export interface ProjectTraits {
  mobileFirst: boolean;
  pwa: boolean;
  rtl: boolean;
  /** Two languages (e.g. Arabic + English): needs a language switcher and string files. */
  bilingual: boolean;
}

/** Reads build-relevant traits from confirmed or user-stated Blueprint text. */
export function projectTraits(bp: Blueprint): ProjectTraits {
  const text = BLUEPRINT_SECTIONS.filter((s) => s !== 'openQuestions')
    .flatMap((s) => bp[s])
    .filter((i) => i.status !== 'rejected')
    .map((i) => i.text)
    .join('\n');
  const rtl = /arabic|hebrew|persian|farsi|urdu|عربي|rtl|right-to-left/i.test(text);
  return {
    // "phone number" is a sign-in detail, not a sign that most users are on phones.
    mobileFirst: /mobile[- ]first|\bpwa\b|home screen|phones?\b(?!\s+numbers?)/i.test(text),
    pwa: /\bpwa\b|home screen|installable/i.test(text),
    rtl,
    bilingual:
      /bilingual|two languages|both languages|multi-?lingual|ثنائي اللغة/i.test(text) ||
      (rtl && /\benglish\b|إنجليزي/i.test(text)),
  };
}

/** Names of the main sections in the navigation (Blueprint sections, else confirmed pages). */
export function navSections(bp: Blueprint): string[] {
  const modules = bp.modules.filter((m) => m.status !== 'rejected').map((m) => m.name);
  if (modules.length) return modules;
  const pages = bp.pages.filter((p) => p.status === 'confirmed');
  return pages.length ? pages.map((p) => p.text.split(/\s*[(:—]/)[0]!.trim()) : ['Main'];
}

/**
 * Phone navigation that fits the sections every user sees: bottom tabs for a few, a drawer for
 * many. Staff sections (admin, dashboard…) are kept out of it and get their own rule.
 */
export function navigationRule(g: ResponsiveGuide, sections: string[]): string[] {
  const n = g.navigation;
  const isStaff = (s: string) => n.staffWords.some((w) => s.toLowerCase().includes(w));
  const staff = sections.filter(isStaff);
  // An app that is all staff sections (an admin tool) keeps them as its main navigation.
  const main = staff.length < sections.length ? sections.filter((s) => !isStaff(s)) : sections;
  const fill = (t: string, names: string[]) =>
    t.replace('{count}', String(names.length)).replace('{names}', names.join(', '));
  return [
    fill(main.length <= n.maxTabs ? n.tabs : n.drawer, main),
    ...(main.length < sections.length ? [fill(n.staff, staff)] : []),
  ];
}

/** Mobile rules for this project: phone navigation + the shared rules (phones first when most users are on phones). */
export function mobileRules(g: ResponsiveGuide, t: ProjectTraits, sections: string[]): string[] {
  return [
    ...(t.mobileFirst
      ? ['Most users are on phones: the phone layout is the main design, not a shrunk desktop.']
      : []),
    ...navigationRule(g, sections),
    ...g.rules,
  ];
}

const responsiveLine = (t: ProjectTraits) =>
  t.mobileFirst
    ? 'Mobile-first: design every screen for phones (≥360px) first; tablet and desktop must still work.'
    : 'Fully responsive: mobile (≥360px), tablet, desktop.';

/**
 * Implementation rules that fit this project instead of one generic list.
 * `mobile` replaces the one-line responsive rule; `structured` drops the generic "presentational"
 * rule because a folder structure section already says where code goes.
 */
export function implementationRules(
  t: ProjectTraits,
  tool: ToolProfile,
  opts: { mobile?: string[]; structured?: boolean } = {},
): string[] {
  return [
    'Frontend only. Simulate backend, auth and data with mock data and local state.',
    'Implement loading, empty, success and error states for every data view and form.',
    IMAGE_RULE,
    ...(opts.mobile ?? [responsiveLine(t)]),
    ...(t.pwa
      ? [
          'Installable PWA: web app manifest, app icons, and a service worker so it can be added to the home screen.',
        ]
      : []),
    ...(t.rtl
      ? [
          'Right-to-left support: set dir="rtl" for Arabic, use logical spacing (start/end), and mirror icons that point a direction.',
        ]
      : []),
    ...(t.bilingual ? i18nRules() : []),
    ...(opts.structured
      ? []
      : [
          'Keep UI components presentational; put logic in hooks/services; small single-purpose files.',
        ]),
    ...tool.promptStyle.notes,
  ];
}

/**
 * Gray placeholder boxes make any design look unfinished. Mock image URLs must be real photos
 * that match what they show (a hotel looks like that kind of hotel, a perfume like a perfume).
 */
export const IMAGE_RULE =
  'Images: use real photos that match the subject, never gray placeholders or random pictures — e.g. Unsplash URLs (`https://images.unsplash.com/photo-…?w=800&q=80`) of the actual thing (this destination, this kind of hotel room, this product type). Each record gets its own fitting image; every image has meaningful alt text, a fixed aspect ratio and `object-fit: cover`, and a soft colored fallback if it fails to load.';

/** Closing checklist lines that match the same traits (`doneCheck` = the screen-size check). */
export function checklistExtras(t: ProjectTraits, doneCheck?: string): string[] {
  return [
    'All pages reachable via navigation',
    ...(doneCheck
      ? [doneCheck, 'No console errors']
      : [
          t.mobileFirst
            ? 'No console errors; works well on a 360px phone screen and still works on desktop'
            : 'No console errors; responsive at all breakpoints',
        ]),
    ...(t.pwa ? ['App can be installed to the home screen'] : []),
    ...(t.rtl ? ['Layout is correct in both left-to-right and right-to-left'] : []),
    ...(t.bilingual
      ? ['Switching language changes every text on screen — no untranslated strings']
      : []),
  ];
}

/** i18n spec for bilingual projects: switcher, string files, bilingual content, locale formats. */
export function i18nRules(): string[] {
  return [
    'Two languages: a language switcher in the header; the choice is remembered and also switches `dir` (rtl/ltr).',
    'No hard-coded UI text: every label, button, message and empty/error text lives in string files (e.g. `src/i18n/en.json`, `src/i18n/ar.json`) with the same keys.',
    'Mock content (names, descriptions, categories) exists in both languages.',
    'Dates, numbers and prices use `Intl` formatting for the active language.',
  ];
}
