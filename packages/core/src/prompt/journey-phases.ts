import type { Blueprint, BuildSpecContent, SpecRule } from '@go-ship/schemas';
import { journeySpec, ruleChecks, rulesText, screensText } from './spec-text';

/** At most this many journey phases by default; extra roles are merged into the last one. */
export const MAX_JOURNEY_PHASES = 4;

export interface JourneyStep {
  title: string;
  summary: string;
  build: string;
  done: string[];
}

type Journey = Blueprint['journeys'][number];

/** Groups journeys by role so every role gets a phase; small extras share the last phase. */
export function groupJourneys(
  bp: Blueprint,
  max = MAX_JOURNEY_PHASES,
): { roles: string[]; journeys: Journey[] }[] {
  const byRole = new Map<string, Journey[]>();
  for (const j of bp.journeys.filter((x) => x.status !== 'rejected' && x.steps.length >= 2)) {
    const key = j.role.trim().toLowerCase();
    byRole.set(key, [...(byRole.get(key) ?? []), j]);
  }
  const groups = [...byRole.values()].map((js) => ({ roles: [js[0]!.role], journeys: js }));
  if (groups.length <= max) return groups;
  const head = groups.slice(0, max - 1);
  const rest = groups.slice(max - 1);
  return [
    ...head,
    { roles: rest.flatMap((g) => g.roles), journeys: rest.flatMap((g) => g.journeys) },
  ];
}

/**
 * One build phase per role group, plus the rule ids those phases already build —
 * so the features phase only lists what no journey covered.
 */
export function journeySteps(
  bp: Blueprint,
  spec: BuildSpecContent | null,
  maxPhases = MAX_JOURNEY_PHASES,
): { steps: JourneyStep[]; coveredRuleIds: Set<string>; coveredRoutes: Set<string> } {
  const covered = new Set<string>();
  const coveredRoutes = new Set<string>();
  const steps = groupJourneys(bp, maxPhases).map((g) => {
    const seen = new Set<string>();
    const screens: BuildSpecContent['screens'] = [];
    const rules: SpecRule[] = [];
    for (const role of g.roles) {
      const js = spec ? journeySpec(spec, role) : { screens: [], rules: [] };
      for (const sc of js.screens) {
        if (seen.has(sc.route)) continue;
        seen.add(sc.route);
        screens.push(sc);
      }
      for (const r of js.rules) if (!rules.includes(r)) rules.push(r);
    }
    rules.forEach((r) => covered.add(r.id));
    screens.forEach((sc) => coveredRoutes.add(sc.route));
    return {
      title: `Journey: ${g.roles.join(' & ')}`,
      summary: g.journeys
        .map((j) => `Make the ${j.role} journey work: ${j.steps.map((s) => s.label).join(' → ')}.`)
        .join(' '),
      build: [
        ...g.journeys.map(
          (j) =>
            `Make this ${j.role} journey work end to end with mock data: ${j.steps.map((s) => s.label).join(' → ')}.`,
        ),
        'Build the real screens, components and interactions for each step; keep data in the mock services.',
        screensText(screens, '### Screens in this journey'),
        ...(rules.length
          ? ['Rules that apply here:', rulesText(rules).split('\n').slice(2).join('\n')]
          : []),
      ]
        .filter(Boolean)
        .join('\n'),
      done: [
        ...g.journeys.flatMap((j) => j.steps.map((s) => `${s.label} works`)),
        ...ruleChecks(rules),
        g.journeys.length > 1
          ? 'Every journey above can be completed without errors'
          : 'The whole journey can be completed without errors',
      ],
    };
  });
  return { steps, coveredRuleIds: covered, coveredRoutes };
}
