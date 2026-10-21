import type { Blueprint, Completeness } from '@go-ship/schemas';

/** Minimum confirmed items for a section to count as complete. */
const TARGETS = {
  goals: 1,
  targetUsers: 1,
  coreFeatures: 3,
  pages: 2,
  userFlows: 1,
} as const;

export function computeCompleteness(bp: Blueprint): Completeness {
  const sections: Record<string, number> = {};
  for (const [section, target] of Object.entries(TARGETS)) {
    const confirmed = bp[section as keyof typeof TARGETS].filter(
      (i) => i.status === 'confirmed',
    ).length;
    sections[section] = Math.min(100, Math.round((confirmed / target) * 100));
  }
  const values = Object.values(sections);
  const overall = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  return { sections, overall };
}

/** Inferred items the user has not yet confirmed or rejected. */
export const pendingInferred = (bp: Blueprint) =>
  (
    [
      'goals',
      'targetUsers',
      'coreFeatures',
      'pages',
      'userFlows',
      'constraints',
      'assumptions',
    ] as const
  ).flatMap((s) => bp[s].filter((i) => i.source === 'inferred' && i.status === 'unconfirmed'));
