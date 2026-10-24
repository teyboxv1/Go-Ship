import { requirementText } from '../prompt/clean-text';
import type { CheckContext, Draft } from './context';
import { coverageOf, isMostlyLatin } from './text';

export interface Requirement {
  text: string;
  /** found = code clearly mentions it; missing = no trace at all; unclear = partial or not checkable (e.g. Arabic text). */
  status: 'found' | 'missing' | 'unclear';
}

const judge = (text: string, vocab: Set<string>): Requirement['status'] => {
  if (!isMostlyLatin(text)) return 'unclear';
  const { score } = coverageOf(text, vocab);
  return score >= 0.5 ? 'found' : score === 0 ? 'missing' : 'unclear';
};

/** Features (features/polish phases) and the current journey's steps: is there code for them? */
export function checkRequirements(ctx: CheckContext): {
  findings: Draft[];
  requirements: Requirement[];
} {
  const reqs: Requirement[] = [];
  const findings: Draft[] = [];
  const k = ctx.phase.kind;
  if (k === 'journey' || k === 'other') {
    const role = ctx.phase.title
      .replace(/^journey:\s*/i, '')
      .trim()
      .toLowerCase();
    const j =
      ctx.blueprint.journeys.find((x) => x.role.toLowerCase() === role) ??
      (k === 'journey' ? ctx.blueprint.journeys[0] : undefined);
    for (const s of j?.steps ?? []) reqs.push({ text: s.label, status: judge(s.label, ctx.vocab) });
  }
  if (k === 'features' || k === 'polish' || k === 'other') {
    for (const f of ctx.blueprint.coreFeatures.filter((x) => x.status === 'confirmed')) {
      const text = requirementText(f.text);
      reqs.push({ text, status: judge(text, ctx.vocab) });
    }
  }
  for (const r of reqs.filter((x) => x.status === 'missing')) {
    findings.push({
      category: k === 'journey' ? 'journey' : 'feature',
      severity: 'major',
      title: `Not built yet: ${r.text}`,
      detail: 'Go Ship found no code that mentions this requirement.',
      evidence: [],
      fix: `Build "${r.text}" with mock data, wired into the existing screens and navigation.`,
    });
  }
  return { findings, requirements: reqs };
}
