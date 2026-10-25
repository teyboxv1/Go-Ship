import type { CoverageSection } from '@go-ship/schemas';
import { requirementText } from './clean-text';

/** A Grill Up answer that is a build instruction (no Blueprint list): it must still reach the prompt. */
export interface BuildDecision {
  section: CoverageSection | null;
  question: string;
  answer: string;
}

export type DecisionStage = 'foundation' | 'features' | 'polish';

/** Which build phase applies each kind of decision. */
const STAGE: Record<CoverageSection, DecisionStage> = {
  'pages-structure': 'foundation',
  'navigation-journeys': 'foundation',
  components: 'foundation',
  'code-organization': 'foundation',
  'interactions-rules': 'features',
  'forms-validation': 'features',
  'mock-data': 'features',
  'ui-states': 'polish',
  responsiveness: 'polish',
  'ui-ux-direction': 'polish',
};

export const decisionStage = (d: BuildDecision): DecisionStage =>
  d.section ? STAGE[d.section] : 'features';

const line = (d: BuildDecision) => `- ${d.question.trim()} → **${requirementText(d.answer)}**`;

/** "## Build Decisions" for the full prompt, grouped by area (titles from content). */
export function decisionsText(ds: BuildDecision[], titles: Record<string, string>): string {
  if (!ds.length) return '';
  const groups = new Map<string, BuildDecision[]>();
  for (const d of ds) {
    const k = d.section ? (titles[d.section] ?? d.section) : 'Other decisions';
    groups.set(k, [...(groups.get(k) ?? []), d]);
  }
  const body = [...groups].map(([title, xs]) => `### ${title}\n${xs.map(line).join('\n')}`);
  return `## Build Decisions\nThe user decided these during discovery — follow them exactly:\n${body.join('\n')}\n`;
}

/** The decisions a phase must apply, as lines for its "Build" section. */
export function decisionLines(ds: BuildDecision[], stage: DecisionStage): string[] {
  const xs = ds.filter((d) => decisionStage(d) === stage);
  return xs.length ? ['Apply these decisions from the user:', ...xs.map(line)] : [];
}
