import { BLUEPRINT_SECTIONS, type Blueprint, type ToolProfile } from '@go-ship/schemas';

export interface ProjectTraits {
  mobileFirst: boolean;
  pwa: boolean;
  rtl: boolean;
}

/** Reads build-relevant traits from confirmed or user-stated Blueprint text. */
export function projectTraits(bp: Blueprint): ProjectTraits {
  const text = BLUEPRINT_SECTIONS.filter((s) => s !== 'openQuestions')
    .flatMap((s) => bp[s])
    .filter((i) => i.status !== 'rejected')
    .map((i) => i.text)
    .join('\n');
  return {
    mobileFirst: /mobile[- ]first|\bpwa\b|home screen|phones?\b/i.test(text),
    pwa: /\bpwa\b|home screen|installable/i.test(text),
    rtl: /arabic|hebrew|persian|farsi|urdu|عربي|rtl|right-to-left/i.test(text),
  };
}

/** Implementation rules that fit this project instead of one generic list. */
export function implementationRules(t: ProjectTraits, tool: ToolProfile): string[] {
  return [
    'Frontend only. Simulate backend, auth and data with mock data and local state.',
    'Implement loading, empty, success and error states for every data view and form.',
    t.mobileFirst
      ? 'Mobile-first: design every screen for phones (≥360px) first; tablet and desktop must still work.'
      : 'Fully responsive: mobile (≥360px), tablet, desktop.',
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
    'Keep UI components presentational; put logic in hooks/services; small single-purpose files.',
    ...tool.promptStyle.notes,
  ];
}

/** Closing checklist lines that match the same traits. */
export function checklistExtras(t: ProjectTraits): string[] {
  return [
    'All pages reachable via navigation',
    t.mobileFirst
      ? 'No console errors; works well on a 360px phone screen and still works on desktop'
      : 'No console errors; responsive at all breakpoints',
    ...(t.pwa ? ['App can be installed to the home screen'] : []),
    ...(t.rtl ? ['Layout is correct in both left-to-right and right-to-left'] : []),
  ];
}
